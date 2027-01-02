// Documents PDF de Cleaneroo (20 novembre 2026) : vraies factures PDF au format Factur-X (le XML CII, profil EN 16931 depuis le 22/11/2026, est joint
// dans le PDF : un logiciel comptable ou une plateforme agréée lit la facture sans ressaisie), relevé mensuel, archive ZIP,
// export comptable (CSV) et dossier de preuves pour l'assurance en cas de dommage. Tout est fabriqué dans le navigateur
// (bibliothèques pdf-lib et fflate chargées à la demande) : rien à installer, rien d'envoyé à un tiers.
// Même contenu dans l'appli (Factures.kt). Les montants viennent de la base (table factures), jamais d'un calcul ici.

const PDFLIB = new URL("../vendor/pdf-lib-1.17.1.js", import.meta.url).href;   // hébergées sur notre site (23/12/2026)
const FFLATE = new URL("../vendor/fflate-0.8.2.js", import.meta.url).href;
let lib = null;
const charger = async () => (lib ||= await import(PDFLIB));

/* ------------------------------------------------------------------ Outils */
// Police standard (Helvetica, encodage WinAnsi) : accents français et « € » pris en charge ; le reste (émojis, espaces fines) est remplacé.
const propre = s => String(s ?? "").replace(/[   ]/g, " ").replace(/[’‘]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, "-")
  .replace(/…/g, "...").replace(/[^\x20-\x7E -ÿ€\n]/g, "");
const eur = c => propre(((c || 0) / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" }));
const dateFr = d => propre(new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }));
const x = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
const m2 = c => ((c || 0) / 100).toFixed(2);
const siren = s => String(s || "").replace(/\D/g, "").slice(0, 9);

/** Mise en page simple : texte avec retour à la ligne automatique et nouvelles pages. */
class Page {
  constructor(doc, polices) { this.doc = doc; this.f = polices; this.nouvelle(); }
  nouvelle() { this.p = this.doc.addPage([595.28, 841.89]); this.y = 800; }
  place(h) { if (this.y - h < 50) this.nouvelle(); }
  texte(t, { taille = 10, gras = false, x = 50, couleur = [0.09, 0.2, 0.23], largeur = 495, interligne = 1.35 } = {}) {
    const police = gras ? this.f.gras : this.f.normal, { rgb } = lib;
    for (const para of propre(t).split("\n")) {
      const mots = para.split(" "); let ligne = "";
      const ecrire = l => { this.place(taille * interligne); this.p.drawText(l, { x, y: this.y, size: taille, font: police, color: rgb(...couleur) }); this.y -= taille * interligne; };
      for (const m of mots) { const essai = ligne ? `${ligne} ${m}` : m; if (police.widthOfTextAtSize(essai, taille) > largeur && ligne) { ecrire(ligne); ligne = m; } else ligne = essai; }
      ecrire(ligne);
    }
  }
  droite(t, xDroite, y, { taille = 10, gras = false } = {}) {
    const police = gras ? this.f.gras : this.f.normal, s = propre(t);
    this.p.drawText(s, { x: xDroite - police.widthOfTextAtSize(s, taille), y, size: taille, font: police, color: lib.rgb(0.09, 0.2, 0.23) });
  }
  trait(y = this.y + 4) { this.p.drawLine({ start: { x: 50, y }, end: { x: 545, y }, thickness: 0.6, color: lib.rgb(0.83, 0.89, 0.89) }); }
  espace(h = 8) { this.y -= h; }
}
async function nouveauDoc(titre) {
  const { PDFDocument, StandardFonts } = await charger();
  const doc = await PDFDocument.create();
  doc.setTitle(propre(titre)); doc.setProducer("Cleaneroo"); doc.setCreator("cleaneroo.fr"); doc.setLanguage("fr-FR");
  const polices = { normal: await doc.embedFont(StandardFonts.Helvetica), gras: await doc.embedFont(StandardFonts.HelveticaBold) };
  return { doc, page: new Page(doc, polices) };
}
function enTete(pg, titre, sousTitre) {
  pg.p.drawRectangle({ x: 0, y: 815, width: 595.28, height: 27, color: lib.rgb(0.05, 0.78, 0.55) });
  pg.p.drawText("Cleaneroo", { x: 50, y: 823, size: 12, font: pg.f.gras, color: lib.rgb(1, 1, 1) });
  pg.p.drawText("cleaneroo.fr", { x: 470, y: 823, size: 9, font: pg.f.normal, color: lib.rgb(1, 1, 1) });
  pg.y = 785; pg.texte(titre, { taille: 18, gras: true }); if (sousTitre) pg.texte(sousTitre, { taille: 9, couleur: [0.26, 0.37, 0.38] }); pg.espace(6);
}

/* ------------------------------------------------------------------ Factur-X (XML CII, profil EN 16931 : seul profil déclarable de la réforme, XP Z12-012) */
const exonere = f => (f.lignes || []).every(l => !l.tva_pct);
export function xmlFacturX(f) {
  const e = f.emetteur || {}, d = f.destinataire || {}, date = String(f.date_emission).slice(0, 10).replaceAll("-", "");
  const lignes = f.lignes?.length ? f.lignes : [{ libelle: f.description || "Prestation", quantite: 1, prix_ht_c: f.total_ht_c, tva_pct: f.total_ht_c ? Math.round(f.tva_c * 100 / f.total_ht_c) : 0 }];
  const motif = e.mention_tva || "TVA non applicable, art. 293 B du CGI";
  // Date de la prestation (livraison) et notes : référence, catégorie de l'opération et, pour un client professionnel,
  // les mentions de paiement exigées en France (PMT, PMD, AAB). 22/11/2026.
  const det = f.details || {}, datePresta = String(det.date_prestation || "").slice(0, 10).replaceAll("-", "") || date;
  const note = (sujet, texte) => `<ram:IncludedNote><ram:Content>${x(texte)}</ram:Content>${sujet ? `<ram:SubjectCode>${sujet}</ram:SubjectCode>` : ""}</ram:IncludedNote>`;
  const notes = (f.reference ? note("", `Prestation ${f.reference}`) : "") + note("", "Catégorie de l'opération : prestation de services") +
    (siren(d.siret) ? note("PMT", "Indemnité forfaitaire pour frais de recouvrement en cas de retard de paiement : 40 €.") +
      note("PMD", "Pénalités de retard : taux d'intérêt légal (art. L441-10 du Code de commerce).") + note("AAB", "Pas d'escompte pour paiement anticipé.") : "");
  const cat = l => (l.tva_pct ? "S" : "E");
  const taux = [...new Set(lignes.map(l => l.tva_pct || 0))];
  const ventilation = taux.map(t => {
    const base = lignes.filter(l => (l.tva_pct || 0) === t).reduce((s, l) => s + l.prix_ht_c * (l.quantite || 1), 0);
    return `<ram:ApplicableTradeTax><ram:CalculatedAmount>${m2(Math.round(base * t / 100))}</ram:CalculatedAmount><ram:TypeCode>VAT</ram:TypeCode>${t ? "" : `<ram:ExemptionReason>${x(motif)}</ram:ExemptionReason>`}<ram:BasisAmount>${m2(base)}</ram:BasisAmount><ram:CategoryCode>${t ? "S" : "E"}</ram:CategoryCode>${!t && motif.includes("293 B") ? "<ram:ExemptionReasonCode>VATEX-FR-FRANCHISE</ram:ExemptionReasonCode>" : ""}<ram:RateApplicablePercent>${t}</ram:RateApplicablePercent></ram:ApplicableTradeTax>`;
  }).join("");
  const partie = (role, p) => `<ram:${role}><ram:Name>${x(p.societe || p.nom)}</ram:Name>${siren(p.siret) ? `<ram:SpecifiedLegalOrganization><ram:ID schemeID="0002">${siren(p.siret)}</ram:ID></ram:SpecifiedLegalOrganization>` : ""}<ram:PostalTradeAddress>${p.code_postal ? `<ram:PostcodeCode>${x(p.code_postal)}</ram:PostcodeCode>` : ""}${p.adresse ? `<ram:LineOne>${x(p.adresse)}</ram:LineOne>` : ""}${p.ville ? `<ram:CityName>${x(p.ville)}</ram:CityName>` : ""}<ram:CountryID>FR</ram:CountryID></ram:PostalTradeAddress>${p.tva_intracom ? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${x(p.tva_intracom)}</ram:ID></ram:SpecifiedTaxRegistration>` : ""}</ram:${role}>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
