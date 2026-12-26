// Inscription des Cleaners (1er décembre 2026, claude/inscription-cleaners-cahier-des-charges.md, lot I-1).
// Page #/devenir-cleaneur/inscription[/independant|/societe], en 3 étapes : 1. votre entreprise (SIRET qui remplit la raison sociale et
// l'adresse depuis le registre officiel de l'État), 2. vous, 3. votre compte (e-mail, mot de passe, conditions).
// Décisions de Vincent (01/12/2026) : SIRET, raison sociale, adresse, téléphone, e-mail et mot de passe obligatoires ; un indépendant
// dont l'entreprise est en cours de création peut se pré-inscrire, mais ne peut pas recevoir de missions tant que son SIRET n'est pas
// actif ; l'adresse du registre reste modifiable, l'écart est signalé au back-office.
// 26/12/2026 (validé par Michael, plan de recrutement) : indépendants en 2 étapes courtes. 1. vous (SIRET tout de suite, plus tard ou en
// création), 2. votre compte. La raison sociale et l'adresse viennent du registre dès que le SIRET est donné ; le reste se complète dans
// « Mon dossier » (dossier-guide.js). Aucun contrôle retiré : sans SIRET vérifié et dossier validé, aucune mission. Sociétés : 3 étapes, inchangé.
// Rien n'est jamais demandé ici : IBAN (Stripe), numéro de sécurité sociale, nationalité.
// Le serveur refait les contrôles (déclencheur apres_inscription_zentreprise, outils/base-inscription-cleaners.sql) et prévient la gestion.
import { supabase, session, creerCompte, garderInscription } from "./donnees.js";
import { REGLES, sirenSiretValide } from "./regles.js";
import { tr, traduire, LOCALE } from "./langue.js";
import { icone } from "./icones.js";
import { esc } from "./commun.js";
import { consulterEntreprise, comparerTitulaire } from "./siret-officiel.js";
import { champCodeParrain, oublierCodeParrain } from "./parrainage.js";
import { chercherAdresse } from "./cartes.js";
import { compterEtapeInscription } from "./compteur.js";
import { curseurZoneHtml, brancherCurseurZone } from "./zone-km.js";

const CLE = "cleaneroo-inscription-cleaner";
const QUALITES = ["Gérant(e)", "Président(e)", "Directeur(rice) général(e)", "Responsable d'exploitation", "Associé(e)", "Autre"];
const MDP_MIN = 10;

/** Ce qui a été saisi, gardé 1 h sur l'appareil (jamais le mot de passe). */
let etat = null;
const nouvelEtat = type => ({ type, etape: type ? 1 : 0, enCreation: false, siretPlusTard: false, siret: "", raisonSociale: "", rue: "", cpEntreprise: "", communeEntreprise: "",
  adresseRegistre: "", qualite: "", civilite: "", prenom: "", nom: "", telephone: "", cp: "", ville: "", email: "", connuPar: "", connuPrecision: "", zoneKm: REGLES.ZONE_KM_DEFAUT, le: Date.now() });
function charger(type) {
  try { const x = JSON.parse(localStorage.getItem(CLE) || "null"); if (x && Date.now() - x.le < 3600e3) return { ...nouvelEtat(type), ...x, type: type || x.type, etape: type && x.type !== type ? 1 : x.etape }; } catch { /* rien */ }
  return nouvelEtat(type);
}
const sauver = () => { try { localStorage.setItem(CLE, JSON.stringify({ ...etat, fiche: undefined, entreprise: undefined, le: Date.now() })); } catch { /* rien */ } };
const oublier = () => { try { localStorage.removeItem(CLE); } catch { /* rien */ } };

/** Résultat du contrôle du SIRET : [classe, message, bloquant]. */
function messageControle(c) {
  if (!c) return null;
  if (c.etat === "invalide") return ["erreur", "Ce numéro n'est pas un SIRET valable : vérifiez les 14 chiffres.", true];
  if (c.etat === "introuvable") return ["erreur", "Ce SIRET n'existe pas dans le registre officiel des entreprises.", true];
  if (c.etat === "doublon") return ["erreur", "Ce SIRET est déjà inscrit chez Cleaneroo. Connectez-vous avec le compte qui l'utilise.", true];
  if (c.etat === "indisponible") return ["note", "Le registre officiel ne répond pas pour l'instant : complétez à la main, Cleaneroo vérifiera votre SIRET.", false];
  if (c.etat === "ok" && !c.fiche.active) return ["erreur", "Cette entreprise ou cet établissement est fermé dans le registre officiel.", true];
  if (c.etat === "ok") return ["ok", null, false];
  return null;
}

/* ------------------------------------------------------------------ page */

export async function pageInscriptionCleaner(vue, type = "") {
  const s = await session().catch(() => null);
  if (s) {
    vue.innerHTML = `<section class="bloc"><div class="etroit">${entete(false)}
      <div class="carte ic-carte"><p>${tr("Vous êtes déjà connecté à Cleaneroo. Ajoutez l'espace Cleaner à votre compte : vos informations sont reprises.")}</p>
      <p><a class="bouton" href="#/espace/cleaneur">${tr("Ajouter l'espace Cleaner")}</a></p></div></div></section>`;
    traduire(vue); return;
  }
  etat = charger(["independant", "societe"].includes(type) ? type : "");
  rendre(vue);
}

