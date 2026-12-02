// Hôtels et campings (3 décembre 2026, demande de Michael) : page publique avec photos, espace de travail en deux sous-onglets
// (Hôtel : plan des étages et chambres numérotées ; Camping : plan des allées et mobil-homes), écran de la réception, équipements
// de l'établissement, et tournée du Cleaner (scan du code de porte, photo contrôlée par l'IA, signalement à la voix traduit).
// Données : tables unites, unites_jour, equipements_etablissement, signalements_unite, objets_trouves (outils/base-hotellerie.sql) ;
// fonction hotellerie-ia (traduction des signalements, contrôle photo). Les prix viennent du catalogue (jamais calculés par l'IA).
// Même contenu dans l'appli (Hotellerie.kt).
import { supabase, reduirePhoto } from "./donnees.js";
import { REGLES, euros, cleaneursRotation } from "./regles.js";
import { ELEMENTS_TEXTILES } from "./catalogue.js";
import { icone } from "./icones.js";
import { tr, traduire, langue, LOCALE } from "./langue.js";
import { esc } from "./commun.js";

/* ------------------------------------------------------------------ Données de référence */
export const PHOTOS = {
  hotel: ["/assets/img/hotel-facade.webp", "Façade d'un hôtel moderne avec balcons et végétation"],
  camping: ["/assets/img/camping-piscine.webp", "Piscine d'un camping bordée d'arbres, avec transats et parasols"],
  chambre: ["/assets/img/hotel-chambre.webp", "Chambre d'hôtel avec lit en bois et coussins turquoise"],
  lit: ["/assets/img/hotel-lit.webp", "Lit fait avec du linge blanc"],
  hall: ["/assets/img/hotel-hall.webp", "Hall d'hôtel avec salons"],
  piscineHotel: ["/assets/img/hotel-piscine.webp", "Piscine d'hôtel entourée de palmiers"],
  sauna: ["/assets/img/hotel-sauna.webp", "Sauna en bois avec éclairage doux"],
  sport: ["/assets/img/hotel-sport.webp", "Salle de sport avec tapis de course"],
  allee: ["/assets/img/camping-allee.webp", "Allée de mobil-homes"],
};
/** Natures de logement : nom affiché, élément du catalogue (départ), élément pour une recouche. */
export const NATURES = {
  chambre: ["Chambre", "ch_depart", "ch_recouche"], suite: ["Suite ou appartement", "suite", "ch_recouche"],
  mobil_home: ["Mobil-home 1 à 2 chambres", "mh_2", "mh_2"], mobil_home_3: ["Mobil-home 3 chambres et plus", "mh_3", "mh_3"],
  chalet: ["Chalet ou bungalow", "chalet", "chalet"], lodge: ["Tente lodge ou safari", "lodge", "lodge"], commun: ["Espace commun", "salle_commune", "salle_commune"],
};
const elt = id => ELEMENTS_TEXTILES.find(e => e.id === id) || { prixC: 0, minutes: 30, nom: id };
/** Minutes de ménage d'un logement selon son état du jour (catalogue). */
export const minutesUnite = (nature, statut) => statut === "recouche" ? elt((NATURES[nature] || NATURES.chambre)[2]).minutes : elt((NATURES[nature] || NATURES.chambre)[1]).minutes;
/** États d'un logement : libellé, fond, texte. */
export const ETATS = {
  occupe: ["Occupé", "#E3ECEE", "#3E5A5E"], depart: ["Départ", "#FFFFFF", "#0B2F33"], libere: ["Libéré", "#FFF1E2", "#8A5A00"],
  recouche: ["Recouche", "#FFB35C", "#0B2F33"], en_cours: ["En cours", "#0596C4", "#FFFFFF"], a_controler: ["À contrôler", "#BDEBD3", "#0B4A33"],
  controle: ["Prêt", "#24735A", "#FFFFFF"], npd: ["Ne pas déranger", "#E3ECEE", "#566C6F"], hors_service: ["Hors service", "#D9603B", "#FFFFFF"],
};
const A_FAIRE = ["depart", "libere", "recouche", "en_cours"];
/** Équipements de l'établissement et ménages proposés (prix du catalogue ou « prix à définir »). */
export const EQUIPEMENTS = {
  hotel: [["cuisine", "Cuisine du restaurant"], ["salle", "Salon, bar, salle du petit-déjeuner"], ["piscine", "Piscine"], ["spa", "Spa, sauna, hammam"], ["sport", "Salle de sport"], ["seminaire", "Salle de séminaire"]],
  camping: [["sanitaires", "Blocs sanitaires"], ["piscine", "Piscine et pataugeoire"], ["spa", "Spa ou jacuzzi"], ["salle", "Accueil, salle commune, club enfants"], ["cuisine", "Snack ou restaurant"], ["sport", "Salle de sport"], ["laverie", "Laverie"]],
};
export function menagesEquipement(id, type) {
  const prix = e => `${euros(elt(e).prixC)} ${tr("le passage")}`;
  return {
    cuisine: [["Dégraissage de la cuisine", "Hottes, filtres, plans, sols. Fiche de traçabilité HACCP remplie.", "Chaque semaine", tr("Selon la surface"), "kitchen", null]],
    salle: [["Salon et salle commune", "Sols, tables, sanitaires attenants, poubelles.", "Chaque jour", prix("salle_commune"), "hospitality", "hall"]],
    piscine: [["Abords de piscine et douches", "Plages, margelles, pédiluve, douches.", "Chaque jour", prix("piscine"), "hospitality", type === "hotel" ? "piscineHotel" : "camping"],
      ["Entretien du bassin", "Ligne d'eau, fond, skimmers.", "Chaque semaine", tr("Selon le bassin"), "pool", null]],
    spa: [["Spa ou jacuzzi", "Nettoyage et désinfection du bassin.", "Chaque semaine", tr("Selon le bassin"), "pool", "sauna"],
      ["Sauna et hammam", "Bancs, parois, sols, désinfection.", "Chaque jour", tr("Prix à définir"), null, "sauna"]],
    sport: [["Salle de sport", "Appareils désinfectés, miroirs, tapis, vestiaires.", "Chaque jour", tr("Prix à définir"), null, "sport"]],
    sanitaires: [["Bloc sanitaire collectif", "Douches, WC, bacs à vaisselle, réassort papier.", "Plusieurs fois par jour", prix("sanitaires"), "hospitality", null]],
    laverie: [["Laverie", "Machines, filtres, sols, poubelles.", "Chaque jour", tr("Prix à définir"), null, null]],
    seminaire: [["Salle de séminaire", "Après chaque événement : salle, sols, tables.", "À la demande", tr("Au catalogue Événementiel"), "event", null]],
  }[id] || [];
}
const hm = m => `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, "0")}`;
const heureCourte = t => t ? String(t).slice(0, 5).replace(":", " h ") : "";
const jourIso = (d = new Date()) => d.toISOString().slice(0, 10);   // même jour que la base (current_date, UTC)

