// Formations et qualifications des Cleaneurs (12 novembre 2026, reprises de l'appli iPhone de Vincent).
// 20 modules : 14 se valident par un quiz (corrigé par le serveur, qui seul connaît les bonnes réponses),
// 6 réglementés se valident sur attestation (document vérifié par l'administration).
// Une mission n'est proposée qu'aux Cleaneurs qualifiés pour sa prestation, son type de lieu et ses tâches (qualificationsRequises).
// Textes en 4 langues : assets/data/formations.json, fabriqué par outils/formations/generer.py (même fichier dans l'appli).
// Même écran dans l'appli (Formations.kt). Base : outils/base-formations.sql.
import { icone } from "./icones.js";
import { supabase, deposerDocument, analyserDocument } from "./donnees.js";
import { rubrique } from "./catalogue.js";
import { qualificationsRequises, MODULES_EXIGES_PAR_LA_LOI } from "./regles.js";
import { tr, traduire, langue } from "./langue.js";
import { esc } from "./commun.js";

const CATEGORIES = [["obligatoire", "Conseillé à tous"], ["prestations", "Prestations"], ["techniques", "Techniques et équipements"], ["attestation", "Sur attestation"]];
const ICONES = { socle: icone("garantie"), domicile: icone("logement"), location: icone("cle"), vitres: icone("vitres"), hauteur: icone("chantier"), "remise-etat": icone("outil"), "cuisine-pro": icone("cuisine"), haccp: icone("document"),
  auto: icone("vehicule"), polissage: icone("termine"), textiles: icone("canape"), "locaux-pro": icone("bureaux"), machines: icone("outil"), bionettoyage: icone("specialise"), exterieurs: icone("exterieurs"), evenementiel: icone("termine"),
  biocides: icone("specialise"), nuisibles: icone("specialise"), electrique: icone("instantane"), specialise: icone("specialise") };
const RUBRIQUES_TOUTES = ["home", "rental", "moving", "car", "textiles", "construction", "kitchen", "office", "commerce", "communal", "windows", "outdoor", "event", "special"];

/** Renvois vers des vidéos et fiches officielles gratuites (INRS, organisme public de prévention), par module (13 novembre 2026).
 *  [titre, lien, "video" | "fiche"]. Même liste dans l'appli (Formations.kt). */
const INRS_NETTOYAGE = ["C'est du propre ! (INRS, vidéo 12 min)", "https://www.inrs.fr/media.html?refINRS=DV+0325", "video"];
const INRS_FICHE_NETTOYAGE = ["Risques liés au nettoyage (INRS, fiche ED 6503)", "https://www.inrs.fr/dam/jcr:b604ce2b-b338-499d-a2e1-65f425580437/ed6503.pdf", "fiche"];
const INRS_CHIMIQUE = ["Mesures d'hygiène contre les risques chimiques (INRS)", "https://www.inrs.fr/risques/chimiques/mesures-hygiene.html", "fiche"];
const INRS_HAUTEUR = ["Napo dans… Le travail en hauteur (INRS, vidéo 11 min)", "https://www.inrs.fr/media.html?refINRS=DV+0411", "video"];
export const RESSOURCES = {
  socle: [INRS_NETTOYAGE, INRS_FICHE_NETTOYAGE, INRS_CHIMIQUE], domicile: [INRS_NETTOYAGE, INRS_FICHE_NETTOYAGE], location: [INRS_NETTOYAGE],
  "locaux-pro": [INRS_NETTOYAGE, INRS_FICHE_NETTOYAGE], vitres: [INRS_HAUTEUR], hauteur: [INRS_HAUTEUR], exterieurs: [INRS_HAUTEUR],
  bionettoyage: [INRS_CHIMIQUE], biocides: [INRS_CHIMIQUE], "remise-etat": [INRS_FICHE_NETTOYAGE, INRS_CHIMIQUE], "cuisine-pro": [INRS_CHIMIQUE],
};
/** Liens « Pour aller plus loin » d'un module. */
export const blocRessources = id => (RESSOURCES[id] || []).length ? `<div class="bloc-formation ressources"><b>${icone("appareil-photo")} ${tr("Vidéos et fiches de formation")}</b>
  <ul>${RESSOURCES[id].map(([t, url, type]) => `<li><a href="${url}" target="_blank" rel="noopener">${type === "video" ? "▶" : icone("document")} ${esc(tr(t))}</a></li>`).join("")}</ul></div>` : "";

