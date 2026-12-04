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
  cesu: { nom: "Salarié(e) CESU", espace: "particulier", role: "client", accueil: "#/emploi-cesu" },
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
  try { Object.defineProperty(window, "localStorage", { value: memoire, configurable: true }); } catch { /* navigateur ancien */ }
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
  pro: [{ id: "demo-b5", nom: "T2 Vieille ville", type: "appartement", categorie: "logement", rue: "4 rue de France", codePostal: "05000", ville: "Gap", surface: 38, chambres: 1, sdb: 1 },
    { id: "demo-b6", nom: "Chalet Orcières", type: "maison", categorie: "logement", rue: "Les Estaris", codePostal: "05170", ville: "Orcières", surface: 95, chambres: 4, sdb: 2 },
    { id: "demo-b7", nom: "Studio Serre-Ponçon", type: "studio", categorie: "logement", rue: "Port de Savines", codePostal: "05160", ville: "Savines-le-Lac", surface: 24, chambres: 0, sdb: 1 }],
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
  const notifications = [{ id: "demo-n1", destinataire: ID, espace: "client", type: "info", niveau: "info", titre: "Bienvenue dans la démo",
    texte: "Toutes les données de cet espace sont fictives : rien n'est enregistré.", cree_le: jour(0, 8), lu: false, archivee_le: null, reference: null }];
  if (situation === "probleme") notifications.push(
    { id: "demo-n2", destinataire: ID, espace: "client", type: "paiement", niveau: "urgent", titre: "Paiement refusé", texte: "Votre banque a refusé le paiement de la réservation DEMO-104. Mettez à jour votre moyen de paiement.", cree_le: jour(0, 7), lu: false, archivee_le: null, reference: "DEMO-104" },
    { id: "demo-n3", destinataire: ID, espace: "cleaneur", type: "alerte", niveau: "urgent", titre: "Compte suspendu", texte: "Votre compte Cleaner est suspendu après un nouvel avertissement. Contactez le support.", cree_le: jour(-1, 18), lu: false, archivee_le: null, reference: null });
  const statutDoc = situation === "verification" ? "A_VERIFIER" : "ACCEPTE";   // statuts réels : A_VERIFIER, ACCEPTE, REFUSE (compte.js)
  return {
    biens: biens.map(b => ({ id: b.id, client_id: ID, espace_demo: b.espace_demo, donnees: b })),
    demandes, notifications,
    documents_cleaneur: vide ? [] : ["identite", "siret", "rc_pro", "urssaf", "photo_identite"].map((type, i) => ({ id: `demo-doc${i}`, cleaneur_id: ID, type, statut: statutDoc, motif: "", cree_le: jour(-15), expire_le: jour(300), chemin: "demo" })),
    periodes_fermees: [], factures: [], avis: [], messages: [],
  };
}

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
      statut: S === "verification" && i === 1 ? "INVITE" : "ACTIF", formations: ["socle"], telephone: `060000000${i % 10}` })) : [],
    cesu_mon_espace: DEMO === "cesu" ? { profil: { statut: { nouveau: "INCOMPLET", verification: "EN_VERIFICATION", probleme: "RETIRE" }[S] || "VALIDE",
      motif: S === "probleme" ? "Profil retiré après un signalement : contactez le support." : "", code_postal: "05000", ville: "Gap", rayon_km: 15, creneaux: {}, taches: S === "nouveau" ? [] : ["menage", "repassage"],
      experience_ans: 2, presentation: S === "nouveau" ? "" : "Sérieuse et discrète, j'aime le travail bien fait." }, charte: "cesu-salarie-2026-12-a", identite: null, plancher_net_c: 1090, contrats: [], mois: [], recommandations: [] } : null,
    cesu_offres_proches: DEMO === "cesu" && S === "volume" ? [["Gap", "05000", 3, 240], ["Chorges", "05230", 14, 180], ["Embrun", "05200", 27, 300]].map(([ville, code_postal, km, minutes_semaine], i) =>
      ({ id: `demo-o${i + 1}`, ville, code_postal, km, minutes_semaine, rythme: "semaine", salaire_propose_c: 1250, creneaux: { lun: ["matin"] }, taches: ["menage"] })) : [],
    mes_avertissements: S === "probleme" && cleaner ? { banni: true, nombre: 3, maximum: 2 } : { banni: false, nombre: 0 },
  };
  const visible = (table, r) => {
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
          const rows = table === "profils" ? [JSON.parse(JSON.stringify(P))] : JSON.parse(JSON.stringify(lignes(lireBase(), table, filtres)));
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
    // Back-office fictif : le Cleaner de la démo est le seul Cleaner inscrit.
    dossiers_cleaneurs: () => [{ ...profilDemo("cleaneur", S), email: "cleaner.demo@cleaneroo.fr", nb_documents: 5 }],
    mes_notifications: () => lireBase().notifications.filter(n => DEMO === "tout" || n.espace === (cleaner ? "cleaneur" : "client")),
    missions_disponibles: () => cleaner && P.dossier === "VALIDE" && S !== "probleme" ? lireBase().demandes.filter(d => d.statut === "PUBLIEE" && !d.cleaneur_id) : [],
    mes_missions: () => cleaner && S !== "probleme" ? lireBase().demandes.filter(d => d.cleaneur_id === ID && !["TERMINEE", "ANNULEE"].includes(d.statut)) : [],
    suivi_demande: a => lireBase().demandes.filter(d => d.reference === a?.p_reference),
    litiges_de: a => lireBase().demandes.some(d => d.reference === a?.p_reference && d.litige_demo)
      ? [{ id: "demo-l1", statut: "OUVERT", genre: "QUALITE", motif: "AUTRE", cree_le: jour(0, 9), decision: null, montant_decide_c: null }] : [],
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
      if (nom === "ajouter_statut") { if (!P.statuts.includes(args?.s)) P.statuts.push(args?.s); P.espace = args?.s; sauverProfil(); return { data: "ok", error: null }; }
      if (nom === "prendre_mission") return { data: majDemande(args?.p_reference, { cleaneur_id: ID, statut: "CONFIRMEE" }) ? "ok" : "deja_prise", error: null };
      if (nom === "avancer_mission") { majDemande(args?.p_reference, { statut: args?.p_statut }); return { data: "ok", error: null }; }
      if (nom in DYNAMIQUES) return { data: copie(DYNAMIQUES[nom](args)), error: null };
      if (/^(proposer|reserver|payer|annuler|signer|soumettre|envoyer|marquer|tout_|maj_|enregistrer|ajouter|supprimer|creer|valider|decider|noter)/.test(nom)) { signalerEcriture(); return { data: "ok", error: null }; }
      if (nom in RPC) return { data: copie(RPC[nom]), error: null };
      return { data: /^(mes_|missions|liste|demandes_|mon_historique|avis_|admin_)/.test(nom) ? [] : null, error: null };
    },
    storage: { from: () => ({ upload: async () => { signalerEcriture(); return { data: { path: "demo" }, error: null }; }, createSignedUrl: async () => ({ data: { signedUrl: "/assets/img/logo-complet-nuit.png" }, error: null }),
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
