// Secrétariat › Comptabilité (27/12/2026, Michael : « créer un espace comptabilité avec factures, bilan comptable et tout ce dont nous
// avons besoin »). Tout est PRÉPARÉ ici pour réduire le travail (et les honoraires) de l'expert-comptable ; c'est lui qui tient la
// comptabilité officielle, établit le bilan et dépose les comptes. Chaque chiffre est une estimation à partir des données du site.
// Rubriques : Factures émises · Factures reçues · Journal (écritures proposées, comptes du plan comptable général) · Résultat et TVA ·
// Fin d'année (contrôles automatiques, pré-bilan, dossier annuel .zip).
// Données : factures (émises par le site), secretariat_pieces (dépenses classées), affaires_mouvements (entrées, sorties, apports).
import { supabase } from "./donnees.js";
import { CATEGORIES } from "./gestion-affaires.js";
import { facturePdf, csvComptable, archiveZip, remettre } from "./pdf.js";

const FFLATE = new URL("../vendor/fflate-0.8.2.js", import.meta.url).href;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const euros = c => `${((c || 0) / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ")} €`;
const nb = c => ((c || 0) / 100).toFixed(2).replace(".", ",");
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** Comptes proposés du plan comptable général (à confirmer par l'expert-comptable). */
export const COMPTES = {
  entree: { ventes: ["706", "Prestations de services"], commissions: ["706", "Prestations de services"], abonnements: ["706", "Prestations de services"], emploi: ["706", "Prestations de services"], autre: ["758", "Produits divers de gestion"] },
  sortie: { hebergement: ["6135", "Locations mobilières (logiciels, hébergement)"], domaine: ["6135", "Locations mobilières (logiciels, hébergement)"],
    juridique: ["6226", "Honoraires"], assurance: ["616", "Primes d'assurance"], banque: ["627", "Services bancaires"], marketing: ["623", "Publicité"],
    materiel: ["6063", "Petit équipement"], impots: ["635", "Autres impôts et taxes"], autre: ["628", "Charges diverses"] },
  apport: { capital: ["1013", "Capital souscrit appelé versé"], compte_courant: ["455", "Associés, comptes courants"], autre: ["1013", "Capital souscrit appelé versé"] },
  banque: ["512", "Banque"], tvaCollectee: ["44571", "TVA collectée"], tvaDeductible: ["44566", "TVA déductible sur biens et services"],
};
/** Factures de Cleaneroo (ses ventes) ; « prestation » = facture du Cleaner émise en son nom (mandat de facturation), pas une vente de Cleaneroo. */
export const VENTES_CLEANEROO = ["frais", "commission", "vente"];   // « vente » : facture hors plateforme (secrétariat, 27/12/2026)

/** Opérations comptables à partir des factures et des mouvements (une opération = une date, un sens, des montants). */
export function operations(factures = [], mvts = []) {
  const ops = [];
  for (const f of factures.filter(f => VENTES_CLEANEROO.includes(f.type)))
    ops.push({ le: String(f.date_emission).slice(0, 10), sens: "entree", categorie: f.type === "vente" ? "ventes" : "commissions", libelle: `Facture ${f.numero}`, piece: f.numero,
      ht: f.total_ht_c || 0, tva: f.tva_c || 0, ttc: f.total_ttc_c || 0, source: "facture" });
  for (const x of mvts) {
    const ttc = x.montant_c || 0, tva = x.tva_c || 0;
    ops.push({ le: String(x.le).slice(0, 10), sens: x.sens, categorie: x.categorie || "autre", libelle: x.libelle || "", piece: x.justificatif ? "oui" : "",
      ht: x.sens === "apport" ? ttc : ttc - tva, tva: x.sens === "apport" ? 0 : tva, ttc, source: "mouvement", manque: x.sens === "sortie" && !x.justificatif });
  }
  return ops.sort((a, b) => a.le < b.le ? -1 : a.le > b.le ? 1 : 0);
}
/** Écritures en partie double proposées (payé comptant : contrepartie 512 Banque). Chaque opération est équilibrée. */
export function ecritures(ops = []) {
  const L = [];
  for (const o of ops) {
    const [compte, nom] = COMPTES[o.sens]?.[o.categorie] || COMPTES[o.sens]?.autre || ["471", "Compte d'attente"];
    const j = o.sens === "entree" ? "VT" : o.sens === "sortie" ? "AC" : "OD", lib = o.libelle.slice(0, 80);
    if (o.sens === "entree") {
      L.push([o.le, j, COMPTES.banque[0], lib, o.piece, o.ttc, 0]);
      L.push([o.le, j, compte, lib, o.piece, 0, o.ht]);
      if (o.tva) L.push([o.le, j, COMPTES.tvaCollectee[0], lib, o.piece, 0, o.tva]);
    } else if (o.sens === "sortie") {
      L.push([o.le, j, compte, lib, o.piece, o.ht, 0]);
      if (o.tva) L.push([o.le, j, COMPTES.tvaDeductible[0], lib, o.piece, o.tva, 0]);
      L.push([o.le, j, COMPTES.banque[0], lib, o.piece, 0, o.ttc]);
    } else {
      L.push([o.le, j, COMPTES.banque[0], lib, o.piece, o.ttc, 0]);
      L.push([o.le, j, compte, lib, o.piece, 0, o.ttc]);
    }
    void nom;
  }
  return L.map(([le, journal, compte, libelle, piece, debit, credit]) => ({ le, journal, compte, libelle, piece, debit, credit }));
}
/** Compte de résultat estimé d'une liste d'opérations (hors apports). */
export function resultat(ops = []) {
  const produits = {}, charges = {};
  for (const o of ops) {
    if (o.sens === "entree") produits[o.categorie] = (produits[o.categorie] || 0) + o.ht;
    if (o.sens === "sortie") charges[o.categorie] = (charges[o.categorie] || 0) + o.ht;
  }
  const tp = Object.values(produits).reduce((s, v) => s + v, 0), tc = Object.values(charges).reduce((s, v) => s + v, 0);
  return { produits, charges, totalProduits: tp, totalCharges: tc, resultat: tp - tc };
}
/** TVA par période (« mois » ou « trimestre ») : collectée, déductible, solde (positif = à payer, négatif = crédit). */
export function tvaPeriodes(ops = [], rythme = "mois") {
  const p = {};
  for (const o of ops) {
    if (o.sens === "apport" || !o.tva) continue;
    const [a, m] = o.le.split("-"), k = rythme === "trimestre" ? `${a}-T${Math.ceil(Number(m) / 3)}` : `${a}-${m}`;
    p[k] ||= { collectee: 0, deductible: 0 };
    if (o.sens === "entree") p[k].collectee += o.tva; else p[k].deductible += o.tva;
  }
  return Object.entries(p).sort().map(([periode, v]) => ({ periode, ...v, solde: v.collectee - v.deductible }));
}
/** Trous dans la numérotation des factures (obligation : numérotation continue, par série). */
export function trousNumerotation(numeros = []) {
  const series = {}, largeur = {};
  for (const n of numeros) { const m = String(n).match(/^(.*?)(\d+)$/); if (m) { (series[m[1]] ||= []).push(Number(m[2])); largeur[m[1]] = Math.max(largeur[m[1]] || 0, m[2].length); } }
  const trous = [];
  for (const [prefixe, l] of Object.entries(series)) {
    const s = [...new Set(l)].sort((a, b) => a - b);
    for (let i = 1; i < s.length; i++) for (let k = s[i - 1] + 1; k < s[i] && trous.length < 50; k++) trous.push(`${prefixe}${String(k).padStart(largeur[prefixe], "0")}`);
  }
  return trous;
}
/** Journal au format CSV (séparateur « ; », montants avec virgule) : prêt à importer dans le logiciel de l'expert-comptable. */
export function csvJournal(lignes = []) {
  const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return "\ufeff" + [["Date", "Journal", "Compte", "Libellé", "Pièce", "Débit", "Crédit"].join(";"),
    ...lignes.map(l => [l.le.split("-").reverse().join("/"), l.journal, l.compte, l.libelle, l.piece, l.debit ? nb(l.debit) : "", l.credit ? nb(l.credit) : ""].map(q).join(";"))].join("\r\n");
}

const etat = { el: null, dire: () => {}, vue: "factures", annee: String(new Date().getFullYear()), mois: "", factures: [], pieces: [], mvts: [], rythme: "mois" };

export async function blocComptabilite(el, { dire = () => {}, pieces = [], mvts = [] } = {}) {
  Object.assign(etat, { el, dire, pieces, mvts });
  const { data } = await supabase.from("factures").select("*").order("date_emission", { ascending: false }).limit(5000).then(r => r, () => ({ data: [] }));
  etat.factures = data || [];
  dessiner();
}
const dansPeriode = d => String(d || "").slice(0, etat.mois ? 7 : 4) === (etat.mois ? `${etat.annee}-${etat.mois}` : etat.annee);

function dessiner() {
  const el = etat.el, annees = [...new Set([String(new Date().getFullYear()), ...etat.factures.map(f => String(f.date_emission).slice(0, 4)), ...etat.mvts.map(x => String(x.le).slice(0, 4))])].sort().reverse();
  const VUES = [["factures", "Factures émises"], ["recues", "Factures reçues"], ["journal", "Journal"], ["resultat", "Résultat et TVA"], ["fin", "Fin d'année"]];
  el.innerHTML = `<section class="bo-verre se-bloc"><p class="petit muet" style="margin-top:0">Tout est préparé ici pour l'expert-comptable : il tient la comptabilité officielle, établit le bilan et dépose les comptes. Les chiffres sont des estimations à partir des données du site.</p>
    <div class="se-actions" style="margin-top:0"><label>Année <select data-cp-annee>${annees.map(a => `<option${a === etat.annee ? " selected" : ""}>${a}</option>`).join("")}</select></label>
      <label>Mois <select data-cp-mois><option value="">Toute l'année</option>${MOIS.map((m, i) => `<option value="${String(i + 1).padStart(2, "0")}"${etat.mois === String(i + 1).padStart(2, "0") ? " selected" : ""}>${m}</option>`).join("")}</select></label></div>
    <nav class="cp-onglets">${VUES.map(([k, l]) => `<button type="button" class="se-btn${etat.vue === k ? " se-plein" : ""}" data-cp-vue="${k}">${l}</button>`).join("")}</nav>
    <div style="margin-top:12px">${({ factures: vueFactures, recues: vueRecues, journal: vueJournal, resultat: vueResultat, fin: vueFin })[etat.vue]()}</div></section>`;
  brancher();
}

function vueFactures() {
  const l = etat.factures.filter(f => dansPeriode(f.date_emission)), ventes = l.filter(f => VENTES_CLEANEROO.includes(f.type)), mandat = l.filter(f => !VENTES_CLEANEROO.includes(f.type));
  const tot = (a, k) => a.reduce((s, f) => s + (f[k] || 0), 0), trous = trousNumerotation(etat.factures.map(f => f.numero));
  const table = a => a.length ? `<div class="bo-defile"><table class="se-table"><thead><tr><th>Date</th><th>Numéro</th><th>Client</th><th>HT</th><th>TVA</th><th>TTC</th><th></th></tr></thead><tbody>
    ${a.slice(0, 300).map(f => `<tr><td>${new Date(f.date_emission).toLocaleDateString("fr-FR")}</td><td>${esc(f.numero)}</td><td>${esc(f.destinataire?.societe || f.destinataire?.nom || "")}</td>
      <td>${euros(f.total_ht_c)}</td><td>${euros(f.tva_c)}</td><td><b>${euros(f.total_ttc_c)}</b></td><td><button type="button" class="se-btn" data-cp-pdf="${esc(f.id)}">PDF</button></td></tr>`).join("")}</tbody></table></div>` : `<p class="petit muet">Aucune facture sur la période.</p>`;
  return `<h3 style="margin:0 0 4px">Ventes de Cleaneroo (frais de service, commissions, factures hors plateforme) : ${euros(tot(ventes, "total_ttc_c"))} TTC</h3>
    <p class="petit muet">HT ${euros(tot(ventes, "total_ht_c"))} · TVA ${euros(tot(ventes, "tva_c"))} · ${ventes.length} facture${ventes.length > 1 ? "s" : ""}</p>${table(ventes)}
    <h3 style="margin:16px 0 4px">Factures des Cleaners émises en leur nom : ${euros(tot(mandat, "total_ttc_c"))} TTC</h3>
    <p class="petit muet">Mandat de facturation : ces sommes ne sont pas des ventes de Cleaneroo. ${mandat.length} facture${mandat.length > 1 ? "s" : ""}.</p>${table(mandat)}
    ${trous.length ? `<p class="se-alerte">Numérotation : ${trous.length} numéro${trous.length > 1 ? "s" : ""} manquant${trous.length > 1 ? "s" : ""} (${esc(trous.slice(0, 5).join(", "))}${trous.length > 5 ? "…" : ""}). À signaler à l'expert-comptable.</p>` : etat.factures.length ? `<p class="se-ok">Numérotation continue.</p>` : ""}
    <div class="se-actions"><button type="button" class="se-btn se-plein" data-cp-zip ${l.length ? "" : "disabled"}>Télécharger les factures de la période (.zip)</button><button type="button" class="se-btn" data-cp-csv ${l.length ? "" : "disabled"}>Tableau des factures (.csv)</button></div>`;
}
function vueRecues() {
  const l = etat.pieces.filter(p => ["facture_fournisseur", "recu"].includes(p.type) && p.statut !== "archive" && dansPeriode(p.date_doc));
  const tot = k => l.reduce((s, p) => s + (p[k] || 0), 0), aVerif = l.filter(p => p.statut === "a_verifier").length;
  return `<h3 style="margin:0 0 4px">Factures et reçus des fournisseurs : ${euros(tot("montant_ttc_c"))} TTC</h3>
    <p class="petit muet">Dont TVA ${euros(tot("tva_c"))} · ${l.length} pièce${l.length > 1 ? "s" : ""}${aVerif ? ` · <b class="se-alerte">${aVerif} à vérifier</b> dans Documents` : ""}. Déposez les nouvelles pièces dans l'onglet Documents : elles arrivent ici toutes seules.</p>
    ${l.length ? `<div class="bo-defile"><table class="se-table"><thead><tr><th>Date</th><th>Fournisseur</th><th>Objet</th><th>Catégorie</th><th>TTC</th><th>TVA</th><th>Dans les comptes</th></tr></thead><tbody>
      ${l.map(p => `<tr><td>${esc(p.date_doc || "")}</td><td>${esc(p.fournisseur || "")}</td><td>${esc(p.libelle || "")}</td><td>${esc(CATEGORIES.sortie[p.categorie] || "")}</td><td>${euros(p.montant_ttc_c)}</td><td>${euros(p.tva_c)}</td><td>${p.mouvement_id ? "oui" : "non"}</td></tr>`).join("")}</tbody></table></div>` : `<p class="petit muet">Aucune pièce sur la période.</p>`}`;
}
function opsPeriode() { return operations(etat.factures, etat.mvts).filter(o => dansPeriode(o.le)); }
function vueJournal() {
  const l = ecritures(opsPeriode()), d = l.reduce((s, x) => s + x.debit, 0), c = l.reduce((s, x) => s + x.credit, 0);
  return `<p class="petit muet" style="margin-top:0">Écritures proposées en partie double, avec les comptes du plan comptable général (VT ventes, AC achats, OD apports ; contrepartie 512 Banque). À valider par l'expert-comptable, qui peut les importer dans son logiciel.</p>
    ${l.length ? `<div class="bo-defile"><table class="se-table"><thead><tr><th>Date</th><th>Journal</th><th>Compte</th><th>Libellé</th><th>Débit</th><th>Crédit</th></tr></thead><tbody>
      ${l.slice(0, 400).map(x => `<tr><td>${esc(x.le.split("-").reverse().join("/"))}</td><td>${x.journal}</td><td>${esc(x.compte)}</td><td>${esc(x.libelle)}</td><td>${x.debit ? euros(x.debit) : ""}</td><td>${x.credit ? euros(x.credit) : ""}</td></tr>`).join("")}</tbody>
      <tfoot><tr><td colspan="4"><b>Totaux</b> ${d === c ? `<span class="se-ok">équilibré</span>` : `<span class="se-alerte">écart de ${euros(d - c)}</span>`}</td><td><b>${euros(d)}</b></td><td><b>${euros(c)}</b></td></tr></tfoot></table></div>
      <div class="se-actions"><button type="button" class="se-btn se-plein" data-cp-journal>Télécharger le journal (.csv)</button></div>` : `<p class="petit muet">Aucune opération sur la période.</p>`}`;
}
function vueResultat() {
  const r = resultat(opsPeriode()), t = tvaPeriodes(opsPeriode(), etat.rythme);
  const lignes = (o, cat) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${esc(CATEGORIES[cat][k] || k)} <small class="muet">${esc((COMPTES[cat === "entree" ? "entree" : "sortie"][k] || [""])[0])}</small></td><td>${euros(v)}</td></tr>`).join("");
  return `<h3 style="margin:0 0 6px">Compte de résultat estimé (hors taxes)</h3>
    <table class="se-table"><tbody><tr><th colspan="2">Produits</th></tr>${lignes(r.produits, "entree") || `<tr><td class="muet">Aucun</td><td></td></tr>`}<tr><td><b>Total des produits</b></td><td><b>${euros(r.totalProduits)}</b></td></tr>
      <tr><th colspan="2">Charges</th></tr>${lignes(r.charges, "sortie") || `<tr><td class="muet">Aucune</td><td></td></tr>`}<tr><td><b>Total des charges</b></td><td><b>${euros(r.totalCharges)}</b></td></tr>
      <tr><td><b>Résultat estimé</b></td><td><b class="${r.resultat >= 0 ? "se-ok" : "se-alerte"}">${euros(r.resultat)}</b></td></tr></tbody></table>
    <p class="petit muet">Sans amortissements, provisions ni impôt sur les sociétés : ils sont calculés par l'expert-comptable.</p>
    <h3 style="margin:16px 0 6px">TVA estimée <select data-cp-rythme><option value="mois"${etat.rythme === "mois" ? " selected" : ""}>par mois</option><option value="trimestre"${etat.rythme === "trimestre" ? " selected" : ""}>par trimestre</option></select></h3>
    ${t.length ? `<table class="se-table"><thead><tr><th>Période</th><th>Collectée</th><th>Déductible</th><th>Solde</th></tr></thead><tbody>${t.map(x => `<tr><td>${esc(x.periode)}</td><td>${euros(x.collectee)}</td><td>${euros(x.deductible)}</td><td><b>${x.solde >= 0 ? `${euros(x.solde)} à payer` : `${euros(-x.solde)} de crédit`}</b></td></tr>`).join("")}</tbody></table>`
      : `<p class="petit muet">Aucune TVA enregistrée sur la période.</p>`}
    <p class="petit muet">Le rythme réel (mois, trimestre ou année) et les règles de l'outre-mer dépendent du régime choisi à l'immatriculation : à confirmer avec l'expert-comptable.</p>`;
}
function vueFin() {
  const a = etat.annee, ops = operations(etat.factures, etat.mvts).filter(o => o.le.startsWith(a)), r = resultat(ops);
  const releves = new Set(etat.pieces.filter(p => p.type === "releve" && p.statut !== "archive" && String(p.date_doc || "").startsWith(a)).map(p => p.date_doc.slice(5, 7)));
  const moisFinis = a < String(new Date().getFullYear()) ? 12 : new Date().getMonth(), manquants = Array.from({ length: moisFinis }, (_, i) => String(i + 1).padStart(2, "0")).filter(m => !releves.has(m));
  const sansPiece = ops.filter(o => o.manque).length, aVerif = etat.pieces.filter(p => p.statut === "a_verifier" && String(p.date_doc || "").startsWith(a)).length;
  const trous = trousNumerotation(etat.factures.filter(f => String(f.date_emission).startsWith(a)).map(f => f.numero));
  const apports = ops.filter(o => o.sens === "apport").reduce((s, o) => s + o.ttc, 0), tresor = ops.reduce((s, o) => s + (o.sens === "sortie" ? -o.ttc : o.ttc), 0);
  const ctl = (ok, texte) => `<li class="${ok ? "se-ok" : "se-alerte"}">${ok ? "Fait" : "À faire"} : ${texte}</li>`;
  return `<h3 style="margin:0 0 6px">Contrôles avant d'envoyer l'année ${esc(a)}</h3><ul class="cp-ctl">
      ${ctl(!manquants.length, manquants.length ? `relevés bancaires manquants : ${manquants.map(m => MOIS[Number(m) - 1]).join(", ")} (à déposer dans Documents, type « Relevé bancaire »)` : "un relevé bancaire pour chaque mois écoulé")}
      ${ctl(!sansPiece, sansPiece ? `${sansPiece} dépense${sansPiece > 1 ? "s" : ""} sans justificatif` : "chaque dépense a son justificatif")}
      ${ctl(!aVerif, aVerif ? `${aVerif} pièce${aVerif > 1 ? "s" : ""} encore à vérifier` : "toutes les pièces sont vérifiées")}
      ${ctl(!trous.length, trous.length ? `${trous.length} numéro${trous.length > 1 ? "s" : ""} de facture manquant${trous.length > 1 ? "s" : ""}` : "numérotation des factures continue")}
      ${ctl(apports > 0, apports > 0 ? `apports enregistrés : ${euros(apports)}` : "aucun apport enregistré (capital, compte courant) : à saisir dans le centre des affaires")}</ul>
    <p class="petit muet">À joindre aussi, hors site : statuts et Kbis, contrats (assurance, prestataires), prêts éventuels, achats de matériel de plus de 500 € HT (immobilisations), et l'apport du site et de la marque à la société.</p>
    <h3 style="margin:16px 0 6px">Pré-bilan estimé au 31/12/${esc(a)}</h3>
    <table class="se-table"><tbody><tr><td>Trésorerie estimée (apports + encaissements − décaissements)</td><td><b>${euros(tresor)}</b></td></tr>
      <tr><td>Capitaux apportés (capital, comptes courants)</td><td>${euros(apports)}</td></tr><tr><td>Résultat estimé de l'année</td><td>${euros(r.resultat)}</td></tr></tbody></table>
    <p class="petit muet">Ce pré-bilan ne remplace pas le bilan officiel : créances, dettes, amortissements et impôts sont établis par l'expert-comptable.</p>
    <div class="se-actions"><button type="button" class="se-btn se-plein" data-cp-annuel>Télécharger le dossier annuel ${esc(a)} (.zip)</button></div>
    <p class="petit muet">Le dossier contient : factures émises (PDF), pièces des fournisseurs et relevés bien nommés, journal proposé, compte de résultat et TVA estimés, liste des contrôles.</p>`;
}

