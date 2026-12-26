// Back-office « Centre des affaires » (23/12/2026, demande de Michael) — façon salle de marché.
// 1. Comptes : entrées (missions payées lues dans « demandes », hors paiements d'essai, et recettes saisies), sorties, apports ; trésorerie.
// 2. Business plan en temps réel : hypothèses réglables (curseurs « Et si… ? »), projection sur 12 mois en trois scénarios, point mort,
//    creux de trésorerie, et comparaison prévu / réel mois par mois dès les premières missions.
// 3. Export des mouvements pour l'expert-comptable (fichier CSV, rien n'est envoyé).
// Base : outils/base-affaires.sql (administrateurs seulement). Aucun conseil de placement : des chiffres et des projections, c'est tout.
import { supabase } from "./donnees.js";
import { REGLES } from "./regles.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur = c => `${(Math.round(c / 100)).toLocaleString("fr-FR")} €`;
const eurS = c => `${c > 0 ? "+" : c < 0 ? "−" : ""}${Math.abs(Math.round(c / 100)).toLocaleString("fr-FR")} €`;
const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const cleMois = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`; };
const nomMois = k => { const [a, m] = k.split("-").map(Number); return `${MOIS[m - 1]} ${String(a).slice(2)}`; };
const ajouterMois = (k, n) => { const [a, m] = k.split("-").map(Number); const d = new Date(a, m - 1 + n, 1); return cleMois(d); };

export const CATEGORIES = {
  entree: { commissions: "Commissions et frais de service", abonnements: "Abonnements Pro", emploi: "Frais emploi (CESU)", autre: "Autre recette" },
  sortie: { hebergement: "Hébergement et logiciels", domaine: "Nom de domaine", juridique: "Juridique et comptable", assurance: "Assurances", banque: "Banque et paiement",
    marketing: "Marketing", materiel: "Matériel", impots: "Impôts et taxes", autre: "Autre dépense" },
  apport: { capital: "Capital social", compte_courant: "Compte courant d'associé", autre: "Autre apport" },
};
const PAYE = ["AUTORISE", "PAYEE", "PAYE", "RETENU", "VERSE", "CAPTURE"];

/** Hypothèses par défaut : EXEMPLE à ajuster (taux tirés des règles du site, volumes inventés et signalés comme tels). */
export function hypothesesParDefaut() {
  return { depart: ajouterMois(cleMois(new Date()), 2), missions: 20, croissance: 25, panier: 65,
    commission: (REGLES.COMMISSION_GRATUIT_PB || 2000) / 100, frais: REGLES.FRAIS_SERVICE_PARTICULIER_PCT ?? 5,
    pros: 0, abonnement: (REGLES.ABONNEMENT_CLEANEUR_C || 1999) / 100, charges: 15, apport: 0, exemple: true };
}

/** Projection sur 12 mois à partir du mois de départ. Montants en centimes. facteur = volume du scénario. */
export function projeter(h, facteur = 1) {
  const l = []; let cumul = Math.round((h.apport || 0) * 100), missions = (h.missions || 0) * facteur;
  for (let i = 0; i < 12; i++) {
    const k = ajouterMois(h.depart, i);
    const ca = Math.round(missions * (h.panier || 0) * 100);                                  // valeur des ménages réalisés
    const revenu = Math.round(ca * ((h.commission || 0) + (h.frais || 0)) / 100) + Math.round((h.pros || 0) * facteur * (h.abonnement || 0) * 100);
    const charges = Math.round((h.charges || 0) * 100);
    cumul += revenu - charges;
    l.push({ k, missions: Math.round(missions), ca, revenu, charges, resultat: revenu - charges, tresorerie: cumul });
    missions *= 1 + (h.croissance || 0) / 100;
  }
  return l;
}
export function synthese(p) {
  const pm = p.find(x => x.resultat > 0);
  return { ca: p.reduce((s, x) => s + x.ca, 0), revenu: p.reduce((s, x) => s + x.revenu, 0), resultat: p.reduce((s, x) => s + x.resultat, 0),
    pointMort: pm?.k || null, creux: Math.min(0, ...p.map(x => x.tresorerie)) };
}

const etat = { vue: null, titre: "", rebrancher: () => {}, mvts: [], missions: [], h: null, hEnBase: null, installe: true, inscrits: 0, cleaners: 0, minuterie: null,
  plan: [], jalons: [], planReel: [], compteurs: null, planInstalle: true };

export async function ecranAffaires(vue, titre, rebrancher = () => {}) {
  Object.assign(etat, { vue, titre, rebrancher });
  styles();
  vue.innerHTML = `${titre}<p class="bo-pied">Ouverture de la salle des marchés…</p>`;
  const lire = q => q.then(r => r, () => ({ data: null, error: { message: "réseau" } }));
  const [m, h, d, i, c] = await Promise.all([
    lire(supabase.from("affaires_mouvements").select("*").order("le", { ascending: false }).limit(2000)),
    lire(supabase.from("affaires_hypotheses").select("valeurs").eq("id", 1).maybeSingle()),
    lire(supabase.from("demandes").select("reference, creneau, cree_le, statut, paiement_statut, paiement_c, versement_c, paiement_test").not("paiement_c", "is", null).limit(5000)),
    lire(supabase.from("inscriptions").select("id", { count: "exact", head: true })),
    lire(supabase.from("profils").select("dossier").eq("role", "cleaneur").limit(10000))]);
  // Plan ambitieux (24/12/2026, base-plan-ambitieux.sql) : objectifs et actions en base, réel recalculé à chaque ouverture.
  const [pl, ja, pr, co] = await Promise.all([lire(supabase.from("affaires_plan").select("*").order("mois")), lire(supabase.from("affaires_jalons").select("*").order("phase").order("ordre")),
    lire(supabase.rpc("plan_reel")), lire(supabase.rpc("plan_compteurs"))]);
  // Valeur estimée (26/12/2026, base-valeur.sql) : recalculée à chaque ouverture, historique enregistré chaque matin.
  const [va, vh] = await Promise.all([lire(supabase.rpc("valeur_estimee")), lire(supabase.from("valeur_historique").select("jour, basse_c, centrale_c, haute_c").order("jour").limit(400))]);
  Object.assign(etat, { valeur: va.error ? null : va.data, valeurHisto: vh.data || [] });
  // Stratégie (26/12/2026, base-strategie.sql) : 6 axes + fondations, statut et prochaine action ; indicateurs tirés des vraies données.
  const st = await lire(supabase.from("affaires_strategie").select("*").order("ordre"));
  etat.strategie = st.error ? null : st.data || [];
  Object.assign(etat, { planInstalle: !pl.error, plan: pl.data || [], jalons: ja.data || [], planReel: pr.data || [], compteurs: co.data || null });
  const enBase = h.data?.valeurs && Object.keys(h.data.valeurs).length ? h.data.valeurs : null;
  Object.assign(etat, { installe: !m.error, mvts: m.data || [], hEnBase: enBase, h: { ...hypothesesParDefaut(), ...(enBase || {}) }, inscrits: i.count || 0, cleaners: (c.data || []).length, cleanersValides: (c.data || []).filter(x => x.dossier === "VALIDE").length,
    missions: (d.data || []).filter(x => !x.paiement_test && x.statut !== "ANNULEE" && PAYE.includes(x.paiement_statut)).map(x => {
      const prix = x.paiement_c || 0, f = (REGLES.FRAIS_SERVICE_PARTICULIER_PCT ?? 5) / 100, com = (REGLES.COMMISSION_GRATUIT_PB || 2000) / 10000;
      const revenu = x.versement_c != null ? prix - x.versement_c : Math.round(prix / (1 + f) * (f + com));
      return { le: x.creneau || x.cree_le, reference: x.reference, prix, revenu, estime: x.versement_c == null };
    }) });
  dessiner();
}

/* ------------------------------------------------------------------ calculs du réel */
function reel() {
  const parMois = {};
  const ajoute = (k, champ, v) => { (parMois[k] ||= { entrees: 0, sorties: 0, apports: 0, revenuMissions: 0, missions: 0 })[champ] += v; };
  for (const x of etat.missions) { const k = cleMois(x.le); ajoute(k, "entrees", x.revenu); ajoute(k, "revenuMissions", x.revenu); ajoute(k, "missions", 1); }
  for (const x of etat.mvts) ajoute(cleMois(x.le), x.sens === "entree" ? "entrees" : x.sens === "sortie" ? "sorties" : "apports", x.montant_c);
  const tous = [...etat.missions.map(x => ({ v: x.revenu })), ...etat.mvts.map(x => ({ v: x.sens === "sortie" ? -x.montant_c : x.montant_c }))];
  return { parMois, tresorerie: tous.reduce((s, x) => s + x.v, 0) };
}

function dessiner() {
  clearInterval(etat.minuterie);
  const { vue, titre, h } = etat, r = reel(), ce = cleMois(new Date()), mois = r.parMois[ce] || { entrees: 0, sorties: 0 };
  const an = String(new Date().getFullYear()), annee = Object.entries(r.parMois).filter(([k]) => k.startsWith(an)).reduce((s, [, x]) => s + x.entrees - x.sorties, 0);
  const scen = { prudent: projeter(h, 0.6), central: projeter(h, 1), ambitieux: projeter(h, 1.5) }, sy = synthese(scen.central);
  const charges = etat.mvts.filter(x => x.sens === "sortie" && x.mensuel).reduce((s, x) => s + x.montant_c, 0);
  const symboles = [["TRÉSO", eur(r.tresorerie), r.tresorerie >= 0], ["ENTRÉES MOIS", eur(mois.entrees), true], ["SORTIES MOIS", eur(mois.sorties), mois.sorties === 0],
    ["MISSIONS PAYÉES", String(etat.missions.length), true], ["CLEANERS", String(etat.cleaners), true], ["PRÉ-INSCRITS", String(etat.inscrits), true],
    ["BP · REVENU 12 M", eur(sy.revenu), sy.revenu >= 0], ["BP · POINT MORT", sy.pointMort ? nomMois(sy.pointMort) : "non atteint", !!sy.pointMort], ["CHARGES FIXES", `${eur(charges)}/mois`, true]];
  const bande = symboles.map(([s, v, ok]) => `<span class="af-sym"><b>${esc(s)}</b> <i class="${ok ? "af-haut" : "af-bas"}">${ok ? "▲" : "▼"}</i> ${esc(v)}</span>`).join("");
  vue.innerHTML = `${titre}
    <div class="af-salle">
      <div class="af-tete"><span class="af-seance"><i></i>Séance ouverte</span><span class="af-horloge" id="af-horloge"></span>
        <span class="af-note">${etat.missions.length ? `${etat.missions.length} mission${etat.missions.length > 1 ? "s" : ""} payée${etat.missions.length > 1 ? "s" : ""} prise${etat.missions.length > 1 ? "s" : ""} en compte` : "Aucune mission payée pour l'instant : les comptes se rempliront seuls dès les premières réservations."}</span></div>
      <div class="af-ticker" aria-label="Indicateurs"><div class="af-ticker-piste">${bande}${bande}</div></div>
      ${etat.installe ? "" : `<p class="af-alerte">La base du centre des affaires n'est pas encore installée (outils/base-affaires.sql) : les saisies et l'enregistrement des hypothèses attendent son installation. Le business plan fonctionne déjà, sans enregistrement.</p>`}
      <div class="af-kpis">
        ${kpi("Trésorerie", r.tresorerie, "apports + entrées − sorties")}${kpi("Entrées du mois", mois.entrees, nomMois(ce))}
        ${kpi("Sorties du mois", -mois.sorties, nomMois(ce))}${kpi(`Résultat ${an}`, annee, "entrées − sorties depuis janvier")}
      </div>
      ${pilote(r, scen)}
      ${blocStrategie()}
      ${blocValeur()}
      ${planAmbitieux()}
      <section class="af-bloc af-bp">
        <div class="af-bp-entete"><h2>Business plan en temps réel</h2>
          ${h.exemple && !etat.hEnBase ? `<span class="af-exemple">Exemple : volumes inventés, à ajuster avec vos propres hypothèses</span>` : `<span class="af-exemple af-vos">Vos hypothèses</span>`}</div>
        <div class="af-bp-grille">
          <div class="af-curseurs">${curseurs(h)}
            <p class="af-etsi"><span class="petit">Et si… ?</span>
              <button class="af-puce" data-etsi="missions:2">les missions doublaient</button>
              <button class="af-puce" data-etsi="panier:0.8">le panier baissait de 20 %</button>
              <button class="af-puce" data-etsi="croissance:0.5">la croissance ralentissait</button>
              <button class="af-puce" data-etsi="charges:3">les charges triplaient</button></p>
            <p><button class="af-puce af-plein" id="af-enregistrer"${etat.installe ? "" : " disabled"}>Enregistrer ces hypothèses</button>
              <button class="af-puce" id="af-defaut">Revenir à l'exemple</button> <span class="petit" id="af-etat-h" role="status"></span></p>
          </div>
          <div class="af-graphe-bloc">${graphe(scen, r)}
            <div class="af-synthese" id="af-synthese">${blocSynthese(scen)}</div></div>
        </div>
      </section>
      ${prevuReel(scen.central, r)}
      <section class="af-bloc"><div class="af-bp-entete"><h2>Mouvements</h2>
        <span><button class="af-puce" id="af-export">Exporter pour l'expert-comptable</button> <button class="af-puce af-plein" id="af-dossier">Dossier investisseur (PDF)</button></span></div>
        ${etat.installe ? formulaire() : ""}
        ${tableMouvements()}</section>
    </div>`;
  brancher();
  const hor = vue.querySelector("#af-horloge"), tic = () => { if (!hor.isConnected) return clearInterval(etat.minuterie);
    hor.textContent = new Date().toLocaleString("fr-FR", { timeZone: "Europe/Paris", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" }); };
  tic(); etat.minuterie = setInterval(tic, 1000);
  etat.rebrancher();
}
/* ------------------------------------------------------------------ pilote d'alertes : il prévient avant que ça coince */
export function alertes(r, scen, mvts, h, aujourdhui = new Date()) {
  const l = [], ce = cleMois(aujourdhui), prec = [1, 2, 3].map(n => ajouterMois(ce, -n));
  const charges = mvts.filter(x => x.sens === "sortie" && x.mensuel).reduce((s, x) => s + x.montant_c, 0);
  if (r.tresorerie < 0) l.push([3, "Trésorerie négative", `Il manque ${eur(-r.tresorerie)} : un apport ou une dépense à décaler s'impose.`]);
  else if (charges > 0 && r.tresorerie < charges * 3) l.push([2, "Moins de 3 mois de charges en caisse", `La trésorerie (${eur(r.tresorerie)}) couvre ${(r.tresorerie / charges).toFixed(1).replace(".", ",")} mois de charges fixes (${eur(charges)}/mois).`]);
  const sortiesMois = r.parMois[ce]?.sorties || 0, moy = prec.reduce((s, k) => s + (r.parMois[k]?.sorties || 0), 0) / 3;
  if (moy > 0 && sortiesMois > moy * 1.5) l.push([2, "Dépenses du mois en forte hausse", `${eur(sortiesMois)} ce mois-ci contre ${eur(moy)} en moyenne sur les 3 mois précédents.`]);
  const passe = ajouterMois(ce, -1), prevu = scen.central.find(x => x.k === passe), fait = r.parMois[passe]?.revenuMissions || 0;
  if (prevu && prevu.revenu > 0) {
    const taux = fait / prevu.revenu;
    if (taux < 0.7) l.push([2, `Revenu de ${nomMois(passe)} sous le prévu`, `${eur(fait)} réalisés pour ${eur(prevu.revenu)} prévus (${Math.round(taux * 100)} %). Revoir les hypothèses ou l'effort commercial.`]);
    else if (taux > 1.3) l.push([0, `Revenu de ${nomMois(passe)} au-dessus du prévu`, `${eur(fait)} réalisés pour ${eur(prevu.revenu)} prévus : les hypothèses sont peut-être trop prudentes.`]);
  }
  const p = synthese(scen.prudent), c = synthese(scen.central);
  if (p.creux < 0) { const mo = scen.prudent.find(x => x.tresorerie < 0); l.push([2, "Besoin de trésorerie dans le scénario prudent", `Jusqu'à ${eur(-p.creux)} à trouver, à partir de ${nomMois(mo.k)}, si les volumes ne sont qu'à 60 % du prévu.`]); }
  if (!c.pointMort) l.push([3, "Pas de point mort en 12 mois", "Même dans le scénario central, les recettes ne couvrent pas les charges : revoir prix, volumes ou charges."]);
  if (!mvts.length) l.push([1, "Aucune dépense saisie", "Saisissez les vraies dépenses (nom de domaine, assurance…) : sans elles, trésorerie et charges du business plan sont fausses."]);
  if (h.exemple) l.push([1, "Business plan en mode exemple", "Les volumes sont inventés : réglez vos propres hypothèses puis enregistrez-les."]);
  return l.sort((a, b) => b[0] - a[0]);
}
function pilote(r, scen) {
  const l = alertes(r, scen, etat.mvts, { ...etat.h, exemple: etat.h.exemple && !etat.hEnBase });
  const niv = ["af-n0", "af-n1", "af-n2", "af-n3"], lib = ["Bonne nouvelle", "À faire", "Attention", "Urgent"];
  return `<section class="af-bloc af-pilote"><h2>Pilote d'alertes</h2>
    ${l.length ? `<ul>${l.map(([n, t, d]) => `<li class="${niv[n]}"><span class="af-niv">${lib[n]}</span><div><b>${esc(t)}</b><br><span class="petit">${esc(d)}</span></div></li>`).join("")}</ul>`
      : `<p class="af-vert">Aucune alerte : trésorerie, dépenses et prévisions sont dans les clous.</p>`}</section>`;
}

