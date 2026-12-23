// Attestations fiscales et relevés comptables (12 novembre 2026). Cleaneroo n'avance pas le crédit d'impôt : le particulier reçoit
// chaque mois une attestation et une attestation annuelle en PDF (déclaration de revenus, case 7DB) ; le client professionnel
// (conciergerie, entreprise) reçoit chaque mois un relevé comptable (PDF et tableau CSV). Le 1er du mois, une notification prévient
// que le document du mois précédent est prêt (prevenir_documents_du_mois). Base : outils/base-attestations.sql. Même chose dans
// l'appli (Attestations.kt).
import { icone } from "./icones.js";
import { supabase } from "./donnees.js";
import { euros, REGLES } from "./regles.js";
import { rubrique } from "./catalogue.js";
import { tr, LOCALE, langue } from "./langue.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nomMois = (a, m) => new Date(a, m - 1, 1).toLocaleDateString(LOCALE, { month: "long", year: "numeric" });
const dateCourte = d => new Date(d).toLocaleDateString(LOCALE);

/** Mois (année, mois) présents dans les factures, du plus récent au plus ancien. */
function moisDes(liste) {
  const vus = new Map();
  liste.forEach(f => { const d = new Date(f.date_emission); vus.set(`${d.getFullYear()}-${d.getMonth() + 1}`, [d.getFullYear(), d.getMonth() + 1]); });
  return [...vus.values()].sort((x, y) => y[0] - x[0] || y[1] - x[1]);
}

/** Bloc sous « Mes factures » : attestations fiscales (particulier) ou relevés comptables (pro). */
export function blocAttestations(liste, espace) {
  if (espace === "cleaneur" || !liste.length) return "";
  const mois = moisDes(liste.filter(f => f.type === "prestation" || (espace === "pro" && f.type === "frais")));
  if (!mois.length) return "";
  if (espace === "pro") return `<div class="carte attestations" style="margin-top:12px"><b>${icone("document")} ${tr("Relevés comptables")}</b>
    <p class="petit" style="margin:4px 0 8px">${tr("Chaque mois, toutes vos factures en un document pour votre comptabilité (PDF et tableau).")}</p>
    ${mois.map(([a, m]) => `<div class="ligne-attestation"><span>${esc(nomMois(a, m))}</span>
      <button type="button" class="bouton secondaire" data-releve="${a}-${m}">PDF</button><button type="button" class="lien-bouton" data-releve-csv="${a}-${m}">${tr("Tableur")}</button></div>`).join("")}</div>`;
  const annees = [...new Set(mois.map(([a]) => a))];
  return `<div class="carte attestations" style="margin-top:12px"><b>${icone("document")} ${tr("Attestations fiscales (crédit d'impôt)")}</b>
    <p class="petit" style="margin:4px 0 8px">${tr("Cleaneroo n'avance pas le crédit d'impôt : déclarez vos dépenses de services à la personne, les impôts vous remboursent 50 %. Une attestation par mois, et une pour l'année : le total se reporte en case 7DB de votre déclaration.")}</p>
    ${annees.map(a => `<div class="ligne-attestation"><b>${tr("Année")} ${a}</b><button type="button" class="bouton" data-attestation="${a}">${tr("Attestation annuelle")}</button></div>`).join("")}
    ${mois.map(([a, m]) => `<div class="ligne-attestation"><span>${esc(nomMois(a, m))}</span><button type="button" class="bouton secondaire" data-attestation="${a}-${m}">PDF</button></div>`).join("")}</div>`;
}

export function brancherAttestations(boite) {
  boite.querySelectorAll("[data-attestation]").forEach(b => b.onclick = () => { const [a, m] = b.dataset.attestation.split("-").map(Number); ouvrirAttestation(a, m || null); });
  boite.querySelectorAll("[data-releve]").forEach(b => b.onclick = () => { const [a, m] = b.dataset.releve.split("-").map(Number); ouvrirReleve(a, m); });
  boite.querySelectorAll("[data-releve-csv]").forEach(b => b.onclick = () => { const [a, m] = b.dataset.releveCsv.split("-").map(Number); telechargerReleve(a, m); });
  if (!document.getElementById("style-attestations")) {
    const s = document.createElement("style"); s.id = "style-attestations";
    s.textContent = ".ligne-attestation{display:flex;align-items:center;gap:10px;padding:6px 0;border-top:1px solid var(--separateur)}.ligne-attestation>span,.ligne-attestation>b{flex:1;text-transform:capitalize}";
    document.head.appendChild(s);
  }
}

