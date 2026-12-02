// Back-office : écran d'accueil « Aujourd'hui » (2 décembre 2026, choisi par Vincent sur le canevas « Back-office admin »).
// Photo de fond (poste de pilotage au crépuscule), « Bonjour », chiffres sur verre fumé, lancement, notifications en cartes en bas.
// Aucune zone blanche. Les chiffres viennent de la base ; les notifications sont les alertes envoyées aux administrateurs.
import { supabase, dossiersCleaneurs, secteursARecruter, monProfil } from "./donnees.js";
import { icone } from "./icones.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const quand = iso => { const d = new Date(iso), m = Math.round((Date.now() - d) / 60000);
  return m < 1 ? "à l'instant" : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : m < 2880 ? "hier" : d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }); };

/** Rubrique du back-office d'une alerte, d'après son titre ; teinte de sa carte. */
export function rubriqueAlerte(n) {
  const t = `${n.titre || ""} ${n.texte || ""}`.toLowerCase();
  if (/sans cleaner|adresse client|secteur/.test(t)) return ["carte", "corail", "position"];
  if (/cesu/.test(t)) return ["cesu", "bleu", "document"];
  if (/dossier|document|siret|urssaf|rc pro/.test(t)) return ["dossiers", "orange", "garantie"];
  if (/litige|dommage|réclamation/.test(t)) return ["litiges", "corail", "alerte"];
  if (/demande|réservation|prestation/.test(t)) return ["demandes", "corail", "calendrier"];
  if (/inscri|rappel/.test(t)) return ["inscriptions", "vert", "equipe"];
  if (/support|message/.test(t)) return ["support", "bleu", "message"];
  return ["", "bleu", "cloche"];
}

/** Alertes des administrateurs (cloche) : non lues d'abord, puis les plus récentes. */
export async function alertesAdmin() {
  const { data } = await supabase.rpc("mes_notifications", { p_espace: "client" });
  return (data || []).slice().sort((a, b) => (a.lu - b.lu) || (new Date(b.cree_le) - new Date(a.cree_le)));
}

