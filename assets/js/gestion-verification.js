// Back-office : vérifier un dossier Cleaner pas à pas (07/12/2026, Vincent : « on ne sait pas comment vérifier des profils »).
// Une pièce à la fois, affichée à côté de ses points de contrôle (la photo d'identité à côté de la pièce d'identité), « Conforme »
// ou « À refaire » avec des motifs prêts ; puis la décision : valider le dossier, ou demander la correction avec le message déjà
// écrit ; puis le dossier suivant. Aucune nouvelle fonction de la base : documents_cleaneur, decider_document,
// decider_dossier_cleaneur, infos_dossier, definir_activites_rc_pro, envoyer_message.
import { reservationsOuvertes } from "./regles.js";
import { supabase, documentsDe, deciderDocument, deciderDossier, lienDocument, analyserDocument, DOCUMENTS_CLEANEUR, nomPieceCleaneur, estRectoVerso } from "./donnees.js";
import { ficheTerritoire } from "./territoires.js";
import { verifierSiret } from "./siret-officiel.js";
import { ACTIVITES_RC_PRO } from "./dossier.js";
import { nomsAttestations } from "./formations.js";
import { rubrique } from "./catalogue.js";
import { icone } from "./icones.js";
import { modeDemo } from "./demo.js";
import { demanderMotif, annoncer } from "./gestion-dialogue.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const NOMS = Object.fromEntries(DOCUMENTS_CLEANEUR.map(d => [d.type, d.nom]));
nomsAttestations().then(n => Object.assign(NOMS, n)).catch(() => null);
// Outre-mer (26/12/2026) : la pièce « vigilance » s'appelle « Attestation de régularité sociale » et vient de la caisse du territoire.
let cpVerif = "";   // code postal du Cleaner dont le dossier est ouvert
export const nomPiece = (t, cp = cpVerif) => nomPieceCleaneur(t, cp) || NOMS[t] || t;
const jourCourt = iso => iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "";
const nomDe = d => `${d.prenom || ""} ${d.nom || ""}`.trim() || "ce Cleaner";
const chiffres = s => String(s || "").replace(/\D/g, "");

/** Ordre de vérification des pièces obligatoires : l'identité d'abord, la photo juste après pour la comparer. */
export const ORDRE_PIECES = ["identite", "photo_identite", "siret", "urssaf", "rc_pro"];