function entete(complet = true) {
  return `<div class="ic-entete entete-photo">
    <p class="ic-surtitre">${tr("Inscription des Cleaners")}</p>
    <h1>${tr("Rejoignez les Cleaners Cleaneroo")}</h1>
    ${complet ? `<ul class="ic-atouts">
      <li>${icone("position")} ${tr("Des missions près de chez vous")}</li>
      <li>${icone("paiement")} ${tr("Paiement sécurisé chaque semaine")}</li>
      <li>${icone("horloge")} ${tr(etat?.type === "societe" ? "Inscription en 3 minutes" : "Inscription en 2 minutes")}</li></ul>` : ""}</div>`;
}

function progression() {
  const court = etat.type === "independant", noms = court ? ["Vous", "Votre compte"] : ["Votre entreprise", "Vous", "Votre compte"], ici = court && etat.etape === 3 ? 2 : etat.etape;
  return `<ol class="ic-progression" aria-label="${esc(tr("Étapes de l'inscription"))}">${noms.map((n, i) => `<li class="${ici > i + 1 ? "faite" : ici === i + 1 ? "en-cours" : ""}"
    ${ici === i + 1 ? 'aria-current="step"' : ""}><span>${ici > i + 1 ? "✓" : i + 1}</span>${tr(n)}</li>`).join("")}</ol>`;
}

function rendre(vue) {
  if (etat.type === "independant" && etat.etape === 2) etat.etape = 1;   // ancienne saisie gardée sur l'appareil
  if (etat.etape === 1) compterEtapeInscription(1); if (etat.etape === 3) compterEtapeInscription(2);
  const corps = etat.etape === 0 ? etapeChoix() : etat.type === "independant" && etat.etape === 1 ? etapeCourte() : etat.etape === 1 ? etapeEntreprise() : etat.etape === 2 ? etapeVous() : etapeCompte();
  vue.innerHTML = `<section class="bloc ic-page"><div class="etroit">${entete(etat.etape <= 1)}
    ${etat.etape ? `<div class="ic-type"><span>${tr(etat.type === "societe" ? "Société de nettoyage" : "Cleaner indépendant")}</span>
      <button type="button" class="lien-bouton" data-changer-type>${tr("Changer")}</button></div>${progression()}` : ""}
    <form class="carte ic-carte" novalidate>${corps}</form>
    <p class="petit muet ic-pied">${icone("cadenas")} ${tr("Cleaneroo ne vous demandera jamais votre numéro de sécurité sociale. Vos coordonnées bancaires sont saisies plus tard chez Stripe, notre prestataire de paiement, au moment d'activer vos versements.")}</p>
  </div></section>`;
  traduire(vue);
  brancher(vue);
  if (etat.etape) vue.querySelector(".ic-carte input:not([type=hidden]):not([type=checkbox]):not([type=radio])")?.focus({ preventScroll: true });
}

/* Étape 0 : choix du statut. La carte CESU n'apparaît que si le service est visible pour ce visiteur (aperçu : gestion). */
function etapeChoix() {
  return `<h2>${tr("Vous êtes :")}</h2>
    <div class="ic-choix">
      <button type="button" class="ic-statut" data-type="independant">${icone("cleaneurs", { tuile: true })}
        <span><b>${tr("Cleaner indépendant")}</b><small>${tr("Micro-entreprise ou entreprise individuelle, avec un SIRET ou en cours de création.")}</small></span><i aria-hidden="true">›</i></button>
      <button type="button" class="ic-statut" data-type="societe">${icone("bureaux", { tuile: true })}
        <span><b>${tr("Société de nettoyage")}</b><small>${tr("Vous avez des salariés : planning, missions attribuées à vos équipes, factures au nom de la société.")}</small></span><i aria-hidden="true">›</i></button>
      <div data-carte-cesu hidden></div>
    </div>
    <p class="petit">${tr("Déjà inscrit ?")} <a href="#/compte">${tr("Se connecter")}</a></p>`;
}

