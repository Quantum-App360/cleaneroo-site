// Mode Voyage des Cleaners Pro, étape 1 (19/12/2026). Michael : « un Cleaner Pro doit pouvoir travailler n'importe où, même
// s'il part en vacances ».
// Le Cleaner saisit les étapes de son voyage : lieu, dates, distance, nombre de missions par semaine et moments de la journée.
// Pendant ces dates :
// - la base ne lui montre que des missions ponctuelles autour de ce lieu (voyage_compatible) ;
// - il peut confier à un remplaçant vérifié ses missions de chez lui, au moins 72 h avant, sans pénalité ;
// - le nombre de missions par semaine est plafonné (contrôle dans la base à chaque attribution).
// Réservé à la formule Pro, en France. Aucun suivi de position : le lieu est saisi, ou lu une seule fois sur le téléphone.
// Voir outils/base-voyage.sql. Même écran à faire dans l'appli.
import { supabase } from "./donnees.js";
import { tr, traduire, langue } from "./langue.js";
import { esc, afficherToast } from "./commun.js";
import { icone } from "./icones.js";
import { coordonnees, maPosition, adresseDe } from "./cartes.js";

const RAYONS = [2, 5, 10, 15, 25, 50];
const MOMENTS = [["tous", "Toute la journée"], ["matin", "Le matin seulement"], ["apres_midi", "L'après-midi seulement"]];
const jour = d => new Date(d).toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });     // AAAA-MM-JJ, heure de Paris
const dateCourte = s => new Date(`${s}T12:00:00`).toLocaleDateString(langue, { day: "numeric", month: "long" });

export const mesVoyages = () => supabase.rpc("mes_voyages").then(r => r.error ? [] : (r.data || []));

/** Étape du voyage à une date (par défaut aujourd'hui), ou null. */
export function etapeA(voyages, quand = new Date()) {
  const j = jour(quand);
  return (voyages || []).find(v => v.debut <= j && j <= v.fin) || null;
}

/** Pendant une étape « matin » ou « après-midi », les missions de l'autre moment sont mises de côté (heure de la mission). */
export function filtrerMoments(dispo, voyages) {
  return dispo.filter(m => { if (!m.creneau) return true; const e = etapeA(voyages, m.creneau); if (!e || e.moments === "tous") return true;
    const h = new Date(m.creneau).getHours(); return e.moments === "matin" ? h < 13 : h >= 12; });
}

/** Bandeau des missions disponibles pendant une étape. */
export function bandeauVoyage(e) {
  if (!e) return "";
  return `<div class="carte voyage-bandeau">${icone("position", { tuile: true })}<div>
    <b>${tr("Mode Voyage")} : ${esc(e.ville)}</b>
    <p class="petit" style="margin:2px 0 0">${tr("Jusqu'au")} ${esc(dateCourte(e.fin))} · ${e.rayon_km} km · ${e.max_par_semaine} ${tr(e.max_par_semaine > 1 ? "missions par semaine au plus" : "mission par semaine au plus")}.
      ${tr("Vous voyez les missions ponctuelles autour de ce lieu. Votre secteur habituel revient tout seul à la fin du voyage.")}</p></div></div>`;
}

