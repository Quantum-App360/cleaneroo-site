// Mode démo (3 décembre 2026, demande de Vincent) : depuis le back-office, onglet « Démo », l'administrateur ouvre chaque espace
// (Particulier, Pro, Hôtel ou camping, Conciergerie, Cleaner indépendant, Société de nettoyage, Salarié CESU) comme s'il était
// connecté avec un compte de ce type, avec des données fictives.
// Garanties :
//  - aucune donnée réelle n'est lue ni écrite : la base Supabase est remplacée, dans cet onglet seulement, par une base fictive
//    en mémoire (les écritures sont acceptées pour que les écrans réagissent, puis oubliées) ;
//  - le stockage du navigateur (localStorage) est isolé dans l'onglet (sessionStorage) : la vraie session de l'administrateur,
//    ses préférences et les biens enregistrés sur l'appareil ne sont jamais touchés ;
//  - un bandeau rouge permanent rappelle le mode démo et permet d'en sortir.
// Ouverture : interrupteur « Admin / Démo » du back-office → https://cleaneroo.fr/?demo=tout : tout le site, avec un compte fictif qui a
// tous les espaces (Particulier, Pro, Hôtel, Conciergerie, Cleaner) ; on passe de l'un à l'autre par « Changer d'espace », comme un vrai compte.
// Les profils d'un seul type restent ouvrables (?demo=particulier, ?demo=societe, ?demo=cesu…). Sortie : l'interrupteur du bandeau.
// Ce module doit être importé EN PREMIER (app.js) : il remplace localStorage avant que les autres modules ne le lisent.
//
// Ajouts du 3 décembre 2026 (refonte de la démo, partie 1), sans rien retirer de ce qui précède :
//  - situation de l'utilisateur (?situation=nouveau | verification | actif | volume | probleme) qui change les données fictives ;
//  - pilote de démo /demo.html (sommaire, barre, appareil, langue, mur d'écrans) : il affiche le site dans des cadres (?cadre=1),
//    sans le bandeau rouge (la barre du pilote le remplace) ;
//  - base fictive commune à tous les cadres d'un même onglet (sessionStorage « demo-base:<situation> ») : une réservation faite
//    dans l'espace client apparaît chez le Cleaner ; chaque cadre garde son propre profil, son mode et ses onglets ;
//  - /demo.html n'est jamais en démo lui-même : il garde la vraie session pour vérifier que l'utilisateur est administrateur.

export const DEMO_TYPES = {
  tout: { nom: "Tout le site", espace: "particulier", role: "cleaneur", accueil: "#/" },
  particulier: { nom: "Particulier", espace: "particulier", role: "client", accueil: "#/compte/particulier" },
  entreprise: { nom: "Professionnel (bureaux, commerces)", espace: "entreprise", role: "client", accueil: "#/compte/entreprise" },
  hotellerie: { nom: "Hôtel ou camping", espace: "hotellerie", role: "client", accueil: "#/compte/hotellerie" },
  pro: { nom: "Conciergerie ou SCI", espace: "pro", role: "client", accueil: "#/compte/pro" },
  cleaneur: { nom: "Cleaner indépendant", espace: "cleaneur", role: "cleaneur", accueil: "#/compte/cleaneur" },
  societe: { nom: "Société de nettoyage", espace: "cleaneur", role: "cleaneur", accueil: "#/compte/cleaneur" },
  cesu: { nom: "Salarié(e) sans SIRET (CESU et TESE)", espace: "particulier", role: "client", accueil: "#/emploi-cesu" },
  // Partie 2 (03/12/2026) : back-office fictif du pilote (gestion.html?demo=admin), pour suivre une réservation de tous les côtés.
  admin: { nom: "Back-office", espace: "admin", role: "admin", accueil: "" },
  // 04/12/2026 : visiteur pas connecté (accueil public, prestations, inscription), dans la démo et le contrôle des écrans.
  visiteur: { nom: "Visiteur (pas connecté)", espace: "particulier", role: "client", accueil: "#/", deconnecte: true },
};
const CLE = "cleaneroo-demo";

export const DANS_CADRE = (() => { try { return new URLSearchParams(location.search).get("cadre") === "1" || window.self !== window.top; } catch { return true; } })();
function typeDemande() {
  try {
    if (/\/demo\.html$/.test(location.pathname)) return null;   // le pilote garde la vraie session (contrôle administrateur)
    const p = new URLSearchParams(location.search).get("demo");
    if (p === "fin") { sessionStorage.removeItem(CLE); return null; }
    if (p && DEMO_TYPES[p]) { if (!DANS_CADRE) sessionStorage.setItem(CLE, p); return p; }
    const t = sessionStorage.getItem(CLE);
    return t && DEMO_TYPES[t] ? t : null;
  } catch { return null; }
}
export const DEMO = typeDemande();
export const modeDemo = () => !!DEMO;

/** Situations de l'utilisateur fictif (partie 1 de la refonte). */
export const SITUATIONS = {
  nouveau: { nom: "Tout juste inscrit", detail: "Espace vide, premiers pas" },
  verification: { nom: "En cours de vérification", detail: "Pièces ou profil en attente de validation" },
  actif: { nom: "Actif", detail: "Activité normale" },
  volume: { nom: "Gros volume", detail: "Beaucoup de logements, de missions ou de salariés" },
  probleme: { nom: "Avec un problème", detail: "Litige, paiement refusé ou compte suspendu" },
};
const CLE_SITUATION = "cleaneroo-demo-situation";
function situationDemandee() {
  try {
    const p = new URLSearchParams(location.search).get("situation");
    if (p && SITUATIONS[p]) { if (!DANS_CADRE) sessionStorage.setItem(CLE_SITUATION, p); return p; }
    const s = sessionStorage.getItem(CLE_SITUATION);
    return s && SITUATIONS[s] ? s : "actif";
  } catch { return "actif"; }
}
export const SITUATION = DEMO ? situationDemandee() : "actif";
/** Réservations ouvertes ou fermées dans la démo (barre du pilote) : fermées par défaut, comme le vrai site aujourd'hui. */
const reservationsDemo = () => { try { return sessionStorage.getItem("cleaneroo-demo-resa") === "ouvertes"; } catch { return false; } };

// 1. Stockage isolé : localStorage de cet onglet = sessionStorage préfixé « demo: ».
if (DEMO) {
  const P = "demo:";
  // Clés propres à chaque espace affiché (profil mémorisé, mode, onglet d'espace) : deux cadres côte à côte ne se mélangent pas.
  // Les autres (langue, brouillons, demandes) sont communes à tous les cadres de l'onglet.
  const propre = k => k === "cleaneroo-moi" || k.startsWith("cleaneroo-mode") || k.startsWith("cleaneroo-sous-onglet-");
  const cle = k => (propre(k) ? `${P}${DEMO}:` : P) + k;
  const memoire = {
    getItem: k => sessionStorage.getItem(cle(k)),
    setItem: (k, v) => sessionStorage.setItem(cle(k), String(v)),
    removeItem: k => sessionStorage.removeItem(cle(k)),
    clear: () => Object.keys(sessionStorage).filter(k => k.startsWith(P)).forEach(k => sessionStorage.removeItem(k)),
    key: i => Object.keys(sessionStorage).filter(k => k.startsWith(P)).map(k => k.slice(P.length))[i] ?? null,
    get length() { return Object.keys(sessionStorage).filter(k => k.startsWith(P)).length; },
  };
  // Aperçu du nouveau design (16/12/2026) : l'interrupteur d'aperçu du vrai stockage suit l'administrateur dans la démo.
  let apercuLT = null, langueDemo = null; try { apercuLT = window.localStorage.getItem("cleaneroo-apercu-lt"); langueDemo = window.localStorage.getItem("cleaneroo-langue"); } catch { /* rien */ }
  try { Object.defineProperty(window, "localStorage", { value: memoire, configurable: true }); } catch { /* navigateur ancien */ }
  if (apercuLT === "1") memoire.setItem("cleaneroo-apercu-lt", "1");
  if (langueDemo && !memoire.getItem("cleaneroo-langue")) memoire.setItem("cleaneroo-langue", langueDemo);   // la démo garde la langue choisie
}

