// Cleaneroo Sentinel X, lot 1 (27/12/2026, Vincent : « Go lot 1 »). Centre de sécurité du back-office, réservé aux administrateurs.
// Règle du cahier des charges : aucun faux indicateur. Chaque chiffre vient d'une vraie source ; un agent sans source est affiché
// « en attente », jamais « opérationnel ». Sources : sante_site() (outils/base-sante-site.sql), sentinel_audit(), sentinel_connexions(),
// sentinel_sauvegardes(), sentinel_disponibilite(), sentinel_journal (outils/base-sentinel.sql), robots GitHub (API publique),
// leçons apprises (assets/data/controle/apprentissage.json). Rien ici ne modifie le site ni les données, sauf l'ajout d'une note
// au journal (qu'on ne peut ni modifier ni effacer).
import { supabase } from "./donnees.js";
import { modeDemo } from "./demo.js";
import { etatTache } from "./gestion-sante.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const DEPOT = "Quantum-App360/cleaneroo-site";
const NIVEAUX = { critique: ["Critique", "#FF5A6E"], attention: ["Attention", "#F7C04A"], info: ["Info", "#5AC8FA"], ok: ["En ordre", "#2EE6A6"] };

/** Les huit agents du plan : nom, mission, lot où ils sont branchés. */
export const AGENTS = [
  ["titan", "TITAN", "Bouclier : règles d'accès de la base", 1], ["phantom", "PHANTOM", "Audit : base, en-têtes, réglages", 1],
  ["phoenix", "PHOENIX", "Sauvegardes et restauration", 1], ["watchtower", "WATCHTOWER", "Surveillance : site, tâches, connexions", 1],
  ["archivist", "ARCHIVIST", "Mémoire : incidents et leçons", 1], ["oracle", "ORACLE", "Veille des failles (CERT-FR, OSV)", 3],
  ["nexus", "NEXUS", "Sentinel AI, en lecture seule", 3], ["aegis", "AEGIS", "Défense active, validée par un admin", 4]];

/** En-têtes de sécurité attendus sur cleaneroo.fr : nom, rôle, réglable sur GitHub Pages ? */
export const ENTETES = [["strict-transport-security", "Force le HTTPS", true], ["content-security-policy", "Limite les scripts autorisés (posée dans la page)", false],
  ["x-frame-options", "Empêche d'afficher le site dans un cadre piégé", false], ["x-content-type-options", "Bloque les fichiers déguisés", false],
  ["referrer-policy", "Limite ce qui est transmis aux autres sites", false], ["permissions-policy", "Coupe caméra, micro, position par défaut", false]];

/** Statut de chaque agent selon les sources réellement lues (fonction pure, testée). */
export function etatAgents(d = {}) {
  const source = { titan: d.audit, phantom: d.audit, phoenix: d.sauv, watchtower: d.sante || d.dispo || d.conn, archivist: d.journal };
  return Object.fromEntries(AGENTS.map(([id, , , lot]) => {
    if (lot > 1) return [id, { etat: "attente", texte: `En attente · lot ${lot}` }];
    if (!source[id]) return [id, { etat: "absent", texte: "Source pas encore branchée" }];
    if (id === "watchtower" && !(d.sante && d.dispo && d.conn)) return [id, { etat: "partiel", texte: "Branché en partie" }];
    return [id, { etat: "branche", texte: "Branché" }];
  }));
}

