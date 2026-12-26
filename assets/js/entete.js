// En-tête du site : liens adaptés au visiteur ou au type de compte (Particulier, Pro, Cleaneur, administration),
// un seul bouton de compte une fois connecté. Même organisation que le menu de l'application.
// Le dernier profil connu est gardé sur l'appareil : l'en-tête s'affiche tout de suite, sans clignoter.
import { tr, traduire } from "./langue.js";
import { majCloche } from "./notifications.js";
import { icone } from "./icones.js";
import { modeCleaneur, boutonMode, basculeVisiteur, brancherBascule, profilsDe, ESPACES_CLIENT } from "./mode.js";
import { rendreMenuLateral } from "./menu-lateral.js";

const CLE = "cleaneroo-moi";
/** Pages fixes (villes, calculateur…) : les liens repartent vers l'accueil du site. */
const base = () => (/^\/(index\.html)?$/.test(location.pathname) ? "" : "/");

export function profilMemorise() {
  try { return JSON.parse(localStorage.getItem(CLE) || "null"); } catch { return null; }
}
export function memoriserProfil(p) {
  try {
    if (p) localStorage.setItem(CLE, JSON.stringify({ id: p.id || "", prenom: p.prenom || "", role: p.role || "client", espace: p.espace || "particulier", statuts: p.statuts || [], abonnePro: (!!p.abonnement_pro && p.abonnement_pro !== "aucun") || (!!p.offre_conciergerie_fin && new Date(p.offre_conciergerie_fin) > new Date()), secteur: p.secteur || "", aSiret: !!p.siret, salarieSociete: !!p.employeur_id }));
    else localStorage.removeItem(CLE);
  } catch { /* navigation privée */ }
}

/** Type d'espace d'un profil : "visiteur", "particulier", "pro", "cleaneur" ou "admin". */
export function typeEspace(p) {
  if (!p) return "visiteur";
  if (p.role === "admin") return "admin";
  return ["particulier", "entreprise", "pro", "hotellerie", "cleaneur"].includes(p.espace) ? p.espace : "particulier";
}

const LIENS = {
  visiteur: [["#/prestations", "Prestations"], ["#/estimer", "Estimer mon prix"], ["#/carte", "Près de chez vous"], ["#/comment-ca-marche", "Comment ça marche"], ["#/sans-siret", "Travailler sans SIRET"], ["#/qui-sommes-nous", "Qui sommes-nous ?"]],
  // Visiteur en mode Cleaneur : l'interface ne parle que du métier de Cleaneur.
  visiteurCleaneur: [["#/mode-cleaneur", "Devenir Cleaneur"], ["#/sans-siret", "Travailler sans SIRET"], ["#/comment-ca-marche", "Comment ça marche"], ["#/qui-sommes-nous", "Qui sommes-nous ?"]],
  // L'essentiel, selon l'espace ouvert ; on change d'espace depuis le bouton du compte (à droite).
  // 01/12/2026 : mêmes mots que l'app iPhone (Réservations, Adresses et sites, Logements, Mon compte).
  particulier: [["#/tableau", "Accueil"], ["#/mes-demandes", "Réservations"], ["#/messages", "Messages"], ["#/compte/particulier", "Mon compte"]],
  entreprise: [["#/compte/entreprise", "Accueil"], ["#/mes-demandes", "Réservations"], ["#/messages", "Messages"], ["#/mes-biens", "Adresses et sites"]],
  hotellerie: [["#/compte/hotellerie", "Pilotage"], ["#/mes-demandes", "Réservations"], ["#/mes-biens", "Hébergements"]],
  pro: [["#/compte/pro", "Aujourd'hui"], ["#/mes-demandes", "Réservations"], ["#/mes-biens", "Logements"]],
  cleaneur: [["#/compte/cleaneur", "Accueil"], ["#/messages", "Messages"], ["#/comment-ca-marche", "Comment ça marche"]],
  admin: [["gestion.html", "Tableau de bord"], ["#/compte/cleaneur", "Missions"], ["#/mes-demandes", "Mes prestations"], ["#/mes-biens", "Mes biens"]],
};
const NOM_ESPACE = { particulier: "Espace Particulier", entreprise: "Espace Pro", pro: "Espace Conciergerie", hotellerie: "Espace Hôtel ou camping", cleaneur: "Espace Cleaner", admin: "Administration" };

