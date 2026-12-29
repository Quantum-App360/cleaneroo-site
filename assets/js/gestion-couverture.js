// Back-office, groupe Clients : « Couverture Cleaners » (29/12/2026, Vincent : « une carte comme ça, dans client, pour la densité de
// Cleaners par département ; en vert éligible, en orange moins de Cleaners, en rouge personne ; prendre en compte le rayon choisi ; des nuances »).
// Un département est couvert par un Cleaner quand sa zone d'intervention (centre et rayon choisis) atteint le cœur du département.
// Contours : assets/geo/departements.json (même carte que la Carte des manques). Cleaners : carte_cleaneurs() (administrateurs seulement).
import { supabase } from "./donnees.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pl = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** Paliers de couleur, du rouge au vert foncé (n = Cleaners qui couvrent le département). */
export const PALIERS = [
  { min: 0, couleur: "#E5484D", nom: "Personne" },
  { min: 1, couleur: "#F07A2E", nom: "1 Cleaner" },
  { min: 2, couleur: "#F5B03E", nom: "2 Cleaners" },
  { min: 3, couleur: "#A6D46A", nom: "3 à 4" },
  { min: 5, couleur: "#43C07A", nom: "5 à 9" },
  { min: 10, couleur: "#16874F", nom: "10 et plus" },
];
export const couleurCouverture = n => [...PALIERS].reverse().find(p => n >= p.min).couleur;

// Position des contours (coordonnées de la carte) vers latitude et longitude : ajustement sur 15 lieux connus de la carte
// (Biarritz, Le Touquet, Porto-Vecchio, Versailles, Chamonix…), écart de quelques kilomètres.
const LAT = [51.0092941998, 0.0014903562, -0.0153576688, -2.1949e-06, 1.544e-07, 1.135e-07];
const LON = [-5.5432359092, 0.0240346187, 0.0019209242, -5.558e-07, -5.212e-06, 1.222e-07];
export function versLatLon([x, y]) { const v = [1, x, y, x * x, x * y, y * y]; return [v.reduce((t, k, i) => t + k * LAT[i], 0), v.reduce((t, k, i) => t + k * LON[i], 0)]; }
export function km(a, b, c, d) { const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); }
/** Rayon équivalent d'un département (km), d'après la surface de son contour. */
export function rayonDepartement(d) {
  let a = 0;   // surface de chaque morceau du contour (îles, enclaves), ajoutées
  for (const morceau of d.split(/M/).filter(Boolean)) {
    const n = (morceau.match(/-?\d+(\.\d+)?/g) || []).map(Number); let s = 0;
    for (let i = 0; i + 1 < n.length; i += 2) { const j = (i + 2) % n.length; s += n[i] * n[j + 1] - n[j] * n[i + 1]; }
    a += Math.abs(s / 2);
  }
  return Math.sqrt(a / Math.PI) * 1.65;   // 1 unité de la carte ≈ 1,65 km
}
/** Département ou territoire d'un code postal (Corse : 2A ou 2B ; Saint-Barthélemy 977, Saint-Martin 978). */
export function codeTerritoire(cp) {
  cp = String(cp || "").trim();
  if (cp === "97133") return "977"; if (cp === "97150") return "978";
  if (/^97/.test(cp)) return cp.slice(0, 3);
  if (/^20/.test(cp)) return Number(cp) < 20200 ? "2A" : "2B";
  return cp.slice(0, 2);
}

/** Cleaners qui couvrent chaque département (fonction pure, testée). centres : { code: { lat, lon, r } }. */
export function couverture(cleaners, centres) {
  const res = Object.fromEntries(Object.keys(centres).map(c => [c, []]));
  for (const p of cleaners) {
    const z = Number(p.zone_km) || 20;
    const lat = p.zone_lat ?? p.lat, lon = p.zone_lon ?? p.lon, chez = codeTerritoire(p.code_postal);
    if (/^97/.test(chez)) { (res[chez] = res[chez] || []).push(p); continue; }   // outre-mer : son territoire
    if (lat == null || lon == null) { if (res[chez]) res[chez].push(p); continue; }   // sans position : son département
    for (const [code, c] of Object.entries(centres)) if (code === chez || km(lat, lon, c.lat, c.lon) <= z + c.r * 0.5) res[code].push(p);
  }
  return res;
}

