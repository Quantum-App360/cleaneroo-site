// Espace « Emploi CESU » du Cleaner (1er décembre 2026, prompt-site-espace-cesu.md, partie B).
// Le Cleaner y est salarié de particuliers, sans SIRET : gratuit pour lui, salaire versé par l'employeur par le Cesu, jamais par
// Cleaneroo. Aucun numéro de sécurité sociale, aucune coordonnée bancaire, aucune nationalité n'est demandé ni enregistré.
// Aucune direction du travail : pas d'avertissement, de pénalité, de selfie, de suivi de position, de note ni de classement.
// Visible seulement si le serveur le permet (cesu_visible : « apercu » pour la gestion et les testeurs, « inscriptions » et « public » pour tous ;
// en « inscriptions », inscription des salariés seulement, côté employeur fermé : outils/base-cesu-preinscriptions.sql).
// Routes : #/devenir-cleaneur/cesu (présentation), #/emploi-cesu (inscription en 5 écrans, puis accueil), #/emploi-cesu/compte.
// Offre, candidature, contrat, passages et récapitulatifs (parties C et D) : fonctions serveur à venir, l'espace les affiche déjà.
import { sansSiretAbsent, SANS_SIRET_ABSENT } from "./territoires.js";
import { bandeauEspace } from "./photos-rubriques.js";
import { supabase, session, deposerDocument, analyserDocument, creerCompte } from "./donnees.js";
import { chercherAdresse } from "./cartes.js";
import { REGLES, euros } from "./regles.js";
import { tr, traduire, LOCALE } from "./langue.js";
import { icone } from "./icones.js";
import { esc } from "./commun.js";
import { cesuPlancherBrutC, cesuPlancherNetC, CESU_TACHES, CESU_JOURS, CESU_MOMENTS, CESU_CHARTE, reglesDepuisServeur } from "./cesu.js";

/* ------------------------------------------------------------------ serveur */

let cacheVisible = null;
/** Le CESU existe-t-il pour ce visiteur ? (relu au plus toutes les 60 s ; faux si le serveur ne répond pas). */
export async function cesuVisible() {
  if (cacheVisible && Date.now() - cacheVisible.le < 60000) return cacheVisible.val;
  let val = false;
  try { const { data, error } = await supabase.rpc("cesu_visible"); val = !error && data === true; } catch { val = false; }
  cacheVisible = { val, le: Date.now() };
  return val;
}
let R = REGLES, etatCesu = "apercu";
async function chargerParametres() {
  try { const { data } = await supabase.rpc("cesu_parametres"); if (data) { R = reglesDepuisServeur(data); etatCesu = data.etat || "apercu"; } } catch { /* valeurs de regles.js */ }
}
const rpc = async (nom, args = {}) => { const { data, error } = await supabase.rpc(nom, args); if (error) throw new Error(error.message); return data; };

/* ------------------------------------------------------------------ textes et valeurs */

