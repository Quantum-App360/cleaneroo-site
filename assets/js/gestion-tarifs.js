// Écran « Tarifs » de l'espace de gestion (lot 3 de la refonte du 20 novembre 2026) : modifier les prix sans toucher au code.
// Chaque publication crée une nouvelle version (table tarifs) ; les demandes déjà enregistrées gardent leur prix.
// Avant de publier : aperçu des prix sur des cas types et test de cohérence (Standard ≤ Confort ≤ Premium, plancher horaire).
import { supabase } from "./donnees.js";
import { REGLES, euros } from "./regles.js";
import { RUBRIQUES, ELEMENTS_TEXTILES, formulesPour, packsPour, TYPES_LIEU } from "./catalogue.js";
import { calculer, entreeEstimation } from "./estimation.js";
import { appliquerTarifs, valeursDuCode, versionTarifs, chargerTarifs } from "./tarifs.js";
import { confirmer, annoncer } from "./gestion-dialogue.js";   // fenêtres maison du back-office (07/12/2026)

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur = c => (Math.round(c) / 100).toFixed(2).replace(/\.00$/, "");
const NOMS_LOC = { standard: "Standard", confort: "Confort", premium: "Premium" };
const MINIMUMS = [["MINIMUM_MENAGE_LOCATION_C", "Location : prix minimum d'un ménage"], ["MINIMUM_COMMANDE_VEHICULE_C", "Véhicules : minimum de commande"],
  ["MINIMUM_COMMANDE_TEXTILES_C", "Canapés et textiles : minimum de commande"], ["MINIMUM_COMMANDE_HEBERGEMENT_C", "Hôtels et campings : minimum"],
  ["MINIMUM_COMMANDE_BATEAU_C", "Bateaux : minimum"], ["MINIMUM_COMMANDE_LOISIRS_C", "Vans, camping-cars : minimum"], ["MINIMUM_COMMANDE_EXTERIEURS_C", "Extérieurs et piscine : minimum"]];
const LINGE = [["DRAPS_SUR_PLACE_PAR_LIT_C", "Draps lavés sur place, par lit"], ["LAVERIE_TRAJET_C", "Trajet laverie, par passage"], ["LINGE_SUR_PLACE_FORFAIT_C", "Serviettes et torchons sur place (forfait)"],
  ["LINGE_LAVERIE_PAR_SDB_C", "Serviettes en laverie, par salle de bain"], ["TORCHONS_LAVERIE_C", "Torchons en laverie"], ["OPTION_TAUX_HORAIRE_C", "Étapes en plus : prix de l'heure"], ["OPTION_MIN_C", "Étapes en plus : minimum"]];
const POURCENTS = [["FRAIS_SERVICE_PARTICULIER_PCT", "Frais de service particulier (%)"], ["FRAIS_SERVICE_PRO_PCT", "Frais de service pro sans abonnement (%)"],
  ["MAJORATION_DIMANCHE_PCT", "Majoration dimanche (%)"], ["CRENEAU_MALIN_PCT", "Remise créneau malin (%)"], ["ZONE_PRESTIGE_PCT", "Zone Prestige (%)"], ["ZONE_ECONOMIQUE_PCT", "Zone Économique (%)"], ["ZONE_SAINT_BARTH_PCT", "Saint-Barthélemy (%)"],
  ["FORMULE_CONFORT_PLUS_PCT", "Confort : au plus Standard + (%)"], ["FORMULE_PREMIUM_PLUS_PCT", "Premium : au plus Standard + (%)"],
  ["COMMISSION_GRATUIT_PB", "Commission Cleaneur formule Gratuit (centièmes de %, 2000 = 20 %)"], ["COMMISSION_PRO_PB", "Commission Cleaneur formule Pro (centièmes de %)"]];

