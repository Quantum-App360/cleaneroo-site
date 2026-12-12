// Page « Cleaneroo en outre-mer » (12/12/2026, décision de Michael : « plus de territoire, Cleaneroo reste un service de
// mise en relation »). Pré-inscriptions ouvertes dans les 7 territoires où le droit français s'applique (REGLES.OUTRE_MER).
// Outils : détecteur de territoire par code postal, horloges locales en direct, carte animée Métropole ↔ territoires.
// Aucune promesse de prix ou de date : les réservations ouvriront après réglage des TVA et heures locales.
// Route : #/outre-mer. Style : celui de la page « Pas de SIRET ? » (sans-siret.js) + classes .om-.
import { REGLES } from "./regles.js";
import { tr, traduire, langue } from "./langue.js";
import { esc } from "./commun.js";
import { stylesSansSiret } from "./sans-siret.js";

const T = REGLES.OUTRE_MER;
let minuteur = null;

function styles() {
  stylesSansSiret();
  if (document.getElementById("styles-outre-mer")) return;
  const s = document.createElement("style"); s.id = "styles-outre-mer";
  s.textContent = `
  .om-badge{display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border-radius:99px;border:1px solid rgba(124,227,193,.5);background:rgba(124,227,193,.1);color:#7CE3C1;font-size:13px;font-weight:800;letter-spacing:.08em}
  .om-badge::before{content:"";width:8px;height:8px;border-radius:50%;background:#7CE3C1;box-shadow:0 0 12px #7CE3C1;animation:omPouls 1.8s ease-in-out infinite}
  @keyframes omPouls{50%{opacity:.3}}
  .om-carte{position:relative;width:100%;aspect-ratio:16/10;border-radius:28px;overflow:hidden;background:radial-gradient(ellipse at 50% 30%,rgba(15,163,150,.25),transparent 60%),#070D1F;border:1px solid rgba(255,255,255,.1)}
  .om-carte svg{position:absolute;inset:0;width:100%;height:100%}
  .om-arc{fill:none;stroke:url(#omDegrade);stroke-width:.35;stroke-dasharray:2 1.4;animation:omFlux 3s linear infinite}
  @keyframes omFlux{to{stroke-dashoffset:-6.8}}
  .om-point{fill:#7CE3C1}.om-halo{fill:#7CE3C1;opacity:.25;transform-box:fill-box;transform-origin:center;animation:omHalo 2.4s ease-out infinite}
  @keyframes omHalo{from{transform:scale(.6);opacity:.5}to{transform:scale(3);opacity:0}}
  .om-metropole{fill:#F5C451}.om-etiq{font-size:2.6px;font-weight:800;fill:#E8F0FF}.om-etiq.petit{font-size:2.1px;fill:#BFD0E6;font-weight:700}
  .om-grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px;margin-top:22px}
  .om-terr{padding:18px;border-radius:22px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);cursor:pointer;text-align:left;color:inherit;font:inherit;transition:transform .2s,border-color .2s}
  .om-terr:hover,.om-terr.actif{transform:translateY(-3px);border-color:rgba(124,227,193,.6)}
  .om-terr h3{font-size:19px;margin:0!important}.om-terr .om-heure{font-size:34px;font-weight:800;letter-spacing:-.03em;margin-top:8px;color:#fff;font-variant-numeric:tabular-nums}
  .om-terr p{color:#8EA3C8;font-size:14px;margin-top:4px!important}
  .om-jour{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;vertical-align:middle}
  .om-detect{display:grid;grid-template-columns:1fr 1fr;gap:24px;align-items:center}
  .om-champ{display:flex;gap:10px;margin-top:16px}.om-champ input{flex:1;min-height:56px;border-radius:16px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:#fff;font:inherit;font-size:20px;padding:0 18px;letter-spacing:.08em}
  .om-champ input:focus-visible{outline:3px solid #7CE3C1;outline-offset:2px}
  .om-resultat{min-height:150px;padding:22px;border-radius:24px;background:#0A1124;border:1px dashed rgba(255,255,255,.18)}
  .om-resultat.ok{border-style:solid;border-color:rgba(124,227,193,.6);background:radial-gradient(ellipse at 90% 0%,rgba(124,227,193,.16),transparent 60%),#0A1124}
  .om-resultat h3{font-size:24px}.om-resultat p{color:#BFD0E6;margin-top:6px!important;line-height:1.5}
  .om-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}
  .om-btn2{display:inline-flex;align-items:center;min-height:48px;padding:0 18px;border-radius:99px;border:1px solid rgba(124,227,193,.5);color:#7CE3C1;font-weight:800;text-decoration:none}
  .om-route{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:22px;counter-reset:etape}
  .om-route .ss-carte{position:relative}.om-route .ss-carte.encours{border-color:rgba(124,227,193,.6)}
  .om-etat{display:inline-block;padding:4px 10px;border-radius:99px;font-size:12px;font-weight:800;letter-spacing:.06em;background:rgba(255,255,255,.08);color:#BFD0E6}
  .om-etat.on{background:rgba(124,227,193,.16);color:#7CE3C1}
  @media (max-width:980px){.om-detect,.om-route{grid-template-columns:1fr}}
  @media (prefers-reduced-motion:reduce){.om-arc,.om-halo,.om-badge::before{animation:none}}`;
  document.head.appendChild(s);
}

