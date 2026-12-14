// Zone d'intervention du Cleaner : curseur de 5 à 200 km et carte à l'échelle (14/12/2026, Vincent :
// « un levier avec une cartographie, jusqu'à 200 km, le rond s'intensifie avec le kilométrage, garder l'échelle »).
// Utilisé à l'inscription (inscription-cleaner.js) et dans « Mon compte » (compte.js).
//
// Le curseur avance par crans : 5 km jusqu'à 50, 10 km jusqu'à 100, 25 km jusqu'à 200. Les petites distances, les plus
// courantes, restent faciles à régler sur un téléphone.
// La carte garde une vraie échelle (règle en km en bas à gauche) : pendant que l'on fait glisser le curseur, le cercle grandit
// sur la même carte ; on ne dézoome que lorsqu'il déborderait, et on ne rezoome que lorsqu'il devient trop petit.
import { REGLES } from "./regles.js";
import { tr } from "./langue.js";
import { chargerLeaflet } from "./cartes.js";
import { esc } from "./commun.js";

export const CRANS_KM = [...Array.from({ length: 10 }, (_, i) => 5 * (i + 1)), 60, 70, 80, 90, 100, 125, 150, 175, 200].filter(k => k <= (REGLES.ZONE_KM_MAX || 200));
const borne = km => {
  const n = Number(km) || REGLES.ZONE_KM_DEFAUT;
  return CRANS_KM.reduce((m, c) => Math.abs(c - n) < Math.abs(m - n) ? c : m, CRANS_KM[0]);
};
export const indexKm = km => CRANS_KM.indexOf(borne(km));

/** Couleur et opacité du cercle : plus la zone est grande, plus le vert est soutenu. */
function teinte(km) {
  const t = Math.min(1, Math.log(km / 5) / Math.log(CRANS_KM[CRANS_KM.length - 1] / 5));     // 0 à 5 km, 1 à 200 km
  const mix = (a, b) => Math.round(a + (b - a) * t);
  const c = `rgb(${mix(61, 10)},${mix(220, 150)},${mix(132, 120)})`;   // vert clair → vert-bleu profond
  return { couleur: c, opacite: 0.10 + 0.22 * t };
}

// 14/12/2026 (Vincent, alignement sur l'application iPhone) : boutons rapides, temps de trajet et communes couvertes.
const RAPIDES = [10, 20, 30, 50, 100];

/** Temps de trajet le plus long, estimé : distance routière ≈ 1,3 × vol d'oiseau, vitesse moyenne selon la distance. En minutes. */
export function minutesTrajet(km) {
  const route = km * 1.3, vitesse = km <= 20 ? 45 : km <= 60 ? 65 : 80;
  return Math.round(route / vitesse * 60 / 5) * 5;
}
export const texteDuree = min => min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, "0")}` : ""}`;

/** Distance à vol d'oiseau en km. */
function km2(a, b) {
  const r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}
// Communes couvertes : base officielle des communes (geo.api.gouv.fr), par département, gardée en mémoire pendant la visite.
// Les départements à charger sont ceux de quelques points du cercle (centre, mi-rayon et bord, 8 directions).
const COMMUNES_MIN = 2000;   // habitants : au-dessous, la liste serait trop longue pour être lue
const parDep = new Map(), depDePoint = new Map();
async function depDe(lat, lon) {
  const k = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  if (!depDePoint.has(k)) depDePoint.set(k, fetch(`https://geo.api.gouv.fr/communes?lat=${lat}&lon=${lon}&fields=codeDepartement&format=json`)
    .then(r => r.ok ? r.json() : []).then(t => t[0]?.codeDepartement || null).catch(() => null));
  return depDePoint.get(k);
}
async function communesDep(code) {
  if (!parDep.has(code)) parDep.set(code, fetch(`https://geo.api.gouv.fr/departements/${code}/communes?fields=nom,centre,population&format=json`)
    .then(r => r.ok ? r.json() : []).then(t => t.filter(c => c.centre && (c.population || 0) >= COMMUNES_MIN)
      .map(c => [c.nom, c.centre.coordinates[1], c.centre.coordinates[0]])).catch(() => []));
  return parDep.get(code);
}
export async function communesCouvertes(lat, lon, km) {
  const pts = [[lat, lon]];
  for (const f of [0.5, 1]) for (let a = 0; a < 360; a += 45) {
    const r = Math.PI / 180, d = km * f / 111;
    pts.push([lat + d * Math.cos(a * r), lon + d * Math.sin(a * r) / Math.cos(lat * r)]);
  }
  const deps = [...new Set((await Promise.all(pts.map(p => depDe(p[0], p[1])))).filter(Boolean))];
  const toutes = (await Promise.all(deps.map(communesDep))).flat();
  return toutes.map(c => ({ nom: c[0], km: km2([lat, lon], [c[1], c[2]]) })).filter(c => c.km <= km).sort((a, b) => a.km - b.km);
}

