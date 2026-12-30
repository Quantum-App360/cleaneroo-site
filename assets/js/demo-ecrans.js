// Pilote de démo (3 décembre 2026, partie 1) : les 7 espaces et la liste de leurs écrans.
// Les écrans viennent des vrais menus de l'application (menu-lateral.js : entreesMenu et entreesSecondaires) : quand un onglet
// est ajouté à un espace, il apparaît ici tout seul. Seul l'espace Salarié sans SIRET (CESU et TESE), qui n'a pas de menu d'espace, a sa liste ici.
import { entreesMenu, entreesSecondaires } from "./menu-lateral.js";

/** Les 7 espaces de la démo, dans l'ordre du sommaire. type = type de démo (demo.js), menu = espace des menus de l'app. */
export const ESPACES_DEMO = [
  { type: "visiteur", nom: "Visiteur (pas connecté)", menu: null, cote: "client", icone: "recherche", couleur: "#5B6B73",
    phrase: "Le site tel qu'une personne le découvre avant de créer son espace : accueil, prestations, prix, inscription." },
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
  { type: "cesu", nom: "Salarié sans SIRET (CESU et TESE)", menu: null, cote: "cleaner", icone: "document", couleur: "#C2452A",
    phrase: "Pour la personne employée sans SIRET : par des particuliers (CESU) ou par des professionnels (TESE)." },
];
export const espaceDemo = type => ESPACES_DEMO.find(e => e.type === type) || ESPACES_DEMO[0];

/** Photo de l'espace (images des espaces du 3 décembre 2026). */
const PHOTOS = { particulier: "client-particulier", entreprise: "client-entreprise-bureaux", hotellerie: "client-hotellerie", pro: "client-pro",
  cleaneur: "cleaner-independant", societe: "cleaner-societe", cesu: "cleaner-cesu" };
export const photoEspace = (type, petite = true) => type === "visiteur" ? `/assets/img/client-accueil-780.webp`
  : `/assets/img/espaces/${PHOTOS[type] || PHOTOS.particulier}${petite ? "-640" : ""}.webp?v=2`;

/** Espace Salarié CESU : pas de menu d'espace dans l'app, ses écrans sont listés ici (routes de emploi-cesu.js). */
const ECRANS_CESU = [["#/emploi-cesu", "Mon espace Emploi CESU", "logement"], ["#/emploi-cesu/profil", "Mon profil d'emploi", "cleaneurs"],
  ["#/emploi-cesu/compte", "Mon compte", "equipe"], ["#/devenir-cleaneur/cesu", "Présentation de l'emploi CESU", "document"],
  ["#/emploi-tese", "Espace Emploi TESE (employeurs professionnels)", "lit"], ["#/sans-siret", "Pas de SIRET ? (CESU et TESE)", "document"],
  ["#/messages", "Messages", "message"], ["#/notifications", "Notifications", "cloche"], ["#/aide", "Aide et assistance", "message"]];

/** Visiteur pas connecté : les pages publiques (routes de app.js et liens de l'en-tête, entete.js). */
const ECRANS_VISITEUR = [["#/", "Accueil", "logement"], ["#/prestations", "Nos prestations", "instantane"], ["#/estimer", "Estimer mon prix", "paiement"],
  ["#/comment-ca-marche", "Comment ça marche", "document"], ["#/devenir-cleaneur", "Devenir Cleaner", "cleaneurs"], ["#/qui-sommes-nous", "Qui sommes-nous ?", "equipe"],
  ["#/compte/particulier", "Espace Particulier (inscription)", "logement"], ["#/compte/entreprise", "Espace Entreprise (inscription)", "bureaux"], ["#/compte/hotellerie", "Espace Hôtellerie (inscription)", "lit"], ["#/compte/pro", "Espace Conciergerie (inscription)", "logement"], ["#/compte/creer", "Créer mon espace", "ajouter"], ["#/compte", "Se connecter", "cle"],
  ["#/garantie", "En cas de dommage", "garantie"], ["#/aide", "Assistant Cleaneroo", "message"], ["#/carte", "Près de chez vous", "position"], ["#/outre-mer", "Cleaneroo en outre-mer", "position"], ["#/creer-micro-entreprise", "Créer ma micro-entreprise", "document"]];