/* ------------------------------------------------------------------ Calculs (fonctions pures, testées) */
/** Fin estimée de la rotation du jour : minutes restantes réparties entre les Cleaners du jour, à partir de maintenant. */
export function finEstimee(etats, unitesParId, cleaneurs, maintenant = new Date()) {
  let reste = 0;
  for (const e of etats) {
    if (!A_FAIRE.includes(e.statut)) continue;
    const u = unitesParId[e.unite_id]; if (!u) continue;
    const m = minutesUnite(u.nature, e.statut);
    reste += e.statut === "en_cours" ? m / 2 : m;
  }
  const debut = maintenant.getHours() * 60 + maintenant.getMinutes();
  return { resteMin: Math.round(reste), finMin: Math.round(debut + reste / Math.max(1, cleaneurs)) };
}
/** Suggestions pour finir à temps (règles simples, jamais de prix). */
export function suggestions(etats, unitesParId, finMin, signalements = []) {
  const s = [];
  const premiere = etats.filter(e => e.arrivee).map(e => { const [h, m] = String(e.arrivee).split(":").map(Number); return { e, min: h * 60 + m }; }).sort((a, b) => a.min - b.min);
  for (const { e, min } of premiere) {
    if (A_FAIRE.includes(e.statut) && !e.priorite && min - finMin < 0) {
      const u = unitesParId[e.unite_id]; if (u) s.push({ type: "priorite", unite: e.unite_id, titre: `${u.code} · ${tr("en priorité")}`, detail: `${tr("Arrivée à")} ${heureCourte(e.arrivee)} · ${tr("à faire avant les autres")}` });
    }
  }
  if (premiere.length && finMin > premiere.find(x => true).min) s.push({ type: "renfort", titre: tr("Demander un renfort"), detail: `${tr("Fin estimée après la première arrivée :")} ${hm(finMin)}` });
  for (const g of signalements.filter(x => x.urgent && x.statut === "ouvert")) {
    const u = unitesParId[g.unite_id]; s.push({ type: "signalement", id: g.id, titre: `${u ? u.code + " · " : ""}${g.texte_fr || g.texte_original}`, detail: tr("Signalement urgent à traiter.") });
  }
  return s.slice(0, 5);
}
/** Codes d'une série : « 2 », 1, 16, chambre → 201…216 ; « A », 1, 10 → A01…A10. */
export function serieCodes(niveau, de, a) {
  const n = String(niveau || "").trim().toUpperCase(), out = [];
  for (let i = Math.max(1, de); i <= Math.min(a, de + 199); i++) out.push(/^\d+$/.test(n) ? `${n}${String(i).padStart(2, "0")}` : `${n}${String(i).padStart(2, "0")}`);
  return out;
}

/* ------------------------------------------------------------------ Page publique (visiteur) */
export function vitrineHotellerie() {
  const prixLigne = id => `<div class="ht-prix"><span>${tr(elt(id).nom)}</span><b>${euros(elt(id).prixC)}</b></div>`;
  return `<div class="ht-vitrine" id="ht-vitrine">
    <div class="ht-heros"><img data-ht-photo src="${PHOTOS.camping[0]}" alt="${tr(PHOTOS.camping[1])}">
      <div class="ht-heros-texte"><div class="ht-onglets" role="tablist" aria-label="${tr("Type d'établissement")}">
        <button type="button" role="tab" data-ht-type="camping" aria-selected="true">${tr("Camping")}</button><button type="button" role="tab" data-ht-type="hotel" aria-selected="false">${tr("Hôtel")}</button></div>
        <span class="ht-etiquette">${tr("Hôtels et campings")}</span>
        <h1>${tr("Chaque départ, prêt pour la prochaine arrivée.")}</h1>
        <p>${tr("Une nuit ou deux semaines, en semaine comme le week-end : un prix fixe par logement, et les Cleaners qu'il faut, chaque jour.")}</p>
        <div class="ht-boutons"><a class="bouton" href="#ht-calcul">${tr("Calculer ma rotation")}</a><a class="bouton secondaire" href="#/compte/creer">${tr("Créer mon espace Hôtel ou camping")}</a></div>
      </div></div>
    <div class="ht-grille-2">
      <div class="carte ht-sombre" id="ht-calcul"><span class="surtitre">${tr("Calculateur")}</span><h2>${tr("Votre rotation du jour en 10 secondes")}</h2>
        <div class="ht-puces" data-ht-elements>${["mh_2", "mh_3", "chalet", "lodge", "ch_depart", "ch_recouche"].map((id, i) => `<button type="button" data-ht-element="${id}" class="${i ? "" : "choisi"}">${tr(elt(id).nom)}</button>`).join("")}</div>
        <label class="ht-curseur"><span>${tr("Logements à préparer")} <b data-ht-n>20</b></span><input type="range" min="1" max="150" value="20" data-ht-nombre></label>
        <div class="ht-resultats"><div><small>${tr("Prix")}</small><b data-ht-prix>—</b></div><div><small>${tr("Travail")}</small><b data-ht-temps>—</b></div><div><small>${tr("Cleaners")}</small><b data-ht-cleaners>—</b></div></div>
        <p class="petit">${tr("Pour finir en 6 heures, de 10 h à 16 h.")} ${tr("Minimum de commande :")} ${euros(REGLES.MINIMUM_COMMANDE_HEBERGEMENT_C)}.</p></div>
      <div class="carte"><h2>${tr("Un prix fixe par logement")}</h2><p class="petit">${tr("Pas de devis, pas d'embauche saisonnière.")}</p>
        <p class="surtitre">${tr("Camping")}</p>${["mh_2", "mh_3", "chalet", "lodge"].map(prixLigne).join("")}
        <p class="surtitre">${tr("Hôtel")}</p>${["ch_depart", "ch_recouche", "suite"].map(prixLigne).join("")}
        <p class="surtitre">${tr("Espaces communs")}</p>${["sanitaires", "salle_commune", "piscine"].map(prixLigne).join("")}</div>
    </div>
    <h2 class="titre-section">${icone("instantane", { tuile: true })}${tr("Des outils pensés pour la réception")}</h2>
    <div class="ht-grille-3">
      ${[["chambre", "Plan des étages et des allées", "Chaque chambre et chaque mobil-home avec son état : départ, recouche, en cours, à contrôler, prêt."],
         ["lit", "Photo contrôlée par l'IA", "Le Cleaner prend la photo du logement terminé : lit fait, salle de bain, serviettes vérifiés."],
         ["hall", "« Chambre prête » à la réception", "La réception est prévenue dès qu'un logement est prêt, sur l'écran de l'accueil."]]
        .map(([ph, t, d]) => `<div class="carte ht-photo-carte"><img src="${PHOTOS[ph][0]}" alt="${tr(PHOTOS[ph][1])}" loading="lazy"><b>${tr(t)}</b><p class="petit">${tr(d)}</p></div>`).join("")}
    </div>
    <div class="ht-grille-4">
      ${[["cleaneurs", "Renforts", "Plus de Cleaners les jours de grands départs."], ["garantie", "Dans les règles", "Un même Cleaner au plus 4 jours sur 7 chez vous."],
         ["calendrier", "Agenda iCal", "Vos réservations créent les rotations."], ["document", "Une facture", "Au nom de votre établissement."]]
        .map(([ic, t, d]) => `<div class="carte">${icone(ic, { tuile: true })}<b>${tr(t)}</b><p class="petit">${tr(d)}</p></div>`).join("")}
    </div>
  </div>`;
}
export function brancherVitrineHotellerie(racine) {
  const v = racine.querySelector("#ht-vitrine"); if (!v) return;
  v.querySelectorAll("[data-ht-type]").forEach(b => b.onclick = () => {
    const t = b.dataset.htType, img = v.querySelector("[data-ht-photo]");
    img.src = PHOTOS[t][0]; img.alt = tr(PHOTOS[t][1]);
    v.querySelectorAll("[data-ht-type]").forEach(x => x.setAttribute("aria-selected", String(x === b)));
  });
  let id = "mh_2";
  const maj = () => {
    const n = Number(v.querySelector("[data-ht-nombre]").value) || 1, e = elt(id), minutes = e.minutes * n;
    v.querySelector("[data-ht-n]").textContent = n;
    v.querySelector("[data-ht-prix]").textContent = euros(Math.max(REGLES.MINIMUM_COMMANDE_HEBERGEMENT_C, e.prixC * n));
    v.querySelector("[data-ht-temps]").textContent = hm(minutes);
    v.querySelector("[data-ht-cleaners]").textContent = cleaneursRotation(minutes);
  };
  v.querySelectorAll("[data-ht-element]").forEach(b => b.onclick = () => { id = b.dataset.htElement; v.querySelectorAll("[data-ht-element]").forEach(x => x.classList.toggle("choisi", x === b)); maj(); });
  v.querySelector("[data-ht-nombre]").oninput = maj;
  maj();
}