/** Constats du Vulnerability Lab, tirés des vraies données (fonction pure, testée). Chaque constat : id, gravité, composant, preuve. */
export function constats(audit, dispo) {
  const c = [];
  const ajouter = (gravite, composant, titre, description, preuve, recommandation) =>
    c.push({ gravite, composant, titre, description, preuve, recommandation, statut: "Ouvert" });
  if (audit) {
    if (audit.admins > 0 && (audit.admins_double_auth || 0) < audit.admins)
      ajouter("critique", "Connexions", "Double authentification des administrateurs", "Un mot de passe volé suffit aujourd'hui pour ouvrir le back-office.",
        `${audit.admins_double_auth || 0} administrateur(s) sur ${audit.admins} avec un second facteur vérifié.`, "Activer la double authentification (code à 6 chiffres) pour chaque compte administrateur.");
    if ((audit.tables_sans_rls || []).length)
      ajouter("critique", "Base de données", "Tables sans protection par ligne", "Ces tables n'ont pas de règles d'accès : selon leurs droits, elles peuvent être lues ou modifiées avec la clé publique du site.",
        audit.tables_sans_rls.join(", "), "Activer la protection par ligne et écrire les règles d'accès de chaque table.");
    if ((audit.regles_ouvertes || []).length)
      ajouter("critique", "Base de données", "Règles d'écriture ouvertes à tous", "Des visiteurs sans compte peuvent écrire dans ces tables sans condition.",
        audit.regles_ouvertes.map(r => `${r.table} · ${r.regle} (${r.action})`).join(", "), "Restreindre chaque règle à un rôle et à une condition.");
    if ((audit.fonctions_sans_chemin || []).length)
      ajouter("attention", "Base de données", "Fonctions privilégiées sans chemin fixé", "Une fonction qui s'exécute avec des droits élevés doit fixer son chemin de recherche, sinon un objet piégé peut s'y substituer.",
        audit.fonctions_sans_chemin.join(", "), "Ajouter « set search_path to '' » à chacune.");
    if ((audit.fonctions_anon || []).length)
      ajouter("info", "Base de données", "Fonctions privilégiées appelables sans compte", "Certaines sont voulues (pages publiques, inscription). Chacune doit être relue : elle ne doit rien renvoyer de personnel.",
        audit.fonctions_anon.join(", "), "Relire chaque fonction de la liste et retirer le droit aux visiteurs quand il n'est pas nécessaire.");
    if ((audit.stockage_public || []).length)
      ajouter("info", "Stockage", "Dossiers de fichiers publics", "Tout fichier de ces dossiers est lisible par quiconque a son adresse.",
        audit.stockage_public.join(", "), "Vérifier qu'aucune donnée personnelle n'y est rangée.");
  }
  ajouter("attention", "Sauvegardes", "Sauvegardes rangées dans le même projet", "Si le projet Supabase est perdu ou piraté, les sauvegardes le sont avec lui.",
    "Stockage « sauvegardes » du projet Supabase de production, 7 jours.", "Copier chaque nuit la sauvegarde hors de Supabase (décision à prendre).");
  const h = dispo?.derniere?.entetes;
  if (h) {
    const cles = Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v]));
    const manquants = ENTETES.filter(([n]) => !(n in cles));
    if (manquants.length)
      ajouter("info", "Site", "En-têtes de sécurité absents", "GitHub Pages ne permet pas de les régler : la politique de scripts est posée dans la page, les autres demandent un relais (par exemple Cloudflare) devant le site.",
        manquants.map(([n, r]) => `${n} (${r})`).join(" · "), "Étudier un relais devant cleaneroo.fr pour poser ces en-têtes.");
  }
  const ordre = { critique: 0, attention: 1, info: 2 };
  // numéros attribués après le tri : SX-001 est toujours le plus grave
  return c.sort((a, b) => ordre[a.gravite] - ordre[b.gravite]).map((x, i) => ({ id: `SX-${String(i + 1).padStart(3, "0")}`, ...x }));
}

/** Contrôles du Command Center : un par sujet, avec son agent et son niveau (fonction pure, testée). */
export function controles(d = {}, maintenant = Date.now()) {
  const l = [];
  const pousser = (agent, titre, niveau, detail) => l.push({ agent, titre, niveau, detail });
  if (d.dispo && d.dispo.mesures_24h) {
    const pct = Math.round(d.dispo.ok_24h / d.dispo.mesures_24h * 1000) / 10;
    const der = d.dispo.derniere;
    pousser("watchtower", "Le site répond", der && der.code >= 200 && der.code < 400 ? (pct >= 99 ? "ok" : "attention") : "critique",
      `${pct} % de réponses en 24 h (${d.dispo.mesures_24h} mesures) · dernière : ${der?.code ? `code ${der.code}` : esc(der?.erreur || "pas de réponse")}`);
  } else pousser("watchtower", "Le site répond", "info", "Mesure en attente : elle démarre avec outils/base-sentinel.sql (toutes les 15 min).");
  if (d.sante) {
    const t = (d.sante.taches || []).map(x => etatTache(x, maintenant)[0]);
    const ko = t.filter(e => e === "echec" || e === "retard").length;
    pousser("watchtower", "Tâches automatiques", ko ? "attention" : "ok", ko ? `${ko} tâche(s) en échec ou en retard sur ${t.length}` : `${t.length} tâche${t.length > 1 ? "s" : ""} en ordre`);
    const a = d.sante.appels_24h || {}, rates = Object.entries(a).filter(([k]) => k === "sans_reponse" || Number(k) >= 400).reduce((s, [, n]) => s + n, 0);
    pousser("watchtower", "Appels serveur de la base", rates >= 3 ? "attention" : "ok", `${rates} en échec sur ${Object.values(a).reduce((s, n) => s + n, 0)} en 24 h`);
  }
  if (d.sauv) {
    const der = d.sauv[0], h = der ? (maintenant - Date.parse(`${der.date}T03:00:00`)) / 36e5 : Infinity;
    pousser("phoenix", "Sauvegarde de la nuit", !der ? "critique" : h > 36 ? "critique" : der.sommaire ? "ok" : "attention",
      der ? `Dernière : ${der.date} · ${der.fichiers} fichiers${der.sommaire ? "" : " · sommaire absent"}` : "Aucune sauvegarde trouvée");
  }
  pousser("phoenix", "Copie hors de Supabase", "attention", "Pas en place : décision à prendre (où ranger la copie).");
  if (d.mfa) {
    const sans = d.mfa.admins.filter(a => !a.double_auth);
    pousser("titan", "Double authentification des admins", sans.length ? "critique" : d.mfa.exigee_par_la_base ? "ok" : "attention",
      sans.length ? `Pas encore activée : ${sans.map(a => a.nom).join(", ")}` : d.mfa.exigee_par_la_base ? "Activée pour tous et exigée par la base" : "Activée pour tous ; reste à la faire exiger par la base (étape 2)");
  }
  if (d.audit) {
    const mfa = d.audit.admins ? d.audit.admins_double_auth >= d.audit.admins : true;
    if (!d.mfa)
      pousser("titan", "Double authentification des admins", mfa ? "ok" : "critique", `${d.audit.admins_double_auth || 0}/${d.audit.admins} administrateur(s)`);
    const n = (d.audit.tables_sans_rls || []).length;
    pousser("titan", "Règles d'accès de la base", n ? "critique" : "ok", n ? `${n} table(s) sans protection par ligne` : `${d.audit.tables_total} tables protégées`);
  }
  for (const r of d.robots || []) pousser("phantom", `Robot « ${r.nom} »`, r.conclusion === "success" ? "ok" : r.conclusion ? "attention" : "info",
    `${r.conclusion === "success" ? "Réussi" : r.conclusion ? "À regarder" : "En cours"} · ${new Date(r.le).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`);
  pousser("phantom", "Conseiller de sécurité Supabase", "info", "Non branché : le jeton SUPABASE_ACCESS_TOKEN doit être ajouté dans GitHub (Michael).");
  return l;
}