/* Indépendant, étape unique avant le compte (26/12/2026) : la personne et sa commune ; le SIRET si elle l'a sous la main. */
function etapeCourte() {
  const ctl = messageControle(etat.controle), fiche = etat.controle?.etat === "ok" ? etat.controle.fiche : null, sit = etat.enCreation ? "creation" : etat.siretPlusTard ? "tard" : "oui";
  return `<h2>${tr("Vous")}</h2>
    <div class="grille-2"><label class="champ">${tr("Prénom")}<input name="prenom" maxlength="80" autocomplete="given-name" value="${esc(etat.prenom)}" required></label>
      <label class="champ">${tr("Nom")}<input name="nom" maxlength="80" autocomplete="family-name" value="${esc(etat.nom)}" required></label></div>
    <label class="champ">${tr("Téléphone mobile")}<input type="tel" name="telephone" maxlength="20" autocomplete="tel" value="${esc(etat.telephone)}" required></label>
    <div class="grille-2"><label class="champ">${tr("Code postal où vous intervenez")}<input name="cp" inputmode="numeric" maxlength="5" autocomplete="postal-code" value="${esc(etat.cp)}" required></label>
      <label class="champ">${tr("Ville où vous intervenez")}<input name="ville" maxlength="100" autocomplete="address-level2" value="${esc(etat.ville)}" required></label></div>
    <fieldset class="ic-situation" style="border:0;padding:0;margin:6px 0 14px"><legend style="font-weight:700;margin-bottom:6px">${tr("Votre numéro SIRET")}</legend>
      ${[["oui", "Je l'ai sous la main"], ["tard", "Je l'ajouterai plus tard"], ["creation", "Mon entreprise est en cours de création"]].map(([v, t]) => `<label class="case"><input type="radio" name="situation" value="${v}" ${sit === v ? "checked" : ""}> <span>${tr(t)}</span></label>`).join("")}</fieldset>
    ${sit === "oui" ? `<label class="champ">${tr("Numéro SIRET (14 chiffres)")}<input name="siret" inputmode="numeric" autocomplete="off" maxlength="17" value="${esc(etat.siret)}" aria-describedby="ic-siret-etat"></label>
      <div id="ic-siret-etat" class="ic-siret" aria-live="polite">${ctl?.[0] === "ok" ? `<p class="ic-trouve">${icone("bouclier-coche")} <span><b>${esc(fiche.nom)}</b><br><small>${tr("Entreprise active")}</small></span></p>` : ctl ? `<p class="${ctl[0]}">${tr(ctl[1])}</p>` : ""}</div>`
      : `<p class="note">${tr(sit === "tard" ? "D'accord : vous l'ajouterez dans « Mon dossier ». Il est nécessaire avant toute mission." : "Vous pourrez recevoir des missions dès que votre SIRET sera actif.")}${sit === "creation" ? ` <a href="#/creer-micro-entreprise" target="_blank" rel="noopener">${tr("Créer ma micro-entreprise")} ›</a>` : ""}</p>`}
    <p class="erreur" data-erreur role="alert"></p>
    <div class="ic-actions"><button type="submit" class="bouton plein">${tr("Continuer")}</button></div>`;
}

/* Étape 1 : l'entreprise. */
function etapeEntreprise() {
  const soc = etat.type === "societe", ctl = messageControle(etat.controle);
  const fiche = etat.controle?.etat === "ok" ? etat.controle.fiche : null;
  return `<h2>${tr("Votre entreprise")}</h2>
    ${soc ? "" : `<label class="case ic-creation"><input type="checkbox" name="enCreation" ${etat.enCreation ? "checked" : ""}>
      <span><b>${tr("Mon entreprise est en cours de création")}</b><small>${tr("Pas encore de SIRET : vous vous inscrivez maintenant, et vous pourrez recevoir des missions dès que votre SIRET sera actif.")}</small></span></label>`}
    ${etat.enCreation && !soc ? `<div class="note ic-guide">${icone("document")} ${tr("La micro-entreprise se crée gratuitement en ligne. Notre guide vous indique quoi préparer et quoi faire ensuite.")}
        <a href="#/creer-micro-entreprise" target="_blank" rel="noopener">${tr("Créer ma micro-entreprise")} ›</a></div>`
      : `<label class="champ">${tr("Numéro SIRET (14 chiffres)")}<input name="siret" inputmode="numeric" autocomplete="off" maxlength="17" value="${esc(etat.siret)}" aria-describedby="ic-siret-etat" required></label>
    <div id="ic-siret-etat" class="ic-siret" aria-live="polite">${ctl?.[0] === "ok" ? `<p class="ic-trouve">${icone("bouclier-coche")} <span><b>${esc(fiche.nom)}</b><br>
        <small>${tr("Entreprise active")}${fiche.creeLe ? ` · ${tr("créée le")} ${new Date(fiche.creeLe + "T12:00:00").toLocaleDateString(LOCALE || "fr-FR")}` : ""}${fiche.naf ? ` · ${tr("activité")} ${esc(fiche.naf)}` : ""}</small></span></p>`
      : ctl ? `<p class="${ctl[0]}">${tr(ctl[1])}</p>` : `<p class="petit muet">${tr("Saisissez votre SIRET : la raison sociale et l'adresse se remplissent toutes seules depuis le registre officiel.")}</p>`}</div>`}
    <label class="champ">${tr(etat.enCreation ? "Nom de votre future entreprise (ou vos nom et prénom)" : "Raison sociale (nom de l'entreprise)")}<input name="raisonSociale" maxlength="120" autocomplete="organization" value="${esc(etat.raisonSociale)}" required></label>
    <label class="champ">${tr(etat.enCreation ? "Adresse (numéro et rue)" : "Adresse de l'entreprise (numéro et rue)")}<input name="rue" maxlength="160" autocomplete="street-address" value="${esc(etat.rue)}" required></label>
    <div class="grille-2"><label class="champ">${tr("Code postal")}<input name="cpEntreprise" inputmode="numeric" maxlength="5" autocomplete="postal-code" value="${esc(etat.cpEntreprise)}" required></label>
      <label class="champ">${tr("Ville")}<input name="communeEntreprise" maxlength="100" autocomplete="address-level2" value="${esc(etat.communeEntreprise)}" required></label></div>
    ${fiche ? `<p class="petit muet">${tr("Adresse reprise du registre officiel. Vous pouvez la corriger si elle n'est plus à jour.")}</p>` : ""}
    ${soc ? `<label class="champ">${tr("Votre qualité dans la société")}<select name="qualite"><option value="">${tr("Choisissez…")}</option>${QUALITES.map(q => `<option value="${q}" ${etat.qualite === q ? "selected" : ""}>${tr(q)}</option>`).join("")}</select></label>` : ""}
    <p class="erreur" data-erreur role="alert"></p>
    <div class="ic-actions"><button type="submit" class="bouton plein">${tr("Continuer")}</button></div>`;
}