/** Raccourcis du menu du compte (clic sur le prénom, 02/12/2026, Vincent) : [lien, nom, icône]. */
function raccourcisCompte(type) {
  if (type === "admin") return [["gestion.html", "Back-office", "equipe"]];
  if (type === "cleaneur") return [["#/compte/cleaneur", "Mes missions", "calendrier"], ["#/messages", "Messages", "message"], ["#/compte", "Mon compte", "equipe"]];
  return [["#/mes-demandes", "Réservations", "calendrier"], ["#/messages", "Messages", "message"], [type === "particulier" ? "#/compte/particulier" : "#/compte", "Mon compte", "equipe"]];
}
/** Ouvre / ferme le menu du compte ; dans le menu des téléphones, le prénom reste un simple lien vers le compte. */
function brancherMenuCompte(actions) {
  const puce = actions.querySelector(".compte-deroulant .puce-compte"), menu = actions.querySelector(".menu-compte");
  if (!puce || !menu) return;
  const fermer = () => { menu.hidden = true; puce.setAttribute("aria-expanded", "false"); };
  puce.addEventListener("click", e => {
    if (puce.closest(".nav-compte")) return;
    e.preventDefault();
    const ouvrir = menu.hidden;
    menu.hidden = !ouvrir; puce.setAttribute("aria-expanded", String(ouvrir));
  });
  menu.addEventListener("click", e => { if (e.target.closest("a")) fermer(); });
  document.addEventListener("click", e => { if (!e.target.closest(".compte-deroulant")) fermer(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !menu.hidden) { fermer(); puce.focus(); } });
  menu.querySelector(".deconnexion-entete")?.addEventListener("click", async () => {
    fermer();
    const { deconnecter } = await import("./donnees.js");
    await deconnecter().catch(() => null);
    memoriserProfil(null);
    // 09/12/2026 (Vincent : « je suis déconnecté, mais toujours affiché en haut à droite ») : déjà sur le site, changer seulement
    // l'adresse ne rechargeait rien et l'en-tête gardait le compte. En-tête vidé tout de suite, puis page rechargée sans aucun état.
    rendreEntete(null);
    location.replace("/#/");
    location.reload();
  });
}

/** Page d'accueil de chaque espace : son tableau de bord (logo, arrivée après connexion, cleaneroo.fr ouvert par un compte connecté). */
const ACCUEIL_ESPACE = { visiteur: "#/", particulier: "#/tableau", entreprise: "#/compte/entreprise", pro: "#/compte/pro", hotellerie: "#/compte/hotellerie", cleaneur: "#/compte/cleaneur", admin: "#/tableau" };
/** Espace affiché pour ce profil, selon le mode Cleaneur / client. */
function typeAffiche(p, type = typeEspace(p), cleaneur = modeCleaneur()) {
  // 27/11/2026 (Michael) : l'espace vient du profil ; le mode (client / Cleaneur) ne compte que pour un double profil (mode.js).
  if (type === "visiteur" || type === "admin") return type;
  const x = profilsDe(p);
  if (x.cleaneur && (cleaneur || !x.client)) return "cleaneur";
  return ESPACES_CLIENT.includes(type) ? type : (p?.statuts || []).find(s => ESPACES_CLIENT.includes(s)) || "particulier";
}
/** Tableau de bord du compte (26/11/2026, retour de Michael : après la connexion, le client arrive chez lui, pas sur l'accueil du site). */
export const accueilDuCompte = p => ACCUEIL_ESPACE[typeAffiche(p)] || "#/";