const kpi = (t, c, s) => `<div class="af-kpi"><span>${esc(t)}</span><b class="${c < 0 ? "af-rouge" : c > 0 ? "af-vert" : ""}">${eur(c)}</b><small>${esc(s)}</small></div>`;

const CURSEURS = [["missions", "Missions le 1er mois", 0, 300, 1, ""], ["croissance", "Croissance par mois", 0, 80, 1, " %"], ["panier", "Panier moyen d'un ménage", 20, 250, 1, " €"],
  ["commission", "Commission Cleaneroo", 0, 40, 0.5, " %"], ["frais", "Frais de service client", 0, 20, 0.5, " %"], ["pros", "Cleaners en formule Pro", 0, 300, 1, ""],
  ["charges", "Charges fixes par mois", 0, 5000, 5, " €"], ["apport", "Apport de départ", 0, 50000, 100, " €"]];
function curseurs(h) {
  const mois = Array.from({ length: 13 }, (_, i) => ajouterMois(cleMois(new Date()), i));
  return `<label class="af-c"><span>Mois de lancement</span><select id="af-depart">${mois.map(k => `<option value="${k}"${k === h.depart ? " selected" : ""}>${nomMois(k)}</option>`).join("")}</select></label>
    ${CURSEURS.map(([k, l, min, max, pas, u]) => `<label class="af-c"><span>${esc(l)} <output id="af-v-${k}">${esc(Number(h[k]).toLocaleString("fr-FR"))}${u}</output></span>
      <input type="range" min="${min}" max="${max}" step="${pas}" value="${esc(h[k])}" data-h="${k}" data-u="${esc(u)}"></label>`).join("")}`;
}
function blocSynthese(s) {
  const c = synthese(s.central), p = synthese(s.prudent), a = synthese(s.ambitieux);
  return `<div class="af-trois">${[["Prudent", p], ["Central", c], ["Ambitieux", a]].map(([n, x]) => `<div class="af-scen${n === "Central" ? " af-central" : ""}"><span>${n}</span>
      <b>${eur(x.revenu)}</b><small>revenu Cleaneroo sur 12 mois</small>
      <small>Résultat : <span class="${x.resultat < 0 ? "af-rouge" : "af-vert"}">${eurS(x.resultat)}</span></small>
      <small>Point mort : ${x.pointMort ? nomMois(x.pointMort) : "non atteint en 12 mois"}</small>
      <small>Creux de trésorerie : ${x.creux < 0 ? `<span class="af-rouge">${eur(x.creux)}</span>` : "aucun"}</small></div>`).join("")}</div>
    <p class="petit muet">Valeur des ménages réalisés (scénario central) : ${eur(c.ca)}. Revenu = commission + frais de service sur cette valeur, plus les abonnements Pro. Prudent = 60 % des volumes, ambitieux = 150 %.</p>`;
}