/* Étape 2 : la personne. */
function etapeVous() {
  return `<h2>${tr("Vous")}</h2>
    <fieldset class="civilite"><legend>${tr("Civilité")}</legend>
      <label class="case"><input type="radio" name="civilite" value="madame" ${etat.civilite === "madame" ? "checked" : ""}> <span>${tr("Madame")}</span></label>
      <label class="case"><input type="radio" name="civilite" value="monsieur" ${etat.civilite === "monsieur" ? "checked" : ""}> <span>${tr("Monsieur")}</span></label></fieldset>
    <div class="grille-2"><label class="champ">${tr("Prénom")}<input name="prenom" maxlength="80" autocomplete="given-name" value="${esc(etat.prenom)}" required></label>
      <label class="champ">${tr("Nom")}<input name="nom" maxlength="80" autocomplete="family-name" value="${esc(etat.nom)}" required></label></div>
    <label class="champ">${tr("Téléphone mobile")}<input type="tel" name="telephone" maxlength="20" autocomplete="tel" value="${esc(etat.telephone)}" required></label>
    <p class="petit muet">${tr("Indiquez la ville où vous travaillez vraiment : c'est elle qui fixe votre zone de missions, pas l'adresse de votre SIRET (souvent ancienne).")}</p>
    <div class="grille-2"><label class="champ">${tr("Code postal où vous intervenez")}<input name="cp" inputmode="numeric" maxlength="5" autocomplete="off" value="${esc(etat.cp)}" required></label>
      <label class="champ">${tr("Ville où vous intervenez")}<input name="ville" maxlength="100" autocomplete="off" value="${esc(etat.ville)}" required></label></div>
    <div class="ic-zone"><p class="ic-zone-titre"><b>${tr("Votre zone d'intervention")}</b><small>${tr("Jusqu'à quelle distance acceptez-vous de vous déplacer ? Vous ne recevrez que les missions de cette zone. Vous pourrez la changer à tout moment.")}</small></p>
      ${curseurZoneHtml(etat.zoneKm, "zoneKm")}</div>
    <p class="erreur" data-erreur role="alert"></p>
    <div class="ic-actions"><button type="button" class="bouton secondaire" data-retour>‹ ${tr("Retour")}</button><button type="submit" class="bouton plein">${tr("Continuer")}</button></div>`;
}

/* Étape 3 : le compte. */
function etapeCompte() {
  const soc = etat.type === "societe";
  if (!etat.connuPar) { const c = (() => { try { return localStorage.getItem("cleaneroo-canal") || ""; } catch { return ""; } })();   // réponse proposée d'après le lien, modifiable
    const v = /^(facebook|instagram|tiktok|ig|fb|groupe)\b/.test(c) ? "reseaux" : /^(ambassadeur|whatsapp)\b/.test(c) ? "proche" : ""; if (REGLES.CONNU_PAR.some(x => x[0] === v)) etat.connuPar = v; }
  return `<h2>${tr("Votre compte")}</h2>
    <label class="champ">${tr("Adresse e-mail")}<input type="email" name="email" maxlength="160" autocomplete="email" value="${esc(etat.email)}" required></label>
    <label class="champ">${tr("Mot de passe")} <small class="muet">(${MDP_MIN} ${tr("caractères minimum")})</small>
      <span class="ic-mdp"><input type="password" name="mdp" minlength="${MDP_MIN}" autocomplete="new-password" required>
      <button type="button" class="lien-bouton" data-voir-mdp>${tr("Afficher")}</button></span></label>
    <div class="ic-jauge" aria-hidden="true"><span data-jauge></span></div><p class="petit muet" data-jauge-texte></p>
    <label class="champ">${tr("Comment avez-vous connu Cleaneroo ?")}<select name="connuPar" required>
      <option value="">${tr("Choisissez une réponse")}</option>
      ${REGLES.CONNU_PAR.map(([v, t]) => `<option value="${v}" ${etat.connuPar === v ? "selected" : ""}>${tr(t)}</option>`).join("")}</select></label>
    <label class="champ" data-connu-precision ${etat.connuPar === "autre" ? "" : "hidden"}>${tr("Précisez")}<input name="connuPrecision" maxlength="${REGLES.CONNU_PAR_PRECISION_MAX}" autocomplete="off" value="${esc(etat.connuPrecision)}"></label>
    <details class="ic-parrain"><summary>${tr("J'ai un code de parrainage")}</summary>${champCodeParrain()}</details>
    ${soc ? `<label class="case"><input type="checkbox" name="engagement"> <span>${tr("En tant qu'employeur, je forme mes salariés (hygiène, sécurité, gestes et produits, équipements de protection) et je réponds de leur formation. Une prestation réglementée n'est confiée qu'à un salarié qui a l'attestation exigée par la loi.")}</span></label>` : ""}
    <label class="case"><input type="checkbox" name="cgu"> <span>${tr("J'ai lu le")} <a href="#/conditions-cleaneurs" target="_blank" rel="noopener">${tr("contrat de prestataire")}</a>, ${tr("les")} <a href="#/conditions" target="_blank" rel="noopener">${tr("conditions d'utilisation")}</a> ${tr("et la")} <a href="#/confidentialite" target="_blank" rel="noopener">${tr("politique de confidentialité")}</a>.</span></label>
    <p class="erreur" data-erreur role="alert"></p>
    <div class="ic-actions"><button type="button" class="bouton secondaire" data-retour>‹ ${tr("Retour")}</button><button type="submit" class="bouton plein">${tr("Créer mon compte Cleaner")}</button></div>`;
}

