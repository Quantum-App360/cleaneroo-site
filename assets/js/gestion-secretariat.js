// Back-office « Secrétariat » (26/12/2026, Michael : « préparer au maximum pour réduire nos charges ; un espace où on a juste à
// envoyer pour validation » ; « tri automatique, rangé proprement, une barre de recherche, attention au nom de chaque document »).
// 1. Documents : on dépose (glisser, choisir, ou photo au téléphone), l'IA lit la pièce (fonction lire-piece), le document reçoit un
//    nom clair « AAAA-MM-JJ · Fournisseur · Objet · Montant » et se range tout seul : Dépenses / année / mois, Ventes, Relevés,
//    Courriers, Attestations, Autres. Recherche sur tout (nom, fournisseur, objet, montant, résumé de l'IA, fiches du coffre-fort).
//    « Classer » crée la dépense dans le centre des affaires avec la pièce en justificatif.
// 2. Dossier du mois : un fichier .zip prêt à envoyer à l'expert-comptable (pièces bien nommées, tableau des mouvements, lisez-moi,
//    liste des manques). Rien n'est envoyé par Cleaneroo : Michael ou Vincent l'envoient, puis cochent « envoyé ».
// 3. Échéances : calendrier, rappel par e-mail 10 jours avant (cron rappels-echeances), la suivante se crée quand on coche « fait ».
// Base : outils/base-secretariat.sql. L'expert-comptable reste le professionnel qui tient et valide les comptes.
import { supabase } from "./donnees.js";
import { REGLES } from "./regles.js";
import { CATEGORIES as CAT_AFFAIRES } from "./gestion-affaires.js";

const FFLATE = new URL("../vendor/fflate-0.8.2.js", import.meta.url).href;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const TYPES = { facture_fournisseur: "Facture de fournisseur", recu: "Reçu ou ticket", facture_emise: "Facture émise", releve: "Relevé bancaire",
  courrier: "Courrier", attestation: "Attestation", autre: "Autre document" };
const FAMILLES_ECH = { fiscal: "Impôts", social: "Social", societe: "Société", assurance: "Assurance", banque: "Banque", interne: "Interne", autre: "Autre" };
const RECURRENCES = { aucune: "Une fois", mensuelle: "Chaque mois", trimestrielle: "Chaque trimestre", annuelle: "Chaque année" };
export const euros = c => c == null ? "" : `${(c / 100).toFixed(2).replace(".", ",")} €`;
const sansAccent = t => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const majuscule = t => t ? t.charAt(0).toUpperCase() + t.slice(1) : t;

/** Nom clair d'un document : « 2026-12-05 · Supabase · Hébergement de la base · 25,00 € ». */
export function nomDocument(p = {}) {
  return [p.date_doc || "Sans date", (p.fournisseur || "").trim() || (p.type === "courrier" ? "Expéditeur inconnu" : "Fournisseur inconnu"),
    majuscule((p.libelle || "").trim()) || TYPES[p.type] || "Document", p.montant_ttc_c != null ? euros(p.montant_ttc_c) : ""].filter(Boolean).join(" · ");
}
/** Nom de fichier propre (sans accent ni caractère spécial), même ordre : 2026-12-05_Supabase_Hebergement-de-la-base_25-00EUR.pdf */
export function nomFichier(p = {}, ext = "pdf") {
  const mot = t => sansAccent(t).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return [p.date_doc || "sans-date", mot(p.fournisseur) || "inconnu", mot(p.libelle) || mot(TYPES[p.type]) || "document",
    p.montant_ttc_c != null ? `${(p.montant_ttc_c / 100).toFixed(2).replace(".", "-")}EUR` : ""].filter(Boolean).join("_") + "." + (ext || "pdf");
}
/** Rangement automatique : [dossier, sous-dossier] ; les dépenses par année puis par mois. */
export function rangement(p = {}) {
  const an = p.date_doc ? p.date_doc.slice(0, 4) : "Sans date", mois = p.date_doc ? `${p.date_doc.slice(5, 7)} ${MOIS[Number(p.date_doc.slice(5, 7)) - 1]}` : "";
  if (["facture_fournisseur", "recu"].includes(p.type)) return ["Dépenses", an, mois];
  if (p.type === "facture_emise") return ["Ventes", an, mois];
  if (p.type === "releve") return ["Relevés bancaires", an, ""];
  if (p.type === "courrier") return ["Courriers", an, ""];
  if (p.type === "attestation") return ["Attestations", an, ""];
  return ["Autres", an, ""];
}
/** Recherche sans accent ni majuscule, sur le nom, le fournisseur, l'objet, le montant, la note et le résumé de l'IA. Tous les mots doivent y être. */
export function correspond(p, recherche) {
  const mots = sansAccent(recherche).toLowerCase().split(/\s+/).filter(Boolean);
  if (!mots.length) return true;
  const texte = sansAccent([nomDocument(p), p.fournisseur, p.libelle, p.note, p.ia?.resume, TYPES[p.type], p.categorie && CAT_AFFAIRES.sortie[p.categorie],
    p.montant_ttc_c != null ? (p.montant_ttc_c / 100).toFixed(2) : ""].join(" ")).toLowerCase();
  return mots.every(m => texte.includes(m.replace(",", ".")) || texte.includes(m));
}
/** Date suivante d'une échéance qui revient. */
export function echeanceSuivante(le, recurrence) {
  if (!le || recurrence === "aucune") return null;
  const [a, m, j] = le.split("-").map(Number), n = { mensuelle: 1, trimestrielle: 3, annuelle: 12 }[recurrence] || 0;
  const d = new Date(Date.UTC(a, m - 1 + n, 1)), dernier = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(j, dernier));
  return d.toISOString().slice(0, 10);
}
/** Ce qui manque dans le dossier d'un mois : pièces à vérifier, dépenses sans justificatif. */
export function manquesDuMois(pieces = [], mvts = [], mois) {
  const duMois = pieces.filter(p => p.mois === mois && p.statut !== "archive");
  return { aVerifier: duMois.filter(p => p.statut === "a_verifier").length,
    sansPiece: mvts.filter(x => String(x.le).slice(0, 7) === mois && x.sens === "sortie" && !x.justificatif).length };
}

/** Frais Stripe d'un mois pour un client pro : chaque mission payée par carte, ou un seul prélèvement SEPA groupé.
 * Tarifs publics Stripe France vérifiés le 26/12/2026 : carte européenne standard 1,5 % + 0,25 € ; prélèvement SEPA 0,35 €. */
export function fraisPaiement(missions, panierC) {
  const n = Math.max(0, Math.round(missions || 0)), p = Math.max(0, Math.round(panierC || 0));
  const carte = n * (Math.round(p * 0.015) + 25), sepa = n > 0 ? 35 : 0;
  return { carte, sepa, economie: carte - sepa };
}
/** Part utilisée d'une limite, en pourcentage arrondi. */
export const partUtilisee = (v, limite) => limite > 0 ? Math.round(v * 100 / limite) : 0;
const octets = o => o < 1024 * 1024 ? `${Math.round(o / 1024)} ko` : o < 1024 ** 3 ? `${Math.round(o / 1024 / 1024)} Mo` : `${(o / 1024 ** 3).toFixed(1).replace(".", ",")} Go`;

/** Financements sans céder de parts (étape 4). Vérifiés le 26/12/2026 sur des pages officielles ou spécialisées (liens) :
 * montants et conditions à reconfirmer auprès de l'organisme au moment du dossier. Aucun conseil : des faits et des dates. */
