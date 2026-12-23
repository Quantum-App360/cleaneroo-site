// Modifier une demande publiée et bon d'intervention (12 novembre 2026, repris de l'appli iPhone de Vincent).
// - Modifier (VERIFICATION ou PUBLIEE, aucun Cleaneur confirmé) : nouvelle date/heure et remarque ; la demande repasse en
//   vérification Cleaneroo, les propositions en attente sont retirées et leurs Cleaneurs prévenus (modifier_demande).
// - Bon d'intervention : document imprimable / PDF (client et Cleaneur), sans codes d'accès (bon_intervention).
// Même chose dans l'appli (DemandeActions.kt). Base : outils/base-modifier-bon.sql.
import { icone } from "./icones.js";
import { supabase } from "./donnees.js";
import { rubrique } from "./catalogue.js";
import { euros, dateLongue, heure, duree } from "./regles.js";
import { tr, traduire, langue, LOCALE } from "./langue.js";
import { libelleStatut } from "./app.js";
import { esc } from "./commun.js";

const hd = d => heure(d.getHours(), d.getMinutes());
const local = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };

/** Formulaire « Modifier ma demande » (page de suivi). */
export function blocModifier(boite, d, ref, jeton, apres) {
  if (!boite || !["VERIFICATION", "PUBLIEE"].includes(d.statut)) return;
  boite.innerHTML = `<details class="carte" style="margin:12px 0"><summary><b>${tr("Modifier ma demande")}</b></summary>
    <p class="petit">${tr("La demande sera vérifiée à nouveau par Cleaneroo ; les propositions en attente sont retirées et les Cleaneurs concernés prévenus.")}</p>
    <form novalidate><label class="champ">${tr("Date et heure")}<input name="creneau" type="datetime-local" value="${d.creneau ? local(d.creneau) : ""}"></label>
    <label class="champ">${tr("Remarque pour le Cleaneur (facultatif)")}<textarea name="remarque" maxlength="1000" rows="3"></textarea></label>
    <p class="erreur"></p><button class="bouton" type="submit">${tr("Enregistrer les modifications")}</button></form></details>`;
  traduire(boite);
  const f = boite.querySelector("form");
  f.onsubmit = async e => {
    e.preventDefault();
    const err = f.querySelector(".erreur");
    if (!f.creneau.value) { err.textContent = tr("Choisissez une date et une heure."); return; }
    const { data, error } = await supabase.rpc("modifier_demande", { p_reference: ref, p_jeton: jeton, p_creneau: new Date(f.creneau.value).toISOString(), p_remarque: f.remarque.value.trim() });
    const r = error ? "erreur" : data;
    if (r === "ok") return apres();
    err.textContent = tr({ creneau: "Choisissez un créneau au moins 3 heures à l'avance.", statut: "Un Cleaneur est déjà confirmé : contactez le support pour modifier." }[r]
      || "Le service est momentanément indisponible. Réessayez dans quelques minutes.");
  };
}

/** Pass Entretien (26/11/2026) : report gratuit, une fois par an, d'un passage véhicule déjà confirmé (au moins 48 h avant,
 *  14 jours au plus, hors dimanche). Affiché seulement si le compte y a droit (palier atteint, report pas encore utilisé). */
export async function blocReportPass(boite, d, ref, apres) {
  if (!boite || d.rubrique_id !== "car" || d.statut !== "CONFIRMEE" || !d.creneau) return;
  if (new Date(d.creneau) - Date.now() < 48 * 3600e3) return;
  const { data: p } = await supabase.rpc("mon_pass_entretien", { p_creneau: d.creneau, p_rue: d.rue || "", p_cp: d.code_postal || "",
    p_freq: d.details?.frequenceVehicule || "unique" }).then(r => r, () => ({ data: null }));
  if (!p || (p.n || 0) + (p.bonus || 0) < 2 || !p.report_dispo) return;
  boite.innerHTML = `<details class="carte" style="margin:12px 0"><summary><b>${icone("repeter")} ${tr("Reporter ce passage gratuitement")}</b></summary>
    <p class="petit">${tr("Avantage du Pass Entretien : un report gratuit par an, jusqu'à 48 h avant le passage, à 14 jours au plus de la date prévue (hors dimanche). Votre Cleaneur est prévenu et reste prioritaire 24 h pour la nouvelle date.")}</p>
    <form novalidate><label class="champ">${tr("Nouvelle date et heure")}<input name="creneau" type="datetime-local" value="${local(d.creneau)}"></label>
    <p class="erreur"></p><button class="bouton" type="submit">${tr("Reporter le passage")}</button></form></details>`;
  traduire(boite);
  const f = boite.querySelector("form");
  f.onsubmit = async e => {
    e.preventDefault();
    const err = f.querySelector(".erreur");
    if (!f.creneau.value) { err.textContent = tr("Choisissez une date et une heure."); return; }
    const { data, error } = await supabase.rpc("reporter_passage_pass", { p_reference: ref, p_creneau: new Date(f.creneau.value).toISOString() });
    const r = error ? "erreur" : data;
    if (r === "ok") return apres();
    err.textContent = tr({
      creneau: "Choisissez une date au moins 48 h à l'avance et à 14 jours au plus de la date prévue.",
      dimanche: "Le report gratuit n'est pas possible un dimanche.",
      ordre: "Cette date dépasse un autre de vos passages : choisissez une date plus proche.",
      trop_tard: "Le passage a lieu dans moins de 48 h : le report gratuit n'est plus possible.",
      deja_utilise: "Vous avez déjà utilisé votre report gratuit cette année.",
      palier: "Le report gratuit s'ouvre dès votre 3e passage.",
    }[r] || "Le service est momentanément indisponible. Réessayez dans quelques minutes.");
  };
}