const telecharger = (contenu, nom, type) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([contenu], { type })); a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); };
async function dossierAnnuel(bouton) {
  const a = etat.annee; bouton.disabled = true; bouton.textContent = "Préparation…";
  try {
    const { zipSync, strToU8 } = await import(FFLATE), F = {};
    const fact = etat.factures.filter(f => String(f.date_emission).startsWith(a));
    for (const f of fact) F[`1-factures-emises/${String(f.numero).replace(/[^\w.-]/g, "_")}.pdf`] = await facturePdf(f);
    if (fact.length) F["1-factures-emises/tableau-des-factures.csv"] = strToU8(csvComptable(fact));
    const { nomFichier } = await import("./gestion-secretariat.js");
    for (const p of etat.pieces.filter(p => p.statut !== "archive" && String(p.date_doc || "").startsWith(a))) {
      const { data } = await supabase.storage.from("pieces-comptables").download(p.chemin); if (!data) continue;
      F[`${p.type === "releve" ? "3-releves-bancaires" : "2-pieces-fournisseurs"}/${nomFichier(p, p.chemin.split(".").pop())}`] = new Uint8Array(await data.arrayBuffer());
    }
    const ops = operations(etat.factures, etat.mvts).filter(o => o.le.startsWith(a)), r = resultat(ops);
    F[`4-journal-propose-${a}.csv`] = strToU8(csvJournal(ecritures(ops)));
    F[`5-resultat-et-tva-${a}.csv`] = strToU8("\ufeff" + [["Rubrique", "Catégorie", "Compte proposé", "Montant HT"].join(";"),
      ...Object.entries(r.produits).map(([k, v]) => ["Produit", CATEGORIES.entree[k] || k, (COMPTES.entree[k] || [""])[0], nb(v)].join(";")),
      ...Object.entries(r.charges).map(([k, v]) => ["Charge", CATEGORIES.sortie[k] || k, (COMPTES.sortie[k] || [""])[0], nb(v)].join(";")),
      ["Résultat estimé", "", "", nb(r.resultat)].join(";"), "", ["Période", "TVA collectée", "TVA déductible", "Solde"].join(";"),
      ...tvaPeriodes(ops, "mois").map(x => [x.periode, nb(x.collectee), nb(x.deductible), nb(x.solde)].join(";"))].join("\r\n"));
    F["LISEZ-MOI.txt"] = strToU8([`Cleaneroo - dossier comptable de l'année ${a}`, `Préparé le ${new Date().toLocaleDateString("fr-FR")} depuis le back-office (Secrétariat › Comptabilité).`, "",
      "1-factures-emises : factures de Cleaneroo (frais de service, commissions) et factures des Cleaners émises en leur nom (mandat de facturation : pas des ventes de Cleaneroo).",
      "2-pieces-fournisseurs et 3-releves-bancaires : pièces nommées « date_fournisseur_objet_montant ».",
      "4-journal : écritures proposées (plan comptable général, contrepartie 512), à valider.", "5-resultat-et-tva : estimations, sans amortissements ni impôt.", "",
      "Merci de nous dire ce qui manque.", "L'équipe Cleaneroo"].join("\r\n"));
    telecharger(zipSync(F, { level: 6 }), `Cleaneroo-dossier-comptable-${a}.zip`, "application/zip");
    etat.dire("Dossier annuel téléchargé : vérifiez-le, puis envoyez-le à l'expert-comptable.");
  } catch { etat.dire("Le dossier n'a pas pu être préparé. Réessayez."); }
  bouton.disabled = false; bouton.textContent = `Télécharger le dossier annuel ${a} (.zip)`;
}

