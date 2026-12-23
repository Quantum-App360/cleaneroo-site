// Back-office : fiche client (07/12/2026, lot 2 ; Vincent : « on ne sait pas comment vérifier des profils »). Tout sur une personne
// au même endroit : son compte, ses demandes, ses logements, la conversation avec le support, et la suppression du compte.
// Données déjà lisibles par l'administration : admin_liste_comptes, demandes, biens (« bien : admin lit »), messages du support.
// Le profil détaillé (téléphone, ville, espace) est lu s'il est accessible, sinon pris dans la dernière demande.
import { supabase } from "./donnees.js";
import { rubrique } from "./catalogue.js";
import { icone } from "./icones.js";
import { euros, libelleConnuPar } from "./regles.js";
import { confirmerEnTapant, annoncer } from "./gestion-dialogue.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ESPACES = { particulier: "Particulier", pro: "Conciergerie", entreprise: "Entreprise", hotellerie: "Hôtel ou camping" };
const STATUTS = { VERIFICATION: "À vérifier", PUBLIEE: "En ligne", CONFIRMEE: "Confirmée", EN_ROUTE: "En route", SUR_PLACE: "Sur place", EN_COURS: "En cours", A_VALIDER: "À valider", TERMINEE: "Terminée", ANNULEE: "Annulée" };
const GROUPE = { VERIFICATION: "VERIFICATION", PUBLIEE: "PUBLIEE", CONFIRMEE: "CONFIRMEE", EN_ROUTE: "EN_COURS", SUR_PLACE: "EN_COURS", EN_COURS: "EN_COURS", A_VALIDER: "A_VALIDER", TERMINEE: "TERMINEE", ANNULEE: "ANNULEE" };
const date = x => x ? new Date(x).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "–";

/**
 * Fiche d'un compte client. compte : ligne de admin_liste_comptes (id, email, prenom, nom, role, cree_le, derniere_connexion…).
 * options : retour() (liste des comptes), ouvrirDemande(d), messagerie(zone, personne, ouvrir, brouillon), apresSuppression().
 */
