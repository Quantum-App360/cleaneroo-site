// Page « Cleaneroo en outre-mer » (12/12/2026, décision de Michael : « plus de territoire, Cleaneroo reste un service de
// mise en relation »). Pré-inscriptions ouvertes dans les 7 territoires où le droit français s'applique (REGLES.OUTRE_MER).
// Outils : détecteur de territoire par code postal, horloges locales en direct, carte animée Métropole ↔ territoires.
// Aucune promesse de prix ou de date : les réservations ouvriront après réglage des TVA et heures locales.
// Route : #/outre-mer. Style : celui de la page « Pas de SIRET ? » (sans-siret.js) + classes .om-.
import { REGLES, euros } from "./regles.js";
import { tr, traduire, langue } from "./langue.js";
import { esc } from "./commun.js";
import { stylesSansSiret } from "./sans-siret.js";
import { territoireDuCodePostal, ficheTerritoire, territoireNonPrevu } from "./territoires.js";
import { supabase } from "./donnees.js";
import { yachtsHtml as yachtsSection, brancherYachts, STYLES_YACHTS } from "./yachts-om.js";
import { ILES_IMMERSIVES, heroImmersif, metierHtml, brancherHeroImmersif } from "./heros-iles.js";   // 23/12/2026

const T = REGLES.OUTRE_MER;
const IMG = "/assets/img/";   // illustrations de Vincent (espaces/ et rubriques/)
export const BESOINS = {
  locations: ["Locations de vacances", "Ménage entre deux voyageurs, linge et préparation des arrivées.", "rubriques/cleaner-rental-640.webp"],
  hotels: ["Hôtels et résidences", "Chambres, parties communes et renforts en haute saison.", "rubriques/cleaner-hospitality-640.webp"],
  maisons: ["Maisons et appartements", "Ménage régulier ou ponctuel, avec ou sans SIRET (CESU).", "rubriques/cleaner-home-640.webp"],
  piscines: ["Piscines et extérieurs", "Entretien des piscines, terrasses et jardins.", "rubriques/cleaner-pool-640.webp"],
  bateaux: ["Bateaux et marinas", "Nettoyage des bateaux entre deux sorties ou deux locations.", "rubriques/cleaner-boat-640.webp"],
  bureaux: ["Bureaux et commerces", "Entretien régulier des locaux professionnels.", "rubriques/cleaner-office-640.webp"],
  chantier: ["Fins de chantier", "Remise en état après travaux, avant une livraison ou une location.", "rubriques/cleaner-construction-640.webp"],
  villas: ["Villas haut de gamme", "Ménage soigné, préparation des arrivées et service discret, avec des Cleaners Pro.", "espaces/conciergerie-salon-clair.webp"],
  conciergeries: ["Conciergeries", "Des Cleaners vérifiés pour absorber les pics de rotations, tout piloté en ligne.", "espaces/client-pro-640.webp"],
};
export const INFOS = {
  guadeloupe: { villes: ["Pointe-à-Pitre", "Les Abymes", "Baie-Mahault", "Le Gosier", "Sainte-Anne", "Saint-François", "Basse-Terre", "Deshaies"], besoins: ["locations", "maisons", "hotels", "piscines", "bateaux"] },
  martinique: { villes: ["Fort-de-France", "Le Lamentin", "Schœlcher", "Le Robert", "Les Trois-Îlets", "Le Diamant", "Sainte-Anne", "Le François"], besoins: ["locations", "maisons", "hotels", "piscines", "bateaux"] },
  guyane: { villes: ["Cayenne", "Kourou", "Matoury", "Rémire-Montjoly", "Saint-Laurent-du-Maroni"], besoins: ["maisons", "bureaux", "chantier", "locations"] },
  reunion: { villes: ["Saint-Denis", "Saint-Pierre", "Saint-Paul", "Saint-Gilles-les-Bains", "Le Tampon", "Saint-Leu", "Sainte-Marie"], besoins: ["locations", "maisons", "hotels", "piscines", "chantier"] },
  mayotte: { villes: ["Mamoudzou", "Koungou", "Dzaoudzi", "Dembéni"], besoins: ["maisons", "bureaux", "chantier"] },
  "saint-barthelemy": { villes: ["Gustavia", "Saint-Jean", "Flamands", "Lorient", "Grand Cul-de-Sac"], besoins: ["villas", "conciergeries", "piscines", "bateaux"] },
  "saint-martin": { villes: ["Marigot", "Grand-Case", "Baie-Nettlé", "Baie Orientale", "Sandy Ground"], besoins: ["villas", "conciergeries", "locations", "bateaux"] },
};
/** Code postal type d'un territoire (971 → 97100), pour lire sa fiche. */
export const cpDe = t => t.metro ? "75001" : t.cp.length === 5 ? t.cp : `${t.cp}00`;
/** Besoins d'un territoire (26/12/2026) : « avec ou sans SIRET (CESU) » seulement là où l'emploi direct est proposé (fiche du territoire). */
export function besoinsPour(t) {
  if (ficheTerritoire(cpDe(t)).sansSiret) return BESOINS;
  return { ...BESOINS, maisons: [BESOINS.maisons[0], "Ménage régulier ou ponctuel.", BESOINS.maisons[2]] };
}
/** Bouton « Sans SIRET » d'un territoire, ou la phrase qui dit qu'il n'y est pas encore proposé. */
const SANS_SIRET_ABSENT = "L'emploi direct (CESU) n'est pas encore proposé dans ce territoire.";
const boutonSansSiret = (t, libelle = "Sans SIRET (CESU, TESE)") => ficheTerritoire(cpDe(t)).sansSiret ? `<a class="om-btn2" href="#/sans-siret">${tr(libelle)}</a>` : "";
const mentionSansSiret = t => ficheTerritoire(cpDe(t)).sansSiret ? "" : `<p class="ss-mention" data-sans-siret-absent>${tr(SANS_SIRET_ABSENT)}</p>`;
INFOS.metropole = { villes: ["Paris", "Lyon", "Marseille", "Lille", "Bordeaux", "Toulouse", "Nantes", "Nice", "Gap"], besoins: ["maisons", "locations", "bureaux", "hotels", "chantier"] };
// Espace Métropole (23/12/2026, demande de Michael) : même page immersive que les îles, hors de la liste des territoires d'outre-mer.
const METRO = { id: "metropole", nom: "Métropole", cp: "75", fuseau: "Europe/Paris", metro: true };
let COMPTEURS = null;
async function lireCompteurs() {
  if (COMPTEURS) return COMPTEURS;
  try { const { data } = await supabase.rpc("outre_mer_compteurs"); COMPTEURS = data || {}; } catch { COMPTEURS = {}; }
  return COMPTEURS;
}
const totalDe = c => c ? (c.clients || 0) + (c.cleaners || 0) + (c.sans_siret || 0) + (c.pros || 0) : 0;
let minuteur = null;