/* ------------------------------------------------------------------ Espace de travail (établissement connecté) */
const CLE_TYPE = "cleaneroo-hotellerie-type", CLE_VUE = "cleaneroo-hotellerie-vue";
const lire = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const garder = (k, v) => { try { localStorage.setItem(k, v); } catch { /* rien */ } };

export function hubHotellerie(p) {
  return `<div id="hotellerie-hub" class="ht-hub"><div class="ht-bandeau"><img data-ht-bandeau src="${PHOTOS.hotel[0]}" alt="">
    <div class="ht-bandeau-texte"><div><span class="ht-etiquette">${tr("Espace Hôtels et campings")}</span><b>${esc(p.societe || tr("Votre établissement"))}</b><small data-ht-resume></small></div>
    <div class="ht-onglets" role="tablist" aria-label="${tr("Type d'établissement")}"><button type="button" role="tab" data-ht-type="hotel">${tr("Hôtel")}</button><button type="button" role="tab" data-ht-type="camping">${tr("Camping")}</button></div></div></div>
    <nav class="ht-vues" aria-label="${tr("Vues")}">${[["jour", "Aujourd'hui"], ["plan", "Plan"], ["semaine", "Semaine"], ["signalements", "Signalements et objets"], ["equipements", "Équipements"], ["logements", "Mes logements"]]
      .map(([id, n]) => `<button type="button" data-ht-vue="${id}">${tr(n)}</button>`).join("")}<button type="button" class="ht-ecran" data-ht-ecran>${icone("agrandir")} ${tr("Écran de la réception")}</button></nav>
    <div data-ht-contenu><p class="petit">${tr("Chargement…")}</p></div></div>`;
}

