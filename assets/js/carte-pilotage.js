// Carte de pilotage (refonte Luxury Tech, 16/12/2026) : la carte détaillée du back-office, à 0 €.
// Deux vues, un bouton pour passer de l'une à l'autre :
//  - « Satellite » : photos aériennes de l'IGN (Géoplateforme, licence ouverte, sans clé ; France et outre-mer), étalonnées en nuit,
//    avec les noms des villes et les routes en filigrane lumineux ;
//  - « Relief » : fond sombre Cleaneroo (OpenFreeMap, données OpenStreetMap) avec l'ombrage du relief et le terrain en 3D
//    (altitudes libres « Terrarium », données publiques Mapzen hébergées par AWS Open Data).
// Au-dessus : globe à petite échelle, liaisons lumineuses métropole → outre-mer, Cleaners en points lumineux regroupés,
// zones d'intervention en halo, bâtiments en volume au zoom de la rue, vol de caméra d'un territoire à l'autre.
// MapLibre est hébergé sur le site (assets/vendor/maplibre). Sans WebGL : l'appelant garde la carte Leaflet d'avant.
import { chargerMaplibre, styleCleaneroo, cerclePolygone, webglDisponible } from "./cartes.js";

export const TERRITOIRES_VUES = {
  metropole: { nom: "Métropole", centre: [2.4, 46.6], zoom: 5.3 }, guadeloupe: { nom: "Guadeloupe", centre: [-61.55, 16.2], zoom: 9.3 },
  martinique: { nom: "Martinique", centre: [-61.0, 14.65], zoom: 9.8 }, guyane: { nom: "Guyane", centre: [-53.1, 4.0], zoom: 6.8 },
  reunion: { nom: "La Réunion", centre: [55.53, -21.13], zoom: 9.6 }, mayotte: { nom: "Mayotte", centre: [45.15, -12.82], zoom: 10.4 },
  "saint-barthelemy": { nom: "Saint-Barthélemy", centre: [-62.835, 17.9], zoom: 12.6 }, "saint-martin": { nom: "Saint-Martin", centre: [-63.05, 18.07], zoom: 11.8 },
};
const POLES = [[2.35, 48.86, "Paris"], [-61.53, 16.24, "Pointe-à-Pitre"], [-61.07, 14.61, "Fort-de-France"], [-52.33, 4.93, "Cayenne"],
  [55.45, -20.88, "Saint-Denis"], [45.23, -12.78, "Mamoudzou"], [-62.85, 17.9, "Gustavia"], [-63.08, 18.07, "Marigot"]];
const ORTHO = "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}";
const DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const reduit = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Monde entier moins la France métropolitaine et l'outre-mer (contours Natural Earth simplifiés, assets/geo/territoires-3d.json,
 *  en km autour du centre de chaque territoire) : un polygone avec des trous, pour griser les pays non éligibles. */
async function masqueHorsZone() {
  const G = await fetch("/assets/geo/territoires-3d.json").then(r => r.json());
  const aire = r => r.reduce((s, [x1, y1], i) => { const [x2, y2] = r[(i + 1) % r.length]; return s + (x2 - x1) * (y2 + y1); }, 0);   // > 0 : sens horaire
  const exterieur = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];   // sens trigonométrique
  const trous = [];
  for (const t of Object.values(G)) {
    const [lo0, la0] = t.centre, kx = 1 / (111.32 * Math.cos(la0 * Math.PI / 180)), ky = 1 / 110.57;
    for (const a of t.anneaux) {
      let r = a.map(([x, y]) => [lo0 + x * kx, la0 + y * ky]); if (r.length < 3) continue;
      r.push(r[0]); if (aire(r) < 0) r = r.reverse();   // trous en sens horaire, à l'inverse de l'extérieur
      trous.push(r);
    }
  }
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [exterieur, ...trous] } };
}

