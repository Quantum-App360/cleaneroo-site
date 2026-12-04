// Démo, partie 3 (3 décembre 2026) : robot de contrôle des écrans, dans le navigateur de l'administrateur (aucun coût, aucune table).
// Il ouvre chaque écran de chaque espace (demo-ecrans.js), dans les langues et tailles d'appareil choisies, en mode démo (base fictive),
// et relève : textes non traduits ou dans une autre langue, textes suspects (undefined…), débordements, boutons coupés ou qui se
// chevauchent, liens et images cassés, boutons sans nom, erreurs de la page, écrans bloqués sur « Chargement ».
// Il signale seulement : il ne corrige rien.
import { ESPACES_DEMO, ecransEspace, adresseEcran, APPAREILS } from "./demo-ecrans.js";

export const TYPES_PROBLEMES = {
  non_traduit: "Texte non traduit", autre_langue: "Texte dans une autre langue", suspect: "Texte suspect",
  debordement: "Élément qui déborde", coupe: "Texte de bouton coupé", chevauchement: "Éléments qui se chevauchent",
  lien: "Lien cassé", image: "Image cassée", sans_nom: "Bouton sans nom", erreur: "Erreur de la page", chargement: "Écran bloqué sur « Chargement »",
};
export const LANGUES_CONTROLE = ["fr", "en", "it", "es"];
const COL = { en: 1, it: 2, es: 3 };
const norm = s => String(s ?? "").replace(/\s+/g, " ").trim();

/** Index des traductions : français → [en, it, es], et texte traduit → langues où il apparaît (hors textes identiques au français). */
export function indexTraductions(T) {
  const fr = new Map(), etranger = new Map();
  for (const l of T || []) {
    const k = norm(l[0]); if (!k) continue;
    fr.set(k, l);
    for (const [lg, i] of Object.entries(COL)) {
      const v = norm(l[i]); if (!v || v === k) continue;
      if (!etranger.has(v)) etranger.set(v, new Set());
      etranger.get(v).add(lg);
    }
  }
  return { fr, etranger };
}

/** Problèmes de langue d'un texte affiché, dans la langue choisie. */
export function problemeLangue(texte, langue, index) {
  const t = norm(texte);
  if (t.length < 2 || !/[A-Za-zÀ-ÿ]/.test(t)) return null;
  if (langue === "fr") {
    const l = index.etranger.get(t);
    return l && !index.fr.has(t) ? { type: "autre_langue", detail: `« ${t} » (${[...l].join(", ").toUpperCase()})` } : null;
  }
  const ligne = index.fr.get(t), attendu = ligne && norm(ligne[COL[langue]]);
  if (attendu && attendu !== t) return { type: "non_traduit", detail: `« ${t} » → « ${attendu} »` };
  const l = t.length >= 4 ? index.etranger.get(t) : null;   // mots de 3 lettres ambigus d'une langue à l'autre (« ago » = août en italien)
  if (l && !l.has(langue) && !index.fr.has(t)) return { type: "autre_langue", detail: `« ${t} » (${[...l].join(", ").toUpperCase()})` };
  return null;
}

/** Texte suspect : valeur technique affichée par erreur. */
export const texteSuspect = s => /(^|[^\p{L}])(undefined|NaN|null)([^\p{L}]|$)|\[object Object\]|Invalid Date/u.test(String(s ?? ""));
/** Lien cassé : adresse qui contient une valeur vide. */
export const lienCasse = href => /undefined|(^|[/=#])null([/&?#]|$)|NaN/.test(String(href ?? ""));
/** Part de recouvrement de deux rectangles, rapportée au plus petit. */
export function recouvrement(a, b) {
  const l = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)), h = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const petit = Math.min(a.width * a.height, b.width * b.height);
  return petit > 0 ? (l * h) / petit : 0;
}
/** Combien d'écrans contrôler. */
export const nombreControles = (espaces, langues, appareils) => espaces.reduce((s, t) => s + ecransEspace(t).length, 0) * langues.length * appareils.length;
/** Mots de chargement dans les 4 langues. */
const CHARGEMENT = /Chargement…|Loading…|Caricamento…|Cargando…/;

