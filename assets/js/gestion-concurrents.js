// Back-office « Concurrents » (23/12/2026, demande de Michael) — étape 1 du centre de veille.
// Fiches des concurrents, faits sourcés et datés avec capture et empreinte SHA-256, écarts à la loi classés par degré de priorité,
// avec coût d'une action, gains possibles et gain net en trois scénarios. Base : outils/base-concurrents.sql (admins seulement).
// Règles : INTERNE, jamais publié ; uniquement des sources publiques ; des faits, pas des avis ; c'est l'avocate qui décide d'agir.
import { supabase } from "./donnees.js";
import { CONDITIONS, MENTIONS, CONFIDENTIALITE, GESTION_AVIS, texteLegal } from "./legal.js";
import { REGLES } from "./regles.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur = c => c == null ? "—" : `${Math.round(c / 100).toLocaleString("fr-FR")} €`;
const versC = v => { const n = Number(String(v ?? "").replace(/\s/g, "").replace(",", ".")); return v === "" || v == null || !Number.isFinite(n) ? null : Math.round(n * 100); };
const versE = c => c == null ? "" : String(Math.round(c / 100));
const jour = d => d ? new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "";

export const TYPES_FAITS = { offre: "Offre", prix: "Prix et frais", juridique: "Juridique", finance: "Finances", recrutement: "Recrutement", marque: "Marque",
  avis: "Avis clients", justice: "Décision de justice", presse: "Presse", changement: "Changement constaté", autre: "Autre" };
export const THEMES = { statut: "Statut de l'entreprise", mentions_legales: "Mentions légales", cgv: "Conditions générales", mediateur: "Médiateur de la consommation",
  credit_impot: "Crédit d'impôt annoncé", prix: "Affichage des prix et frais", avis: "Avis clients", donnees_personnelles: "Données personnelles et cookies",
  prestataires: "Statut des prestataires", copie: "Copie de nos contenus", denigrement: "Dénigrement de Cleaneroo", confusion: "Confusion avec Cleaneroo", autre: "Autre" };
export const DECISIONS = { a_analyser: "À analyser", surveiller: "Surveiller", signaler: "Signaler à l'administration", mise_en_demeure: "Mise en demeure",
  agir: "Agir en justice", classe: "Classé" };

/** Gain net en trois scénarios (centimes) : prudent = gain bas − coût haut ; moyen ; favorable = gain haut − coût bas. null si non estimé. */
export function scenarios(e) {
  if (e.gain_min_c == null && e.gain_max_c == null) return null;
  const gmin = e.gain_min_c ?? e.gain_max_c, gmax = e.gain_max_c ?? e.gain_min_c;
  const cmin = e.cout_min_c ?? e.cout_max_c ?? 0, cmax = e.cout_max_c ?? e.cout_min_c ?? 0;
  return { prudent: gmin - cmax, moyen: Math.round((gmin + gmax) / 2 - (cmin + cmax) / 2), favorable: gmax - cmin };
}

/** Degré de priorité de 1 à 5 : gravité (35 %), solidité des preuves (35 %), gain net moyen (30 %, neutre s'il n'est pas estimé). */
export function degre(e) {
  const s = scenarios(e);
  const net = !s ? 3 : s.moyen > 500000 ? 5 : s.moyen > 0 ? 4 : s.moyen === 0 ? 2 : 1;
  return Math.max(1, Math.min(5, Math.round(e.gravite * 0.35 + e.preuve * 0.35 + net * 0.3)));
}

async function empreinte(fichier) {
  const h = await crypto.subtle.digest("SHA-256", await fichier.arrayBuffer());
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("");
}

let etat = { vue: null, titre: "", rebrancher: () => {}, concurrents: [], faits: [], ecarts: [], ouvert: null };

export async function ecranConcurrents(vue, titre, rebrancher = () => {}) {
  Object.assign(etat, { vue, titre, rebrancher });
  styles();
  vue.innerHTML = `${titre}<p class="bo-pied">Chargement du centre de veille…</p>`;
  const [c, f, e, a, p, rg, lp] = await Promise.all([
    supabase.from("concurrents").select("*").order("nom"),
    supabase.from("concurrent_faits").select("*").order("constate_le", { ascending: false }),
    supabase.from("concurrent_ecarts").select("*"),
    supabase.from("concurrent_alertes").select("*").order("gravite", { ascending: false }).order("cree_le", { ascending: false }).limit(400).then(r => r, () => ({ error: {} })),
    supabase.from("veille_passages").select("le").order("le", { ascending: false }).limit(1).then(r => r, () => ({ error: {} })),
    supabase.from("concurrent_pages").select("concurrent_id, texte, vu_le").eq("nature", "registre").then(r => r, () => ({ data: [] })),
    supabase.from("concurrent_pages").select("concurrent_id").eq("lisible", true).neq("nature", "registre").then(r => r, () => ({ data: [] }))]);
  if (c.error) {
    vue.innerHTML = `${titre}<p class="erreur">${esc(/concurrents/.test(c.error.message) ? "La base du centre concurrents n'est pas encore installée (outils/base-concurrents.sql)." : "Le centre n'a pas pu être chargé. Réessayez dans un instant.")}</p>`;
    return rebrancher();
  }
  Object.assign(etat, { concurrents: c.data || [], faits: f.data || [], ecarts: e.data || [], alertes: a.data || [], veilleOk: !a.error, dernierPassage: p.data?.[0]?.le || null,
    lus: new Set((lp.data || []).map(x => x.concurrent_id)),
    registres: Object.fromEntries((rg.data || []).map(x => { try { return [x.concurrent_id, { ...JSON.parse(x.texte), vu_le: x.vu_le }]; } catch { return [x.concurrent_id, null]; } })) });
  etat.ouvert ? fiche(etat.ouvert) : accueil();
}

const recharger = () => ecranConcurrents(etat.vue, etat.titre, etat.rebrancher);
const nomDe = id => etat.concurrents.find(c => c.id === id)?.nom || "";

