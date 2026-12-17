/* Emploi CESU (1er décembre 2026, prompt-site-espace-cesu.md, parties 3 et 4) : fonctions pures, sans accès au serveur,
   utilisées par les pages et par tests.html. Tout en centimes entiers ; « arrondi » = au centime le plus proche, le demi vers le haut.
   Le serveur refait les mêmes contrôles (outils/base-cesu.sql : cesu_plancher_net_c, cesu_eligible). */
import { REGLES } from "./regles.js";

/** Arrondi de num / den au plus proche, le demi vers le haut (entiers positifs). */
export const arrondiDiv = (num, den) => Math.floor((2 * num + den) / (2 * den));
const plafondDiv = (num, den) => Math.floor((num + den - 1) / den);

/** Salaire minimum brut (centimes par heure, hors congés payés) : minimum conventionnel du niveau, jamais sous le Smic. */
export function cesuPlancherBrutC(niveau = REGLES.CESU_NIVEAU_DEFAUT, R = REGLES) {
  return Math.max(R.CESU_MINIMA_BRUT_C[niveau] ?? R.CESU_MINIMA_BRUT_C[R.CESU_NIVEAU_DEFAUT], R.CESU_SMIC_BRUT_C);
}

/** Plancher net par heure, congés payés compris : estimation prudente, arrondie au centime supérieur. */
export function cesuPlancherNetC(niveau = REGLES.CESU_NIVEAU_DEFAUT, R = REGLES) {
  return plafondDiv(cesuPlancherBrutC(niveau, R) * (100 + R.CESU_CP_PCT) * (1000 - R.CESU_TAUX_SALARIAL_PM), 100 * 1000);
}

/** Pour un salaire net convenu par heure (congés payés compris) : brut, part patronale, coût, cotisations, crédit d'impôt estimés. */
export function cesuHeure(netC, R = REGLES, cp = "") {
  const brutC = arrondiDiv(netC * 1000, 1000 - R.CESU_TAUX_SALARIAL_PM);
  const patronalC = Math.max(0, arrondiDiv(brutC * R.CESU_TAUX_PATRONAL_PM, 1000) - cesuDeductionC(cp, R));
  const coutC = brutC + patronalC;
  const creditC = arrondiDiv(coutC, 2);
  return { netC, brutC, patronalC, coutC, cotisationsC: coutC - netC, creditC, apresCreditC: coutC - creditC };
}

/* Outre-mer (17/12/2026) : même règle que cesu_territoire / cesu_territoire_ok côté serveur.
 * CESU : métropole, Guadeloupe, Martinique, Guyane, La Réunion. TESE : les mêmes plus Saint-Martin.
 * Pas encore : Mayotte, Saint-Barthélemy, Saint-Pierre-et-Miquelon (et Saint-Martin pour le CESU), à vérifier auprès de l'Urssaf. */
export function cesuTerritoire(cp) {
  const c = String(cp || "").replace(/\s/g, "");
  if (!/^\d{5}$/.test(c)) return null;
  if (c === "97133") return "saint-barthelemy";
  if (c === "97150") return "saint-martin";
  return { 971: "guadeloupe", 972: "martinique", 973: "guyane", 974: "reunion", 975: "saint-pierre-et-miquelon", 976: "mayotte" }[c.slice(0, 3)]
    || (/^9[78]/.test(c) ? "autre" : "metropole");
}
const DROM = ["guadeloupe", "martinique", "guyane", "reunion"];
export const cesuTerritoireOk = (cp, dispositif = "cesu") =>
  [...(dispositif === "tese" ? ["metropole", ...DROM, "saint-martin"] : ["metropole", ...DROM])].includes(cesuTerritoire(cp));
/** Déduction patronale par heure : 2 € en métropole, 3,70 € dans les DROM. */
export const cesuDeductionC = (cp, R = REGLES) => DROM.includes(cesuTerritoire(cp)) ? R.CESU_DEDUCTION_PATRONALE_DROM_C : R.CESU_DEDUCTION_PATRONALE_C;

/** Semaines par an selon le rythme : chaque semaine (52) ou une semaine sur deux (26). */
export const cesuSemainesAn = rythme => (rythme === "quinzaine" ? 26 : 52);

/** Minutes par mois : minutes par semaine × 52 / 12 (ou × 26 / 12). */
export const cesuMinutesMois = (minutesSemaine, rythme = "semaine") => minutesSemaine * cesuSemainesAn(rythme) / 12;