/** Cas types de l'aperçu (même parcours que le site). */
const BR = { surface: 62, chambres: 2, sdb: 1, niveaux: 1, fenetres: 8, typeLieuId: "", salissure: "NORMAL", taches: [], tachesPerso: [], consommablesChoisis: [], engagementMois: 0, flexible: false, panier: [], codePostal: "83600" };
const CAS = [
  ["Location studio · Standard", { rubriqueId: "rental", formuleId: "standard", surface: 25, chambres: 0 }],
  ["Location T3 · Standard", { rubriqueId: "rental", formuleId: "standard" }], ["Location T3 · Confort", { rubriqueId: "rental", formuleId: "confort" }],
  ["Location T3 · Premium", { rubriqueId: "rental", formuleId: "premium" }],
  ["Ménage T3 62 m² · Standard", { rubriqueId: "home", formuleId: "ponctuel" }],
  ["Ménage T3 62 m² · Confort", { rubriqueId: "home", formuleId: "ponctuel", pack: "confort" }], ["Ménage T3 62 m² · Premium", { rubriqueId: "home", formuleId: "ponctuel", pack: "prestige" }],
  ["Déménagement T3 · départ", { rubriqueId: "moving", formuleId: "depart" }], ["Vitres · 8 fenêtres", { rubriqueId: "windows", formuleId: "ponctuel", typeLieuId: "fenetres_logement" }],
  ["Bureaux 100 m²", { rubriqueId: "office", formuleId: "regulier", typeLieuId: "bureaux", surface: 100 }],
  ["Canapé droit", { rubriqueId: "textiles", formuleId: "canape", panier: [{ elementId: "canape_droit", tailleId: "t15", quantite: 1 }] }],
];
const prixCas = ([, o]) => {
  const r = RUBRIQUES.find(x => x.id === o.rubriqueId), taches = o.pack ? (packsPour(r, o.typeLieuId || "").find(p => p.id === o.pack)?.tacheIds || []) : [];
  return calculer(entreeEstimation({ ...BR, ...o, taches }, true, null)).totalC;
};
/** Test de cohérence : ordre des formules et plancher horaire, pour chaque prestation, type de lieu et surface. */
function coherence() {
  const pb = [];
  for (const r of RUBRIQUES.filter(x => x.packs.length)) {
    const plancher = (REGLES.PLANCHER_HORAIRE_C || {})[r.id] || 0;
    for (const lieu of (TYPES_LIEU[r.id] || [{ id: "" }])) for (const f of formulesPour(r)) for (const surface of [20, 62, 150]) {
      const packs = packsPour(r, lieu.id), c = packs.find(p => p.id === "confort"), pr = packs.find(p => p.id === "prestige");
      if (!c || !pr) continue;
      const o = { ...BR, rubriqueId: r.id, formuleId: f.id, typeLieuId: lieu.id, surface };
      const x = [[], c.tacheIds, pr.tacheIds].map(t => calculer(entreeEstimation({ ...o, taches: t }, true, null)));
      if (!(x[0].totalC <= x[1].totalC && x[1].totalC <= x[2].totalC)) pb.push(`${r.nom} (${lieu.nom || "—"}, ${surface} m²) : Confort ou Premium moins cher que le niveau inférieur`);
      x.slice(1).forEach(y => { if (plancher && !y.devisObligatoire && y.totalC < Math.round(plancher * Math.max(0, y.dureeMin - 15) * y.nombreCleaneurs / 60 * 0.98)) pb.push(`${r.nom} (${lieu.nom || "—"}, ${surface} m²) : sous le plancher horaire`); });
    }
  }
  const loc = ["standard", "confort", "premium"].map(f => calculer(entreeEstimation({ ...BR, rubriqueId: "rental", formuleId: f }, true, null)).totalC);
  if (!(loc[0] <= loc[1] && loc[1] <= loc[2])) pb.push("Location : Standard ≤ Confort ≤ Premium non respecté");
  return [...new Set(pb)];
}

/** Valeurs en vigueur (code + dernière version publiée), au format de la table. */
function enVigueur() {
  const v = valeursDuCode();
  return { regles: Object.fromEntries(Object.keys(v.regles).map(k => [k, JSON.parse(JSON.stringify(REGLES[k]))])),
    taux: Object.fromEntries(RUBRIQUES.map(r => [r.id, r.tauxHoraireC])),
    taches: Object.fromEntries(RUBRIQUES.flatMap(r => r.taches.map(t => [`${r.id}/${t.id}`, { prixC: t.prixC, minutes: t.minutes }]))),
    elements: Object.fromEntries(ELEMENTS_TEXTILES.map(e => [e.id, e.prixC])) };
}
let derniere = null;

