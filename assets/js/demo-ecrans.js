// Pilote de démo (3 décembre 2026, partie 1) : les 7 espaces et la liste de leurs écrans.
// Les écrans viennent des vrais menus de l'application (menu-lateral.js : entreesMenu et entreesSecondaires) : quand un onglet
// est ajouté à un espace, il apparaît ici tout seul. Seul l'espace Salarié CESU, qui n'a pas de menu d'espace, a sa liste ici.
import { entreesMenu, entreesSecondaires } from "./menu-lateral.js";

/** Les 7 espaces de la démo, dans l'ordre du sommaire. type = type de démo (demo.js), menu = espace des menus de l'app. */
export const ESPACES_DEMO = [
  { type: "particulier", nom: "Particulier", menu: "particulier", cote: "client", icone: "logement", couleur: "#0A9BD6",
    phrase: "Pour les particuliers qui font nettoyer leur logement, une fois ou chaque semaine." },
  { type: "entreprise", nom: "Professionnel (bureaux, commerces)", menu: "entreprise", cote: "client", icone: "bureaux", couleur: "#3D7FE8",
    phrase: "Pour les bureaux, cabinets et commerces qui font entretenir leurs locaux." },
  { type: "hotellerie", nom: "Hôtel ou camping", menu: "hotellerie", cote: "client", icone: "location", couleur: "#DE8200",
    phrase: "Pour les hôtels et campings qui font préparer chambres, mobil-homes et chalets." },
  { type: "pro", nom: "Conciergerie ou SCI", menu: "pro", cote: "client", icone: "cle", couleur: "#0FA396",
    phrase: "Pour les conciergeries et SCI qui organisent les ménages de nombreux logements." },
  { type: "cleaneur", nom: "Cleaner indépendant", menu: "cleaneur", cote: "cleaner", icone: "cleaneurs", couleur: "#12A234",
    phrase: "Pour le Cleaner à son compte, qui choisit ses missions et les réalise." },
  { type: "societe", nom: "Société de nettoyage", menu: "cleaneur", societe: true, cote: "cleaner", icone: "equipe", couleur: "#7A5CF0",
    phrase: "Pour la société de nettoyage qui gère ses salariés et leurs missions." },
  { type: "cesu", nom: "Salarié CESU", menu: null, cote: "cleaner", icone: "document", couleur: "#C2452A",
    phrase: "Pour la personne employée directement par des particuliers et payée en CESU." },
];
export const espaceDemo = type => ESPACES_DEMO.find(e => e.type === type) || ESPACES_DEMO[0];

/** Photo de l'espace (images des espaces du 3 décembre 2026). */
const PHOTOS = { particulier: "client-particulier", entreprise: "client-entreprise", hotellerie: "client-hotellerie", pro: "client-pro",
  cleaneur: "cleaner-independant", societe: "cleaner-societe", cesu: "cleaner-cesu" };
export const photoEspace = (type, petite = true) => `/assets/img/espaces/${PHOTOS[type] || PHOTOS.particulier}${petite ? "-640" : ""}.webp`;

/** Espace Salarié CESU : pas de menu d'espace dans l'app, ses écrans sont listés ici (routes de emploi-cesu.js). */
const ECRANS_CESU = [["#/emploi-cesu", "Mon espace Emploi CESU", "logement"], ["#/emploi-cesu/profil", "Mon profil d'emploi", "cleaneurs"],
  ["#/emploi-cesu/compte", "Mon compte", "equipe"], ["#/devenir-cleaneur/cesu", "Présentation de l'emploi CESU", "document"],
  ["#/messages", "Messages", "message"], ["#/notifications", "Notifications", "cloche"], ["#/aide", "Aide et assistance", "message"]];

/**
 * Écrans d'un espace : { nom, route, icone, onglet, espaceOnglet }.
 * onglet : rubrique d'une page d'espace (sous-onglets.js), ouverte par le paramètre ?onglet= de la démo.
 */
export function ecransEspace(type) {
  const e = espaceDemo(type);
  const brut = e.menu ? [...entreesMenu(e.menu, !!e.societe), ...entreesSecondaires(e.menu)] : ECRANS_CESU;
  const vus = new Set(), liste = [];
  for (const [route, nom, icone, onglet] of brut) {
    const cle = `${route}|${onglet || ""}`;
    if (vus.has(cle) || route === "#/compte" || route === "#/") continue;   // « Changer d'espace » et « Accueil Cleaneroo » : hors de l'espace
    vus.add(cle);
    const m = route.match(/^#\/compte\/([a-z]+)/);
    liste.push({ nom, route, icone, onglet: onglet || null, espaceOnglet: onglet && m ? m[1] : null });
  }
  return liste;
}

/** Adresse d'un écran dans un cadre de la démo. */
export function adresseEcran(type, situation, ecran = null) {
  const e = ecran || ecransEspace(type)[0];
  const q = new URLSearchParams({ demo: type, situation, cadre: "1" });
  if (e?.onglet && e.espaceOnglet) { q.set("onglet", e.onglet); q.set("espace", e.espaceOnglet); }
  return `/index.html?${q}${e?.route || "#/"}`;
}

/** Tailles d'appareil (cadre à la bonne taille, réduit pour tenir à l'écran). */
export const APPAREILS = {
  ordinateur: { nom: "Ordinateur", largeur: 1440, hauteur: 900, icone: "bureaux" },
  tablette: { nom: "Tablette", largeur: 820, hauteur: 1180, icone: "document" },
  telephone: { nom: "Téléphone", largeur: 390, hauteur: 844, icone: "telephone" },
};