const resume = l => l.some(x => x.niveau === "critique") ? "critique" : l.some(x => x.niveau === "attention") ? "attention" : "ok";
const ACTIONS = { login: "Connexion", logout: "Déconnexion", user_signedup: "Inscription", user_recovery_requested: "Mot de passe oublié", user_repeated_signup: "Inscription en double",
  token_refreshed: "Session prolongée", user_modified: "Compte modifié", user_deleted: "Compte supprimé", user_confirmation_requested: "Confirmation demandée", user_invited: "Invitation" };

async function robotsGitHub() {
  try {
    const r = await fetch(`https://api.github.com/repos/${DEPOT}/actions/runs?per_page=40`, { headers: { Accept: "application/vnd.github+json" } });
    if (!r.ok) return null;
    const vus = new Map();
    for (const x of (await r.json()).workflow_runs || []) if (!vus.has(x.name)) vus.set(x.name, { nom: x.name === "pages-build-deployment" ? "Mise en ligne" : x.name, conclusion: x.conclusion, le: x.updated_at });
    return [...vus.values()];
  } catch { return null; }
}

async function lecons() {
  try { const r = await fetch("/assets/data/controle/apprentissage.json", { cache: "no-store" }); return r.ok ? (await r.json()).lecons || [] : []; } catch { return []; }
}

/** Données fictives du mode démo (aucune donnée réelle n'est montrée en démo). */
function donneesDemo() {
  const maint = Date.now(), jour = n => new Date(maint - n * 864e5).toISOString().slice(0, 10);
  return {
    audit: { admins: 2, admins_double_auth: 0, tables_total: 96, tables_sans_rls: [], regles_ouvertes: [], fonctions_sans_chemin: ["exemple_demo"], fonctions_anon: ["inscrits_points_publics", "inscription_client"], stockage_public: ["vitrines"], secrets_coffre: 3, extensions: { pg_net: "0.14", pg_cron: "1.6" } },
    dispo: { mesures_24h: 96, ok_24h: 96, mesures_30j: 2800, ok_30j: 2796, derniere: { code: 200, entetes: { "strict-transport-security": "max-age=31556952" } }, pannes: [],
      par_heure: Array.from({ length: 48 }, (_, i) => ({ h: new Date(maint - (47 - i) * 36e5).toISOString(), ok: i === 20 ? 3 : 4, n: 4 })) },
    conn: { par_jour: Array.from({ length: 14 }, (_, i) => ({ jour: jour(13 - i), connexions: 3 + ((i * 7) % 9), echecs: i % 5 === 0 ? 1 : 0 })),
      par_action_24h: { login: 7, token_refreshed: 40, user_signedup: 2 }, par_action_7j: { login: 52, user_signedup: 11, user_recovery_requested: 3 },
      derniers: [{ le: new Date(maint - 6e5).toISOString(), action: "login", compte: "demo@exemple.fr", adresse: "—" }] },
    sauv: [0, 1, 2, 3, 4, 5, 6].map(n => ({ date: jour(n), fichiers: 104, octets: 2.1e6, sommaire: true })),
    sante: { taches: [{ nom: "demo", frequence: "*/15 * * * *", active: true, statut: "succeeded", dernier: new Date(maint - 3e5).toISOString(), echecs_24h: 0 }], appels_24h: { 200: 120 } },
    journal: [{ le: new Date(maint - 864e5).toISOString(), agent: "archivist", niveau: "info", titre: "Exemple de note (démo)", detail: "Aucune donnée réelle en mode démo." }],
    mfa: { admins: [{ id: "a1", nom: "Admin DÉMO", moi: true, double_auth: true }, { id: "a2", nom: "Second admin (démo)", moi: false, double_auth: false }], ma_session_aal2: true, exigee_par_la_base: false },
    robots: [{ nom: "Tests", conclusion: "success", le: new Date(maint - 36e5).toISOString() }, { nom: "Sécurité", conclusion: "success", le: new Date(maint - 2 * 864e5).toISOString() }]
  };
}

async function charger() {
  if (modeDemo()) return { ...donneesDemo(), lecons: await lecons(), demo: true };
  const rpc = async n => { const { data, error } = await supabase.rpc(n); return error ? null : data; };
  const [audit, conn, sauv, dispo, sante, robots, lec, jr, mfa] = await Promise.all([rpc("sentinel_audit"), rpc("sentinel_connexions"), rpc("sentinel_sauvegardes"),
    rpc("sentinel_disponibilite"), rpc("sante_site"), robotsGitHub(), lecons(),
    supabase.from("sentinel_journal").select("*").order("le", { ascending: false }).limit(30).then(r => r.error ? null : r.data, () => null), rpc("admins_double_auth")]);
  return { audit, conn, sauv, dispo, sante, robots, lecons: lec, journal: jr, mfa };
}

