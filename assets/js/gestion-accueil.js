// Back-office : écran d'accueil « Aujourd'hui » (2 décembre 2026, choisi par Vincent sur le canevas « Back-office admin »).
// Photo de fond (poste de pilotage au crépuscule), « Bonjour », chiffres sur verre fumé, lancement, notifications en cartes en bas.
// Aucune zone blanche. Les chiffres viennent de la base ; les notifications sont les alertes envoyées aux administrateurs.
import { supabase, monProfil } from "./donnees.js";
import { chargerPilotage, chiffres, actionsPrioritaires, POINTS_OUVERTURE } from "./gestion-pilotage.js";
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

/* Interrupteurs d'ouverture (17/12/2026, Michael : « le bouton d'activation doit être visible et nous ne devons jamais l'oublier ») :
 * toujours affichés sur l'accueil, jamais repliés. Chaque service dit s'il est ouvert au public, ce qui manque, et mène à son bouton. */
const ETATS_CESU = { off: "Coupé", apercu: "Aperçu (gestion et testeurs)", inscriptions: "Inscriptions des salariés seulement", public: "Ouvert au public" };
function blocInterrupteurs(i) {
  if (!i) return "";
  const nm = (i.cesu_manques || []).length, ouvertCesu = i.cesu_etat === "public";
  const carte = (titre, ouvert, etat, detail, bouton) => `<div class="bo-interrupteur ${ouvert ? "ouvert" : "ferme"}">
    <span class="bo-inter-voyant" aria-hidden="true"></span><div><b>${titre}</b><span>${esc(etat)}</span><small>${detail}</small></div>
    <button type="button" class="bo-inter-bouton" data-aller="cesu">${bouton} ›</button></div>`;
  return `<section class="bo-verre bo-interrupteurs" aria-label="Interrupteurs d'ouverture">
    <h2>Interrupteurs d'ouverture</h2>
    ${carte("Emploi CESU (particuliers)", ouvertCesu, ETATS_CESU[i.cesu_etat] || i.cesu_etat,
      ouvertCesu ? `${i.cesu_inscrits} salarié(s) inscrit(s)` : `${nm ? `${nm} point${nm > 1 ? "s" : ""} « Avant d'activer » à cocher` : "Liste « Avant d'activer » complète"} · ${i.cesu_inscrits} inscrit(s), ${i.cesu_a_verifier} à vérifier`,
      ouvertCesu ? "Régler" : nm ? "Voir ce qui manque" : "Activer pour le public")}
    ${carte("Emploi TESE (professionnels)", i.tese_ouvert, i.tese_ouvert ? "Embauche ouverte" : "Inscriptions ouvertes · embauche pas encore ouverte",
      `${i.tese_salaries} salarié(s) d'accord · ${i.tese_pros} pro(s) intéressé(s)`, i.tese_ouvert ? "Régler" : "Voir")}
  </section>`;
}

export async function ecranAccueil(vue, { aller, actif = () => true, ouvrirAlerte = null, libelleAlerte = () => "", chercher = null }) {
  vue.innerHTML = `<div class="bo-accueil"><div class="bo-accueil-centre"><span class="bo-accueil-date">Chargement…</span></div></div>`;
  const [profil, alertes, p, inter] = await Promise.all([monProfil().catch(() => null), alertesAdmin().catch(() => []), chargerPilotage(),
    supabase.rpc("interrupteurs_ouverture").then(r => r.data).catch(() => null)]);
  if (!actif()) return null;
  const c = chiffres(p), actions = actionsPrioritaires(p, c);
  const nonLues = alertes.filter(n => !n.lu);
  const v = x => x ?? "–";
  const date = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }).replace(/^./, x => x.toUpperCase());
  const urgentes = actions.filter(a => a.niveau === "urgent").length;
  const phrase = !actions.length ? "Rien d'urgent pour l'instant : aucune action prioritaire." : urgentes
    ? `${urgentes} ${urgentes > 1 ? "actions urgentes" : "action urgente"}${actions.length > urgentes ? ` et ${actions.length - urgentes} autre${actions.length - urgentes > 1 ? "s" : ""} à suivre` : ""}.`
    : `${actions.length} ${actions.length > 1 ? "actions à suivre" : "action à suivre"}, rien d'urgent.`;
  const manques = p.manques || [];
  const total = Object.keys(POINTS_OUVERTURE).length;
  const cartes = (nonLues.length ? nonLues : alertes).slice(0, 5);
  const carte = n => { const [rub, teinte, ico] = rubriqueAlerte(n);
    return `<a class="bo-notif ${teinte}${n.lu ? "" : " non-lue"}${n.niveau === "urgent" && !n.lu ? " urgente" : ""}" href="#" data-notif="${esc(n.id)}" data-rubrique="${rub}">
      <span class="bo-notif-haut"><span class="bo-notif-ico">${icone(ico)}</span><span class="bo-notif-quand">${quand(n.cree_le)}</span></span>
      <b>${esc(n.titre)}</b>${n.texte ? `<span class="bo-notif-texte">${esc(n.texte)}</span>` : ""}
      ${libelleAlerte(n) ? `<span class="bo-notif-aller">${esc(libelleAlerte(n))} ›</span>` : ""}</a>`; };
  const chiffre = (val, lib, onglet, filtre, teinte = "") => `<button type="button" class="bo-verre bo-chiffre" data-aller="${onglet}" data-filtre="${filtre || ""}"><b class="${teinte}">${v(val)}</b><span>${lib}</span><span class="bo-chiffre-voir" aria-hidden="true">Voir ›</span></button>`;
  vue.innerHTML = `<div class="bo-accueil">
    <div class="bo-accueil-grille">
      <div class="bo-accueil-centre">
        <span class="bo-accueil-date">${esc(date)}</span>
        <h1>Bonjour ${esc(profil?.prenom || "")}</h1>
        <p class="bo-accueil-phrase">${phrase}</p>
        ${chercher ? `<button type="button" class="bo-verre bo-accueil-recherche" data-chercher>${icone("recherche")}<span>Rechercher un Cleaner, un client ou une demande</span><kbd>/</kbd></button>` : ""}
        <div class="bo-chiffres">
          ${chiffre(c.clients, `client${c.clients > 1 ? "s" : ""} inscrit${c.clients > 1 ? "s" : ""}`, "comptes", "client")}
          ${chiffre(c.cleaners, `Cleaner${c.cleaners > 1 ? "s" : ""} inscrit${c.cleaners > 1 ? "s" : ""}`, "dossiers", "TOUS")}
          ${chiffre(c.valides, `Cleaner${c.valides > 1 ? "s" : ""} validé${c.valides > 1 ? "s" : ""}`, "dossiers", "VALIDE", "vert")}
          ${chiffre(c.secteursPrets, `secteur${c.secteursPrets > 1 ? "s" : ""} prêt${c.secteursPrets > 1 ? "s" : ""} à ouvrir`, "prelancement", "", c.secteursPrets ? "vert" : "corail")}
        </div>
        <details class="bo-verre bo-lancement"${manques.length ? "" : ""}>
          <summary><b>Lancement</b><span class="bo-jauge"><span style="width:${p.ouvertes ? 100 : p.manques ? Math.max(6, Math.round((total - manques.length) / total * 100)) : 0}%"></span></span>
            <span class="bo-lancement-texte">${p.ouvertes ? "Réservations ouvertes" : !p.manques ? "État de l'ouverture indisponible" : manques.length ? `Réservations fermées · ${manques.length} point${manques.length > 1 ? "s" : ""} à régler` : "Réservations fermées · prêtes à ouvrir"}</span></summary>
          <ul class="bo-points">${Object.entries(POINTS_OUVERTURE).map(([k, lib]) => { const manque = manques.includes(k);
            return `<li class="${manque ? "manque" : "fait"}"><span class="bo-point-ico">${manque ? "!" : "✓"}</span><span>${lib}</span>${manque ? `<button type="button" class="bo-lien" data-aller="ouverture">Régler ›</button>` : ""}</li>`; }).join("")}
            <li class="${c.secteursPrets ? "fait" : "manque"}"><span class="bo-point-ico">${c.secteursPrets ? "✓" : "!"}</span><span>Au moins un secteur prêt (Cleaner validé et client qui attend)</span>${c.secteursPrets ? "" : `<button type="button" class="bo-lien" data-aller="prelancement">Voir ›</button>`}</li></ul>
          <button type="button" class="bo-lien" data-aller="ouverture">Ouvrir la page « Ouverture des réservations » ›</button>
        </details>
        ${blocInterrupteurs(inter)}
      </div>
      <section class="bo-verre bo-afaire" aria-labelledby="titre-afaire">
        <h2 id="titre-afaire">À faire${actions.length ? `<span class="bo-pastille-corail">${actions.length}</span>` : ""}</h2>
        ${actions.length ? `<ul>${actions.map((a, i) => `<li><button type="button" class="bo-action ${a.niveau}" data-action="${i}">
            <span class="bo-action-point" aria-hidden="true"></span><span class="bo-action-texte"><b>${esc(a.titre)}</b><span>${esc(a.detail)}</span></span><span class="bo-action-bouton">${esc(a.bouton || "Voir")} ›</span></button></li>`).join("")}</ul>`
          : `<p class="bo-afaire-vide">${icone("valide")} Tout est à jour. Les nouvelles demandes, dossiers et rappels apparaîtront ici.</p>`}
      </section>
    </div>
    <section class="bo-notifs" aria-label="Notifications">
      <div class="bo-notifs-titre"><b>Notifications</b>${nonLues.length ? `<span class="bo-pastille-corail">${nonLues.length} ${nonLues.length > 1 ? "nouvelles" : "nouvelle"}</span>` : ""}
        <button type="button" class="bo-lien" data-tout-lu ${nonLues.length ? "" : "hidden"}>Tout marquer lu</button></div>
      ${cartes.length ? `<div class="bo-notifs-liste">${cartes.map(carte).join("")}</div>` : `<p class="bo-vide">Aucune notification pour l'instant.</p>`}
    </section>
  </div>`;
  vue.querySelectorAll("[data-aller]").forEach(b => b.onclick = e => { e.preventDefault(); aller(b.dataset.aller, b.dataset.filtre || null); });
  vue.querySelector("[data-chercher]")?.addEventListener("click", () => chercher());
  vue.querySelectorAll("[data-action]").forEach(b => b.onclick = () => { const a = actions[Number(b.dataset.action)]; aller(a.onglet, a.filtre || null); });
  vue.querySelectorAll("[data-notif]").forEach(a => a.onclick = async e => {
    e.preventDefault();
    await supabase.from("notifications").update({ lu: true }).eq("id", a.dataset.notif).then(() => null, () => null);
    // 07/12/2026 : la notification ouvre la personne ou l'élément concerné (fiche), plus seulement la rubrique.
    const n = alertes.find(x => String(x.id) === a.dataset.notif);
    if (ouvrirAlerte && n) return ouvrirAlerte(n);
    if (a.dataset.rubrique) aller(a.dataset.rubrique); else ecranAccueil(vue, { aller, actif, ouvrirAlerte, libelleAlerte, chercher });
  });
  vue.querySelector("[data-tout-lu]")?.addEventListener("click", async () => {
    const ids = nonLues.map(n => n.id);
    if (ids.length) await supabase.from("notifications").update({ lu: true }).in("id", ids).then(() => null, () => null);
    ecranAccueil(vue, { aller, actif, ouvrirAlerte, libelleAlerte, chercher });
  });
  return { nonLues: nonLues.length, actions: actions.length };
}