export async function brancherHubHotellerie(vue, p) {
  const hub = vue.querySelector("#hotellerie-hub"); if (!hub) return;
  const moi = p.id;
  const D = { unites: [], etats: [], equip: null, signalements: [], objets: [], cleaneurs: 1, filtre: "tous", niveau: null, unite: null };
  let type = lire(CLE_TYPE, "hotel"), vueCourante = lire(CLE_VUE, "jour");
  const parId = () => Object.fromEntries(D.unites.map(u => [u.id, u]));
  const etatDe = id => D.etats.find(e => e.unite_id === id) || { unite_id: id, statut: "occupe" };

  async function charger() {
    const j = jourIso();
    const [u, e, q, s, o, d] = await Promise.all([
      supabase.from("unites").select("*").eq("client_id", moi).eq("actif", true).order("code"),
      supabase.from("unites_jour").select("*").eq("client_id", moi).eq("jour", j),
      supabase.from("equipements_etablissement").select("*").eq("client_id", moi).maybeSingle(),
      supabase.from("signalements_unite").select("*").eq("client_id", moi).order("cree_le", { ascending: false }).limit(50),
      supabase.from("objets_trouves").select("*").eq("client_id", moi).order("cree_le", { ascending: false }).limit(50),
      supabase.from("demandes").select("cleaneur_id, equipiers, creneau, statut").eq("client_id", moi).gte("creneau", j + "T00:00:00Z").lte("creneau", j + "T23:59:59Z"),
    ]).catch(() => [{}, {}, {}, {}, {}, {}]);
    D.unites = u?.data || []; D.etats = e?.data || []; D.equip = q?.data || null; D.signalements = s?.data || []; D.objets = o?.data || [];
    const ids = new Set(); (d?.data || []).filter(x => x.statut !== "ANNULEE").forEach(x => { if (x.cleaneur_id) ids.add(x.cleaneur_id); (x.equipiers || []).forEach(y => ids.add(y)); });
    D.cleaneurs = Math.max(1, ids.size);
    if (D.equip?.type_etablissement && !localStorage.getItem?.(CLE_TYPE)) type = D.equip.type_etablissement === "camping" ? "camping" : "hotel";
  }
  const estHotel = u => ["chambre", "suite"].includes(u.nature);
  const mesUnites = () => D.unites.filter(u => (type === "hotel" ? estHotel(u) : !estHotel(u)));

  async function majEtat(uniteId, champs) {
    const ex = D.etats.find(e => e.unite_id === uniteId);
    const ligne = { client_id: moi, unite_id: uniteId, jour: jourIso(), ...(ex ? { statut: ex.statut } : { statut: "occupe" }), ...champs, maj_le: new Date().toISOString() };
    const { data } = await supabase.from("unites_jour").upsert(ligne, { onConflict: "unite_id,jour" }).select().maybeSingle();
    if (data) { D.etats = D.etats.filter(e => e.unite_id !== uniteId).concat(data); }
    rendre();
  }

  function entete() {
    hub.querySelector("[data-ht-bandeau]").src = PHOTOS[type][0];
    hub.querySelectorAll("[data-ht-type]").forEach(b => b.setAttribute("aria-selected", String(b.dataset.htType === type)));
    hub.querySelectorAll("[data-ht-vue]").forEach(b => b.classList.toggle("choisi", b.dataset.htVue === vueCourante));
    const us = mesUnites(), pret = us.filter(u => etatDe(u.id).statut === "controle").length, af = us.filter(u => A_FAIRE.includes(etatDe(u.id).statut)).length;
    hub.querySelector("[data-ht-resume]").textContent = us.length ? `${us.length} ${tr(type === "hotel" ? "chambres" : "logements")} · ${af} ${tr("à faire")} · ${pret} ${tr("prêts")}` : "";
  }

  const pastille = s => { const [l, bg, c] = ETATS[s] || ETATS.occupe; return `<span class="ht-pastille" style="background:${bg};color:${c}">${tr(l)}</span>`; };

  function vueJour() {
    const us = mesUnites(), P = parId(), etats = us.map(u => etatDe(u.id));
    if (!us.length) return aucunLogement();
    const { finMin, resteMin } = finEstimee(etats, P, D.cleaneurs);
    const pret = etats.filter(e => e.statut === "controle").length, ctrl = etats.filter(e => e.statut === "a_controler"), af = etats.filter(e => A_FAIRE.includes(e.statut)).length;
    const pct = Math.round(pret / Math.max(1, pret + af + ctrl.length) * 100);
    const arrivees = etats.filter(e => e.arrivee).sort((a, b) => String(a.arrivee).localeCompare(String(b.arrivee))).slice(0, 8);
    const sug = suggestions(etats, P, finMin, D.signalements);
    const journal = [...D.etats.filter(e => P[e.unite_id]).map(e => ({ le: e.maj_le, t: `${P[e.unite_id].code} · ${tr((ETATS[e.statut] || ETATS.occupe)[0])}` })),
      ...D.signalements.slice(0, 10).map(g => ({ le: g.cree_le, t: `${P[g.unite_id]?.code || ""} · ${g.texte_fr || g.texte_original}` }))]
      .sort((a, b) => String(b.le).localeCompare(String(a.le))).slice(0, 8);
    return `<div class="ht-indicateurs">
        <div class="carte ht-fin"><div class="ht-anneau" style="--p:${pct}"><b>${pct} %</b><small>${tr("prêts")}</small></div>
          <div><small>${tr("Fin estimée de la rotation")}</small><b>${resteMin ? hm(finMin) : tr("Terminé")}</b><small>${D.cleaneurs} ${tr(D.cleaneurs > 1 ? "Cleaners aujourd'hui" : "Cleaner aujourd'hui")}</small></div></div>
        <div class="carte"><small>${tr("À faire")}</small><b>${af}</b></div><div class="carte"><small>${tr("À contrôler")}</small><b>${ctrl.length}</b></div>
        <div class="carte"><small>${tr("Arrivées")}</small><b>${etats.filter(e => e.arrivee).length}</b></div></div>
      <div class="ht-grille-2">
        <div class="carte"><h3>${tr("Prochaines arrivées")}</h3>${arrivees.length ? arrivees.map(e => `<div class="ht-ligne"><b>${heureCourte(e.arrivee)}</b><span>${esc(P[e.unite_id]?.code || "")}</span>${pastille(e.statut)}</div>`).join("")
          : `<p class="petit">${tr("Indiquez l'heure d'arrivée dans la fiche d'un logement.")}</p>`}</div>
        <div class="carte"><h3>${tr("Suggestions pour finir à temps")}</h3>${sug.length ? sug.map((s, i) => `<div class="ht-ligne"><div><b>${esc(s.titre)}</b><small>${esc(s.detail)}</small></div><button type="button" class="bouton secondaire petit" data-ht-sug="${i}">${tr(s.type === "renfort" ? "Réserver" : s.type === "signalement" ? "Voir" : "Appliquer")}</button></div>`).join("")
          : `<p class="petit">${tr("Rien à signaler : la rotation suit son cours.")}</p>`}</div></div>
      ${ctrl.length ? `<div class="carte"><h3>${tr("À contrôler par la réception")}</h3>${ctrl.map(e => `<div class="ht-ligne"><b>${esc(P[e.unite_id].code)}</b><span>${e.ia_statut === "ok" ? tr("Photo validée par l'IA") : e.ia_statut === "ecart" ? tr("L'IA signale un écart") : ""}</span>
          <button type="button" class="bouton petit" data-ht-ctrl="${e.unite_id}" data-ok="1">${tr("Valider")}</button><button type="button" class="bouton secondaire petit" data-ht-ctrl="${e.unite_id}" data-ok="0">${tr("À refaire")}</button></div>`).join("")}</div>` : ""}
      <div class="carte"><h3>${tr("En direct")}</h3>${journal.length ? journal.map(j => `<div class="ht-ligne"><b>${new Date(j.le).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" })}</b><span>${esc(j.t)}</span></div>`).join("") : `<p class="petit">${tr("Les changements du jour apparaîtront ici.")}</p>`}</div>`;
  }

  function vuePlan() {
    const us = mesUnites(); if (!us.length) return aucunLogement();
    const niveaux = [...new Set(us.map(u => u.niveau || "—"))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    if (!niveaux.includes(D.niveau)) D.niveau = niveaux[0];
    const visibles = type === "hotel" ? us.filter(u => (u.niveau || "—") === D.niveau) : us;
    const filtre = u => D.filtre === "tous" || etatDe(u.id).statut === D.filtre || (D.filtre === "a_faire" && A_FAIRE.includes(etatDe(u.id).statut));
    const tuile = u => { const e = etatDe(u.id), [l, bg, c] = ETATS[e.statut] || ETATS.occupe;
      return `<button type="button" class="ht-tuile${e.priorite ? " ht-prio" : ""}${D.unite === u.id ? " choisi" : ""}" data-ht-unite="${u.id}" style="background:${bg};color:${c};opacity:${filtre(u) ? 1 : .25}" aria-label="${esc(u.code)} : ${tr(l)}">
        <b>${esc(u.code)}</b><small>${tr(l)}</small>${e.arrivee ? `<small>${tr("Arrivée")} ${heureCourte(e.arrivee)}</small>` : ""}</button>`; };
    const plan = type === "hotel"
      ? `<div class="ht-etage"><div class="ht-rangee">${visibles.filter((u, i) => i % 2 === 0).map(tuile).join("")}</div><div class="ht-couloir">${tr("Couloir")} · ${tr("Étage")} ${esc(D.niveau)}</div><div class="ht-rangee">${visibles.filter((u, i) => i % 2 === 1).map(tuile).join("")}</div></div>`
      : niveaux.map(n => `<div class="ht-allee"><small>${tr("Allée")} ${esc(n)}</small><div class="ht-rangee">${us.filter(u => (u.niveau || "—") === n).map(tuile).join("")}</div></div>`).join("");
    const u = D.unites.find(x => x.id === D.unite);
    return `${type === "hotel" ? `<div class="ht-puces">${niveaux.map(n => `<button type="button" data-ht-niveau="${esc(n)}" class="${n === D.niveau ? "choisi" : ""}">${tr("Étage")} ${esc(n)}</button>`).join("")}</div>` : ""}
      <div class="ht-puces">${[["tous", "Tous"], ["a_faire", "À faire"], ["en_cours", "En cours"], ["a_controler", "À contrôler"], ["hors_service", "Hors service"]].map(([id, n]) => `<button type="button" data-ht-filtre="${id}" class="${id === D.filtre ? "choisi" : ""}">${tr(n)}</button>`).join("")}</div>
      <div class="ht-grille-plan"><div class="carte ht-plan">${plan}</div>${u ? ficheUnite(u) : `<div class="carte"><p class="petit">${tr("Touchez un logement pour ouvrir sa fiche.")}</p></div>`}</div>`;
  }

  function ficheUnite(u) {
    const e = etatDe(u.id), boutons = [["depart", "Départ"], ["libere", "Libéré"], ["recouche", "Recouche"], ["occupe", "Occupé"], ["npd", "Ne pas déranger"], ["hors_service", "Hors service"]];
    return `<div class="carte ht-fiche"><img src="${PHOTOS[estHotel(u) ? "chambre" : "lit"][0]}" alt="" data-ht-photo-unite>
      <div class="ht-ligne"><b class="ht-code">${esc(u.code)}</b>${pastille(e.statut)}</div>
      <p class="petit">${tr((NATURES[u.nature] || NATURES.chambre)[0])}${u.lits ? " · " + esc(u.lits) : ""} · ${euros(elt((NATURES[u.nature] || NATURES.chambre)[e.statut === "recouche" ? 2 : 1]).prixC)}</p>
      ${u.preferences ? `<p class="petit"><b>${tr("Préférences")} :</b> ${esc(u.preferences)}</p>` : ""}
      ${e.ia_statut ? `<p class="petit"><b>${tr("Contrôle photo")} :</b> ${esc((e.ia_resume || {})["resume_" + (langue || "fr")] || (e.ia_resume || {}).resume_fr || "")}</p>` : ""}
      <p class="surtitre">${tr("État du jour")}</p><div class="ht-puces">${boutons.map(([s, n]) => `<button type="button" data-ht-statut="${s}" class="${e.statut === s ? "choisi" : ""}">${tr(n)}</button>`).join("")}</div>
      <div class="ht-heures"><label class="champ"><span>${tr("Arrivée")}</span><input type="time" value="${e.arrivee ? String(e.arrivee).slice(0, 5) : ""}" data-ht-arrivee></label>
        <label class="champ"><span>${tr("Départ")}</span><input type="time" value="${e.depart ? String(e.depart).slice(0, 5) : ""}" data-ht-depart></label></div>
      <div class="ht-puces"><button type="button" data-ht-prio class="${e.priorite ? "choisi" : ""}">${tr("Priorité")}</button>
        ${e.statut === "recouche" || e.sans_recouche ? `<button type="button" data-ht-sans-recouche class="${e.sans_recouche ? "choisi" : ""}">${tr("Recouche écologique (sautée)")}</button>` : ""}</div>
      <label class="champ"><span>${tr("Préférences du client")}</span><input maxlength="300" value="${esc(u.preferences || "")}" data-ht-preferences placeholder="${tr("Oreillers fermes, lit bébé…")}"></label></div>`;
  }

  function vueSemaine() {
    const us = mesUnites(); if (!us.length) return aucunLogement();
    // Prévision à partir des calendriers des biens (déjà lus par l'espace) : ici, la capacité de l'établissement par jour.
    const jours = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; });
    const parNature = us.reduce((m, u) => { m[u.nature] = (m[u.nature] || 0) + 1; return m; }, {});
    const minutesTout = Object.entries(parNature).reduce((s, [n, k]) => s + minutesUnite(n, "depart") * k, 0);
    return `<div class="carte"><h3>${tr("Capacité de l'établissement")}</h3><p class="petit">${tr("Si tous les logements partent le même jour :")} <b>${hm(minutesTout)}</b> ${tr("de travail")}, <b>${cleaneursRotation(minutesTout)}</b> ${tr("Cleaners pour finir entre 10 h et 16 h.")}</p>
      <div class="ht-semaine">${jours.map(d => `<div><small>${d.toLocaleDateString(LOCALE, { weekday: "short", day: "numeric" })}</small><b>${d.getTime() === jours[0].getTime() ? D.etats.filter(e => A_FAIRE.includes(e.statut)).length : "—"}</b></div>`).join("")}</div>
      <p class="petit">${tr("Les départs des jours suivants viennent de vos calendriers iCal (onglet Rotation).")}</p></div>`;
  }

  function vueSignalements() {
    const P = parId(), cat = { plomberie: "Plomberie", electricite: "Électricité", climatisation: "Climatisation", casse: "Casse", nuisibles: "Nuisibles", linge: "Linge", autre: "Autre" };
    return `<div class="ht-grille-2"><div class="carte"><h3>${tr("Signalements")}</h3>${D.signalements.length ? D.signalements.map(g => `<div class="ht-ligne${g.statut === "traite" ? " ht-fait" : ""}"><div><b>${esc(P[g.unite_id]?.code || "")} · ${tr(cat[g.categorie] || "Autre")}${g.urgent ? ` · <span class="ht-urgent">${tr("Urgent")}</span>` : ""}</b>
        <small>${esc(g.texte_fr || g.texte_original)}</small>${g.texte_fr && g.langue !== "fr" ? `<small class="muet">« ${esc(g.texte_original)} »</small>` : ""}</div>
        ${g.statut === "ouvert" ? `<button type="button" class="bouton secondaire petit" data-ht-traite="${g.id}">${tr("Traité")}</button>` : `<small>${tr("Traité")}</small>`}</div>`).join("") : `<p class="petit">${tr("Aucun signalement.")}</p>`}</div>
      <div class="carte"><h3>${tr("Objets trouvés")}</h3>
        <form class="ht-form" data-ht-objet><select name="unite" aria-label="${tr("Logement")}"><option value="">${tr("Logement")}</option>${D.unites.map(u => `<option value="${u.id}">${esc(u.code)}</option>`).join("")}</select>
          <input name="description" required minlength="2" maxlength="300" placeholder="${tr("Description (ex. doudou lapin gris)")}" aria-label="${tr("Description")}"><button class="bouton petit">${tr("Ajouter")}</button></form>
        ${D.objets.length ? D.objets.map(o => `<div class="ht-ligne"><div><b>${esc(P[o.unite_id]?.code || "—")}</b><small>${esc(o.description)} · ${new Date(o.cree_le).toLocaleDateString(LOCALE)}</small></div>
          <select data-ht-objet-statut="${o.id}" aria-label="${tr("Statut")}">${[["garde", "Gardé à l'accueil"], ["rendu", "Rendu"], ["jete", "Jeté"]].map(([v, n]) => `<option value="${v}" ${o.statut === v ? "selected" : ""}>${tr(n)}</option>`).join("")}</select></div>`).join("") : `<p class="petit">${tr("Aucun objet trouvé.")}</p>`}</div></div>`;
  }

  function vueEquipements() {
    const coches = D.equip?.liste || [];
    const liste = EQUIPEMENTS[type];
    const services = liste.filter(([id]) => coches.includes(id)).flatMap(([id, nom]) => menagesEquipement(id, type).map(m => ({ nom: tr(nom), m })));
    return `<div class="ht-grille-2"><div class="carte"><h3>${tr("Votre établissement possède…")}</h3><p class="petit">${tr("Touchez pour cocher : Cleaneroo propose le bon ménage.")}</p>
      ${liste.map(([id, nom]) => `<label class="case"><input type="checkbox" data-ht-equip="${id}" ${coches.includes(id) ? "checked" : ""}><span>${tr(nom)}</span></label>`).join("")}</div>
      <div>${services.length ? services.map(({ nom, m: [t, d, r, prix, rub, ph] }) => `<div class="carte ht-service">${ph ? `<img src="${PHOTOS[ph][0]}" alt="${tr(PHOTOS[ph][1])}" loading="lazy">` : ""}
        <small class="surtitre">${nom}</small><b>${tr(t)}</b><p class="petit">${tr(d)}</p><div class="ht-ligne"><span>${tr(r)}</span><b>${prix}</b></div>
        ${rub ? `<a class="bouton secondaire petit" href="#/reserver/${rub}">${tr("Réserver")}</a>` : `<span class="tampon">${tr("Nouveau : bientôt réservable")}</span>`}</div>`).join("")
        : `<div class="carte"><p class="petit">${tr("Cochez vos équipements pour voir les ménages proposés.")}</p></div>`}</div></div>`;
  }

  function vueLogements() {
    const us = mesUnites();
    const natures = type === "hotel" ? ["chambre", "suite"] : ["mobil_home", "mobil_home_3", "chalet", "lodge"];
    return `<div class="carte" id="ht-logements"><h3>${tr(type === "hotel" ? "Ajouter un étage de chambres" : "Ajouter une allée de logements")}</h3>
      <form class="ht-form" data-ht-serie><label class="champ"><span>${tr(type === "hotel" ? "Étage" : "Allée")}</span><input name="niveau" required maxlength="3" placeholder="${type === "hotel" ? "2" : "A"}"></label>
        <label class="champ"><span>${tr("Du numéro")}</span><input name="de" type="number" min="1" max="199" value="1" required></label>
        <label class="champ"><span>${tr("Au numéro")}</span><input name="a" type="number" min="1" max="199" value="${type === "hotel" ? 16 : 10}" required></label>
        <label class="champ"><span>${tr("Type")}</span><select name="nature">${natures.map(n => `<option value="${n}">${tr(NATURES[n][0])}</option>`).join("")}</select></label>
        <button class="bouton">${tr("Créer les logements")}</button></form>
      <p class="petit" data-ht-apercu></p>
      <h3>${us.length} ${tr(type === "hotel" ? "chambres" : "logements")}</h3>
      <div class="ht-liste-unites">${us.map(u => `<span class="tampon">${esc(u.code)} <button type="button" class="lien-bouton" data-ht-retirer="${u.id}" aria-label="${tr("Retirer")} ${esc(u.code)}">×</button></span>`).join("")}</div>
      <p class="petit">${tr("Imprimez le code de chaque porte : le Cleaner le scanne pour ouvrir la fiche du logement.")} <button type="button" class="lien-bouton" data-ht-codes>${tr("Imprimer les codes")}</button></p></div>`;
  }

  function aucunLogement() {
    return `<div class="carte"><b>${tr(type === "hotel" ? "Aucune chambre enregistrée" : "Aucun logement enregistré")}</b><p class="petit">${tr("Créez vos logements en une fois (un étage ou une allée), puis suivez chaque rotation logement par logement.")}</p>
      <button type="button" class="bouton" data-ht-vue="logements">${tr("Créer mes logements")}</button></div>`;
  }

  function rendre() {
    entete();
    const zone = hub.querySelector("[data-ht-contenu]");
    zone.innerHTML = { jour: vueJour, plan: vuePlan, semaine: vueSemaine, signalements: vueSignalements, equipements: vueEquipements, logements: vueLogements }[vueCourante]?.() || vueJour();
    traduire(zone);
    brancher(zone);
  }

  function brancher(zone) {
    zone.querySelectorAll("[data-ht-vue]").forEach(b => b.onclick = () => { vueCourante = b.dataset.htVue; garder(CLE_VUE, vueCourante); rendre(); });
    zone.querySelectorAll("[data-ht-niveau]").forEach(b => b.onclick = () => { D.niveau = b.dataset.htNiveau; rendre(); });
    zone.querySelectorAll("[data-ht-filtre]").forEach(b => b.onclick = () => { D.filtre = b.dataset.htFiltre; rendre(); });
    zone.querySelectorAll("[data-ht-unite]").forEach(b => b.onclick = () => { D.unite = b.dataset.htUnite; rendre(); });
    zone.querySelectorAll("[data-ht-statut]").forEach(b => b.onclick = () => majEtat(D.unite, { statut: b.dataset.htStatut, ...(b.dataset.htStatut === "recouche" ? {} : { sans_recouche: false }) }));
    zone.querySelector("[data-ht-arrivee]")?.addEventListener("change", ev => majEtat(D.unite, { arrivee: ev.target.value || null }));
    zone.querySelector("[data-ht-depart]")?.addEventListener("change", ev => majEtat(D.unite, { depart: ev.target.value || null }));
    zone.querySelector("[data-ht-prio]")?.addEventListener("click", () => majEtat(D.unite, { priorite: !etatDe(D.unite).priorite }));
    zone.querySelector("[data-ht-sans-recouche]")?.addEventListener("click", () => { const s = !etatDe(D.unite).sans_recouche; majEtat(D.unite, { sans_recouche: s, statut: s ? "occupe" : "recouche" }); });
    zone.querySelector("[data-ht-preferences]")?.addEventListener("change", async ev => { await supabase.from("unites").update({ preferences: ev.target.value.slice(0, 300) }).eq("id", D.unite); const u = D.unites.find(x => x.id === D.unite); if (u) u.preferences = ev.target.value; });
    const photo = zone.querySelector("[data-ht-photo-unite]");
    if (photo && D.unite) { const ch = etatDe(D.unite).photo_url; if (ch) supabase.storage.from("photos-unites").createSignedUrl(ch, 600).then(r => { if (r.data?.signedUrl) photo.src = r.data.signedUrl; }).catch(() => {}); }
    zone.querySelectorAll("[data-ht-ctrl]").forEach(b => b.onclick = async () => { await supabase.rpc("controler_unite", { p_unite: b.dataset.htCtrl, p_ok: b.dataset.ok === "1" }); await charger(); rendre(); });
    zone.querySelectorAll("[data-ht-sug]").forEach(b => b.onclick = () => {
      const P = parId(), us = mesUnites(), etats = us.map(u => etatDe(u.id)), s = suggestions(etats, P, finEstimee(etats, P, D.cleaneurs).finMin, D.signalements)[Number(b.dataset.htSug)];
      if (!s) return;
      if (s.type === "priorite") majEtat(s.unite, { priorite: true });
      else if (s.type === "renfort") location.hash = "#/reserver/hospitality";
      else { vueCourante = "signalements"; rendre(); }
    });
    zone.querySelectorAll("[data-ht-traite]").forEach(b => b.onclick = async () => { await supabase.from("signalements_unite").update({ statut: "traite" }).eq("id", b.dataset.htTraite); await charger(); rendre(); });
    zone.querySelector("[data-ht-objet]")?.addEventListener("submit", async ev => { ev.preventDefault(); const f = ev.target;
      await supabase.from("objets_trouves").insert({ client_id: moi, unite_id: f.unite.value || null, description: f.description.value.trim() }); await charger(); rendre(); });
    zone.querySelectorAll("[data-ht-objet-statut]").forEach(s => s.onchange = () => supabase.from("objets_trouves").update({ statut: s.value }).eq("id", s.dataset.htObjetStatut));
    zone.querySelectorAll("[data-ht-equip]").forEach(c => c.onchange = async () => {
      const liste = [...zone.querySelectorAll("[data-ht-equip]:checked")].map(x => x.dataset.htEquip);
      const garde = (D.equip?.liste || []).filter(x => !EQUIPEMENTS[type].some(([id]) => id === x));
      const { data } = await supabase.from("equipements_etablissement").upsert({ client_id: moi, type_etablissement: type, liste: [...new Set([...garde, ...liste])], maj_le: new Date().toISOString() }).select().maybeSingle();
      D.equip = data || D.equip; rendre();
    });
    const serie = zone.querySelector("[data-ht-serie]");
    if (serie) {
      const apercu = () => { const c = serieCodes(serie.niveau.value, Number(serie.de.value), Number(serie.a.value)); zone.querySelector("[data-ht-apercu]").textContent = c.length && serie.niveau.value ? `${c[0]} … ${c[c.length - 1]} (${c.length})` : ""; };
      serie.oninput = apercu;
      serie.onsubmit = async ev => { ev.preventDefault();
        const codes = serieCodes(serie.niveau.value, Number(serie.de.value), Number(serie.a.value)), niveau = serie.niveau.value.trim().toUpperCase();
        const lignes = codes.map(code => ({ client_id: moi, code, nature: serie.nature.value, niveau }));
        await supabase.from("unites").upsert(lignes, { onConflict: "client_id,code", ignoreDuplicates: true });
        await supabase.from("equipements_etablissement").upsert({ client_id: moi, type_etablissement: type, liste: D.equip?.liste || [] }, { onConflict: "client_id" });
        await charger(); rendre(); };
    }
    zone.querySelectorAll("[data-ht-retirer]").forEach(b => b.onclick = async () => { await supabase.from("unites").update({ actif: false }).eq("id", b.dataset.htRetirer); await charger(); rendre(); });
    zone.querySelector("[data-ht-codes]")?.addEventListener("click", () => imprimerCodes(mesUnites(), p.societe || ""));
  }

  hub.querySelectorAll("[data-ht-type]").forEach(b => b.onclick = () => { type = b.dataset.htType; garder(CLE_TYPE, type); D.unite = null; rendre(); });
  hub.querySelectorAll(".ht-vues [data-ht-vue]").forEach(b => b.onclick = () => { vueCourante = b.dataset.htVue; garder(CLE_VUE, vueCourante); rendre(); });
  hub.querySelector("[data-ht-ecran]").onclick = () => ouvrirEcranReception(() => ({ D, unites: mesUnites(), etatDe, parId: parId(), type }), async () => { await charger(); });
  await charger();
  rendre();
  // Temps réel : la réception voit chaque logement changer d'état sans recharger.
  try {
    const canal = supabase.channel(`hotellerie-${moi}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "unites_jour", filter: `client_id=eq.${moi}` }, ({ new: n }) => {
        if (!n?.unite_id) return; D.etats = D.etats.filter(e => e.unite_id !== n.unite_id).concat(n);
        if (n.statut === "a_controler") annoncerPret(parId()[n.unite_id]);
        if (document.body.contains(hub)) rendre(); else supabase.removeChannel(canal);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "signalements_unite", filter: `client_id=eq.${moi}` }, ({ new: n }) => { D.signalements.unshift(n); if (document.body.contains(hub)) rendre(); })
      .subscribe();
  } catch { /* hors ligne */ }
}

/** Petite annonce « Logement prêt » pour la réception (et sur l'écran géant). */
function annoncerPret(u) {
  if (!u) return;
  const a = document.createElement("div"); a.className = "ht-annonce"; a.setAttribute("role", "status");
  a.innerHTML = `${icone("valide")} <b>${esc(u.code)} ${tr("prêt")}</b> <span>${tr("photo reçue, à contrôler")}</span>`;
  document.body.appendChild(a); setTimeout(() => a.remove(), 8000);
}

/* ------------------------------------------------------------------ Écran de la réception (plein écran) */
function ouvrirEcranReception(etat, recharger) {
  const ecran = document.createElement("div"); ecran.className = "ht-ecran-reception"; ecran.setAttribute("role", "dialog"); ecran.setAttribute("aria-label", tr("Écran de la réception"));
  const rendreEcran = () => {
    const { D, unites, etatDe, parId } = etat(), etats = unites.map(u => etatDe(u.id));
    const { finMin, resteMin } = finEstimee(etats, parId, D.cleaneurs);
    const pret = etats.filter(e => e.statut === "controle").length, total = etats.filter(e => e.statut !== "occupe" && e.statut !== "npd").length;
    const arrivees = etats.filter(e => e.arrivee).sort((a, b) => String(a.arrivee).localeCompare(String(b.arrivee))).slice(0, 9);
    const niveaux = [...new Set(unites.map(u => u.niveau || "—"))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).slice(0, 6);
    ecran.innerHTML = `<div class="ht-ecran-haut"><b>${tr("Ménage en direct")}</b><span data-ht-heure>${new Date().toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" })}</span>
      <button type="button" class="bouton secondaire petit" data-ht-fermer>${tr("Fermer")}</button></div>
      <div class="ht-ecran-corps"><div class="ht-tableau"><div class="ht-tableau-tete"><span>${tr("Arrivée")}</span><span>${tr("Logement")}</span><span>${tr("État")}</span></div>
        ${arrivees.map(e => { const [l, bg, c] = ETATS[e.statut] || ETATS.occupe; return `<div class="ht-tableau-ligne"><b>${heureCourte(e.arrivee)}</b><b>${esc(parId[e.unite_id]?.code || "")}</b><span style="background:${bg};color:${c}">${tr(l)}</span></div>`; }).join("") || `<p>${tr("Aucune arrivée indiquée aujourd'hui.")}</p>`}</div>
        <div class="ht-ecran-cote"><div class="ht-ecran-fin"><div class="ht-anneau" style="--p:${Math.round(pret / Math.max(1, total) * 100)}"><b>${pret}</b><small>${tr("sur")} ${total}</small></div>
          <div><small>${tr("Fin estimée")}</small><b>${resteMin ? hm(finMin) : tr("Terminé")}</b></div></div>
          ${niveaux.map(n => { const us = unites.filter(u => (u.niveau || "—") === n), ok = us.filter(u => etatDe(u.id).statut === "controle").length;
            return `<div class="ht-barre"><b>${esc(n)}</b><span><i style="width:${Math.round(ok / Math.max(1, us.length) * 100)}%"></i></span><b>${ok}/${us.length}</b></div>`; }).join("")}</div></div>`;
    traduire(ecran);
    ecran.querySelector("[data-ht-fermer]").onclick = () => { clearInterval(minuterie); ecran.remove(); document.exitFullscreen?.().catch?.(() => {}); };
  };
  document.body.appendChild(ecran); rendreEcran();
  ecran.requestFullscreen?.().catch?.(() => {});
  const minuterie = setInterval(async () => { if (!document.body.contains(ecran)) { clearInterval(minuterie); return; } await recharger().catch(() => {}); rendreEcran(); }, 30000);
}

/* ------------------------------------------------------------------ Codes des portes (impression, sans service extérieur) */
// Code-barres « Code 128 » (jeu B) : lisible par la caméra du téléphone (BarcodeDetector sur le site, ML Kit dans l'appli).
const MOTIFS_128 = ["212222","222122","222221","121223","121322","131222","122213","122312","132212","221213","221312","231212","112232","122132","122231","113222",
  "123122","123221","223211","221132","221231","213212","223112","312131","311222","321122","321221","312212","322112","322211","212123","212321","232121","111323",
  "131123","131321","112313","132113","132311","211313","231113","231311","112133","112331","132131","113123","113321","133121","313121","211331","231131","213113",
  "213311","213131","311123","311321","331121","312113","312311","332111","314111","221411","431111","111224","111422","121124","121421","141122","141221","112214",
  "112412","122114","122411","142112","142211","241211","221114","413111","241112","134111","111242","121142","121241","114212","124112","124211","411212","421112",
  "421211","212141","214121","412121","111143","111341","131141","114113","114311","411113","411311","113141","114131","311141","411131","211412","211214","211232","2331112"];
/** Largeurs (barre, espace, barre…) du Code 128 B d'un texte ASCII imprimable. */
export function code128(texte) {
  const valeurs = [104, ...[...texte].map(c => c.charCodeAt(0) - 32)];
  const somme = valeurs.reduce((s, v, i) => s + v * (i || 1), 0) % 103;
  return [...valeurs, somme, 106].map(v => MOTIFS_128[v]).join("");
}
/** Code imprimé sur la porte d'un logement : « C » + début de son identifiant. */
export const codePorte = u => "C" + String(u.id).slice(0, 13);
export function codeBarresSvg(texte, hauteur = 70) {
  const w = code128(texte); let x = 10, barres = "";
  [...w].forEach((c, i) => { const l = Number(c); if (i % 2 === 0) barres += `<rect x="${x}" y="0" width="${l * 2}" height="${hauteur}"/>`; x += l * 2; });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x + 10} ${hauteur}" width="${x + 10}" height="${hauteur}" role="img" aria-label="${esc(texte)}"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">${barres}</g></svg>`;
}
function imprimerCodes(unites, societe) {
  const f = window.open("", "_blank"); if (!f) return;
  f.document.write(`<!doctype html><html lang="fr"><meta charset="utf-8"><title>${esc(societe)}</title>
    <style>body{font-family:system-ui,sans-serif;display:grid;grid-template-columns:repeat(2,1fr);gap:16px;padding:20px}div{border:1px solid #ccc;border-radius:12px;padding:14px;text-align:center;break-inside:avoid}svg{max-width:100%;height:70px}b{display:block;font-size:34px;margin-top:6px}</style>
    ${unites.map(u => `<div>${codeBarresSvg(codePorte(u))}<b>${esc(u.code)}</b><small>${esc(societe)} · Cleaneroo</small></div>`).join("")}
    <script>setTimeout(()=>print(),600)<\/script></html>`);
  f.document.close();
}

/* ------------------------------------------------------------------ Tournée du Cleaner chez un établissement */
/** #/tournee-etablissement/m/<référence de la mission> : logements du jour de l'établissement, scan du code de la porte. */
export async function pageTourneeEtablissement(vue, chemin) {
  const morceaux = chemin.split("/").slice(1);
  let etab = morceaux[0], uniteVoulue = null;
  if (etab === "m") { const { data } = await supabase.rpc("etablissement_de_mission", { p_reference: morceaux[1] }); etab = data || null; }
  if (!etab) { vue.innerHTML = `<section class="bloc"><div class="etroit"><div class="carte"><b>${tr("Logement introuvable")}</b><p class="petit">${tr("Ce code n'est lisible que par le Cleaner qui a une mission du jour dans l'établissement.")}</p></div></div></section>`; traduire(vue); return; }
  const [u, e] = await Promise.all([supabase.from("unites").select("*").eq("client_id", etab).eq("actif", true).order("code"), supabase.from("unites_jour").select("*").eq("client_id", etab).eq("jour", jourIso())]);
  const unites = u.data || [], etats = e.data || [];
  const etatDe = id => etats.find(x => x.unite_id === id) || { statut: "occupe" };
  const tournee = unites.filter(x => A_FAIRE.includes(etatDe(x.id).statut)).sort((a, b) => (etatDe(b.id).priorite - etatDe(a.id).priorite) || String(etatDe(a.id).arrivee || "99").localeCompare(String(etatDe(b.id).arrivee || "99")) || a.code.localeCompare(b.code, undefined, { numeric: true }));
  let courante = uniteVoulue ? unites.find(x => x.id === uniteVoulue) : null;
  const rendreT = () => {
    const ec = courante ? etatDe(courante.id) : null;
    vue.innerHTML = `<section class="bloc"><div class="etroit ht-tournee">
      <span class="surtitre">${tr("Ma tournée")}</span><h1>${courante ? `${tr("Logement")} ${esc(courante.code)}` : `${tournee.length} ${tr("logements à faire")}`}</h1>
      ${!courante ? `${"BarcodeDetector" in window ? `<button type="button" class="bouton plein" data-ht-scan>${icone("recherche")} ${tr("Scanner le code de la porte")}</button><video data-ht-video playsinline muted hidden></video>` : ""}
        ${tournee.map(x => `<button type="button" class="carte ht-ligne ht-ligne-tournee" data-ht-choisir="${x.id}"><b>${esc(x.code)}</b><span>${tr((NATURES[x.nature] || NATURES.chambre)[0])}</span>
          ${etatDe(x.id).priorite ? `<span class="ht-pastille" style="background:#FFB35C;color:#0B2F33">${tr("Priorité")}</span>` : ""}${etatDe(x.id).arrivee ? `<small>${tr("Arrivée")} ${heureCourte(etatDe(x.id).arrivee)}</small>` : ""}</button>`).join("") || `<p class="petit">${tr("Rien à faire pour l'instant.")}</p>`}`
      : `<div class="carte">${courante.preferences ? `<p><b>${tr("Préférences")} :</b> ${esc(courante.preferences)}</p>` : ""}<p class="petit">${tr("État")} : ${tr((ETATS[ec.statut] || ETATS.occupe)[0])}</p>
          ${["depart", "libere", "recouche"].includes(ec.statut) ? `<button type="button" class="bouton plein" data-ht-commencer>${tr("Je commence")}</button>` : ""}
          ${ec.statut === "en_cours" ? `<label class="bouton plein" style="text-align:center">${icone("photo")} ${tr("Photo du logement terminé")}<input type="file" accept="image/*" capture="environment" hidden data-ht-photo></label>` : ""}
          <p class="petit" data-ht-ia></p></div>
        <div class="carte"><b>${tr("Un problème ? Dites-le.")}</b><p class="petit">${tr("Parlez dans votre langue : la réception le lit en français.")}</p>
          <textarea data-ht-texte rows="3" maxlength="1000" aria-label="${tr("Problème")}"></textarea>
          <div class="ht-boutons">${"webkitSpeechRecognition" in window || "SpeechRecognition" in window ? `<button type="button" class="bouton secondaire" data-ht-dicter>${icone("message")} ${tr("Dicter")}</button>` : ""}
          <button type="button" class="bouton" data-ht-envoyer>${tr("Envoyer à la réception")}</button></div><p class="petit" data-ht-envoi></p></div>
        <button type="button" class="lien-bouton" data-ht-retour>‹ ${tr("Ma tournée")}</button>`}
    </div></section>`;
    traduire(vue);
    vue.querySelectorAll("[data-ht-choisir]").forEach(b => b.onclick = () => { courante = unites.find(x => x.id === b.dataset.htChoisir); rendreT(); });
    vue.querySelector("[data-ht-retour]")?.addEventListener("click", () => { courante = null; rendreT(); });
    vue.querySelector("[data-ht-commencer]")?.addEventListener("click", async () => { const { data } = await supabase.rpc("avancer_unite", { p_unite: courante.id, p_statut: "en_cours" });
      if (data === "ok") { Object.assign(etatDe(courante.id), { statut: "en_cours" }); const x = etats.find(y => y.unite_id === courante.id); if (x) x.statut = "en_cours"; } rendreT(); });
    vue.querySelector("[data-ht-photo]")?.addEventListener("change", async ev => {
      const f = ev.target.files?.[0]; if (!f) return; const msg = vue.querySelector("[data-ht-ia]"); msg.textContent = tr("Envoi de la photo…");
      const chemin = `${etab}/${courante.id}/${jourIso()}-${Date.now()}.jpg`;
      const photo = await reduirePhoto(f, 1600, 0.7).catch(() => f);
      const { error } = await supabase.storage.from("photos-unites").upload(chemin, photo, { contentType: "image/jpeg", upsert: true });
      if (error) { msg.textContent = tr("La photo n'a pas pu être envoyée. Réessayez."); return; }
      msg.textContent = tr("Contrôle de la photo…");
      const r = await supabase.functions.invoke("hotellerie-ia", { body: { action: "controle", unite: courante.id, chemin } }).catch(() => ({}));
      const res = r?.data?.resultat;
      const resume = res ? (res["resume_" + (langue || "fr")] || res.resume_fr) : "";
      if (r?.data?.statut === "ecart") { msg.innerHTML = `<b>${tr("À reprendre")} :</b> ${esc(resume)}`; return; }
      await supabase.rpc("avancer_unite", { p_unite: courante.id, p_statut: "a_controler", p_photo: chemin });
      const x = etats.find(y => y.unite_id === courante.id); if (x) x.statut = "a_controler";
      msg.innerHTML = `<b>${tr("Logement terminé")}</b> · ${tr("la réception est prévenue.")} ${esc(resume || "")}`;
    });
    vue.querySelector("[data-ht-dicter]")?.addEventListener("click", () => {
      const R = window.SpeechRecognition || window.webkitSpeechRecognition, r = new R();
      r.lang = { fr: "fr-FR", en: "en-GB", it: "it-IT", es: "es-ES" }[langue] || "fr-FR"; r.interimResults = false;
      r.onresult = ev => { vue.querySelector("[data-ht-texte]").value = ev.results[0][0].transcript; }; r.start();
    });
    vue.querySelector("[data-ht-envoyer]")?.addEventListener("click", async () => {
      const texte = vue.querySelector("[data-ht-texte]").value.trim(), m = vue.querySelector("[data-ht-envoi]"); if (texte.length < 2) return;
      m.textContent = tr("Envoi…");
      const r = await supabase.functions.invoke("hotellerie-ia", { body: { action: "signalement", unite: courante.id, texte, langue: langue || "fr" } }).catch(() => ({}));
      m.innerHTML = r?.data?.statut === "ok" ? `<b>${tr("Envoyé")}</b> · ${tr("la réception lit")} : « ${esc(r.data.texte_fr || texte)} »` : tr("Le signalement n'a pas pu être envoyé. Réessayez.");
      if (r?.data?.statut === "ok") vue.querySelector("[data-ht-texte]").value = "";
    });
    const scan = vue.querySelector("[data-ht-scan]");
    if (scan) scan.onclick = async () => {
      const video = vue.querySelector("[data-ht-video]"); video.hidden = false;
      const flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }).catch(() => null); if (!flux) { video.hidden = true; return; }
      video.srcObject = flux; await video.play();
      const det = new window.BarcodeDetector({ formats: ["code_128"] });
      const boucle = async () => { if (!document.body.contains(video)) { flux.getTracks().forEach(t => t.stop()); return; }
        const codes = await det.detect(video).catch(() => []); const lu = codes.map(c => c.rawValue).find(v => /^C[0-9a-f-]{13}$/.test(v || ""));
        const trouve = lu && unites.find(x => codePorte(x) === lu);
        if (trouve) { flux.getTracks().forEach(t => t.stop()); courante = trouve; rendreT(); return; }
        requestAnimationFrame(boucle); };
      boucle();
    };
  };
  rendreT();
}
