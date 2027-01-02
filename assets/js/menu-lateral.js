// Navigation des espaces connectés, au plus près de l'app iPhone (01/12/2026, prompt « L'app web au plus près de l'app iPhone »).
// Mêmes onglets, dans le même ordre, avec les mêmes icônes et pastilles que l'app :
//   - téléphone et tablette (moins de 1 100 px) : barre d'onglets fixe en bas, et en haut la tuile de l'espace, la cloche et la maison ;
//   - ordinateur : menu latéral (tuile et nom de l'espace, onglets, séparateur, menu secondaire).
// Un onglet est soit une page (#/messages…), soit une rubrique d'une page d'espace (sous-onglets.js : data-sous-onglet).
// Historique : menu latéral du 26/11/2026 (retours de Michael), sous-onglets des espaces depuis le 12/11/2026.
import { tr, traduire } from "./langue.js";
import { icone } from "./icones.js";
import { reservationsFermees } from "./regles.js";

/** Les espaces, comme dans l'app : nom, couleur, icône de la tuile. */
export const ESPACES_APP = {
  particulier: { nom: "Particulier", couleur: "#0A9BD6", icone: "logement" },
  entreprise: { nom: "Professionnel", couleur: "#3D7FE8", icone: "bureaux" },
  pro: { nom: "Conciergerie", couleur: "#0FA396", icone: "cle" },
  hotellerie: { nom: "Hôtel ou camping", couleur: "#DE8200", icone: "location" },
  cleaneur: { nom: "Indépendant", couleur: "#12A234", icone: "cleaneurs" },
  societe: { nom: "Mon entreprise", couleur: "#7A5CF0", icone: "equipe" },
  // Salarié à domicile, sans SIRET (CESU et TESE), 23/12/2026 : Cleaneroo met en relation, n'est jamais l'employeur.
  salarie: { nom: "Salarié à domicile", couleur: "#4F6BED", icone: "cleaneurs" },
  // Salarié d'une entreprise de nettoyage (25/12/2026) : espace simple (ses missions, son employeur), jamais « Indépendant ».
  equipe: { nom: "Salarié d'entreprise", couleur: "#7A5CF0", icone: "cleaneurs" },
};