/** Remplit la navigation et les actions de l'en-tête pour ce profil (null = visiteur). */
export function rendreEntete(p) {
  const nav = document.querySelector(".entete .nav"), actions = document.querySelector(".entete .actions-compte");
  if (!nav || !actions) return;
  let type = typeEspace(p);
  const b = base();
  // Mode Cleaneur / mode client (mode.js) : premier passage → déduit de l'espace ouvert.
  const cleaneur = modeCleaneur();
  document.body.classList.toggle("mode-cleaneur", cleaneur);
  type = typeAffiche(p, type, cleaneur);
  const lien = ([href, nom]) => `<a href="${href.startsWith("#") ? b + href : (b ? "/" : "") + href}"${href === "#/sans-siret" ? ' class="lien-vedette"' : ""}>${href === "#/sans-siret" ? '<i class="point-vedette" aria-hidden="true"></i>' : ""}${nom}</a>`;
  const initiale = (p?.prenom || "?").trim().charAt(0).toUpperCase() || "?";
  const html = type === "visiteur"
    ? `${boutonMode()}<a class="lien-connexion" href="${b}#/compte">Se connecter</a><a class="bouton bouton-entete" href="${b}${cleaneur ? "#/compte/cleaneur" : "#/compte/creer"}">Créer mon espace</a>`
    : `${["particulier", "entreprise", "pro", "hotellerie"].includes(type) ? `<a class="bouton bouton-entete" href="${b}#/reserver${type === "pro" ? "/rental" : type === "entreprise" ? "/office" : type === "hotellerie" ? "/hospitality" : ""}">Réserver</a>` : ""}
       ${type !== "admin" ? boutonModeEntete() : ""}<a class="cloche" href="${b}#/messages" title="${tr("Messages")}" aria-label="${tr("Messages")}">${icone("message")}</a>
       <a class="cloche" href="${b}#/notifications" title="${tr("Notifications")}" aria-label="${tr("Notifications")}">${icone("cloche")}<span class="pastille-cloche pastille-cloche-notifs" hidden></span></a>
       <span class="compte-deroulant"><a class="puce-compte" href="${b}#/compte" title="${tr("Mon espace")}" aria-haspopup="menu" aria-expanded="false"><span class="avatar">${initiale}</span><span class="qui"><b>${p.prenom || tr("Mon espace")}</b><small>${type === "cleaneur" && p.societe_equipe ? "Entreprise de nettoyage" : NOM_ESPACE[type]}</small></span><span class="fleche-compte" aria-hidden="true">▾</span></a>
       <span class="menu-compte" role="menu" hidden>${raccourcisCompte(type).map(([h, nom, ico]) => `<a role="menuitem" href="${h.startsWith("#") ? b + h : (b ? "/" : "") + h}">${icone(ico)}<span>${nom}</span></a>`).join("")}
         <button type="button" role="menuitem" class="deconnexion-entete">${icone("cadenas")}<span>Se déconnecter</span></button></span></span>`;
  actions.innerHTML = html;
  brancherMenuCompte(actions);
  // Visiteur : interrupteur « Cleaner » à côté de « Être rappelé », visible même quand le menu est replié (01/12/2026).
  const ae = document.querySelector(".entete .actions-entete");
  if (ae) {
    let s = ae.querySelector(".place-bascule");
    if (!s) { s = document.createElement("div"); s.className = "place-bascule"; ae.prepend(s); }
    s.innerHTML = type === "visiteur" ? basculeVisiteur() : "";
    traduire(s);
  }
  // Téléphone : le panneau du menu reprend les liens puis le compte.
  // Plusieurs statuts (ex. Cleaneur et Particulier) : un lien direct vers chaque autre espace.
  const autres = type === "admin" || type === "visiteur" ? [] : (p.statuts || []).filter(x => x !== type && NOM_ESPACE[x]).map(x => [`#/compte/${x}`, NOM_ESPACE[x]]);
  nav.innerHTML = [...LIENS[type === "visiteur" && cleaneur ? "visiteurCleaneur" : type], ...autres].map(lien).join("") + `<div class="nav-compte">${html}</div>`;
  // Logo : une fois connecté, il ramène à son espace (et non à la page d'accueil du site, toujours accessible depuis « Mon suivi »).
  const accueil = ACCUEIL_ESPACE[type] || "#/";
  document.querySelectorAll(".entete .marque").forEach(m => { m.setAttribute("href", b + accueil); m.setAttribute("aria-label", type === "visiteur" ? tr("Cleaneroo, accueil") : tr("Mon espace")); });
  document.body.dataset.espace = type;
  document.body.classList.toggle("acces-cleaneur", type === "cleaneur" && cleaneur);
  traduire(nav); traduire(actions);
  espaceCourant = type;
  marquerActif();
  if (type !== "visiteur") majCloche().catch(() => null);
}

let espaceCourant = "visiteur";
/** Espace « Salarié à domicile » (CESU et TESE, 23/12/2026) : ouvert dès qu'on est sur #/emploi-cesu côté salarié ; Messages,
 *  Notifications et Aide gardent cet espace s'ils ont été ouverts depuis lui ; toute autre page d'espace le referme. */
