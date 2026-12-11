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
import { ESPACES_DEMO, espaceDemo, ecransEspace, adresseEcran, APPAREILS, photoEspace,
  notificationsPour, emailsPour, ETAPES_SUIVI, messagesEtape } from "./demo-ecrans.js";
import { baseDemo } from "./demo.js";
import { TYPES_PROBLEMES, LANGUES_CONTROLE, nombreControles, lancerControle, resumeRapport, sauverRapport, lireRapport } from "./demo-controle.js";
import { arene, plongee } from "./demo-arene.js";   // l'arène en tête du sommaire (10/12/2026)

const CLE_ETAT = "cleaneroo-pilote";
const racine = document.getElementById("pilote");
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function lireEtat() {
  let e = {}; try { e = JSON.parse(sessionStorage.getItem(CLE_ETAT) || "{}") || {}; } catch { /* rien */ }
  return { vue: "sommaire", espace: "particulier", situation: "actif", appareil: innerWidth < 760 ? "telephone" : "ordinateur", ecran: null, mur: ["particulier", "cleaneur"], ...e };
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
      <button type="button" class="pd-bouton ${etat.vue === "messages" ? "choisi" : ""}" data-vue="messages">${icone("cloche")}${tr("Messages automatiques")}</button>
      <button type="button" class="pd-bouton ${etat.vue === "suivi" ? "choisi" : ""}" data-vue="suivi">${icone("repeter")}${tr("Réservation suivie")}</button>
      <button type="button" class="pd-bouton ${etat.vue === "controle" ? "choisi" : ""}" data-vue="controle">${icone("recherche")}${tr("Contrôle des écrans")}</button>
      <button type="button" class="pd-bouton" data-zero>${icone("repeter")}${tr("Remettre à zéro")}</button>
      <button type="button" class="pd-bouton sortie" data-quitter>${tr("Quitter la démo")}</button>
    </nav></header>`;
}

/* ------------------------------------------------------------------ Sommaire */
let arScan = false, arMinuteur = null, arAvant = null;
/** Mode présentation de l'arène : l'espace suivant toutes les 5 secondes, tant que le sommaire est affiché. */
function presentationArene(on) {
  clearInterval(arMinuteur); etat.presentation = on;
  if (on) arMinuteur = setInterval(() => { if (etat.vue !== "sommaire" || !etat.presentation) return presentationArene(false); etat.arene = (etat.arene || 0) + 1; afficher(); }, 5000);
}
function sommaire() {
  const avant = arAvant; arAvant = etat.arene || 0;
  return arene({ i: etat.arene || 0, avant, rapport: controle.rapport, presentation: !!etat.presentation, scan: !!arScan }) + `<section class="pd-intro"><h1>${tr("Sommaire de la démo")}</h1>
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
  if (etat.plonge) {   // arrivée depuis l'arène : la vraie page au centre de l'arène (étape 2)
    const large = racine.clientWidth > 1100, telephone = racine.clientWidth < 760;
    const largeur = racine.clientWidth - 44 - (telephone ? 0 : 96) - (large ? 300 : 0) - 40;
    const entete = `<div class="pd-ecran-titre ar-entete"><label class="pd-champ">${tr("Écran")}<select data-choix-ecran>
        ${!choisi && etat.ecran ? `<option selected>${esc(etat.ecran.route)}</option>` : ""}
        ${ecrans.map((x, i) => `<option value="${i}" ${x === choisi ? "selected" : ""}>${esc(tr(x.nom))}</option>`).join("")}</select></label>
      <button type="button" class="ar-second" data-note="${e.type}">${icone("document")} ${tr("Note sur cet écran")}</button></div>`;
    const autre = etat.comparer && etat.comparer !== e.type ? espaceDemo(etat.comparer) : null;
    const choixAutre = `<label class="pd-champ">${tr("Comparer avec")}<select data-comparer>${autre ? "" : `<option value="" selected>${tr("Choisir un espace")}</option>`}
      ${ESPACES_DEMO.filter(x => x.type !== e.type).map(x => `<option value="${x.type}" ${autre && x.type === autre.type ? "selected" : ""}>${esc(tr(x.nom))}</option>`).join("")}</select></label>
      ${autre ? `<button type="button" class="ar-second" data-comparer-fin>${tr("Fermer la comparaison")}</button>` : ""}`;
    const entete2 = entete.replace("</div>", `${choixAutre}</div>`);
    if (autre) {   // mode Comparer : les deux vraies pages côte à côte (les épingles restent sur celle de gauche)
      const l2 = telephone ? largeur : (largeur - 16) / 2;
      return plongee({ type: e.type, rapport: controle.rapport, ecran, entete: entete2,
        cadre: cadre(e.type, ecran, l2, hauteurUtile() - 110), comparer: { type: autre.type, nom: tr(autre.nom), cadre: cadre(autre.type, null, l2, hauteurUtile() - 110) } });
    }
    return plongee({ type: e.type, rapport: controle.rapport, ecran, entete: entete2, cadre: cadre(e.type, ecran, largeur, hauteurUtile() - 70) });
  }
  return `<div class="pd-ecran-titre"><h1>${esc(tr(e.nom))}</h1>
      <label class="pd-champ" style="color:var(--texte2)">${tr("Écran")}<select data-choix-ecran style="color:var(--texte);background:#fff;border-color:var(--separateur)">
        ${!choisi && etat.ecran ? `<option selected>${esc(etat.ecran.route)}</option>` : ""}
        ${ecrans.map((x, i) => `<option value="${i}" ${x === choisi ? "selected" : ""}>${esc(tr(x.nom))}</option>`).join("")}</select></label>
      <button type="button" class="bouton secondaire" data-note="${e.type}">${icone("document")} ${tr("Note sur cet écran")}</button></div>
    <div class="pd-scene">${cadre(e.type, ecran, racine.clientWidth - 44, hauteurUtile())}</div>`;
}

function vueMur() {
  const choix = ESPACES_DEMO.map(e => `<label><input type="checkbox" data-mur="${e.type}" ${etat.mur.includes(e.type) ? "checked" : ""}> ${esc(tr(e.nom))}</label>`).join("");
  const n = etat.mur.length, colonne = (racine.clientWidth - 44 - (n - 1) * 16) / n;
  return `<section class="pd-intro"><h1>${tr("Mur d'écrans")}</h1><p class="muet">${tr("Choisissez 2 à 4 espaces. Ils partagent les mêmes données fictives : une réservation faite par le client apparaît chez le Cleaner.")}</p></section>
    <div class="pd-mur-choix">${choix}</div>
    <div class="pd-mur" style="grid-template-columns:repeat(${n}, minmax(0, 1fr))">${etat.mur.map(t => `<div class="pd-tuile-mur">
      <header><b><i style="--couleur:${espaceDemo(t).couleur}"></i>${esc(tr(espaceDemo(t).nom))}</b>
        <span style="display:flex;gap:6px"><button type="button" class="pd-bouton" data-note="${t}" title="${esc(tr("Note sur cet écran"))}">${icone("document")}</button>
        <button type="button" class="pd-bouton" data-agrandir="${t}">${icone("agrandir")}${tr("Agrandir")}</button></span></header>
      <div class="pd-scene">${cadre(t, null, colonne, hauteurUtile() - 70)}</div></div>`).join("")}</div>`;
}