export async function ecranTarifs(vue, titre) {
  vue.innerHTML = `${titre}<p class="muet">Chargement des tarifs…</p>`;
  await chargerTarifs(supabase);
  const { data: historique } = await supabase.from("tarifs").select("version, publie_le, note, actif, donnees").order("version", { ascending: false }).limit(12);
  derniere = enVigueur();
  const R = derniere.regles;
  const champ = (cle, lib, val, pas = "0.01") => `<label class="champ"><span>${esc(lib)}</span><input type="number" step="${pas}" data-cle="${esc(cle)}" value="${esc(val)}"></label>`;
  const rubTaux = RUBRIQUES.filter(r => r.tauxHoraireC != null);
  vue.innerHTML = `${titre}
    <p class="muet">Version en vigueur : <b>${versionTarifs || "valeurs du code"}</b>. Une publication s'applique aux nouvelles demandes du site et à la vérification du prix avant paiement ; les demandes déjà enregistrées gardent leur prix. Montants en euros TTC.</p>
    <form id="form-tarifs" novalidate>
    <details class="carte" open><summary><b>Location courte durée</b></summary><div class="grille-tarifs">
      ${Object.entries(R.TAUX_LOCATION_C).map(([k, v]) => champ(`TAUX_LOCATION_C.${k}`, `${NOMS_LOC[k] || k} : prix de l'heure`, eur(v))).join("")}
      ${champ("SEJOUR_PCT.semaine", "Séjour de 5 à 9 nuits : temps en plus (%)", R.SEJOUR_PCT.semaine, "1")}${champ("SEJOUR_PCT.long", "Séjour de 10 nuits et plus : temps en plus (%)", R.SEJOUR_PCT.long, "1")}
      ${LINGE.map(([k, l]) => champ(k, l, eur(R[k]))).join("")}
      ${Object.entries(R.DRAPS_LAVERIE_C).map(([k, v]) => champ(`DRAPS_LAVERIE_C.${k}`, `Draps en laverie, lit ${{ un: "1 place", deux: "2 places", king: "king size" }[k]}`, eur(v))).join("")}</div></details>
    <details class="carte"><summary><b>Prix de l'heure et plancher par prestation</b></summary>
      <p class="petit">Plancher : prix de l'heure en dessous duquel aucune formule ne descend (le Cleaneur doit garder un revenu correct).</p>
      <table class="tableau-simple"><tr><th>Prestation</th><th>Prix de l'heure (€)</th><th>Plancher (€/h)</th></tr>
      ${rubTaux.map(r => `<tr><td>${esc(r.nom)}</td><td><input type="number" step="0.01" data-cle="taux.${r.id}" value="${eur(r.tauxHoraireC)}" style="width:110px"></td>
        <td>${R.PLANCHER_HORAIRE_C[r.id] != null ? `<input type="number" step="0.01" data-cle="PLANCHER_HORAIRE_C.${r.id}" value="${eur(R.PLANCHER_HORAIRE_C[r.id])}" style="width:110px">` : "—"}</td></tr>`).join("")}</table></details>
    <details class="carte"><summary><b>Minimums de commande</b></summary><div class="grille-tarifs">${MINIMUMS.map(([k, l]) => champ(k, l, eur(R[k]))).join("")}</div></details>
    <details class="carte"><summary><b>Frais, majorations, zones et formules</b></summary><div class="grille-tarifs">${POURCENTS.map(([k, l]) => champ(k, l, R[k], "1")).join("")}</div></details>
    <details class="carte" id="zones-libres"><summary><b>Zones libres, saisons et événements</b></summary><div data-zones></div></details>
    <details class="carte"><summary><b>Abonnements des conciergeries (HT par mois)</b></summary>
      <table class="tableau-simple"><tr><th>Tranche</th><th>Jusqu'à (logements)</th><th>Forfait (€)</th><th>Par logement au-delà de (€)</th></tr>
      ${R.ABONNEMENTS_PRO.map((t, i) => `<tr><td>${t.id}</td><td>${t.max}</td><td><input type="number" step="0.01" data-cle="ABONNEMENTS_PRO.${i}.prixC" value="${eur(t.prixC)}" style="width:110px"></td>
        <td>${t.parLogementC != null ? `<input type="number" step="0.01" data-cle="ABONNEMENTS_PRO.${i}.parLogementC" value="${eur(t.parLogementC)}" style="width:110px"> <span class="petit">(> ${t.debut})</span>` : "—"}</td></tr>`).join("")}</table></details>
    <details class="carte"><summary><b>Prix des tâches et options</b></summary>
      ${RUBRIQUES.filter(r => r.taches.length).map(r => `<details><summary>${esc(r.nom)} (${r.taches.length})</summary><table class="tableau-simple"><tr><th>Tâche</th><th>Prix (€)</th><th>Minutes</th></tr>
        ${r.taches.map(t => `<tr><td>${esc(t.nom)}</td><td><input type="number" step="1" data-cle="tache.${r.id}/${t.id}.prixC" value="${eur(t.prixC)}" style="width:90px"></td>
          <td><input type="number" step="1" data-cle="tache.${r.id}/${t.id}.minutes" value="${t.minutes}" style="width:80px"></td></tr>`).join("")}</table></details>`).join("")}</details>
    <details class="carte"><summary><b>Prix à l'élément (canapés, matelas, tapis, hôtels et campings)</b></summary><div class="grille-tarifs">
      ${ELEMENTS_TEXTILES.map(e => champ(`element.${e.id}`, `${e.nom}${e.parM2 ? " (par m²)" : ""}`, eur(e.prixC))).join("")}</div></details>
    <label class="champ"><span>Note de version (ce qui change et pourquoi)</span><input name="note" maxlength="200" placeholder="Ex. : hausse de 2 % des taux en zone Standard"></label>
    <div class="boutons"><button type="button" class="bouton secondaire" id="apercu-tarifs">Aperçu et test de cohérence</button>
      <button type="submit" class="bouton plein" id="publier-tarifs" disabled>Publier ces tarifs</button></div>
    <div id="resultat-tarifs"></div></form>
    <h2 class="titre-section">Versions publiées</h2>
    ${(historique || []).length ? `<table class="tableau-simple"><tr><th>Version</th><th>Publiée le</th><th>Note</th><th></th></tr>${historique.map(h => `<tr><td>${h.version}${h.actif ? " · en vigueur" : ""}</td>
      <td>${new Date(h.publie_le).toLocaleString("fr-FR")}</td><td>${esc(h.note || "")}</td><td>${h.actif ? "" : `<button type="button" class="lien-bouton" data-revenir="${h.version}">Republier</button>`}</td></tr>`).join("")}</table>`
      : `<p class="petit">Aucune version publiée : le site utilise les valeurs du code.</p>`}`;
  stylesTarifs();
  const f = vue.querySelector("#form-tarifs"), res = vue.querySelector("#resultat-tarifs"), pub = vue.querySelector("#publier-tarifs");
  const etat = { zones: JSON.parse(JSON.stringify(R.ZONES_LIBRES || [])), saisons: JSON.parse(JSON.stringify(R.SAISONS || [])) };
  brancherZones(vue.querySelector("[data-zones]"), etat, () => { pub.disabled = true; });
  let brouillon = null;
  f.oninput = () => { pub.disabled = true; };
  vue.querySelector("#apercu-tarifs").onclick = () => {
    brouillon = lireFormulaire(f);
    brouillon.regles.ZONES_LIBRES = etat.zones.map(z => ({ ...z, pct: Number(z.pct) || 0, cps: [...new Set(z.cps)] }));
    brouillon.regles.SAISONS = etat.saisons.map(x => ({ ...x, pct: Number(x.pct) || 0 }));
    const cas = [...CAS, ...casZones(brouillon.regles)];
    const avant = cas.map(prixCas);
    appliquerTarifs(brouillon, versionTarifs);
    const apres = cas.map(prixCas), pb = [...erreursZones(brouillon.regles), ...coherence()];
    appliquerTarifs(derniere, versionTarifs);
    res.innerHTML = `<div class="carte" style="margin-top:12px"><b>Aperçu sur des cas types</b>
      <table class="tableau-simple"><tr><th>Cas</th><th>Aujourd'hui</th><th>Après publication</th><th>Écart</th></tr>
      ${cas.map(([n], i) => `<tr><td>${esc(n)}</td><td>${euros(avant[i])}</td><td><b>${euros(apres[i])}</b></td><td>${apres[i] === avant[i] ? "—" : `${apres[i] > avant[i] ? "+" : ""}${((apres[i] - avant[i]) / avant[i] * 100).toFixed(1)} %`}</td></tr>`).join("")}</table>
      ${pb.length ? `<p class="erreur"><b>Publication bloquée :</b> ${pb.slice(0, 6).map(esc).join(" ; ")}${pb.length > 6 ? ` … (${pb.length} problèmes)` : ""}</p>` : `<p class="succes">✓ Test de cohérence réussi : formules dans l'ordre et plancher respecté partout.</p>`}</div>`;
    pub.disabled = !!pb.length;
  };
  f.onsubmit = async e => {
    e.preventDefault();
    if (!brouillon || pub.disabled) return;
    if (!await confirmer({ titre: "Publier ces tarifs ?", texte: "Ils s'appliquent tout de suite aux nouvelles demandes ; les demandes déjà enregistrées gardent leur prix.", bouton: "Publier" })) return;
    pub.disabled = true;
    const { data, error } = await supabase.rpc("publier_tarifs", { p_donnees: brouillon, p_note: f.note.value.trim() });
    if (error || !data) { res.insertAdjacentHTML("beforeend", `<p class="erreur">Publication refusée : ${esc(error?.message || "droits d'administration requis")}</p>`); pub.disabled = false; return; }
    await chargerTarifs(supabase);
    ecranTarifs(vue, titre);
  };
  vue.querySelectorAll("[data-revenir]").forEach(b => b.onclick = async () => {
    const h = historique.find(x => String(x.version) === b.dataset.revenir);
    if (!h || !await confirmer({ titre: `Republier la version ${h.version} ?`, texte: "Elle devient une nouvelle version en vigueur.", bouton: "Republier" })) return;
    const { error } = await supabase.rpc("publier_tarifs", { p_donnees: h.donnees, p_note: `Retour à la version ${h.version}` });
    if (error) { annoncer(`Publication refusée : ${error.message}`, { erreur: true }); return; }
    await chargerTarifs(supabase); ecranTarifs(vue, titre);
  });
}

/** Formulaire → version de tarifs (montants saisis en euros, enregistrés en centimes). */
function lireFormulaire(f) {
  const d = JSON.parse(JSON.stringify(derniere));
  const c = v => Math.round(Number(String(v).replace(",", ".")) * 100), n = v => Number(String(v).replace(",", "."));
  f.querySelectorAll("[data-cle]").forEach(i => {
    if (i.value === "" || !Number.isFinite(n(i.value))) return;
    const k = i.dataset.cle, p = k.split(".");
    if (p[0] === "taux") d.taux[p[1]] = c(i.value);
    else if (p[0] === "tache") { const [id, champ] = [k.slice(6, k.lastIndexOf(".")), k.slice(k.lastIndexOf(".") + 1)]; d.taches[id][champ] = champ === "prixC" ? c(i.value) : Math.max(1, Math.round(n(i.value))); }
    else if (p[0] === "element") d.elements[p[1]] = c(i.value);
    else if (p[0] === "ABONNEMENTS_PRO") d.regles.ABONNEMENTS_PRO[Number(p[1])][p[2]] = c(i.value);
    else if (p.length === 2) d.regles[p[0]][p[1]] = /_C$/.test(p[0]) ? c(i.value) : n(i.value);
    else d.regles[k] = /_C$/.test(k) ? c(i.value) : n(i.value);
  });
  return d;
}

function stylesTarifs() {
  if (document.getElementById("styles-tarifs")) return;
  const s = document.createElement("style"); s.id = "styles-tarifs";
  s.textContent = `.grille-tarifs{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:4px 14px;margin-top:10px}
    #form-tarifs details.carte{margin-bottom:10px}#form-tarifs details details{margin:8px 0}#form-tarifs .succes{color:var(--succes,#1f8a5b);font-weight:700}`;
  document.head.appendChild(s);
}