/** Curseur + carte. `nom` : attribut name du champ caché qui porte la valeur en km. */
export function curseurZoneHtml(km, nom = "zoneKm") {
  const i = indexKm(km), v = CRANS_KM[i];
  return `<div class="zk">
    <div class="zk-tete"><span class="zk-valeur" data-zk-valeur>${v} km</span><span class="zk-aide" data-zk-aide></span></div>
    <input type="range" class="zk-curseur" data-zk-curseur min="0" max="${CRANS_KM.length - 1}" step="1" value="${i}"
      aria-label="${tr("Distance maximale de déplacement")}" aria-valuetext="${v} km" style="--zk-pct:${(i / (CRANS_KM.length - 1)) * 100}%">
    <div class="zk-graduations" aria-hidden="true">${[5, 50, 100, 200].filter(k => k <= CRANS_KM[CRANS_KM.length - 1]).map((k, i, t) => `<span style="left:${(indexKm(k) / (CRANS_KM.length - 1)) * 100}%">${i === t.length - 1 ? `${k} km` : k}</span>`).join("")}</div>
    <div class="zk-rapides" role="group" aria-label="${tr("Distances rapides")}">${RAPIDES.filter(k => k <= CRANS_KM[CRANS_KM.length - 1]).map(k =>
      `<button type="button" class="zk-rapide" data-zk-km="${k}" aria-pressed="${k === v}">${k} km</button>`).join("")}</div>
    <input type="hidden" name="${nom}" value="${v}">
    <div class="zk-carte" data-zk-carte hidden></div>
    <p class="petit muet zk-legende" data-zk-legende></p>
    <p class="petit zk-trajet" data-zk-trajet></p>
    <div class="zk-communes" data-zk-communes hidden></div>
  </div>`;
}

/**
 * Branche le curseur. `centre()` renvoie { lat, lon, nom } ou null (commune du Cleaner) ; `surChangement(km)` est appelé à
 * chaque cran. Renvoie { majCentre } à appeler quand le code postal ou la ville changent.
 */