// 2. Données fictives.
const ID = "00000000-0000-4000-8000-00000000d3e0";
const jour = (j, h = 9) => { const d = new Date(); d.setDate(d.getDate() + j); d.setHours(h, 0, 0, 0); return d.toISOString(); };
export function profilDemo(t, situation = SITUATION) {
  const p = profilType(t);
  const cleaner = p.role === "cleaneur";
  if (situation === "nouveau") return { ...p, cree_le: jour(0), dossier: "BROUILLON", prestations: [], mission_test: null, siret: cleaner && t !== "societe" ? "" : p.siret, offre_conciergerie_fin: null };
  if (situation === "verification") return { ...p, cree_le: jour(-3), dossier: cleaner ? "A_VERIFIER" : p.dossier, mission_test: null };
  if (situation === "probleme" && cleaner) return { ...p, banni_le: jour(-1) };
  return p;
}
function profilType(t) {
  const T = DEMO_TYPES[t];
  const base = { id: ID, prenom: "Camille", nom: "Démo", telephone: "0600000000", civilite: "", code_postal: "05000", ville: "Gap", adresse: "12 avenue de la Démo",
    role: T.role, espace: T.espace, statuts: [T.espace], dossier: "BROUILLON", dossier_motif: "", prestations: [], zone_km: 20, siret: "", societe: "",
    secteur: "", abonnement_pro: "aucun", offre_conciergerie_fin: null, cree_le: jour(-20), disponibilites: {}, contrat_signe_le: null, contrat_version: null,
    banni_le: null, employeur_id: null, mission_test: null, lat: 44.5594, lon: 6.0786, code_parrain: "DEMO2026" };
  if (t === "admin") return { ...base, prenom: "Admin", nom: "Démo", role: "admin", espace: "admin", statuts: [] };
  if (t === "tout") return { ...base, role: "cleaneur", espace: "particulier", statuts: ["particulier", "entreprise", "hotellerie", "pro", "cleaneur"], societe: "Camille Démo Services",
    siret: "12345678900045", dossier: "VALIDE", prestations: ["home", "rental", "windows", "office"], mission_test: "REUSSIE", offre_conciergerie_fin: jour(80) };
  if (t === "entreprise") return { ...base, societe: "Cabinet Démo", siret: "12345678900011", secteur: "bureaux" };
  if (t === "hotellerie") return { ...base, societe: "Hôtel des Démos", siret: "12345678900029" };
  if (t === "pro") return { ...base, societe: "Conciergerie Démo", siret: "12345678900037", offre_conciergerie_fin: jour(80) };
  if (t === "cleaneur") return { ...base, siret: "12345678900045", dossier: "VALIDE", prestations: ["home", "rental", "windows"], mission_test: "REUSSIE" };
  if (t === "societe") return { ...base, societe: "Nettoyage Démo SARL", siret: "12345678900052", dossier: "VALIDE", prestations: ["home", "office", "commerce"], societe_equipe: true, mission_test: "REUSSIE" };
  return base;
}
const BIENS = {
  particulier: [{ id: "demo-b1", nom: "Appartement Démo", type: "appartement", categorie: "logement", rue: "12 avenue de la Démo", codePostal: "05000", ville: "Gap", surface: 62, chambres: 2, sdb: 1, lat: 44.5594, lon: 6.0786 }],
  entreprise: [{ id: "demo-b2", nom: "Bureaux du centre", type: "bureaux", categorie: "logement", rue: "3 rue Carnot", codePostal: "05000", ville: "Gap", surface: 140, chambres: 0, sdb: 2, lat: 44.56, lon: 6.08 }],
  hotellerie: [{ id: "demo-b3", nom: "Chambre 12", type: "chambre", categorie: "logement", rue: "8 route des Alpes", codePostal: "05000", ville: "Gap", surface: 22, chambres: 1, sdb: 1 },
    { id: "demo-b4", nom: "Chambre 14", type: "chambre", categorie: "logement", rue: "8 route des Alpes", codePostal: "05000", ville: "Gap", surface: 25, chambres: 1, sdb: 1 }],
  pro: [{ id: "demo-b5", nom: "T2 Vieille ville", type: "appartement", categorie: "logement", rue: "4 rue de France", codePostal: "05000", ville: "Gap", surface: 38, chambres: 1, sdb: 1, lat: 44.5597, lon: 6.0789 },
    { id: "demo-b6", nom: "Chalet Orcières", type: "maison", categorie: "logement", rue: "Les Estaris", codePostal: "05170", ville: "Orcières", surface: 95, chambres: 4, sdb: 2, lat: 44.6857, lon: 6.3264 },
    { id: "demo-b7", nom: "Studio Serre-Ponçon", type: "studio", categorie: "logement", rue: "Port de Savines", codePostal: "05160", ville: "Savines-le-Lac", surface: 24, chambres: 0, sdb: 1, lat: 44.5265, lon: 6.4041 }],
};
const demande = (n, rubrique, statut, j, extra = {}) => ({ id: `demo-d${n}`, reference: `DEMO-${100 + n}`, jeton: "demo", rubrique_id: rubrique, statut, creneau: jour(j, 10), cree_le: jour(j - 5),
  client_id: ID, cleaneur_id: statut === "PUBLIEE" || statut === "VERIFICATION" ? null : "demo-cleaner", ville: "Gap", code_postal: "05000", adresse: "12 avenue de la Démo", rue: "12 avenue de la Démo", prenom: "Camille", nom: "Démo",
  prix_c: 6500, estimation_c: 6500, duree_min: 180, minutes: 180, photos: [], acces: {}, details: {}, accueil: "PRESENT", espace: "particulier", espace_demo: "particulier", ...extra });
/** Espaces clients de la démo et leur prestation habituelle. */
const ESPACES_CLIENTS = { particulier: "home", entreprise: "office", hotellerie: "rental", pro: "rental" };
/** Volume (situation « Gros volume ») : conciergerie de 200 logements, hôtel de 60 chambres. */
const VILLES_DEMO = [["Gap", "05000"], ["Orcières", "05170"], ["Savines-le-Lac", "05160"], ["Embrun", "05200"], ["Briançon", "05100"]];
function biensEnVolume() {
  const pro = Array.from({ length: 200 }, (_, i) => { const [ville, cp] = VILLES_DEMO[i % VILLES_DEMO.length];
    return { id: `demo-v${i + 1}`, nom: `Logement ${String(i + 1).padStart(3, "0")}`, type: i % 4 ? "appartement" : "maison", categorie: "logement", rue: `${1 + (i % 40)} rue de la Démo`,
      codePostal: cp, ville, surface: 25 + (i % 9) * 10, chambres: 1 + (i % 4), sdb: 1 + (i % 2), espace_demo: "pro" }; });
  const hotel = Array.from({ length: 60 }, (_, i) => ({ id: `demo-h${i + 1}`, nom: `Chambre ${101 + i}`, type: "chambre", categorie: "logement", rue: "8 route des Alpes",
    codePostal: "05000", ville: "Gap", surface: 18 + (i % 4) * 4, chambres: 1, sdb: 1, espace_demo: "hotellerie" }));
  return [...pro, ...hotel];
}
/** Back-office fictif (07/12/2026) : quelques Cleaners en attente pour essayer la vérification pas à pas. Leurs pièces sont des
 *  spécimens dessinés (assets/img/demo), marqués « SPÉCIMEN · DÉMO » : aucune donnée réelle. Seul l'espace admin les voit. */
