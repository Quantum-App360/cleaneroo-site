// Règles par territoire (12/12/2026, décision de Michael : « applique le décalage horaire, les différents Smic et le reste »).
// Une seule source : REGLES.OUTRE_MER (regles.js). Fonctions pures, utilisées par le site et par tests.html.
//  - fuseau : l'heure d'une mission est celle du LIEU de la mission, même si le client réserve depuis un autre fuseau
//    (propriétaire à Paris d'une location à La Réunion) ;
//  - Smic : 12,51 € brut partout, 9,71 € à Mayotte ; le plancher CESU de Cleaneroo reste le minimum conventionnel national,
//    plus favorable au salarié (et identique au contrôle du serveur, cesu_plancher_net_c) ;
//  - TVA des frais Cleaneroo : 20 % en métropole, 8,5 % en Guadeloupe, Martinique et à La Réunion, 0 ailleurs en outre-mer.
import { REGLES, reservationsOuvertes } from "./regles.js";

const PARIS = "Europe/Paris";

/** Territoire d'outre-mer d'un code postal, ou null (métropole). Saint-Barth et Saint-Martin avant la Guadeloupe. */
export function territoireDuCodePostal(cp, R = REGLES) {
  const c = String(cp || "").replace(/\s/g, "");
  if (!/^\d{5}$/.test(c)) return null;
  return R.OUTRE_MER.find(t => t.cp.length === 5 && c === t.cp) || R.OUTRE_MER.find(t => t.cp.length === 3 && c.startsWith(t.cp)) || null;
}

/**
 * Fiche du territoire d'un code postal (26/12/2026, Vincent) : la seule source des informations propres à un territoire.
 * Métropole (ou code vide) : réglages actuels inchangés. Outre-mer : caisse qui recouvre les cotisations, parcours sans SIRET
 * (CESU) proposé ou non, crédit d'impôt mentionné ou non, prix affichés seulement une fois les réservations ouvertes.
 * Le territoire d'un Cleaner est celui du code postal de son adresse professionnelle ; celui d'un client, celui du logement.
 */
export function ficheTerritoire(cp, R = REGLES, ouvertes = reservationsOuvertes()) {
  const t = territoireDuCodePostal(cp, R);
  if (!t) return { territoire: null, outreMer: false, caisse: "", sansSiret: true, creditImpot: true, prix: true };
  return { territoire: t, outreMer: true, caisse: t.caisse || "", sansSiret: t.sans_siret === true, creditImpot: t.credit_impot === true, prix: ouvertes === true };
}
/** Emploi direct (CESU, TESE) non proposé pour ce code postal (fiche du territoire), et la phrase à afficher à la place. */
export const sansSiretAbsent = (cp, R = REGLES) => !ficheTerritoire(cp, R).sansSiret;
export const SANS_SIRET_ABSENT = "L'emploi direct (CESU) n'est pas encore proposé dans ce territoire.";
/** Code postal en 97 ou 98 qui n'est dans aucun territoire prévu (975, 986, 987, 988, inconnus). */
export const territoireNonPrevu = (cp, R = REGLES) => /^9[78]\d{3}$/.test(String(cp || "").replace(/\s/g, "")) && !territoireDuCodePostal(cp, R);

/** Fuseau horaire du lieu (IANA), Paris par défaut. */
export const fuseauDuCodePostal = (cp, R = REGLES) => territoireDuCodePostal(cp, R)?.fuseau || PARIS;

/** Smic horaire brut du lieu, en centimes. */
export const smicBrutC = (cp, R = REGLES) => territoireDuCodePostal(cp, R)?.smic_brut_c ?? R.SMIC_BRUT_METROPOLE_C;

/** TVA sur les frais Cleaneroo au lieu de la mission, en pour mille (200 = 20 %). taxeLocale : taxe propre à confirmer. */
export function tvaFrais(cp, R = REGLES) {
  const t = territoireDuCodePostal(cp, R);
  return { pm: t ? t.tva_pm : R.TVA_METROPOLE_PM, taxeLocale: !!t?.taxe_locale };
}

/** Écart (minutes) entre l'heure de `fuseau` et l'UTC à l'instant `d`. */
export function ecartUtcMin(fuseau, d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: fuseau, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(d).map(x => [x.type, x.value]));
  const commeUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return Math.round((commeUtc - (d.getTime() - d.getMilliseconds())) / 60000);
}

/** Fuseau de l'appareil qui affiche la page. */
export const fuseauAppareil = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || PARIS; } catch { return PARIS; } };

/**
 * Une date saisie à l'écran (jour et heure lus comme heure de l'appareil) devient le même jour et la même heure dans `fuseau`.
 * Ex. : 10 h saisi à Paris pour une location à La Réunion → 10 h à La Réunion (et non 13 h).
 */
export function versFuseau(d, fuseau, fuseauSaisie = fuseauAppareil()) {
  if (!d || !fuseau || fuseau === fuseauSaisie) return d;
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: fuseauSaisie, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit" }).formatToParts(d).map(x => [x.type, x.value]));
  const mur = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
  let t = mur - ecartUtcMin(fuseau, new Date(mur)) * 60000;
  t = mur - ecartUtcMin(fuseau, new Date(t)) * 60000;   // 2e passage : changements d'heure
  return new Date(t);
}

/** Heure d'une mission au lieu de la mission : { texte: "10:00", fuseau, autreFuseau } (autreFuseau : l'appareil n'est pas à l'heure du lieu). */
export function heureDuLieu(iso, cp, langue = "fr") {
  const fuseau = fuseauDuCodePostal(cp);
  const d = new Date(iso);
  const texte = new Intl.DateTimeFormat(langue === "fr" ? "fr-FR" : langue, { timeZone: fuseau, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(d);
  return { texte, fuseau, autreFuseau: ecartUtcMin(fuseau, d) !== ecartUtcMin(fuseauAppareil(), d), territoire: territoireDuCodePostal(cp) };
}
