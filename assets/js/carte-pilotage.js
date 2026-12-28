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
// Images satellite du monde entier : Sentinel-2 cloudless 2016 par EOX (licence CC BY 4.0, usage commercial autorisé avec attribution).
const MONDE = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg";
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
/** Points posés exactement au même endroit (souvent la commune ou le centre de l'île) écartés en petit cercle, sinon un seul point est
 * visible pour plusieurs personnes (28/12/2026, Vincent : 5 Cleaners à Saint-Barthélemy sur la carte publique, 2 points en gestion).
 * Renvoie des copies ; la position d'origine reste dans lat0/lon0, la zone d'intervention n'est pas déplacée. */
export function ecarterPoints(liste, r0 = .01) {
  const cases = new Map();
  for (const p of liste) { if (p.lat == null || p.lon == null) continue; const k = `${(+p.lat).toFixed(3)},${(+p.lon).toFixed(3)}`; cases.set(k, [...(cases.get(k) || []), p]); }
  return [...cases.values()].flatMap(g => g.map((p, i) => {
    if (g.length < 2) return { ...p, lat0: p.lat, lon0: p.lon };
    const a = i / g.length * 2 * Math.PI, r = r0 * (1 + g.length * .09);
    return { ...p, lat0: p.lat, lon0: p.lon, lat: +p.lat + r * Math.sin(a), lon: +p.lon + r * Math.cos(a) / Math.cos(p.lat * Math.PI / 180) };
  }));
}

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
  const choixVue = document.createElement("div"); choixVue.className = "carte-choix-vue"; choixVue.setAttribute("role", "group"); choixVue.setAttribute("aria-label", "Type de carte");
  choixVue.innerHTML = `<button type="button" data-mode-carte="plan" aria-pressed="false">Plan</button><button type="button" data-mode-carte="satellite" aria-pressed="true">Satellite</button>`;
  choixVue.addEventListener("click", e => { const b = e.target.closest("[data-mode-carte]"); if (!b) return; mode = b.dataset.modeCarte; appliquerVue(); });
  boite.appendChild(choixVue);
  carte.on("load", () => {
    const d = sourcesDonnees();
    // 18/12/2026 (Vincent : « comme Google Maps ») : deux vues au choix, Plan et Satellite. Satellite = images Sentinel-2 du monde entier
    // (EOX, licence CC BY 4.0), puis photos aériennes IGN sur la France et l'outre-mer ; frontières et noms par-dessus, en blanc.
    const premierNom = carte.getStyle().layers.find(l => l.type === "symbol")?.id;
    carte.addSource("monde", { type: "raster", tiles: [MONDE], tileSize: 256, maxzoom: 14,
      attribution: "Sentinel-2 cloudless 2016 © EOX IT Services (données Copernicus Sentinel modifiées)" });
    carte.addLayer({ id: "monde", type: "raster", source: "monde", paint: { "raster-fade-duration": 0 } }, premierNom);
    carte.addSource("ortho", { type: "raster", tiles: [ORTHO], tileSize: 256, maxzoom: 19, bounds: [-63.2, -21.5, 55.9, 51.2], attribution: "© IGN" });
    carte.addLayer({ id: "ortho", type: "raster", source: "ortho", minzoom: 7, paint: { "raster-fade-duration": 0 } }, premierNom);
    // Frontières (pays, puis régions) et noms des pays, comme sur Google Maps
    carte.addLayer({ id: "frontieres-regions", type: "line", source: "omt", "source-layer": "boundary", minzoom: 5, filter: ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]],
      paint: { "line-color": "#FFFFFF", "line-width": 0.8, "line-dasharray": [3, 2], "line-opacity": 0.45 } }, premierNom);
    carte.addLayer({ id: "frontieres", type: "line", source: "omt", "source-layer": "boundary", filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]],
      paint: { "line-color": "#FFFFFF", "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.8, 8, 1.8], "line-opacity": 0.9 } }, premierNom);
    carte.addLayer({ id: "noms-pays", type: "symbol", source: "omt", "source-layer": "place", maxzoom: 8, filter: ["==", ["get", "class"], "country"],
      layout: { "text-field": ["coalesce", ["get", "name:fr"], ["get", "name"]], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 3, 12, 7, 17] },
      paint: { "text-color": "#FFFFFF", "text-halo-color": "rgba(0,0,0,.55)", "text-halo-width": 1.6 } });
    // Hors zone : légère retenue (un peu plus sombre en satellite, un peu plus pâle en plan) et liseré turquoise le long des territoires éligibles.
    masqueHorsZone().then(m => { if (!m || !carte.getStyle()) return;
      carte.addSource("hors-zone", { type: "geojson", data: m });
      carte.addLayer({ id: "hors-zone", type: "fill", source: "hors-zone", paint: { "fill-color": "#0B2F33", "fill-opacity": 0.32 } }, "frontieres-regions");
      carte.addLayer({ id: "hors-zone-bord", type: "line", source: "hors-zone", layout: { "line-join": "round" },
        paint: { "line-color": "#04BEE5", "line-width": ["interpolate", ["linear"], ["zoom"], 3, 1.2, 10, 2.4], "line-opacity": 0.85 } }, "frontieres-regions");
      appliquerVue();
    }).catch(() => null);
    appliquerVue();
    carte.addSource("zones", { type: "geojson", data: d.zones });
    // Zones éligibles (zones d'intervention des Cleaners affichés) : aplat vert léger et bord net, toutes de la même couleur.
    // Vu de haut : un point par Cleaner, sans zone ; les zones apparaissent en zoomant (à partir de l'échelle d'une région).
    carte.addLayer({ id: "zones-fond", type: "fill", source: "zones", paint: { "fill-color": "#19E3A1", "fill-opacity": ["interpolate", ["linear"], ["zoom"], 6.5, 0, 7.5, 0.26] } });
    carte.addLayer({ id: "zones-bord", type: "line", source: "zones", paint: { "line-color": "#FFFFFF", "line-width": 1.8, "line-opacity": ["interpolate", ["linear"], ["zoom"], 6.5, 0, 7.5, 0.9], "line-dasharray": [3, 2] } });
    // Cleaners : petits points sobres, regroupés quand ils sont proches
    carte.addSource("cleaners", { type: "geojson", data: d.cleaners });   // un point par Cleaner, sans regroupement (18/12/2026)
    carte.addLayer({ id: "groupes", type: "circle", source: "cleaners", filter: ["has", "point_count"], paint: { "circle-color": "#FFFFFF", "circle-radius": ["step", ["get", "point_count"], 14, 10, 18, 30, 23], "circle-stroke-color": "#0B2F33", "circle-stroke-width": 1.5 } });
    carte.addLayer({ id: "groupes-nombre", type: "symbol", source: "cleaners", filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 12 }, paint: { "text-color": "#0B2F33" } });
    carte.addLayer({ id: "cleaners", type: "circle", source: "cleaners", filter: ["!", ["has", "point_count"]], paint: { "circle-color": ["get", "couleur"], "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 5.5, 7, 6.5, 12, 8.5], "circle-stroke-color": "#FFFFFF", "circle-stroke-width": 2.5 } });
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
  // Plan / Satellite (18/12/2026) : couches photo visibles ou non, noms en blanc sur la photo, couleurs d'origine sur le plan.
  const couleursNoms = {};
  function appliquerVue() {
    if (!carte.getStyle()) return;
    const sat = mode === "satellite", vis = (id, on) => { if (carte.getLayer(id)) carte.setLayoutProperty(id, "visibility", on ? "visible" : "none"); };
    vis("monde", sat); vis("ortho", sat);
    for (const l of carte.getStyle().layers) {
      if (l.type !== "symbol" || l.id === "noms-pays" || l.source !== "omt") continue;
      couleursNoms[l.id] ??= [carte.getPaintProperty(l.id, "text-color"), carte.getPaintProperty(l.id, "text-halo-color")];
      carte.setPaintProperty(l.id, "text-color", sat ? "#FFFFFF" : couleursNoms[l.id][0]);
      carte.setPaintProperty(l.id, "text-halo-color", sat ? "rgba(0,0,0,.6)" : couleursNoms[l.id][1]);
    }
    if (carte.getLayer("noms-pays")) { carte.setPaintProperty("noms-pays", "text-color", sat ? "#FFFFFF" : "#2B3A3D"); carte.setPaintProperty("noms-pays", "text-halo-color", sat ? "rgba(0,0,0,.55)" : "rgba(255,255,255,.9)"); }
    for (const id of ["frontieres", "frontieres-regions"]) if (carte.getLayer(id)) carte.setPaintProperty(id, "line-color", sat ? "#FFFFFF" : "#6B7A80");
    if (carte.getLayer("hors-zone")) { carte.setPaintProperty("hors-zone", "fill-color", sat ? "#0B2F33" : "#FFFFFF"); carte.setPaintProperty("hors-zone", "fill-opacity", sat ? 0.32 : 0.5); }
    boite.querySelectorAll("[data-mode-carte]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.modeCarte === mode)));
  }
  return {
    carte,
    maj(nouveaux, zones = avecZones) { points = nouveaux; avecZones = zones; const d = sourcesDonnees(); carte.getSource("cleaners")?.setData(d.cleaners); carte.getSource("zones")?.setData(d.zones); },
    voler(id) { const v = TERRITOIRES_VUES[id]; if (!v) return; choisi = id;
      carte.flyTo({ center: v.centre, zoom: v.zoom, pitch: 0, bearing: 0, duration: reduit() ? 0 : 1600, essential: true }); },
    allerA(lon, lat, zoom = 12) { carte.flyTo({ center: [lon, lat], zoom, duration: reduit() ? 0 : 1600 }); },
    fiche: ouvrirFiche,
    vue(m) { mode = m; appliquerVue(); },
    relief() { /* sans relief */ },
    detruire() { fin = true; fiche?.remove(); legende.remove(); choixVue.remove(); carte.remove(); },
  };
}