const pastille = n => `<span class="sx-pastille" style="--c:${NIVEAUX[n][1]}">${NIVEAUX[n][0]}</span>`;
const quand = d => d ? new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
const taille = o => o > 1e6 ? `${(o / 1e6).toFixed(1).replace(".", ",")} Mo` : `${Math.round((o || 0) / 1e3)} Ko`;

function barres(valeurs, couleur, titre) {
  const max = Math.max(1, ...valeurs.map(v => v.v)), w = 100 / Math.max(1, valeurs.length);
  return `<svg class="sx-barres" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="${esc(titre)}">${valeurs.map((v, i) =>
    `<rect x="${i * w + w * .15}" y="${40 - v.v / max * 38}" width="${w * .7}" height="${v.v / max * 38}" rx=".6" fill="${v.c || couleur}"><title>${esc(v.t)}</title></rect>`).join("")}</svg>`;
}

/** Schéma de l'architecture : un clic sur une brique affiche son état. */
function schema(l, d) {
  const etat = agent => resume(l.filter(x => x.agent === agent));
  const briques = [["site", "Site cleaneroo.fr", "GitHub Pages", 70, 40, resume(l.filter(x => x.titre === "Le site répond" || x.titre.startsWith("Robot")))],
    ["base", "Base de données", "Supabase · Postgres", 250, 40, etat("titan")], ["auth", "Connexions", "Supabase Auth", 250, 120, d.audit ? (d.audit.admins_double_auth >= d.audit.admins ? "ok" : "critique") : "info"],
    ["taches", "Tâches et fonctions", "pg_cron · 29 fonctions", 430, 40, resume(l.filter(x => x.agent === "watchtower" && x.titre !== "Le site répond"))],
    ["sauv", "Sauvegardes", "stockage privé · 7 j", 430, 120, etat("phoenix")], ["ext", "Services extérieurs", "Stripe, Resend, IA", 610, 80, "info"]];
  const pos = Object.fromEntries(briques.map(b => [b[0], b]));
  const lien = (a, b) => `<path d="M${pos[a][3] + 70} ${pos[a][4] + 22}C${(pos[a][3] + pos[b][3]) / 2 + 70} ${pos[a][4] + 22} ${(pos[a][3] + pos[b][3]) / 2 + 30} ${pos[b][4] + 22} ${pos[b][3] - 0} ${pos[b][4] + 22}" class="sx-lien"/>`;
  return `<svg class="sx-schema" viewBox="0 0 760 180" role="img" aria-label="Architecture de Cleaneroo et état de chaque brique">
    ${lien("site", "base")}${lien("site", "auth")}${lien("base", "taches")}${lien("base", "sauv")}${lien("taches", "ext")}
    ${briques.map(([id, nom, sous, x, y, n]) => `<g class="sx-brique" data-sx-brique="${id}" tabindex="0" role="button" aria-label="${esc(nom)} : ${NIVEAUX[n][0]}">
      <rect x="${x - 70}" y="${y}" width="140" height="44" rx="10" style="--c:${NIVEAUX[n][1]}"/><circle cx="${x - 56}" cy="${y + 22}" r="4" fill="${NIVEAUX[n][1]}"/>
      <text x="${x - 46}" y="${y + 19}" class="sx-b-nom">${esc(nom)}</text><text x="${x - 46}" y="${y + 34}" class="sx-b-sous">${esc(sous)}</text></g>`).join("")}</svg>`;
}

function vueCommand(d, l) {
  const ph = d.dispo?.par_heure || [];
  return `<div class="sx-grille">${l.map(x => `<article class="sx-carte sx-ctrl" style="--c:${NIVEAUX[x.niveau][1]}"><header><span>${esc(x.agent.toUpperCase())}</span>${pastille(x.niveau)}</header>
      <h3>${esc(x.titre)}</h3><p>${esc(x.detail)}</p></article>`).join("")}</div>
    ${d.mfa ? `<section class="sx-carte"><h3>Double authentification des administrateurs</h3><table class="sx-table"><tr><th>Administrateur</th><th>Code à 6 chiffres</th><th></th></tr>
      ${d.mfa.admins.map(a => `<tr><td>${esc(a.nom || "—")}${a.moi ? " <span class=\"sx-muet\">(vous)</span>" : ""}</td><td><span class="sx-pastille" style="--c:${NIVEAUX[a.double_auth ? "ok" : "critique"][1]}">${a.double_auth ? "Activée" : "Pas encore activée"}</span></td>
        <td>${!a.moi && a.double_auth ? `<button type="button" class="sx-petit" data-sx-reinit="${esc(a.id)}" data-nom="${esc(a.nom)}">Réinitialiser (téléphone perdu)</button>` : ""}</td></tr>`).join("")}</table>
      <p class="sx-muet">${d.mfa.exigee_par_la_base ? "La base exige le code : un mot de passe seul n'ouvre plus aucune donnée réservée." : "Le back-office demande le code. Quand tous l'ont activé, la base pourra l'exiger elle-même (outils/base-mfa-obligatoire.sql)."}</p></section>` : ""}
    <section class="sx-carte"><h3>Architecture</h3><p class="sx-muet">Cliquez une brique pour voir son état.</p>${schema(l, d)}<div class="sx-detail" data-sx-detail hidden></div></section>
    <section class="sx-carte"><h3>Disponibilité du site, 48 h</h3>${ph.length ? barres(ph.map(p => ({ v: p.n, c: p.ok < p.n ? NIVEAUX.critique[1] : NIVEAUX.ok[1], t: `${quand(p.h)} : ${p.ok}/${p.n} réponses` })), NIVEAUX.ok[1], "Disponibilité par heure")
      + `<p class="sx-muet">${d.dispo.ok_30j}/${d.dispo.mesures_30j} réponses sur 30 jours · une mesure toutes les 15 minutes, faite par la base.</p>` : `<p class="sx-muet">Pas encore de mesure : elles démarrent avec outils/base-sentinel.sql.</p>`}</section>`;
}