/* ------------------------------------------------------------------ Zones libres, saisons et événements (12/12/2026, grand chantier, partie 4.2)
 * Une zone : nom, pourcentage, couleur, codes postaux (ajoutés à la main ou trouvés par nom de commune sur l'annuaire public
 * geo.api.gouv.fr). Une saison : période (MM-JJ), zones concernées, pourcentage. Tout part dans la version de tarifs publiée
 * (table tarifs, avec retour en arrière) ; rien n'est appliqué avant « Aperçu » puis « Publier ». */
const ZONES_FIXES = [["*", "Toutes les zones"], ["PRESTIGE", "Prestige"], ["STANDARD", "Standard"], ["ECONOMIQUE", "Économique"], ["SAINT_BARTH", "Saint-Barthélemy"]];
/** Périodes proposées (pourcentage à 0 : rien ne change tant qu'il n'est pas réglé ; dates des événements à vérifier chaque année). */
const MODELES_SAISON = [
  ["Stations de ski (décembre à avril)", ["PRESTIGE"], "12-01", "04-30"], ["Littoral (juillet et août)", ["PRESTIGE"], "07-01", "08-31"],
  ["Saint-Barthélemy, haute saison (décembre à avril)", ["SAINT_BARTH"], "12-01", "04-30"], ["Noël et Nouvel An", ["*"], "12-20", "01-05"],
  ["Festival de Cannes (dates de l'édition à indiquer)", ["PRESTIGE"], "", ""], ["Grand Prix de Monaco (dates de l'édition à indiquer)", ["PRESTIGE"], "", ""]];