<rsm:ExchangedDocumentContext><ram:BusinessProcessSpecifiedDocumentContextParameter><ram:ID>S2</ram:ID></ram:BusinessProcessSpecifiedDocumentContextParameter><ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>
<rsm:ExchangedDocument><ram:ID>${x(f.numero)}</ram:ID><ram:TypeCode>380</ram:TypeCode><ram:IssueDateTime><udt:DateTimeString format="102">${date}</udt:DateTimeString></ram:IssueDateTime>${notes}</rsm:ExchangedDocument>
<rsm:SupplyChainTradeTransaction>
${lignes.map((l, i) => `<ram:IncludedSupplyChainTradeLineItem><ram:AssociatedDocumentLineDocument><ram:LineID>${i + 1}</ram:LineID></ram:AssociatedDocumentLineDocument><ram:SpecifiedTradeProduct><ram:Name>${x(l.libelle)}</ram:Name></ram:SpecifiedTradeProduct><ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>${m2(l.prix_ht_c)}</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement><ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="C62">${l.quantite || 1}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery><ram:SpecifiedLineTradeSettlement><ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>${cat(l)}</ram:CategoryCode><ram:RateApplicablePercent>${l.tva_pct || 0}</ram:RateApplicablePercent></ram:ApplicableTradeTax><ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${m2(l.prix_ht_c * (l.quantite || 1))}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation></ram:SpecifiedLineTradeSettlement></ram:IncludedSupplyChainTradeLineItem>`).join("\n")}
<ram:ApplicableHeaderTradeAgreement>${d.reference_acheteur ? `<ram:BuyerReference>${x(d.reference_acheteur)}</ram:BuyerReference>` : ""}${partie("SellerTradeParty", e)}${partie("BuyerTradeParty", d)}</ram:ApplicableHeaderTradeAgreement>
<ram:ApplicableHeaderTradeDelivery><ram:ActualDeliverySupplyChainEvent><ram:OccurrenceDateTime><udt:DateTimeString format="102">${datePresta}</udt:DateTimeString></ram:OccurrenceDateTime></ram:ActualDeliverySupplyChainEvent></ram:ApplicableHeaderTradeDelivery>
<ram:ApplicableHeaderTradeSettlement><ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>${ventilation}<ram:SpecifiedTradePaymentTerms><ram:Description>Facture acquittée : réglée en ligne par l'intermédiaire de Cleaneroo.</ram:Description></ram:SpecifiedTradePaymentTerms>
<ram:SpecifiedTradeSettlementHeaderMonetarySummation><ram:LineTotalAmount>${m2(f.total_ht_c)}</ram:LineTotalAmount><ram:TaxBasisTotalAmount>${m2(f.total_ht_c)}</ram:TaxBasisTotalAmount><ram:TaxTotalAmount currencyID="EUR">${m2(f.tva_c)}</ram:TaxTotalAmount><ram:GrandTotalAmount>${m2(f.total_ttc_c)}</ram:GrandTotalAmount><ram:TotalPrepaidAmount>${f.type === "vente" ? "0.00" : m2(f.total_ttc_c)}</ram:TotalPrepaidAmount><ram:DuePayableAmount>${f.type === "vente" ? m2(f.total_ttc_c) : "0.00"}</ram:DuePayableAmount></ram:SpecifiedTradeSettlementHeaderMonetarySummation></ram:ApplicableHeaderTradeSettlement>
</rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>`;
}
function xmpFacturX(titre, date) {
  return `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>3</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance></rdf:Description>
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title><rdf:Alt><rdf:li xml:lang="x-default">${x(titre)}</rdf:li></rdf:Alt></dc:title></rdf:Description>
<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/"><xmp:CreatorTool>cleaneroo.fr</xmp:CreatorTool><xmp:CreateDate>${date}</xmp:CreateDate></rdf:Description>
<rdf:Description rdf:about="" xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#"><fx:DocumentType>INVOICE</fx:DocumentType><fx:DocumentFileName>factur-x.xml</fx:DocumentFileName><fx:Version>1.0</fx:Version><fx:ConformanceLevel>EN 16931</fx:ConformanceLevel></rdf:Description>
<rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">
<pdfaExtension:schemas><rdf:Bag><rdf:li rdf:parseType="Resource"><pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema><pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</pdfaSchema:namespaceURI><pdfaSchema:prefix>fx</pdfaSchema:prefix>
<pdfaSchema:property><rdf:Seq>${["DocumentFileName", "DocumentType", "Version", "ConformanceLevel"].map(n => `<rdf:li rdf:parseType="Resource"><pdfaProperty:name>${n}</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>${n}</pdfaProperty:description></rdf:li>`).join("")}</rdf:Seq></pdfaSchema:property></rdf:li></rdf:Bag></pdfaExtension:schemas></rdf:Description>
</rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
}