/** Montants d'un mois moyen pour un salaire net par heure et un besoin hebdomadaire. */
export function cesuMois(netC, minutesSemaine, rythme = "semaine", R = REGLES, cp = "") {
  const h = cesuHeure(netC, R, cp);
  const parAn = minutesSemaine * cesuSemainesAn(rythme);      // minutes par an ; montant du mois = horaire × parAn / (12 × 60)
  const mois = horaireC => arrondiDiv(horaireC * parAn, 720);
  const netMoisC = mois(netC), coutMoisC = mois(h.coutC);
  const creditMoisC = arrondiDiv(coutMoisC, 2);
  return { minutesMois: parAn / 12, netC: netMoisC, coutC: coutMoisC, cotisationsC: coutMoisC - netMoisC, creditC: creditMoisC,
    apresCreditC: coutMoisC - creditMoisC, fraisC: mois(R.CESU_FRAIS_SERVICE_HEURE_C) };
}

/** Récapitulatif d'un mois réel (partie 8.2) : heures effectuées et heures dues non travaillées, en minutes.
 *  Les frais de service ne portent que sur les heures effectuées. */
export function cesuRecap({ netC, minutesEffectuees = 0, minutesDues = 0 }, R = REGLES) {
  const h = cesuHeure(netC, R), total = minutesEffectuees + minutesDues;
  const netTotalC = arrondiDiv(netC * total, 60), coutC = arrondiDiv(h.coutC * total, 60);
  return { minutesTotal: total, netTotalC, coutC, cotisationsC: coutC - netTotalC, creditC: arrondiDiv(coutC, 2),
    fraisC: arrondiDiv(R.CESU_FRAIS_SERVICE_HEURE_C * minutesEffectuees, 60) };
}

/** Un salaire net proposé ou demandé est-il au moins égal au plancher ? */
export const cesuSalaireValide = (netC, niveau = REGLES.CESU_NIVEAU_DEFAUT, R = REGLES) =>
  Number.isInteger(netC) && netC >= cesuPlancherNetC(niveau, R);

/** Éligibilité d'une demande au CESU (partie 3). { ok: true } ou { ok: false, motif }. */
export function cesuEligible({ ouvert = true, rubriqueId, formuleId, espacePersonnel, usageLogement, minutesSemaine } = {}, R = REGLES) {
  if (!ouvert) return { ok: false, motif: "coupe" };
  if (!espacePersonnel) return { ok: false, motif: "pas_particulier" };
  const vitres = rubriqueId === "windows" && R.CESU_VITRES;
  if (rubriqueId !== "home" && !vitres) return { ok: false, motif: "rubrique" };
  if (formuleId !== "regulier" && !(formuleId === "ponctuel" && R.CESU_PONCTUEL)) return { ok: false, motif: "formule" };
  if (!["principale", "secondaire"].includes(usageLogement)) return { ok: false, motif: "usage_logement" };
  const m = Number(minutesSemaine);
  if (!Number.isInteger(m) || m < R.CESU_SEMAINE_MIN_MINUTES || m > R.CESU_SEMAINE_MAX_MINUTES || m % R.CESU_SEMAINE_PAS_MINUTES) return { ok: false, motif: "heures" };
  return { ok: true };
}

/** Message de 13 ou 15 chiffres à la suite (numéro de sécurité sociale) : jamais envoyé dans une conversation CESU.
 *  Les espaces, points et tirets entre les chiffres sont ignorés. */
export function cesuContientNumeroSecu(texte = "") {
  const t = String(texte).replace(/(\d)[\s.\-]+(?=\d)/g, "$1");
  return /(^|\D)(\d{13}|\d{15})(?!\d)/.test(t);
}

/** Tâches proposées dans une offre (partie 7.2) et dans le profil d'emploi du salarié (6.1). */
export const CESU_TACHES = [
  ["sols", "Sols (aspirateur et lavage)"], ["poussieres", "Poussières et surfaces"], ["cuisine", "Cuisine"],
  ["salle_de_bain", "Salle de bain et WC"], ["lits", "Lits et changement des draps"], ["vaisselle", "Vaisselle"],
  ["lessive", "Lessive et pliage"], ["repassage", "Repassage"], ["vitres", "Vitres accessibles sans escabeau"], ["rangement", "Rangement courant"],
];
export const CESU_JOURS = [["lun", "Lundi"], ["mar", "Mardi"], ["mer", "Mercredi"], ["jeu", "Jeudi"], ["ven", "Vendredi"], ["sam", "Samedi"]];
export const CESU_MOMENTS = [["matin", "Matin"], ["midi", "Début d'après-midi"], ["soir", "Fin d'après-midi"]];

