// Accueil : zoom sur la France avec les Cleaners déjà inscrits (18/12/2026, Vincent : « un zoom direct sur la France,
// et pouvoir continuer à bouger avec la souris, un vrai rendu »).
// Vraie carte (MapLibre, hébergé sur le site) en projection globe : elle part de la Terre vue de loin, plonge sur la France,
// puis se déplace à la souris, au doigt et à la molette. Vue « Satellite » par défaut (images Sentinel-2 EOX, puis photos IGN
// en se rapprochant), vue « Plan » au choix. Un point vert par inscrit (position arrondie à environ 5 km côté base de données) ;
// le zoom est plafonné pour ne jamais laisser croire à une adresse précise.
import { chargerMaplibre, styleCleaneroo, webglDisponible } from "./cartes.js";
import { tr } from "./langue.js";

const MONDE = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg";
const ORTHO = "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}";
// Cadre de chaque territoire (contours de assets/geo/territoires-3d.json, avec une marge)
const CADRES = { metropole: [[-5.3, 41.2], [9.7, 51.2]], guyane: [[-54.7, 2.0], [-51.5, 5.9]], guadeloupe: [[-61.85, 15.8], [-60.95, 16.55]],
  martinique: [[-61.28, 14.36], [-60.76, 14.93]], reunion: [[55.18, -21.42], [55.9, -20.81]], mayotte: [[44.98, -13.03], [45.33, -12.61]],
  "saint-barthelemy": [[-62.91, 17.86], [-62.76, 17.95]], "saint-martin": [[-63.17, 18.0], [-62.98, 18.14]] };
const ZOOM_MAX = 9;   // en métropole ; au-delà, la position arrondie à 5 km paraîtrait précise (sur une île : un cran de plus que le cadre)
const reduit = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const NOM = ["coalesce", ["get", "name:fr"], ["get", "name:latin"], ["get", "name"]];

/** Points écartés en petit cercle quand plusieurs inscrits tombent au même endroit (sinon un seul point visible). */
function ecarter(liste, r0 = .045) {
  const cases = new Map();
  liste.filter(p => p.lat != null && p.lon != null).forEach(p => { const k = `${(+p.lat).toFixed(2)},${(+p.lon).toFixed(2)}`; cases.set(k, [...(cases.get(k) || []), p]); });
  return [...cases.values()].flatMap(g => g.map((p, i) => {
    if (g.length < 2) return [+p.lon, +p.lat];
    const a = i / g.length * 2 * Math.PI, r = r0 * (1 + g.length * .09);
    return [+p.lon + r * Math.cos(a) / Math.cos(p.lat * Math.PI / 180), +p.lat + r * Math.sin(a)];
  }));
}

/** Centre et zoom qui montrent tout le cadre [[ouest, sud], [est, nord]] dans la boîte (tuiles de 512 px, marges comprises). */
function cadrage([[o, su], [e, n]], boite) {
  // Place laissée en haut au titre et au retour, en bas au choix de vue
  const W = boite.clientWidth || 300, H = boite.clientHeight || 300, tete = boite.closest(".glb-france")?.querySelector(".glbf-tete"),
    padding = { top: Math.round(Math.max(56, H * .17, tete ? tete.offsetTop + tete.offsetHeight + 10 : 0)), bottom: Math.round(Math.max(40, H * .11)), left: Math.round(W * .05), right: Math.round(W * .05) };
  const w = W - padding.left - padding.right, h = H - padding.top - padding.bottom;
  const y = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI);   // Mercator, en tours de Terre
  const zoom = Math.log2(Math.min(w / ((e - o) / 360 * 512), h / ((y(n) - y(su)) * 512)));
  const yc = (y(n) + y(su)) / 2, latc = (2 * Math.atan(Math.exp(yc * 2 * Math.PI)) - Math.PI / 2) * 180 / Math.PI;
  return { center: [(o + e) / 2, latc], zoom, padding };
}