/** Points à contrôler, pièce par pièce (règles du 11/11/2026, reprises de l'appli iPhone), avec les valeurs du dossier. */
export function pointsControle(type, d = {}) {
  const nom = nomDe(d), siret = chiffres(d.siret);
  const siretLisible = siret.replace(/^(\d{3})(\d{3})(\d{3})(\d{5})$/, "$1 $2 $3 $4"), siren = siret.slice(0, 9).replace(/^(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3");
  return ({
    identite: ["Carte d'identité ou passeport en cours de validité", "Recto et verso lisibles", `Nom et prénom identiques au compte : ${nom}`,
      "Hors Union européenne, EEE et Suisse : titre de séjour qui autorise à travailler"],
    photo_identite: ["Visage net, de face, sans lunettes de soleil ni casquette", "Même personne que sur la pièce d'identité"],
    siret: ["Avis de situation INSEE ou extrait Kbis de moins de 3 mois", siret.length === 14 ? `Même SIRET que le dossier : ${siretLisible}` : "SIRET du dossier : non renseigné", "Établissement actif"],
    urssaf: ficheTerritoire(d.code_postal).outreMer
      ? ["Attestation de régularité sociale de moins de 6 mois", `Délivrée par l'organisme qui recouvre les cotisations : ${ficheTerritoire(d.code_postal).caisse}`, siret.length >= 9 ? `Même SIREN que le dossier : ${siren}` : "SIREN du dossier : non renseigné"]
      : ["Attestation de vigilance de moins de 6 mois", siret.length >= 9 ? `Même SIREN que le dossier : ${siren}` : "SIREN du dossier : non renseigné", "Code de sécurité vérifié sur le site de l'URSSAF"],
    rc_pro: ["Nom de l'assureur et numéro de contrat", "Date de fin non dépassée", "Activités couvertes : à cocher ci-dessous"],
    certibiocide: ["Certificat en cours de validité", `Au nom de ${nom}`],
    sap: ["Récépissé de déclaration « services à la personne »", "Même SIREN que le dossier"],
  })[type] || ["Document lisible et complet", `Au nom de ${nom}`];
}

/** Motifs de refus prêts à cliquer (le Cleaner les voit dans son dossier). */
/** Avis du contrôle automatique par IA (fonction controle-document, 10/12/2026). Un avis, jamais une décision : « Conforme » et
 * « À refaire » restent des clics de l'administrateur. Sans avis : bouton pour lancer l'analyse. */
export const AVIS_IA = { conforme: ["VALIDE", "Conforme selon l'IA"], a_verifier: ["A_VERIFIER", "À regarder de près selon l'IA"],
  non_conforme: ["REFUSE", "Non conforme selon l'IA"], erreur: ["BROUILLON", "Analyse IA impossible"] };
export function blocAvisIA(doc, { court = false } = {}) {
  if (!doc) return "";
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const a = AVIS_IA[doc.ia_avis], r = doc.ia_resultat || {};
  // 27/12/2026 : l'analyse part toute seule à l'ajout de la pièce ; pendant qu'elle tourne (moins de 5 minutes), pas de bouton.
  const enCours = !doc.ia_avis && doc.ia_le && Date.now() - new Date(doc.ia_le).getTime() < 5 * 60 * 1000;
  if (!a && enCours) return court ? "" : `<div class="bo-avis-ia"><p><b>Contrôle par l'IA</b> · analyse automatique en cours</p></div>`;
  if (!a) return court ? "" : `<div class="bo-avis-ia"><p><b>Contrôle par l'IA</b> · pas encore analysée</p><button type="button" class="bo-mini" data-analyser="${esc(doc.id)}">Analyser avec l'IA</button></div>`;
  if (court) return ` · <span class="bo-etat ${a[0]}">${a[1]}</span>${r.resume ? ` ${esc(r.resume)}` : ""}`;
  const points = [...(r.bloquant || []).map(t => ["probleme", t]), ...(r.points || []).map(p => [p.statut, p.texte])];
  const lus = [r.nom_lu && `Nom lu : ${r.nom_lu}`, r.siret_lu && `SIRET lu : ${r.siret_lu}`, r.date_document && `Date : ${r.date_document}`,
    r.date_fin_validite && `Valable jusqu'au ${r.date_fin_validite}`].filter(Boolean);
  return `<div class="bo-avis-ia"><p><b>Contrôle par l'IA</b> <span class="bo-etat ${a[0]}">${a[1]}</span></p>
    ${r.resume ? `<p>${esc(r.resume)}</p>` : doc.ia_avis === "erreur" ? `<p>${esc({ indisponible: "Clé de l'IA absente côté serveur.", fichier: "Fichier introuvable.", panne: "Panne passagère." }[r.raison] || "Réessayez.")}</p>` : ""}
    ${lus.length ? `<p class="bo-sous">${lus.map(esc).join(" · ")}</p>` : ""}
    ${points.length ? `<ul>${points.map(([s, t]) => `<li>${s === "ok" ? "✓" : "!"} ${esc(t)}</li>`).join("")}</ul>` : ""}
    <button type="button" class="bo-mini" data-analyser="${esc(doc.id)}">Analyser de nouveau</button></div>`;
}

export function motifsRefus(type, d = {}) {
  const propres = {
    identite: ["Pièce périmée", "Verso manquant", "Nom différent du compte", "Titre de séjour sans autorisation de travail"],
    photo_identite: ["Visage pas assez visible", "Pas la même personne que sur la pièce d'identité", "Lunettes de soleil ou casquette"],
    siret: ["Document de plus de 3 mois", "SIRET différent du dossier", "Établissement fermé"],
    urssaf: ficheTerritoire(d.code_postal).outreMer ? ["Attestation de plus de 6 mois", "SIREN différent du dossier", "Pas délivrée par l'organisme du territoire"]
      : ["Attestation de plus de 6 mois", "Code de sécurité non valable", "SIREN différent du dossier"],
    rc_pro: ["Date de fin dépassée", "Le ménage n'est pas dans les activités couvertes", "Nom différent du compte"],
    certibiocide: ["Certificat périmé", "Nom différent du compte"],
  }[type] || ["Document périmé", "Nom différent du compte"];
  return [...propres, "Illisible ou flou", "Document coupé ou incomplet", "Ce n'est pas le bon document"];
}

/** Étapes : les 5 pièces obligatoires dans l'ordre (déposées ou non), puis les pièces facultatives déposées ; la plus récente de chaque type. */
export function etapesVerification(docs = []) {
  const dernier = t => docs.filter(x => x.type === t).sort((a, b) => new Date(b.cree_le) - new Date(a.cree_le))[0] || null;
  return [...ORDRE_PIECES.map(type => ({ type, doc: dernier(type), obligatoire: true })),
    ...[...new Set(docs.map(x => x.type))].filter(t => !ORDRE_PIECES.includes(t)).map(type => ({ type, doc: dernier(type), obligatoire: false }))];
}
/** État d'une étape : « conforme », « a_refaire », « a_verifier » ou « manquante ». */
export const etatEtape = e => !e.doc ? "manquante" : e.doc.statut === "ACCEPTE" ? "conforme" : e.doc.statut === "REFUSE" ? "a_refaire" : "a_verifier";
const LIB_ETAT = { conforme: "Conforme", a_refaire: "À refaire", a_verifier: "À vérifier", manquante: "Non déposée" };
const CLASSE_ETAT = { conforme: "VALIDE", a_refaire: "REFUSE", a_verifier: "A_VERIFIER", manquante: "BROUILLON" };

/** Ce qui manque au profil pour être validé (le serveur refuse la validation sans SIRET). */
export function manquesProfil(d) {
  return [!d.telephone && "téléphone", !(d.ville || d.code_postal) && "ville", chiffres(d.siret).length !== 14 && "SIRET", !(d.prestations || []).length && "prestations"].filter(Boolean);
}

/** Bilan avant la décision : on ne valide que si chaque pièce obligatoire a été vue et jugée conforme, et si le SIRET est renseigné. */
export function bilanVerification(etapes, d) {
  const oblig = etapes.filter(e => e.obligatoire);
  const parEtat = s => etapes.filter(e => etatEtape(e) === s);
  const aVerifier = oblig.filter(e => etatEtape(e) === "a_verifier");
  const manquantes = oblig.filter(e => etatEtape(e) === "manquante");
  const aRefaire = parEtat("a_refaire");
  const sansSiret = chiffres(d.siret).length !== 14;
  return { aVerifier, manquantes, aRefaire, sansSiret, conformes: parEtat("conforme"),
    peutValider: !aVerifier.length && !manquantes.length && !aRefaire.some(e => e.obligatoire) && !sansSiret,
    correction: aRefaire.length > 0 || manquantes.length > 0 || sansSiret };
}

/** Motif de la correction, visible par le Cleaner dans son dossier (500 caractères au plus). */
export function texteCorrection(etapes, d) {
  const lignes = [];
  for (const e of etapes) {
    const s = etatEtape(e);
    if (s === "a_refaire") lignes.push(`${nomPiece(e.type)} : à refaire${e.doc?.motif ? ` (${e.doc.motif})` : ""}`);
    else if (s === "manquante" && e.obligatoire) lignes.push(`${nomPiece(e.type)} : à déposer`);
  }
  if (chiffres(d.siret).length !== 14) lignes.push("SIRET : à renseigner dans votre profil");
  return lignes.join(" ; ").slice(0, 500);
}
/** Messages prêts à envoyer au Cleaner (relus et modifiables avant l'envoi). */
// 29/12/2026 (Vincent) : les réservations ouvrent au printemps ; tant qu'elles sont fermées, le message ne promet pas de missions tout de suite.
export const messageValidation = d => reservationsOuvertes()
  ? `Bonjour ${d.prenom || ""},\n\nBonne nouvelle : votre dossier Cleaneroo est validé. Vous verrez les missions de votre secteur dans votre espace Cleaner.\n\nÀ bientôt,\nL'équipe Cleaneroo`
  : `Bonjour ${d.prenom || ""},\n\nBonne nouvelle : votre dossier Cleaneroo est validé. Vous faites partie des premiers Cleaners prêts pour l'ouverture des réservations, prévue au printemps.\n\nD'ici là, complétez votre profil (zone, disponibilités, prestations) : il sera visible des clients dès l'ouverture, et nous vous préviendrons le jour même.\n\nÀ bientôt,\nL'équipe Cleaneroo`;
export const messageCorrection = (d, motif) => `Bonjour ${d.prenom || ""},\n\nMerci pour votre dossier. Pour le valider, il nous faut encore :\n- ${motif.split(" ; ").join("\n- ")}\n\nVous pouvez tout corriger depuis votre espace Cleaner, rubrique « Mon dossier ».\n\nÀ bientôt,\nL'équipe Cleaneroo`;

/** Contrôle du registre officiel, dit pour l'administrateur. */
const REGISTRE = {
  verifie: ["valide", "Entreprise active, au nom du Cleaner"], invalide: ["alerte", "Numéro non valable (14 chiffres attendus)"],
  introuvable: ["alerte", "Introuvable dans le registre officiel"], ferme: ["alerte", "Entreprise ou établissement fermé"],
  autre_nom: ["alerte", "Au nom de quelqu'un d'autre"], non_diffusible: ["horloge", "Diffusion restreinte : vérifier le nom sur l'avis de situation"],
  indisponible: ["horloge", "Registre indisponible pour l'instant : vérifier sur l'avis de situation"],
};
const ICONE_TOURNER = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>`;

/**
 * Écran de vérification d'un dossier.
 * options : restants (nombre d'autres dossiers à vérifier), retour() (liste), fiche(d) (fiche complète), suivant() (dossier suivant).
 */
export async function ecranVerification(vue, d, { restants = 0, retour = () => {}, fiche = () => {}, suivant = () => {} } = {}) {
  cpVerif = d?.code_postal || "";
  const [docsInit, infos] = await Promise.all([documentsDe(d.id).catch(() => []), supabase.rpc("infos_dossier", { p_cleaneur: d.id }).then(r => r.data || {}, () => ({}))]);
  let docs = docsInit, etapes = etapesVerification(docs);
  // Commence à la première pièce à vérifier (sinon la première pièce, ou la décision si tout est déjà vu).
  let actuelle = etapes.findIndex(e => etatEtape(e) === "a_verifier");
  if (actuelle < 0) actuelle = etapes.length ? 0 : "decision";
  let tour = 0, decide = null;
  const analysees = new Set();   // pièces envoyées à l'analyse IA depuis cet écran
  const liens = new Map();   // chemin → lien temporaire (10 min)
  const lien = async chemin => { if (!liens.has(chemin)) liens.set(chemin, await lienDocument(chemin)); return liens.get(chemin); };
  const registre = chiffres(d.siret).length === 14
    ? (modeDemo() ? Promise.resolve({ etat: "demo" }) : verifierSiret(d.siret, d.prenom, d.nom).catch(() => ({ etat: "indisponible" })))
    : Promise.resolve({ etat: "aucun" });
  const recharger = async () => { docs = await documentsDe(d.id).catch(() => docs); etapes = etapesVerification(docs); };
  const prochaine = depuis => { const i = etapes.findIndex((e, k) => k > depuis && etatEtape(e) === "a_verifier");
    const j = i >= 0 ? i : etapes.findIndex(e => etatEtape(e) === "a_verifier"); return j >= 0 ? j : "decision"; };

  const typeDossier = d.employeur_id ? "Salarié d'une société" : "Indépendant";
  vue.innerHTML = `<div class="bo-verif">
    <nav class="bo-fil" aria-label="Vous êtes ici"><button type="button" data-retour>Dossiers Cleaners</button><span aria-hidden="true">›</span>
      <button type="button" data-fiche>${esc(nomDe(d))}</button><span aria-hidden="true">›</span><b>Vérification</b></nav>
    <header class="bo-verif-tete">
      <div><h1>${esc(nomDe(d))}</h1>
        <p class="bo-verif-infos">${typeDossier} · ${esc(d.ville || "ville non renseignée")}${d.code_postal ? ` (${esc(d.code_postal)})` : ""} · ${d.dossier_soumis_le ? `envoyé le ${jourCourt(d.dossier_soumis_le)}` : `inscrit le ${jourCourt(d.cree_le)}`}
          ${d.telephone ? ` · <a href="tel:${esc(d.telephone)}">${esc(d.telephone)}</a>` : ""}</p></div>
      <div class="bo-verif-tete-droite">${restants ? `<span class="bo-file-reste">${restants} autre${restants > 1 ? "s" : ""} dossier${restants > 1 ? "s" : ""} à vérifier</span>` : ""}
        <button type="button" class="bo-bouton-verre" data-fiche>Fiche complète</button></div>
    </header>
    <ol class="bo-etapes" data-etapes></ol>
    <div data-corps></div>
  </div>`;
  vue.querySelectorAll("[data-retour]").forEach(b => b.onclick = retour);
  vue.querySelectorAll("[data-fiche]").forEach(b => b.onclick = () => fiche(d));

  const dessinerEtapes = () => {
    const ol = vue.querySelector("[data-etapes]");
    ol.innerHTML = etapes.map((e, i) => { const s = etatEtape(e);
      return `<li><button type="button" data-etape="${i}" class="${s}${i === actuelle ? " actuelle" : ""}"${i === actuelle ? ' aria-current="step"' : ""}>
        <span class="bo-etape-ico" aria-hidden="true">${s === "conforme" ? "✓" : s === "a_refaire" ? "!" : s === "manquante" ? "–" : i + 1}</span>
        <span class="bo-etape-nom">${esc(nomPiece(e.type))}<small>${LIB_ETAT[s]}</small></span></button></li>`; }).join("")
      + `<li><button type="button" data-etape="decision" class="decision${actuelle === "decision" ? " actuelle" : ""}"${actuelle === "decision" ? ' aria-current="step"' : ""}>
        <span class="bo-etape-ico" aria-hidden="true">${icone("valide")}</span><span class="bo-etape-nom">Décision<small>${bilanVerification(etapes, d).peutValider ? "Prête" : "Bilan"}</small></span></button></li>`;
    ol.querySelectorAll("[data-etape]").forEach(b => b.onclick = () => aller(b.dataset.etape === "decision" ? "decision" : Number(b.dataset.etape)));
  };
  const aller = i => { actuelle = i; dessiner(); vue.querySelector(".bo-etapes .actuelle")?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" }); };

  /* ---------- une pièce */
  const visionneuse = async (doc, titre, compact = false) => {
    if (!doc) return `<div class="bo-vision-vide">${icone("document")}<b>${esc(titre)}</b><span>Pièce non déposée</span></div>`;
    let url = "";
    try { url = await lien(doc.chemin); } catch { return `<div class="bo-vision-vide">${icone("alerte")}<b>${esc(titre)}</b><span>Document impossible à ouvrir pour l'instant. Réessayez dans un instant.</span></div>`; }
    const pdf = /\.pdf($|\?)/i.test(doc.chemin || "");
    return `<figure class="bo-vision" data-vision><figcaption><b>${esc(titre)}</b>
        <span class="bo-vision-outils">${pdf ? "" : `<button type="button" class="bo-icone" data-zoom aria-label="Agrandir ou réduire">${icone("agrandir")}</button>${compact ? "" : `<button type="button" class="bo-icone" data-tourner aria-label="Tourner d'un quart de tour">${ICONE_TOURNER}</button>`}`}
          <a class="bo-icone bo-icone-texte" href="${esc(url)}" target="_blank" rel="noopener"${compact ? ` aria-label="Ouvrir ${esc(titre)} dans un onglet"` : ""}>${compact ? "Ouvrir" : `<span class="bo-long">Ouvrir dans un onglet</span><span class="bo-court">Ouvrir</span>`}</a></span></figcaption>
      ${!pdf && estRectoVerso(doc.chemin) ? `<div class="bo-rv-onglets" role="tablist">${[["recto", "Recto"], ["verso", "Verso"], ["les-deux", "Les deux"]].map(([v, t], k) =>
        `<button type="button" role="tab" aria-selected="${k === 0}" class="${k === 0 ? "actif" : ""}" data-face="${v}">${t}</button>`).join("")}</div>` : ""}
      <div class="bo-vision-zone">${pdf ? `<iframe src="${esc(url)}" title="${esc(titre)}"></iframe>`
        : estRectoVerso(doc.chemin) ? `<div class="bo-rv" data-face-zone="recto"><img src="${esc(url)}" alt="${esc(titre)}" data-image></div>`
        : `<img src="${esc(url)}" alt="${esc(titre)}" data-image>`}</div></figure>`;
  };

  const corpsPiece = async i => {
    const e = etapes[i], s = etatEtape(e), doc = e.doc, nom = nomPiece(e.type);
    const identite = e.type === "photo_identite" ? etapes.find(x => x.type === "identite")?.doc : null;
    const vision = e.type === "photo_identite"
      ? `<div class="bo-vision-double">${await visionneuse(doc, "Photo d'identité", true)}${await visionneuse(identite, "Pièce d'identité", true)}</div>`
      : await visionneuse(doc, nom);
    const reg = e.type === "siret" || e.type === "urssaf" ? await registre : null;
    const regTexte = !reg ? "" : reg.etat === "aucun" ? `${icone("alerte")} Aucun SIRET dans le profil` : reg.etat === "demo" ? `${icone("horloge")} Démo : numéro fictif, registre non interrogé`
      : `${icone(REGISTRE[reg.etat]?.[0] || "alerte")} ${esc(REGISTRE[reg.etat]?.[1] || reg.etat)}${reg.nomOfficiel ? ` · <b>${esc(reg.nomOfficiel)}</b>` : ""}`;
    const activites = new Set(infos.rc_pro_activites || []);
    const aide = {
      identite: `<p class="bo-aide">Carte d'identité d'un majeur délivrée entre 2004 et 2013 (date de fin imprimée entre 2014 et 2023) : valable 5 ans de plus que la date imprimée.</p>`,
      urssaf: `<p class="bo-aide">Vérifier le code de sécurité : <a href="https://www.urssaf.fr/accueil/outils-documentation/outils/verification-attestation.html" target="_blank" rel="noopener">urssaf.fr</a> · micro-entrepreneur : <a href="https://www.autoentrepreneur.urssaf.fr/portail/accueil/verification-attestations.html" target="_blank" rel="noopener">autoentrepreneur.urssaf.fr</a></p>`,
      siret: chiffres(d.siret).length === 14 ? `<p class="bo-aide"><a href="https://annuaire-entreprises.data.gouv.fr/etablissement/${esc(chiffres(d.siret))}" target="_blank" rel="noopener">Voir l'entreprise dans l'annuaire officiel</a></p>` : "",
      rc_pro: `<fieldset class="bo-activites"><legend>Activités couvertes par l'attestation</legend>${ACTIVITES_RC_PRO.map(([v, t]) =>
        `<label><input type="checkbox" value="${v}" data-activite ${activites.has(v) ? "checked" : ""}> ${esc(t)}</label>`).join("")}
        <p class="bo-sous">Rien de coché : missions non restreintes, sauf les toitures (accès au toit), toujours à cocher. Enregistré avec « Conforme ».</p></fieldset>`,
    }[e.type] || "";
    const comparer = [["Nom du compte", esc(nomDe(d))], ["Adresse e-mail", esc(d.email || "–")],
      ...(e.type === "siret" || e.type === "urssaf" ? [["SIRET du dossier", esc(chiffres(d.siret) || "non renseigné")], ["Registre officiel", regTexte]] : []),
      ...(e.type === "rc_pro" ? [["Prestations proposées", esc((d.prestations || []).map(p => rubrique(p)?.nom || p).join(", ") || "aucune")]] : [])];
    return `<div class="bo-verif-grille">
      <section class="bo-verif-vision" aria-label="Document">${vision}</section>
      <aside class="bo-controle" aria-label="Contrôle de la pièce">
        <div class="bo-controle-tete"><h2>${esc(nom)}</h2><span class="bo-etat ${CLASSE_ETAT[s]}">${LIB_ETAT[s]}</span></div>
        ${doc ? `<p class="bo-sous">Déposée le ${jourCourt(doc.cree_le)}${doc.expire_le ? ` · valable jusqu'au ${jourCourt(doc.expire_le)}` : ""}</p>` : ""}
        ${doc?.motif && s === "a_refaire" ? `<p class="bo-motif-actuel">Motif envoyé : ${esc(doc.motif)}</p>` : ""}
        ${blocAvisIA(doc)}
        ${doc ? `<h3>Points à contrôler</h3>
          <ul class="bo-points-controle">${pointsControle(e.type, d).map(p => `<li><label><input type="checkbox"> <span>${esc(p)}</span></label></li>`).join("")}</ul>
          ${aide}
          <h3>À comparer avec le dossier</h3>
          <dl class="bo-comparer">${comparer.map(([t, v]) => `<dt>${t}</dt><dd>${v}</dd>`).join("")}</dl>
          <div class="bo-controle-boutons"><button type="button" class="bo-bouton-conforme" data-conforme>${icone("valide")} Conforme</button>
            <button type="button" class="bo-bouton-refaire" data-refaire>À refaire</button></div>
          <p class="bo-raccourcis">Raccourcis : <kbd>C</kbd> conforme · <kbd>R</kbd> à refaire · <kbd>←</kbd> <kbd>→</kbd> pièce précédente ou suivante</p>`
          : `<p>${e.obligatoire ? `Cette pièce obligatoire n'a pas encore été déposée par ${esc(d.prenom || "le Cleaner")}. Elle sera demandée dans la correction.` : "Pièce facultative non déposée."}</p>`}
      </aside></div>
      <div class="bo-verif-pied"><button type="button" class="bo-bouton-verre" data-precedent ${i === 0 ? "disabled" : ""}>‹ Pièce précédente</button>
        <button type="button" class="bo-bouton-verre" data-suivant>${i === etapes.length - 1 ? "Décision ›" : "Pièce suivante ›"}</button></div>`;
  };

  /* ---------- la décision */
  const corpsDecision = async () => {
    const b = bilanVerification(etapes, d), reg = await registre, manques = manquesProfil(d);
    const ligne = (ok, titre, texte, i = null) => `<li class="${ok === true ? "ok" : ok === false ? "ko" : "attente"}"><span class="bo-bilan-ico" aria-hidden="true">${ok === true ? "✓" : ok === false ? "!" : "•"}</span>
      <span><b>${titre}</b>${texte ? `<small>${texte}</small>` : ""}</span>${i !== null ? `<button type="button" class="bo-lien-court" data-revoir="${i}">Revoir</button>` : ""}</li>`;
    const pieces = etapes.map((e, i) => { const s = etatEtape(e);
      return ligne(s === "conforme" ? true : s === "a_verifier" ? null : e.obligatoire || s === "a_refaire" ? false : null, esc(nomPiece(e.type)),
        s === "a_refaire" ? `À refaire${e.doc?.motif ? ` : ${esc(e.doc.motif)}` : ""}` : LIB_ETAT[s], i); }).join("");
    const profil = [ligne(!manques.length, "Profil", manques.length ? `Manque : ${esc(manques.join(", "))}` : "Téléphone, ville, SIRET et prestations renseignés"),
      ligne(chiffres(d.siret).length === 14 ? (reg.etat === "verifie" ? true : null) : false, "Registre officiel",
        reg.etat === "aucun" ? "Aucun SIRET" : reg.etat === "demo" ? "Démo : registre non interrogé" : esc(REGISTRE[reg.etat]?.[1] || reg.etat) + (reg.nomOfficiel ? ` · ${esc(reg.nomOfficiel)}` : "")),
      ligne(infos.contrat_signe_le ? true : null, "Contrat de prestataire", infos.contrat_signe_le ? `Signé le ${jourCourt(infos.contrat_signe_le)}` : "Pas encore signé (il le signe depuis son espace)")].join("");
    const prenom = esc(d.prenom || "le Cleaner");
    let action;
    if (decide) action = `<div class="bo-decide ${decide}">${icone(decide === "valide" ? "valide" : "message")}
        <h2>${decide === "valide" ? "Dossier validé" : "Correction demandée"}</h2>
        <p>${decide === "valide" ? `${prenom} peut maintenant recevoir des missions.` : `${prenom} voit ce qu'il faut corriger dans son dossier.`}</p>
        <div class="bo-decide-boutons">${restants ? `<button type="button" class="bo-bouton-plein" data-suivant-dossier>Dossier suivant (${restants}) ›</button>` : ""}
          <button type="button" class="${restants ? "bo-bouton-verre" : "bo-bouton-plein"}" data-retour-liste>Retour aux dossiers</button></div></div>`;
    else if (b.aVerifier.length) action = `<h2>Encore ${b.aVerifier.length} pièce${b.aVerifier.length > 1 ? "s" : ""} à vérifier</h2>
        <p>Chaque pièce obligatoire doit être vue avant de décider.</p>
        <button type="button" class="bo-bouton-plein" data-revoir="${etapes.indexOf(b.aVerifier[0])}">Vérifier « ${esc(nomPiece(b.aVerifier[0].type))} » ›</button>`;
    else if (b.peutValider) action = `<h2>Tout est conforme</h2>
        <p>En validant, ${prenom} devient Cleaner validé : ses pièces sont acceptées et ${reservationsOuvertes() ? "il ou elle peut recevoir des missions" : "il ou elle pourra recevoir des missions dès l'ouverture des réservations (printemps)"}.</p>
        <label class="bo-prevenir"><input type="checkbox" data-prevenir checked> Prévenir ${prenom} par message (Messages de son espace)</label>
        <textarea data-message rows="6" maxlength="2000" aria-label="Message envoyé au Cleaner">${esc(messageValidation(d))}</textarea>
        <button type="button" class="bo-bouton-plein" data-valider>${icone("valide")} Valider le dossier</button>`;
    else { const motif = texteCorrection(etapes, d);
      action = `<h2>Correction à demander</h2>
        <p>Ce texte s'affiche dans le dossier de ${prenom} (« Mon dossier »). Vous pouvez le modifier.</p>
        <textarea data-motif rows="4" maxlength="500" aria-label="Ce que le Cleaner doit corriger">${esc(motif)}</textarea>
        <label class="bo-prevenir"><input type="checkbox" data-prevenir checked> Prévenir ${prenom} par message (Messages de son espace)</label>
        <button type="button" class="bo-bouton-refaire" data-corriger>Demander la correction</button>`; }
    return `<div class="bo-decision"><section class="bo-bilan"><h2>Bilan du dossier</h2><ul class="bo-bilan-liste">${pieces}</ul><ul class="bo-bilan-liste">${profil}</ul></section>
      <section class="bo-bilan-action" data-action-decision>${action}<p class="bo-dialogue-erreur" data-erreur-decision hidden></p></section></div>`;
  };

  /* ---------- dessin et actions */
  const dessiner = async () => {
    const t = ++tour;
    dessinerEtapes();
    const corps = vue.querySelector("[data-corps]");
    corps.setAttribute("aria-busy", "true");
    const html = actuelle === "decision" ? await corpsDecision() : await corpsPiece(actuelle);
    if (t !== tour || !corps.isConnected) return;
    corps.innerHTML = html; corps.removeAttribute("aria-busy");
    brancher(corps);
    // Pièce jamais analysée (déposée avant le 10/12/2026) : l'IA l'analyse dès qu'on l'ouvre, une fois.
    const doc = typeof actuelle === "number" ? etapes[actuelle]?.doc : null;
    if (doc && !doc.ia_avis && !modeDemo() && !analysees.has(doc.id)) {
      analysees.add(doc.id);
      const b = corps.querySelector(`[data-analyser="${doc.id}"]`); if (b) { b.disabled = true; b.textContent = "Analyse en cours…"; }
      analyserDocument(doc.id).then(async r => { if (r?.avis && t === tour) { await recharger(); dessiner(); } });
    }
  };
  const prevenir = async (zone, texte) => {
    if (!zone.querySelector("[data-prevenir]")?.checked || !texte.trim()) return true;
    const { data, error } = await supabase.rpc("envoyer_message", { p_fil: `support:${d.id}`, p_texte: texte.trim(), p_photo: "" }).then(r => r, () => ({ error: { message: "réseau" } }));
    return !error && (data === "ok" || data == null);
  };
  const brancher = corps => {
    corps.querySelectorAll("[data-image]").forEach(img => { let tourne = 0;
      const fig = img.closest("[data-vision]");
      fig.querySelector("[data-zoom]")?.addEventListener("click", () => fig.classList.toggle("zoom"));
      img.addEventListener("click", () => fig.classList.toggle("zoom"));
      fig.querySelector("[data-tourner]")?.addEventListener("click", () => { tourne = (tourne + 90) % 360; img.style.setProperty("--tourne", `${tourne}deg`); fig.classList.toggle("tourne", tourne % 180 !== 0); }); });
    // Pièce d'identité recto verso (29/12/2026) : un onglet par face, ou les deux.
    corps.querySelectorAll("[data-face]").forEach(b => b.onclick = () => { const fig = b.closest("[data-vision]");
      fig.querySelectorAll("[data-face]").forEach(x => { x.classList.toggle("actif", x === b); x.setAttribute("aria-selected", String(x === b)); });
      fig.querySelector("[data-face-zone]").dataset.faceZone = b.dataset.face; });
    corps.querySelector("[data-precedent]")?.addEventListener("click", () => aller(Math.max(0, actuelle - 1)));
    corps.querySelector("[data-suivant]")?.addEventListener("click", () => aller(actuelle >= etapes.length - 1 ? "decision" : actuelle + 1));
    corps.querySelectorAll("[data-revoir]").forEach(b => b.onclick = () => aller(Number(b.dataset.revoir)));
    corps.querySelector("[data-conforme]")?.addEventListener("click", conforme);
    corps.querySelectorAll("[data-analyser]").forEach(b => b.onclick = async () => {
      b.disabled = true; b.textContent = "Analyse en cours…";
      await analyserDocument(b.dataset.analyser, true); await recharger(); dessiner();
    });
    corps.querySelector("[data-refaire]")?.addEventListener("click", aRefaire);
    corps.querySelector("[data-suivant-dossier]")?.addEventListener("click", suivant);
    corps.querySelector("[data-retour-liste]")?.addEventListener("click", retour);
    corps.querySelector("[data-valider]")?.addEventListener("click", async e => {
      const b = e.currentTarget, err = corps.querySelector("[data-erreur-decision]"); b.disabled = true; err.hidden = true;
      try { await deciderDossier(d.id, true); }
      catch (x) { b.disabled = false; err.hidden = false; err.textContent = /sans_siret/.test(x.message) ? "Ce Cleaner n'a pas encore de SIRET actif : il ne peut pas être validé." : `Validation impossible : ${x.message}`; return; }
      const envoye = await prevenir(corps, corps.querySelector("[data-message]")?.value || "");
      decide = "valide"; await recharger(); dessiner();
      annoncer(envoye ? `Dossier de ${nomDe(d)} validé` : `Dossier validé, mais le message n'a pas pu partir : écrivez-lui depuis sa fiche.`, { erreur: !envoye });
    });
    corps.querySelector("[data-corriger]")?.addEventListener("click", async e => {
      const b = e.currentTarget, err = corps.querySelector("[data-erreur-decision]"), motif = corps.querySelector("[data-motif]").value.trim();
      if (!motif) { err.hidden = false; err.textContent = "Écrivez ce que le Cleaner doit corriger."; return; }
      b.disabled = true; err.hidden = true;
      try { await deciderDossier(d.id, false, motif); }
      catch (x) { b.disabled = false; err.hidden = false; err.textContent = `Envoi impossible : ${x.message}`; return; }
      const envoye = await prevenir(corps, messageCorrection(d, motif));
      decide = "corrige"; await recharger(); dessiner();
      annoncer(envoye ? `Correction demandée à ${nomDe(d)}` : "Correction enregistrée, mais le message n'a pas pu partir : écrivez-lui depuis sa fiche.", { erreur: !envoye });
    });
  };
  const conforme = async () => {
    const e = etapes[actuelle]; if (!e?.doc) return;
    const corps = vue.querySelector("[data-corps]");
    corps.querySelectorAll(".bo-controle-boutons button").forEach(b => { b.disabled = true; });
    try {
      if (e.type === "rc_pro") {
        const choix = [...corps.querySelectorAll("[data-activite]:checked")].map(c => c.value);
        const avant = [...(infos.rc_pro_activites || [])].sort().join(","), apres = [...choix].sort().join(",");
        if (avant !== apres) { await supabase.rpc("definir_activites_rc_pro", { p_cleaneur: d.id, p_activites: choix.length ? choix : null }); infos.rc_pro_activites = choix.length ? choix : null; }
      }
      await deciderDocument(e.doc.id, true);
    } catch (x) { annoncer(`Enregistrement impossible : ${x.message}`, { erreur: true }); dessiner(); return; }
    const ici = actuelle; await recharger();
    aller(prochaine(ici));
  };
  const aRefaire = async () => {
    const e = etapes[actuelle]; if (!e?.doc) return;
    const motif = await demanderMotif({ titre: `${nomPiece(e.type)} à refaire`, texte: `Le motif s'affiche dans le dossier de ${esc(d.prenom || "ce Cleaner")}.`,
      motifs: motifsRefus(e.type, d), valeur: e.doc.motif || e.doc.ia_resultat?.motif_fr || "", bouton: "Marquer à refaire", aide: "Motif (visible par le Cleaner)" });
    if (motif === null) return;
    try { await deciderDocument(e.doc.id, false, motif); } catch (x) { annoncer(`Enregistrement impossible : ${x.message}`, { erreur: true }); return; }
    const ici = actuelle; await recharger();
    aller(prochaine(ici));
  };
  // Raccourcis clavier (hors champs de saisie et fenêtres ouvertes) : un seul écouteur à la fois, retiré dès qu'on quitte l'écran.
  const racine = vue.querySelector(".bo-verif");
  const clavier = ev => {
    if (!racine.isConnected) { document.removeEventListener("keydown", clavier); if (clavierActif === clavier) clavierActif = null; return; }
    if (ev.target.closest("input, textarea, select, [contenteditable]") || document.querySelector("dialog[open]") || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const k = ev.key.toLowerCase();
    if (k === "c" && typeof actuelle === "number") { ev.preventDefault(); conforme(); }
    else if (k === "r" && typeof actuelle === "number") { ev.preventDefault(); aRefaire(); }
    else if (k === "arrowright") { ev.preventDefault(); aller(actuelle === "decision" ? "decision" : actuelle >= etapes.length - 1 ? "decision" : actuelle + 1); }
    else if (k === "arrowleft") { ev.preventDefault(); aller(actuelle === "decision" ? etapes.length - 1 : Math.max(0, actuelle - 1)); }
  };
  if (clavierActif) document.removeEventListener("keydown", clavierActif);
  clavierActif = clavier;
  document.addEventListener("keydown", clavier);
  await dessiner();
}
let clavierActif = null;