/** Styles des pages outre-mer, réutilisés par les pages des lieux d'exception (lieux.js). */
export const stylesOutreMer = () => styles();
function styles() {
  stylesSansSiret();
  if (document.getElementById("styles-outre-mer")) return;
  const s = document.createElement("style"); s.id = "styles-outre-mer";
  s.textContent = STYLES_YACHTS + `
  .om-liste{margin:14px 0 0;padding-left:20px;color:#CFE3E0;line-height:1.7}
  .om-ycartes{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:14px;margin-top:18px}
  .om-ycartes h3,.om-ytarifs h3,.om-ylimites h3{margin:0 0 6px;font-size:17px;color:#fff}
  .om-ytarifs{margin-top:18px;padding:20px;border-radius:20px;border:1px solid rgba(245,196,81,.35);background:linear-gradient(135deg,rgba(245,196,81,.10),rgba(124,227,193,.06))}
  .om-ylignes{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr));gap:12px;margin:12px 0}
  .om-ylignes div{display:flex;flex-direction:column;gap:4px;padding:12px 14px;border-radius:14px;background:rgba(4,32,42,.55)}
  .om-ylignes b{font-size:14px;color:#CFE3E0}.om-ylignes span{font-size:24px;font-weight:800;color:#F5C451}
  .om-ylimites{margin-top:14px}.om-ylimites ul{margin:6px 0 0;padding-left:20px;line-height:1.7}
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
  .om-photos{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-top:22px}
  .om-photo{position:relative;border-radius:22px;overflow:hidden;aspect-ratio:4/5;background:#0A1124}
  .om-photo img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .6s}.om-photo:hover img{transform:scale(1.05)}
  .om-photo span{position:absolute;left:0;right:0;bottom:0;padding:40px 14px 14px;background:linear-gradient(transparent,rgba(5,8,22,.92));font-weight:800}
  .om-terrs{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px;margin-top:22px}
  .om-tcarte{display:block;padding:20px;border-radius:24px;text-decoration:none;color:inherit;background:radial-gradient(ellipse at 100% 0%,rgba(124,227,193,.14),transparent 60%),rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.12);transition:transform .2s,border-color .2s}
  .om-tcarte:hover{transform:translateY(-4px);border-color:rgba(124,227,193,.6)}
  .om-tcarte h3{font-size:21px;margin:0!important}.om-tcarte p{color:#BFD0E6;font-size:14px;margin-top:6px!important}
  .om-tcarte .om-fleche{color:#7CE3C1;font-weight:800;margin-top:10px;display:block}
  .om-prem{display:inline-block;margin-left:8px;padding:2px 8px;border-radius:99px;background:rgba(245,196,81,.16);color:#F5C451;font-size:11px;font-weight:800;letter-spacing:.06em;vertical-align:middle}
  .om-villes{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}.om-villes span{padding:8px 14px;border-radius:99px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);font-weight:700}
  .om-besoins{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:16px;margin-top:22px}
  .om-besoin{border-radius:24px;overflow:hidden;background:#0A1124;border:1px solid rgba(255,255,255,.1)}
  .om-besoin img{width:100%;aspect-ratio:16/10;object-fit:cover;display:block}.om-besoin div{padding:16px}.om-besoin h3{font-size:19px;margin:0 0 6px!important}.om-besoin p{color:#BFD0E6;line-height:1.5;font-size:15px}
  .om-compteur{display:flex;gap:18px;flex-wrap:wrap;margin-top:20px}.om-compteur div{min-width:110px}.om-compteur b{display:block;font-size:34px;font-weight:800;color:#fff;letter-spacing:-.03em}.om-compteur span{color:#8EA3C8;font-size:14px}
  .om-regles{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-top:22px}
  .om-regles .ss-carte b{display:block;font-size:26px;color:#fff;margin-top:6px}.om-regles .ss-carte p{color:#8EA3C8;font-size:14px;margin-top:6px!important;line-height:1.45}
  .om-hphoto{border-radius:28px;overflow:hidden;aspect-ratio:4/5;max-height:560px;box-shadow:0 30px 80px rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.12)}.om-hphoto img{width:100%;height:100%;object-fit:cover;display:block}
  .om-bandeau{margin:28px auto;max-width:1180px;padding:0 20px}
  .om-bandeau a{display:grid;grid-template-columns:1fr auto;gap:18px;align-items:center;padding:22px 26px;border-radius:26px;text-decoration:none;color:#E8F0FF;background:radial-gradient(ellipse at 10% 0%,rgba(245,196,81,.22),transparent 55%),radial-gradient(ellipse at 90% 100%,rgba(15,163,150,.35),transparent 60%),#050816;border:1px solid rgba(255,255,255,.12)}
  .om-bandeau b{font-size:20px}.om-bandeau p{margin:4px 0 0;color:#BFD0E6}.om-bandeau .om-go{padding:12px 20px;border-radius:99px;background:linear-gradient(120deg,#0FA396,#7CE3C1);color:#04202A;font-weight:800;white-space:nowrap}
  @media (max-width:980px){.om-detect,.om-route,.om-regles{grid-template-columns:1fr}.om-photos{grid-template-columns:1fr 1fr}.om-bandeau a{grid-template-columns:1fr}}
  @media (prefers-reduced-motion:reduce){.om-arc,.om-halo,.om-badge::before{animation:none}}`;
  document.head.appendChild(s);
}

