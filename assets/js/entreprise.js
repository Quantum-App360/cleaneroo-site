// Espace « Entreprise de nettoyage » (24/12/2026, Michael : « un espace vraiment pro ») : calculs sans affichage, testés dans tests.html.
// Suggestion d'intervenant, absences, missions à réattribuer, état des documents de l'entreprise. Utilisé par societe.js.
// Base : outils/base-entreprise-nettoyage.sql (absences_salaries, habitues_societe). Le gérant décide toujours : rien n'est attribué tout seul.

const jourDe = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
const ACTIVES = ["CONFIRMEE", "EN_ROUTE", "SUR_PLACE", "EN_COURS"];

/** Absence d'un intervenant ce jour-là (jour au format AAAA-MM-JJ) : l'absence trouvée, sinon null. */
export function absenceDe(membreId, jour, absences = []) {
  return absences.find(a => a.membre_id === membreId && a.debut <= jour && a.fin >= jour) || null;
}

/** Intervenants d'une mission (chef d'équipe et équipiers). */
export const intervenantsDe = m => [m.chef_id, ...(m.equipiers || [])].filter(Boolean);

/** Deux missions se chevauchent-elles dans le temps ? (créneau + durée ; 30 min de trajet entre deux). */
export function chevauche(a, b, trajetMin = 30) {
  if (!a.creneau || !b.creneau) return false;
  const da = new Date(a.creneau).getTime(), db = new Date(b.creneau).getTime();
  const fa = da + ((a.duree_min || 120) + trajetMin) * 60000, fb = db + ((b.duree_min || 120) + trajetMin) * 60000;
  return da < fb && db < fa;
}

/** Missions à venir dont un intervenant est absent ce jour-là : à réattribuer. */
export function missionsAReattribuer(missions = [], absences = []) {
  return missions.filter(m => ACTIVES.includes(m.statut) && m.creneau)
    .map(m => ({ mission: m, absents: intervenantsDe(m).filter(id => absenceDe(id, jourDe(m.creneau), absences)) }))
    .filter(x => x.absents.length);
}

/**
 * Intervenants proposés pour une mission, du plus adapté au moins adapté. Chaque candidat : { membre_id, prenom, possible, raisons }.
 * Écartés (possible = false) : absent ce jour-là, déjà en mission au même moment, formation exigée manquante.
 * Points : intervenant habituel du client, journée libre ou peu chargée.
 */
export function suggererIntervenants({ mission, candidats = [], missions = [], absences = [], habituel = null, secteurs = {} }) {
  const jour = mission.creneau ? jourDe(mission.creneau) : null;
  const exigees = mission.formations_exigees || [];
  return candidats.map(c => {
    const raisons = [];
    let possible = true, score = 0;
    if (jour && absenceDe(c.membre_id, jour, absences)) { possible = false; raisons.push("Absent ce jour-là"); }
    if (exigees.length && !exigees.every(id => (c.formations || []).includes(id))) { possible = false; raisons.push("Formation exigée manquante"); }
    const autres = missions.filter(m => m.reference !== mission.reference && ACTIVES.includes(m.statut) && intervenantsDe(m).includes(c.membre_id));
    if (autres.some(m => chevauche(m, mission))) { possible = false; raisons.push("Déjà en mission à cette heure"); }
    if (habituel && habituel === c.membre_id) { score += 50; raisons.push("Intervenant habituel du client"); }
    if (possible && dansSecteur(secteurs[c.membre_id], mission)) { score += 15; raisons.push("Dans son secteur"); }
    const duJour = jour ? autres.filter(m => m.creneau && jourDe(m.creneau) === jour).length : 0;
    if (possible) {
      if (duJour === 0) { score += 10; raisons.push("Journée libre"); }
      else { score -= 5 * duJour; raisons.push(duJour === 1 ? "1 autre mission ce jour-là" : `${duJour} autres missions ce jour-là`); }
    }
    return { membre_id: c.membre_id, prenom: c.prenom, possible, score: possible ? score : -1000, raisons };
  }).sort((a, b) => b.score - a.score || String(a.prenom).localeCompare(String(b.prenom)));
}

/** Documents de l'entreprise suivis (pièces du dossier du gérant), avec leur durée de validité quand la pièce n'en indique pas. */
export const DOCUMENTS_ENTREPRISE = [
  ["siret", "Kbis ou avis de situation INSEE", 90],
  ["urssaf", "Attestation de vigilance URSSAF", 180],
  ["rc_pro", "Assurance responsabilité civile professionnelle", 365],
];

/** État d'une pièce : manquante, à renouveler (dans 30 jours ou moins), expirée, ou valable ; avec sa date de fin. */
export function etatDocument(doc, dureeJours, aujourdhui = new Date()) {
  if (!doc || doc.statut === "REFUSE") return { etat: "manquant", fin: null };
  const fin = doc.expire_le ? new Date(doc.expire_le) : new Date(new Date(doc.cree_le).getTime() + dureeJours * 864e5);
  const reste = Math.floor((fin - aujourdhui) / 864e5);
  return { etat: reste < 0 ? "expire" : reste <= 30 ? "bientot" : "valable", fin: jourDe(fin), reste };
}