const NIVEAUX_ROMAINS = { 1: "I", 2: "II", 3: "III", 4: "IV" };
const dateAn = d => new Date(d).toLocaleDateString(LOCALE || "fr-FR", { day: "numeric", month: "long", year: "numeric" });
const moisAn = d => new Date(d).toLocaleDateString(LOCALE || "fr-FR", { month: "long", year: "numeric" });
const heures = min => { const h = Math.floor(min / 60), m = Math.round(min % 60); return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`; };
function valeurs() {
  const n = R.CESU_NIVEAU_DEFAUT;
  return { plancherBrut: euros(cesuPlancherBrutC(n, R)), plancherNet: euros(cesuPlancherNetC(n, R)), niveau: NIVEAUX_ROMAINS[n] || n,
    seuilCP: R.CESU_CP_INCLUS_MAX_H_MOIS, cp: R.CESU_CP_PCT, jourLimite: R.CESU_DECLARATION_JOUR_LIMITE, essaiMax: R.CESU_ESSAI_MAX_MOIS,
    joursVersement: R.CESU_CESUPLUS_VERSEMENT_JO, dateMaj: dateAn(R.CESU_DATE_MAJ + "T12:00:00") };
}
const t = x => tr(x).replace(/\{(\w+)\}/g, (s, k) => String(valeurs()[k] ?? s));
const lienExt = (url, texte) => `<a href="${esc(url)}" target="_blank" rel="noopener">${texte} ›</a>`;

/* État « inscriptions » (1er décembre 2026, décision de Vincent) : côté salarié ouvert à tous, côté employeur fermé.
 * On explique au salarié que la mise en relation est gratuite pour lui et on prend son inscription. */
const blocPreinscription = () => `<div class="carte cesu-preinscription">
  <p class="cesu-preinscription-titre">${icone("bouclier-coche")} <b>${tr("Inscription : la mise en relation est gratuite pour vous")}</b></p>
  <ul>
    <li>${tr("Cleaneroo vous présente des particuliers qui cherchent un(e) salarié(e) pour l'entretien régulier de leur domicile, près de chez vous.")}</li>
    <li>${tr("C'est gratuit pour vous, sans exception : la loi interdit de faire payer un service de placement à une personne qui cherche un emploi.")}</li>
    <li>${tr("Votre employeur sera le particulier : il vous déclare et vous paie par le Cesu. Cleaneroo ne prend rien sur votre salaire.")}</li>
    <li>${tr("Les premières offres arrivent bientôt. Inscrivez-vous dès maintenant : nous vous préviendrons dès qu'une offre près de chez vous correspond à votre profil.")}</li>
  </ul></div>`;
const bandeauApercu = () => etatCesu === "apercu" ? `<p class="cesu-apercu">${icone("cadenas")} ${tr("Aperçu, non visible du public")}</p>`
  : "";
const blocEtat = () => etatCesu === "inscriptions" ? blocPreinscription() : "";
const bandeauGratuit = () => `<p class="cesu-gratuit">${icone("bouclier-coche")} ${tr("Cleaneroo est gratuit pour vous. Votre salaire vous est versé par votre employeur, par le Cesu.")}</p>`;

/** Tableau « Deux façons de travailler avec Cleaneroo » (partie 10), sans recommander l'une ou l'autre. */
export function tableauDeuxFacons() {
  const lignes = [
    ["Votre statut", "À votre compte, avec un SIRET", "Salarié(e) d'un particulier"],
    ["Qui vous paie", "Le client, par carte ; virement chaque vendredi", "Votre employeur, par le Cesu"],
    ["Ce que vous gagnez", "Le prix de la mission, moins la commission ; vos cotisations sont à votre charge", "Le salaire net convenu, congés payés compris ; les cotisations sont payées par votre employeur"],
    ["Vos démarches", "SIRET, assurance, déclarations à l'Urssaf", "Aucune : votre employeur vous déclare"],
    ["Coût de Cleaneroo", "Commission sur chaque mission", "Gratuit"],
  ];
  return `<div class="cesu-tableau-boite"><table class="cesu-tableau"><thead><tr><th></th><th>${tr("Indépendant")}</th><th>${tr("Salarié(e) CESU")}</th></tr></thead>
    <tbody>${lignes.map(([a, b, c]) => `<tr><th scope="row">${tr(a)}</th><td>${tr(b)}</td><td>${tr(c)}</td></tr>`).join("")}</tbody></table></div>
    <p class="petit">${tr("Vous pouvez avoir les deux, mais pas avec le même particulier.")}</p>`;
}
const blocCharte = () => `<ol class="cesu-charte">${CESU_CHARTE.map(x => `<li>${tr(x)}</li>`).join("")}</ol>`;

/** Guide « Mes droits » (partie 10), chaque point avec son lien officiel. */
export function blocDroits() {
  const U = R.CESU_URL;
  const points = [
    ["Votre salaire", "Il est écrit dans votre contrat. Il ne peut pas être inférieur au minimum légal : {plancherBrut} brut par heure hors congés payés pour un emploi de niveau {niveau}, soit environ {plancherNet} net, congés payés compris.", U.droitTravail],
    ["Vos congés payés", "Pour un contrat de {seuilCP} heures par mois ou moins déclaré au Cesu, vos congés payés vous sont versés chaque mois : ils représentent {cp} % de votre salaire et sont déjà compris dans votre salaire net par heure.", U.cesu],
    ["Votre déclaration", "Votre employeur déclare vos heures au plus tard le {jourLimite} du mois suivant. Vos bulletins de salaire sont dans votre espace salarié sur cesu.urssaf.fr.", U.cesu],
    ["Si votre employeur est absent", "Si son absence n'est pas prévue dans votre contrat, vos heures vous restent dues.", U.absenceEmployeur],
    ["Jours fériés", "Le 1er mai est chômé et payé s'il tombe un jour où vous travaillez d'habitude. Un autre jour férié n'est travaillé que si votre contrat le prévoit ou si vous êtes d'accord par écrit.", U.tempsTravail],
    ["Période d'essai", "Elle n'existe que si elle est écrite dans votre contrat : {essaiMax} mois au plus pour un CDI.", U.essai],
    ["Cleaneroo est gratuit pour vous", "La loi interdit de faire payer un service de placement à une personne qui cherche un emploi.", U.droitTravail],
    ["Un désaccord avec votre employeur ?", "Parlez-en d'abord avec lui. Les services de renseignement en droit du travail vous informent gratuitement.", U.droitTravail],
  ];
  return `<div class="cesu-droits">${points.map(([titre, texte, url]) => `<details class="carte"><summary><b>${tr(titre)}</b></summary>
    <p>${t(texte)}</p><p class="petit">${lienExt(url, tr("Site officiel"))}</p></details>`).join("")}
    <p class="petit muet">${t("Informations générales, à jour au {dateMaj}. Elles ne remplacent pas un conseil personnalisé.")}</p></div>`;
}

/* ------------------------------------------------------------------ carte de « Devenir Cleaner » */

/** Troisième carte du choix Cleaner (mode.js), ajoutée seulement si le CESU est visible pour ce visiteur. */
export async function brancherCarteCesu(racine) {
  const boite = racine?.querySelector("[data-carte-cesu]");
  if (!boite || !(await cesuVisible())) return;
  boite.outerHTML = `<a class="carte choix-cleaneur-carte" href="#/devenir-cleaneur/cesu">${icone("document", { tuile: true })}
      <div><b>${tr("Je suis salarié(e) chez des particuliers (CESU)")}</b>
      <p class="petit">${tr("Sans SIRET : vous êtes déclaré(e) et payé(e) par votre employeur avec le CESU. Gratuit pour vous.")}</p></div>
      <span class="aller" aria-hidden="true">›</span></a>`;
  traduire(racine);
}

/** Haut de la page Devenir Cleaner (07/12/2026) : « Avec ou sans SIRET : Indépendant · Salarié(e) CESU ». Le lien CESU, dont la place
 *  est réservée pour que rien ne bouge, n'apparaît que si le CESU est visible pour ce visiteur ; sinon la ligne dit « Avec SIRET : ». */
export async function brancherLienCesu(racine) {
  const lien = racine?.querySelector("[data-lien-cesu]");
  if (!lien) return;
  if (await cesuVisible()) { lien.style.visibility = ""; return; }
  lien.remove();
  const libelle = racine.querySelector("[data-siret-libelle]");
  if (libelle) libelle.textContent = tr("Avec SIRET :");
}

/** « Mes espaces » de Mon compte : accès à l'espace Emploi CESU (ouvert ou à créer), seulement si le CESU est visible. */
export async function brancherEspaceCesu(racine) {
  const boite = racine?.querySelector("[data-espace-cesu]");
  if (!boite || !(await cesuVisible())) return;
  const d = await rpc("cesu_mon_espace").catch(() => null);
  const ouvert = !!d?.profil && d.profil.statut !== "RETIRE";
  if (boite.closest(".discret")) { boite.outerHTML = `<li><a href="${ouvert ? "#/emploi-cesu" : "#/devenir-cleaneur/cesu"}">${tr("Emploi CESU")} ›</a></li>`; traduire(racine); return; }
  const employeur = await rpc("cesu_ouvert").catch(() => false);
  const lienEmployeur = employeur ? `<a class="carte ligne-compte" href="#/emploi-cesu/employeur">${icone("equipe", { tuile: true })}
    <div class="corps"><b>${tr("Mon salarié à domicile (CESU)")}</b><p class="petit" style="margin:2px 0 0">${tr("Trouver et employer un(e) salarié(e) pour l'entretien de mon domicile.")}</p></div><span class="aller" aria-hidden="true">›</span></a>` : "";
  boite.outerHTML = lienEmployeur + `<a class="carte ligne-compte" href="${ouvert ? "#/emploi-cesu" : "#/devenir-cleaneur/cesu"}">${icone("document", { tuile: true })}
    <div class="corps"><b>${tr("Emploi CESU")}</b><p class="petit" style="margin:2px 0 0">${tr(ouvert ? "Ouvrir mon espace Emploi CESU." : "Salarié(e) chez des particuliers, sans SIRET. Gratuit pour vous.")}</p></div><span class="aller" aria-hidden="true">›</span></a>`;
  traduire(racine);
}

/* ------------------------------------------------------------------ page de présentation */

const pageAbsente = vue => { vue.innerHTML = `<section class="bloc"><div class="etroit"><h1>${tr("Page introuvable")}</h1><div class="trait-corail"></div>
  <p><a class="bouton" href="#/devenir-cleaneur">${tr("Devenir Cleaner")}</a></p></div></section>`; traduire(vue); };

export async function pageDevenirCesu(vue) {
  if (!(await cesuVisible())) return pageAbsente(vue);
  await chargerParametres();
  vue.innerHTML = `<section class="bloc"><div class="etroit">${bandeauApercu()}
    <div class="entete-photo"><h1>${tr("Salarié(e) chez des particuliers (CESU)")}</h1><div class="trait-corail"></div></div>${blocEtat()}
    <p>${tr("Sans SIRET : vous êtes déclaré(e) et payé(e) par votre employeur avec le CESU. Gratuit pour vous.")}</p>
    <div data-chemin="salarie"></div>
    <p><a class="bouton secondaire" href="#/sans-siret">${tr("Un complément de revenu, sans SIRET : simulateur et outils")} ›</a></p>
    <h2 class="titre-section">${tr("Deux façons de travailler avec Cleaneroo")}</h2>${tableauDeuxFacons()}
    <h2 class="titre-section">${tr("Charte du salarié CESU")}</h2>${blocCharte()}
    <h2 class="titre-section">${tr("Mes droits")}</h2>${blocDroits()}
    <p style="margin-top:18px"><a class="bouton" href="#/emploi-cesu${etatCesu === "inscriptions" ? "/inscription" : ""}">${tr(etatCesu === "inscriptions" ? "Je m'inscris gratuitement" : "Créer mon espace Emploi CESU")}</a></p>
  </div></section>`;
  traduire(vue);
  import("./emploi-chemin.js").then(m => m.brancherChemin(vue)).catch(() => {});   // le chemin, pas à pas (17/12/2026)
}