/** Territoire d'un code postal : voir territoires.js (exporté ici pour les tests existants). */
export { territoireDuCodePostal };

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
      <p class="ss-lead">${tr("Guadeloupe, Martinique, Guyane, La Réunion, Mayotte, Saint-Barthélemy et Saint-Martin : le même service de mise en relation qu'en métropole, avec les règles de chaque territoire, 100 % digitalisé. Clients, Cleaners, hôtels et conciergeries : pré-inscrivez-vous dès maintenant.")}</p>
      <div class="om-actions"><a class="ss-btn" href="#om-detect" data-aller="om-detect">${tr("Vérifier mon territoire")}</a></div></div>
    ${carte()}</section>`;
}

function photos() {
  const L = ["locations", "piscines", "bateaux", "villas"];
  return `<section class="ss-sec"><span class="ss-sur">${tr("SUR PLACE")}</span><h2>${tr("Les besoins de chaque territoire, un seul réflexe")}</h2>
    <div class="om-photos">${L.map(k => `<div class="om-photo"><img src="${IMG}${BESOINS[k][2]}" alt="" loading="lazy"><span>${tr(BESOINS[k][0])}</span></div>`).join("")}</div></section>`;
}

function texteCompteur(c) {
  const n = totalDe(c);
  return n >= 5 ? `${n} ${tr("pré-inscrits")}` : tr("Soyez parmi les premiers inscrits");
}

function territoires(c) {
  return `<section class="ss-sec"><span class="ss-sur">${tr("CHOISISSEZ VOTRE TERRITOIRE")}</span><h2>${tr("Une page pour chaque territoire")}</h2>
    <div class="om-terrs">${[METRO, ...T].map(t => `<a class="om-tcarte${t.metro ? " om-metro" : ""}" href="#/outre-mer/${t.id}"><h3>${esc(tr(t.nom))}${t.premium ? `<span class="om-prem">${tr("PREMIUM")}</span>` : ""}</h3>
      <p>${INFOS[t.id].villes.slice(0, 3).map(esc).join(" · ")}</p><p data-cpt="${t.id}">${texteCompteur(c?.[t.id])}</p><span class="om-fleche">${tr("Découvrir")} →</span></a>`).join("")}</div></section>`;
}

function horloges() {
  return `<section class="ss-sec"><span class="ss-sur">${tr("EN DIRECT")}</span><h2>${tr("Sept territoires, une seule plateforme")}</h2>
    <p class="ss-lead">${tr("L'heure locale de chaque territoire, en direct. À l'ouverture des réservations, chaque mission s'affichera à l'heure du lieu où elle a lieu.")}</p>
    <div class="om-grille">${T.map(t => `<button type="button" class="om-terr" data-terr="${t.id}" data-lien="#/outre-mer/${t.id}"><h3>${esc(tr(t.nom))}</h3>
      <div class="om-heure" data-heure="${t.id}">--:--</div><p data-ecart="${t.id}"></p></button>`).join("")}</div></section>`;
}

function detecteur() {
  return `<section class="ss-sec" id="om-detect"><span class="ss-sur">${tr("VOTRE TERRITOIRE")}</span><h2>${tr("Êtes-vous dans un territoire ouvert ?")}</h2>
    <div class="om-detect"><div><p class="ss-lead" style="margin:0!important">${tr("Tapez votre code postal : Cleaneroo reconnaît votre territoire, son heure locale, et vous montre comment vous pré-inscrire.")}</p>
      <div class="om-champ"><input id="om-cp" inputmode="numeric" maxlength="5" autocomplete="postal-code" placeholder="97100" aria-label="${esc(tr("Code postal"))}"></div></div>
      <div class="om-resultat" data-resultat aria-live="polite"><p>${tr("Exemples : 97200 Fort-de-France, 97400 Saint-Denis, 97133 Saint-Barthélemy.")}</p></div></div></section>`;
}

function route() {
  const E = [["on", "Maintenant", "Pré-inscriptions", "Clients, Cleaners, hôtels, campings et conciergeries peuvent déjà s'inscrire depuis les 7 territoires."],
    ["", "Ensuite", "Recrutement des Cleaners locaux", "Cleaneroo constitue un réseau de Cleaners vérifiés dans chaque territoire, avant toute réservation."],
    ["", "Bientôt", "Ouverture des réservations", "Avec les prix et taxes propres à chaque territoire et les horaires à l'heure locale. Les pré-inscrits sont prévenus en premier."]];
  return `<section class="ss-sec"><span class="ss-sur">${tr("LA FEUILLE DE ROUTE")}</span><h2>${tr("Comment Cleaneroo s'installe chez vous")}</h2>
    <div class="om-route">${E.map(([on, quand, t, d]) => `<div class="ss-carte${on ? " encours" : ""}"><span class="om-etat${on ? " on" : ""}">${tr(quand)}</span><h3 style="font-size:20px;margin:12px 0 6px!important">${tr(t)}</h3><p style="color:#BFD0E6;line-height:1.5">${tr(d)}</p></div>`).join("")}</div></section>`;
}

function final() {
  return `<section class="ss-final"><h2>${tr("Soyez les premiers de votre territoire.")}</h2>
    <p>${tr("Les pré-inscrits de chaque territoire seront prévenus en premier à l'ouverture.")}</p>
    <div class="om-actions" style="justify-content:center"><a class="ss-btn" href="#/compte/creer">${tr("Je cherche un ménage")}</a><a class="om-btn2" href="#/devenir-cleaneur">${tr("Je deviens Cleaner")}</a><a class="om-btn2" href="#/sans-siret">${tr("Sans SIRET (CESU, TESE)")}</a><a class="om-btn2" href="#/compte/hotellerie">${tr("Hôtel, camping, conciergerie")}</a></div>
    <p class="ss-mention">${tr("Cleaneroo est un service de mise en relation et n'est jamais employeur. Les prix, taxes et conditions propres à chaque territoire seront communiqués à l'ouverture des réservations.")}</p></section>`;
}

function resultat(boite, cp) {
  const t = territoireDuCodePostal(cp);
  if (String(cp).length < 5) { boite.className = "om-resultat"; boite.innerHTML = `<p>${tr("Exemples : 97200 Fort-de-France, 97400 Saint-Denis, 97133 Saint-Barthélemy.")}</p>`; return; }
  // 26/12/2026 : 975, 986, 987, 988 et codes inconnus en 97/98 : pas encore prévu ; « Être prévenu » ouvre la demande de rappel.
  if (!t && territoireNonPrevu(cp)) { boite.className = "om-resultat"; boite.innerHTML = `<p><b>${tr("Cleaneroo n'est pas encore prévu dans ce territoire.")}</b></p><div class="om-actions"><button type="button" class="om-btn2" data-rappel>${tr("Être prévenu")}</button></div>`; return; }
  if (!t) { boite.className = "om-resultat"; boite.innerHTML = `<h3>${tr("Métropole")}</h3><p>${tr("Ce code postal est en métropole, où les inscriptions sont ouvertes.")}</p><div class="om-actions"><a class="om-btn2" href="#/carte">${tr("Cleaneroo près de chez vous")}</a></div>`; return; }
  const h = heureLocale(t.fuseau);
  boite.className = "om-resultat ok";
  boite.innerHTML = `<h3>${esc(tr(t.nom))}</h3><p><span class="om-jour" style="background:${h.jour ? "#F5C451" : "#7A5CF0"}"></span>${h.heure} · ${esc(ecartTexte(h.ecart))}</p>
    <p><b style="color:#7CE3C1">${tr("Pré-inscriptions ouvertes dans votre territoire.")}</b></p>
    <div class="om-actions"><a class="ss-btn" href="#/compte/creer">${tr("Je cherche un ménage")}</a><a class="om-btn2" href="#/devenir-cleaneur">${tr("Je deviens Cleaner")}</a>${boutonSansSiret(t, "Sans SIRET")}</div>${mentionSansSiret(t)}`;
}

function majHorloges(vue) {
  if (!vue.isConnected) { clearInterval(minuteur); minuteur = null; return; }
  for (const t of T) {
    const h = heureLocale(t.fuseau), el = vue.querySelector(`[data-heure="${t.id}"]`), ec = vue.querySelector(`[data-ecart="${t.id}"]`);
    if (el) el.textContent = h.heure;
    if (ec) ec.innerHTML = `<span class="om-jour" style="background:${h.jour ? "#F5C451" : "#7A5CF0"}"></span>${esc(ecartTexte(h.ecart))}`;
  }
}