const MESSAGES = ["#/messages", "Messages", "message"];
/** Onglets de chaque espace (partie 2.1) : [lien, libellé, icône, rubrique de la page (sous-onglets.js) ou rien]. */
export function entreesMenu(type, societe = aUneSociete()) {
  switch (type) {
    // Refonte de l'espace Particulier (06/12/2026) : mêmes rubriques que la maquette ; 5 onglets au plus pour la barre du téléphone.
    case "particulier": return [["#/tableau", "Accueil", "logement"], ["#/mes-demandes", "Mes réservations", "calendrier"], ["#/mes-biens", "Mes biens", "cle"], MESSAGES,
      ["#/compte/particulier", "Mon compte", "equipe"]];
    case "entreprise": return [["#/compte/entreprise", "Accueil", "logement", "accueil"], ["#/mes-demandes", "Réservations", "calendrier"], MESSAGES,
      ["#/compte/entreprise", "Mon compte", "equipe", "compte"]];
    case "pro": return [["#/compte/pro", "Aujourd'hui", "horloge", "aujourdhui"], ["#/compte/pro", "Planning", "calendrier", "planning"],
      ["#/compte/pro", "Logements", "cle", "biens"], ["#/compte/pro", "Ménages", "termine", "menages"], ["#/compte/pro", "Carnet", "document", "carnet", null, "ordinateur"], ["#/compte/pro", "Gestion", "document", "gestion"]];
    case "hotellerie": return [["#/compte/hotellerie", "Pilotage", "horloge", "aujourdhui"], ["#/compte/hotellerie", "Rotation", "repeter", "menages"],
      ["#/compte/hotellerie", "Hébergements", "location", "biens"], ["#/compte/hotellerie", "Qualité", "bouclier-coche", "qualite"], ["#/compte/hotellerie", "Gestion", "document", "gestion"]];
    // « Mes effectifs » (09/12/2026, Vincent) : la rubrique « Équipe » de la société, directement depuis le menu de gauche (ordinateur).
    // Espace « Entreprise de nettoyage » (24/12/2026, Michael : « un espace vraiment pro ») : le gérant a son propre menu ;
    // ses missions à lui (s'il intervient) et la recherche de missions restent accessibles sur ordinateur et dans le menu ☰.
    case "cleaneur": if (societe) return [["#/compte/cleaneur", "Tableau de bord", "instantane", "societe", "tableau"],
      ["#/compte/cleaneur", "Planning", "calendrier", "societe", "planning"], ["#/compte/cleaneur", "Missions", "termine", "societe", "missions"],
      ["#/compte/cleaneur", "Équipe", "cleaneurs", "societe", "equipe"], ["#/compte/cleaneur", "Absences", "horloge", "societe", "absences", "ordinateur"],
      ["#/compte/cleaneur", "Documents", "document", "societe", "documents", "ordinateur"], ["#/compte/cleaneur", "Qualité", "avis", "societe", "qualite", "ordinateur"], ["#/compte/cleaneur", "Stock", "stock", "societe", "stock", "ordinateur"], ["#/compte/cleaneur", "Activité", "paiement", "societe", "activite", "ordinateur"],
      ["#/compte/cleaneur", "Trouver des missions", "position", "missions", null, "ordinateur"], [...MESSAGES, null, null, "ordinateur"],
      ["#/compte/cleaneur", "Mon compte", "cleaneurs", "compte"]];
      if (salarieSociete()) return [["#/compte/cleaneur", "Aujourd'hui", "horloge", "aujourdhui"],
      ["#/compte/cleaneur", "Mes missions", "calendrier", "missions"], MESSAGES, ["#/compte/cleaneur", "Mon compte", "cleaneurs", "compte"]];
      return [["#/compte/cleaneur", "Accueil", "logement", "aujourdhui"],
      ["#/compte/cleaneur", "Agenda", "calendrier", "missions"], MESSAGES, ["#/compte/cleaneur", "Mon compte", "cleaneurs", "compte"]];
    // Rubriques de la page #/emploi-cesu (emploi-cesu.js, boutons data-onglet) : mêmes noms, mêmes ordres.
    case "salarie": return [["#/emploi-cesu", "Aujourd'hui", "horloge", "aujourdhui"], ["#/emploi-cesu", "Planning", "calendrier", "planning"],
      ["#/emploi-cesu", "Offres", "recherche", "offres"], ["#/emploi-cesu", "Salaires", "paiement", "salaires"], ["#/emploi-cesu/compte", "Mon compte", "equipe"]];
    default: return [];
  }
}

/** Menu secondaire (sous les onglets sur ordinateur, dans le menu ☰ sur téléphone). */
export function entreesSecondaires(type) {
  const fin = [["#/paiements", "Paiements : le pas à pas", "carte-bancaire"], ["#/notifications", "Notifications", "cloche"], ["#/aide", "Aide et assistance", "message"], ["#/compte", "Changer d'espace", "repeter"], ["#/", "Accueil Cleaneroo", "logement"],
    ["#/deconnexion", "Se déconnecter", "cadenas"]];   // 28/12/2026 : toujours visible dans le menu ☰, dans tous les espaces
  switch (type) {
    case "particulier": return [["#/reserver", "Réserver un ménage", "ajouter"], ["#/favoris", "Mes Cleaneurs favoris", "coeur"],
      ["#/compte/particulier", "Mes factures", "document", "factures"], ...fin];
    case "entreprise": return [["#/favoris", "Mes Cleaneurs favoris", "coeur"], ["#/mes-biens", "Adresses et sites", "cle"], ["#/mes-demandes", "Réservations", "calendrier"], ...fin];
    case "pro": case "hotellerie": return [["#/mes-demandes", "Toutes les prestations", "calendrier"], MESSAGES, ["#/favoris", "Mes Cleaneurs favoris", "coeur"], ...fin];
    case "salarie": return [MESSAGES, ["#/emploi-cesu/profil", "Mon profil d'emploi", "cleaneurs"], ...fin.filter(x => x[0] !== "#/paiements")];   // salaire par l'Urssaf : pas de Stripe
    case "cleaneur": return [...(sansSiret() ? [["#/creer-micro-entreprise", "Créer ma micro-entreprise", "document"]] : []), ["#/comment-ca-marche", "Comment ça marche", "formation"], ...fin];
    default: return [];
  }
}