/* ------------------------------------------------------------------ comportements */

const chiffres = v => String(v || "").replace(/\D/g, "");
const normAdresse = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
const emailJetable = e => /@(yopmail|mailinator|guerrillamail|10minutemail|trashmail|tempmail|temp-mail|jetable|maildrop|getnada|dispostable)\./i.test(e);

async function siretDejaInscrit(n) {
  try { const { data, error } = await supabase.rpc("siret_deja_inscrit", { p_siret: n }); return !error && data === true; } catch { return false; }
}

/** Consulte le registre dès que le SIRET a 14 chiffres, et remplit la raison sociale et l'adresse. */
async function controlerSiret(vue, f) {
  const n = chiffres(f.siret.value);
  if (n === etat.siretControle) return;
  etat.siretControle = n; etat.siret = n;
  if (n.length < 14) { etat.controle = null; return; }
  const zone = vue.querySelector("#ic-siret-etat");
  zone.innerHTML = `<p class="petit muet">${tr("Recherche dans le registre officiel…")}</p>`;
  let c = sirenSiretValide(n) ? await consulterEntreprise(n) : { etat: "invalide" };
  if (c.etat === "ok" && await siretDejaInscrit(n)) c = { etat: "doublon" };
  if (chiffres(f.siret.value) !== n) return;
  etat.controle = c;
  if (c.etat === "ok") {
    const x = c.fiche;
    // Pré-remplissage : seulement les champs vides ou encore égaux à l'ancienne fiche.
    if (!etat.raisonSociale || etat.raisonSocialeAuto === etat.raisonSociale) etat.raisonSociale = etat.raisonSocialeAuto = x.nom;
    if (!etat.rue || etat.adresseAuto === etat.rue) { etat.rue = etat.adresseAuto = x.rue; etat.cpEntreprise = x.codePostal; etat.communeEntreprise = x.commune; }
    etat.adresseRegistre = x.adresse;
  }
  ["raisonSociale", "rue", "cpEntreprise", "communeEntreprise"].forEach(k => { if (f[k]) etat[k] = etat[k] || f[k].value; });
  if (etat.type === "independant") garderChamps(f);   // ce qui a été tapé pendant la recherche
  sauver();
  rendre(vue);
}

