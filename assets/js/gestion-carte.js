// Back-office « Carte des Cleaners » (1er décembre 2026, demande de Vincent) : où les Cleaners sont domiciliés et la zone kilométrique
// dans laquelle ils interviennent. Position (08/12/2026, Vincent) : la ville d'intervention saisie par le Cleaner (centre de sa zone),
// l'adresse du SIRET seulement à défaut. Couleur selon l'état du dossier. Données : carte_cleaneurs (administration seulement,
// outils/base-inscription-cleaners.sql). Rien n'est modifié depuis cet écran ; « Ouvrir le dossier » mène à Dossiers Cleaneurs.
import { supabase } from "./donnees.js";
import { chargerLeaflet, chercherAdresse, webglDisponible } from "./cartes.js";
import { cartePilotage, TERRITOIRES_VUES } from "./carte-pilotage.js";   // carte détaillée Luxury Tech (16/12/2026)

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ETATS = {
  valide: ["Validé", "#12A234"], a_verifier: ["À vérifier", "#E58A00"], en_creation: ["Entreprise en création", "#3D7FE8"],
  brouillon: ["Dossier non envoyé", "#8A96A3"], refuse: ["Refusé", "#D0485A"],
};
const TYPES = { independant: "Indépendant", societe: "Société", salarie: "Salarié d'une société", cesu: "Salarié CESU" };
const ETAT_CESU = { INCOMPLET: "brouillon", EN_VERIFICATION: "a_verifier", VALIDE: "valide", RETIRE: "refuse" };
const ALERTES = { siret_doublon: "SIRET déjà utilisé", telephone_doublon: "téléphone déjà utilisé", adresse_differente: "adresse différente du registre",
  en_creation: "pas encore de SIRET", siret_absent: "SIRET manquant ou faux", registre_autre_nom: "SIRET à un autre nom",
  // 08/12/2026 : les contrôles du registre faits à l'inscription, dits en clair (avant : « registre_non_controle »).
  registre_non_controle: "SIRET pas contrôlé au registre à l'inscription", registre_indisponible: "registre indisponible à l'inscription",
  registre_introuvable: "SIRET introuvable au registre", registre_ferme: "entreprise fermée au registre",
  registre_non_diffusible: "diffusion restreinte au registre", registre_inconnu: "contrôle du registre inconnu" };
const libelleAlerte = a => ALERTES[a] || String(a).replace(/^registre_/, "registre : ").replace(/_/g, " ");
/** Distance en km entre l'adresse de l'entreprise et le centre de la zone d'intervention (null si l'une manque). */
function ecartSecteur(c) {
  const aLat = c.adr_lat ?? (c.precision_position === "adresse" ? c.lat : null), aLon = c.adr_lon ?? (c.precision_position === "adresse" ? c.lon : null);
  if (aLat == null || aLon == null || c.zone_lat == null || c.zone_lon == null) return null;
  const r = x => x * Math.PI / 180, dLat = r(c.zone_lat - aLat), dLon = r(c.zone_lon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(c.zone_lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(h)));
}
/** Alertes de la ligne, avec l'écart adresse / secteur au-delà de 30 km (08/12/2026, cas d'une adresse à Marseille et d'un secteur à Briançon). */
const alertesDe = c => { const e = ecartSecteur(c);
  return [...(c.alertes || []).map(libelleAlerte), ...(e != null && e > Math.max(30, c.zone_km || 0) ? [`adresse de l'entreprise à ${e} km du secteur d'intervention`] : [])]; };
function etatDe(c) {
  if (c.dossier === "VALIDE") return "valide";
  if (c.dossier === "REFUSE") return "refuse";
  if (c.entreprise_etat === "en_creation") return "en_creation";
  if (c.dossier === "A_VERIFIER") return "a_verifier";
  return "brouillon";
}

