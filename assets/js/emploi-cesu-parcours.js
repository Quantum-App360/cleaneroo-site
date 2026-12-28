// Emploi CESU, parties C et D (17/12/2026, accord de Michael) : les écrans du parcours complet.
//  - Salarié (dans son espace #/emploi-cesu) : candidater, choisir un créneau d'entretien, lire et signer le contrat,
//    pointer ses passages (ou les saisir après coup), prévenir d'une absence.
//  - Employeur (#/emploi-cesu/employeur) : publier une offre, voir les candidats, proposer un entretien puis le contrat,
//    confirmer ou corriger les heures, annuler un passage (l'heure reste due), récapitulatif du mois et déclaration au Cesu.
// Tout passe par les fonctions serveur de outils/base-cesu-parcours.sql, qui refont tous les contrôles.
// Cleaneroo n'est jamais l'employeur et ne verse aucun salaire. L'adresse du domicile n'est montrée qu'à la signature du contrat.
import { sansSiretAbsent, SANS_SIRET_ABSENT } from "./territoires.js";
import { supabase, session } from "./donnees.js";
import { REGLES, euros } from "./regles.js";
import { tr, traduire, LOCALE } from "./langue.js";
import { icone } from "./icones.js";
import { esc } from "./commun.js";
import { chercherAdresse } from "./cartes.js";
import { cesuPlancherNetC, cesuMois, cesuRecap, cesuTerritoireOk, CESU_TACHES, CESU_JOURS, CESU_MOMENTS, reglesDepuisServeur } from "./cesu.js";
import { cockpitEmployeur, blocDeclaration, blocCreditImpot, brancherOutilsEmployeur, compatibilite, blocCompatibilite,
  herosEmployeur, ongletsEspace, brancherOnglets, guideFin, brancherGuideFin, cockpitSalarie, blocPointage, lancerChrono, planningVivant, brancherPlanning, simulateurOffre } from "./emploi-cesu-outils.js";
import { MESSAGES_TESE, estTese, contratTexte, conventionTexte, fraisMerTexte, formulaireOffreTese, brancherOffreTese, formContratTese,
  brancherContratTese, blocMoisTese, blocDerogation, derogationRequise } from "./emploi-tese-employeur.js";
import { blocAgenda, brancherAgenda, blocDocuments, brancherDocuments, blocPilote, brancherPilote,
  brancherRemplacementsEmployeur, brancherRemplacementsSalarie } from "./emploi-pilote.js";
export { blocAgenda, blocDocuments, blocPilote } from "./emploi-pilote.js";
export const simulateur = (o, d) => simulateurOffre(o, d, REGLES);
export { herosSalarie, ongletsEspace, brancherOnglets, relevesSalarie, guideFin } from "./emploi-cesu-outils.js";