/* ------------------------------------------------------------------ accueil : radar, chiffres, dossiers par priorité */
function accueil() {
  const { vue, titre, concurrents, faits, ecarts } = etat;
  const ouverts = ecarts.filter(e => e.decision !== "classe");
  const nets = ouverts.map(scenarios).filter(Boolean).map(s => s.moyen);
  const classes = [...ouverts].sort((a, b) => degre(b) - degre(a) || (scenarios(b)?.moyen ?? -1e12) - (scenarios(a)?.moyen ?? -1e12));
  vue.innerHTML = `${titre}
    <div class="cc-regle"><b>Interne et confidentiel.</b> Sources publiques uniquement, faits datés et sourcés, rien n'est publié.
      Une action en justice n'est engagée qu'avec l'accord de l'avocate.</div>
    <div class="cc-haut">
      <section class="cc-radar-bloc" aria-label="Radar des concurrents">${radar(concurrents)}
        <p class="cc-legende"><span><i style="background:#2BC4B4"></i>solide</span><span><i style="background:#F2C27B"></i>fragile</span><span><i style="background:#E5603A"></i>très fragile</span> · plus près du centre = plus menaçant</p>
      </section>
      <div class="cc-chiffres">
        ${chiffre(concurrents.filter(c => c.suivi).length, "concurrents suivis")}
        ${chiffre(faits.length, "faits sourcés")}
        ${chiffre(ouverts.length, "écarts ouverts")}
        ${chiffre(nets.length ? eur(nets.reduce((a, b) => a + b, 0)) : "—", "gain net estimé (scénario moyen)")}
        <button class="bouton plein cc-ajout" id="cc-nouveau">Ajouter un concurrent</button>
      </div>
    </div>
    ${briefing()}
    <h2 class="cc-h2">Dossiers par priorité</h2>
    ${classes.length ? `<div class="bo-defile"><table class="cc-table"><thead><tr><th>Degré</th><th>Concurrent</th><th>Écart</th><th>Coût estimé</th><th>Gain net (prudent · moyen · favorable)</th><th>Décision</th></tr></thead><tbody>
      ${classes.map(e => { const s = scenarios(e), d = degre(e); return `<tr data-ecart="${e.id}" data-c="${e.concurrent_id}" tabindex="0">
        <td><span class="cc-degre d${d}">${d}</span></td><td>${esc(nomDe(e.concurrent_id))}</td><td><b>${esc(THEMES[e.theme])}</b><br><span class="petit muet">${esc(e.description).slice(0, 110)}</span></td>
        <td>${e.cout_min_c == null && e.cout_max_c == null ? "à estimer" : `${eur(e.cout_min_c)} à ${eur(e.cout_max_c)}`}${e.avocate_valide ? "" : `<br><span class="petit muet">estimation</span>`}</td>
        <td>${s ? `<span class="${s.prudent < 0 ? "cc-neg" : "cc-pos"}">${eur(s.prudent)}</span> · <b class="${s.moyen < 0 ? "cc-neg" : "cc-pos"}">${eur(s.moyen)}</b> · <span class="${s.favorable < 0 ? "cc-neg" : "cc-pos"}">${eur(s.favorable)}</span>` : "à estimer"}</td>
        <td>${esc(DECISIONS[e.decision])}</td></tr>`; }).join("")}</tbody></table></div>`
      : `<p class="muet">Aucun écart enregistré pour l'instant. Ouvrez la fiche d'un concurrent pour noter un fait ou un écart constaté.</p>`}
    ${veille()}
    ${matrice()}
    <h2 class="cc-h2">Fiches</h2>
    <div class="cc-fiches">${concurrents.map(c => `<button class="cc-carte" data-c="${c.id}">
      <b>${esc(c.nom)}</b><span class="petit muet">${esc(c.categorie || "")}</span>
      <span class="petit">${pl(etat.faits.filter(f => f.concurrent_id === c.id).length, "fait")} · ${pl(etat.ecarts.filter(e => e.concurrent_id === c.id && e.decision !== "classe").length, "écart")}</span></button>`).join("")}</div>`;
  vue.querySelectorAll("[data-c]").forEach(el => { el.onclick = () => fiche(el.dataset.c); el.onkeydown = ev => { if (ev.key === "Enter") fiche(el.dataset.c); }; });
  vue.querySelector("#cc-nouveau").onclick = nouveauConcurrent;
  brancherVeille();
  etat.rebrancher();
}

/* ------------------------------------------------------------------ veille automatique (étape 2, 23/12/2026) */
// Indices trouvés chaque lundi (et à la demande) par la fonction serveur « veille-concurrents » : manques à la loi sur les sites publics,
// registre, BODACC, nouveaux entrants, domaines proches. Ce sont des INDICES : on vérifie à la main, puis on en fait un écart.
const OUVERTS = ["nouvelle", "vue"];
function veille() {
  if (!etat.veilleOk) return `<h2 class="cc-h2">Veille automatique</h2><p class="muet">La veille automatique n'est pas encore installée dans la base (outils/base-veille-concurrents.sql).</p>`;
  const tout = etat.alertes || [], voir = etat.voirTout ? tout : tout.filter(x => OUVERTS.includes(x.statut));
  const filtre = etat.filtreVeille || "";
  const liste = voir.filter(x => !filtre || (filtre === "_marche" ? !x.concurrent_id : x.concurrent_id === filtre));
  const nouveaux = tout.filter(x => x.statut === "nouvelle").length, corriges = tout.filter(x => x.statut === "corrigee").length;
  const noms = [...new Set(tout.filter(x => OUVERTS.includes(x.statut)).map(x => x.concurrent_id || "_marche"))];
  return `<h2 class="cc-h2">Veille automatique</h2>
    <div class="cc-veille-haut">
      <p class="petit">Chaque lundi matin, le site, les conditions, les mentions légales, le registre et le BODACC de chaque concurrent suivi sont passés au crible.
        ${etat.dernierPassage ? `Dernier passage : ${new Date(etat.dernierPassage).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}.` : "Aucun passage pour l'instant."}
        ${nouveaux ? `<b class="cc-pos">${nouveaux} nouvel${nouveaux > 1 ? "s" : ""} indice${nouveaux > 1 ? "s" : ""}.</b>` : ""} ${corriges ? `${corriges} corrigé${corriges > 1 ? "s" : ""} par les concurrents depuis.` : ""}</p>
      <p class="cc-veille-actions"><button class="bouton petit-bouton" id="cc-veille-lancer">Lancer la veille maintenant</button> <button class="bouton petit-bouton secondaire" id="cc-veille-maj">Actualiser</button>
        <span class="petit" id="cc-veille-etat" role="status"></span></p>
    </div>
    <p class="cc-regle petit">Ce sont des <b>indices</b> lus automatiquement sur des pages publiques : chacun se vérifie à la main avant d'en faire un écart, et rien ne part sans l'accord de l'avocate.</p>
    <div class="cc-veille-filtres">
      <select id="cc-veille-filtre" aria-label="Filtrer par concurrent"><option value="">Tous (${tout.filter(x => OUVERTS.includes(x.statut)).length})</option>
        ${noms.map(n => `<option value="${n}"${n === filtre ? " selected" : ""}>${esc(n === "_marche" ? "Marché (nouveaux entrants, domaines)" : nomDe(n))}</option>`).join("")}</select>
      <label class="petit"><input type="checkbox" id="cc-veille-tout"${etat.voirTout ? " checked" : ""}> Voir aussi les indices traités et corrigés</label>
    </div>
    ${liste.length ? `<div class="cc-indices">${liste.map(x => `<article class="cc-indice${x.statut === "nouvelle" ? " cc-neuf" : ""}">
      <div class="cc-indice-haut"><span class="cc-degre d${x.gravite}" title="Gravité ${x.gravite} sur 5">${x.gravite}</span>
        <div><b>${esc(x.titre)}</b><br><span class="petit muet">${esc(x.concurrent_id ? nomDe(x.concurrent_id) : "Marché")} · ${esc(THEMES[x.theme] || "Autre")}
          ${x.statut === "nouvelle" ? " · <b class=\"cc-pos\">nouveau</b>" : x.statut === "corrigee" ? " · corrigé par le concurrent" : x.statut === "ecart" ? " · devenu un écart" : x.statut === "ecartee" ? " · écarté" : ""}</span></div></div>
      ${x.detail ? `<p class="petit">${esc(x.detail)}</p>` : ""}
      ${x.extrait ? `<blockquote class="petit">« ${esc(x.extrait)} »</blockquote>` : ""}
      ${x.base_legale ? `<p class="petit muet"><b>Texte visé :</b> ${esc(x.base_legale)}</p>` : ""}
      ${voie(x.code)}
      <p class="cc-indice-actions">${x.source_url ? `<a class="bouton petit-bouton secondaire" href="${esc(x.source_url)}" target="_blank" rel="noopener noreferrer">Voir la source</a>` : ""}
        ${OUVERTS.includes(x.statut) && x.concurrent_id ? `<button class="bouton petit-bouton" data-indice-ecart="${x.id}">En faire un écart</button>` : ""}
        ${OUVERTS.includes(x.statut) && x.code === "nouvel_entrant" ? `<button class="bouton petit-bouton" data-indice-suivre="${x.id}">Ajouter aux concurrents</button>` : ""}
        ${OUVERTS.includes(x.statut) ? `<button class="bouton petit-bouton secondaire" data-indice-ecarter="${x.id}">Écarter</button>` : ""}</p>
    </article>`).join("")}</div>` : `<p class="muet">${etat.dernierPassage ? "Aucun indice ouvert." : "Lancez la veille pour un premier passage : les résultats arrivent en une à deux minutes."}</p>`}`;
}

