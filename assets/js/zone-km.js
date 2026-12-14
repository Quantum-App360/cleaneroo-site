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

/** Curseur + carte. `nom` : attribut name du champ caché qui porte la valeur en km. */
export function curseurZoneHtml(km, nom = "zoneKm") {
  const i = indexKm(km), v = CRANS_KM[i];
  return `<div class="zk">
    <div class="zk-tete"><span class="zk-valeur" data-zk-valeur>${v} km</span><span class="zk-aide" data-zk-aide></span></div>
    <input type="range" class="zk-curseur" data-zk-curseur min="0" max="${CRANS_KM.length - 1}" step="1" value="${i}"
      aria-label="${tr("Distance maximale de déplacement")}" aria-valuetext="${v} km" style="--zk-pct:${(i / (CRANS_KM.length - 1)) * 100}%">
    <div class="zk-graduations" aria-hidden="true">${[5, 50, 100, 200].filter(k => k <= CRANS_KM[CRANS_KM.length - 1]).map((k, i, t) => `<span style="left:${(indexKm(k) / (CRANS_KM.length - 1)) * 100}%">${i === t.length - 1 ? `${k} km` : k}</span>`).join("")}</div>
    <input type="hidden" name="${nom}" value="${v}">
    <div class="zk-carte" data-zk-carte hidden></div>
    <p class="petit muet zk-legende" data-zk-legende></p>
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
  dessiner(false);
  majCentre();
  return { majCentre, km: kmActuel };
}
