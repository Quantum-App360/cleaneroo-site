// Back-office « Carte des clients » (28/12/2026, Vincent : « côté client, une carte client, comme celle des Cleaners »).
// Où sont les clients, colorés par situation (mêmes situations que Comptes clients). Point = commune du client (code postal et ville
// de son compte), jamais son adresse exacte : la carte sert à voir où se trouve la demande. Comptes de test, salariés CESU et
// administrateurs exclus (comme dans les chiffres). Données : admin_liste_comptes + profils (administrateurs seulement, règles
// d'accès existantes). Rien n'est modifié depuis cet écran ; une ligne ou un point ouvre la fiche du client.
import { supabase } from "./donnees.js";
import { chargerLeaflet, chercherAdresse, webglDisponible } from "./cartes.js";
import { cartePilotage, ecarterPoints, TERRITOIRES_VUES } from "./carte-pilotage.js";
import { modeDemo } from "./demo.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/** Situations, dans l'ordre où elles priment (une seule par client). Couleurs reprises de Comptes clients. */
export const SITUATIONS = {
  fidele: ["Fidèle (3 demandes ou plus)", "#2BC4B4"], reserve: ["A déjà réservé", "#3D7FE8"], nouveau: ["Nouveau (moins de 30 jours)", "#7FB4F0"],
  sans: ["Jamais réservé", "#B9A6F0"], a_confirmer: ["E-mail à confirmer", "#F2C27B"] };
const ESPACES = { particulier: "Particulier", entreprise: "Professionnel", pro: "Conciergerie", conciergerie: "Conciergerie", hotellerie: "Hôtel ou camping" };

/** Situation d'un client (fonction pure, testée). */
export function situationClient(c, maintenant = Date.now()) {
  if (!c.email_confirme) return "a_confirmer";
  const n = Number(c.nb_demandes || 0);
  if (n >= 3) return "fidele";
  if (n > 0) return "reserve";
  if (c.cree_le && (maintenant - new Date(c.cree_le)) / 864e5 < 30) return "nouveau";
  return "sans";
}
/** Les vrais clients seulement (fonction pure, testée) : ni salarié CESU, ni compte de test, ni administrateur, ni Cleaner. */
export const clientsReels = comptes => (comptes || []).filter(c => c.role === "client" && !c.salarie_cesu && !c.compte_test);

const CACHE = "cleaneroo.bo.communes";   // même mémoire que la carte des Cleaners
const lireCache = () => { try { return JSON.parse(localStorage.getItem(CACHE) || "{}"); } catch { return {}; } };
const ecrireCache = c => { try { localStorage.setItem(CACHE, JSON.stringify(c)); } catch { /* sans importance */ } };
const avecDelai = (p, ms) => Promise.race([p, new Promise(ok => setTimeout(() => ok(null), ms))]);
const quand = d => d ? new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "—";

let carteLeaflet = null, pilotage = null;