export const FINANCEMENTS = [
  { id: "initiative", nom: "Prêt d'honneur Initiative France", type: "Prêt personnel à 0 %, sans garantie",
    montant: "Selon l'association locale : par exemple 2 000 à 10 000 €, ou 5 000 à 25 000 € ailleurs", quand: "Business plan prêt, au moment de la création",
    conditions: "Toujours couplé à un prêt bancaire ; accompagnement gratuit. Tous secteurs sauf finance et immobilier. Associations locales, y compris en Guadeloupe et en Guyane.",
    pour: "Oui, c'est le plus accessible pour démarrer.", source: "https://mesaidespubliques.infogreffe.fr/aides/pret-honneur-creation-reprise-entreprise" },
  { id: "bft", nom: "Bourse French Tech (Bpifrance)", type: "Subvention", montant: "Au plus 70 % des dépenses ; plafond 30 000 € selon une source de 2026, 50 000 € selon une autre : à confirmer auprès de Bpifrance",
    quand: "Dans l'année qui suit l'immatriculation : la date compte", conditions: "Projet innovant en phase de démarrage, société de moins d'un an, le reste financé par des fonds propres.",
    pour: "Possible si Bpifrance juge le projet innovant (IA, plateforme). À tenter tôt.", source: "https://subventions.fr/insights/bourse-french-tech-guide/", delaiMois: 10 },
  { id: "cii", nom: "Crédit d'impôt innovation (CII)", type: "Crédit d'impôt", montant: "20 % des dépenses en métropole, 60 % dans les départements d'outre-mer ; dépenses retenues jusqu'à 400 000 € par an",
    quand: "Chaque année avec la déclaration fiscale, pour des dépenses faites jusqu'au 31/12/2027", conditions: "PME ; dépenses de conception de prototypes de produits nouveaux. Déclaré par l'expert-comptable.",
    pour: "À étudier avec l'expert-comptable pour le développement de l'appli.", source: "https://entreprendre.service-public.gouv.fr/vosdroits/F35494" },
  { id: "reseau-entreprendre", nom: "Prêt d'honneur Réseau Entreprendre", type: "Prêt personnel à 0 %, sans garantie", montant: "15 000 à 90 000 € selon le parcours",
    quand: "Création ou croissance", conditions: "Projets qui créent des emplois : selon les antennes, au moins 5 ou 6 emplois à 2 à 5 ans ; accompagnement par des chefs d'entreprise pendant 2 ans.",
    pour: "Plus tard, quand l'équipe grandira.", source: "https://les-aides.fr/aide/UBWP3w/reseau-entreprendre-vendee/pret-d-honneur-reseau-entreprendre-vendee.html" },
  { id: "jei", nom: "Jeune entreprise innovante (JEI)", type: "Exonération de cotisations patronales", montant: "Selon les salaires des personnes qui font de la recherche",
    quand: "Société de moins de 8 ans", conditions: "Au moins 20 % des charges en dépenses de recherche et développement.",
    pour: "Peu probable au début : il faut que la recherche pèse 20 % des charges.", source: "https://bpifrance-creation.fr/encyclopedie/aides-a-creation-a-reprise-dentreprise/aides-a-linnovation/jei-jeune-entreprise" },
];
const etat = { vue: null, titre: "", rebrancher: () => {}, onglet: "documents", pieces: [], mvts: [], missions: [], envois: [], echeances: [], coffre: [],
  installe: true, recherche: "", ouvert: null, mois: null, envoi: "", pages: [], couts: null, usage: null, simu: { clients: 5, missions: 8, panier: 60 } };

export async function ecranSecretariat(vue, titre, rebrancher = () => {}) {
  Object.assign(etat, { vue, titre, rebrancher });
  styles();
  vue.innerHTML = `${titre}<p class="bo-pied">Ouverture du secrétariat…</p>`;
  await charger();
  dessiner();
}
const LUS_EMAIL = new Set();   // une seule tentative de lecture par pièce reçue par e-mail et par ouverture
async function charger() {
  const lire = q => q.then(r => r, () => ({ data: null, error: { message: "réseau" } }));
  const [p, m, e, ec, co, d, cs, us, ve] = await Promise.all([
    lire(supabase.from("secretariat_pieces").select("*").order("date_doc", { ascending: false, nullsFirst: true }).order("cree_le", { ascending: false })),
    lire(supabase.from("affaires_mouvements").select("*").order("le", { ascending: false }).limit(3000)),
    lire(supabase.from("secretariat_envois").select("*")),
    lire(supabase.from("secretariat_echeances").select("*").order("le", { ascending: true, nullsFirst: false })),
    lire(supabase.from("coffre_documents").select("id, titre, categorie, ajoute_le").limit(500)),
    lire(supabase.from("demandes").select("reference, creneau, cree_le, statut, paiement_statut, paiement_c, versement_c, paiement_test").not("paiement_c", "is", null).limit(5000)),
    lire(supabase.from("couts_services").select("*").order("ordre")), lire(supabase.rpc("usage_plateforme")), lire(supabase.from("veille_regles").select("*").order("ordre"))]);
  etat.veille = ve.error ? null : ve.data || [];
  etat.couts = cs.error ? null : cs.data || []; etat.usage = us.error ? null : us.data;
  const PAYE = ["AUTORISE", "PAYEE", "PAYE", "RETENU", "VERSE", "CAPTURE"];
  Object.assign(etat, { installe: !p.error, pieces: p.data || [], mvts: m.data || [], envois: e.data || [], echeances: ec.data || [], coffre: co.data || [],
    missions: (d.data || []).filter(x => !x.paiement_test && x.statut !== "ANNULEE" && PAYE.includes(x.paiement_statut)).map(x => {
      const prix = x.paiement_c || 0, f = (REGLES.FRAIS_SERVICE_PARTICULIER_PCT ?? 5) / 100, com = (REGLES.COMMISSION_GRATUIT_PB || 2000) / 10000;
      return { le: String(x.creneau || x.cree_le).slice(0, 10), reference: x.reference, prix, revenu: x.versement_c != null ? prix - x.versement_c : Math.round(prix / (1 + f) * (f + com)), estime: x.versement_c == null };
    }) });
  // Dépôt par e-mail (27/12/2026) : les pièces reçues par e-mail sont lues par l'IA à l'ouverture (5 à la fois).
  etat.pieces.filter(x => !x.ia_le && /^Reçu par e-mail/.test(x.note || "") && !LUS_EMAIL.has(x.id)).slice(0, 5)
    .forEach(x => LUS_EMAIL.add(x.id) && supabase.functions.invoke("lire-piece", { body: { id: x.id } }).then(() => rafraichir(false), () => null));
  const rg = await lire(supabase.from("secretariat_reglages").select("valeur").eq("cle", "depot_expediteurs").maybeSingle());
  etat.depot = rg.error ? null : (rg.data?.valeur || []);
  if (!etat.mois) { const d0 = new Date(); d0.setDate(1); d0.setMonth(d0.getMonth() - 1); etat.mois = d0.toISOString().slice(0, 7); }
}

const OUTILS = ["banque", "ventes", "contrats", "frais", "courriers"];
function dessiner() {
  const v = etat.vue;
  if (!etat.installe) { v.innerHTML = `${etat.titre}<section class="bo-verre se-bloc"><h2>Secrétariat</h2><p>La base du secrétariat n'est pas encore installée (outils/base-secretariat.sql).</p></section>`; return; }
  const aVerifier = etat.pieces.filter(p => p.statut === "a_verifier").length;
  const proches = etat.echeances.filter(x => x.statut === "a_faire" && x.le && (new Date(x.le) - new Date()) / 864e5 <= 10).length;
  v.innerHTML = `${etat.titre}<div class="se">
    <p class="se-intro">Claude prépare, vous vérifiez et vous envoyez. L'expert-comptable reste le professionnel qui tient et valide les comptes.</p>
    <nav class="se-onglets" role="tablist">${[["documents", `Documents${aVerifier ? ` (${aVerifier} à vérifier)` : ""}`], ["compta", "Comptabilité"], ["banque", "Banque et trésorerie"], ["ventes", "Devis et factures"], ["mois", "Dossier du mois"], ["echeances", `Échéances${proches ? ` (${proches} proche${proches > 1 ? "s" : ""})` : ""}`], ["charges", "Charges"], ["contrats", "Contrats"], ["frais", "Notes de frais"], ["courriers", "Courriers"], ["financements", "Financements"], ["veille", `Veille${(etat.veille || []).some(x => x.statut === "changement") ? " (à regarder)" : ""}`]]
      .map(([k, l]) => `<button type="button" role="tab" aria-selected="${etat.onglet === k}" data-se-onglet="${k}">${esc(l)}</button>`).join("")}</nav>
    <div id="se-contenu">${etat.onglet === "documents" ? vueDocuments() : etat.onglet === "compta" ? `<div id="se-compta"><p class="bo-pied">Ouverture de la comptabilité…</p></div>` : OUTILS.includes(etat.onglet) ? `<div id="se-outil"><p class="bo-pied">Ouverture…</p></div>` : etat.onglet === "mois" ? vueMois() : etat.onglet === "charges" ? vueCharges() : etat.onglet === "financements" ? vueFinancements() : etat.onglet === "veille" ? vueVeille() : vueEcheances()}</div>
    <p class="se-etat" role="status" aria-live="polite"></p></div>`;
  v.querySelectorAll("[data-se-onglet]").forEach(b => b.onclick = () => { etat.onglet = b.dataset.seOnglet; dessiner(); });
  brancher();
  etat.rebrancher();
  // Comptabilité (27/12/2026) : module à part, qui redessine seulement son bloc.
  const cp = v.querySelector("#se-compta");
  // Lot 2 (27/12/2026) : banque, devis et factures, contrats, notes de frais, courriers (module à part).
  const ou = v.querySelector("#se-outil");
  if (ou) import("./gestion-secretariat-outils.js").then(m => m.blocOutil(ou, etat.onglet, { dire, mvts: etat.mvts, pieces: etat.pieces })).catch(() => { ou.innerHTML = `<p class="se-alerte">Cet outil n'a pas pu s'ouvrir. Rechargez la page.</p>`; });
  if (cp) import("./gestion-comptabilite.js").then(m => m.blocComptabilite(cp, { dire, pieces: etat.pieces, mvts: etat.mvts })).catch(() => { cp.innerHTML = `<p class="se-alerte">La comptabilité n'a pas pu s'ouvrir. Rechargez la page.</p>`; });
}
const dire = t => { const e = etat.vue.querySelector(".se-etat"); if (e) e.textContent = t; };