/* ------------------------------------------------------------------ espace du salarié */

let assistant = { etape: 1 };

export async function pageEmploiCesu(vue, sous = "") {
  const ici = location.hash;
  if (!(await cesuVisible())) return pageAbsente(vue);
  const s = await session().catch(() => null);
  if (location.hash !== ici) return;
  if (sous === "employeur") { const { pageEmployeurCesu } = await import("./emploi-cesu-parcours.js"); return pageEmployeurCesu(vue); }
  if (!s) {
    await chargerParametres();
    if (location.hash !== ici) return;
    if (etatCesu === "inscriptions" || etatCesu === "public" || sous === "inscription" || sous === "preinscription") return formulairePreinscription(vue);
    vue.innerHTML = `<section class="bloc"><div class="etroit">${bandeauApercu()}<h1>${tr("Mon espace Emploi CESU")}</h1><div class="trait-corail"></div>${blocEtat()}
      <p>${tr(etatCesu === "inscriptions" ? "Connectez-vous, ou créez votre compte, pour vous inscrire." : "Connectez-vous pour créer votre espace Emploi CESU.")}</p><p><a class="bouton" href="#/compte">${tr(etatCesu === "inscriptions" ? "Se connecter ou créer un compte" : "Se connecter")}</a></p></div></section>`;
    traduire(vue); return;
  }
  if (sous === "employeur") { const { pageEmployeurCesu } = await import("./emploi-cesu-parcours.js"); return pageEmployeurCesu(vue); }
  await rpc("cesu_rafraichir").catch(() => {});
  const [donnees] = await Promise.all([rpc("cesu_mon_espace").catch(() => null), chargerParametres()]);
  if (location.hash !== ici) return;
  if (!donnees) { vue.innerHTML = `<section class="bloc"><div class="etroit"><p class="erreur">${tr("Le service est momentanément indisponible. Réessayez dans quelques minutes.")}</p></div></section>`; traduire(vue); return; }
  const p = donnees.profil;
  if (sous === "profil" || !p || p.statut === "INCOMPLET" || p.statut === "RETIRE") {
    if (sous === "profil" && assistant.etape < 3) assistant = { etape: 3 };
    if (!p && assistant.etape > 1 && !assistant.commence) assistant = { etape: 1 };
    return ecranInscription(vue, donnees);
  }
  if (sous === "compte") return ecranCompte(vue, donnees);
  if (sous === "non-recu") { const [, , , contrat, mois] = location.hash.split("?")[0].split("/"); const { ecranNonRecu } = await import("./emploi-cesu-salaire.js"); return ecranNonRecu(vue, donnees, contrat, mois); }
  return ecranAccueil(vue, donnees);
}

const recharger = vue => pageEmploiCesu(vue, location.hash.split("/")[2] || "");

/* Inscription en 5 écrans (partie 6.1). */
function ecranInscription(vue, d) {
  const p = d.profil || {}, e = assistant.etape;
  const pas = `<p class="cesu-pas">${tr("Étape")} ${e} / 5</p>`;
  const retour = e > 1 && e < 5 ? `<button type="button" class="lien-bouton" data-precedent>‹ ${tr("Retour")}</button>` : "";
  let corps = "";
  if (e === 1) corps = `<h2>${tr("Deux façons de travailler avec Cleaneroo")}</h2>${tableauDeuxFacons()}
    <div class="cesu-choix-statut">
      <button type="button" class="bouton" data-suivant>${tr("Continuer en salarié(e) CESU")}</button>
      <a class="bouton secondaire" href="#/compte/cleaneur/independant">${tr("Je préfère travailler en indépendant")} ›</a>
    </div>`;
  else if (e === 2) {
    const etatPiece = { ACCEPTE: "Pièce d'identité vérifiée.", A_VERIFIER: "Pièce d'identité reçue : vérification en cours.", REFUSE: "Pièce d'identité refusée : envoyez-en une nouvelle." }[d.identite];
    corps = `<h2>${tr("Identité")}</h2>
    <p>${tr("Cleaneroo vérifie votre pièce d'identité. À partir de 16 ans. Aucun SIRET, aucune assurance, aucun autre document n'est demandé, sauf l'autorisation d'un parent avant 18 ans.")}</p>
    ${etatPiece ? `<p class="${d.identite === "REFUSE" ? "erreur" : "petit"}">${tr(etatPiece)}</p>` : ""}
    ${d.identite === "ACCEPTE" || d.identite === "A_VERIFIER" ? "" : `<label class="champ">${tr("Pièce d'identité (photo ou PDF, 10 Mo maximum)")}<input type="file" name="piece" accept="image/*,application/pdf"></label>`}
    ${choixAge(p.mineur ? "16" : p.majeur_certifie ? "18" : "", p.representant_legal)}
    ${champsDeclaration(p)}
    ${p.mineur || !p.majeur_certifie ? `<div data-bloc-mineur${p.mineur ? "" : " hidden"}>${["ACCEPTE", "A_VERIFIER"].includes(d.autorisation) ? `<p class="petit">${tr(d.autorisation === "ACCEPTE" ? "Autorisation parentale vérifiée." : "Autorisation parentale reçue : vérification en cours.")}</p>`
      : `<label class="champ">${tr("Autorisation écrite et signée de votre parent ou tuteur (photo ou PDF)")}<input type="file" name="autorisation" accept="image/*,application/pdf"></label>`}</div>` : ""}
    <p class="erreur" data-erreur></p><p><button type="button" class="bouton" data-suivant>${tr("Continuer")}</button></p>`;
  }
  else if (e === 3) corps = formulaireProfil(p, d.plancher_net_c);
  else if (e === 4) corps = `<h2>${tr("Charte du salarié CESU")}</h2>${blocCharte()}
    <label class="case"><input type="checkbox" name="charte" ${d.charte ? "checked" : ""}> <span>${tr("J'ai lu et j'accepte la charte du salarié CESU.")}</span></label>
    <p class="erreur" data-erreur></p><p><button type="button" class="bouton" data-suivant>${tr("Terminer")}</button></p>`;
  else corps = `<h2>${tr("Votre profil est prêt")}</h2>
    <p>${tr(etatCesu === "inscriptions" ? "Votre inscription est enregistrée. Cleaneroo vérifie votre dossier et vous préviendra dès que les premières offres près de chez vous seront publiées." : "Cleaneroo vérifie votre dossier. Vous verrez ensuite les offres d'emploi près de chez vous.")}</p>
    <p><a class="bouton" href="#/emploi-cesu">${tr("Ouvrir mon espace")}</a></p>`;
  vue.innerHTML = `<section class="bloc"><div class="etroit">${bandeauApercu()}<h1>${tr("Mon espace Emploi CESU")}</h1><div class="trait-corail"></div>${blocEtat()}
    ${p.motif && e < 5 ? `<p class="carte erreur">${tr("Votre profil doit être complété :")} ${esc(p.motif)}</p>` : ""}${pas}<form class="carte cesu-etape" novalidate>${corps}</form>${retour}${bandeauGratuit()}</div></section>`;
  traduire(vue);
  const f = vue.querySelector("form"), erreur = m => { const x = vue.querySelector("[data-erreur]"); if (x) x.textContent = tr(m); };
  vue.querySelector("[data-precedent]")?.addEventListener("click", () => { assistant.etape--; ecranInscription(vue, d); });
  if (e === 3) brancherProfil(vue, f);
  if (e === 2) brancherAge(f);
  vue.querySelector("[data-suivant]")?.addEventListener("click", async ev => {
    const b = ev.currentTarget; b.disabled = true;
    try {
      if (e === 2) {
        const age = f.age?.value || "", rep = (f.representant?.value || "").trim();
        if (!age) { erreur("Indiquez votre âge : 18 ans ou plus, ou 16-17 ans."); return; }
        if (age === "16" && rep.length < 3) { erreur("Indiquez le nom de votre parent ou tuteur."); return; }
        const decl = lireDeclaration(f, age); if (decl.erreur) { erreur(decl.erreur); return; }
        const fichier = f.piece?.files?.[0], auto = f.autorisation?.files?.[0];
        if (!fichier && !["ACCEPTE", "A_VERIFIER"].includes(d.identite)) { erreur("Ajoutez votre pièce d'identité."); return; }
        if (age === "16" && !auto && !["ACCEPTE", "A_VERIFIER"].includes(d.autorisation)) { erreur("Ajoutez l'autorisation signée de votre parent ou tuteur."); return; }
        if (fichier) { analyserDocument(await deposerDocument("identite", fichier)); d.identite = "A_VERIFIER"; }
        if (age === "16" && auto) { await deposerDocument("autorisation_parentale", auto); d.autorisation = "A_VERIFIER"; }
        await rpc("cesu_creer_profil", { p: { ...(age === "16" ? { mineur: true, representant_legal: rep } : { majeur: true, mineur: false }), sexe: decl.sexe, annee_naissance: decl.annee } });
        d.profil = { ...(d.profil || {}), sexe: decl.sexe, annee_naissance: decl.annee };
        d.profil = { ...(d.profil || {}), majeur_certifie: age === "18", mineur: age === "16", representant_legal: rep };
      }
      if (e === 4) {
        if (!f.charte.checked) { erreur("Cochez la case pour accepter la charte."); return; }
        const r = await rpc("cesu_creer_profil", { p: { charte: REGLES.CESU_VERSION_CHARTE } });
        if (r !== "ok") { erreur("Il manque des informations dans votre profil : revenez aux étapes précédentes."); return; }
      }
      assistant.etape = e + 1; assistant.commence = true;
      if (e === 4) { assistant = { etape: 5, commence: true }; }
      ecranInscription(vue, d);
    } catch (x) { erreur(x.message || "Une erreur est survenue. Réessayez."); }
    finally { b.disabled = false; }
  });
}