function vueLab(d) {
  const c = constats(d.audit, d.dispo);
  return `${d.audit ? "" : `<p class="sx-alerte">Audit de la base non branché : appliquez outils/base-sentinel.sql.</p>`}
    <div class="sx-compteurs">${["critique", "attention", "info"].map(n => `<div style="--c:${NIVEAUX[n][1]}"><b>${c.filter(x => x.gravite === n).length}</b><span>${NIVEAUX[n][0]}</span></div>`).join("")}</div>
    ${c.map(x => `<details class="sx-carte sx-constat" style="--c:${NIVEAUX[x.gravite][1]}"><summary><code>${x.id}</code>${pastille(x.gravite)}<b>${esc(x.titre)}</b><span class="sx-muet">${esc(x.composant)} · ${x.statut}</span></summary>
      <p>${esc(x.description)}</p><p><b>Preuve technique :</b> <span class="sx-preuve">${esc(x.preuve)}</span></p><p><b>Recommandation :</b> ${esc(x.recommandation)}</p></details>`).join("")}
    <p class="sx-muet">Les correctifs ne sont jamais appliqués d'ici : chacun passe par un script relu et validé, puis par les tests.</p>`;
}

function vuePhoenix(d) {
  const s = d.sauv;
  return `${s ? "" : `<p class="sx-alerte">Liste des sauvegardes non branchée : appliquez outils/base-sentinel.sql.</p>`}
    <section class="sx-carte"><h3>Sauvegardes présentes (${s?.length || 0})</h3>${s?.length ? `<table class="sx-table"><tr><th>Nuit du</th><th>Fichiers</th><th>Taille</th><th>Sommaire</th></tr>
      ${s.map(x => `<tr><td>${esc(x.date)}</td><td>${x.fichiers}</td><td>${taille(x.octets)}</td><td>${x.sommaire ? "Oui" : "Non"}</td></tr>`).join("")}</table>` : `<p class="sx-muet">Aucune sauvegarde lue.</p>`}
      <p class="sx-muet">Copie de toutes les tables chaque nuit, gardée 7 jours, dans le stockage privé du même projet Supabase. La vérification (relecture et comparaison des lignes) tourne côté serveur.</p></section>
    <section class="sx-carte"><h3>Ce qui manque encore</h3><ul class="sx-liste"><li>Une copie hors de Supabase : sans elle, la perte du projet emporte aussi les sauvegardes.</li>
      <li>Un essai de restauration réel, sur un projet de test séparé (lot 5).</li></ul></section>`;
}

