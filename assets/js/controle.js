// Contrôle de fin de mission, pièce par pièce (7 novembre 2026) : pièces (ou zones) et tâches à cocher, calculées
// à partir de la réservation (details). Même calcul dans l'appli (ControlePieces.kt) ; base : outils/base-controle.sql.
import { RUBRIQUES, ETAPES_LOCATION, ELEMENTS_TEXTILES, inclusCumuleLocation, pieceDuForfait } from "./catalogue.js";

/** Tâches de base de chaque type de pièce (toujours faites, même sans option). */
const BASE = {
  cuisine: [["plans", "Plans de travail et crédence"], ["evier", "Évier et robinetterie"], ["plaques", "Plaques de cuisson"], ["facades", "Façades et électroménager (extérieur)"], ["sol", "Sol aspiré et lavé"], ["poubelle", "Poubelle vidée"]],
  sejour: [["poussiere", "Dépoussiérage des surfaces accessibles"], ["sol", "Sol aspiré et lavé"], ["rangement", "Pièce remise en ordre"]],
  chambre: [["poussiere", "Dépoussiérage des surfaces accessibles"], ["lit", "Lit fait"], ["sol", "Sol aspiré et lavé"]],
  sdb: [["douche", "Douche ou baignoire"], ["lavabo", "Lavabo, robinetterie et miroir"], ["wc", "WC nettoyés et désinfectés"], ["sol", "Sol lavé"]],
  entree: [["sol", "Sol aspiré et lavé"], ["poignees", "Poignées et interrupteurs"]],
  exterieur: [["balayage", "Balayage"], ["mobilier", "Mobilier extérieur essuyé"]],
};
/** Zones des prestations hors logement : [id, nom, tâches de base]. */
const ZONES = {
  // Véhicules (prompt 2, partie 7, 24/11/2026) : l'intérieur, puis les 4 côtés, chacun photographié avant et après
  // (état constaté : rayures, chocs). Les tâches extérieures commandées sont cochées sur chaque côté. Même liste dans ControlePieces.kt.
  car: [["interieur", "Intérieur du véhicule", []],
        ["avant", "Côté avant", [["etat", "État du côté photographié (rayures, chocs)"]]],
        ["conducteur", "Côté conducteur", [["etat", "État du côté photographié (rayures, chocs)"]]],
        ["arriere", "Côté arrière", [["etat", "État du côté photographié (rayures, chocs)"]]],
        ["passager", "Côté passager", [["etat", "État du côté photographié (rayures, chocs)"]]]],
  textiles: [["textiles", "Textiles traités", [["traitement", "Traitement réalisé sur chaque élément"], ["sechage", "Éléments laissés à sécher, protégés"]]]],
  windows: [["vitres", "Vitres", [["vitres", "Vitres sans traces"], ["encadrements", "Encadrements et rebords"]]]],
  office: [["bureaux", "Espaces de travail", [["poussiere", "Bureaux et surfaces dépoussiérés"], ["poubelles", "Poubelles vidées"], ["sol", "Sols aspirés et lavés"]]],
           ["sanitaires", "Sanitaires", [["wc", "WC et lavabos désinfectés"], ["consommables", "Consommables vérifiés"], ["sol", "Sol lavé"]]]],
  commerce: [["surface", "Surface de vente ou de travail", [["poussiere", "Surfaces et présentoirs dépoussiérés"], ["sol", "Sols aspirés et lavés"], ["poubelles", "Poubelles vidées"]]],
             ["sanitaires", "Sanitaires", [["wc", "WC et lavabos désinfectés"], ["sol", "Sol lavé"]]]],
  communal: [["hall", "Hall et entrée", [["sol", "Sol lavé"], ["vitres", "Portes vitrées et boîtes aux lettres"]]],
             ["paliers", "Paliers et escaliers", [["sol", "Marches et paliers balayés et lavés"], ["rampes", "Rampes et interrupteurs"]]]],
  // Extérieurs et piscine (22/12/2026) : une zone à nettoyer, puis la fin de chantier. La zone de travail dépend du type de lieu (ZONE_EXTERIEURE).
  outdoor: [["exterieur", "Espaces extérieurs", []],
            ["depart", "Avant de partir", [["dechets", "Déchets ramassés et mis en sac"], ["ecoulement", "Écoulements et grilles dégagés"], ["remise", "Objets déplacés remis en place"], ["eau", "Eau et électricité coupées"]]]],
  pool: [["bassin", "Bassin", [["surface", "Surface et fond nettoyés"], ["skimmers", "Skimmers et paniers vidés"], ["eau", "Eau contrôlée, mesures notées"]]],
         ["depart", "Avant de partir", [["securite", "Barrière, alarme ou couverture de sécurité remise en service"], ["filtration", "Filtration remise en marche ou réglée selon la saison"], ["produits", "Produits rangés hors de portée des enfants"]]]],
  event: [["salle", "Salle", [["sol", "Sol nettoyé"], ["tables", "Tables et surfaces"], ["dechets", "Déchets évacués"]]],
          ["office", "Cuisine ou office", [["plans", "Plans et éviers"], ["sol", "Sol lavé"]]]],
  special: [["zone", "Zone traitée", [["traitement", "Traitement réalisé selon le protocole"], ["securite", "Zone laissée propre et sécurisée"]]]],
  kitchen: [["cuisine", "Cuisine", [["plans", "Plans de travail et crédence"], ["equipements", "Équipements dégraissés"], ["sol", "Sol lavé"]]]],
};
// Vans, camping-cars et bateaux (22/12/2026) : zones selon la formule (extérieur, cellule ou les deux ; rinçage ou complet).
const DEPART_VEHICULE = ["depart", "Avant de partir", [["ouvertures", "Portes, fenêtres et lanterneaux fermés"], ["reseaux", "Eau, gaz et électricité laissés comme à l'arrivée"]]];
const ZONES_LEISURE = {
  exterieur: ["exterieur", "Extérieur du véhicule", [["carrosserie", "Carrosserie lavée à la main et rincée"], ["jantes", "Jantes, vitres et marchepied propres"]]],
  cellule: ["cellule", "Cellule intérieure", [["cuisine", "Cuisine et rangements nettoyés"], ["sanitaires", "Sanitaires désinfectés"], ["couchages", "Couchages aspirés"], ["sol", "Sols aspirés et lavés"]]],
};
const ZONES_BATEAU = {
  pont: ["pont", "Pont et cockpit", [["rincage", "Pont, cockpit et coque rincés à l'eau douce"], ["inox", "Inox rincé et séché"], ["rejets", "Aucun produit rejeté dans le port"]]],
  interieur: ["interieur", "Intérieur du bateau", [["cabines", "Cabines et carré nettoyés"], ["cuisine", "Cuisine nettoyée"], ["sanitaires", "Sanitaires désinfectés"], ["sol", "Sols aspirés et lavés"]]],
};
const DEPART_BATEAU = ["depart", "Avant de partir", [["ouvertures", "Capots, hublots et descente fermés"], ["materiel", "Coussins et matériel remis en place"]]];
/** Zones d'un van, d'un camping-car, d'une caravane ou d'un bateau, avec les options choisies rangées dans la bonne zone. */
function zonesMobiles(rubriqueId, formuleId, choisies, perso) {
  const van = rubriqueId === "leisure", Z = van ? ZONES_LEISURE : ZONES_BATEAU, dedans = van ? "Cellule" : "Intérieur";
  const [dehors, interieur] = van ? [Z.exterieur, Z.cellule] : [Z.pont, Z.interieur];
  const seulDehors = van ? formuleId === "exterieur" : formuleId === "rincage", seulDedans = van && formuleId === "interieur";
  const creer = ([id, nom, base], complet = true) => ({ id, nom, taches: complet ? base.map(([tid, tnom]) => ({ id: tid, nom: tnom })) : [] });
  const zD = creer(dehors, !seulDedans), zI = creer(interieur, !seulDehors);
  choisies.forEach(t => (t.groupe === dedans ? zI : zD).taches.push({ id: t.id, nom: t.nom }));
  const zones = [zD, zI].filter(z => z.taches.length);   // une option hors formule ouvre sa zone, avec cette seule tâche
  zones[0].taches.push(...perso);
  return [...zones, creer(van ? DEPART_VEHICULE : DEPART_BATEAU)];
}
/** Tâches de base de l'espace extérieur, selon le type de lieu réservé. */
const SOL_EXTERIEUR = [["balayage", "Sol balayé, coins et bordures compris"], ["lavage", "Sol lavé et rincé"]];
const ZONE_EXTERIEURE = {
  jardin: [["balayage", "Allées et cour balayées"], ["lavage", "Sol lavé et rincé"]],
  facade: [["essai", "Essai fait sur une petite zone"], ["lavage", "Surface lavée et rincée, sans trace"], ["abords", "Fenêtres, prises et plantes protégées"]],
  panneaux: [["sol", "Travail fait depuis le sol, sans monter sur le toit"], ["lavage", "Panneaux lavés à l'eau claire, sans haute pression"], ["traces", "Aucune trace ni rayure visible"]],
};
const SECURITE_TOIT = [["securite", "Protection contre les chutes en place avant de monter"], ["zone", "Zone au sol balisée"]];
ZONE_EXTERIEURE.panneaux_toit = [...SECURITE_TOIT, ...ZONE_EXTERIEURE.panneaux.slice(1)];
ZONE_EXTERIEURE.toiture = [...SECURITE_TOIT, ["lavage", "Toiture nettoyée"], ["couverture", "Couverture photographiée avant et après"]];
/** Groupe d'une tâche du catalogue → type de pièce. */
const PIECE_DU_GROUPE = g => /cuisine/i.test(g) ? "cuisine" : /bain|sanitaire/i.test(g) ? "sdb" : /linge/i.test(g) ? "chambre" : /ext[ée]rieur/i.test(g) ? "exterieur" : "sejour";
const NOMS = { cuisine: "Cuisine", sejour: "Séjour", chambre: "Chambre", sdb: "Salle de bain", entree: "Entrée", exterieur: "Extérieur" };