function brancher() {
  const el = etat.el, q = s => el.querySelector(s);
  el.querySelectorAll("[data-cp-vue]").forEach(b => b.onclick = () => { etat.vue = b.dataset.cpVue; dessiner(); });
  q("[data-cp-annee]").onchange = e => { etat.annee = e.target.value; dessiner(); };
  q("[data-cp-mois]").onchange = e => { etat.mois = e.target.value; dessiner(); };
  const ry = q("[data-cp-rythme]"); if (ry) ry.onchange = () => { etat.rythme = ry.value; dessiner(); };
  el.querySelectorAll("[data-cp-pdf]").forEach(b => b.onclick = async () => { const f = etat.factures.find(x => x.id === b.dataset.cpPdf); b.disabled = true;
    try { await remettre(await facturePdf(f), `facture-${String(f.numero).replace(/[^\w.-]/g, "_")}.pdf`, "application/pdf"); } catch { etat.dire("Le PDF n'a pas pu être créé."); } b.disabled = false; });
  const periode = () => etat.factures.filter(f => dansPeriode(f.date_emission)), nomP = () => etat.mois ? `${etat.annee}-${etat.mois}` : etat.annee;
  const z = q("[data-cp-zip]"); if (z) z.onclick = async () => { z.disabled = true; try { telecharger(await archiveZip(periode(), { titre: `Factures ${nomP()}`, qui: "Cleaneroo" }), `Cleaneroo-factures-${nomP()}.zip`, "application/zip"); } catch { etat.dire("L'archive n'a pas pu être préparée."); } z.disabled = false; };
  const c = q("[data-cp-csv]"); if (c) c.onclick = () => telecharger(csvComptable(periode()), `Cleaneroo-factures-${nomP()}.csv`, "text/csv");
  const j = q("[data-cp-journal]"); if (j) j.onclick = () => telecharger(csvJournal(ecritures(opsPeriode())), `Cleaneroo-journal-${nomP()}.csv`, "text/csv");
  const an = q("[data-cp-annuel]"); if (an) an.onclick = () => dossierAnnuel(an);
}