const PIECES_DEMO = { identite: "demo/doc-identite.svg", photo_identite: "demo/doc-photo.svg", siret: "demo/doc-siret.svg", urssaf: "demo/doc-urssaf.pdf", rc_pro: "demo/doc-rc-pro.svg" };
/** Conversations fictives du back-office : [rôle, texte, jour relatif, heure]. */
const FILS_ADMIN_DEMO = [
  { fil: "support:demo-c-ana", prenom: "Ana", non_lus: 1, messages: [
    ["support", "Bienvenue chez Cleaneroo, Ana : votre dossier est bien commencé. Le détail est dans votre messagerie.", -2, 20],
    ["client", "Bonjour, merci ! J'ai envoyé mon attestation URSSAF, est-ce que c'est bon ?", -1, 9],
    ["support", "Bonjour Ana, oui, elle est bien arrivée. Nous la vérifions aujourd'hui.", -1, 10],
    ["client", "Super, merci pour votre retour", 0, 8]] },
  { fil: "support:demo-c-hugo", prenom: "Hugo", non_lus: 0, messages: [
    ["support", "Bonjour Hugo, il manque seulement votre photo d'identité pour compléter le dossier.", -3, 14],
    ["client", "C'est fait, je viens de l'ajouter.", -3, 16]] },
  // 30/12/2026 : une conversation seulement automatique (message d'après inscription), pour le filtre « Automatiques ».
  { fil: "support:demo-c-lea", prenom: "Léa", non_lus: 0, messages: [
    ["support", "Aidez-nous à ouvrir Cleaneroo près de chez vous : complétez votre dossier en quelques minutes.", -1, 10]] },
];
function cleanersAdminDemo() {
  const c = (id, prenom, ville, code_postal, dossier, extra = {}) => (o => ({ ...o, bienvenue_le: new Date(new Date(o.cree_le).getTime() + 3 * 36e5).toISOString() }))({ id, prenom, nom: "Démo", email: `${prenom.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "")}.demo@exemple.fr`,
    telephone: "0600000000", code_postal, ville, siret: "12345678900060", prestations: ["home", "rental"], zone_km: 20, dossier, dossier_motif: "", dossier_soumis_le: null,
    valide_le: null, cree_le: jour(-8), contrat_signe_le: jour(-3), rc_pro_activites: null, ...extra });
  return [
    c("demo-c-ana", "Ana", "Embrun", "05200", "A_VERIFIER", { dossier_soumis_le: jour(-2, 18), cree_le: jour(-6) }),
    c("demo-c-hugo", "Hugo", "Gap", "05000", "A_VERIFIER", { dossier_soumis_le: jour(-1, 11), cree_le: jour(-4), prestations: ["home", "windows"], contrat_signe_le: null }),
    c("demo-c-lea", "Léa", "Briançon", "05100", "BROUILLON", { telephone: "", siret: "", prestations: [], contrat_signe_le: null, cree_le: jour(-9) }),
    c("demo-c-sami", "Sami", "Savines-le-Lac", "05160", "REFUSE", { dossier_soumis_le: jour(-8, 9), cree_le: jour(-12), dossier_motif: "Assurance RC Pro : à refaire (Date de fin dépassée)" }),
  ];
}
/** Comptes et alertes du back-office fictif (07/12/2026) : pour essayer la recherche, les fiches et les notifications. */
function comptesAdminDemo(base) {
  const nb = id => (base.demandes || []).filter(d => d.client_id === id || d.cleaneur_id === id).length;
  const compte = (id, prenom, role, extra = {}) => ({ id, email: `${prenom.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "")}.demo@exemple.fr`, role, prenom, nom: "Démo",
    cree_le: jour(-15), derniere_connexion: jour(-1, 18), email_confirme: true, fournisseur: "email", nb_demandes: nb(id), ...extra });
  return [compte(ID, "Camille", "client", { email: "camille.demo@exemple.fr", cree_le: jour(-20), derniere_connexion: jour(0, 8) }),
    compte("demo-client-paul", "Paul", "client", { cree_le: jour(-3), derniere_connexion: jour(-3, 10) }),
    compte("demo-client-ines", "Inès", "client", { cree_le: jour(-2), email_confirme: false, derniere_connexion: null, fournisseur: "google" }),
    ...(base.cleaneurs_admin || cleanersAdminDemo()).map(c => compte(c.id, c.prenom, "cleaneur", { email: c.email, cree_le: c.cree_le })),
    // 09/12/2026 : une salariée CESU (pas une cliente) et un compte de test, pour voir les filtres de « Tous les comptes ».
    compte("demo-cesu-nora", "Nora", "client", { cree_le: jour(0, 9), salarie_cesu: true, cesu_statut: "EN_VERIFICATION" }),
    compte("demo-test", "Essai", "client", { cree_le: jour(-25) }),
    compte("demo-admin", "Admin", "admin", { email: "admin.demo@exemple.fr", cree_le: jour(-30) })]
    .map(c => ({ salarie_cesu: false, cesu_statut: null, ...c, compte_test: (base.comptes_test || ["demo-test"]).includes(c.id) }));
}
const ALERTES_ADMIN_DEMO = () => [
  { id: "demo-a1", destinataire: ID, espace: "client", type: "alerte", niveau: "urgent", titre: "Adresse client à vérifier", lu: false, archivee_le: null, reference: null, cree_le: jour(0, 7),
    texte: "Paul D · Conciergerie · Embrun (05200) · adresse non localisée : couverture par un Cleaner à vérifier à la main" },
  { id: "demo-a2", destinataire: ID, espace: "client", type: "alerte", niveau: "urgent", titre: "Client sans Cleaner à proximité", lu: false, archivee_le: null, reference: null, cree_le: jour(-1, 16),
    texte: "Inès D · Briançon (05100) · Entreprise · Cleaner le plus proche à 48 km : Cleaner à référencer dans ce secteur" }];
function piecesAdminDemo() {
  const p = (cleaneur_id, type, statut = "A_VERIFIER", motif = "") => ({ id: `demo-p-${cleaneur_id.slice(7)}-${type}`, cleaneur_id, type, statut, motif, cree_le: jour(-2, 17), expire_le: null, chemin: PIECES_DEMO[type] });
  return [...["identite", "photo_identite", "siret", "urssaf", "rc_pro"].map(t => p("demo-c-ana", t)),
    ...["identite", "photo_identite", "siret", "rc_pro"].map(t => p("demo-c-hugo", t)),   // Hugo : attestation URSSAF pas encore déposée
    p("demo-c-lea", "identite"),
    ...["identite", "photo_identite", "siret", "urssaf"].map(t => p("demo-c-sami", t, "ACCEPTE")), p("demo-c-sami", "rc_pro", "REFUSE", "Date de fin dépassée")];
}