/** Ouvre la carte dans [boite] (élément déjà posé à sa place). Renvoie { detruire } ou null sans WebGL. */
export async function carteFranceAccueil(boite, { points = [], territoire = "metropole", pret = () => {}, pose = () => {} } = {}) {
  const FRANCE = CADRES[territoire] || CADRES.metropole;
  const depart = [(FRANCE[0][0] + FRANCE[1][0]) / 2, (FRANCE[0][1] + FRANCE[1][1]) / 2];
  if (!webglDisponible()) return null;
  const gl = await chargerMaplibre();
  const base = styleCleaneroo("client");
  const coords = ecarter(points, Math.min(.045, (FRANCE[1][0] - FRANCE[0][0]) * .02));
  const style = { ...base, projection: { type: "globe" },
    sky: { "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 4, .6, 6, 0] } };
  // Départ : la Terre à la taille du globe 3D de l'accueil (≈ 77 % de la boîte), centrée sur le territoire
  const zDepart = Math.log2((Math.min(boite.clientWidth, boite.clientHeight) || 300) * .77 * Math.PI / 512);
  const carte = new gl.Map({ container: boite, style, center: depart, zoom: zDepart, minZoom: zDepart - .3, maxZoom: 14, pitch: 0, maxPitch: 0,
    dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: false, fadeDuration: 0, renderWorldCopies: false,
    cooperativeGestures: false });
  carte.touchZoomRotate.disableRotation();
  carte.addControl(new gl.AttributionControl({ compact: true,
    customAttribution: "Sentinel-2 cloudless 2016 © EOX (données Copernicus modifiées) · © IGN" }), "bottom-right");
  carte.addControl(new gl.NavigationControl({ showCompass: false }), "top-right");
  let mode = "satellite", fini = false, anim = 0;

  const choix = document.createElement("div"); choix.className = "glbf-vues"; choix.setAttribute("role", "group");
  choix.innerHTML = `<button type="button" data-vue="plan" aria-pressed="false">${tr("Plan")}</button><button type="button" data-vue="satellite" aria-pressed="true">${tr("Satellite")}</button>`;
  boite.appendChild(choix);

  const appliquer = () => {
    if (!carte.getLayer("monde")) return;
    const sat = mode === "satellite";
    ["monde", "ortho"].forEach(id => carte.setLayoutProperty(id, "visibility", sat ? "visible" : "none"));
    carte.setPaintProperty("noms-villes", "text-color", sat ? "#FFFFFF" : "#0B2F33");
    carte.setPaintProperty("noms-villes", "text-halo-color", sat ? "rgba(0,0,0,.6)" : "#FFFFFF");
    carte.setPaintProperty("frontieres", "line-color", sat ? "#FFFFFF" : "#7FA3A6");
    choix.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.vue === mode)));
  };
  choix.addEventListener("click", e => { const b = e.target.closest("[data-vue]"); if (b) { mode = b.dataset.vue; appliquer(); } });

  carte.on("load", () => {
    if (fini) return;
    const avantNoms = carte.getStyle().layers.find(l => l.type === "symbol")?.id;
    carte.addSource("monde", { type: "raster", tiles: [MONDE], tileSize: 256, maxzoom: 13 });
    carte.addLayer({ id: "monde", type: "raster", source: "monde" }, avantNoms);
    carte.addSource("ortho", { type: "raster", tiles: [ORTHO], tileSize: 256, maxzoom: 19, bounds: [-63.2, -21.5, 55.9, 51.2] });
    carte.addLayer({ id: "ortho", type: "raster", source: "ortho", minzoom: 7 }, avantNoms);
    carte.addLayer({ id: "frontieres", type: "line", source: "omt", "source-layer": "boundary", filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]],
      paint: { "line-color": "#FFFFFF", "line-width": ["interpolate", ["linear"], ["zoom"], 3, .8, 8, 1.8], "line-opacity": .85 } }, avantNoms);
    // Noms : pays de loin, grandes villes ensuite (pas de rues : la carte reste lisible)
    carte.addLayer({ id: "noms-pays", type: "symbol", source: "omt", "source-layer": "place", maxzoom: 5, filter: ["==", ["get", "class"], "country"],
      layout: { "text-field": NOM, "text-font": ["Noto Sans Bold"], "text-size": 13 }, paint: { "text-color": "#FFFFFF", "text-halo-color": "rgba(0,0,0,.55)", "text-halo-width": 1.5 } });
    if (carte.getLayer("noms-rues")) carte.removeLayer("noms-rues");
    if (carte.getLayer("noms-quartiers")) carte.removeLayer("noms-quartiers");
    if (carte.getLayer("noms-villes")) carte.setFilter("noms-villes", ["match", ["get", "class"], ["city", "town"], true, false]);

    carte.addSource("inscrits", { type: "geojson", data: { type: "FeatureCollection",
      features: coords.map(c => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: c } })) } });
    carte.addLayer({ id: "inscrits-onde", type: "circle", source: "inscrits",
      paint: { "circle-color": "#19E3A1", "circle-radius": 8, "circle-opacity": .5, "circle-pitch-alignment": "map" } });
    carte.addLayer({ id: "inscrits", type: "circle", source: "inscrits",
      paint: { "circle-color": "#12A234", "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 3, 5, 6, 9, 8],
        "circle-stroke-color": "#FFFFFF", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 2, 1, 5, 2] } });
    appliquer();
    // Pulsation des points (douce, coupée si l'utilisateur préfère moins d'animations), lancée une fois posé
    const pulser = () => { if (reduit() || fini) return;
      const pulse = now => { if (fini) return; anim = requestAnimationFrame(pulse);
        const k = (now / 2200) % 1, z = carte.getZoom(), r0 = z < 4 ? 4 : z < 7 ? 7 : 9;
        carte.setPaintProperty("inscrits-onde", "circle-radius", r0 + k * r0 * 1.8);
        carte.setPaintProperty("inscrits-onde", "circle-opacity", .55 * (1 - k)); };
      anim = requestAnimationFrame(pulse); };
    // Plongée de la Terre vers la France
    // Marges proportionnelles à la carte (sur un petit écran, des marges fixes ne laissaient plus de place et le cadrage partait de travers)
    // Cadrage calculé ici (cameraForBounds se trompe en projection globe tant qu'on part de loin : la carte s'arrêtait sur l'Allemagne)
    const cadre = () => cadrage(FRANCE, boite);
    const cam = cadre();
    carte.setMaxZoom(Math.max(ZOOM_MAX, Math.min(13, cam.zoom + 1.5)));
    // Points masqués pendant le vol (ils apparaissent à l'arrivée)
    carte.setPaintProperty("inscrits", "circle-opacity", 0); carte.setPaintProperty("inscrits", "circle-stroke-opacity", 0); carte.setPaintProperty("inscrits-onde", "circle-opacity", 0);
    const poser = () => { if (fini) return; carte.setPaintProperty("inscrits", "circle-opacity-transition", { duration: 500 });
      carte.setPaintProperty("inscrits", "circle-stroke-opacity-transition", { duration: 500 });
      carte.setPaintProperty("inscrits", "circle-opacity", 1); carte.setPaintProperty("inscrits", "circle-stroke-opacity", 1); pulser(); pose(); };
    // Premières images chargées : on montre la carte (fondu croisé avec le globe 3D), puis on plonge
    let parti = false;
    const partir = () => { if (parti || fini) return; parti = true; pret();
      if (reduit()) { carte.jumpTo(cam); poser(); return; }
      setTimeout(() => { if (fini) return; carte.flyTo({ ...cam, duration: 2600, curve: 1.5, essential: true }); carte.once("moveend", poser); }, 650); };
    carte.once("idle", partir); setTimeout(partir, 2500);   // images lentes : on part quand même
  });
  // Crédits repliés en « i » (ils s'ouvrent d'un clic) : la carte reste dégagée
  // (la pulsation redessine sans cesse : on ne peut pas attendre l'événement « idle », on replie au chargement)
  const replier = () => boite.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
  carte.once("load", () => setTimeout(replier, 50));
  carte.on("error", () => {});   // une tuile qui manque ne doit jamais casser l'accueil

  return {
    /** Chemin inverse : la carte remonte vers l'espace, à la taille du globe 3D. */
    sortir() { return new Promise(ok => { if (fini || reduit()) return ok();
      cancelAnimationFrame(anim); try { carte.setPaintProperty("inscrits-onde", "circle-opacity", 0); } catch {}
      carte.flyTo({ center: carte.getCenter(), zoom: zDepart, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 1300, curve: 1.4, essential: true });
      carte.once("moveend", ok); setTimeout(ok, 1700); }); },
    detruire() { fini = true; cancelAnimationFrame(anim); try { carte.remove(); } catch {} choix.remove(); },
    recadrer() { carte.flyTo({ ...cadrage(FRANCE, boite), duration: 900 }); },
  };
}