export function brancherCurseurZone(racine, { centre, surChangement = () => {} }) {
  const curseur = racine.querySelector("[data-zk-curseur]"), cache = racine.querySelector("input[type=hidden]");
  const valeur = racine.querySelector("[data-zk-valeur]"), aide = racine.querySelector("[data-zk-aide]");
  const boite = racine.querySelector("[data-zk-carte]"), legende = racine.querySelector("[data-zk-legende]");
  const trajet = racine.querySelector("[data-zk-trajet]"), boiteCommunes = racine.querySelector("[data-zk-communes]");
  let attente = null, demande = 0;
  let carte = null, L = null, cercle = null, point = null, pos = null;
  const kmActuel = () => CRANS_KM[Number(curseur.value)] || REGLES.ZONE_KM_DEFAUT;

  const texteAide = km => km <= 15 ? tr("Autour de chez vous") : km <= 50 ? tr("Votre secteur") : km <= 100 ? tr("Votre département et au-delà")
    : tr("Grande zone : trajets à votre charge");

  const dessiner = (recadrer) => {
    const km = kmActuel();
    valeur.textContent = `${km} km`;
    aide.textContent = texteAide(km);
    curseur.setAttribute("aria-valuetext", `${km} km`);
    curseur.style.setProperty("--zk-pct", `${(Number(curseur.value) / (CRANS_KM.length - 1)) * 100}%`);
    cache.value = String(km);
    racine.querySelectorAll("[data-zk-km]").forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.zkKm) === km)));
    trajet.textContent = `${tr("Trajet le plus long : environ")} ${texteDuree(minutesTrajet(km))} ${tr("en voiture (estimation)")}`;
    clearTimeout(attente); attente = setTimeout(listerCommunes, 450);
    if (!carte || !pos) return;
    const { couleur, opacite } = teinte(km);
    if (!carte._loaded) carte.setView(pos, 10, { animate: false });   // Leaflet : un cercle ne se place qu'une fois la carte centrée
    if (!cercle) {
      cercle = L.circle(pos, { radius: km * 1000, color: couleur, weight: 2, fillColor: couleur, fillOpacity: opacite }).addTo(carte);
      point = L.circleMarker(pos, { radius: 6, color: "#fff", weight: 2, fillColor: "#F27D5B", fillOpacity: 1 }).addTo(carte);
    } else {
      cercle.setLatLng(pos).setRadius(km * 1000).setStyle({ color: couleur, fillColor: couleur, fillOpacity: opacite });
      point.setLatLng(pos);
    }
    // Échelle stable : on ne change le zoom que si le cercle déborde ou devient trop petit (moins d'un tiers de la carte).
    const ideal = carte.getBoundsZoom(pos.toBounds(km * 2000), false, L.point(24, 24));
    const z = carte.getZoom();
    if (recadrer || z > ideal || ideal - z >= 2) carte.setView(pos, ideal, { animate: !recadrer });
    legende.textContent = pos.nom ? `${km} km ${tr("autour de")} ${pos.nom}` : "";
  };

  // Liste des communes couvertes (les plus proches d'abord), recalculée quand le curseur s'arrête.
  const listerCommunes = async () => {
    if (!pos) { boiteCommunes.hidden = true; return; }
    const km = kmActuel(), n = ++demande;
    let liste;
    try { liste = await communesCouvertes(pos.lat, pos.lng ?? pos.lon, km); } catch { liste = null; }
    if (n !== demande || !racine.isConnected) return;
    if (!liste) { boiteCommunes.hidden = true; return; }
    const MAX = 30, montrees = liste.slice(0, MAX);
    boiteCommunes.hidden = false;
    boiteCommunes.innerHTML = `<b>${tr("Communes couvertes")} (${liste.length})</b>
      <p>${montrees.map(c => `${esc(c.nom)} (${Math.max(1, Math.round(c.km))} km)`).join(" · ")}${liste.length > MAX ? ` · ${tr("et")} ${liste.length - MAX} ${tr("autres")}` : ""}</p>
      <p class="petit muet">${tr("Communes de plus de 2 000 habitants, à vol d'oiseau. Les missions hors de votre zone ne vous sont pas proposées.")}</p>`;
  };

  const majCentre = async () => {
    try { pos = await centre(); } catch { pos = null; }
    if (!pos || !racine.isConnected) { boite.hidden = true; legende.textContent = tr("Indiquez votre code postal et votre ville pour voir votre zone sur la carte."); return; }
    try {
      L = L || await chargerLeaflet();
      boite.hidden = false;
      if (carte && carte.getContainer() !== boite) { carte.remove(); carte = null; cercle = null; }
      if (!carte) {
        carte = L.map(boite, { zoomControl: false, attributionControl: true, scrollWheelZoom: false, dragging: false, doubleClickZoom: false, touchZoom: false, boxZoom: false, keyboard: false, zoomSnap: 1 });
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(carte);
        L.control.scale({ metric: true, imperial: false, position: "bottomleft", maxWidth: 140 }).addTo(carte);
      }
      pos = Object.assign(L.latLng(pos.lat, pos.lon), { nom: pos.nom });
      setTimeout(() => { carte.invalidateSize(); dessiner(true); }, 30);
    } catch { boite.hidden = true; }
  };

  curseur.addEventListener("input", () => { dessiner(false); surChangement(kmActuel()); });
  racine.querySelectorAll("[data-zk-km]").forEach(b => b.addEventListener("click", () => {
    curseur.value = String(indexKm(Number(b.dataset.zkKm))); dessiner(false); surChangement(kmActuel());
  }));
  dessiner(false);
  majCentre();
  return { majCentre, km: kmActuel };
}
