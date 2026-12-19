// Espace Voyageur des Cleaners Pro (#/voyage), 19/12/2026. Michael : « quand ils sont en voyage, il faut qu'ils voyagent à
// travers leur espace voyageur : yacht, plage, villa de luxe ou chalet d'altitude et neige selon leur lieu de voyage ; le but est
// de les faire voyager et imaginer des missions pendant leur voyage ».
// Le décor change avec l'étape (en cours, sinon la prochaine) :
// - yacht : grands ports de plaisance ;
// - îles : outre-mer, avec la photo de chaque territoire ;
// - chalet : montagne, avec de la neige qui tombe en hiver ;
// - villa : Côte d'Azur et Corse ;
// - plage : autres côtes ;
// - ville : partout ailleurs.
// Le Cleaner peut changer de décor (choix gardé sur l'appareil). Le décor est déduit du lieu saisi pour l'étape : aucun suivi de
// position.
// Contenu de l'espace : itinéraire, missions réelles sur la route groupées par jour, exemples de missions du lieu (marqués
// « Exemple »), renforts de saison, demande par zone (chiffres réels), bilan du voyage et badge Cleaner Nomade.
import { supabase, session, monProfil, missionsDisponibles, mesMissions, tableauCleaneur } from "./donnees.js";
import { tr, traduire, langue } from "./langue.js";
import { esc, afficherToast } from "./commun.js";
import { euros } from "./regles.js";
import { mesVoyages, etapeA, blocVoyage } from "./voyage-cleaneur.js";
import { animerPhoto } from "./scene-animee.js";

const IMG = "assets/img/";
const AMBIANCES = {
  yacht: { nom: "Yacht et port", image: `${IMG}outre-mer/yacht-gustavia.webp`, effet: "eclats", accroche: "Entre deux charters, le port vous attend." },
  iles: { nom: "Îles", image: null, effet: "eclats", accroche: "Sable chaud, eau turquoise et missions au soleil." },
  chalet: { nom: "Chalet et neige", image: `${IMG}voyage/chalet.webp`, effet: "neige", accroche: "Les chalets se préparent entre deux semaines de ski." },
  villa: { nom: "Villa de luxe", image: `${IMG}voyage/villa.webp`, effet: "eclats", accroche: "Piscines, terrasses et villas face à la mer." },
  plage: { nom: "Plage", image: `${IMG}voyage/plage.webp`, effet: "eclats", accroche: "Maisons de vacances et rotations du samedi." },
  lac: { nom: "Lac et montagne", image: `${IMG}voyage/lac.webp`, effet: "lumieres", accroche: "Chalets d'été, lacs et grand air." },
  ville: { nom: "Ville", image: `${IMG}voyage/ville.webp`, effet: "lumieres", accroche: "Appartements, bureaux et séjours de quelques jours." }};
// Zones animées de chaque photo (fractions de l'image) : l'eau ondule, le vent fait bouger herbes et feuillages.
const SCENES = {
  yacht: { eau: [[0, .25, 1, 1, 1]], sauf: [.485, .26, .91, .80], centre: .70 },
  plage: { eau: [[0, .55, .56, .78, 1], [0, .70, .42, .86, .5]], vent: [[.22, .58, 1, 1, 1.2]], centre: .62 },
  villa: { eau: [[0, .25, .40, 1, 1], [.40, .25, .56, .46, 1], [.53, .45, .84, .66, .5]], vent: [[.55, 0, 1, .36, .5], [.70, .68, 1, 1, .8]], centre: .72 },
  chalet: { vent: [[.86, 0, 1, .9, .25]], centre: .66 }};