let catalogue = null;
/** Catalogue des formations (une seule lecture par page). */
export async function chargerFormations() {
  if (!catalogue) catalogue = fetch(new URL("../data/formations.json", import.meta.url)).then(r => r.json()).catch(() => { catalogue = null; return []; });
  return catalogue;
}
/** Textes d'un module dans la langue choisie (français si absent). */
export const textes = m => m[langue] || m.fr;

/** Rubriques que débloque un module (noms traduits par le catalogue). */
export function debloque(id) {
  // Types de lieu qui changent les formations exigées (cuisine de particulier ou d'établissement, cabinet médical, nuisibles).
  const types = { kitchen: ["particulier", "restaurant"], office: ["bureaux", "medical"], special: ["rats", "desinfection"] };
  const noms = RUBRIQUES_TOUTES.filter(r => (types[r] || [""]).some(t => qualificationsRequises(r, t).includes(id)))
    .map(r => rubrique(r)?.nom).filter(Boolean);
  return id === "socle" ? [tr("Toutes les missions")] : noms;
}

const STATUTS = { VALIDEE: ["Validée", "ok"], A_VERIFIER: ["En vérification", "attente"], REFUSEE: ["Refusée", "non"], ECHOUEE: ["À refaire", "non"] };
const pastille = s => { const [t, c] = STATUTS[s] || ["À faire", ""]; return `<span class="pastille-formation ${c}">${tr(t)}</span>`; };

/** Section « Mes formations » du tableau de bord du Cleaneur. */
export async function blocFormations(boite) {
  if (!boite) return;
  styles();
  const [cat, etats, manquantes] = await Promise.all([chargerFormations(), supabase.rpc("mes_formations").then(r => r.data || []),
    supabase.rpc("formations_manquantes").then(r => r.data || [])]);
  if (!boite.isConnected || !cat.length) return;
  const statut = Object.fromEntries(etats.map(e => [e.module, e.statut]));
  const validees = cat.filter(m => statut[m.id] === "VALIDEE").length;
  const aFaire = cat.filter(m => manquantes.includes(m.id));
  boite.innerHTML = `<h2 class="titre-section">${icone("formation")} ${tr("Mes formations")}</h2>
    <div class="carte teintee">
      <b>${validees} ${tr(validees > 1 ? "formations validées sur" : "formation validée sur")} ${cat.length}</b>
      <div class="jauge-formation"><i style="width:${Math.round(100 * validees / cat.length)}%"></i></div>
      <p class="petit" style="margin:6px 0 0">${tr("Gratuites et facultatives : elles vous donnent le badge « Formé ». Seul le Certibiocide conditionne des missions : « nuisibles », exigé par la loi, et « désinfectants » pour les interventions spécialisées, exigé par Cleaneroo.")}</p>
      ${aFaire.length ? `<p class="petit" style="margin:10px 0 6px"><b>${tr("Conseillées pour les prestations de votre profil :")}</b></p>
        <div class="formations-a-faire">${aFaire.map(m => `<button type="button" class="bouton" data-formation="${m.id}">${ICONES[m.id] || ""} ${esc(textes(m).titre)}</button>`).join("")}</div>` : ""}
    </div>
    ${CATEGORIES.map(([c, nom]) => `<h3 class="sous-titre-formation">${tr(nom)}</h3>
      <div class="grille-formations">${cat.filter(m => m.categorie === c).map(m => `<button type="button" class="carte carte-formation" data-formation="${m.id}">
        <span class="icone-formation" aria-hidden="true">${ICONES[m.id] || icone("formation")}</span>
        <span class="nom-formation"><b>${esc(textes(m).titre)}</b><small>${tr(MODULES_EXIGES_PAR_LA_LOI.includes(m.id) ? "Exigée pour :" : "Utile pour :")} ${esc(debloque(m.id).join(" · ") || tr("missions avec cet équipement"))}</small></span>
        ${pastille(statut[m.id])}</button>`).join("")}</div>`).join("")}
    <dialog class="fenetre-formation" aria-labelledby="titre-formation"></dialog>`;
  traduire(boite);
  const fenetre = boite.querySelector(".fenetre-formation");
  boite.querySelectorAll("[data-formation]").forEach(b => b.onclick = () => ouvrir(fenetre, cat.find(m => m.id === b.dataset.formation), statut[b.dataset.formation], () => blocFormations(boite)));
}