/* ------------------------------------------------------------------ briefing de la semaine (23/12/2026) */
function briefing() {
  if (!etat.veilleOk) return "";
  const il7 = Date.now() - 7 * 864e5, recent = d => d && new Date(d) > il7, a = etat.alertes || [];
  const neufs = a.filter(x => recent(x.cree_le) && !["nouvel_entrant", "domaine_proche", "page_modifiee"].includes(x.code));
  const corriges = a.filter(x => x.statut === "corrigee" && recent(x.vu_le));
  const pages = a.filter(x => x.code === "page_modifiee" && recent(x.cree_le));
  const entrants = a.filter(x => x.code === "nouvel_entrant" && recent(x.cree_le));
  const domaines = a.filter(x => x.code === "domaine_proche" && recent(x.cree_le));
  const graves = neufs.filter(x => x.gravite >= 4);
  const fragiles = [...etat.concurrents].filter(c => c.fragilite != null).sort((x, y) => y.fragilite - x.fragilite).slice(0, 2);
  const lignes = [
    graves.length && `<b>À regarder en premier :</b> ${graves.map(x => `${esc(nomDe(x.concurrent_id))} — ${esc(x.titre.charAt(0).toLowerCase() + x.titre.slice(1))}`).join(" ; ")}.`,
    neufs.length && `${neufs.length} nouvel${neufs.length > 1 ? "s" : ""} indice${neufs.length > 1 ? "s" : ""} chez ${[...new Set(neufs.map(x => nomDe(x.concurrent_id)))].map(esc).join(", ")}.`,
    corriges.length && `${corriges.length} manquement${corriges.length > 1 ? "s" : ""} corrigé${corriges.length > 1 ? "s" : ""} par les concurrents : ${corriges.map(x => esc(nomDe(x.concurrent_id))).join(", ")}.`,
    pages.length && `${pl(pages.length, "page légale")} modifiée${pages.length > 1 ? "s" : ""} : ${[...new Set(pages.map(x => nomDe(x.concurrent_id)))].map(esc).join(", ")}.`,
    entrants.length && `${entrants.length} nouvel${entrants.length > 1 ? "s" : ""} entrant${entrants.length > 1 ? "s" : ""} repéré${entrants.length > 1 ? "s" : ""} sur le marché.`,
    domaines.length && `${pl(domaines.length, "nom de domaine")} proche${domaines.length > 1 ? "s" : ""} de « cleaneroo » enregistré${domaines.length > 1 ? "s" : ""}.`,
    fragiles.length && `Les plus fragiles : ${fragiles.map(c => `${esc(c.nom)} (${c.fragilite}/100)`).join(", ")}.`,
  ].filter(Boolean);
  return `<section class="cc-briefing"><h2 class="cc-h2">Briefing des 7 derniers jours</h2>
    ${lignes.length ? `<ul>${lignes.map(l => `<li>${l}</li>`).join("")}</ul>` : `<p class="muet">Rien de nouveau cette semaine.</p>`}</section>`;
}

/* ------------------------------------------------------------------ obligations : eux et nous (bouclier, 23/12/2026) */
// Mêmes contrôles que la veille, appliqués aussi à nos propres textes (legal.js), pour ne jamais être en écart nous-mêmes.
const OBLIGATIONS = [
  ["mentions_absentes", "Page de mentions légales"], ["mentions_incompletes", "Mentions légales complètes"], ["mediateur_absent", "Médiateur de la consommation"],
  ["retractation_absente", "Droit de rétractation"], ["classement_absent", "Critères de classement"], ["avis_controle_absent", "Contrôle des avis expliqué"],
  ["rgpd_absente", "Politique de confidentialité"], ["cookies_sans_bandeau", "Cookies et consentement"], ["dsa_contact", "Point de contact (DSA)"],
  ["dsa_signalement", "Signalement de contenu illicite"], ["clause_reclamation_courte", "Délai de réclamation"], ["clause_exoneration", "Pas d'exonération totale"],
  ["credit_impot_sans_sap", "Crédit d'impôt annoncé correctement"], ["prix_ht", "Prix TTC aux particuliers"]];
