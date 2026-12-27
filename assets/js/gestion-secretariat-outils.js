// Secrétariat, lot 2 (27/12/2026, Michael : « très bien, applique tout »). Cinq outils de plus pour réduire le temps passé et les honoraires :
//  · Banque : import du relevé (.csv de la banque), rapprochement avec les factures, dépenses et notes de frais, lignes sans justificatif,
//    trésorerie prévisionnelle sur 6 mois avec alerte avant le découvert.
//  · Devis et factures : devis numérotés, facture d'un devis accepté (numérotation continue CLN-année, Factur-X), mentions obligatoires
//    contrôlées, fiche « facture électronique » (plateformes agréées gratuites, calendrier).
//  · Contrats : chaque contrat crée tout seul son échéance « préavis » dans le calendrier (base : trigger contrat_vers_echeance).
//  · Notes de frais des fondateurs : barème kilométrique officiel, justificatif photo, suivi du remboursement.
//  · Courriers : modèles en PDF à l'en-tête de Cleaneroo ; les actes juridiques portent « à faire valider par l'avocate ».
// Base : outils/base-secretariat-2.sql. Réservé aux administrateurs. Rien n'est envoyé à personne : on prépare, un humain envoie.
import { supabase } from "./donnees.js";
import { CATEGORIES as CAT_AFFAIRES } from "./gestion-affaires.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const euros = c => c == null ? "" : `${((c || 0) / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ")} €`;
const dateFr = d => d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("fr-FR") : "";
const centimes = t => { const s = String(t ?? "").replace(/[\s €]/g, "").replace(",", "."); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
const jour = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);

/* ================================================================== fonctions pures (testées dans tests.html) */

/** Montant écrit à la française ou à l'anglaise → centimes ("1 234,56", "-12.5", "(12,00)", "12,00-"). */
export function montantTexte(t) {
  let s = String(t ?? "").trim().replace(/[\s  €]/g, "").replace(/EUR$/i, "");
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (/-$/.test(s)) { neg = true; s = s.slice(0, -1); }
  if (/^[-−]/.test(s)) { neg = !neg; s = s.slice(1); } else if (/^\+/.test(s)) s = s.slice(1);
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) * (neg ? -1 : 1) : null;
}
/** Date d'un relevé → AAAA-MM-JJ (JJ/MM/AAAA, JJ-MM-AA, AAAA-MM-JJ). */
export function dateTexte(t) {
  const s = String(t ?? "").trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) { const a = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${a}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
  return null;
}
function decouper(ligne, sep) {
  const out = []; let cur = "", q = false;
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i];
    if (c === '"') { if (q && ligne[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (c === sep && !q) { out.push(cur.trim()); cur = ""; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}
/** Relevé bancaire .csv (export de la banque) → lignes { le, libelle, montant_c, solde_c }. Reconnaît les colonnes par leur titre :
 *  date, libellé, montant (ou débit et crédit séparés), solde. Les lignes d'en-tête de la banque avant le tableau sont sautées. */
export function lireCsvBanque(texte) {
  const lignes = String(texte || "").replace(/^\uFEFF/, "").split(/\r?\n/).filter(l => l.trim());
  const sep = [";", "\t", ","].map(s => [s, (lignes.slice(0, 15).join("\n").match(new RegExp(s === "\t" ? "\t" : `\\${s}`, "g")) || []).length]).sort((a, b) => b[1] - a[1])[0][0];
  const norm = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  let iTete = lignes.findIndex(l => { const c = decouper(l, sep).map(norm); return c.some(x => /date/.test(x)) && c.some(x => /montant|debit|credit|amount/.test(x)); });
  if (iTete < 0) return { lignes: [], erreur: "Colonnes introuvables : il faut au moins une colonne Date et une colonne Montant (ou Débit et Crédit)." };
  const t = decouper(lignes[iTete], sep).map(norm);
  const col = re => t.findIndex(x => re.test(x)), colHorsDate = re => t.findIndex(x => re.test(x) && !/date/.test(x));
  const cDate = [col(/date.*op/), col(/^date$/), col(/date/)].find(i => i >= 0);
  const cLib = [colHorsDate(/libell|intitul|descri|label|detail/), colHorsDate(/operation|nature/)].find(i => i >= 0 && i !== cDate);
  const cMontant = col(/montant|amount/), cDebit = col(/debit/), cCredit = col(/credit/), cSolde = col(/solde|balance/);
  const out = [];
  for (const l of lignes.slice(iTete + 1)) {
    const c = decouper(l, sep), le = dateTexte(c[cDate]);
    if (!le) continue;
    let m = cMontant >= 0 ? montantTexte(c[cMontant]) : null;
    if (m == null && (cDebit >= 0 || cCredit >= 0)) {
      const d = cDebit >= 0 ? montantTexte(c[cDebit]) : null, cr = cCredit >= 0 ? montantTexte(c[cCredit]) : null;
      if (d == null && cr == null) continue;
      m = (cr ? Math.abs(cr) : 0) - (d ? Math.abs(d) : 0);
    }
    if (m == null) continue;
    out.push({ le, libelle: (cLib >= 0 ? c[cLib] : "").replace(/\s+/g, " ").slice(0, 200) || "Opération", montant_c: m, solde_c: cSolde >= 0 ? montantTexte(c[cSolde]) : null });
  }
  return { lignes: out, erreur: out.length ? "" : "Aucune opération lisible dans ce fichier." };
}
/** Empreinte d'une opération : la même ligne importée deux fois n'est enregistrée qu'une fois ; deux opérations identiques le même jour restent deux. */
export function empreintes(lignes = []) {
  const vu = {};
  return lignes.map(l => { const k = `${l.le}|${l.montant_c}|${String(l.libelle).toLowerCase().replace(/\s+/g, " ").trim()}`; vu[k] = (vu[k] || 0) + 1; return `${k}|${vu[k]}`; });
}
/** Ce qui peut correspondre à une ligne de banque : même montant (au centime), à 10 jours près, du bon sens. Les plus proches d'abord. */
export function suggestions(ligne, { mvts = [], pieces = [], factures = [], notes = [] } = {}, deja = new Set()) {
  const t0 = new Date(ligne.le).getTime(), ecart = d => Math.abs(new Date(String(d).slice(0, 10)).getTime() - t0) / 864e5;
  const abs = Math.abs(ligne.montant_c), entree = ligne.montant_c > 0, r = [];
  const ok = (type, id, d, montant) => !deja.has(`${type}:${id}`) && montant === abs && d && ecart(d) <= 10;
  for (const x of mvts) if ((entree ? x.sens !== "sortie" : x.sens === "sortie") && ok("mouvement", x.id, x.le, x.montant_c)) r.push({ type: "mouvement", id: x.id, libelle: x.libelle, le: x.le, ecart: ecart(x.le) });
  if (!entree) for (const p of pieces) if (["facture_fournisseur", "recu"].includes(p.type) && !p.mouvement_id && ok("piece", p.id, p.date_doc, p.montant_ttc_c)) r.push({ type: "piece", id: p.id, libelle: p.libelle || p.fournisseur, le: p.date_doc, ecart: ecart(p.date_doc) });
  if (entree) for (const f of factures) if (f.type === "vente" && ok("facture", f.id, f.date_emission, f.total_ttc_c)) r.push({ type: "facture", id: f.id, libelle: `Facture ${f.numero}`, le: f.date_emission, ecart: 0 });
  if (!entree) for (const n of notes) if (n.statut === "a_rembourser" && ok("note_frais", n.id, n.le, n.montant_c)) r.push({ type: "note_frais", id: n.id, libelle: `Note de frais : ${n.objet}`, le: n.le, ecart: ecart(n.le) });
  return r.sort((a, b) => a.ecart - b.ecart);
}

/** Barème kilométrique officiel (voitures), publié par l'administration fiscale, inchangé pour les revenus 2023, 2024 et 2025.
 *  Vérifié le 27/12/2026 sur service-public.fr (actualité A14686) ; la veille réglementaire le revérifie. d = km de l'année.
 *  Voitures 100 % électriques : montant majoré de 20 %. Au-delà de 7 CV, on applique la ligne « 7 CV et plus ». */
export const BAREME_KM = {
  source: "https://www.service-public.gouv.fr/particuliers/actualites/A14686", verifie: "2026-12-27",
  3: [[5000, 0.529, 0], [20000, 0.316, 1065], [Infinity, 0.370, 0]],
  4: [[5000, 0.606, 0], [20000, 0.340, 1330], [Infinity, 0.407, 0]],
  5: [[5000, 0.636, 0], [20000, 0.357, 1395], [Infinity, 0.427, 0]],
  6: [[5000, 0.665, 0], [20000, 0.374, 1457], [Infinity, 0.447, 0]],
  7: [[5000, 0.697, 0], [20000, 0.394, 1515], [Infinity, 0.470, 0]],
};
/** Montant (centimes) du barème pour d km dans l'année. */
export function baremeAnnuel(d, cv, electrique = false) {
  const t = BAREME_KM[Math.min(7, Math.max(3, Math.round(cv || 5)))];
  const [, a, b] = t.find(([max]) => d <= max);
  return Math.round((d * a + b) * (electrique ? 1.2 : 1) * 100);
}
/** Indemnité d'un trajet : le barème s'applique au total de l'année, donc ce trajet vaut barème(avant + km) − barème(avant). */
export const indemniteKm = (km, cv, electrique = false, dejaKm = 0) => Math.max(0, baremeAnnuel(dejaKm + km, cv, electrique) - baremeAnnuel(dejaKm, cv, electrique));

/** Dernier jour pour résilier un contrat (échéance moins préavis) et nombre de jours restants. */
export function limitePreavis(c, aujourdHui = jour()) {
  if (!c?.echeance) return null;
  const d = new Date(`${c.echeance}T12:00:00`); d.setDate(d.getDate() - Math.max(0, c.preavis_jours || 0));
  const le = jour(d);
  return { le, jours: Math.round((new Date(`${le}T12:00:00`) - new Date(`${aujourdHui}T12:00:00`)) / 864e5) };
}
/** Coût mensuel moyen d'un contrat (centimes). */
export const coutMensuel = c => c?.montant_c ? Math.round(c.montant_c / ({ mois: 1, trimestre: 3, an: 12 }[c.periodicite] || Infinity)) : 0;

/** Trésorerie prévisionnelle : solde de départ, recettes moyennes, charges mensuelles et contrats, mois par mois. */
export function prevision({ solde = 0, entreesMois = 0, sortiesMois = 0, contrats = [], depart = jour().slice(0, 7), mois = 6, seuil = 0 } = {}) {
  const out = []; let s = solde;
  let [a, m] = depart.split("-").map(Number);
  for (let i = 0; i < mois; i++) {
    m++; if (m > 12) { m = 1; a++; }
    const cle = `${a}-${String(m).padStart(2, "0")}`;
    // Contrats non mensuels : payés le mois de leur échéance (chaque année ou chaque trimestre).
    const ponctuels = contrats.filter(c => c.statut !== "resilie" && c.montant_c && c.echeance && c.periodicite !== "mois" && c.periodicite !== "aucune")
      .filter(c => { const mm = Number(c.echeance.slice(5, 7)); return c.periodicite === "an" ? mm === m : (m - mm + 12) % 3 === 0; })
      .reduce((t, c) => t + c.montant_c, 0);
    const mensuels = contrats.filter(c => c.statut !== "resilie" && c.periodicite === "mois").reduce((t, c) => t + (c.montant_c || 0), 0);
    const sorties = sortiesMois + mensuels + ponctuels;
    s += entreesMois - sorties;
    out.push({ mois: cle, entrees: entreesMois, sorties, solde: s, alerte: s < seuil });
  }
  return out;
}

/** Mentions qui manquent pour qu'une facture ou un devis soit valable (art. 242 nonies A de l'annexe II du CGI, L441-9 du Code de commerce). */
export function mentionsManquantes(client = {}, lignes = [], info = {}) {
  const m = [];
  if (!info.raison_sociale) m.push("raison sociale de Cleaneroo");
  if (!info.siret) m.push("SIRET de Cleaneroo (après l'immatriculation)");
  if (!info.adresse) m.push("adresse du siège");
  if (!(client.societe || client.nom)) m.push("nom du client");
  if (!client.adresse) m.push("adresse du client");
  if (client.siret && String(client.siret).replace(/\D/g, "").length !== 14 && String(client.siret).replace(/\D/g, "").length !== 9) m.push("SIREN ou SIRET du client (9 ou 14 chiffres)");
  if (!lignes.length) m.push("au moins une ligne");
  if (lignes.some(l => !l.libelle || !(l.quantite > 0) || !Number.isFinite(l.prix_ht_c))) m.push("désignation, quantité et prix de chaque ligne");
  return m;
}

/** Plateformes agréées par l'État qui annoncent une offre gratuite (émission, réception). Relevé le 27/12/2026 : à revérifier au moment
 *  du choix (les offres changent). Aucune n'est recommandée par Cleaneroo ; le choix revient aux fondateurs, avec l'expert-comptable. */
export const PLATEFORMES_GRATUITES = [
  { nom: "Indy", detail: "Annonce émission Factur-X, réception et e-reporting à 0 €, sans limite de durée.", lien: "https://www.indy.fr/guide/facturation/electronique/pdp/gratuite/" },
  { nom: "Tiime", detail: "Annonce émission et réception sans limite de volume, offre gratuite.", lien: "https://l-expert-comptable.com/a/meilleures-plateformes-agreees-facturation-electronique.html" },
  { nom: "Qonto (si c'est la banque choisie)", detail: "Annonce une réception incluse ; à vérifier selon l'offre du compte.", lien: "https://ma-facture-electronique.org/plateforme-agreee/reception-seule/" },
  { nom: "Pennylane", detail: "Gratuit seulement pour les micro-entreprises : ne convient pas à une SAS.", lien: "https://www.pennylane.com/fr/facture-electronique-gratuite" },
];
export const FACTURE_ELECTRONIQUE = {
  reception: "2026-09-01", emissionPme: "2027-09-01",
  liste: "https://www.impots.gouv.fr/je-consulte-la-liste-des-plateformes-agreees",
};

/** Modèles de courriers. `avocate: true` = acte juridique : le PDF le dit et une validation est demandée avant envoi. */
export const COURRIERS = {
  resiliation: { titre: "Résiliation d'un contrat", avocate: false, champs: ["destinataire", "contrat", "numero", "date_effet"],
    objet: v => `Résiliation du contrat ${v.contrat}${v.numero ? ` (n° ${v.numero})` : ""}`,
    corps: v => `Madame, Monsieur,\n\nPar la présente, nous vous informons de notre décision de résilier le contrat ${v.contrat}${v.numero ? ` n° ${v.numero}` : ""}, conformément à ses conditions, avec effet au ${v.date_effet || "terme prévu au contrat"}.\n\nNous vous remercions de nous confirmer la bonne prise en compte de cette résiliation et de nous adresser, le cas échéant, la facture de clôture.\n\nVeuillez agréer, Madame, Monsieur, nos salutations distinguées.` },
  relance: { titre: "Relance d'une facture impayée", avocate: false, champs: ["destinataire", "facture", "montant", "date_facture"],
    objet: v => `Facture ${v.facture} restée impayée`,
    corps: v => `Madame, Monsieur,\n\nSauf erreur de notre part, la facture ${v.facture} du ${v.date_facture} d'un montant de ${v.montant} reste à ce jour impayée.\n\nNous vous remercions de bien vouloir procéder à son règlement dans les meilleurs délais. Si ce paiement a été fait entre-temps, merci de ne pas tenir compte de ce courrier.\n\nVeuillez agréer, Madame, Monsieur, nos salutations distinguées.` },
  demeure: { titre: "Mise en demeure de payer", avocate: true, champs: ["destinataire", "facture", "montant", "date_facture", "delai_jours"],
    objet: v => `Mise en demeure : facture ${v.facture}`,
    corps: v => `Madame, Monsieur,\n\nMalgré nos relances, la facture ${v.facture} du ${v.date_facture} d'un montant de ${v.montant} demeure impayée.\n\nPar la présente, nous vous mettons en demeure de régler cette somme dans un délai de ${v.delai_jours || "15"} jours à compter de la réception de ce courrier. À défaut, nous nous réservons le droit d'engager toute procédure utile au recouvrement de notre créance.\n\nVeuillez agréer, Madame, Monsieur, nos salutations distinguées.` },
  attestation: { titre: "Attestation simple", avocate: false, champs: ["destinataire", "texte"],
    objet: () => "Attestation",
    corps: v => `Nous soussignés, Cleaneroo, attestons que ${v.texte}\n\nAttestation établie pour servir et valoir ce que de droit.` },
  pv_comptes: { titre: "Procès-verbal d'approbation des comptes", avocate: true, champs: ["exercice", "date_decision", "resultat", "affectation"],
    objet: v => `Décisions de l'associé unique ou des associés : approbation des comptes de l'exercice ${v.exercice}`,
    corps: v => `Le ${v.date_decision}, les associés ont pris les décisions suivantes :\n\n1. Approbation des comptes de l'exercice ${v.exercice}, faisant apparaître un résultat de ${v.resultat}.\n\n2. Affectation du résultat : ${v.affectation || "en report à nouveau"}.\n\n3. Quitus est donné au président pour sa gestion.\n\nDe tout ce qui précède, il a été dressé le présent procès-verbal.` },
};
export const LIBELLES_CHAMPS = { destinataire: "Destinataire (nom et adresse, une ligne par élément)", contrat: "Contrat", numero: "Numéro de contrat ou de client", date_effet: "Date d'effet",
  facture: "Numéro de facture", montant: "Montant (avec €)", date_facture: "Date de la facture", delai_jours: "Délai (jours)", texte: "Ce que l'on atteste (suite de la phrase)",
  exercice: "Exercice (ex. 2027)", date_decision: "Date de la décision", resultat: "Résultat (avec €)", affectation: "Affectation du résultat" };