/* ------------------------------------------------------------------ Facture */
const TYPES = { prestation: "Prestation de ménage", frais: "Frais de service", commission: "Commission Cleaneroo", vente: "Prestation de services" };
export async function facturePdf(f) {
  const { doc, page: pg } = await nouveauDoc(`Facture ${f.numero}`);
  const e = f.emetteur || {}, d = f.destinataire || {}, pro = !!d.siret;
  const det = f.details || {};
  enTete(pg, `Facture ${f.numero}`, `Émise le ${dateFr(f.date_emission)}${f.reference && f.type !== "vente" ? ` · prestation ${f.reference}` : det.devis ? ` · devis ${det.devis}` : ""} · ${TYPES[f.type] || ""}`
    + ` · Catégorie de l'opération : prestation de services${det.date_prestation ? ` · Date de la prestation : ${dateFr(det.date_prestation)}` : ""}`);
  const haut = pg.y, bloc = (titre, lignes, xx) => { let y = haut; pg.p.drawText(propre(titre), { x: xx, y, size: 9, font: pg.f.gras, color: lib.rgb(0.05, 0.55, 0.5) }); y -= 14;
    lignes.filter(Boolean).forEach(l => { pg.p.drawText(propre(l).slice(0, 60), { x: xx, y, size: 10, font: pg.f.normal, color: lib.rgb(0.09, 0.2, 0.23) }); y -= 13; }); return y; };
  const y1 = bloc("ÉMETTEUR", [e.nom, e.siret && `SIRET ${e.siret}`, e.adresse, e.adresse ? "" : [e.code_postal, e.ville].filter(Boolean).join(" "), e.tva_intracom && `TVA ${e.tva_intracom}`,
    e.sap_numero && `Déclaration SAP n° ${e.sap_numero}${e.sap_date ? ` du ${e.sap_date}` : ""}`], 50);
  const sirenClient = siren(d.siret);
  const y2 = bloc("CLIENT", [d.societe || d.nom, d.societe && d.nom, sirenClient && `SIREN ${sirenClient}${String(d.siret).replace(/\D/g, "").length === 14 ? ` · SIRET ${d.siret}` : ""}`, d.adresse,
    d.adresse ? "" : [d.code_postal, d.ville].filter(Boolean).join(" "), d.tva_intracom && `TVA ${d.tva_intracom}`], 320);
  pg.y = Math.min(y1, y2) - 10;
  if (f.description) { pg.texte(f.description, { taille: 9.5, couleur: [0.26, 0.37, 0.38] }); pg.espace(4); }
  // Services à la personne (art. D7233-1 du Code du travail) : intervenant, temps passé, prix forfaitaire et taux horaire.
  if (det.intervenant?.nom) {
    const duree = det.duree_min || 0;
    pg.texte(`Intervenant : ${det.intervenant.nom} (identifiant ${det.intervenant.code || ""})${duree ? ` · Temps passé : ${Math.floor(duree / 60)} h ${String(duree % 60).padStart(2, "0")}` : ""}`, { taille: 9.5 });
    if (det.taux_horaire_c) pg.texte(`Prix forfaitaire, soit ${eur(det.taux_horaire_c)} de l'heure de main-d'œuvre`, { taille: 9.5 });
    pg.espace(4);
  }
  // Tableau des lignes
  pg.trait(); pg.espace(4);
  const col = [50, 330, 390, 465, 545];
  const ligneTab = (cells, gras = false) => { pg.place(16); const y = pg.y;
    // Désignation sur plusieurs lignes si besoin (jamais coupée), les montants restent sur la première.
    const police = gras ? pg.f.gras : pg.f.normal, morceaux = [""];
    for (const mot of propre(cells[0]).split(" ")) { const essai = morceaux.at(-1) ? `${morceaux.at(-1)} ${mot}` : mot;
      if (police.widthOfTextAtSize(essai, 9.5) > 265 && morceaux.at(-1)) morceaux.push(mot); else morceaux[morceaux.length - 1] = essai; }
    morceaux.forEach((m, k) => pg.p.drawText(m, { x: col[0], y: y - k * 12, size: 9.5, font: police, color: lib.rgb(0.09, 0.2, 0.23) }));
    pg.droite(cells[1], col[2] - 10, y, { taille: 9.5, gras }); pg.droite(cells[2], col[3] - 10, y, { taille: 9.5, gras }); pg.droite(cells[3], col[3] + 25, y, { taille: 9.5, gras }); pg.droite(cells[4], col[4], y, { taille: 9.5, gras });
    pg.y -= 16 + (morceaux.length - 1) * 12; };
  ligneTab(["Désignation", "Qté", "PU HT", "TVA", "Total HT"], true); pg.trait(pg.y + 11);
  (f.lignes || []).forEach(l => ligneTab([l.libelle, String(l.quantite || 1), eur(l.prix_ht_c), `${l.tva_pct || 0} %`, eur(l.prix_ht_c * (l.quantite || 1))]));
  pg.trait(pg.y + 11); pg.espace(6);
  [["Total HT", f.total_ht_c], ["TVA", f.tva_c], ["Total TTC", f.total_ttc_c]].forEach(([t, v], i) => { pg.place(16); pg.droite(t, 450, pg.y, { gras: i === 2, taille: i === 2 ? 12 : 10 }); pg.droite(eur(v), 545, pg.y, { gras: i === 2, taille: i === 2 ? 12 : 10 }); pg.y -= i === 2 ? 20 : 15; });
  // Vente hors plateforme (27/12/2026) : facture à régler, avec son échéance ; les autres sont réglées en ligne par la plateforme.
  if (f.type === "vente") pg.texte(`Net à payer : ${eur(f.total_ttc_c)}. Paiement ${det.echeance ? `au plus tard le ${dateFr(det.echeance)}` : "à réception de la facture"}, par virement. Pas d'escompte pour paiement anticipé.`, { taille: 9, gras: true });
  else pg.texte("Facture acquittée : réglée en ligne par l'intermédiaire de Cleaneroo. Net à payer : 0,00 €.", { taille: 9, gras: true });
  if (e.mention_tva) pg.texte(e.mention_tva, { taille: 8.5 });
  if (e.mention_sap) pg.texte(e.mention_sap, { taille: 8.5 });
  if (e.mandat) pg.texte(e.mandat, { taille: 8.5 });
  if (pro) pg.texte("En cas de retard de paiement : pénalités au taux légal et indemnité forfaitaire de 40 € pour frais de recouvrement (art. L441-10 du Code de commerce).", { taille: 8 });
  pg.espace(6);
  pg.texte(pro ? "Facture électronique Factur-X (profil EN 16931) : le fichier factur-x.xml joint à ce PDF contient les mêmes données, lisibles directement par votre logiciel comptable ou votre plateforme agréée." : "Les données de cette facture sont aussi jointes au PDF (factur-x.xml). Pour votre crédit d'impôt, utilisez l'attestation fiscale annuelle.", { taille: 7.5, couleur: [0.4, 0.5, 0.5] });
  // Pièce jointe Factur-X + métadonnées XMP
  const { AFRelationship, PDFName, PDFArray } = lib;
  const xml = new TextEncoder().encode(xmlFacturX(f)), maintenant = new Date();
  await doc.attach(xml, "factur-x.xml", { mimeType: "text/xml", description: "Factur-X", creationDate: maintenant, modificationDate: maintenant, afRelationship: AFRelationship?.Data });
  try {
    const meta = doc.context.stream(new TextEncoder().encode(xmpFacturX(`Facture ${f.numero}`, maintenant.toISOString())), { Type: "Metadata", Subtype: "XML" });
    doc.catalog.set(PDFName.of("Metadata"), doc.context.register(meta));
  } catch { /* métadonnées facultatives : le PDF reste valable */ }
  // pdf-lib n'écrit la pièce jointe qu'à l'enregistrement : on relit le PDF pour ajouter le lien AF du document
  // (exigé par PDF/A-3 pour le fichier associé factur-x.xml).
  const octets = await doc.save();
  try {
    const d2 = await lib.PDFDocument.load(octets, { updateMetadata: false });
    const ef = d2.catalog.lookup(PDFName.of("Names"))?.lookup(PDFName.of("EmbeddedFiles"))?.lookup(PDFName.of("Names"));
    if (ef instanceof PDFArray && ef.size() >= 2) { d2.catalog.set(PDFName.of("AF"), d2.context.obj([ef.get(1)])); return d2.save({ updateFieldAppearances: false }); }
  } catch { /* sans le lien AF, la facture reste lisible et le XML présent */ }
  return octets;
}

/* ------------------------------------------------------------------ Relevé mensuel (récapitulatif pour la comptabilité) */
export async function relevePdf(liste, { titre, qui }) {
  const { doc, page: pg } = await nouveauDoc(titre);
  enTete(pg, titre, `${qui ? `${qui} · ` : ""}${liste.length} facture(s) · édité le ${dateFr(new Date())}`);
  const tot = k => liste.reduce((s, f) => s + (f[k] || 0), 0);
  pg.trait(); pg.espace(4);
  const l = (c, gras = false) => { pg.place(15); const y = pg.y; pg.p.drawText(propre(c[0]), { x: 50, y, size: 9, font: gras ? pg.f.gras : pg.f.normal });
    pg.p.drawText(propre(c[1]).slice(0, 48), { x: 120, y, size: 9, font: gras ? pg.f.gras : pg.f.normal }); pg.droite(c[2], 420, y, { taille: 9, gras }); pg.droite(c[3], 480, y, { taille: 9, gras }); pg.droite(c[4], 545, y, { taille: 9, gras }); pg.y -= 15; };
  l(["Date", "Facture · objet", "HT", "TVA", "TTC"], true); pg.trait();
  liste.slice().sort((a, b) => String(a.date_emission).localeCompare(String(b.date_emission))).forEach(f =>
    l([new Date(f.date_emission).toLocaleDateString("fr-FR"), `${f.numero} · ${TYPES[f.type] || ""}`, eur(f.total_ht_c), eur(f.tva_c), eur(f.total_ttc_c)]));
  pg.trait(); l(["", "Total", eur(tot("total_ht_c")), eur(tot("tva_c")), eur(tot("total_ttc_c"))], true);
  pg.espace(8); pg.texte("Chaque facture du relevé est jointe en PDF Factur-X dans l'archive ZIP téléchargée avec ce relevé.", { taille: 8, couleur: [0.4, 0.5, 0.5] });
  return doc.save();
}