/* ------------------------------------------------------------------ documents */
function vueDocuments() {
  const liste = etat.pieces.filter(p => p.statut !== "archive" && correspond(p, etat.recherche));
  const enLecture = liste.filter(p => p.statut === "a_verifier" && !p.ia_le && !p.date_doc && Date.now() - new Date(p.cree_le) < 120000), aVerifier = liste.filter(p => p.statut === "a_verifier");
  const arbre = {};
  for (const p of liste.filter(p => !enLecture.includes(p))) { const [a, b, c] = rangement(p); ((arbre[a] ||= {})[b] ||= {})[c || ""] ||= []; arbre[a][b][c || ""].push(p); }
  const ordre = ["Dépenses", "Ventes", "Relevés bancaires", "Courriers", "Attestations", "Autres"];
  const coffre = etat.recherche ? etat.coffre.filter(d => correspond({ libelle: d.titre, fournisseur: d.categorie }, etat.recherche)) : [];
  const ligne = p => `<li><button type="button" class="se-doc${etat.ouvert === p.id ? " ouvert" : ""}" data-ouvrir="${esc(p.id)}"><span class="se-nom">${esc(nomDocument(p))}</span>
    <small>${esc(TYPES[p.type] || "")}${p.categorie ? ` · ${esc(CAT_AFFAIRES.sortie[p.categorie] || p.categorie)}` : ""}${p.mouvement_id ? " · dans les comptes" : ""}${p.statut === "a_verifier" ? ` · <b class="se-a-verifier">à vérifier</b>` : ""}</small></button>
    ${etat.ouvert === p.id ? fiche(p) : ""}</li>`;
  const tel = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  return `<section class="bo-verre se-bloc"><div class="se-entree${tel ? " tel" : ""}">
      <button type="button" class="se-scan" id="se-scan"><b>Numériser avec l'appareil photo</b><span>Photographiez la facture ou le courrier, page par page : un PDF propre est créé, lu, nommé et rangé tout seul.</span></button>
      <input type="file" id="se-photo" accept="image/*" capture="environment" hidden>
      <div class="se-depot" id="se-depot" tabindex="0" role="button" aria-label="Déposer des documents">
        <b>${tel ? "Choisir un fichier" : "Glisser un document ici"}</b><span>${tel ? "PDF ou image déjà sur le téléphone." : "Ou cliquez pour choisir. PDF, JPEG, PNG : lus, nommés et rangés tout seuls."}</span>
        <input type="file" id="se-fichiers" accept="application/pdf,image/jpeg,image/png,image/webp" multiple hidden></div></div>
    ${etat.pages.length ? `<div class="se-pages"><p><b>${etat.pages.length} page${etat.pages.length > 1 ? "s" : ""} numérisée${etat.pages.length > 1 ? "s" : ""}</b></p>
      <div class="se-vignettes">${etat.pages.map((u, i) => `<figure><img src="${u}" alt="Page ${i + 1}"><button type="button" class="se-btn" data-retirer-page="${i}" aria-label="Retirer la page ${i + 1}">Retirer</button></figure>`).join("")}</div>
      <div class="se-actions"><button type="button" class="se-btn" id="se-page-plus">Ajouter une page</button><button type="button" class="se-btn se-plein" id="se-scan-fin">Terminer et ranger</button>
        <button type="button" class="se-btn" id="se-scan-annuler">Annuler</button></div></div>` : ""}
    <label class="se-cherche"><span class="sr">Rechercher un document</span><input type="search" id="se-recherche" placeholder="Rechercher : fournisseur, objet, montant, mois…" value="${esc(etat.recherche)}" autocomplete="off"></label>
    ${etat.recherche ? `<p class="petit muet">${liste.length} document${liste.length > 1 ? "s" : ""}${coffre.length ? ` et ${coffre.length} dans le coffre-fort` : ""} pour « ${esc(etat.recherche)} ».</p>` : ""}
    ${enLecture.length ? `<h3>Lecture en cours (${enLecture.length})</h3><p class="petit muet">Quelques secondes : le document se range tout seul ensuite.</p><ul class="se-liste">${enLecture.map(ligne).join("")}</ul>` : ""}
    ${aVerifier.length ? `<p class="petit muet">${aVerifier.length} document${aVerifier.length > 1 ? "s rangés sont" : " rangé est"} « à vérifier » : un coup d'œil, puis « Classer » pour l'ajouter aux comptes.</p>` : ""}
    ${ordre.filter(a => arbre[a]).map(a => `<details class="se-dossier" ${etat.recherche || a === "Dépenses" ? "open" : ""}><summary>${esc(a)} <span class="muet">(${Object.values(arbre[a]).flatMap(x => Object.values(x)).flat().length})</span></summary>
      ${Object.keys(arbre[a]).sort().reverse().map(an => `<details class="se-dossier" ${etat.recherche || an === String(new Date().getFullYear()) ? "open" : ""}><summary>${esc(an)}</summary>
        ${Object.keys(arbre[a][an]).sort().reverse().map(m => `${m ? `<p class="se-mois">${esc(m)}</p>` : ""}<ul class="se-liste">${arbre[a][an][m].map(ligne).join("")}</ul>`).join("")}</details>`).join("")}</details>`).join("")}
    ${coffre.length ? `<h3>Dans le coffre-fort</h3><ul class="se-liste">${coffre.map(d => `<li><span class="se-nom">${esc(d.titre)}</span> <small class="muet">rubrique Coffre-fort</small></li>`).join("")}</ul>` : ""}
    ${etat.depot ? `<details class="se-dossier"><summary>Recevoir les factures par e-mail</summary>
      <p class="petit">Transférez une facture reçue par e-mail à l'adresse de réception de Cleaneroo : ses pièces jointes (PDF, photos) arrivent ici, lues, nommées et rangées « à vérifier ». Seules les adresses ci-dessous sont acceptées.</p>
      <p class="petit muet">${etat.depot.length ? "" : "Pas encore actif : "}l'adresse de réception et le secret du webhook sont à créer dans Resend (voir la liste « ce qu'il me reste à faire »).</p>
      <form class="se-champs" id="se-depot-mails"><label class="se-large">Adresses autorisées (séparées par des virgules)<input name="mails" value="${esc(etat.depot.join(", "))}" maxlength="400"></label>
      <div class="se-actions"><button class="se-btn">Enregistrer</button></div></form></details>` : ""}
    ${!liste.length && !coffre.length ? `<p class="muet">${etat.recherche ? "Aucun document ne correspond." : "Aucun document pour l'instant. Déposez la première facture ci-dessus."}</p>` : ""}</section>`;
}
function fiche(p) {
  const opt = (o, v) => Object.entries(o).map(([k, l]) => `<option value="${k}"${v === k ? " selected" : ""}>${esc(l)}</option>`).join("");
  const ia = p.ia || {};
  return `<form class="se-fiche" data-fiche="${esc(p.id)}">
    <p class="se-nom-propose">Nom du document : <b>${esc(nomDocument(p))}</b></p>
    ${ia.resume ? `<p class="petit muet">Lu par l'IA : ${esc(ia.resume)}${ia.devise && ia.devise !== "EUR" ? ` (montant en ${esc(ia.devise)} : à convertir)` : ""}</p>` : p.ia_le ? "" : `<p class="petit muet">Lecture par l'IA en cours ou pas encore faite.</p>`}
    <div class="se-champs">
      <label>Type<select name="type">${opt(TYPES, p.type)}</select></label>
      <label>Date<input type="date" name="date_doc" value="${esc(p.date_doc || "")}"></label>
      <label>Fournisseur ou expéditeur<input name="fournisseur" value="${esc(p.fournisseur || "")}" maxlength="80"></label>
      <label>Objet<input name="libelle" value="${esc(p.libelle || "")}" maxlength="120"></label>
      <label>Montant TTC (€)<input name="montant" inputmode="decimal" value="${p.montant_ttc_c != null ? (p.montant_ttc_c / 100).toFixed(2).replace(".", ",") : ""}"></label>
      <label>Dont TVA (€)<input name="tva" inputmode="decimal" value="${p.tva_c != null ? (p.tva_c / 100).toFixed(2).replace(".", ",") : ""}"></label>
      <label>Catégorie de dépense<select name="categorie"><option value="">—</option>${opt(CAT_AFFAIRES.sortie, p.categorie)}</select></label>
      <label class="se-large">Note<input name="note" value="${esc(p.note || "")}" maxlength="300"></label></div>
    <div class="se-actions"><button type="button" class="se-btn" data-voir="${esc(p.id)}">Ouvrir le fichier</button>
      <button type="button" class="se-btn" data-relire="${esc(p.id)}">Relire avec l'IA</button>
      <button type="submit" class="se-btn se-plein">${p.statut === "classe" ? "Enregistrer" : ["facture_fournisseur", "recu"].includes(p.type) ? "Classer et ajouter aux dépenses" : "Classer"}</button>
      <button type="button" class="se-btn" data-archiver="${esc(p.id)}">Ranger aux archives</button></div></form>`;
}
const centimes = t => { const s = String(t || "").replace(/\s|€/g, "").replace(",", "."); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };

