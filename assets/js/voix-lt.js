// Réserver en une phrase (nouveau design, 16/12/2026) : « ménage 60 m² samedi à 10 h », à la voix (reconnaissance vocale gratuite
// du navigateur, Web Speech API) ou au clavier quand le navigateur ne la propose pas. La phrase est comprise ici, sur l'appareil
// (aucun service payant, rien n'est envoyé ailleurs que le navigateur), puis la réservation s'ouvre préremplie : le prix réel
// s'affiche tout de suite et le client vérifie chaque champ avant de réserver. Rien n'est réservé sans lui.
import { tr, langue } from "./langue.js";
import { icone } from "./icones.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sansAccent = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const LANGUES = { fr: "fr-FR", en: "en-GB", it: "it-IT", es: "es-ES" };
const RECO = window.SpeechRecognition || window.webkitSpeechRecognition;

// Prestations reconnues (mots des 4 langues), dans l'ordre : la plus précise d'abord.
const RUBRIQUES = [
  ["rental", /airbnb|location saisonniere|saisonnier|voyageurs|holiday let|short.?term|affitto breve|alquiler vacacional/],
  ["moving", /demenag|moving|trasloc|mudanza/],
  ["leisure", /camping.?car|caravane|\bvan\b|motorhome|camper|autocaravana/],
  ["boat", /bateau|voilier|yacht|catamaran|\bboat|barca|barco/],
  ["car", /voiture|vehicule|\bcar\b|auto\b|coche/],
  ["textiles", /canape|tapis|matelas|moquette|sofa|divano|rug|mattress|alfombra|colchon/],
  ["hospitality", /hotel|camping|chambres d'hotes|albergo|hostal/],
  ["construction", /chantier|apres travaux|fin de travaux|construction|cantiere|obra/],
  ["office", /bureau|cabinet|agence|office|ufficio|oficina/],
  ["commerce", /commerce|magasin|boutique|entrepot|shop|store|warehouse|negozio|tienda/],
  ["communal", /parties communes|immeuble|copropriete|condominio|comunidad/],
  ["windows", /vitre|fenetre|vitrine|veranda|window|finestr|ventana|cristal/],
  ["pool", /piscine|pool|piscina/],
  ["outdoor", /jardin|terrasse|balcon|exterieur|garden|terrace|giardino|terrazza|terraza/],
  ["event", /evenement|fete|soiree|mariage|anniversaire|event|party|festa|evento|boda/],
  ["home", /menage|logement|appartement|maison|studio|nettoyage|cleaning|clean|flat|house|pulizi|casa|limpieza|piso/],
];
const NOMBRES = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, one: 1, two: 2, three: 3, four: 4, five: 5, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, dos: 2, tres: 3, cuatro: 4, cinco: 5 };
const nombre = s => NOMBRES[s] ?? Number(s);
const JOURS = [[/dimanche|sunday|domenica|domingo/, 0], [/lundi|monday|lunedi|lunes/, 1], [/mardi|tuesday|martedi|martes/, 2], [/mercredi|wednesday|mercoledi|miercoles/, 3],
  [/jeudi|thursday|giovedi|jueves/, 4], [/vendredi|friday|venerdi|viernes/, 5], [/samedi|saturday|sabato|sabado/, 6]];
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Comprend une phrase de réservation. Renvoie seulement ce qui a été dit (aucune valeur devinée). */
export function comprendre(phrase, maintenant = new Date()) {
  const t = sansAccent(phrase);
  const r = {};
  const rub = RUBRIQUES.find(([, re]) => re.test(t)); if (rub) r.rubriqueId = rub[0];
  const m2 = t.match(/(\d{2,4})\s*(?:m2|m²|m\b|metres? carres?|metre carre|square met|sq ?m|metri quadr|metros? cuadrados?)/); if (m2) r.surface = Number(m2[1]);
  const ch = t.match(/(\d+|un|une|deux|trois|quatre|cinq|six|one|two|three|four|five|uno|una|due|tre|quattro|dos|tres|cuatro|cinco)\s*(?:chambres?|bedrooms?|camere?|habitacion(?:es)?|dormitorios?)/); if (ch) r.chambres = nombre(ch[1]);
  const sb = t.match(/(\d+|une|deux|trois|one|two|three|una|due|tre|dos|tres)\s*(?:salles? de bains?|salles? d'eau|bathrooms?|bagni|bagno|banos?)/); if (sb) r.sdb = nombre(sb[1]);
  // Jour : aujourd'hui, demain, après-demain, un jour de la semaine (le prochain), ou « le 24 »
  const j = new Date(maintenant); j.setHours(0, 0, 0, 0);
  if (/apres.?demain|day after tomorrow|dopodomani|pasado manana/.test(t)) { j.setDate(j.getDate() + 2); r.jour = iso(j); }
  else if (/demain|tomorrow|domani|manana/.test(t)) { j.setDate(j.getDate() + 1); r.jour = iso(j); }
  else if (/aujourd.?hui|today|oggi|\bhoy\b/.test(t)) r.jour = iso(j);
  else { const js = JOURS.find(([re]) => re.test(t)); if (js) { const d = (js[1] - j.getDay() + 7) % 7 || 7; j.setDate(j.getDate() + d); r.jour = iso(j); }
    else { const le = t.match(/\b(?:le|the|il|el)\s+(\d{1,2})\b(?!\s*(?:h|heures?|m2|m²|chambres?))/); if (le && +le[1] >= 1 && +le[1] <= 31) {
      const x = new Date(j); x.setDate(+le[1]); if (x < j) x.setMonth(x.getMonth() + 1); r.jour = iso(x); } } }
  // Heure : « 10 h », « 14h30 », « à 9 heures » ; sinon matin, après-midi ou soir
  const h = t.match(/\b(\d{1,2})\s*(?:h|heures?|hours?|o'clock|ore|horas?)\s*(\d{2})?/);
  if (h && +h[1] >= 6 && +h[1] <= 21) r.heure = +h[1] + (h[2] && +h[2] >= 30 ? 0.5 : 0);
  else { const a = t.match(/\b(?:at|alle|a las|vers|a)\s+(\d{1,2})(?:[:h.](\d{2}))?\b(?!\s*(?:m2|m²|chambres?|bedrooms?))/); if (a && +a[1] >= 6 && +a[1] <= 21) r.heure = +a[1] + (a[2] && +a[2] >= 30 ? 0.5 : 0); }
  if (r.heure == null && /matin|morning|mattin|manana temprano/.test(t)) r.heure = 9;
  else if (r.heure == null && /apres.?midi|afternoon|pomeriggio|tarde/.test(t)) r.heure = 14;
  else if (r.heure == null && /\bsoir\b|evening|sera|noche/.test(t)) r.heure = 18;
  return r;
}

/** Bouton « Réserver en une phrase » : ouvre la fenêtre (voix si possible, sinon clavier). */
export function boutonPhrase(classe = "") {
  return `<button type="button" class="lt-btn lt-btn-verre lt-voix-bouton ${classe}" data-lt-voix>${icone("message")} ${tr(RECO ? "Réserver à la voix" : "Réserver en une phrase")}</button>`;
}
export function brancherPhrase(racine) {
  racine.querySelectorAll("[data-lt-voix]").forEach(b => { if (!b.dataset.pret) { b.dataset.pret = "1"; b.onclick = ouvrir; } });
}

function ouvrir() {
  const fond = document.createElement("div");
  fond.className = "lt lt-voix"; fond.setAttribute("role", "dialog"); fond.setAttribute("aria-modal", "true"); fond.setAttribute("aria-label", tr("Réserver en une phrase"));
  fond.innerHTML = `<div class="lt-voix-boite">
    <div class="lt-ligne" style="justify-content:space-between"><span class="lt-sur">${tr("Réserver en une phrase")}</span><button type="button" class="lt-btn lt-btn-verre" data-fermer aria-label="${tr("Fermer")}">✕</button></div>
    ${RECO ? `<button type="button" class="lt-voix-micro" data-micro aria-label="${tr("Parler")}"><span></span><span></span><span></span>${icone("message")}</button>
      <p class="lt-petit lt-voix-etat" data-etat>${tr("Touchez le micro et dites par exemple : « ménage 60 m², 2 chambres, samedi à 10 h »")}</p>` : ""}
    <label class="lt-voix-champ"><span class="lt-petit">${tr(RECO ? "Ou écrivez-la" : "Écrivez votre besoin, par exemple : « ménage 60 m², 2 chambres, samedi à 10 h »")}</span>
      <input type="text" data-phrase maxlength="200" placeholder="${esc(tr("ménage 60 m², 2 chambres, samedi à 10 h"))}"></label>
    <div class="lt-voix-compris" data-compris></div>
    <button type="button" class="lt-btn lt-btn-plein" data-valider disabled style="width:100%;margin-top:14px">${tr("Voir mon prix et vérifier")}</button>
    <p class="lt-petit" style="margin:10px 0 0;text-align:center">${tr("Rien n'est réservé : vous vérifiez chaque information avant de valider.")}</p></div>`;
  document.body.appendChild(fond);
  const $ = s => fond.querySelector(s), champ = $("[data-phrase]");
  let compris = {};
  const montrer = () => {
    compris = comprendre(champ.value);
    const rub = compris.rubriqueId;
    const puces = [];
    if (rub) puces.push(["", tr({ home: "Ménage du logement", rental: "Location saisonnière", moving: "Déménagement", car: "Véhicules", textiles: "Canapés et textiles", leisure: "Vans, camping-cars et caravanes", boat: "Bateaux", hospitality: "Hôtels et campings", construction: "Fin de chantier", office: "Bureaux et cabinets", commerce: "Commerces et entrepôts", communal: "Immeubles et parties communes", windows: "Vitres et vitrines", outdoor: "Espaces extérieurs", pool: "Piscine", event: "Avant et après événement" }[rub])]);
    if (compris.surface) puces.push(["", `${compris.surface} m²`]);
    if (compris.chambres) puces.push(["", `${compris.chambres} ${tr(compris.chambres > 1 ? "chambres" : "chambre")}`]);
    if (compris.sdb) puces.push(["", `${compris.sdb} ${tr(compris.sdb > 1 ? "salles de bain" : "salle de bain")}`]);
    if (compris.jour) puces.push(["", new Date(compris.jour + "T12:00").toLocaleDateString(document.documentElement.lang || "fr-FR", { weekday: "long", day: "numeric", month: "long" })]);
    if (compris.heure != null) puces.push(["", `${Math.floor(compris.heure)} h${compris.heure % 1 ? "30" : ""}`]);
    $("[data-compris]").innerHTML = champ.value.trim() ? (puces.length ? puces.map(([, t], i) => `<span style="--i:${i}">${esc(t)}</span>`).join("") + (rub ? "" : `<em>${tr("Quelle prestation ? (ménage, vitres, canapé…)")}</em>`)
      : `<em>${tr("Je n'ai pas compris : précisez la prestation, la surface ou le jour.")}</em>`) : "";
    $("[data-valider]").disabled = !rub;
  };
  champ.oninput = montrer;
  const fermer = () => { try { reco?.abort(); } catch { /* rien */ } fond.remove(); document.removeEventListener("keydown", clavier); };
  const clavier = e => { if (e.key === "Escape") fermer(); };
  document.addEventListener("keydown", clavier);
  $("[data-fermer]").onclick = fermer; fond.onclick = e => { if (e.target === fond) fermer(); };
  $("[data-valider]").onclick = async () => {
    const { preremplir } = await import("./reserver.js");
    const champs = {};
    ["surface", "chambres", "sdb", "jour"].forEach(k => { if (compris[k] != null) champs[k] = compris[k]; });
    // Heure : seulement si un créneau réel de cette prestation en est proche (à 1 h près), sinon le client la choisit
    if (compris.heure != null) { const { heuresProposees } = await import("./estimation.js");
      const l = heuresProposees({ rubriqueId: compris.rubriqueId, ...champs }, 0), h = l.reduce((m, x) => Math.abs(x - compris.heure) < Math.abs(m - compris.heure) ? x : m, l[0]);
      if (h != null && Math.abs(h - compris.heure) <= 1) champs.heure = h; }
    preremplir({ rubriqueId: compris.rubriqueId, champs, etape: 2 });
    fermer(); location.hash = `#/reserver/${compris.rubriqueId}`;
  };
  // Voix
  let reco = null;
  $("[data-micro]")?.addEventListener("click", e => {
    const bouton = e.currentTarget;
    if (reco) { reco.stop(); return; }
    reco = new RECO(); reco.lang = LANGUES[langue] || "fr-FR"; reco.interimResults = true; reco.continuous = false;
    bouton.classList.add("ecoute"); $("[data-etat]").textContent = tr("Je vous écoute…");
    reco.onresult = ev => { champ.value = [...ev.results].map(x => x[0].transcript).join(" "); montrer(); };
    reco.onerror = ev => { $("[data-etat]").textContent = tr(ev.error === "not-allowed" ? "Micro refusé : vous pouvez écrire la phrase." : "Je n'ai rien entendu : réessayez ou écrivez la phrase."); };
    reco.onend = () => { bouton.classList.remove("ecoute"); reco = null; if (compris.rubriqueId) $("[data-etat]").textContent = tr("C'est noté. Vérifiez puis voyez votre prix."); };
    try { reco.start(); } catch { bouton.classList.remove("ecoute"); reco = null; }
  });
  setTimeout(() => (RECO ? $("[data-micro]") : champ).focus(), 50);
}