/** Pages où la navigation de l'espace s'affiche : celles de l'espace, pas les pages de présentation du site. */
const PAGES_ESPACE = ["paiements", "tableau", "reserver", "mes-demandes", "mes-biens", "messages", "notifications", "favoris", "compte", "demande", "aide", "importer-biens", "formation"];
export function pageAvecMenu(hash, type) {
  const [route, param] = hash.replace(/^#\/?/, "").split("/");
  if (!entreesMenu(type, false).length) return false;
  if (type === "salarie") return (route === "emploi-cesu" && !["employeur", "inscription", "preinscription"].includes(param)) || ["messages", "notifications", "aide"].includes(route);
  if (type === "cleaneur") return ["paiements", "compte", "messages", "notifications", "demande", "aide", "formation", "comment-ca-marche", "creer-micro-entreprise"].includes(route) && (route !== "compte" || !param || param === "cleaneur");
  if (route === "compte") return !param || param === type || param === "particulier";
  return PAGES_ESPACE.includes(route);
}

/** Rubrique affichée dans la page d'espace (sous-onglets.js), ou celle mémorisée. */
function rubriqueCourante(type) {
  if (type === "salarie") return location.hash.split("?")[0] === "#/emploi-cesu" ? document.querySelector('.czo [data-onglet][aria-pressed="true"]')?.dataset.onglet || "aujourdhui" : null;
  const c = document.querySelector(".contenu-onglet[data-sous-actif]");
  if (c && location.hash.startsWith(`#/compte/${type}`)) return c.dataset.sousActif;
  try { return localStorage.getItem(`cleaneroo-sous-onglet-${type}`); } catch { return null; }
}

/** Onglet actif : la rubrique de la page d'espace, sinon le lien le plus long qui correspond à l'adresse. */
export function entreeActive(entrees, hash, sous) {
  const ici = hash || "#/";
  const page = ici.split("?")[0];
  const avecSous = entrees.filter(e => e[3] && page.startsWith(e[0]));
  // Un onglet sans rubrique plus précis l'emporte (ex. #/emploi-cesu/compte : « Mon compte », pas « Aujourd'hui »).
  const precis = entrees.filter(e => !e[3] && page.startsWith(e[0]) && avecSous.length && e[0].length > avecSous[0][0].length).sort((a, b) => b[0].length - a[0].length)[0];
  if (precis) return precis;
  if (avecSous.length) {
    const memes = avecSous.filter(e => e[3] === sous);
    return memes.find(e => e[4] && e[4] === rubriqueSocieteMenu) || memes.find(e => !e[4]) || memes[0] || avecSous[0];
  }
  if (ici.startsWith("#/demande/") || ici.startsWith("#/reserver")) return entrees.find(e => e[0] === "#/mes-demandes") || null;
  return entrees.filter(e => !e[3] && (ici === e[0] || ici.startsWith(e[0] + "/"))).sort((a, b) => b[0].length - a[0].length)[0] || null;
}

/** Guide micro-entreprise (01/12/2026) : dans la navigation tant que le SIRET du dossier est vide (profil mémorisé par entete.js). */
export const salarieSociete = () => { try { return JSON.parse(localStorage.getItem("cleaneroo-moi") || "{}").salarieSociete === true; } catch { return false; } };
export const sansSiret = () => { try { const m = JSON.parse(localStorage.getItem("cleaneroo-moi") || "{}"); return m.aSiret === false && m.salarieSociete !== true; } catch { return false; } };
// La page de l'espace (onglets visibles) fait foi ; sur les autres pages (Aide, Notifications, Comment ça marche…), on garde ce qu'elle
// a montré pendant la session, pour que l'en-tête reste « Société de nettoyage » (audit du 23/12/2026).
const aUneSociete = () => {
  const onglets = document.querySelector('.sous-onglets [data-sous-onglet]');
  if (onglets) {
    const oui = !!document.querySelector('.sous-onglets [data-sous-onglet="societe"]:not([hidden])');
    try { sessionStorage.setItem("cleaneroo-societe-vue", oui ? "1" : "0"); } catch { /* stockage indisponible */ }
    if (oui) return true;
  } else { try { if (sessionStorage.getItem("cleaneroo-societe-vue") === "1") return true; } catch { /* stockage indisponible */ } }
  try { return JSON.parse(localStorage.getItem("cleaneroo-moi") || "{}").societeCleaneur === true; } catch { return false; }
};
const espaceAffiche = type => type === "cleaneur" && salarieSociete() ? "equipe" : type === "cleaneur" && aUneSociete() ? "societe" : type;

let typeCourant = "visiteur";
/** Rubrique affichée dans « Ma société » (societe.js), pour allumer « Société » ou « Mes effectifs ». */
let rubriqueSocieteMenu = (() => { try { return localStorage.getItem("cleaneroo-rubrique-societe") || "tableau"; } catch { return "tableau"; } })();

/** Un onglet : lien, icône, libellé, pastille des messages. */
function lienOnglet(e, actif, classe) {
  return `<a class="${classe}${e === actif ? " actif" : ""}" href="${e[0]}"${e[3] ? ` data-sous-menu="${e[3]}"` : ""}${e[4] ? ` data-rubrique-menu="${e[4]}"` : ""}${e === actif ? ' aria-current="page"' : ""}>
    <span class="ico-onglet">${icone(e[2])}${e[0] === "#/messages" ? '<b class="menu-compteur" data-compteur-messages hidden></b>' : ""}${e[0] === "#/notifications" ? '<b class="menu-compteur pastille-cloche-notifs" hidden></b>' : ""}</span>
    <span class="libelle-onglet">${tr(e[1])}</span></a>`;
}

/** Tuile et nom de l'espace (toucher = changer d'espace, comme l'app). */
function tuileEspace(type, classe) {
  const x = ESPACES_APP[espaceAffiche(type)];
  if (!x) return "";
  return `<a class="${classe}" href="#/compte" title="${tr("Changer d'espace")}" style="--couleur-espace:${x.couleur}">
    <span class="tuile-espace" aria-hidden="true">${icone(x.icone)}</span><span class="nom-espace">${tr(x.nom)}</span></a>`;
}

function elements() {
  let a = document.querySelector(".menu-lateral"), b = document.querySelector(".barre-onglets"), h = document.querySelector(".haut-app");
  if (!a) {
    a = document.createElement("aside"); a.className = "menu-lateral"; a.setAttribute("aria-label", tr("Menu de l'espace"));
    document.querySelector(".entete")?.after(a);
  }
  if (!b) {
    b = document.createElement("nav"); b.className = "barre-onglets"; b.setAttribute("aria-label", tr("Onglets de l'espace"));
    document.body.append(b);
  }
  if (!h) {
    h = document.createElement("div"); h.className = "haut-app";
    document.querySelector(".entete .conteneur")?.append(h);
  }
  [a, b].forEach(z => {
    if (z.dataset.branche) return;
    z.dataset.branche = "1";
    z.addEventListener("click", e => {
      const l = e.target.closest("a[href]");
      if (!l) return;
      const sous = l.dataset.sousMenu, href = l.getAttribute("href");
      const ici = location.hash.split("?")[0];
      // Onglet déjà ouvert : retour en haut de sa page (geste de l'app).
      if (l.classList.contains("actif")) { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
      if (!sous) return;
      try { localStorage.setItem(`cleaneroo-sous-onglet-${typeCourant}`, sous); } catch { /* rien */ }
      if (sous === "societe") dispatchEvent(new CustomEvent("cleaneroo:aller-rubrique-societe", { detail: { id: l.dataset.rubriqueMenu || "tableau" } }));
      const bouton = document.querySelector(`.sous-onglets [data-sous-onglet="${sous}"], .czo [data-onglet="${sous}"]`);
      if (bouton && ici.startsWith(href)) { e.preventDefault(); bouton.click(); window.scrollTo({ top: 0 }); }
    });
  });
  return { a, b, h };
}

/** (Re)dessine la navigation de l'espace pour cette page. */
export function rendreMenuLateral(type, nomEspace) {
  typeCourant = type;
  const visible = pageAvecMenu(location.hash, type);
  const reservation = location.hash.startsWith("#/reserver");
  document.body.classList.toggle("avec-menu", visible);
  // Couleurs, police et mesures de l'app : espaces connectés et réservation (style.css, « Espaces façon app »).
  document.body.classList.toggle("espace-app", visible || (reservation && type !== "visiteur" && type !== "admin"));
  document.body.classList.toggle("en-reservation", reservation);
  const z = document.querySelector('meta[name="theme-color"]');
  if (z) z.content = document.body.classList.contains("mode-cleaneur") ? "#0F2229" : "#F5F8FA";
  if (!visible) {
    document.querySelector(".menu-lateral")?.setAttribute("hidden", "");
    document.querySelector(".barre-onglets")?.setAttribute("hidden", "");
    const h = document.querySelector(".haut-app"); if (h) h.innerHTML = "";
    return;
  }
  const entrees = entreesMenu(type), secondaires = entreesSecondaires(type);
  const actif = entreeActive(entrees, location.hash, rubriqueCourante(type));
  const { a, b, h } = elements();
  a.hidden = false; b.hidden = false;
  a.dataset.espace = type;   // style propre à l'espace (Particulier : menu bleu nuit, 06/12/2026)
  a.innerHTML = `${tuileEspace(type, "menu-lateral-espace")}<nav>${entrees.map(e => lienOnglet(e, actif, "")).join("")}</nav>
    <hr class="menu-separateur"><nav class="menu-secondaire">${secondaires.map(e => lienOnglet(e, secondaires.find(x => x[0] === location.hash.split("?")[0]) || null, "")).join("")}</nav>
    <div class="menu-lateral-bas"><button type="button" data-rappel>${icone("telephone")}<span>${tr("Être rappelé")}</span></button></div>`;
  const enBas = entrees.filter(e => e[5] !== "ordinateur");   // la barre du téléphone garde 5 onglets au plus
  b.style.setProperty("--n-onglets", enBas.length);
  const actifBas = enBas.includes(actif) ? actif : enBas.find(e => actif && e[3] && e[3] === actif[3] && !e[4]) || null;
  b.innerHTML = enBas.map(e => lienOnglet(e, actifBas, "onglet")).join("");
  // Téléphone : l'avis « Ouverture très bientôt » tient dans la barre du haut au lieu d'un bandeau en plus (audit du 23/12/2026).
  h.innerHTML = `${reservationsFermees() ? tuileEspace(type, "haut-app-espace").replace(/<\/span><\/a>$/, `<small class="haut-app-lancement">${tr("Ouverture très bientôt")}</small></span></a>`) : tuileEspace(type, "haut-app-espace")}
    <span class="haut-app-actions"><a class="haut-app-bouton" href="#/notifications" aria-label="${tr("Notifications")}">${icone("cloche")}<b class="menu-compteur pastille-cloche-notifs" hidden></b></a>
    <a class="haut-app-bouton" href="#/" aria-label="${tr("Accueil Cleaneroo")}">${icone("logement")}</a></span>`;
  // Menu ☰ du téléphone : le menu secondaire, comme l'app (les onglets sont en bas).
  const nav = document.querySelector(".entete .nav");
  if (nav && !nav.querySelector(".nav-app")) nav.insertAdjacentHTML("afterbegin", `<div class="nav-app">${secondaires.map(e => `<a href="${e[0]}">${icone(e[2])}<span>${tr(e[1])}</span></a>`).join("")}
    <button type="button" class="lien-nav-app" data-rappel>${icone("telephone")}<span>${tr("Être rappelé")}</span></button></div>`);
  [a, b, h].forEach(x => traduire(x));
  compterMessages();
  import("./notifications.js").then(m => m.majCloche()).catch(() => null);
}

/** Nombre de messages non lus, pris dans les conversations de l'utilisateur. */
async function compterMessages() {
  const bs = document.querySelectorAll("[data-compteur-messages]");
  if (!bs.length) return;
  try {
    const { supabase } = await import("./donnees.js");
    const { data } = await supabase.rpc("mes_conversations");
    const n = (data || []).reduce((s, c) => s + (Number(c.non_lus) || 0), 0);
    bs.forEach(b => { b.textContent = n > 99 ? "99+" : String(n); b.hidden = !n; });
  } catch { /* hors ligne : pas de compteur */ }
}

/** Rubrique de « Ma société » affichée (societe.js) : « Société » ou « Mes effectifs » s'allume. */
addEventListener("cleaneroo:rubrique-societe", e => {
  rubriqueSocieteMenu = e.detail?.id || "tableau";
  if (document.body.classList.contains("avec-menu") && typeCourant === "cleaneur") dispatchEvent(new CustomEvent("cleaneroo:sous-onglet", { detail: { id: rubriqueCourante("cleaneur") || "societe" } }));
});

/** Changement de rubrique dans une page d'espace (sous-onglets.js) : les onglets suivent. */
addEventListener("cleaneroo:sous-onglet", e => {
  if (!document.body.classList.contains("avec-menu")) return;
  const entrees = entreesMenu(typeCourant);
  const sous = e.detail?.id;
  // Une société de nettoyage découverte après coup : l'onglet « Société » apparaît.
  if (typeCourant === "cleaneur" && sous && !document.querySelector('.barre-onglets [data-sous-menu="societe"]') && aUneSociete()) {
    rendreMenuLateral(typeCourant); return;
  }
  const actif = entreeActive(entrees, location.hash, sous);
  document.querySelectorAll(".menu-lateral nav:not(.menu-secondaire) a, .barre-onglets a").forEach(l => {
    const dansBarre = !!l.closest(".barre-onglets");   // en bas, pas de « Mes effectifs » : « Société » reste allumé
    const oui = !!actif && l.getAttribute("href") === actif[0] && (l.dataset.sousMenu || "") === (actif[3] || "")
      && ((dansBarre && !l.dataset.rubriqueMenu) || (l.dataset.rubriqueMenu || "") === (actif[4] || ""));
    l.classList.toggle("actif", oui); oui ? l.setAttribute("aria-current", "page") : l.removeAttribute("aria-current");
  });
});

/** Clavier ouvert sur téléphone : la barre d'onglets se cache (comme l'app). */
addEventListener("focusin", e => { if (e.target.matches?.("input:not([type=checkbox]):not([type=radio]), textarea, select")) document.body.classList.add("clavier-ouvert"); });
addEventListener("focusout", () => setTimeout(() => {
  if (!document.activeElement?.matches?.("input:not([type=checkbox]):not([type=radio]), textarea, select")) document.body.classList.remove("clavier-ouvert");
}, 50));