const idCourt = () => Math.random().toString(36).slice(2, 8);
const mmjjValide = v => /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v || "");

function brancherZones(boite, etat, change) {
  const dessiner = () => {
    const zonesChoix = [...ZONES_FIXES, ...etat.zones.map(z => [`LIBRE:${z.id}`, `Zone ${z.nom || "sans nom"}`])];
    boite.innerHTML = `<p class="petit">Le prix d'une zone dépend seulement du lieu et de la date, jamais de la personne. Zone et saison s'additionnent, entre ${REGLES.MAJORATION_LIEU_MIN_PCT} % et +${REGLES.MAJORATION_LIEU_MAX_PCT} % ;
      si plusieurs saisons tombent le même jour, la plus forte compte. <b>Avant d'utiliser ces réglages pour de vrais paiements, la fonction de paiement doit être redéployée</b> (elle lit les mêmes règles).</p>
      <h3 style="margin:14px 0 6px">Zones libres</h3>
      ${etat.zones.map((z, i) => `<div class="carte zone-libre" style="border-left:6px solid ${esc(z.couleur || "#0FA396")}">
        <div class="grille-tarifs">
          <label class="champ"><span>Nom de la zone</span><input data-z="${i}" data-k="nom" value="${esc(z.nom || "")}" maxlength="40" placeholder="Ex. : Alpes du Nord"></label>
          <label class="champ"><span>Pourcentage (%)</span><input type="number" step="1" min="-30" max="100" data-z="${i}" data-k="pct" value="${esc(z.pct ?? 0)}"></label>
          <label class="champ"><span>Couleur</span><input type="color" data-z="${i}" data-k="couleur" value="${esc(z.couleur || "#0FA396")}"></label></div>
        <label class="champ"><span>Codes postaux (séparés par des virgules)</span><textarea rows="2" data-z="${i}" data-k="cps">${esc((z.cps || []).join(", "))}</textarea></label>
        <div class="boutons"><input type="search" data-commune="${i}" placeholder="Chercher une commune (ex. : Méribel → Les Allues)" style="flex:1;min-width:200px">
          <button type="button" class="bouton secondaire" data-chercher="${i}">Chercher</button>
          <button type="button" class="lien-bouton" data-retirer-zone="${i}">Retirer la zone</button></div>
        <div data-resultats="${i}"></div></div>`).join("") || `<p class="muet">Aucune zone libre : Prestige, Standard, Économique et Saint-Barthélemy s'appliquent.</p>`}
      <button type="button" class="bouton secondaire" data-ajouter-zone>+ Ajouter une zone</button>
      <h3 style="margin:18px 0 6px">Haute saison et événements</h3>
      ${etat.saisons.length ? `<table class="tableau-simple"><tr><th>Période</th><th>Zone</th><th>Du (MM-JJ)</th><th>Au (MM-JJ)</th><th>%</th><th></th></tr>
        ${etat.saisons.map((x, i) => `<tr><td><input data-s="${i}" data-k="nom" value="${esc(x.nom || "")}" maxlength="60" style="width:100%"></td>
          <td><select data-s="${i}" data-k="zones">${zonesChoix.map(([v, l]) => `<option value="${esc(v)}" ${(x.zones || ["*"])[0] === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></td>
          <td><input data-s="${i}" data-k="debut" value="${esc(x.debut || "")}" placeholder="12-01" style="width:80px"></td>
          <td><input data-s="${i}" data-k="fin" value="${esc(x.fin || "")}" placeholder="04-30" style="width:80px"></td>
          <td><input type="number" step="1" min="-30" max="100" data-s="${i}" data-k="pct" value="${esc(x.pct ?? 0)}" style="width:70px"></td>
          <td><button type="button" class="lien-bouton" data-retirer-saison="${i}">Retirer</button></td></tr>`).join("")}</table>`
        : `<p class="muet">Aucune période réglée.</p>`}
      <div class="boutons"><select data-modele><option value="">Ajouter une période…</option>${MODELES_SAISON.map((m, i) => `<option value="${i}">${esc(m[0])}</option>`).join("")}<option value="vide">Période vide</option></select></div>`;
    boite.querySelectorAll("[data-z]").forEach(el => el.oninput = () => {
      const z = etat.zones[+el.dataset.z], k = el.dataset.k;
      z[k] = k === "cps" ? el.value.split(/[\s,;]+/).map(x => x.trim()).filter(Boolean) : k === "pct" ? Number(el.value) : el.value;
      if (k === "couleur") el.closest(".zone-libre").style.borderLeftColor = el.value;
      change();
    });
    boite.querySelectorAll("[data-s]").forEach(el => el.oninput = el.onchange = () => {
      const x = etat.saisons[+el.dataset.s], k = el.dataset.k;
      x[k] = k === "zones" ? [el.value] : k === "pct" ? Number(el.value) : el.value.trim();
      change();
    });
    boite.querySelector("[data-ajouter-zone]").onclick = () => { etat.zones.push({ id: idCourt(), nom: "", pct: 0, couleur: "#0FA396", cps: [] }); change(); dessiner(); };
    boite.querySelectorAll("[data-retirer-zone]").forEach(b => b.onclick = () => { etat.zones.splice(+b.dataset.retirerZone, 1); change(); dessiner(); });
    boite.querySelectorAll("[data-retirer-saison]").forEach(b => b.onclick = () => { etat.saisons.splice(+b.dataset.retirerSaison, 1); change(); dessiner(); });
    boite.querySelector("[data-modele]").onchange = e => {
      const v = e.target.value; if (!v) return;
      const m = v === "vide" ? ["Nouvelle période", ["*"], "", ""] : MODELES_SAISON[+v];
      etat.saisons.push({ id: idCourt(), nom: m[0], zones: m[1], debut: m[2], fin: m[3], pct: 0 }); change(); dessiner();
    };
    boite.querySelectorAll("[data-chercher]").forEach(b => b.onclick = () => chercherCommune(boite, etat, +b.dataset.chercher, change, dessiner));
    boite.querySelectorAll("[data-commune]").forEach(i => i.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); chercherCommune(boite, etat, +i.dataset.commune, change, dessiner); } });
  };
  dessiner();
}

