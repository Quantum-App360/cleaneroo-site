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

export const DEMO_TYPES = {
  tout: { nom: "Tout le site", espace: "particulier", role: "cleaneur", accueil: "#/" },
  particulier: { nom: "Particulier", espace: "particulier", role: "client", accueil: "#/compte/particulier" },
  entreprise: { nom: "Professionnel (bureaux, commerces)", espace: "entreprise", role: "client", accueil: "#/compte/entreprise" },
  hotellerie: { nom: "Hôtel ou camping", espace: "hotellerie", role: "client", accueil: "#/compte/hotellerie" },
  pro: { nom: "Conciergerie ou SCI", espace: "pro", role: "client", accueil: "#/compte/pro" },
  cleaneur: { nom: "Cleaner indépendant", espace: "cleaneur", role: "cleaneur", accueil: "#/compte/cleaneur" },
  societe: { nom: "Société de nettoyage", espace: "cleaneur", role: "cleaneur", accueil: "#/compte/cleaneur" },
  cesu: { nom: "Salarié(e) CESU", espace: "particulier", role: "client", accueil: "#/emploi-cesu" },
};
const CLE = "cleaneroo-demo";

function typeDemande() {
  try {
    const p = new URLSearchParams(location.search).get("demo");
    if (p === "fin") { sessionStorage.removeItem(CLE); return null; }
    if (p && DEMO_TYPES[p]) { sessionStorage.setItem(CLE, p); return p; }
    const t = sessionStorage.getItem(CLE);
    return t && DEMO_TYPES[t] ? t : null;
  } catch { return null; }
}
export const DEMO = typeDemande();
export const modeDemo = () => !!DEMO;

// 1. Stockage isolé : localStorage de cet onglet = sessionStorage préfixé « demo: ».
if (DEMO) {
  const P = "demo:";
  const memoire = {
    getItem: k => sessionStorage.getItem(P + k),
    setItem: (k, v) => sessionStorage.setItem(P + k, String(v)),
    removeItem: k => sessionStorage.removeItem(P + k),
    clear: () => Object.keys(sessionStorage).filter(k => k.startsWith(P)).forEach(k => sessionStorage.removeItem(k)),
    key: i => Object.keys(sessionStorage).filter(k => k.startsWith(P)).map(k => k.slice(P.length))[i] ?? null,
    get length() { return Object.keys(sessionStorage).filter(k => k.startsWith(P)).length; },
  };
  try { Object.defineProperty(window, "localStorage", { value: memoire, configurable: true }); } catch { /* navigateur ancien */ }
}

// 2. Données fictives.
const ID = "00000000-0000-4000-8000-00000000d3e0";
const jour = (j, h = 9) => { const d = new Date(); d.setDate(d.getDate() + j); d.setHours(h, 0, 0, 0); return d.toISOString(); };
function profilDemo(t) {
  const T = DEMO_TYPES[t];
  const base = { id: ID, prenom: "Camille", nom: "Démo", telephone: "0600000000", civilite: "", code_postal: "05000", ville: "Gap", adresse: "12 avenue de la Démo",
    role: T.role, espace: T.espace, statuts: [T.espace], dossier: "BROUILLON", dossier_motif: "", prestations: [], zone_km: 20, siret: "", societe: "",
    secteur: "", abonnement_pro: "aucun", offre_conciergerie_fin: null, cree_le: jour(-20), disponibilites: {}, contrat_signe_le: null, contrat_version: null,
    banni_le: null, employeur_id: null, mission_test: null, lat: 44.5594, lon: 6.0786, code_parrain: "DEMO2026" };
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
  client_id: ID, cleaneur_id: statut === "PUBLIEE" ? null : "demo-cleaner", ville: "Gap", code_postal: "05000", adresse: "12 avenue de la Démo", prenom: "Camille", nom: "Démo",
  prix_c: 6500, estimation_c: 6500, duree_min: 180, minutes: 180, photos: [], acces: {}, details: {}, espace: "particulier", ...extra });
