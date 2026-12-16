// Suivi en direct du Cleaneur sur une carte, comme le suivi d'un colis : itinéraire, position qui avance, heure d'arrivée.
// Même écran que l'application (SuiviCarte.kt). Carte Cleaneroo (MapLibre, cartes.js ; Leaflet en secours), itinéraire OSRM,
// adresse : Base Adresse Nationale.
import { icone } from "./icones.js";
import { REGLES, heure, designActif } from "./regles.js";
import { traduire, tr } from "./langue.js";
import { suivrePosition, supabase } from "./donnees.js";
import { webglDisponible, chargerMaplibre, styleCleaneroo, themeCarte, PALETTES_CARTE, chargerLeaflet } from "./cartes.js";

// Leaflet (carte de secours sans WebGL) : chargé uniquement par cartes.js, qui met les boutons + et − dans la langue du site
// (leçon « leaflet-anglais » du robot de contrôle, 12/12/2026).
export { chargerLeaflet };

/**
 * Carte du suivi (prompt 4, lot 2) : MapLibre aux couleurs Cleaneroo, ou Leaflet si le navigateur n'a pas WebGL.
 * Interface commune : { cleaneur(lat, lon), trajet(points [[lat, lon]…]), cadrer(points), suivre(p), redim(), remove() }.
 */