const liste = (titre, icone, lignes, classe) => lignes.length ? `<div class="bloc-formation ${classe}"><b>${icone} ${tr(titre)}</b>
  <ul>${lignes.map(l => `<li>${esc(l)}</li>`).join("")}</ul></div>` : "";

/** Fiche d'un module : bons gestes, bons produits, sécurité, puis quiz ou attestation. */
function ouvrir(fenetre, m, statut, apres) {
  const t = textes(m);
  fenetre.innerHTML = `<form method="dialog" class="haut-formation"><h2 id="titre-formation">${ICONES[m.id] || ""} ${esc(t.titre)}</h2>
      <button class="fermer" aria-label="${tr("Fermer")}">✕</button></form>
    <div class="corps-formation">
      <p>${esc(t.resume)}</p>
      <p class="petit">${icone("cadenas")} ${tr(MODULES_EXIGES_PAR_LA_LOI.includes(m.id) ? "Exigée pour :" : "Utile pour :")} ${esc(debloque(m.id).join(" · ") || tr("missions avec cet équipement"))} ${pastille(statut)}</p>
      ${liste("Les bons gestes", icone("valide"), t.gestes, "gestes")}
      ${liste("Les bons produits", icone("stock"), t.produits, "produits")}
      ${liste("Sécurité", icone("alerte"), t.securite, "securite")}
      ${blocRessources(m.id)}
      <div class="validation-formation"></div>
    </div>`;
  traduire(fenetre.querySelector(".haut-formation"));
  const zone = fenetre.querySelector(".validation-formation");
  if (m.externe) attestation(zone, m, t, statut, apres); else quiz(zone, m, t, statut, apres);
  fenetre.querySelector(".corps-formation").querySelectorAll(".bloc-formation b, .petit").forEach(e => traduire(e));
  fenetre.showModal();
  fenetre.scrollTop = 0;
}

/** « Socle Cleaneroo » sur l'accueil du Cleaner (08/12/2026, Vincent) : tant qu'il n'est pas validé, une carte pour le suivre tout de suite.
 *  Conseillé, jamais imposé (décision du 16/11/2026) : il donne le badge « Formé ». */
export async function blocSocleAccueil(boite) {
  if (!boite) return;
  const [cat, etats] = await Promise.all([chargerFormations(), supabase.rpc("mes_formations").then(r => r.data || []).catch(() => [])]);
  const m = cat.find(x => x.id === "socle"), statut = etats.find(e => e.module === "socle")?.statut;
  if (!boite.isConnected || !m || statut === "VALIDEE") { if (boite.isConnected) boite.innerHTML = ""; return; }
  const videos = (RESSOURCES.socle || []).filter(x => x[2] === "video");
  boite.innerHTML = `<section class="carte socle-accueil">${icone("formation", { tuile: true })}
    <div class="corps"><span class="surtitre">${tr("Formation conseillée")}</span><h2>${esc(textes(m).titre)}</h2>
      <p class="petit">${tr("Gratuite, environ 10 minutes : une fiche à lire et un court questionnaire. Elle vous donne le badge « Formé », visible des clients.")}</p>
      <div class="boutons"><button type="button" class="bouton" data-socle>${tr(statut === "ECHOUEE" ? "Refaire le questionnaire" : "Suivre la formation")}</button>
      ${videos.map(([t, url]) => `<a class="lien-bouton" href="${url}" target="_blank" rel="noopener">▶ ${esc(tr(t))}</a>`).join("")}</div></div></section>`;
  traduire(boite);
  boite.querySelector("[data-socle]").onclick = () => ouvrirFormation(m, statut, () => setTimeout(() => blocSocleAccueil(boite), 900));
}