/** Territoire d'un code postal (exporté pour les tests). Saint-Barth et Saint-Martin avant la Guadeloupe. */
export function territoireDuCodePostal(cp) {
  const c = String(cp || "").replace(/\s/g, "");
  if (!/^\d{5}$/.test(c)) return null;
  return T.find(t => t.cp.length === 5 && c === t.cp) || T.find(t => t.cp.length === 3 && c.startsWith(t.cp)) || null;
}

/** Heure locale et décalage avec Paris (exporté pour les tests). */
export function heureLocale(fuseau, maintenant = new Date()) {
  const loc = langue === "fr" ? "fr-FR" : langue;
  const heure = new Intl.DateTimeFormat(loc, { timeZone: fuseau, hour: "2-digit", minute: "2-digit" }).format(maintenant);
  const h = z => { const p = new Intl.DateTimeFormat("en-GB", { timeZone: z, hour: "numeric", hourCycle: "h23", day: "numeric" }).formatToParts(maintenant);
    return Number(p.find(x => x.type === "day").value) * 24 + Number(p.find(x => x.type === "hour").value); };
  let ecart = h(fuseau) - h("Europe/Paris"); if (ecart > 12) ecart -= 24 * 31; if (ecart < -12) ecart += 24 * 31;
  const heureNum = Number(new Intl.DateTimeFormat("en-GB", { timeZone: fuseau, hour: "numeric", hourCycle: "h23" }).format(maintenant));
  return { heure, ecart, jour: heureNum >= 7 && heureNum < 19 };
}

const ecartTexte = e => e === 0 ? tr("même heure que Paris") : `${e > 0 ? "+" : "−"}${Math.abs(e)} h ${tr("par rapport à Paris")}`;

function carte() {
  const M = { x: 54, y: 26 };
  const arc = t => { const mx = (M.x + t.x) / 2, my = Math.min(M.y, t.y) - 8; return `M${M.x},${M.y} Q${mx},${my} ${t.x},${t.y}`; };
  return `<div class="om-carte" role="img" aria-label="${esc(tr("Carte : la Métropole reliée aux 7 territoires d'outre-mer ouverts aux pré-inscriptions"))}">
    <svg viewBox="0 15 94 58.75" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs><linearGradient id="omDegrade" x1="0" x2="1"><stop offset="0" stop-color="#F5C451"/><stop offset="1" stop-color="#7CE3C1"/></linearGradient></defs>
      ${T.map(t => `<path class="om-arc" d="${arc(t)}"/>`).join("")}
      <circle class="om-halo" cx="${M.x}" cy="${M.y}" r="1.4"/><circle class="om-metropole" cx="${M.x}" cy="${M.y}" r="1.4"/>
      <text class="om-etiq" x="${M.x + 2.2}" y="${M.y - 1.6}">${esc(tr("Métropole"))}</text>
      ${T.map((t, i) => `<circle class="om-halo" cx="${t.x}" cy="${t.y}" r="1" style="animation-delay:${i * .3}s"/><circle class="om-point" cx="${t.x}" cy="${t.y}" r="1"/>
        <text class="om-etiq petit" x="${t.x + (t.x > 50 ? 1.8 : -1.8)}" y="${t.y + .6}" text-anchor="${t.x > 50 ? "start" : "end"}">${esc(tr(t.nom))}</text>`).join("")}
    </svg></div>`;
}

