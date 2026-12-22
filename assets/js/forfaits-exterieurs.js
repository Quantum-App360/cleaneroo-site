// Forfaits de saison et pack Villa (22/12/2026, demande de Michael) : des cartes qui préparent la réservation en un geste.
// Aucun prix écrit ici : tout est calculé par le moteur du site (estimation.js), comme une réservation normale.
import { ETAPES_DEPART, packVilla, prixOptionsLocationC } from "./catalogue.js";
import { calculer, entreeEstimation, tachesPourOccasion } from "./estimation.js";

/** petit : champs du prix « dès » (le plus petit cas courant). */
export const FORFAITS_SAISON = [
  { id: "ete_terrasse", saison: "ete", titre: "Prêt pour l'été", nom: "Terrasse", detail: "Haute pression, mobilier, barbecue et garde-corps", rubriqueId: "outdoor",
    champs: { typeLieuId: "terrasse", formuleId: "ponctuel", occasion: "ete" }, petit: { surface: 20 } },
  { id: "ete_piscine", saison: "ete", titre: "Prêt pour l'été", nom: "Piscine", detail: "Bâche retirée, bassin nettoyé, filtration relancée, eau équilibrée", rubriqueId: "pool",
    champs: { typeLieuId: "moyenne", formuleId: "remise" }, petit: { typeLieuId: "hors_sol" } },
  { id: "hiver_terrasse", saison: "hiver", titre: "Avant l'hiver", nom: "Terrasse", detail: "Feuilles, gouttières basses, démoussage et mobilier", rubriqueId: "outdoor",
    champs: { typeLieuId: "terrasse", formuleId: "ponctuel", occasion: "hiver" }, petit: { surface: 20 } },
  { id: "hiver_piscine", saison: "hiver", titre: "Avant l'hiver", nom: "Piscine", detail: "Nettoyage complet, traitement d'hiver, matériel protégé", rubriqueId: "pool",
    champs: { typeLieuId: "moyenne", formuleId: "hivernage" }, petit: { typeLieuId: "hors_sol" } },
];
/** Saison mise en premier : l'été de février à juillet, l'hiver d'août à janvier. */
export const saisonEnCours = (d = new Date()) => (d.getMonth() >= 1 && d.getMonth() <= 6 ? "ete" : "hiver");
export const forfaitsTries = (d = new Date()) => { const s = saisonEnCours(d); return [...FORFAITS_SAISON].sort((a, b) => (b.saison === s) - (a.saison === s)); };

/** Réservation préparée par un forfait, à partir d'une réservation vierge. */
export function appliquerForfait(br, id) {
  if (id === "villa") return { ...br, etapesChoisies: avecPackVilla(br.etapesChoisies || ETAPES_DEPART(), br.formuleId, true) };
  const f = FORFAITS_SAISON.find(x => x.id === id);
  if (!f) return br;
  const x = { ...br, rubriqueId: f.rubriqueId, ...f.champs, taches: [], tachesPerso: [] };
  return f.champs.occasion ? { ...x, taches: tachesPourOccasion(x, f.champs.occasion) } : x;
}
export function prixForfaitC(br, id) {
  const f = FORFAITS_SAISON.find(x => x.id === id);
  return calculer(entreeEstimation({ ...appliquerForfait(br, id), ...f.petit }, true, null)).totalC;
}
/** Pack Villa : ajoute ou retire ses étapes, sans toucher aux autres. */
export const packVillaActif = (etapes, formuleId) => packVilla(formuleId).every(e => etapes.includes(e));
export function avecPackVilla(etapes, formuleId, actif) {
  const p = packVilla(formuleId);
  return actif ? [...new Set([...etapes.filter(e => formuleId !== "premium" || !["terrasse", "mobilier"].includes(e)), ...p])] : etapes.filter(e => !p.includes(e));
}
export const prixPackVillaC = formuleId => prixOptionsLocationC(packVilla(formuleId), 0, 1, 1);
