// Badges illustrés (8 décembre 2026, images de Vincent) : dossier vérifié, Cleaner Pro, Confirmé, Expert, Élite, Renfort, Formé,
// logement contrôlé. Fichiers légers dans assets/img/badges (128 et 256 px, fond transparent). Le nom reste écrit à côté : l'image décore.
export const BADGES = ["verifie", "pro", "confirme", "expert", "elite", "renfort", "forme", "logement"];
const NIVEAU_IMAGE = { 1: "confirme", 2: "expert", 3: "elite" };
export const imageNiveau = n => NIVEAU_IMAGE[n] || "";

/** Image d'un badge, décorative (alt vide : le libellé est toujours à côté). taille : px affichés. */
export function imgBadge(id, taille = 22, classe = "") {
  if (!BADGES.includes(id)) return "";
  return `<img class="img-badge${classe ? ` ${classe}` : ""}" src="assets/img/badges/${id}-128.webp" srcset="assets/img/badges/${id}-128.webp 1x, assets/img/badges/${id}-256.webp 2x"
    width="${taille}" height="${taille}" alt="" loading="lazy" decoding="async">`;
}