const ILES = { "971": "guadeloupe", "972": "martinique", "973": "guyane", "974": "reunion", "976": "mayotte", "977": "saint-barthelemy", "978": "saint-martin" };
const PORTS = ["97133", "97150", "06600", "06400", "06230", "83990", "06310", "98000", "06160"];
const MONTAGNE = ["73", "74", "05", "04", "38", "65", "09", "25", "39", "88", "68", "63", "15"];
const RIVIERA = ["06", "83", "2A", "2B", "13"];
const COTES = ["34", "30", "11", "66", "64", "40", "33", "17", "85", "44", "56", "29", "22", "35", "50", "14", "76", "80", "62", "59"];
const EXEMPLES = {
  yacht: [["cleaner-boat", "Préparation entre deux charters", "Cabines, carré, cuisine et pont avant l'arrivée des passagers."], ["cleaner-rental", "Villa de location", "Rotation entre deux séjours, linge et accueil."]],
  iles: [["cleaner-rental", "Location saisonnière", "Ménage entre deux voyageurs, linge et kit d'accueil."], ["cleaner-pool", "Villa avec piscine", "Entretien de la maison et du bassin."]],
  chalet: [["cleaner-rental", "Chalet entre deux locations", "Ménage complet, lits faits et linge mis en place pour le samedi."], ["cleaner-hospitality", "Résidence de tourisme", "Renfort des équipes les jours de grands départs."]],
  villa: [["cleaner-pool", "Villa avec piscine", "Entretien de la villa, de la terrasse et du bassin."], ["cleaner-rental", "Location saisonnière", "Rotation entre deux séjours."]],
  plage: [["cleaner-rental", "Maison de vacances", "Ménage entre deux familles, linge et terrasse."], ["cleaner-leisure", "Camping et mobil-homes", "Rotations du samedi en haute saison."]],
  lac: [["cleaner-rental", "Chalet d'été", "Ménage entre deux locations, terrasse et linge."], ["cleaner-hospitality", "Hôtel au bord du lac", "Renfort des équipes les week-ends de beau temps."]],
  ville: [["cleaner-home", "Appartement", "Ménage ponctuel ou de fin de séjour."], ["cleaner-office", "Bureaux", "Passage tôt le matin ou en soirée."]]};

/** Décor proposé pour une étape (code postal et saison). */
export function ambianceDe(e) {
  const cp = String(e?.code_postal || ""), d2 = cp.slice(0, 2), mois = new Date(`${e?.debut || ""}T12:00:00`).getMonth();
  if (PORTS.includes(cp)) return "yacht";
  if (d2 === "97" || d2 === "98") return "iles";
  if (cp.startsWith("20")) return "villa";
  if (MONTAGNE.includes(d2)) return mois >= 10 || mois <= 3 ? "chalet" : "lac";
  if (RIVIERA.includes(d2)) return "villa";
  if (COTES.includes(d2)) return "plage";
  return "ville";
}
const neigeuse = e => { const m = new Date(`${e?.debut || ""}T12:00:00`).getMonth(); return m >= 10 || m <= 3; };
const cle = e => `cleaneroo-ambiance-${e?.id}`;
function ambianceChoisie(e) { try { return localStorage.getItem(cle(e)) || ambianceDe(e); } catch { return ambianceDe(e); } }
function imageDe(a, e) { return a === "iles" ? `${IMG}outre-mer/en-tete-${ILES[String(e?.code_postal || "").slice(0, 3)] || "guadeloupe"}.webp` : AMBIANCES[a].image; }
const jour = d => new Date(d).toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
const dateCourte = s => new Date(`${s}T12:00:00`).toLocaleDateString(langue, { day: "numeric", month: "short" });

