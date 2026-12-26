// Back-office : écran d'accueil « Aujourd'hui » (2 décembre 2026, choisi par Vincent sur le canevas « Back-office admin »).
// Photo de fond (poste de pilotage au crépuscule), « Bonjour », chiffres sur verre fumé, lancement, notifications en cartes en bas.
// Aucune zone blanche. Les chiffres viennent de la base ; les notifications sont les alertes envoyées aux administrateurs.
import { supabase, monProfil } from "./donnees.js";
import { chargerPilotage, chiffres, actionsPrioritaires, POINTS_OUVERTURE, etatObjectif } from "./gestion-pilotage.js";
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

/* Objectifs de lancement (22/12/2026) : carte de lecture ; seuls les objectifs manuels se cochent. Aucun nom, que des nombres.
 * Lignes automatiques : un clic ouvre la liste existante (sans filtre de zone : la zone pilote n'est jamais affichée). */
const LISTE_OBJECTIF = { cleaners_valides: ["dossiers", "VALIDE"], clients: ["comptes", "client"], pros_hebergement: ["prelancement", ""] };
function blocObjectifs(liste) {
  if (!liste) return "";
  const date = d => new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  const ligne = o => { const e = etatObjectif(o), aller = LISTE_OBJECTIF[o.mode];
    const reste = e.atteint ? "Atteint" : e.depasse ? `Échéance passée de ${-e.jours} j` : e.jours === 0 ? "Dernier jour" : `${e.jours} j restant${e.jours > 1 ? "s" : ""}`;
    const tete = `<span class="bo-obj-titre">${esc(o.libelle)}</span><span class="bo-obj-chiffre"><b>${e.valeur ?? "–"}</b> / ${o.cible}</span>`;
    const barre = `<span class="bo-jauge bo-obj-jauge"><span style="width:${e.pct}%"></span></span>
      <span class="bo-obj-pied"><span>Échéance : ${date(o.echeance)}</span><span class="bo-obj-reste">${reste}</span></span>
      ${o.sans_cp ? `<span class="bo-obj-note">${o.sans_cp} compte${o.sans_cp > 1 ? "s" : ""} sans code postal, non compté${o.sans_cp > 1 ? "s" : ""}</span>` : ""}`;
    const cls = `bo-obj${e.alerte ? " alerte" : ""}${e.atteint ? " atteint" : ""}`;
    if (o.mode === "cases") return `<li class="${cls}"><div class="bo-obj-haut">${tete}</div>${barre}
      <ul class="bo-obj-cases">${(o.cases || []).map(c => `<li><label><input type="checkbox" data-case-objectif="${esc(c.cle)}"${c.coche ? " checked" : ""}>
        <span>${esc(c.libelle)}</span>${c.coche && c.coche_le ? `<small>le ${new Date(c.coche_le).toLocaleDateString("fr-FR")}</small>` : ""}</label></li>`).join("")}</ul></li>`;
    return `<li class="${cls}"><button type="button" class="bo-obj-haut bo-obj-lien" data-aller="${aller[0]}" data-filtre="${aller[1]}">${tete}<span class="bo-chiffre-voir" aria-hidden="true">Voir ›</span></button>${barre}</li>`; };
  return `<section class="bo-verre bo-objectifs" aria-labelledby="titre-objectifs"><h2 id="titre-objectifs">Objectifs de lancement</h2>
    <ul class="bo-obj-liste">${liste.slice().sort((a, b) => a.ordre - b.ordre).map(ligne).join("")}</ul></section>`;
}

export async function ecranAccueil(vue, { aller, actif = () => true, ouvrirAlerte = null, libelleAlerte = () => "", chercher = null }) {
  vue.innerHTML = `<div class="bo-accueil"><div class="bo-accueil-centre"><span class="bo-accueil-date">Chargement…</span></div></div>`;
  const [profil, alertes, p, inter] = await Promise.all([monProfil().catch(() => null), alertesAdmin().catch(() => []), chargerPilotage(),
    supabase.rpc("interrupteurs_ouverture").then(r => r.data).catch(() => null)]);
  if (!actif()) return null;
  const c = chiffres(p), actions = actionsPrioritaires(p, c);
  if (inter && c.cesuAValider !== null) inter.cesu_a_verifier = c.cesuAValider;   // 22/12/2026 : pièces CESU envoyées comprises
  // 22/12/2026 : mêmes totaux que la liste « Dossiers Cleaners » (indépendants + salariés CESU, comptes de test exclus).
  const cesuCl = p.cesuProfils ? p.cesuProfils.length : 0, cesuVal = p.cesuProfils ? p.cesuProfils.filter(x => x.statut === "VALIDE").length : 0;
  const tousCl = c.cleaners === null ? null : c.cleaners + cesuCl, tousVal = c.valides === null ? null : c.valides + cesuVal;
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
          ${chiffre(tousCl, `Cleaner${tousCl > 1 ? "s" : ""} inscrit${tousCl > 1 ? "s" : ""}${cesuCl ? ` (dont ${cesuCl} CESU)` : ""}`, "dossiers", "TOUS")}
          ${chiffre(tousVal, `Cleaner${tousVal > 1 ? "s" : ""} validé${tousVal > 1 ? "s" : ""}${cesuVal ? ` (dont ${cesuVal} CESU)` : ""}`, "dossiers", "VALIDE", "vert")}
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
        ${blocObjectifs(p.objectifs)}
        ${blocInterrupteurs(inter)}
        <div data-a-decider></div>
        <div data-file-attente></div>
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
  import("./gestion-a-decider.js").then(m => m.blocADecider(vue.querySelector("[data-a-decider]"), (o, f) => aller(o, f || null))).catch(() => null);   // 26/12/2026
  import("./gestion-file.js").then(m => m.blocFileAttente(vue.querySelector("[data-file-attente]"), (o, f) => aller(o, f || null))).catch(() => null);   // 25/12/2026
  vue.querySelector("[data-chercher]")?.addEventListener("click", () => chercher());
  // Objectifs manuels : la case est enregistrée en base (date et compte qui a coché), puis la carte est relue.
  vue.querySelectorAll("[data-case-objectif]").forEach(b => b.onchange = async () => {
    b.disabled = true;
    const { error } = await supabase.rpc("cocher_objectif", { p_cle: b.dataset.caseObjectif, p_coche: b.checked }).then(r => r, () => ({ error: true }));
    if (error) { b.checked = !b.checked; b.disabled = false; return; }
    ecranAccueil(vue, { aller, actif, ouvrirAlerte, libelleAlerte, chercher });
  });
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