/* ------------------------------------------------------------------ Affichage et actions */
function afficher() {
  sauver();
  racine.innerHTML = barre() + `<div class="pd-corps"></div>`;   // la barre d'abord : sa hauteur sert à dimensionner les cadres
  const corps = racine.querySelector(".pd-corps");
  if (etat.vue === "messages") { corps.innerHTML = `<p class="muet">${tr("Chargement…")}</p>`; vueMessages().then(h => { corps.innerHTML = h; brancherApercus(); }); }
  else if (etat.vue === "controle") { corps.innerHTML = vueControle(); }
  else if (etat.vue === "suivi") { corps.innerHTML = `<p class="muet">${tr("Chargement…")}</p>`; vueSuivi().then(h => { corps.innerHTML = h; }); }
  else corps.innerHTML = etat.vue === "ecran" ? vueEcran() : etat.vue === "mur" ? vueMur() : sommaire();
  document.title = `${tr("Démo")} · ${tr(espaceDemo(etat.espace).nom)} · Cleaneroo`;
  if (etat.vue === "ecran" && etat.surligner) surligner(etat.surligner);
  const anneau = racine.querySelector(".ar-anneau[data-rot]");   // arène : lancer la rotation vers l'espace choisi
  if (anneau) requestAnimationFrame(() => requestAnimationFrame(() => anneau.style.setProperty("--rot", anneau.dataset.rot)));
  if (etat.vue !== "sommaire") arAvant = null;
  if (etat.vue === "ecran" && etat.plonge) {   // épingles : quand le cadre a chargé (et à chaque changement d'écran dedans)
    const f = racine.querySelector(".ar-plongee iframe[data-cadre]");
    if (f) { f.addEventListener("load", () => afficherEpingles(f.dataset.cadre)); afficherEpingles(f.dataset.cadre); }
  }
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
    if (b.hasAttribute("data-sommaire")) { e.preventDefault(); etat.vue = "sommaire"; etat.plonge = false; afficher(); return; }
    if (b.dataset.arenePas) { presentationArene(false); etat.arene = (etat.arene || 0) + Number(b.dataset.arenePas); afficher(); return; }
    if (b.dataset.areneI) { presentationArene(false); etat.arene = Number(b.dataset.areneI); afficher(); return; }
    if (b.hasAttribute("data-comparer-fin")) { etat.comparer = null; afficher(); return; }
    if (b.hasAttribute("data-palette")) { ouvrirPalette(); return; }
    if (b.dataset.areneEpingler) { basculerEpinglage(b.dataset.areneEpingler); return; }
    if (b.hasAttribute("data-arene-rapport")) { rapportVincent(); return; }
    if (b.classList.contains("ar-pin")) { b.classList.toggle("ouvert"); return; }
    if (b.dataset.arenePlonger) {   // plongée : le monolithe avance et s'efface, puis l'espace s'ouvre
      presentationArene(false);
      const type = b.dataset.arenePlonger, m = racine.querySelector(".ar-mono.face");
      const ouvrir = () => { etat = { ...etat, vue: "ecran", espace: type, ecran: null, plonge: true }; afficher(); };
      if (m && !matchMedia("(prefers-reduced-motion: reduce)").matches) { m.classList.add("plonge"); setTimeout(ouvrir, 700); } else ouvrir();
      return;
    }
    if (b.hasAttribute("data-arene-scan")) {   // scan : le faisceau passe sur chaque monolithe, puis le contrôle des écrans s'ouvre
      presentationArene(false);
      if (etat.vue !== "sommaire") { etat.vue = "controle"; etat.plonge = false; afficher(); return; }   // depuis la plongée : directement
      arScan = true; afficher();
      setTimeout(() => { arScan = false; if (etat.vue === "sommaire") { etat.vue = "controle"; afficher(); } }, 2600);
      return;
    }
    if (b.hasAttribute("data-arene-presentation")) { presentationArene(!etat.presentation); afficher(); return; }
    if (b.dataset.ouvrir) { e.preventDefault(); etat = { ...etat, vue: "ecran", espace: b.dataset.ouvrir, ecran: null, plonge: false }; afficher(); return; }
    if (b.dataset.areneAller) {   // rail de la plongée : sauter d'un espace à l'autre sans quitter l'arène
      const k = ESPACES_DEMO.findIndex(x => x.type === b.dataset.areneAller);
      etat = { ...etat, vue: "ecran", espace: b.dataset.areneAller, ecran: null, plonge: true, arene: k < 0 ? etat.arene : k }; afficher(); return; }
    if (b.dataset.ecran) { etat = { ...etat, vue: "ecran", espace: b.dataset.ecran, ecran: ecransEspace(b.dataset.ecran)[+b.dataset.i] }; afficher(); return; }
    if (b.dataset.appareil) { etat.appareil = b.dataset.appareil; afficher(); return; }
    if (b.dataset.langueCadres) { try { sessionStorage.setItem("demo:cleaneroo-langue", b.dataset.langueCadres); } catch { /* rien */ } afficher(); return; }
    if (b.dataset.resa) { try { sessionStorage.setItem("cleaneroo-demo-resa", b.dataset.resa); } catch { /* rien */ } afficher(); return; }
    if (b.hasAttribute("data-vue-mur")) { etat.vue = "mur"; etat.plonge = false; afficher(); return; }
    if (b.hasAttribute("data-controle-lancer")) { demarrerControle(); return; }
    if (b.hasAttribute("data-controle-arreter")) { controle.arret = true; return; }
    if (b.hasAttribute("data-controle-rapide")) { etat.ctrl = { ...optionsControle(), langues: ["fr"], appareils: ["ordinateur", "telephone"] }; afficher(); return; }
    if (b.dataset.voir) { voirProbleme(b.dataset.voir); return; }
    if (b.dataset.vue) { arreterLecture(); etat.vue = b.dataset.vue; etat.plonge = false; etat.surligner = null; afficher(); return; }
    if (b.hasAttribute("data-recevoir")) { recevoirMessages(); return; }
    if (b.hasAttribute("data-suivi-lancer")) { lancerSuivi(); return; }
    if (b.hasAttribute("data-suivi-suivante")) { etapeSuivante(); return; }
    if (b.hasAttribute("data-suivi-lecture")) { basculerLecture(); return; }
    if (b.dataset.note) { ouvrirNote(b.dataset.note); return; }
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
  racine.addEventListener("pointerdown", e => {   // calque d'épinglage : un clic pose une épingle puis ouvre la note
    const c = e.target.closest(".ar-calque.actif"); if (!c || e.target.closest(".ar-pin")) return;
    e.preventDefault();
    const r = c.getBoundingClientRect(), x = Math.round((e.clientX - r.left) / r.width * 1000) / 10, y = Math.round((e.clientY - r.top) / r.height * 1000) / 10;
    basculerEpinglage(c.dataset.calque);
    c.insertAdjacentHTML("beforeend", `<span class="ar-pin nouveau" style="left:${x}%;top:${y}%"><b>+</b></span>`);
    ouvrirNote(c.dataset.calque, { x: Math.min(100, Math.max(0, x)), y: Math.min(100, Math.max(0, y)) });
  });
  racine.addEventListener("change", e => {
    const t = e.target;
    if (t.matches("[data-choix-espace]")) { etat = { ...etat, espace: t.value, ecran: null, vue: ["mur", "messages", "suivi"].includes(etat.vue) ? etat.vue : "ecran" };
      if (etat.vue === "mur" && !etat.mur.includes(t.value)) etat.mur = [t.value, ...etat.mur].slice(0, 4); afficher(); }
    if (t.matches("[data-comparer]")) { etat.comparer = t.value || null; afficher(); return; }
    if (t.matches("[data-choix-situation]")) { etat.situation = t.value; afficher(); }
    if (t.matches("[data-ctrl]")) { const o = optionsControle(); o[t.dataset.ctrl] = [...racine.querySelectorAll(`[data-ctrl="${t.dataset.ctrl}"]:checked`)].map(x => x.value); etat.ctrl = o; afficher(); }
    if (t.matches("[data-filtre]")) { etat.filtres = { ...(etat.filtres || {}), [t.dataset.filtre]: t.value }; afficher(); }
    if (t.matches("[data-choix-ecran]")) { etat.ecran = ecransEspace(etat.espace)[+t.value] || null; afficher(); }
    if (t.matches("[data-mur]")) {
      const liste = [...racine.querySelectorAll("[data-mur]:checked")].map(x => x.dataset.mur);
      if (liste.length < 2 || liste.length > 4) { t.checked = !t.checked; alert(tr("Choisissez entre 2 et 4 espaces.")); return; }
      etat.mur = liste; afficher();
    }
  });
  addEventListener("keydown", e => {   // Ctrl K (ou Cmd K sur Mac) : la commande « Aller à… »
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); ouvrirPalette(); }
  });
  let attente = null;
  addEventListener("resize", () => { clearTimeout(attente); attente = setTimeout(() => { if (etat.vue !== "sommaire") afficher(); }, 300); });
}

