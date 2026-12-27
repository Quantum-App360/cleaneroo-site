// Départements français : numéro, nom et région de recrutement (27/12/2026). Sert à relier les zones de démarchage
// (« Zones et partenaires ») à la Prospection (zones de départ « 05 Hautes-Alpes ») et au Recrutement (territoires).
const R = { ara: "auvergne-rhone-alpes", bfc: "bourgogne-franche-comte", bre: "bretagne", cvl: "centre-val-de-loire", cor: "corse", ge: "grand-est",
  hdf: "hauts-de-france", idf: "ile-de-france", nor: "normandie", naq: "nouvelle-aquitaine", occ: "occitanie", pdl: "pays-de-la-loire", paca: "provence-alpes-cote-d-azur" };
const L = `01 Ain ara|02 Aisne hdf|03 Allier ara|04 Alpes-de-Haute-Provence paca|05 Hautes-Alpes paca|06 Alpes-Maritimes paca|07 Ardèche ara|08 Ardennes ge|09 Ariège occ
|10 Aube ge|11 Aude occ|12 Aveyron occ|13 Bouches-du-Rhône paca|14 Calvados nor|15 Cantal ara|16 Charente naq|17 Charente-Maritime naq|18 Cher cvl|19 Corrèze naq
|2A Corse-du-Sud cor|2B Haute-Corse cor|21 Côte-d'Or bfc|22 Côtes-d'Armor bre|23 Creuse naq|24 Dordogne naq|25 Doubs bfc|26 Drôme ara|27 Eure nor|28 Eure-et-Loir cvl|29 Finistère bre
|30 Gard occ|31 Haute-Garonne occ|32 Gers occ|33 Gironde naq|34 Hérault occ|35 Ille-et-Vilaine bre|36 Indre cvl|37 Indre-et-Loire cvl|38 Isère ara|39 Jura bfc
|40 Landes naq|41 Loir-et-Cher cvl|42 Loire ara|43 Haute-Loire ara|44 Loire-Atlantique pdl|45 Loiret cvl|46 Lot occ|47 Lot-et-Garonne naq|48 Lozère occ|49 Maine-et-Loire pdl
|50 Manche nor|51 Marne ge|52 Haute-Marne ge|53 Mayenne pdl|54 Meurthe-et-Moselle ge|55 Meuse ge|56 Morbihan bre|57 Moselle ge|58 Nièvre bfc|59 Nord hdf
|60 Oise hdf|61 Orne nor|62 Pas-de-Calais hdf|63 Puy-de-Dôme ara|64 Pyrénées-Atlantiques naq|65 Hautes-Pyrénées occ|66 Pyrénées-Orientales occ|67 Bas-Rhin ge|68 Haut-Rhin ge|69 Rhône ara
|70 Haute-Saône bfc|71 Saône-et-Loire bfc|72 Sarthe pdl|73 Savoie ara|74 Haute-Savoie ara|75 Paris idf|76 Seine-Maritime nor|77 Seine-et-Marne idf|78 Yvelines idf|79 Deux-Sèvres naq
|80 Somme hdf|81 Tarn occ|82 Tarn-et-Garonne occ|83 Var paca|84 Vaucluse paca|85 Vendée pdl|86 Vienne naq|87 Haute-Vienne naq|88 Vosges ge|89 Yonne bfc
|90 Territoire de Belfort bfc|91 Essonne idf|92 Hauts-de-Seine idf|93 Seine-Saint-Denis idf|94 Val-de-Marne idf|95 Val-d'Oise idf
|971 Guadeloupe guadeloupe|972 Martinique martinique|973 Guyane guyane|974 La Réunion reunion|976 Mayotte mayotte`;
export const DEPARTEMENTS = Object.fromEntries(L.split("|").map(s => s.trim()).filter(Boolean).map(s => {
  const m = s.match(/^(\S+) (.+) (\S+)$/);
  return [m[1], { numero: m[1], nom: m[2], territoire: R[m[3]] || m[3] }];
}));

/** Code postal → numéro de département (Corse 2A/2B, outre-mer sur 3 chiffres, Saint-Martin et Saint-Barthélemy à part). */
export function departementDuCp(cp) {
  const c = String(cp || "").replace(/\D/g, "");
  if (c.length !== 5) return "";
  if (c === "97150") return "978";
  if (c === "97133") return "977";
  if (c.startsWith("97")) return c.slice(0, 3);
  if (c.startsWith("20")) return Number(c) < 20200 ? "2A" : "2B";
  return c.slice(0, 2);
}
/** Territoire du Recrutement d'un département (région de métropole ou île). */
export function territoireDu(dep) {
  if (dep === "978") return "saint-martin";
  if (dep === "977") return "saint-barthelemy";
  return DEPARTEMENTS[dep]?.territoire || "";
}
/** Libellé d'une zone de départ de la Prospection : « 05 Hautes-Alpes ». */
export const libelleDepartement = dep => dep === "978" ? "978 Saint-Martin" : dep === "977" ? "977 Saint-Barthélemy" : DEPARTEMENTS[dep] ? `${dep} ${DEPARTEMENTS[dep].nom}` : dep;
/** La zone de départ « 05 Hautes-Alpes » (ou « 05 ») correspond-elle au département 05 ? */
export const memeDepartement = (zoneDepart, dep) => String(zoneDepart || "").trim().split(/\s+/)[0].toUpperCase() === String(dep).toUpperCase();