export async function ecranCouverture(vue, titre, rebrancher = () => {}) {
  vue.innerHTML = `${titre}<p class="muet">Chargement de la carte…</p>`; rebrancher();
  const [geo, { data, error }] = await Promise.all([fetch("/assets/geo/departements.json").then(r => r.json()).catch(() => null), supabase.rpc("carte_cleaneurs")]);
  if (!geo || error) { vue.innerHTML = `${titre}<p class="erreur">${esc(error?.message || "Contours de la carte indisponibles.")}</p>`; return rebrancher(); }
  const tous = data || [];
  const centres = Object.fromEntries(Object.entries(geo.departements).map(([c, g]) => { const [lat, lon] = versLatLon(g.c); return [c, { lat, lon, r: rayonDepartement(g.d) }]; }));
  let valides = false, choisi = null;
  const dessiner = () => {
    const liste = tous.filter(p => !valides || p.dossier === "VALIDE");
    const cov = couverture(liste, centres), n = c => (cov[c] || []).length;
    const codes = Object.keys(geo.departements), om = Object.keys(geo.outremer), tout = [...codes, ...om];
    const rouges = tout.filter(c => !n(c)).length, verts = tout.filter(c => n(c) >= 3).length;
    const chemin = (c, focus) => `<path data-code="${c}" d="${geo.departements[c].d}" fill="${couleurCouverture(n(c))}"${focus ? ` tabindex="0" role="button" aria-label="${esc(geo.departements[c].n)} : ${pl(n(c), "Cleaner")}"` : ' aria-hidden="true"'}></path>`;
    vue.innerHTML = `${titre}
      <div class="cv">
        <p class="muet" style="margin:0 0 10px">Combien de Cleaners peuvent intervenir dans chaque département, d'après la zone et le rayon que chacun a choisis.
          Vert : les clients peuvent être servis ; orange : peu de Cleaners ; rouge : personne.</p>
        <div class="cv-barre" role="group" aria-label="Cleaners comptés">
          <button type="button" data-valides="0" aria-pressed="${!valides}">Tous les inscrits (${tous.length})</button>
          <button type="button" data-valides="1" aria-pressed="${valides}">Dossiers validés (${tous.filter(p => p.dossier === "VALIDE").length})</button></div>
        <div class="cv-chiffres"><div><b>${verts}</b>secteurs bien couverts (3 Cleaners ou plus)</div><div><b>${tout.length - verts - rouges}</b>secteurs avec 1 ou 2 Cleaners</div><div><b>${rouges}</b>secteurs sans personne</div></div>
        <div class="cv-legende">${PALIERS.map(p => `<span><i style="background:${p.couleur}"></i>${p.nom}</span>`).join("")}</div>
        <div class="cv-corps"><div>
          <div class="cv-carte"><svg viewBox="${geo.vue.join(" ")}" role="group" aria-label="Départements de métropole">${codes.map(c => chemin(c, true)).join("")}</svg>
            <div class="cv-paris"><svg viewBox="${geo.paris.join(" ")}" aria-hidden="true" style="overflow:hidden">${["75", "77", "78", "91", "92", "93", "94", "95"].map(c => chemin(c)).join("")}</svg>Paris</div></div>
          <div class="cv-om">${om.map(c => `<button type="button" data-code="${c}" aria-label="${esc(geo.outremer[c].n)} : ${pl(n(c), "Cleaner")}"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="${geo.outremer[c].d}" fill="${couleurCouverture(n(c))}"></path></svg>${esc(geo.outremer[c].n)}<small>${pl(n(c), "Cleaner")}</small></button>`).join("")}</div>
        </div><div class="cv-fiche" data-fiche aria-live="polite"><p class="muet">Touchez un département pour voir qui le couvre.</p></div></div>
      </div>`;
    rebrancher();
    const fiche = code => {
      choisi = code;
      vue.querySelectorAll("[data-code]").forEach(x => x.classList.toggle("choisi", x.dataset.code === code));
      const g = geo.departements[code] || geo.outremer[code], qui = (cov[code] || []).slice().sort((a, b) => (b.dossier === "VALIDE") - (a.dossier === "VALIDE"));
      vue.querySelector("[data-fiche]").innerHTML = `<h3>${esc(g.n)} (${esc(code)})</h3>
        <p><b style="color:${couleurCouverture(qui.length)}">${qui.length ? pl(qui.length, "Cleaner") : "Aucun Cleaner"}</b> ${qui.length ? `peu${qui.length > 1 ? "vent" : "t"} intervenir ici` : "ne couvre ce secteur"}${valides ? " (dossiers validés)" : ""}.</p>
        ${qui.length ? `<ul class="cv-qui">${qui.slice(0, 30).map(p => `<li><b>${esc(`${p.prenom || ""} ${(p.nom || "").slice(0, 1)}.`.trim())}</b> · ${esc(p.ville || p.code_postal || "")} · ${p.zone_km || 20} km
          <span class="petit ${p.dossier === "VALIDE" ? "ok" : "muet"}">${p.dossier === "VALIDE" ? "validé" : "inscrit"}</span></li>`).join("")}</ul>${qui.length > 30 ? `<p class="petit muet">et ${qui.length - 30} autres</p>` : ""}`
          : `<p class="petit">Piste : chercher des Cleaners ici depuis Prospection, ou prévenir les clients de ce secteur à l'ouverture.</p>`}`;
    };
    vue.querySelectorAll("[data-valides]").forEach(b => b.onclick = () => { valides = b.dataset.valides === "1"; dessiner(); });
    vue.querySelectorAll("[data-code]").forEach(x => { x.addEventListener("click", () => fiche(x.dataset.code));
      if (x.tagName === "path") x.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fiche(x.dataset.code); } }); });
    if (choisi) fiche(choisi);
  };
  dessiner();
}