/* ------------------------------------------------------------------ Relevé de chiffre d'affaires du Cleaneur (prompt 4, lot 6, validé le 25/11)
   Mois par mois : missions facturées, prestations, pourboires, commission Cleaneroo, net. Utile pour un prêt ou un bail ;
   ce n'est pas un document officiel (attestation URSSAF, avis d'imposition). */
export async function releveCaPdf({ annee, mois, qui, siret }) {
  const titre = `Relevé de chiffre d'affaires ${annee}`;
  const { doc, page: pg } = await nouveauDoc(titre);
  enTete(pg, titre, `${qui}${siret ? ` · SIRET ${siret}` : ""} · édité le ${dateFr(new Date())}`);
  pg.trait(); pg.espace(4);
  const l = (c, gras = false) => { pg.place(15); const y = pg.y; pg.p.drawText(propre(c[0]), { x: 50, y, size: 9, font: gras ? pg.f.gras : pg.f.normal });
    pg.droite(c[1], 215, y, { taille: 9, gras }); pg.droite(c[2], 300, y, { taille: 9, gras }); pg.droite(c[3], 380, y, { taille: 9, gras }); pg.droite(c[4], 465, y, { taille: 9, gras }); pg.droite(c[5], 545, y, { taille: 9, gras }); pg.y -= 15; };
  l(["Mois", "Missions", "Prestations", "Pourboires", "Commission", "Net"], true); pg.trait();
  const t = { missions: 0, presta: 0, pourboires: 0, commission: 0 };
  mois.forEach(m => { Object.keys(t).forEach(k => { t[k] += m[k]; });
    l([m.nom, String(m.missions), eur(m.presta), eur(m.pourboires), eur(m.commission), eur(m.presta + m.pourboires - m.commission)]); });
  pg.trait(); l(["Total", String(t.missions), eur(t.presta), eur(t.pourboires), eur(t.commission), eur(t.presta + t.pourboires - t.commission)], true);
  pg.espace(10);
  pg.texte(`Chiffre d'affaires ${annee} (prestations et pourboires) : ${eur(t.presta + t.pourboires)}.`, { taille: 10 });
  pg.espace(6);
  pg.texte("Relevé établi à partir des factures émises sur la plateforme Cleaneroo au nom du Cleaneur. Il ne remplace pas les documents officiels (attestation URSSAF, avis d'imposition, déclarations de chiffre d'affaires).", { taille: 8, couleur: [0.4, 0.5, 0.5] });
  return doc.save();
}

/* ------------------------------------------------------------------ Relevé mensuel du propriétaire (24/11/2026) */
/** Relevé d'un propriétaire (conciergerie) : par logement, nuits occupées, ménages et leur coût, incidents à sa charge, total à refacturer.
 *  r : résultat de releveProprietaire (conciergerie.js), ou l'instantané partagé. Jamais de code d'accès.
 *  Mise en page aux couleurs de Cleaneroo : logo officiel (assets/img/logo-complet.png, non modifié, seulement mis à l'échelle),
 *  synthèse en tête, tableau par logement, pied de page numéroté sur chaque page. */
const ETATS_RELEVE = { VERIFICATION: "En vérification", PUBLIEE: "Recherche d'un Cleaneur", CONFIRMEE: "Confirmé", EN_ROUTE: "En cours", SUR_PLACE: "En cours",
  EN_COURS: "En cours", A_VALIDER: "À valider", TERMINEE: "Réalisé" };