/** Qualité d'un intervenant (ligne de qualite_societe) : ponctualité en %, et s'il mérite d'être accompagné (formation, échange). */
export function lectureQualite(l) {
  const ponctualite = l.avec_arrivee ? Math.round(l.a_l_heure * 100 / l.avec_arrivee) : null;
  const raisons = [];
  if (l.note != null && Number(l.note) < 4) raisons.push("Note moyenne sous 4");
  if ((l.avis_bas || 0) >= 2) raisons.push("Plusieurs avis de 3 ou moins");
  if ((l.reclamations || 0) > 0) raisons.push("Réclamation de client");
  if (ponctualite != null && ponctualite < 80) raisons.push("Arrivées en retard");
  return { ponctualite, accompagner: raisons.length > 0, raisons };
}

/* ------------------------------------------------------------------ Suite (24/12/2026, Michael : « Applique tout ») */

const sansAccents = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Secteur d'un intervenant (« Gap, Tallard, 05 ») : la mission y est-elle ? Ville exacte, ou début du code postal (2 chiffres ou plus). */
export function dansSecteur(secteur, mission) {
  if (!secteur || !mission) return false;
  const ville = sansAccents(mission.ville), cp = String(mission.code_postal || "");
  return String(secteur).split(/[,;\n]+/).map(x => x.trim()).filter(Boolean).some(x => /^\d{2,5}$/.test(x) ? cp.startsWith(x) : sansAccents(x) === ville);
}

/**
 * Remplacement en un clic : pour chaque mission touchée par une absence, le remplaçant conseillé (ou null s'il n'y en a pas).
 * Chef absent → le remplaçant devient chef ; équipier absent → il est retiré et le remplaçant le remplace. Le gérant valide.
 */
export function remplacements({ missions = [], absences = [], candidats = [], habitues = [], secteurs = {} }) {
  return missionsAReattribuer(missions, absences).map(({ mission, absents }) => {
    const dejaLa = intervenantsDe(mission).filter(id => !absents.includes(id));
    const libres = candidats.filter(c => !dejaLa.includes(c.membre_id));
    const habituel = habitues.find(h => h.reference === mission.reference)?.membre_id || null;
    const choix = suggererIntervenants({ mission, candidats: libres, missions, absences, habituel, secteurs }).find(x => x.possible) || null;
    const chefAbsent = absents.includes(mission.chef_id);
    let chef = mission.chef_id, equipiers = (mission.equipiers || []).filter(id => !absents.includes(id));
    if (chefAbsent) { chef = choix?.membre_id || equipiers[0] || null; equipiers = equipiers.filter(id => id !== chef); }
    else if (choix) equipiers = [...equipiers, choix.membre_id];
    return { mission, absents, remplacant: choix, chef, equipiers };
  });
}

const ACTIVES_PLUS = ["CONFIRMEE", "EN_ROUTE", "SUR_PLACE", "EN_COURS"];
/** Chiffre d'affaires prévu sur les 30 prochains jours (missions confirmées, en centimes). */
export function prevision30(missions = [], maintenant = new Date()) {
  const fin = maintenant.getTime() + 30 * 864e5;
  return missions.filter(m => ACTIVES_PLUS.includes(m.statut) && m.creneau && new Date(m.creneau).getTime() >= maintenant.getTime() - 3 * 3600e3 && new Date(m.creneau).getTime() <= fin)
    .reduce((t, m) => t + (m.estimation_c || 0), 0);
}

/** Taux d'occupation d'un intervenant sur les 7 prochains jours : heures prévues ÷ heures habituelles (null si non renseignées). */
export function occupation(membreId, missions = [], heuresSemaine = null, maintenant = new Date()) {
  const fin = maintenant.getTime() + 7 * 864e5;
  const minutes = missions.filter(m => ACTIVES_PLUS.includes(m.statut) && m.creneau && intervenantsDe(m).includes(membreId)
    && new Date(m.creneau).getTime() >= maintenant.getTime() && new Date(m.creneau).getTime() <= fin).reduce((t, m) => t + (m.duree_min || 120), 0);
  const heures = Math.round(minutes / 6) / 10;
  return { heures, taux: heuresSemaine ? Math.round(heures * 100 / Number(heuresSemaine)) : null };
}

/** Fichier CSV (point-virgule, pour Excel en français), avec l'en-tête ; les montants en euros avec une virgule. */
export function versCsv(entetes, lignes) {
  const cellule = v => { const t = v == null ? "" : String(v); return /[;"\n\r]/.test(t) || /^[=+\-@]/.test(t) ? `"${(/^[=+\-@]/.test(t) ? "'" : "") + t.replace(/"/g, '""')}"` : t; };
  return "\ufeff" + [entetes, ...lignes].map(l => l.map(cellule).join(";")).join("\r\n");
}
export const centimesEnEuros = c => c == null ? "" : (c / 100).toFixed(2).replace(".", ",");

/** Points vérifiés par le chef d'équipe sur le compte rendu d'une mission (contrôle interne de l'entreprise). */
export const POINTS_CONTROLE = [
  ["photos", "Photos avant et après nettes, de chaque pièce"],
  ["taches", "Toutes les tâches prévues sont faites"],
  ["finitions", "Finitions soignées (sols, vitres, surfaces)"],
  ["materiel", "Matériel et produits rangés, rien d'oublié"],
  ["horaires", "Horaires et durée respectés"],
];

/** Articles du stock arrivés au seuil (ou en dessous). */
export const stockBas = (articles = []) => articles.filter(a => Number(a.quantite) <= Number(a.seuil));