/** Base fictive commune à tous les espaces affichés dans l'onglet, selon la situation choisie. */
export function baseDemo(situation = "actif") {
  const vide = situation === "nouveau";
  const biens = vide ? [] : [...Object.entries(BIENS).flatMap(([e, l]) => l.map(b => ({ ...b, espace_demo: e }))), ...(situation === "volume" ? biensEnVolume() : [])];
  let n = 0;
  const demandes = [];
  if (!vide) for (const [e, rub] of Object.entries(ESPACES_CLIENTS)) {
    const x = { espace: e, espace_demo: e };
    if (situation === "verification") demandes.push(demande(++n, rub, "VERIFICATION", 6, x));
    else {
      demandes.push(demande(++n, rub, "CONFIRMEE", 3, x), demande(++n, "windows", "PUBLIEE", 9, x), demande(++n, rub, "TERMINEE", -12, x));
      if (situation === "probleme") demandes.push(demande(++n, rub, "A_VALIDER", -1, { ...x, litige_demo: true }));
      if (situation === "volume") for (let i = 0; i < (e === "pro" ? 30 : 8); i++) demandes.push(demande(++n, rub, ["CONFIRMEE", "PUBLIEE", "TERMINEE"][i % 3], (i % 14) - 4, x));
    }
  }
  // Missions du Cleaner fictif, chez d'autres clients fictifs (aucun espace client ne les affiche).
  const autre = { client_id: "demo-client-autre", espace_demo: "autre", prenom: "Léa", nom: "Client" };
  if (!vide && situation !== "verification") {
    const nb = situation === "volume" ? 8 : 2;
    for (let i = 0; i < nb; i++) demandes.push(demande(++n, ["home", "rental", "windows", "office"][i % 4], "CONFIRMEE", i < 2 ? 0 : i, { ...autre, cleaneur_id: ID, creneau: jour(i < 2 ? 0 : i, 9 + (i % 2) * 4) }));
    demandes.push(demande(++n, "home", "TERMINEE", -6, { ...autre, cleaneur_id: ID }));
    for (let i = 0; i < (situation === "volume" ? 15 : 3); i++) demandes.push(demande(++n, ["home", "rental", "kitchen", "windows", "office"][i % 5], "PUBLIEE", 1 + (i % 10), autre));
  }
  // Acceptations des Cleaneurs (10/12/2026, règle de Michael : accepter ou laisser au prix fixé, frais de trajet soumis au client).
  // Missions ouvertes du Cleaner fictif : la 1re en attribution automatique (un autre Cleaner y attend l'accord du client pour 8 € de trajet),
  // les autres en « Je valide mon Cleaner ». Demandes ouvertes des espaces clients : deux Cleaners fictifs ont accepté, avec et sans frais.
  const propositions = [];
  const ouvertesCleaner = demandes.filter(d => d.statut === "PUBLIEE" && d.client_id === "demo-client-autre");
  ouvertesCleaner.forEach((d, i) => { d.choix_cleaneur = i === 0 ? "directe" : "candidatures"; });
  if (ouvertesCleaner[0]) propositions.push(propositionDemo(ouvertesCleaner[0], "demo-c-sofiane", "Sofiane", 800));
  demandes.filter(d => d.statut === "PUBLIEE" && d.client_id !== "demo-client-autre").forEach(d => {
    d.choix_cleaneur = "candidatures";
    propositions.push(propositionDemo(d, "demo-c-ines", "Inès", 0), propositionDemo(d, "demo-c-sofiane", "Sofiane", 800));
  });
  const notifications = [{ id: "demo-n1", destinataire: ID, espace: "client", type: "info", niveau: "info", titre: "Bienvenue dans la démo",
    texte: "Toutes les données de cet espace sont fictives : rien n'est enregistré.", cree_le: jour(0, 8), lu: false, archivee_le: null, reference: null }];
  if (situation === "probleme") notifications.push(
    { id: "demo-n2", destinataire: ID, espace: "client", type: "paiement", niveau: "urgent", titre: "Paiement refusé", texte: "Votre banque a refusé le paiement de la réservation DEMO-104. Mettez à jour votre moyen de paiement.", cree_le: jour(0, 7), lu: false, archivee_le: null, reference: "DEMO-104" },
    { id: "demo-n3", destinataire: ID, espace: "cleaneur", type: "alerte", niveau: "urgent", titre: "Compte suspendu", texte: "Votre compte Cleaner est suspendu après un nouvel avertissement. Contactez le support.", cree_le: jour(-1, 18), lu: false, archivee_le: null, reference: null });
  notifications.push(...ALERTES_ADMIN_DEMO());   // alertes du back-office fictif (lues seulement par l'espace admin)
  const statutDoc = situation === "verification" ? "A_VERIFIER" : "ACCEPTE";   // statuts réels : A_VERIFIER, ACCEPTE, REFUSE (compte.js)
  return {
    biens: biens.map(b => ({ id: b.id, client_id: ID, espace_demo: b.espace_demo, donnees: b })),
    demandes, notifications,
    documents_cleaneur: [...(vide ? [] : ["identite", "siret", "rc_pro", "urssaf", "photo_identite"].map((type, i) => ({ id: `demo-doc${i}`, cleaneur_id: ID, type, statut: statutDoc, motif: "", cree_le: jour(-15), expire_le: jour(300), chemin: "demo" }))),
      ...piecesAdminDemo()],
    cleaneurs_admin: cleanersAdminDemo(),
    periodes_fermees: [], factures: [], avis: [], messages: [], propositions,
    // Option Carnet (02/01/2027) : verrouillée pour un compte tout juste inscrit ou en vérification, active ailleurs avec quelques lignes fictives.
    carnet_options: vide || situation === "verification" ? [] : [{ client_id: ID, actif: true, active_le: jour(-10) }],
    carnet_lignes: vide || situation === "verification" ? [] : biens.filter(b => b.espace_demo === "pro").slice(0, 2).flatMap((b, i) => [
      { id: `demo-k${i}1`, client_id: ID, bien_id: b.id, genre: "depense", jour: `${new Date().getFullYear()}-01-01`, libelle: "Ampoules et piles", categorie: "produits", montant_c: 1890, justificatif: i ? "demo" : "", fait: false },
      { id: `demo-k${i}2`, client_id: ID, bien_id: b.id, genre: "entretien", jour: jour(30 + i).slice(0, 10), libelle: "Faire entretenir la chaudière", categorie: "", montant_c: 0, justificatif: "", fait: false }]),
    // Hôtel de démonstration (16/12/2026) : 2 étages de 6 chambres et leur état du jour, pour le plan et l'étage en 3D
    unites: [1, 2].flatMap(e => Array.from({ length: 6 }, (_, i) => ({ id: `demo-u${e}${i + 1}`, client_id: ID, code: `${e}0${i + 1}`, niveau: String(e), actif: true, nature: "chambre" }))),
    unites_jour: [1, 2].flatMap(e => Array.from({ length: 6 }, (_, i) => ({ unite_id: `demo-u${e}${i + 1}`, client_id: ID, jour: new Date().toISOString().slice(0, 10),
      statut: ["depart", "en_cours", "controle", "recouche", "occupe", "a_controler"][(i + e) % 6],
      maj_le: new Date(Date.now() - ((e - 1) * 6 + i + 1) * 9 * 60000).toISOString() }))),   // heure du dernier changement (bloc « En direct », robot de contrôle 19/12/2026)
  };
}
const propositionDemo = (d, cleaneur, prenom, frais) => ({ id: `demo-p-${d.reference}-${cleaneur}`, reference: d.reference, cleaneur_id: cleaneur, prenom,
  niveau: cleaneur === "demo-c-ines" ? 2 : 1, note: cleaneur === "demo-c-ines" ? 4.9 : 4.7, nb_avis: cleaneur === "demo-c-ines" ? 23 : 8,
  prix_c: d.estimation_c, frais_c: frais, statut: "EN_ATTENTE", autre_horaire: null, enchainement: false, cree_le: new Date().toISOString(),
  expire_le: new Date(Date.now() + 45 * 60000).toISOString() });