async function deposer(fichiers) {
  const ok = [...fichiers].filter(f => /pdf|jpeg|png|webp/.test(f.type) && f.size <= 15 * 1024 * 1024);
  if (!ok.length) return dire("Formats acceptés : PDF, JPEG, PNG, WEBP, 15 Mo au plus.");
  let n = 0;
  for (const f of ok) {
    dire(`Envoi ${++n} sur ${ok.length}…`);
    const ext = f.type === "application/pdf" ? "pdf" : f.type.split("/")[1].replace("jpeg", "jpg");
    const chemin = `${new Date().getFullYear()}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from("pieces-comptables").upload(chemin, f, { contentType: f.type });
    if (error) { dire(`« ${f.name} » n'a pas pu être envoyé. Réessayez.`); continue; }
    const { data } = await supabase.from("secretariat_pieces").insert({ chemin, nom_fichier: f.name }).select("id").single();
    if (data?.id) supabase.functions.invoke("lire-piece", { body: { id: data.id } }).then(() => rafraichir(false), () => null);
  }
  dire(`${ok.length} document${ok.length > 1 ? "s" : ""} déposé${ok.length > 1 ? "s" : ""}. Lecture par l'IA en cours : quelques secondes.`);
  await rafraichir(false);
}
/* Numérisation au téléphone (26/12/2026) : photo redressée en taille (1600 px au plus), contraste renforcé pour un rendu « scanner »,
 * plusieurs pages réunies en un seul PDF (pdf-lib), puis dépôt normal : lecture par l'IA, nom clair, rangement automatique. */
const PDFLIB = new URL("../vendor/pdf-lib-1.17.1.js", import.meta.url).href;
/** Taille de sortie d'une photo : côté le plus long ramené à max, proportions gardées. */
export function tailleScan(l, h, max = 1600) { const r = Math.min(1, max / Math.max(l, h || 1)); return [Math.round(l * r), Math.round(h * r)]; }
async function preparerPage(fichier) {
  const img = await createImageBitmap(fichier, { imageOrientation: "from-image" }).catch(() => null);
  if (!img) throw new Error("image");
  const [l, h] = tailleScan(img.width, img.height), c = document.createElement("canvas"); c.width = l; c.height = h;
  const x = c.getContext("2d"); x.filter = "contrast(1.3) brightness(1.08) saturate(0.85)"; x.drawImage(img, 0, 0, l, h);
  return c.toDataURL("image/jpeg", 0.82);
}
async function pdfDesPages(pages) {
  const { PDFDocument } = await import(PDFLIB), pdf = await PDFDocument.create();
  for (const u of pages) {
    const j = await pdf.embedJpg(Uint8Array.from(atob(u.split(",")[1]), c => c.charCodeAt(0)));
    const portrait = j.height >= j.width, L = portrait ? 595 : 842, H = portrait ? 842 : 595, r = Math.min((L - 24) / j.width, (H - 24) / j.height);
    pdf.addPage([L, H]).drawImage(j, { x: (L - j.width * r) / 2, y: (H - j.height * r) / 2, width: j.width * r, height: j.height * r });
  }
  return new File([await pdf.save()], `numerisation-${new Date().toISOString().slice(0, 10)}.pdf`, { type: "application/pdf" });
}

async function rafraichir(garderMessage = true) { const m = etat.vue.querySelector(".se-etat")?.textContent; await charger(); dessiner(); if (garderMessage && m) dire(m); }

async function classer(form) {
  const p = etat.pieces.find(x => x.id === form.dataset.fiche); if (!p) return;
  const f = new FormData(form), montant = centimes(f.get("montant")), tva = centimes(f.get("tva"));
  if (Number.isNaN(montant) || Number.isNaN(tva)) return dire("Montant illisible : écrivez par exemple 25,90.");
  const maj = { type: f.get("type"), date_doc: f.get("date_doc") || null, fournisseur: String(f.get("fournisseur")).trim() || null, libelle: String(f.get("libelle")).trim() || null,
    montant_ttc_c: montant, tva_c: tva, categorie: f.get("categorie") || null, note: String(f.get("note")).trim() || null, statut: "classe" };
  const depense = ["facture_fournisseur", "recu"].includes(maj.type);
  if (depense && (!maj.date_doc || montant == null)) return dire("Pour une dépense, il faut au moins la date et le montant.");
  if (depense) {
    const ligne = { le: maj.date_doc, sens: "sortie", categorie: maj.categorie || "autre", libelle: nomDocument({ ...p, ...maj }).slice(0, 200), montant_c: montant, tva_c: tva, justificatif: `pieces-comptables/${p.chemin}` };
    const r = p.mouvement_id ? await supabase.from("affaires_mouvements").update(ligne).eq("id", p.mouvement_id).select("id").single()
      : await supabase.from("affaires_mouvements").insert(ligne).select("id").single();
    if (r.error) return dire("La dépense n'a pas pu être ajoutée aux comptes. Réessayez.");
    maj.mouvement_id = r.data.id;
  }
  const { error } = await supabase.from("secretariat_pieces").update(maj).eq("id", p.id);
  if (error) return dire("Pas enregistré. Réessayez.");
  etat.ouvert = null; await rafraichir(false); dire(depense ? "Classé et ajouté aux dépenses du centre des affaires." : "Classé.");
}