const STYLE_DOC = `body{font:14px/1.5 "Plus Jakarta Sans",system-ui,sans-serif;color:#16343A;margin:32px auto;max-width:780px;padding:0 16px}
  h1{font-size:21px;margin:0 0 4px;color:#146B63}.petit{font-size:12.5px;color:#425E62}.bloc{border:1px solid #d5e2e2;border-radius:12px;padding:12px 14px;margin:14px 0}
  table{width:100%;border-collapse:collapse;margin:14px 0}th,td{padding:7px 8px;border-bottom:1px solid #e3eded;text-align:left;vertical-align:top}th{background:#f3f7f7}
  .n{text-align:right;white-space:nowrap}.total{font-weight:800;font-size:16px}.marque{font-weight:800;color:#146B63;font-size:18px}
  .encadre{background:#eef7f5;border-radius:12px;padding:12px 14px}button{margin-top:16px}@media print{button{display:none}body{margin:12mm auto}}`;

async function ouvrirAttestation(annee, mois) {
  // 22/11/2026 : vrai PDF, prêt à conserver ou à joindre à une déclaration papier (art. D7233-4 du Code du travail).
  const { data: a, error } = await supabase.rpc("attestation_fiscale", { p_annee: annee, p_mois: mois });
  if (error) return alert(tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."));
  const { attestationPdf, remettre } = await import("./pdf.js");
  const periode = mois ? nomMois(annee, mois) : `${tr("année")} ${annee}`;
  const octets = await attestationPdf(a, { annee, mois, periode, nomPrestation: id => tr(rubrique(id)?.nom || ""),
    plafondC: REGLES.CREDIT_IMPOT_PLAFOND_C, pct: REGLES.CREDIT_IMPOT_PCT });
  await remettre(octets, `attestation-fiscale-${annee}${mois ? `-${String(mois).padStart(2, "0")}` : ""}.pdf`, "application/pdf");
}

async function ouvrirReleve(annee, mois) {
  const w = window.open("", "_blank");
  if (!w) return alert(tr("Autorisez les fenêtres de ce site pour ouvrir le document."));
  const { data: r } = await supabase.rpc("releve_comptable", { p_annee: annee, p_mois: mois });
  const c = r?.client || {}, lignes = r?.lignes || [];
  w.document.write(`<!doctype html><html lang="${langue}"><head><meta charset="utf-8"><title>${esc(tr("Relevé comptable"))} ${esc(nomMois(annee, mois))}</title><style>${STYLE_DOC}</style></head><body>
    <p class="marque">Cleaneroo</p><h1>${esc(tr("Relevé comptable mensuel"))}</h1><p class="petit">${esc(nomMois(annee, mois))}</p>
    <div class="bloc"><b>${esc(c.societe || c.nom || "")}</b>${c.siret ? `<br>SIRET ${esc(c.siret)}` : ""}<br>${esc(c.adresse || "")}</div>
    <table><thead><tr><th>${esc(tr("Date"))}</th><th>${esc(tr("Facture"))}</th><th>${esc(tr("Émetteur"))}</th><th class="n">HT</th><th class="n">TVA</th><th class="n">TTC</th></tr></thead><tbody>
    ${lignes.map(l => `<tr><td>${esc(dateCourte(l.date))}</td><td>${esc(l.numero)}<br><span class="petit">${esc(tr(l.type === "frais" ? "Frais de service" : "Prestation"))} · ${esc(l.reference)}</span></td>
      <td>${esc(l.emetteur)}${l.siret ? `<br><span class="petit">SIRET ${esc(l.siret)}</span>` : ""}</td><td class="n">${euros(l.ht_c)}</td><td class="n">${euros(l.tva_c)}</td><td class="n">${euros(l.ttc_c)}</td></tr>`).join("")}</tbody>
    <tfoot><tr class="total"><td colspan="3">${esc(tr("Total du mois"))}</td><td class="n">${euros(r?.total_ht_c || 0)}</td><td class="n">${euros(r?.total_tva_c || 0)}</td><td class="n">${euros(r?.total_ttc_c || 0)}</td></tr></tfoot></table>
    <p class="petit">${esc(tr("Factures disponibles une par une (PDF et Factur-X) dans votre espace Cleaneroo. Prestations facturées au nom et pour le compte des Cleaneurs ; frais de service facturés par Cleaneroo."))}</p>
    <button data-imprimer>${esc(tr("Imprimer ou enregistrer en PDF"))}</button></body></html>`);
  w.document.close();
  w.document.querySelector("[data-imprimer]")?.addEventListener("click", () => w.print());
}

async function telechargerReleve(annee, mois) {
  const { data: r } = await supabase.rpc("releve_comptable", { p_annee: annee, p_mois: mois });
  const m = c => (c / 100).toFixed(2).replace(".", ",");
  const lignes = [["Date", "Facture", "Type", "Prestation", "Emetteur", "SIRET", "HT", "TVA", "TTC"].join(";"),
    ...(r?.lignes || []).map(l => [l.date, l.numero, l.type === "frais" ? "Frais de service" : "Prestation", l.reference, l.emetteur, l.siret, m(l.ht_c), m(l.tva_c), m(l.ttc_c)].map(v => `"${String(v ?? "").replaceAll('"', '""')}"`).join(";"))];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + lignes.join("\r\n")], { type: "text/csv;charset=utf-8" }));
  a.download = `cleaneroo-releve-${annee}-${String(mois).padStart(2, "0")}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
}