function heros() {
  return `<section class="ss-heros"><div class="ss-aurore" aria-hidden="true"></div>
    <div><span class="om-badge">${tr("PRÉ-INSCRIPTIONS OUVERTES")}</span>
      <h1 class="ss-titre">${tr("Cleaneroo arrive")}<br><span style="background:linear-gradient(120deg,#F5C451,#7CE3C1);-webkit-background-clip:text;background-clip:text;color:transparent">${tr("en outre-mer.")}</span></h1>
      <p class="ss-lead">${tr("Guadeloupe, Martinique, Guyane, La Réunion, Mayotte, Saint-Barthélemy et Saint-Martin : les mêmes règles qu'en métropole, le même service de mise en relation, 100 % digitalisé. Clients, Cleaners, hôtels et conciergeries : pré-inscrivez-vous dès maintenant.")}</p>
      <div class="om-actions"><a class="ss-btn" href="#om-detect" data-aller="om-detect">${tr("Vérifier mon territoire")}</a></div></div>
    ${carte()}</section>`;
}

function horloges() {
  return `<section class="ss-sec"><span class="ss-sur">${tr("EN DIRECT")}</span><h2>${tr("Sept territoires, une seule plateforme")}</h2>
    <p class="ss-lead">${tr("L'heure locale de chaque territoire, en direct. À l'ouverture des réservations, chaque mission s'affichera à l'heure du lieu où elle a lieu.")}</p>
    <div class="om-grille">${T.map(t => `<button type="button" class="om-terr" data-terr="${t.id}"><h3>${esc(tr(t.nom))}</h3>
      <div class="om-heure" data-heure="${t.id}">--:--</div><p data-ecart="${t.id}"></p></button>`).join("")}</div></section>`;
}

function detecteur() {
  return `<section class="ss-sec" id="om-detect"><span class="ss-sur">${tr("VOTRE TERRITOIRE")}</span><h2>${tr("Êtes-vous dans un territoire ouvert ?")}</h2>
    <div class="om-detect"><div><p class="ss-lead" style="margin:0!important">${tr("Tapez votre code postal : Cleaneroo reconnaît votre territoire, son heure locale, et vous montre comment vous pré-inscrire.")}</p>
      <div class="om-champ"><input id="om-cp" inputmode="numeric" maxlength="5" autocomplete="postal-code" placeholder="97100" aria-label="${esc(tr("Code postal"))}"></div></div>
      <div class="om-resultat" data-resultat aria-live="polite"><p>${tr("Exemples : 97200 Fort-de-France, 97400 Saint-Denis, 97133 Saint-Barthélemy.")}</p></div></div></section>`;
}

function route() {
  const E = [["on", "Maintenant", "Pré-inscriptions", "Clients, Cleaners (avec ou sans SIRET), hôtels, campings et conciergeries peuvent déjà s'inscrire depuis les 7 territoires."],
    ["", "Ensuite", "Recrutement des Cleaners locaux", "Cleaneroo constitue un réseau de Cleaners vérifiés dans chaque territoire, avant toute réservation."],
    ["", "Bientôt", "Ouverture des réservations", "Avec les prix et taxes propres à chaque territoire et les horaires à l'heure locale. Les pré-inscrits sont prévenus en premier."]];
  return `<section class="ss-sec"><span class="ss-sur">${tr("LA FEUILLE DE ROUTE")}</span><h2>${tr("Comment Cleaneroo s'installe chez vous")}</h2>
    <div class="om-route">${E.map(([on, quand, t, d]) => `<div class="ss-carte${on ? " encours" : ""}"><span class="om-etat${on ? " on" : ""}">${tr(quand)}</span><h3 style="font-size:20px;margin:12px 0 6px!important">${tr(t)}</h3><p style="color:#BFD0E6;line-height:1.5">${tr(d)}</p></div>`).join("")}</div></section>`;
}