/** Encart « Mode Voyage » : étapes, ajout d'une étape, missions à confier à un remplaçant. */
export async function blocVoyage(z, { p, formule, miennes = [], voyages = [], recharger = () => {} }) {
  if (!z) return;
  styles();
  if (formule !== "pro") {
    z.innerHTML = `<details class="carte voyage"><summary>${icone("position")} <b>${tr("Mode Voyage")}</b> <span class="voyage-pro">${tr("Formule Pro")}</span></summary>
      <p class="petit">${tr("Vous partez quelques semaines ? Indiquez où vous serez : vous voyez les missions ponctuelles autour de ce lieu, avec vos créneaux et votre nombre de missions maximum. Vos missions de chez vous sont confiées à un remplaçant vérifié, sans pénalité.")}</p>
      <p class="petit muet">${tr("Le Mode Voyage est compris dans la formule Pro.")}</p></details>`;
    traduire(z); return;
  }
  const aVenir = voyages.filter(v => v.fin >= jour(new Date()));
  const enCours = etapeA(voyages);
  const aConfier = await missionsAConfier(miennes, aVenir);
  z.innerHTML = `<details class="carte voyage"${enCours || aConfier.length ? " open" : ""}>
    <summary>${icone("position")} <b>${tr("Mode Voyage")}</b>${enCours ? ` <span class="voyage-actif">${tr("En cours")} : ${esc(enCours.ville)}</span>` : ""}</summary>
    <p class="petit">${tr("Partez où vous voulez en France et prenez quelques missions sur place, à votre rythme. Pendant vos dates, vous ne voyez que les missions ponctuelles autour de votre lieu de séjour.")}</p>
    ${location.hash.startsWith("#/voyage") ? "" : `<a class="bouton voyage-ouvrir" href="#/voyage">${icone("position")} ${tr("Ouvrir mon espace Voyageur")}</a>`}
    ${aVenir.length ? `<div class="voyage-etapes">${aVenir.map(v => `<div class="voyage-etape${v === enCours ? " actuelle" : ""}">
        <div><b>${esc(v.ville)}</b> <span class="petit muet">${esc(v.code_postal)}</span>
        <p class="petit" style="margin:2px 0 0">${tr("Du")} ${esc(dateCourte(v.debut))} ${tr("au")} ${esc(dateCourte(v.fin))} · ${v.rayon_km} km · ${v.max_par_semaine}/${tr("semaine")} · ${tr((MOMENTS.find(x => x[0] === v.moments) || MOMENTS[0])[1])}</p></div>
        <button type="button" class="lien-bouton" data-retirer-etape="${esc(v.id)}">${tr("Retirer")}</button></div>`).join("")}</div>` : ""}
    ${aConfier.length ? `<div class="voyage-confier"><b>${tr("Vos missions pendant le voyage")}</b>
      <p class="petit" style="margin:2px 0 8px">${tr("Elles sont loin de votre lieu de séjour. Confiez-les à un remplaçant vérifié : votre client est prévenu, aux mêmes conditions, et peut refuser le remplaçant (il est alors remboursé).")}</p>
      ${aConfier.map(m => { const h = (new Date(m.creneau) - Date.now()) / 3600000; return `<div class="voyage-mission"><span>${esc(new Date(m.creneau).toLocaleString(langue, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))} · ${esc(m.ville || "")}</span>
        ${h >= 72 ? `<button type="button" class="bouton petit secondaire" data-confier="${esc(m.reference)}">${tr("Confier à un remplaçant")}</button>`
          : `<span class="petit muet">${tr("Moins de 72 h : gardez-la ou utilisez « Je ne peux pas venir » sur la mission.")}</span>`}</div>`; }).join("")}</div>` : ""}
    <details class="voyage-ajout"${aVenir.length ? "" : " open"}><summary class="bouton petit">${tr("Ajouter une étape")}</summary>
      <form data-form-voyage class="voyage-form">
        <div class="voyage-ligne"><label class="champ">${tr("Code postal")}<input name="cp" inputmode="numeric" maxlength="5" required></label>
          <label class="champ">${tr("Ville")}<input name="ville" required></label></div>
        <button type="button" class="lien-bouton" data-ma-position>${icone("position")} ${tr("Utiliser ma position actuelle (une seule fois)")}</button>
        <div class="voyage-ligne"><label class="champ">${tr("Du")}<input type="date" name="debut" required min="${jour(new Date())}"></label>
          <label class="champ">${tr("Au")}<input type="date" name="fin" required min="${jour(new Date())}"></label></div>
        <div class="voyage-ligne"><label class="champ">${tr("Distance autour du lieu")}<select name="rayon">${RAYONS.map(k => `<option value="${k}"${k === 10 ? " selected" : ""}>${k} km</option>`).join("")}</select></label>
          <label class="champ">${tr("Missions par semaine, au plus")}<select name="max">${[1, 2, 3, 4, 5, 6, 8, 10].map(k => `<option${k === 3 ? " selected" : ""}>${k}</option>`).join("")}</select></label></div>
        <label class="champ">${tr("Moments")}<select name="moments">${MOMENTS.map(([v, n]) => `<option value="${v}">${tr(n)}</option>`).join("")}</select></label>
        <label class="case"><input type="checkbox" name="assurance" required> ${tr("Mon assurance RC Pro couvre mes interventions à cet endroit (vérifié auprès de mon assureur, sous ma responsabilité).")}</label>
        <p class="petit muet" style="margin:4px 0">${tr("Uniquement en France, métropole et outre-mer. Les prix et les règles sont ceux du lieu de la mission.")}</p>
        <p class="erreur" data-erreur-voyage></p>
        <button class="bouton">${tr("Enregistrer l'étape")}</button>
      </form></details>
  </details>`;
  traduire(z);
  const f = z.querySelector("[data-form-voyage]"), err = z.querySelector("[data-erreur-voyage]");
  z.querySelector("[data-ma-position]").onclick = async e => {
    const b = e.currentTarget; b.disabled = true;
    try { const pos = await maPosition(); const a = await adresseDe(pos.lat, pos.lon);
      if (a) { f.cp.value = a.codePostal || ""; f.ville.value = a.ville || ""; f.dataset.lat = pos.lat; f.dataset.lon = pos.lon; }
      else err.textContent = tr("Lieu introuvable : saisissez le code postal et la ville.");
    } catch (x) { err.textContent = tr(x?.message === "refus" ? "Position refusée : saisissez le code postal et la ville." : "Position indisponible : saisissez le code postal et la ville."); }
    b.disabled = false;
  };
  f.cp.oninput = f.ville.oninput = () => { delete f.dataset.lat; delete f.dataset.lon; };
  f.onsubmit = async e => {
    e.preventDefault(); err.textContent = "";
    const cp = f.cp.value.trim(), ville = f.ville.value.trim(), debut = f.debut.value, fin = f.fin.value;
    if (!/^\d{5}$/.test(cp)) return void (err.textContent = tr("Code postal à 5 chiffres."));
    if (fin < debut) return void (err.textContent = tr("La date de fin doit suivre la date de début."));
    if ((new Date(fin) - new Date(debut)) / 86400000 > 120) return void (err.textContent = tr("Une étape dure 120 jours au plus."));
    const bouton = f.querySelector("button:not([type])"); bouton.disabled = true;
    let pos = f.dataset.lat ? { lat: +f.dataset.lat, lon: +f.dataset.lon } : await coordonnees("", cp, ville).catch(() => null);
    if (!pos) { bouton.disabled = false; return void (err.textContent = tr("Lieu introuvable : vérifiez le code postal et la ville.")); }
    const { error } = await supabase.from("voyages_cleaneur").insert({ cleaneur_id: p.id, ville, code_postal: cp, lat: pos.lat, lon: pos.lon, debut, fin,
      rayon_km: +f.rayon.value, max_par_semaine: +f.max.value, moments: f.moments.value, assurance_ok: f.assurance.checked });
    bouton.disabled = false;
    if (error) { err.textContent = tr(/chevauchement/.test(error.message) ? "Ces dates chevauchent une autre étape de votre voyage."
      : /row-level|policy/.test(error.message) ? "Le Mode Voyage est réservé à la formule Pro." : "Le service est momentanément indisponible. Réessayez dans quelques minutes."); return; }
    afficherToast(tr("Étape enregistrée. Bon voyage !"), "succes"); recharger();
  };
  z.querySelectorAll("[data-retirer-etape]").forEach(b => b.onclick = async () => {
    if (b.dataset.sur !== "1") { b.dataset.sur = "1"; b.textContent = tr("Confirmer le retrait"); return; }
    b.disabled = true; await supabase.from("voyages_cleaneur").delete().eq("id", b.dataset.retirerEtape).then(() => null, () => null); recharger();
  });
  z.querySelectorAll("[data-confier]").forEach(b => b.onclick = async () => {
    if (b.dataset.sur !== "1") { b.dataset.sur = "1"; b.textContent = tr("Confirmer : confier cette mission"); return; }
    b.disabled = true;
    const { data, error } = await supabase.rpc("confier_pendant_voyage", { p_reference: b.dataset.confier });
    if (error || data !== "ok") { b.disabled = false; afficherToast(tr(data === "delai" ? "Moins de 72 h avant la mission : elle ne peut plus être confiée ainsi." : "Le service est momentanément indisponible. Réessayez dans quelques minutes."), "erreur"); return; }
    afficherToast(tr("Mission confiée : un remplaçant vérifié va la reprendre, votre client est prévenu."), "succes"); recharger();
  });
}