/** Ouvre le bon d'intervention dans une fenêtre imprimable (Enregistrer en PDF). */
export async function ouvrirBon(ref, jeton = null) {
  const fen = window.open("", "_blank");
  const { data: b } = await supabase.rpc("bon_intervention", { p_reference: ref, p_jeton: jeton });
  if (!fen) return;
  if (!b) { fen.document.body.textContent = tr("Bon d'intervention indisponible."); return; }
  const e = b.etapes || {}, h = k => e[k] ? hd(new Date(e[k])) : "—";
  const ligne = (a, v) => `<tr><th>${esc(tr(a))}</th><td>${v}</td></tr>`;
  fen.document.write(`<!doctype html><html lang="${langue}"><head><meta charset="utf-8"><title>${esc(tr("Bon d'intervention"))} ${esc(b.reference)}</title>
    <style>body{font-family:"Plus Jakarta Sans",Arial,sans-serif;color:#10302f;max-width:720px;margin:32px auto;padding:0 16px}
    h1{color:#0f8f86;font-size:22px;margin:0}table{width:100%;border-collapse:collapse;margin:16px 0}th,td{text-align:left;padding:8px;border-bottom:1px solid #dfe9e8;vertical-align:top}
    th{width:40%;color:#4c6664;font-weight:600}.pied{font-size:12px;color:#4c6664;margin-top:24px}.sig{display:flex;gap:16px;margin-top:24px}.sig div{flex:1;border:1px solid #dfe9e8;border-radius:10px;height:90px;padding:8px;font-size:12px;color:#4c6664}
    @media print{button{display:none}}</style></head><body>
    <p style="margin:0 0 4px;font-weight:800;color:#0f8f86">Cleaneroo</p><h1>${esc(tr("Bon d'intervention"))}</h1><p>${esc(b.reference)}</p>
    <table>${ligne("Prestation", esc(tr(rubrique(b.rubrique_id)?.nom || b.rubrique_id)))}
    ${ligne("Client", esc(b.client))}${ligne("Adresse", `${esc(b.rue)}, ${esc(b.code_postal)} ${esc(b.ville)}`)}
    ${ligne("Date prévue", b.creneau ? `${esc(dateLongue(new Date(b.creneau)))} · ${hd(new Date(b.creneau))}` : "—")}
    ${ligne("Durée estimée", esc(duree(b.duree_min)))}${ligne("Cleaneur", esc(b.cleaneur || "—") + (b.siret_cleaneur ? ` · SIRET ${esc(b.siret_cleaneur)}` : ""))}
    ${ligne("Arrivée", h("sur_place"))}${ligne("Début", h("debut"))}${ligne("Fin", h("fin"))}
    ${b.taches?.length ? ligne("Tâches", esc(b.taches.join(", "))) : ""}${b.remarque ? ligne("Remarque", esc(b.remarque)) : ""}
    ${ligne("Montant", euros(b.estimation_c))}${b.credit_impot_c ? ligne("Crédit d'impôt estimé", euros(b.credit_impot_c)) : ""}
    ${ligne("Statut", esc(tr(libelleStatut(b.statut))))}</table>
    <div class="sig"><div>${esc(tr("Signature du client"))}</div><div>${esc(tr("Signature du Cleaneur"))}</div></div>
    <p class="pied">${esc(tr("Document généré par Cleaneroo — interventions de ménage digitalisées."))} cleaneroo.fr</p>
    <button data-imprimer>${esc(tr("Imprimer ou enregistrer en PDF"))}</button></body></html>`);
  fen.document.close();
  fen.document.querySelector("[data-imprimer]")?.addEventListener("click", () => fen.print());
}

/** Bouton « Bon d'intervention (PDF) ». */
export const boutonBon = (ref, jeton = "") => `<button type="button" class="bouton secondaire" data-bon="${esc(ref)}" data-bon-jeton="${esc(jeton)}">${icone("document")} ${tr("Bon d'intervention (PDF)")}</button>`;
export function brancherBons(boite) {
  boite?.querySelectorAll("[data-bon]").forEach(b => b.onclick = () => ouvrirBon(b.dataset.bon, b.dataset.bonJeton || null));
}