export async function ficheClient(vue, compte, { retour = () => {}, ouvrirDemande = () => {}, messagerie = null, apresSuppression = () => {}, onglet = "demandes" } = {}) {
  vue.innerHTML = `<p class="bo-pied">Chargement de la fiche…</p>`;
  const lire = p => p.then(r => r.data, () => null);
  const [profil, demandes, biens] = await Promise.all([
    lire(supabase.from("profils").select("telephone, ville, code_postal, adresse, espace, statuts, societe, connu_par, connu_par_precision, bienvenue_le").eq("id", compte.id).maybeSingle()),
    lire(supabase.from("demandes").select("*").eq("client_id", compte.id).order("cree_le", { ascending: false }).limit(300)),
    lire(supabase.from("biens").select("*").eq("client_id", compte.id).limit(500))]);
  const dem = demandes || [], lieux = (biens || []).map(b => ({ id: b.id, ...(b.donnees || b) }));
  const derniere = dem[0] || {};
  const tel = profil?.telephone || derniere.telephone || "";
  const ville = profil?.ville || derniere.ville || lieux[0]?.ville || "";
  const cp = profil?.code_postal || derniere.code_postal || lieux[0]?.codePostal || "";
  const espaces = [...new Set([...(profil?.statuts || []), profil?.espace, ...dem.map(x => x.espace)].filter(e => ESPACES[e]))];
  const nom = `${compte.prenom || ""} ${compte.nom || ""}`.trim() || compte.email || "Compte";
  const enCours = dem.filter(x => !["TERMINEE", "ANNULEE"].includes(x.statut)).length;
  const quand = x => x.creneau ? new Date(x.creneau).toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit", year: "2-digit" }) : "Flexible";
  vue.innerHTML = `<nav class="bo-fil" aria-label="Vous êtes ici"><button type="button" data-act="retour">Comptes clients</button><span aria-hidden="true">›</span><b>${esc(nom)}</b></nav>
    <header class="bo-fiche-tete">
      <div class="bo-fiche-identite"><span class="bo-fiche-avatar client" aria-hidden="true">${esc(nom.charAt(0).toUpperCase())}</span>
        <div><h1>${esc(nom)}</h1>
          <p class="bo-fiche-infos"><span class="bo-type">${compte.role === "admin" ? "Administrateur" : "Client"}</span>${espaces.length ? ` ${espaces.map(e => esc(ESPACES[e])).join(", ")}` : ""}${profil?.societe ? ` · ${esc(profil.societe)}` : ""}${ville ? ` · ${esc(ville)}${cp ? ` (${esc(cp)})` : ""}` : ""}</p>
          <p class="bo-fiche-infos"><a href="mailto:${esc(compte.email)}">${esc(compte.email || "–")}</a>${tel ? ` · <a href="tel:${esc(tel)}">${esc(tel)}</a>` : ""} · inscrit le ${date(compte.cree_le)} · dernière visite ${date(compte.derniere_connexion)}
            ${profil?.connu_par ? ` · nous a connus par : ${esc(libelleConnuPar(profil.connu_par))}${profil.connu_par_precision ? ` (${esc(profil.connu_par_precision)})` : ""}` : ""}
            ${compte.email_confirme === false ? ` · <span class="bo-etat A_VERIFIER">E-mail non confirmé</span>` : ""}</p></div></div>
      <div class="bo-fiche-actions"><button type="button" class="bo-bouton-plein" data-act="ecrire">${icone("message")} Écrire</button>
        ${tel ? `<a class="bo-bouton-verre" href="tel:${esc(tel)}">${icone("telephone")} Appeler</a>` : ""}</div>
    </header>
    <div class="bo-chiffres-fiche">
      <div><b>${dem.length}</b><span>demande${dem.length > 1 ? "s" : ""}</span></div><div><b>${enCours}</b><span>en cours</span></div>
      <div><b>${lieux.length}</b><span>logement${lieux.length > 1 ? "s" : ""} ou bien${lieux.length > 1 ? "s" : ""}</span></div>
      <div><b>${euros(dem.filter(x => x.statut === "TERMINEE").reduce((t, x) => t + (x.estimation_c || 0), 0))}</b><span>de prestations terminées</span></div></div>
    <div class="bo-onglets-fiche" role="tablist" aria-label="Fiche du client">
      ${[["demandes", `Demandes · ${dem.length}`], ["logements", `Logements · ${lieux.length}`], ["messages", "Messages"], ["compte", "Compte"]]
        .map(([id, n]) => `<button type="button" role="tab" data-onglet-fiche="${id}" aria-selected="${id === onglet}" class="${id === onglet ? "choisi" : ""}">${n}</button>`).join("")}</div>
    <section class="bo-panneau" data-panneau="demandes" ${onglet === "demandes" ? "" : "hidden"}>
      ${dem.length ? `<div class="bo-tableau-boite"><table class="bo-tableau"><thead><tr><th>Statut</th><th>Date</th><th>Service</th><th>Ville</th><th>Montant</th><th></th></tr></thead><tbody>
        ${dem.map(x => `<tr data-demande="${x.id}" tabindex="0"><td><span class="bo-etat D-${GROUPE[x.statut] || "VERIFICATION"}">${STATUTS[x.statut] || x.statut}</span></td><td>${quand(x)}</td>
          <td>${esc(rubrique(x.rubrique_id)?.nom || x.rubrique_id)}<span class="bo-sous">${esc(x.reference)}</span></td><td>${esc(x.ville || "–")}</td>
          <td>${x.sur_devis ? "sur devis" : euros(x.estimation_c || 0)}</td><td class="bo-actions"><span class="bo-chevron" aria-hidden="true">›</span></td></tr>`).join("")}</tbody></table></div>`
        : `<div class="bo-vide-bloc"><p><b>Aucune demande pour l'instant.</b></p><p>Ses réservations apparaîtront ici.</p></div>`}
    </section>
    <section class="bo-panneau" data-panneau="logements" ${onglet === "logements" ? "" : "hidden"}>
      ${lieux.length ? `<div class="bo-cartes-biens">${lieux.slice(0, 60).map(b => `<div class="carte bo-bien"><b>${esc(b.nom || "Logement")}</b>
          <span class="bo-sous">${esc([b.rue || b.adresse, `${b.codePostal || b.code_postal || ""} ${b.ville || ""}`.trim()].filter(Boolean).join(", ") || "adresse non renseignée")}</span>
          <span class="bo-sous">${[b.surface ? `${b.surface} m²` : "", b.chambres ? `${b.chambres} chambre${b.chambres > 1 ? "s" : ""}` : "", b.sdb ? `${b.sdb} salle${b.sdb > 1 ? "s" : ""} d'eau` : ""].filter(Boolean).join(" · ")}</span></div>`).join("")}</div>
        ${lieux.length > 60 ? `<p class="bo-pied">60 premiers sur ${lieux.length}.</p>` : ""}`
        : `<div class="bo-vide-bloc"><p><b>Aucun logement enregistré.</b></p><p>${biens === null ? "La liste des logements n'a pas pu être lue." : "Le client ajoute ses logements depuis son espace."}</p></div>`}
    </section>
    <section class="bo-panneau" data-panneau="messages" ${onglet === "messages" ? "" : "hidden"}><div data-messagerie></div></section>
    <section class="bo-panneau" data-panneau="compte" ${onglet === "compte" ? "" : "hidden"}>
      <div class="carte"><dl class="detail-demande" style="margin:0">
        <dt>Connexion</dt><dd>${compte.fournisseur === "google" ? "Google" : compte.fournisseur === "apple" ? "Apple" : "E-mail et mot de passe"}${compte.email_confirme === false ? " · e-mail pas encore confirmé" : ""}</dd>
        <dt>Créé le</dt><dd>${date(compte.cree_le)}</dd><dt>Message de bienvenue</dt><dd>${profil?.bienvenue_le ? `envoyé le ${date(profil.bienvenue_le)}` : "pas encore envoyé"}</dd><dt>Dernière visite</dt><dd>${date(compte.derniere_connexion)}</dd></dl></div>
      ${compte.role === "admin" ? `<p class="bo-pied">Compte administrateur : il ne peut pas être supprimé ici.</p>`
        : `<div class="bo-zone-danger"><div><b>Supprimer le compte</b><span>Efface le compte et ses données personnelles ; l'adresse e-mail pourra resservir. Ses demandes restent dans l'historique, sans nom.</span></div>
          <button type="button" class="bo-bouton-verre bo-danger" data-act="supprimer">Supprimer le compte</button></div>`}
    </section>`;
  const panneau = id => {
    vue.querySelectorAll("[data-onglet-fiche]").forEach(b => { const ok = b.dataset.ongletFiche === id; b.classList.toggle("choisi", ok); b.setAttribute("aria-selected", String(ok)); });
    vue.querySelectorAll("[data-panneau]").forEach(p => { p.hidden = p.dataset.panneau !== id; });
    if (id === "messages") vue.querySelector("#messagerie")?.setAttribute("open", "");
  };
  vue.querySelectorAll("[data-onglet-fiche]").forEach(b => b.onclick = () => panneau(b.dataset.ongletFiche));
  const personne = { id: compte.id, prenom: compte.prenom || nom };
  if (messagerie) messagerie(vue.querySelector("[data-messagerie]"), personne, onglet === "messages");
  vue.querySelectorAll("tr[data-demande]").forEach(tr => { tr.onclick = () => ouvrirDemande(dem.find(x => x.id === tr.dataset.demande)); tr.onkeydown = e => { if (e.key === "Enter") tr.onclick(); }; });
  const actions = {
    retour,
    ecrire: () => { panneau("messages"); if (messagerie) messagerie(vue.querySelector("[data-messagerie]"), personne, true); },
    supprimer: async () => {
      if (!await confirmerEnTapant({ titre: `Supprimer le compte de ${nom} ?`, texte: `Son profil, ses documents et ses logements seront effacés. C'est définitif.${dem.length ? ` Ses ${dem.length} demande(s) resteront dans l'historique, sans nom.` : ""}`, attendu: compte.email })) return;
      const { error } = await supabase.rpc("admin_supprimer_compte", { p_id: compte.id });
      if (error) { annoncer(`Suppression impossible : ${error.message}`, { erreur: true }); return; }
      annoncer(`Compte ${compte.email} supprimé`); apresSuppression();
    },
  };
  vue.querySelectorAll("[data-act]").forEach(b => b.addEventListener("click", e => { if (b.tagName === "A") return; e.preventDefault(); actions[b.dataset.act]?.(); }));
}