export async function releveProprietairePdf(r, { nomMois, conciergerie = "", proprietaire = "" }) {
  const { PDFDocument, StandardFonts, rgb } = await charger();
  const doc = await PDFDocument.create();
  const titre = `Relevé mensuel · ${nomMois}`;
  doc.setTitle(propre(titre)); doc.setProducer("Cleaneroo"); doc.setCreator("cleaneroo.fr"); doc.setLanguage("fr-FR");
  const F = { n: await doc.embedFont(StandardFonts.Helvetica), g: await doc.embedFont(StandardFonts.HelveticaBold) };
  let logo = null;
  try { logo = await doc.embedPng(await (await fetch(new URL("../img/logo-complet.png", import.meta.url))).arrayBuffer()); } catch { /* sans logo : le nom suffit */ }
  // Couleurs de la charte (style.css) : texte, gris, séparateurs, vert principal, fond doux, dégradé de la marque (bleu → vert).
  const C = { texte: rgb(0.086, 0.204, 0.227), gris: rgb(0.337, 0.424, 0.435), trait: rgb(0.85, 0.9, 0.9), vert: rgb(0.118, 0.478, 0.369),
    doux: rgb(0.953, 0.969, 0.969), creux: rgb(0.89, 0.929, 0.929), bleu: rgb(0.016, 0.745, 0.898), vif: rgb(0.051, 0.784, 0.553), blanc: rgb(1, 1, 1) };
  const L = 595.28, H = 841.89, M = 44, D = L - M;
  let pg, y;
  const t = (txt, x, yy, { taille = 9, gras = false, couleur = C.texte, max = 0 } = {}) => {
    let s = propre(txt); const f = gras ? F.g : F.n;
    if (max) while (s.length > 1 && f.widthOfTextAtSize(s, taille) > max) s = s.slice(0, -2) + "…";
    pg.drawText(propre(s), { x, y: yy, size: taille, font: f, color: couleur }); return f.widthOfTextAtSize(propre(s), taille); };
  const td = (txt, xd, yy, o = {}) => { const f = o.gras ? F.g : F.n, s = propre(txt); pg.drawText(s, { x: xd - f.widthOfTextAtSize(s, o.taille || 9), y: yy, size: o.taille || 9, font: f, color: o.couleur || C.texte }); };
  const filet = (yy, x1 = M, x2 = D, c = C.trait, e = 0.6) => pg.drawLine({ start: { x: x1, y: yy }, end: { x: x2, y: yy }, thickness: e, color: c });
  const bandeMarque = (yy, h = 3) => { const n = 60, l = (D - M) / n;   // dégradé bleu → vert de la marque
    for (let k = 0; k < n; k++) { const a = k / (n - 1); pg.drawRectangle({ x: M + k * l, y: yy, width: l + 0.5, height: h,
      color: rgb(0.016 + (0.051 - 0.016) * a, 0.745 + (0.784 - 0.745) * a, 0.898 + (0.553 - 0.898) * a) }); } };
  const nouvellePage = (suite = false) => {
    pg = doc.addPage([L, H]); y = H - M;
    if (suite) { t(`Relevé mensuel · ${nomMois}${proprietaire ? ` · ${proprietaire}` : ""}`, M, y - 4, { taille: 9, gras: true, couleur: C.gris }); y -= 22; filet(y + 8); }
  };
  const place = h => { if (y - h < M + 30) nouvellePage(true); };

  // En-tête : logo officiel à gauche, titre et période à droite.
  nouvellePage();
  if (logo) { const hL = 84, wL = logo.width * hL / logo.height; pg.drawImage(logo, { x: M, y: y - hL, width: wL, height: hL }); }
  else t("Cleaneroo", M, y - 30, { taille: 22, gras: true, couleur: C.vert });
  td("RELEVÉ MENSUEL", D, y - 16, { taille: 9, gras: true, couleur: C.vert });
  td(propre(nomMois.charAt(0).toUpperCase() + nomMois.slice(1)), D, y - 40, { taille: 22, gras: true });
  td(`Édité le ${dateFr(new Date())}`, D, y - 56, { taille: 8.5, couleur: C.gris });
  y -= 100; bandeMarque(y); y -= 22;

  // Parties : conciergerie et propriétaire.
  const bloc = (x, lib, val) => { t(lib, x, y, { taille: 7.5, gras: true, couleur: C.gris }); t(val || "-", x, y - 14, { taille: 10.5, gras: true, max: 240 }); };
  bloc(M, "CONCIERGERIE", conciergerie); bloc(M + 262, "PROPRIÉTAIRE", proprietaire);
  y -= 40;

  // Synthèse : quatre chiffres, le total à refacturer mis en avant.
  const nbMenages = r.biens.reduce((n, b) => n + b.menages.length, 0);
  const pl = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;
  const tuiles = [["Logements", String(r.biens.length)], ["Nuits occupées", String(r.nuits)], [pl(nbMenages, "Ménage", "Ménages"), eur(r.menagesC)],
    ["Incidents", eur(r.incidentsC)], ["Total à refacturer", eur(r.totalC)]];
  const lt = (D - M - 4 * 7) / 5;
  tuiles.forEach(([lib, val], k) => { const x = M + k * (lt + 7), fort = k === 4;
    pg.drawRectangle({ x, y: y - 50, width: lt, height: 54, color: fort ? C.vert : C.doux, borderColor: fort ? C.vert : C.creux, borderWidth: 0.6 });
    t(lib.toUpperCase(), x + 9, y - 12, { taille: 6.5, gras: true, couleur: fort ? C.blanc : C.gris, max: lt - 16 });
    t(val, x + 9, y - 36, { taille: fort ? 13.5 : 12, gras: true, couleur: fort ? C.blanc : C.texte, max: lt - 16 }); });
  y -= 76;

  // Un tableau par logement.
  const cols = { date: M + 10, presta: M + 90, etat: M + 300, montant: D - 10 };
  for (const b of r.biens) {
    place(110);
    pg.drawRectangle({ x: M, y: y - 34, width: D - M, height: 38, color: C.doux });
    pg.drawRectangle({ x: M, y: y - 34, width: 3, height: 38, color: C.vif });
    t(b.nom, M + 12, y - 12, { taille: 12, gras: true, max: 300 });
    t(`${b.ville ? `${b.ville} · ` : ""}${pl(b.sejours, "séjour", "séjours")} · ${pl(b.nuits, "nuit occupée", "nuits occupées")}`, M + 12, y - 27, { taille: 8.5, couleur: C.gris, max: 300 });
    // Jauge d'occupation.
    const jx = D - 150, jl = 110;
    td(`${b.occupation} %`, D - 8, y - 20, { taille: 10, gras: true });
    t("Occupation", jx, y - 12, { taille: 7, gras: true, couleur: C.gris });
    pg.drawRectangle({ x: jx, y: y - 24, width: jl, height: 6, color: C.creux });
    if (b.occupation > 0) pg.drawRectangle({ x: jx, y: y - 24, width: Math.max(2, jl * Math.min(100, b.occupation) / 100), height: 6, color: C.vif });
    y -= 52;
    const entete = (lib, colEtat = "Statut") => { place(40); t(lib.toUpperCase(), cols.date, y, { taille: 7, gras: true, couleur: C.gris });
      if (colEtat) t(colEtat.toUpperCase(), cols.etat, y, { taille: 7, gras: true, couleur: C.gris }); td("MONTANT", cols.montant, y, { taille: 7, gras: true, couleur: C.gris });
      y -= 6; filet(y); y -= 13; };
    const rangee = (date, libelle, etat, montant, k) => { place(18);
      if (k % 2) pg.drawRectangle({ x: M, y: y - 5, width: D - M, height: 17, color: C.doux });
      t(date, cols.date, y, { taille: 9 }); t(libelle, cols.presta, y, { taille: 9, max: cols.etat - cols.presta - 12 });
      if (etat) t(etat, cols.etat, y, { taille: 8.5, couleur: C.gris, max: 120 }); td(montant, cols.montant, y, { taille: 9 }); y -= 17; };
    const jour = d => new Date(d + "T12:00:00").toLocaleDateString("fr-FR");
    entete("Ménages");
    if (b.menages.length) b.menages.forEach((m, k) => rangee(jour(m.date), m.prestation, ETATS_RELEVE[m.statut] || "", eur(m.coutC), k));
    else { t("Aucun ménage ce mois-ci.", cols.date, y, { taille: 9, couleur: C.gris }); y -= 17; }
    if (b.incidents.length) { y -= 6; entete("Incidents à la charge du propriétaire", ""); b.incidents.forEach((i, k) => rangee(jour(i.date), i.texte, "", eur(i.montantC), k)); }
    place(26); filet(y + 8, M, D, C.trait, 0.8);
    t("Total du logement", cols.date, y - 6, { taille: 9.5, gras: true }); td(eur(b.totalC), cols.montant, y - 6, { taille: 10, gras: true });
    y -= 34;
  }

  if (y - 24 < 42) nouvellePage(true);   // la note tient au-dessus du pied de page
  pg.drawText(propre("Coût des ménages au prix de chaque réservation, hors frais de service. Nuits lues dans les calendriers du logement et les séjours saisis par la conciergerie. Document établi par la conciergerie avec Cleaneroo ; il ne vaut pas facture."),
    { x: M, y, size: 7.5, font: F.n, color: C.gris, maxWidth: D - M, lineHeight: 10 });

  // Pied de page numéroté sur chaque page.
  const pages = doc.getPages();
  pages.forEach((p, k) => { const s = propre(`Cleaneroo · cleaneroo.fr · Relevé de ${nomMois}`), n = `Page ${k + 1} / ${pages.length}`;
    p.drawLine({ start: { x: M, y: 34 }, end: { x: D, y: 34 }, thickness: 0.5, color: C.trait });
    p.drawText(s, { x: M, y: 22, size: 7.5, font: F.n, color: C.gris });
    p.drawText(n, { x: D - F.n.widthOfTextAtSize(n, 7.5), y: 22, size: 7.5, font: F.n, color: C.gris }); });
  return doc.save();
}

/* ------------------------------------------------------------------ Dossier de dommages voyageurs (24/11/2026) */
/** Dossier d'un séjour : constats du Cleaneur à son arrivée (type, texte, heure du serveur, photo), à joindre à la demande
 *  auprès de la plateforme (Airbnb : 14 jours après le départ) ou de l'assurance. x : dossier de dossiersDommages, photos en url signées. */