let carte = null;
/** Fiche d'un Cleaner (carte de pilotage et carte de secours). */
const popupDe = c => `<div class="bo-popup"><b>${esc(c.prenom)} ${esc(c.nom)}</b>${c.raison_sociale ? `<br>${esc(c.raison_sociale)}` : ""}
  <p>${esc(TYPES[c.type] || c.type)} · ${ETATS[c.etat][0]}</p>
  <p><small>Intervient (ville saisie, centre de sa zone)</small><br>${esc(`${c.code_postal || ""} ${c.ville || ""}`.trim() || "commune non renseignée")} · ${c.zone_km ?? "—"} km${c.precision_position === "adresse" ? "<br><small>Aucune zone enregistrée : placé à l'adresse de l'entreprise</small>" : ""}</p>
  ${c.adresse ? `<p><small>Adresse du SIRET (pour information)</small><br>${esc(c.adresse)}</p>` : ""}
  ${c.telephone ? `<p><a href="tel:${esc(c.telephone)}">${esc(c.telephone)}</a></p>` : ""}
  ${c.siret ? `<p>SIRET ${esc(c.siret)}</p>` : ""}
  ${alertesDe(c).length ? `<p style="color:#D0485A">À vérifier : ${alertesDe(c).map(esc).join(", ")}</p>` : ""}
  <button type="button" class="bouton petit-bouton" data-ouvrir="${c.id}">Ouvrir le dossier</button></div>`;
let pilotage = null;

// 14/12/2026 (Vincent : « l'affichage de la carte est très long ») : avant, tout attendait l'un après l'autre (base, salariés CESU,
// une fiche par salarié, puis une recherche d'adresse par Cleaner sans position, sans limite de temps, puis la bibliothèque de carte).
// Maintenant : base et carte chargées en même temps, la carte s'affiche tout de suite avec les Cleaners déjà placés ; fiches CESU et
// communes à placer arrivent ensuite (au plus 4 s par recherche, positions gardées en mémoire du navigateur pour les fois suivantes).
const CACHE_COMMUNES = "cleaneroo.bo.communes";
const lireCache = () => { try { return JSON.parse(localStorage.getItem(CACHE_COMMUNES) || "{}"); } catch { return {}; } };
const ecrireCache = c => { try { localStorage.setItem(CACHE_COMMUNES, JSON.stringify(c)); } catch { /* stockage indisponible : sans importance */ } };
const avecDelai = (promesse, ms) => Promise.race([promesse, new Promise(ok => setTimeout(() => ok(null), ms))]);