/* ================================================================== écran */
const etat = { el: null, dire: () => {}, outil: "banque", lignes: [], mvts: [], pieces: [], factures: [], notes: [], contrats: [], devis: [], reglages: {}, info: {},
  installe: true, filtre: "a_rapprocher", form: null, courrier: "resiliation", lignesDevis: [{ libelle: "", quantite: 1, prix_ht_c: 0, tva_pct: 20 }] };

export async function blocOutil(el, outil, { dire = () => {}, mvts = [], pieces = [] } = {}) {
  Object.assign(etat, { el, outil, dire, mvts, pieces });
  el.innerHTML = `<p class="bo-pied">Ouverture…</p>`;
  await charger();
  dessiner();
}
async function charger() {
  const lire = q => q.then(r => r, () => ({ data: null, error: { message: "réseau" } }));
  const [b, f, n, c, d, r, i] = await Promise.all([
    lire(supabase.from("banque_lignes").select("*").order("le", { ascending: false }).limit(3000)),
    lire(supabase.from("factures").select("id, numero, type, date_emission, total_ttc_c, total_ht_c, tva_c, destinataire, details, lignes, emetteur, reference, description").eq("type", "vente").order("date_emission", { ascending: false })),
    lire(supabase.from("notes_frais").select("*").order("le", { ascending: false })),
    lire(supabase.from("contrats").select("*").order("echeance", { ascending: true, nullsFirst: false })),
    lire(supabase.from("devis").select("*").order("cree_le", { ascending: false })),
    lire(supabase.from("secretariat_reglages").select("*")),
    lire(supabase.from("infos_cleaneroo").select("cle, valeur"))]);
  etat.installe = !b.error && !c.error && !n.error;
  Object.assign(etat, { lignes: b.data || [], factures: f.data || [], notes: n.data || [], contrats: c.data || [], devis: d.data || [],
    reglages: Object.fromEntries((r.data || []).map(x => [x.cle, x.valeur])), info: Object.fromEntries((i.data || []).map(x => [x.cle, x.valeur])) });
}
async function recharger(msg) { await charger(); dessiner(); if (msg) etat.dire(msg); }