function brancher(vue) {
  const f = vue.querySelector("form");
  const erreur = (m, champ) => { const e = vue.querySelector("[data-erreur]"); if (e) e.textContent = tr(m); if (champ && f[champ]) { f[champ].setAttribute("aria-invalid", "true"); f[champ].focus(); } return false; };
  vue.querySelector("[data-changer-type]")?.addEventListener("click", () => { etat.etape = 0; sauver(); rendre(vue); });
  vue.querySelectorAll("[data-type]").forEach(b => b.onclick = () => { etat.type = b.dataset.type; etat.etape = 1; if (etat.type === "societe") etat.enCreation = false; sauver(); history.replaceState(null, "", `#/devenir-cleaneur/inscription/${etat.type}`); rendre(vue); });
  if (etat.etape === 0) import("./emploi-cesu.js").then(m => m.cesuVisible().then(ok => {
    const b = vue.querySelector("[data-carte-cesu]");
    if (!ok || !b) return;
    b.outerHTML = `<a class="ic-statut" href="#/devenir-cleaneur/cesu">${icone("document", { tuile: true })}<span><b>${tr("Salarié(e) chez des particuliers (CESU)")}</b>
      <small>${tr("Sans SIRET : vous êtes déclaré(e) et payé(e) par votre employeur avec le CESU. Gratuit pour vous.")}</small></span><i aria-hidden="true">›</i></a>`;
    traduire(vue);
  })).catch(() => {});
  vue.querySelector("[data-retour]")?.addEventListener("click", () => { garderChamps(f); etat.etape = etat.type === "independant" ? 1 : etat.etape - 1; sauver(); rendre(vue); });
  f.querySelectorAll("input, select").forEach(i => i.addEventListener("input", () => i.removeAttribute("aria-invalid")));

  if (etat.etape === 1) {
    f.querySelectorAll("[name=situation]").forEach(b => b.addEventListener("change", () => { garderChamps(f); etat.enCreation = b.value === "creation"; etat.siretPlusTard = b.value === "tard"; sauver(); rendre(vue); vue.querySelector(`[name=situation][value=${b.value}]`)?.focus({ preventScroll: true }); }));
    f.enCreation?.addEventListener("change", () => { garderChamps(f); etat.enCreation = f.enCreation.checked; sauver(); rendre(vue); });
    if (f.siret) {
      f.siret.addEventListener("input", () => { if (chiffres(f.siret.value).length === 14) { garderChamps(f); controlerSiret(vue, f); } });
      f.siret.addEventListener("blur", () => { garderChamps(f); controlerSiret(vue, f); });
    }
  }
  if (etat.etape === 2) brancherZone(vue, f);
  if (etat.etape === 3) {
    const jauge = vue.querySelector("[data-jauge]"), texte = vue.querySelector("[data-jauge-texte]");
    f.mdp.addEventListener("input", () => {
      const v = f.mdp.value, score = (v.length >= MDP_MIN) + (v.length >= 14) + (/[A-Z]/.test(v) && /[a-z]/.test(v)) + /\d/.test(v) + /[^A-Za-z0-9]/.test(v);
      jauge.style.width = `${Math.min(100, score * 20)}%`; jauge.dataset.niveau = score <= 1 ? "faible" : score <= 3 ? "moyen" : "fort";
      texte.textContent = v ? tr(v.length < MDP_MIN ? "Trop court" : score <= 2 ? "Correct" : score <= 3 ? "Bon" : "Très solide") : "";
    });
    f.connuPar.addEventListener("change", () => { const l = vue.querySelector("[data-connu-precision]"); l.hidden = f.connuPar.value !== "autre"; if (!l.hidden) f.connuPrecision.focus(); });
    vue.querySelector("[data-voir-mdp]").onclick = e => { const v = f.mdp.type === "password"; f.mdp.type = v ? "text" : "password"; e.currentTarget.textContent = tr(v ? "Masquer" : "Afficher"); };
  }

  f.onsubmit = async ev => {
    ev.preventDefault();
    const bouton = f.querySelector("[type=submit]");
    garderChamps(f);
    if (etat.etape === 1 && etat.type === "independant") return validerCourte(vue, f, bouton);
    if (etat.etape === 1) {
      if (!etat.enCreation) {
        if (chiffres(f.siret.value) !== etat.siretControle) await controlerSiret(vue, f);
        const ctl = messageControle(etat.controle);
        if (chiffres(etat.siret).length !== 14 || !sirenSiretValide(etat.siret)) return erreurSur(vue, "Indiquez un SIRET valable (14 chiffres).", "siret");
        if (ctl?.[2]) return erreurSur(vue, ctl[1], "siret");
      }
      if (etat.raisonSociale.trim().length < 2) return erreurSur(vue, etat.enCreation ? "Indiquez le nom de votre future entreprise, ou vos nom et prénom." : "Indiquez la raison sociale.", "raisonSociale");
      if (etat.rue.trim().length < 4) return erreurSur(vue, "Indiquez le numéro et la rue.", "rue");
      if (!/^[0-9]{5}$/.test(etat.cpEntreprise) || etat.communeEntreprise.trim().length < 2) return erreurSur(vue, "Indiquez le code postal et la ville de l'adresse.", "cpEntreprise");
      if (etat.type === "societe" && !etat.qualite) return erreurSur(vue, "Indiquez votre qualité dans la société.", "qualite");
      // Position de l'adresse (carte des Cleaners en gestion, centre de la zone par défaut) ; le service indisponible ne bloque rien.
      const pos = await chercherAdresse(`${etat.rue} ${etat.cpEntreprise} ${etat.communeEntreprise}`, etat.cpEntreprise).catch(() => null);
      etat.adrLat = pos?.lat ?? null; etat.adrLon = pos?.lon ?? null;
      etat.etape = 2; sauver(); return rendre(vue);
    }
    if (etat.etape === 2) {
      if (!etat.civilite) return erreur("Choisissez votre civilité.");
      if (etat.prenom.trim().length < 1) return erreur("Indiquez votre prénom.", "prenom");
      if (etat.nom.trim().length < 1) return erreur("Indiquez votre nom.", "nom");
      if (chiffres(etat.telephone).length < 10) return erreur("Indiquez un numéro de téléphone valable.", "telephone");
      if (!/^[0-9]{5}$/.test(etat.cp) || etat.ville.trim().length < 2) return erreur("Indiquez le code postal et la ville où vous intervenez.", "cp");
      bouton.disabled = true;
      try {   // service officiel des communes (IGN) : s'il ne répond pas, l'inscription n'est pas bloquée
        const r = await fetch(`https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(etat.ville)}&postcode=${etat.cp}&type=municipality&limit=1`);
        if (r.ok) {
          const g = (await r.json()).features?.[0];
          if (!g && !/^97/.test(etat.cp)) { bouton.disabled = false; return erreur("Ville introuvable pour ce code postal : vérifiez l'orthographe.", "ville"); }
          if (g) { etat.ville = g.properties.city || g.properties.name || etat.ville; etat.lat = g.geometry.coordinates[1]; etat.lon = g.geometry.coordinates[0]; }
        }
      } catch { /* service indisponible */ }
      etat.etape = 3; sauver(); return rendre(vue);
    }
    // Étape 3 : création du compte.
    const email = f.email.value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return erreur("Indiquez une adresse e-mail valable.", "email");
    if (emailJetable(email)) return erreur("Les adresses e-mail temporaires ne sont pas acceptées : utilisez votre adresse habituelle.", "email");
    if (f.mdp.value.length < MDP_MIN) return erreur("Le mot de passe doit contenir au moins 10 caractères.", "mdp");
    if (!REGLES.CONNU_PAR.some(([v]) => v === f.connuPar.value)) return erreur("Dites-nous comment vous avez connu Cleaneroo.", "connuPar");
    if (f.connuPar.value === "autre" && f.connuPrecision.value.trim().length < 2) return erreur("Précisez comment vous avez connu Cleaneroo.", "connuPrecision");
    if (etat.type === "societe" && !f.engagement.checked) return erreur("Cochez l'engagement de formation de vos salariés pour continuer.");
    if (!f.cgu.checked) return erreur("Cochez la case : vous avez lu le contrat de prestataire, les conditions d'utilisation et la politique de confidentialité.");
    bouton.disabled = true; bouton.textContent = tr("Création de votre compte…");
    await creer(vue, f, email).catch(() => erreur("Le service est momentanément indisponible. Réessayez dans quelques minutes."));
    if (bouton.isConnected) { bouton.disabled = false; bouton.textContent = tr("Créer mon compte Cleaner"); }
  };
}