export async function dommagesPdf(x) {
  const { PDFDocument, StandardFonts, rgb } = await charger();
  const doc = await PDFDocument.create();
  const titre = `Dossier de dommages · ${x.nomBien}`;
  doc.setTitle(propre(titre)); doc.setProducer("Cleaneroo"); doc.setCreator("cleaneroo.fr"); doc.setLanguage("fr-FR");
  const F = { n: await doc.embedFont(StandardFonts.Helvetica), g: await doc.embedFont(StandardFonts.HelveticaBold) };
  let logo = null;
  try { logo = await doc.embedPng(await (await fetch(new URL("../img/logo-complet.png", import.meta.url))).arrayBuffer()); } catch { /* sans logo */ }
  const C = { texte: rgb(0.086, 0.204, 0.227), gris: rgb(0.337, 0.424, 0.435), trait: rgb(0.85, 0.9, 0.9), vert: rgb(0.118, 0.478, 0.369),
    doux: rgb(0.953, 0.969, 0.969), alerte: rgb(0.706, 0.247, 0.29), alerteDoux: rgb(1, 0.957, 0.941) };
  const L = 595.28, H = 841.89, M = 44, D = L - M;
  let pg, y;
  const t = (txt, x0, yy, { taille = 9.5, gras = false, couleur = C.texte } = {}) => pg.drawText(propre(txt), { x: x0, y: yy, size: taille, font: gras ? F.g : F.n, color: couleur });
  const para = (txt, { taille = 9.5, couleur = C.texte, largeur = D - M } = {}) => { const mots = propre(txt).split(" "); let l = "";
    const ecrire = z => { place(taille * 1.5); t(z, M, y, { taille, couleur }); y -= taille * 1.45; };
    for (const m of mots) { const e = l ? `${l} ${m}` : m; if (F.n.widthOfTextAtSize(e, taille) > largeur && l) { ecrire(l); l = m; } else l = e; } if (l) ecrire(l); };
  const page = () => { pg = doc.addPage([L, H]); y = H - M; };
  const place = h => { if (y - h < M + 30) { page(); t(titre, M, y - 4, { taille: 9, gras: true, couleur: C.gris }); y -= 24; } };
  const quand = d => propre(new Date(d).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }));
  const jour = j => new Date(j + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

  page();
  if (logo) { const h = 70, w = logo.width * h / logo.height; pg.drawImage(logo, { x: M, y: y - h, width: w, height: h }); }
  const td = (txt, yy, o = {}) => { const f = o.gras ? F.g : F.n, s2 = propre(txt); pg.drawText(s2, { x: D - f.widthOfTextAtSize(s2, o.taille || 9), y: yy, size: o.taille || 9, font: f, color: o.couleur || C.texte }); };
  td("DOSSIER DE DOMMAGES", y - 14, { taille: 9, gras: true, couleur: C.alerte });
  td(x.nomBien, y - 36, { taille: 18, gras: true });
  td(`Édité le ${dateFr(new Date())}`, y - 52, { taille: 8.5, couleur: C.gris });
  y -= 88;
  // Délai mis en avant.
  pg.drawRectangle({ x: M, y: y - 34, width: D - M, height: 40, color: C.alerteDoux, borderColor: C.alerte, borderWidth: 0.8 });
  t(x.niveau === "depose" ? "Demande déposée" : `Demande à déposer avant le ${jour(x.limite)}`, M + 12, y - 12, { taille: 11.5, gras: true, couleur: C.alerte });
  t(`Délai de ${x.delaiJours || 14} jours après le départ des voyageurs (règle Airbnb)${x.plateforme && x.plateforme !== "Airbnb" ? ` · séjour ${x.plateforme} : vérifiez le délai de la plateforme` : ""}.`, M + 12, y - 27, { taille: 8.5, couleur: C.gris });
  y -= 56;
  // Fiche du séjour.
  const champ = (lib, val) => { place(16); t(lib, M, y, { taille: 8.5, gras: true, couleur: C.gris }); t(val || "-", M + 150, y, { taille: 9.5 }); y -= 16; };
  champ("Logement", x.nomBien); champ("Adresse", x.adresse);
  champ("Séjour", x.sejour ? `du ${jour(x.sejour.debut)} au ${jour(x.sejour.fin)}` : `départ du ${jour(x.jour)}`);
  champ("Plateforme", x.plateforme || "non précisée"); champ("Référence du ménage", x.reference);
  champ("Constats", `${x.signalements.length} ${x.signalements.length > 1 ? "constats" : "constat"} du Cleaneur à son arrivée, avant le début du ménage`);
  y -= 8;
  // Constats, avec leur photo.
  for (const [i, sg] of x.signalements.entries()) {
    place(60);
    pg.drawRectangle({ x: M, y: y - 6, width: D - M, height: 20, color: C.doux });
    t(`${i + 1}. ${sg.type}`, M + 8, y, { taille: 10.5, gras: true });
    const h2 = `Constaté le ${quand(sg.cree_le)} (heure du serveur)`; t(h2, D - 8 - F.n.widthOfTextAtSize(propre(h2), 8.5), y, { taille: 8.5, couleur: C.gris });
    y -= 22;
    if (sg.texte) para(sg.texte);
    if (sg.url) {
      try {
        const o = new Uint8Array(await (await fetch(sg.url)).arrayBuffer());
        const img = o[0] === 0x89 ? await doc.embedPng(o) : await doc.embedJpg(o);
        const lmax = D - M, hmax = 300, k = Math.min(lmax / img.width, hmax / img.height, 1), w = img.width * k, h = img.height * k;
        place(h + 10); pg.drawImage(img, { x: M, y: y - h, width: w, height: h }); y -= h + 8;
        t("Photo prise sur place par le Cleaneur, horodatée par le serveur Cleaneroo.", M, y, { taille: 7.5, couleur: C.gris }); y -= 14;
      } catch { para("Photo enregistrée (non jointe : connexion interrompue). Elle reste disponible dans votre espace.", { taille: 8, couleur: C.gris }); }
    }
    y -= 10;
  }
  place(40);
  para("Document établi par Cleaneroo à partir des informations enregistrées dans l'application au moment du constat (heure du serveur, photos prises sur place). Il ne préjuge pas de la responsabilité de quiconque.", { taille: 7.5, couleur: C.gris });
  const pages = doc.getPages();
  pages.forEach((p, k) => { const n = `Page ${k + 1} / ${pages.length}`;
    p.drawLine({ start: { x: M, y: 34 }, end: { x: D, y: 34 }, thickness: 0.5, color: C.trait });
    p.drawText(propre(`Cleaneroo · cleaneroo.fr · Dossier ${x.reference}`), { x: M, y: 22, size: 7.5, font: F.n, color: C.gris });
    p.drawText(n, { x: D - F.n.widthOfTextAtSize(n, 7.5), y: 22, size: 7.5, font: F.n, color: C.gris }); });
  return doc.save();
}

/* ------------------------------------------------------------------ Attestation fiscale (services à la personne) */
/** Attestation fiscale en PDF (art. D7233-4 du Code du travail), 22/11/2026 : une partie par prestataire (nom, adresse, SIRET,
 *  numéro et date de déclaration SAP), chaque intervention (date, durée, intervenant et son identifiant, somme payée), le total
 *  ouvrant droit au crédit d'impôt et la façon de le déclarer (case 7DB). Même contenu dans l'appli (Attestations.kt). */