function nous() {
  const t = [...CONDITIONS, ...MENTIONS, ...CONFIDENTIALITE, ...GESTION_AVIS].map(([a, b]) => `${texteLegal(a)} ${texteLegal(b)}`).join("\n");
  const S = REGLES.SOCIETE || {}, ok = (v, note = "") => ({ v, note });
  return {
    mentions_absentes: ok("ok"),
    mentions_incompletes: S.siret && S.capital && S.rcs ? ok("ok") : ok("a_faire", "Siège, capital et RCS à remplir dès l'immatriculation"),
    mediateur_absent: REGLES.MEDIATEUR?.actif ? ok("ok") : ok("a_faire", "Adhésion au médiateur CM2C à faire avant l'ouverture"),
    retractation_absente: ok(/r[ée]tractation/i.test(t) ? "ok" : "manque"),
    classement_absent: ok(/(classement|choisi|propos[ée]e)/i.test(t) ? "ok" : "manque"),
    avis_controle_absent: ok(/(avis|notes?).{0,160}(contr[ôo]l|v[ée]rifi|mod[ée]r)|(contr[ôo]l|v[ée]rifi|mod[ée]r).{0,160}(avis|notes?)/i.test(t) ? "ok" : "manque"),
    rgpd_absente: ok(CONFIDENTIALITE.length ? "ok" : "manque"),
    cookies_sans_bandeau: ok("ok", "Aucun traceur publicitaire sur le site"),
    dsa_contact: ok(/point de contact/i.test(t) ? "ok" : "manque"),
    dsa_signalement: ok(/(signal|notifi).{0,80}(contenu|illicite)/i.test(t) ? "ok" : "manque"),
    clause_reclamation_courte: ok(/ne retire au client aucun de ses droits/i.test(t) ? "ok" : "manque", "Délai de 48 h réservé à la reprise ; droits légaux préservés"),
    clause_exoneration: ok(/(en aucun cas|aucunement|nullement)[^.]{0,50}(tenue?s? (pour )?responsables?|engager?a? sa responsabilit|[êe]tre responsables?)/i.test(t) ? "manque" : "ok"),
    credit_impot_sans_sap: ok(/d[ée]clar[ée] « services à la personne »|services à la personne/i.test(t) ? "ok" : "manque", "Seulement avec un Cleaner déclaré SAP"),
    prix_ht: ok("ok"),
  };
}
function matrice() {
  if (!etat.veilleOk) return "";
  const cols = etat.concurrents.filter(c => c.suivi && !/logiciel|b2b|saas/i.test(c.categorie || ""));
  const lus = etat.lus || new Set();   // concurrents dont la veille a pu lire des pages
  const etatDe = (c, code) => {
    const x = (etat.alertes || []).find(a => a.concurrent_id === c.id && a.code === code);
    if (x && OUVERTS.includes(x.statut)) return ["manque", "Manque"];
    if (x && x.statut === "corrigee") return ["ok", "Corrigé"];
    if (x && x.statut === "ecart") return ["manque", "Écart"];
    return lus.has(c.id) ? ["ok", "OK"] : ["inconnu", "—"];
  };
  const n = nous(), libNous = { ok: "OK", a_faire: "À faire", manque: "À corriger" };
  const nosManques = OBLIGATIONS.filter(([k]) => n[k].v !== "ok");
  return `<h2 class="cc-h2">Obligations : eux et nous</h2>
    <p class="petit">Les mêmes contrôles, appliqués à nos propres conditions et mentions. ${nosManques.length ? `<b>Chez nous, ${nosManques.length} point${nosManques.length > 1 ? "s" : ""} à régler avant l'ouverture : ${nosManques.map(([, l]) => esc(l.toLowerCase())).join(", ")}.</b>` : "<b>Cleaneroo est en règle sur tous ces points.</b>"}</p>
    <div class="bo-defile"><table class="cc-matrice"><thead><tr><th>Obligation</th><th class="cc-nous">Cleaneroo</th>${cols.map(c => `<th>${esc(c.nom)}</th>`).join("")}</tr></thead><tbody>
      ${OBLIGATIONS.map(([k, l]) => `<tr><td>${esc(l)}</td><td class="cc-nous"><span class="cc-pastille ${n[k].v === "ok" ? "ok" : n[k].v === "a_faire" ? "afaire" : "manque"}" title="${esc(n[k].note)}">${libNous[n[k].v]}</span></td>
        ${cols.map(c => { const [cl, lib] = etatDe(c, k); return `<td><span class="cc-pastille ${cl}">${lib}</span></td>`; }).join("")}</tr>`).join("")}
    </tbody></table></div>
    <p class="petit muet">« OK » chez un concurrent = rien trouvé sur ses pages lisibles, pas une garantie. « — » = site non lisible par la veille.</p>`;
}

/* Que faire de chaque indice : la voie la moins chère d'abord, et ce que Cleaneroo peut honnêtement en attendre. Estimations à valider par l'avocate. */
const SIGNALCONSO = "Signalement gratuit à la DGCCRF (signal.conso.gouv.fr), qui peut contrôler et sanctionner";
const SANS_PREJUDICE = "Pas de dommages et intérêts tant que Cleaneroo n'a pas de clients à faire valoir : le gain, c'est que l'administration les oblige à se mettre en règle comme nous.";
export const VOIES = {
  credit_impot_sans_sap: { faire: `Vérifier sur NOVA qui est déclaré, puis ${SIGNALCONSO.toLowerCase()}.`, cout: "0 € (signalement) ; mise en demeure par l'avocate 300 à 800 € ; action en concurrence déloyale 5 000 à 15 000 €",
    gain: "Si la promesse est fausse et nous prend des clients après le lancement : dommages et intérêts possibles (concurrence déloyale, Code civil 1240), préjudice à prouver. Avant le lancement : signalement seulement." },
  mediateur_absent: { faire: SIGNALCONSO + ".", cout: "0 €", gain: SANS_PREJUDICE },
  retractation_absente: { faire: SIGNALCONSO + ".", cout: "0 €", gain: SANS_PREJUDICE },
  classement_absent: { faire: SIGNALCONSO + ".", cout: "0 €", gain: SANS_PREJUDICE },
  avis_controle_absent: { faire: SIGNALCONSO + " ; si des avis semblent faux, garder des captures datées.", cout: "0 €", gain: "Faux avis prouvés et clients détournés : concurrence déloyale possible plus tard. Aujourd'hui : signalement." },
  prix_ht: { faire: SIGNALCONSO + ".", cout: "0 €", gain: SANS_PREJUDICE },
  clause_reclamation_courte: { faire: SIGNALCONSO + " (clause abusive) ; la Commission des clauses abusives peut aussi être informée.", cout: "0 €", gain: SANS_PREJUDICE },
  clause_exoneration: { faire: SIGNALCONSO + " (clause abusive).", cout: "0 €", gain: SANS_PREJUDICE },
  mentions_absentes: { faire: SIGNALCONSO + ".", cout: "0 €", gain: SANS_PREJUDICE },
  mentions_incompletes: { faire: SIGNALCONSO + ".", cout: "0 €", gain: SANS_PREJUDICE },
  rgpd_absente: { faire: "Plainte gratuite à la CNIL (cnil.fr/plaintes).", cout: "0 €", gain: "La CNIL peut sanctionner (jusqu'à 4 % du chiffre d'affaires). Aucun gain direct pour Cleaneroo." },
  cookies_sans_bandeau: { faire: "Confirmer dans un navigateur vierge, captures à l'appui, puis plainte gratuite à la CNIL.", cout: "0 €", gain: "Sanctions CNIL fréquentes sur les cookies. Aucun gain direct pour Cleaneroo." },
  dsa_contact: { faire: "Signalement gratuit à l'Arcom (coordinateur français du règlement sur les services numériques).", cout: "0 €", gain: SANS_PREJUDICE },
  dsa_signalement: { faire: "Signalement gratuit à l'Arcom.", cout: "0 €", gain: SANS_PREJUDICE },
  comptes_non_publies: { faire: "Simple information : vérifier s'ils ont choisi la confidentialité des comptes (permise aux petites sociétés).", cout: "0 €", gain: "Aucun : un signal de santé financière." },
  societe_cessee: { faire: "Chercher qui exploite le site, puis " + SIGNALCONSO.toLowerCase() + ".", cout: "0 €", gain: SANS_PREJUDICE },
  bodacc: { faire: "Opportunité : leurs Cleaners et leurs clients peuvent chercher une autre solution. Rien à attaquer.", cout: "0 €", gain: "Commercial, pas judiciaire." },
  domaine_proche: { faire: "Voir ce que le site affiche. S'il imite Cleaneroo : SYRELI (.fr) ou UDRP (.com). Déposer d'abord la marque « Cleaneroo » à l'INPI renforce tout recours.",
    cout: "SYRELI environ 250 € ; UDRP environ 1 300 € ; marque INPI 190 € (une classe)", gain: "Récupérer le domaine et empêcher la confusion ; dommages et intérêts seulement si une confusion réelle nous nuit." },
  nouvel_entrant: { faire: "L'ajouter aux concurrents pour qu'il soit scruté chaque lundi.", cout: "0 €", gain: "Connaître le marché." },
  page_modifiee: { faire: "Relire le passage nouveau : il peut créer un écart, ou en corriger un.", cout: "0 €", gain: "—" },
};
function voie(code) {
  const v = VOIES[code]; if (!v) return "";
  return `<div class="cc-voie"><p class="petit"><b>Que faire :</b> ${esc(v.faire)}</p><p class="petit"><b>Coût :</b> ${esc(v.cout)}</p><p class="petit"><b>Ce que Cleaneroo peut gagner :</b> ${esc(v.gain)}</p></div>`;
}

const EFFECTIFS = { NN: "non renseigné", "00": "0 salarié", "01": "1 ou 2 salariés", "02": "3 à 5 salariés", "03": "6 à 9 salariés", "11": "10 à 19 salariés", "12": "20 à 49 salariés",
  "21": "50 à 99 salariés", "22": "100 à 199 salariés", "31": "200 à 249 salariés", "32": "250 à 499 salariés", "41": "500 à 999 salariés", "42": "1 000 à 1 999 salariés", "51": "2 000 à 4 999 salariés" };
const kEur = v => v == null ? "—" : `${Math.round(v / 1000).toLocaleString("fr-FR")} k€`;
/** Fiche d'identité tirée du registre public (mise à jour par la veille du lundi). */
function ficheRegistre(c) {
  const r = etat.registres?.[c.id];
  if (!r) return c.siren ? `<p class="petit muet">Fiche du registre : disponible après le prochain passage de la veille.</p>` : `<p class="petit muet">Ajoutez le SIREN dans « Modifier la fiche » pour obtenir la fiche du registre.</p>`;
  const comptes = (r.comptes || []).filter(x => x.ca != null || x.resultat != null), max = Math.max(1, ...comptes.map(x => Math.abs(x.ca || 0)));
  return `<section class="cc-registre"><h2 class="cc-h2">Fiche d'identité <span class="petit muet">registre public, vu le ${esc(jour(r.vu_le))}</span></h2>
    <div class="cc-reg-grille">
      <div><p><b>${esc(r.nom || "")}</b></p>
        <p class="petit">${r.etat === "C" ? `<b class="cc-neg">Cessée</b>${r.ferme_le ? ` le ${esc(jour(r.ferme_le))}` : ""}` : "En activité"} · créée le ${esc(jour(r.cree_le))}</p>
        <p class="petit">${esc(EFFECTIFS[r.effectif] || "Effectif non renseigné")}${r.annee_effectif ? ` (${esc(r.annee_effectif)})` : ""} · ${esc(r.etablissements ?? "?")} établissement(s) ouvert(s)</p>
        <p class="petit">Siège : ${esc(r.siege || "—")} · activité ${esc(r.activite || "—")}</p>
        ${r.dirigeants?.length ? `<p class="petit"><b>Dirigeants :</b> ${r.dirigeants.map(d => `${esc(d.nom)}${d.qualite ? ` <span class="muet">(${esc(d.qualite)})</span>` : ""}`).join(", ")}</p>` : ""}</div>
      <div>${comptes.length ? `<table class="cc-comptes"><thead><tr><th>Année</th><th>Chiffre d'affaires</th><th>Résultat</th></tr></thead><tbody>
        ${comptes.slice(-6).map(x => `<tr><td>${x.annee}</td><td><span class="cc-barre" style="width:${Math.round(Math.abs(x.ca || 0) / max * 100)}%"></span>${kEur(x.ca)}</td>
          <td class="${x.resultat < 0 ? "cc-neg" : "cc-pos"}">${kEur(x.resultat)}</td></tr>`).join("")}</tbody></table>` : `<p class="petit muet">Aucun compte publié.</p>`}</div>
    </div></section>`;
}
/** Indices de la veille pour un concurrent (fiche). */
function indicesDe(id) {
  const l = (etat.alertes || []).filter(x => x.concurrent_id === id && OUVERTS.includes(x.statut));
  if (!l.length) return "";
  return `<section><h2 class="cc-h2">Ce que la veille a trouvé <span class="muet">(${l.length})</span></h2>
    <ul class="cc-liste-indices">${l.map(x => `<li><span class="cc-degre d${x.gravite}">${x.gravite}</span><div><b>${esc(x.titre)}</b>${voie(x.code)}</div></li>`).join("")}</ul>
    <p class="petit muet">Pour en faire un écart ou l'écarter : partie « Veille automatique » de la page des concurrents.</p></section>`;
}