/* ------------------------------------------------------------------ page d'un territoire (#/outre-mer/<id>) */

// 26/12/2026 (Vincent) : cartes « Smic horaire brut » et « TVA sur les frais Cleaneroo » retirées des pages de territoire ;
// l'heure locale reste. Les taux restent dans REGLES.OUTRE_MER pour le calcul, en attente de l'expert-comptable.
function regles(t) {
  return `<section class="ss-sec"><span class="ss-sur">${tr("LES RÈGLES DU TERRITOIRE, APPLIQUÉES")}</span><h2>${tr("Pensé pour votre territoire, pas pour Paris")}</h2>
    <div class="om-regles">
      <div class="ss-carte"><span class="om-etat on">${tr("Heure locale")}</span><b data-heure="${t.id}">--:--</b><p data-ecart="${t.id}"></p><p>${tr("Les heures de mission sont toujours celles du lieu, même si vous réservez depuis la métropole.")}</p></div>
    </div></section>`;
}

/* ------------------------------------------------------------------ offre Yachts (12/12/2026, grand chantier, partie 4.3) */

const PORTS = { "saint-barthelemy": "Port de Gustavia, rotations entre deux charters : vos bateaux prêts à l'heure, par des Cleaners vérifiés, avec photos avant et après.",
  "saint-martin": "Marina Fort Louis à Marigot, Anse Marcel : vos bateaux prêts entre deux charters, par des Cleaners vérifiés, avec photos avant et après." };