/** Recherche d'une commune par son nom (annuaire public gratuit geo.api.gouv.fr, appelé depuis le navigateur). */
async function chercherCommune(boite, etat, i, change, dessiner) {
  const q = boite.querySelector(`[data-commune="${i}"]`).value.trim(), out = boite.querySelector(`[data-resultats="${i}"]`);
  if (q.length < 2) return;
  out.innerHTML = `<p class="petit">Recherche…</p>`;
  try {
    const r = await fetch(`https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(q)}&fields=nom,codesPostaux,departement&boost=population&limit=6`).then(x => x.json());
    out.innerHTML = (r || []).length ? `<ul class="liste-simple">${r.map((c, k) => `<li>${esc(c.nom)} (${esc(c.departement?.code || "")}) : ${esc((c.codesPostaux || []).join(", "))}
      <button type="button" class="lien-bouton" data-ajout="${k}">Ajouter à la zone</button></li>`).join("")}</ul>` : `<p class="petit">Aucune commune trouvée.</p>`;
    out.querySelectorAll("[data-ajout]").forEach(b => b.onclick = () => {
      const z = etat.zones[i]; z.cps = [...new Set([...(z.cps || []), ...(r[+b.dataset.ajout].codesPostaux || [])])]; change(); dessiner();
    });
  } catch { out.innerHTML = `<p class="erreur">Annuaire indisponible : ajoutez les codes postaux à la main.</p>`; }
}