/* ------------------------------------------------------------------ dossier du mois */
function moisDisponibles() {
  const s = new Set([etat.mois]);
  for (const p of etat.pieces) if (p.mois) s.add(p.mois);
  for (const x of etat.mvts) s.add(String(x.le).slice(0, 7));
  for (const x of etat.missions) s.add(x.le.slice(0, 7));
  return [...s].filter(Boolean).sort().reverse();
}
const nomMois = k => { const [a, m] = k.split("-"); return `${MOIS[Number(m) - 1]} ${a}`; };
function vueMois() {
  const k = etat.mois, pieces = etat.pieces.filter(p => p.mois === k && p.statut === "classe"), mvts = etat.mvts.filter(x => String(x.le).slice(0, 7) === k), mi = etat.missions.filter(x => x.le.slice(0, 7) === k);
  const man = manquesDuMois(etat.pieces, etat.mvts, k), envoi = etat.envois.find(e => e.mois === k);
  const sorties = mvts.filter(x => x.sens === "sortie").reduce((s, x) => s + (x.montant_c || 0), 0), entrees = mvts.filter(x => x.sens === "entree").reduce((s, x) => s + (x.montant_c || 0), 0) + mi.reduce((s, x) => s + x.revenu, 0);
  return `<section class="bo-verre se-bloc"><label>Mois <select id="se-mois">${moisDisponibles().map(m => `<option value="${m}"${m === k ? " selected" : ""}>${esc(nomMois(m))}</option>`).join("")}</select></label>
    <ul class="se-resume"><li><b>${pieces.length}</b> pièce${pieces.length > 1 ? "s" : ""} classée${pieces.length > 1 ? "s" : ""}</li><li><b>${mvts.length + mi.length}</b> mouvement${mvts.length + mi.length > 1 ? "s" : ""}</li>
      <li>Entrées <b>${euros(entrees) || "0,00 €"}</b></li><li>Sorties <b>${euros(sorties) || "0,00 €"}</b></li></ul>
    ${man.aVerifier || man.sansPiece ? `<p class="se-alerte">${[man.aVerifier && `${man.aVerifier} pièce${man.aVerifier > 1 ? "s" : ""} encore à vérifier`, man.sansPiece && `${man.sansPiece} dépense${man.sansPiece > 1 ? "s" : ""} sans justificatif`].filter(Boolean).join(" · ")}. Vous pouvez envoyer quand même : ce sera écrit dans le lisez-moi.</p>`
      : `<p class="se-ok">Rien ne manque pour ce mois.</p>`}
    <div class="se-actions"><button type="button" class="se-btn se-plein" id="se-zip">Télécharger le dossier de ${esc(nomMois(k))} (.zip)</button>
      ${envoi ? `<span class="se-ok">Envoyé à l'expert-comptable le ${new Date(envoi.envoye_le).toLocaleDateString("fr-FR")}</span> <button type="button" class="se-btn" id="se-annuler-envoi">Annuler</button>`
        : `<button type="button" class="se-btn" id="se-envoye">J'ai envoyé ce dossier à l'expert-comptable</button>`}</div>
    <p class="petit muet">Le fichier contient les pièces avec un nom clair (date, fournisseur, objet, montant), le tableau des mouvements (à ouvrir dans un tableur) et un lisez-moi qui dit ce qui manque. Envoyez-le par e-mail ou déposez-le sur l'espace de votre cabinet.</p></section>`;
}
async function telechargerZip() {
  const k = etat.mois, b = etat.vue.querySelector("#se-zip"); b.disabled = true; b.textContent = "Préparation…";
  try {
    const { zipSync, strToU8 } = await import(FFLATE);
    const fichiers = {}, pieces = etat.pieces.filter(p => p.mois === k && p.statut === "classe"), noms = new Set();
    for (const p of pieces) {
      const { data } = await supabase.storage.from("pieces-comptables").download(p.chemin);
      if (!data) continue;
      let nom = nomFichier(p, p.chemin.split(".").pop()), i = 2; while (noms.has(nom)) nom = nom.replace(/(\.\w+)$/, `_${i++}$1`); noms.add(nom);
      const [dossier] = rangement(p);
      fichiers[`${sansAccent(dossier).replace(/\s+/g, "-")}/${nom}`] = new Uint8Array(await data.arrayBuffer());
    }
    const n = c => c == null ? "" : (c / 100).toFixed(2).replace(".", ",");
    const lignes = [["Date", "Sens", "Catégorie", "Libellé", "Montant TTC", "Dont TVA", "Justificatif", "Origine"],
      ...etat.mvts.filter(x => String(x.le).slice(0, 7) === k).map(x => [x.le, x.sens, CAT_AFFAIRES[x.sens]?.[x.categorie] || x.categorie, x.libelle, n(x.montant_c), n(x.tva_c),
        x.justificatif ? (pieces.find(p => p.mouvement_id === x.id) ? nomFichier(pieces.find(p => p.mouvement_id === x.id), x.justificatif.split(".").pop()) : "oui") : "MANQUANT", "saisie"]),
      ...etat.missions.filter(x => x.le.slice(0, 7) === k).map(x => [x.le, "entree", CAT_AFFAIRES.entree.commissions, `Mission ${x.reference}`, n(x.revenu), "", "Stripe", x.estime ? "montant estimé" : "automatique"])];
    fichiers[`mouvements-${k}.csv`] = strToU8("\ufeff" + lignes.map(l => l.map(c => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n"));
    const man = manquesDuMois(etat.pieces, etat.mvts, k);
    fichiers["LISEZ-MOI.txt"] = strToU8([`Cleaneroo - dossier comptable de ${nomMois(k)}`, `Préparé le ${new Date().toLocaleDateString("fr-FR")} depuis le back-office (rubrique Secrétariat).`, "",
      `Contenu : ${pieces.length} pièce(s) rangées par dossier (Depenses, Ventes, Releves-bancaires, Courriers, Attestations, Autres),`,
      `nommées « date_fournisseur_objet_montant », et le tableau mouvements-${k}.csv (séparateur point-virgule, montants en euros TTC).`,
      "Les commissions des missions viennent des paiements Stripe ; « montant estimé » = versement au Cleaner pas encore fait.", "",
      man.aVerifier || man.sansPiece ? `À noter : ${[man.aVerifier && `${man.aVerifier} pièce(s) pas encore vérifiée(s), non incluse(s)`, man.sansPiece && `${man.sansPiece} dépense(s) sans justificatif (marquées MANQUANT)`].filter(Boolean).join(" ; ")}.` : "Rien ne manque.",
      "", "Merci de nous dire si une pièce ou une information vous manque.", "L'équipe Cleaneroo"].join("\r\n"));
    const zip = zipSync(fichiers, { level: 6 });
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([zip], { type: "application/zip" })); a.download = `Cleaneroo-dossier-comptable-${k}.zip`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 8000);
    dire("Dossier téléchargé. Vérifiez-le, envoyez-le, puis cochez « J'ai envoyé ».");
  } catch (e) { dire("Le dossier n'a pas pu être préparé. Réessayez."); }
  b.disabled = false; b.textContent = `Télécharger le dossier de ${nomMois(k)} (.zip)`;
}

/* ------------------------------------------------------------------ échéances */
function vueEcheances() {
  const aFaire = etat.echeances.filter(x => x.statut === "a_faire").sort((a, b) => (a.le || "9999") < (b.le || "9999") ? -1 : 1), faites = etat.echeances.filter(x => x.statut === "fait").slice(-10).reverse();
  const jours = le => Math.ceil((new Date(le) - new Date(new Date().toDateString())) / 864e5);
  return `<section class="bo-verre se-bloc"><p class="petit muet">Un e-mail part vers l'équipe 10 jours avant chaque date. Quand vous cochez « Fait », la suivante se crée toute seule.</p>
    <ul class="se-ech">${aFaire.map(x => { const j = x.le ? jours(x.le) : null;
      return `<li class="${j != null && j < 0 ? "retard" : j != null && j <= 10 ? "proche" : ""}"><div><b>${esc(x.titre)}</b> <small class="muet">${esc(FAMILLES_ECH[x.famille] || "")} · ${esc(RECURRENCES[x.recurrence] || "")}</small>
        ${x.detail ? `<p class="petit muet" style="margin:2px 0">${esc(x.detail)}</p>` : ""}</div>
        <div class="se-ech-act"><input type="date" value="${esc(x.le || "")}" data-date="${esc(x.id)}" aria-label="Date de l'échéance">
        ${x.le ? `<small>${j < 0 ? `en retard de ${-j} j` : j === 0 ? "aujourd'hui" : `dans ${j} j`}</small>` : `<small class="muet">${x.a_confirmer ? "date à confirmer avec l'expert-comptable" : "date à fixer"}</small>`}
        <button type="button" class="se-btn" data-fait="${esc(x.id)}">Fait</button></div></li>`; }).join("")}</ul>
    <form id="se-nouvelle" class="se-champs" style="margin-top:12px"><label>Nouvelle échéance<input name="titre" required maxlength="120" placeholder="Ex. : paiement de l'assurance"></label>
      <label>Date<input type="date" name="le"></label><label>Revient<select name="recurrence">${Object.entries(RECURRENCES).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></label>
      <label>Famille<select name="famille">${Object.entries(FAMILLES_ECH).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></label>
      <button type="submit" class="se-btn se-plein">Ajouter</button></form>
    ${faites.length ? `<details><summary class="petit">Faites récemment (${faites.length})</summary><ul class="se-liste">${faites.map(x => `<li class="petit">${esc(x.titre)}${x.le ? ` · ${esc(x.le)}` : ""} · fait le ${new Date(x.fait_le).toLocaleDateString("fr-FR")}</li>`).join("")}</ul></details>` : ""}</section>`;
}

/* ------------------------------------------------------------------ charges */
function vueCharges() {
  const u = etat.usage, mensuels = etat.mvts.filter(x => x.sens === "sortie" && x.mensuel), totalMvts = mensuels.reduce((s, x) => s + (x.montant_c || 0), 0);
  const jauge = (lib, v, lim, f) => { const pct = partUtilisee(v, lim); return `<li><span>${esc(lib)} : <b>${esc(f(v))}</b> sur ${esc(f(lim))} (${pct} %)</span>
    <span class="se-barre"><span style="width:${Math.min(100, pct)}%;background:${pct >= 80 ? "#ff9c8f" : pct >= 50 ? "#ffcf7a" : "#7CE3C1"}"></span></span></li>`; };
  const f = fraisPaiement(etat.simu.missions, etat.simu.panier * 100), parMois = f.economie * etat.simu.clients;
  return `<section class="bo-verre se-bloc"><h3 style="margin-top:0">Ce que coûte Cleaneroo chaque mois</h3>
    ${etat.couts ? `<table class="se-table"><thead><tr><th>Service</th><th>Offre</th><th>Par mois</th><th>Limites et remarques</th></tr></thead><tbody>
      ${etat.couts.map(c => `<tr><td><b>${esc(c.nom)}</b></td><td>${esc(c.offre || "")}</td><td><input class="se-prix" data-cout="${esc(c.id)}" inputmode="decimal" value="${(c.prix_mensuel_c / 100).toFixed(2).replace(".", ",")}" aria-label="Prix mensuel de ${esc(c.nom)}"> €</td>
        <td class="petit">${esc(c.limites || "")}${c.note ? `<br><span class="muet">${esc(c.note)}</span>` : ""}</td></tr>`).join("")}</tbody>
      <tfoot><tr><td colspan="2"><b>Total des services</b></td><td><b>${euros(etat.couts.reduce((s, c) => s + (c.prix_mensuel_c || 0), 0)) || "0,00 €"}</b></td><td class="petit muet">Dépenses « mensuelles » du centre des affaires : ${euros(totalMvts) || "0,00 €"}</td></tr></tfoot></table>
      <p class="petit muet">Limites vérifiées le 26/12/2026 sur les pages de prix de Supabase, Resend et Stripe. Corrigez un prix directement dans le tableau.</p>`
      : `<p class="petit">La base des charges n'est pas encore installée (outils/base-charges.sql).</p>`}</section>
    <section class="bo-verre se-bloc"><h3 style="margin-top:0">Offre gratuite de Supabase</h3>
    ${u ? `<ul class="se-jauges">${jauge("Base de données", u.base_octets, u.base_limite, octets)}${jauge("Fichiers", u.fichiers_octets, u.fichiers_limite, octets)}${jauge("Comptes actifs sur 30 jours", u.actifs_30j, u.actifs_limite, n => n.toLocaleString("fr-FR"))}</ul>
      <p class="petit muet">Au-delà de 80 %, la ligne apparaît dans « À décider » et dans le bilan du lundi. E-mails : l'offre gratuite de Resend s'arrête à 100 par jour ; le passage à l'offre payante est la première dépense à prévoir.</p>`
      : `<p class="petit muet">Mesure indisponible tant que la base des charges n'est pas installée.</p>`}</section>
    <section class="bo-verre se-bloc"><h3 style="margin-top:0">Prélèvement mensuel pour les pros : combien on économise</h3>
    <p class="petit muet">Au lieu de payer chaque mission par carte, une conciergerie ou un hôtel paie une fois par mois par prélèvement SEPA.</p>
    <div class="se-champs"><label>Clients pros<input type="number" min="0" max="10000" data-simu="clients" value="${etat.simu.clients}"></label>
      <label>Missions par client et par mois<input type="number" min="0" max="1000" data-simu="missions" value="${etat.simu.missions}"></label>
      <label>Prix moyen d'une mission (€)<input type="number" min="0" max="5000" data-simu="panier" value="${etat.simu.panier}"></label></div>
    <p>Par client : carte <b>${euros(f.carte)}</b> par mois, prélèvement <b>${euros(f.sepa)}</b>. Économie pour ${etat.simu.clients} client${etat.simu.clients > 1 ? "s" : ""} : <b>${euros(parMois)}</b> par mois, <b>${euros(parMois * 12)}</b> par an.</p>
    <p class="petit muet">Calcul sur les tarifs publics de Stripe France (hors cartes premium et hors Europe). La mise en place se décide avec vous : voir la liste « ce qu'il me reste à faire ».</p></section>`;
}

/* ------------------------------------------------------------------ financements */
function vueFinancements() {
  const suivi = id => etat.echeances.find(x => x.titre.startsWith(`Financement : ${FINANCEMENTS.find(f => f.id === id)?.nom}`));
  return `<section class="bo-verre se-bloc"><h3 style="margin-top:0">Trouver de l'argent sans céder de parts</h3>
    <p class="petit muet">Vérifié le 26/12/2026. Les montants changent selon les années et les régions : chaque dossier se reconfirme auprès de l'organisme. Rien ici n'est un conseil financier.</p>
    <div class="se-aides">${FINANCEMENTS.map(f => { const e = suivi(f.id); return `<article class="se-aide"><h4>${esc(f.nom)}</h4><p class="petit muet">${esc(f.type)}</p>
      <dl><dt>Montant</dt><dd>${esc(f.montant)}</dd><dt>Quand</dt><dd>${esc(f.quand)}</dd><dt>Conditions</dt><dd>${esc(f.conditions)}</dd><dt>Pour Cleaneroo</dt><dd>${esc(f.pour)}</dd></dl>
      <div class="se-actions"><a class="se-btn" href="${esc(f.source)}" target="_blank" rel="noopener">Source</a>
        ${e ? `<span class="se-ok">Suivi : ${e.statut === "fait" ? "fait" : e.le ? `à faire avant le ${e.le.split("-").reverse().join("/")}` : "date à fixer"}</span>`
          : `<button type="button" class="se-btn" data-suivre="${esc(f.id)}">Suivre ce dossier</button>`}</div></article>`; }).join("")}</div>
    <h3>Fiche projet prête à coller</h3><p class="petit muet">Les vrais chiffres du jour, pour remplir un dossier ou préparer un rendez-vous. Le besoin de financement reste à écrire par vous.</p>
    <button type="button" class="se-btn se-plein" id="se-fiche-projet">Copier la fiche projet</button></section>`;
}
async function ficheProjet() {
  const { data: v } = await supabase.from("valeur_historique").select("details, centrale_c, jour").order("jour", { ascending: false }).limit(1).maybeSingle().then(r => r, () => ({ data: null }));
  const d = v?.details || {};
  return ["Cleaneroo — fiche projet", `Chiffres au ${new Date().toLocaleDateString("fr-FR")} (base de données du site)`, "",
    "Activité : plateforme de mise en relation pour des interventions de ménage digitalisées (particuliers, conciergeries, hôtels et campings) avec des Cleaners indépendants vérifiés. Cleaneroo n'est pas l'employeur des Cleaners.",
    "Territoires : France métropolitaine et outre-mer (Guadeloupe, Martinique, Guyane, La Réunion, Mayotte, Saint-Martin, Saint-Barthélemy).",
    "Ouverture : les inscriptions des Cleaners sont ouvertes ; les réservations ouvriront secteur par secteur, quand il y aura assez de Cleaners vérifiés.", "",
    `Cleaners inscrits : ${d.cleaners ?? "à compléter"} ; vérifiés : ${d.cleaners_verifies ?? "à compléter"}`, `Clients inscrits : ${d.clients ?? "à compléter"} ; conciergeries et hôtels : ${(d.conciergeries || 0) + (d.hotels || 0)}`,
    `Inscriptions des 28 derniers jours : ${d.inscrits_28j ?? "à compléter"}`, "", "Besoin de financement : à compléter (montant, usage, calendrier).", "Contact : L'équipe Cleaneroo — contact@cleaneroo.fr"].join("\n");
}

/* ------------------------------------------------------------------ veille réglementaire */
export const ETATS_VEILLE = { a_verifier: ["Pas encore vérifiée", ""], ok: ["À jour", "se-ok"], changement: ["Semble avoir changé", "se-alerte"], erreur: ["Vérification impossible", "muet"] };
function vueVeille() {
  if (!etat.veille) return `<section class="bo-verre se-bloc"><p>La base de la veille n'est pas encore installée (outils/base-veille.sql).</p></section>`;
  return `<section class="bo-verre se-bloc"><h3 style="margin-top:0">Veille sur la loi</h3>
    <p class="petit muet">Chaque lundi matin, l'IA cherche sur les sites officiels la valeur en vigueur de chaque règle que Cleaneroo utilise. Si une valeur semble avoir changé : e-mail à l'équipe et ligne dans « À décider ». Rien ne change tout seul : vérifiez la source, puis demandez à Claude de mettre à jour le site et l'appli.</p>
    <ul class="se-ech">${etat.veille.map(x => { const [lib, cls] = ETATS_VEILLE[x.statut] || ["", ""]; return `<li><div><b>${esc(x.sujet)}</b>
      <p class="petit" style="margin:2px 0">Nous utilisons : ${esc(x.valeur)}${x.trouve && x.statut === "changement" ? ` · <b class="se-alerte">trouvé : ${esc(x.trouve)}</b>` : ""}</p>
      ${x.resume ? `<p class="petit muet" style="margin:2px 0">${esc(x.resume)}</p>` : ""}<p class="petit muet" style="margin:2px 0">Dans le code : ${esc(x.ou || "")}</p></div>
      <div class="se-ech-act"><span class="${cls}">${esc(lib)}</span>${x.verifie_le ? `<small class="muet">le ${new Date(x.verifie_le).toLocaleDateString("fr-FR")}</small>` : ""}
        ${x.lien || x.source ? `<a class="se-btn" href="${esc(x.lien || x.source)}" target="_blank" rel="noopener">Source</a>` : ""}
        ${x.statut === "changement" ? `<button type="button" class="se-btn" data-veille-vu="${esc(x.id)}">C'est vérifié</button>` : ""}</div></li>`; }).join("")}</ul>
    <div class="se-actions"><button type="button" class="se-btn se-plein" id="se-veille-lancer">Vérifier maintenant</button></div></section>`;
}

/* ------------------------------------------------------------------ branchements */
function brancher() {
  etat.vue.querySelector("#se-depot-mails")?.addEventListener("submit", async e => {
    e.preventDefault();
    const mails = String(new FormData(e.target).get("mails") || "").split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
    const { error } = await supabase.from("secretariat_reglages").upsert({ cle: "depot_expediteurs", valeur: mails });
    if (error) dire("Non enregistré."); else { etat.depot = mails; dire(`${mails.length} adresse${mails.length > 1 ? "s" : ""} autorisée${mails.length > 1 ? "s" : ""}.`); }
  });
  const v = etat.vue;
  const depot = v.querySelector("#se-depot"), input = v.querySelector("#se-fichiers");
  if (depot) {
    depot.onclick = () => input.click(); depot.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } };
    input.onchange = () => deposer(input.files);
    depot.ondragover = e => { e.preventDefault(); depot.classList.add("survol"); }; depot.ondragleave = () => depot.classList.remove("survol");
    depot.ondrop = e => { e.preventDefault(); depot.classList.remove("survol"); deposer(e.dataTransfer.files); };
  }
  const photo = v.querySelector("#se-photo");
  const prendre = () => photo?.click();
  v.querySelector("#se-scan")?.addEventListener("click", prendre); v.querySelector("#se-page-plus")?.addEventListener("click", prendre);
  if (photo) photo.onchange = async () => { const f = photo.files?.[0]; photo.value = ""; if (!f) return;
    dire("Préparation de la page…"); try { etat.pages.push(await preparerPage(f)); dessiner(); dire("Page ajoutée. Ajoutez une autre page ou « Terminer et ranger »."); } catch { dire("Cette photo n'a pas pu être lue. Réessayez."); } };
  v.querySelectorAll("[data-retirer-page]").forEach(b => b.onclick = () => { etat.pages.splice(Number(b.dataset.retirerPage), 1); dessiner(); });
  const fin = v.querySelector("#se-scan-fin"); if (fin) fin.onclick = async () => { fin.disabled = true; fin.textContent = "Création du PDF…";
    try { const f = await pdfDesPages(etat.pages); etat.pages = []; await deposer([f]); } catch { fin.disabled = false; fin.textContent = "Terminer et ranger"; dire("Le PDF n'a pas pu être créé. Réessayez."); } };
  const ann = v.querySelector("#se-scan-annuler"); if (ann) ann.onclick = () => { etat.pages = []; dessiner(); };
  const rech = v.querySelector("#se-recherche");
  if (rech) { let t; rech.oninput = () => { clearTimeout(t); t = setTimeout(() => { etat.recherche = rech.value; const pos = rech.selectionStart; dessiner(); const r = etat.vue.querySelector("#se-recherche"); r.focus(); r.setSelectionRange(pos, pos); }, 200); }; }
  v.querySelectorAll("[data-ouvrir]").forEach(b => b.onclick = () => { etat.ouvert = etat.ouvert === b.dataset.ouvrir ? null : b.dataset.ouvrir; dessiner(); });
  v.querySelectorAll("[data-fiche]").forEach(f => f.onsubmit = e => { e.preventDefault(); classer(f); });
  v.querySelectorAll("[data-voir]").forEach(b => b.onclick = async () => {
    const p = etat.pieces.find(x => x.id === b.dataset.voir); const fen = window.open("", "_blank");
    const { data } = await supabase.storage.from("pieces-comptables").createSignedUrl(p.chemin, 120);
    if (data?.signedUrl && fen) fen.location = data.signedUrl; else { fen?.close(); dire("Le fichier n'a pas pu être ouvert."); } });
  v.querySelectorAll("[data-relire]").forEach(b => b.onclick = async () => { b.disabled = true; b.textContent = "Lecture…";
    const { data } = await supabase.functions.invoke("lire-piece", { body: { id: b.dataset.relire } }).catch(() => ({}));
    await rafraichir(false); dire(data?.ok ? "Relu. Seuls les champs vides ont été remplis." : data?.erreur === "indisponible" ? "L'IA n'est pas disponible (clé absente côté serveur)." : "La lecture n'a pas abouti. Remplissez les champs à la main."); });
  v.querySelectorAll("[data-archiver]").forEach(b => b.onclick = async () => { if (!confirm("Ranger ce document aux archives ? Il ne sera plus dans les dossiers (rien n'est supprimé).")) return;
    await supabase.from("secretariat_pieces").update({ statut: "archive" }).eq("id", b.dataset.archiver); etat.ouvert = null; await rafraichir(false); dire("Rangé aux archives."); });
  const sm = v.querySelector("#se-mois"); if (sm) sm.onchange = () => { etat.mois = sm.value; dessiner(); };
  const z = v.querySelector("#se-zip"); if (z) z.onclick = telechargerZip;
  const en = v.querySelector("#se-envoye"); if (en) en.onclick = async () => { const { error } = await supabase.from("secretariat_envois").upsert({ mois: etat.mois, envoye_le: new Date().toISOString() }); if (error) return dire("Pas enregistré."); await rafraichir(false); dire("Noté comme envoyé."); };
  const an = v.querySelector("#se-annuler-envoi"); if (an) an.onclick = async () => { await supabase.from("secretariat_envois").delete().eq("mois", etat.mois); await rafraichir(false); };
  v.querySelectorAll("[data-date]").forEach(i => i.onchange = async () => { await supabase.from("secretariat_echeances").update({ le: i.value || null, rappel_le: null, a_confirmer: false }).eq("id", i.dataset.date); await rafraichir(false); dire("Date enregistrée."); });
  v.querySelectorAll("[data-fait]").forEach(b => b.onclick = async () => {
    const x = etat.echeances.find(y => y.id === b.dataset.fait); if (!x) return;
    const { error } = await supabase.from("secretariat_echeances").update({ statut: "fait", fait_le: new Date().toISOString() }).eq("id", x.id);
    if (error) return dire("Pas enregistré.");
    const suivante = echeanceSuivante(x.le, x.recurrence);
    if (suivante) await supabase.from("secretariat_echeances").insert({ titre: x.titre, detail: x.detail, famille: x.famille, le: suivante, recurrence: x.recurrence });
    await rafraichir(false); dire(suivante ? `Fait. Prochaine fois : ${suivante.split("-").reverse().join("/")}.` : "Fait."); });
  v.querySelectorAll("[data-cout]").forEach(i => i.onchange = async () => { const c = centimes(i.value); if (c == null || Number.isNaN(c)) return dire("Prix illisible : écrivez par exemple 20,00.");
    const { error } = await supabase.from("couts_services").update({ prix_mensuel_c: c, maj_le: new Date().toISOString() }).eq("id", i.dataset.cout); if (error) return dire("Pas enregistré."); await rafraichir(false); dire("Prix enregistré."); });
  v.querySelectorAll("[data-simu]").forEach(i => i.onchange = () => { etat.simu[i.dataset.simu] = Math.max(0, Number(i.value) || 0); dessiner(); });
  v.querySelectorAll("[data-suivre]").forEach(b => b.onclick = async () => { const f = FINANCEMENTS.find(x => x.id === b.dataset.suivre);
    const { error } = await supabase.from("secretariat_echeances").insert({ titre: `Financement : ${f.nom} — déposer le dossier`, detail: `${f.quand}. ${f.conditions} Source : ${f.source}`, famille: "banque", recurrence: "aucune", a_confirmer: true });
    if (error) return dire("Pas enregistré."); await rafraichir(false); dire("Ajouté aux échéances : fixez la date dans l'onglet Échéances."); });
  const fp = v.querySelector("#se-fiche-projet"); if (fp) fp.onclick = async () => { const t = await ficheProjet(); try { await navigator.clipboard.writeText(t); dire("Fiche projet copiée."); } catch { dire("Copie impossible sur cet appareil."); } };
  const vl = v.querySelector("#se-veille-lancer"); if (vl) vl.onclick = async () => { vl.disabled = true;
    const { data } = await supabase.functions.invoke("veille-regles", { body: {} }).catch(() => ({}));
    dire(data?.lance ? "Vérification lancée : quelques minutes. Rouvrez l'onglet ensuite." : data?.erreur === "indisponible" ? "L'IA n'est pas disponible (clé absente côté serveur)." : "La vérification n'a pas pu être lancée."); };
  v.querySelectorAll("[data-veille-vu]").forEach(b => b.onclick = async () => { const x = etat.veille.find(y => y.id === b.dataset.veilleVu);
    if (!confirm(`La nouvelle valeur « ${x.trouve} » remplace « ${x.valeur} » dans la liste de veille. Pensez à demander à Claude de mettre à jour le site et l'appli (${x.ou}). Continuer ?`)) return;
    const { error } = await supabase.from("veille_regles").update({ valeur: x.trouve, statut: "ok" }).eq("id", x.id); if (error) return dire("Pas enregistré."); await rafraichir(false); dire("Noté. N'oubliez pas la mise à jour du site et de l'appli."); });
  const nf = v.querySelector("#se-nouvelle"); if (nf) nf.onsubmit = async e => { e.preventDefault(); const f = new FormData(nf);
    const { error } = await supabase.from("secretariat_echeances").insert({ titre: String(f.get("titre")).trim(), le: f.get("le") || null, recurrence: f.get("recurrence"), famille: f.get("famille") });
    if (error) return dire("Pas enregistré."); await rafraichir(false); dire("Échéance ajoutée."); };
}

