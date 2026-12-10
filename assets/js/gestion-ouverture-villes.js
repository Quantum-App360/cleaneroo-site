// Back-office « Carte d'ouverture » (10/12/2026, Michael : point 2 de « applique moi tout de 1 à 7 »).
// Commune par commune : clients inscrits, demandes en attente, formulaires du site, salariés CESU, Cleaners validés et en cours
// dont la zone couvre la commune. Note : « Prête à ouvrir », « Il manque des Cleaners », « Il manque des clients ».
// Règle de la note : au moins 1 Cleaner validé pour 5 personnes qui attendent (clients, demandes, formulaires).
// « Prévenir cette ville » : seulement quand les réservations sont ouvertes (sinon la phrase « Cleaneroo est ouvert » serait fausse).
// Données : carte_ouverture(), prevenir_ville() (outils/base-conformite-lancement.sql). Rien d'autre n'est modifié depuis cet écran.
import { supabase } from "./donnees.js";
import { chargerLeaflet, chercherAdresse } from "./cartes.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const PAR_CLEANER = 5;
const NOTES = {
  prete: ["Prête à ouvrir", "#12A234"], cleaneurs: ["Il manque des Cleaners", "#E5603A"], clients: ["Il manque des clients", "#3D7FE8"],
  partielle: ["Presque prête : recruter encore", "#E58A00"], vide: ["Rien pour l'instant", "#8A96A3"],
};
/** Note d'une commune (exportée pour les tests). */
export function noteVille(v) {
  const attente = (v.clients || 0) + (v.attente || 0) + (v.formulaires || 0), valides = v.valides || 0;
  if (!attente && !valides) return "vide";
  if (!attente) return "clients";
  if (!valides) return "cleaneurs";
  return valides * PAR_CLEANER >= attente ? "prete" : "partielle";
}
export const besoinCleaners = v => Math.max(0, Math.ceil(((v.clients || 0) + (v.attente || 0) + (v.formulaires || 0)) / PAR_CLEANER) - (v.valides || 0));

let carte = null;