/** Problèmes qui bloquent la publication. */
function erreursZones(R) {
  const pb = [], vus = new Map();
  (R.ZONES_LIBRES || []).forEach(z => {
    if (!String(z.nom || "").trim()) pb.push("Zone libre sans nom");
    if (!Number.isFinite(z.pct) || z.pct < -30 || z.pct > 100) pb.push(`Zone ${z.nom} : pourcentage entre −30 et +100`);
    (z.cps || []).forEach(cp => {
      if (!/^\d{5}$/.test(cp)) pb.push(`Zone ${z.nom} : code postal « ${cp} » invalide`);
      if ((R.ZONE_SAINT_BARTH_CP || REGLES.ZONE_SAINT_BARTH_CP || []).includes(cp)) pb.push(`Zone ${z.nom} : ${cp} relève de la grille Saint-Barthélemy`);
      if (vus.has(cp) && vus.get(cp) !== z.id) pb.push(`Le code postal ${cp} est dans deux zones`);
      vus.set(cp, z.id);
    });
  });
  (R.SAISONS || []).forEach(x => {
    if (!mmjjValide(x.debut) || !mmjjValide(x.fin)) pb.push(`Période « ${x.nom} » : dates au format MM-JJ (ex. : 12-01)`);
    if (!Number.isFinite(x.pct) || x.pct < -30 || x.pct > 100) pb.push(`Période « ${x.nom} » : pourcentage entre −30 et +100`);
  });
  return pb;
}