/**
 * Écrans d'un espace : { nom, route, icone, onglet, espaceOnglet }.
 * onglet : rubrique d'une page d'espace (sous-onglets.js), ouverte par le paramètre ?onglet= de la démo.
 */
export function ecransEspace(type) {
  const e = espaceDemo(type);
  if (type === "visiteur") return ECRANS_VISITEUR.map(([route, nom, icone]) => ({ nom, route, icone, onglet: null, espaceOnglet: null }));
  const brut = e.menu ? [...entreesMenu(e.menu, !!e.societe), ...entreesSecondaires(e.menu)] : ECRANS_CESU;
  const vus = new Set(), liste = [];
  for (const [route, nom, icone, onglet] of brut) {
    const cle = `${route}|${onglet || ""}`;
    if (vus.has(cle) || route === "#/compte" || route === "#/") continue;   // « Changer d'espace » et « Accueil Cleaneroo » : hors de l'espace
    // « Se déconnecter » (menu ☰ depuis le 28/12/2026) : une action, pas un écran. L'ouvrir fait quitter la démo et efface la langue
    // commune aux cadres : tout le contrôle suivant passait en français (robot de contrôle, 30/12/2026, leçon « action-dans-liste-ecrans »).
    if (route === "#/deconnexion") continue;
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

/* ------------------------------------------------------------------ Partie 2 (03/12/2026) : messages automatiques et réservation suivie */
/** Destinataire des notifications d'un espace dans le catalogue (assets/messages-auto.json, tiré des vrais modèles SQL). */
export const destinataireMessages = type => espaceDemo(type).cote === "cleaner" && type !== "cesu" ? "cleaneur" : type === "cesu" ? "cesu" : "client";
/** Notifications reçues par un espace : les siennes et celles dont le destinataire dépend du contexte (« variable »). */
export function notificationsPour(type, catalogue) {
  const d = destinataireMessages(type);
  return (catalogue?.notifications || []).filter(n => n.espace === d || n.espace === "variable");
}
/** E-mails reçus par un espace (inscription et mot de passe : tous ; liste d'attente : clients). */
export function emailsPour(type, catalogue) {
  const d = destinataireMessages(type);
  return (catalogue?.emails || []).filter(e => e.espace === "tous" || e.espace === d);
}
/** Étapes d'une réservation suivie : statut de la demande, libellé, et ce qui change en plus du statut. */
export const ETAPES_SUIVI = [
  { id: "PUBLIEE", nom: "Réservée", statut: "PUBLIEE" }, { id: "CONFIRMEE", nom: "Confirmée", statut: "CONFIRMEE" },
  { id: "EN_ROUTE", nom: "En route", statut: "EN_ROUTE" }, { id: "SUR_PLACE", nom: "Sur place", statut: "SUR_PLACE" },
  { id: "A_VALIDER", nom: "Terminée", statut: "A_VALIDER" }, { id: "TERMINEE", nom: "Validée", statut: "TERMINEE" },
  { id: "PAYEE", nom: "Payée", statut: "TERMINEE", paye: true }, { id: "AVIS", nom: "Avis", statut: "TERMINEE", paye: true, avis: true },
];
/** Messages envoyés à une étape : les notifications du déclencheur notifier_etape pour ce statut, et l'avis pour la dernière étape. */
export function messagesEtape(catalogue, etape) {
  const l = catalogue?.notifications || [];
  if (etape.id === "AVIS") return l.filter(n => /laissé son avis/.test(n.titre));
  if (etape.id === "PAYEE") return [];
  return l.filter(n => n.fonction === "notifier_etape" && n.moment === etape.statut);
}
