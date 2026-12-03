// Pilote de démo (3 décembre 2026, partie 1 de la refonte de la démo) : page /demo.html, réservée aux administrateurs.
//  - Sommaire : les 7 espaces en grandes cartes, avec la liste de leurs écrans (demo-ecrans.js, tirée des vrais menus) ;
//  - barre de démo toujours visible : espace, situation, appareil, langue, réservations, Sommaire, Mur d'écrans, Remettre à zéro, Quitter ;
//  - écran : le site dans un cadre à la taille de l'appareil choisi ;
//  - mur d'écrans : 2 à 4 espaces côte à côte, qui partagent la même base fictive (une réservation du client apparaît chez le Cleaner).
// Les cadres ouvrent le site en mode démo (demo.js) : aucune donnée réelle n'est lue ni écrite. Cette page garde la vraie session
// uniquement pour vérifier que la personne est administrateur.
import { supabase } from "./donnees.js";
import { tr, LANGUES } from "./langue.js";
import { icone } from "./icones.js";
import { SITUATIONS } from "./demo.js";
import { ESPACES_DEMO, espaceDemo, ecransEspace, adresseEcran, APPAREILS, photoEspace } from "./demo-ecrans.js";

const CLE_ETAT = "cleaneroo-pilote";
const racine = document.getElementById("pilote");
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function lireEtat() {
  let e = {}; try { e = JSON.parse(sessionStorage.getItem(CLE_ETAT) || "{}") || {}; } catch { /* rien */ }
  return { vue: "sommaire", espace: "particulier", situation: "actif", appareil: "ordinateur", ecran: null, mur: ["particulier", "cleaneur"], ...e };
}
let etat = lireEtat();
const sauver = () => { try { sessionStorage.setItem(CLE_ETAT, JSON.stringify(etat)); } catch { /* rien */ } };
const langueCadres = () => { try { return sessionStorage.getItem("demo:cleaneroo-langue") || "fr"; } catch { return "fr"; } };
const reservationsOuvertes = () => { try { return sessionStorage.getItem("cleaneroo-demo-resa") === "ouvertes"; } catch { return false; } };

/* ------------------------------------------------------------------ Barre de démo */
function barre() {
  const options = (liste, choisi) => liste.map(([v, n]) => `<option value="${v}" ${v === choisi ? "selected" : ""}>${esc(tr(n))}</option>`).join("");
  return `<header class="pd-barre">
    <a class="pd-marque" href="#" data-sommaire><img src="/assets/img/logo-marque.svg?v=3" alt="">CLEANEROO <span class="pd-pastille">${tr("Démo")}</span></a>
    <label class="pd-champ">${tr("Espace")}<select data-choix-espace>${options(ESPACES_DEMO.map(e => [e.type, e.nom]), etat.espace)}</select></label>
    <label class="pd-champ">${tr("Situation")}<select data-choix-situation>${options(Object.entries(SITUATIONS).map(([k, s]) => [k, s.nom]), etat.situation)}</select></label>
    <div class="pd-champ">${tr("Appareil")}<div class="pd-groupe" role="group" aria-label="${esc(tr("Appareil"))}">${Object.entries(APPAREILS).map(([k, a]) =>
      `<button type="button" data-appareil="${k}" class="${k === etat.appareil ? "choisi" : ""}" title="${esc(tr(a.nom))}">${icone(a.icone)}<span>${tr(a.nom)}</span></button>`).join("")}</div></div>
    <div class="pd-champ">${tr("Langue")}<div class="pd-groupe" role="group" aria-label="${esc(tr("Langue"))}">${Object.entries(LANGUES).map(([k, l]) =>
      `<button type="button" data-langue-cadres="${k}" class="${k === langueCadres() ? "choisi" : ""}" title="${esc(l.nom)}"><span class="drapeau">${l.drapeau}</span>${k.toUpperCase()}</button>`).join("")}</div></div>
    <div class="pd-champ">${tr("Réservations")}<div class="pd-groupe" role="group">
      <button type="button" data-resa="fermees" class="${reservationsOuvertes() ? "" : "choisi"}">${tr("Fermées")}</button>
      <button type="button" data-resa="ouvertes" class="${reservationsOuvertes() ? "choisi" : ""}">${tr("Ouvertes")}</button></div></div>
    <nav class="pd-actions">
      <button type="button" class="pd-bouton ${etat.vue === "sommaire" ? "choisi" : ""}" data-sommaire>${icone("menu")}${tr("Sommaire")}</button>
      <button type="button" class="pd-bouton ${etat.vue === "mur" ? "choisi" : ""}" data-vue-mur>${icone("agrandir")}${tr("Mur d'écrans")}</button>
      <button type="button" class="pd-bouton" data-zero>${icone("repeter")}${tr("Remettre à zéro")}</button>
      <button type="button" class="pd-bouton sortie" data-quitter>${tr("Quitter la démo")}</button>
    </nav></header>`;
}

