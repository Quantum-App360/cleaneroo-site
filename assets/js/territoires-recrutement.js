// Territoires de recrutement (26/12/2026) : 7 d'outre-mer et 13 régions. Même découpage que territoire_recrutement() (outils/base-recrutement.sql).
import { REGLES } from "./regles.js";
export const ILES = REGLES.OUTRE_MER.map(t => ({ id: t.id, nom: t.nom, premium: !!t.premium }));
export const REGIONS = [["auvergne-rhone-alpes", "Auvergne-Rhône-Alpes"], ["bourgogne-franche-comte", "Bourgogne-Franche-Comté"], ["bretagne", "Bretagne"],
  ["centre-val-de-loire", "Centre-Val de Loire"], ["corse", "Corse"], ["grand-est", "Grand Est"], ["hauts-de-france", "Hauts-de-France"], ["ile-de-france", "Île-de-France"],
  ["normandie", "Normandie"], ["nouvelle-aquitaine", "Nouvelle-Aquitaine"], ["occitanie", "Occitanie"], ["pays-de-la-loire", "Pays de la Loire"],
  ["provence-alpes-cote-d-azur", "Provence-Alpes-Côte d'Azur"]].map(([id, nom]) => ({ id, nom }));
export const TERRITOIRES = [...ILES, ...REGIONS];
export const nomTerritoire = id => TERRITOIRES.find(t => t.id === id)?.nom || id || "";
export const estIle = id => ILES.some(t => t.id === id);
export const PLACES = 3;
/** Lien d'une publicité : la page de l'île (ou la page Cleaner pour une région), avec le réseau d'où l'on vient. */
export const lienPub = (id, reseau) => estIle(id) ? `https://cleaneroo.fr/recrutement-${id}/?via=${reseau}` : `https://cleaneroo.fr/cleaneur/?utm_source=${reseau}.${id}`;
/** Lien personnel d'un parrain. */
export const lienParrain = (id, code) => estIle(id) ? `https://cleaneroo.fr/recrutement-${id}/?parrain=${encodeURIComponent(code)}` : `https://cleaneroo.fr/cleaneur/?parrain=${encodeURIComponent(code)}`;