const LONGUEURS = [12, 18, 24];
// Refonte du 18/12/2026 : la section est dans yachts-om.js (illustration de nuit, visite à bord animée, textes dynamiques).
function yachtsHtml(t) { return yachtsSection(t, PORTS); }
/** Prix affichés : le vrai calcul de Cleaneroo (estimation.js), formule « entre deux charters », au code postal du territoire. */
async function remplirPrixYachts(vue) {
  const boite = vue.querySelector("[data-yacht-prix]"); if (!boite) return;
  // 26/12/2026 : aucun prix calculé pour un code postal en 97 tant que les réservations ne sont pas ouvertes.
  if (!ficheTerritoire(boite.dataset.yachtPrix).prix) { boite.querySelectorAll("[data-yacht-l]").forEach(el => { el.textContent = tr("Prix communiqués à l'ouverture dans votre territoire"); el.classList.add("om-prix-attente"); }); return; }
  try {
    const [{ brouillonExemple }, { calculer, entreeEstimation }] = await Promise.all([import("./reserver.js"), import("./estimation.js")]);
    for (const el of boite.querySelectorAll("[data-yacht-l]")) {
      const b = brouillonExemple("boat", { formuleId: "charter", typeLieuId: "moteur", surface: +el.dataset.yachtL, codePostal: boite.dataset.yachtPrix });
      const c = calculer(entreeEstimation(b, true, null)).totalAPayerC; el.dataset.c = c; el.textContent = euros(c);   // frais de service compris
    }
  } catch { boite.querySelectorAll("[data-yacht-l]").forEach(el => { el.textContent = tr("sur l'estimation"); }); }
}