function styles() {
  if (document.getElementById("se-styles")) return;
  const s = document.createElement("style"); s.id = "se-styles";
  s.textContent = `
.se-intro{opacity:.8;margin:0 0 10px}.se-onglets{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.se-onglets button{border:1px solid rgba(255,255,255,.15);background:rgba(255,255,255,.04);color:inherit;border-radius:999px;padding:8px 14px;font:inherit;font-weight:700;cursor:pointer}
.se-onglets button[aria-selected="true"]{background:#7CE3C1;color:#06121A;border-color:#7CE3C1}
.se-bloc{padding:16px 18px;margin-bottom:14px}.se-bloc h3{margin:14px 0 4px}
.se-depot{border:2px dashed rgba(124,227,193,.5);border-radius:14px;padding:18px;display:flex;flex-direction:column;gap:4px;cursor:pointer;text-align:center}
.se-depot span{opacity:.75;font-size:.92em}.se-depot.survol,.se-depot:focus-visible{background:rgba(124,227,193,.1);outline:none}
.se-cherche input{width:100%;box-sizing:border-box;margin:12px 0 4px;padding:11px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.2);color:inherit;font:inherit}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.se-dossier{margin:6px 0 6px 0}.se-dossier>summary{cursor:pointer;font-weight:700;padding:4px 0}.se-dossier .se-dossier{margin-left:16px}
.se-mois{margin:6px 0 2px 16px;font-size:.85em;opacity:.7;text-transform:capitalize}
.se-liste{list-style:none;margin:0 0 0 16px;padding:0}.se-liste li{margin:2px 0}
.se-doc{all:unset;cursor:pointer;display:flex;flex-direction:column;padding:6px 8px;border-radius:8px;width:100%;box-sizing:border-box}
.se-doc:hover,.se-doc:focus-visible,.se-doc.ouvert{background:rgba(255,255,255,.06)}.se-doc small{opacity:.65}.se-nom{font-weight:600}
.se-fiche{margin:6px 0 12px 8px;padding:12px;border-radius:12px;background:rgba(0,0,0,.18)}
.se-champs{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,190px),1fr));gap:8px}
.se-champs label{display:flex;flex-direction:column;font-size:.85em;gap:3px}.se-champs .se-large{grid-column:1/-1}
.se-champs textarea,.se-table input,.se-table select,.se-fiche > label input{font:inherit;padding:7px 9px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.2);color:inherit;width:100%;box-sizing:border-box}
.se-champs label:has(> input[type=checkbox]){flex-direction:row;align-items:center;gap:8px}.so-ligne{padding:8px 0;border-bottom:1px solid rgba(255,255,255,.06)}
.se-champs input,.se-champs select{font:inherit;padding:7px 9px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.2);color:inherit}
.se-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px}
.se-resume{display:flex;flex-wrap:wrap;gap:16px;list-style:none;padding:0;margin:12px 0}
.se-btn{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:inherit;border-radius:999px;padding:8px 14px;font:inherit;font-size:.9em;font-weight:700;cursor:pointer}
.se-btn.se-plein{background:#7CE3C1;color:#06121A;border-color:#7CE3C1}.se-btn:disabled{opacity:.5;cursor:wait}
.se-alerte{color:#ffcf7a}
.cp-onglets{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.cp-ctl{list-style:none;padding:0;margin:0}.cp-ctl li{padding:5px 0}
.se-entree{display:grid;grid-template-columns:1fr 1fr;gap:10px}@media (max-width:700px){.se-entree{grid-template-columns:1fr}}
.se-entree:not(.tel) .se-scan{order:2}.se-scan{all:unset;box-sizing:border-box;cursor:pointer;border-radius:14px;padding:18px;display:flex;flex-direction:column;gap:4px;text-align:center;background:rgba(124,227,193,.14);border:2px solid rgba(124,227,193,.5)}
.se-scan span{opacity:.8;font-size:.92em}.se-scan:focus-visible{outline:2px solid #7CE3C1}
.se-pages{margin-top:12px;padding:12px;border-radius:12px;background:rgba(0,0,0,.18)}.se-vignettes{display:flex;flex-wrap:wrap;gap:10px}
.se-vignettes figure{margin:0;display:flex;flex-direction:column;gap:4px;align-items:center}.se-vignettes img{width:96px;height:128px;object-fit:cover;border-radius:6px;background:#fff}
.se-a-verifier{color:#ffcf7a;font-weight:700}
.se-aides{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:12px}.se-aide{padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}
.se-aide h4{margin:0 0 2px}.se-aide dl{margin:8px 0;font-size:.9em}.se-aide dt{font-weight:700;margin-top:6px}.se-aide dd{margin:0;opacity:.85}
.se-table{width:100%;border-collapse:collapse;font-size:.92em}.se-table th,.se-table td{text-align:left;padding:8px 6px;border-bottom:1px solid rgba(255,255,255,.08);vertical-align:top}
.se-prix{width:5.5em;font:inherit;padding:4px 6px;border-radius:6px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.2);color:inherit}
.se-jauges{list-style:none;padding:0;margin:0}.se-jauges li{display:flex;flex-direction:column;gap:4px;margin:8px 0}
.se-barre{display:block;height:8px;border-radius:99px;background:rgba(255,255,255,.1);overflow:hidden}.se-barre span{display:block;height:100%}.se-ok{color:#7CE3C1}.se-etat{min-height:1.2em}
.se-ech{list-style:none;padding:0;margin:0}.se-ech li{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;padding:10px 0;border-bottom:1px solid rgba(255,255,255,.08)}
.se-ech li.proche b{color:#ffcf7a}.se-ech li.retard b{color:#ff9c8f}.se-ech-act{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.se-ech-act input{font:inherit;padding:5px 8px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.2);color:inherit}`;
  document.head.append(s);
}