export async function ecranCarte(vue, titre, ouvrirDossier = () => {}, rebrancher = () => {}) {
  vue.innerHTML = `${titre}<p class="muet">Chargement de la carte…</p>`;
  rebrancher();
  const leaflet = chargerLeaflet().catch(() => null);   // en même temps que la base
  const [{ data, error }, { data: g }] = await Promise.all([
    supabase.rpc("carte_cleaneurs"),
    supabase.rpc("cesu_gestion").then(r => r, () => ({ data: null })),
  ]);
  if (error) {
    vue.innerHTML = `${titre}<p class="erreur">${esc(/carte_cleaneurs/.test(error.message) ? "La base n'est pas encore à jour : appliquez outils/base-inscription-cleaners.sql." : error.message)}</p>`;
    return rebrancher();
  }
  // Salariés CESU (03/12/2026, Vincent) : sur la même carte, avec leur rayon de travail ; type « Salarié CESU ».
  // Rayon et téléphone (une fiche par salarié) complétés après l'affichage.
  const cesu = (g?.profils || []).map(p => ({ id: p.id, cesu: true, type: "cesu", prenom: p.prenom || "", nom: p.nom || "", code_postal: p.code_postal || "", ville: p.ville || "",
    zone_km: null, telephone: "", etat: ETAT_CESU[p.statut] || "brouillon", precision_position: "commune", alertes: [] }));
  // 08/12/2026 (Vincent) : le point du Cleaner = sa zone d'intervention (ville qu'il a saisie), pas l'adresse de son SIRET, souvent ancienne.
  const tous = [...(data || []).map(c => ({ ...c, etat: etatDe(c), ...(c.zone_lat != null && c.zone_lon != null
      ? { adr_lat: c.precision_position === "adresse" ? c.lat : null, adr_lon: c.precision_position === "adresse" ? c.lon : null, lat: c.zone_lat, lon: c.zone_lon, precision_position: "zone" } : {}) })), ...cesu];
  // Sans position enregistrée mais avec un code postal ou une ville : placé sur la commune (Base Adresse Nationale), d'abord depuis la mémoire du navigateur.
  const cache = lireCache(), cleCommune = c => `${c.code_postal || ""} ${c.ville || ""}`.trim().toLowerCase();
  const aPlacer = [];
  for (const c of tous) {
    if (c.lat != null && c.lon != null) continue;
    const k = cleCommune(c);
    if (!k) continue;
    if (cache[k]) { c.lat = cache[k][0]; c.lon = cache[k][1]; c.precision_position = "commune"; } else aPlacer.push(c);
  }
  const places = () => tous.filter(c => c.lat != null && c.lon != null);
  const resume = () => { const n = places().length, sans = tous.length - n;
    return `${tous.length} Cleaner${tous.length > 1 ? "s" : ""} · ${n} sur la carte${sans ? ` · ${sans} ${aPlacer.some(c => c.lat == null && !c._fini) ? "en cours de placement" : "sans adresse ni ville"}` : ""}. Cercle : zone d'intervention choisie par le Cleaner.`; };
  const compte = e => tous.filter(c => c.etat === e).length;
  const choisis = new Set(Object.keys(ETATS));
  vue.innerHTML = `${titre}
    <p class="muet" id="bo-carte-resume">${resume()}</p>
    <div class="bo-carte-filtres">${Object.entries(ETATS).map(([k, [nom, coul]]) => `<label><input type="checkbox" data-etat="${k}" checked>
      <span class="bo-pastille" style="background:${coul}"></span>${nom} (${compte(k)})</label>`).join("")}
      ${cesu.length ? `<label><input type="checkbox" data-cesu checked> <span class="bo-pastille" style="background:#fff;border:2px solid #3D7FE8"></span>Salariés CESU (${cesu.length})</label>` : ""}
      <label><input type="checkbox" data-zones checked> Afficher les zones</label></div>
    <div class="bo-pilotage-barre" data-barre-pilotage hidden>
      <div class="bo-pilotage-groupe" role="group" aria-label="Fond de carte"><button type="button" data-vue="satellite" aria-pressed="true">Satellite</button><button type="button" data-vue="sombre" aria-pressed="false">Sombre et relief</button><button type="button" data-relief aria-pressed="false">Relief 3D</button></div>
      <div class="bo-pilotage-groupe bo-pilotage-terr">${Object.entries(TERRITOIRES_VUES).map(([id, v]) => `<button type="button" data-terr="${id}">${esc(v.nom)}</button>`).join("")}</div>
    </div>
    <div class="bo-carte" id="bo-carte"></div>
    <div class="bo-carte-liste"><table class="tableau-simple"><tr><th>Cleaner</th><th>Type</th><th>Secteur (ville saisie)</th><th>Zone</th><th>Dossier</th><th>À vérifier</th></tr>
      ${tous.map(c => `<tr data-ligne="${c.id}"><td><b>${esc(c.prenom)} ${esc(c.nom)}</b>${c.raison_sociale ? `<br><small>${esc(c.raison_sociale)}</small>` : ""}</td>
        <td>${esc(TYPES[c.type] || c.type)}</td><td>${esc(`${c.code_postal || ""} ${c.ville || ""}`.trim() || "non renseigné")}${c.adresse ? `<br><small class="muet">SIRET : ${esc(c.adresse)}</small>` : ""}${c.precision_position === "aucune" ? " <small class=\"erreur\">(non placé)</small>" : ""}</td>
        <td data-zone-km="${c.id}">${c.zone_km ?? "—"} km</td><td><span class="bo-pastille" style="background:${ETATS[c.etat][1]}"></span> ${ETATS[c.etat][0]}</td>
        <td>${alertesDe(c).map(esc).join(", ")}</td></tr>`).join("")}</table></div>`;
  rebrancher();
  // Carte de pilotage (satellite IGN, sombre avec relief, globe) quand le navigateur affiche WebGL ; sinon la carte Leaflet d'avant.
  if (webglDisponible()) {
    const boite = vue.querySelector("#bo-carte"); boite.classList.add("bo-carte-pilotage");
    pilotage?.detruire?.(); pilotage = null;
    const pointsDe = () => {
      const zones = vue.querySelector("[data-zones]").checked, avecCesu = vue.querySelector("[data-cesu]")?.checked ?? true;
      return { zones, pts: places().filter(c => choisis.has(c.etat) && (avecCesu || !c.cesu)).map(c => ({ id: c.id, lat: c.lat, lon: c.lon, couleur: ETATS[c.etat][1],
        zoneKm: c.zone_km, zoneLat: c.zone_lat, zoneLon: c.zone_lon })) };
    };
    try {
      const { pts, zones } = pointsDe();
      pilotage = await cartePilotage(boite, { points: pts, avecZones: zones, popup: id => { const c = tous.find(x => x.id === id); return c ? popupDe(c) : ""; }, onOuvrir: ouvrirDossier });
    } catch { pilotage = null; }
    if (pilotage) {
      const barre = vue.querySelector("[data-barre-pilotage]"); barre.hidden = false;
      const redessiner = () => { const { pts, zones } = pointsDe(); pilotage.maj(pts, zones); };
      vue.querySelectorAll("[data-etat]").forEach(c => c.onchange = () => { c.checked ? choisis.add(c.dataset.etat) : choisis.delete(c.dataset.etat); redessiner(); });
      vue.querySelector("[data-zones]").onchange = redessiner;
      vue.querySelector("[data-cesu]")?.addEventListener("change", redessiner);
      barre.querySelectorAll("[data-vue]").forEach(b => b.onclick = () => { pilotage.vue(b.dataset.vue); barre.querySelectorAll("[data-vue]").forEach(x => x.setAttribute("aria-pressed", String(x === b))); });
      const rb = barre.querySelector("[data-relief]");
      rb.onclick = () => { const on = rb.getAttribute("aria-pressed") !== "true"; rb.setAttribute("aria-pressed", String(on)); pilotage.relief(on); };
      barre.querySelectorAll("[data-terr]").forEach(b => b.onclick = () => pilotage.voler(b.dataset.terr));
      vue.querySelectorAll("[data-ligne]").forEach(tr => tr.onclick = () => {
        const c = tous.find(x => x.id === tr.dataset.ligne);
        if (c?.lat != null) { pilotage.allerA(c.lon, c.lat, 12); setTimeout(() => pilotage.fiche(c.id, [c.lon, c.lat]), 900); boite.scrollIntoView({ behavior: "smooth", block: "center" }); }
        else ouvrirDossier(tr.dataset.ligne);
      });
      // Après l'affichage : fiches CESU et communes à placer, puis mise à jour des points
      const majResume = () => { const r = vue.querySelector("#bo-carte-resume"); if (r) r.textContent = resume(); };
      const suite = [];
      if (cesu.length) suite.push(Promise.all(cesu.map(c => avecDelai(supabase.rpc("cesu_fiche_salarie", { p_id: c.id }).then(r => r.data, () => null), 6000).then(f => {
        c.zone_km = f?.rayon_km ?? null; c.telephone = f?.telephone || "";
        const td = vue.querySelector(`[data-zone-km="${c.id}"]`); if (td) td.textContent = `${c.zone_km ?? "—"} km`; }))));
      if (aPlacer.length) suite.push(Promise.all(aPlacer.map(async c => {
        const a = await avecDelai(chercherAdresse(cleCommune(c), c.code_postal || "").catch(() => null), 4000);
        if (a?.lat != null) { c.lat = a.lat; c.lon = a.lon; c.precision_position = "commune"; cache[cleCommune(c)] = [a.lat, a.lon]; }
        c._fini = true; })).then(() => ecrireCache(cache)));
      if (suite.length) { await Promise.all(suite); if (vue.isConnected) { redessiner(); majResume(); } }
      return;
    }
    boite.classList.remove("bo-carte-pilotage");
  }
  const L = await leaflet;
  if (!vue.isConnected || !vue.querySelector("#bo-carte")) return;
  if (!L) { vue.querySelector("#bo-carte").innerHTML = `<p class="erreur" style="padding:16px">La carte n'a pas pu se charger.</p>`; return; }
  if (carte) { carte.remove(); carte = null; }
  carte = L.map("bo-carte", { scrollWheelZoom: true });
  const carteIci = carte;
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(carte);
  const couche = L.layerGroup().addTo(carte), marqueurs = new Map();
  let touchee = false;   // la personne a déplacé ou zoomé la carte : on ne recadre plus quand des Cleaners arrivent
  ["mousedown", "wheel", "touchstart"].forEach(ev => vue.querySelector("#bo-carte").addEventListener(ev, () => { touchee = true; }, { passive: true }));
  const dessiner = (cadrer = true) => {
    couche.clearLayers(); marqueurs.clear();
    const zones = vue.querySelector("[data-zones]").checked;
    const avecCesu = vue.querySelector("[data-cesu]")?.checked ?? true;
    const visibles = places().filter(c => choisis.has(c.etat) && (avecCesu || !c.cesu));
    for (const c of visibles) {
      const coul = ETATS[c.etat][1];
      if (zones && c.zone_km) L.circle([c.zone_lat ?? c.lat, c.zone_lon ?? c.lon], { radius: c.zone_km * 1000, color: coul, weight: 1, fillColor: coul, fillOpacity: .06 }).addTo(couche);
      const m = L.circleMarker([c.lat, c.lon], { radius: 9, color: c.cesu ? "#3D7FE8" : "#fff", weight: c.cesu ? 3 : 2, fillColor: coul, fillOpacity: 1, dashArray: c.precision_position === "commune" ? "3" : null })
        .bindPopup(() => popupDe(c))
        .addTo(couche);
      marqueurs.set(c.id, m);
    }
    if (!cadrer) return;
    const pts = visibles.map(c => [c.lat, c.lon]);
    if (pts.length) carte.fitBounds(L.latLngBounds(pts).pad(0.3), { maxZoom: 11 });
    else carte.setView([43.7, 6.4], 7);   // Provence-Alpes-Côte d'Azur et Corse par défaut
  };
  dessiner();
  carte.on("popupopen", e => e.popup.getElement()?.querySelector("[data-ouvrir]")?.addEventListener("click", ev => ouvrirDossier(ev.currentTarget.dataset.ouvrir)));
  vue.querySelectorAll("[data-etat]").forEach(c => c.onchange = () => { c.checked ? choisis.add(c.dataset.etat) : choisis.delete(c.dataset.etat); dessiner(); });
  vue.querySelector("[data-zones]").onchange = () => dessiner();
  vue.querySelector("[data-cesu]")?.addEventListener("change", () => dessiner());
  vue.querySelectorAll("[data-ligne]").forEach(tr => tr.onclick = () => {
    const m = marqueurs.get(tr.dataset.ligne);
    if (m) { touchee = true; carte.setView(m.getLatLng(), 12); m.openPopup(); document.getElementById("bo-carte").scrollIntoView({ behavior: "smooth", block: "center" }); }
    else ouvrirDossier(tr.dataset.ligne);
  });
  // Après l'affichage : fiches CESU (rayon, téléphone) et communes à placer, puis un seul nouveau dessin.
  const encore = () => carte === carteIci && vue.isConnected;
  const majResume = () => { const r = vue.querySelector("#bo-carte-resume"); if (r) r.textContent = resume(); };
  const suite = [];
  if (cesu.length) suite.push(Promise.all(cesu.map(c => avecDelai(supabase.rpc("cesu_fiche_salarie", { p_id: c.id }).then(r => r.data, () => null), 6000).then(f => {
    c.zone_km = f?.rayon_km ?? null; c.telephone = f?.telephone || "";
    const td = vue.querySelector(`[data-zone-km="${c.id}"]`); if (td) td.textContent = `${c.zone_km ?? "—"} km`;
  }))));
  if (aPlacer.length) suite.push(Promise.all(aPlacer.map(async c => {
    const a = await avecDelai(chercherAdresse(cleCommune(c), c.code_postal || "").catch(() => null), 4000);
    if (a?.lat != null) { c.lat = a.lat; c.lon = a.lon; c.precision_position = "commune"; cache[cleCommune(c)] = [a.lat, a.lon]; }
    c._fini = true;
  })).then(() => ecrireCache(cache)));
  if (suite.length) { await Promise.all(suite); if (encore()) { dessiner(!touchee); majResume(); } }
}