/** Commune saisie retrouvée dans le service officiel (IGN). Outre-mer : une commune inconnue du service ne bloque jamais l'inscription. */
async function placerCommune() {
  try {
    const r = await fetch(`https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(etat.ville)}&postcode=${etat.cp}&type=municipality&limit=1`);
    if (!r.ok) return true;
    const g = (await r.json()).features?.[0];
    if (!g) { etat.lat = etat.lon = null; return /^97/.test(etat.cp); }
    etat.ville = g.properties.city || g.properties.name || etat.ville; etat.lat = g.geometry.coordinates[1]; etat.lon = g.geometry.coordinates[0];
  } catch { etat.lat = etat.lon = null; }
  return true;
}
async function validerCourte(vue, f, bouton) {
  if (etat.prenom.length < 1) return erreurSur(vue, "Indiquez votre prénom.", "prenom");
  if (etat.nom.length < 1) return erreurSur(vue, "Indiquez votre nom.", "nom");
  if (chiffres(etat.telephone).length < 10) return erreurSur(vue, "Indiquez un numéro de téléphone valable.", "telephone");
  if (!/^[0-9]{5}$/.test(etat.cp) || etat.ville.length < 2) return erreurSur(vue, "Indiquez le code postal et la ville où vous intervenez.", "cp");
  if (f.siret) {
    if (chiffres(f.siret.value) !== etat.siretControle && chiffres(f.siret.value).length === 14) { await controlerSiret(vue, f); f = vue.querySelector("form"); bouton = f.querySelector("[type=submit]"); }
    const ctl = messageControle(etat.controle);
    if (chiffres(etat.siret).length !== 14 || !sirenSiretValide(etat.siret)) return erreurSur(vue, "Indiquez un SIRET valable (14 chiffres), ou choisissez « Je l'ajouterai plus tard ».", "siret");
    if (ctl?.[2]) return erreurSur(vue, ctl[1], "siret");
    if (etat.rue) { const pos = await chercherAdresse(`${etat.rue} ${etat.cpEntreprise} ${etat.communeEntreprise}`, etat.cpEntreprise).catch(() => null); etat.adrLat = pos?.lat ?? null; etat.adrLon = pos?.lon ?? null; }
  } else Object.assign(etat, { siret: "", siretControle: "", controle: null, raisonSociale: "", rue: "", cpEntreprise: "", communeEntreprise: "", adresseRegistre: "", adrLat: null, adrLon: null });
  bouton.disabled = true;
  if (!await placerCommune()) { bouton.disabled = false; return erreurSur(vue, "Ville introuvable pour ce code postal : vérifiez l'orthographe.", "ville"); }
  etat.etape = 3; sauver(); rendre(vue);
}

function erreurSur(vue, message, champ) {
  const f = vue.querySelector("form"), e = vue.querySelector("[data-erreur]");
  if (e) e.textContent = tr(message);
  if (f?.[champ]) { f[champ].setAttribute("aria-invalid", "true"); f[champ].focus(); }
  return false;
}

function garderChamps(f) {
  for (const k of ["siret", "raisonSociale", "rue", "cpEntreprise", "communeEntreprise", "qualite", "prenom", "nom", "telephone", "cp", "ville", "email", "connuPar", "connuPrecision"])
    if (f[k] && typeof f[k].value === "string") etat[k] = k === "siret" ? chiffres(f[k].value) : f[k].value.trim();
  const c = f.querySelector("[name=civilite]:checked"); if (c) etat.civilite = c.value;
  if (f.zoneKm) etat.zoneKm = Number(f.zoneKm.value) || etat.zoneKm;
}

