// Back-office « Carte des Cleaners » (1er décembre 2026, demande de Vincent) : où les Cleaners sont domiciliés et la zone kilométrique
// dans laquelle ils interviennent. Position (08/12/2026, Vincent) : la ville d'intervention saisie par le Cleaner (centre de sa zone),
// l'adresse du SIRET seulement à défaut. Couleur selon l'état du dossier. Données : carte_cleaneurs (administration seulement,
// outils/base-inscription-cleaners.sql). Rien n'est modifié depuis cet écran ; « Ouvrir le dossier » mène à Dossiers Cleaneurs.
import { supabase } from "./donnees.js";
import { chargerLeaflet, chercherAdresse } from "./cartes.js";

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

export async function ecranCarte(vue, titre, ouvrirDossier = () => {}, rebrancher = () => {}) {
  vue.innerHTML = `${titre}<p class="muet">Chargement de la carte…</p>`;
  rebrancher();
  const { data, error } = await supabase.rpc("carte_cleaneurs");
  if (error) {
    vue.innerHTML = `${titre}<p class="erreur">${esc(/carte_cleaneurs/.test(error.message) ? "La base n'est pas encore à jour : appliquez outils/base-inscription-cleaners.sql." : error.message)}</p>`;
    return rebrancher();
  }
  // Salariés CESU (03/12/2026, Vincent) : sur la même carte, avec leur rayon de travail ; type « Salarié CESU ».
  const { data: g } = await supabase.rpc("cesu_gestion").then(r => r, () => ({ data: null }));
  const fiches = await Promise.all((g?.profils || []).map(p => supabase.rpc("cesu_fiche_salarie", { p_id: p.id }).then(r => r.data, () => null)));
  const cesu = (g?.profils || []).map((p, i) => ({ id: p.id, cesu: true, type: "cesu", prenom: p.prenom || "", nom: p.nom || "", code_postal: p.code_postal || "", ville: p.ville || "",
    zone_km: fiches[i]?.rayon_km ?? null, telephone: fiches[i]?.telephone || "", etat: ETAT_CESU[p.statut] || "brouillon", precision_position: "commune", alertes: [] }));
  // 08/12/2026 (Vincent) : le point du Cleaner = sa zone d'intervention (ville qu'il a saisie), pas l'adresse de son SIRET, souvent ancienne.
  const tous = [...(data || []).map(c => ({ ...c, etat: etatDe(c), ...(c.zone_lat != null && c.zone_lon != null
      ? { adr_lat: c.precision_position === "adresse" ? c.lat : null, adr_lon: c.precision_position === "adresse" ? c.lon : null, lat: c.zone_lat, lon: c.zone_lon, precision_position: "zone" } : {}) })), ...cesu];
  // Sans position enregistrée mais avec un code postal ou une ville : placé sur la commune (Base Adresse Nationale).
  await Promise.all(tous.filter(c => (c.lat == null || c.lon == null) && (c.code_postal || c.ville)).map(async c => {
    const a = await chercherAdresse(`${c.code_postal || ""} ${c.ville || ""}`.trim(), c.code_postal || "").catch(() => null);
    if (a?.lat != null) { c.lat = a.lat; c.lon = a.lon; c.precision_position = "commune"; }
  }));
  const places = tous.filter(c => c.lat != null && c.lon != null), sans = tous.filter(c => c.lat == null || c.lon == null);
  const compte = e => tous.filter(c => c.etat === e).length;
  const choisis = new Set(Object.keys(ETATS));
  vue.innerHTML = `${titre}
    <p class="muet">${tous.length} Cleaner${tous.length > 1 ? "s" : ""} · ${places.length} sur la carte${sans.length ? ` · ${sans.length} sans adresse ni ville` : ""}. Cercle : zone d'intervention choisie par le Cleaner.</p>
    <div class="bo-carte-filtres">${Object.entries(ETATS).map(([k, [nom, coul]]) => `<label><input type="checkbox" data-etat="${k}" checked>
      <span class="bo-pastille" style="background:${coul}"></span>${nom} (${compte(k)})</label>`).join("")}
      ${cesu.length ? `<label><input type="checkbox" data-cesu checked> <span class="bo-pastille" style="background:#fff;border:2px solid #3D7FE8"></span>Salariés CESU (${cesu.length})</label>` : ""}
      <label><input type="checkbox" data-zones checked> Afficher les zones</label></div>
    <div class="bo-carte" id="bo-carte"></div>
    <div class="bo-carte-liste"><table class="tableau-simple"><tr><th>Cleaner</th><th>Type</th><th>Secteur (ville saisie)</th><th>Zone</th><th>Dossier</th><th>À vérifier</th></tr>
      ${tous.map(c => `<tr data-ligne="${c.id}"><td><b>${esc(c.prenom)} ${esc(c.nom)}</b>${c.raison_sociale ? `<br><small>${esc(c.raison_sociale)}</small>` : ""}</td>
        <td>${esc(TYPES[c.type] || c.type)}</td><td>${esc(`${c.code_postal || ""} ${c.ville || ""}`.trim() || "non renseigné")}${c.adresse ? `<br><small class="muet">SIRET : ${esc(c.adresse)}</small>` : ""}${c.precision_position === "aucune" ? " <small class=\"erreur\">(non placé)</small>" : ""}</td>
        <td>${c.zone_km ?? "—"} km</td><td><span class="bo-pastille" style="background:${ETATS[c.etat][1]}"></span> ${ETATS[c.etat][0]}</td>
        <td>${alertesDe(c).map(esc).join(", ")}</td></tr>`).join("")}</table></div>`;
  rebrancher();
  let L;
  try { L = await chargerLeaflet(); } catch { vue.querySelector("#bo-carte").innerHTML = `<p class="erreur" style="padding:16px">La carte n'a pas pu se charger.</p>`; return; }
  if (carte) { carte.remove(); carte = null; }
  carte = L.map("bo-carte", { scrollWheelZoom: true });
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(carte);
  const couche = L.layerGroup().addTo(carte), marqueurs = new Map();
  const dessiner = () => {
    couche.clearLayers(); marqueurs.clear();
    const zones = vue.querySelector("[data-zones]").checked;
    const avecCesu = vue.querySelector("[data-cesu]")?.checked ?? true;
    const visibles = places.filter(c => choisis.has(c.etat) && (avecCesu || !c.cesu));
    for (const c of visibles) {
      const coul = ETATS[c.etat][1];
      if (zones && c.zone_km) L.circle([c.zone_lat ?? c.lat, c.zone_lon ?? c.lon], { radius: c.zone_km * 1000, color: coul, weight: 1, fillColor: coul, fillOpacity: .06 }).addTo(couche);
      const m = L.circleMarker([c.lat, c.lon], { radius: 9, color: c.cesu ? "#3D7FE8" : "#fff", weight: c.cesu ? 3 : 2, fillColor: coul, fillOpacity: 1, dashArray: c.precision_position === "commune" ? "3" : null })
        .bindPopup(`<div class="bo-popup"><b>${esc(c.prenom)} ${esc(c.nom)}</b>${c.raison_sociale ? `<br>${esc(c.raison_sociale)}` : ""}
          <p>${esc(TYPES[c.type] || c.type)} · ${ETATS[c.etat][0]}</p>
          <p><small>Intervient (ville saisie, centre de sa zone)</small><br>${esc(`${c.code_postal || ""} ${c.ville || ""}`.trim() || "commune non renseignée")} · ${c.zone_km ?? "—"} km${c.precision_position === "adresse" ? "<br><small>Aucune zone enregistrée : placé à l'adresse de l'entreprise</small>" : ""}</p>
          ${c.adresse ? `<p><small>Adresse du SIRET (pour information)</small><br>${esc(c.adresse)}</p>` : ""}
          ${c.telephone ? `<p><a href="tel:${esc(c.telephone)}">${esc(c.telephone)}</a></p>` : ""}
          ${c.siret ? `<p>SIRET ${esc(c.siret)}</p>` : ""}
          ${alertesDe(c).length ? `<p style="color:#D0485A">À vérifier : ${alertesDe(c).map(esc).join(", ")}</p>` : ""}
          <button type="button" class="bouton petit-bouton" data-ouvrir="${c.id}">Ouvrir le dossier</button></div>`)
        .addTo(couche);
      marqueurs.set(c.id, m);
    }
    const pts = visibles.map(c => [c.lat, c.lon]);
    if (pts.length) carte.fitBounds(L.latLngBounds(pts).pad(0.3), { maxZoom: 11 });
    else carte.setView([43.7, 6.4], 7);   // Provence-Alpes-Côte d'Azur et Corse par défaut
  };
  dessiner();
  carte.on("popupopen", e => e.popup.getElement()?.querySelector("[data-ouvrir]")?.addEventListener("click", ev => ouvrirDossier(ev.currentTarget.dataset.ouvrir)));
  vue.querySelectorAll("[data-etat]").forEach(c => c.onchange = () => { c.checked ? choisis.add(c.dataset.etat) : choisis.delete(c.dataset.etat); dessiner(); });
  vue.querySelector("[data-zones]").onchange = dessiner;
  vue.querySelector("[data-cesu]")?.addEventListener("change", dessiner);
  vue.querySelectorAll("[data-ligne]").forEach(tr => tr.onclick = () => {
    const m = marqueurs.get(tr.dataset.ligne);
    if (m) { carte.setView(m.getLatLng(), 12); m.openPopup(); document.getElementById("bo-carte").scrollIntoView({ behavior: "smooth", block: "center" }); }
    else ouvrirDossier(tr.dataset.ligne);
  });
}