/** Charte du salarié CESU (partie 10), dans l'ordre. */
export const CESU_CHARTE = [
  "Cleaneroo est gratuit pour vous, sans exception.",
  "Votre employeur est le particulier chez qui vous travaillez, pas Cleaneroo.",
  "Votre salaire vous est versé par votre employeur, par le Cesu. Cleaneroo ne verse aucun salaire.",
  "Cleaneroo ne vous demandera jamais votre numéro de sécurité sociale ni vos coordonnées bancaires.",
  "Vous êtes libre d'accepter ou de refuser une offre, sans conséquence.",
];

/** Liste « Avant d'activer » (partie 9.3) : le serveur refuse l'état « public » tant qu'un point manque. */
export const CESU_AVANT_ACTIVER = [
  "Modèle de contrat et mode de signature validés par l'avocate",
  "Conditions du service et charte validées",
  "Frais et TVA validés par l'expert-comptable",
  "Société immatriculée, mentions légales à jour",
  "Minima de salaire et taux de cotisations vérifiés sur les sources officielles",
  "Cumul indépendant et salarié, droit de rétractation tranchés",
  "Jours fériés chômés et mensualisation du salaire validés",
  "Autres obligations de l'employeur à mentionner (frais de transport, santé au travail) vérifiées",
  "Saint-Barthélemy, Saint-Martin et Mayotte : CESU vérifié auprès de l'Urssaf (fermés en attendant)",
  "Salariés de 16 et 17 ans : autorisation parentale, horaires et clause du contrat validés par l'avocate",
];

/** Correspondance entre les colonnes de cesu_reglages et les constantes de regles.js (test « mêmes valeurs »). */
export const CESU_REGLAGES_COLONNES = {
  minima_brut_c: "CESU_MINIMA_BRUT_C", smic_brut_c: "CESU_SMIC_BRUT_C", niveau_defaut: "CESU_NIVEAU_DEFAUT", cp_pct: "CESU_CP_PCT",
  cp_inclus_max_h_mois: "CESU_CP_INCLUS_MAX_H_MOIS", taux_salarial_pm: "CESU_TAUX_SALARIAL_PM", taux_patronal_pm: "CESU_TAUX_PATRONAL_PM",
  deduction_patronale_c: "CESU_DEDUCTION_PATRONALE_C", deduction_patronale_drom_c: "CESU_DEDUCTION_PATRONALE_DROM_C", semaine_min_minutes: "CESU_SEMAINE_MIN_MINUTES", semaine_max_minutes: "CESU_SEMAINE_MAX_MINUTES",
  semaine_pas_minutes: "CESU_SEMAINE_PAS_MINUTES", net_pas_c: "CESU_NET_PAS_C", declaration_jour_limite: "CESU_DECLARATION_JOUR_LIMITE",
  cesuplus_debit_jo: "CESU_CESUPLUS_DEBIT_JO", cesuplus_versement_jo: "CESU_CESUPLUS_VERSEMENT_JO", essai_max_mois: "CESU_ESSAI_MAX_MOIS",
  titre_sejour_jo: "CESU_TITRE_SEJOUR_JO", confirmation_h: "CESU_CONFIRMATION_H", saisie_tardive_j: "CESU_SAISIE_TARDIVE_J",
  semaines_planifiees: "CESU_SEMAINES_PLANIFIEES", frais_mer_c: "CESU_FRAIS_MER_C", frais_mer_moment: "CESU_FRAIS_MER_MOMENT",
  frais_service_heure_c: "CESU_FRAIS_SERVICE_HEURE_C", frais_eligibles_credit: "CESU_FRAIS_ELIGIBLES_CREDIT", ponctuel: "CESU_PONCTUEL",
  vitres: "CESU_VITRES", cumul_meme_client: "CESU_CUMUL_MEME_CLIENT", ferie_chome_paye: "CESU_FERIE_CHOME_PAYE",
};

/** Réglages du serveur (ligne de cesu_reglages) convertis en objet au format de REGLES, pour les calculs. */
export function reglesDepuisServeur(ligne) {
  if (!ligne) return REGLES;
  const R = { ...REGLES };
  for (const [col, cle] of Object.entries(CESU_REGLAGES_COLONNES)) {
    if (ligne[col] === undefined || ligne[col] === null) continue;
    R[cle] = col === "minima_brut_c" ? Object.fromEntries(Object.entries(ligne[col]).map(([k, v]) => [Number(k), Number(v)])) : ligne[col];
  }
  return R;
}