/* ------------------------------------------------------------------ Partie 2 : messages automatiques */
let catalogue = null;
const chargerCatalogue = async () => catalogue || (catalogue = await fetch("/assets/messages-auto.json", { cache: "no-store" }).then(r => r.json()).catch(() => ({ notifications: [], emails: [] })));
/** Traduction dans la langue des cadres (et non celle de la barre) : mêmes textes que l'application (traductions.js). */
let dico = null;
async function chargerDico() {
  const l = langueCadres(), i = { en: 1, it: 2, es: 3 }[l];
  if (!i) { dico = null; return; }
  const { T } = await import("./traductions.js");
  dico = new Map(T.map(x => [x[0], x[i]]));
}
const trCadre = t => (dico && dico.get(t)) || t;
const NIVEAUX = { urgent: "Urgent", important: "Important", standard: "Information" };
const carteNotif = n => `<div class="pd-notif ${esc(n.niveau)}">${icone(n.niveau === "urgent" ? "alerte" : "cloche")}<div><b>${esc(trCadre(n.titre))}</b>
  ${n.texte ? `<p>${esc(trCadre(n.texte))}</p>` : ""}<small>${esc(tr(NIVEAUX[n.niveau] || "Information"))} · ${esc(n.source.replace("outils/", ""))}${n.fonction ? ` · ${esc(n.fonction)}` : ""}</small></div></div>`;