export async function ecranAccueil(vue, { compteurs = {}, aller, totalOuverture = 4 }) {
  const nb = async q => { const { count } = await q; return count ?? null; };
  const [profil, alertes, dossiers, secteurs, inscrits, inscrits7, ouvertes, manques] = await Promise.all([
    monProfil().catch(() => null), alertesAdmin().catch(() => []), dossiersCleaneurs().catch(() => []), secteursARecruter().catch(() => []),
    nb(supabase.from("inscriptions").select("id", { count: "exact", head: true })).catch(() => null),
    nb(supabase.from("inscriptions").select("id", { count: "exact", head: true }).gte("cree_le", new Date(Date.now() - 7 * 864e5).toISOString())).catch(() => null),
    supabase.rpc("reservations_ouvertes").then(r => r.data === true, () => false),
    supabase.rpc("manques_ouverture").then(r => r.data, () => null),
  ]);
  const nonLues = alertes.filter(n => !n.lu);
  const valides = dossiers.filter(d => d.dossier === "VALIDE").length;
  const villes = new Set(secteurs.map(l => (l.ville || "").trim().toLowerCase()).filter(Boolean)).size;
  const aTraiter = (compteurs.aVerifier || 0) + (compteurs.dossiers || 0) + (compteurs.litiges || 0);
  const listeManques = Array.isArray(manques) ? manques : [];
  const v = x => x ?? "–";
  const date = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }).replace(/^./, c => c.toUpperCase());
  const cartes = (nonLues.length ? nonLues : alertes).slice(0, 5);
  const carte = n => { const [rub, teinte, ico] = rubriqueAlerte(n);
    return `<a class="bo-notif ${teinte}${n.lu ? "" : " non-lue"}${n.niveau === "urgent" && !n.lu ? " urgente" : ""}" href="#" data-notif="${esc(n.id)}" data-rubrique="${rub}">
      <span class="bo-notif-haut"><span class="bo-notif-ico">${icone(ico)}</span><span class="bo-notif-quand">${quand(n.cree_le)}</span></span>
      <b>${esc(n.titre)}</b>${n.texte ? `<span class="bo-notif-texte">${esc(n.texte)}</span>` : ""}</a>`; };
  vue.innerHTML = `<div class="bo-accueil">
    <div class="bo-accueil-centre">
      <span class="bo-accueil-date">${esc(date)}</span>
      <h1>Bonjour ${esc(profil?.prenom || "")}</h1>
      <p class="bo-accueil-phrase">${aTraiter ? `${aTraiter} ${aTraiter > 1 ? "choses vous attendent" : "chose vous attend"}. Le reste tourne tout seul.` : "Rien d'urgent pour l'instant. Tout tourne."}</p>
      <div class="bo-accueil-boutons">
        <button type="button" class="bo-bouton-plein" data-aller="${compteurs.aVerifier ? "demandes" : compteurs.dossiers ? "dossiers" : "demandes"}">${aTraiter ? `Traiter ${aTraiter > 1 ? `les ${aTraiter} alertes` : "l'alerte"}` : "Voir les demandes"}</button>
        <button type="button" class="bo-bouton-verre" data-aller="carte">Voir la carte des Cleaners</button>
      </div>
      <div class="bo-chiffres">
        <button type="button" class="bo-verre bo-chiffre" data-aller="inscriptions"><b>${v(inscrits)}</b><span>inscrits</span></button>
        <button type="button" class="bo-verre bo-chiffre" data-aller="inscriptions"><b class="vert">${inscrits7 == null ? "–" : `+${inscrits7}`}</b><span>cette semaine</span></button>
        <button type="button" class="bo-verre bo-chiffre" data-aller="dossiers"><b>${valides}</b><span>Cleaners validés</span></button>
        <button type="button" class="bo-verre bo-chiffre" data-aller="secteurs"><b class="${villes ? "corail" : ""}">${villes}</b><span>${villes > 1 ? "secteurs sans Cleaner" : "secteur sans Cleaner"}</span></button>
      </div>
      <button type="button" class="bo-verre bo-lancement" data-aller="ouverture">
        <b>Lancement</b><span class="bo-jauge"><span style="width:${ouvertes ? 100 : Math.max(6, Math.round((totalOuverture - listeManques.length) / totalOuverture * 100))}%"></span></span>
        <span class="bo-lancement-texte">${ouvertes ? "Réservations ouvertes" : listeManques.length ? `Réservations fermées · ${listeManques.length} point${listeManques.length > 1 ? "s" : ""} à régler` : "Réservations fermées · prêtes à ouvrir"}</span><span aria-hidden="true">›</span></button>
    </div>
    <section class="bo-notifs" aria-label="Notifications">
      <div class="bo-notifs-titre"><b>Notifications</b>${nonLues.length ? `<span class="bo-pastille-corail">${nonLues.length} ${nonLues.length > 1 ? "nouvelles" : "nouvelle"}</span>` : ""}
        <button type="button" class="bo-lien" data-tout-lu ${nonLues.length ? "" : "hidden"}>Tout marquer lu</button></div>
      ${cartes.length ? `<div class="bo-notifs-liste">${cartes.map(carte).join("")}</div>` : `<p class="bo-vide">Aucune notification pour l'instant.</p>`}
    </section>
  </div>`;
  vue.querySelectorAll("[data-aller]").forEach(b => b.onclick = () => aller(b.dataset.aller));
  vue.querySelectorAll("[data-notif]").forEach(a => a.onclick = async e => {
    e.preventDefault();
    await supabase.from("notifications").update({ lu: true }).eq("id", a.dataset.notif).then(() => null, () => null);
    if (a.dataset.rubrique) aller(a.dataset.rubrique); else ecranAccueil(vue, { compteurs, aller, totalOuverture });
  });
  vue.querySelector("[data-tout-lu]")?.addEventListener("click", async () => {
    const ids = nonLues.map(n => n.id);
    if (ids.length) await supabase.from("notifications").update({ lu: true }).in("id", ids).then(() => null, () => null);
    ecranAccueil(vue, { compteurs, aller, totalOuverture });
  });
  return { nonLues: nonLues.length };
}