/** Écarts entre une ligne de cesu_reglages et regles.js (liste vide : identiques). */
export function ecartsReglages(ligne, R = REGLES) {
  const ecarts = [];
  for (const [col, cle] of Object.entries(CESU_REGLAGES_COLONNES)) {
    const a = col === "minima_brut_c" ? JSON.stringify(Object.fromEntries(Object.entries(ligne?.[col] || {}).map(([k, v]) => [String(k), Number(v)])))
      : ligne?.[col], b = col === "minima_brut_c" ? JSON.stringify(Object.fromEntries(Object.entries(R[cle]).map(([k, v]) => [String(k), v]))) : R[cle];
    if (a !== b) ecarts.push(col);
  }
  return ecarts;
}

/* Fin de contrat (17/12/2026), convention collective des particuliers employeurs (IDCC 3239). À faire valider par l'avocate.
 * Préavis : licenciement 1 semaine (< 6 mois d'ancienneté), 1 mois (6 mois à < 2 ans), 2 mois (2 ans et plus) ;
 * démission 1 semaine, 2 semaines, 1 mois. Période d'essai : délai de prévenance de 24 h (moins de 8 jours de présence) ou 48 h.
 * Indemnité de licenciement (hors faute grave ou lourde), dès 8 mois d'ancienneté : 1/4 de mois de salaire brut par année jusqu'à 10 ans,
 * 1/3 au-delà (minimum légal). Procédure de licenciement : convocation à un entretien préalable (lettre recommandée ou remise en main
 * propre), entretien au moins 5 jours ouvrables plus tard, lettre de licenciement au moins 2 jours ouvrables après l'entretien. */
export function cesuAncienneteMois(debut, ref = new Date()) {
  const d = new Date(String(debut).slice(0, 10) + "T12:00:00"), r = new Date(ref);
  return Math.max(0, (r.getFullYear() - d.getFullYear()) * 12 + (r.getMonth() - d.getMonth()) - (r.getDate() < d.getDate() ? 1 : 0));
}
export function cesuPreavis(type, ancienneteMois) {
  if (type === "licenciement") return ancienneteMois < 6 ? { jours: 7, libelle: "1 semaine" } : ancienneteMois < 24 ? { mois: 1, libelle: "1 mois" } : { mois: 2, libelle: "2 mois" };
  if (type === "demission") return ancienneteMois < 6 ? { jours: 7, libelle: "1 semaine" } : ancienneteMois < 24 ? { jours: 14, libelle: "2 semaines" } : { mois: 1, libelle: "1 mois" };
  return { jours: 0, libelle: "" };
}
function paques(an) {
  const a = an % 19, b = Math.floor(an / 100), c = an % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return new Date(an, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1, 12);
}
/** Jour férié national (même règle que cesu_est_ferie côté serveur). */
export function cesuEstFerie(date) {
  const d = new Date(date), md = `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (["01-01", "05-01", "05-08", "07-14", "08-15", "11-01", "11-11", "12-25"].includes(md)) return true;
  const p = paques(d.getFullYear()), j = n => { const x = new Date(p); x.setDate(x.getDate() + n); return x.toDateString(); };
  return [j(1), j(39), j(50)].includes(d.toDateString());
}
export function cesuAjouterJoursOuvrables(date, n) {
  const d = new Date(date); let k = 0;
  while (k < n) { d.setDate(d.getDate() + 1); if (d.getDay() !== 0 && !cesuEstFerie(d)) k++; }   // jours ouvrables : du lundi au samedi, hors jours fériés
  return d;
}
export function cesuApresPreavis(date, p) {
  const d = new Date(date);
  if (p.mois) d.setMonth(d.getMonth() + p.mois); else d.setDate(d.getDate() + (p.jours || 0));
  return d;
}
/** Indemnité légale de licenciement, en centimes, à partir du salaire brut mensuel moyen (estimation). */
export function cesuIndemniteLicenciementC(ancienneteMois, brutMensuelC) {
  if (ancienneteMois < 8) return 0;
  const ans = ancienneteMois / 12;
  return Math.round(brutMensuelC * (Math.min(ans, 10) / 4 + Math.max(0, ans - 10) / 3));
}