export async function ecranOuvertureVilles(vue, titre, rebrancher = () => {}, confirmer = null) {
  vue.innerHTML = `${titre}<p class="muet">Chargement…</p>`; rebrancher();
  const [{ data, error }, { data: ouvertes }] = await Promise.all([supabase.rpc("carte_ouverture"), supabase.rpc("reservations_ouvertes").then(r => r, () => ({ data: false }))]);
  if (error) { vue.innerHTML = `${titre}<p class="erreur">${esc(/carte_ouverture/.test(error.message) ? "La base n'est pas encore à jour : appliquez outils/base-conformite-lancement.sql." : error.message)}</p>`; return rebrancher(); }
  const villes = (data || []).map(v => ({ ...v, note: noteVille(v) }));
  await Promise.all(villes.filter(v => v.lat == null && (v.code_postal || v.ville)).map(async v => {
    const a = await chercherAdresse(`${v.code_postal || ""} ${v.ville || ""}`.trim(), v.code_postal || "").catch(() => null);
    if (a?.lat != null) { v.lat = a.lat; v.lon = a.lon; v.approx = true; }
  }));
  const n = k => villes.filter(v => v.note === k).length;
  vue.innerHTML = `${titre}
    <p class="muet">Où ouvrir en premier, et où recruter. Règle : au moins 1 Cleaner validé pour ${PAR_CLEANER} personnes qui attendent dans la commune.</p>
    <div class="bo-kpi" style="margin:12px 0">${Object.entries(NOTES).filter(([k]) => k !== "vide").map(([k, [nom, c]]) => `<div class="kpi"><b style="color:${c}">${n(k)}</b><span>${nom}</span></div>`).join("")}</div>
    ${ouvertes ? "" : `<p class="note">Les réservations sont fermées : « Prévenir cette ville » s'activera à l'ouverture (rubrique « Ouverture des réservations »), pour que le message envoyé soit vrai.</p>`}
    <div class="bo-carte" id="bo-carte-ouverture"></div>
    <div class="bo-carte-liste"><table class="tableau-simple"><tr><th>Commune</th><th>Clients</th><th>Demandes en attente</th><th>Formulaires</th><th>Salariés CESU</th><th>Cleaners validés</th><th>En cours</th><th>Note</th><th></th></tr>
      ${villes.map((v, i) => `<tr data-v="${i}"><td><b>${esc(v.ville)}</b> <small class="muet">${esc(v.code_postal || "")}</small></td><td>${v.clients}</td><td>${v.attente}</td><td>${v.formulaires}</td><td>${v.cesu}</td>
        <td>${v.valides ?? "—"}</td><td>${v.en_cours ?? "—"}</td>
        <td><span class="bo-pastille" style="background:${NOTES[v.note][1]}"></span> ${NOTES[v.note][0]}${besoinCleaners(v) && v.note !== "vide" ? `<br><small>encore ${besoinCleaners(v)} Cleaner${besoinCleaners(v) > 1 ? "s" : ""} à valider</small>` : ""}</td>
        <td>${v.prevenue_le ? `<small>Prévenue le ${new Date(v.prevenue_le).toLocaleDateString("fr-FR")}</small>` : ["prete", "partielle"].includes(v.note)
          ? `<button type="button" class="bouton petit-bouton" data-prevenir="${i}" ${ouvertes ? "" : "disabled title=\"Réservations fermées\""}>Prévenir cette ville</button>` : ""}</td></tr>`).join("")
        || `<tr><td colspan="9" class="muet">Aucune inscription avec une commune pour l'instant.</td></tr>`}</table></div>
    <p class="erreur" id="erreur-ouverture-ville"></p><div id="resultat-ouverture-ville"></div>`;
  rebrancher();
  vue.querySelectorAll("[data-prevenir]").forEach(b => b.onclick = async e => {
    e.stopPropagation();
    const v = villes[+b.dataset.prevenir];
    const texte = "Chaque client inscrit dans cette commune reçoit « Cleaneroo est ouvert dans votre ville », et les demandes en attente reçoivent leur e-mail. Une seule fois par personne.";
    if (!(confirmer ? await confirmer({ titre: `Prévenir ${v.ville} ?`, texte, bouton: "Prévenir" }) : window.confirm(`Prévenir ${v.ville} ?\n\n${texte}`))) return;
    b.disabled = true;
    const { data: r, error: er } = await supabase.rpc("prevenir_ville", { p_ville: v.ville });
    if (er || r?.erreur) { vue.querySelector("#erreur-ouverture-ville").textContent = r?.erreur === "fermees" ? "Les réservations sont fermées." : `Échec : ${er?.message || r?.erreur}`; b.disabled = false; return; }
    const mails = r.formulaires || [];
    vue.querySelector("#resultat-ouverture-ville").innerHTML = `<div class="carte"><b>${esc(v.ville)} prévenue.</b>
      <p class="petit">${r.comptes} client${r.comptes > 1 ? "s" : ""} notifié${r.comptes > 1 ? "s" : ""} · ${r.attentes} demande${r.attentes > 1 ? "s" : ""} en attente prévenue${r.attentes > 1 ? "s" : ""} par e-mail.</p>
      ${mails.length ? `<p class="petit">${mails.length} personne${mails.length > 1 ? "s" : ""} ont rempli un formulaire sans créer de compte : préparez-leur un e-mail (adresses en copie cachée, signé « L'équipe Cleaneroo »).</p>
        <a class="bouton secondaire" href="mailto:contact@cleaneroo.fr?bcc=${encodeURIComponent(mails.join(","))}&subject=${encodeURIComponent(`Cleaneroo est ouvert à ${v.ville}`)}&body=${encodeURIComponent(`Bonjour,\n\nVous vous étiez inscrit pour être prévenu : les réservations Cleaneroo sont ouvertes à ${v.ville}.\nRéservez votre premier ménage sur https://cleaneroo.fr\n\nL'équipe Cleaneroo`)}">Préparer l'e-mail</a>` : ""}</div>`;
    v.prevenue_le = new Date().toISOString(); b.replaceWith(Object.assign(document.createElement("small"), { textContent: "Prévenue aujourd'hui" }));
  });
  let L;
  try { L = await chargerLeaflet(); } catch { vue.querySelector("#bo-carte-ouverture").innerHTML = `<p class="erreur" style="padding:16px">La carte n'a pas pu se charger.</p>`; return; }
  if (carte) { carte.remove(); carte = null; }
  carte = L.map("bo-carte-ouverture", { scrollWheelZoom: true });
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(carte);
  const places = villes.filter(v => v.lat != null), marq = new Map();
  for (const v of places) {
    const total = (v.clients || 0) + (v.attente || 0) + (v.formulaires || 0) + (v.cesu || 0);
    const m = L.circleMarker([v.lat, v.lon], { radius: Math.min(30, 8 + Math.sqrt(total) * 4), color: "#fff", weight: 2, fillColor: NOTES[v.note][1], fillOpacity: .85 })
      .bindPopup(`<div class="bo-popup"><b>${esc(v.ville)}</b><p>${NOTES[v.note][0]}</p><p><small>${v.clients} client(s) · ${v.attente} en attente · ${v.formulaires} formulaire(s) · ${v.cesu} CESU<br>${v.valides ?? 0} Cleaner(s) validé(s) · ${v.en_cours ?? 0} en cours${v.approx ? "<br>Position : centre de la commune" : ""}</small></p></div>`).addTo(carte);
    marq.set(villes.indexOf(v), m);
  }
  if (places.length) carte.fitBounds(L.latLngBounds(places.map(v => [v.lat, v.lon])).pad(0.3), { maxZoom: 11 }); else carte.setView([43.7, 6.4], 7);
  vue.querySelectorAll("[data-v]").forEach(tr => tr.onclick = () => { const m = marq.get(+tr.dataset.v); if (m) { carte.setView(m.getLatLng(), 11); m.openPopup(); } });
}
