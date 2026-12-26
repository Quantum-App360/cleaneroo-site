// Dossier Cleaner, une étape à la fois (26/12/2026, validé par Michael) : la plupart des inscrits s'arrêtaient devant la liste complète des pièces.
// Le guide montre ce qui est fait et la seule chose à faire ensuite, avec où l'obtenir. Les pièces exigées et les contrôles ne changent pas.
import { tr } from "./langue.js";
import { esc } from "./commun.js";
import { icone } from "./icones.js";
import { ficheTerritoire } from "./territoires.js";
import { AIDE_REGULARITE } from "./donnees.js";

/** Étapes : [clé, titre, aide, lien officiel ou null, libellé du lien]. Les pièces portent le type de DOCUMENTS_CLEANEUR. */
export const ETAPES_DOSSIER = [
  ["prestations", "Choisissez vos prestations", "Cochez ce que vous savez faire dans « Mon profil ». Une minute suffit.", null, ""],
  ["numero", "Ajoutez votre numéro SIRET", "Ses 14 chiffres sont sur votre certificat d'inscription INSEE. Pas encore de SIRET ? Notre guide vous aide à le créer gratuitement.", "#/creer-micro-entreprise", "Guide micro-entreprise"],
  ["identite", "Votre pièce d'identité", "Photographiez le recto et le verso, bien à plat et lisibles en entier.", null, ""],
  ["siret", "Votre justificatif SIRET", "Téléchargez gratuitement votre avis de situation sur le site de l'INSEE, puis ajoutez-le ici.", "https://avis-situation-sirene.insee.fr/", "Ouvrir le site de l'INSEE"],
  ["urssaf", "Votre attestation de vigilance URSSAF", "Elle se demande gratuitement depuis votre espace auto-entrepreneur, ou votre espace URSSAF.", "https://www.autoentrepreneur.urssaf.fr/", "Ouvrir le site de l'URSSAF"],
  ["rc_pro", "Votre attestation RC Pro", "Demandez-la à votre assureur. Pas encore assuré ? Envoyez les autres pièces et revenez ici plus tard : elle est nécessaire avant toute mission.", null, ""],
  ["photo_identite", "Votre photo", "Visage de face, prise maintenant avec l'appareil photo.", null, ""],
];
/** État de chaque étape pour un profil et ses pièces. */
export function etatDossier(p, docs = []) {
  const depose = t => docs.some(d => d.type === t && d.statut !== "REFUSE");
  const f = ficheTerritoire(p.code_postal);   // outre-mer (26/12/2026) : attestation de la caisse du territoire, jamais « espace URSSAF »
  return ETAPES_DOSSIER.map(([cle, ...r]) => cle === "urssaf" && f.outreMer ? [cle, "Votre attestation de régularité sociale", AIDE_REGULARITE, null, "", f.caisse] : [cle, ...r])
    .map(([cle, ...r]) => ({ cle, titre: r[0], aide: r[1], lien: r[2], libelle: r[3], caisse: r[4] || "",
    fait: cle === "prestations" ? (p.prestations || []).length > 0 : cle === "numero" ? String(p.siret || "").replace(/\D/g, "").length === 14 : depose(cle) }));
}
const passees = new Set();
/** Première étape à faire (celles que l'on a passées reviennent à la fin). */
export const prochaine = etapes => etapes.find(e => !e.fait && !passees.has(e.cle)) || (passees.clear(), etapes.find(e => !e.fait)) || null;

export function guideDossier(p, docs) {
  const etapes = etatDossier(p, docs), n = etapes.filter(e => e.fait).length, e = prochaine(etapes);
  if (!e) return "";
  const piece = !["prestations", "numero"].includes(e.cle);
  return `<div class="dg" data-guide-dossier><style>.dg{margin:0 0 14px;padding:16px;border-radius:16px;border:1px solid color-mix(in srgb,var(--primaire) 45%,transparent);background:color-mix(in srgb,var(--primaire) 9%,transparent)}
    .dg-barre{display:grid;grid-template-columns:repeat(${etapes.length},1fr);gap:4px;margin:8px 0 14px}.dg-barre i{height:8px;border-radius:4px;background:color-mix(in srgb,var(--texte) 16%,transparent)}.dg-barre i.fait{background:var(--succes)}.dg-barre i.ici{background:var(--primaire)}.dg h3{margin:0 0 6px;font-size:20px}.dg p{margin:0 0 10px}</style>
    <span class="petit"><b>${n} / ${etapes.length}</b> ${tr("étapes terminées")}</span>
    <div class="dg-barre" aria-hidden="true">${etapes.map(x => `<i class="${x.fait ? "fait" : x === e ? "ici" : ""}"></i>`).join("")}</div>
    <span class="petit">${tr("À faire maintenant")}</span><h3>${tr(e.titre)}</h3><p>${tr(e.aide)}${e.caisse ? ` ${esc(e.caisse)}.` : ""}</p>
    ${e.lien ? `<p><a href="${esc(e.lien)}" ${e.lien.startsWith("http") ? 'target="_blank" rel="noopener"' : ""}>${tr(e.libelle)} ›</a></p>` : ""}
    <div class="boutons-photo">${piece ? `<label class="bouton">${icone("photo")} ${tr("Prendre une photo")}<input type="file" accept="image/*" capture="${e.cle === "photo_identite" ? "user" : "environment"}" hidden data-doc="${e.cle}"></label>
      ${e.cle === "photo_identite" ? "" : `<label class="bouton secondaire">${tr("Choisir un fichier")}<input type="file" accept="image/*,application/pdf" hidden data-doc="${e.cle}"></label>`}`
      : `<button type="button" class="bouton" data-guide-profil="${e.cle}">${tr("Compléter maintenant")}</button>`}
      ${etapes.filter(x => !x.fait).length > 1 ? `<button type="button" class="lien-bouton" data-guide-passer="${e.cle}">${tr("Plus tard")}</button>` : ""}</div></div>`;
}
/** redessiner : remet le guide à jour après « Plus tard ». */
export function brancherGuide(vue, redessiner) {
  vue.querySelector("[data-guide-passer]")?.addEventListener("click", ev => { passees.add(ev.currentTarget.dataset.guidePasser); redessiner(); });
  vue.querySelector("[data-guide-profil]")?.addEventListener("click", ev => {
    const c = vue.querySelector(ev.currentTarget.dataset.guideProfil === "numero" ? "[name=siret]" : "[name=prestation]"); if (!c) return;
    for (let d = c.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true;
    c.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); c.focus({ preventScroll: true });
  });
}