const MOMENTS = ["PUBLIEE", "CONFIRMEE", "EN_ROUTE", "SUR_PLACE", "EN_COURS", "A_VALIDER", "TERMINEE", "ANNULEE"];
async function vueMessages() {
  const cat = await chargerCatalogue(); await chargerDico();
  const e = espaceDemo(etat.espace), notifs = notificationsPour(e.type, cat), mails = emailsPour(e.type, cat);
  const etapes = notifs.filter(n => n.moment).sort((a, b) => MOMENTS.indexOf(a.moment) - MOMENTS.indexOf(b.moment));
  const rappels = notifs.filter(n => !n.moment && /rappel|route \?|expire|mettre à jour/i.test(n.titre));
  const autres = notifs.filter(n => !n.moment && !rappels.includes(n));
  const l = langueCadres();
  const mail = m => { const t = m.langues[l] || m.langues.fr;
    return `<article class="pd-mail"><header><b>${esc(t.sujet)}</b><small>${esc(tr(m.moment))}${m.langues[l] ? "" : ` · ${tr("modèle en français uniquement")}`} · ${esc(m.source)}</small></header>
      ${m.fichier ? `<iframe class="pd-apercu" data-apercu="${esc(m.fichier)}" title="${esc(t.sujet)}"></iframe>`
        : `<div class="pd-mail-corps"><p>${t.corps}</p><p><span class="pd-mail-bouton">${esc(t.bouton)}</span></p><p class="petit muet">${esc(t.pied)}</p><p class="petit muet">Cleaneroo · cleaneroo.fr</p></div>`}</article>`; };
  return `<section class="pd-intro"><h1>${tr("Messages automatiques")} · ${esc(tr(e.nom))}</h1>
    <p class="muet">${tr("Tous les e-mails, notifications et rappels que reçoit cet espace, tirés des vrais modèles (rien n'est inventé). Les parties variables montrent un exemple fictif.")}</p>
    <button type="button" class="bouton" data-recevoir>${icone("cloche")} ${tr("Les recevoir dans l'application")}</button></section>
    ${e.type === "cesu" ? `<p class="carte">${tr("L'espace Salarié CESU n'a pas encore de notification automatique propre : il reçoit les messages généraux ci-dessous.")}</p>` : ""}
    <h2 class="pd-h2">${tr("E-mails")} (${mails.length})</h2><div class="pd-mails">${mails.map(mail).join("")}</div>
    ${etapes.length ? `<h2 class="pd-h2">${tr("Au fil d'une réservation")} (${etapes.length})</h2><div class="pd-notifs">${etapes.map(n => `<div class="pd-moment"><span class="pd-etiquette">${esc(n.moment)}</span>${carteNotif(n)}</div>`).join("")}</div>` : ""}
    ${rappels.length ? `<h2 class="pd-h2">${tr("Rappels et relances")} (${rappels.length})</h2><div class="pd-notifs">${rappels.map(carteNotif).join("")}</div>` : ""}
    <h2 class="pd-h2">${tr("Alertes et autres notifications")} (${autres.length})</h2><div class="pd-notifs">${autres.map(carteNotif).join("")}</div>`;
}
/** Aperçu des e-mails Supabase : le vrai fichier, avec un code et un lien d'exemple à la place des variables. */
function brancherApercus() {
  racine.querySelectorAll("iframe[data-apercu]").forEach(async f => {
    const html = await fetch(f.dataset.apercu, { cache: "no-store" }).then(r => r.text()).catch(() => "");
    f.srcdoc = html.replace(/\{\{\s*\.Token\s*\}\}/g, "482913").replace(/\{\{\s*\.[A-Za-z]+\s*\}\}/g, "#");
  });
}
/* Base fictive commune (la même que celle des cadres, demo.js) : le pilote y dépose des messages ou une réservation. */
const CLE_BASE = () => `demo-base:${etat.situation}`;
function lireBase() { try { const x = JSON.parse(sessionStorage.getItem(CLE_BASE()) || "null"); if (x) return x; } catch { /* rien */ } return baseDemo(etat.situation); }
function ecrireBase(T) { try { sessionStorage.setItem(CLE_BASE(), JSON.stringify(T)); } catch { /* plein */ } try { new BroadcastChannel("cleaneroo-demo").postMessage({ table: "pilote" }); } catch { /* rien */ } }
const ID_DEMO = "00000000-0000-4000-8000-00000000d3e0";
const notifBase = (n, reference = null) => ({ id: `demo-auto-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, destinataire: ID_DEMO, espace: n.espace === "cleaneur" ? "cleaneur" : "client",
  type: n.type, niveau: n.niveau, titre: n.titre, texte: n.texte, cree_le: new Date().toISOString(), lu: false, archivee_le: null, reference });
async function recevoirMessages() {
  const cat = await chargerCatalogue(), T = lireBase();
  T.notifications = [...notificationsPour(etat.espace, cat).map(n => notifBase(n)), ...(T.notifications || [])];
  ecrireBase(T);
  etat = { ...etat, vue: "ecran", ecran: { route: "#/notifications", nom: "Notifications" } };
  afficher();
}

/* ------------------------------------------------------------------ Partie 2 : réservation suivie partout */
let lecture = null;
const arreterLecture = () => { clearInterval(lecture); lecture = null; };
const espaceClientSuivi = () => espaceDemo(etat.espace).cote === "client" ? etat.espace : "particulier";
async function vueSuivi() {
  const cat = await chargerCatalogue(); await chargerDico();
  const s = etat.suivi, client = espaceClientSuivi();
  const intro = `<section class="pd-intro"><h1>${tr("Réservation suivie")}</h1>
    <p class="muet">${tr("Lancez une réservation fictive, puis avancez étape par étape : vous voyez en même temps ce que voient le client, le Cleaner et le back-office, et les messages envoyés à chacun.")}</p>
    <div class="pd-suivi-actions"><button type="button" class="bouton" data-suivi-lancer>${icone("ajouter")} ${tr(s ? "Relancer une réservation" : "Lancer une réservation fictive")}</button>
    ${s ? `<button type="button" class="bouton secondaire" data-suivi-suivante ${s.etape >= ETAPES_SUIVI.length - 1 ? "disabled" : ""}>${tr("Étape suivante")} ›</button>
      <button type="button" class="bouton secondaire" data-suivi-lecture>${icone(lecture ? "horloge" : "instantane")} ${tr(lecture ? "Arrêter la lecture" : "Lecture automatique")}</button>` : ""}</div></section>`;
  if (!s) return intro;
  const etape = ETAPES_SUIVI[s.etape];
  const frise = `<ol class="pd-frise">${ETAPES_SUIVI.map((x, i) => `<li class="${i < s.etape ? "fait" : i === s.etape ? "actif" : ""}">${esc(tr(x.nom))}</li>`).join("")}</ol>`;
  const msgs = messagesEtape(cat, etape);
  const colonne = (titre, contenu) => `<div class="pd-colonne"><h3>${titre}</h3>${contenu}</div>`;
  const petit = (type, src, appareil) => { const a = APPAREILS[appareil], larg = appareil === "ordinateur" ? 520 : 300, e = Math.min(larg / a.largeur, (hauteurUtile() - 120) / a.hauteur);
    return `<div class="pd-cadre pd-app-${appareil}" style="width:${Math.round(a.largeur * e)}px;height:${Math.round(a.hauteur * e)}px"><iframe data-cadre="${type}" src="${esc(src)}" title="${esc(type)}" style="width:${a.largeur}px;height:${a.hauteur}px;transform:scale(${e})"></iframe></div>`; };
  const q = (type, extra = "") => `/index.html?demo=${type}&situation=${etat.situation}&cadre=1${extra}`;
  return intro + frise + `<div class="pd-suivi">
    ${colonne(`${tr("Client")} · ${esc(tr(espaceDemo(client).nom))}`, petit(client, `${q(client)}#/demande/${encodeURIComponent(s.ref)}/demo`, "telephone"))}
    ${colonne(tr("Cleaner indépendant"), petit("cleaneur", `${q("cleaneur", "&onglet=missions&espace=cleaneur")}#/compte/cleaneur`, "telephone"))}
    ${colonne(tr("Back-office"), petit("admin", `/gestion.html?demo=admin&situation=${etat.situation}&cadre=1&onglet=demandes&ref=${encodeURIComponent(s.ref)}`, "ordinateur"))}
    ${colonne(`${tr("Messages envoyés")} · ${esc(tr(etape.nom))}`, msgs.length ? `<div class="pd-notifs">${msgs.map(n => `<div class="pd-moment"><span class="pd-etiquette">${esc(tr(n.espace === "cleaneur" ? "Cleaner" : "Client"))}</span>${carteNotif(n)}</div>`).join("")}</div>`
      : `<p class="petit muet">${tr(etape.id === "PAYEE" ? "Aucun message automatique à cette étape : le versement apparaît dans les gains du Cleaner." : "Aucun message automatique à cette étape.")}</p>`)}
  </div>`;
}
/** Applique une étape à la réservation suivie, dans la base fictive commune, et dépose les messages de l'étape. */
async function appliquerEtape(i) {
  const cat = await chargerCatalogue(), T = lireBase(), etape = ETAPES_SUIVI[i], ref = etat.suivi.ref;
  const d = T.demandes.find(x => x.reference === ref);
  if (!d) return;
  Object.assign(d, { statut: etape.statut, cleaneur_id: i >= 1 ? ID_DEMO : null, ...(etape.paye ? { verse_le: new Date().toISOString(), paiement_statut: "VERSE" } : {}) });
  if (etape.avis) { T.avis = T.avis || []; if (!T.avis.some(a => a.reference === ref)) T.avis.push({ id: `demo-avis-${ref}`, reference: ref, client_id: ID_DEMO, cleaneur_id: ID_DEMO, note: 5, commentaire: "Parfait, très soigneux.", cree_le: new Date().toISOString() }); }
  T.notifications = [...messagesEtape(cat, etape).map(n => notifBase(n, ref)), ...(T.notifications || [])];
  ecrireBase(T);
  etat.suivi = { ...etat.suivi, etape: i };
  afficher();
}
function lancerSuivi() {
  arreterLecture();
  const T = lireBase(), client = espaceClientSuivi(), ref = `DEMO-S${String(Date.now()).slice(-5)}`;
  const demain = new Date(Date.now() + 2 * 3600e3); demain.setMinutes(0, 0, 0);   // aujourd'hui, dans 2 h : visible dans « Ce qui vous attend » du Cleaner
  T.demandes = [...(T.demandes || []), { id: `demo-${ref}`, reference: ref, jeton: "demo", rubrique_id: client === "entreprise" ? "office" : client === "hotellerie" || client === "pro" ? "rental" : "home",
    statut: "PUBLIEE", creneau: demain.toISOString(), cree_le: new Date().toISOString(), client_id: ID_DEMO, cleaneur_id: null, ville: "Gap", code_postal: "05000", adresse: "12 avenue de la Démo",
    rue: "12 avenue de la Démo", prenom: "Camille", nom: "Démo", prix_c: 6500, estimation_c: 6500, duree_min: 150, minutes: 150, photos: [], acces: {}, details: {}, accueil: "PRESENT", espace: client, espace_demo: client }];
  ecrireBase(T);
  // La demande apparaît aussi dans « Mes réservations » du client (liste gardée sur l'appareil, commune aux cadres).
  try { const k = "demo:cleaneroo-mes-demandes", l = JSON.parse(sessionStorage.getItem(k) || "[]"); l.unshift({ reference: ref, jeton: "demo", rubriqueId: "home", creeLe: new Date().toISOString() }); sessionStorage.setItem(k, JSON.stringify(l)); } catch { /* rien */ }
  etat.suivi = { ref, etape: 0 };
  appliquerEtape(0);
}
const etapeSuivante = () => { if (etat.suivi && etat.suivi.etape < ETAPES_SUIVI.length - 1) appliquerEtape(etat.suivi.etape + 1); else arreterLecture(); };
function basculerLecture() {
  if (lecture) { arreterLecture(); afficher(); return; }
  lecture = setInterval(() => { if (!etat.suivi || etat.suivi.etape >= ETAPES_SUIVI.length - 1) { arreterLecture(); afficher(); return; } etapeSuivante(); }, 7000);
  afficher();
}

/* ------------------------------------------------------------------ Partie 3 : contrôle automatique des écrans (demo-controle.js) */
const controle = { enCours: false, arret: false, fait: 0, total: 0, tache: null, rapport: lireRapport() };
// Rapport du robot de la nuit (outils/controle_ecrans.py, assets/data/controle/dernier.json) : affiché s'il est plus récent
// que le dernier contrôle lancé dans ce navigateur (11/12/2026, Michael : un vieux rapport local restait affiché).
async function rapportDeLaNuit() {
  try {
    const r = await fetch(`/assets/data/controle/dernier.json?t=${Date.now()}`).then(x => x.ok ? x.json() : null);
    if (!r?.date || !Array.isArray(r.resultats)) return;
    if (controle.enCours || (controle.rapport?.date && new Date(controle.rapport.date) >= new Date(r.date))) return;
    controle.rapport = { ...r, nuit: true };
    afficher();
  } catch { /* hors ligne : on garde le rapport local */ }
}
const optionsControle = () => ({ espaces: ESPACES_DEMO.map(e => e.type), langues: [...LANGUES_CONTROLE], appareils: Object.keys(APPAREILS), ...(etat.ctrl || {}) });
const nomAppareil = k => tr(APPAREILS[k]?.nom || k);
function vueControle() {
  const o = optionsControle(), n = nombreControles(o.espaces, o.langues, o.appareils);
  const cases = (cle, liste) => liste.map(([v, nom]) => `<label><input type="checkbox" data-ctrl="${cle}" value="${v}" ${o[cle].includes(v) ? "checked" : ""} ${controle.enCours ? "disabled" : ""}> ${nom}</label>`).join("");
  const intro = `<section class="pd-intro"><h1>${tr("Contrôle des écrans")}</h1>
    <p class="muet">${tr("Le robot ouvre chaque écran de chaque espace, dans les langues et les appareils choisis, et relève les textes non traduits, les débordements, les liens cassés et les erreurs. Chaque nuit, il se lance tout seul et les problèmes trouvés sont corrigés automatiquement ; le dernier rapport s'affiche ici.")}</p></section>
    <div class="pc-options">
      <div><b>${tr("Espaces")}</b><div class="pd-mur-choix">${cases("espaces", ESPACES_DEMO.map(e => [e.type, esc(tr(e.nom))]))}</div></div>
      <div><b>${tr("Langues")}</b><div class="pd-mur-choix">${cases("langues", LANGUES_CONTROLE.map(l => [l, `<span class="drapeau">${LANGUES[l].drapeau}</span> ${l.toUpperCase()}`]))}</div></div>
      <div><b>${tr("Appareils")}</b><div class="pd-mur-choix">${cases("appareils", Object.keys(APPAREILS).map(k => [k, esc(nomAppareil(k))]))}</div></div>
      <div class="pd-suivi-actions">${controle.enCours
        ? `<button type="button" class="bouton secondaire" data-controle-arreter>${tr("Arrêter")}</button>`
        : `<button type="button" class="bouton" data-controle-lancer ${n ? "" : "disabled"}>${icone("recherche")} ${tr("Lancer le contrôle")} (${n} ${tr("écrans")})</button>
           <button type="button" class="bouton secondaire" data-controle-rapide>${tr("Contrôle rapide")}</button>`}
        <span class="petit muet">${tr("Situation contrôlée :")} ${esc(tr(SITUATIONS[etat.situation].nom))} · ${tr("environ")} ${Math.max(1, Math.round(n * 3.5 / 3 / 60))} min</span></div></div>
    ${controle.enCours ? `<div class="pc-progres"><div style="width:${controle.total ? Math.round(controle.fait / controle.total * 100) : 0}%"></div></div>
      <p class="petit muet">${controle.fait} / ${controle.total}${controle.tache ? ` · ${esc(tr(espaceDemo(controle.tache.espace).nom))} · ${esc(tr(controle.tache.ecran.nom))} · ${controle.tache.langue.toUpperCase()} · ${esc(nomAppareil(controle.tache.appareil))}` : ""}</p>` : ""}`;
  return intro + (controle.rapport ? vueRapport(controle.rapport) : `<p class="carte">${tr("Aucun contrôle lancé pour l'instant.")}</p>`);
}
function vueRapport(r) {
  const R = resumeRapport(r), f = etat.filtres || {};
  const garder = x => (!f.espace || x.espace === f.espace) && (!f.langue || x.langue === f.langue) && (!f.appareil || x.appareil === f.appareil);
  const lignes = r.resultats.map((x, i) => ({ ...x, n: i, problemes: x.problemes.map((p, j) => ({ ...p, j })).filter(p => !f.type || p.type === f.type) })).filter(x => garder(x) && x.problemes.length);
  const select = (cle, liste) => `<select data-filtre="${cle}"><option value="">${tr("Tous")}</option>${liste.map(([v, n]) => `<option value="${v}" ${f[cle] === v ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>`;
  const parEspace = ESPACES_DEMO.map(e => [e, lignes.filter(x => x.espace === e.type)]).filter(([, l]) => l.length);
  const date = new Date(r.date).toLocaleString();
  return `<h2 class="pd-h2">${tr("Dernier rapport")} · ${esc(date)}${r.complet ? "" : ` · ${tr("interrompu")}`}${r.nuit ? ` · ${tr("contrôle automatique de la nuit")}` : ""}</h2>
    <div class="pc-resume">
      <div><b>${R.controles}</b>${tr("écrans contrôlés")}</div><div class="${R.problemes ? "alerte" : "ok"}"><b>${R.problemes}</b>${tr("problèmes")}</div>
      <div class="ok"><b>${R.sains}</b>${tr("écrans sans problème")}</div><div><b>${r.duree < 60 ? `${r.duree} s` : `${Math.round(r.duree / 60)} min`}</b>${tr("durée")}</div></div>
    <div class="pc-types">${Object.entries(R.parType).map(([t, n]) => `<span class="pc-type ${t}">${esc(tr(TYPES_PROBLEMES[t] || t))} · ${n}</span>`).join("")}</div>
    <div class="pc-filtres">${tr("Espace")} ${select("espace", ESPACES_DEMO.map(e => [e.type, tr(e.nom)]))}
      ${tr("Langue")} ${select("langue", LANGUES_CONTROLE.map(l => [l, l.toUpperCase()]))}
      ${tr("Appareil")} ${select("appareil", Object.keys(APPAREILS).map(k => [k, nomAppareil(k)]))}
      ${tr("Type")} ${select("type", Object.entries(TYPES_PROBLEMES).map(([k, v]) => [k, tr(v)]))}</div>
    ${parEspace.length ? parEspace.map(([e, l]) => `<section class="pc-espace"><h3><i style="--couleur:${e.couleur}"></i>${esc(tr(e.nom))} · ${l.reduce((s, x) => s + x.problemes.length, 0)}</h3>
      ${l.map(x => `<div class="pc-ecran"><h4>${esc(tr(x.ecran))} <small>${x.langue.toUpperCase()} · ${esc(nomAppareil(x.appareil))}</small></h4><ul>
        ${x.problemes.map(p => `<li><span class="pc-type ${p.type}">${esc(tr(TYPES_PROBLEMES[p.type] || p.type))}</span> ${esc(p.detail)}
          <button type="button" class="pd-voir" data-voir="${x.n}:${p.j}">${tr("Voir")} ›</button></li>`).join("")}</ul></div>`).join("")}</section>`).join("")
      : `<p class="carte">${tr("Aucun problème trouvé avec ces filtres.")}</p>`}`;
}
async function demarrerControle() {
  const o = optionsControle();
  Object.assign(controle, { enCours: true, arret: false, fait: 0, total: nombreControles(o.espaces, o.langues, o.appareils), tache: null });
  afficher();
  let dernier = 0;
  const r = await lancerControle({ ...o, situation: etat.situation, arret: () => controle.arret,
    surProgres: (fait, total, tache) => { Object.assign(controle, { fait, total, tache }); if (Date.now() - dernier > 700 && etat.vue === "controle") { dernier = Date.now(); afficher(); } } });
  controle.rapport = sauverRapport(r);
  controle.enCours = false;
  if (etat.vue === "controle") afficher();
}
function voirProbleme(cle) {
  const [i, j] = cle.split(":").map(Number), x = controle.rapport?.resultats[i], p = x?.problemes[j];
  if (!x) return;
  try { sessionStorage.setItem("demo:cleaneroo-langue", x.langue); } catch { /* rien */ }
  etat = { ...etat, vue: "ecran", espace: x.espace, appareil: x.appareil, ecran: ecransEspace(x.espace)[x.i] || null, surligner: p?.selecteur || null };
  afficher();
}
/** Entoure l'élément en cause dans le cadre de la vue écran, une fois la page prête. */
function surligner(sel) {
  const f = racine.querySelector("iframe[data-cadre]"); if (!f || !sel) return;
  f.addEventListener("load", () => {
    let essais = 0;
    const chercher = () => { try {
      const el = f.contentDocument.querySelector(sel);
      if (el) { el.scrollIntoView({ block: "center" }); el.style.outline = "4px solid #E5603A"; el.style.outlineOffset = "3px"; return; }
    } catch { return; } if (++essais < 16) setTimeout(chercher, 500); };
    setTimeout(chercher, 800);
  }, { once: true });
}

/* ------------------------------------------------------------------ Partie 4 : notes sur les écrans (table notes_demo, back-office « À corriger ») */
/** Capture de l'écran affiché dans un cadre (html2canvas-pro, chargé à la demande). null si impossible : la note part sans capture. */
async function captureCadre(f) {
  try {
    const w = f.contentWindow, { default: h2c } = await import("https://cdn.jsdelivr.net/npm/html2canvas-pro@1/+esm");
    const c = await h2c(w.document.documentElement, { x: w.scrollX, y: w.scrollY, width: w.innerWidth, height: w.innerHeight, windowWidth: w.innerWidth, windowHeight: w.innerHeight, scale: 1, logging: false, useCORS: true });
    return await new Promise(ok => c.toBlob(ok, "image/jpeg", 0.8));
  } catch (e) { console.warn("capture impossible", e); return null; }
}
function ouvrirNote(type, epingle = null) {
  const f = racine.querySelector(`iframe[data-cadre="${type}"]`); if (!f) return;
  const ici = ecranDuCadre(type) || { route: "#/", onglet: null };   // adresse et onglet d'espace réellement affichés dans le cadre
  const route = `${ici.route}${ici.onglet ? `|${ici.onglet}` : ""}`;
  const ecran = (ecransEspace(type).find(x => x.route === ici.route && (x.onglet || null) === (ici.onglet || null))
    || ecransEspace(type).find(x => x.route === ici.route && !x.onglet))?.nom || ici.route;
  const d = document.createElement("dialog");
  d.className = "pd-dialogue";
  d.innerHTML = `<form method="dialog"><h2>${tr("Note sur cet écran")}</h2>
    <p class="petit muet">${esc(tr(espaceDemo(type).nom))} · ${esc(tr(ecran))} · ${esc(tr(SITUATIONS[etat.situation].nom))} · ${esc(tr(APPAREILS[etat.appareil].nom))} · ${langueCadres().toUpperCase()}${epingle ? ` · ${tr("point épinglé")}` : ""}</p>
    <label class="champ">${tr("Ce qu'il faut corriger")}<textarea name="texte" rows="4" required maxlength="2000" placeholder="${esc(tr("Par exemple : texte pas clair, bouton mal placé…"))}"></textarea></label>
    <label class="petit" style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" name="capture" checked> ${tr("Joindre une capture de l'écran")}</label>
    <p class="erreur petit" data-erreur hidden></p>
    <div class="pd-suivi-actions"><button type="submit" class="bouton" value="ok">${tr("Enregistrer la note")}</button><button type="button" class="bouton secondaire" data-fermer>${tr("Annuler")}</button></div></form>`;
  document.body.appendChild(d); d.showModal();
  d.querySelector("[data-fermer]").onclick = () => { d.close(); d.remove(); };
  d.querySelector("form").onsubmit = async ev => {
    ev.preventDefault();
    const fd = new FormData(ev.target), texte = String(fd.get("texte") || "").trim(), err = d.querySelector("[data-erreur]");
    if (!texte) return;
    const bouton = d.querySelector("[type=submit]"); bouton.disabled = true; bouton.textContent = tr("Enregistrement…");
    let capture = null;
    if (fd.get("capture")) {
      d.style.visibility = "hidden";
      const blob = await captureCadre(f);
      d.style.visibility = "";
      if (blob) {
        const chemin = `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.jpg`;
        const { error } = await supabase.storage.from("notes-demo").upload(chemin, blob, { contentType: "image/jpeg" });
        if (!error) capture = chemin;
      }
    }
    const ligne = { espace: type, situation: etat.situation, appareil: etat.appareil, langue: langueCadres(), ecran, route, texte, capture };
    if (epingle) { ligne.pin_x = epingle.x; ligne.pin_y = epingle.y; }
    const { error } = await supabase.from("notes_demo").insert(ligne);
    if (error) { err.hidden = false; err.textContent = `${tr("La note n'a pas pu être enregistrée.")} ${error.message}`; bouton.disabled = false; bouton.textContent = tr("Enregistrer la note"); return; }
    epingles.delete(type); if (etat.plonge) afficherEpingles(type);
    d.innerHTML = `<h2>${tr("Note enregistrée")}</h2><p>${tr("Elle est dans la liste « À corriger » du back-office.")}</p><button type="button" class="bouton" data-fermer>${tr("Fermer")}</button>`;
    d.querySelector("[data-fermer]").onclick = () => { d.close(); d.remove(); };
  };
}
/* ------------------------------------------------------------------ Arène, étape 3 : épingles et rapport pour Vincent (mêmes notes_demo) */
const epingles = new Map();   // espace → notes non corrigées (chargées une fois, effacées après une nouvelle note)
async function notesOuvertes(type) {
  if (!epingles.has(type)) {
    const { data } = await supabase.from("notes_demo").select("id, ecran, route, texte, etat, pin_x, pin_y, cree_le").eq("espace", type).neq("etat", "corrige").order("cree_le");
    epingles.set(type, data || []);
  }
  return epingles.get(type);
}
/** Épingles de l'écran affiché, posées sur le calque au-dessus du cadre. */
async function afficherEpingles(type) {
  const calque = racine.querySelector(`.ar-calque[data-calque="${type}"]`); if (!calque) return;
  const ici = ecranDuCadre(type), route = ici ? `${ici.route}${ici.onglet ? `|${ici.onglet}` : ""}` : null;
  let notes = [];
  try { notes = await notesOuvertes(type); } catch { notes = []; }
  const ici2 = notes.filter(n => n.pin_x != null && (!route || n.route === route));
  calque.querySelectorAll(".ar-pin").forEach(x => x.remove());
  ici2.forEach((n, k) => calque.insertAdjacentHTML("beforeend", `<button type="button" class="ar-pin ${n.etat === "en_cours" ? "en-cours" : ""}" style="left:${n.pin_x}%;top:${n.pin_y}%"
    title="${esc(n.texte)}" aria-label="${esc(`${tr("Note")} ${k + 1} : ${n.texte}`)}"><b>${k + 1}</b><span>${esc(n.texte)}</span></button>`));
  const compteur = racine.querySelector("[data-nb-notes]");
  if (compteur) compteur.textContent = notes.length ? `${notes.length} ${tr(notes.length > 1 ? "notes à corriger" : "note à corriger")}` : tr("Aucune note à corriger");
}
function basculerEpinglage(type) {
  const calque = racine.querySelector(`.ar-calque[data-calque="${type}"]`); if (!calque) return;
  const on = !calque.classList.contains("actif");
  calque.classList.toggle("actif", on);
  racine.querySelector("[data-arene-epingler]")?.classList.toggle("actif", on);
  racine.querySelector("[data-arene-epingler]")?.setAttribute("aria-pressed", on ? "true" : "false");
}
/** Rapport pour Vincent : toutes les notes non corrigées, par espace, prêtes à copier (rien n'est envoyé). */
async function rapportVincent() {
  const d = document.createElement("dialog"); d.className = "pd-dialogue ar-rapport";
  d.innerHTML = `<h2>${tr("Rapport pour Vincent")}</h2><p class="muet">${tr("Chargement…")}</p>`;
  document.body.appendChild(d); d.showModal();
  let notes = [];
  try { const { data } = await supabase.from("notes_demo").select("espace, ecran, texte, etat, pin_x, cree_le").neq("etat", "corrige").order("espace").order("cree_le"); notes = data || []; } catch { notes = []; }
  const groupes = ESPACES_DEMO.map(e => ({ e, n: notes.filter(x => x.espace === e.type) })).filter(g => g.n.length);
  const etatNom = x => tr(x === "en_cours" ? "en cours" : "à faire");
  const texte = [`${tr("Rapport pour Vincent")} · ${new Date().toLocaleDateString()}`, `${notes.length} ${tr(notes.length > 1 ? "notes à corriger" : "note à corriger")}`, "",
    ...groupes.flatMap(g => [`${tr(g.e.nom)} (${g.n.length})`, ...g.n.map((x, k) => `  ${k + 1}. [${x.ecran}] ${x.texte} (${etatNom(x.etat)})`), ""])].join("\n");
  d.innerHTML = `<h2>${tr("Rapport pour Vincent")}</h2>
    <p class="muet">${notes.length ? `${notes.length} ${tr(notes.length > 1 ? "notes à corriger" : "note à corriger")} · ${tr("à copier et à lui envoyer vous-même.")} ${tr("Elles sont aussi dans « À corriger » du back-office.")}` : tr("Aucune note à corriger")}</p>
    <div class="ar-rapport-liste">${groupes.map(g => `<section><h3><i style="--couleur:${g.e.couleur}"></i>${esc(tr(g.e.nom))} · ${g.n.length}</h3><ol>${g.n.map(x =>
      `<li><b>${esc(tr(x.ecran))}</b> ${esc(x.texte)} <small>${etatNom(x.etat)}${x.pin_x != null ? ` · ${tr("point épinglé")}` : ""}</small></li>`).join("")}</ol></section>`).join("")}</div>
    <div class="pd-suivi-actions">${notes.length ? `<button type="button" class="bouton" data-copier>${tr("Copier le rapport")}</button>` : ""}
      <button type="button" class="bouton secondaire" data-fermer>${tr("Fermer")}</button></div>`;
  d.querySelector("[data-fermer]").onclick = () => { d.close(); d.remove(); };
  d.querySelector("[data-copier]")?.addEventListener("click", async ev => {
    try { await navigator.clipboard.writeText(texte); ev.target.textContent = tr("Rapport copié"); } catch { ev.target.textContent = tr("Copie impossible"); }
  });
}
/* ------------------------------------------------------------------ Arène, étape 4 : la commande Ctrl K (aller partout en tapant quelques lettres) */
const sansAccent = x => String(x).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function entreesPalette() {
  const L = [];
  ESPACES_DEMO.forEach((e, k) => {
    L.push({ titre: tr(e.nom), sous: tr("Plonger dans l'espace"), faire: () => { etat = { ...etat, vue: "ecran", espace: e.type, ecran: null, plonge: true, arene: k }; afficher(); } });
    ecransEspace(e.type).forEach(x => L.push({ titre: `${tr(e.nom)} · ${tr(x.nom)}`, sous: tr("Écran"), faire: () => { etat = { ...etat, vue: "ecran", espace: e.type, ecran: x, plonge: true, arene: k }; afficher(); } }));
  });
  [["L'arène des espaces", () => { etat.vue = "sommaire"; etat.plonge = false; afficher(); }],
   ["Mur d'écrans", () => { etat.vue = "mur"; etat.plonge = false; afficher(); }],
   ["Contrôle des écrans", () => { etat.vue = "controle"; etat.plonge = false; afficher(); }],
   ["Messages automatiques", () => { etat.vue = "messages"; etat.plonge = false; afficher(); }],
   ["Réservation suivie", () => { etat.vue = "suivi"; etat.plonge = false; afficher(); }],
   ["Rapport pour Vincent", () => rapportVincent()],
   ["Mode présentation", () => { etat.vue = "sommaire"; etat.plonge = false; presentationArene(true); afficher(); }]]
    .forEach(([t, f]) => L.push({ titre: tr(t), sous: tr("Action"), faire: f }));
  return L;
}
function ouvrirPalette() {
  if (document.querySelector("dialog.ar-palette")) return;
  const tout = entreesPalette(), d = document.createElement("dialog");
  d.className = "pd-dialogue ar-palette";
  d.innerHTML = `<label class="ar-palette-champ"><span class="sr">${tr("Aller à…")}</span><input type="search" placeholder="${esc(tr("Aller à… (espace, écran, action)"))}" autocomplete="off"
    role="combobox" aria-expanded="true" aria-controls="ar-palette-liste"></label><ul id="ar-palette-liste" role="listbox"></ul>
    <p class="petit muet">${tr("Flèches pour choisir, Entrée pour ouvrir, Échap pour fermer.")}</p>`;
  document.body.appendChild(d); d.showModal();
  const champ = d.querySelector("input"), liste = d.querySelector("ul");
  let trouves = [], sel = 0;
  const fermer = () => { d.close(); d.remove(); };
  const rendre = () => {
    const q = sansAccent(champ.value.trim()).split(/\s+/).filter(Boolean);
    trouves = tout.filter(x => q.every(m => sansAccent(`${x.titre} ${x.sous}`).includes(m))).slice(0, 12);
    sel = Math.min(sel, Math.max(0, trouves.length - 1));
    liste.innerHTML = trouves.length ? trouves.map((x, k) => `<li role="option" id="ar-p-${k}" aria-selected="${k === sel}" data-k="${k}"><b>${esc(x.titre)}</b><small>${esc(x.sous)}</small></li>`).join("")
      : `<li class="muet">${tr("Aucun résultat")}</li>`;
    champ.setAttribute("aria-activedescendant", trouves.length ? `ar-p-${sel}` : "");
  };
  const lancer = k => { const x = trouves[k]; if (!x) return; fermer(); presentationArene(false); x.faire(); };
  champ.addEventListener("input", () => { sel = 0; rendre(); });
  champ.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(sel + 1, trouves.length - 1); rendre(); liste.children[sel]?.scrollIntoView({ block: "nearest" }); }
    else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(sel - 1, 0); rendre(); liste.children[sel]?.scrollIntoView({ block: "nearest" }); }
    else if (e.key === "Enter") { e.preventDefault(); lancer(sel); }
  });
  liste.addEventListener("click", e => { const li = e.target.closest("[data-k]"); if (li) lancer(+li.dataset.k); });
  d.addEventListener("click", e => { if (e.target === d) fermer(); });
  d.addEventListener("close", () => d.remove());
  rendre(); champ.focus();
}
/** Ouverture depuis le back-office (« Ouvrir dans la démo ») : /demo.html?note=<id> remet l'espace, la situation, l'appareil, la langue et l'écran. */
async function ouvrirDepuisNote(id) {
  try {
    const { data: n } = await supabase.from("notes_demo").select("*").eq("id", id).maybeSingle();
    if (!n) return;
    if (n.langue) sessionStorage.setItem("demo:cleaneroo-langue", n.langue);
    etat = { ...etat, vue: "ecran", espace: n.espace, situation: SITUATIONS[n.situation] ? n.situation : etat.situation, appareil: APPAREILS[n.appareil] ? n.appareil : etat.appareil,
      ecran: (() => { const [r, o] = String(n.route || "#/").split("|"); const m = r.match(/^#\/compte\/([a-z]+)/);
        return ecransEspace(n.espace).find(x => x.route === r && (x.onglet || null) === (o || null)) || { route: r, onglet: o || null, espaceOnglet: o && m ? m[1] : null, nom: n.ecran }; })() };
    history.replaceState(null, "", "/demo.html");
  } catch { /* note introuvable : sommaire */ }
}

/* ------------------------------------------------------------------ Accès : administrateurs seulement */
async function demarrer() {
  // Visite guidée à partager (10/12/2026) : publique, sans compte administrateur, seulement des données fictives.
  if (new URLSearchParams(location.search).has("visite")) { const { demarrerVisite } = await import("./demo-visite.js"); return demarrerVisite(racine); }
  // supabase.rpc() renvoie une requête « thenable » sans .catch : on l'attend dans un try (sinon la page reste sur « Chargement »).
  let admin = false;
  try { ({ data: admin } = await supabase.rpc("est_admin")); } catch { admin = false; }
  if (!admin) {
    racine.innerHTML = `<div class="pd-message"><h1>${tr("Réservé aux administrateurs")}</h1>
      <p class="muet">${tr("La démo s'ouvre depuis le back-office, avec un compte administrateur.")}</p>
      <a class="bouton" href="/gestion.html">${tr("Aller au back-office")}</a></div>`;
    return;
  }
  brancher();
  const note = new URLSearchParams(location.search).get("note");
  if (note) await ouvrirDepuisNote(note);
  afficher();
  rapportDeLaNuit();
}
demarrer().catch(e => {
  console.error(e);
  racine.innerHTML = `<div class="pd-message"><h1>${tr("La démo n'a pas pu s'ouvrir")}</h1><p class="muet">${esc(e?.message || "")}</p>
    <a class="bouton" href="/gestion.html">${tr("Aller au back-office")}</a></div>`;
});