/** Route #/voyage */
export async function pageEspaceVoyageur(vue) {
  const s = await session().catch(() => null);
  if (!s) { location.replace("#/compte"); return; }
  const p = await monProfil().catch(() => null);
  if (!p || !(p.statuts || []).includes("cleaneur")) { location.replace("#/compte"); return; }
  const [voyages, tous, tableau, dispo, miennes, renforts, zones] = await Promise.all([
    mesVoyages().catch(() => []),
    supabase.rpc("mes_voyages_tous").then(r => r.error ? null : r.data).catch(() => null),
    tableauCleaneur().catch(() => null),
    missionsDisponibles().then(x => x || []).catch(() => []),
    mesMissions().then(x => x || []).catch(() => []),
    supabase.from("renforts_saison").select("*").eq("statut", "OUVERT").gte("fin", jour(new Date())).order("debut").limit(30).then(r => r.error ? null : r.data).catch(() => null),
    supabase.rpc("demande_par_zone").then(r => r.error ? null : r.data).catch(() => null)]);
  const formule = tableau?.formule;
  const etapes = voyages.filter(v => v.fin >= jour(new Date()));
  const e = etapeA(etapes) || etapes[0] || null;
  const a = e ? ambianceChoisie(e) : "villa";
  const amb = AMBIANCES[a], img = imageDe(a, e);
  const effet = a === "chalet" && !neigeuse(e) ? "eclats" : amb.effet;
  const aujourdhui = jour(new Date());
  const enCours = e && e.debut <= aujourdhui;
  const jours = e ? Math.round((new Date(e.fin) - new Date(e.debut)) / 86400000) + 1 : 0;
  const jourN = e && enCours ? Math.round((new Date(aujourdhui) - new Date(e.debut)) / 86400000) + 1 : 0;
  const dans = e && !enCours ? Math.round((new Date(e.debut) - new Date(aujourdhui)) / 86400000) : 0;
  // Missions réelles sur la route : celles dont la date tombe dans une étape (la base ne montre que celles autour du lieu).
  const surRoute = dispo.filter(m => m.creneau && etapeA(etapes, m.creneau));
  const parJour = new Map(); surRoute.forEach(m => { const k = jour(m.creneau); parJour.set(k, [...(parJour.get(k) || []), m]); });
  // Bilan : missions terminées pendant des étapes passées ou en cours.
  const historique = tous || voyages;
  const faites = miennes.filter(m => m.statut === "TERMINEE" && m.creneau && etapeA(historique, m.creneau));
  const voyagesAvecMission = new Set(faites.map(m => etapeA(historique, m.creneau)?.id)).size;
  const heures = Math.round(faites.reduce((t, m) => t + (m.duree_min || 0), 0) / 60);
  const nomade = voyagesAvecMission >= 3;
  const renfortsProches = (renforts || []).filter(r => etapes.some(v => r.debut <= v.fin && r.fin >= v.debut && distance(v, r) <= Math.max(30, v.rayon_km * 2)));

  styles();
  vue.innerHTML = `<div class="vy vy-${a}">
    <section class="vy-hero">
      <div class="vy-photo" style="background-image:url(${img})"></div><canvas class="vy-gl" aria-hidden="true"></canvas><canvas class="vy-effet" data-effet="${effet}" aria-hidden="true"></canvas><div class="vy-voile"></div>
      <div class="vy-hero-txt">
        <span class="vy-sur">${tr("Espace Voyageur")}${nomade ? ` · <b class="vy-nomade">${tr("Cleaner Nomade")}</b>` : ""}</span>
        ${e ? `<h1 class="vy-lieu">${esc(e.ville).split("").map((c, i) => `<span style="--i:${i}">${c === " " ? "&nbsp;" : c}</span>`).join("")}</h1>
          <p class="vy-accroche">${tr(amb.accroche)}</p>
          <div class="vy-puces"><span>${enCours ? `${tr("Jour")} ${jourN} ${tr("sur")} ${jours}` : `${tr("Départ dans")} ${dans} ${tr(dans > 1 ? "jours" : "jour")}`}</span>
            <span>${tr("Du")} ${esc(dateCourte(e.debut))} ${tr("au")} ${esc(dateCourte(e.fin))}</span><span>${e.rayon_km} km</span><span>${e.max_par_semaine}/${tr("semaine")}</span></div>`
        : `<h1 class="vy-lieu">${[...tr("Où partez-vous ?")].map((c, i) => `<span style="--i:${i}">${c === " " ? "&nbsp;" : c}</span>`).join("")}</h1>
          <p class="vy-accroche">${tr("Indiquez votre prochaine destination : votre espace prend les couleurs du lieu et vous montre les missions qui vous y attendent.")}</p>`}
        ${e ? `<div class="vy-decors" role="group" aria-label="${esc(tr("Décor"))}">${Object.entries(AMBIANCES).map(([k, x]) => `<button type="button" data-decor="${k}" class="${k === a ? "actif" : ""}">${tr(x.nom)}</button>`).join("")}</div>` : ""}
      </div>
    </section>

    ${etapes.length ? `<section class="vy-sec"><h2>${tr("Votre itinéraire")}</h2>
      <div class="vy-route">${etapes.map((v, i) => { const av = ambianceChoisie(v); return `<div class="vy-escale${v === e ? " ici" : ""}" style="--i:${i}">
        <div class="vy-carte-postale" style="background-image:url(${imageDe(av, v)})"><span>${tr(AMBIANCES[av].nom)}</span></div>
        <b>${esc(v.ville)}</b><small>${esc(dateCourte(v.debut))} → ${esc(dateCourte(v.fin))}</small></div>`; }).join(`<div class="vy-trajet"><i></i></div>`)}</div></section>` : ""}

    <section class="vy-sec"><h2>${tr("Missions sur votre route")}</h2>
      ${parJour.size ? [...parJour.entries()].sort().map(([j, ms]) => `<div class="vy-jour"><div class="vy-jour-tete"><b>${esc(new Date(`${j}T12:00:00`).toLocaleDateString(langue, { weekday: "long", day: "numeric", month: "long" }))}</b>
          <span>${ms.length} ${tr(ms.length > 1 ? "missions" : "mission")} · ${Math.round(ms.reduce((t, m) => t + (m.duree_min || 0), 0) / 60 * 10) / 10} h · ${esc(etapeA(etapes, ms[0].creneau)?.ville || "")}</span></div>
          ${ms.map(m => `<a class="vy-mission" href="#/compte/cleaneur" data-aller-dispo><span>${esc(new Date(m.creneau).toLocaleTimeString(langue, { hour: "2-digit", minute: "2-digit" }))}</span>
            <span>${esc(m.ville || "")} · ${Math.round((m.duree_min || 0) / 6) / 10} h</span><b>${euros(m.estimation_c || 0)}</b></a>`).join("")}</div>`).join("")
        : `<p class="vy-vide">${tr(e ? "Pas encore de mission en ligne sur votre route. Les nouvelles demandes autour de vos étapes s'afficheront ici dès qu'elles seront publiées." : "Ajoutez une étape pour voir les missions qui vous attendent sur place.")}</p>`}
      <p class="vy-note">${tr("Les missions se prennent dans l'onglet Missions, avec toutes les vérifications habituelles.")}</p></section>

    ${e ? `<section class="vy-sec"><h2>${tr("Imaginez vos missions à")} ${esc(e.ville)}</h2>
      <div class="vy-idees">${EXEMPLES[a].map(([im, t, d]) => `<div class="vy-idee"><img src="${IMG}rubriques/${im}-640.webp" alt="" loading="lazy"><span class="vy-exemple">${tr("Exemple")}</span><b>${tr(t)}</b><p>${tr(d)}</p></div>`).join("")}</div></section>` : ""}

    ${renforts ? `<section class="vy-sec"><h2>${tr("Renforts de saison")}</h2>
      ${renfortsProches.length ? renfortsProches.map(r => `<div class="vy-renfort"><div><b>${esc(r.titre)}</b><p>${esc(r.ville)} · ${tr("du")} ${esc(dateCourte(r.debut))} ${tr("au")} ${esc(dateCourte(r.fin))} · ${r.nb_cleaners} ${tr(r.nb_cleaners > 1 ? "Cleaners recherchés" : "Cleaner recherché")}</p>${r.details ? `<p class="vy-petit">${esc(r.details)}</p>` : ""}</div>
          <button type="button" class="vy-btn" data-renfort="${esc(r.id)}">${tr("Proposer mes services")}</button></div>`).join("")
        : `<p class="vy-vide">${tr("Aucun renfort de saison demandé près de vos étapes pour le moment. Les conciergeries et hôtels publient leurs besoins ici.")}</p>`}</section>` : ""}

    ${zones ? `<section class="vy-sec"><h2>${tr("Où partir travailler")}</h2>
      ${zones.length ? `<div class="vy-zones">${zones.map(z => `<div class="vy-zone"><b>${esc(nomZone(z.zone))}</b><span>${z.missions} ${tr(z.missions > 1 ? "missions en attente" : "mission en attente")}</span><small>${z.cleaners} ${tr(z.cleaners > 1 ? "Cleaners sur place" : "Cleaner sur place")}</small></div>`).join("")}</div>
        <p class="vy-note">${tr("Chiffres réels : missions publiées et pas encore prises, par département ou territoire.")}</p>`
        : `<p class="vy-vide">${tr("La carte des demandes s'affichera dès l'ouverture des réservations, avec les vrais chiffres de chaque territoire.")}</p>`}</section>` : ""}

    <section class="vy-sec vy-bilan"><h2>${tr("Mon bilan de voyage")}</h2>
      <div class="vy-chiffres"><div><b>${faites.length}</b><span>${tr(faites.length > 1 ? "missions en voyage" : "mission en voyage")}</span></div><div><b>${heures} h</b><span>${tr("de travail")}</span></div>
        <div><b>${new Set(faites.map(m => m.ville)).size}</b><span>${tr("villes")}</span></div><div><b>${voyagesAvecMission}/3</b><span>${tr("voyages pour le badge Cleaner Nomade")}</span></div></div>
      ${nomade ? `<p class="vy-badge">${tr("Badge Cleaner Nomade obtenu : il rassure les clients et les conciergeries de passage.")}</p>` : ""}</section>

    <section class="vy-sec"><h2>${tr("Mes étapes")}</h2><div id="vy-etapes"></div></section>
  </div>`;
  traduire(vue);
  document.title = "Cleaneroo · " + tr("Espace Voyageur");
  blocVoyage(vue.querySelector("#vy-etapes"), { p, formule, miennes, voyages, recharger: () => pageEspaceVoyageur(vue) });
  vue.querySelector("#vy-etapes details.voyage")?.setAttribute("open", "");
  vue.querySelectorAll("[data-decor]").forEach(b => b.onclick = () => { try { localStorage.setItem(cle(e), b.dataset.decor); } catch { /* rien */ } pageEspaceVoyageur(vue); });
  vue.querySelectorAll("[data-renfort]").forEach(b => b.onclick = async () => {
    b.disabled = true;
    const { data, error } = await supabase.rpc("proposer_renfort", { p_renfort: b.dataset.renfort, p_message: null });
    if (error || data !== "ok") { b.disabled = false; afficherToast(tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."), "erreur"); return; }
    b.textContent = tr("Proposition envoyée"); afficherToast(tr("Votre proposition est envoyée. Vous serez prévenu si vous êtes retenu."), "succes");
  });
  vue.querySelectorAll("[data-aller-dispo]").forEach(x => x.onclick = () => { try { localStorage.setItem("cleaneroo-segment-missions", "disponibles"); } catch { /* rien */ } });
  if (SCENES[a]) animerPhoto(vue.querySelector(".vy-gl"), img, SCENES[a]);
  lancerEffet(vue.querySelector(".vy-effet"));
  requestAnimationFrame(() => vue.querySelector(".vy")?.classList.add("vu"));
}

const NOMS = { "971": "Guadeloupe", "972": "Martinique", "973": "Guyane", "974": "La Réunion", "976": "Mayotte", "977": "Saint-Barthélemy", "978": "Saint-Martin", "75": "Paris", "2A": "Corse-du-Sud", "2B": "Haute-Corse" };
const nomZone = z => NOMS[z] || `${tr("Département")} ${z}`;
function distance(a, b) {
  if (a.lat == null || b.lat == null) return Infinity;
  const r = x => x * Math.PI / 180, dLat = r(b.lat - a.lat), dLon = r(b.lon - a.lon);
  return 12742 * Math.asin(Math.sqrt(Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2));
}

/* ------------------------------------------------------------------ effets du décor : neige, éclats de soleil, lumières de ville */
function lancerEffet(cv) {
  if (!cv || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const ctx = cv.getContext("2d"), mode = cv.dataset.effet, leger = innerWidth < 760;
  let L = 0, H = 0; const taille = () => { const r = cv.getBoundingClientRect(), k = Math.min(1.5, devicePixelRatio || 1); L = cv.width = r.width * k; H = cv.height = r.height * k; };
  taille(); addEventListener("resize", taille);
  const n = mode === "neige" ? (leger ? 90 : 180) : mode === "eclats" ? (leger ? 40 : 80) : (leger ? 25 : 45);
  const P = Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), r: Math.random(), v: Math.random(), ph: Math.random() * 6.28 }));
  let visible = true; new IntersectionObserver(es => { visible = es[0].isIntersecting; }).observe(cv);
  const image = t => {
    if (!document.body.contains(cv)) return; requestAnimationFrame(image);
    if (!visible || document.hidden) return;
    ctx.clearRect(0, 0, L, H);
    for (const p of P) {
      if (mode === "neige") {
        p.y += (0.0006 + p.v * 0.0012); p.x += Math.sin(t / 1400 + p.ph) * 0.0004; if (p.y > 1.02) { p.y = -0.02; p.x = Math.random(); }
        ctx.globalAlpha = 0.35 + p.r * 0.6; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(p.x * L, p.y * H, (0.8 + p.r * 2.6) * (L / 1400 + .5), 0, 6.28); ctx.fill();
      } else if (mode === "eclats") {
        const a = Math.max(0, Math.sin(t / (700 + p.v * 900) + p.ph)); if (a < .55) continue;
        const x = p.x * L, y = (0.45 + p.y * 0.55) * H, s = (2 + p.r * 5) * (a - .5) * 2;
        ctx.globalAlpha = (a - .55) * 2; ctx.strokeStyle = "#FFF6DA"; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(x - s, y); ctx.lineTo(x + s, y); ctx.moveTo(x, y - s); ctx.lineTo(x, y + s); ctx.stroke();
      } else {
        const a = 0.15 + 0.25 * (1 + Math.sin(t / 1600 + p.ph)) / 2; p.y -= 0.00015 * (0.3 + p.v); if (p.y < -0.05) p.y = 1.05;
        ctx.globalAlpha = a; ctx.fillStyle = p.r > .5 ? "#FFD983" : "#7CF3E6"; ctx.beginPath(); ctx.arc(p.x * L, p.y * H, 6 + p.r * 16, 0, 6.28); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  };
  requestAnimationFrame(image);
}

function styles() {
  if (document.getElementById("styles-voyageur")) return;
  const s = document.createElement("style"); s.id = "styles-voyageur";
  s.textContent = `
  .vy{--fond:#041621;--carte:rgba(255,255,255,.06);--trait:rgba(255,255,255,.12);--accent:#7CF3E6;--or:#FFD983;background:var(--fond);color:#EAF4F3;min-height:100vh;padding-bottom:60px}
  .vy-chalet{--fond:#0A1626;--accent:#BFE3FF}.vy-villa,.vy-plage{--fond:#0B1B24;--accent:#FFD983}.vy-ville{--fond:#0D1120}
  .vy-hero{position:relative;min-height:min(78vh,640px);display:flex;align-items:flex-end;overflow:hidden;isolation:isolate}
  .vy-photo{position:absolute;inset:0;background-size:cover;background-position:center;z-index:-3;transform:scale(1.08);transition:transform 6s cubic-bezier(.2,.7,.2,1)}
  .vy.vu .vy-photo{transform:scale(1)}
  .vy-gl{position:absolute;inset:0;width:100%;height:100%;z-index:-3;opacity:0;transition:opacity .8s}.vy-gl.pret{opacity:1}
  .vy-effet{position:absolute;inset:0;width:100%;height:100%;z-index:-2;pointer-events:none}
  .vy-voile{position:absolute;inset:0;z-index:-1;background:linear-gradient(0deg,var(--fond) 0,rgba(4,22,33,.65) 38%,rgba(4,22,33,.1) 70%),linear-gradient(90deg,rgba(4,22,33,.6),transparent 60%)}
  .vy-hero-txt{width:100%;max-width:1100px;margin:0 auto;padding:40px 22px 34px}
  .vy-sur{font-size:13px;font-weight:700;letter-spacing:.04em;color:var(--accent)}.vy-nomade{color:var(--or)}
  .vy-lieu{font-size:clamp(44px,9vw,104px);line-height:.95;letter-spacing:-.035em;margin:10px 0 12px;font-weight:800;color:#fff}
  .vy-lieu span{display:inline-block;opacity:0;transform:translateY(.4em);filter:blur(10px);transition:all .9s cubic-bezier(.2,.8,.2,1);transition-delay:calc(var(--i)*45ms + .15s)}
  .vy.vu .vy-lieu span{opacity:1;transform:none;filter:none}
  .vy-accroche{font-size:clamp(17px,2vw,22px);max-width:560px;margin:0 0 16px;color:#DCEBEA}
  .vy-puces,.vy-decors{display:flex;flex-wrap:wrap;gap:8px}
  .vy-puces span{padding:7px 13px;border-radius:999px;background:rgba(255,255,255,.12);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);font-size:14px;font-weight:600}
  .vy-decors{margin-top:16px}.vy-decors button{font:inherit;font-size:13px;color:#EAF4F3;background:transparent;border:1px solid var(--trait);border-radius:999px;padding:6px 12px;cursor:pointer}
  .vy-decors button.actif{background:var(--accent);border-color:var(--accent);color:#04121B;font-weight:700}
  .vy-sec{max-width:1100px;margin:0 auto;padding:26px 22px 4px}
  .vy-sec h2{font-size:clamp(22px,2.6vw,30px);letter-spacing:-.02em;margin:0 0 14px;color:#fff}
  .vy-route{display:flex;align-items:center;gap:0;overflow-x:auto;padding:6px 0 12px;scroll-snap-type:x mandatory}
  .vy-escale{flex:0 0 auto;width:170px;display:grid;gap:4px;scroll-snap-align:start;opacity:.75}.vy-escale.ici{opacity:1}
  .vy-carte-postale{height:110px;border-radius:16px;background-size:cover;background-position:center;position:relative;box-shadow:0 14px 30px -14px #000;border:3px solid #fff;transform:rotate(-2deg)}
  .vy-escale:nth-child(4n+3) .vy-carte-postale{transform:rotate(2deg)}.vy-escale.ici .vy-carte-postale{border-color:var(--accent)}
  .vy-carte-postale span{position:absolute;left:8px;bottom:8px;font-size:11px;font-weight:700;background:rgba(4,22,33,.7);padding:3px 8px;border-radius:999px}
  .vy-escale small{color:#9FB8B6}
  .vy-trajet{flex:0 0 60px;height:2px;position:relative;margin:0 6px 40px}
  .vy-trajet i{position:absolute;inset:0;background:repeating-linear-gradient(90deg,var(--accent) 0 8px,transparent 8px 14px);animation:vyTrajet 1.2s linear infinite}
  @keyframes vyTrajet{to{background-position:14px 0}}
  .vy-jour{border:1px solid var(--trait);border-radius:18px;padding:12px 14px;margin-bottom:10px;background:var(--carte)}
  .vy-jour-tete{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:6px}.vy-jour-tete span{color:#9FB8B6;font-size:14px}
  .vy-mission{display:grid;grid-template-columns:70px 1fr auto;gap:10px;padding:9px 0;border-top:1px solid var(--trait);color:inherit;text-decoration:none}
  .vy-mission b{color:var(--or)}
  .vy-vide{color:#9FB8B6;margin:0}.vy-note{font-size:13px;color:#7E97A5;margin:8px 0 0}.vy-petit{font-size:13px;color:#9FB8B6;margin:4px 0 0}
  .vy-idees{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:14px}
  .vy-idee{position:relative;border-radius:20px;overflow:hidden;background:var(--carte);border:1px solid var(--trait)}
  .vy-idee img{width:100%;height:170px;object-fit:cover;display:block;transition:transform .8s}.vy-idee:hover img{transform:scale(1.05)}
  .vy-idee b,.vy-idee p{display:block;padding:0 14px}.vy-idee b{margin-top:12px;color:#fff}.vy-idee p{color:#BFD6D3;font-size:14px;margin:4px 0 14px}
  .vy-exemple{position:absolute;top:10px;left:10px;font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:rgba(4,22,33,.75);color:#fff}
  .vy-renfort{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:14px;border-radius:18px;border:1px solid var(--trait);background:var(--carte);margin-bottom:10px}
  .vy-renfort p{margin:4px 0 0;color:#BFD6D3;font-size:14px}
  .vy-btn{font:inherit;font-weight:700;border:0;border-radius:999px;padding:10px 16px;background:var(--accent);color:#04121B;cursor:pointer}
  .vy-zones{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:10px}
  .vy-zone{display:grid;gap:2px;padding:12px 14px;border-radius:16px;background:var(--carte);border:1px solid var(--trait)}.vy-zone span{color:var(--or);font-weight:700}.vy-zone small{color:#9FB8B6}
  .vy-chiffres{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:10px}
  .vy-chiffres div{padding:14px;border-radius:16px;background:var(--carte);border:1px solid var(--trait);display:grid;gap:2px}
  .vy-chiffres b{font-size:28px;color:#fff}.vy-chiffres span{font-size:13px;color:#9FB8B6}
  .vy-badge{margin:12px 0 0;padding:12px 14px;border-radius:14px;background:linear-gradient(90deg,rgba(255,217,131,.18),rgba(124,243,230,.12));color:#fff}
  #vy-etapes .carte{background:#fff;color:#16323A;--creux:#eef4f3;--separateur:#dde3e2;--texte:#16323A;--texte-doux:#4a5f66}
  #vy-etapes .carte b,#vy-etapes .carte strong{color:#16323A}
  #vy-etapes .carte .bouton.secondaire{background:#fff;color:#1F8A80;border-color:#1F8A80}
  @media(prefers-reduced-motion:reduce){.vy *{transition:none!important;animation:none!important}.vy-lieu span{opacity:1;transform:none;filter:none}}`;
  document.head.appendChild(s);
}