export async function ecranCarteClients(vue, titre, ouvrirFiche = () => {}, rebrancher = () => {}) {
  vue.innerHTML = `${titre}<p class="muet">Chargement de la carte…</p>`;
  rebrancher();
  const leaflet = chargerLeaflet().catch(() => null);
  const { data, error } = await supabase.rpc("admin_liste_comptes");
  if (error) { vue.innerHTML = `${titre}<p class="erreur">${esc(error.message)}</p>`; return rebrancher(); }
  const comptes = clientsReels(data);
  const ids = comptes.map(c => c.id);
  const { data: prof } = ids.length && !modeDemo() ? await supabase.from("profils").select("id, code_postal, ville, espace").in("id", ids) : { data: [] };
  // Démo : communes fictives (aucune donnée réelle), deux clients dans la même commune pour voir les points écartés.
  const DEMO_COMMUNES = [["69003", "Lyon", 45.7597, 4.8422], ["06000", "Nice", 43.7031, 7.2661], ["69003", "Lyon", 45.7597, 4.8422], ["33000", "Bordeaux", 44.8378, -0.5792]];
  const parId = new Map(modeDemo() ? comptes.map((c, i) => { const d = DEMO_COMMUNES[i % DEMO_COMMUNES.length];
    return [c.id, { code_postal: d[0], ville: d[1], adresse_lat: d[2], adresse_lon: d[3], espace: ["particulier", "entreprise", "hotellerie"][i % 3] }]; })
    : (prof || []).map(p => [p.id, p]));
  const tous = comptes.map(c => { const p = parId.get(c.id) || {};
    return { ...c, code_postal: p.code_postal || "", ville: p.ville || "", espace: p.espace || "particulier", situation: situationClient(c),
      lat: modeDemo() ? p.adresse_lat : null, lon: modeDemo() ? p.adresse_lon : null }; });
  // Position = la commune (jamais l'adresse exacte), d'abord depuis la mémoire du navigateur, sinon la Base Adresse Nationale.
  const cache = lireCache(), cle = c => `${c.code_postal} ${c.ville}`.trim().toLowerCase();
  const aPlacer = [];
  for (const c of tous) { const k = cle(c); if (!k || c.lat != null) continue; if (cache[k]) { c.lat = cache[k][0]; c.lon = cache[k][1]; } else aPlacer.push(c); }
  const places = () => tous.filter(c => c.lat != null);
  const choisis = new Set(Object.keys(SITUATIONS));
  const compte = s => tous.filter(c => c.situation === s).length;
  const resume = () => { const n = places().length, sans = tous.length - n;
    return `${tous.length} client${tous.length > 1 ? "s" : ""} · ${n} sur la carte${sans ? ` · ${sans} ${aPlacer.some(c => !c._fini) ? "en cours de placement" : "sans code postal ni ville"}` : ""}. Point : la commune du client, pas son adresse.`; };
  const popup = c => `<div class="bo-popup"><b>${esc(`${c.prenom || ""} ${c.nom || ""}`.trim() || c.email)}</b><br><small>${esc(c.email)}</small>
    <p>${esc(ESPACES[c.espace] || c.espace)} · ${SITUATIONS[c.situation][0]}</p>
    <p>${esc(`${c.code_postal} ${c.ville}`.trim() || "commune non renseignée")}</p>
    <p>${Number(c.nb_demandes || 0)} demande${Number(c.nb_demandes || 0) > 1 ? "s" : ""} · inscrit le ${quand(c.cree_le)} · dernière visite ${quand(c.derniere_connexion)}</p>
    <button type="button" class="bouton petit-bouton" data-ouvrir="${c.id}">Ouvrir la fiche</button></div>`;
  vue.innerHTML = `${titre}
    <p class="muet" id="bo-carte-resume">${resume()}</p>
    <div class="bo-carte-filtres">${Object.entries(SITUATIONS).map(([k, [nom, coul]]) => `<label><input type="checkbox" data-situation="${k}" checked>
      <span class="bo-pastille" style="background:${coul}"></span>${nom} (${compte(k)})</label>`).join("")}</div>
    <div class="bo-pilotage-barre" data-barre-pilotage hidden>
      <div class="bo-pilotage-groupe bo-pilotage-terr">${Object.entries(TERRITOIRES_VUES).map(([id, v]) => `<button type="button" data-terr="${id}">${esc(v.nom)}</button>`).join("")}</div>
    </div>
    <div class="bo-carte" id="bo-carte"></div>
    <div class="bo-carte-liste"><table class="tableau-simple"><tr><th>Client</th><th>Espace</th><th>Commune</th><th>Demandes</th><th>Situation</th><th>Inscrit le</th></tr>
      ${tous.map(c => `<tr data-ligne="${c.id}"><td><b>${esc(`${c.prenom || ""} ${c.nom || ""}`.trim() || "—")}</b><br><small class="muet">${esc(c.email)}</small></td>
        <td>${esc(ESPACES[c.espace] || c.espace)}</td><td>${esc(`${c.code_postal} ${c.ville}`.trim() || "non renseignée")}</td><td>${Number(c.nb_demandes || 0)}</td>
        <td><span class="bo-pastille" style="background:${SITUATIONS[c.situation][1]}"></span> ${SITUATIONS[c.situation][0]}</td><td>${quand(c.cree_le)}</td></tr>`).join("")}</table></div>`;
  rebrancher();
  const ouvrir = id => { const c = comptes.find(x => x.id === id); if (c) ouvrirFiche(c); };
  const majResume = () => { const r = vue.querySelector("#bo-carte-resume"); if (r) r.textContent = resume(); };
  const placer = () => aPlacer.length ? Promise.all(aPlacer.map(async c => {
    const a = await avecDelai(chercherAdresse(cle(c), c.code_postal).catch(() => null), 4000);
    if (a?.lat != null) { c.lat = a.lat; c.lon = a.lon; cache[cle(c)] = [a.lat, a.lon]; }
    c._fini = true; })).then(() => ecrireCache(cache)) : Promise.resolve();
  const boite = vue.querySelector("#bo-carte");
  // Carte de pilotage (la même que pour les Cleaners) quand le navigateur sait l'afficher ; sinon la carte simple.
  if (webglDisponible()) {
    boite.classList.add("bo-carte-pilotage");
    pilotage?.detruire?.(); pilotage = null;
    const pts = () => ecarterPoints(places().filter(c => choisis.has(c.situation))).map(c => ({ id: c.id, lat: c.lat, lon: c.lon, couleur: SITUATIONS[c.situation][1] }));
    try { pilotage = await cartePilotage(boite, { points: pts(), avecZones: false, popup: id => { const c = tous.find(x => x.id === id); return c ? popup(c) : ""; }, onOuvrir: ouvrir }); } catch { pilotage = null; }
    if (pilotage) {
      const barre = vue.querySelector("[data-barre-pilotage]"); barre.hidden = false;
      const redessiner = () => pilotage.maj(pts(), false);
      vue.querySelectorAll("[data-situation]").forEach(c => c.onchange = () => { c.checked ? choisis.add(c.dataset.situation) : choisis.delete(c.dataset.situation); redessiner(); });
      barre.querySelectorAll("[data-terr]").forEach(b => b.onclick = () => pilotage.voler(b.dataset.terr));
      vue.querySelectorAll("[data-ligne]").forEach(tr => tr.onclick = () => { const c = tous.find(x => x.id === tr.dataset.ligne);
        if (c?.lat != null) { pilotage.allerA(c.lon, c.lat, 11); setTimeout(() => pilotage.fiche(c.id, [c.lon, c.lat]), 900); boite.scrollIntoView({ behavior: "smooth", block: "center" }); }
        else ouvrir(tr.dataset.ligne); });
      await placer(); if (vue.isConnected) { redessiner(); majResume(); }
      return;
    }
    boite.classList.remove("bo-carte-pilotage");
  }
  const L = await leaflet;
  if (!vue.isConnected || !vue.querySelector("#bo-carte")) return;
  if (!L) { boite.innerHTML = `<p class="erreur" style="padding:16px">La carte n'a pas pu se charger.</p>`; return; }
  carteLeaflet?.remove(); carteLeaflet = L.map("bo-carte", { scrollWheelZoom: true });
  const ici = carteLeaflet;
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(ici);
  const couche = L.layerGroup().addTo(ici), marqueurs = new Map();
  const dessiner = () => { couche.clearLayers(); marqueurs.clear();
    const vis = ecarterPoints(places().filter(c => choisis.has(c.situation)));
    for (const c of vis) marqueurs.set(c.id, L.circleMarker([c.lat, c.lon], { radius: 9, color: "#fff", weight: 2, fillColor: SITUATIONS[c.situation][1], fillOpacity: 1 }).bindPopup(() => popup(c)).addTo(couche));
    if (vis.length) ici.fitBounds(L.latLngBounds(vis.map(c => [c.lat, c.lon])).pad(0.3), { maxZoom: 10 }); else ici.setView([46.6, 2.4], 5); };
  dessiner();
  ici.on("popupopen", e => e.popup.getElement()?.querySelector("[data-ouvrir]")?.addEventListener("click", ev => ouvrir(ev.currentTarget.dataset.ouvrir)));
  vue.querySelectorAll("[data-situation]").forEach(c => c.onchange = () => { c.checked ? choisis.add(c.dataset.situation) : choisis.delete(c.dataset.situation); dessiner(); });
  vue.querySelectorAll("[data-ligne]").forEach(tr => tr.onclick = () => { const m = marqueurs.get(tr.dataset.ligne);
    if (m) { ici.setView(m.getLatLng(), 11); m.openPopup(); boite.scrollIntoView({ behavior: "smooth", block: "center" }); } else ouvrir(tr.dataset.ligne); });
  await placer(); if (carteLeaflet === ici && vue.isConnected) { dessiner(); majResume(); }
}