export async function attestationPdf(a, { annee, mois = null, periode, nomPrestation = id => id, plafondC, pct }) {
  const titre = mois ? "Attestation fiscale mensuelle" : "Attestation fiscale annuelle";
  const { doc, page: pg } = await nouveauDoc(`${titre} ${periode}`);
  enTete(pg, titre, `Services à la personne · ${periode} · édité le ${dateFr(new Date())}`);
  const c = a?.client || {}, lignes = a?.lignes || [];
  pg.texte("Bénéficiaire", { gras: true, taille: 9 }); pg.texte(c.nom || ""); if (c.adresse) pg.texte(c.adresse); pg.espace(6);
  pg.texte("Sommes effectivement payées pour des prestations de services à la personne réalisées à votre domicile (article 199 sexdecies du Code général des impôts) :", { taille: 9.5 });
  const groupes = new Map();
  lignes.forEach(l => { const k = l.siret || l.cleaneur; if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push(l); });
  const jj = d => { const p = String(d || "").slice(0, 10).split("-"); return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : ""; };
  const duree = m => (m ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : "-");
  for (const liste of groupes.values()) {
    const l0 = liste[0]; pg.espace(6); pg.trait(); pg.espace(12);
    pg.texte(`Prestataire : ${l0.cleaneur}`, { gras: true });
    if (l0.adresse) pg.texte(l0.adresse, { taille: 9 });
    if (l0.siret) pg.texte(`SIRET ${l0.siret}`, { taille: 9 });
    pg.texte(l0.eligible ? `Déclaration « services à la personne » n° ${l0.sap_numero}${l0.sap_date ? ` du ${l0.sap_date}` : ""}`
      : "Prestataire non déclaré « services à la personne » : ces sommes n'ouvrent pas droit au crédit d'impôt.", { taille: 9 });
    pg.espace(2);
    const col = (cells, gras = false) => { pg.place(14); const y = pg.y, police = gras ? pg.f.gras : pg.f.normal, coul = lib.rgb(0.09, 0.2, 0.23);
      [[cells[0], 50], [cells[1], 110], [cells[2], 165], [cells[3], 360]].forEach(([v, xx]) => pg.p.drawText(propre(v).slice(0, xx === 165 ? 40 : 30), { x: xx, y, size: 9, font: police, color: coul }));
      pg.droite(cells[4], 545, y, { taille: 9, gras }); pg.y -= 14; };
    col(["Date", "Durée", "Intervenant (identifiant)", "Prestation", "Payé"], true);
    liste.forEach(l => col([jj(l.date_prestation || l.date), duree(l.duree_min), l.intervenant?.nom ? `${l.intervenant.nom} (${l.intervenant.code || ""})` : "",
      nomPrestation(l.rubrique_id), eur(l.montant_c)]));
    pg.texte(`Total payé à ce prestataire : ${eur(liste.reduce((s, l) => s + (l.montant_c || 0), 0))}`, { taille: 9 });
  }
  if (!lignes.length) pg.texte("Aucune prestation ouvrant droit sur cette période.");
  pg.espace(8); pg.trait(); pg.espace(14);
  pg.texte(`Total ouvrant droit au crédit d'impôt : ${eur(a?.total_eligible_c || 0)}`, { gras: true, taille: 12 });
  if (!mois) {
    const credit = Math.round(Math.min(a?.total_eligible_c || 0, plafondC) * pct / 100);
    pg.texte(`Crédit d'impôt estimé : ${eur(credit)} (${pct} %, selon votre situation et dans la limite des plafonds)`, { gras: true });
    pg.espace(4);
    pg.texte("Comment déclarer : reportez le total ouvrant droit au crédit d'impôt dans votre déclaration de revenus de l'année suivante, case 7DB (« Emploi d'un salarié à domicile ou services à la personne »). Déclaration en ligne : rien à envoyer, conservez cette attestation et vos factures ; elles vous seront demandées en cas de contrôle. Déclaration papier : joignez cette attestation.", { taille: 9 });
  } else pg.texte("Attestation mensuelle : à conserver. Pour votre déclaration de revenus, utilisez l'attestation annuelle (case 7DB).", { taille: 9 });
  pg.espace(6);
  pg.texte("Attestation établie par Cleaneroo au nom et pour le compte des prestataires, dans le cadre de leur mandat de facturation. Sommes réglées en ligne par carte bancaire, aucun paiement en espèces.", { taille: 8, couleur: [0.4, 0.5, 0.5] });
  return doc.save();
}