// 3. Client Supabase fictif (même interface que supabase-js pour ce que le site utilise).
// La base (logements, demandes, notifications…) est commune à tous les cadres de l'onglet ; le profil est propre à chaque espace.
const CLE_BASE = () => `demo-base:${SITUATION}`;
const CLE_PROFIL = () => `demo-profil:${DEMO}:${SITUATION}`;
/** Espaces dont les logements et les demandes s'affichent dans ce cadre (« tout » : tous). */
const espacesVus = () => DEMO === "tout" || DEMO === "admin" ? null : DEMO === "cesu" ? ["particulier"] : [DEMO_TYPES[DEMO].espace];
const canal = (() => { try { return DEMO ? new BroadcastChannel("cleaneroo-demo") : null; } catch { return null; } })();
export function clientDemo() {
  const lireBase = () => { try { const x = JSON.parse(sessionStorage.getItem(CLE_BASE()) || "null"); if (x) return x; } catch { /* rien */ }
    const x = baseDemo(SITUATION); try { sessionStorage.setItem(CLE_BASE(), JSON.stringify(x)); } catch { /* plein */ } return x; };
  let P; try { P = JSON.parse(sessionStorage.getItem(CLE_PROFIL()) || "null"); } catch { P = null; }
  if (!P) P = profilDemo(DEMO, SITUATION);
  const sauverProfil = () => { try { sessionStorage.setItem(CLE_PROFIL(), JSON.stringify(P)); } catch { /* plein */ } };
  const sauver = (T, table) => { try { sessionStorage.setItem(CLE_BASE(), JSON.stringify(T)); } catch { /* plein */ } canal?.postMessage({ table }); };
  const user = { id: ID, email: "demo@cleaneroo.fr", user_metadata: { prenom: P.prenom, nom: P.nom }, app_metadata: { provider: "email" } };
  const session = { user, access_token: "demo", expires_at: Math.floor(Date.now() / 1000) + 86400 };
  const S = SITUATION, cleaner = P.role === "cleaneur";
  const RPC = {
    est_admin: P.role === "admin", cleaneur_actif: cleaner && S !== "probleme" && P.dossier === "VALIDE", cesu_etat_actuel: "inscriptions", cesu_visible: true,
    mes_conversations: [{ fil: `support:${ID}`, titre: "Cleaneroo · Support", dernier: "Bienvenue dans la démo !", maj_le: jour(0, 8), non_lus: 1 }],
    messages_du_fil: [{ id: "demo-m1", auteur: null, role: "support", texte: "Bienvenue dans la démo de Cleaneroo : explorez librement, rien n'est enregistré.", cree_le: jour(0, 8) }],
    tableau_cleaneur: cleaner ? (S === "nouveau" || S === "verification" ? { formule: "gratuit", missions_terminees: 0, nb_avis: 0, note_moyenne: null, pourboires_c: 0, gains_mois_c: 0, dispo_urgence_jusqu: null }
      : S === "volume" ? { formule: "gratuit", missions_terminees: 186, nb_avis: 142, note_moyenne: 4.9, pourboires_c: 21500, gains_mois_c: 384000, dispo_urgence_jusqu: null }
      : { formule: "gratuit", missions_terminees: 4, nb_avis: 3, note_moyenne: 4.8, pourboires_c: 1500, gains_mois_c: 31200, dispo_urgence_jusqu: null }) : null,
    mes_salaries: DEMO === "societe" && S !== "nouveau" ? Array.from({ length: S === "volume" ? 12 : 2 }, (_, i) => ({ id: `demo-s${i + 1}`,
      prenom: ["Inès", "Karim", "Lucie", "Hugo", "Sarah", "Malik", "Emma", "Théo", "Nora", "Yanis", "Julie", "Adam"][i], nom: "Démo",
      statut: S === "verification" && i === 1 ? "INVITE" : "ACTIF", formations: ["socle"], telephone: `060000000${i % 10}`, missions_a_venir: [3, 1, 2, 0][i % 4], missions_terminees: [12, 5, 8, 2][i % 4] })) : [],
    cesu_mon_espace: DEMO === "cesu" ? { profil: { statut: { nouveau: "INCOMPLET", verification: "EN_VERIFICATION", probleme: "RETIRE" }[S] || "VALIDE",
      motif: S === "probleme" ? "Profil retiré après un signalement : contactez le support." : "", code_postal: "05000", ville: "Gap", rayon_km: 15, creneaux: {}, taches: S === "nouveau" ? [] : ["menage", "repassage"],
      experience_ans: 2, presentation: S === "nouveau" ? "" : "Sérieuse et discrète, j'aime le travail bien fait." }, charte: "cesu-salarie-2026-12-a", identite: null, plancher_net_c: 1090,
      // 28/12/2026 : un contrat et deux mois fictifs pour montrer la sécurité du salaire (Cesu+ à confirmer, versement indiqué, salaire non reçu).
      contrats: S === "nouveau" || S === "verification" ? [] : [{ id: "demo-c1", statut: "EN_COURS", employeur: "Lucie", salaire_net_c: 1200, minutes_semaine: 180, rythme: "semaine",
        date_debut: "2026-10-05", dispositif: "CESU", texte_fige: "Contrat de démonstration (fictif).", cesu_plus_employeur_le: "2026-10-01T09:00:00Z", cesu_plus_salarie_le: null }],
      mois: S === "nouveau" || S === "verification" ? [] : [
        { contrat_id: "demo-c1", mois: "2026-11-01", minutes_effectuees: 720, minutes_dues: 0, net_total_c: 14400, statut: "DECLARE", declare_le: "2026-12-03", employeur: "Lucie",
          paye_le: null, verse_indique_le: "2026-12-08", non_recu_le: null, salaire_net_c: 1200, dispositif: "CESU", passages: [] },
        { contrat_id: "demo-c1", mois: "2026-10-01", minutes_effectuees: 540, minutes_dues: 0, net_total_c: 10800, statut: "DECLARE", declare_le: "2026-11-04", employeur: "Lucie",
          paye_le: null, verse_indique_le: null, non_recu_le: "2026-11-20", salaire_net_c: 1200, dispositif: "CESU", passages: [] }],
      recommandations: [] } : null,
    // Emploi TESE (11/12/2026) : le salarié de démo a accepté les employeurs professionnels ; parcours pas encore ouvert.
    tese_mes_choix: DEMO === "cesu" ? { salarie: true, a_profil_cesu: true, pro: false } : DEMO === "hotellerie" ? { salarie: null, a_profil_cesu: false, pro: true } : { salarie: null, a_profil_cesu: false, pro: false },
    tese_ouvert: false,
    tese_choix_salarie: "ok", tese_choix_pro: "ok",
    cesu_offres_proches: DEMO === "cesu" && S === "volume" ? [["Gap", "05000", 3, 240], ["Chorges", "05230", 14, 180], ["Embrun", "05200", 27, 300]].map(([ville, code_postal, km, minutes_semaine], i) =>
      ({ id: `demo-o${i + 1}`, ville, code_postal, km, minutes_semaine, rythme: "semaine", salaire_propose_c: 1250, creneaux: { lun: ["matin"] }, taches: ["menage"] })) : [],
    mes_avertissements: S === "probleme" && cleaner ? { banni: true, nombre: 3, maximum: 2 } : { banni: false, nombre: 0 },
  };
  const visible = (table, r) => {
    if (table === "documents_cleaneur" && DEMO !== "admin") return r.cleaneur_id === ID;   // « Mon dossier » : ses pièces seulement
    const e = espacesVus();
    if (!e || !("espace_demo" in r)) return true;
    if (table === "biens" || table === "demandes") return e.includes(r.espace_demo);
    return true;
  };
  const lignes = (T, table, filtres) => (T[table] || []).filter(r => visible(table, r) && filtres.every(([c, v]) => !(c in r) || String(r[c]) === String(v)));
  const appliquer = (table, op, v, filtres) => {
    if (table === "profils") { if (op === "update" || op === "upsert") { Object.assign(P, Array.isArray(v) ? v[0] : v); sauverProfil(); } return; }
    const T = lireBase();
    T[table] = T[table] || [];
    const liste = Array.isArray(v) ? v : [v];
    if (op === "insert" || op === "upsert") for (const x of liste) {
      const ligne = { client_id: ID, espace_demo: DEMO === "tout" ? (x.espace || "particulier") : DEMO_TYPES[DEMO].espace, ...x };
      if (table === "demandes") { ligne.statut = ligne.statut || "PUBLIEE"; ligne.creneau = ligne.creneau || jour(2, 10); }
      const i = T[table].findIndex(r => r.id != null && r.id === ligne.id);
      if (i >= 0) T[table][i] = { ...T[table][i], ...ligne }; else T[table].push(ligne);
    }
    if (op === "update") for (const r of lignes(T, table, filtres)) Object.assign(r, v);
    if (op === "delete") { const a = new Set(lignes(T, table, filtres)); T[table] = T[table].filter(r => !a.has(r)); }
    sauver(T, table);
  };
  const requete = (table) => {
    const filtres = []; let unique = false, op = null, valeur = null;
    const q = new Proxy(function () {}, {
      get(o, k) {
        if (k === "then") return (ok, ko) => {
          if (op) { appliquer(table, op, valeur, filtres); signalerEcriture(table); return Promise.resolve({ data: null, error: null }).then(ok, ko); }
          const rows = table === "profils" ? (filtres.some(([c, v]) => c === "id" && String(v) !== String(P.id)) ? [] : [JSON.parse(JSON.stringify(P))]) : JSON.parse(JSON.stringify(lignes(lireBase(), table, filtres)));
          return Promise.resolve(unique ? { data: rows[0] ?? null, error: null } : { data: rows, error: null, count: rows.length }).then(ok, ko);
        };
        if (k === "single" || k === "maybeSingle") return () => { unique = true; return q; };
        if (k === "eq") return (col, val) => { filtres.push([col, val]); return q; };
        if (["insert", "update", "upsert", "delete"].includes(k)) return (v) => { op = k; valeur = v; return q; };
        return () => q;
      },
      apply: () => q,
    });
    return q;
  };
  const copie = x => JSON.parse(JSON.stringify(x));
  /** Missions et suivi : lus dans la base commune (une demande du client apparaît chez le Cleaner). */
  const DYNAMIQUES = {
    reservations_ouvertes: () => reservationsDemo(),
    // Back-office fictif : conversations « Support » façon Messenger (09/12/2026), avec les Cleaners fictifs des dossiers.
    fils_support: () => DEMO === "admin" ? FILS_ADMIN_DEMO.map(f => ({ fil: f.fil, prenom: f.prenom, nom: "Démo", dernier: f.messages.at(-1)[1], dernier_le: jour(f.messages.at(-1)[2], f.messages.at(-1)[3]), non_lus: f.non_lus })) : [],
    // 30/12/2026 : échanges et messages automatiques (le premier message de l'équipe est automatique, comme la bienvenue).
    fils_support_echanges: () => DEMO === "admin" ? FILS_ADMIN_DEMO.map(f => ({ fil: f.fil, messages_personne: f.messages.filter(m => m[0] !== "support").length,
      messages_equipe: f.messages.filter((m, i) => m[0] === "support" && i > 0).length, messages_auto: f.messages[0]?.[0] === "support" ? 1 : 0 })) : [],
    messages_du_fil: a => { const f = DEMO === "admin" && FILS_ADMIN_DEMO.find(x => x.fil === a?.p_fil);
      return f ? f.messages.map(([role, texte, j, h], i) => ({ id: `${f.fil}-${i}`, role, texte, photo: "", cree_le: jour(j, h), de_moi: role === "support" && i > 0 })) : RPC.messages_du_fil; },
    // Back-office fictif : le Cleaner de la démo est le seul Cleaner inscrit.
    dossiers_cleaneurs: () => [{ ...profilDemo("cleaneur", S), email: "cleaner.demo@cleaneroo.fr", nb_documents: 5 }, ...(DEMO === "admin" ? lireBase().cleaneurs_admin || cleanersAdminDemo() : [])],
    infos_dossier: a => { const c = (lireBase().cleaneurs_admin || []).find(x => x.id === a?.p_cleaneur);
      return { mission_test: "A_PLANIFIER", mission_test_motif: "", rc_pro_activites: c ? c.rc_pro_activites : ["domicile", "vitres"],
        contrat_version: (c ? c.contrat_signe_le : true) ? "2026-12-d" : null, contrat_signe_le: c ? c.contrat_signe_le : jour(-18) }; },
    mes_notifications: () => lireBase().notifications.filter(n => (DEMO === "admin" || !String(n.id).startsWith("demo-a")) && (DEMO === "tout" || n.espace === (cleaner ? "cleaneur" : "client"))),
    admin_liste_comptes: () => DEMO === "admin" ? comptesAdminDemo(lireBase()) : [],
    // Back-office fictif : chiffres de l'accueil et points d'ouverture, comme en vrai avant le lancement (07/12/2026).
    // 09/12/2026 : « À faire » complet (données fictives) et case « compte de test ».
    a_faire_admin: () => DEMO === "admin" ? { cesu_a_valider: { n: 1 }, support_a_valider: { n: 1, echeance: jour(1, 10), en_retard: 0 }, ia_a_reprendre: { n: 2 },
      valides_sans_secteur: { n: 1, noms: ["Marc D"] }, comptes_test: lireBase().comptes_test || ["demo-test"] } : null,
    admin_marquer_test: a => { if (DEMO !== "admin") return false; const T = lireBase(); const l = new Set(T.comptes_test || ["demo-test"]);
      a?.p_test ? l.add(a.p_id) : l.delete(a?.p_id); T.comptes_test = [...l]; sauver(T, "comptes_test"); return true; },
    // Réponses fictives « Comment avez-vous connu Cleaneroo ? » (22/12/2026).
    stats_connu_par_clients: () => DEMO === "admin" ? [{ connu_par: "google", clients: 5 }, { connu_par: "proche", clients: 3 }, { connu_par: "sans_reponse", clients: 4 }] : null,
    stats_connu_par: () => DEMO === "admin" ? [{ connu_par: "reseaux", cleaners: 4 }, { connu_par: "sms", cleaners: 3 }, { connu_par: "chatgpt", cleaners: 2 }, { connu_par: "sans_reponse", cleaners: 6 }] : null,
    // 22/12/2026 : carte « Objectifs de lancement » (valeurs fictives ; les vraies zones et cibles sont en base, jamais ici)
    objectifs_lancement: () => { if (DEMO !== "admin") return null; const T = lireBase(), cases = T.objectifs_cases || {};
      const c = (cle, libelle) => ({ cle, libelle, coche: !!cases[cle], coche_le: cases[cle] || null });
      const jc = c => c.filter(x => x.coche).length, jur = [c("societe", "Société immatriculée"), c("marque", "Marque sécurisée"), c("statut_avocate", "Statut des Cleaners validé par l'avocate")],
        ess = [c("paiement_reel", "Paiement réel testé de bout en bout"), c("sauvegarde", "Sauvegarde restaurée une fois")];
      return [{ cle: "cleaners_valides", ordre: 1, libelle: "Cleaners au dossier validé · zone pilote", mode: "cleaners_valides", cible: 10, echeance: "2027-03-15", valeur: 4, sans_cp: 0 },
        { cle: "clients", ordre: 2, libelle: "Clients inscrits · zone pilote", mode: "clients", cible: 30, echeance: "2027-03-31", valeur: 12, sans_cp: 2 },
        { cle: "pros_hebergement", ordre: 3, libelle: "Conciergeries et hébergeurs inscrits · zone pilote", mode: "pros_hebergement", cible: 3, echeance: "2027-03-31", valeur: 1, sans_cp: 0 },
        { cle: "juridique", ordre: 4, libelle: "Société, marque et statut des Cleaners", mode: "cases", cible: 3, echeance: "2027-01-31", valeur: jc(jur), cases: jur },
        { cle: "essais", ordre: 5, libelle: "Paiement réel et sauvegarde", mode: "cases", cible: 2, echeance: "2027-03-15", valeur: jc(ess), cases: ess }]; },
    cocher_objectif: a => { if (DEMO !== "admin") return false; const T = lireBase(); T.objectifs_cases = { ...(T.objectifs_cases || {}), [a.p_cle]: a.p_coche ? new Date().toISOString() : null }; sauver(T, "objectifs_cases"); return true; },
    tableau_prelancement: () => DEMO === "admin" ? { totaux: { particulier: 2, entreprise: 1, cleaneur: 5, salarie_cesu: 1 }, comptes_test: lireBase().comptes_test || ["demo-test"], dossiers: {},
      jours: Array.from({ length: 30 }, (_, i) => ({ jour: jour(i - 29).slice(0, 10), clients: i % 9 === 3 ? 1 : 0, cleaneurs: i % 7 === 2 ? 1 : 0 })),
      secteurs: [{ ville: "Briançon", clients: 1, attente: 1, valides: 0, en_cours: 0 }, { ville: "Gap", clients: 1, attente: 0, valides: 1, en_cours: 0 }], incidents: [], sentinelle: { le: jour(0, 6), ok: true } } : null,
    manques_ouverture: () => DEMO === "admin" ? ["raison_sociale", "siret", "stripe"] : [],
    // 10/12/2026 (points 1 à 7) : seuil social, dossier de conformité, carte d'ouverture, anomalies, parrainage (données fictives).
    mon_seuil_social: () => cleaner ? { annee: 2026, ca_c: S === "volume" ? 712000 : S === "nouveau" || S === "verification" ? 0 : 184000, seuil_c: 624780, pass_c: 4806000,
      pct: S === "volume" ? 100 : S === "nouveau" || S === "verification" ? 0 : 29, atteint: S === "volume" } : null,
    admin_seuil_social: () => DEMO === "admin" ? { annee: 2026, seuil_c: 624780, liste: [{ id: "demo-c1", prenom: "Inès", nom: "Moreau", ville: "Gap", ca_c: 471000, pct: 75, atteint: false },
      { id: "demo-c2", prenom: "Sofiane", nom: "Benali", ville: "Embrun", ca_c: 184000, pct: 29, atteint: false }] } : null,
    admin_conformite: () => DEMO === "admin" ? { le: new Date().toISOString(), annee: 2026, seuil_c: 624780, contrat_actuel: "2026-12-e",
      cleaneurs: { inscrits: 5, valides: 2, contrat_actuel: 2, contrat_ancien: 1, sans_contrat_valides: 0, bannis: 0 }, versions: [{ version: "2026-12-e", n: 2 }, { version: "2026-12-c", n: 1 }],
      assurances: { rc_pro_valides: 2, rc_pro_expirees: 0 }, missions: { propositions: 6, acceptees: 3, retirees_par_cleaneur: 1, refusees_par_client: 1, avec_frais: 1, prix_different: 0 },
      avertissements: [], seuil: { atteint: 0, proches: 1 }, cesu: { contrats: 1, signes_deux: 1, employeurs: 1, heures_max_semaine: 4 }, cesu_passages_sans_contrat: 0 } : null,
    carte_ouverture: () => DEMO === "admin" ? [
      { ville: "Gap", code_postal: "05000", lat: 44.5594, lon: 6.0786, attente: 3, clients: 4, formulaires: 2, cesu: 2, valides: 2, en_cours: 1, prevenue_le: null },
      { ville: "Briançon", code_postal: "05100", lat: 44.8986, lon: 6.6436, attente: 2, clients: 1, formulaires: 1, cesu: 0, valides: 0, en_cours: 1, prevenue_le: null },
      { ville: "Embrun", code_postal: "05200", lat: 44.5636, lon: 6.4953, attente: 1, clients: 2, formulaires: 0, cesu: 1, valides: 1, en_cours: 0, prevenue_le: null },
      { ville: "Tallard", code_postal: "05130", lat: 44.4622, lon: 6.0547, attente: 0, clients: 0, formulaires: 0, cesu: 0, valides: 1, en_cours: 0, prevenue_le: null }] : [],
    tese_gestion: () => DEMO === "admin" ? { salaries: [{ id: "demo-cesu-nora", prenom: "Nora", nom: "B.", ville: "Gap", code_postal: "05000", statut: "EN_VERIFICATION", le: jour(0, 15) }],
      pros: [{ id: "demo-hotel", prenom: "Julie", nom: "M.", societe: "Hôtel du Lac (démo)", ville: "Embrun", code_postal: "05200", type: "hotel", unites: 24, le: jour(0, 16) }], sans_reponse: 2 } : null,
    admin_anomalies: () => DEMO === "admin" ? { sans_cleaneur: 1, frais_en_attente: 1, cesu_a_confirmer: 1, cesu_desaccords: 0, cesu_mois_retard: 0,
      telephones_doubles: [{ telephone: "4521", n: 2 }], annulations_repetees: 0, rc_pro_expirees: 0, seuil_proches: 1 } : null,
    admin_parrainage: () => DEMO === "admin" ? { par_statut: { en_attente: 3, recompense: 2 }, par_type: { client: 3, cleaneur: 2 }, trente_jours: 4, ambassadeurs: 0, avantages_actifs: 9,
      meilleurs: [{ prenom: "Claire", nom: "D", ville: "Gap", code: "CLAIRE05", filleuls: 3, recompenses: 2 }, { prenom: "Inès", nom: "M", ville: "Gap", code: "INES05", filleuls: 2, recompenses: 0 }],
      derniers: [{ le: jour(-2), type: "client", statut: "en_attente", parrain: "Claire", filleul: "Paul" }, { le: jour(-6), type: "cleaneur", statut: "recompense", parrain: "Inès", filleul: "Nora" }] } : null,
    prevenir_ville: () => DEMO === "admin" ? { comptes: 4, attentes: 3, formulaires: ["exemple@cleaneroo.fr"] } : null,
    missions_disponibles: () => cleaner && P.dossier === "VALIDE" && S !== "probleme" ? lireBase().demandes.filter(d => d.statut === "PUBLIEE" && !d.cleaneur_id) : [],
    mes_missions: () => cleaner && S !== "probleme" ? lireBase().demandes.filter(d => d.cleaneur_id === ID && !["TERMINEE", "ANNULEE"].includes(d.statut)) : [],
    suivi_demande: a => lireBase().demandes.filter(d => d.reference === a?.p_reference),
    litiges_de: a => lireBase().demandes.some(d => d.reference === a?.p_reference && d.litige_demo)
      ? [{ id: "demo-l1", statut: "OUVERT", genre: "QUALITE", motif: "AUTRE", cree_le: jour(0, 9), decision: null, montant_decide_c: null }] : [],
  };
  /** Même règle que la base (outils/base-accepter-mission.sql), jouée sur les données fictives communes à tous les cadres. */
  const acceptationDemo = (nom, a) => {
    const T = lireBase(); T.propositions = T.propositions || [];
    const L = T.propositions, d = T.demandes.find(x => x.reference === a?.p_reference) || T.demandes.find(x => x.reference === L.find(p => p.id === a?.p_id)?.reference);
    const fermer = (ref, sauf) => L.filter(p => p.reference === ref && p.statut === "EN_ATTENTE" && p.id !== sauf).forEach(p => { p.statut = "CLOTUREE"; });
    if (nom === "mes_propositions") return L.filter(p => p.cleaneur_id === ID).map(p => ({ reference: p.reference, prix_c: p.prix_c, statut: p.statut, expire_le: p.expire_le, frais_c: p.frais_c }));
    if (nom === "propositions_de") return d?.statut === "PUBLIEE" ? L.filter(p => p.reference === d.reference && p.statut === "EN_ATTENTE")
      .map(p => ({ ...p, estimation_c: p.prix_c, note_cleaneur: "", raison: "", temps_sup_min: 0, exclusions: "" })).sort((x, y) => x.prix_c + x.frais_c - y.prix_c - y.frais_c) : [];
    if (nom === "retirer_proposition") { L.filter(p => p.reference === a?.p_reference && p.cleaneur_id === ID && p.statut === "EN_ATTENTE").forEach(p => { p.statut = "RETIREE"; }); sauver(T, "demandes"); return "ok"; }
    if (nom === "refuser_proposition") { const p = L.find(x => x.id === a?.p_id); if (p && p.statut === "EN_ATTENTE") p.statut = "REFUSEE"; sauver(T, "demandes"); return "ok"; }
    if (nom === "accepter_proposition") {
      const p = L.find(x => x.id === a?.p_id); if (!p || !d) return "introuvable";
      if (d.statut !== "PUBLIEE" || d.cleaneur_id) return "deja_prise";
      if (p.statut !== "EN_ATTENTE") return "expiree";
      Object.assign(d, { cleaneur_id: p.cleaneur_id, statut: "CONFIRMEE", estimation_c: p.prix_c + p.frais_c, creneau: p.autre_horaire || d.creneau });
      p.statut = "ACCEPTEE"; fermer(d.reference, p.id); sauver(T, "demandes"); return "ok";
    }
    // accepter_mission (le bouton du Cleaner)
    if (!cleaner || P.dossier !== "VALIDE") return "dossier";
    if (!d || d.statut !== "PUBLIEE" || d.cleaneur_id) return "indisponible";
    const frais = Number(a?.p_frais_c) || 0;
    if (frais < 0 || frais > 6000) return "frais";
    if (!frais && (d.urgence || d.choix_cleaneur === "directe")) {   // sans frais et attribution automatique : confirmée tout de suite, priorité sur les frais
      Object.assign(d, { cleaneur_id: ID, statut: "CONFIRMEE", creneau: a?.p_heure || d.creneau });
      fermer(d.reference, null); L.filter(p => p.reference === d.reference && p.cleaneur_id === ID && p.statut === "CLOTUREE").forEach(p => { p.statut = "ACCEPTEE"; });
      sauver(T, "demandes"); return "ok";
    }
    const mienne = L.find(p => p.reference === d.reference && p.cleaneur_id === ID);
    const ligne = { ...propositionDemo(d, ID, P.prenom || "Camille", frais), id: mienne?.id || `demo-p-${d.reference}-moi`, niveau: 1, note: null, nb_avis: 0, autre_horaire: a?.p_heure || null };
    if (mienne) Object.assign(mienne, ligne); else L.push(ligne);
    sauver(T, "demandes"); return "ok";
  };
  const majDemande = (ref, champs) => { const T = lireBase(); const d = T.demandes.find(x => x.reference === ref); if (!d) return false; Object.assign(d, champs); sauver(T, "demandes"); return true; };
  // Visiteur : personne n'est connecté ; une inscription ou une connexion s'arrête à l'écran « vérifiez vos e-mails » / à une erreur claire.
  if (DEMO_TYPES[DEMO].deconnecte) {
    const aucun = { data: { session: null, user: null }, error: null };
    return { ...clientDemoConnecte(), auth: {
      getSession: async () => aucun, getUser: async () => aucun, refreshSession: async () => aucun,
      onAuthStateChange: (f) => { setTimeout(() => f("INITIAL_SESSION", null), 0); return { data: { subscription: { unsubscribe() {} } } }; },
      signOut: async () => ({ error: null }), signUp: async () => ({ data: { user: { ...user, identities: [{}] }, session: null }, error: null }),
      signInWithPassword: async () => ({ data: { session: null, user: null }, error: { message: "Démo : la connexion est désactivée pour le visiteur." } }),
      signInWithOAuth: async () => ({ error: { message: "Indisponible en démo" } }), verifyOtp: async () => ({ data: { session: null, user: null }, error: { message: "Démo : code non vérifié." } }),
      resetPasswordForEmail: async () => ({ error: null }), resend: async () => ({ error: null }), updateUser: async () => ({ data: { user: null }, error: null }) } };
  }
  return clientDemoConnecte();
  function clientDemoConnecte() { return {
    auth: {
      getSession: async () => ({ data: { session }, error: null }), getUser: async () => ({ data: { user }, error: null }),
      onAuthStateChange: (f) => { setTimeout(() => f("SIGNED_IN", session), 0); return { data: { subscription: { unsubscribe() {} } } }; },
      signOut: async () => { quitterDemo(); return { error: null }; },
      signInWithPassword: async () => ({ data: { session, user }, error: null }), signUp: async () => ({ data: { session, user }, error: null }),
      signInWithOAuth: async () => ({ error: { message: "Indisponible en démo" } }), updateUser: async () => ({ data: { user }, error: null }),
      resetPasswordForEmail: async () => ({ error: null }), verifyOtp: async () => ({ data: { session, user }, error: null }), resend: async () => ({ error: null }),
      refreshSession: async () => ({ data: { session }, error: null }),
    },
    from: (table) => requete(table),
    rpc: async (nom, args) => {
      if (nom === "mon_profil") return { data: copie(P), error: null };
      if (nom === "choisir_option_carnet") { const T = lireBase(); T.carnet_options = [{ client_id: ID, actif: !!args?.p_actif, active_le: new Date().toISOString() }]; sauver(T, "carnet_options"); return { data: "ok", error: null }; }
      if (nom === "ajouter_statut") { if (!P.statuts.includes(args?.s)) P.statuts.push(args?.s); P.espace = args?.s; sauverProfil(); return { data: "ok", error: null }; }
      if (["accepter_mission", "mes_propositions", "propositions_de", "accepter_proposition", "refuser_proposition", "retirer_proposition"].includes(nom))
        return { data: acceptationDemo(nom, args), error: null };
      if (nom === "prendre_mission") return { data: majDemande(args?.p_reference, { cleaneur_id: ID, statut: "CONFIRMEE" }) ? "ok" : "deja_prise", error: null };
      if (nom === "avancer_mission") { majDemande(args?.p_reference, { statut: args?.p_statut }); return { data: "ok", error: null }; }
      if (nom in DYNAMIQUES) return { data: copie(DYNAMIQUES[nom](args)), error: null };
      if (DEMO === "admin" && ["decider_document", "decider_dossier_cleaneur", "definir_activites_rc_pro"].includes(nom)) {
        const T = lireBase(); T.cleaneurs_admin = T.cleaneurs_admin || cleanersAdminDemo();
        if (nom === "decider_document") { const x = (T.documents_cleaneur || []).find(r => r.id === args?.p_id);
          if (x) { x.statut = args.p_accepte ? "ACCEPTE" : "REFUSE"; x.motif = args.p_accepte ? "" : String(args.p_motif || "").slice(0, 500); } }
        const c = T.cleaneurs_admin.find(r => r.id === (args?.p_id || args?.p_cleaneur));
        if (nom === "decider_dossier_cleaneur" && c) {
          if (args.p_valide && !String(c.siret || "")) return { data: null, error: { message: "sans_siret" } };
          Object.assign(c, { dossier: args.p_valide ? "VALIDE" : "REFUSE", dossier_motif: args.p_valide ? "" : String(args.p_motif || "").slice(0, 500), valide_le: args.p_valide ? new Date().toISOString() : null });
          if (args.p_valide) for (const r of T.documents_cleaneur || []) if (r.cleaneur_id === c.id && r.statut === "A_VERIFIER") Object.assign(r, { statut: "ACCEPTE", motif: "" });
        }
        if (nom === "definir_activites_rc_pro" && c) c.rc_pro_activites = args?.p_activites || null;
        sauver(T, "documents_cleaneur");   // pas de message « simulée » : la décision se voit tout de suite à l'écran
        return { data: null, error: null };
      }
      if (/^(proposer|reserver|payer|annuler|signer|soumettre|envoyer|marquer|tout_|maj_|enregistrer|ajouter|supprimer|creer|valider|decider|noter)/.test(nom)) { signalerEcriture(); return { data: "ok", error: null }; }
      if (nom in RPC) return { data: copie(RPC[nom]), error: null };
      return { data: /^(mes_|missions|liste|demandes_|mon_historique|avis_|admin_)/.test(nom) ? [] : null, error: null };
    },
    storage: { from: () => ({ upload: async () => { signalerEcriture(); return { data: { path: "demo" }, error: null }; }, createSignedUrl: async chemin => ({ data: { signedUrl: /^demo\/[\w.-]+$/.test(chemin || "") ? `/assets/img/${chemin}` : "/assets/img/logo-complet-nuit.png" }, error: null }),
      getPublicUrl: () => ({ data: { publicUrl: "/assets/img/logo-complet-nuit.png" } }), remove: async () => ({ error: null }) }) },
    functions: { invoke: async () => ({ data: {}, error: null }) },
    channel: () => { const c = { on: () => c, subscribe: () => c, unsubscribe: () => {} }; return c; }, removeChannel: () => {},
  }; }
}
// Mur d'écrans : quand un autre cadre écrit dans la base commune, ce cadre se redessine (sauf s'il est en cours d'utilisation).
if (DEMO && canal) {
  let attente = null;
  canal.onmessage = () => {
    if (document.hasFocus()) return;
    clearTimeout(attente);
    attente = setTimeout(() => { dispatchEvent(new Event("cleaneroo-demo-maj")); dispatchEvent(new HashChangeEvent("hashchange")); }, 500);
  };
}