/* Écran 3 : « Mon profil d'emploi ». */
function formulaireProfil(p, plancherC) {
  const cr = p.creneaux || {}, taches = new Set(p.taches || []);
  const salaire = p.salaire_souhaite_c || plancherC;
  const minutes = p.minutes_souhaitees || 0;
  return `<h2>${tr("Mon profil d'emploi")}</h2>
    <div class="grille-2"><label class="champ">${tr("Code postal")}<input name="code_postal" inputmode="numeric" maxlength="5" value="${esc(p.code_postal || "")}" required></label>
      <label class="champ">${tr("Ville")}<input name="ville" maxlength="100" value="${esc(p.ville || "")}" required></label></div>
    <label class="champ">${tr("Distance maximale")}<select name="rayon_km">${[5, 10, 15, 20, 30].map(k => `<option value="${k}" ${(p.rayon_km || 10) === k ? "selected" : ""}>${k} km</option>`).join("")}</select></label>
    <fieldset class="cesu-creneaux"><legend>${tr("Jours et créneaux possibles")}</legend>
      <table><thead><tr><th></th>${CESU_MOMENTS.map(([, m]) => `<th>${tr(m)}</th>`).join("")}</tr></thead>
      <tbody>${CESU_JOURS.map(([j, nom]) => `<tr><th scope="row">${tr(nom)}</th>${CESU_MOMENTS.map(([m]) => `<td><input type="checkbox" data-creneau="${j}:${m}" aria-label="${esc(tr(nom))} ${m}" ${(cr[j] || []).includes(m) ? "checked" : ""}></td>`).join("")}</tr>`).join("")}</tbody></table></fieldset>
    <fieldset><legend>${tr("Tâches acceptées")}</legend><div class="cesu-taches">${CESU_TACHES.map(([id, nom]) => `<label class="case"><input type="checkbox" data-tache="${id}" ${taches.has(id) ? "checked" : ""}> <span>${tr(nom)}</span></label>`).join("")}</div></fieldset>
    <div class="grille-2"><label class="champ">${tr("Années d'expérience")}<input type="number" name="experience_ans" min="0" max="60" value="${Number(p.experience_ans || 0)}"></label>
      <label class="champ">${tr("J'ai des références")}<select name="a_references"><option value="false">${tr("Non")}</option><option value="true" ${p.a_references ? "selected" : ""}>${tr("Oui")}</option></select></label></div>
    <div class="grille-2"><label class="champ">${tr("Salaire net souhaité par heure (€)")}<input name="salaire" inputmode="decimal" value="${(salaire / 100).toFixed(2).replace(".", ",")}"></label>
      <label class="champ">${tr("Heures souhaitées par semaine")}<select name="minutes_souhaitees"><option value="">—</option>${Array.from({ length: 34 }, (_, i) => (i + 2) * 60).map(m => `<option value="${m}" ${minutes === m ? "selected" : ""}>${heures(m)}</option>`).join("")}</select></label></div>
    <p class="petit">${t("Au moins {plancherNet} net par heure, congés payés compris (minimum légal : {plancherBrut} brut hors congés payés, niveau {niveau}). Le salaire est convenu avec chaque employeur.")}</p>
    <label class="champ">${tr("Moyen de transport (facultatif)")}<input name="transport" maxlength="60" value="${esc(p.transport || "")}"></label>
    <label class="champ">${tr("Présentation (500 caractères)")}<textarea name="presentation" maxlength="500" rows="4">${esc(p.presentation || "")}</textarea></label>
    <p class="erreur" data-erreur></p><p><button type="button" class="bouton" data-enregistrer-profil>${tr("Continuer")}</button></p>`;
}

async function positionCommune(cp, ville) {
  try {
    const r = await fetch(`https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(ville || cp)}&postcode=${cp}&type=municipality&limit=1`);
    const f = (await r.json()).features?.[0];
    return f ? { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], nom: f.properties.city || f.properties.label } : null;
  } catch { return null; }
}

