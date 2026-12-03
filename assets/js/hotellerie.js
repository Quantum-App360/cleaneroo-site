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
import { tr, traduire, langue, LOCALE, LANGUES, choisirLangue } from "./langue.js";
import { esc } from "./commun.js";
import { qrSvg } from "./qr.js";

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
/* ------------------------------------------------------------------ Hôtel nouvelle génération (03/12/2026) : calculs */
const ajouterJours = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const ecartJours = (a, b) => Math.round((new Date(b + "T12:00:00Z") - new Date(a + "T12:00:00Z")) / 864e5);

/** Prévision jour par jour depuis les séjours : départs, recouches (selon la fréquence), arrivées, travail, Cleaners. */
export function prevision(sejours, unites, nbJours = REGLES.PREVISION_JOURS, recoucheTous = REGLES.RECOUCHE_TOUS_LES, depuis = jourIso()) {
  const parId = Object.fromEntries(unites.map(u => [u.id, u]));
  return Array.from({ length: nbJours }, (_, i) => {
    const j = ajouterJours(depuis, i); let departs = 0, recouches = 0, arrivees = 0, occupees = 0, minutes = 0;
    const vues = new Set();
    sejours.forEach(s => { const u = parId[s.unite_id]; if (!u) return;
      if (s.depart === j) { departs++; minutes += minutesUnite(u.nature, "depart"); vues.add(u.id); }
      else if (s.arrivee < j && s.depart > j) { occupees++; if (recoucheTous > 0 && ecartJours(s.arrivee, j) % recoucheTous === 0) { recouches++; minutes += minutesUnite(u.nature, "recouche"); } }
      if (s.arrivee === j) arrivees++;
      if (s.arrivee <= j && s.depart > j) vues.add(u.id); });
    return { jour: j, departs, recouches, arrivees, occupees: vues.size, taux: unites.length ? Math.round(vues.size / unites.length * 100) : 0,
      minutes, cleaneurs: minutes ? cleaneursRotation(minutes) : 0 };
  });
}

/** Répartition des chambres à faire entre les Cleaners du jour : priorités d'abord, étages groupés, temps équilibré. */
export function repartir(aFaire, cleaneurs) {
  if (!cleaneurs.length) return {};
  const liste = [...aFaire].sort((a, b) => (Number(!!b.priorite) - Number(!!a.priorite)) || String(a.niveau).localeCompare(String(b.niveau), undefined, { numeric: true })
    || String(a.code).localeCompare(String(b.code), undefined, { numeric: true }));
  const total = liste.reduce((s, x) => s + x.minutes, 0), cible = total / cleaneurs.length, res = {};
  let k = 0, cumul = 0;
  liste.forEach(x => { if (cumul >= cible && k < cleaneurs.length - 1) { k++; cumul = 0; } res[x.id] = cleaneurs[k]; cumul += x.minutes; });
  return res;
}

/** Linge à prévoir pour des états du jour : pièces par départ et par recouche, pour chaque article. */
export function besoinsLinge(etats, unitesParId, linge = REGLES.LINGE_HOTEL) {
  const dep = etats.filter(e => unitesParId[e.unite_id] && ["depart", "libere"].includes(e.statut)).length;
  const rec = etats.filter(e => unitesParId[e.unite_id] && e.statut === "recouche").length;
  return linge.map(([id, nom, parDepart, parRecouche]) => ({ id, nom, quantite: dep * parDepart + rec * parRecouche }));
}