async function carteSuivi(el, arrivee, prenom) {
  const initiale = (prenom || "C").trim().charAt(0).toUpperCase();
  const htmlCleaneur = `<span class="onde"></span><b>${initiale}</b>`;
  if (webglDisponible()) {
    try {
      const gl = await chargerMaplibre(), theme = themeCarte(), c = PALETTES_CARTE[theme];
      el.classList.add("carte-cleaneroo", `carte-${theme}`);
      const carte = new gl.Map({ container: el, style: styleCleaneroo(theme), center: [arrivee.lon, arrivee.lat], zoom: 14, attributionControl: false, locale: { "Map.Title": tr("Carte") },
        cooperativeGestures: true, dragRotate: false, pitchWithRotate: false, touchPitch: false,
        // Nouveau design (16/12/2026) : vue inclinée avec immeubles en relief, comme une vue de pilotage
        ...(designActif() ? { pitch: 56, bearing: -14, maxPitch: 70, dragRotate: true, pitchWithRotate: true, touchPitch: true } : {}) });
      const lt = designActif();
      carte.addControl(new gl.AttributionControl({ compact: true }), "bottom-right");
      const maison = document.createElement("div"); maison.className = "pin-maison"; maison.innerHTML = `<span>${icone("logement")}</span>`;
      new gl.Marker({ element: maison, anchor: "bottom" }).setLngLat([arrivee.lon, arrivee.lat]).addTo(carte);
      const pc = document.createElement("div"); pc.className = "pin-cleaneur"; pc.innerHTML = htmlCleaneur;
      const mk = new gl.Marker({ element: pc }).setLngLat([arrivee.lon, arrivee.lat]);
      let pret = false, enAttente = null;
      const ligne = pts => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: pts.map(([la, lo]) => [lo, la]) } });
      carte.on("load", () => {
        carte.addSource("route", { type: "geojson", data: ligne([]) });
        carte.addLayer({ id: "route-ombre", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#0E3B40", "line-width": 10, "line-opacity": .12 } });
        if (lt) {
          // Immeubles en 3D (hauteurs réelles des tuiles OpenMapTiles), halo lumineux sous l'itinéraire
          try { carte.addLayer({ id: "batiments-3d", type: "fill-extrusion", source: "omt", "source-layer": "building", minzoom: 13,
            paint: { "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 8], 0, theme === "nuit" ? "#12303A" : "#F4FAFB", 60, theme === "nuit" ? "#1F5A6A" : "#BFE4EC"],
              "fill-extrusion-height": ["coalesce", ["get", "render_height"], 8], "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0], "fill-extrusion-opacity": .9 } }); } catch { /* tuiles sans bâtiments */ }
          carte.addLayer({ id: "route-halo", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#04BEE5", "line-width": 16, "line-blur": 8, "line-opacity": .45 } });
        }
        carte.addLayer({ id: "route", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": lt ? "#0596C4" : c.trajet, "line-width": 5 } });
        if (lt) {
          // Flux lumineux qui file le long de l'itinéraire, vers le logement
          carte.addLayer({ id: "route-flux", type: "line", source: "route", layout: { "line-cap": "butt", "line-join": "round" }, paint: { "line-color": "#FFFFFF", "line-width": 3, "line-opacity": .9, "line-dasharray": [0, 4, 3] } });
          const PAS = [[0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0], [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5]];
          let k = 0; const fil = setInterval(() => { if (!carte.getLayer("route-flux")) return clearInterval(fil); k = (k + 1) % PAS.length; carte.setPaintProperty("route-flux", "line-dasharray", PAS[k]); }, 90);
          carte.on("remove", () => clearInterval(fil));
          el.classList.add("lt-carte-suivi");
        }
        pret = true; if (enAttente) carte.getSource("route").setData(ligne(enAttente));
      });
      const bornes = pts => { const lo = pts.map(p => p[1]), la = pts.map(p => p[0]); return [[Math.min(...lo), Math.min(...la)], [Math.max(...lo), Math.max(...la)]]; };
      return {
        cleaneur: (lat, lon) => { mk.setLngLat([lon, lat]); if (!mk._map) mk.addTo(carte); },
        trajet: pts => { enAttente = pts; if (pret) carte.getSource("route").setData(ligne(pts)); },
        cadrer: pts => carte.fitBounds(bornes(pts), { padding: { top: 40, left: 40, right: 50, bottom: 80 }, maxZoom: 16, duration: 0 }),
        suivre: p => { const b = carte.getBounds(); if (!b.contains([p.lon, p.lat])) carte.panTo([p.lon, p.lat]); },
        redim: () => carte.resize(),
        remove: () => carte.remove(),
      };
    } catch { /* secours Leaflet */ }
  }
  const L = await chargerLeaflet();
  const carte = L.map(el, { zoomControl: false, scrollWheelZoom: false, tap: false, dragging: !L.Browser.mobile, zoomSnap: 0.25 });
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(carte);
  L.marker([arrivee.lat, arrivee.lon], { icon: L.divIcon({ className: "pin-maison", html: "<span>" + icone("logement") + "</span>", iconSize: [40, 40], iconAnchor: [20, 48] }) }).addTo(carte);
  const mk = L.marker([arrivee.lat, arrivee.lon], { icon: L.divIcon({ className: "pin-cleaneur", html: htmlCleaneur, iconSize: [46, 46], iconAnchor: [23, 23] }), zIndexOffset: 500 });
  const trace = L.polyline([], { color: "#1F8A80", weight: 5, opacity: .9, lineCap: "round" }).addTo(carte);
  const ombre = L.polyline([], { color: "#0E3B40", weight: 9, opacity: .12 }).addTo(carte);
  carte.setView([arrivee.lat, arrivee.lon], 14);
  return {
    cleaneur: (lat, lon) => { mk.setLatLng([lat, lon]); if (!mk._map) mk.addTo(carte); },
    trajet: pts => { trace.setLatLngs(pts); ombre.setLatLngs(pts); },
    cadrer: pts => { carte.invalidateSize(); carte.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [40, 40], paddingBottomRight: [50, 80] }); },
    suivre: p => { if (!carte.getBounds().pad(-0.1).contains([p.lat, p.lon])) carte.panTo([p.lat, p.lon]); },
    redim: () => carte.invalidateSize(),
    remove: () => carte.remove(),
  };
}

/** Position d'une adresse (Base Adresse Nationale). null si introuvable. */
export async function positionAdresse(rue, cp, ville) {
  const r = await fetch(`https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(`${rue} ${cp} ${ville}`)}&limit=1`);
  const f = (await r.json()).features?.[0];
  return f ? { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] } : null;
}

const RAD = Math.PI / 180;
export function distanceKm(a, b) {
  const h = Math.sin((b.lat - a.lat) * RAD / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((b.lon - a.lon) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Itinéraire routier : { points: [[lat, lon]…], km, min }. Sans réponse : ligne droite et vitesse moyenne (Regles). */
// Lot 9 (choix de Michael : OpenRouteService) : le trajet est demandé à la fonction serveur « itineraire » (clé cachée côté serveur,
// supabase/functions/itineraire). Réponse attendue 6 s au plus, trajets gardés pendant la visite ; sans réponse, estimation à vol d'oiseau.
const trajets = new Map();
export async function itineraire(a, b) {
  const cle = [a.lat, a.lon, b.lat, b.lon].map(x => Number(x).toFixed(3)).join(",");
  if (trajets.has(cle)) return trajets.get(cle);
  try {
    const attente = new Promise(ok => setTimeout(() => ok({ data: null }), 7000));
    const { data } = await Promise.race([supabase.functions.invoke("itineraire", { body: { a: { lat: a.lat, lon: a.lon }, b: { lat: b.lat, lon: b.lon } } }), attente]);
    if (data?.points?.length) {
      const res = { points: data.points, km: data.km, min: data.min };
      if (trajets.size > 200) trajets.clear();
      trajets.set(cle, res);
      return res;
    }
  } catch { /* hors ligne ou service lent : estimation */ }
  const km = distanceKm(a, b);
  return { points: [[a.lat, a.lon], [b.lat, b.lon]], km, min: Math.max(1, Math.round(km / REGLES.VITESSE_MOYENNE_KMH * 60)) };
}

/** Point situé à la fraction f (0 → 1) du trajet. */
export function pointSurTrajet(points, f) {
  if (points.length < 2) return { lat: points[0][0], lon: points[0][1] };
  const seg = []; let total = 0;
  for (let i = 1; i < points.length; i++) { const d = distanceKm({ lat: points[i - 1][0], lon: points[i - 1][1] }, { lat: points[i][0], lon: points[i][1] }); seg.push(d); total += d; }
  let reste = Math.min(Math.max(f, 0), 1) * total;
  for (let i = 0; i < seg.length; i++) {
    if (reste <= seg[i] || i === seg.length - 1) {
      const t = seg[i] ? Math.min(reste / seg[i], 1) : 0, [la, lo] = points[i], [lb, lob] = points[i + 1];
      return { lat: la + (lb - la) * t, lon: lo + (lob - lo) * t };
    }
    reste -= seg[i];
  }
}

/**
 * Bloc de suivi : carte + panneau « arrive dans N min ». Renvoie { placer(position, statut), arreter() }.
 * statut : "EN_ROUTE" ou "SUR_PLACE".
 */
export async function blocSuivi(boite, { arrivee, prenom }) {
  boite.innerHTML = `<div class="suivi-live">
    <div class="carte-live" aria-label="Carte du trajet du Cleaneur"></div>
    <div class="panneau-live">
      <div class="eta-live"><b data-eta>…</b><span data-heure></span></div>
      <div class="texte-live"><b data-titre></b><span class="petit" data-detail></span></div>
      <div class="etapes-live"><span class="fait">Confirmé</span><span data-etape="EN_ROUTE">En route</span><span data-etape="SUR_PLACE">Sur place</span><span>Ménage</span></div>
    </div></div>
    <div class="actions-live">
      ${"documentPictureInPicture" in window ? `<button type="button" class="bouton secondaire" data-mini>${icone("position")} Garder le suivi à l'écran</button>` : ""}
      ${"Notification" in window ? `<button type="button" class="bouton secondaire" data-alerte>${icone("cloche")} Me prévenir à son arrivée</button>` : ""}
    </div>
    <p class="petit" data-info-fond style="margin:6px 0 0"></p>`;
  traduire(boite);
  const carte = await carteSuivi(boite.querySelector(".carte-live"), arrivee, prenom);
  let actuelle = null, anim = 0, cadre = false, derniereRoute = 0, route = null, prevenu = false, mini = null;
  const titreAvant = document.title;

  /* En arrière-plan : petite fenêtre toujours au-dessus (ordinateur), titre de l'onglet, alerte du système à l'arrivée. */
  const suivi = boite.querySelector(".suivi-live");
  boite.querySelector("[data-mini]")?.addEventListener("click", async () => {
    if (mini) { mini.close(); return; }
    try {
      mini = await window.documentPictureInPicture.requestWindow({ width: 360, height: 460 });
      [...document.querySelectorAll('link[rel=stylesheet], style')].forEach(n => mini.document.head.appendChild(n.cloneNode(true)));
      mini.document.title = "Cleaneroo";
      mini.document.body.classList.add("corps-mini");
      mini.document.body.appendChild(suivi);
      setTimeout(() => carte.redim(), 100);
      boite.querySelector("[data-info-fond]").textContent = tr("Le suivi est dans la petite fenêtre : elle reste au-dessus de vos autres fenêtres.");
      mini.addEventListener("pagehide", () => {
        boite.prepend(suivi); mini = null;
        boite.querySelector("[data-info-fond]").textContent = "";
        setTimeout(() => carte.redim(), 100);
      });
    } catch { mini = null; }
  });
  boite.querySelector("[data-alerte]")?.addEventListener("click", async e => {
    const r = await Notification.requestPermission().catch(() => "denied");
    e.target.textContent = tr(r === "granted" ? "Alerte activée" : "Alertes bloquées par le navigateur");
    e.target.disabled = r === "granted";
  });

  const glisser = (vers) => {   // déplacement fluide de l'icône (1 s)
    const depuis = actuelle || vers, t0 = performance.now();
    carte.cleaneur(depuis.lat, depuis.lon);   // visible tout de suite, même si l'onglet est en arrière-plan (pas d'animation)
    if (document.hidden) { carte.cleaneur(vers.lat, vers.lon); actuelle = vers; return; }
    cancelAnimationFrame(anim);
    const pas = t => { const k = Math.min((t - t0) / 1000, 1); carte.cleaneur(depuis.lat + (vers.lat - depuis.lat) * k, depuis.lon + (vers.lon - depuis.lon) * k); if (k < 1) anim = requestAnimationFrame(pas); };
    anim = requestAnimationFrame(pas);
    actuelle = vers;
  };
  const panneau = (min, km, statut) => {
    const arrive = statut === "SUR_PLACE" || km < REGLES.RAYON_ARRIVEE_KM / 4;
    suivi.querySelector("[data-eta]").textContent = arrive ? "✓" : `${min} min`;
    const h = new Date(Date.now() + min * 60000);
    suivi.querySelector("[data-heure]").textContent = arrive ? tr("Arrivé(e)") : `${tr("vers")} ${heure(h.getHours(), h.getMinutes())}`;
    suivi.querySelector("[data-titre]").textContent = arrive ? `${prenom} ${tr("est sur place")}` : `${prenom} ${tr("est en route")}`;
    suivi.querySelector("[data-detail]").textContent = arrive ? tr("Arrivée confirmée par géolocalisation") : `${km.toFixed(1).replace(".", ",")} km · ${tr("position mise à jour en direct")}`;
    suivi.querySelectorAll("[data-etape]").forEach(e => e.classList.toggle("fait", e.dataset.etape === "EN_ROUTE" || (arrive && e.dataset.etape === "SUR_PLACE")));
    suivi.querySelector(".etapes-live [data-etape=EN_ROUTE]")?.classList.toggle("actif", !arrive);
    // Titre de l'onglet : visible même quand on travaille dans un autre onglet.
    document.title = arrive ? `✓ ${prenom} ${tr("est sur place")} · Cleaneroo` : `${min} min · ${prenom} ${tr("est en route")} · Cleaneroo`;
    if (arrive && !prevenu) {
      prevenu = true;
      if ("Notification" in window && Notification.permission === "granted")
        try { new Notification(`${prenom} ${tr("est sur place")}`, { body: tr("Arrivée confirmée par géolocalisation"), icon: "/favicon.png", tag: "cleaneroo-suivi" }); } catch { /* rien */ }
    }
  };
  return {
    /** Nouvelle position du Cleaneur. route (facultatif) : itinéraire déjà calculé (démo). */
    async placer(p, statut = "EN_ROUTE", routeConnue = null) {
      glisser(p);
      // Itinéraire restant recalculé au plus toutes les 30 s (ou fourni par la démo).
      if (routeConnue) route = routeConnue;
      else if (!route || Date.now() - derniereRoute > 30000) { derniereRoute = Date.now(); route = await itineraire(p, arrivee); }
      const reste = routeConnue ? routeConnue.reste : route;
      carte.trajet(reste.points);
      const km = routeConnue ? reste.km : distanceKm(p, arrivee) * (route.km / Math.max(distanceKm(route.points[0] ? { lat: route.points[0][0], lon: route.points[0][1] } : p, arrivee), 0.01));
      const min = routeConnue ? reste.min : Math.max(1, Math.round(route.min * km / Math.max(route.km, 0.01)));
      panneau(min, km, statut);
      if (!cadre) { cadre = true; carte.redim(); carte.cadrer([...reste.points, [p.lat, p.lon], [arrivee.lat, arrivee.lon]]); }
      else carte.suivre(p);
    },
    arreter() { cancelAnimationFrame(anim); mini?.close(); document.title = titreAvant; carte.remove(); },
  };
}

/** Suivi réel : lit la position envoyée par le téléphone du Cleaneur toutes les N secondes (Regles). */
export async function suivreEnDirect(boite, d) {
  const arrivee = await positionAdresse(d.rue, d.code_postal, d.ville).catch(() => null);
  if (!arrivee) { boite.hidden = true; return () => {}; }
  let bloc = null, minuterie = 0, fini = false;
  const lire = async () => {
    const p = await suivrePosition(d.reference, d.jeton).catch(() => null);
    if (fini) return;
    if (!p) { if (!bloc) boite.innerHTML = `<div class="note">${tr("La position du Cleaneur s'affichera ici dès qu'il partira.")}</div>`; return; }
    if (!bloc) bloc = await blocSuivi(boite, { arrivee, prenom: p.prenom });
    bloc.placer({ lat: p.lat, lon: p.lon }, d.statut);
  };
  await lire();
  minuterie = setInterval(lire, REGLES.SUIVI_INTERVALLE_S * 1000);
  return () => { fini = true; clearInterval(minuterie); bloc?.arreter(); };
}

/* ------------------------------------------------------------------ Démo : un trajet simulé (avant l'ouverture, aucune vraie mission) */

export async function demoSuivi(boite, { depart, arrivee, prenom, dureeS = 45 }) {
  const route = await itineraire(depart, arrivee);
  const bloc = await blocSuivi(boite, { arrivee, prenom });
  const t0 = Date.now();
  let minuterie = 0;
  const tic = () => {
    const f = Math.min((Date.now() - t0) / (dureeS * 1000), 1);
    const p = pointSurTrajet(route.points, f);
    // Reste du trajet : les points après la position actuelle.
    const i = Math.min(Math.floor(f * (route.points.length - 1)) + 1, route.points.length - 1);
    const reste = { points: [[p.lat, p.lon], ...route.points.slice(i)], km: route.km * (1 - f), min: Math.max(1, Math.round(route.min * (1 - f))) };
    bloc.placer(p, f >= 1 ? "SUR_PLACE" : "EN_ROUTE", { ...route, reste });
    if (f >= 1) clearInterval(minuterie);
  };
  tic();
  minuterie = setInterval(tic, 1000);
  return () => { clearInterval(minuterie); bloc.arreter(); };
}