/** Export comptable (CSV, séparateur « ; », compatible Excel) : une ligne par facture. */
export function csvComptable(liste) {
  const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`, n = c => ((c || 0) / 100).toFixed(2).replace(".", ",");
  return "﻿" + [["Date", "Numéro", "Type", "Prestation", "Émetteur", "SIRET émetteur", "Client", "HT", "TVA", "TTC"].join(";"),
    ...liste.map(f => [new Date(f.date_emission).toLocaleDateString("fr-FR"), f.numero, TYPES[f.type] || f.type, f.reference, f.emetteur?.nom, f.emetteur?.siret,
      f.destinataire?.societe || f.destinataire?.nom, n(f.total_ht_c), n(f.tva_c), n(f.total_ttc_c)].map(q).join(";"))].join("\r\n");
}

/** Archive ZIP : toutes les factures PDF (Factur-X), le relevé et l'export comptable. */
export async function archiveZip(liste, { titre, qui }) {
  const { zipSync } = await import(FFLATE);
  const fichiers = {};
  for (const f of liste) fichiers[`factures/${String(f.numero).replace(/[^\w.-]/g, "_")}.pdf`] = await facturePdf(f);
  fichiers["releve.pdf"] = await relevePdf(liste, { titre, qui });
  fichiers["export-comptable.csv"] = new TextEncoder().encode(csvComptable(liste));
  return zipSync(fichiers, { level: 6 });
}

/** Archive ZIP à partir de fichiers déjà prêts : { "dossier/nom": octets }. */
export async function zipFichiers(fichiers) { const { zipSync } = await import(FFLATE); return zipSync(fichiers, { level: 6 }); }

/* ------------------------------------------------------------------ Carnet du logement : bilan annuel (02/01/2027, carnet.js) */
/** b : résultat de bilanCarnet. Logo officiel non modifié. Aucune mention de ce qui est déductible. */
export async function carnetPdf(b, { nom, societe = "", categories = {}, exemple = false }) {
  const { doc, page: pg } = await nouveauDoc(`Carnet du logement ${b.annee} · ${nom}`);
  const vert = [0.118, 0.478, 0.369], gris = [0.337, 0.424, 0.435], orange = [0.7, 0.25, 0.1], jour = d => new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("fr-FR");
  try { const logo = await doc.embedPng(await (await fetch(new URL("../img/logo-complet.png", import.meta.url))).arrayBuffer()), h = 78; pg.p.drawImage(logo, { x: 50, y: 733, width: logo.width * h / logo.height, height: h }); } catch { pg.p.drawText("Cleaneroo", { x: 50, y: 770, size: 20, font: pg.f.gras }); }
  pg.droite("CARNET DU LOGEMENT", 545, 790, { taille: 9, gras: true }); pg.droite(`Bilan ${b.annee}`, 545, 763, { taille: 22, gras: true }); pg.droite(`Édité le ${dateFr(new Date())}`, 545, 746, { taille: 9 });
  pg.y = 704; pg.trait(722);
  if (exemple) { pg.texte("EXEMPLE FICTIF : logement, dates et montants inventés", { taille: 10, gras: true, couleur: orange }); pg.espace(10); }
  pg.texte(nom, { taille: 18, gras: true });
  const adresse = [b.bien.rue, [b.bien.codePostal, b.bien.ville].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  if (adresse || societe) pg.texte([adresse, societe].filter(Boolean).join(" · "), { taille: 9.5, couleur: gris });
  pg.espace(12);
  const chiffres = [[String(b.menages.length), "ménages terminés"], [String(b.incidents.length), "incidents notés"], [eur(b.totalC), "dépenses de l'année"], [String(b.manquants.length), "justificatifs manquants"]];
  chiffres.forEach(([v, l], i) => { pg.p.drawText(propre(v), { x: 50 + i * 125, y: pg.y - 8, size: 17, font: pg.f.gras, color: lib.rgb(...vert) }); pg.p.drawText(propre(l), { x: 50 + i * 125, y: pg.y - 23, size: 8.5, font: pg.f.normal, color: lib.rgb(...gris) }); });
  pg.y -= 52;
  const titre = t => { pg.place(60); pg.espace(8); pg.texte(t, { taille: 13, gras: true, couleur: vert }); pg.espace(2); };
  // Une ligne : libellé à gauche (retour à la ligne si besoin), montant ou état à droite, sur la même page.
  const rangee = (texte, droite, { gras = false } = {}) => { pg.place(36); const y = pg.y; if (droite) pg.droite(droite, 545, y, { gras }); pg.texte(texte, { gras, largeur: 380 }); pg.trait(pg.y + 8); pg.espace(4); };
  titre("Dépenses par catégorie");
  b.parCategorie.forEach(c => rangee(`${categories[c.categorie] || c.categorie} (${c.pieces} ${c.pieces > 1 ? "pièces" : "pièce"})`, eur(c.montantC)));
  rangee("Total", eur(b.totalC), { gras: true });
  if (b.depenses.length) { titre("Détail des dépenses"); b.depenses.slice().reverse().forEach(d => rangee(`${jour(d.jour)} · ${d.libelle}${d.auto ? ` · facture ${d.numero}` : d.piece ? "" : " · JUSTIFICATIF MANQUANT"}`, eur(d.montantC))); }
  titre("Incidents");
  if (b.incidents.length) b.incidents.forEach(i => rangee(`${jour(i.date)} · ${i.texte}${i.montantC ? ` · coût noté ${eur(i.montantC)}` : ""}`, i.statut === "RESOLU" ? "Résolu" : "À régler")); else pg.texte("Aucun incident noté cette année.");
  titre("Entretien à prévoir");
  if (b.aPrevoir.length) b.aPrevoir.forEach(e => rangee(e.libelle, jour(e.jour))); else pg.texte("Aucun entretien prévu.");
  pg.place(50); pg.espace(12);
  pg.texte("Montants TTC. Le coût noté sur un incident n'est pas ajouté au total. Cleaneroo classe les pièces et ne donne pas de conseil fiscal : le caractère déductible d'une dépense est à valider par un expert-comptable. Ce document ne vaut pas facture.", { taille: 8, couleur: gris });
  const pages = doc.getPages(); pages.forEach((p, k) => p.drawText(propre(`Cleaneroo · cleaneroo.fr · Page ${k + 1} / ${pages.length}`), { x: 50, y: 26, size: 8, font: pg.f.normal, color: lib.rgb(...gris) }));
  return doc.save();
}

/* ------------------------------------------------------------------ Dossier pour l'assurance (dommage) */
export async function dossierAssurancePdf({ litige, demande, client, cleaneur, photos = [] }) {
  const { doc, page: pg } = await nouveauDoc(`Dossier de déclaration ${demande?.reference || ""}`);
  enTete(pg, "Dossier de déclaration de dommage", `Prestation ${demande?.reference || ""} · préparé par Cleaneroo le ${dateFr(new Date())}`);
  const section = t => { pg.espace(6); pg.texte(t, { taille: 11, gras: true, couleur: [0.05, 0.55, 0.5] }); };
  section("1. Les parties");
  pg.texte(`Client : ${[client?.prenom, client?.nom].filter(Boolean).join(" ")}${client?.email ? ` · ${client.email}` : ""}${client?.telephone ? ` · ${client.telephone}` : ""}`);
  pg.texte(`Cleaneur (prestataire indépendant) : ${[cleaneur?.prenom, cleaneur?.nom].filter(Boolean).join(" ")}${cleaneur?.siret ? ` · SIRET ${cleaneur.siret}` : ""}`);
  if (cleaneur?.assureur || cleaneur?.police_rc) pg.texte(`Assurance RC Pro : ${cleaneur.assureur || ""}${cleaneur.police_rc ? ` · contrat ${cleaneur.police_rc}` : ""}`);
  section("2. La prestation");
  pg.texte(`${demande?.rubrique || ""} · ${demande?.adresse || ""}`);
  if (demande?.creneau) pg.texte(`Date prévue : ${propre(new Date(demande.creneau).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" }))}`);
  (demande?.etapes || []).forEach(e => pg.texte(`• ${e}`, { taille: 9 }));
  section("3. Le dommage déclaré");
  pg.texte(`Déclaré le ${dateFr(litige?.cree_le || new Date())}${litige?.montant_c ? ` · montant estimé : ${eur(litige.montant_c)}` : ""}`);
  pg.texte(litige?.description || "(sans description)");
  section("4. Preuves enregistrées pendant la mission");
  pg.texte(`${photos.length} photo(s) horodatée(s), jointes ci-après.`, { taille: 9 });
  for (const ph of photos) {
    try {
      const octets = new Uint8Array(await (await fetch(ph.url)).arrayBuffer());
      const img = /png/i.test(ph.type || ph.url) ? await doc.embedPng(octets) : await doc.embedJpg(octets);
      const l = Math.min(240, img.width), h = img.height * l / img.width;
      pg.place(h + 24); pg.texte(ph.legende || "", { taille: 8.5, gras: true });
      pg.p.drawImage(img, { x: 50, y: pg.y - h + 8, width: l, height: h }); pg.y -= h + 6;
    } catch { pg.texte(`(photo non disponible : ${ph.legende || ""})`, { taille: 8 }); }
  }
  section("5. À savoir");
  pg.texte("Cleaneroo est une plateforme de mise en relation : elle n'est pas assureur et ne verse pas d'indemnité. Ce dossier réunit les éléments enregistrés par l'application pour faciliter la déclaration auprès de l'assurance responsabilité civile professionnelle du Cleaneur ou de l'assurance habitation du client.", { taille: 8.5 });
  return doc.save();
}

/* ------------------------------------------------------------------ Remettre un fichier à l'utilisateur */
/** Téléchargement ; sur téléphone, propose le partage (e-mail, messagerie, Drive…) quand c'est possible. */
export async function remettre(octets, nom, type, { partager = false } = {}) {
  const fichier = new File([octets], nom, { type });
  if (partager && navigator.canShare?.({ files: [fichier] })) {
    try { await navigator.share({ files: [fichier], title: nom }); return "partage"; } catch (e) { if (e?.name === "AbortError") return "annule"; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(fichier); a.download = nom; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return "telecharge";
}

/* ------------------------------------------------------------------ Devis (secrétariat, 27/12/2026) */
export async function devisPdf(dv, emetteur = {}) {
  const { doc, page: pg } = await nouveauDoc(`Devis ${dv.numero}`);
  const c = dv.client || {};
  enTete(pg, `Devis ${dv.numero}`, `Établi le ${dateFr(dv.date_devis)}${dv.validite ? ` · valable jusqu'au ${dateFr(dv.validite)}` : ""}`);
  pg.texte([emetteur.nom, emetteur.siret && `SIRET ${emetteur.siret}`, emetteur.adresse, emetteur.tva_intracom && `TVA ${emetteur.tva_intracom}`].filter(Boolean).join("\n") || "Cleaneroo", { taille: 9.5 });
  pg.espace(6);
  pg.texte(`Client : ${[c.societe || c.nom, c.societe && c.nom, c.siret && `SIRET ${c.siret}`, c.adresse].filter(Boolean).join(", ")}`, { taille: 9.5, gras: true });
  pg.espace(8); pg.trait(); pg.espace(4);
  for (const l of dv.lignes || []) { pg.texte(`${l.libelle} — ${l.quantite || 1} x ${eur(l.prix_ht_c)} HT (TVA ${l.tva_pct || 0} %)`, { taille: 9.5 }); }
  pg.trait(); pg.espace(6);
  [["Total HT", dv.total_ht_c], ["TVA", dv.tva_c], ["Total TTC", dv.total_ttc_c]].forEach(([t, v], i) => { pg.place(16); pg.droite(t, 450, pg.y, { gras: i === 2 }); pg.droite(eur(v), 545, pg.y, { gras: i === 2 }); pg.y -= 15; });
  if (dv.note) { pg.espace(6); pg.texte(dv.note, { taille: 9 }); }
  pg.espace(14);
  pg.texte("Bon pour accord (date, nom et signature du client) :", { taille: 9.5 });
  pg.espace(40);
  return doc.save();
}

/* ------------------------------------------------------------------ Courrier type (secrétariat, 27/12/2026) */
export async function courrierPdf({ titre, expediteur = [], destinataire = [], lieuDate = "", objet = "", corps = "", signature = "" }) {
  const { doc, page: pg } = await nouveauDoc(titre || objet || "Courrier");
  enTete(pg, "", "");
  pg.y = 790;
  pg.texte(expediteur.filter(Boolean).join("\n"), { taille: 9.5 });
  pg.espace(10);
  pg.texte(destinataire.filter(Boolean).join("\n"), { taille: 10, x: 330, largeur: 215 });
  pg.espace(14);
  if (lieuDate) pg.texte(lieuDate, { taille: 10, x: 330, largeur: 215 });
  pg.espace(10);
  if (objet) pg.texte(`Objet : ${objet}`, { taille: 10, gras: true });
  pg.espace(10);
  pg.texte(corps, { taille: 10.5, interligne: 1.45 });
  pg.espace(24);
  pg.texte(signature, { taille: 10, x: 330, largeur: 215 });
  return doc.save();
}