function brancherVeille() {
  const v = etat.vue, info = v.querySelector("#cc-veille-etat");
  // Les indices affichés ne sont plus « nouveaux » au prochain passage.
  const neufs = (etat.alertes || []).filter(x => x.statut === "nouvelle").map(x => x.id);
  if (neufs.length) supabase.from("concurrent_alertes").update({ statut: "vue" }).in("id", neufs).then(() => null, () => null);
  v.querySelector("#cc-veille-lancer")?.addEventListener("click", async e => {
    e.target.disabled = true; info.textContent = "Lancement…";
    const { data, error } = await supabase.rpc("veille_lancer");
    info.textContent = error ? "La veille n'a pas pu être lancée. Réessayez dans un instant." : `Veille lancée sur ${pl(data || 0, "concurrent")} et le marché : cliquez sur « Actualiser » dans une à deux minutes.`;
    e.target.disabled = false;
  });
  v.querySelector("#cc-veille-maj")?.addEventListener("click", recharger);
  v.querySelector("#cc-veille-filtre")?.addEventListener("change", e => { etat.filtreVeille = e.target.value; accueil(); });
  v.querySelector("#cc-veille-tout")?.addEventListener("change", e => { etat.voirTout = e.target.checked; accueil(); });
  const indice = id => etat.alertes.find(x => x.id === id);
  v.querySelectorAll("[data-indice-ecarter]").forEach(b => b.onclick = async () => {
    b.disabled = true; await supabase.from("concurrent_alertes").update({ statut: "ecartee" }).eq("id", b.dataset.indiceEcarter); recharger(); });
  v.querySelectorAll("[data-indice-ecart]").forEach(b => b.onclick = async () => {
    const x = indice(b.dataset.indiceEcart); if (!x) return; b.disabled = true;
    // Le constat devient un fait daté et sourcé (capture à ajouter dans la fiche), puis un écart « à analyser » qui le cite.
    const { data: fait } = await supabase.from("concurrent_faits").insert({ concurrent_id: x.concurrent_id, type: "juridique", titre: x.titre.slice(0, 200),
      detail: [x.detail, x.extrait ? `Extrait : « ${x.extrait} »` : ""].filter(Boolean).join("\n"), source_url: x.source_url, constate_le: new Date().toISOString().slice(0, 10) }).select("id").single();
    const { error } = await supabase.from("concurrent_ecarts").insert({ concurrent_id: x.concurrent_id, theme: THEMES[x.theme] ? x.theme : "autre",
      description: `${x.titre}. ${x.detail || ""}`.slice(0, 1500), texte_vise: x.base_legale, gravite: Math.max(1, Math.min(5, x.gravite)), preuve: 2,
      decision: "a_analyser", faits: fait?.id ? [fait.id] : [] });
    if (!error) await supabase.from("concurrent_alertes").update({ statut: "ecart" }).eq("id", x.id);
    recharger();
  });
  v.querySelectorAll("[data-indice-suivre]").forEach(b => b.onclick = async () => {
    const x = indice(b.dataset.indiceSuivre); if (!x) return; b.disabled = true;
    const siren = (x.cle.match(/\d{9}/) || [])[0] || null;
    const { error } = await supabase.from("concurrents").insert({ nom: x.titre.replace(/^Nouvel entrant possible : /, "").slice(0, 120), siren, categorie: "Nouvel entrant", suivi: true });
    if (!error) await supabase.from("concurrent_alertes").update({ statut: "vue", code: "nouvel_entrant_suivi" }).eq("id", x.id);
    recharger();
  });
}
const pl = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
const chiffre = (n, texte) => `<div class="cc-chiffre"><b>${esc(n)}</b><span>${esc(texte)}</span></div>`;

/** Radar : chaque concurrent est un point ; distance au centre = 100 − menace (au centre, les plus menaçants) ; couleur = fragilité. */
function radar(liste) {
  const R = 150, n = Math.max(1, liste.length);
  const pts = liste.map((c, i) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2, r = 22 + (100 - (c.menace ?? 50)) / 100 * (R - 34);
    const f = c.fragilite ?? 0, coul = f >= 66 ? "#E5603A" : f >= 33 ? "#F2C27B" : "#2BC4B4";
    return { c, x: R + Math.cos(a) * r, y: R + Math.sin(a) * r, coul, d: i * 0.35 };
  });
  return `<svg class="cc-radar" viewBox="0 0 ${R * 2} ${R * 2}" role="img" aria-label="Radar : ${liste.length} concurrents">
    <defs><radialGradient id="cc-fond"><stop offset="0" stop-color="#0FA396" stop-opacity=".28"/><stop offset="1" stop-color="#0FA396" stop-opacity="0"/></radialGradient>
      <linearGradient id="cc-balai" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7CE3C1" stop-opacity="0"/><stop offset="1" stop-color="#7CE3C1" stop-opacity=".55"/></linearGradient></defs>
    <circle cx="${R}" cy="${R}" r="${R - 2}" fill="url(#cc-fond)" stroke="rgba(124,227,193,.35)"/>
    ${[0.25, 0.5, 0.75].map(k => `<circle cx="${R}" cy="${R}" r="${(R - 2) * k}" fill="none" stroke="rgba(124,227,193,.16)"/>`).join("")}
    <line x1="${R}" y1="4" x2="${R}" y2="${R * 2 - 4}" stroke="rgba(124,227,193,.12)"/><line x1="4" y1="${R}" x2="${R * 2 - 4}" y2="${R}" stroke="rgba(124,227,193,.12)"/>
    <g class="cc-balai"><path d="M${R} ${R} L${R * 2 - 2} ${R} A${R - 2} ${R - 2} 0 0 0 ${R + (R - 2) * Math.cos(-0.6)} ${R + (R - 2) * Math.sin(-0.6)} Z" fill="url(#cc-balai)"/></g>
    <circle cx="${R}" cy="${R}" r="5" fill="#7CE3C1"/>
    ${pts.map(p => `<g class="cc-point" data-c="${p.c.id}" tabindex="0" role="button" aria-label="${esc(p.c.nom)}" style="animation-delay:${p.d}s">
      <circle cx="${p.x}" cy="${p.y}" r="13" fill="${p.coul}" opacity=".18" class="cc-onde" style="animation-delay:${p.d}s"/>
      <circle cx="${p.x}" cy="${p.y}" r="6" fill="${p.coul}"/>
      <text x="${p.x}" y="${p.y - 11}" text-anchor="middle">${esc(p.c.nom)}</text></g>`).join("")}
  </svg>`;
}

