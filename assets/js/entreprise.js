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
export function suggererIntervenants({ mission, candidats = [], missions = [], absences = [], habituel = null }) {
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