function final() {
  return `<section class="ss-final"><h2>${tr("Soyez les premiers de votre île.")}</h2>
    <p>${tr("Les pré-inscrits de chaque territoire seront prévenus en premier à l'ouverture.")}</p>
    <div class="om-actions" style="justify-content:center"><a class="ss-btn" href="#/compte/creer">${tr("Je cherche un ménage")}</a><a class="om-btn2" href="#/devenir-cleaneur">${tr("Je deviens Cleaner")}</a><a class="om-btn2" href="#/sans-siret">${tr("Sans SIRET (CESU, TESE)")}</a><a class="om-btn2" href="#/compte/hotellerie">${tr("Hôtel, camping, conciergerie")}</a></div>
    <p class="ss-mention">${tr("Cleaneroo est un service de mise en relation et n'est jamais employeur. Les prix, taxes et conditions propres à chaque territoire seront communiqués à l'ouverture des réservations.")}</p></section>`;
}

function resultat(boite, cp) {
  const t = territoireDuCodePostal(cp);
  if (String(cp).length < 5) { boite.className = "om-resultat"; boite.innerHTML = `<p>${tr("Exemples : 97200 Fort-de-France, 97400 Saint-Denis, 97133 Saint-Barthélemy.")}</p>`; return; }
  if (!t) { boite.className = "om-resultat"; boite.innerHTML = `<h3>${tr("Métropole")}</h3><p>${tr("Ce code postal est en métropole, où les pré-inscriptions sont aussi ouvertes.")}</p><div class="om-actions"><a class="om-btn2" href="#/carte">${tr("Cleaneroo près de chez vous")}</a></div>`; return; }
  const h = heureLocale(t.fuseau);
  boite.className = "om-resultat ok";
  boite.innerHTML = `<h3>${esc(tr(t.nom))}</h3><p><span class="om-jour" style="background:${h.jour ? "#F5C451" : "#7A5CF0"}"></span>${h.heure} · ${esc(ecartTexte(h.ecart))}</p>
    <p><b style="color:#7CE3C1">${tr("Pré-inscriptions ouvertes dans votre territoire.")}</b></p>
    <div class="om-actions"><a class="ss-btn" href="#/compte/creer">${tr("Je cherche un ménage")}</a><a class="om-btn2" href="#/devenir-cleaneur">${tr("Je deviens Cleaner")}</a><a class="om-btn2" href="#/sans-siret">${tr("Sans SIRET")}</a></div>`;
}

function majHorloges(vue) {
  if (!vue.isConnected) { clearInterval(minuteur); minuteur = null; return; }
  for (const t of T) {
    const h = heureLocale(t.fuseau), el = vue.querySelector(`[data-heure="${t.id}"]`), ec = vue.querySelector(`[data-ecart="${t.id}"]`);
    if (el) el.textContent = h.heure;
    if (ec) ec.innerHTML = `<span class="om-jour" style="background:${h.jour ? "#F5C451" : "#7A5CF0"}"></span>${esc(ecartTexte(h.ecart))}`;
  }
}

/** Route #/outre-mer. */
export async function pageOutreMer(vue) {
  styles();
  vue.innerHTML = `<div class="ss" lang="${esc(langue)}"><div class="ss-in">${heros()}${detecteur()}${horloges()}${route()}${final()}</div></div>`;
  traduire(vue);
  const cp = vue.querySelector("#om-cp"), boite = vue.querySelector("[data-resultat]");
  cp.oninput = () => { cp.value = cp.value.replace(/\D/g, "").slice(0, 5); resultat(boite, cp.value); };
  vue.querySelectorAll("[data-aller]").forEach(a => a.onclick = e => { e.preventDefault(); document.getElementById(a.dataset.aller)?.scrollIntoView({ behavior: "smooth" }); cp.focus({ preventScroll: true }); });
  vue.querySelectorAll("[data-terr]").forEach(b => b.onclick = () => { const t = T.find(x => x.id === b.dataset.terr); cp.value = t.cp.length === 5 ? t.cp : `${t.cp}00`; resultat(boite, cp.value);
    vue.querySelectorAll(".om-terr").forEach(x => x.classList.toggle("actif", x === b)); document.getElementById("om-detect").scrollIntoView({ behavior: "smooth" }); });
  majHorloges(vue);
  clearInterval(minuteur); minuteur = setInterval(() => majHorloges(vue), 20000);
}