/* ------------------------------------------------------------------ fiche d'un concurrent */
function fiche(id) {
  const c = etat.concurrents.find(x => x.id === id);
  if (!c) { etat.ouvert = null; return accueil(); }
  etat.ouvert = id;
  const faits = etat.faits.filter(f => f.concurrent_id === id), ecarts = etat.ecarts.filter(e => e.concurrent_id === id);
  const { vue, titre } = etat;
  vue.innerHTML = `${titre}
    <button class="bouton cc-retour" id="cc-retour" type="button">‹ Tous les concurrents</button>
    <div class="cc-identite">
      <div><h2>${esc(c.nom)}</h2><p class="muet">${esc([c.categorie, c.positionnement].filter(Boolean).join(" · "))}</p>
        ${c.site ? `<a href="${esc(c.site)}" target="_blank" rel="noopener noreferrer">${esc(c.site)}</a>` : ""}</div>
      <div class="cc-jauges">${jauge("Menace pour Cleaneroo", c.menace)}${jauge("Fragilité", c.fragilite)}
        ${etat.registres?.[c.id] ? `<span class="petit muet">Fragilité calculée chaque lundi sur les comptes et annonces publics.</span>` : ""}</div>
    </div>
    ${ficheRegistre(c)}
    ${indicesDe(c.id)}
    <details class="cc-plie"><summary>Modifier la fiche</summary>
      <form id="cc-fiche" class="cc-form">
        ${champ("nom", "Nom", c.nom, "required")}${champ("site", "Site", c.site)}${champ("siren", "SIREN", c.siren)}${champ("categorie", "Catégorie", c.categorie)}
        ${champ("positionnement", "Positionnement", c.positionnement)}${champ("modele", "Modèle économique", c.modele)}
        ${champ("villes", "Villes (séparées par des virgules)", (c.villes || []).join(", "))}
        ${zone("forces", "Forces", c.forces)}${zone("faiblesses", "Faiblesses", c.faiblesses)}
        ${champ("menace", "Menace (0 à 100)", c.menace ?? "", 'type="number" min="0" max="100"')}${champ("fragilite", "Fragilité (0 à 100)", c.fragilite ?? "", 'type="number" min="0" max="100"')}
        <label class="cc-case"><input type="checkbox" name="suivi" ${c.suivi ? "checked" : ""}> Suivi actif</label>
        <button class="bouton plein">Enregistrer</button></form></details>
    <div class="cc-deux">
      <section><h2 class="cc-h2">Faits sourcés <span class="muet">(${faits.length})</span></h2>
        <details class="cc-plie"><summary>Noter un fait</summary>${formFait()}</details>
        <ol class="cc-frise">${faits.map(f => `<li><span class="cc-type">${esc(TYPES_FAITS[f.type])}</span><b>${esc(f.titre)}</b>
          <span class="petit muet">Constaté le ${esc(jour(f.constate_le))}${f.source_url ? ` · <a href="${esc(f.source_url)}" target="_blank" rel="noopener noreferrer">source</a>` : " · sans source"}</span>
          ${f.detail ? `<p class="petit">${esc(f.detail)}</p>` : ""}
          ${f.preuve_chemin ? `<button class="lien cc-preuve" data-chemin="${esc(f.preuve_chemin)}">Voir la capture</button><span class="petit muet cc-hash" title="Empreinte SHA-256">empreinte ${esc((f.empreinte || "").slice(0, 16))}…</span>` : ""}</li>`).join("") || `<li class="muet">Aucun fait noté.</li>`}</ol></section>
      <section><h2 class="cc-h2">Écarts à la loi <span class="muet">(${ecarts.length})</span></h2>
        <details class="cc-plie"><summary>Noter un écart</summary>${formEcart(null, faits)}</details>
        ${ecarts.sort((a, b) => degre(b) - degre(a)).map(e => blocEcart(e, faits)).join("") || `<p class="muet">Aucun écart noté.</p>`}</section>
    </div>`;
  vue.querySelector("#cc-retour").onclick = () => { etat.ouvert = null; accueil(); };
  vue.querySelector("#cc-fiche").onsubmit = async ev => {
    ev.preventDefault(); const f = new FormData(ev.target);
    const nb = k => f.get(k) === "" ? null : Math.max(0, Math.min(100, Number(f.get(k))));
    const { error } = await supabase.from("concurrents").update({ nom: f.get("nom"), site: f.get("site") || null, siren: f.get("siren") || null, categorie: f.get("categorie") || null,
      positionnement: f.get("positionnement") || null, modele: f.get("modele") || null, forces: f.get("forces") || null, faiblesses: f.get("faiblesses") || null,
      villes: String(f.get("villes") || "").split(",").map(s => s.trim()).filter(Boolean), menace: nb("menace"), fragilite: nb("fragilite"), suivi: !!f.get("suivi"), maj_le: new Date().toISOString() }).eq("id", id);
    if (error) return alerte(ev.target, "Enregistrement impossible."); recharger();
  };
  vue.querySelector("#cc-fait").onsubmit = ev => enregistrerFait(ev, id);
  vue.querySelectorAll("form[data-ecart]").forEach(fm => fm.onsubmit = ev => enregistrerEcart(ev, id, fm.dataset.ecart || null));
  vue.querySelectorAll(".cc-preuve").forEach(b => b.onclick = async () => {
    const { data } = await supabase.storage.from("preuves-concurrents").createSignedUrl(b.dataset.chemin, 60);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
  });
  etat.rebrancher();
}
const jauge = (texte, v) => `<div class="cc-jauge"><span>${esc(texte)}</span><div><i style="width:${v ?? 0}%"></i></div><b>${v == null ? "à évaluer" : `${v} / 100`}</b></div>`;
const champ = (n, l, v, attrs = "") => `<label class="champ">${esc(l)}<input name="${n}" value="${esc(v ?? "")}" ${attrs}></label>`;
const zone = (n, l, v) => `<label class="champ">${esc(l)}<textarea name="${n}" rows="3">${esc(v ?? "")}</textarea></label>`;
const options = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${k}"${k === v ? " selected" : ""}>${esc(t)}</option>`).join("");
const alerte = (form, texte) => { let p = form.querySelector(".erreur"); if (!p) { p = document.createElement("p"); p.className = "erreur"; form.append(p); } p.textContent = texte; };

function formFait() {
  return `<form id="cc-fait" class="cc-form">
    <label class="champ">Type<select name="type">${options(TYPES_FAITS, "offre")}</select></label>
    ${champ("titre", "Ce qui est constaté", "", "required maxlength='200'")}${zone("detail", "Détail", "")}
    ${champ("source_url", "Lien de la source publique", "", "type='url'")}${champ("constate_le", "Constaté le", new Date().toISOString().slice(0, 10), "type='date' required")}
    <label class="champ">Capture (image ou PDF, 10 Mo au plus)<input type="file" name="preuve" accept="image/png,image/jpeg,image/webp,application/pdf"></label>
    <p class="petit muet">Une empreinte SHA-256 est calculée à l'envoi : elle prouve plus tard que la capture n'a pas été modifiée.</p>
    <button class="bouton plein">Enregistrer le fait</button></form>`;
}

