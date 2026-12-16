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
  const base = styleCleaneroo("nuit", { relief: true });
  base.projection = { type: "globe" };
  base.sky = { "sky-color": "#04101A", "horizon-color": "#0A3A52", "fog-color": "#04101A", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.4, "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 6, 0.6, 9, 0] };
  base.sources.ortho = { type: "raster", tiles: [ORTHO], tileSize: 256, maxzoom: 19, attribution: '<a href="https://geoservices.ign.fr" target="_blank" rel="noopener">© IGN</a>' };
  base.sources.dem = { type: "raster-dem", tiles: [DEM], tileSize: 256, maxzoom: 14, encoding: "terrarium", attribution: '<a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">Terrain Tiles</a>' };
  base.sources.ombre = { type: "raster-dem", tiles: [DEM], tileSize: 256, maxzoom: 14, encoding: "terrarium" };   // source à part pour l'ombrage (recommandé par MapLibre)
  const iEau = base.layers.findIndex(l => l.id === "cours-eau");
  // Photos aériennes étalonnées « nuit » (plus sombres, plus froides), puis l'ombrage du relief pour la vue sombre
  base.layers.splice(iEau + 1, 0,
    { id: "ortho", type: "raster", source: "ortho", minzoom: 4, paint: { "raster-brightness-max": 0.82, "raster-contrast": 0.18, "raster-saturation": 0.12, "raster-hue-rotate": -6,
      "raster-opacity": ["interpolate", ["linear"], ["zoom"], 4, 0, 5.5, 1] } },
    { id: "relief-ombre", type: "hillshade", source: "ombre", layout: { visibility: "none" }, paint: { "hillshade-shadow-color": "#01060A", "hillshade-highlight-color": "#3FA9C9",
      "hillshade-accent-color": "#0A3A52", "hillshade-exaggeration": 0.65 } });
  const carte = new gl.Map({ container: boite, style: base, center: [-18, 20], zoom: 1.6, pitch: 0, maxPitch: 75, attributionControl: false, fadeDuration: reduit() ? 0 : 200 });
  carte.addControl(new gl.AttributionControl({ compact: true }), "bottom-right");
  carte.addControl(new gl.NavigationControl({ visualizePitch: true }), "top-right");
  let mode = "satellite", reliefOn = false, fin = false, choisi = null;

  const sourcesDonnees = () => {
    const pts = points.filter(p => p.lat != null && p.lon != null);
    return {
      cleaners: { type: "FeatureCollection", features: pts.map(p => ({ type: "Feature", properties: { id: p.id, couleur: p.couleur, titre: p.titre || "" }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } })) },
      zones: { type: "FeatureCollection", features: avecZones ? pts.filter(p => p.zoneKm).map(p => ({ ...cerclePolygone(p.zoneLat ?? p.lat, p.zoneLon ?? p.lon, p.zoneKm), properties: { couleur: p.couleur } })) : [] },
    };
  };
  carte.on("load", () => {
    const d = sourcesDonnees();
    carte.addSource("zones", { type: "geojson", data: d.zones });
    carte.addLayer({ id: "zones-halo", type: "line", source: "zones", paint: { "line-color": ["get", "couleur"], "line-width": 7, "line-blur": 6, "line-opacity": 0.45 } });
    carte.addLayer({ id: "zones-fond", type: "fill", source: "zones", paint: { "fill-color": ["get", "couleur"], "fill-opacity": 0.08 } });
    carte.addLayer({ id: "zones-bord", type: "line", source: "zones", paint: { "line-color": ["get", "couleur"], "line-width": 1.4, "line-opacity": 0.9 } });
    // Liaisons métropole → outre-mer (grands cercles), visibles à petite échelle
    carte.addSource("liaisons", { type: "geojson", lineMetrics: true, data: { type: "FeatureCollection", features: POLES.slice(1).map(p => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: arc(POLES[0], p) } })) } });
    carte.addLayer({ id: "liaisons-halo", type: "line", source: "liaisons", maxzoom: 7, paint: { "line-color": "#04BEE5", "line-width": 6, "line-blur": 5, "line-opacity": ["interpolate", ["linear"], ["zoom"], 2, 0.4, 5, 0.18, 7, 0] } });
    carte.addLayer({ id: "liaisons", type: "line", source: "liaisons", maxzoom: 7, layout: { "line-cap": "round" },
      paint: { "line-opacity": ["interpolate", ["linear"], ["zoom"], 2, 1, 5, 0.45, 7, 0], "line-width": 1.6, "line-gradient": ["interpolate", ["linear"], ["line-progress"], 0, "#7FE3C8", 0.5, "#04BEE5", 1, "#F5C451"] } });
    carte.addSource("poles", { type: "geojson", data: { type: "FeatureCollection", features: POLES.map(([lo, la, n]) => ({ type: "Feature", properties: { nom: n }, geometry: { type: "Point", coordinates: [lo, la] } })) } });
    carte.addLayer({ id: "poles-halo", type: "circle", source: "poles", maxzoom: 8, paint: { "circle-radius": 14, "circle-color": "#04BEE5", "circle-blur": 1, "circle-opacity": 0.55 } });
    carte.addLayer({ id: "poles", type: "circle", source: "poles", maxzoom: 8, paint: { "circle-radius": 3.5, "circle-color": "#EAF6FA", "circle-stroke-color": "#04BEE5", "circle-stroke-width": 1.5 } });
    carte.addLayer({ id: "poles-noms", type: "symbol", source: "poles", maxzoom: 8, layout: { "text-field": ["get", "nom"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-offset": [0, 1.3], "text-anchor": "top" },
      paint: { "text-color": "#EAF6FA", "text-halo-color": "#04101A", "text-halo-width": 1.6 } });
    // Cleaners : regroupés quand ils sont proches, points lumineux sinon
    carte.addSource("cleaners", { type: "geojson", data: d.cleaners, cluster: true, clusterRadius: 46, clusterMaxZoom: 12 });
    carte.addLayer({ id: "groupes-halo", type: "circle", source: "cleaners", filter: ["has", "point_count"], paint: { "circle-color": "#04BEE5", "circle-radius": ["step", ["get", "point_count"], 26, 10, 34, 30, 44], "circle-blur": 0.9, "circle-opacity": 0.5 } });
    carte.addLayer({ id: "groupes", type: "circle", source: "cleaners", filter: ["has", "point_count"], paint: { "circle-color": "#06263A", "circle-radius": ["step", ["get", "point_count"], 16, 10, 21, 30, 27], "circle-stroke-color": "#04BEE5", "circle-stroke-width": 2 } });
    carte.addLayer({ id: "groupes-nombre", type: "symbol", source: "cleaners", filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 13 }, paint: { "text-color": "#EAF6FA" } });
    carte.addLayer({ id: "cleaners-halo", type: "circle", source: "cleaners", filter: ["!", ["has", "point_count"]], paint: { "circle-color": ["get", "couleur"], "circle-radius": 18, "circle-blur": 1, "circle-opacity": 0.7 } });
    carte.addLayer({ id: "cleaners", type: "circle", source: "cleaners", filter: ["!", ["has", "point_count"]], paint: { "circle-color": ["get", "couleur"], "circle-radius": 6.5, "circle-stroke-color": "#FFFFFF", "circle-stroke-width": 2 } });
    // Interactions
    carte.on("click", "groupes", async e => {
      const f = e.features[0]; const z = await carte.getSource("cleaners").getClusterExpansionZoom(f.properties.cluster_id);
      carte.easeTo({ center: f.geometry.coordinates, zoom: z + 0.5, duration: reduit() ? 0 : 700 });
    });
    carte.on("click", "cleaners", e => ouvrirFiche(e.features[0].properties.id, e.features[0].geometry.coordinates));
    for (const id of ["groupes", "cleaners"]) { carte.on("mouseenter", id, () => { carte.getCanvas().style.cursor = "pointer"; }); carte.on("mouseleave", id, () => { carte.getCanvas().style.cursor = ""; }); }
    // Halo qui respire (désactivé avec « réduire les animations »)
    if (!reduit()) { const t0 = performance.now(); const pulse = t => { if (fin) return; const k = (Math.sin((t - t0) / 600) + 1) / 2;
      if (carte.getLayer("cleaners-halo")) { carte.setPaintProperty("cleaners-halo", "circle-radius", 14 + k * 10); carte.setPaintProperty("cleaners-halo", "circle-opacity", 0.75 - k * 0.45); }
      setTimeout(() => requestAnimationFrame(pulse), 60); }; requestAnimationFrame(pulse); }
    appliquerVue();
    // Entrée en scène : du globe vers la France
    setTimeout(() => { if (!fin && !choisi) carte.flyTo({ center: TERRITOIRES_VUES.metropole.centre, zoom: TERRITOIRES_VUES.metropole.zoom, pitch: 0, duration: reduit() ? 0 : 3200, essential: true }); }, 600);
  });

  let fiche = null;
  function ouvrirFiche(id, coords) {
    fiche?.remove();
    fiche = new gl.Popup({ offset: 16, maxWidth: "300px", className: "popup-pilotage" }).setLngLat(coords).setHTML(popup(id)).addTo(carte);
    fiche.getElement()?.querySelector("[data-ouvrir]")?.addEventListener("click", ev => onOuvrir(ev.currentTarget.dataset.ouvrir));
  }
  function appliquerVue() {
    if (!carte.isStyleLoaded()) return;
    const sat = mode === "satellite";
    carte.setLayoutProperty("ortho", "visibility", sat ? "visible" : "none");
    carte.setLayoutProperty("relief-ombre", "visibility", sat ? "none" : "visible");
    // Vue satellite : fonds vectoriels masqués, routes en filigrane lumineux ; vue sombre : tout le plan Cleaneroo
    for (const id of ["habitat", "bois", "vert", "parcs", "eau", "cours-eau"]) if (carte.getLayer(id)) carte.setLayoutProperty(id, "visibility", sat ? "none" : "visible");
    for (const id of ["mineures-bord", "majeures-bord", "autoroutes-bord", "chemins"]) if (carte.getLayer(id)) carte.setLayoutProperty(id, "visibility", sat ? "none" : "visible");
    for (const id of ["mineures", "majeures", "autoroutes"]) if (carte.getLayer(id)) carte.setPaintProperty(id, "line-opacity", sat ? 0.35 : 1);
    if (carte.getLayer("batiments")) carte.setPaintProperty("batiments", "fill-extrusion-opacity", sat ? 0.55 : 0.9);
    carte.setTerrain(reliefOn || !sat ? { source: "dem", exaggeration: sat ? 1.3 : 1.5 } : null);
  }
  return {
    carte,
    maj(nouveaux, zones = avecZones) { points = nouveaux; avecZones = zones; const d = sourcesDonnees(); carte.getSource("cleaners")?.setData(d.cleaners); carte.getSource("zones")?.setData(d.zones); },
    voler(id) { const v = TERRITOIRES_VUES[id]; if (!v) return; choisi = id;
      carte.flyTo({ center: v.centre, zoom: v.zoom, pitch: reliefOn || mode !== "satellite" ? 60 : (id === "metropole" ? 0 : 35), bearing: id === "metropole" ? 0 : -15, duration: reduit() ? 0 : 2600, essential: true }); },
    allerA(lon, lat, zoom = 12) { carte.flyTo({ center: [lon, lat], zoom, duration: reduit() ? 0 : 1600 }); },
    fiche: ouvrirFiche,
    vue(m) { mode = m; appliquerVue(); if (m !== "satellite" && carte.getPitch() < 30) carte.easeTo({ pitch: 55, duration: reduit() ? 0 : 900 }); },
    relief(on) { reliefOn = on; appliquerVue(); carte.easeTo({ pitch: on ? 60 : 0, duration: reduit() ? 0 : 900 }); },
    detruire() { fin = true; fiche?.remove(); carte.remove(); },
  };
}