/** Lecture d'un collage depuis le logiciel de réservation ou un tableur : « chambre ; arrivée ; départ ; heure ». */
export function lireImport(texte, unites) {
  const parCode = Object.fromEntries(unites.map(u => [String(u.code).toUpperCase(), u]));
  const date = t => { t = String(t || "").trim(); let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/); if (m) return t;
    m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/); if (!m) return null; const a = m[3].length === 2 ? "20" + m[3] : m[3];
    return `${a}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; };
  const lignes = [], erreurs = [];
  String(texte || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean).forEach((l, i) => {
    const c = l.split(/[;\t,]/).map(x => x.trim()); const u = parCode[String(c[0] || "").toUpperCase()], a = date(c[1]), d = date(c[2]);
    const h = /^\d{1,2}[:h]\d{2}$/.test(c[3] || "") ? c[3].replace("h", ":").padStart(5, "0") : null;
    if (!u || !a || !d || d <= a) { if (i > 0 || u) erreurs.push(i + 1); return; }
    lignes.push({ unite_id: u.id, arrivee: a, depart: d, heure_arrivee: h });
  });
  return { lignes, erreurs };
}

/** Qualité sur une période : contrôlés du premier coup, à refaire, écarts vus par l'IA, temps moyens. */
export function qualite(historique, unitesParId) {
  const faits = historique.filter(e => unitesParId[e.unite_id] && (e.controle_ok !== null && e.controle_ok !== undefined || e.refait > 0));
  const premier = faits.filter(e => e.controle_ok === true).length;
  const duree = st => { const x = historique.filter(e => e.debut_le && e.fin_le && (st === "depart" ? e.statut !== "recouche" : e.statut === "recouche"))
      .map(e => (new Date(e.fin_le) - new Date(e.debut_le)) / 60000).filter(m => m > 2 && m < 240);
    return x.length ? Math.round(x.reduce((a, b) => a + b, 0) / x.length) : null; };
  const parCleaner = {};
  historique.filter(e => e.cleaneur_id && unitesParId[e.unite_id]).forEach(e => { const c = parCleaner[e.cleaneur_id] ||= { faits: 0, premier: 0, refait: 0 };
    c.faits++; if (e.controle_ok === true) c.premier++; c.refait += e.refait || 0; });
  return { controles: faits.length, premierCoup: faits.length ? Math.round(premier / faits.length * 100) : null, refaits: historique.reduce((s, e) => s + (e.refait || 0), 0),
    ecartsIa: historique.filter(e => e.ia_statut === "ecart").length, dureeDepart: duree("depart"), dureeRecouche: duree("recouche"), parCleaner,
    recouchesEvitees: historique.filter(e => e.sans_recouche).length };
}

/** Chambres à prévoir en grand ménage (dernier passage ou création il y a plus de N jours). */
export function grandMenageDus(unites, jours = REGLES.GRAND_MENAGE_JOURS, aujourdhui = jourIso()) {
  return unites.map(u => ({ u, depuis: ecartJours(u.dernier_grand_menage || String(u.cree_le || aujourdhui).slice(0, 10), aujourdhui) }))
    .filter(x => x.depuis >= jours).sort((a, b) => b.depuis - a.depuis);
}

/* ------------------------------------------------------------------ Camping nouvelle génération (03/12/2026) : calculs */
/** Conseils pour l'équipe selon la météo du jour (seuils dans les règles). */
export function conseilsMeteo(j) {
  if (!j) return [];
  const c = [];
  if (j.pluie >= REGLES.METEO_PLUIE_MM) c.push(["pluie", "Pluie : prévoir des tapis d'entrée, laver les sols en dernier, essuyer les terrasses."]);
  if (j.vent >= REGLES.METEO_VENT_KMH) c.push(["vent", "Vent fort : ranger parasols et salons de jardin, vérifier les auvents."]);
  if (j.max >= REGLES.METEO_CHALEUR_C) c.push(["chaleur", "Forte chaleur : commencer tôt, aérer, prévoir de l'eau pour les Cleaners."]);
  if (j.min <= REGLES.METEO_GEL_C) c.push(["gel", "Gel : attention aux canalisations des logements vides et aux sols glissants."]);
  return c;
}

/** Tournée à pied : priorités d'abord, puis allée par allée en serpentin (aller dans une allée, retour dans la suivante). */
export function ordreTournee(unites, etatDe) {
  const num = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
  const allees = [...new Set(unites.map(u => u.niveau || "—"))].sort(num);
  const rang = Object.fromEntries(allees.map((a, i) => [a, i]));
  return [...unites].sort((a, b) => {
    const pa = Number(!!(etatDe(a.id).priorite || etatDe(a.id).vip)), pb = Number(!!(etatDe(b.id).priorite || etatDe(b.id).vip));
    if (pa !== pb) return pb - pa;
    const ra = rang[a.niveau || "—"], rb = rang[b.niveau || "—"];
    if (ra !== rb) return ra - rb;
    return ra % 2 === 0 ? num(a.code, b.code) : num(b.code, a.code);
  });
}

/** Blocs sanitaires et espaces communs : dernier passage, retard, passages du jour. */
export function etatPassages(communs, passages, heures = REGLES.PASSAGE_COMMUNS_HEURES, maintenant = new Date()) {
  const aujourdhui = jourIso(maintenant);
  return communs.map(u => {
    const ps = passages.filter(x => x.unite_id === u.id).sort((a, b) => String(b.cree_le).localeCompare(String(a.cree_le)));
    const dernier = ps[0] ? new Date(ps[0].cree_le) : null;
    const depuis = dernier ? Math.round((maintenant - dernier) / 60000) : null;
    return { u, dernier, depuis, enRetard: depuis === null || depuis > heures * 60, duJour: ps.filter(x => jourIso(new Date(x.cree_le)) === aujourdhui).length };
  });
}

/** Inventaire : ce qui manque par rapport à la liste attendue. */
export function manquants(attendu, trouve) {
  const r = {}; attendu.forEach(([nom, q]) => { const t = Number(trouve[nom] ?? q); if (t < q) r[nom] = q - t; }); return r;
}

/** Saison : logements ouverts ou fermés cette année. */
export function avancementSaison(unites, annee = new Date().getFullYear()) {
  const dansAnnee = d => d && String(d).slice(0, 4) === String(annee);
  return { total: unites.length, ouverts: unites.filter(u => dansAnnee(u.saison_ouvert_le)).length, fermes: unites.filter(u => dansAnnee(u.saison_ferme_le)).length };
}

export const DEMANDES_CLIENT = { menage: "Ménage demandé", pas_menage: "Pas de ménage aujourd'hui", npd: "Ne pas déranger", serviettes: "Serviettes propres", produits: "Produits d'accueil", probleme: "Problème signalé" };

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
// Vues de chaque sous-onglet. Hôtel (03/12/2026) : réservations, prévision, répartition, linge et minibar, qualité et grand ménage.
const VUES = {
  hotel: [["jour", "Aujourd'hui"], ["plan", "Plan"], ["reservations", "Réservations"], ["semaine", "Prévision 7 jours"], ["repartition", "Répartition"],
    ["linge", "Linge et minibar"], ["qualite", "Qualité et grand ménage"], ["signalements", "Signalements et demandes"], ["communs", "Espaces communs"], ["equipements", "Équipements"], ["logements", "Mes chambres"]],
  camping: [["jour", "Aujourd'hui"], ["plan", "Plan"], ["reservations", "Réservations"], ["semaine", "Prévision 7 jours"], ["repartition", "Répartition"],
    ["communs", "Sanitaires et communs"], ["edl", "États des lieux et inventaire"], ["saison", "Saison"], ["qualite", "Qualité et grand ménage"],
    ["signalements", "Signalements et demandes"], ["equipements", "Équipements"], ["logements", "Mes logements"]] };
const lire = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const garder = (k, v) => { try { localStorage.setItem(k, v); } catch { /* rien */ } };

export function hubHotellerie(p) {
  return `<div id="hotellerie-hub" class="ht-hub"><div class="ht-bandeau"><img data-ht-bandeau src="${PHOTOS.hotel[0]}" alt="">
    <div class="ht-bandeau-texte"><div><span class="ht-etiquette">${tr("Espace Hôtels et campings")}</span><b>${esc(p.societe || tr("Votre établissement"))}</b><small data-ht-resume></small></div>
    <div class="ht-onglets" role="tablist" aria-label="${tr("Type d'établissement")}"><button type="button" role="tab" data-ht-type="hotel">${tr("Hôtel")}</button><button type="button" role="tab" data-ht-type="camping">${tr("Camping")}</button></div></div></div>
    <nav class="ht-vues" aria-label="${tr("Vues")}"><span data-ht-nav></span><button type="button" class="ht-ecran" data-ht-ecran>${icone("agrandir")} ${tr("Écran de la réception")}</button></nav>
    <div data-ht-contenu><p class="petit">${tr("Chargement…")}</p></div></div>`;
}

export async function brancherHubHotellerie(vue, p) {
  const hub = vue.querySelector("#hotellerie-hub"); if (!hub) return;
  const moi = p.id;
  const D = { unites: [], etats: [], equip: null, signalements: [], objets: [], cleaneurs: 1, filtre: "tous", niveau: null, unite: null,
    sejours: [], reglages: null, demandesChambre: [], cleaneursJour: [], historique: [], minibar: [], noms: {}, importe: null,
    passages: [], edl: [], meteo: null, edlUnite: null };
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
    // Hôtel : séjours (veille à J+14), réglages, demandes des clients, Cleaners du jour, 30 jours d'historique, minibar du jour.
    const [sj, rg, dc, cj, hi, mb] = await Promise.all([
      supabase.from("sejours").select("*").eq("client_id", moi).gte("depart", ajouterJours(j, -1)).lte("arrivee", ajouterJours(j, 14)).order("arrivee"),
      supabase.from("reglages_hotel").select("*").eq("client_id", moi).maybeSingle(),
      supabase.from("demandes_chambre").select("*").eq("client_id", moi).gte("cree_le", ajouterJours(j, -2) + "T00:00:00Z").order("cree_le", { ascending: false }).limit(60),
      supabase.rpc("cleaneurs_du_jour", { p_jour: j }),
      supabase.from("unites_jour").select("unite_id, jour, statut, cleaneur_id, debut_le, fin_le, controle_ok, refait, ia_statut, sans_recouche").eq("client_id", moi).gte("jour", ajouterJours(j, -30)).limit(5000),
      supabase.from("releves_minibar").select("*").eq("client_id", moi).eq("jour", j).order("cree_le", { ascending: false }),
    ]).catch(() => [{}, {}, {}, {}, {}, {}]);
    D.sejours = sj?.data || []; D.reglages = rg?.data || null; D.demandesChambre = dc?.data || []; D.cleaneursJour = cj?.data || [];
    D.historique = hi?.data || []; D.minibar = mb?.data || [];
    // Camping : passages aux communs (2 jours), états des lieux (30 jours), météo du lieu (MET Norway, par la fonction « meteo »).
    const [pc, ed] = await Promise.all([
      supabase.from("passages_commun").select("*").eq("client_id", moi).gte("cree_le", ajouterJours(j, -2) + "T00:00:00Z").order("cree_le", { ascending: false }).limit(500),
      supabase.from("etats_des_lieux").select("*").eq("client_id", moi).gte("jour", ajouterJours(j, -30)).order("cree_le", { ascending: false }).limit(200),
    ]).catch(() => [{}, {}]);
    D.passages = pc?.data || []; D.edl = ed?.data || [];
    const lat = p.adresse_lat ?? p.zone_lat, lon = p.adresse_lon ?? p.zone_lon;
    if (lat && lon && !D.meteo) supabase.functions.invoke("meteo", { body: { lat, lon } }).then(({ data }) => { if (data?.jours) { D.meteo = data; if (document.body.contains(hub)) rendre(); } }).catch(() => null);
    D.cleaneursJour.forEach(c => { D.noms[c.id] = c.prenom; });
    if (D.cleaneursJour.length) D.cleaneurs = Math.max(D.cleaneurs, D.cleaneursJour.length);
    if (D.equip?.type_etablissement && !localStorage.getItem?.(CLE_TYPE)) type = D.equip.type_etablissement === "camping" ? "camping" : "hotel";
  }
  const estHotel = u => ["chambre", "suite"].includes(u.nature);
  const mesUnites = () => D.unites.filter(u => u.nature !== "commun" && (type === "hotel" ? estHotel(u) : !estHotel(u)));
  const communs = () => D.unites.filter(u => u.nature === "commun");
  const pluriel = () => tr(type === "hotel" ? "chambres" : "logements");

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
    if (!VUES[type].some(([id]) => id === vueCourante)) vueCourante = "jour";
    const nav = hub.querySelector("[data-ht-nav]");
    nav.innerHTML = VUES[type].map(([id, n]) => `<button type="button" data-ht-vue="${id}" class="${id === vueCourante ? "choisi" : ""}">${tr(n)}</button>`).join("");
    nav.querySelectorAll("[data-ht-vue]").forEach(b => b.onclick = () => { vueCourante = b.dataset.htVue; garder(CLE_VUE, vueCourante); rendre(); });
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
    const ids = new Set(mesUnites().concat(communs()).map(u => u.id));
    const hotel = true, ouvertes = D.demandesChambre.filter(x => x.statut === "ouverte" && ids.has(x.unite_id));
    const vip = etats.filter(e => e.vip).length;
    return `${hotel ? `<div class="carte ht-matin"><div><h3>${tr("Ce matin")}</h3><p class="petit">${etats.filter(e => e.statut === "depart").length} ${tr("départs")} · ${etats.filter(e => e.statut === "recouche").length} ${tr("recouches")} · ${etats.filter(e => e.arrivee).length} ${tr("arrivées")}${vip ? ` · ${vip} VIP` : ""} · ${D.signalements.filter(g => g.statut === "ouvert").length} ${tr("signalements ouverts")}</p></div>
        ${D.sejours.length ? `<button type="button" class="bouton secondaire petit" data-ht-preparer="0">${tr("Préparer la journée depuis les réservations")}</button>` : `<button type="button" class="bouton secondaire petit" data-ht-vue="reservations">${tr("Ajouter mes réservations")}</button>`}</div>
      ${ouvertes.length ? `<div class="carte ht-demandes"><h3>${tr("Demandes des clients")}</h3>${ouvertes.slice(0, 6).map(x => `<div class="ht-ligne"><b>${esc(codeDe(x.unite_id))}</b><div><b>${tr(DEMANDES_CLIENT[x.type])}</b>${x.texte ? `<small>« ${esc(x.texte)} »</small>` : ""}<small>${new Date(x.cree_le).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" })}</small></div>
        <button type="button" class="bouton secondaire petit" data-ht-demande-traitee="${x.id}">${tr("Traité")}</button></div>`).join("")}</div>` : ""}` : ""}
      ${carteMeteo()}${communs().length ? alerteCommuns() : ""}
      <div class="ht-indicateurs">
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
        <b>${esc(u.code)}${e.vip ? ' <i class="ht-vip">VIP</i>' : ""}</b><small>${tr(l)}</small>${e.arrivee ? `<small>${tr("Arrivée")} ${heureCourte(e.arrivee)}</small>` : ""}${e.cleaneur_id && D.noms[e.cleaneur_id] ? `<small>${esc(D.noms[e.cleaneur_id])}</small>` : ""}</button>`; };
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
      <label class="champ"><span>${tr("Préférences du client")}</span><input maxlength="300" value="${esc(u.preferences || "")}" data-ht-preferences placeholder="${tr("Oreillers fermes, lit bébé…")}"></label>
      ${estHotel(u) ? `<div class="ht-puces"><button type="button" data-ht-vip class="${e.vip ? "choisi" : ""}">VIP</button>
        <button type="button" data-ht-gm>${tr("Grand ménage fait aujourd'hui")}</button></div>
        <p class="petit">${tr("Dernier grand ménage")} : ${u.dernier_grand_menage ? new Date(u.dernier_grand_menage).toLocaleDateString(LOCALE) : tr("jamais indiqué")}</p>
        ${D.demandesChambre.filter(x => x.unite_id === u.id).slice(0, 3).map(x => `<p class="petit"><b>${tr(DEMANDES_CLIENT[x.type])}</b> · ${new Date(x.cree_le).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" })}${x.texte ? ` · « ${esc(x.texte)} »` : ""}</p>`).join("")}
        ${D.minibar.filter(x => x.unite_id === u.id).map(x => `<p class="petit"><b>${tr("Minibar")}</b> : ${Object.entries(x.articles || {}).map(([a, q]) => `${esc(tr(a))} × ${q}`).join(", ")}</p>`).join("")}
        <details class="ht-carte-chambre"><summary>${tr("Carte de chambre (QR code)")}</summary>${u.jeton ? `${qrSvg(lienChambre(u), 150)}<p class="petit">${tr("Le client scanne : ménage, serviettes, ne pas déranger, problème. Sans compte ni application.")}</p>` : ""}</details>` : ""}</div>`;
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
    const demandes = type === "hotel" ? `<div class="carte"><h3>${tr("Demandes des clients")}</h3>${D.demandesChambre.length ? D.demandesChambre.map(x => `<div class="ht-ligne${x.statut === "traitee" ? " ht-fait" : ""}"><div><b>${esc(P[x.unite_id]?.code || "")} · ${tr(DEMANDES_CLIENT[x.type])}</b>
        ${x.texte ? `<small>« ${esc(x.texte)} »</small>` : ""}<small>${new Date(x.cree_le).toLocaleString(LOCALE, { weekday: "short", hour: "2-digit", minute: "2-digit" })}</small></div>
        ${x.statut === "ouverte" ? `<button type="button" class="bouton secondaire petit" data-ht-demande-traitee="${x.id}">${tr("Traité")}</button>` : `<small>${tr("Traité")}</small>`}</div>`).join("")
      : `<p class="petit">${tr("Les demandes faites par vos clients avec la carte de chambre apparaissent ici.")}</p>`}</div>` : "";
    return `${demandes}<div class="ht-grille-2"><div class="carte"><h3>${tr("Signalements")}</h3>${D.signalements.length ? D.signalements.map(g => `<div class="ht-ligne${g.statut === "traite" ? " ht-fait" : ""}"><div><b>${esc(P[g.unite_id]?.code || "")} · ${tr(cat[g.categorie] || "Autre")}${g.urgent ? ` · <span class="ht-urgent">${tr("Urgent")}</span>` : ""}</b>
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
      <p class="petit">${tr("Imprimez le code de chaque porte : le Cleaner le scanne pour ouvrir la fiche du logement.")} <button type="button" class="lien-bouton" data-ht-codes>${tr("Imprimer les codes")}</button></p></div>
      <div class="ht-grille-2"><div class="carte"><h3>${tr(type === "hotel" ? "Cartes de chambre" : "Cartes des logements et des sanitaires")}</h3><p class="petit">${tr(type === "hotel"
          ? "Une carte avec un QR code par chambre : le client demande le ménage, des serviettes, « ne pas déranger » ou signale un problème, dans sa langue et sans compte. La réception le voit aussitôt."
          : "Un QR code dans chaque logement et à l'entrée de chaque bloc sanitaire : le campeur demande le ménage ou signale un problème, dans sa langue et sans compte. L'accueil le voit aussitôt.")}</p>
          <button type="button" class="bouton" data-ht-cartes>${tr(type === "hotel" ? "Imprimer les cartes de chambre" : "Imprimer les cartes")}</button></div>
        <form class="carte ht-form-v" data-ht-reglages><h3>${tr(type === "hotel" ? "Réglages de l'hôtel" : "Réglages du camping")}</h3>
          <label class="champ"><span>${tr(type === "hotel" ? "Recouche" : "Ménage pendant le séjour")}</span><select name="recouche">${(type === "hotel" ? [1, 2, 3, 0] : [0, 1, 2, 3]).map(n => `<option value="${n}" ${reglage("recouche_tous_les") === n ? "selected" : ""}>${tr(n === 0 ? "Jamais (seulement au départ)" : n === 1 ? "Chaque jour" : n === 2 ? "Tous les 2 jours (écologique)" : "Tous les 3 jours (écologique)")}</option>`).join("")}</select></label>
          <label class="champ"><span>${tr("Grand ménage conseillé tous les (jours)")}</span><input name="gm" type="number" min="15" max="365" value="${reglage("grand_menage_jours")}"></label>
          <label class="champ"><span>${tr("Passage dans les espaces communs toutes les (heures)")}</span><input name="passage" type="number" min="1" max="24" value="${reglageArticles("passage_heures", REGLES.PASSAGE_COMMUNS_HEURES)}"></label>
          <label class="case"><input type="checkbox" name="rapport" ${reglage("rapport_matin") ? "checked" : ""}><span>${tr("Rapport du matin (vers 6 h 30)")}</span></label>
          ${type === "hotel" ? `<label class="champ"><span>${tr("Articles du minibar (séparés par des virgules)")}</span><input name="minibar" maxlength="400" value="${esc(minibarArticles().join(", "))}"></label>`
            : `<label class="champ"><span>${tr("Inventaire d'un logement (objet : quantité, séparés par des virgules)")}</span><textarea name="inventaire" rows="3" maxlength="800">${esc(inventaire().map(([n, q]) => `${n} : ${q}`).join(", "))}</textarea></label>`}
          <button class="bouton secondaire">${tr("Enregistrer")}</button><p class="petit" data-ht-reglages-ok></p></form></div>`;
  }

  const codeDe = id => parId()[id]?.code || "";
  // Météo du lieu (MET Norway) : 7 jours et conseils pour l'équipe.
  const SYMBOLES = { clearsky: "Ensoleillé", fair: "Belles éclaircies", partlycloudy: "Partiellement nuageux", cloudy: "Nuageux", fog: "Brouillard" };
  const ciel = s => SYMBOLES[s] || (/thunder/.test(s) ? "Orages" : /snow|sleet/.test(s) ? "Neige" : /rain|shower/.test(s) ? "Pluie" : "Nuageux");
  function carteMeteo() {
    const j = D.meteo?.jours; if (!j?.length) return "";
    const conseils = conseilsMeteo(j[0]);
    const fmt = d => new Date(d + "T12:00:00Z").toLocaleDateString(LOCALE, { weekday: "short" });
    return `<div class="carte ht-meteo"><div class="ht-ligne"><h3>${tr("Météo")}</h3><small>${tr("Données")} MET Norway · CC BY 4.0</small></div>
      <div class="ht-meteo-jours">${j.slice(0, 7).map((x, i) => `<div class="${conseilsMeteo(x).length ? "alerte" : ""}"><small>${i ? fmt(x.jour) : tr("Aujourd'hui")}</small><b>${x.max}°</b><small>${x.min}°</small>
        <small>${tr(ciel(x.symbole))}</small>${x.pluie >= 1 ? `<small>${x.pluie} mm</small>` : ""}${x.vent >= REGLES.METEO_VENT_KMH ? `<small>${x.vent} km/h</small>` : ""}</div>`).join("")}</div>
      ${conseils.map(([, t]) => `<p class="ht-conseil">${tr(t)}</p>`).join("")}</div>`;
  }
  function alerteCommuns() {
    const r = etatPassages(communs(), D.passages, reglageArticles("passage_heures", REGLES.PASSAGE_COMMUNS_HEURES)).filter(x => x.enRetard);
    if (!r.length) return "";
    return `<div class="carte ht-demandes"><h3>${tr("Passages en retard")}</h3>${r.map(x => `<div class="ht-ligne"><b>${esc(x.u.code)}</b><span>${x.depuis === null ? tr("aucun passage aujourd'hui")
      : `${tr("dernier passage il y a")} ${hm(x.depuis)}`}</span><button type="button" class="bouton secondaire petit" data-ht-passage="${x.u.id}">${tr("Passage fait")}</button></div>`).join("")}</div>`;
  }
  const reglageArticles = (k, defaut) => D.reglages?.articles?.[k] ?? defaut;
  const inventaire = () => reglageArticles("inventaire", REGLES.INVENTAIRE_LOGEMENT);

  function vueCommuns() {
    const cs = communs();
    const h = reglageArticles("passage_heures", REGLES.PASSAGE_COMMUNS_HEURES);
    const etat = etatPassages(cs, D.passages, h);
    return `<div class="carte"><div class="ht-ligne"><h3>${tr(type === "hotel" ? "Espaces communs" : "Sanitaires et communs")}</h3><small>${tr("passage conseillé toutes les")} ${h} h</small></div>
        <p class="petit">${tr("Chaque passage d'un Cleaner est horodaté. Les campeurs signalent un bloc à nettoyer en scannant le QR code affiché à l'entrée.")}</p></div>
      ${etat.length ? `<div class="ht-grille-3">${etat.map(x => `<div class="carte ht-commun${x.enRetard ? " retard" : ""}"><h3>${esc(x.u.code)}</h3>
          <p class="petit">${x.dernier ? `${tr("Dernier passage")} : ${x.dernier.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" })} (${tr("il y a")} ${hm(x.depuis)})` : tr("Aucun passage enregistré.")}</p>
          <p class="petit">${x.duJour} ${tr("passages aujourd'hui")}</p>
          ${D.demandesChambre.filter(d => d.unite_id === x.u.id && d.statut === "ouverte").map(d => `<p class="petit"><b>${tr(d.type === "menage" ? "À nettoyer" : d.type === "produits" ? "Papier ou savon manquant" : "Problème signalé")}</b>${d.texte ? ` · « ${esc(d.texte)} »` : ""}</p>`).join("")}
          <button type="button" class="bouton secondaire petit" data-ht-passage="${x.u.id}">${tr("Passage fait")}</button></div>`).join("")}</div>`
        : `<div class="carte"><p class="petit">${tr("Ajoutez vos blocs sanitaires et espaces communs dans « Mes logements ».")}</p></div>`}
      <form class="carte ht-form-v" data-ht-commun><h3>${tr("Ajouter un espace commun")}</h3>
        <label class="champ"><span>${tr("Nom")}</span><input name="nom" maxlength="40" required placeholder="${tr("Bloc sanitaire A, piscine, laverie…")}"></label>
        <button class="bouton secondaire">${tr("Ajouter")}</button></form>`;
  }

  function vueEdl() {
    const us = mesUnites(); if (!us.length) return aucunLogement();
    const P = parId(), pieces = REGLES.PIECES_ETAT_DES_LIEUX, inv = inventaire();
    const choisie = D.edlUnite || us[0].id;
    const aTraiter = D.edl.filter(x => !x.traite && (Object.keys(x.manquants || {}).length || Object.values(x.pieces || {}).some(v => v === "abime") || x.remarques));
    return `<div class="ht-grille-2"><form class="carte ht-form-v" data-ht-edl><h3>${tr("État des lieux")}</h3>
        <p class="petit">${tr("Sur la tablette de l'accueil ou dans la tournée du Cleaner : pièce par pièce, puis l'inventaire. Les manques et la casse arrivent ici, pour la caution.")}</p>
        <div class="ht-heures"><label class="champ"><span>${tr("Logement")}</span><select name="unite">${us.map(u => `<option value="${u.id}" ${u.id === choisie ? "selected" : ""}>${esc(u.code)}</option>`).join("")}</select></label>
          <label class="champ"><span>${tr("Moment")}</span><select name="moment"><option value="sortie">${tr("Sortie")}</option><option value="entree">${tr("Entrée")}</option></select></label></div>
        ${pieces.map((x, i) => `<div class="ht-edl-piece"><span>${tr(x)}</span><span class="ht-puces">${[["bon", "Bon"], ["use", "Usé"], ["abime", "Abîmé"]].map(([v, n]) =>
          `<label><input type="radio" name="piece${i}" value="${v}" ${v === "bon" ? "checked" : ""}><span>${tr(n)}</span></label>`).join("")}</span></div>`).join("")}
        <h3>${tr("Inventaire")}</h3><div class="ht-minibar">${inv.map(([n, q], i) => `<label class="champ"><span>${esc(tr(n))} (${q})</span><input type="number" min="0" max="99" value="${q}" data-ht-inv="${i}"></label>`).join("")}</div>
        <label class="champ"><span>${tr("Remarques")}</span><textarea name="remarques" rows="3" maxlength="1000"></textarea></label>
        <button class="bouton">${tr("Enregistrer l'état des lieux")}</button><p class="petit" data-ht-edl-ok></p></form>
      <div class="carte"><h3>${tr("À traiter")}</h3>${aTraiter.length ? aTraiter.map(x => `<div class="ht-ligne"><b>${esc(P[x.unite_id]?.code || "")}</b><div>
          <small>${new Date(x.cree_le).toLocaleString(LOCALE, { weekday: "short", hour: "2-digit", minute: "2-digit" })} · ${tr(x.moment === "entree" ? "Entrée" : "Sortie")}</small>
          ${Object.keys(x.manquants || {}).length ? `<b>${tr("Manque")} : ${Object.entries(x.manquants).map(([n, q]) => `${esc(tr(n))} × ${q}`).join(", ")}</b>` : ""}
          ${Object.entries(x.pieces || {}).filter(([, v]) => v === "abime").map(([n]) => `<small>${esc(tr(n))} : ${tr("Abîmé")}</small>`).join("")}
          ${x.remarques ? `<small>« ${esc(x.remarques)} »</small>` : ""}</div>
          <button type="button" class="bouton secondaire petit" data-ht-edl-traite="${x.id}">${tr("Traité")}</button></div>`).join("") : `<p class="petit">${tr("Rien à traiter : aucun manque ni casse.")}</p>`}
        <p class="petit">${D.edl.length} ${tr("états des lieux sur 30 jours")}</p></div></div>`;
  }

  function vueSaison() {
    const us = mesUnites(); if (!us.length) return aucunLogement();
    const a = avancementSaison(us), annee = new Date().getFullYear();
    const allees = [...new Set(us.map(u => u.niveau || "—"))].sort((x, y) => String(x).localeCompare(String(y), undefined, { numeric: true }));
    const fait = (u, k) => u[k] && String(u[k]).slice(0, 4) === String(annee);
    const barre = (n, t) => `<span class="ht-barre"><i style="width:${t ? Math.round(n / t * 100) : 0}%"></i></span>`;
    return `<div class="ht-grille-2"><div class="carte"><h3>${tr("Ouverture de la saison")} ${annee}</h3><p><b>${a.ouverts} / ${a.total}</b> ${tr("logements prêts")}</p>${barre(a.ouverts, a.total)}
        <p class="petit">${tr("Grand ménage, eau et électricité remises, literie installée, inventaire complet.")}</p></div>
      <div class="carte"><h3>${tr("Fermeture de la saison")} ${annee}</h3><p><b>${a.fermes} / ${a.total}</b> ${tr("logements fermés")}</p>${barre(a.fermes, a.total)}
        <p class="petit">${tr("Grand ménage, eau coupée et purgée, literie rangée, réfrigérateur ouvert et sec.")}</p></div></div>
      ${allees.map(al => { const ls = us.filter(u => (u.niveau || "—") === al);
        return `<div class="carte"><div class="ht-ligne"><h3>${tr("Allée")} ${esc(al)}</h3><span><button type="button" class="bouton secondaire petit" data-ht-saison-allee="${esc(al)}" data-k="saison_ouvert_le">${tr("Toute l'allée ouverte")}</button>
          <button type="button" class="bouton secondaire petit" data-ht-saison-allee="${esc(al)}" data-k="saison_ferme_le">${tr("Toute l'allée fermée")}</button></span></div>
          <div class="ht-liste-unites">${ls.map(u => `<span class="tampon ${fait(u, "saison_ferme_le") ? "ht-ferme" : fait(u, "saison_ouvert_le") ? "ht-ouvert" : ""}">${esc(u.code)} · ${tr(fait(u, "saison_ferme_le") ? "fermé" : fait(u, "saison_ouvert_le") ? "ouvert" : "à faire")}</span>`).join("")}</div></div>`; }).join("")}
      <div class="carte"><p class="petit">${tr("Le grand ménage d'ouverture ou de fermeture se réserve comme une prestation, logement par logement.")} <a href="#/reserver/hospitality">${tr("Réserver")} ›</a></p></div>`;
  }
  // Réglages de l'hôtel (valeurs par défaut des règles communes si l'hôtel n'a rien choisi)
  const reglage = k => D.reglages?.[k] ?? { recouche_tous_les: REGLES.RECOUCHE_TOUS_LES, grand_menage_jours: REGLES.GRAND_MENAGE_JOURS, rapport_matin: true }[k];
  const lingeHotel = () => (D.reglages?.articles?.linge?.length ? D.reglages.articles.linge : REGLES.LINGE_HOTEL);
  const minibarArticles = () => (D.reglages?.articles?.minibar?.length ? D.reglages.articles.minibar : REGLES.MINIBAR_HOTEL);
  const chambres = () => mesUnites();

  function vueReservations() {
    const us = chambres(); if (!us.length) return aucunLogement();
    const P = parId(), j = jourIso();
    const aVenir = D.sejours.filter(x => x.depart >= j).sort((a, b) => a.arrivee.localeCompare(b.arrivee)).slice(0, 80);
    const fmt = d => new Date(d + "T12:00:00Z").toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short" });
    return `<div class="ht-grille-2"><form class="carte ht-form-v" data-ht-sejour><h3>${tr("Ajouter une réservation")}</h3>
        <label class="champ"><span>${tr(type === "hotel" ? "Chambre" : "Logement")}</span><select name="unite" required>${us.map(u => `<option value="${u.id}">${esc(u.code)}</option>`).join("")}</select></label>
        <div class="ht-heures"><label class="champ"><span>${tr("Arrivée")}</span><input type="date" name="arrivee" required value="${j}"></label>
          <label class="champ"><span>${tr("Départ")}</span><input type="date" name="depart" required value="${ajouterJours(j, 1)}"></label></div>
        <div class="ht-heures"><label class="champ"><span>${tr("Heure d'arrivée")}</span><input type="time" name="heure"></label>
          <label class="champ"><span>${tr("Personnes")}</span><input type="number" name="personnes" min="1" max="20" value="2"></label></div>
        <label class="case"><input type="checkbox" name="vip"><span>${tr(type === "hotel" ? "Client VIP : chambre faite en priorité" : "Client VIP : logement fait en priorité")}</span></label>
        <label class="champ"><span>${tr("Note pour l'équipe (sans données personnelles)")}</span><input name="note" maxlength="300" placeholder="${tr("Lit bébé, arrivée tardive…")}"></label>
        <button class="bouton">${tr("Ajouter")}</button><p class="erreur" data-ht-sejour-erreur></p></form>
      <form class="carte ht-form-v" data-ht-import><h3>${tr("Importer depuis votre logiciel")}</h3>
        <p class="petit">${tr("Copiez les lignes depuis votre logiciel de réservation ou un tableur, puis collez-les : une réservation par ligne, « chambre ; arrivée ; départ ; heure d'arrivée ».")}</p>
        <textarea name="texte" rows="6" placeholder="201;03/12/2026;05/12/2026;15:00&#10;202;2026-12-03;2026-12-04" aria-label="${tr("Réservations à importer")}"></textarea>
        <p class="petit" data-ht-import-apercu></p><button class="bouton secondaire">${tr("Importer")}</button></form></div>
      <div class="carte"><div class="ht-ligne"><h3>${tr("Réservations à venir")}</h3><span>
        <button type="button" class="bouton petit" data-ht-preparer="0">${tr("Préparer aujourd'hui")}</button>
        <button type="button" class="bouton secondaire petit" data-ht-preparer="1">${tr("Préparer demain")}</button></span></div>
        <p class="petit">${tr("Chaque matin vers 6 h 30, Cleaneroo prépare la journée tout seul : départs, recouches et arrivées de chaque chambre.")}</p>
        ${aVenir.length ? aVenir.map(x => `<div class="ht-ligne"><b>${esc(P[x.unite_id]?.code || "")}</b><span>${fmt(x.arrivee)} → ${fmt(x.depart)}${x.heure_arrivee ? ` · ${heureCourte(x.heure_arrivee)}` : ""}${x.personnes ? ` · ${x.personnes} ${tr("pers.")}` : ""}${x.vip ? " · VIP" : ""}${x.note ? ` · ${esc(x.note)}` : ""}</span>
          <button type="button" class="lien-bouton" data-ht-sejour-retirer="${x.id}" aria-label="${tr("Retirer")}">×</button></div>`).join("") : `<p class="petit">${tr("Aucune réservation enregistrée.")}</p>`}</div>`;
  }

  function vuePrevision() {
    const us = chambres(); if (!us.length) return aucunLogement();
    const pv = prevision(D.sejours, us, REGLES.PREVISION_JOURS, reglage("recouche_tous_les"));
    const max = Math.max(1, ...pv.map(x => x.minutes));
    const calme = [...pv].slice(1).sort((a, b) => a.minutes - b.minutes)[0];
    const linge = lingeHotel();
    const fmt = d => new Date(d + "T12:00:00Z").toLocaleDateString(LOCALE, { weekday: "short", day: "numeric" });
    if (!D.sejours.length) return `<div class="carte"><h3>${tr("Prévision 7 jours")}</h3><p class="petit">${tr("Ajoutez vos réservations (ou importez-les) : Cleaneroo calcule chaque jour les départs, les recouches, le travail et le nombre de Cleaners.")}</p>
      <button type="button" class="bouton" data-ht-vue="reservations">${tr("Ajouter mes réservations")}</button></div>`;
    return `<div class="carte"><h3>${tr("Prévision 7 jours")}</h3><div class="ht-prevision">${pv.map(x => `<div class="ht-jour-prev"><small>${fmt(x.jour)}</small>
        <span class="ht-barre-v"><i style="height:${Math.round(x.minutes / max * 100)}%"></i></span><b>${x.cleaneurs || "—"}</b><small>${tr("Cleaners")}</small></div>`).join("")}</div></div>
      <div class="carte"><table class="ht-table"><thead><tr><th>${tr("Jour")}</th><th>${tr("Occupation")}</th><th>${tr("Départs")}</th><th>${tr("Recouches")}</th><th>${tr("Arrivées")}</th><th>${tr("Travail")}</th><th>${tr("Cleaners")}</th>${type === "hotel" ? `<th>${tr("Draps")}</th>` : ""}${D.meteo ? `<th>${tr("Météo")}</th>` : ""}</tr></thead>
        <tbody>${pv.map(x => `<tr><td>${fmt(x.jour)}</td><td>${x.taux} %</td><td>${x.departs}</td><td>${x.recouches}</td><td>${x.arrivees}</td><td>${hm(x.minutes)}</td><td><b>${x.cleaneurs}</b></td>
          ${type === "hotel" ? `<td>${x.departs * (linge.find(l => l[0] === "drap")?.[2] || 0)}</td>` : ""}${D.meteo ? (m => `<td>${m ? `${m.max}° · ${tr(ciel(m.symbole))}${conseilsMeteo(m).length ? " · " + tr("alerte") : ""}` : ""}</td>`)(D.meteo.jours.find(y => y.jour === x.jour)) : ""}</tr>`).join("")}</tbody></table>
        <p class="petit">${tr("Pour finir entre 10 h et 16 h.")} ${calme && calme.minutes < pv[0].minutes ? `${tr("Jour le plus calme")} : <b>${fmt(calme.jour)}</b> · ${tr("idéal pour les grands ménages.")}` : ""}</p>
        <a class="bouton" href="#/reserver/hospitality">${tr("Réserver les Cleaners")}</a></div>`;
  }

  function vueRepartition() {
    const us = chambres(); if (!us.length) return aucunLogement();
    const aFaire = us.filter(u => A_FAIRE.includes(etatDe(u.id).statut));
    const cl = D.cleaneursJour;
    const charge = id => aFaire.filter(u => etatDe(u.id).cleaneur_id === id).reduce((s, u) => s + minutesUnite(u.nature, etatDe(u.id).statut), 0);
    const maintenant = new Date(), mn = maintenant.getHours() * 60 + maintenant.getMinutes();
    if (!cl.length) return `<div class="carte"><h3>${tr(type === "hotel" ? "Répartition des chambres" : "Répartition des logements")}</h3><p class="petit">${tr("Aucun Cleaner n'est attendu aujourd'hui. Réservez votre rotation : les Cleaners apparaîtront ici et vous répartirez les chambres en un geste.")}</p>
      <a class="bouton" href="#/reserver/hospitality">${tr("Réserver les Cleaners")}</a></div>`;
    return `<div class="carte"><div class="ht-ligne"><h3>${tr(type === "hotel" ? "Répartition des chambres" : "Répartition des logements")}</h3><button type="button" class="bouton" data-ht-repartir>${tr("Répartir automatiquement")}</button></div>
        <p class="petit">${tr("Priorités et VIP d'abord, chambres d'un même étage ensemble, temps de travail équilibré. Chaque Cleaner voit ses chambres en premier dans sa tournée.")}</p></div>
      <div class="ht-grille-3">${cl.map(c => { const mes = aFaire.filter(u => etatDe(u.id).cleaneur_id === c.id), m = charge(c.id);
        return `<div class="carte"><h3>${esc(c.prenom)}</h3><p class="petit">${mes.length} ${pluriel()} · ${hm(m)} · ${tr("fin vers")} ${hm(mn + m)}</p>
          <div class="ht-liste-unites">${mes.map(u => `<span class="tampon">${esc(u.code)}${etatDe(u.id).vip ? " · VIP" : ""}</span>`).join("") || `<small>${tr(type === "hotel" ? "Aucune chambre" : "Aucun logement")}</small>`}</div></div>`; }).join("")}</div>
      <div class="carte"><h3>${tr(type === "hotel" ? "Chambre par chambre" : "Logement par logement")}</h3>${aFaire.map(u => `<div class="ht-ligne"><b>${esc(u.code)}</b><span>${tr((ETATS[etatDe(u.id).statut] || ETATS.occupe)[0])}${etatDe(u.id).vip ? " · VIP" : ""}</span>
        <select data-ht-attribuer="${u.id}" aria-label="${tr("Cleaner")} ${esc(u.code)}"><option value="">${tr("Non attribuée")}</option>${cl.map(c => `<option value="${c.id}" ${etatDe(u.id).cleaneur_id === c.id ? "selected" : ""}>${esc(c.prenom)}</option>`).join("")}</select></div>`).join("")
        || `<p class="petit">${tr("Rien à faire pour l'instant.")}</p>`}</div>`;
  }

  function vueLinge() {
    const us = chambres(); if (!us.length) return aucunLogement();
    const P = Object.fromEntries(us.map(u => [u.id, u])), etats = us.map(u => etatDe(u.id));
    const auj = besoinsLinge(etats, P, lingeHotel());
    const demain = prevision(D.sejours, us, 2, reglage("recouche_tous_les"))[1];
    const demandes = D.demandesChambre.filter(x => ["serviettes", "produits"].includes(x.type) && x.statut === "ouverte");
    const totalMinibar = {}; D.minibar.forEach(x => Object.entries(x.articles || {}).forEach(([a, q]) => { totalMinibar[a] = (totalMinibar[a] || 0) + Number(q || 0); }));
    return `<div class="ht-grille-2"><div class="carte"><h3>${tr("Linge à prévoir aujourd'hui")}</h3>
        ${auj.map(a => `<div class="ht-ligne"><span>${tr(a.nom)}</span><b>${a.quantite}</b></div>`).join("")}
        ${demain ? `<p class="petit">${tr("Demain")} : ${demain.departs} ${tr("départs")}, ${demain.recouches} ${tr("recouches")} · ${lingeHotel().map(([, nom, d, r]) => `${tr(nom)} ${demain.departs * d + demain.recouches * r}`).join(" · ")}</p>` : ""}
        <p class="petit">${tr("À commander à votre blanchisserie. Les quantités par chambre se règlent dans « Mes chambres ».")}</p></div>
      <div class="carte"><h3>${tr("Réassort demandé par les clients")}</h3>${demandes.length ? demandes.map(x => `<div class="ht-ligne"><b>${esc(P[x.unite_id]?.code || "")}</b><span>${tr(DEMANDES_CLIENT[x.type])}</span>
        <button type="button" class="bouton secondaire petit" data-ht-demande-traitee="${x.id}">${tr("Traité")}</button></div>`).join("") : `<p class="petit">${tr("Aucune demande en attente.")}</p>`}
        <p class="petit">${tr("Recouches évitées par les clients (geste écologique) sur 30 jours")} : <b>${D.historique.filter(e => e.sans_recouche).length}</b></p></div></div>
      <div class="ht-grille-2"><div class="carte"><h3>${tr("Minibar du jour")}</h3>${D.minibar.length ? D.minibar.map(x => `<div class="ht-ligne${x.facture ? " ht-fait" : ""}"><b>${esc(P[x.unite_id]?.code || "")}</b>
          <span>${Object.entries(x.articles || {}).map(([a, q]) => `${esc(tr(a))} × ${q}`).join(", ")}</span>
          <label class="case"><input type="checkbox" data-ht-facture="${x.id}" ${x.facture ? "checked" : ""}><span>${tr("Facturé")}</span></label></div>`).join("")
        : `<p class="petit">${tr("Les Cleaners relèvent le minibar à chaque départ et recouche, depuis leur tournée.")}</p>`}</div>
        <div class="carte"><h3>${tr("Total minibar du jour")}</h3>${Object.keys(totalMinibar).length ? Object.entries(totalMinibar).map(([a, q]) => `<div class="ht-ligne"><span>${esc(tr(a))}</span><b>${q}</b></div>`).join("") : `<p class="petit">${tr("Rien de relevé aujourd'hui.")}</p>`}</div></div>`;
  }

  function vueQualite() {
    const us = chambres(); if (!us.length) return aucunLogement();
    const P = Object.fromEntries(us.map(u => [u.id, u])), q = qualite(D.historique, P);
    const dus = grandMenageDus(us, reglage("grand_menage_jours"));
    const pv = D.sejours.length ? prevision(D.sejours, us, REGLES.PREVISION_JOURS, reglage("recouche_tous_les")) : [];
    const calme = pv.slice(1).sort((a, b) => a.minutes - b.minutes)[0];
    return `<div class="ht-indicateurs"><div class="carte"><small>${tr("Validées du premier coup")}</small><b>${q.premierCoup === null ? "—" : q.premierCoup + " %"}</b><small>${q.controles} ${tr("contrôles sur 30 jours")}</small></div>
        <div class="carte"><small>${tr("À refaire")}</small><b>${q.refaits}</b></div><div class="carte"><small>${tr("Écarts vus par l'IA")}</small><b>${q.ecartsIa}</b></div>
        <div class="carte"><small>${tr("Temps moyen")}</small><b>${q.dureeDepart ? q.dureeDepart + " min" : "—"}</b><small>${tr("départ")}${q.dureeRecouche ? ` · ${q.dureeRecouche} min ${tr("recouche")}` : ""}</small></div></div>
      ${Object.keys(q.parCleaner).length ? `<div class="carte"><h3>${tr("Par Cleaner")}</h3>${Object.entries(q.parCleaner).map(([id, c]) => `<div class="ht-ligne"><b>${esc(D.noms[id] || tr("Cleaner"))}</b><span>${c.faits} ${pluriel()} · ${c.faits ? Math.round(c.premier / c.faits * 100) : 0} % ${tr("du premier coup")} · ${c.refait} ${tr("à refaire")}</span></div>`).join("")}</div>` : ""}
      <div class="carte"><div class="ht-ligne"><h3>${tr("Grand ménage")}</h3><small>${tr("tous les")} ${reglage("grand_menage_jours")} ${tr("jours")}</small></div>
        ${calme ? `<p class="petit">${tr("Jour conseillé")} : <b>${new Date(calme.jour + "T12:00:00Z").toLocaleDateString(LOCALE, { weekday: "long", day: "numeric" })}</b> (${tr("le plus calme de la semaine")}).</p>` : ""}
        ${dus.length ? dus.slice(0, 30).map(x => `<div class="ht-ligne"><b>${esc(x.u.code)}</b><span>${x.depuis} ${tr("jours")}</span><button type="button" class="bouton secondaire petit" data-ht-gm-fait="${x.u.id}">${tr("Fait aujourd'hui")}</button></div>`).join("")
          : `<p class="petit">${tr(type === "hotel" ? "Aucune chambre à prévoir : tout est à jour." : "Aucun logement à prévoir : tout est à jour.")}</p>`}
        <p class="petit">${tr("Le grand ménage (literie, rideaux, plinthes, dessous des meubles) se réserve comme une prestation.")} <a href="#/reserver/hospitality">${tr("Réserver")} ›</a></p></div>`;
  }

  function aucunLogement() {
    return `<div class="carte"><b>${tr(type === "hotel" ? "Aucune chambre enregistrée" : "Aucun logement enregistré")}</b><p class="petit">${tr("Créez vos logements en une fois (un étage ou une allée), puis suivez chaque rotation logement par logement.")}</p>
      <button type="button" class="bouton" data-ht-vue="logements">${tr("Créer mes logements")}</button></div>`;
  }

  function rendre() {
    entete();
    const zone = hub.querySelector("[data-ht-contenu]");
    zone.innerHTML = { jour: vueJour, plan: vuePlan, semaine: vuePrevision, signalements: vueSignalements, equipements: vueEquipements, logements: vueLogements,
      reservations: vueReservations, repartition: vueRepartition, linge: vueLinge, qualite: vueQualite, communs: vueCommuns, edl: vueEdl, saison: vueSaison }[vueCourante]?.() || vueJour();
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
    // Hôtel nouvelle génération
    zone.querySelectorAll("[data-ht-preparer]").forEach(b => b.onclick = async () => { b.disabled = true;
      await supabase.rpc("preparer_ma_journee", { p_jour: ajouterJours(jourIso(), Number(b.dataset.htPreparer)) }).catch(() => null); await charger(); rendre(); });
    zone.querySelectorAll("[data-ht-demande-traitee]").forEach(b => b.onclick = async () => { await supabase.from("demandes_chambre").update({ statut: "traitee" }).eq("id", b.dataset.htDemandeTraitee); await charger(); rendre(); });
    zone.querySelector("[data-ht-vip]")?.addEventListener("click", () => majEtat(D.unite, { vip: !etatDe(D.unite).vip, priorite: !etatDe(D.unite).vip || etatDe(D.unite).priorite }));
    zone.querySelectorAll("[data-ht-gm], [data-ht-gm-fait]").forEach(b => b.onclick = async () => { const id = b.dataset.htGmFait || D.unite;
      await supabase.from("unites").update({ dernier_grand_menage: jourIso() }).eq("id", id); await charger(); rendre(); });
    const fs = zone.querySelector("[data-ht-sejour]");
    if (fs) fs.onsubmit = async ev => { ev.preventDefault(); const err = zone.querySelector("[data-ht-sejour-erreur]");
      if (!fs.arrivee.value || !fs.depart.value || fs.depart.value <= fs.arrivee.value) { err.textContent = tr("Le départ doit être après l'arrivée."); return; }
      const { error } = await supabase.from("sejours").insert({ client_id: moi, unite_id: fs.unite.value, arrivee: fs.arrivee.value, depart: fs.depart.value, heure_arrivee: fs.heure.value || null,
        personnes: Number(fs.personnes.value) || null, vip: fs.vip.checked, note: fs.note.value.trim().slice(0, 300) || null });
      if (error) { err.textContent = tr("La réservation n'a pas pu être enregistrée. Vérifiez les dates (120 nuits au plus)."); return; }
      await charger(); rendre(); };
    const fi = zone.querySelector("[data-ht-import]");
    if (fi) {
      fi.texte.oninput = () => { const r = lireImport(fi.texte.value, chambres()); zone.querySelector("[data-ht-import-apercu]").textContent = fi.texte.value.trim()
        ? `${r.lignes.length} ${tr("réservations lues")}${r.erreurs.length ? ` · ${tr("lignes ignorées")} : ${r.erreurs.join(", ")}` : ""}` : ""; };
      fi.onsubmit = async ev => { ev.preventDefault(); const r = lireImport(fi.texte.value, chambres()); if (!r.lignes.length) return;
        await supabase.from("sejours").insert(r.lignes.map(x => ({ ...x, client_id: moi, source: "import" }))); await charger(); rendre(); };
    }
    zone.querySelectorAll("[data-ht-sejour-retirer]").forEach(b => b.onclick = async () => { await supabase.from("sejours").delete().eq("id", b.dataset.htSejourRetirer); await charger(); rendre(); });
    zone.querySelector("[data-ht-repartir]")?.addEventListener("click", async () => {
      const aFaire = chambres().filter(u => A_FAIRE.includes(etatDe(u.id).statut)).map(u => ({ id: u.id, code: u.code, niveau: u.niveau, priorite: etatDe(u.id).priorite || etatDe(u.id).vip, minutes: minutesUnite(u.nature, etatDe(u.id).statut) }));
      const res = repartir(aFaire, D.cleaneursJour.map(c => c.id));
      await Promise.all(Object.entries(res).map(([u, c]) => supabase.from("unites_jour").update({ cleaneur_id: c }).eq("unite_id", u).eq("jour", jourIso())));
      await charger(); rendre(); });
    zone.querySelectorAll("[data-ht-attribuer]").forEach(sel => sel.onchange = () => majEtat(sel.dataset.htAttribuer, { cleaneur_id: sel.value || null }));
    zone.querySelectorAll("[data-ht-facture]").forEach(c => c.onchange = () => supabase.from("releves_minibar").update({ facture: c.checked }).eq("id", c.dataset.htFacture));
    zone.querySelector("[data-ht-cartes]")?.addEventListener("click", () => imprimerCartesChambre(chambres().concat(communs()), p.societe || ""));
    // Camping : passages, espaces communs, états des lieux, saison
    zone.querySelectorAll("[data-ht-passage]").forEach(b => b.onclick = async () => { b.disabled = true;
      await supabase.from("passages_commun").insert({ client_id: moi, unite_id: b.dataset.htPassage }); await charger(); rendre(); });
    const fc = zone.querySelector("[data-ht-commun]");
    if (fc) fc.onsubmit = async ev => { ev.preventDefault(); const nom = fc.nom.value.trim().slice(0, 40); if (!nom) return;
      await supabase.from("unites").insert({ client_id: moi, code: nom, nature: "commun", niveau: "" }); await charger(); rendre(); };
    const fe = zone.querySelector("[data-ht-edl]");
    if (fe) {
      fe.unite.onchange = () => { D.edlUnite = fe.unite.value; };
      fe.onsubmit = async ev => { ev.preventDefault();
        const pieces = Object.fromEntries(REGLES.PIECES_ETAT_DES_LIEUX.map((x, i) => [x, fe.querySelector(`input[name="piece${i}"]:checked`)?.value || "bon"]));
        const trouve = Object.fromEntries(inventaire().map(([n], i) => [n, Number(fe.querySelector(`[data-ht-inv="${i}"]`).value)]));
        const { error } = await supabase.from("etats_des_lieux").insert({ client_id: moi, unite_id: fe.unite.value, moment: fe.moment.value, pieces,
          manquants: manquants(inventaire(), trouve), remarques: fe.remarques.value.trim().slice(0, 1000) || null });
        zone.querySelector("[data-ht-edl-ok]").textContent = tr(error ? "L'état des lieux n'a pas pu être enregistré. Réessayez." : "État des lieux enregistré.");
        if (!error) { await charger(); rendre(); } };
    }
    zone.querySelectorAll("[data-ht-edl-traite]").forEach(b => b.onclick = async () => { await supabase.from("etats_des_lieux").update({ traite: true }).eq("id", b.dataset.htEdlTraite); await charger(); rendre(); });
    zone.querySelectorAll("[data-ht-saison-allee]").forEach(b => b.onclick = async () => { b.disabled = true;
      const ids = mesUnites().filter(u => (u.niveau || "—") === b.dataset.htSaisonAllee).map(u => u.id);
      await supabase.from("unites").update({ [b.dataset.k]: jourIso() }).in("id", ids); await charger(); rendre(); });
    const fr = zone.querySelector("[data-ht-reglages]");
    if (fr) fr.onsubmit = async ev => { ev.preventDefault();
      const minibar = fr.minibar ? fr.minibar.value.split(",").map(x => x.trim()).filter(Boolean).slice(0, 20) : minibarArticles();
      const inventaireLu = fr.inventaire ? fr.inventaire.value.split(",").map(x => x.split(":").map(y => y.trim())).filter(([n, q]) => n && Number(q) > 0).map(([n, q]) => [n.slice(0, 40), Math.min(99, Number(q))]).slice(0, 40) : inventaire();
      const { data } = await supabase.from("reglages_hotel").upsert({ client_id: moi, recouche_tous_les: Number(fr.recouche.value), grand_menage_jours: Math.min(365, Math.max(15, Number(fr.gm.value) || REGLES.GRAND_MENAGE_JOURS)),
        rapport_matin: fr.rapport.checked, articles: { ...(D.reglages?.articles || {}), minibar, inventaire: inventaireLu, passage_heures: Math.min(24, Math.max(1, Number(fr.passage.value) || REGLES.PASSAGE_COMMUNS_HEURES)) },
        maj_le: new Date().toISOString() }).select().maybeSingle();
      D.reglages = data || D.reglages; zone.querySelector("[data-ht-reglages-ok]").textContent = tr("Enregistré."); };
  }

  hub.querySelectorAll("[data-ht-type]").forEach(b => b.onclick = () => { type = b.dataset.htType; garder(CLE_TYPE, type); D.unite = null; rendre(); });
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
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "demandes_chambre", filter: `client_id=eq.${moi}` }, ({ new: n }) => {
        D.demandesChambre.unshift(n); annoncerDemande(parId()[n.unite_id], n.type); if (document.body.contains(hub)) rendre(); })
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

/** Annonce d'une demande faite par un client avec la carte de chambre. */
function annoncerDemande(u, typeDemande) {
  if (!u) return;
  const a = document.createElement("div"); a.className = "ht-annonce"; a.setAttribute("role", "status");
  a.innerHTML = `${icone("cloche")} <b>${esc(u.code)}</b> <span>${tr(DEMANDES_CLIENT[typeDemande] || "")}</span>`;
  document.body.appendChild(a); setTimeout(() => a.remove(), 9000);
}

/* ------------------------------------------------------------------ Carte de chambre (le client de l'hôtel, sans compte) */
const lienChambre = u => `${location.origin}/#/chambre/${u.jeton}`;
function imprimerCartesChambre(unites, societe) {
  const f = window.open("", "_blank"); if (!f) return;
  const textes = [["Scannez pour demander le ménage, des serviettes ou signaler un problème.", "fr"], ["Scan to request cleaning, fresh towels or report a problem.", "en"],
    ["Scansiona per chiedere la pulizia, asciugamani puliti o segnalare un problema.", "it"], ["Escanee para pedir la limpieza, toallas limpias o avisar de un problema.", "es"]];
  f.document.write(`<!doctype html><html lang="fr"><meta charset="utf-8"><title>${esc(societe)}</title>
    <style>body{font-family:system-ui,sans-serif;display:grid;grid-template-columns:repeat(2,1fr);gap:16px;padding:20px}div{border:1px solid #ccc;border-radius:14px;padding:16px;text-align:center;break-inside:avoid}svg{width:170px;height:170px}b{display:block;font-size:30px;margin:4px 0}p{margin:3px 0;font-size:11px;color:#333}</style>
    ${unites.filter(u => u.jeton).map(u => `<div><small>${esc(societe)}</small><b>${esc(u.code)}</b>${qrSvg(lienChambre(u), 170)}${textes.map(([t]) => `<p>${esc(t)}</p>`).join("")}</div>`).join("")}
    <script>setTimeout(()=>print(),600)<\/script></html>`);
  f.document.close();
}