/** Sélecteur CSS court pour retrouver un élément (bouton « Voir »). */
export function selecteur(el) {
  const morceaux = [];
  for (let e = el; e && e.nodeType === 1 && e.tagName !== "BODY" && morceaux.length < 6; e = e.parentElement) {
    if (e.id && !/^\d/.test(e.id)) { morceaux.unshift(`#${CSS.escape(e.id)}`); break; }
    const p = e.parentElement; if (!p) break;
    const memes = [...p.children].filter(x => x.tagName === e.tagName);
    morceaux.unshift(memes.length > 1 ? `${e.tagName.toLowerCase()}:nth-of-type(${memes.indexOf(e) + 1})` : e.tagName.toLowerCase());
  }
  return morceaux.join(" > ");
}

const visible = (el, w) => { const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false; const s = w.getComputedStyle(el); return s.visibility !== "hidden" && s.display !== "none" && +s.opacity !== 0; };

/** Contrôle d'une page déjà chargée dans un cadre. Renvoie une liste de { type, detail, selecteur }. */
export function controlerPage(w, langue, index) {
  const d = w.document, P = [], vus = new Set();
  const ajouter = (type, detail, el) => { const k = `${type}|${detail}`; if (vus.has(k) || P.length >= 60) return; vus.add(k); P.push({ type, detail, selecteur: el ? selecteur(el) : "" }); };
  // Textes visibles
  const marche = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT);
  for (let n = marche.nextNode(); n; n = marche.nextNode()) {
    const el = n.parentElement; if (!el || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName) || el.closest("[translate=no],.drapeau,#bandeau-demo")) continue;
    const t = norm(n.nodeValue); if (!t || !visible(el, w)) continue;
    const pl = problemeLangue(t, langue, index); if (pl) ajouter(pl.type, pl.detail, el);
    if (texteSuspect(t)) ajouter("suspect", `« ${t.slice(0, 80)} »`, el);
    if (CHARGEMENT.test(t)) ajouter("chargement", `« ${t.slice(0, 60)} »`, el);
  }
  d.querySelectorAll("[placeholder],[aria-label],[title]").forEach(el => {
    if (!visible(el, w)) return;
    for (const a of ["placeholder", "aria-label", "title"]) { const v = el.getAttribute(a); if (!v) continue; const pl = problemeLangue(v, langue, index); if (pl) ajouter(pl.type, `${pl.detail} (${a})`, el); }
  });
  // Débordement horizontal
  const largeur = d.documentElement.clientWidth;
  if (d.documentElement.scrollWidth > largeur + 2) {
    const fautifs = [...d.body.querySelectorAll("*")].filter(el => { const r = el.getBoundingClientRect(); return r.width && r.right > largeur + 2 && visible(el, w) && !el.closest("[data-defile],.defile,[style*='overflow'],[aria-hidden='true']"); });   // décors (bulles…) ignorés
    const feuilles = fautifs.filter(el => !fautifs.some(x => x !== el && el.contains(x))).slice(0, 3);
    if (!feuilles.length) ajouter("debordement", `${d.documentElement.scrollWidth} px > ${largeur} px`, null);
    feuilles.forEach(el => ajouter("debordement", `<${el.tagName.toLowerCase()}> ${norm(el.textContent).slice(0, 50)} (${Math.round(el.getBoundingClientRect().right)} px > ${largeur} px)`, el));
  }
  // Boutons, liens, champs
  const actifs = [...d.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea, [role=button]")].filter(el => visible(el, w) && !el.closest("#bandeau-demo"));
  for (const el of actifs) {
    if ((el.tagName === "BUTTON" || el.classList.contains("bouton")) && el.scrollWidth > el.clientWidth + 2 && w.getComputedStyle(el).overflow !== "visible") ajouter("coupe", `« ${norm(el.textContent).slice(0, 60)} »`, el);
    if (el.tagName === "A" && lienCasse(el.getAttribute("href"))) ajouter("lien", el.getAttribute("href"), el);
    if ((el.tagName === "BUTTON" || el.getAttribute("role") === "button" || el.tagName === "A") && !norm(el.textContent) && !el.getAttribute("aria-label") && !el.getAttribute("title") && !el.querySelector("img[alt]:not([alt=''])"))
      ajouter("sans_nom", `<${el.tagName.toLowerCase()} class="${el.className}">`, el);
  }
  // Chevauchement : seulement entre éléments nommés, ni fixes (barres de navigation), ni transparents, et visibles l'un sur l'autre.
  const fixe = el => { for (let e = el; e && e !== d.body; e = e.parentElement) { const st = w.getComputedStyle(e); if (st.position === "fixed" || st.position === "sticky" || +st.opacity < 0.1) return true; } return false; };
  const nomme = el => !!(norm(el.textContent) || el.getAttribute("aria-label"));
  const rects = actifs.filter(el => nomme(el) && !fixe(el)).slice(0, 250).map(el => [el, el.getBoundingClientRect()]);
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const [a, ra] = rects[i], [b, rb] = rects[j];
    if (a.contains(b) || b.contains(a) || recouvrement(ra, rb) <= 0.4) continue;
    const x = (Math.max(ra.left, rb.left) + Math.min(ra.right, rb.right)) / 2, y = (Math.max(ra.top, rb.top) + Math.min(ra.bottom, rb.bottom)) / 2;
    const dessus = d.elementFromPoint(x, y);
    if (!dessus || !(a.contains(dessus) || b.contains(dessus))) continue;
    ajouter("chevauchement", `« ${norm(a.textContent || a.getAttribute("aria-label")).slice(0, 30)} » / « ${norm(b.textContent || b.getAttribute("aria-label")).slice(0, 30)} »`, a);
  }
  d.querySelectorAll("img").forEach(im => { if (im.complete && im.naturalWidth === 0 && visible(im, w)) ajouter("image", im.getAttribute("src") || "", im); });
  return P;
}