// 15/12/2026 (Vincent : « je clique, je suis en montagne, adapte le décor ») : une photo d'en-tête tropicale par territoire
// (assets/img/outre-mer/en-tete-<territoire>.webp), au lieu de la photo du premier besoin, prise en métropole.
function pageTerritoireHtml(t, c) {
  const info = INFOS[t.id], B = besoinsPour(t);
  const n = totalDe(c);
  // 23/12/2026 (directive de Michael) : les six territoires ont une scène immersive ; Saint-Barthélemy garde la sienne (référence).
  const immersif = ILES_IMMERSIVES.includes(t.id);
  return `${immersif ? heroImmersif(t, info, c) + metierHtml(ficheTerritoire(cpDe(t)).sansSiret)   /* avant/après retiré le 23/12/2026 (Michael) */ : `<section class="ss-heros"><div class="ss-aurore" aria-hidden="true"></div>
      <div><span class="om-badge">${tr("PRÉ-INSCRIPTIONS OUVERTES")}</span>
        <h1 class="ss-titre">${tr("Cleaneroo")}<br><span style="background:linear-gradient(120deg,#F5C451,#7CE3C1);-webkit-background-clip:text;background-clip:text;color:transparent">${esc(tr(t.nom))}</span></h1>
        <p class="ss-lead">${t.premium ? tr("Villas, conciergeries, bateaux : des Cleaners vérifiés, réservés et payés en ligne, avec le niveau d'exigence de l'île.") : tr(ficheTerritoire(cpDe(t)).sansSiret ? "Le ménage 100 % digitalisé arrive chez vous : des Cleaners vérifiés près de chez vous, avec ou sans SIRET, réservés et payés en ligne." : "Le ménage 100 % digitalisé arrive chez vous : des Cleaners vérifiés près de chez vous, réservés et payés en ligne.")}</p>
        <div class="om-compteur">${n >= 5 ? `<div><b>${c.cleaners + c.sans_siret}</b><span>${tr("Cleaners pré-inscrits")}</span></div><div><b>${c.clients}</b><span>${tr("clients pré-inscrits")}</span></div><div><b>${c.pros}</b><span>${tr("professionnels")}</span></div>`
          : `<div><b>${tr("Top départ")}</b><span>${tr("Soyez parmi les premiers inscrits de votre territoire")}</span></div>`}</div>
        <div class="om-actions"><a class="ss-btn" href="#/compte/creer">${tr("Je cherche un ménage")}</a><a class="om-btn2" href="#/devenir-cleaneur">${tr("Je deviens Cleaner")}</a></div></div>
      <div class="om-hphoto"><img src="${IMG}outre-mer/en-tete-${t.id}.webp" srcset="${IMG}outre-mer/en-tete-${t.id}-480.webp 480w, ${IMG}outre-mer/en-tete-${t.id}.webp 900w"
        sizes="(max-width: 980px) 92vw, 448px" width="900" height="1125" alt=""></div></section>`}
    <section class="ss-sec"><span class="ss-sur">${tr("VILLES")}</span><h2>${tr("Partout sur le territoire")}</h2>
      <div class="om-villes">${info.villes.map(v => `<span>${esc(v)}</span>`).join("")}<span>${tr("et toutes les communes")}</span></div></section>
    <section class="ss-sec"><span class="ss-sur">${tr("VOS BESOINS")}</span><h2>${tr("Ce que Cleaneroo fera pour vous")}</h2>
      <div class="om-besoins">${info.besoins.map(k => `<div class="om-besoin"><img src="${IMG}${B[k][2]}" alt="" loading="lazy"><div><h3>${tr(B[k][0])}</h3><p>${tr(B[k][1])}</p></div></div>`).join("")}</div></section>
    ${t.premium ? `<section class="ss-sec"><div class="ss-carte-forte"><span class="om-prem" style="margin:0">${tr("PREMIUM")}</span>
      <h2 style="margin-top:10px">${tr("Villas et conciergeries : l'offre Pro")}</h2>
      <p data-lien-signature hidden></p>
      <p class="ss-lead">${tr("Des Cleaners Pro sélectionnés, des passages planifiés entre chaque séjour et un suivi en ligne de chaque mission.")}</p>
      ${t.id === "saint-barthelemy" ? `<p class="ss-lead" style="margin-top:8px!important">${tr("Une grille tarifaire propre à Saint-Barthélemy, alignée sur le niveau de vie de l'île : des Cleaners mieux rémunérés et un service à la hauteur.")}</p>` : ""}
      <ul class="om-liste">${["Contrat de saison : passages planifiés entre chaque séjour",
        "Rapport photo avant et après à chaque passage", "Conciergeries pré-inscrites prévenues en premier à l'ouverture"].map(x => `<li>${tr(x)}</li>`).join("")}</ul>
      <div class="om-actions"><a class="ss-btn" href="#/compte/hotellerie">${tr("Pré-inscrire ma conciergerie")}</a><a class="om-btn2" href="#/devenir-cleaneur">${tr("Je suis Cleaner Pro")}</a></div></div></section>
    ${yachtsHtml(t)}` : ""}
    <div data-de-passage></div>
    ${t.metro ? "" : regles(t)}
    <section class="ss-final"><h2>${t.metro ? tr("Soyez les premiers de votre ville.") : tr("Soyez les premiers de votre territoire.")}</h2><p>${tr("Les pré-inscrits de chaque territoire seront prévenus en premier à l'ouverture.")}</p>
      <div class="om-actions" style="justify-content:center"><a class="ss-btn" href="#/compte/creer">${tr("Je cherche un ménage")}</a><a class="om-btn2" href="${t.metro ? "#/devenir-cleaneur" : `#/recrutement/${t.id}`}">${tr("Je deviens Cleaner")}</a>${boutonSansSiret(t)}<a class="om-btn2" href="#/compte/hotellerie">${tr("Hôtel, camping, conciergerie")}</a></div>${mentionSansSiret(t)}
      <div class="om-villes" style="justify-content:center;margin-top:22px">${[METRO, ...T].filter(x => x.id !== t.id).map(x => `<a class="om-btn2" href="#/outre-mer/${x.id}">${esc(tr(x.nom))}</a>`).join("")}<a class="om-btn2" href="#/outre-mer">${tr("Tous les territoires")}</a></div>
      <p class="ss-mention">${tr("Cleaneroo est un service de mise en relation et n'est jamais employeur. Les prix, taxes et conditions propres à chaque territoire seront communiqués à l'ouverture des réservations.")}</p></section>`;
}

/* ------------------------------------------------------------------ bandeau de l'accueil */

/** Remplit [data-bandeau-outre-mer] de l'accueil. */
export function brancherBandeauOutreMer(racine) {
  const boite = racine.querySelector("[data-bandeau-outre-mer]"); if (!boite) return;
  styles();
  boite.outerHTML = `<div class="om-bandeau"><a href="#/outre-mer"><div><b>${tr("Nouveau : Cleaneroo arrive en outre-mer")}</b>
    <p>${tr("Guadeloupe, Martinique, Guyane, La Réunion, Mayotte, Saint-Barthélemy, Saint-Martin : inscriptions ouvertes.")}</p></div><span class="om-go">${tr("Découvrir")} →</span></a></div>`;
}

/** Route #/outre-mer et #/outre-mer/<territoire>. */
export async function pageOutreMer(vue, id = "") {
  styles();
  const c = await lireCompteurs();
  const t = T.find(x => x.id === id) || (id === "metropole" ? METRO : null);
  if (t) {
    vue.innerHTML = `<div class="ss" lang="${esc(langue)}"><div class="ss-in">${pageTerritoireHtml(t, c[t.id] || {})}</div></div>`;
    traduire(vue);
    remplirPrixYachts(vue); brancherYachts(vue);
    if (ILES_IMMERSIVES.includes(t.id)) brancherHeroImmersif(vue, t, besoinsPour(t));
    // Mode Voyage (19/12/2026) : Cleaners Pro de passage sur l'île dans les 60 prochains jours (prénom et initiale seulement).
    if (!t.metro) import("./cartes.js").then(async ({ coordonnees }) => {
      const pos = await coordonnees("", t.cp.length === 5 ? t.cp : `${t.cp}00`, tr(t.nom)).catch(() => null); if (!pos) return;
      const { data, error } = await supabase.rpc("cleaneurs_de_passage", { p_lat: pos.lat, p_lon: pos.lon, p_km: 60 });
      const z = vue.querySelector("[data-de-passage]"); if (error || !data?.length || !z) return;
      z.innerHTML = `<section class="ss-sec"><span class="ss-sur">${tr("DE PASSAGE")}</span><h2>${tr("Cleaners Pro de passage dans votre territoire")}</h2>
        <p class="ss-lead">${tr("Ils arrivent bientôt et pourront prendre vos demandes pendant leur séjour.")}</p>
        <div class="om-ycartes">${data.map(c => `<div class="ss-carte"><h3>${esc(c.prenom || "")} ${esc(c.initiale || "")}.</h3><p>${esc(c.ville)} · ${new Date(c.debut + "T12:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" })} → ${new Date(c.fin + "T12:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" })}<br>${c.missions_faites} ${tr(c.missions_faites > 1 ? "missions réalisées" : "mission réalisée")}</p></div>`).join("")}</div></section>`;
    }).catch(() => null);
    majHorloges(vue); clearInterval(minuteur); minuteur = setInterval(() => majHorloges(vue), 20000);
    document.title = `Cleaneroo ${tr(t.nom)}`;
    // Signature îles (17/12/2026, en aperçu) : lien vers l'espace des villas pour la gestion et les testeurs.
    const zs = vue.querySelector("[data-lien-signature]");
    if (zs) supabase.rpc("signature_visible").then(r => { if (r.data) { zs.hidden = false; zs.innerHTML = `<a class="bouton" href="#/signature">${tr("Ouvrir l'espace Signature îles")}</a>`; } }, () => null);
    return;
  }
  vue.innerHTML = `<div class="ss" lang="${esc(langue)}"><div class="ss-in">${heros()}${territoires(c)}${photos()}${detecteur()}${horloges()}${route()}${final()}</div></div>`;
  traduire(vue);
  const cp = vue.querySelector("#om-cp"), boite = vue.querySelector("[data-resultat]");
  cp.oninput = () => { cp.value = cp.value.replace(/\D/g, "").slice(0, 5); resultat(boite, cp.value); };
  vue.querySelectorAll("[data-aller]").forEach(a => a.onclick = e => { e.preventDefault(); document.getElementById(a.dataset.aller)?.scrollIntoView({ behavior: "smooth" }); cp.focus({ preventScroll: true }); });
  vue.querySelectorAll("[data-lien]").forEach(b => b.onclick = () => { location.hash = b.dataset.lien; });
  majHorloges(vue);
  clearInterval(minuteur); minuteur = setInterval(() => majHorloges(vue), 20000);
}