function tables(t) {
  const P = profilDemo(t), client = DEMO_TYPES[t].role === "client" || t === "tout";
  return {
    profils: [P],
    biens: (t === "tout" ? Object.values(BIENS).flat() : BIENS[t] || []).map(b => ({ id: b.id, client_id: ID, donnees: b })),
    demandes: client ? [demande(1, t === "entreprise" ? "office" : t === "pro" || t === "hotellerie" ? "rental" : "home", "CONFIRMEE", 3),
      demande(2, "windows", "PUBLIEE", 9), demande(3, "home", "TERMINEE", -12)] : [],
    notifications: [{ id: "demo-n1", destinataire: ID, espace: client ? "client" : "cleaneur", type: "info", niveau: "info", titre: "Bienvenue dans la démo",
      texte: "Toutes les données de cet espace sont fictives : rien n'est enregistré.", cree_le: jour(0, 8), lu: false, archivee_le: null, reference: null }],
    documents_cleaneur: P.role === "cleaneur" || t === "tout" ? ["identite", "siret", "rc_pro", "urssaf", "photo_identite"].map((type, i) => ({ id: `demo-doc${i}`, cleaneur_id: ID, type, statut: "VALIDE", motif: "", cree_le: jour(-15), expire_le: jour(300), chemin: "demo" })) : [], periodes_fermees: [], factures: [], avis: [], messages: [],
  };
}