const rpc = async (nom, args = {}) => { const { data, error } = await supabase.rpc(nom, args); if (error) throw new Error(error.message); return data; };
const JOURS = Object.fromEntries(CESU_JOURS), TACHES = Object.fromEntries(CESU_TACHES);
const heures = min => { const h = Math.floor(min / 60), m = Math.round(min % 60); return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`; };
const dateJour = d => new Date(String(d).length === 10 ? d + "T12:00:00" : d).toLocaleDateString(LOCALE || "fr-FR", { weekday: "long", day: "numeric", month: "long" });
const dateHeure = d => new Date(d).toLocaleString(LOCALE || "fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const moisAn = d => new Date(d + "T12:00:00").toLocaleDateString(LOCALE || "fr-FR", { month: "long", year: "numeric" });
const aujourdhui = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const unite = x => tr(estTese(x) ? "brut par heure" : "net par heure");
const pastille = (texte, ton = "") => `<span class="cesu-pastille ${ton}">${tr(texte)}</span>`;

const MESSAGES = {
  ferme: "Ce service n'est pas encore ouvert.", territoire: "Le CESU n'est pas encore disponible dans votre territoire (Mayotte, Saint-Barthélemy, Saint-Martin, Saint-Pierre-et-Miquelon).",
  sous_plancher: "Le salaire est inférieur au minimum légal.", heures: "Entre 2 h et 7 h par semaine, par demi-heure.", retard_salaire: "Un salaire est signalé non reçu par votre salarié(e) : vos nouvelles offres sont suspendues jusqu'à sa confirmation.", trop_offres: "Trois offres au plus en même temps.",
  numero_secu: "N'écrivez jamais de numéro de sécurité sociale.", profil: "Votre profil doit d'abord être validé.", introuvable: "Cette action n'est plus possible : rechargez la page.",
  etat: "Cette action n'est plus possible : rechargez la page.", champs: "Indiquez au moins un créneau à venir et le lieu ou le numéro de téléphone.",
  creneau: "Ce créneau n'est plus disponible.", jours: "Indiquez au moins un jour de travail.", date: "La date ne peut pas être passée.",
  adresse: "Indiquez l'adresse complète.", jour: "Ce passage ne peut pas être pointé aujourd'hui.", minutes: "Indiquez une durée entre 15 minutes et 12 heures.",
  motif: "Indiquez la durée réelle et la raison de la correction.", texte: "Entre 10 et 300 caractères.", usage_logement: "Indiquez s'il s'agit de votre résidence principale ou secondaire.",
  coupe: "Ce service n'est pas encore ouvert.", essai: "La période d'essai est terminée : choisissez une autre situation.", type: "Cette situation ne correspond pas à votre rôle.",
  horaires_mineur: "Avec un(e) salarié(e) de 16 ou 17 ans : horaires entre 6 h et 22 h, 8 h par jour au plus.",
};
const message = (code, tese = false) => tr((tese && MESSAGES_TESE[code]) || MESSAGES[code] || MESSAGES_TESE[code] || "Le service est momentanément indisponible. Réessayez dans quelques minutes.");
async function agir(bouton, appel, apres, tese = false) {
  const zone = bouton.closest("[data-zone]") || bouton.parentElement, err = zone.querySelector("[data-erreur]");
  bouton.disabled = true; if (err) err.hidden = true;
  try {
    const r = await appel();
    const code = typeof r === "string" ? r : r?.erreur || (r?.ok ? "ok" : "ok");
    if (code !== "ok") throw new Error(code);
    await apres(r);
  } catch (x) {
    bouton.disabled = false;
    if (err) { err.hidden = false; err.textContent = message(x.message, tese); } else alert(message(x.message, tese));
  }
}

/* ====================================================================== Cesu+ (28/12/2026) */
/** Cesu+ confirmé par les deux parties (contrat CESU) ; tant qu'il en manque une, les passages restent « à confirmer ». Fonction pure, testée. */
export const cesuPlusComplet = c => !c || estTese(c) || (!!c.cesu_plus_employeur_le && !!c.cesu_plus_salarie_le);
function blocCesuPlus(c, role) {
  if (estTese(c) || !["EN_COURS", "A_SIGNER"].includes(c.statut) || cesuPlusComplet(c)) return "";
  const moi = role === "employeur" ? c.cesu_plus_employeur_le : c.cesu_plus_salarie_le;
  const ligne = (nom, ok) => `<li class="${ok ? "fait" : ""}">${tr(nom)} : ${tr(ok ? "confirmé" : "à confirmer")}</li>`;
  return `<div class="cesu-plus" data-zone><b>${tr("Cesu+ à confirmer avant le premier passage")}</b>
    <p class="petit">${tr("Avec Cesu+, l'Urssaf prélève l'employeur et verse le salaire. Chacun confirme ici l'avoir activé pour ce contrat ; Cleaneroo ne verse aucun salaire.")}</p>
    <ul class="cesu-plus-etapes">${ligne("Employeur", !!c.cesu_plus_employeur_le)}${ligne(role === "employeur" ? "Salarié(e)" : "Vous", !!c.cesu_plus_salarie_le)}</ul>
    ${moi ? "" : `<button class="bouton" data-cesu-plus="${c.id}">${tr(role === "employeur" ? "J'ai activé Cesu+ pour ce contrat" : "Cesu+ est activé pour ce contrat")}</button>`}
    <p class="erreur" data-erreur hidden></p></div>`;
}

/* ====================================================================== salarié */

/** Blocs du parcours dans l'accueil de l'espace salarié (appelé par ecranAccueil d'emploi-cesu.js). */
export function blocsSalarie(d, partie = "tout") {
  const aSigner = (d.contrats || []).filter(c => c.statut === "A_SIGNER");
  const cand = (d.candidatures || []).filter(k => !["ACCEPTEE", "REFUSEE"].includes(k.statut) || Date.now() - new Date(k.cree_le) < 30 * 864e5);
  const auj = aujourdhui(), passages = d.passages || [];
  const duJour = passages.filter(v => v.date === auj && ["PREVU", "FERIE", "EN_COURS"].includes(v.statut));
  const aSaisir = passages.filter(v => v.date < auj && ["PREVU", "EN_COURS"].includes(v.statut));
  const aVenir = passages.filter(v => v.date > auj).slice(0, 6);
  const contratDe = id => (d.contrats || []).find(c => c.id === id);
  const T = x => partie === "tout" || partie === x;
  return `${partie === "tout" && (d.contrats || []).some(c => c.statut === "EN_COURS") ? cockpitSalarie(d) : ""}
    ${!T("aujourdhui") ? "" : aSigner.map(c => `<div class="carte cesu-contrat" data-zone>
      <h2 class="titre-section">${icone("document", { tuile: true })}${tr("Contrat de travail à signer")}</h2>
      <p>${esc(estTese(c) ? c.entreprise_nom || "" : c.employeur || "")}${estTese(c) ? ` · ${contratTexte(c)}` : ""} · ${heures(c.minutes_semaine)} ${tr(c.rythme === "quinzaine" ? "une semaine sur deux" : "par semaine")} · ${euros(c.salaire_net_c)} ${unite(c)} · ${tr("à partir du")} ${dateJour(c.date_debut)}</p>
      <details><summary>${tr("Lire le contrat")}</summary><pre class="cesu-texte-contrat">${esc(c.texte_fige || "")}</pre></details>
      ${blocDerogation(c)}
      <label class="champ"><span>${tr("Votre adresse (elle figure sur le contrat)")}</span><input data-adresse maxlength="300" autocomplete="street-address"></label>
      <label class="case"><input type="checkbox" data-lu> <span>${tr("J'ai lu le contrat et je le signe électroniquement.")}</span></label>
      <p class="erreur" data-erreur hidden></p>
      <div class="cesu-boutons"><button class="bouton plein" data-signer="${c.id}">${tr("Signer le contrat")}</button>
        <button class="bouton secondaire" data-refuser-contrat="${c.id}">${tr("Ne pas signer")}</button></div></div>`).join("")}
    ${!T("aujourdhui") ? "" : (d.contrats || []).map(c => blocCesuPlus(c, "salarie")).join("")}
    ${partie === "tout" ? `<h2 class="titre-section">${icone("calendrier", { tuile: true })}${tr("Mes passages")}</h2>` : ""}
    ${T("aujourdhui") && partie === "tout" ? duJour.map(v => blocPointage(v, contratDe(v.contrat_id))).join("") : ""}
    ${!T("aujourdhui") ? "" : aSaisir.map(v => `<div class="carte cesu-passage" data-zone><b>${dateJour(v.date)}</b> · ${esc(v.employeur || "")} · ${tr("prévu")} ${heures(v.minutes_prevues)}
      <p class="petit">${tr("Pas pointé : indiquez la durée réellement travaillée (7 jours au plus après le passage).")}</p>
      <div class="cesu-boutons"><select data-duree>${Array.from({ length: 24 }, (_, i) => (i + 1) * 30).map(m => `<option value="${m}"${m === v.minutes_prevues ? " selected" : ""}>${heures(m)}</option>`).join("")}</select>
        <button class="bouton" data-saisir="${v.id}">${tr("Envoyer")}</button></div><p class="erreur" data-erreur hidden></p></div>`).join("")}
    ${T("planning") && (d.passages || []).length ? planningVivant(d) : ""}
    ${!T("planning") ? "" : aVenir.length ? `<ul class="cesu-liste">${aVenir.map(v => `<li data-zone>${dateJour(v.date)} · ${v.debut || ""} · ${heures(v.minutes_prevues)} · ${esc(v.employeur || "")}
        ${v.statut === "PREVU" && !cesuPlusComplet(contratDe(v.contrat_id)) ? pastille("À confirmer (Cesu+)", "or") : ""}
        ${v.statut === "FERIE" ? pastille("Jour férié", "or") : v.statut !== "PREVU" ? pastille(LIBELLE_PASSAGE[v.statut] || v.statut, "doux")
        : `<button class="lien-bouton" data-absence="${v.id}">${tr("Je ne pourrai pas venir")}</button>`}<p class="erreur" data-erreur hidden></p></li>`).join("")}</ul>`
      : !duJour.length && !aSaisir.length ? `<p class="petit">${tr("Aucun passage prévu pour l'instant.")}</p>` : ""}
    ${T("candidatures") && cand.length ? `<h2 class="titre-section">${icone("message", { tuile: true })}${tr("Mes candidatures")}</h2>
      ${cand.map(k => `<div class="carte" data-zone><b>${esc(estTese(k) ? k.entreprise_nom || "" : k.ville || "")}</b> <span class="petit">${estTese(k) ? `${esc(k.ville || "")} · ` : ""}${esc(k.code_postal || "")}</span> · ${heures(k.minutes_semaine)} · ${euros(k.salaire_demande_c)} ${unite(k)}
        ${pastille(LIBELLE_CANDIDATURE[k.statut] || k.statut, k.statut === "REFUSEE" ? "doux" : "")}
        ${k.statut === "ENTRETIEN_PROPOSE" ? `<p>${tr("Entretien proposé")} ${tr(k.entretien_mode === "telephone" ? "par téléphone" : estTese(k) ? "sur place" : "au domicile")} : ${tr("choisissez un créneau.")}</p>
          <div class="cesu-boutons">${(k.entretien_creneaux || []).map(x => `<button class="bouton" data-creneau="${esc(x)}" data-cand="${k.id}">${dateHeure(x)}</button>`).join("")}</div>` : ""}
        ${k.statut === "ENTRETIEN_CONFIRME" || k.statut === "CONTRAT_PROPOSE" ? `<p>${tr("Entretien :")} <b>${dateHeure(k.entretien_retenu)}</b>, ${tr(k.entretien_mode === "telephone" ? "par téléphone" : estTese(k) ? "sur place" : "au domicile")} : ${esc(k.entretien_lieu || "")}</p>` : ""}
        ${["ENVOYEE", "ENTRETIEN_PROPOSE", "ENTRETIEN_CONFIRME"].includes(k.statut) ? `<p><button class="lien-bouton" data-retirer="${k.id}">${tr("Retirer ma candidature")}</button></p>` : ""}
        <p class="erreur" data-erreur hidden></p></div>`).join("")}` : ""}`;
}
const LIBELLE_CANDIDATURE = { ENVOYEE: "Envoyée", ENTRETIEN_PROPOSE: "Entretien proposé", ENTRETIEN_CONFIRME: "Entretien confirmé", CONTRAT_PROPOSE: "Contrat proposé",
  ACCEPTEE: "Embauché(e)", REFUSEE: "Non retenue", RETIREE: "Retirée" };
const LIBELLE_PASSAGE = { PREVU: "Prévu", EN_COURS: "En cours", A_CONFIRMER: "À confirmer", CONFIRME: "Confirmé", CORRIGE: "Corrigé", DESACCORD: "Désaccord",
  ANNULE_DU: "Annulé, payé", ABSENCE_PREVUE: "Absence prévue", ABSENCE_SALARIE: "Absent(e)", FERIE: "Jour férié" };

/** Branche les boutons des blocs salarié et des offres (candidater). */
export function brancherSalarie(vue, d, recharger) {
  lancerChrono(vue); brancherPlanning(vue, d); brancherGuideFin(vue, rpc, recharger, message); brancherFinTese(vue, recharger); brancherAgenda(vue); brancherDocuments(vue, d.mois || [], "salarie");
  brancherPilote(vue, d, "salarie").catch(() => {}); brancherRemplacementsSalarie(vue, recharger, agir).catch(() => {});
  vue.querySelectorAll("[data-ouvrir-fin]").forEach(b => b.onclick = () => { const x = b.closest("li, [data-zone]").querySelector("[data-boite-fin]"); x.hidden = !x.hidden; });
  const R2 = d.plancher_net_c || cesuPlancherNetC();
  vue.querySelectorAll("[data-candidater]").forEach(b => b.onclick = () => {
    const carte = b.closest(".carte"), propose = Number(b.dataset.salaire), tese = !!b.dataset.tese;
    if (carte.querySelector("[data-cand-form]")) return;
    carte.insertAdjacentHTML("beforeend", `<div data-cand-form data-zone class="cesu-cand-form">
      <label class="champ"><span>${tr(tese ? "Mon salaire brut par heure" : "Mon salaire net par heure")}</span><input type="number" step="${tese ? "0.01" : "0.10"}" min="${((tese ? propose : R2) / 100).toFixed(2)}" value="${(Math.max(propose, tese ? 0 : R2) / 100).toFixed(2)}" data-salaire-cand></label>
      <label class="champ"><span>${tr("Un mot pour l'employeur (facultatif)")}</span><textarea maxlength="300" rows="2" data-message-cand></textarea></label>
      <p class="petit muet">${tr("Votre prénom, votre expérience et votre présentation sont transmis. Votre numéro n'est donné qu'après la confirmation d'un entretien.")}</p>
      <p class="erreur" data-erreur hidden></p><button class="bouton plein" data-envoyer-cand>${tr("Envoyer ma candidature")}</button></div>`);
    traduire(carte);
    carte.querySelector("[data-envoyer-cand]").onclick = e => agir(e.currentTarget, () => rpc("cesu_candidater", { p_offre: b.dataset.candidater,
      p_salaire_c: Math.round(Number(carte.querySelector("[data-salaire-cand]").value) * 100), p_message: carte.querySelector("[data-message-cand]").value.trim() }), recharger, tese);
  });
  vue.querySelectorAll("[data-creneau]").forEach(b => b.onclick = () => agir(b, () => rpc("cesu_confirmer_entretien", { p_id: b.dataset.cand, p_creneau: b.dataset.creneau }), recharger));
  vue.querySelectorAll("[data-retirer]").forEach(b => b.onclick = () => confirm(tr("Retirer cette candidature ?")) && agir(b, () => rpc("cesu_retirer_candidature", { p_id: b.dataset.retirer }), recharger));
  vue.querySelectorAll("[data-signer]").forEach(b => b.onclick = () => {
    const z = b.closest("[data-zone]"), err = z.querySelector("[data-erreur]");
    if (!z.querySelector("[data-lu]").checked) { err.hidden = false; err.textContent = tr("Cochez la case pour signer."); return; }
    const c = (d.contrats || []).find(x => x.id === b.dataset.signer), motif = z.querySelector("[data-derog]:checked")?.value;
    if (c && derogationRequise(c) && !motif) { err.hidden = false; err.textContent = message("derogation", true); return; }
    agir(b, async () => {
      if (motif) { const r = await rpc("tese_derogation_24h", { p_contrat: b.dataset.signer, p_motif: motif }); if (r !== "ok") return r; }
      return rpc("cesu_signer_contrat", { p_contrat: b.dataset.signer, p_adresse_salarie: z.querySelector("[data-adresse]").value.trim() });
    }, recharger, !!c && estTese(c));
  });
  vue.querySelectorAll("[data-refuser-contrat]").forEach(b => b.onclick = () => confirm(tr("Ne pas signer ce contrat ? L'employeur sera prévenu.")) && agir(b, () => rpc("cesu_refuser_contrat", { p_contrat: b.dataset.refuserContrat }), recharger));
  vue.querySelectorAll("[data-cesu-plus]").forEach(b => b.onclick = () => agir(b, () => rpc("cesu_confirmer_cesu_plus", { p_contrat: b.dataset.cesuPlus }), recharger));
  vue.querySelectorAll("[data-salaire-recu]").forEach(b => b.onclick = () => { const oui = b.dataset.recuOui === "1";
    if (!confirm(tr(oui ? "Confirmez-vous avoir reçu ce salaire ?" : "Vous n'avez pas reçu ce salaire ? Votre employeur sera prévenu aujourd'hui."))) return;
    agir(b, () => rpc("cesu_salaire_recu", { p_contrat: b.dataset.salaireRecu, p_mois: b.dataset.mois, p_recu: oui }), recharger); });
  vue.querySelectorAll("[data-pointer]").forEach(b => b.onclick = () => agir(b, () => rpc("cesu_pointer", { p_passage: b.dataset.pointer, p_moment: b.dataset.moment }), recharger));
  vue.querySelectorAll("[data-saisir]").forEach(b => b.onclick = () => agir(b, () => rpc("cesu_saisir_passage", { p_passage: b.dataset.saisir,
    p_minutes: Number(b.closest("[data-zone]").querySelector("[data-duree]").value), p_motif: "" }), recharger));
  vue.querySelectorAll("[data-absence]").forEach(b => b.onclick = () => {
    const motif = prompt(tr("Prévenez votre employeur : pourquoi ne pourrez-vous pas venir ?"));
    if (motif === null) return;
    agir(b, () => rpc("cesu_annuler_passage", { p_passage: b.dataset.absence, p_type: "salarie", p_motif: motif.trim() }), recharger);
  });
}

/** Bouton « Arrêter le suivi » d'un contrat TESE (employeur ou salarié). */
export function brancherFinTese(vue, recharger) {
  vue.querySelectorAll("[data-fin-tese]").forEach(b => b.onclick = () => {
    const date = b.closest(".czf").querySelector("[data-fin-tese-date]").value;
    if (!date) { alert(tr("Indiquez la date de fin du contrat.")); return; }
    confirm(tr("Arrêter le suivi de ce contrat ? Les passages après cette date seront retirés.")) && agir(b, () => rpc("cesu_finir_contrat", { p_contrat: b.dataset.finTese, p_date_fin: date, p_motif: "", p_type: "autre" }), recharger, true);
  });
}

/* ====================================================================== employeur */

let R = REGLES;
/** Frais de mise en relation (paiement à la signature du contrat, 17/12/2026) : page de paiement sécurisée Stripe. */
async function payerFrais(contrat) {
  const { data, error } = await supabase.functions.invoke("paiement-emploi", { body: { action: "creer", contrat } });
  if (error || !data?.url) throw new Error(data?.erreur || "service");
  location.href = data.url;
}
async function retourPaiement() {
  const s = new URLSearchParams(location.search).get("paiement_emploi");
  if (!s) return;
  await supabase.functions.invoke("paiement-emploi", { body: { action: "verifier", session: s } }).catch(() => null);
  history.replaceState(null, "", location.pathname + location.hash);
}
export async function pageEmployeurCesu(vue) {
  const ici = location.hash;
  const s = await session().catch(() => null);
  if (location.hash !== ici) return;
  if (!s) { vue.innerHTML = `<section class="bloc"><div class="etroit"><h1>${tr("Employer un(e) salarié(e) à domicile")}</h1><div class="trait-corail"></div>
    <p>${tr("Connectez-vous pour publier une offre.")}</p><p><a class="bouton" href="#/compte">${tr("Se connecter")}</a></p></div></section>`; traduire(vue); return; }
  const [ouvertCesu, ouvertTese] = await Promise.all([rpc("cesu_ouvert").catch(() => false), rpc("tese_embauche_ok").catch(() => false)]);
  const ouvert = ouvertCesu || ouvertTese;
  if (!ouvert) { vue.innerHTML = `<section class="bloc"><div class="etroit"><h1>${tr("Employer un(e) salarié(e) à domicile")}</h1><div class="trait-corail"></div>
    <p>${tr("Bientôt : vous pourrez trouver ici un(e) salarié(e) pour l'entretien régulier de votre domicile, déclaré(e) avec le Cesu.")}</p></div></section>`; traduire(vue); return; }
  await retourPaiement();
  await rpc("cesu_rafraichir").catch(() => {});
  const [d, p] = await Promise.all([rpc("cesu_espace_employeur"), rpc("cesu_parametres").catch(() => null)]);
  if (location.hash !== ici) return;
  if (p) R = reglesDepuisServeur(p);
  const recharger = () => pageEmployeurCesu(vue);
  const offres = d?.offres || [], contrats = d?.contrats || [], passages = d?.passages || [], mois = d?.mois || [];
  const contratDe = id => contrats.find(c => c.id === id);
  mois.forEach(m => { m.dispositif = contratDe(m.contrat_id)?.dispositif || "CESU"; });
  contrats.forEach(c => { c.code_postal = offres.find(o => o.id === c.offre_id)?.code_postal || ""; });
  const moisCesu = mois.filter(m => !estTese(m)), contratsCesu = contrats.filter(c => !estTese(c));
  const peutCesu = d?.cesu !== false && ouvertCesu, peutTese = !!(d?.tese ?? ouvertTese);
  const formulaires = peutCesu && peutTese ? `<div class="czo-choix" role="radiogroup" aria-label="${esc(tr("Vous employez en tant que"))}">
      <label class="case"><input type="radio" name="qui-emploie" value="cesu" checked> <span>${tr("Particulier, à mon domicile (CESU)")}</span></label>
      <label class="case"><input type="radio" name="qui-emploie" value="tese"> <span>${tr("Établissement ou entreprise (TESE)")}</span></label></div>
      <div data-form-dispositif="cesu">${formulaireOffre()}</div><div data-form-dispositif="tese" hidden>${formulaireOffreTese(d?.smic_brut_c || 0)}</div>`
    : peutTese ? formulaireOffreTese(d?.smic_brut_c || 0) : formulaireOffre();
  const auj = aujourdhui();
  const aConfirmer = passages.filter(v => v.statut === "A_CONFIRMER");
  const aVenir = passages.filter(v => v.date >= auj && v.statut === "PREVU").slice(0, 8);
  const enCours = contrats.filter(c => c.statut === "EN_COURS");
  const candidats = offres.flatMap(o => o.candidatures || []).filter(k => ["ENVOYEE", "ENTRETIEN_CONFIRME"].includes(k.statut)).length;
  const actif = enCours.length ? "mois" : "recrutement";
  const panneau = (id, html) => `<div class="czp" data-onglet-panneau="${id}"${id === actif ? "" : " hidden"}>${html}</div>`;
  const vide = t => `<p class="czp-vide">${tr(t)}</p>`;
  vue.innerHTML = `<section class="bloc cesu-employeur cz-page"><div class="etroit">
    ${herosEmployeur(d || {}, R)}
    <div data-chemin="${d?.tese && d?.cesu === false ? "pro" : "particulier"}"></div>
    ${ongletsEspace([["mois", "Ce mois-ci", aConfirmer.length + mois.filter(m => m.statut === "A_DECLARER" || m.statut === "EN_RETARD").length],
      ["salaries", "Mes salariés"], ["recrutement", "Recrutement", candidats], ["impots", "Impôts"]], actif)}
    ${panneau("mois", `${blocPilote()}<div data-remplacements></div>
      ${aConfirmer.length ? `<h2 class="czp-titre">${tr("Heures à confirmer")}</h2>
        ${aConfirmer.map(v => `<div class="czp-ligne" data-zone><div><b>${dateJour(v.date)}</b><span>${esc(v.salarie || "")} · ${heures(v.minutes_retenues || 0)} ${tr("travaillées")} (${tr("prévu")} ${heures(v.minutes_prevues)})${v.origine === "saisie_salarie" ? ` · ${tr("saisi après coup")}` : ""}</span>
          <small>${tr("Sans réponse sous 72 h, les heures sont comptées comme confirmées.")}</small></div>
          <div class="cesu-boutons"><button class="bouton plein" data-confirmer="${v.id}">${tr("Je confirme")}</button>
          <button class="bouton secondaire" data-corriger="${v.id}" data-min="${v.minutes_retenues || 0}">${tr("Corriger")}</button></div><p class="erreur" data-erreur hidden></p></div>`).join("")}` : ""}
      ${mois.filter(m => m.statut !== "DECLARE" && m.statut !== "EN_COURS").map(m => blocMois(m)).join("")}
      <h2 class="czp-titre">${tr("Prochains passages")}</h2>
      ${aVenir.length ? `<ul class="czp-liste">${aVenir.map(v => `<li data-zone><b>${dateJour(v.date)}</b><span>${v.debut || ""} · ${heures(v.minutes_prevues)} · ${esc(v.salarie || "")}</span>
        <button class="lien-bouton" data-annuler="${v.id}">${tr("Annuler ce passage")}</button><p class="erreur" data-erreur hidden></p></li>`).join("")}</ul>`
        : vide(enCours.length ? "Aucun passage dans les trois prochaines semaines." : "Les passages apparaîtront ici dès qu'un contrat sera signé.")}`)}
    ${panneau("salaries", contrats.length ? contrats.map(blocContratEmployeur).join("") + (enCours.length ? blocAgenda() : "") : vide("Aucun salarié pour l'instant. Commencez par l'onglet Recrutement."))}
    ${panneau("recrutement", `${offres.length ? offres.map(blocOffre).join("") : ""}
      <h2 class="czp-titre">${tr(offres.length ? "Publier une autre offre" : "Publier une offre")}</h2>${formulaires}`)}
    ${panneau("impots", `${contratsCesu.length ? blocCreditImpot({ ...d, contrats: contratsCesu, mois: moisCesu }, R) : vide(contrats.length ? "Le crédit d'impôt concerne seulement les emplois à domicile déclarés au Cesu. Avec le TESE, le salaire et les cotisations sont des charges de votre établissement." : "Le crédit d'impôt s'affichera dès le premier mois déclaré.")}
      ${blocDocuments(mois, "employeur")}
      ${mois.length ? `<h2 class="czp-titre">${tr("Tous les mois")}</h2>${mois.map(m => blocMois(m)).join("")}` : ""}`)}
  </div></section>`;
  traduire(vue);
  import("./emploi-chemin.js").then(m => m.brancherChemin(vue)).catch(() => {});   // le chemin, pas à pas (17/12/2026)
  brancherEmployeur(vue, d, recharger);
  brancherOutilsEmployeur(vue, d || {}, R);
  brancherOnglets(vue, "cleaneroo-cesu-onglet-employeur");
}

function blocMois(m) {
  if (estTese(m)) return blocMoisTese(m, { moisAn, pastille, blocDeclaration: null });
  const r = cesuRecap({ netC: m.salaire_net_c, minutesEffectuees: m.minutes_effectuees, minutesDues: m.minutes_dues }, R);
  const etat = m.paye_le ? ["Payé", "vert"] : ({ EN_COURS: ["Mois en cours", ""], A_DECLARER: ["À déclarer", "or"], EN_RETARD: ["Déclaration en retard", "corail"], DECLARE: ["Déclaré, en attente de paiement", "or"] }[m.statut] || [m.statut, ""]);
  const aFaire = m.statut === "A_DECLARER" || m.statut === "EN_RETARD";
  return `<article class="czm${aFaire ? " a-faire" : ""}" data-zone>
    <div class="czm-tete"><h3>${moisAn(m.mois)}<span> · ${esc(m.salarie || "")}</span></h3>${pastille(etat[0], etat[1])}</div>
    <dl class="czm-chiffres">
      <div><dt>${tr("Heures")}</dt><dd>${heures(m.minutes_effectuees + m.minutes_dues)}</dd>${m.minutes_dues ? `<small>${tr("dont")} ${heures(m.minutes_dues)} ${tr("dues non travaillées")}</small>` : ""}</div>
      <div><dt>${tr("Salaire net à verser")}</dt><dd>${euros(m.net_total_c)}</dd></div>
      <div><dt>${tr("Coût avec cotisations")}</dt><dd>${euros(m.cout_estime_c)}</dd></div>
      <div><dt>${tr("Après crédit d'impôt")}</dt><dd class="vert">${euros(m.cout_estime_c - Math.round(m.cout_estime_c / 2))}</dd></div>
    </dl>
    ${aFaire ? `${blocDeclaration(m)}<button class="bouton plein" data-declarer="${m.contrat_id}" data-mois="${m.mois}">${tr("J'ai déclaré ce mois")}</button>` : ""}
    ${m.non_recu_le && !m.paye_le ? `<div class="czm-alerte"><b>${tr("Votre salarié(e) indique ne pas avoir reçu ce salaire.")}</b>
      <p>${tr("Vérifiez votre déclaration et votre versement aujourd'hui. Vos nouvelles offres sont suspendues jusqu'à sa confirmation.")}</p></div>` : ""}
    ${m.statut === "DECLARE" ? m.paye_le ? `<p class="czm-paye">${tr(m.paye_indique_par === "salarie" ? "Salaire payé : réception confirmée par votre salarié(e)." : "Salaire payé.")}</p>`
      : m.verse_indique_le ? `<p class="czm-note">${tr("Versement indiqué le")} ${new Date(m.verse_indique_le + "T12:00:00").toLocaleDateString(LOCALE || "fr-FR")}. ${tr("En attente de la confirmation de votre salarié(e) : seule sa réponse ferme le mois.")}</p>`
      : `<p class="czm-note">${tr("Déclaré à l'Urssaf. Si vous payez par virement, versez le salaire puis indiquez-le ici ; avec Cesu+, l'Urssaf s'en charge.")}</p>
        <button class="bouton plein" data-paye="${m.contrat_id}" data-mois="${m.mois}">${tr("J'ai payé le salaire")}</button>` : ""}
    <p class="czm-note">${tr("Estimation : les cotisations exactes sont calculées par l'Urssaf. Frais de service Cleaneroo :")} ${euros(m.frais_c || r.fraisC)}.</p>
    <p class="erreur" data-erreur hidden></p></article>`;
}

/** Fin d'un contrat TESE : pas de guide chiffré (les règles dépendent de la convention de l'établissement). */
export function finTese(c) {
  return `<div class="czf"><p>${tr(c.type_contrat === "CDD_SAISONNIER"
    ? "Le CDD saisonnier prend fin automatiquement à la date prévue. Avant cette date, il ne peut être rompu que dans les cas prévus par la loi (accord des deux parties, faute grave, embauche en CDI ailleurs, force majeure ou inaptitude)."
    : "Pour un CDI, la démission ou le licenciement suivent le Code du travail et la convention collective de l'établissement (préavis, procédure, indemnités).")}
    ${tr("Ces règles dépendent de votre situation : renseignez-vous auprès de votre conseil, de l'Urssaf ou de service-public.fr. Cleaneroo n'est pas partie au contrat.")}</p>
    <p class="petit muet">${tr("Quand le contrat est terminé, indiquez-le ici pour arrêter le suivi des heures.")}</p>
    <label class="champ"><span>${tr("Date de fin du contrat")}</span><input type="date" data-fin-tese-date min="${aujourdhui()}"></label>
    <button class="bouton" data-fin-tese="${c.id}">${tr("Arrêter le suivi de ce contrat")}</button></div>`;
}

function blocContratEmployeur(c) {
  const st = { A_PAYER: ["En attente du paiement des frais", "corail"], A_SIGNER: ["En attente de signature", "or"], EN_COURS: ["En cours", "vert"], SUIVI_ARRETE: ["Suivi arrêté", "doux"], TERMINE: ["Terminé", "doux"] }[c.statut] || [c.statut, ""];
  return `<div class="carte" data-zone><b>${esc(c.salarie || "")}</b> ${pastille(st[0], st[1])}${estTese(c) ? ` ${pastille("TESE", "doux")}` : ""}
    ${estTese(c) ? `<p class="petit">${esc(c.entreprise_nom || "")} · ${contratTexte(c)} · ${esc(conventionTexte(c))}</p>` : ""}
    <p>${heures(c.minutes_semaine)} ${tr(c.rythme === "quinzaine" ? "une semaine sur deux" : "par semaine")} · ${euros(c.salaire_net_c)} ${unite(c)} · ${tr("depuis le")} ${dateJour(c.date_debut)}
      ${c.date_fin ? ` · ${tr("fin le")} ${dateJour(c.date_fin)}` : ""}${c.telephone && c.statut === "EN_COURS" ? ` · ${esc(c.telephone)}` : ""}</p>
    ${c.fin_essai && c.statut === "EN_COURS" ? `<p class="petit">${tr("Fin de la période d'essai :")} ${dateJour(c.fin_essai)}</p>` : ""}
    <details><summary>${tr("Lire le contrat")}</summary><pre class="cesu-texte-contrat">${esc(c.texte_fige || "")}</pre></details>
    ${blocCesuPlus(c, "employeur")}
    ${c.statut === "A_PAYER" ? `<p class="petit">${tr("Le contrat part au salarié dès le paiement des frais de mise en relation, par carte sur la page sécurisée Stripe. Votre carte est gardée par Stripe pour les frais de service mensuels.")} <a href="#/paiements/employeur">${tr("Paiements : le pas à pas")} ›</a></p>
      <button class="bouton plein" data-payer-frais="${c.id}">${tr("Payer les frais et envoyer le contrat")} (${estTese(c) ? fraisMerTexte(c.code_postal) : euros(R.CESU_FRAIS_MER_C)})</button>` : ""}
    ${c.statut === "EN_COURS" && estTese(c) && c.signe_salarie_le && new Date(c.date_debut) > new Date() ? `<p class="petit">${tr("Avant le premier jour : faites la déclaration préalable à l'embauche dans votre espace TESE (letese.urssaf.fr).")}</p>` : ""}
    ${c.statut === "EN_COURS" ? `<div class="cesu-boutons"><button class="lien-bouton" data-recommander="${c.id}">${tr("Écrire une recommandation")}</button>
      <button class="lien-bouton" data-ouvrir-fin>${tr("Mettre fin au contrat")}</button></div><div data-boite-fin hidden>${estTese(c) ? finTese(c) : guideFin(c, "employeur", R)}</div>` : ""}
    <p class="erreur" data-erreur hidden></p></div>`;
}

function blocOffre(o) {
  const st = { PUBLIEE: ["Publiée", "vert"], SUSPENDUE: ["Suspendue", "or"], POURVUE: ["Pourvue", "doux"], FERMEE: ["Fermée", "doux"] }[o.statut] || [o.statut, ""];
  const cands = o.candidatures || [];
  return `<div class="carte cesu-offre" data-zone><b>${esc(estTese(o) ? o.entreprise_nom : o.ville)}</b> <span class="petit">${estTese(o) ? `${esc(o.ville)} · ` : ""}${esc(o.code_postal)}</span> ${pastille(st[0], st[1])}${estTese(o) ? ` ${pastille("TESE", "doux")}` : ""}
    <p>${estTese(o) ? `${contratTexte(o)} · ` : ""}${heures(o.minutes_semaine)} ${tr(o.rythme === "quinzaine" ? "une semaine sur deux" : "par semaine")} · ${euros(o.salaire_propose_c)} ${unite(o)}</p>
    ${o.statut === "PUBLIEE" || o.statut === "SUSPENDUE" ? `<div class="cesu-boutons">
      <button class="lien-bouton" data-statut-offre="${o.id}" data-statut="${o.statut === "PUBLIEE" ? "SUSPENDUE" : "PUBLIEE"}">${tr(o.statut === "PUBLIEE" ? "Suspendre" : "Republier")}</button>
      <button class="lien-bouton" data-statut-offre="${o.id}" data-statut="FERMEE">${tr("Fermer l'offre")}</button></div>` : ""}
    <p class="erreur" data-erreur hidden></p>
    ${cands.length ? `<h3>${tr("Candidatures")} (${cands.length})</h3>${cands.map(k => blocCandidat(k, o)).join("")}`
      : o.statut === "PUBLIEE" ? `<p class="petit">${tr(estTese(o) ? "Aucune candidature pour l'instant : les Cleaners validés près de chez vous, qui acceptent les employeurs professionnels, voient votre offre." : "Aucune candidature pour l'instant : les salariés validés près de chez vous voient votre offre.")}</p>` : ""}</div>`;
}

function blocCandidat(k, o) {
  const fini = ["REFUSEE", "ACCEPTEE"].includes(k.statut);
  return `<div class="cesu-candidat${fini ? " fini" : ""}" data-zone>
    ${!fini ? blocCompatibilite(compatibilite(o, k)) : ""}
    <b>${esc(k.prenom || "")}</b> ${pastille(LIBELLE_CANDIDATURE[k.statut] || k.statut, k.statut === "REFUSEE" ? "doux" : "")}${k.km != null ? ` <span class="petit">· ${k.km} km</span>` : ""}${k.mineur ? ` ${pastille("16-17 ans", "or")}` : ""}
    <p class="petit">${esc(k.ville || "")} · ${k.experience_ans ? `${k.experience_ans} ${tr("ans d'expérience")}` : tr("Débutant(e)")}${k.a_references ? ` · ${tr("a des références")}` : ""} · ${euros(k.salaire_demande_c)} ${tr(estTese(o) ? "brut par heure demandé" : "net par heure demandé")}</p>
    ${k.taches?.length ? `<p class="petit">${k.taches.map(x => tr(TACHES[x] || x)).join(", ")}</p>` : ""}
    ${k.presentation ? `<p>« ${esc(k.presentation)} »</p>` : ""}${k.message ? `<p class="petit">${tr("Message :")} ${esc(k.message)}</p>` : ""}
    ${(k.recommandations || []).map(r => `<p class="petit muet">${tr("Recommandation :")} « ${esc(r)} »</p>`).join("")}
    ${k.statut === "ENTRETIEN_PROPOSE" ? `<p class="petit">${tr("Créneaux proposés :")} ${(k.entretien_creneaux || []).map(dateHeure).join(" · ")}</p>` : ""}
    ${k.statut === "ENTRETIEN_CONFIRME" || k.statut === "CONTRAT_PROPOSE" ? `<p>${tr("Entretien :")} <b>${dateHeure(k.entretien_retenu)}</b>${k.telephone ? ` · ${esc(k.telephone)}` : ""}</p>` : ""}
    ${!fini ? `<div class="cesu-boutons">
      ${k.statut === "ENVOYEE" || k.statut === "ENTRETIEN_PROPOSE" ? `<button class="bouton" data-entretien="${k.id}" data-tese="${estTese(o) ? 1 : ""}" data-cp="${esc(o.code_postal)}">${tr("Proposer un entretien")}</button>` : ""}
      ${k.statut === "ENTRETIEN_CONFIRME" ? `<button class="bouton plein" data-mineur="${k.mineur ? 1 : ""}" data-contrat="${k.id}" data-offre-id="${o.id}" data-salaire="${k.salaire_demande_c}" data-minutes="${o.minutes_semaine}" data-ville="${esc(o.code_postal + " " + o.ville)}">${tr("Proposer le contrat")}</button>` : ""}
      ${k.statut !== "CONTRAT_PROPOSE" ? `<button class="lien-bouton" data-refuser="${k.id}">${tr("Ne pas retenir")}</button>` : `<span class="petit">${tr("En attente de la signature du salarié.")}</span>`}</div>` : ""}
    <div data-form></div><p class="erreur" data-erreur hidden></p></div>`;
}

const optionsHeures = (min, max, sel) => { let h = ""; for (let m = min; m <= max; m += R.CESU_SEMAINE_PAS_MINUTES) h += `<option value="${m}"${m === sel ? " selected" : ""}>${heures(m)}</option>`; return h; };
function formulaireOffre() {
  const plancher = cesuPlancherNetC(R.CESU_NIVEAU_DEFAUT, R);
  return `<form class="carte cesu-form-offre" data-offre data-zone novalidate>
    <div class="cesu-deux"><label class="champ"><span>${tr("Code postal du domicile")}</span><input name="cp" inputmode="numeric" maxlength="5" required></label>
      <label class="champ"><span>${tr("Ville")}</span><input name="ville" maxlength="100" required></label></div>
    <p class="petit muet">${tr("Seuls la ville et le code postal sont montrés aux candidats. L'adresse figure dans le contrat.")}</p>
    <fieldset><legend>${tr("Ce logement est")}</legend><label class="case"><input type="radio" name="usage" value="principale" checked> <span>${tr("ma résidence principale")}</span></label>
      <label class="case"><input type="radio" name="usage" value="secondaire"> <span>${tr("ma résidence secondaire")}</span></label></fieldset>
    <div class="cesu-deux"><label class="champ"><span>${tr("Heures par semaine")}</span><select name="minutes">${optionsHeures(R.CESU_SEMAINE_MIN_MINUTES, R.CESU_SEMAINE_MAX_MINUTES, 180)}</select></label>
      <label class="champ"><span>${tr("Rythme")}</span><select name="rythme"><option value="semaine">${tr("Chaque semaine")}</option><option value="quinzaine">${tr("Une semaine sur deux")}</option></select></label></div>
    <fieldset><legend>${tr("Jours et moments possibles")}</legend><div class="cesu-grille-creneaux">${CESU_JOURS.map(([j, nom]) => `<div><b>${tr(nom)}</b>${CESU_MOMENTS.map(([m, l]) =>
      `<label class="case"><input type="checkbox" name="cr" value="${j}:${m}"> <span>${tr(l)}</span></label>`).join("")}</div>`).join("")}</div></fieldset>
    <fieldset><legend>${tr("Tâches")}</legend><div class="cesu-taches">${CESU_TACHES.map(([v, l]) => `<label class="case"><input type="checkbox" name="tache" value="${v}"> <span>${tr(l)}</span></label>`).join("")}</div></fieldset>
    <div class="cesu-deux"><label class="champ"><span>${tr("À partir du")}</span><input type="date" name="debut" min="${aujourdhui()}"></label>
      <label class="champ"><span>${tr("Salaire net par heure")}</span><input type="number" name="salaire" step="0.10" min="${(plancher / 100).toFixed(2)}" value="${(Math.ceil(plancher / 50) * 50 / 100).toFixed(2)}"></label></div>
    <p class="petit muet">${tr("Minimum légal :")} ${euros(plancher)} ${tr("net par heure, congés payés compris.")}</p>
    <label class="case"><input type="checkbox" name="animaux"> <span>${tr("Il y a des animaux au domicile")}</span></label>
    <label class="champ"><span>${tr("Remarques (facultatif)")}</span><textarea name="remarques" maxlength="300" rows="2"></textarea></label>
    <div class="carte cesu-estimation" data-estimation></div>
    <p class="erreur" data-erreur hidden></p><button type="submit" class="bouton plein">${tr("Publier l'offre")}</button></form>`;
}

function brancherEmployeur(vue, d, recharger) {
  vue.querySelectorAll("[name=qui-emploie]").forEach(x => x.onchange = () => vue.querySelectorAll("[data-form-dispositif]").forEach(z => { z.hidden = z.dataset.formDispositif !== x.value; }));
  brancherOffreTese(vue, { agir: (b, appel, apres) => agir(b, appel, apres, true), rpc, recharger, chercherAdresse, traduire });
  const f = vue.querySelector("[data-offre]");
  if (f) {
    const estimer = () => {
      const net = Math.round(Number(f.salaire.value) * 100), m = cesuMois(net, Number(f.minutes.value), f.rythme.value, R, f.cp.value);
      const ok = !f.cp.value || f.cp.value.length < 5 || cesuTerritoireOk(f.cp.value);
      f.querySelector("[data-estimation]").innerHTML = !ok ? `<p class="erreur">${message("territoire")}</p>` : `<b>${tr("Estimation d'un mois moyen")}</b>
        <div class="cesu-mois-grille"><div><span class="petit">${tr("Salaire net")}</span><b>${euros(m.netC)}</b></div>
        <div><span class="petit">${tr("Coût avec cotisations")}</span><b>${euros(m.coutC)}</b></div>
        <div><span class="petit">${tr("Après crédit d'impôt de 50 %")}</span><b>${euros(m.apresCreditC)}</b></div>
        <div><span class="petit">${tr("Frais de service Cleaneroo")}</span><b>${euros(m.fraisC)}</b></div></div>
        <p class="petit muet">${tr("Frais de mise en relation :")} ${euros(R.CESU_FRAIS_MER_C)} ${tr("une fois, à la signature du contrat. Estimation ; les cotisations exactes sont calculées par l'Urssaf.")}</p>`;
      traduire(f.querySelector("[data-estimation]"));
    };
    f.oninput = estimer; estimer();
    f.cp.addEventListener("input", () => { f.cp.value = f.cp.value.replace(/\D/g, "").slice(0, 5); });
    f.onsubmit = async e => {
      e.preventDefault();
      const b = f.querySelector("button[type=submit]"), cp = f.cp.value.trim(), ville = f.ville.value.trim();
      const creneaux = {};
      f.querySelectorAll("[name=cr]:checked").forEach(x => { const [j, m] = x.value.split(":"); (creneaux[j] ||= []).push(m); });
      const err = f.querySelector("[data-erreur]");
      if (!/^\d{5}$/.test(cp) || !ville) { err.hidden = false; err.textContent = tr("Indiquez votre code postal et votre ville."); return; }
      if (sansSiretAbsent(cp)) { err.hidden = false; err.textContent = tr(SANS_SIRET_ABSENT); return; }   // 26/12/2026 : fiche du territoire
      if (!Object.keys(creneaux).length) { err.hidden = false; err.textContent = tr("Cochez au moins un jour et un moment."); return; }
      const pos = await chercherAdresse(`${cp} ${ville}`, cp).catch(() => null);
      agir(b, () => rpc("cesu_publier_offre", { p: { code_postal: cp, ville: pos?.ville || ville, lat: pos?.lat ?? null, lon: pos?.lon ?? null,
        usage_logement: f.usage.value, minutes_semaine: Number(f.minutes.value), rythme: f.rythme.value, creneaux,
        taches: [...f.querySelectorAll("[name=tache]:checked")].map(x => x.value), debut_souhaite: f.debut.value || null,
        animaux: f.animaux.checked, remarques: f.remarques.value.trim(), salaire_propose_c: Math.round(Number(f.salaire.value) * 100) } }), recharger);
    };
  }
  const q = sel => vue.querySelectorAll(sel);
  q("[data-statut-offre]").forEach(b => b.onclick = () => (b.dataset.statut !== "FERMEE" || confirm(tr("Fermer cette offre ? Les candidatures en attente seront refusées.")))
    && agir(b, () => rpc("cesu_statut_offre", { p_id: b.dataset.statutOffre, p_statut: b.dataset.statut }), recharger));
  q("[data-refuser]").forEach(b => b.onclick = () => confirm(tr("Ne pas retenir cette candidature ? La personne sera prévenue.")) && agir(b, () => rpc("cesu_refuser_candidature", { p_id: b.dataset.refuser }), recharger));
  q("[data-entretien]").forEach(b => b.onclick = () => {
    const z = b.closest("[data-zone]"), boite = z.querySelector("[data-form]");
    boite.innerHTML = `<div class="cesu-sous-form"><p class="petit">${tr("Proposez jusqu'à 3 créneaux ; la personne en choisit un.")}</p>
      ${[0, 1, 2].map(() => `<input type="datetime-local" data-cr>`).join("")}
      <label class="champ"><span>${tr("Entretien")}</span><select data-mode><option value="domicile">${tr(b.dataset.tese ? "sur place, dans l'établissement" : "à mon domicile")}</option><option value="telephone">${tr("par téléphone")}</option></select></label>
      <label class="champ"><span data-lieu-libelle>${tr(b.dataset.tese ? "Adresse de l'établissement (montrée seulement après confirmation)" : "Adresse du domicile (montrée seulement après confirmation)")}</span><input data-lieu maxlength="300"></label>
      <p class="petit muet">${tr("L'entretien est gratuit. Les frais de mise en relation")} (${b.dataset.tese ? fraisMerTexte(b.dataset.cp) : euros(R.CESU_FRAIS_MER_C)}) ${tr("se paient seulement si vous signez le contrat.")}</p>
      <button class="bouton plein" data-envoyer-entretien>${tr("Envoyer la proposition")}</button></div>`;
    traduire(boite);
    boite.querySelector("[data-mode]").onchange = e => { boite.querySelector("[data-lieu-libelle]").textContent = tr(e.target.value === "telephone"
      ? "Votre numéro de téléphone (montré seulement après confirmation)" : b.dataset.tese ? "Adresse de l'établissement (montrée seulement après confirmation)" : "Adresse du domicile (montrée seulement après confirmation)"); };
    boite.querySelector("[data-envoyer-entretien]").onclick = e => agir(e.currentTarget, () => rpc("cesu_proposer_entretien", { p_id: b.dataset.entretien,
      p_creneaux: [...boite.querySelectorAll("[data-cr]")].map(x => x.value).filter(Boolean).map(x => new Date(x).toISOString()),
      p_mode: boite.querySelector("[data-mode]").value, p_lieu: boite.querySelector("[data-lieu]").value.trim() }), recharger);
  });
  q("[data-contrat]").forEach(b => b.onclick = () => {
    const z = b.closest("[data-zone]"), boite = z.querySelector("[data-form]"), minutes = Number(b.dataset.minutes);
    const o = (d?.offres || []).find(x => x.id === b.dataset.offreId), tese = estTese(o);
    const ligne = () => `<div class="cesu-jour-ligne"><select data-j>${CESU_JOURS.map(([j, n]) => `<option value="${j}">${tr(n)}</option>`).join("")}</select>
      <input type="time" data-h value="09:00"><select data-m>${optionsHeures(tese ? 30 : 60, tese ? 600 : R.CESU_SEMAINE_MAX_MINUTES, Math.min(minutes, tese ? 600 : minutes))}</select></div>`;
    if (tese) {
      boite.innerHTML = formContratTese(o, (o.candidatures || []).find(k => k.id === b.dataset.contrat) || { salaire_demande_c: b.dataset.salaire }, ligne);
      traduire(boite);
      boite.querySelector("[data-plus-jour]").onclick = () => { boite.querySelector("[data-jours]").insertAdjacentHTML("beforeend", ligne()); traduire(boite); };
      brancherContratTese(boite, { agir: (x, appel, apres) => agir(x, appel, apres, true), rpc, idCandidature: b.dataset.contrat, payerFrais, recharger });
      return;
    }
    boite.innerHTML = `<div class="cesu-sous-form">
      <label class="champ"><span>${tr("Adresse du domicile (lieu de travail)")}</span><input data-adr maxlength="300" placeholder="${esc(b.dataset.ville)}"></label>
      <label class="champ"><span>${tr("Date de début")}</span><input type="date" data-debut min="${aujourdhui()}"></label>
      <p><b>${tr("Jours de travail")}</b> <span class="petit">(${tr("total prévu :")} ${heures(minutes)})</span></p><div data-jours>${ligne()}</div>
      <button class="lien-bouton" data-plus-jour>${tr("Ajouter un jour")}</button>
      <label class="champ"><span>${tr("Salaire net par heure")}</span><input type="number" step="0.10" data-sal value="${(Number(b.dataset.salaire) / 100).toFixed(2)}"></label>
      <label class="case"><input type="checkbox" data-essai checked> <span>${tr("Période d'essai d'un mois")}</span></label>
      <label class="champ"><span>${tr("Absences prévues (vacances, par exemple ; facultatif)")}</span><input data-abs maxlength="300"></label>
      ${b.dataset.mineur ? `<p class="petit">${tr("Salarié(e) de 16 ou 17 ans : horaires entre 6 h et 22 h, 8 h par jour au plus. En tant qu'employeur, vous êtes responsable du respect des règles applicables aux jeunes travailleurs.")}</p>` : ""}
      <p class="petit muet">${tr("Le contrat est rédigé à partir de ces informations ; vous le signez en l'envoyant. Le modèle doit encore être validé par notre avocate avant l'ouverture au public.")}</p>
      <p class="petit">${tr("Frais de mise en relation, payés en envoyant le contrat :")} ${euros(R.CESU_FRAIS_MER_C)}. ${tr("Ensuite, frais de service :")} ${euros(R.CESU_FRAIS_SERVICE_HEURE_C)} ${tr("par heure confirmée, prélevés chaque mois avec une facture.")}</p>
      <button class="bouton plein" data-envoyer-contrat>${tr("Signer et envoyer le contrat")}</button></div>`;
    traduire(boite);
    boite.querySelector("[data-plus-jour]").onclick = () => { boite.querySelector("[data-jours]").insertAdjacentHTML("beforeend", ligne()); traduire(boite); };
    boite.querySelector("[data-envoyer-contrat]").onclick = e => agir(e.currentTarget, () => rpc("cesu_proposer_contrat", { p_candidature: b.dataset.contrat, p: {
      adresse_travail: boite.querySelector("[data-adr]").value.trim(), date_debut: boite.querySelector("[data-debut]").value || null,
      jours: [...boite.querySelectorAll(".cesu-jour-ligne")].map(l => ({ jour: l.querySelector("[data-j]").value, debut: l.querySelector("[data-h]").value || "09:00", minutes: Number(l.querySelector("[data-m]").value) })),
      salaire_net_c: Math.round(Number(boite.querySelector("[data-sal]").value) * 100), essai_mois: boite.querySelector("[data-essai]").checked ? 1 : 0,
      absences_prevues: boite.querySelector("[data-abs]").value.trim() } }), r => r?.a_payer ? payerFrais(r.id) : recharger());
  });
  q("[data-payer-frais]").forEach(b => b.onclick = () => agir(b, async () => { await payerFrais(b.dataset.payerFrais); return "ok"; }, () => {}));
  q("[data-confirmer]").forEach(b => b.onclick = () => agir(b, () => rpc("cesu_confirmer_passage", { p_passage: b.dataset.confirmer, p_accord: true }), recharger));
  q("[data-corriger]").forEach(b => b.onclick = () => {
    const min = prompt(tr("Durée réelle, en minutes :"), b.dataset.min); if (min === null) return;
    const motif = prompt(tr("Raison de la correction (elle est transmise au salarié) :")); if (motif === null) return;
    agir(b, () => rpc("cesu_confirmer_passage", { p_passage: b.dataset.corriger, p_accord: false, p_minutes: Number(min), p_motif: motif.trim() }), recharger);
  });
  q("[data-annuler]").forEach(b => b.onclick = () => {
    const prevue = confirm(tr("S'agit-il d'une absence prévue au contrat ?\nOK : absence prévue (non payée). Annuler : vous annulez ce passage, il reste payé au salarié."));
    agir(b, () => rpc("cesu_annuler_passage", { p_passage: b.dataset.annuler, p_type: prevue ? "absence_prevue" : "employeur", p_motif: "" }), recharger);
  });
  q("[data-cesu-plus]").forEach(b => b.onclick = () => agir(b, () => rpc("cesu_confirmer_cesu_plus", { p_contrat: b.dataset.cesuPlus }), recharger));
  q("[data-paye]").forEach(b => b.onclick = () => confirm(tr("Confirmez-vous avoir versé ce salaire ?")) && agir(b, () => rpc("cesu_marquer_paye", { p_contrat: b.dataset.paye, p_mois: b.dataset.mois }), recharger));
  q("[data-declarer]").forEach(b => b.onclick = () => confirm(tr(b.dataset.tese ? "Confirmez-vous avoir déclaré ce mois dans votre espace TESE ?" : "Confirmez-vous avoir déclaré ce mois sur cesu.urssaf.fr ?")) && agir(b, () => rpc("cesu_declarer_mois", { p_contrat: b.dataset.declarer, p_mois: b.dataset.mois }), recharger));
  q("[data-ouvrir-fin]").forEach(b => b.onclick = () => { const x = b.closest("[data-zone]").querySelector("[data-boite-fin]"); x.hidden = !x.hidden; });
  brancherGuideFin(vue, rpc, recharger, message);
  brancherFinTese(vue, recharger);
  brancherAgenda(vue);
  brancherDocuments(vue, d?.mois || [], "employeur");
  brancherPilote(vue, d || {}, "employeur").catch(() => {});
  brancherRemplacementsEmployeur(vue, recharger, agir).catch(() => {});
  q("[data-recommander]").forEach(b => b.onclick = () => {
    const texte = prompt(tr("Votre recommandation (10 à 300 caractères ; le salarié choisit de l'afficher) :")); if (!texte) return;
    agir(b, () => rpc("cesu_recommander", { p_contrat: b.dataset.recommander, p_texte: texte.trim() }), recharger);
  });
}
