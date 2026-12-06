// Photos des rubriques (3 décembre 2026) : une photo par rubrique, côté client (claire, le résultat) et côté Cleaner
// (sombre, le geste). Les cartes reçoivent le dégradé du back-office (bleu nuit #04202A) par-dessus la photo.
import { modeCleaneur } from "./mode.js";

const AVEC_PHOTO = new Set(["home", "rental", "moving", "car", "textiles", "leisure", "boat", "hospitality", "construction",
  "kitchen", "office", "commerce", "communal", "windows", "outdoor", "pool", "event", "special"]);

/** Côté à afficher : « cleaner » en mode Cleaner, sinon « client ». */
export const cotePhoto = () => (modeCleaneur() ? "cleaner" : "client");

/** Classe à ajouter à une carte de rubrique (vide si la rubrique n'a pas de photo). */
export const classePhoto = id => (AVEC_PHOTO.has(id) ? " avec-photo" : "");

/** Déclaration CSS de la photo, à placer dans l'attribut style de la carte. */
export const varPhoto = (id, cote = cotePhoto()) =>
  AVEC_PHOTO.has(id) ? `--photo:url('/assets/img/rubriques/${cote}-${id}-640.webp');` : "";

/** Bandeau photo en tête de la réservation et du simulateur : la photo de la rubrique choisie en fond, dégradé du back-office. */
export const bandeauRubrique = (id, html) => AVEC_PHOTO.has(id)
  ? `<div class="bandeau-rubrique" style="--photo-fond:url('/assets/img/rubriques/${cotePhoto()}-${id}.webp')">${html}</div>` : html;

/** Bandeau photo en tête des pages d'espace (3 décembre 2026). Hôtel ou camping et Conciergerie : en attente (Vincent). */
// Photo, point de cadrage (visages gardés dans le bandeau) et style : clair côté client, sombre côté Cleaner (04/12/2026).
const PHOTOS_ESPACES = {
  particulier: ["client-particulier", "70% 35%", "clair"], entreprise: ["client-entreprise-bureaux", "62% 50%", "clair"],
  cleaneur: ["cleaner-independant", "72% 28%", "sombre"], societe: ["cleaner-societe", "70% 30%", "sombre"], cesu: ["cleaner-cesu", "72% 30%", "sombre"],
};
export const bandeauEspace = (espace, html) => { const p = PHOTOS_ESPACES[espace]; return p
  ? `<div class="bandeau-espace ${p[2]}" style="--photo-fond:url('/assets/img/espaces/${p[0]}.webp?v=2');--cadrage:${p[1]}">${html}</div>` : html; };