/** Ouvre la fiche d'un module (et son quiz) depuis n'importe quel écran. */
export function ouvrirFormation(m, statut, apres = () => {}) {
  styles();
  let f = document.getElementById("fenetre-formation-globale");
  if (!f) { f = document.createElement("dialog"); f.className = "fenetre-formation"; f.id = "fenetre-formation-globale"; document.body.appendChild(f); }
  ouvrir(f, m, statut, apres);
}

function quiz(zone, m, t, statut, apres) {
  if (statut === "VALIDEE") { zone.innerHTML = `<p class="note succes-formation">${icone("valide")} ${tr("Formation validée : les missions concernées vous sont proposées.")}</p>`; traduire(zone); return; }
  const choix = new Array(t.quiz.length).fill(null);
  zone.innerHTML = `<h3>${icone("document")} ${tr("Quiz de validation")} · ${t.quiz.length} ${tr("questions")}</h3>
    <p class="petit">${tr("Toutes les réponses doivent être justes. Vous pouvez recommencer autant de fois que nécessaire.")}</p>
    ${t.quiz.map((q, i) => `<fieldset class="question-formation" data-q="${i}"><legend>${i + 1}. ${esc(q.q)}</legend>
      ${q.options.map((o, k) => `<label><input type="radio" name="q${m.id}-${i}" value="${k}"> ${esc(o)}</label>`).join("")}
      <p class="explication-formation" hidden>✗ ${esc(q.explication)}</p></fieldset>`).join("")}
    <p class="erreur" data-erreur-quiz></p>
    <button type="button" class="bouton" data-valider-quiz disabled>${tr("Valider mes réponses")}</button>`;
  traduire(zone.querySelector("h3")); traduire(zone.querySelector(".petit")); traduire(zone.querySelector("[data-valider-quiz]"));
  const bouton = zone.querySelector("[data-valider-quiz]");
  zone.querySelectorAll("input[type=radio]").forEach(r => r.onchange = () => {
    choix[Number(r.closest("[data-q]").dataset.q)] = Number(r.value);
    bouton.disabled = choix.includes(null);
  });
  bouton.onclick = async () => {
    bouton.disabled = true;
    const err = zone.querySelector("[data-erreur-quiz]");
    const { data, error } = await supabase.rpc("passer_quiz", { p_module: m.id, p_reponses: choix });
    bouton.disabled = false;
    if (error || !data) { err.textContent = tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."); return; }
    zone.querySelectorAll(".explication-formation").forEach((p, i) => { p.hidden = !data.fausses.includes(i); });
    zone.querySelectorAll("[data-q]").forEach((f, i) => f.classList.toggle("fausse", data.fausses.includes(i)));
    if (data.valide) {
      zone.innerHTML = `<p class="note succes-formation">${icone("termine")} <b>${tr("Formation validée.")}</b> ${tr("Les missions concernées vous sont maintenant proposées.")}</p>`;
      traduire(zone);
      apres();
    } else {
      err.textContent = `${data.fausses.length} ${tr(data.fausses.length > 1 ? "réponses à revoir. Relisez la fiche et réessayez." : "réponse à revoir. Relisez la fiche et réessayez.")}`;
      zone.querySelector(".fausse")?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };
}

function attestation(zone, m, t, statut, apres) {
  const etat = { VALIDEE: `<p class="note succes-formation">${icone("valide")} ${tr("Attestation vérifiée par Cleaneroo.")}</p>`,
    A_VERIFIER: `<p class="note">${icone("horloge")} ${tr("Attestation envoyée : vérification par l'équipe Cleaneroo sous 48 h ouvrées.")}</p>`,
    REFUSEE: `<p class="erreur">${tr("Attestation refusée : document illisible ou non conforme. Envoyez une nouvelle version.")}</p>` }[statut] || "";
  zone.innerHTML = `<h3>${icone("document")} ${tr("Justificatifs officiels à fournir")}</h3>
    <p class="petit">${tr("Cette qualification ne s'obtient pas par un quiz : la réglementation exige une formation reconnue.")}</p>
    <p class="petit"><b>${tr("Document exigé : l'attestation ou le certificat délivré par l'organisme de formation officiel (nom de l'organisme, date, intitulé de la formation, votre nom). Cleaneroo le vérifie avant d'activer la prestation.")}</b></p>
    <ul>${t.documents.map(d => `<li>${esc(d)}</li>`).join("")}</ul>
    ${etat}
    ${statut === "VALIDEE" || statut === "A_VERIFIER" ? "" : `<label class="bouton">${tr("Ajouter mon attestation (PDF ou photo)")}
      <input type="file" accept="application/pdf,image/*" hidden data-attestation></label><p class="erreur" data-erreur-attestation></p>`}`;
  [...zone.querySelectorAll("h3, .petit, .note, .erreur, label.bouton")].forEach(e => traduire(e));
  zone.querySelector("[data-attestation]")?.addEventListener("change", async e => {
    const f = e.target.files[0];
    if (!f) return;
    const err = zone.querySelector("[data-erreur-attestation]");
    err.textContent = tr("Envoi en cours…");
    try { analyserDocument(await deposerDocument(m.document, f)); attestation(zone, m, t, "A_VERIFIER", apres); apres(); }
    catch (x) { err.textContent = x.message; }
  });
}

/** Nom d'un document d'attestation (gestion) : « Attestation · Travail en hauteur ». */
export async function nomsAttestations() {
  const cat = await chargerFormations();
  return Object.fromEntries(cat.filter(m => m.document && m.document !== "certibiocide").map(m => [m.document, `Attestation · ${m.fr.titre}`]));
}

function styles() {
  if (document.getElementById("styles-formations")) return;
  const s = document.createElement("style");
  s.id = "styles-formations";
  s.textContent = `
    .jauge-formation{height:8px;border-radius:99px;background:var(--fond-doux,#E8F4F2);margin-top:8px;overflow:hidden}
    .jauge-formation i{display:block;height:100%;background:var(--succes,#1F8A80);border-radius:99px;transition:width .6s}
    .formations-a-faire{display:flex;flex-wrap:wrap;gap:8px}
    .sous-titre-formation{font-size:.95rem;margin:18px 0 8px;color:var(--texte-doux,#5B6B73)}
    .grille-formations{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px}
    .carte-formation{display:flex;align-items:center;gap:12px;text-align:left;cursor:pointer;width:100%;font:inherit;color:inherit;margin:0}
    .carte-formation:hover{border-color:var(--primaire,#1F8A80)}
    .icone-formation{flex:none;width:42px;height:42px;border-radius:50%;display:grid;place-items:center;font-size:1.3rem;background:rgba(31,138,128,.1)}
    .nom-formation{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
    .nom-formation small{color:var(--texte-doux,#5B6B73);font-size:.78rem;line-height:1.3}
    .pastille-formation{flex:none;font-size:.72rem;font-weight:700;padding:3px 9px;border-radius:99px;background:#EEF1F2;color:#5B6B73;white-space:nowrap}
    .pastille-formation.ok{background:#DDF3EE;color:#16756C}.pastille-formation.attente{background:#FFF1D6;color:#9A6200}.pastille-formation.non{background:#FDE3DE;color:#B3361F}
    .fenetre-formation{width:min(720px,calc(100vw - 24px));max-height:calc(100vh - 32px);padding:0;border:none;border-radius:18px;box-shadow:0 20px 60px rgba(0,0,0,.25)}
    .fenetre-formation::backdrop{background:rgba(16,40,44,.45)}
    .haut-formation{position:sticky;top:0;display:flex;align-items:center;gap:10px;padding:14px 18px;background:var(--fond,#fff);border-bottom:1px solid #E3E9EA;z-index:1}
    .haut-formation h2{flex:1;margin:0;font-size:1.15rem}
    .haut-formation .fermer{border:none;background:none;font-size:1.2rem;cursor:pointer;padding:6px}
    .corps-formation{padding:16px 18px 22px}
    .bloc-formation{border-radius:12px;padding:12px 14px;margin:10px 0;background:#F4F8F8}
    .bloc-formation ul{margin:6px 0 0;padding-left:20px}.bloc-formation li{margin:4px 0}
    .bloc-formation.securite{background:#FDF1EE}.bloc-formation.produits{background:#EEF4FB}
    .question-formation{border:1px solid #E3E9EA;border-radius:12px;padding:10px 14px;margin:10px 0}
    .question-formation legend{font-weight:700;padding:0 4px}
    .question-formation label{display:flex;gap:8px;align-items:flex-start;padding:6px 0;cursor:pointer}
    .question-formation.fausse{border-color:#E0654B;background:#FFF7F5}
    .explication-formation{color:#B3361F;font-size:.88rem;margin:6px 0 0}
    .succes-formation{color:#16756C}
    body.mode-cleaneur .bloc-formation{background:rgba(255,255,255,.06)}body.mode-cleaneur .bloc-formation.securite{background:rgba(224,101,75,.12)}
      body.mode-cleaneur .bloc-formation.produits{background:rgba(80,140,220,.12)}body.mode-cleaneur .question-formation.fausse{background:rgba(224,101,75,.1)}`;
  document.head.appendChild(s);
}

/* ------------------------------------------------------------------ Page explicative d'une formation (16 novembre 2026)
   #/formation/<id> : obligatoire par la loi ou conseillée, pourquoi, durée, coût indicatif, où se former, financement,
   comment déposer l'attestation. Les montants et durées sont indicatifs (à vérifier auprès des organismes). Même page dans l'appli. */
export const GUIDES_FORMATION = {
  nuisibles: { loi: true, quoi: "Certibiocide, catégorie « nuisibles » (désinsectisation, dératisation).",
    pourquoi: "Obligatoire pour utiliser à titre professionnel les insecticides et raticides réservés aux professionnels (réglementation des produits biocides). Sans ce certificat, la prestation « nuisibles » reste bloquée.",
    duree: "3 jours environ (formation initiale), à renouveler tous les 5 ans.", cout: "Environ 500 à 900 €.",
    ou: "Organismes de formation habilités Certibiocide : recherchez « Certibiocide » sur Mon Compte Formation." },
  // 12/12/2026 (relecture juridique) : la plateforme bloque déjà cette formation pour les interventions spécialisées (formationsExigees) ;
  // le texte le dit, et précise que la loi ne vise que les produits réservés aux professionnels (notice Certibiocide, DRAAF PACA, mai 2025).
  biocides: { loi: false, exigeCleaneroo: true, quoi: "Désinfection professionnelle et produits biocides.",
    pourquoi: "Exigée par Cleaneroo pour les interventions spécialisées (désinfection, après décès, sinistre, insalubrité) : ces chantiers demandent souvent des désinfectants réservés aux professionnels, pour lesquels la loi impose le Certibiocide « désinfectants » depuis le 1er janvier 2026. Pour vos autres missions, elle reste conseillée.",
    duree: "1 à 3 jours.", cout: "Environ 300 à 900 €.", ou: "Recherchez « Certibiocide » ou « désinfection » sur Mon Compte Formation." },
  hauteur: { loi: false, exigeCleaneroo: true, quoi: "Travail en hauteur (échelle, perche, plateforme).",
    pourquoi: "Exigée par Cleaneroo pour les toitures et les panneaux solaires sur toiture, avec une RC Pro qui couvre ces travaux. Conseillée pour vos autres missions. Pour une nacelle, les clients et les assureurs exigent en pratique le CACES R486.",
    duree: "1 jour (travail en hauteur), 2 à 3 jours (CACES nacelle).", cout: "Environ 200 à 900 €.", ou: "Recherchez « travail en hauteur » ou « CACES R486 » sur Mon Compte Formation." },
  haccp: { loi: false, quoi: "Hygiène alimentaire (HACCP).",
    pourquoi: "Conseillée pour les cuisines professionnelles : l'obligation de formation pèse sur le restaurant, pas sur vous, mais beaucoup d'établissements la demandent.",
    duree: "14 heures (2 jours).", cout: "Environ 200 à 400 €.", ou: "Recherchez « HACCP » sur Mon Compte Formation." },
  electrique: { loi: false, quoi: "Habilitation électrique B0 / H0 (non électricien).",
    pourquoi: "Conseillée. Nécessaire pour entrer seul dans un local électrique : Cleaneroo ne vous confie aucune mission qui l'exige sans votre accord.",
    duree: "1 à 2 jours, recyclage tous les 3 ans.", cout: "Environ 150 à 350 €.", ou: "Recherchez « habilitation électrique B0 H0 » sur Mon Compte Formation." },
  specialise: { loi: false, quoi: "Interventions spécialisées (dégâts des eaux, logement très encombré, après décès).",
    pourquoi: "Conseillée : protection contre les risques biologiques et équipements adaptés. Les chantiers avec amiante sont exclus de Cleaneroo.",
    duree: "1 à 3 jours.", cout: "Variable.", ou: "Recherchez « bionettoyage » ou « risque biologique » sur Mon Compte Formation." },
};
const FINANCEMENT = "Financement possible : votre Compte Personnel de Formation (CPF, moncompteformation.gouv.fr) et le fonds de formation des indépendants auquel vous cotisez (FAFCEA pour les artisans, AGEFICE pour les commerçants).";

export async function pageFormation(vue, id) {
  const cat = await chargerFormations();
  const m = cat.find(x => x.id === id);
  if (!m) { location.hash = "#/compte/cleaneur"; return; }
  const g = GUIDES_FORMATION[id], t = textes(m);
  const etats = await supabase.rpc("mes_formations").then(r => r.data || [], () => []);
  const statut = (etats || []).find(e => e.module === id)?.statut;
  const loi = !!g?.loi;
  vue.innerHTML = `<section class="bloc" style="padding-top:28px"><div class="etroit">
    <a class="lien-bouton" href="#/compte/cleaneur">‹ ${tr("Mon espace Cleaneur")}</a>
    <h1>${ICONES[id] || icone("formation")} ${esc(t.titre)}</h1>
    <p><span class="tampon ${loi || g?.exigeCleaneroo ? "" : "vert"}">${tr(loi ? "Exigée par la loi" : g?.exigeCleaneroo ? "Exigée par Cleaneroo pour certaines missions" : "Conseillée, jamais obligatoire")}</span>
      ${statut === "VALIDEE" ? `<span class="tampon vert">✓ ${tr("Validée")}</span>` : ""}</p>
    ${g ? `<div class="carte"><p style="margin-top:0"><b>${tr("De quoi s'agit-il ?")}</b><br>${tr(g.quoi)}</p>
      <p><b>${tr(loi ? "Pourquoi est-elle obligatoire ?" : g.exigeCleaneroo ? "Pourquoi est-elle exigée ?" : "Pourquoi la suivre ?")}</b><br>${tr(g.pourquoi)}</p>
      <p><b>${tr("Durée")}</b> : ${tr(g.duree)}<br><b>${tr("Coût indicatif")}</b> : ${tr(g.cout)}</p>
      <p><b>${tr("Où se former ?")}</b><br>${tr(g.ou)} <a href="https://www.moncompteformation.gouv.fr" target="_blank" rel="noopener">moncompteformation.gouv.fr</a></p>
      <p class="petit" style="margin-bottom:0">${tr(FINANCEMENT)}</p></div>
      <h2 class="titre-section">${tr("Une fois formé")}</h2>
      <div class="carte"><p style="margin:0">${tr("Déposez l'attestation ou le certificat de l'organisme de formation dans « Mon dossier » (espace Cleaneur). Cleaneroo la vérifie, puis la prestation se débloque.")}</p>
        <div class="boutons" style="margin-top:12px"><a class="bouton" href="#/compte/cleaneur">${tr("Déposer mon attestation")}</a></div></div>`
    : `<div class="carte"><p style="margin-top:0">${tr("Formation Cleaneroo gratuite : une fiche à lire et un court questionnaire. Elle est conseillée, jamais obligatoire, et vous donne le badge « Formé » visible des clients.")}</p>
        <div class="boutons"><button type="button" class="bouton" data-suivre>${tr(statut === "VALIDEE" ? "Revoir la formation" : "Suivre la formation")}</button></div></div>`}
    ${blocRessources(id)}
  </div></section>`;
  traduire(vue);
  vue.querySelector("[data-suivre]")?.addEventListener("click", () => ouvrirFormation(m, statut, () => pageFormation(vue, id)));
}
