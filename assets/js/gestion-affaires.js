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

const etat = { vue: null, titre: "", rebrancher: () => {}, mvts: [], missions: [], h: null, hEnBase: null, installe: true, inscrits: 0, cleaners: 0, minuterie: null };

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
    lire(supabase.from("profils").select("id", { count: "exact", head: true }).eq("role", "cleaneur"))]);
  const enBase = h.data?.valeurs && Object.keys(h.data.valeurs).length ? h.data.valeurs : null;
  Object.assign(etat, { installe: !m.error, mvts: m.data || [], hEnBase: enBase, h: { ...hypothesesParDefaut(), ...(enBase || {}) }, inscrits: i.count || 0, cleaners: c.count || 0,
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
        <span><button class="af-puce" id="af-export">Exporter pour l'expert-comptable</button></span></div>
        ${etat.installe ? formulaire() : ""}
        ${tableMouvements()}</section>
    </div>`;
  brancher();
  const hor = vue.querySelector("#af-horloge"), tic = () => { if (!hor.isConnected) return clearInterval(etat.minuterie);
    hor.textContent = new Date().toLocaleString("fr-FR", { timeZone: "Europe/Paris", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" }); };
  tic(); etat.minuterie = setInterval(tic, 1000);
  etat.rebrancher();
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

function styles() {
  if (document.getElementById("af-styles")) return;
  const s = document.createElement("style"); s.id = "af-styles";
  s.textContent = `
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
  .af-etsi{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .af-graphe{width:100%;height:auto;display:block}.af-graphe text{font-size:10px;fill:#7E9A9B}.af-grille{stroke:rgba(255,255,255,.06)}.af-zero{stroke:rgba(255,255,255,.3);stroke-dasharray:3 4}
  .af-zone{fill:rgba(46,196,182,.08)}.af-l{fill:none;stroke-width:2}.af-lc{stroke:var(--af-vert);stroke-width:2.6}.af-lp{stroke:var(--af-rouge);stroke-dasharray:5 4}.af-la{stroke:var(--af-ambre);stroke-dasharray:5 4}
  .af-pm{stroke:var(--af-vert);stroke-dasharray:2 3}.af-graphe .af-pm-t{fill:var(--af-vert);font-weight:700}.af-reel{fill:#fff;stroke:#2EC4B6;stroke-width:2}
  .af-legende{display:flex;flex-wrap:wrap;gap:12px;font-size:12px;color:#9FB9BA;margin:6px 0 12px}.af-legende i{display:inline-block;width:18px;height:0;border-top:2px solid;margin-right:6px;vertical-align:middle}
  .af-legende i.af-lc{border-color:var(--af-vert)}.af-legende i.af-lp{border-color:var(--af-rouge);border-top-style:dashed}.af-legende i.af-la{border-color:var(--af-ambre);border-top-style:dashed}.af-legende i.af-pt{width:8px;height:8px;border:2px solid #2EC4B6;border-radius:50%;background:#fff}
  .af-trois{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
  .af-scen{padding:12px;border-radius:12px;background:#020B0D;border:1px solid rgba(255,255,255,.07);display:grid;gap:3px}.af-scen.af-central{border-color:rgba(61,220,151,.45)}
  .af-scen span{font-size:12px;color:#9FB9BA;font-weight:700}.af-scen b{font-size:22px;font-family:ui-monospace,Menlo,Consolas,monospace}.af-scen small{font-size:12px;color:#9FB9BA}
  .af-table{width:100%;border-collapse:collapse;font-size:13px}.af-table th{text-align:left;color:#9FB9BA;font-weight:600;padding:7px 8px;font-size:12px}
  .af-table td{padding:8px;border-top:1px solid rgba(255,255,255,.06)}.af-d{text-align:right;font-family:ui-monospace,Menlo,Consolas,monospace}
  .af-tag{font-size:11px;padding:1px 7px;border-radius:999px;background:rgba(255,255,255,.08);color:#9FB9BA}
  .af-ajout{margin:0 0 12px}.af-ajout summary{cursor:pointer;font-weight:700}
  .af-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-top:10px}.af-form label{display:grid;gap:4px;font-size:13px}.af-large{grid-column:1/-1}.af-case{display:flex!important;align-items:center;gap:8px}
  @media (max-width:820px){.af-bp-grille{grid-template-columns:1fr}.af-trois{grid-template-columns:1fr}.af-kpi b{font-size:24px}}`;
  document.head.appendChild(s);
}