function formEcart(e, faits) {
  const v = e || { theme: "mentions_legales", gravite: 3, preuve: 2, decision: "a_analyser", faits: [] };
  return `<form class="cc-form" data-ecart="${e?.id || ""}">
    <label class="champ">Thème<select name="theme">${options(THEMES, v.theme)}</select></label>
    ${zone("description", "Écart constaté (des faits, pas d'avis)", v.description)}${champ("texte_vise", "Règle qui semble concernée (à confirmer par l'avocate)", v.texte_vise)}
    ${zone("tort", "Tort réel pour Cleaneroo (clients perdus, prix faussés, confusion…)", v.tort)}
    <div class="cc-ligne">${champ("gravite", "Gravité (1 à 5)", v.gravite, "type='number' min='1' max='5' required")}${champ("preuve", "Solidité des preuves (1 à 5)", v.preuve, "type='number' min='1' max='5' required")}</div>
    <div class="cc-ligne">${champ("cout_min", "Coût d'une action : bas (€)", versE(v.cout_min_c), "inputmode='decimal'")}${champ("cout_max", "Coût : haut (€)", versE(v.cout_max_c), "inputmode='decimal'")}</div>
    <div class="cc-ligne">${champ("gain_min", "Gains possibles : bas (€)", versE(v.gain_min_c), "inputmode='decimal'")}${champ("gain_max", "Gains : haut (€)", versE(v.gain_max_c), "inputmode='decimal'")}</div>
    <label class="cc-case"><input type="checkbox" name="avocate_valide" ${v.avocate_valide ? "checked" : ""}> Montants confirmés par l'avocate (sinon : estimations)</label>
    <label class="champ">Décision<select name="decision">${options(DECISIONS, v.decision)}</select></label>
    ${zone("avis_avocate", "Avis de l'avocate", v.avis_avocate)}${champ("date_limite", "Date limite pour agir (à confirmer avec l'avocate)", v.date_limite, "type='date'")}
    ${faits.length ? `<fieldset class="cc-faits"><legend>Preuves (faits liés)</legend>${faits.map(f => `<label class="cc-case"><input type="checkbox" name="faits" value="${f.id}" ${(v.faits || []).includes(f.id) ? "checked" : ""}> ${esc(f.titre)} <span class="muet">(${esc(jour(f.constate_le))})</span></label>`).join("")}</fieldset>` : ""}
    <button class="bouton plein">${e ? "Mettre à jour" : "Enregistrer l'écart"}</button></form>`;
}