function brancherProfil(vue, f) {
  const erreur = m => { vue.querySelector("[data-erreur]").textContent = tr(m); };
  vue.querySelector("[data-enregistrer-profil]").onclick = async ev => {
    const b = ev.currentTarget;
    const cp = f.code_postal.value.trim(), ville = f.ville.value.trim();
    if (!/^[0-9]{5}$/.test(cp) || !ville) return erreur("Indiquez votre code postal et votre ville.");
    const creneaux = {};
    vue.querySelectorAll("[data-creneau]:checked").forEach(c => { const [j, m] = c.dataset.creneau.split(":"); (creneaux[j] = creneaux[j] || []).push(m); });
    if (!Object.keys(creneaux).length) return erreur("Cochez au moins un créneau.");
    const taches = [...vue.querySelectorAll("[data-tache]:checked")].map(c => c.dataset.tache);
    if (!taches.length) return erreur("Cochez au moins une tâche.");
    const salaireC = Math.round(Number(f.salaire.value.replace(",", ".").replace(/[^\d.]/g, "")) * 100);
    const plancher = cesuPlancherNetC(R.CESU_NIVEAU_DEFAUT, R);
    if (!salaireC || salaireC < plancher) return erreur(t("Le salaire doit être d'au moins {plancherNet} net par heure."));
    if (sansSiretAbsent(cp)) return erreur(SANS_SIRET_ABSENT);   // 26/12/2026 : fiche du territoire
    b.disabled = true;
    try {
      const pos = await positionCommune(cp, ville);
      const r = await rpc("cesu_creer_profil", { p: { code_postal: cp, ville: pos?.nom || ville, lat: pos?.lat ?? null, lon: pos?.lon ?? null,
        rayon_km: Number(f.rayon_km.value), creneaux, taches, experience_ans: Math.max(0, Math.min(60, Number(f.experience_ans.value) || 0)),
        a_references: f.a_references.value === "true", salaire_souhaite_c: salaireC, minutes_souhaitees: Number(f.minutes_souhaitees.value) || null,
        transport: f.transport.value.trim(), presentation: f.presentation.value.trim() } });
      if (r === "sous_plancher") return erreur(t("Le salaire doit être d'au moins {plancherNet} net par heure."));
      if (location.hash.startsWith("#/emploi-cesu/profil") && r === "ok") { location.hash = "#/emploi-cesu/compte"; return; }
      assistant.etape = 4; assistant.commence = true;
      recharger(vue);
    } catch (x) { erreur(x.message); }
    finally { b.disabled = false; }
  };
}