async function creer(vue, f, email) {
  const soc = etat.type === "societe";
  const adresse = etat.rue ? `${etat.rue}, ${etat.cpEntreprise} ${etat.communeEntreprise}`.trim() : "";
  const fiche = etat.controle?.etat === "ok" ? etat.controle.fiche : null;
  // Contrôle du titulaire (indépendant) : le nom du registre doit être celui de la personne ; sinon le dossier est signalé.
  const titulaire = !soc && etat.controle?.entreprise ? comparerTitulaire(etat.controle.entreprise, etat.siret, etat.prenom, etat.nom).etat : null;
  const siretControle = etat.enCreation || !etat.siret ? null : { etat: titulaire || (etat.controle?.etat === "ok" ? "actif" : etat.controle?.etat || "non_controle"),
    nom: fiche?.nom || "", cree_le: fiche?.creeLe || "", naf: fiche?.naf || "", le: new Date().toISOString(), source: "inscription" };
  const r = await creerCompte({ email, mdp: f.mdp.value, statuts: ["cleaneur"], prenom: etat.prenom, nom: etat.nom,
    societe: soc ? etat.raisonSociale : "", siretSociete: soc ? etat.siret : "", codeParrain: f.code_parrain?.value || "",
    connuPar: f.connuPar.value, connuPrecision: f.connuPar.value === "autre" ? f.connuPrecision.value.trim().slice(0, REGLES.CONNU_PAR_PRECISION_MAX) : "",
    civilite: etat.civilite, telephone: chiffres(etat.telephone).length ? etat.telephone.replace(/[^0-9+]/g, "") : "", qualite: soc ? etat.qualite : "",
    typeCleaneur: etat.type, engagement: soc && f.engagement.checked, codePostal: etat.cp, ville: etat.ville, zoneLat: etat.lat ?? null, zoneLon: etat.lon ?? null,
    siret: etat.enCreation ? "" : etat.siret, raisonSociale: etat.raisonSociale, adresse, adresseRegistre: fiche?.adresse || "",
    siretControle, enCreation: !soc && etat.enCreation, conditionsCleaner: new Date().toISOString(),
    adresseLat: etat.adrLat ?? null, adresseLon: etat.adrLon ?? null, zoneKm: Number(etat.zoneKm) || REGLES.ZONE_KM_DEFAUT });
  oublierCodeParrain();
  try { localStorage.setItem("cleaneroo-sous-onglet-cleaneur", "profil"); } catch { /* rien */ }
  const { ecranConfirmerEmail, ecranCompteExistant } = await import("./compte.js");
  if (r === "connecte") { oublier(); location.hash = "#/compte/cleaneur"; return; }
  garderInscription({ email, statuts: ["cleaneur"], prenom: etat.prenom, nom: etat.nom, telephone: etat.telephone.replace(/[^0-9+]/g, ""), civilite: etat.civilite,
    code_postal: etat.cp, ville: etat.ville, zone_lat: etat.lat ?? null, zone_lon: etat.lon ?? null, societe: soc ? etat.raisonSociale : "",
    siretSociete: soc ? etat.siret : "", qualite: soc ? etat.qualite : "", siret: etat.enCreation ? "" : etat.siret, adresse, raison_sociale: etat.raisonSociale });
  const enCreation = etat.enCreation && !soc;
  oublier();
  if (r === "existe") return ecranCompteExistant(vue, email, "cleaneur", ["cleaneur"]);
  ecranConfirmerEmail(vue, email, "cleaneur");
  // Frise « et ensuite » au-dessus de la confirmation de l'e-mail.
  const zone = vue.querySelector(".etroit");
  zone?.insertAdjacentHTML("afterbegin", friseSuite(enCreation));
  traduire(vue);
}

/** Les 4 étapes après l'inscription (écran « Inscription reçue »). */
export function friseSuite(enCreation = false) {
  const etapes = [
    ["Inscription faite", "Votre compte Cleaner est créé.", true],
    enCreation ? ["SIRET à obtenir", "Créez votre micro-entreprise avec notre guide, puis ajoutez votre SIRET dans « Mon dossier ».", false]
      : ["Dossier à compléter", "Un document à la fois, en photo, depuis « Mon dossier ». Vous reprenez quand vous voulez.", false],
    ["Vérification par Cleaneroo", "Nous vérifions votre dossier et vous répondons par message.", false],
    ["Premières missions", "Signature du contrat, puis votre première mission accompagnée.", false],
  ];
  return `<div class="ic-suite"><h2>${tr("Inscription reçue")}</h2>
    ${enCreation ? `<p class="note">${tr("Vous êtes inscrit : vous pourrez recevoir des missions dès que votre SIRET sera actif.")}</p>` : ""}
    <ol class="ic-frise">${etapes.map(([t, d, ok]) => `<li class="${ok ? "faite" : ""}"><span>${ok ? "✓" : ""}</span><div><b>${tr(t)}</b><small>${tr(d)}</small></div></li>`).join("")}</ol></div>`;
}

/* Étape 2 : zone d'intervention, curseur de 5 à 200 km et carte à l'échelle autour de la ville saisie (zone-km.js, 14/12/2026).
   08/12/2026 (Vincent) : la zone se calcule autour de la ville saisie, jamais autour de l'adresse du SIRET. */
function brancherZone(vue, f) {
  const racine = vue.querySelector(".zk");
  if (!racine) return;
  let cle = "", memo = null;
  const centre = async () => {
    const cp = f.cp.value.trim(), ville = f.ville.value.trim(), k = `${cp}|${ville.toLowerCase()}`;
    if (k === cle) return memo;
    cle = k;
    const a = /^[0-9]{5}$/.test(cp) && ville.length > 1 ? await chercherAdresse(ville, cp).catch(() => null) : null;
    memo = a ? { lat: a.lat, lon: a.lon, nom: a.ville || ville } : null;
    return memo;
  };
  const z = brancherCurseurZone(racine, { centre, surChangement: km => { etat.zoneKm = km; sauver(); } });
  f.cp.addEventListener("change", z.majCentre); f.ville.addEventListener("change", z.majCentre);
}