/** Arc (grand cercle) entre deux points, pour des liaisons qui s'incurvent comme sur un globe. */
function arc([lo1, la1], [lo2, la2], n = 64) {
  const r = Math.PI / 180, p1 = [la1 * r, lo1 * r], p2 = [la2 * r, lo2 * r];
  const d = 2 * Math.asin(Math.sqrt(Math.sin((p2[0] - p1[0]) / 2) ** 2 + Math.cos(p1[0]) * Math.cos(p2[0]) * Math.sin((p2[1] - p1[1]) / 2) ** 2));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n, A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(p1[0]) * Math.cos(p1[1]) + B * Math.cos(p2[0]) * Math.cos(p2[1]), y = A * Math.cos(p1[0]) * Math.sin(p1[1]) + B * Math.cos(p2[0]) * Math.sin(p2[1]);
    const z = A * Math.sin(p1[0]) + B * Math.sin(p2[0]);
    pts.push([Math.atan2(y, x) / r, Math.atan2(z, Math.sqrt(x * x + y * y)) / r]);
  }
  return pts;
}

/**
 * Carte de pilotage dans [boite]. points : [{ id, lat, lon, couleur, zoneKm, zoneLat, zoneLon, titre }], popup(id) : HTML de la fiche,
 * onOuvrir(id) : bouton « Ouvrir le dossier » de la fiche. Renvoie { maj(points, avecZones), voler(id), vue(mode), relief(on), detruire() }.
 */