function espaceSalarie() {
  if (espaceCourant === "visiteur" || espaceCourant === "admin") return false;
  const [route, param] = location.hash.replace(/^#\/?/, "").split("?")[0].split("/");
  let oui = null;
  if (route === "emploi-cesu") oui = !["employeur", "inscription", "preinscription"].includes(param);
  else if (["compte", "tableau", "mes-demandes", "mes-biens", "reserver", "favoris", "emploi-tese"].includes(route) || route === "") oui = false;
  try {
    if (oui === null) return sessionStorage.getItem("cleaneroo-espace-salarie") === "1";
    sessionStorage.setItem("cleaneroo-espace-salarie", oui ? "1" : "0");
  } catch { /* stockage indisponible */ }
  return !!oui;
}
/** Lien de la page en cours mis en valeur (en-tête et menu latéral). */
export function marquerActif() {
  rendreMenuLateral(espaceSalarie() ? "salarie" : espaceCourant, NOM_ESPACE[espaceCourant]);
  const ici = location.hash.split("/").slice(0, 3).join("/") || "#/";
  document.querySelectorAll(".entete .nav a").forEach(a => {
    const h = a.getAttribute("href").replace(/^\//, "");
    a.classList.toggle("actif", h === ici || (h.length > 2 && ici.startsWith(h)));
  });
}

/** Menu des téléphones : ouvre / ferme le panneau (navigation et compte). */
export function brancherBurger() {
  const burger = document.querySelector(".entete .burger"), entete = document.querySelector(".entete");
  if (!burger || burger.dataset.branche) return;
  burger.dataset.branche = "1";
  // Panneau latéral (01/12/2026, Vincent) : le menu glisse depuis la gauche ; le reste de la page reste visible, assombri.
  const voile = document.createElement("div");
  voile.className = "voile-menu"; voile.setAttribute("aria-hidden", "true");
  entete.after(voile);
  const fermer = () => { entete.classList.remove("menu-ouvert"); burger.setAttribute("aria-expanded", "false"); document.body.classList.remove("sans-defilement"); };
  burger.addEventListener("click", () => {
    const ouvert = entete.classList.toggle("menu-ouvert");
    burger.setAttribute("aria-expanded", String(ouvert));
    document.body.classList.toggle("sans-defilement", ouvert);
  });
  voile.addEventListener("click", fermer);
  addEventListener("keydown", e => { if (e.key === "Escape" && entete.classList.contains("menu-ouvert")) { fermer(); burger.focus(); } });
  entete.addEventListener("click", e => {
    if (e.target.closest(".nav a, .actions-compte a")) fermer();
  });
}

// Premier affichage : le dernier profil connu (corrigé dès que le compte est relu).
rendreEntete(profilMemorise());
brancherBurger();
brancherBascule();   // aussi sur les pages statiques (villes, /cleaneur/), qui n'ont pas app.js
addEventListener("hashchange", marquerActif);

/** Menu replié quand les liens ne tiennent pas dans la largeur (au-dessus de 1280 px, la règle CSS ne suffit pas :
 *  bascule de mode, « Être rappelé » et textes traduits plus longs). Mesure à chaque rendu et redimensionnement. */
export function ajusterEntete() {
  const entete = document.querySelector(".entete"), nav = entete?.querySelector(".nav"), droite = entete?.querySelector(".actions-entete");
  if (!entete || !nav || !droite) return;
  entete.classList.remove("compacte", "serre");
  if (innerWidth <= 1280) return;
  const deborde = () => {
    const liens = [...nav.querySelectorAll(":scope > a")].filter(a => a.getBoundingClientRect().width);
    const fin = Math.max(0, ...liens.map(a => a.getBoundingClientRect().right));
    const debut = Math.min(...[...droite.children].filter(x => x.getBoundingClientRect().width).map(x => x.getBoundingClientRect().left), droite.getBoundingClientRect().left);
    return fin > debut - 8;
  };
  if (!deborde()) return;
  entete.classList.add("serre");          // 1er palier : « Être rappelé » en bouton rond, liens resserrés
  if (!deborde()) return;
  entete.classList.remove("serre");
  entete.classList.add("compacte");       // 2e palier : menu replié
}
let attenteEntete = 0;
addEventListener("resize", () => { cancelAnimationFrame(attenteEntete); attenteEntete = requestAnimationFrame(ajusterEntete); });
document.fonts?.ready.then(ajusterEntete).catch(() => null);
new MutationObserver(() => { cancelAnimationFrame(attenteEntete); attenteEntete = requestAnimationFrame(ajusterEntete); })
  .observe(document.querySelector(".entete") || document.body, { childList: true, subtree: true, characterData: true });

/** Compte à un seul profil : la pastille « Devenir Cleaner » / « Réserver pour moi » est posée par majPastilleMode (mode.js) dans
 *  la barre d'actions ; on ne la remet pas ici, sinon elle apparaît deux fois (02/12/2026, retour de Vincent). */
function boutonModeEntete() {
  const html = boutonMode();
  return html.includes("pastille-espace") ? "" : html;
}