/** Courbe de trésorerie projetée (trois scénarios) et réel par mois. */
function graphe(s, r) {
  const L = 640, H = 260, m = { g: 56, d: 12, h: 16, b: 30 };
  const toutes = [...s.prudent, ...s.central, ...s.ambitieux].map(x => x.tresorerie);
  const reelPts = s.central.map(x => r.parMois[x.k] ? x.k : null).filter(Boolean);
  let cumul = 0; const reelCumul = {};
  for (const k of Object.keys(r.parMois).sort()) { const x = r.parMois[k]; cumul += x.entrees + x.apports - x.sorties; reelCumul[k] = cumul; }
  const vals = [...toutes, ...Object.values(reelCumul), 0], min = Math.min(...vals), max = Math.max(...vals, 100), et = max - min || 1;
  const X = i => m.g + i * (L - m.g - m.d) / 11, Y = v => m.h + (max - v) / et * (H - m.h - m.b);
  const ligne = l => l.map((x, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(x.tresorerie).toFixed(1)}`).join(" ");
  const zone = `${s.ambitieux.map((x, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(x.tresorerie).toFixed(1)}`).join(" ")} ${[...s.prudent].reverse().map((x, j) => `L${X(11 - j).toFixed(1)} ${Y(x.tresorerie).toFixed(1)}`).join(" ")} Z`;
  const graduations = [min, (min + max) / 2, max].map(v => `<line x1="${m.g}" x2="${L - m.d}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="af-grille"/><text x="${m.g - 6}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${esc(eur(v))}</text>`).join("");
  const pm = synthese(s.central).pointMort, ipm = s.central.findIndex(x => x.k === pm);
  const reelPoints = s.central.map((x, i) => reelCumul[x.k] != null ? `<circle cx="${X(i).toFixed(1)}" cy="${Y(reelCumul[x.k]).toFixed(1)}" r="4.5" class="af-reel"><title>Réel ${nomMois(x.k)} : ${eur(reelCumul[x.k])}</title></circle>` : "").join("");
  return `<svg class="af-graphe" viewBox="0 0 ${L} ${H}" role="img" aria-label="Trésorerie projetée sur 12 mois, trois scénarios">
    ${graduations}<line x1="${m.g}" x2="${L - m.d}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" class="af-zero"/>
    <path d="${zone}" class="af-zone"/><path d="${ligne(s.prudent)}" class="af-l af-lp"/><path d="${ligne(s.ambitieux)}" class="af-l af-la"/><path d="${ligne(s.central)}" class="af-l af-lc"/>
    ${ipm >= 0 ? `<line x1="${X(ipm).toFixed(1)}" x2="${X(ipm).toFixed(1)}" y1="${m.h}" y2="${H - m.b}" class="af-pm"/><text x="${(X(ipm) + 4).toFixed(1)}" y="${m.h + 10}" class="af-pm-t">point mort</text>` : ""}
    ${reelPoints}
    ${s.central.map((x, i) => i % 2 ? "" : `<text x="${X(i).toFixed(1)}" y="${H - 10}" text-anchor="middle">${esc(nomMois(x.k))}</text>`).join("")}
  </svg>
  <p class="af-legende"><span><i class="af-lc"></i>central</span><span><i class="af-lp"></i>prudent</span><span><i class="af-la"></i>ambitieux</span>${reelPts.length ? `<span><i class="af-pt"></i>réel</span>` : ""} · trésorerie cumulée, apport compris</p>`;
}

function prevuReel(central, r) {
  const passes = central.filter(x => x.k <= cleMois(new Date()));
  if (!passes.length) return `<section class="af-bloc"><h2>Prévu et réel</h2><p class="muet">La comparaison mois par mois commence au mois de lancement (${esc(nomMois(etat.h.depart))}).</p></section>`;
  return `<section class="af-bloc"><h2>Prévu et réel</h2><div class="bo-defile"><table class="af-table"><thead><tr><th>Mois</th><th>Missions prévues</th><th>Missions réelles</th><th>Revenu prévu</th><th>Revenu réel</th><th>Écart</th></tr></thead><tbody>
    ${passes.map(x => { const re = r.parMois[x.k] || { missions: 0, revenuMissions: 0 }, ec = re.revenuMissions - x.revenu;
      return `<tr><td>${esc(nomMois(x.k))}</td><td>${x.missions}</td><td>${re.missions}</td><td>${eur(x.revenu)}</td><td>${eur(re.revenuMissions)}</td><td class="${ec < 0 ? "af-rouge" : "af-vert"}">${eurS(ec)}</td></tr>`; }).join("")}
  </tbody></table></div></section>`;
}

/* ------------------------------------------------------------------ plan ambitieux : objectifs, réel, actions (feuille de route) */
const PHASES = { "2027-01": "Janvier et février : préparer l'ouverture", "2027-03": "Mars : ouvrir les réservations", "2027-04": "Avril et mai : accélérer", "2027-06": "Juin : consolider, préparer une levée" };
const STATUTS = { a_faire: "À faire", en_cours: "En cours", fait: "Fait", abandonne: "Abandonné" };
/* ------------------------------------------------------------------ stratégie (26/12/2026) */
export const AXES = {
  fondations: ["Les fondations", "Société immatriculée, site, applis et marque dans la société, avis de l'avocate, Stripe au nom de la société. Rien ne s'ouvre sans elles."],
  niche: ["Gagner une niche, complètement", "Le ménage entre deux voyageurs (conciergeries, villas, chalets, campings) en outre-mer, en montagne et sur le littoral. Mieux vaut 100 % de 5 secteurs que 2 % de la France."],
  saisons: ["La saison qui tourne", "Hiver dans les Alpes, été sur la côte, toute l'année dans les îles : le réseau des saisonniers du ménage (Mode Voyage, renforts de saison)."],
  "outil-cleaners": ["L'outil que les Cleaners ne quittent plus", "Gratuit pour gérer leurs propres clients (planning, factures, CESU) : chaque indépendant amène ses clients, l'offre et la demande grandissent ensemble."],
  qualite: ["La qualité comme promesse", "Cleaners vérifiés et formés, photos avant et après, contrôle par l'IA, note par intervenant, puis garantie « ménage refait »."],
  partenaires: ["Les partenaires plutôt que la pub", "Logiciels de gestion de locations, offices de tourisme, agences, syndics, France Travail : des dizaines de clients ou de Cleaners d'un coup."],
  aides: ["Les aides publiques", "Prêt d'honneur, Bpifrance, aides des régions d'outre-mer, jeune entreprise innovante : financer la croissance sans pub ni parts cédées trop tôt."] };
export const STATUTS_STRAT = { a_lancer: "À lancer", en_cours: "En cours", acquis: "Acquis" };
/** Indicateur de chaque axe, tiré des vraies données (v = calcul_valeur, co = plan_compteurs, j = jalons). */
export function indicateurAxe(id, v = {}, co = {}, j = []) {
  const bloq = j.filter(x => x.bloquant), faits = bloq.filter(x => x.statut === "fait").length;
  return ({ fondations: `${faits} / ${bloq.length} actions bloquantes faites`,
    niche: `${(v.conciergeries || 0) + (v.hotels || 0)} conciergerie(s), hôtel(s) ou camping(s) inscrit(s) · objectif : 3 signés à l'ouverture`,
    saisons: "Mesuré dès les premiers déplacements en Mode Voyage",
    "outil-cleaners": `${v.cleaners || 0} Cleaners inscrits · ${v.inscrits_28j || 0} inscriptions sur 28 jours`,
    qualite: `${v.cleaners_verifies ?? co.cleaners_verifies ?? 0} Cleaners vérifiés · objectif : 100`,
    partenaires: "Partenariats signés : à noter dans « Prochaine action »",
    aides: "Dossiers déposés : après l'immatriculation" })[id] || "";
}
function blocStrategie() {
  if (!etat.strategie) return `<section class="af-bloc"><h2>Stratégie : viser le sommet</h2><p class="af-alerte">La base de la stratégie n'est pas encore installée (outils/base-strategie.sql).</p></section>`;
  const v = etat.valeur || {}, co = etat.compteurs || {}, acquis = etat.strategie.filter(x => x.statut === "acquis").length;
  return `<section class="af-bloc af-strat"><div class="af-bp-entete"><h2>Stratégie : viser le sommet</h2><span class="petit muet">${acquis} / ${etat.strategie.length} axes acquis</span></div>
    <p style="margin-top:0">Objectif : devenir le n°1 du ménage des locations touristiques en outre-mer, en montagne et sur le littoral, secteur par secteur.</p>
    <p class="petit muet">Indicateur principal, dès l'ouverture : le temps entre une demande et un Cleaner trouvé, dans chaque secteur ouvert. Cible : moins de 2 heures partout.</p>
    <div class="af-axes">${etat.strategie.map(x => { const [t, d] = AXES[x.id] || [x.id, ""];
      return `<div class="af-axe ${x.statut}"><div class="af-axe-tete"><b>${esc(t)}</b><select data-axe="${esc(x.id)}" aria-label="Statut">${Object.entries(STATUTS_STRAT).map(([k, l]) => `<option value="${k}"${x.statut === k ? " selected" : ""}>${l}</option>`).join("")}</select></div>
        <p class="petit muet" style="margin:4px 0 6px">${esc(d)}</p><p class="petit" style="margin:0 0 6px"><b>Où on en est :</b> ${esc(indicateurAxe(x.id, v, co, etat.jalons || []))}</p>
        <label class="petit">Prochaine action<textarea data-action-axe="${esc(x.id)}" rows="2" maxlength="400">${esc(x.prochaine_action || "")}</textarea></label></div>`; }).join("")}</div>
    <span class="petit" id="af-etat-strat" role="status"></span></section>`;
}

/* ------------------------------------------------------------------ valeur estimée (26/12/2026) */
/** Détail du calcul, ligne par ligne, à partir de calcul_valeur() (montants en euros, sauf *_c en centimes). */
export function explicationValeur(v) {
  if (!v) return [];
  const e = n => `${Math.round(n).toLocaleString("fr-FR")} €`, pl = (n, a, b) => `${n} ${n > 1 ? b : a}`;
  const lignes = [["Produit déjà construit (site, applis, back-office)", e(v.produit)],
    [`${pl(v.cleaners_verifies, "Cleaner vérifié", "Cleaners vérifiés")} × 3 000 €`, e(3000 * v.cleaners_verifies)],
    [`${pl(Math.max(v.cleaners - v.cleaners_verifies, 0), "Cleaner inscrit non vérifié", "Cleaners inscrits non vérifiés")} × 500 €`, e(500 * Math.max(v.cleaners - v.cleaners_verifies, 0))],
    [`${pl(v.clients, "client particulier ou entreprise", "clients particuliers ou entreprises")} × 1 000 €`, e(1000 * v.clients)],
    [`${pl(v.conciergeries + v.hotels, "conciergerie, hôtel ou camping", "conciergeries, hôtels ou campings")} × 8 000 €`, e(8000 * (v.conciergeries + v.hotels))],
    [`${pl(v.cesu, "salarié sans SIRET", "salariés sans SIRET")} × 300 € · ${pl(v.preinscrits, "pré-inscrit", "pré-inscrits")} × 50 €`, e(300 * v.cesu + 50 * v.preinscrits)],
    [`Élan des inscriptions : ${v.inscrits_28j} sur 28 jours, contre ${v.inscrits_28j_avant} avant`, `× ${String(v.facteur).replace(".", ",")}`]];
  if (v.revenu_annuel > 0) lignes.push([`Revenu des 90 derniers jours, ramené à l'année (${e(v.revenu_annuel)}) × 5`, e(v.sur_revenu)]);
  return lignes;
}
function courbeValeur(h) {
  if (h.length < 2) return `<p class="petit muet">La courbe apparaîtra dès le 2e jour d'historique (un point chaque matin à 6 h 23).</p>`;
  const W = 520, H = 110, max = Math.max(...h.map(x => x.haute_c)), min = Math.min(...h.map(x => x.basse_c));
  const x = i => Math.round(i * (W - 20) / (h.length - 1)) + 10, y = v => Math.round(H - 10 - (v - min) * (H - 20) / Math.max(max - min, 1));
  const ligne = k => h.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p[k])}`).join(" ");
  const bande = `${ligne("haute_c")} ${h.slice().reverse().map((p, i) => `L${x(h.length - 1 - i)},${y(p.basse_c)}`).join(" ")} Z`;
  return `<svg viewBox="0 0 ${W} ${H}" class="af-courbe-valeur" role="img" aria-label="Évolution de la valeur estimée"><path d="${bande}" fill="rgba(13,200,141,.15)"/><path d="${ligne("centrale_c")}" fill="none" stroke="#0DC88D" stroke-width="2.5"/></svg>
    <p class="petit muet" style="margin:4px 0 0">Du ${esc(new Date(h[0].jour).toLocaleDateString("fr-FR"))} au ${esc(new Date(h[h.length - 1].jour).toLocaleDateString("fr-FR"))}</p>`;
}
function blocValeur() {
  const v = etat.valeur;
  if (!v) return `<section class="af-bloc"><h2>Valeur estimée de Cleaneroo</h2><p class="af-alerte">La base de la valeur estimée n'est pas encore installée (outils/base-valeur.sql).</p></section>`;
  const h = etat.valeurHisto, hier = h.length > 1 ? h[h.length - 2] : null, ecart = hier ? v.centrale_c - hier.centrale_c : 0;
  return `<section class="af-bloc af-valeur"><div class="af-bp-entete"><h2>Valeur estimée de Cleaneroo</h2><span class="af-exemple">Repère interne, pas une évaluation officielle</span></div>
    <div class="af-valeur-grille"><div>
      <p class="af-valeur-chiffre">${eur(v.centrale_c)}${hier && ecart ? ` <span class="${ecart > 0 ? "af-vert" : "af-rouge"} petit">${eurS(ecart)} depuis la veille</span>` : ""}</p>
      <p style="margin:0">Fourchette : <b>${eur(v.basse_c)}</b> à <b>${eur(v.haute_c)}</b></p>
      <p class="petit muet">${v.methode === "revenu" ? "Calcul sur le revenu réel (plus haut que la traction)." : "Avant revenu : produit construit et traction, multipliés par l'élan des inscriptions. Dès que le revenu réel donne plus, il prend le relais (revenu annuel × 5)."} Recalculée à chaque ouverture, historique chaque matin.</p>
      ${courbeValeur(h)}</div>
      <table class="af-table af-valeur-detail"><tbody>${explicationValeur(v).map(([l, m]) => `<tr><td>${esc(l)}</td><td>${esc(m)}</td></tr>`).join("")}
        <tr><td><b>Valeur centrale</b> (basse : 60 %, haute : 150 %)</td><td><b>${eur(v.centrale_c)}</b></td></tr></tbody></table></div>
    <p class="petit muet" style="margin-bottom:0">Pour une valeur opposable (levée de fonds, entrée d'un associé), seule une évaluation par l'expert-comptable ou un investisseur compte. La société doit aussi être immatriculée et détenir le site, les applis et la marque.</p></section>`;
}

export function avancementPlan(objectif, reel) { return objectif > 0 ? Math.round(reel * 100 / objectif) : null; }
function planAmbitieux() {
  const lien = `<a href="https://claude.ai/artifact/CujWX9zQHGbtBdr8h1RSoJ" target="_blank" rel="noopener">feuille de route</a>`;
  if (!etat.planInstalle) return `<section class="af-bloc"><h2>Plan ambitieux</h2><p class="af-alerte">La base du plan ambitieux n'est pas encore installée (outils/base-plan-ambitieux.sql). Objectifs et actions sont dans la ${lien}.</p></section>`;
  const ce = cleMois(new Date()), reelDe = k => etat.planReel.find(x => x.mois === k) || { menages: 0, conciergeries: 0, cleaners_actifs: 0, revenu_c: 0 };
  const co = etat.compteurs || {}, cellule = (obj, re, f = x => x) => { const a = avancementPlan(obj, re);
    return `<td>${f(re)} <span class="muet">/ ${f(obj)}</span>${a != null ? ` <span class="${a >= 100 ? "af-vert" : a >= 70 ? "" : "af-rouge"}">${a} %</span>` : ""}</td>`; };
  const lignes = etat.plan.map(o => { const re = reelDe(o.mois), passe = o.mois <= ce, futur = o.mois > ce;
    const inscrits = o.mois === ce ? co.cleaners_verifies ?? 0 : null, pro = o.mois === ce ? co.cleaners_pro ?? 0 : null;
    return `<tr class="${o.mois === ce ? "af-encours" : ""}"><td>${esc(nomMois(o.mois))}${o.note ? `<br><span class="petit muet">${esc(o.note)}</span>` : ""}</td>
      ${futur ? `<td class="muet">${o.menages}</td><td class="muet">${o.conciergeries}</td><td class="muet">${o.cleaners_inscrits}</td><td class="muet">${o.cleaners_pro}</td><td class="muet">${eur(o.revenu_c)}</td>`
        : `${cellule(o.menages, re.menages)}${cellule(o.conciergeries, re.conciergeries)}${inscrits != null ? cellule(o.cleaners_inscrits, inscrits) : `<td class="muet">${o.cleaners_inscrits}</td>`}${pro != null ? cellule(o.cleaners_pro, pro) : `<td class="muet">${o.cleaners_pro}</td>`}${cellule(o.revenu_c, re.revenu_c, eur)}`}</tr>`; }).join("");
  const faits = etat.jalons.filter(j => j.statut === "fait").length, total = etat.jalons.filter(j => j.statut !== "abandonne").length;
  const bloquants = etat.jalons.filter(j => j.bloquant && !["fait", "abandonne"].includes(j.statut));
  const parPhase = Object.entries(PHASES).map(([k, n]) => { const js = etat.jalons.filter(j => j.phase === k); if (!js.length) return "";
    return `<details class="af-phase"${k <= ce || (k === "2027-01" && ce < k) ? " open" : ""}><summary><b>${esc(n)}</b> <span class="muet">· ${js.filter(j => j.statut === "fait").length}/${js.filter(j => j.statut !== "abandonne").length} fait</span></summary>
      ${js.map(j => `<div class="af-jalon ${j.statut}"><select data-jalon="${j.id}" aria-label="Statut">${Object.entries(STATUTS).map(([v, l]) => `<option value="${v}"${j.statut === v ? " selected" : ""}>${l}</option>`).join("")}</select>
        <span>${esc(j.action)}${j.bloquant ? ` <span class="af-badge">bloquant pour ouvrir</span>` : ""}</span><span class="muet petit">${esc(j.qui)}</span></div>`).join("")}</details>`; }).join("");
  return `<section class="af-bloc"><div class="af-bp-entete"><h2>Plan ambitieux : objectifs et réel</h2><span class="petit muet">Objectif : 400 ménages en juin 2027 · ${lien}</span></div>
    <p class="petit muet" style="margin-top:0">Le réel se met à jour tout seul : missions payées, conciergeries clientes et revenu du mois, Cleaners vérifiés et Pro aujourd'hui. Réel / objectif, en vert à 100 % et plus, en rouge sous 70 %.</p>
    <div class="bo-defile"><table class="af-table"><thead><tr><th>Mois</th><th>Ménages payés</th><th>Conciergeries</th><th>Cleaners vérifiés</th><th>Cleaners Pro</th><th>Revenu Cleaneroo</th></tr></thead><tbody>${lignes}</tbody></table></div>
    <h2 style="margin-top:16px">Actions de la feuille de route <span class="petit muet">${faits}/${total} faites</span></h2>
    ${bloquants.length ? `<p class="af-alerte">${bloquants.length} action${bloquants.length > 1 ? "s" : ""} bloquante${bloquants.length > 1 ? "s" : ""} avant d'ouvrir les réservations : ${bloquants.map(j => esc(j.action)).join(" · ")}</p>` : ""}
    ${parPhase}<span class="petit" id="af-etat-j" role="status"></span></section>`;
}

function formulaire() {
  const opts = sens => Object.entries(CATEGORIES[sens]).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("");
  return `<details class="af-ajout"><summary>Saisir une dépense, une recette ou un apport</summary>
    <form id="af-form" class="af-form">
      <label>Type<select name="sens"><option value="sortie">Dépense</option><option value="entree">Recette</option><option value="apport">Apport</option></select></label>
      <label>Catégorie<select name="categorie">${opts("sortie")}</select></label>
      <label>Date<input type="date" name="le" value="${new Date().toISOString().slice(0, 10)}" required></label>
      <label>Libellé<input name="libelle" maxlength="200" required placeholder="Exemple : nom de domaine cleaneroo.fr"></label>
      <label>Montant TTC (€)<input name="montant" inputmode="decimal" required placeholder="12,00"></label>
      <label>Dont TVA (€, facultatif)<input name="tva" inputmode="decimal"></label>
      <label class="af-case"><input type="checkbox" name="mensuel"> Revient chaque mois</label>
      <label class="af-large">Note (facultatif)<input name="note" maxlength="1000"></label>
      <p class="af-large"><button class="bouton plein" type="submit">Enregistrer</button> <span class="petit" id="af-etat-f" role="status"></span></p>
    </form></details>`;
}
function tableMouvements() {
  const lignes = [...etat.mvts.map(x => ({ ...x, auto: false })), ...etat.missions.map(x => ({ le: x.le, sens: "entree", categorie: "commissions", libelle: `Mission ${x.reference}${x.estime ? " (estimé)" : ""}`, montant_c: x.revenu, auto: true }))]
    .sort((a, b) => String(b.le).localeCompare(String(a.le))).slice(0, 150);
  if (!lignes.length) return `<p class="muet">Aucun mouvement pour l'instant. Saisissez vos premières dépenses (nom de domaine, assurance…) : elles alimentent la trésorerie et les charges du business plan.</p>`;
  return `<div class="bo-defile"><table class="af-table"><thead><tr><th>Date</th><th>Libellé</th><th>Catégorie</th><th class="af-d">Montant</th><th></th></tr></thead><tbody>
    ${lignes.map(x => `<tr><td>${esc(new Date(x.le).toLocaleDateString("fr-FR"))}</td><td>${esc(x.libelle)}${x.mensuel ? ` <span class="af-tag">mensuel</span>` : ""}${x.auto ? ` <span class="af-tag">auto</span>` : ""}</td>
      <td>${esc(CATEGORIES[x.sens]?.[x.categorie] || x.categorie)}</td><td class="af-d ${x.sens === "sortie" ? "af-rouge" : "af-vert"}">${x.sens === "sortie" ? "−" : "+"}${eur(x.montant_c)}</td>
      <td>${x.auto ? "" : `<button class="af-puce" data-suppr="${x.id}">Retirer</button>`}</td></tr>`).join("")}
  </tbody></table></div>`;
}

function brancher() {
  const v = etat.vue;
  const majAxe = async (id, champs) => {
    const { error } = await supabase.from("affaires_strategie").update({ ...champs, maj_le: new Date().toISOString() }).eq("id", id);
    const info = v.querySelector("#af-etat-strat"); if (info) info.textContent = error ? "Pas enregistré. Réessayez dans un instant." : "Enregistré.";
    if (!error) { const x = (etat.strategie || []).find(a => a.id === id); if (x) Object.assign(x, champs); }
    return !error; };
  v.querySelectorAll("[data-axe]").forEach(sel => sel.onchange = async () => { if (await majAxe(sel.dataset.axe, { statut: sel.value })) sel.closest(".af-axe").className = `af-axe ${sel.value}`; });
  v.querySelectorAll("[data-action-axe]").forEach(t => t.onchange = () => majAxe(t.dataset.actionAxe, { prochaine_action: t.value.trim() || null }));
  v.querySelectorAll("[data-jalon]").forEach(sel => sel.onchange = async () => {
    const { error } = await supabase.from("affaires_jalons").update({ statut: sel.value, maj_le: new Date().toISOString() }).eq("id", sel.dataset.jalon);
    const info = v.querySelector("#af-etat-j");
    if (error) { if (info) info.textContent = "Pas enregistré. Réessayez dans un instant."; return; }
    const j = etat.jalons.find(x => x.id === sel.dataset.jalon); if (j) j.statut = sel.value;
    dessiner();
  });
  v.querySelectorAll("[data-h]").forEach(i => i.oninput = () => {
    etat.h = { ...etat.h, [i.dataset.h]: Number(i.value), exemple: false };
    v.querySelector(`#af-v-${i.dataset.h}`).textContent = `${Number(i.value).toLocaleString("fr-FR")}${i.dataset.u}`;
    majProjection();
  });
  v.querySelector("#af-depart").onchange = e => { etat.h = { ...etat.h, depart: e.target.value }; majProjection(); };
  v.querySelectorAll("[data-etsi]").forEach(b => b.onclick = () => {
    const [k, f] = b.dataset.etsi.split(":"); etat.h = { ...etat.h, [k]: Math.round(etat.h[k] * Number(f) * 10) / 10, exemple: false }; dessiner(); });
  v.querySelector("#af-defaut").onclick = () => { etat.h = { ...hypothesesParDefaut(), ...(etat.hEnBase || {}) }; if (!etat.hEnBase) etat.h = hypothesesParDefaut(); dessiner(); };
  v.querySelector("#af-enregistrer").onclick = async e => {
    e.target.disabled = true; const info = v.querySelector("#af-etat-h");
    const valeurs = { ...etat.h, exemple: false };
    const { error } = await supabase.from("affaires_hypotheses").upsert({ id: 1, valeurs, maj_le: new Date().toISOString() });
    info.textContent = error ? "Pas enregistré. Réessayez dans un instant." : "Hypothèses enregistrées : Vincent voit les mêmes.";
    if (!error) etat.hEnBase = valeurs;
    e.target.disabled = false;
  };
  const f = v.querySelector("#af-form");
  if (f) {
    f.sens.onchange = () => { f.categorie.innerHTML = Object.entries(CATEGORIES[f.sens.value]).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join(""); };
    f.onsubmit = async e => {
      e.preventDefault(); const info = f.querySelector("#af-etat-f");
      const c = t => { const n = Number(String(t || "").replace(/\s/g, "").replace(",", ".")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null; };
      const montant = c(f.montant.value); if (!montant) { info.textContent = "Indiquez un montant supérieur à 0."; return; }
      const { error } = await supabase.from("affaires_mouvements").insert({ sens: f.sens.value, categorie: f.categorie.value, le: f.le.value, libelle: f.libelle.value.trim(),
        montant_c: montant, tva_c: c(f.tva.value), mensuel: f.mensuel.checked, note: f.note.value.trim() || null });
      if (error) { info.textContent = "Pas enregistré. Réessayez dans un instant."; return; }
      ecranAffaires(etat.vue, etat.titre, etat.rebrancher);
    };
  }
  v.querySelectorAll("[data-suppr]").forEach(b => b.onclick = async () => {
    b.disabled = true; await supabase.from("affaires_mouvements").delete().eq("id", b.dataset.suppr); ecranAffaires(etat.vue, etat.titre, etat.rebrancher); });
  v.querySelector("#af-export").onclick = exporter;
  v.querySelector("#af-dossier").onclick = async e => { e.target.disabled = true; try { await dossierInvestisseur(); } finally { e.target.disabled = false; } };
}
function majProjection() {
  const h = etat.h, scen = { prudent: projeter(h, 0.6), central: projeter(h, 1), ambitieux: projeter(h, 1.5) };
  const bloc = etat.vue.querySelector(".af-graphe-bloc");
  bloc.innerHTML = `${graphe(scen, reel())}<div class="af-synthese" id="af-synthese">${blocSynthese(scen)}</div>`;
}

/** Fichier CSV (séparateur « ; », virgule décimale) : mouvements saisis et missions payées. Rien n'est envoyé. */
function exporter() {
  const n = c => (c / 100).toFixed(2).replace(".", ",");
  const lignes = [["Date", "Type", "Catégorie", "Libellé", "Montant TTC", "Dont TVA", "Mensuel", "Note", "Origine"],
    ...etat.mvts.map(x => [x.le, x.sens, CATEGORIES[x.sens]?.[x.categorie] || x.categorie, x.libelle, n(x.montant_c), x.tva_c != null ? n(x.tva_c) : "", x.mensuel ? "oui" : "", x.note || "", "saisie"]),
    ...etat.missions.map(x => [String(x.le).slice(0, 10), "entree", CATEGORIES.entree.commissions, `Mission ${x.reference}`, n(x.revenu), "", "", x.estime ? "montant estimé (versement pas encore fait)" : "", "automatique"])];
  const csv = "\ufeff" + lignes.map(l => l.map(c => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\r\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `cleaneroo-mouvements-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ------------------------------------------------------------------ dossier investisseur (PDF, rien n'est envoyé) */
// Uniquement des faits tirés du site et de la base, et les hypothèses du business plan présentées comme telles.
const PDFLIB = new URL("../vendor/pdf-lib-1.17.1.js", import.meta.url).href;
const propre = t => String(t ?? "").replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[\u2010\u2011\u2212]/g, "-")
  .replace(/[^\x20-\x7E\u00A0-\u00FF\u0152\u0153\u2013\u2014\u2018\u2019\u201C\u201D\u2026\u20AC\u2022\n]/g, "");
async function dossierInvestisseur() {
  const { PDFDocument, StandardFonts, rgb, degrees } = await import(PDFLIB);
  const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), fb = await pdf.embedFont(StandardFonts.HelveticaBold);
  const L = 595, H = 842, M = 54, larg = L - 2 * M, TURQ = rgb(0.06, 0.64, 0.59), NOIR = rgb(0.08, 0.1, 0.12), GRIS = rgb(0.4, 0.45, 0.47);
  let page, y;
  const nouvelle = () => { page = pdf.addPage([L, H]); y = H - M; };
  const place = h => { if (y - h < M + 24) nouvelle(); };
  const texte = (t, police = f, taille = 10.5, coul = NOIR, avant = 0) => {
    y -= avant;
    for (const para of propre(t).split("\n")) { let l = "";
      for (const mot of para.split(" ")) { const e = l ? `${l} ${mot}` : mot;
        if (police.widthOfTextAtSize(e, taille) > larg && l) { place(taille * 1.5); page.drawText(l, { x: M, y: y - taille, size: taille, font: police, color: coul }); y -= taille * 1.5; l = mot; } else l = e; }
      place(taille * 1.5); page.drawText(l, { x: M, y: y - taille, size: taille, font: police, color: coul }); y -= taille * 1.5; }
  };
  const titre = t => { place(40); y -= 14; page.drawRectangle({ x: M, y: y - 20, width: 4, height: 18, color: TURQ }); page.drawText(propre(t), { x: M + 12, y: y - 16, size: 15, font: fb, color: NOIR }); y -= 30; };
  const tableau = (entetes, lignes, cols) => {
    const ligne = (cells, police, fond) => { place(18); if (fond) page.drawRectangle({ x: M, y: y - 15, width: larg, height: 17, color: fond });
      let x = M + 4; cells.forEach((c, i) => { page.drawText(propre(c), { x, y: y - 11, size: 9, font: police, color: NOIR }); x += cols[i]; }); y -= 17; };
    ligne(entetes, fb, rgb(0.9, 0.96, 0.95)); lignes.forEach((l, i) => ligne(l, f, i % 2 ? rgb(0.97, 0.98, 0.98) : null));
  };
  const h = etat.h, scen = { prudent: projeter(h, 0.6), central: projeter(h, 1), ambitieux: projeter(h, 1.5) }, r = reel();
  const exemple = h.exemple && !etat.hEnBase, date = new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

  nouvelle();
  page.drawRectangle({ x: 0, y: H - 300, width: L, height: 300, color: rgb(0.02, 0.09, 0.1) });
  page.drawText("Cleaneroo", { x: M, y: H - 140, size: 40, font: fb, color: rgb(1, 1, 1) });
  page.drawText(propre("Les interventions de ménage digitalisées"), { x: M, y: H - 175, size: 15, font: f, color: rgb(0.49, 0.89, 0.76) });
  page.drawText(propre(`Dossier investisseur · ${date}`), { x: M, y: H - 250, size: 11, font: f, color: rgb(0.8, 0.86, 0.86) });
  y = H - 340;
  texte("Document confidentiel, préparé à partir des données de la plateforme au jour indiqué. Les projections sont des hypothèses, pas des engagements.", f, 10, GRIS);
  titre("Le projet");
  texte("Cleaneroo est une plateforme de mise en relation entre clients (particuliers, professionnels, conciergeries, hôtels et campings) et Cleaners indépendants vérifiés, pour des interventions de ménage réservées, suivies et payées en ligne : prix affiché à l'avance, preuves photo avant et après, paiement sécurisé, compte rendu.");
  texte("Cleaneroo n'est pas l'employeur des Cleaners : chaque Cleaner est un professionnel immatriculé, vérifié avant activation (identité, SIRET, URSSAF, assurance, contrat).", f, 10.5, NOIR, 4);
  titre("Modèle économique");
  texte(`Sur chaque mission : commission prélevée sur la part du Cleaner (${(REGLES.COMMISSION_GRATUIT_PB || 0) / 100} % en formule Gratuite, ${(REGLES.COMMISSION_PRO_PB || 0) / 100} % en formule Pro) et frais de service payés par le client (${REGLES.FRAIS_SERVICE_PARTICULIER_PCT ?? "?"} % pour un particulier, ${REGLES.FRAIS_SERVICE_PRO_PCT ?? "?"} % pour un professionnel). Abonnement Pro des Cleaners : ${(REGLES.ABONNEMENT_CLEANEUR_C || 0) / 100} € par mois.`);
  texte("Paiements encaissés par Stripe, prestataire de paiement agréé ; le Cleaner est payé après validation de la mission.", f, 10.5, NOIR, 4);
  titre("Où en est Cleaneroo");
  texte(`Comptes Cleaner créés : ${etat.cleaners} (dont ${etat.cleanersValides} dossiers validés ; chiffres bruts, y compris les comptes d'essai de l'équipe).`);
  texte(`Pré-inscriptions : ${etat.inscrits}. Missions payées à ce jour : ${etat.missions.length}. Les réservations ouvrent très bientôt.`, f, 10.5, NOIR, 4);
  texte(`Trésorerie suivie dans le centre des affaires : ${eur(r.tresorerie)}.`, f, 10.5, NOIR, 4);
  titre("Business plan sur 12 mois");
  texte(exemple ? "Attention : hypothèses d'exemple, volumes non encore fixés par les fondateurs." : "Hypothèses retenues par les fondateurs :", fb, 10, exemple ? rgb(0.75, 0.35, 0.1) : NOIR);
  texte(`Lancement ${nomMois(h.depart)} · ${h.missions} missions le premier mois · croissance ${h.croissance} % par mois · panier moyen ${h.panier} € · commission ${h.commission} % · frais de service ${h.frais} % · ${h.pros} Cleaners Pro · charges fixes ${h.charges} € par mois · apport ${h.apport} €.`, f, 10, NOIR, 2);
  y -= 6;
  tableau(["Scénario", "Valeur des ménages", "Revenu Cleaneroo", "Résultat", "Point mort", "Creux de trésorerie"],
    [["Prudent (60 %)", synthese(scen.prudent)], ["Central", synthese(scen.central)], ["Ambitieux (150 %)", synthese(scen.ambitieux)]].map(([n, x]) =>
      [n, eur(x.ca), eur(x.revenu), eurS(x.resultat), x.pointMort ? nomMois(x.pointMort) : "non atteint", x.creux < 0 ? eur(x.creux) : "aucun"]), [88, 100, 88, 64, 62, 84]);
  y -= 8;
  tableau(["Mois", "Missions", "Valeur", "Revenu", "Charges", "Trésorerie"], scen.central.map(x => [nomMois(x.k), String(x.missions), eur(x.ca), eur(x.revenu), eur(x.charges), eur(x.tresorerie)]), [80, 70, 90, 90, 80, 90]);
  titre("Pourquoi peu de risque");
  texte("Aucune avance de trésorerie sur les missions : le client paie à la réservation, le Cleaner est payé après validation. Pas de salariés de ménage à porter : des professionnels indépendants. Charges fixes très faibles (hébergement et outils en grande partie gratuits).");
  pdf.getPages().forEach((p, i) => { p.drawText(propre(`Cleaneroo · confidentiel · page ${i + 1} sur ${pdf.getPageCount()}`), { x: M, y: 24, size: 8, font: f, color: GRIS });
    if (i) p.drawText("CONFIDENTIEL", { x: 150, y: 380, size: 60, font: fb, color: rgb(0.06, 0.64, 0.59), opacity: 0.05, rotate: degrees(35) }); });
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([await pdf.save()], { type: "application/pdf" }));
  a.download = `cleaneroo-dossier-investisseur-${new Date().toISOString().slice(0, 10)}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 8000);
}

function styles() {
  if (document.getElementById("af-styles")) return;
  const s = document.createElement("style"); s.id = "af-styles";
  s.textContent = `
.af-axes{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:12px}
.af-axe{padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}
.af-axe.acquis{border-color:rgba(13,200,141,.6)}.af-axe.en_cours{border-color:rgba(245,196,81,.5)}
.af-axe-tete{display:flex;justify-content:space-between;gap:8px;align-items:center}
.af-axe textarea{width:100%;margin-top:4px;box-sizing:border-box}

.af-valeur-grille{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:18px;align-items:start}
@media (max-width:760px){.af-valeur-grille{grid-template-columns:minmax(0,1fr)}}
.af-valeur-chiffre{font-size:34px;font-weight:800;margin:4px 0 6px}
.af-courbe-valeur{width:100%;height:auto;margin-top:8px}
.af-valeur-detail td:last-child{text-align:right;white-space:nowrap}

  .af-salle{--af-vert:#3DDC97;--af-rouge:#FF6B5A;--af-ambre:#F2C27B;font-variant-numeric:tabular-nums}
  .af-tete{display:flex;flex-wrap:wrap;gap:14px;align-items:center;font-size:13px;color:#9FB9BA;margin:4px 0 10px}
  .af-seance{display:inline-flex;align-items:center;gap:7px;color:var(--af-vert);font-weight:700;letter-spacing:.02em}.af-seance i{width:8px;height:8px;border-radius:50%;background:var(--af-vert);box-shadow:0 0 0 0 rgba(61,220,151,.6);animation:af-pouls 1.8s infinite}
  @keyframes af-pouls{70%{box-shadow:0 0 0 8px rgba(61,220,151,0)}100%{box-shadow:0 0 0 0 rgba(61,220,151,0)}}
  .af-horloge{font-family:ui-monospace,Menlo,Consolas,monospace;color:#E3F1F0}
  .af-ticker{overflow:hidden;border-top:1px solid rgba(242,194,123,.35);border-bottom:1px solid rgba(242,194,123,.35);background:#020B0D;margin:0 0 16px;mask-image:linear-gradient(90deg,transparent,#000 4%,#000 96%,transparent)}
  .af-ticker-piste{display:flex;width:max-content;animation:af-defile 38s linear infinite}.af-ticker:hover .af-ticker-piste{animation-play-state:paused}
  @keyframes af-defile{to{transform:translateX(-50%)}}
  .af-sym{padding:9px 22px;white-space:nowrap;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;color:#E3F1F0;border-right:1px solid rgba(255,255,255,.06)}.af-sym b{color:var(--af-ambre);font-weight:700}
  .af-haut{color:var(--af-vert);font-style:normal}.af-bas{color:var(--af-rouge);font-style:normal}
  @media (prefers-reduced-motion:reduce){.af-ticker-piste{animation:none;flex-wrap:wrap;width:auto}.af-seance i{animation:none}}
  .af-alerte{border:1px solid rgba(242,194,123,.4);background:rgba(242,194,123,.08);border-radius:12px;padding:10px 14px}
  .af-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin-bottom:16px}
  .af-kpi{padding:14px 16px;border-radius:14px;background:#04161A;border:1px solid rgba(255,255,255,.08);display:grid;gap:4px}
  .af-kpi span{font-size:12px;color:#9FB9BA}.af-kpi b{font-size:30px;line-height:1.1;font-family:ui-monospace,Menlo,Consolas,monospace}.af-kpi small{color:#7E9A9B;font-size:12px}
  .af-vert{color:var(--af-vert)}.af-rouge{color:var(--af-rouge)}
  .af-bloc{padding:16px 18px;border-radius:16px;background:#031114;border:1px solid rgba(255,255,255,.08);margin:0 0 16px}.af-bloc h2{margin:0 0 10px;font-size:19px}
  .af-bp-entete{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px}
  .af-exemple{font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;background:rgba(242,194,123,.15);color:var(--af-ambre)}.af-exemple.af-vos{background:rgba(61,220,151,.14);color:var(--af-vert)}
  .af-bp-grille{display:grid;grid-template-columns:minmax(260px,340px) 1fr;gap:22px}
  .af-c{display:grid;gap:4px;margin:0 0 10px;font-size:13px}.af-c span{display:flex;justify-content:space-between;color:#C9DDDC}.af-c output{color:var(--af-ambre);font-family:ui-monospace,Menlo,Consolas,monospace}
  .af-c input[type=range]{width:100%;accent-color:#2EC4B6}.af-c select{padding:7px 10px;border-radius:10px;background:#020B0D;color:#E3F1F0;border:1px solid rgba(255,255,255,.15);font:inherit}
  .af-puce{border:1px solid rgba(255,255,255,.18);background:#020B0D;color:#E3F1F0;font:inherit;font-size:13px;font-weight:600;padding:6px 12px;border-radius:999px;cursor:pointer}
  .af-puce:hover{border-color:#2EC4B6}.af-puce:focus-visible{outline:2px solid #2EC4B6;outline-offset:2px}.af-puce:disabled{opacity:.5;cursor:default}
  .af-puce.af-plein{background:#2EC4B6;border-color:#2EC4B6;color:#021014}
  .af-pilote ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}.af-pilote li{display:flex;gap:12px;align-items:flex-start;padding:10px 12px;border-radius:12px;background:#020B0D;border:1px solid rgba(255,255,255,.07)}
  .af-niv{flex:none;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;min-width:92px;text-align:center}
  .af-n3 .af-niv{background:rgba(255,107,90,.2);color:#FF9A8C}.af-n3{border-color:rgba(255,107,90,.4)!important}.af-n2 .af-niv{background:rgba(242,194,123,.18);color:#F2C27B}
  .af-n1 .af-niv{background:rgba(255,255,255,.08);color:#C9DDDC}.af-n0 .af-niv{background:rgba(61,220,151,.16);color:#3DDC97}
  .af-etsi{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .af-graphe{width:100%;height:auto;display:block}.af-graphe text{font-size:10px;fill:#7E9A9B}.af-grille{stroke:rgba(255,255,255,.06)}.af-zero{stroke:rgba(255,255,255,.3);stroke-dasharray:3 4}
  .af-zone{fill:rgba(46,196,182,.08)}.af-l{fill:none;stroke-width:2}.af-lc{stroke:var(--af-vert);stroke-width:2.6}.af-lp{stroke:var(--af-rouge);stroke-dasharray:5 4}.af-la{stroke:var(--af-ambre);stroke-dasharray:5 4}
  .af-pm{stroke:var(--af-vert);stroke-dasharray:2 3}.af-graphe .af-pm-t{fill:var(--af-vert);font-weight:700}.af-reel{fill:#fff;stroke:#2EC4B6;stroke-width:2}
  .af-legende{display:flex;flex-wrap:wrap;gap:12px;font-size:12px;color:#9FB9BA;margin:6px 0 12px}.af-legende i{display:inline-block;width:18px;height:0;border-top:2px solid;margin-right:6px;vertical-align:middle}
  .af-legende i.af-lc{border-color:var(--af-vert)}.af-legende i.af-lp{border-color:var(--af-rouge);border-top-style:dashed}.af-legende i.af-la{border-color:var(--af-ambre);border-top-style:dashed}.af-legende i.af-pt{width:8px;height:8px;border:2px solid #2EC4B6;border-radius:50%;background:#fff}
  .af-trois{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
  .af-scen{padding:12px;border-radius:12px;background:#020B0D;border:1px solid rgba(255,255,255,.07);display:grid;gap:3px}.af-scen.af-central{border-color:rgba(61,220,151,.45)}
  .af-scen span{font-size:12px;color:#9FB9BA;font-weight:700}.af-scen b{font-size:22px;font-family:ui-monospace,Menlo,Consolas,monospace}.af-scen small{font-size:12px;color:#9FB9BA}
  .af-encours td{background:rgba(20,199,154,.07)}.af-phase{margin:6px 0;padding:8px 10px;border-radius:12px;background:rgba(255,255,255,.03)}.af-phase summary{cursor:pointer}
  .af-jalon{display:grid;grid-template-columns:auto 1fr auto;gap:10px;align-items:center;padding:6px 0;border-top:1px solid rgba(255,255,255,.06);font-size:13px}.af-jalon.fait span:first-of-type{opacity:.6}
  .af-jalon select{background:#06191c;color:inherit;border:1px solid rgba(255,255,255,.15);border-radius:8px;padding:3px 6px}.af-badge{font-size:11px;padding:1px 6px;border-radius:6px;background:rgba(229,72,77,.18);color:#ff9a9d}
  .af-table{width:100%;border-collapse:collapse;font-size:13px}.af-table th{text-align:left;color:#9FB9BA;font-weight:600;padding:7px 8px;font-size:12px}
  .af-table td{padding:8px;border-top:1px solid rgba(255,255,255,.06)}.af-d{text-align:right;font-family:ui-monospace,Menlo,Consolas,monospace}
  .af-tag{font-size:11px;padding:1px 7px;border-radius:999px;background:rgba(255,255,255,.08);color:#9FB9BA}
  .af-ajout{margin:0 0 12px}.af-ajout summary{cursor:pointer;font-weight:700}
  .af-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-top:10px}.af-form label{display:grid;gap:4px;font-size:13px}.af-large{grid-column:1/-1}.af-case{display:flex!important;align-items:center;gap:8px}
  @media (max-width:820px){.af-bp-grille{grid-template-columns:1fr}.af-trois{grid-template-columns:1fr}.af-kpi b{font-size:24px}}`;
  document.head.appendChild(s);
}