/** #/chambre/<jeton> : page du client de l'hôtel (QR code de la chambre). Aucune donnée personnelle demandée. */
export async function pageChambre(vue, jeton) {
  const { data } = await supabase.rpc("chambre_publique", { p_jeton: String(jeton || "") }).catch(() => ({ data: null }));
  if (!data) { vue.innerHTML = `<section class="bloc"><div class="etroit"><div class="carte"><b>${tr("Carte de chambre introuvable")}</b><p class="petit">${tr("Demandez à la réception.")}</p></div></div></section>`; traduire(vue); return; }
  // Bloc sanitaire ou espace commun : « à nettoyer » et « papier ou savon manquant » ; chambre ou logement : les demandes habituelles.
  const commun = data.nature === "commun", chambre = ["chambre", "suite"].includes(data.nature);
  const choix = commun ? [["menage", "menage", "À nettoyer"], ["produits", "ajouter", "Papier ou savon manquant"]] : [["menage", "menage", "Faire le ménage maintenant"], ["pas_menage", "feuille", "Pas de ménage aujourd'hui (geste écologique)"], ["npd", "cadenas", "Ne pas déranger"],
    ["serviettes", "logement", "Serviettes propres"], ["produits", "ajouter", "Produits d'accueil"]];
  vue.innerHTML = `<section class="bloc"><div class="etroit ht-chambre-publique">
    <div class="ht-langues" role="group" aria-label="Langue · Language · Lingua · Idioma">${Object.entries(LANGUES).map(([l, x]) => `<button type="button" class="${l === langue ? "choisi" : ""}" data-ht-langue="${l}" aria-label="${x.nom}">${x.drapeau}<span>${x.nom}</span></button>`).join("")}</div>
    <span class="surtitre">${esc(data.etablissement)}</span><h1>${commun ? esc(data.code) : `${tr(chambre ? "Chambre" : "Logement")} ${esc(data.code)}`}</h1>
    <p class="petit">${tr("Votre demande arrive directement à la réception, dans votre langue. Aucun compte n'est nécessaire.")}</p>
    <div class="ht-choix-chambre">${choix.map(([t, ic, n]) => `<button type="button" class="carte" data-ht-demande="${t}">${icone(ic === "menage" ? "logement" : ic === "feuille" ? "valide" : ic)}<b>${tr(n)}</b></button>`).join("")}</div>
    <div class="carte"><b>${tr(chambre ? "Un problème dans la chambre ?" : commun ? "Un problème ici ?" : "Un problème dans le logement ?")}</b><textarea data-ht-probleme rows="3" maxlength="500" aria-label="${tr("Problème")}"></textarea>
      <button type="button" class="bouton" data-ht-demande="probleme">${tr("Envoyer à la réception")}</button></div>
    <p class="note" data-ht-chambre-ok hidden></p></div></section>`;
  traduire(vue);
  vue.querySelectorAll("[data-ht-langue]").forEach(b => b.onclick = () => choisirLangue(b.dataset.htLangue));
  vue.querySelectorAll("[data-ht-demande]").forEach(b => b.onclick = async () => {
    const t = b.dataset.htDemande, texte = t === "probleme" ? vue.querySelector("[data-ht-probleme]").value.trim() : null, m = vue.querySelector("[data-ht-chambre-ok]");
    if (t === "probleme" && (!texte || texte.length < 2)) { m.hidden = false; m.className = "erreur"; m.textContent = tr("Décrivez le problème en quelques mots."); return; }
    b.disabled = true;
    const { data: r } = await supabase.rpc("demander_chambre", { p_jeton: String(jeton), p_type: t, p_texte: texte, p_langue: langue || "fr" }).catch(() => ({ data: null }));
    b.disabled = false; m.hidden = false;
    m.className = r === "ok" ? "note" : "erreur";
    m.textContent = tr(r === "ok" ? "C'est transmis à la réception. Merci !" : r === "trop" ? "Beaucoup de demandes aujourd'hui : adressez-vous à la réception." : "La demande n'a pas pu être envoyée. Adressez-vous à la réception.");
    if (r === "ok" && t === "probleme") vue.querySelector("[data-ht-probleme]").value = "";
  });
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
  const [u, e, rg, dm, moiS] = await Promise.all([supabase.from("unites").select("*").eq("client_id", etab).eq("actif", true).order("code"), supabase.from("unites_jour").select("*").eq("client_id", etab).eq("jour", jourIso()),
    supabase.from("reglages_hotel").select("articles").eq("client_id", etab).maybeSingle(), supabase.from("demandes_chambre").select("*").eq("client_id", etab).eq("statut", "ouverte"),
    supabase.auth.getUser()]);
  const unites = u.data || [], etats = e.data || [], demandes = dm.data || [], moi = moiS?.data?.user?.id;
  const minibar = rg?.data?.articles?.minibar?.length ? rg.data.articles.minibar : REGLES.MINIBAR_HOTEL;
  const etatDe = id => etats.find(x => x.unite_id === id) || { statut: "occupe" };
  // Mes chambres (répartition de la réception) d'abord, puis priorités et VIP, puis heure d'arrivée.
  const communsT = unites.filter(x => x.nature === "commun");
  const inventaireT = rg?.data?.articles?.inventaire?.length ? rg.data.articles.inventaire : REGLES.INVENTAIRE_LOGEMENT;
  let tournee = unites.filter(x => x.nature !== "commun" && (A_FAIRE.includes(etatDe(x.id).statut) || etatDe(x.id).statut === "npd")).sort((a, b) => (Number(etatDe(a.id).statut === "npd") - Number(etatDe(b.id).statut === "npd")) || (Number(etatDe(b.id).cleaneur_id === moi) - Number(etatDe(a.id).cleaneur_id === moi))
    || (Number(etatDe(b.id).priorite || etatDe(b.id).vip) - Number(etatDe(a.id).priorite || etatDe(a.id).vip)) || String(etatDe(a.id).arrivee || "99").localeCompare(String(etatDe(b.id).arrivee || "99")) || a.code.localeCompare(b.code, undefined, { numeric: true }));
  // Camping : tournée à pied, allée par allée en serpentin ; mes logements d'abord, « ne pas déranger » à la fin.
  if (!tournee.some(x => ["chambre", "suite"].includes(x.nature))) {
    const groupe = x => (etatDe(x.id).statut === "npd" ? 2 : etatDe(x.id).cleaneur_id === moi ? 0 : 1);
    tournee = [0, 1, 2].flatMap(g => ordreTournee(tournee.filter(x => groupe(x) === g), etatDe));
  }
  let courante = uniteVoulue ? unites.find(x => x.id === uniteVoulue) : null;
  const rendreT = () => {
    const ec = courante ? etatDe(courante.id) : null;
    vue.innerHTML = `<section class="bloc"><div class="etroit ht-tournee">
      <span class="surtitre">${tr("Ma tournée")}</span><h1>${courante ? `${tr("Logement")} ${esc(courante.code)}` : `${tournee.length} ${tr("logements à faire")}`}</h1>
      ${!courante ? `${"BarcodeDetector" in window ? `<button type="button" class="bouton plein" data-ht-scan>${icone("recherche")} ${tr("Scanner le code de la porte")}</button><video data-ht-video playsinline muted hidden></video>` : ""}
        ${tournee.map(x => `<button type="button" class="carte ht-ligne ht-ligne-tournee" data-ht-choisir="${x.id}"><b>${esc(x.code)}</b><span>${tr((NATURES[x.nature] || NATURES.chambre)[0])}</span>
          ${etatDe(x.id).cleaneur_id === moi ? `<span class="ht-pastille" style="background:#0596C4;color:#fff">${tr("Pour moi")}</span>` : ""}
          ${etatDe(x.id).vip ? `<span class="ht-pastille" style="background:#0B2F33;color:#FFD98A">VIP</span>` : etatDe(x.id).priorite ? `<span class="ht-pastille" style="background:#FFB35C;color:#0B2F33">${tr("Priorité")}</span>` : ""}${etatDe(x.id).statut === "npd" ? `<small>${tr("Ne pas déranger")}${etatDe(x.id).repasser_a ? ` · ${tr("repasser vers")} ${heureCourte(etatDe(x.id).repasser_a)}` : ""}</small>` : ""}${etatDe(x.id).arrivee ? `<small>${tr("Arrivée")} ${heureCourte(etatDe(x.id).arrivee)}</small>` : ""}</button>`).join("") || `<p class="petit">${tr("Rien à faire pour l'instant.")}</p>`}
        ${communsT.length ? `<div class="carte"><b>${tr("Sanitaires et communs")}</b><p class="petit">${tr("Pointez chaque passage : l'accueil voit l'heure du dernier nettoyage.")}</p>
          ${communsT.map(c => `<div class="ht-ligne"><b>${esc(c.code)}</b>${demandes.filter(d => d.unite_id === c.id).map(d => `<small>${tr(d.type === "menage" ? "À nettoyer" : d.type === "produits" ? "Papier ou savon manquant" : "Problème signalé")}</small>`).join("")}
            <label class="case"><input type="checkbox" data-ht-reassort="${c.id}"><span>${tr("Réassort fait")}</span></label>
            <button type="button" class="bouton secondaire petit" data-ht-passage-t="${c.id}">${tr("Passage fait")}</button></div>`).join("")}<p class="petit" data-ht-passage-ok></p></div>` : ""}`
      : `<div class="carte">${courante.preferences ? `<p><b>${tr("Préférences")} :</b> ${esc(courante.preferences)}</p>` : ""}<p class="petit">${tr("État")} : ${tr((ETATS[ec.statut] || ETATS.occupe)[0])}</p>
          ${ec.vip ? `<p><b>VIP</b> · ${tr("soin particulier : chambre parfaite.")}</p>` : ""}
          ${demandes.filter(d => d.unite_id === courante.id).map(d => `<p class="petit"><b>${tr(DEMANDES_CLIENT[d.type])}</b>${d.texte ? ` · « ${esc(d.texte)} »` : ""}</p>`).join("")}
          ${["depart", "libere", "recouche", "npd"].includes(ec.statut) ? `<button type="button" class="bouton plein" data-ht-commencer>${tr("Je commence")}</button>
            ${ec.statut === "npd" ? "" : `<button type="button" class="bouton secondaire plein" data-ht-npd>${tr("Ne pas déranger : je repasse plus tard")}</button>`}` : ""}
          ${ec.statut === "npd" && ec.repasser_a ? `<p class="petit">${tr("Repasser vers")} ${heureCourte(ec.repasser_a)}</p>` : ""}
          ${ec.statut === "en_cours" ? `<label class="bouton plein" style="text-align:center">${icone("photo")} ${tr("Photo du logement terminé")}<input type="file" accept="image/*" capture="environment" hidden data-ht-photo></label>` : ""}
          <p class="petit" data-ht-ia></p></div>
        ${["chambre", "suite"].includes(courante.nature) ? `<form class="carte ht-form-v" data-ht-minibar><b>${tr("Minibar")}</b><p class="petit">${tr("Indiquez ce qui a été consommé : la réception le facture au client.")}</p>
          <div class="ht-minibar">${minibar.map((a, i) => `<label class="champ"><span>${esc(tr(a))}</span><input type="number" min="0" max="20" value="0" data-ht-mb="${i}"></label>`).join("")}</div>
          <button class="bouton secondaire">${tr("Envoyer le relevé")}</button><p class="petit" data-ht-mb-ok></p></form>`
          : `<form class="carte ht-form-v" data-ht-edl-t><b>${tr("État des lieux et inventaire")}</b><p class="petit">${tr("Au départ du client : pièce par pièce, puis ce qui manque. L'accueil le voit aussitôt.")}</p>
          ${REGLES.PIECES_ETAT_DES_LIEUX.map((x, i) => `<div class="ht-edl-piece"><span>${tr(x)}</span><span class="ht-puces">${[["bon", "Bon"], ["use", "Usé"], ["abime", "Abîmé"]].map(([v, n]) =>
            `<label><input type="radio" name="tp${i}" value="${v}" ${v === "bon" ? "checked" : ""}><span>${tr(n)}</span></label>`).join("")}</span></div>`).join("")}
          <div class="ht-minibar">${inventaireT.map(([n, q], i) => `<label class="champ"><span>${esc(tr(n))} (${q})</span><input type="number" min="0" max="99" value="${q}" data-ht-inv-t="${i}"></label>`).join("")}</div>
          <textarea name="remarques" rows="2" maxlength="1000" aria-label="${tr("Remarques")}" placeholder="${tr("Remarques")}"></textarea>
          <button class="bouton secondaire">${tr("Enregistrer l'état des lieux")}</button><p class="petit" data-ht-edl-t-ok></p></form>`}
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
    vue.querySelector("[data-ht-npd]")?.addEventListener("click", async () => { const { data } = await supabase.rpc("avancer_unite", { p_unite: courante.id, p_statut: "npd" });
      if (data === "ok") { const x = etats.find(y => y.unite_id === courante.id); if (x) x.statut = "npd"; courante = null; } rendreT(); });
    vue.querySelectorAll("[data-ht-passage-t]").forEach(b => b.onclick = async () => { b.disabled = true;
      const { error } = await supabase.from("passages_commun").insert({ client_id: etab, unite_id: b.dataset.htPassageT, cree_par: moi, reassort: !!vue.querySelector(`[data-ht-reassort="${b.dataset.htPassageT}"]`)?.checked });
      vue.querySelector("[data-ht-passage-ok]").textContent = tr(error ? "Le passage n'a pas pu être enregistré. Réessayez." : "Passage enregistré."); b.disabled = false; });
    const fet = vue.querySelector("[data-ht-edl-t]");
    if (fet) fet.onsubmit = async ev => { ev.preventDefault();
      const pieces = Object.fromEntries(REGLES.PIECES_ETAT_DES_LIEUX.map((x, i) => [x, fet.querySelector(`input[name="tp${i}"]:checked`)?.value || "bon"]));
      const trouve = Object.fromEntries(inventaireT.map(([n], i) => [n, Number(fet.querySelector(`[data-ht-inv-t="${i}"]`).value)]));
      const { error } = await supabase.from("etats_des_lieux").insert({ client_id: etab, unite_id: courante.id, moment: "sortie", pieces, manquants: manquants(inventaireT, trouve),
        remarques: fet.remarques.value.trim().slice(0, 1000) || null, cree_par: moi });
      fet.querySelector("[data-ht-edl-t-ok]").textContent = tr(error ? "L'état des lieux n'a pas pu être enregistré. Réessayez." : "État des lieux enregistré."); };
    const fmb = vue.querySelector("[data-ht-minibar]");
    if (fmb) fmb.onsubmit = async ev => { ev.preventDefault();
      const articles = Object.fromEntries([...fmb.querySelectorAll("[data-ht-mb]")].map(c => [minibar[Number(c.dataset.htMb)], Math.min(20, Math.max(0, Number(c.value) || 0))]).filter(([, q]) => q > 0));
      const okm = fmb.querySelector("[data-ht-mb-ok]");
      if (!Object.keys(articles).length) { okm.textContent = tr("Rien de consommé : rien à envoyer."); return; }
      const { error } = await supabase.from("releves_minibar").insert({ client_id: etab, unite_id: courante.id, articles, cree_par: moi });
      okm.textContent = tr(error ? "Le relevé n'a pas pu être envoyé. Réessayez." : "Relevé envoyé à la réception."); if (!error) fmb.reset(); };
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