/* ------------------------------------------------------------------ Sommaire */
function sommaire() {
  return `<section class="pd-intro"><h1>${tr("Sommaire de la démo")}</h1>
    <p class="muet">${tr("Mettez-vous à la place de chaque utilisateur : choisissez un espace, puis un écran. Les données sont fictives, rien n'est enregistré.")}
    ${tr("Situation affichée :")} <b>${esc(tr(SITUATIONS[etat.situation].nom))}</b> · ${esc(tr(SITUATIONS[etat.situation].detail))}.</p></section>
    <div class="pd-grille">${ESPACES_DEMO.map(e => `<article class="pd-espace">
      <a class="pd-photo" href="#" data-ouvrir="${e.type}" style="--photo:url('${photoEspace(e.type)}')"><h2><span class="tuile" style="--couleur:${e.couleur}">${icone(e.icone)}</span>${esc(tr(e.nom))}</h2></a>
      <div class="pd-texte"><p>${esc(tr(e.phrase))}</p>
        <div class="pd-ecrans">${ecransEspace(e.type).map((x, i) => `<button type="button" data-ecran="${e.type}" data-i="${i}">${icone(x.icone)}${esc(tr(x.nom))}</button>`).join("")}</div>
        <button type="button" class="bouton pd-ouvrir" data-ouvrir="${e.type}">${tr("Ouvrir cet espace")} ›</button></div></article>`).join("")}</div>`;
}

/* ------------------------------------------------------------------ Cadres */
/** Cadre d'un écran : la page à la taille de l'appareil, réduite pour tenir dans la largeur et la hauteur disponibles. */
function cadre(type, ecran, largeurDispo, hauteurDispo) {
  const a = APPAREILS[etat.appareil];
  const echelle = Math.min(1, largeurDispo / a.largeur, hauteurDispo / a.hauteur);
  const l = Math.round(a.largeur * echelle), h = Math.round(a.hauteur * echelle);
  return `<div class="pd-cadre pd-app-${etat.appareil}" style="width:${l}px;height:${h}px">
    <iframe data-cadre="${type}" title="${esc(tr(espaceDemo(type).nom))}" src="${esc(adresseEcran(type, etat.situation, ecran))}"
      style="width:${a.largeur}px;height:${a.hauteur}px;transform:scale(${echelle})"></iframe></div>`;
}
const hauteurUtile = () => Math.max(320, innerHeight - (document.querySelector(".pd-barre")?.offsetHeight || 80) - 110);

function vueEcran() {
  const e = espaceDemo(etat.espace), ecrans = ecransEspace(e.type);
  const choisi = ecrans.find(x => etat.ecran && x.route === etat.ecran.route && (x.onglet || null) === (etat.ecran.onglet || null));
  const ecran = choisi || etat.ecran || ecrans[0];
  return `<div class="pd-ecran-titre"><h1>${esc(tr(e.nom))}</h1>
      <label class="pd-champ" style="color:var(--texte2)">${tr("Écran")}<select data-choix-ecran style="color:var(--texte);background:#fff;border-color:var(--separateur)">
        ${!choisi && etat.ecran ? `<option selected>${esc(etat.ecran.route)}</option>` : ""}
        ${ecrans.map((x, i) => `<option value="${i}" ${x === choisi ? "selected" : ""}>${esc(tr(x.nom))}</option>`).join("")}</select></label></div>
    <div class="pd-scene">${cadre(e.type, ecran, racine.clientWidth - 44, hauteurUtile())}</div>`;
}

function vueMur() {
  const choix = ESPACES_DEMO.map(e => `<label><input type="checkbox" data-mur="${e.type}" ${etat.mur.includes(e.type) ? "checked" : ""}> ${esc(tr(e.nom))}</label>`).join("");
  const n = etat.mur.length, colonne = (racine.clientWidth - 44 - (n - 1) * 16) / n;
  return `<section class="pd-intro"><h1>${tr("Mur d'écrans")}</h1><p class="muet">${tr("Choisissez 2 à 4 espaces. Ils partagent les mêmes données fictives : une réservation faite par le client apparaît chez le Cleaner.")}</p></section>
    <div class="pd-mur-choix">${choix}</div>
    <div class="pd-mur" style="grid-template-columns:repeat(${n}, minmax(0, 1fr))">${etat.mur.map(t => `<div class="pd-tuile-mur">
      <header><b><i style="--couleur:${espaceDemo(t).couleur}"></i>${esc(tr(espaceDemo(t).nom))}</b>
        <button type="button" class="pd-bouton" data-agrandir="${t}">${icone("agrandir")}${tr("Agrandir")}</button></header>
      <div class="pd-scene">${cadre(t, null, colonne, hauteurUtile() - 70)}</div></div>`).join("")}</div>`;
}