/** Cas d'aperçu ajoutés : un ménage T3 dans chaque zone libre, et pendant chaque période réglée. */
function casZones(R) {
  const cpDe = zone => zone.startsWith("LIBRE:") ? (R.ZONES_LIBRES || []).find(z => `LIBRE:${z.id}` === zone)?.cps?.[0]
    : ({ PRESTIGE: "06400", STANDARD: "83600", ECONOMIQUE: "13800", SAINT_BARTH: "97133", "*": "83600" })[zone];
  const an = new Date().getFullYear();
  return [
    ...(R.ZONES_LIBRES || []).filter(z => z.cps?.length).map(z => [`Ménage T3 · zone ${z.nom} (${z.cps[0]})`, { rubriqueId: "home", formuleId: "ponctuel", codePostal: z.cps[0] }]),
    ...(R.SAISONS || []).filter(x => Number(x.pct) && mmjjValide(x.debut)).map(x => {
      const cp = cpDe((x.zones || ["*"])[0]);
      return cp ? [`Ménage T3 · ${x.nom} (${cp}, le ${x.debut.split("-").reverse().join("/")})`, { rubriqueId: "home", formuleId: "ponctuel", codePostal: cp, creneau: `${an}-${x.debut}T10:00:00` }] : null;
    }).filter(Boolean),
  ];
}