export async function cartePilotage(boite, { points = [], avecZones = true, popup = () => "", onOuvrir = () => {} } = {}) {
  if (!webglDisponible()) return null;
  const gl = await chargerMaplibre();
  // 18/12/2026 (Vincent : « carte claire et sobre, en avant que des zones éligibles ») : plan clair Cleaneroo, sans globe, sans photos
  // aériennes, sans relief ni liaisons lumineuses ; les zones couvertes par les Cleaners sont l'élément principal.
  const base = styleCleaneroo("client");
  const carte = new gl.Map({ container: boite, style: base, center: TERRITOIRES_VUES.metropole.centre, zoom: TERRITOIRES_VUES.metropole.zoom, pitch: 0, maxPitch: 0, dragRotate: false,
    attributionControl: false, fadeDuration: reduit() ? 0 : 200 });
  carte.addControl(new gl.AttributionControl({ compact: true }), "bottom-right");
  carte.addControl(new gl.NavigationControl({ showCompass: false }), "top-right");
  let mode = "satellite", reliefOn = false, fin = false, choisi = null;

  const sourcesDonnees = () => {
    const pts = points.filter(p => p.lat != null && p.lon != null);
    return {
      cleaners: { type: "FeatureCollection", features: pts.map(p => ({ type: "Feature", properties: { id: p.id, couleur: p.couleur, titre: p.titre || "" }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } })) },
      zones: { type: "FeatureCollection", features: avecZones ? pts.filter(p => p.zoneKm).map(p => ({ ...cerclePolygone(p.zoneLat ?? p.lat, p.zoneLon ?? p.lon, p.zoneKm), properties: { couleur: p.couleur } })) : [] },
    };
  };
  // Légende posée sur la carte (18/12/2026)
  const legende = document.createElement("div"); legende.className = "carte-legende";
  legende.innerHTML = `<span><i class="lg-zone"></i>Zone couverte par un Cleaner</span><span><i class="lg-eligible"></i>Territoire éligible</span><span><i class="lg-hors"></i>Hors zone</span>`;
  boite.appendChild(legende);
  carte.on("load", () => {
    const d = sourcesDonnees();
    // 18/12/2026 (Vincent) : vue satellite (photos aériennes IGN, France et outre-mer) et, autour, les pays non éligibles d'une autre
    // couleur (voile gris-bleu) pour distinguer d'un coup d'œil où Cleaneroo intervient. Les noms de villes restent au-dessus.
    const premierNom = carte.getStyle().layers.find(l => l.type === "symbol")?.id;
    carte.addSource("ortho", { type: "raster", tiles: [ORTHO], tileSize: 256, maxzoom: 19, attribution: "© IGN" });
    carte.addLayer({ id: "ortho", type: "raster", source: "ortho", paint: { "raster-fade-duration": 0 } }, premierNom);
    masqueHorsZone().then(m => { if (!m || !carte.getStyle()) return;
      carte.addSource("hors-zone", { type: "geojson", data: m });
      // Hors zone : voile bleu nuit qui assombrit sans effacer ; frontière en liseré turquoise lumineux.
      carte.addLayer({ id: "hors-zone", type: "fill", source: "hors-zone", paint: { "fill-color": "#0B2F33", "fill-opacity": 0.66 } }, premierNom);
      carte.addLayer({ id: "hors-zone-halo", type: "line", source: "hors-zone", layout: { "line-join": "round" },
        paint: { "line-color": "#04BEE5", "line-width": ["interpolate", ["linear"], ["zoom"], 3, 5, 10, 12], "line-blur": ["interpolate", ["linear"], ["zoom"], 3, 4, 10, 9], "line-opacity": 0.55 } }, premierNom);
      carte.addLayer({ id: "hors-zone-bord", type: "line", source: "hors-zone", layout: { "line-join": "round" },
        paint: { "line-color": "#B8F5FF", "line-width": ["interpolate", ["linear"], ["zoom"], 3, 1, 10, 2], "line-opacity": 0.95 } }, premierNom);
    }).catch(() => null);
    carte.addSource("zones", { type: "geojson", data: d.zones });
    // Zones éligibles (zones d'intervention des Cleaners affichés) : aplat vert léger et bord net, toutes de la même couleur.
    carte.addLayer({ id: "zones-fond", type: "fill", source: "zones", paint: { "fill-color": "#19E3A1", "fill-opacity": 0.26 } });
    carte.addLayer({ id: "zones-bord", type: "line", source: "zones", paint: { "line-color": "#FFFFFF", "line-width": 1.8, "line-opacity": 0.9, "line-dasharray": [3, 2] } });
    // Cleaners : petits points sobres, regroupés quand ils sont proches
    carte.addSource("cleaners", { type: "geojson", data: d.cleaners });   // un point par Cleaner, sans regroupement (18/12/2026)
    carte.addLayer({ id: "groupes", type: "circle", source: "cleaners", filter: ["has", "point_count"], paint: { "circle-color": "#FFFFFF", "circle-radius": ["step", ["get", "point_count"], 14, 10, 18, 30, 23], "circle-stroke-color": "#0B2F33", "circle-stroke-width": 1.5 } });
    carte.addLayer({ id: "groupes-nombre", type: "symbol", source: "cleaners", filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 12 }, paint: { "text-color": "#0B2F33" } });
    carte.addLayer({ id: "cleaners", type: "circle", source: "cleaners", filter: ["!", ["has", "point_count"]], paint: { "circle-color": ["get", "couleur"], "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 5, 12, 8], "circle-stroke-color": "#FFFFFF", "circle-stroke-width": 2.5 } });
    // Interactions
    carte.on("click", "groupes", async e => {
      const f = e.features[0]; const z = await carte.getSource("cleaners").getClusterExpansionZoom(f.properties.cluster_id);
      carte.easeTo({ center: f.geometry.coordinates, zoom: z + 0.5, duration: reduit() ? 0 : 700 });
    });
    carte.on("click", "cleaners", e => ouvrirFiche(e.features[0].properties.id, e.features[0].geometry.coordinates));
    for (const id of ["groupes", "cleaners"]) { carte.on("mouseenter", id, () => { carte.getCanvas().style.cursor = "pointer"; }); carte.on("mouseleave", id, () => { carte.getCanvas().style.cursor = ""; }); }
  });

  let fiche = null;
  function ouvrirFiche(id, coords) {
    fiche?.remove();
    fiche = new gl.Popup({ offset: 16, maxWidth: "300px", className: "popup-pilotage" }).setLngLat(coords).setHTML(popup(id)).addTo(carte);
    fiche.getElement()?.querySelector("[data-ouvrir]")?.addEventListener("click", ev => onOuvrir(ev.currentTarget.dataset.ouvrir));
  }
  function appliquerVue() { /* une seule vue, claire (18/12/2026) */ }
  return {
    carte,
    maj(nouveaux, zones = avecZones) { points = nouveaux; avecZones = zones; const d = sourcesDonnees(); carte.getSource("cleaners")?.setData(d.cleaners); carte.getSource("zones")?.setData(d.zones); },
    voler(id) { const v = TERRITOIRES_VUES[id]; if (!v) return; choisi = id;
      carte.flyTo({ center: v.centre, zoom: v.zoom, pitch: 0, bearing: 0, duration: reduit() ? 0 : 1600, essential: true }); },
    allerA(lon, lat, zoom = 12) { carte.flyTo({ center: [lon, lat], zoom, duration: reduit() ? 0 : 1600 }); },
    fiche: ouvrirFiche,
    vue() { /* une seule vue, claire */ },
    relief() { /* sans relief */ },
    detruire() { fin = true; fiche?.remove(); legende.remove(); carte.remove(); },
  };
}