/* Accueil de l'espace (partie 6.2), blocs dans l'ordre du prompt. */
async function ecranAccueil(vue, d) {
  const p = d.profil, valide = p.statut === "VALIDE";
  const offres = valide ? await rpc("cesu_offres_proches").catch(() => []) : [];
  const parcours = await import("./emploi-cesu-parcours.js").catch(() => null);
  const T = await import("./emploi-tese-employeur.js").catch(() => null);
  const offresTese = valide && p.accepte_tese && !p.mineur ? await rpc("tese_offres_proches").catch(() => []) : [];
  const contrats = (d.contrats || []).filter(c => c.statut === "EN_COURS" || c.statut === "SUIVI_ARRETE");
  const aFaire = [];
  if (!valide) aFaire.push(p.motif ? `${tr("Votre profil doit être complété :")} ${esc(p.motif)} <a href="#/emploi-cesu/profil">${tr("Modifier mon profil")} ›</a>`
    : d.identite === "REFUSE" ? `${tr("Pièce d'identité refusée : envoyez-en une nouvelle.")}` : tr("Votre profil est en cours de vérification par Cleaneroo."));
  if ((d.contrats || []).some(c => c.statut === "A_SIGNER")) aFaire.push(tr("Un contrat de travail attend votre signature."));
  if (!p.sexe || !p.annee_naissance) aFaire.push(`<form class="cesu-decl" data-form-decl novalidate>${tr("Complétez votre profil :")}${champsDeclaration(p)}
    <p class="erreur" data-erreur-decl></p><button type="submit" class="bouton petit-bouton">${tr("Enregistrer")}</button></form>`);
  if (p.mineur && !["ACCEPTE", "A_VERIFIER"].includes(d.autorisation)) aFaire.push(`${tr(d.autorisation === "REFUSE" ? "Autorisation parentale refusée : envoyez-en une nouvelle." : "Déposez l'autorisation écrite de votre parent ou tuteur.")} <a href="#/emploi-cesu/profil">${tr("Mon profil")} ›</a>`);
  const JOURS = Object.fromEntries(CESU_JOURS), TACHES = Object.fromEntries(CESU_TACHES);
  const P = parcours, nOffres = offres.filter(o => !o.deja_candidat).length + (offresTese || []).filter(o => !o.deja_candidat).length;
  const panneau = (id, html) => `<div class="czp" data-onglet-panneau="${id}"${id === "aujourdhui" ? "" : " hidden"}>${html}</div>`;
  const listeOffres = etatCesu === "inscriptions" ? `<p class="czp-vide">${tr("Les premières offres arrivent bientôt : nous vous préviendrons dès qu'une offre près de chez vous correspond à votre profil.")}</p>`
      : !valide ? `<p class="czp-vide">${tr("Les offres s'affichent dès que votre profil est validé.")}</p>`
      : offres.length ? `<div class="cesu-offres">${offres.map(o => `<div class="carte"><b>${esc(o.ville)}</b> <span class="petit">${esc(o.code_postal)}${o.km != null ? ` · ${o.km} km` : ""}</span>
          <p>${heures(o.minutes_semaine)} ${tr(o.rythme === "quinzaine" ? "une semaine sur deux" : "par semaine")} · ${euros(o.salaire_propose_c)} ${tr("net par heure")}</p>
          <p class="petit">${Object.keys(o.creneaux || {}).map(j => tr(JOURS[j] || j)).join(", ")}${o.taches?.length ? ` · ${o.taches.map(x => tr(TACHES[x] || x)).join(", ")}` : ""}
          ${o.debut_souhaite ? ` · ${tr("à partir du")} ${dateAn(o.debut_souhaite)}` : ""}</p>
          ${P ? P.simulateur(o, d) : ""}
          ${o.deja_candidat ? `<p class="petit muet">${tr("Candidature envoyée.")}</p>` : `<button class="bouton plein" data-candidater="${o.id}" data-salaire="${o.salaire_propose_c}">${tr("Je suis intéressé(e)")}</button>`}</div>`).join("")}</div>`
      : `<p class="czp-vide">${tr("Aucune offre près de chez vous pour l'instant.")}</p>`;
  const listeTese = T && valide && (offresTese || []).length ? T.offresTeseSalarie(offresTese, true) : "";
  vue.innerHTML = `<section class="bloc cz-page cz-page-nuit"><div class="etroit">${bandeauApercu()}
    ${P ? P.herosSalarie(d) : ""}
    <div data-chemin="salarie"></div>
    ${P ? P.ongletsEspace([["aujourdhui", "Aujourd'hui", aFaire.length], ["planning", "Planning"], ["offres", "Offres", nOffres], ["salaires", "Salaires et droits"]], "aujourdhui") : ""}
    ${panneau("aujourdhui", `${blocEtat()}${P ? P.blocPilote() : ""}<div data-remplacements-salarie></div><div data-tese-choix></div>
      ${aFaire.length ? `<h2 class="czp-titre">${tr("À faire")}</h2><ul class="czp-liste czp-afaire">${aFaire.map(x => `<li>${x}</li>`).join("")}</ul>` : ""}
      ${P ? P.blocsSalarie(d, "aujourdhui") : ""}
      <h2 class="czp-titre">${tr("Mes employeurs")}</h2>
      ${contrats.length ? `<ul class="czp-liste">${contrats.map(c => `<li><b>${esc(c.dispositif === "TESE" ? c.entreprise_nom || "" : c.employeur || "")}</b><span>${c.dispositif === "TESE" && T ? `${T.contratTexte(c)} · ` : ""}${heures(c.minutes_semaine)} ${tr(c.rythme === "quinzaine" ? "une semaine sur deux" : "par semaine")} · ${euros(c.salaire_net_c)} ${tr(c.dispositif === "TESE" ? "brut par heure" : "net par heure")}</span>
        <span class="petit">${c.fin_essai ? `${tr("Fin de la période d'essai :")} ${dateAn(c.fin_essai)}` : ""}</span>
        ${c.statut === "EN_COURS" && P ? `<button class="lien-bouton" data-ouvrir-fin>${tr("Mettre fin au contrat")}</button><div class="czf-boite" data-boite-fin hidden>${c.dispositif === "TESE" ? P.finTese(c) : P.guideFin(c, "salarie")}</div>` : ""}</li>`).join("")}</ul>` : `<p class="czp-vide">${tr("Aucun employeur pour l'instant.")}</p>`}
      <p class="czs-compte"><a href="#/emploi-cesu/compte">${tr("Mon compte et mon profil")} ›</a></p>`)}
    ${panneau("planning", P ? (P.blocsSalarie(d, "planning") || "") + ((d.contrats || []).some(c => c.statut === "EN_COURS") ? P.blocAgenda() : "") : "")}
    ${panneau("offres", `${P ? P.blocsSalarie(d, "candidatures") : ""}<h2 class="czp-titre">${tr("Offres près de chez vous")}</h2>${listeOffres}${listeTese}`)}
    ${panneau("salaires", `<h2 class="czp-titre">${tr("Mes relevés")}</h2>${blocSalaires(d, P)}${P ? P.blocDocuments(d.mois || [], "salarie") : ""}${bandeauGratuit()}<h2 class="czp-titre">${tr("Mes droits")}</h2>${blocDroits()}`)}
  </div></section>`;
  traduire(vue);
  import("./emploi-chemin.js").then(m => m.brancherChemin(vue)).catch(() => {});   // le chemin, pas à pas (17/12/2026)
  brancherSalaires(vue, d);
  parcours?.brancherSalarie(vue, d, () => recharger(vue));
  const fd = vue.querySelector("[data-form-decl]");
  if (fd) fd.onsubmit = async e => {
    e.preventDefault();
    const err = fd.querySelector("[data-erreur-decl]"), decl = lireDeclaration(fd, p.mineur ? "16" : "18");
    if (decl.erreur) { err.textContent = tr(decl.erreur); return; }
    const b = fd.querySelector("button"); b.disabled = true;
    try { const r = await rpc("cesu_creer_profil", { p: { sexe: decl.sexe, annee_naissance: decl.annee } });
      if (r === "sexe" || r === "annee") throw new Error(tr("Vérifiez votre réponse.")); recharger(vue); }
    catch (x) { b.disabled = false; err.textContent = x.message || tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."); }
  };
  parcours?.brancherOnglets(vue, "cleaneroo-cesu-onglet-salarie");
  import("./emploi-tese.js").then(m => m.brancherChoixTese(vue)).catch(() => {});
}

function blocSalaires(d, P = null) {
  return `${P?.relevesSalarie ? P.relevesSalarie(d) : ""}
    <p class="petit">${lienExt(R.CESU_URL.cesu, tr("Mon espace salarié Cesu (bulletins de salaire)"))}</p>
    <details class="carte cesu-non-recu"><summary>${tr("Je n'ai pas reçu mon salaire")}</summary>
      <p>${t("Votre employeur déclare vos heures au plus tard le {jourLimite} du mois suivant. Avec Cesu+, le salaire est versé au plus tard le {joursVersement}e jour ouvré après sa déclaration. Parlez-en d'abord avec votre employeur.")}</p>
      <p class="petit">${tr("Cleaneroo ne verse, n'avance ni ne garantit aucun salaire. Votre employeur est prévenu le jour même, ses nouvelles offres sont suspendues jusqu'à votre confirmation, et l'équipe Cleaneroo suit votre dossier.")}</p>
      <label class="champ">${tr("Précisez (facultatif)")}<textarea data-texte-signalement maxlength="1000" rows="3"></textarea></label>
      <button type="button" class="bouton" data-signaler>${tr("Envoyer le signalement")}</button> <span class="petit" data-retour-signalement></span></details>`;
}
function brancherSalaires(vue, d) {
  vue.querySelectorAll("[data-ouvrir-non-recu]").forEach(x => x.onclick = () => { const det = vue.querySelector(".cesu-non-recu"); if (det) { det.open = true; det.scrollIntoView({ behavior: "smooth", block: "center" }); } });
  const b = vue.querySelector("[data-signaler]");
  if (!b) return;
  b.onclick = async () => {
    b.disabled = true;
    const contrat = (d.contrats || []).find(c => c.statut === "EN_COURS")?.id || null;
    try { await rpc("cesu_signaler", { p_type: "salaire_non_recu", p_contrat: contrat, p_texte: vue.querySelector("[data-texte-signalement]").value.trim() });
      vue.querySelector("[data-retour-signalement]").textContent = tr("Signalement envoyé."); }
    catch (x) { vue.querySelector("[data-retour-signalement]").textContent = x.message; b.disabled = false; }
  };
}

/* Mon compte (partie 6.5). */
function ecranCompte(vue, d) {
  const recos = d.recommandations || [];
  vue.innerHTML = `<section class="bloc"><div class="etroit">${bandeauApercu()}
    <div class="cesu-entete"><h1>${tr("Mon compte")}</h1><a class="lien-bouton" href="#/emploi-cesu">‹ ${tr("Mon espace Emploi CESU")}</a></div><div class="trait-corail"></div>${blocEtat()}
    <ul class="liste-compte-app cesu-compte">
      <li><a href="#/emploi-cesu/profil">${icone("cleaneurs")}<span>${tr("Mon profil d'emploi")}</span><i aria-hidden="true">›</i></a></li>
      <li><a href="#/emploi-cesu">${icone("equipe")}<span>${tr("Mes employeurs et contrats")}</span><i aria-hidden="true">›</i></a></li>
      <li><a href="#/devenir-cleaneur/cesu">${icone("document")}<span>${tr("Mes droits et charte")}</span><i aria-hidden="true">›</i></a></li>
      <li><a href="#/creer-micro-entreprise">${icone("outil")}<span>${tr("Travailler aussi à mon compte")}</span><i aria-hidden="true">›</i></a></li>
    </ul>
    <h2 class="titre-section">${tr("Mes documents")}</h2>
    <p class="petit">${tr("Vos contrats et avenants signés s'afficheront ici, en PDF.")}</p>
    <h2 class="titre-section">${tr("Mes recommandations")}</h2>
    ${recos.length ? recos.map(r => `<div class="carte"><p>« ${esc(r.texte)} »</p><p class="petit">${esc(r.employeur || "")} · ${dateAn(r.cree_le)}</p>
      <label class="case"><input type="checkbox" data-reco="${r.id}" ${r.visible ? "checked" : ""}> <span>${tr("Afficher sur mon profil")}</span></label></div>`).join("")
      : `<p class="petit">${tr("Vos employeurs pourront vous écrire une recommandation après un mois. Vous choisirez de l'afficher ou non.")}</p>`}
    <h2 class="titre-section">${tr("Supprimer mon espace Emploi CESU")}</h2>
    <p class="petit">${tr("Le reste de votre compte Cleaneroo n'est pas touché. Un contrat signé reste consultable par votre employeur.")}</p>
    <button type="button" class="bouton danger" data-supprimer>${tr("Supprimer mon espace Emploi CESU")}</button>
    ${bandeauGratuit()}</div></section>`;
  traduire(vue);
  vue.querySelectorAll("[data-reco]").forEach(c => c.onchange = () => rpc("cesu_recommandation_visible", { p_id: c.dataset.reco, p_visible: c.checked }).catch(() => { c.checked = !c.checked; }));
  vue.querySelector("[data-supprimer]").onclick = async () => {
    if (!confirm(tr("Supprimer votre espace Emploi CESU ?"))) return;
    await rpc("cesu_supprimer_profil").catch(() => null);
    assistant = { etape: 1 };
    location.hash = "#/devenir-cleaneur/cesu";
  };
}

/* Âge (17/12/2026, décision de Michael) : CESU dès 16 ans, TESE dès 18 ans. De 16 à 17 ans : nom du représentant légal et son autorisation
 * écrite (vérifiée par Cleaneroo avant la validation du profil). L'employeur reste seul responsable des règles applicables aux mineurs. */
function choixAge(valeur, representant) {
  return `<fieldset class="cesu-age"><legend>${tr("Votre âge")}</legend>
    <label class="case"><input type="radio" name="age" value="18"${valeur === "18" ? " checked" : ""}> <span>${tr("J'ai 18 ans ou plus.")}</span></label>
    <label class="case"><input type="radio" name="age" value="16"${valeur === "16" ? " checked" : ""}> <span>${tr("J'ai 16 ou 17 ans.")}</span></label>
    <div data-age-mineur${valeur === "16" ? "" : " hidden"}>
      <label class="champ"><span>${tr("Nom et lien de votre parent ou tuteur (exemple : Marie Martin, mère)")}</span><input name="representant" maxlength="160" value="${esc(representant || "")}"></label>
      <p class="petit">${tr("Avant 18 ans, il faut l'autorisation écrite et signée de votre parent ou tuteur, à déposer dans votre espace. Vous ne travaillez jamais entre 22 h et 6 h. Le TESE (employeurs professionnels) est réservé aux 18 ans et plus.")}</p>
    </div></fieldset>`;
}
/* Sexe et année de naissance (17/12/2026, décision de Michael) : demandés pour la déclaration annuelle obligatoire au préfet
 * (activité de placement, R5323-8), expliqués par le petit « i ». Jamais montrés aux employeurs. */
function champsDeclaration(p = {}) {
  const an = new Date().getFullYear();
  return `<fieldset class="cesu-age"><legend data-glossaire-terme="sexe">${tr("Sexe")}</legend>
    <label class="case"><input type="radio" name="sexe" value="F"${p.sexe === "F" ? " checked" : ""}> <span>${tr("Femme")}</span></label>
    <label class="case"><input type="radio" name="sexe" value="H"${p.sexe === "H" ? " checked" : ""}> <span>${tr("Homme")}</span></label></fieldset>
    <label class="champ"><span data-glossaire-terme="naissance">${tr("Année de naissance")}</span><input name="annee_naissance" type="number" inputmode="numeric" min="1920" max="${an - 16}" placeholder="${an - 30}" value="${p.annee_naissance || ""}"></label>
    <p class="petit muet">${tr("Utilisés seulement pour une déclaration obligatoire ; jamais montrés aux employeurs.")}</p>`;
}
function lireDeclaration(f, age) {
  const sexe = f.querySelector("[name=sexe]:checked")?.value || "", annee = Number(f.annee_naissance?.value || 0), an = new Date().getFullYear();
  if (!sexe) return { erreur: "Indiquez si vous êtes une femme ou un homme." };
  if (!annee || annee < 1920 || annee > an - 16) return { erreur: "Indiquez votre année de naissance (4 chiffres)." };
  if (age === "18" && an - annee < 18) return { erreur: "Votre année de naissance ne correspond pas à 18 ans ou plus." };
  if (age === "16" && (an - annee < 16 || an - annee > 18)) return { erreur: "Votre année de naissance ne correspond pas à 16 ou 17 ans." };
  return { sexe, annee };
}
function brancherAge(f) {
  const maj = () => {
    const mineur = f.age?.value === "16";
    f.querySelector("[data-age-mineur]")?.toggleAttribute("hidden", !mineur);
    f.closest("section")?.querySelector("[data-bloc-mineur]")?.toggleAttribute("hidden", !mineur);
    if (f.tese) { f.tese.disabled = mineur; if (mineur) f.tese.checked = false; }
  };
  f.querySelectorAll("[name=age]").forEach(x => x.addEventListener("change", maj)); maj();
}

/* ------------------------------------------------------------------ inscription d'un visiteur (02/12/2026, demande de Vincent) */
// « Je m'inscris gratuitement » mène directement ici : prénom, nom, téléphone, e-mail, mot de passe, ville et zone de travail,
// majorité et charte. Le compte est créé avec ces informations ; l'e-mail doit être confirmé (code à 6 chiffres ou lien), puis le salarié
// arrive dans son espace Emploi CESU pour terminer son profil (pièce d'identité, tâches, créneaux). Le profil d'emploi est créé côté serveur
// par le déclencheur apres_inscription_zcesu, qui refait les contrôles. Jamais de numéro de sécurité sociale, d'IBAN ni de nationalité.
const RAYONS_CESU = [5, 10, 15, 20, 30, 50];
const emailJetableCesu = e => /@(yopmail|mailinator|guerrillamail|10minutemail|trashmail|tempmail|temp-mail|jetable|maildrop|getnada|dispostable)\./i.test(e);
const teseDemande = () => { try { return sessionStorage.getItem("cleaneroo-tese-cleaner") === "1"; } catch { return false; } };

function formulairePreinscription(vue) {
  window.scrollTo(0, 0);
  vue.innerHTML = `<section class="bloc"><div class="etroit">${bandeauApercu()}<h1>${tr("Inscription Emploi CESU")}</h1><div class="trait-corail"></div>
    <p>${tr("Gratuit pour vous, sans exception. 2 minutes : nous vous préviendrons dès qu'une offre près de chez vous correspond à votre profil.")}</p>
    <form class="carte cesu-preinscription-form" data-preinscription novalidate>
      <div class="cesu-deux"><label class="champ"><span>${tr("Prénom")}</span><input name="prenom" autocomplete="given-name" maxlength="80" required></label>
        <label class="champ"><span>${tr("Nom")}</span><input name="nom" autocomplete="family-name" maxlength="80" required></label></div>
      <label class="champ"><span>${tr("Téléphone mobile")}</span><input name="telephone" type="tel" autocomplete="tel" inputmode="tel" placeholder="06 12 34 56 78" required></label>
      <label class="champ"><span>${tr("E-mail")}</span><input name="email" type="email" autocomplete="email" required></label>
      <label class="champ"><span>${tr("Mot de passe (10 caractères minimum)")}</span><input name="mdp" type="password" autocomplete="new-password" minlength="10" required></label>
      <div class="cesu-deux"><label class="champ"><span>${tr("Code postal")}</span><input name="cp" inputmode="numeric" autocomplete="postal-code" maxlength="5" pattern="[0-9]{5}" required></label>
        <label class="champ"><span>${tr("Ville")}</span><input name="ville" autocomplete="address-level2" maxlength="100" required></label></div>
      <fieldset class="cesu-rayon"><legend>${tr("Je peux travailler jusqu'à")}</legend>
        <div class="pastilles-km">${RAYONS_CESU.map(k => `<label><input type="radio" name="rayon" value="${k}"${k === 15 ? " checked" : ""}><span>${k} km</span></label>`).join("")}</div>
        <p class="petit">${tr("autour de chez moi.")}</p></fieldset>
      ${choixAge("", "")}
      <label class="case"><input type="checkbox" name="tese"${teseDemande() ? " checked" : ""}> <span>${tr(REGLES.TESE_OUVERT ? "J'accepte aussi d'être employé par des professionnels (hôtels, campings, conciergeries) avec le TESE." : "J'accepte aussi d'être employé par des professionnels (hôtels, campings, conciergeries) avec le TESE, dès son ouverture.")} <a href="#/emploi-tese">${tr("En savoir plus")}</a></span></label>
      <label class="champ"><span>${tr("Comment avez-vous connu Cleaneroo ?")}</span><select name="connuPar" required>
        <option value="">${tr("Choisissez une réponse")}</option>${REGLES.CONNU_PAR.map(([v, t]) => `<option value="${v}">${tr(t)}</option>`).join("")}</select></label>
      <label class="champ" data-connu-precision hidden><span>${tr("Précisez")}</span><input name="connuPrecision" maxlength="${REGLES.CONNU_PAR_PRECISION_MAX}" autocomplete="off"></label>
      <label class="case"><input type="checkbox" name="charte" required> <span>${tr("J'accepte la charte du salarié CESU :")}</span></label>
      <ol class="cesu-charte-courte">${CESU_CHARTE.map(l => `<li>${tr(l)}</li>`).join("")}</ol>
      <p class="erreur" data-erreur hidden></p>
      <button type="submit" class="bouton plein">${tr("Valider mon inscription")}</button>
      <p class="petit">${tr("Vous recevrez un e-mail pour confirmer votre adresse.")} ${tr("Déjà un compte ?")} <a href="#/compte">${tr("Se connecter")}</a></p>
    </form>
    <p class="petit muet">${icone("cadenas")} ${tr("Cleaneroo ne vous demandera jamais votre numéro de sécurité sociale ni vos coordonnées bancaires.")}</p>
  </div></section>`;
  traduire(vue);
  const f = vue.querySelector("[data-preinscription]"), err = vue.querySelector("[data-erreur]");
  f.cp.oninput = () => { f.cp.value = f.cp.value.replace(/\D/g, "").slice(0, 5); };
  brancherAge(f);
  f.connuPar.onchange = () => { const l = vue.querySelector("[data-connu-precision]"); l.hidden = f.connuPar.value !== "autre"; if (!l.hidden) f.connuPrecision.focus(); };
  const dire = t => { err.hidden = false; err.textContent = tr(t); err.scrollIntoView({ block: "center", behavior: "smooth" }); };
  f.onsubmit = async e => {
    e.preventDefault(); err.hidden = true;
    const v = n => (f[n].value || "").trim();
    const tel = v("telephone").replace(/[^0-9+]/g, "");
    if (!v("prenom") || !v("nom")) return dire("Indiquez votre prénom et votre nom.");
    if (!/^(\+33|0)[67]\d{8}$/.test(tel)) return dire("Indiquez un numéro de mobile valide (06 ou 07).");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v("email"))) return dire("Indiquez une adresse e-mail valide.");
    if (emailJetableCesu(v("email"))) return dire("Les adresses e-mail jetables ne sont pas acceptées.");
    if (f.mdp.value.length < 10) return dire("Le mot de passe doit faire au moins 10 caractères.");
    if (!/^\d{5}$/.test(v("cp")) || !v("ville")) return dire("Indiquez votre code postal et votre ville.");
    if (sansSiretAbsent(v("cp"))) return dire(SANS_SIRET_ABSENT);   // 26/12/2026 : fiche du territoire
    const age = f.age.value, rep = (f.representant?.value || "").trim();
    if (!age) return dire("Indiquez votre âge : 18 ans ou plus, ou 16-17 ans.");
    if (age === "16" && rep.length < 3) return dire("Indiquez le nom de votre parent ou tuteur.");
    if (!REGLES.CONNU_PAR.some(([k]) => k === f.connuPar.value)) return dire("Dites-nous comment vous avez connu Cleaneroo.");
    if (f.connuPar.value === "autre" && v("connuPrecision").length < 2) return dire("Précisez comment vous avez connu Cleaneroo.");
    if (!f.charte.checked) return dire("Acceptez la charte du salarié CESU pour continuer.");
    const b = f.querySelector("button[type=submit]"); b.disabled = true;
    const pos = await chercherAdresse(`${v("cp")} ${v("ville")}`, v("cp")).catch(() => null);
    const rayon = Number(f.rayon.value) || 15;
    try {
      const r = await creerCompte({ email: v("email"), mdp: f.mdp.value, statuts: ["particulier"], prenom: v("prenom"), nom: v("nom"), telephone: tel,
        codePostal: v("cp"), ville: pos?.ville || v("ville"), redirection: "emploi-cesu",
        connuPar: f.connuPar.value, connuPrecision: f.connuPar.value === "autre" ? v("connuPrecision").slice(0, REGLES.CONNU_PAR_PRECISION_MAX) : "",
        cesu: { code_postal: v("cp"), ville: pos?.ville || v("ville"), lat: pos?.lat ?? null, lon: pos?.lon ?? null, rayon_km: rayon, majeur: age === "18", mineur: age === "16", representant_legal: age === "16" ? rep : "", charte: REGLES.CESU_VERSION_CHARTE, tese: age === "18" && !!f.tese.checked } });
      const { ecranConfirmerEmail } = await import("./compte.js");
      if (r === "connecte") { location.hash = "#/emploi-cesu"; return; }
      if (r === "existe") { b.disabled = false; return dire("Cette adresse e-mail a déjà un compte Cleaneroo : connectez-vous, puis ouvrez l'espace Emploi CESU."); }
      ecranConfirmerEmail(vue, v("email"), "client", "emploi-cesu");
    } catch (x) {
      b.disabled = false;
      dire(/password/i.test(x.message) ? "Ce mot de passe est trop simple : choisissez-en un autre." : /rate|limit/i.test(x.message) ? "Trop d'essais : réessayez dans quelques minutes." : "Le service est momentanément indisponible. Réessayez dans quelques minutes.");
    }
  };
}