/** Missions confirmées pendant une étape et loin du lieu de séjour (ou régulières) : à confier à un remplaçant. */
async function missionsAConfier(miennes, voyages) {
  const r = [];
  for (const m of miennes) {
    if (m.statut !== "CONFIRMEE" || !m.creneau || new Date(m.creneau) < new Date()) continue;
    const e = etapeA(voyages, m.creneau); if (!e) continue;
    const pos = await coordonnees(m.rue || "", m.code_postal || "", m.ville || "").catch(() => null);
    const km = pos && e.lat != null ? distance(e, pos) : Infinity;
    if (km > e.rayon_km) r.push(m);
  }
  return r.sort((a, b) => new Date(a.creneau) - new Date(b.creneau));
}
function distance(a, b) {
  const r = x => x * Math.PI / 180, dLat = r(b.lat - a.lat), dLon = r(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

function styles() {
  if (document.getElementById("styles-voyage")) return;
  const s = document.createElement("style"); s.id = "styles-voyage";
  s.textContent = `
  .voyage summary{cursor:pointer;display:flex;align-items:center;gap:8px;flex-wrap:wrap;list-style:none}
  .voyage summary::-webkit-details-marker{display:none}
  .voyage-pro,.voyage-actif{font-size:.72rem;font-weight:700;padding:3px 9px;border-radius:999px;background:var(--creux,#eef4f3);color:var(--primaire,#1F8A80)}
  .voyage-actif{background:var(--primaire,#1F8A80);color:#fff}
  .voyage-etapes{display:grid;gap:8px;margin:10px 0}
  .voyage-etape{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;border:1px solid var(--separateur,#dde)}
  .voyage-etape.actuelle{border-color:var(--primaire,#1F8A80);background:var(--creux,#eef4f3)}
  .voyage-confier{margin:12px 0;padding:12px;border-radius:12px;background:var(--creux,#eef4f3)}
  .voyage-mission{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:6px 0;border-top:1px solid var(--separateur,#dde)}
  .voyage-ouvrir{display:inline-flex;gap:6px;margin:4px 0 6px}.voyage-ajout{margin-top:10px}.voyage-ajout>summary{display:inline-flex;list-style:none}.voyage-ajout>summary::-webkit-details-marker{display:none}
  .voyage-form{display:grid;gap:8px;margin-top:10px}
  .voyage-ligne{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .voyage-bandeau{display:flex;gap:12px;align-items:flex-start;border:1px solid var(--primaire,#1F8A80)}
  @media(max-width:520px){.voyage-ligne{grid-template-columns:1fr}}`;
  document.head.appendChild(s);
}