/* ------------------------------------------------------------------ Le robot */
const attendre = ms => new Promise(r => setTimeout(r, ms));
/** Ouvre un écran dans un cadre caché à la taille de l'appareil, attend la fin du chargement et contrôle la page. */
async function controlerEcran(atelier, tache, situation, index, erreurs) {
  const a = APPAREILS[tache.appareil];
  const f = document.createElement("iframe");
  f.style.cssText = `position:absolute;left:0;top:0;width:${a.largeur}px;height:${a.hauteur}px;border:0`;
  f.dataset.controle = tache.id;
  erreurs.set(tache.id, []);
  const charge = new Promise(r => { f.onload = r; setTimeout(r, 15000); });
  f.src = adresseEcran(tache.espace, situation, tache.ecran).replace("cadre=1", `cadre=1&controle=${tache.id}`);
  atelier.appendChild(f);
  await charge;
  const w = f.contentWindow;
  for (let i = 0; i < 12; i++) { await attendre(500); try { if (!CHARGEMENT.test(w.document.body?.innerText || "")) break; } catch { break; } }
  await attendre(600);
  let P = [];
  try { P = controlerPage(w, tache.langue, index); } catch (e) { P = [{ type: "erreur", detail: `Contrôle impossible : ${e.message}`, selecteur: "" }]; }
  for (const m of erreurs.get(tache.id) || []) if (P.length < 70) P.push({ type: "erreur", detail: m.slice(0, 200), selecteur: "" });
  erreurs.delete(tache.id);
  f.remove();
  return P;
}