// 3. Client Supabase fictif (même interface que supabase-js pour ce que le site utilise).
export function clientDemo() {
  let T; try { T = JSON.parse(sessionStorage.getItem("demo-base") || "null"); } catch { T = null; }
  if (!T) T = tables(DEMO);
  const sauver = () => { try { sessionStorage.setItem("demo-base", JSON.stringify(T)); } catch { /* plein */ } };
  const P = T.profils[0];
  const user = { id: ID, email: "demo@cleaneroo.fr", user_metadata: { prenom: P.prenom, nom: P.nom }, app_metadata: { provider: "email" } };
  const session = { user, access_token: "demo", expires_at: Math.floor(Date.now() / 1000) + 86400 };
  const RPC = {
    est_admin: false, cleaneur_actif: P.role === "cleaneur", reservations_ouvertes: false, cesu_etat_actuel: "inscriptions", cesu_visible: true,
    mes_notifications: T.notifications, mes_conversations: [{ fil: `support:${ID}`, titre: "Cleaneroo · Support", dernier: "Bienvenue dans la démo !", maj_le: jour(0, 8), non_lus: 1 }],
    messages_du_fil: [{ id: "demo-m1", auteur: null, role: "support", texte: "Bienvenue dans la démo de Cleaneroo : explorez librement, rien n'est enregistré.", cree_le: jour(0, 8) }],
    tableau_cleaneur: P.role === "cleaneur" ? { formule: "gratuit", missions_terminees: 4, nb_avis: 3, note_moyenne: 4.8, pourboires_c: 1500, gains_mois_c: 31200, dispo_urgence_jusqu: null } : null,
    mes_salaries: DEMO === "societe" ? [{ id: "demo-s1", prenom: "Inès", nom: "Démo", statut: "ACTIF", formations: ["socle"], telephone: "0600000001" },
      { id: "demo-s2", prenom: "Karim", nom: "Démo", statut: "ACTIF", formations: ["socle"], telephone: "0600000002" }] : [],
    cesu_mon_espace: DEMO === "cesu" ? { profil: { statut: "INCOMPLET", code_postal: "05000", ville: "Gap", rayon_km: 15, creneaux: {}, taches: [], experience_ans: 2, presentation: "" }, charte: "cesu-salarie-2026-12-a", identite: null, plancher_net_c: 1090, contrats: [], mois: [], recommandations: [] } : null,
  };
  const lignes = (table, filtres) => (T[table] || []).filter(r => filtres.every(([c, v]) => !(c in r) || String(r[c]) === String(v)));
  const appliquer = (table, op, v, filtres) => {
    T[table] = T[table] || [];
    const liste = Array.isArray(v) ? v : [v];
    if (op === "insert" || op === "upsert") for (const x of liste) {
      const ligne = { client_id: ID, ...x }, i = T[table].findIndex(r => r.id != null && r.id === ligne.id);
      if (i >= 0) T[table][i] = { ...T[table][i], ...ligne }; else T[table].push(ligne);
    }
    if (op === "update") for (const r of lignes(table, filtres)) Object.assign(r, v);
    if (op === "delete") { const a = new Set(lignes(table, filtres)); T[table] = T[table].filter(r => !a.has(r)); }
    sauver();
  };
  const requete = (table) => {
    const filtres = []; let unique = false, op = null, valeur = null;
    const q = new Proxy(function () {}, {
      get(o, k) {
        if (k === "then") return (ok, ko) => {
          if (op) { appliquer(table, op, valeur, filtres); signalerEcriture(table); return Promise.resolve({ data: null, error: null }).then(ok, ko); }
          const rows = JSON.parse(JSON.stringify(lignes(table, filtres)));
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
  return {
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
      if (nom === "mon_profil") return { data: JSON.parse(JSON.stringify(P)), error: null };
      if (nom === "ajouter_statut") { if (!P.statuts.includes(args?.s)) P.statuts.push(args?.s); P.espace = args?.s; sauver(); return { data: "ok", error: null }; }
      if (/^(proposer|reserver|payer|annuler|signer|soumettre|envoyer|marquer|tout_|maj_|enregistrer|ajouter|supprimer|creer|valider|decider|noter)/.test(nom)) { signalerEcriture(); return { data: "ok", error: null }; }
      if (nom in RPC) return { data: JSON.parse(JSON.stringify(RPC[nom])), error: null };
      return { data: /^(mes_|missions|liste|demandes_|mon_historique|avis_)/.test(nom) ? [] : null, error: null };
    },
    storage: { from: () => ({ upload: async () => { signalerEcriture(); return { data: { path: "demo" }, error: null }; }, createSignedUrl: async () => ({ data: { signedUrl: "/assets/img/logo-complet-nuit.png" }, error: null }),
      getPublicUrl: () => ({ data: { publicUrl: "/assets/img/logo-complet-nuit.png" } }), remove: async () => ({ error: null }) }) },
    functions: { invoke: async () => ({ data: {}, error: null }) },
    channel: () => { const c = { on: () => c, subscribe: () => c, unsubscribe: () => {} }; return c; }, removeChannel: () => {},
  };
}

// 4. Bandeau, sortie, message après une écriture.
export function quitterDemo() {
  try { Object.keys(sessionStorage).filter(k => k === CLE || k === "demo-base" || k.startsWith("demo:")).forEach(k => sessionStorage.removeItem(k)); } catch { /* rien */ }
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
    <label class="interrupteur-demo" title="Revenir à l'administration"><span>Admin</span><input type="checkbox" checked aria-label="Mode démo"><i></i><span>Démo</span></label>`;
  b.querySelector("input").onchange = quitterDemo;
  document.body.prepend(b);
  const s = document.createElement("style");
  s.textContent = `#bandeau-demo{position:sticky;top:0;z-index:9999;display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center;justify-content:center;padding:7px 14px;background:#C2452A;color:#fff;font-size:14px}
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
  const P = profilDemo(DEMO);
  localStorage.setItem("cleaneroo-moi", JSON.stringify({ id: P.id, prenom: P.prenom, role: P.role, espace: P.espace, statuts: P.statuts, abonnePro: false, secteur: P.secteur, aSiret: !!P.siret }));
  if (DEMO !== "tout" && DEMO_TYPES[DEMO].role === "cleaneur") localStorage.setItem("cleaneroo-mode", "cleaneur");
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bandeau); else bandeau();
  if (!location.hash) history.replaceState(null, "", location.pathname + location.search + DEMO_TYPES[DEMO].accueil);
}
