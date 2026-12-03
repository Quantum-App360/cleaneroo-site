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
const PHOTOS_ESPACES = { particulier: "client-particulier", entreprise: "client-entreprise", cleaneur: "cleaner-independant", societe: "cleaner-societe", cesu: "cleaner-cesu" };
export const bandeauEspace = (espace, html) => PHOTOS_ESPACES[espace]
  ? `<div class="bandeau-rubrique bandeau-espace" style="--photo-fond:url('/assets/img/espaces/${PHOTOS_ESPACES[espace]}.webp')">${html}</div>` : html;