/* ------------------------------------------------------------------ Affichage et actions */
function afficher() {
  sauver();
  racine.innerHTML = barre() + `<div class="pd-corps"></div>`;   // la barre d'abord : sa hauteur sert à dimensionner les cadres
  racine.querySelector(".pd-corps").innerHTML = etat.vue === "ecran" ? vueEcran() : etat.vue === "mur" ? vueMur() : sommaire();
  document.title = `${tr("Démo")} · ${tr(espaceDemo(etat.espace).nom)} · Cleaneroo`;
}
const rechargerCadres = () => racine.querySelectorAll("iframe[data-cadre]").forEach(f => { try { f.contentWindow.location.reload(); } catch { f.src = f.src; } });
/** Écran affiché dans un cadre (pour « Agrandir ») : son adresse actuelle, onglet compris. */
function ecranDuCadre(type) {
  const f = racine.querySelector(`iframe[data-cadre="${type}"]`);
  try {
    const l = f.contentWindow.location, route = l.hash || "#/";
    const m = route.match(/^#\/compte\/([a-z]+)/);
    const onglet = m ? f.contentWindow.sessionStorage.getItem(`demo:${type}:cleaneroo-sous-onglet-${m[1]}`) : null;
    return { route, onglet, espaceOnglet: onglet ? m[1] : null, nom: route };
  } catch { return null; }
}

function brancher() {
  racine.addEventListener("click", e => {
    const b = e.target.closest("button, a"); if (!b) return;
    if (b.hasAttribute("data-sommaire")) { e.preventDefault(); etat.vue = "sommaire"; afficher(); return; }
    if (b.dataset.ouvrir) { e.preventDefault(); etat = { ...etat, vue: "ecran", espace: b.dataset.ouvrir, ecran: null }; afficher(); return; }
    if (b.dataset.ecran) { etat = { ...etat, vue: "ecran", espace: b.dataset.ecran, ecran: ecransEspace(b.dataset.ecran)[+b.dataset.i] }; afficher(); return; }
    if (b.dataset.appareil) { etat.appareil = b.dataset.appareil; afficher(); return; }
    if (b.dataset.langueCadres) { try { sessionStorage.setItem("demo:cleaneroo-langue", b.dataset.langueCadres); } catch { /* rien */ } afficher(); return; }
    if (b.dataset.resa) { try { sessionStorage.setItem("cleaneroo-demo-resa", b.dataset.resa); } catch { /* rien */ } afficher(); return; }
    if (b.hasAttribute("data-vue-mur")) { etat.vue = "mur"; afficher(); return; }
    if (b.dataset.agrandir) { etat = { ...etat, vue: "ecran", espace: b.dataset.agrandir, ecran: ecranDuCadre(b.dataset.agrandir) }; afficher(); return; }
    if (b.hasAttribute("data-zero")) {
      if (!confirm(tr("Remettre la démo à zéro ? Les actions faites dans la démo (réservations, logements…) seront effacées."))) return;
      try { Object.keys(sessionStorage).filter(k => (k.startsWith("demo-") || k.startsWith("demo:")) && k !== "demo:cleaneroo-langue").forEach(k => sessionStorage.removeItem(k)); } catch { /* rien */ }
      afficher(); return;
    }
    if (b.hasAttribute("data-quitter")) {
      try { Object.keys(sessionStorage).filter(k => k.startsWith("demo") || k.startsWith("cleaneroo-demo") || k === CLE_ETAT).forEach(k => sessionStorage.removeItem(k)); } catch { /* rien */ }
      location.assign("/gestion.html");
    }
  });
  racine.addEventListener("change", e => {
    const t = e.target;
    if (t.matches("[data-choix-espace]")) { etat = { ...etat, espace: t.value, ecran: null, vue: etat.vue === "mur" ? "mur" : "ecran" };
      if (etat.vue === "mur" && !etat.mur.includes(t.value)) etat.mur = [t.value, ...etat.mur].slice(0, 4); afficher(); }
    if (t.matches("[data-choix-situation]")) { etat.situation = t.value; afficher(); }
    if (t.matches("[data-choix-ecran]")) { etat.ecran = ecransEspace(etat.espace)[+t.value] || null; afficher(); }
    if (t.matches("[data-mur]")) {
      const liste = [...racine.querySelectorAll("[data-mur]:checked")].map(x => x.dataset.mur);
      if (liste.length < 2 || liste.length > 4) { t.checked = !t.checked; alert(tr("Choisissez entre 2 et 4 espaces.")); return; }
      etat.mur = liste; afficher();
    }
  });
  let attente = null;
  addEventListener("resize", () => { clearTimeout(attente); attente = setTimeout(() => { if (etat.vue !== "sommaire") afficher(); }, 300); });
}

/* ------------------------------------------------------------------ Accès : administrateurs seulement */
async function demarrer() {
  const { data: admin } = await supabase.rpc("est_admin").catch(() => ({ data: false }));
  if (!admin) {
    racine.innerHTML = `<div class="pd-message"><h1>${tr("Réservé aux administrateurs")}</h1>
      <p class="muet">${tr("La démo s'ouvre depuis le back-office, avec un compte administrateur.")}</p>
      <a class="bouton" href="/gestion.html">${tr("Aller au back-office")}</a></div>`;
    return;
  }
  brancher();
  afficher();
}
demarrer();