function vueWatch(d) {
  const c = d.conn, j = c?.par_jour || [];
  const ligne = o => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<tr><td>${esc(ACTIONS[k] || k)}</td><td>${n}</td></tr>`).join("");
  const taches = (d.sante?.taches || []).filter(t => ["echec", "retard"].includes(etatTache(t)[0]));
  return `${c ? "" : `<p class="sx-alerte">Journal des connexions non branché : appliquez outils/base-sentinel.sql.</p>`}
    ${j.length ? `<section class="sx-carte"><h3>Connexions par jour, 14 jours</h3>${barres(j.map(x => ({ v: x.connexions, c: x.echecs ? NIVEAUX.attention[1] : NIVEAUX.info[1], t: `${x.jour} : ${x.connexions} connexions, ${x.echecs} alerte(s)` })), NIVEAUX.info[1], "Connexions par jour")}
      <p class="sx-muet">En jaune : jours avec des demandes de mot de passe oublié ou des inscriptions en double. Supabase garde ce journal ${c.conservation ? `depuis le ${esc(quand(c.conservation))}` : "quelques jours"}.</p></section>` : ""}
    ${c ? `<div class="sx-deux"><section class="sx-carte"><h3>24 heures</h3><table class="sx-table">${ligne(c.par_action_24h) || "<tr><td>Rien</td></tr>"}</table></section>
      <section class="sx-carte"><h3>7 jours</h3><table class="sx-table">${ligne(c.par_action_7j) || "<tr><td>Rien</td></tr>"}</table></section></div>
      <section class="sx-carte"><h3>Derniers événements</h3><table class="sx-table"><tr><th>Quand</th><th>Événement</th><th>Compte</th></tr>
        ${(c.derniers || []).map(e => `<tr><td>${quand(e.le)}</td><td>${esc(ACTIONS[e.action] || e.action)}</td><td>${esc(e.compte || "—")}</td></tr>`).join("")}</table></section>` : ""}
    <section class="sx-carte"><h3>Tâches à regarder</h3>${taches.length ? `<ul class="sx-liste">${taches.map(t => `<li>${esc(t.nom)} : ${esc(etatTache(t)[1])}</li>`).join("")}</ul>` : `<p class="sx-muet">${d.sante ? "Aucune." : "Santé du site illisible."}</p>`}</section>`;
}

function vueArchivist(d) {
  const lec = (d.lecons || []).slice().reverse();
  return `<section class="sx-carte"><h3>Journal des incidents</h3>${d.journal ? `<form class="sx-noter" data-sx-noter><select name="niveau" aria-label="Niveau"><option value="info">Info</option><option value="attention">Attention</option><option value="critique">Critique</option></select>
      <input name="titre" maxlength="200" required placeholder="Ce qui s'est passé" aria-label="Titre"><button type="submit">Noter</button></form>
      <p class="sx-muet">Une note ne peut plus être modifiée ni effacée : c'est la mémoire de Sentinel.</p>
      ${d.journal.length ? `<table class="sx-table"><tr><th>Quand</th><th>Agent</th><th>Niveau</th><th>Ce qui s'est passé</th></tr>${d.journal.map(e => `<tr><td>${quand(e.le)}</td><td>${esc(String(e.agent).toUpperCase())}</td><td>${pastille(e.niveau)}</td><td>${esc(e.titre)}${e.detail ? `<br><span class="sx-muet">${esc(e.detail)}</span>` : ""}</td></tr>`).join("")}</table>` : `<p class="sx-muet">Aucune note pour l'instant.</p>`}`
      : `<p class="sx-alerte">Journal non branché : appliquez outils/base-sentinel.sql.</p>`}</section>
    <section class="sx-carte"><h3>Leçons apprises (${lec.length})</h3><p class="sx-muet">Chaque panne corrigée laisse sa cause, sa règle et sa prévention (fichier apprentissage.json).</p>
      ${lec.slice(0, 10).map(x => `<details class="sx-lecon"><summary><b>${esc(x.id)}</b> <span class="sx-muet">${esc(x.depuis || "")}</span></summary><p>${esc(x.probleme || "")}</p><p><b>Règle :</b> ${esc(x.regle || "")}</p></details>`).join("")}</section>`;
}

const ONGLETS = [["command", "Command Center"], ["lab", "Vulnerability Lab"], ["phoenix", "Phoenix"], ["watch", "Watchtower"], ["archivist", "Archivist"]];

export async function ecranSentinel(vue, titre, rebrancher = () => {}) {
  styles();
  vue.innerHTML = `${titre}<div class="sx"><div class="sx-chargement"><i></i><span>Sentinel lit les sources…</span></div></div>`;
  rebrancher();
  const d = await charger();
  const l = controles(d), g = resume(l), ag = etatAgents(d);
  const nb = n => l.filter(x => x.niveau === n).length;
  const racine = vue.querySelector(".sx");
  if (!racine) return;
  racine.innerHTML = `${d.demo ? `<p class="sx-alerte">Mode démo : toutes les valeurs ci-dessous sont fictives.</p>` : ""}
    <section class="sx-tete" style="--g:${NIVEAUX[g][1]}">
      <div class="sx-prime" aria-hidden="true"><i class="r1"></i><i class="r2"></i><i class="r3"></i><b></b></div>
      <div class="sx-tete-txt"><p class="sx-sur">CLEANEROO SENTINEL X · SENTINEL PRIME</p>
        <h2>${g === "ok" ? "Tout est en ordre" : g === "attention" ? "Des points à surveiller" : "Des points critiques à traiter"}</h2>
        <p>${nb("critique")} critique(s) · ${nb("attention")} à surveiller · ${nb("ok")} en ordre · lu ${quand(new Date())}</p></div>
      <button type="button" class="sx-relire" data-sx-relire>Relire les sources</button>
    </section>
    <div class="sx-agents">${AGENTS.map(([id, nom, mission]) => `<article class="sx-agent ${ag[id].etat}"><span class="sx-agent-nom">${nom}</span><span class="sx-agent-mission">${esc(mission)}</span><span class="sx-agent-etat">${esc(ag[id].texte)}</span></article>`).join("")}</div>
    <nav class="sx-onglets" role="tablist">${ONGLETS.map(([id, nom], i) => `<button type="button" role="tab" data-sx-onglet="${id}" aria-selected="${i === 0}">${nom}</button>`).join("")}</nav>
    <div class="sx-contenu" data-sx-contenu></div>`;
  const contenu = racine.querySelector("[data-sx-contenu]");
  const montrer = id => {
    racine.querySelectorAll("[data-sx-onglet]").forEach(b => b.setAttribute("aria-selected", String(b.dataset.sxOnglet === id)));
    contenu.innerHTML = id === "lab" ? vueLab(d) : id === "phoenix" ? vuePhoenix(d) : id === "watch" ? vueWatch(d) : id === "archivist" ? vueArchivist(d) : vueCommand(d, l);
    contenu.querySelectorAll("[data-sx-brique]").forEach(b => { const voir = () => {
      const det = contenu.querySelector("[data-sx-detail]"), k = b.dataset.sxBrique;
      const lie = { site: ["Le site répond", "Robot"], base: ["Règles d'accès"], auth: ["Double authentification"], taches: ["Tâches", "Appels"], sauv: ["Sauvegarde", "Copie"], ext: [] }[k] || [];
      const lignes = l.filter(x => lie.some(m => x.titre.startsWith(m)));
      det.hidden = false; det.innerHTML = lignes.length ? lignes.map(x => `<p>${pastille(x.niveau)} <b>${esc(x.titre)}</b> · ${esc(x.detail)}</p>`).join("") : `<p class="sx-muet">Pas encore de mesure pour cette brique (état des services extérieurs : lot 2).</p>`; };
      b.addEventListener("click", voir); b.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); voir(); } }); });
    contenu.querySelectorAll("[data-sx-reinit]").forEach(b => b.onclick = async () => {
      if (b.dataset.confirme !== "1") { b.dataset.confirme = "1"; b.textContent = `Confirmer : ${b.dataset.nom} refera son QR code`; return; }
      if (d.demo) { b.textContent = "Démo : rien n'est enregistré"; return; }
      b.disabled = true;
      const { error } = await supabase.rpc("reinitialiser_double_auth", { p_admin: b.dataset.sxReinit });
      if (error) { b.disabled = false; b.textContent = error.message.slice(0, 120); return; }
      ecranSentinel(vue, titre, rebrancher); });
    const f = contenu.querySelector("[data-sx-noter]");
    if (f) f.onsubmit = async e => { e.preventDefault(); if (d.demo) { f.querySelector("button").textContent = "Démo : rien n'est enregistré"; return; }
      const { error } = await supabase.rpc("sentinel_noter", { p_agent: "archivist", p_niveau: f.niveau.value, p_titre: f.titre.value.trim() });
      if (error) { f.querySelector("button").textContent = "Refusé"; return; } ecranSentinel(vue, titre, rebrancher); };
  };
  racine.querySelectorAll("[data-sx-onglet]").forEach(b => b.onclick = () => montrer(b.dataset.sxOnglet));
  racine.querySelector("[data-sx-relire]").onclick = () => ecranSentinel(vue, titre, rebrancher);
  montrer("command");
}

function styles() {
  if (document.getElementById("sx-style")) return;
  const s = document.createElement("style"); s.id = "sx-style";
  s.textContent = `
  .sx{--fond:#050B16;--verre:rgba(18,32,58,.55);--bord:rgba(90,200,250,.22);--cyan:#5AC8FA;color:#E6F1FF;background:radial-gradient(120% 80% at 80% -10%,rgba(40,90,190,.35),transparent 60%),linear-gradient(180deg,#060D1C,#03070F);border-radius:24px;padding:20px;margin-top:8px;border:1px solid var(--bord)}
  .sx-alerte{margin:0 0 12px;padding:10px 14px;border-radius:12px;background:rgba(247,192,74,.12);border:1px solid rgba(247,192,74,.4);color:#FFE3A1;font-size:14px}
  .sx-chargement{display:flex;align-items:center;gap:12px;padding:30px;color:#9FB8D8}.sx-chargement i{width:18px;height:18px;border-radius:50%;border:2px solid var(--cyan);border-top-color:transparent;animation:sx-tourne 1s linear infinite}
  .sx-tete{display:flex;align-items:center;gap:22px;flex-wrap:wrap;padding:16px 18px;border-radius:20px;background:var(--verre);border:1px solid var(--bord);backdrop-filter:blur(12px)}
  .sx-prime{position:relative;width:96px;height:96px;flex:none}.sx-prime i{position:absolute;inset:0;border-radius:50%;border:2px solid var(--g);opacity:.55}
  .sx-prime .r1{border-style:dashed;animation:sx-tourne 14s linear infinite}.sx-prime .r2{inset:12px;border-width:1px;border-left-color:transparent;animation:sx-tourne 6s linear infinite reverse}
  .sx-prime .r3{inset:24px;border-width:3px;border-right-color:transparent;border-bottom-color:transparent;animation:sx-tourne 3s linear infinite}
  .sx-prime b{position:absolute;inset:36px;border-radius:50%;background:radial-gradient(circle,#fff,var(--g) 55%,transparent 75%);box-shadow:0 0 30px var(--g);animation:sx-pouls 2.4s ease-in-out infinite}
  .sx-tete-txt{flex:1;min-width:220px}.sx-sur{margin:0;font-size:11px;letter-spacing:.18em;color:var(--cyan);font-weight:700}.sx-tete h2{margin:4px 0;font-size:24px;color:#fff}.sx-tete p{margin:0;color:#9FB8D8;font-size:14px}
  .sx-petit{font:inherit;font-size:12.5px;font-weight:700;color:#FFD8DD;background:rgba(255,90,110,.12);border:1px solid rgba(255,90,110,.45);border-radius:10px;padding:6px 10px;cursor:pointer}
  .sx-relire,.sx-noter button{font:inherit;font-weight:700;color:#03121F;background:linear-gradient(90deg,#5AC8FA,#2EE6A6);border:0;border-radius:12px;padding:10px 16px;cursor:pointer}
  .sx-agents{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;margin:14px 0}
  .sx-agent{display:flex;flex-direction:column;gap:3px;padding:12px;border-radius:16px;background:var(--verre);border:1px solid var(--bord);transition:transform .2s,border-color .2s}
  .sx-agent:hover{transform:translateY(-2px);border-color:var(--cyan)}.sx-agent-nom{font-weight:800;letter-spacing:.08em;font-size:13px}.sx-agent-mission{font-size:12px;color:#9FB8D8}
  .sx-agent-etat{font-size:11.5px;font-weight:700;margin-top:4px}.sx-agent.branche .sx-agent-etat{color:#2EE6A6}.sx-agent.partiel .sx-agent-etat{color:#F7C04A}.sx-agent.absent .sx-agent-etat,.sx-agent.attente .sx-agent-etat{color:#7D93B2}
  .sx-agent.attente,.sx-agent.absent{opacity:.7}
  .sx-onglets{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 14px}.sx-onglets button{font:inherit;font-size:14px;font-weight:600;color:#C8DAF2;background:transparent;border:1px solid var(--bord);border-radius:999px;padding:8px 14px;cursor:pointer}
  .sx-onglets button[aria-selected=true]{color:#03121F;background:var(--cyan);border-color:var(--cyan)}
  .sx-contenu{animation:sx-entre .35s ease}.sx-grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px;margin-bottom:12px}
  .sx-carte{display:block;padding:14px 16px;border-radius:16px;background:var(--verre);border:1px solid var(--bord);margin-bottom:12px}.sx-carte h3{margin:0 0 6px;font-size:16px;color:#fff}.sx-carte p{margin:4px 0;font-size:14px;line-height:1.45}
  .sx-ctrl{border-left:3px solid var(--c);margin:0}.sx-ctrl header{display:flex;justify-content:space-between;align-items:center;font-size:11px;letter-spacing:.12em;color:#7D93B2;font-weight:700}
  .sx-pastille{display:inline-block;font-size:11px;font-weight:800;padding:3px 8px;border-radius:999px;color:var(--c);background:color-mix(in srgb,var(--c) 16%,transparent);border:1px solid color-mix(in srgb,var(--c) 45%,transparent)}
  .sx-muet{color:#8CA3C2;font-size:13px}.sx-preuve{font-family:ui-monospace,monospace;font-size:12.5px;color:#BFD6F5;word-break:break-word}
  .sx-schema{width:100%;height:auto;display:block}.sx-lien{fill:none;stroke:rgba(90,200,250,.45);stroke-width:1.4;stroke-dasharray:5 5;animation:sx-flux 1.6s linear infinite}
  .sx-brique{cursor:pointer}.sx-brique rect{fill:rgba(10,22,44,.9);stroke:var(--c);stroke-width:1.4;transition:fill .2s}.sx-brique:hover rect,.sx-brique:focus rect{fill:rgba(30,60,110,.9)}
  .sx-b-nom{fill:#fff;font-size:12px;font-weight:700}.sx-b-sous{fill:#8CA3C2;font-size:10px}.sx-detail{margin-top:8px;padding:10px 12px;border-radius:12px;background:rgba(5,12,26,.7)}
  .sx-barres{width:100%;height:90px;display:block}.sx-compteurs{display:flex;gap:10px;margin-bottom:12px}.sx-compteurs div{flex:1;padding:12px;border-radius:14px;background:var(--verre);border:1px solid color-mix(in srgb,var(--c) 40%,transparent)}
  .sx .sx-compteurs b{display:block;font-size:28px;color:var(--c)}.sx-compteurs span{font-size:12px;color:#9FB8D8}
  .sx-constat summary{display:flex;align-items:center;gap:10px;flex-wrap:wrap;cursor:pointer;list-style:none}.sx-constat summary code{color:var(--cyan);font-size:12px}.sx-constat{border-left:3px solid var(--c)}
  .sx-table{width:100%;border-collapse:collapse;font-size:13.5px}.sx-table th{text-align:left;color:#7D93B2;font-weight:600;padding:6px 8px;border-bottom:1px solid var(--bord)}.sx-table td{padding:6px 8px;border-bottom:1px solid rgba(90,200,250,.08);vertical-align:top}
  .sx-deux{display:grid;grid-template-columns:1fr 1fr;gap:12px}.sx-liste{margin:6px 0;padding-left:18px;font-size:14px}
  .sx-noter{display:flex;gap:8px;flex-wrap:wrap;margin:4px 0}.sx-noter input,.sx-noter select{font:inherit;color:#E6F1FF;background:rgba(5,12,26,.8);border:1px solid var(--bord);border-radius:10px;padding:8px 10px}.sx-noter input{flex:1;min-width:180px}
  .sx-lecon summary{cursor:pointer;font-size:14px;padding:4px 0}
  @keyframes sx-tourne{to{transform:rotate(360deg)}}@keyframes sx-pouls{50%{transform:scale(.82);opacity:.75}}@keyframes sx-flux{to{stroke-dashoffset:-20}}@keyframes sx-entre{from{opacity:0;transform:translateY(6px)}}
  @media (max-width:640px){.sx{padding:12px;border-radius:18px}.sx-deux{grid-template-columns:1fr}.sx-prime{width:72px;height:72px}.sx-prime .r2{inset:9px}.sx-prime .r3{inset:18px}.sx-prime b{inset:27px}.sx-tete h2{font-size:20px}}
  @media (prefers-reduced-motion:reduce){.sx *{animation:none!important;transition:none!important}}`;
  document.head.appendChild(s);
}