function dessiner() {
  const el = etat.el;
  if (!etat.installe && etat.outil !== "courriers") {
    el.innerHTML = `<section class="bo-verre se-bloc"><p>Cet outil est prêt, mais sa base n'est pas encore installée (outils/base-secretariat-2.sql). Elle demande votre accord : dites « applique la base secrétariat 2 ».</p>
      ${etat.outil === "ventes" ? vueFactureElectronique() : ""}</section>`;
    return;
  }
  el.innerHTML = `<section class="bo-verre se-bloc">${({ banque: vueBanque, ventes: vueVentes, contrats: vueContrats, frais: vueFrais, courriers: vueCourriers })[etat.outil]()}</section>`;
  brancher();
}

/* ------------------------------------------------------------------ banque et trésorerie */
function dejaRapproches() { return new Set(etat.lignes.filter(l => l.statut === "rapproche" && l.rapproche_type).map(l => `${l.rapproche_type}:${l.rapproche_id}`)); }
function vueBanque() {
  const a = etat.lignes.filter(l => l.statut === "a_rapprocher"), deja = dejaRapproches();
  const liste = etat.filtre === "tout" ? etat.lignes : etat.lignes.filter(l => l.statut === etat.filtre);
  const sansJustif = a.filter(l => l.montant_c < 0).length;
  const dernier = etat.lignes.find(l => l.solde_c != null), regl = etat.reglages.solde_banque;
  const solde = dernier ? { c: dernier.solde_c, le: dernier.le, src: "relevé" } : regl ? { c: regl.montant_c, le: regl.le, src: "saisi" } : null;
  const seuil = etat.reglages.seuil_alerte?.montant_c ?? 0;
  // Moyennes des 3 derniers mois complets (banque si importée, sinon centre des affaires).
  const d0 = new Date(); d0.setDate(1); const mois3 = [1, 2, 3].map(k => { const d = new Date(d0); d.setMonth(d.getMonth() - k); return d.toISOString().slice(0, 7); });
  const src = etat.lignes.length ? etat.lignes.map(l => ({ m: l.le.slice(0, 7), v: l.montant_c })) : etat.mvts.map(x => ({ m: String(x.le).slice(0, 7), v: x.sens === "sortie" ? -(x.montant_c || 0) : (x.montant_c || 0) }));
  const moy = signe => Math.round(src.filter(x => mois3.includes(x.m) && Math.sign(x.v) === signe).reduce((s, x) => s + Math.abs(x.v), 0) / 3);
  const prev = solde ? prevision({ solde: solde.c, entreesMois: moy(1), sortiesMois: moy(-1), contrats: etat.contrats.filter(c => !etat.lignes.length || c.periodicite !== "mois"), seuil }) : [];
  const alerte = prev.find(p => p.alerte);
  return `<h3 style="margin-top:0">Relevé bancaire</h3>
    <p class="petit muet">Exportez le relevé depuis l'espace en ligne de la banque au format .csv, puis déposez-le ici. Les opérations déjà importées ne sont pas reprises deux fois.</p>
    <div class="se-actions"><label class="se-btn se-plein" style="cursor:pointer">Importer un relevé (.csv)<input type="file" id="so-csv" accept=".csv,text/csv,text/plain" hidden></label></div>
    ${etat.lignes.length ? `<p>${a.length ? `<b>${a.length}</b> opération${a.length > 1 ? "s" : ""} à rapprocher, dont <b>${sansJustif}</b> dépense${sansJustif > 1 ? "s" : ""} sans justificatif.` : `<span class="se-ok">Toutes les opérations sont rapprochées.</span>`}</p>
    <div class="se-actions">${[["a_rapprocher", "À rapprocher"], ["rapproche", "Rapprochées"], ["ignore", "Ignorées"], ["tout", "Tout"]].map(([k, l]) => `<button type="button" class="se-btn${etat.filtre === k ? " se-plein" : ""}" data-so-filtre="${k}">${l}</button>`).join("")}</div>
    <ul class="se-liste">${liste.slice(0, 200).map(l => { const s = l.statut === "a_rapprocher" ? suggestions(l, etat, deja) : [];
      return `<li class="so-ligne"><div><b class="${l.montant_c < 0 ? "" : "se-ok"}">${euros(l.montant_c)}</b> · ${dateFr(l.le)} · ${esc(l.libelle)}${l.note ? ` <small class="muet">(${esc(l.note)})</small>` : ""}</div>
        ${l.statut === "a_rapprocher" ? `<div class="se-actions" style="margin-top:4px">${s.slice(0, 3).map(x => `<button type="button" class="se-btn" data-so-rappro="${l.id}" data-type="${x.type}" data-cible="${esc(x.id)}">Avec : ${esc(String(x.libelle || "").slice(0, 50))} (${dateFr(x.le)})</button>`).join("")}
          ${l.montant_c < 0 ? `<button type="button" class="se-btn" data-so-justif="${l.id}">Créer la dépense</button>` : ""}<button type="button" class="se-btn" data-so-ignorer="${l.id}">Ignorer</button>
          ${!s.length && l.montant_c < 0 ? `<small class="se-alerte">Sans justificatif : déposez la facture dans Documents.</small>` : ""}</div>`
        : `<small class="muet">${l.statut === "rapproche" ? `Rapprochée (${esc({ facture: "facture", mouvement: "dépense ou recette", piece: "document", note_frais: "note de frais" }[l.rapproche_type] || "")})` : "Ignorée"}</small> <button type="button" class="se-btn" data-so-annuler="${l.id}">Annuler</button>`}</li>`; }).join("")}</ul>`
    : `<p class="muet">Aucun relevé importé pour l'instant.</p>`}
    <h3>Trésorerie prévisionnelle (6 mois)</h3>
    ${solde ? `<p class="petit muet">Solde de départ : <b>${euros(solde.c)}</b> au ${dateFr(solde.le)} (${solde.src}). Recettes et dépenses : moyenne des 3 derniers mois, plus les contrats et abonnements. C'est une estimation.</p>
      ${alerte ? `<p class="se-alerte">Attention : le solde passerait sous ${euros(seuil)} en ${esc(alerte.mois)}. À anticiper (dépenses à décaler, apport en compte courant à prévoir avec l'expert-comptable).</p>` : `<p class="se-ok">Pas de passage sous ${euros(seuil)} prévu sur 6 mois.</p>`}
      <div class="bo-defile"><table class="se-table"><thead><tr><th>Mois</th><th>Entrées</th><th>Sorties</th><th>Solde estimé</th></tr></thead><tbody>
      ${prev.map(p => `<tr><td>${esc(p.mois)}</td><td>${euros(p.entrees)}</td><td>${euros(p.sorties)}</td><td><b class="${p.alerte ? "se-alerte" : ""}">${euros(p.solde)}</b></td></tr>`).join("")}</tbody></table></div>`
      : `<p class="petit muet">Importez un relevé avec une colonne Solde, ou saisissez le solde du compte ci-dessous.</p>`}
    <form class="se-champs" id="so-solde"><label>Solde du compte (€)<input name="montant" inputmode="decimal" value="${regl ? (regl.montant_c / 100).toFixed(2).replace(".", ",") : ""}"></label>
      <label>Au<input type="date" name="le" value="${esc(regl?.le || jour())}"></label>
      <label>M'alerter sous (€)<input name="seuil" inputmode="decimal" value="${(seuil / 100).toFixed(2).replace(".", ",")}"></label>
      <div class="se-actions"><button class="se-btn">Enregistrer</button></div></form>`;
}
async function importerCsv(fichier) {
  if (!fichier || fichier.size > 5 * 1024 * 1024) return etat.dire("Fichier .csv de 5 Mo au plus.");
  const brut = new Uint8Array(await fichier.arrayBuffer());
  let texte = new TextDecoder("utf-8").decode(brut);
  if (texte.includes("\uFFFD")) texte = new TextDecoder("windows-1252").decode(brut);   // exports de banque souvent en Windows-1252
  const { lignes, erreur } = lireCsvBanque(texte);
  if (erreur) return etat.dire(erreur);
  const emp = empreintes(lignes), rows = lignes.map((l, k) => ({ ...l, empreinte: emp[k], fichier: fichier.name.slice(0, 120) }));
  let ajout = 0;
  for (let k = 0; k < rows.length; k += 300) {
    const { data, error } = await supabase.from("banque_lignes").upsert(rows.slice(k, k + 300), { onConflict: "empreinte", ignoreDuplicates: true }).select("id");
    if (error) return etat.dire("L'import n'a pas pu se faire. Réessayez.");
    ajout += (data || []).length;
  }
  await recharger(`${lignes.length} opération${lignes.length > 1 ? "s" : ""} lue${lignes.length > 1 ? "s" : ""}, ${ajout} nouvelle${ajout > 1 ? "s" : ""}.`);
}

/* ------------------------------------------------------------------ devis et factures hors plateforme */
function vueFactureElectronique() {
  const j = d => Math.ceil((new Date(`${d}T00:00:00`) - new Date()) / 864e5), choisie = etat.reglages.plateforme_agreee?.nom;
  return `<details class="se-dossier" ${choisie ? "" : "open"}><summary><b>Facture électronique : ${choisie ? `plateforme choisie : ${esc(choisie)}` : "plateforme à choisir"}</b></summary>
    <p class="petit">Réception obligatoire depuis le ${dateFr(FACTURE_ELECTRONIQUE.reception)} pour toute entreprise assujettie à la TVA. Émission obligatoire pour les PME au ${dateFr(FACTURE_ELECTRONIQUE.emissionPme)} (dans ${j(FACTURE_ELECTRONIQUE.emissionPme)} jours).
      Chaque entreprise désigne une plateforme agréée par l'État. Les factures du site sont déjà au format Factur-X (profil EN 16931), lisible par ces plateformes.</p>
    <p class="petit">Plateformes agréées qui annoncent une offre gratuite (relevé du 27/12/2026, à revérifier avant de choisir) :</p>
    <ul class="se-liste">${PLATEFORMES_GRATUITES.map(p => `<li><b>${esc(p.nom)}</b> : ${esc(p.detail)} <a href="${esc(p.lien)}" target="_blank" rel="noopener">Source</a></li>`).join("")}</ul>
    <p class="petit muet">Liste officielle : <a href="${FACTURE_ELECTRONIQUE.liste}" target="_blank" rel="noopener">impots.gouv.fr</a>. À voir avec l'expert-comptable : les factures émises au nom des Cleaners (mandat de facturation) et le e-reporting des ventes aux particuliers.</p>
    ${etat.installe ? `<form class="se-champs" id="so-pa"><label>Plateforme choisie<input name="nom" value="${esc(choisie || "")}" maxlength="80"></label><div class="se-actions"><button class="se-btn">Enregistrer</button></div></form>` : ""}</details>`;
}
function vueVentes() {
  const f = etat.form || { client: {}, lignes: etat.lignesDevis, validite: "", note: "", id: null };
  const manque = mentionsManquantes(f.client, f.lignes, etat.info);
  const tot = f.lignes.reduce((s, l) => { const ht = Math.round((l.quantite || 0) * (l.prix_ht_c || 0)); return { ht: s.ht + ht, tva: s.tva + Math.round(ht * (l.tva_pct || 0) / 100) }; }, { ht: 0, tva: 0 });
  const STATUTS = { brouillon: "Brouillon", envoye: "Envoyé", accepte: "Accepté", refuse: "Refusé", facture: "Facturé" };
  return `${vueFactureElectronique()}
    <h3>Devis et factures hors plateforme</h3>
    <p class="petit muet">Pour une vente qui ne passe pas par le site (prestation pour une entreprise, partenariat…). Le devis est numéroté DEV-année ; la facture suit la numérotation continue de Cleaneroo (CLN-année), au format Factur-X. Une facture émise ne se modifie plus : en cas d'erreur, un avoir, avec l'expert-comptable.</p>
    <form id="so-devis" class="se-fiche">
      <div class="se-champs"><label>Client : nom ou société<input name="nom" value="${esc(f.client.societe || f.client.nom || "")}" maxlength="120"></label>
        <label>SIREN ou SIRET (si entreprise)<input name="siret" value="${esc(f.client.siret || "")}" maxlength="20"></label>
        <label class="se-large">Adresse<input name="adresse" value="${esc(f.client.adresse || "")}" maxlength="200"></label>
        <label>E-mail<input name="email" type="email" value="${esc(f.client.email || "")}" maxlength="120"></label>
        <label>Valable jusqu'au<input type="date" name="validite" value="${esc(f.validite || "")}"></label></div>
      <table class="se-table"><thead><tr><th>Désignation</th><th>Qté</th><th>Prix HT (€)</th><th>TVA %</th><th></th></tr></thead><tbody>
      ${f.lignes.map((l, k) => `<tr><td><input data-l="${k}" name="libelle" value="${esc(l.libelle)}" maxlength="200" aria-label="Désignation"></td><td><input data-l="${k}" name="quantite" inputmode="decimal" value="${l.quantite}" size="4" aria-label="Quantité"></td>
        <td><input data-l="${k}" name="prix" inputmode="decimal" value="${((l.prix_ht_c || 0) / 100).toFixed(2).replace(".", ",")}" size="8" aria-label="Prix HT"></td><td><select data-l="${k}" name="tva_pct" aria-label="TVA">${[20, 10, 5.5, 0].map(t => `<option${l.tva_pct === t ? " selected" : ""}>${t}</option>`).join("")}</select></td>
        <td>${f.lignes.length > 1 ? `<button type="button" class="se-btn" data-so-retirer="${k}">Retirer</button>` : ""}</td></tr>`).join("")}</tbody></table>
      <div class="se-actions"><button type="button" class="se-btn" id="so-ligne-plus">Ajouter une ligne</button></div>
      <label class="se-large">Note (conditions, délai d'exécution…)<input name="note" value="${esc(f.note || "")}" maxlength="400"></label>
      <p><b>Total : ${euros(tot.ht)} HT · ${euros(tot.tva)} TVA · ${euros(tot.ht + tot.tva)} TTC</b></p>
      ${manque.length ? `<p class="se-alerte petit">Il manque : ${esc(manque.join(", "))}.</p>` : `<p class="se-ok petit">Mentions obligatoires complètes.</p>`}
      <div class="se-actions"><button class="se-btn se-plein">${f.id ? "Enregistrer le devis" : "Créer le devis"}</button>${f.id ? `<button type="button" class="se-btn" id="so-devis-nouveau">Nouveau devis</button>` : ""}</div></form>
    ${etat.devis.length ? `<h3>Devis</h3><ul class="se-liste">${etat.devis.map(d => `<li><b>${esc(d.numero)}</b> · ${esc(d.client?.societe || d.client?.nom || "")} · ${euros(d.total_ttc_c)} TTC · ${esc(STATUTS[d.statut])}
      <div class="se-actions" style="margin-top:4px"><button type="button" class="se-btn" data-so-devis-pdf="${d.id}">PDF</button>
      ${d.statut !== "facture" ? `<button type="button" class="se-btn" data-so-devis-modifier="${d.id}">Modifier</button>
        <select data-so-devis-statut="${d.id}" aria-label="Statut du devis">${["brouillon", "envoye", "accepte", "refuse"].map(s => `<option value="${s}"${d.statut === s ? " selected" : ""}>${STATUTS[s]}</option>`).join("")}</select>
        ${d.statut === "accepte" ? `<button type="button" class="se-btn se-plein" data-so-facturer="${d.id}">Émettre la facture</button>` : ""}` : ""}</div></li>`).join("")}</ul>` : ""}
    ${etat.factures.length ? `<h3>Factures hors plateforme</h3><ul class="se-liste">${etat.factures.map(x => `<li><b>${esc(x.numero)}</b> · ${dateFr(x.date_emission)} · ${esc(x.destinataire?.societe || x.destinataire?.nom || "")} · ${euros(x.total_ttc_c)} TTC
      ${etat.lignes.some(l => l.rapproche_type === "facture" && l.rapproche_id === x.id) ? `<small class="se-ok">payée</small>` : `<small class="muet">en attente de paiement</small>`} <button type="button" class="se-btn" data-so-facture-pdf="${x.id}">PDF</button></li>`).join("")}</ul>` : ""}`;
}
function lireDevis(form) {
  const v = Object.fromEntries(new FormData(form)), f = etat.form || { id: null };
  const lignes = etat.lignesDevis.map((l, k) => ({ libelle: (form.querySelector(`[data-l="${k}"][name=libelle]`)?.value || "").trim(),
    quantite: Number(String(form.querySelector(`[data-l="${k}"][name=quantite]`)?.value || "1").replace(",", ".")) || 0,
    prix_ht_c: centimes(form.querySelector(`[data-l="${k}"][name=prix]`)?.value) ?? 0, tva_pct: Number(form.querySelector(`[data-l="${k}"][name=tva_pct]`)?.value || 0) }));
  const siret = String(v.siret || "").replace(/\D/g, "");
  return { id: f.id, client: { [siret ? "societe" : "nom"]: (v.nom || "").trim(), siret: siret || undefined, adresse: (v.adresse || "").trim(), email: (v.email || "").trim() || undefined }, lignes, validite: v.validite || "", note: (v.note || "").trim() };
}

/* ------------------------------------------------------------------ contrats */
function vueContrats() {
  const c = etat.form || {};
  const CAT = { assurance: "Assurance", logiciel: "Logiciel ou abonnement", banque: "Banque", juridique: "Juridique", donnees: "Données", telephonie: "Téléphonie", locaux: "Locaux", autre: "Autre" };
  const actifs = etat.contrats.filter(x => x.statut === "actif"), total = actifs.reduce((s, x) => s + coutMensuel(x), 0);
  return `<h3 style="margin-top:0">Contrats et abonnements</h3>
    <p class="petit muet">Chaque contrat avec une date d'échéance crée tout seul son rappel « préavis » dans les Échéances : vous êtes prévenus avant la reconduction. Coût mensuel moyen des contrats actifs : <b>${euros(total)}</b>.</p>
    <ul class="se-liste">${etat.contrats.map(x => { const p = limitePreavis(x);
      return `<li><b>${esc(x.nom)}</b>${x.prestataire ? ` · ${esc(x.prestataire)}` : ""} · ${esc(CAT[x.categorie])}${x.montant_c ? ` · ${euros(x.montant_c)} par ${esc({ mois: "mois", trimestre: "trimestre", an: "an", aucune: "—" }[x.periodicite])}` : ""}
        ${x.statut === "resilie" ? ` <small class="muet">résilié</small>` : p ? `<br><small class="${p.jours <= 30 ? "se-alerte" : "muet"}">Échéance ${dateFr(x.echeance)} · résilier avant le ${dateFr(p.le)}${p.jours >= 0 ? ` (dans ${p.jours} j)` : " (dépassé)"}${x.reconduction ? " · reconduction tacite" : ""}</small>` : ""}
        <div class="se-actions" style="margin-top:4px"><button type="button" class="se-btn" data-so-contrat="${x.id}">Modifier</button>${x.chemin ? `<button type="button" class="se-btn" data-so-voir="${esc(x.chemin)}">Ouvrir le contrat</button>` : ""}
        ${x.statut === "actif" ? `<button type="button" class="se-btn" data-so-courrier-resil="${x.id}">Préparer la lettre de résiliation</button>` : ""}</div></li>`; }).join("") || `<li class="muet">Aucun contrat enregistré.</li>`}</ul>
    <h3>${c.id ? "Modifier le contrat" : "Ajouter un contrat"}</h3>
    <form id="so-contrat" class="se-champs"><label>Nom<input name="nom" required maxlength="120" value="${esc(c.nom || "")}"></label>
      <label>Prestataire<input name="prestataire" maxlength="120" value="${esc(c.prestataire || "")}"></label>
      <label>Catégorie<select name="categorie">${Object.entries(CAT).map(([k, l]) => `<option value="${k}"${c.categorie === k ? " selected" : ""}>${l}</option>`).join("")}</select></label>
      <label>Début<input type="date" name="debut" value="${esc(c.debut || "")}"></label>
      <label>Échéance (ou prochaine reconduction)<input type="date" name="echeance" value="${esc(c.echeance || "")}"></label>
      <label>Préavis (jours)<input name="preavis_jours" inputmode="numeric" value="${c.preavis_jours ?? 30}"></label>
      <label>Montant (€ TTC)<input name="montant" inputmode="decimal" value="${c.montant_c != null ? (c.montant_c / 100).toFixed(2).replace(".", ",") : ""}"></label>
      <label>Par<select name="periodicite">${[["mois", "mois"], ["trimestre", "trimestre"], ["an", "an"], ["aucune", "paiement unique"]].map(([k, l]) => `<option value="${k}"${(c.periodicite || "an") === k ? " selected" : ""}>${l}</option>`).join("")}</select></label>
      <label><input type="checkbox" name="reconduction" ${c.reconduction === false ? "" : "checked"}> Reconduction tacite</label>
      <label>Statut<select name="statut"><option value="actif">Actif</option><option value="resilie"${c.statut === "resilie" ? " selected" : ""}>Résilié</option></select></label>
      <label>Contrat (PDF ou photo)<input type="file" name="fichier" accept="application/pdf,image/*"></label>
      <label class="se-large">Note<input name="note" maxlength="300" value="${esc(c.note || "")}"></label>
      <div class="se-actions"><button class="se-btn se-plein">Enregistrer</button>${c.id ? `<button type="button" class="se-btn" id="so-annuler-form">Annuler</button>` : ""}</div></form>`;
}

/* ------------------------------------------------------------------ notes de frais */
function vueFrais() {
  const n = etat.form || { type: "km", cv: 5 };
  const an = jour().slice(0, 4), aRemb = etat.notes.filter(x => x.statut === "a_rembourser");
  const qui = [...new Set(etat.notes.map(x => x.qui))];
  return `<h3 style="margin-top:0">Notes de frais des fondateurs</h3>
    <p class="petit muet">Une dépense payée avec un compte personnel pour Cleaneroo : saisissez-la avec son justificatif, Cleaneroo la rembourse. Les trajets en voiture personnelle suivent le barème kilométrique officiel (vérifié le ${dateFr(BAREME_KM.verifie)}, <a href="${BAREME_KM.source}" target="_blank" rel="noopener">source</a>), calculé sur le total de l'année de chaque personne. L'expert-comptable valide le traitement.</p>
    ${aRemb.length ? `<p><b>À rembourser : ${euros(aRemb.reduce((s, x) => s + x.montant_c, 0))}</b> (${qui.map(q => `${esc(q)} : ${euros(aRemb.filter(x => x.qui === q).reduce((s, x) => s + x.montant_c, 0))}`).join(" · ")})</p>` : ""}
    <form id="so-frais" class="se-champs"><label>Qui<input name="qui" required maxlength="40" list="so-qui" value="${esc(n.qui || "")}"><datalist id="so-qui">${["Michael", "Vincent", ...qui].filter((x, i, a) => a.indexOf(x) === i).map(q => `<option value="${esc(q)}">`).join("")}</datalist></label>
      <label>Date<input type="date" name="le" required value="${esc(n.le || jour())}"></label>
      <label>Type<select name="type" id="so-frais-type">${[["km", "Trajet en voiture personnelle"], ["transport", "Train, bus, péage, parking"], ["repas", "Repas"], ["hebergement", "Hébergement"], ["materiel", "Matériel"], ["autre", "Autre"]].map(([k, l]) => `<option value="${k}"${n.type === k ? " selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="se-large">Objet (qui, où, pourquoi)<input name="objet" required maxlength="200" value="${esc(n.objet || "")}"></label>
      ${n.type === "km" ? `<label>Kilomètres (aller-retour)<input name="km" inputmode="decimal" required value="${esc(n.km || "")}"></label>
        <label>Puissance (CV)<select name="cv">${[3, 4, 5, 6, 7].map(c => `<option value="${c}"${Number(n.cv) === c ? " selected" : ""}>${c === 3 ? "3 CV et moins" : c === 7 ? "7 CV et plus" : `${c} CV`}</option>`).join("")}</select></label>
        <label><input type="checkbox" name="electrique" ${n.electrique ? "checked" : ""}> Voiture 100 % électrique</label>`
      : `<label>Montant TTC (€)<input name="montant" inputmode="decimal" required value="${esc(n.montant || "")}"></label><label>Dont TVA (€)<input name="tva" inputmode="decimal" value="${esc(n.tva || "")}"></label>`}
      <label>Justificatif (photo ou PDF)<input type="file" name="fichier" accept="application/pdf,image/*" ${n.type === "km" ? "" : ""}></label>
      <p class="petit muet se-large" id="so-frais-calcul"></p>
      <div class="se-actions"><button class="se-btn se-plein">Ajouter la note de frais</button></div></form>
    <ul class="se-liste">${etat.notes.map(x => `<li><b>${euros(x.montant_c)}</b> · ${dateFr(x.le)} · ${esc(x.qui)} · ${esc(x.objet)}${x.type === "km" ? ` <small class="muet">(${x.km} km, ${x.cv} CV${x.electrique ? ", électrique" : ""})</small>` : ""}
      ${x.statut === "rembourse" ? ` <small class="se-ok">remboursée le ${dateFr(x.rembourse_le)}</small>` : ` <small class="se-alerte">à rembourser</small>`}
      <div class="se-actions" style="margin-top:4px">${x.chemin ? `<button type="button" class="se-btn" data-so-voir="${esc(x.chemin)}">Justificatif</button>` : x.type === "km" ? "" : `<small class="se-alerte">sans justificatif</small>`}
      ${x.statut === "a_rembourser" ? `<button type="button" class="se-btn" data-so-rembourser="${x.id}">Marquer remboursée</button><button type="button" class="se-btn" data-so-suppr-note="${x.id}">Supprimer</button>` : ""}</div></li>`).join("") || `<li class="muet">Aucune note de frais en ${an}.</li>`}</ul>`;
}
function kmDejaFaits(qui, le, sauf = null) { const an = String(le).slice(0, 4); return etat.notes.filter(x => x.type === "km" && x.qui === qui && String(x.le).slice(0, 4) === an && x.id !== sauf).reduce((s, x) => s + Number(x.km || 0), 0); }

/* ------------------------------------------------------------------ courriers */
function vueCourriers() {
  const m = COURRIERS[etat.courrier], v = etat.form || {};
  return `<h3 style="margin-top:0">Courriers types</h3>
    <p class="petit muet">Un PDF à l'en-tête de Cleaneroo, prêt à signer et à envoyer. Signé « L'équipe Cleaneroo » ou par le représentant légal. Les actes juridiques (mise en demeure, procès-verbal) sont à faire valider par l'avocate avant envoi.</p>
    <div class="se-actions">${Object.entries(COURRIERS).map(([k, c]) => `<button type="button" class="se-btn${etat.courrier === k ? " se-plein" : ""}" data-so-modele="${k}">${esc(c.titre)}</button>`).join("")}</div>
    ${m.avocate ? `<p class="se-alerte petit">Acte juridique : à faire valider par l'avocate avant envoi.</p>` : ""}
    <form id="so-courrier" class="se-champs">${m.champs.map(c => c === "destinataire" ? `<label class="se-large">${esc(LIBELLES_CHAMPS[c])}<textarea name="${c}" rows="3" maxlength="400">${esc(v[c] || "")}</textarea></label>`
      : c === "texte" ? `<label class="se-large">${esc(LIBELLES_CHAMPS[c])}<textarea name="${c}" rows="3" maxlength="800">${esc(v[c] || "")}</textarea></label>`
      : `<label>${esc(LIBELLES_CHAMPS[c])}<input name="${c}" maxlength="120" value="${esc(v[c] || "")}"></label>`).join("")}
      <label>Fait à<input name="lieu" maxlength="60" value="${esc(v.lieu || "")}"></label>
      <label>Signé par<input name="signature" maxlength="80" value="${esc(v.signature || "L'équipe Cleaneroo")}"></label>
      <div class="se-actions"><button class="se-btn se-plein">Créer le PDF</button></div></form>`;
}

/* ================================================================== actions */
function brancher() {
  const el = etat.el, $ = s => el.querySelector(s), $$ = (s, f) => el.querySelectorAll(s).forEach(f);
  const maj = async (table, id, champs, msg) => { const { error } = await supabase.from(table).update(champs).eq("id", id); if (error) etat.dire("La modification n'a pas pu être enregistrée."); else await recharger(msg); };
  // banque
  $("#so-csv")?.addEventListener("change", e => importerCsv(e.target.files[0]));
  $$("[data-so-filtre]", b => b.onclick = () => { etat.filtre = b.dataset.soFiltre; dessiner(); });
  $$("[data-so-rappro]", b => b.onclick = () => maj("banque_lignes", b.dataset.soRappro, { statut: "rapproche", rapproche_type: b.dataset.type, rapproche_id: b.dataset.cible }, "Opération rapprochée."));
  $$("[data-so-ignorer]", b => b.onclick = () => maj("banque_lignes", b.dataset.soIgnorer, { statut: "ignore" }, "Opération ignorée."));
  $$("[data-so-annuler]", b => b.onclick = () => maj("banque_lignes", b.dataset.soAnnuler, { statut: "a_rapprocher", rapproche_type: null, rapproche_id: null }, "Rapprochement annulé."));
  $$("[data-so-justif]", b => b.onclick = async () => {
    const l = etat.lignes.find(x => String(x.id) === b.dataset.soJustif); if (!l) return;
    const { data, error } = await supabase.from("affaires_mouvements").insert({ le: l.le, sens: "sortie", categorie: /stripe|frais|commission|cotis/i.test(l.libelle) ? "banque" : "autre", libelle: l.libelle.slice(0, 200), montant_c: Math.abs(l.montant_c), tva_c: 0, note: "Créée depuis le relevé bancaire : justificatif à déposer." }).select("id").single();
    if (error) return etat.dire("La dépense n'a pas pu être créée.");
    await maj("banque_lignes", l.id, { statut: "rapproche", rapproche_type: "mouvement", rapproche_id: data.id }, "Dépense créée dans le centre des affaires. Pensez à déposer la facture dans Documents.");
  });
  $("#so-solde")?.addEventListener("submit", async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)), m = centimes(v.montant), s = centimes(v.seuil) ?? 0;
    if (m == null || Number.isNaN(m) || Number.isNaN(s)) return etat.dire("Montant illisible.");
    const { error } = await supabase.from("secretariat_reglages").upsert([{ cle: "solde_banque", valeur: { montant_c: m, le: v.le || jour() } }, { cle: "seuil_alerte", valeur: { montant_c: s } }]);
    if (error) etat.dire("Non enregistré."); else recharger("Solde enregistré.");
  });
  // facture électronique
  $("#so-pa")?.addEventListener("submit", async e => {
    e.preventDefault(); const nom = new FormData(e.target).get("nom").trim();
    const { error } = await supabase.from("secretariat_reglages").upsert({ cle: "plateforme_agreee", valeur: { nom, le: jour() } });
    if (error) etat.dire("Non enregistré."); else recharger(nom ? `Plateforme enregistrée : ${nom}.` : "Plateforme effacée.");
  });
  // devis
  const fDevis = $("#so-devis");
  if (fDevis) {
    const garder = () => { etat.form = lireDevis(fDevis); etat.lignesDevis = etat.form.lignes; };
    fDevis.addEventListener("change", () => { garder(); dessiner(); });
    $("#so-ligne-plus").onclick = () => { garder(); etat.lignesDevis.push({ libelle: "", quantite: 1, prix_ht_c: 0, tva_pct: 20 }); etat.form.lignes = etat.lignesDevis; dessiner(); };
    $$("[data-so-retirer]", b => b.onclick = () => { garder(); etat.lignesDevis.splice(Number(b.dataset.soRetirer), 1); etat.form.lignes = etat.lignesDevis; dessiner(); });
    $("#so-devis-nouveau")?.addEventListener("click", () => { etat.form = null; etat.lignesDevis = [{ libelle: "", quantite: 1, prix_ht_c: 0, tva_pct: 20 }]; dessiner(); });
    fDevis.addEventListener("submit", async e => {
      e.preventDefault(); garder(); const f = etat.form;
      if (!(f.client.societe || f.client.nom) || f.lignes.some(l => !l.libelle)) return etat.dire("Indiquez le client et la désignation de chaque ligne.");
      const { error } = await supabase.rpc("admin_enregistrer_devis", { p_id: f.id, p_client: f.client, p_lignes: f.lignes, p_validite: f.validite || null, p_note: f.note || null });
      if (error) return etat.dire("Le devis n'a pas pu être enregistré.");
      etat.form = null; etat.lignesDevis = [{ libelle: "", quantite: 1, prix_ht_c: 0, tva_pct: 20 }];
      recharger("Devis enregistré.");
    });
  }
  $$("[data-so-devis-modifier]", b => b.onclick = () => { const d = etat.devis.find(x => x.id === b.dataset.soDevisModifier); etat.form = { id: d.id, client: d.client, lignes: d.lignes, validite: d.validite || "", note: d.note || "" }; etat.lignesDevis = d.lignes; dessiner(); el.scrollIntoView({ behavior: "smooth" }); });
  $$("[data-so-devis-statut]", s => s.onchange = () => maj("devis", s.dataset.soDevisStatut, { statut: s.value }, "Statut du devis mis à jour."));
  $$("[data-so-devis-pdf]", b => b.onclick = async () => {
    const d = etat.devis.find(x => x.id === b.dataset.soDevisPdf), { devisPdf, remettre } = await import("./pdf.js");
    remettre(await devisPdf(d, { nom: etat.info.raison_sociale, siret: etat.info.siret, adresse: etat.info.adresse, tva_intracom: etat.info.tva_intracom }), `Devis ${d.numero}.pdf`, "application/pdf");
  });
  $$("[data-so-facturer]", b => b.onclick = async () => {
    if (!confirmer("Émettre la facture ? Elle sera numérotée et ne pourra plus être modifiée.")) return;
    const { error } = await supabase.rpc("admin_facturer", { p_devis: b.dataset.soFacturer });
    if (error) return etat.dire(/immatricul/.test(error.message) ? "Pas encore de facture possible : il faut d'abord le SIRET et la raison sociale de Cleaneroo (Paramètres)." : "La facture n'a pas pu être émise.");
    recharger("Facture émise. Elle est dans Comptabilité › Factures émises.");
  });
  $$("[data-so-facture-pdf]", b => b.onclick = async () => {
    const { data } = await supabase.from("factures").select("*").eq("id", b.dataset.soFacturePdf).single(), { facturePdf, remettre } = await import("./pdf.js");
    if (data) remettre(await facturePdf(data), `Facture ${data.numero}.pdf`, "application/pdf");
  });
  // contrats
  $$("[data-so-contrat]", b => b.onclick = () => { etat.form = { ...etat.contrats.find(x => x.id === b.dataset.soContrat) }; dessiner(); el.querySelector("#so-contrat")?.scrollIntoView({ behavior: "smooth" }); });
  $("#so-annuler-form")?.addEventListener("click", () => { etat.form = null; dessiner(); });
  $$("[data-so-courrier-resil]", b => b.onclick = async () => {
    const c = etat.contrats.find(x => x.id === b.dataset.soCourrierResil), p = limitePreavis(c);
    etat.outil = "courriers"; etat.courrier = "resiliation"; etat.form = { destinataire: c.prestataire || "", contrat: c.nom, date_effet: c.echeance ? dateFr(c.echeance) : "" };
    etat.dire(p ? `Lettre préparée. À envoyer avant le ${dateFr(p.le)}, de préférence en recommandé.` : "Lettre préparée.");
    dessiner();
  });
  $("#so-contrat")?.addEventListener("submit", async e => {
    e.preventDefault(); const fd = new FormData(e.target), v = Object.fromEntries(fd), m = centimes(v.montant);
    if (Number.isNaN(m)) return etat.dire("Montant illisible.");
    const ligne = { nom: v.nom.trim(), prestataire: v.prestataire.trim() || null, categorie: v.categorie, debut: v.debut || null, echeance: v.echeance || null, preavis_jours: Math.max(0, parseInt(v.preavis_jours, 10) || 0),
      montant_c: m, periodicite: v.periodicite, reconduction: fd.has("reconduction"), statut: v.statut, note: v.note.trim() || null };
    const fichier = fd.get("fichier");
    if (fichier?.size) { const ch = await envoyerFichier(fichier, "contrats"); if (!ch) return; ligne.chemin = ch; }
    const id = etat.form?.id, { error } = id ? await supabase.from("contrats").update(ligne).eq("id", id) : await supabase.from("contrats").insert(ligne);
    if (error) return etat.dire("Le contrat n'a pas pu être enregistré.");
    etat.form = null; recharger(ligne.echeance && ligne.statut === "actif" ? "Contrat enregistré. Son préavis est dans les Échéances." : "Contrat enregistré.");
  });
  $$("[data-so-voir]", b => b.onclick = async () => { const { data } = await supabase.storage.from("pieces-comptables").createSignedUrl(b.dataset.soVoir, 300); if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener"); else etat.dire("Fichier introuvable."); });
  // notes de frais
  const fFrais = $("#so-frais");
  if (fFrais) {
    const calcul = () => { const v = Object.fromEntries(new FormData(fFrais)), out = $("#so-frais-calcul"); if (!out) return;
      if (v.type !== "km") { out.textContent = ""; return; }
      const km = Number(String(v.km || "").replace(",", ".")), deja = kmDejaFaits(v.qui, v.le);
      out.textContent = km > 0 ? `Indemnité : ${euros(indemniteKm(km, Number(v.cv), !!v.electrique, deja))}${deja ? ` (déjà ${deja} km cette année pour ${v.qui})` : ""}.` : ""; };
    fFrais.addEventListener("input", calcul); calcul();
    $("#so-frais-type").onchange = () => { etat.form = { ...Object.fromEntries(new FormData(fFrais)), electrique: new FormData(fFrais).has("electrique") }; dessiner(); };
    fFrais.addEventListener("submit", async e => {
      e.preventDefault(); const fd = new FormData(fFrais), v = Object.fromEntries(fd);
      const ligne = { qui: v.qui.trim(), le: v.le, type: v.type, objet: v.objet.trim() };
      if (v.type === "km") {
        const km = Number(String(v.km).replace(",", ".")); if (!(km > 0) || km > 5000) return etat.dire("Kilomètres illisibles.");
        Object.assign(ligne, { km, cv: Number(v.cv), electrique: fd.has("electrique"), montant_c: indemniteKm(km, Number(v.cv), fd.has("electrique"), kmDejaFaits(ligne.qui, ligne.le)), tva_c: 0 });
      } else {
        const m = centimes(v.montant), t = centimes(v.tva) ?? 0; if (!(m > 0) || Number.isNaN(t) || t > m) return etat.dire("Montant illisible.");
        Object.assign(ligne, { montant_c: m, tva_c: t });
      }
      const fichier = fd.get("fichier");
      if (fichier?.size) { const ch = await envoyerFichier(fichier, "notes-de-frais"); if (!ch) return; ligne.chemin = ch; }
      const { error } = await supabase.from("notes_frais").insert(ligne);
      if (error) return etat.dire("La note de frais n'a pas pu être enregistrée.");
      etat.form = { type: v.type, qui: ligne.qui, cv: v.cv }; recharger(`Note de frais ajoutée : ${euros(ligne.montant_c)}.`);
    });
  }
  $$("[data-so-rembourser]", b => b.onclick = async () => {
    const n = etat.notes.find(x => x.id === b.dataset.soRembourser);
    const { data, error } = await supabase.from("affaires_mouvements").insert({ le: jour(), sens: "sortie", categorie: n.type === "materiel" ? "materiel" : "autre", libelle: `Note de frais ${n.qui} : ${n.objet}`.slice(0, 200), montant_c: n.montant_c, tva_c: n.tva_c || 0, justificatif: n.chemin ? `pieces-comptables/${n.chemin}` : null }).select("id").single();
    if (error) return etat.dire("Le remboursement n'a pas pu être enregistré.");
    await maj("notes_frais", n.id, { statut: "rembourse", rembourse_le: jour(), mouvement_id: data.id }, "Remboursement enregistré dans le centre des affaires.");
  });
  $$("[data-so-suppr-note]", b => b.onclick = async () => { if (!confirmer("Supprimer cette note de frais ?")) return; const { error } = await supabase.from("notes_frais").delete().eq("id", b.dataset.soSupprNote); if (error) etat.dire("Non supprimée."); else recharger("Note supprimée."); });
  // courriers
  $$("[data-so-modele]", b => b.onclick = () => { etat.courrier = b.dataset.soModele; etat.form = null; dessiner(); });
  $("#so-courrier")?.addEventListener("submit", async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)), m = COURRIERS[etat.courrier];
    etat.form = v;
    const { courrierPdf, remettre } = await import("./pdf.js");
    const exp = [etat.info.raison_sociale || "Cleaneroo", etat.info.adresse, etat.info.siret && `SIRET ${etat.info.siret}`, "contact@cleaneroo.fr"];
    const pdf = await courrierPdf({ titre: m.titre, expediteur: exp, destinataire: String(v.destinataire || "").split("\n"), lieuDate: `${v.lieu ? `${v.lieu}, le` : "Le"} ${new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}`,
      objet: m.objet(v), corps: m.corps(v), signature: v.signature || "L'équipe Cleaneroo" });
    remettre(pdf, `${m.titre} ${jour()}.pdf`, "application/pdf");
    etat.dire(m.avocate ? "PDF créé. Acte juridique : à faire valider par l'avocate avant envoi." : "PDF créé, prêt à signer et à envoyer.");
  });
}
const confirmer = t => typeof window === "undefined" || window.confirm(t);
async function envoyerFichier(f, dossier) {
  if (!/pdf|jpeg|png|webp|heic/.test(f.type) || f.size > 15 * 1024 * 1024) { etat.dire("Fichier : PDF ou image, 15 Mo au plus."); return null; }
  const ext = f.type === "application/pdf" ? "pdf" : (f.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
  const chemin = `${dossier}/${jour().slice(0, 4)}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("pieces-comptables").upload(chemin, f, { contentType: f.type });
  if (error) { etat.dire("Le fichier n'a pas pu être envoyé."); return null; }
  return chemin;
}