// 4. Bandeau, sortie, message après une écriture.
export function quitterDemo() {
  try { Object.keys(sessionStorage).filter(k => k === CLE || k === CLE_SITUATION || k.startsWith("demo-") || k.startsWith("demo:") || k.startsWith("cleaneroo-demo")).forEach(k => sessionStorage.removeItem(k)); } catch { /* rien */ }
  location.replace("/gestion.html");
}
let dernierAvis = 0;
function signalerEcriture(table = "") {
  if (["profils", "biens"].includes(table)) return;   // profil et logements : gardés pendant la démo, sans message
  if (Date.now() - dernierAvis < 4000) return;
  dernierAvis = Date.now();
  const t = document.createElement("div");
  t.className = "demo-toast"; t.textContent = "Démo : l'action est simulée, rien n'est enregistré.";
  document.body.appendChild(t); setTimeout(() => t.remove(), 3500);
}
function bandeau() {
  if (document.getElementById("bandeau-demo")) return;
  const b = document.createElement("div");
  b.id = "bandeau-demo";
  b.innerHTML = `<span><b>Mode démo</b><span class="demo-long"> · tout le site avec un compte fictif · rien n'est enregistré</span><span class="demo-court"> · rien n'est enregistré</span></span>
    <a class="demo-sommaire" href="/demo.html">Sommaire de la démo</a>
    <label class="interrupteur-demo" title="Revenir à l'administration"><span>Admin</span><input type="checkbox" checked aria-label="Mode démo"><i></i><span>Démo</span></label>`;
  b.querySelector("input").onchange = quitterDemo;
  document.body.prepend(b);
  const s = document.createElement("style");
  s.textContent = `#bandeau-demo{position:sticky;top:0;z-index:9999;display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center;justify-content:center;padding:7px 14px;background:#C2452A;color:#fff;font-size:14px}
    .demo-sommaire{color:#fff;font-weight:700;text-decoration:underline;text-underline-offset:3px}
    .interrupteur-demo{display:inline-flex;align-items:center;gap:8px;cursor:pointer;font-weight:700;user-select:none}
    .interrupteur-demo input{position:absolute;opacity:0;width:1px;height:1px}
    .interrupteur-demo i{position:relative;width:42px;height:24px;border-radius:999px;background:rgba(255,255,255,.35);transition:background .2s}
    .interrupteur-demo i::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:transform .2s}
    .interrupteur-demo input:checked+i{background:#04202A}.interrupteur-demo input:checked+i::after{transform:translateX(18px)}
    .interrupteur-demo input:focus-visible+i{outline:2px solid #fff;outline-offset:2px}
    .demo-court{display:none}@media (max-width:640px){.demo-long{display:none}.demo-court{display:inline}#bandeau-demo{flex-wrap:nowrap;font-size:13px;padding:6px 10px}}
    .demo-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:10000;background:#04202A;color:#fff;padding:10px 16px;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.25);font-size:14px}`;
  document.head.appendChild(s);
}
if (DEMO) {
  // Profil mémorisé pour l'en-tête, dès le premier affichage.
  const P = profilDemo(DEMO, SITUATION);
  // Écran demandé par le pilote : onglet d'une page d'espace (?onglet=planning&espace=pro).
  try { const u = new URLSearchParams(location.search), o = u.get("onglet"), e = u.get("espace"); if (o && e) localStorage.setItem(`cleaneroo-sous-onglet-${e}`, o); } catch { /* rien */ }
  if (DEMO_TYPES[DEMO].deconnecte) localStorage.removeItem("cleaneroo-moi"); else localStorage.setItem("cleaneroo-moi", JSON.stringify({ id: P.id, prenom: P.prenom, role: P.role, espace: P.espace, statuts: P.statuts, abonnePro: false, secteur: P.secteur, aSiret: !!P.siret }));
  if (DEMO !== "tout" && DEMO_TYPES[DEMO].role === "cleaneur") localStorage.setItem("cleaneroo-mode", "cleaneur");
  if (!DANS_CADRE) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bandeau); else bandeau(); }
  if (!location.hash) history.replaceState(null, "", location.pathname + location.search + DEMO_TYPES[DEMO].accueil);
}

// Partie 3 (03/12/2026) : robot de contrôle des écrans. Dans un cadre ouvert par le robot (?controle=<id>), les erreurs de la page
// sont transmises au pilote, qui les met dans le rapport. Aucun effet hors de ces cadres.
if (DEMO && DANS_CADRE) {
  const idControle = (() => { try { return new URLSearchParams(location.search).get("controle"); } catch { return null; } })();
  if (idControle) {
    const envoyer = message => { try { parent.postMessage({ cleanerooControle: idControle, message }, location.origin); } catch { /* rien */ } };
    addEventListener("error", e => envoyer(e.message || `Fichier non chargé : ${e.target?.src || e.target?.href || ""}`), true);
    addEventListener("unhandledrejection", e => envoyer(`Promesse rejetée : ${e.reason?.message || e.reason}`));
    const avant = console.error.bind(console);
    console.error = (...a) => { envoyer(a.map(x => x?.message || String(x)).join(" ")); avant(...a); };
  }
}
