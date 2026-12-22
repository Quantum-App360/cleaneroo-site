// Alerte météo des missions extérieures (22/12/2026). Prévisions MET Norway (fonction « meteo », gratuites, source citée).
// À la réservation : conseil sous le créneau choisi. Ensuite, la base prévient le client et le Cleaner avant la mission
// (outils/base-alerte-meteo-2212.sql, mêmes seuils et mêmes prestations).
import { REGLES, accesToit } from "./regles.js";

/** Prestation faite dehors, sensible à la météo ? Garage, cave et cellule de camping-car : non. */
export function sensibleMeteo(rubriqueId, d = {}) {
  if (rubriqueId === "outdoor") return d.typeLieuId !== "garage";
  if (rubriqueId === "leisure") return d.formuleId !== "interieur";
  return rubriqueId === "boat" || rubriqueId === "pool";
}
/** Risque du jour : "vent", "pluie", "froid" ou "" ; jour = { pluie (mm), vent (km/h), max (°C) }. La pluie ne gêne pas une piscine. */
export function risqueMeteo(rubriqueId, d, jour) {
  if (!jour || !sensibleMeteo(rubriqueId, d)) return "";
  const toit = accesToit(rubriqueId, d?.typeLieuId);
  if (jour.vent >= (toit ? REGLES.METEO_TOIT_VENT_KMH : REGLES.METEO_VENT_KMH)) return "vent";
  if (rubriqueId !== "pool" && jour.pluie >= (toit ? REGLES.METEO_TOIT_PLUIE_MM : REGLES.METEO_PLUIE_MM)) return "pluie";
  return jour.max <= REGLES.METEO_EXT_FROID_C ? "froid" : "";
}
export const PHRASES_METEO = {
  vent: "Vent fort prévu ce jour-là : choisissez plutôt un autre jour.",
  pluie: "Pluie prévue ce jour-là : choisissez plutôt un autre jour.",
  froid: "Grand froid prévu ce jour-là : l'eau peut geler, choisissez plutôt un autre jour.",
};