/* ------------------------------------------------------------------ Constat d'arrivée (12 novembre 2026)
   Problèmes signalés par le Cleaneur à son arrivée : document horodaté avec photos, pour l'assurance du client
   (ou une réclamation Airbnb / Booking d'une conciergerie). Base : constat_arrivee. Même document dans l'appli (Constat.kt). */
const TYPES_SIGNAL = { degat: "Dégât", salete: "Saleté exceptionnelle", casse: "Objet cassé", autre: "Autre" };
export async function blocConstat(boite, ref, jeton) {
  if (!boite) return;
  const { data: c } = await supabase.rpc("constat_arrivee", { p_reference: ref, p_jeton: jeton || null });
  if (!c?.signalements?.length || !boite.isConnected) return;
  boite.innerHTML = `<div class="carte" style="margin:12px 0;border:1.5px solid var(--alerte)"><b>${icone("alerte")} ${tr("Problème signalé à l'arrivée")}</b>
    <p class="petit" style="margin:4px 0 10px">${tr("Constat horodaté avec photos, à joindre à une déclaration d'assurance ou à une réclamation auprès de la plateforme de location.")}</p>
    <button type="button" class="bouton secondaire" data-constat>${icone("document")} ${tr("Constat d'arrivée (PDF)")}</button></div>`;
  traduire(boite);
  boite.querySelector("[data-constat]").onclick = () => ouvrirConstat(c);
}
async function ouvrirConstat(c) {
  const w = window.open("", "_blank");
  if (!w) return;
  const { lienPhotoControle } = await import("./donnees.js");
  const liens = await Promise.all(c.signalements.map(s => s.photo ? lienPhotoControle(s.photo).catch(() => "") : ""));
  const quand = d => d ? `${new Date(d).toLocaleDateString(LOCALE)} ${tr("à")} ${new Date(d).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" })}` : "—";
  w.document.write(`<!doctype html><html lang="${langue}"><head><meta charset="utf-8"><title>${esc(tr("Constat d'arrivée"))} ${esc(c.reference)}</title><style>
    body{font:14px/1.5 "Plus Jakarta Sans",Arial,sans-serif;color:#16343A;max-width:780px;margin:28px auto;padding:0 16px}h1{color:#146B63;font-size:21px;margin:0}
    table{width:100%;border-collapse:collapse;margin:12px 0}th,td{text-align:left;padding:7px 8px;border-bottom:1px solid #e3eded;vertical-align:top}th{width:34%;color:#425E62}
    .sig{border:1px solid #e3c9a8;background:#fffaf2;border-radius:12px;padding:12px 14px;margin:12px 0}.sig img{max-width:100%;border-radius:10px;margin-top:8px}
    .petit{font-size:12.5px;color:#425E62}@media print{button{display:none}.sig{break-inside:avoid}}</style></head><body>
    <p style="font-weight:800;color:#146B63;margin:0 0 4px">Cleaneroo</p><h1>${esc(tr("Constat d'arrivée"))}</h1><p class="petit">${esc(c.reference)}</p>
    <table><tr><th>${esc(tr("Prestation"))}</th><td>${esc(tr(rubrique(c.rubrique_id)?.nom || ""))}</td></tr>
      <tr><th>${esc(tr("Adresse"))}</th><td>${esc(c.adresse)}</td></tr><tr><th>${esc(tr("Client"))}</th><td>${esc(c.client)}</td></tr>
      <tr><th>${esc(tr("Cleaneur"))}</th><td>${esc(c.cleaneur)}${c.siret ? ` · SIRET ${esc(c.siret)}` : ""}</td></tr>
      <tr><th>${esc(tr("Arrivée enregistrée"))}</th><td>${esc(quand(c.arrivee))}</td></tr></table>
    <p>${esc(tr("Constats faits par le Cleaneur à son arrivée, avant le début de l'intervention :"))}</p>
    ${c.signalements.map((s, i) => `<div class="sig"><b>${i + 1}. ${esc(tr(TYPES_SIGNAL[s.type] || s.type))}</b> · <span class="petit">${esc(quand(s.le))}</span>
      ${s.texte ? `<p style="margin:6px 0 0">${esc(s.texte)}</p>` : ""}${liens[i] ? `<img src="${esc(liens[i])}" alt="">` : ""}</div>`).join("")}
    <p class="petit">${esc(tr("Document établi par Cleaneroo à partir des informations enregistrées dans l'application au moment du constat (heure du serveur, photos prises sur place). Il ne préjuge pas de la responsabilité de quiconque."))}</p>
    <button data-imprimer>${esc(tr("Imprimer ou enregistrer en PDF"))}</button></body></html>`);
  w.document.close();
  w.document.querySelector("[data-imprimer]")?.addEventListener("click", () => w.print());
}