/**
 * Lance le contrôle. options : { espaces, langues, appareils, situation, paralleles, surProgres(fait, total, tache), arret() }.
 * La langue est commune à tous les cadres (clé « demo:cleaneroo-langue ») : on contrôle une langue à la fois.
 */
export async function lancerControle(options) {
  const { espaces, langues, appareils, situation, paralleles = 3, surProgres = () => {}, arret = () => false } = options;
  const { T } = await import("./traductions.js");
  const index = indexTraductions(T);
  const atelier = document.createElement("div");
  atelier.setAttribute("aria-hidden", "true");
  atelier.style.cssText = "position:fixed;left:-30000px;top:0;width:1600px;height:1300px;overflow:hidden;pointer-events:none";
  document.body.appendChild(atelier);
  const erreurs = new Map();
  const ecoute = e => { const m = e.data; if (m && m.cleanerooControle && erreurs.has(m.cleanerooControle)) erreurs.get(m.cleanerooControle).push(String(m.message || "")); };
  addEventListener("message", ecoute);
  const langueAvant = (() => { try { return sessionStorage.getItem("demo:cleaneroo-langue"); } catch { return null; } })();
  const total = nombreControles(espaces, langues, appareils), debut = Date.now(), resultats = [];
  let fait = 0, n = 0;
  try {
    for (const langue of langues) {
      if (arret()) break;
      try { sessionStorage.setItem("demo:cleaneroo-langue", langue); } catch { /* rien */ }
      const file = [];
      for (const espace of espaces) ecransEspace(espace).forEach((ecran, i) => appareils.forEach(appareil => file.push({ id: `c${++n}`, espace, ecran, i, langue, appareil })));
      const ouvrier = async () => {
        while (file.length && !arret()) {
          const t = file.shift();
          surProgres(fait, total, t);
          const problemes = await controlerEcran(atelier, t, situation, index, erreurs);
          resultats.push({ espace: t.espace, ecran: t.ecran.nom, i: t.i, route: t.ecran.route, langue: t.langue, appareil: t.appareil, problemes });
          surProgres(++fait, total, t);
        }
      };
      await Promise.all(Array.from({ length: paralleles }, ouvrier));
    }
  } finally {
    removeEventListener("message", ecoute);
    atelier.remove();
    try { if (langueAvant) sessionStorage.setItem("demo:cleaneroo-langue", langueAvant); else sessionStorage.removeItem("demo:cleaneroo-langue"); } catch { /* rien */ }
  }
  return { date: new Date().toISOString(), situation, espaces, langues, appareils, duree: Math.round((Date.now() - debut) / 1000), complet: fait === total, controles: fait, resultats };
}

/** Résumé d'un rapport. */
export function resumeRapport(r) {
  const problemes = r.resultats.reduce((s, x) => s + x.problemes.length, 0);
  const sains = r.resultats.filter(x => !x.problemes.length).length;
  const parType = {};
  r.resultats.forEach(x => x.problemes.forEach(p => { parType[p.type] = (parType[p.type] || 0) + 1; }));
  return { controles: r.resultats.length, problemes, sains, parType };
}

/** Garde le dernier rapport (2 000 problèmes au plus) dans le navigateur de l'administrateur. */
const CLE_RAPPORT = "cleaneroo-controle-rapport";
export function sauverRapport(r) {
  let reste = 2000;
  const leger = { ...r, resultats: r.resultats.map(x => { const p = x.problemes.slice(0, Math.max(0, reste)); reste -= p.length; return { ...x, problemes: p }; }) };
  try { localStorage.setItem(CLE_RAPPORT, JSON.stringify(leger)); } catch { /* trop gros : gardé seulement pour la session */ }
  return leger;
}
export function lireRapport() { try { return JSON.parse(localStorage.getItem(CLE_RAPPORT) || "null"); } catch { return null; } }
export { ESPACES_DEMO };