/**
 * Pièces à contrôler pour une mission : [{ id, nom, taches: [{ id, nom }] }], dans l'ordre de passage.
 * Logement (ménage, location, déménagement, fin de chantier) : entrée, séjour, cuisine, chambres, salles de bain (+ extérieur) ;
 * autres prestations : leurs zones. Les tâches choisies à la réservation sont rangées dans la bonne pièce.
 */
export function piecesDe(rubriqueId, details = {}) {
  const r = RUBRIQUES.find(x => x.id === rubriqueId);
  const choisies = (r?.taches || []).filter(t => (details.taches || []).includes(t.id));
  const perso = (details.tachesPerso || []).map((t, i) => ({ id: `perso${i}`, nom: String(t).slice(0, 160) }));
  // Hôtels et campings (18 novembre 2026, point 5 de l'app iPhone) : une pièce par type de logement de la rotation, une tâche par unité.
  if (rubriqueId === "hospitality") {
    const lignes = (details.panier || []).filter(l => (l.quantite || 0) > 0);
    const unites = lignes.map(l => {
      const nom = ELEMENTS_TEXTILES.find(e => e.id === l.elementId)?.nom || "Logement", n = Math.min(l.quantite, 80);
      return { id: `u_${l.elementId}${l.tailleId ? `_${l.tailleId}` : ""}`.slice(0, 60), nom: `${nom} × ${l.quantite}`,
        taches: Array.from({ length: n }, (_, i) => ({ id: `n${i + 1}`, nom: `${nom} n° ${i + 1}` })) };
    });
    const liste = unites.length ? unites : [{ id: "etablissement", nom: "Établissement", taches: [{ id: "base", nom: r?.inclus || "Rotation" }] }];
    choisies.forEach(t => liste[0].taches.push({ id: t.id, nom: t.nom }));
    liste[0].taches.push(...perso);
    return liste;
  }
  if (rubriqueId === "leisure" || rubriqueId === "boat") return zonesMobiles(rubriqueId, details.formuleId, choisies, perso);
  if (ZONES[rubriqueId]) {
    const zones = ZONES[rubriqueId].map(([id, nom, base]) => ({ id, nom, taches: base.map(([tid, tnom]) => ({ id: tid, nom: tnom })) }));
    if (rubriqueId === "car") {
      const ajouterA = (z, t) => { if (!z.taches.some(x => x.id === t.id)) z.taches.push({ id: t.id, nom: t.nom }); };
      choisies.forEach(t => (t.groupe === "Intérieur" ? [zones[0]] : zones.slice(1)).forEach(z => ajouterA(z, t)));
      if (!zones[0].taches.length) zones[0].taches.push({ id: "etat", nom: "État de l'intérieur photographié" });
      zones[0].taches.push(...perso);
      return zones;
    }
    if (rubriqueId === "outdoor") zones[0].taches = (ZONE_EXTERIEURE[details.typeLieuId] || SOL_EXTERIEUR).map(([id, nom]) => ({ id, nom }));
    const sanitaires = zones.find(z => z.id === "sanitaires");
    choisies.forEach(t => (sanitaires && /sanitaire|wc|toilette/i.test(t.nom + t.groupe) ? sanitaires : zones[0]).taches.push({ id: t.id, nom: t.nom }));
    zones[0].taches.push(...perso);
    return zones;
  }
  // Logement : nombre de chambres (un studio compte 1) et de salles de bain
  const chambres = Math.max(1, Number(details.chambres) || 1), sdb = Math.max(1, Number(details.sdb) || 1);
  const liste = [["entree", 1], ["sejour", 1], ["cuisine", 1], ["chambre", chambres], ["sdb", sdb]];
  const pieces = [];
  liste.forEach(([type, n]) => { for (let i = 1; i <= n; i++) pieces.push({ type, id: n > 1 ? `${type}${i}` : type, nom: n > 1 ? `${NOMS[type]} ${i}` : NOMS[type],
    taches: BASE[type].map(([id, nom]) => ({ id, nom })) }); });
  const ajouter = (type, tache, toutes = false) => {
    let cibles = pieces.filter(p => p.type === type);
    if (!cibles.length) { const p = { type, id: type, nom: NOMS[type], taches: BASE[type].map(([id, nom]) => ({ id, nom })) }; pieces.push(p); cibles = [p]; }
    (toutes ? cibles : cibles.slice(0, 1)).forEach(p => { if (!p.taches.some(x => x.id === tache.id)) p.taches.push(tache); });
  };
  choisies.forEach(t => ajouter(PIECE_DU_GROUPE(t.groupe || ""), { id: t.id, nom: t.nom }));
  // Location saisonnière : étapes choisies, faites dans chaque chambre / salle de bain concernée
  if (rubriqueId === "rental") ETAPES_LOCATION.filter(e => [...(details.etapesChoisies || []), ...(details.etapesInclusesLinge || [])].includes(e.id))
    .forEach(e => ajouter(e.piece === "entree" ? "entree" : e.piece, { id: `e_${e.id}`, nom: e.nom }, true));
  // Location saisonnière : tâches du forfait de la formule (court séjour → grand ménage), chacune dans sa pièce.
  if (rubriqueId === "rental") inclusCumuleLocation(details.formuleId).forEach((t, i) => {
    const p = pieceDuForfait(t);
    ajouter(p, { id: `f${i}`, nom: t }, p === "chambre" || p === "sdb");
  });
  // Linge : draps (chambres), serviettes et tapis (salles de bain), torchons (cuisine) ; sur place ou en laverie.
  const laverie = details.drapsLieu === "laverie";
  if (details.lavageDraps) ajouter("chambre", { id: "l_draps", nom: laverie ? "Draps portés à la laverie, lavés et rapportés" : "Draps lavés et séchés sur place" }, true);
  if (details.lavageLinge) {
    ajouter("sdb", { id: "l_serviettes", nom: laverie ? "Serviettes et tapis lavés en laverie et remis en place" : "Serviettes et tapis lavés, séchés et remis en place" }, true);
    ajouter("cuisine", { id: "l_torchons", nom: "Torchons lavés et remis en place" });
  }
  (details.etapesPerso || []).forEach((t, i) => ajouter("entree", { id: `ep${i}`, nom: String(typeof t === "string" ? t : t?.texte || "").slice(0, 160) }));
  perso.forEach(t => ajouter("sejour", t));
  return pieces.map(({ type, ...p }) => p);
}

/** Pièce complète (même règle que la base, piece_complete) : photos, tâches cochées, IA d'accord ou écart justifié. */
/** Pièce terminée : photo après, toutes les tâches cochées, avis de l'IA ou justification ; photo avant si exigée (toutes les rubriques sauf spécialisées). */
export const pieceComplete = (c, avantExigee = false) => (!avantExigee || !!c.photo_avant) && !!c.photo_apres && (c.taches || []).every(t => t.fait)
  && (c.ia_statut === "ok" || (["ecart", "erreur"].includes(c.ia_statut) && (c.justification || "").trim().length >= 5));