function blocEcart(e, faits) {
  const s = scenarios(e), d = degre(e);
  return `<article class="cc-ecart"><header><span class="cc-degre d${d}" title="Degré de priorité">${d}</span><div><b>${esc(THEMES[e.theme])}</b>
      <span class="petit muet">${esc(DECISIONS[e.decision])}${e.date_limite ? ` · agir avant le ${esc(jour(e.date_limite))}` : ""}</span></div></header>
    <p>${esc(e.description)}</p>${e.tort ? `<p class="petit"><b>Tort pour Cleaneroo :</b> ${esc(e.tort)}</p>` : ""}
    <div class="cc-scen">${s ? ["prudent", "moyen", "favorable"].map(k => `<div><span>${k === "moyen" ? "Moyen" : k === "prudent" ? "Prudent" : "Favorable"}</span><b class="${s[k] < 0 ? "cc-neg" : "cc-pos"}">${eur(s[k])}</b></div>`).join("")
      : `<p class="petit muet">Coût et gains à estimer avec l'avocate.</p>`}</div>
    ${s && !e.avocate_valide ? `<p class="petit muet">Estimations : à confirmer par l'avocate avant toute décision.</p>` : ""}
    <details class="cc-plie"><summary>Modifier</summary>${formEcart(e, faits)}</details></article>`;
}

async function enregistrerFait(ev, id) {
  ev.preventDefault(); const form = ev.target, f = new FormData(form), bt = form.querySelector("button"); bt.disabled = true;
  let preuve_chemin = null, emp = null; const fichier = f.get("preuve");
  if (fichier && fichier.size) {
    if (fichier.size > 10485760) { bt.disabled = false; return alerte(form, "La capture dépasse 10 Mo."); }
    emp = await empreinte(fichier);
    preuve_chemin = `${id}/${new Date().toISOString().slice(0, 10)}-${emp.slice(0, 12)}.${(fichier.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "")}`;
    const { error } = await supabase.storage.from("preuves-concurrents").upload(preuve_chemin, fichier, { upsert: false, contentType: fichier.type });
    if (error) { bt.disabled = false; return alerte(form, "La capture n'a pas pu être envoyée."); }
  }
  const { error } = await supabase.from("concurrent_faits").insert({ concurrent_id: id, type: f.get("type"), titre: f.get("titre"), detail: f.get("detail") || null,
    source_url: f.get("source_url") || null, constate_le: f.get("constate_le"), preuve_chemin, empreinte: emp });
  if (error) { bt.disabled = false; return alerte(form, "Enregistrement impossible."); }
  recharger();
}

async function enregistrerEcart(ev, id, ecartId) {
  ev.preventDefault(); const form = ev.target, f = new FormData(form);
  if (!String(f.get("description") || "").trim()) return alerte(form, "Décrivez l'écart constaté.");
  const ligne = { concurrent_id: id, theme: f.get("theme"), description: f.get("description"), texte_vise: f.get("texte_vise") || null, tort: f.get("tort") || null,
    gravite: Number(f.get("gravite")), preuve: Number(f.get("preuve")), cout_min_c: versC(f.get("cout_min")), cout_max_c: versC(f.get("cout_max")),
    gain_min_c: versC(f.get("gain_min")), gain_max_c: versC(f.get("gain_max")), avocate_valide: !!f.get("avocate_valide"), decision: f.get("decision"),
    avis_avocate: f.get("avis_avocate") || null, date_limite: f.get("date_limite") || null, faits: f.getAll("faits"), maj_le: new Date().toISOString() };
  const r = ecartId ? await supabase.from("concurrent_ecarts").update(ligne).eq("id", ecartId) : await supabase.from("concurrent_ecarts").insert(ligne);
  if (r.error) return alerte(form, "Enregistrement impossible.");
  recharger();
}

async function nouveauConcurrent() {
  const nom = (prompt("Nom du concurrent") || "").trim();
  if (!nom) return;
  const { data, error } = await supabase.from("concurrents").insert({ nom }).select("id").maybeSingle();
  if (!error && data) { etat.ouvert = data.id; recharger(); }
}

function styles() {
  if (document.getElementById("cc-styles")) return;
  const s = document.createElement("style"); s.id = "cc-styles";
  s.textContent = `
  .cc-regle{border:1px solid rgba(242,194,123,.35);background:rgba(242,194,123,.08);border-radius:14px;padding:10px 14px;margin:6px 0 18px;font-size:14px}
  .cc-haut{display:grid;grid-template-columns:minmax(260px,380px) 1fr;gap:22px;align-items:center}
  .cc-radar{width:100%;height:auto;display:block;overflow:visible}
  .cc-radar text{font-size:9.5px;fill:#E3F1F0;font-weight:600;paint-order:stroke;stroke:rgba(2,16,20,.85);stroke-width:3px}
  .cc-balai{transform-origin:150px 150px;animation:cc-tour 5s linear infinite}
  @keyframes cc-tour{to{transform:rotate(360deg)}}
  .cc-point{cursor:pointer;animation:cc-apparait .6s ease both}.cc-point:focus{outline:none}.cc-point:focus circle:last-of-type,.cc-point:hover circle:last-of-type{stroke:#fff;stroke-width:2}
  .cc-onde{transform-box:fill-box;transform-origin:center;animation:cc-onde 2.4s ease-out infinite}
  @keyframes cc-onde{0%{transform:scale(.6);opacity:.5}100%{transform:scale(2.2);opacity:0}}
  @keyframes cc-apparait{from{opacity:0;transform:scale(.6)}}
  @media (prefers-reduced-motion:reduce){.cc-balai,.cc-onde,.cc-point{animation:none}}
  .cc-legende{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;font-size:12px;color:#9FB9BA;margin:8px 0 0}.cc-legende i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:5px}
  .cc-chiffres{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
  .cc-chiffre{border:1px solid rgba(124,227,193,.2);border-radius:16px;padding:14px 16px;background:linear-gradient(160deg,rgba(15,163,150,.14),rgba(2,16,20,.2))}
  .cc-chiffre b{display:block;font-size:28px;line-height:1.1;color:#7CE3C1;font-variant-numeric:tabular-nums}.cc-chiffre span{font-size:13px;color:#C9DDDC}
  .cc-ajout{grid-column:1/-1}
  .cc-h2{margin:26px 0 10px;font-size:20px}
  .cc-veille-haut{display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;align-items:center}.cc-veille-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  .cc-veille-filtres{display:flex;flex-wrap:wrap;gap:14px;align-items:center;margin:4px 0 12px}
  .cc-veille-filtres select{padding:8px 12px;border-radius:10px;background:rgba(2,16,20,.5);color:#E3F1F0;border:1px solid rgba(124,227,193,.3);font:inherit}
  .cc-indices{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:12px}
  .cc-indice{padding:14px;border-radius:16px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.03)}.cc-indice.cc-neuf{border-color:rgba(124,227,193,.55);box-shadow:0 0 0 3px rgba(124,227,193,.08)}
  .cc-indice-haut{display:flex;gap:10px;align-items:flex-start}.cc-indice p{margin:8px 0}
  .cc-indice blockquote{margin:8px 0;padding:8px 10px;border-left:3px solid rgba(242,194,123,.6);background:rgba(242,194,123,.06);border-radius:0 8px 8px 0}
  .cc-indice-actions{display:flex;flex-wrap:wrap;gap:6px}
  .cc-briefing{padding:14px 18px;border-radius:16px;border:1px solid rgba(124,227,193,.3);background:linear-gradient(135deg,rgba(15,163,150,.14),transparent);margin:18px 0}
  .cc-briefing h2{margin-top:0}.cc-briefing ul{margin:0;padding-left:18px}.cc-briefing li{margin:6px 0}
  .cc-matrice{width:100%;border-collapse:collapse;font-size:13px}.cc-matrice th{text-align:left;color:#9FB9BA;font-weight:600;padding:8px;white-space:nowrap}
  .cc-matrice td{padding:7px 8px;border-top:1px solid rgba(255,255,255,.07)}.cc-matrice .cc-nous{background:rgba(124,227,193,.07)}
  .cc-pastille{display:inline-block;min-width:58px;text-align:center;border-radius:999px;padding:3px 8px;font-size:12px;font-weight:700}
  .cc-pastille.ok{background:rgba(124,227,193,.16);color:#7CE3C1}.cc-pastille.manque{background:rgba(229,96,58,.2);color:#FFB49A}
  .cc-pastille.afaire{background:rgba(242,194,123,.18);color:#F2C27B}.cc-pastille.inconnu{background:rgba(255,255,255,.06);color:#9FB9BA}
  .cc-voie{margin:8px 0;padding:8px 10px;border-radius:10px;background:rgba(124,227,193,.06);border:1px solid rgba(124,227,193,.15)}.cc-voie p{margin:3px 0}
  .cc-registre{margin:16px 0}.cc-reg-grille{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:18px;padding:14px;border-radius:16px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.03)}
  .cc-reg-grille p{margin:4px 0}.cc-comptes{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}.cc-comptes th{text-align:left;color:#9FB9BA;font-weight:600;padding:4px 6px}
  .cc-comptes td{padding:5px 6px;border-top:1px solid rgba(255,255,255,.07);position:relative}.cc-barre{display:inline-block;height:6px;border-radius:3px;background:#2EC4B6;margin-right:8px;vertical-align:middle;max-width:90px}
  .cc-liste-indices{list-style:none;padding:0;margin:0;display:grid;gap:10px}.cc-liste-indices li{display:flex;gap:10px;align-items:flex-start;padding:10px;border-radius:12px;border:1px solid rgba(255,255,255,.08)}
  .cc-table{width:100%;border-collapse:collapse;font-size:14px}.cc-table th{text-align:left;font-size:12px;color:#9FB9BA;font-weight:600;padding:8px}
  .cc-table td{padding:10px 8px;border-top:1px solid rgba(255,255,255,.08);vertical-align:top}.cc-table tr[data-ecart]{cursor:pointer}.cc-table tr[data-ecart]:hover{background:rgba(124,227,193,.06)}
  .cc-degre{display:inline-grid;place-items:center;width:30px;height:30px;border-radius:9px;font-weight:800;color:#021014}
  .cc-degre.d1{background:#6F8E91}.cc-degre.d2{background:#7FB4F0}.cc-degre.d3{background:#F2C27B}.cc-degre.d4{background:#F29A6B}.cc-degre.d5{background:#E5603A;box-shadow:0 0 0 4px rgba(229,96,58,.25)}
  .cc-pos{color:#7CE3C1}.cc-neg{color:#FF9A7A}
  .cc-fiches{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}
  .cc-carte{display:flex;flex-direction:column;gap:4px;text-align:left;padding:14px;border-radius:16px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.03);color:inherit;font:inherit;cursor:pointer}
  .cc-carte:hover{border-color:rgba(124,227,193,.5)}
  .cc-retour{margin-bottom:14px}
  .cc-identite{display:flex;flex-wrap:wrap;justify-content:space-between;gap:18px;align-items:center;padding:18px;border-radius:18px;border:1px solid rgba(124,227,193,.2);background:linear-gradient(135deg,rgba(15,163,150,.15),transparent)}
  .cc-identite h2{margin:0;font-size:28px}.cc-identite p{margin:4px 0}
  .cc-jauges{display:grid;gap:10px;min-width:min(320px,100%)}.cc-jauge{display:grid;grid-template-columns:1fr;gap:4px;font-size:13px}
  .cc-jauge div{height:8px;border-radius:99px;background:rgba(255,255,255,.1);overflow:hidden}.cc-jauge i{display:block;height:100%;background:linear-gradient(90deg,#2BC4B4,#F2C27B,#E5603A);border-radius:99px}
  .cc-deux{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:24px}
  .cc-plie{margin:10px 0}.cc-plie summary{cursor:pointer;font-weight:700;color:#7CE3C1}
  .cc-form{display:grid;gap:10px;margin-top:10px}.cc-form textarea{width:100%}.cc-ligne{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .cc-case{display:flex;gap:8px;align-items:flex-start;font-size:14px}.cc-faits{border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:10px;display:grid;gap:6px}
  .cc-frise{list-style:none;margin:0;padding:0 0 0 16px;border-left:2px solid rgba(124,227,193,.3);display:grid;gap:14px}
  .cc-frise li{position:relative;display:grid;gap:3px}.cc-frise li::before{content:"";position:absolute;left:-23px;top:6px;width:10px;height:10px;border-radius:50%;background:#7CE3C1;box-shadow:0 0 0 4px rgba(124,227,193,.18)}
  .cc-preuve{background:none !important;border:0 !important;box-shadow:none !important;color:#7CE3C1 !important;padding:0 !important;min-height:0 !important;width:auto !important;text-align:left;cursor:pointer;font:inherit;font-size:14px;text-decoration:underline;justify-self:start}
  .cc-type{font-size:11px;font-weight:700;color:#7CE3C1}.cc-hash{font-family:ui-monospace,monospace}
  .cc-ecart{border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:14px;margin-bottom:12px;background:rgba(255,255,255,.03)}
  .cc-ecart header{display:flex;gap:10px;align-items:center}.cc-ecart header div{display:grid}
  .cc-scen{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:8px}.cc-scen div{border-radius:12px;background:rgba(255,255,255,.05);padding:8px 10px;display:grid}
  .cc-scen span{font-size:12px;color:#9FB9BA}.cc-scen b{font-size:17px;font-variant-numeric:tabular-nums}
  @media (max-width:760px){.cc-haut{grid-template-columns:1fr}.cc-ligne{grid-template-columns:1fr}}`;
  document.head.append(s);
}
