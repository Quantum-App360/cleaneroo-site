// Mode démo (03/12/2026, partie 2) : en premier, pour que le back-office fictif du pilote (gestion.html?demo=admin) ne lise rien de réel.
import { modeDemo } from "./demo.js";
// Écran de gestion Cleaneroo : réservé aux comptes « admin » (règles de sécurité de la base).
// Équivalent de « Administration (démo) » de l'application : vérifier, publier, confirmer, faire avancer ou refuser une demande.
import { decorTableau } from "./commun.js";
import "./oeil.js";   // œil pour afficher le mot de passe
import { nomsAttestations } from "./formations.js";
import { blocDossierAdmin } from "./dossier.js";
import { blocSelfiesAdmin, blocAvertissementsAdmin, blocSalariesAdmin } from "./controle-cleaneurs.js";
import { verifierSiret, MESSAGES_SIRET } from "./siret-officiel.js";
import { supabase, deconnecter, secteursARecruter, dossiersCleaneurs, documentsDe, deciderDossier, deciderDocument, lienDocument, DOCUMENTS_CLEANEUR, nomPieceCleaneur } from "./donnees.js";
import { rubrique } from "./catalogue.js";
import { icone } from "./icones.js";
import { REGLES, euros, duree, heure, dateLongue, libelleConnuPar, reservationsOuvertes } from "./regles.js";
import { ecranAccueil, alertesAdmin, rubriqueAlerte } from "./gestion-accueil.js";
import { chargerPilotage, chiffres, GROUPES_DEMANDES, groupeDemande, manquesDossier, actionDossier, estRemplacee } from "./gestion-pilotage.js";
import { blocAvisIA } from "./gestion-verification.js";
import { poserBandeau } from "./gestion-bandeau.js";   // bandeau agent en tête des rubriques (09/12/2026)
import { attendEquipe } from "./gestion-cesu.js";   // 22/12/2026 : une pièce CESU envoyée attend l'équipe
import { annoncer, confirmer, demanderMotif, confirmerEnTapant } from "./gestion-dialogue.js";
import { ecranMessenger, filConversation, brancherSaisie, envoyerSupport, ouvrirAuRetour } from "./gestion-messenger.js";
import { ouvrirRecherche, brancherRaccourciRecherche, sourcesRecherche, chercher, oublierRecherche } from "./gestion-recherche.js";

const vue = document.getElementById("vue");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const STATUTS = { VERIFICATION: "À vérifier", PUBLIEE: "En ligne", CONFIRMEE: "Confirmée", EN_ROUTE: "En route", SUR_PLACE: "Sur place",
  EN_COURS: "En cours", A_VALIDER: "À valider", TERMINEE: "Terminée", ANNULEE: "Annulée" };
/** Erreurs de la base en français simple (règle d'ouverture, date passée). */
const messageErreur = e => /ouverture/.test(e?.message || "") ? "Les réservations ne sont pas encore ouvertes : ouvrez-les depuis « Ouverture des réservations »."
  : /creneau_passe/.test(e?.message || "") ? "La date de cette demande est déjà passée : elle ne peut plus être mise en ligne. Annulez-la."
  : e?.message || "Le service est momentanément indisponible. Réessayez dans quelques minutes.";
const SUIVANT = { VERIFICATION: "PUBLIEE", PUBLIEE: "CONFIRMEE", CONFIRMEE: "EN_ROUTE", EN_ROUTE: "SUR_PLACE", SUR_PLACE: "EN_COURS", EN_COURS: "A_VALIDER", A_VALIDER: "TERMINEE" };
const ACCUEIL = { PRESENT: "Client présent", TIERS: "Concierge / tiers", BOITE: "Boîte à clés", AUTONOME: "Accès autonome" };
let filtre = null;
const DOUBLE_AUTH = true;   // double authentification des administrateurs : réactivée le 27/12/2026 (Vincent : « Go MFA »)

async function demarrer() {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return ecranConnexion();
  document.body.classList.remove("bo-page-connexion");
  const { data: estAdmin } = await supabase.rpc("est_admin");
  if (!estAdmin) {
    document.querySelector(".bo")?.classList.add("sans-menu");
    vue.innerHTML = `<h1>Accès réservé</h1><div class="trait-corail"></div>
      <p class="muet">Votre compte (${esc(data.session.user.email)}) est bien créé, mais il n'a pas encore les droits d'administration Cleaneroo.</p>`;
    return;
  }
  // Double authentification obligatoire pour les administrateurs (23/12/2026, audit de sécurité) : code à 6 chiffres
  // d'une application (Google Authenticator, Microsoft Authenticator…) en plus du mot de passe. Pas encore activée → mise en place guidée.
  // 23/12/2026 (19h31) : désactivée à la demande de Michael, à réactiver au lancement officiel du site (DOUBLE_AUTH = true).
  if (DOUBLE_AUTH && !modeDemo() && supabase.auth.mfa?.getAuthenticatorAssuranceLevel) {   // (absent seulement dans les doublures de test)
    const { data: niv } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (niv?.currentLevel !== "aal2") return ecranDoubleAuth(niv?.nextLevel === "aal2" ? "code" : "activer");
  }
  document.querySelector(".bo")?.classList.remove("sans-menu");
  // En-tête de l'administrateur : menu, messages, cloche, initiale, déconnexion.
  document.getElementById("deconnexion").classList.remove("masque");
  document.getElementById("bo-haut-droite").classList.remove("masque");
  document.getElementById("bo-messages").innerHTML = icone("message");
  const cloche = document.getElementById("bo-cloche"); cloche.innerHTML = icone("cloche") + `<b class="bo-rond-pastille" id="bo-cloche-nb" hidden></b>`;
  document.getElementById("bo-messages").onclick = () => aller("support");
  // Interrupteur Admin / Démo (03/12/2026, Vincent) : tout le site en démo, compte fictif, rien n'est enregistré (demo.js).
  document.getElementById("bo-demo-interrupteur").onchange = e => { if (e.target.checked) location.href = "/demo.html"; };   // sommaire de la démo (pilote), 03/12/2026
  window.addEventListener("pageshow", () => { const c = document.getElementById("bo-demo-interrupteur"); if (c) c.checked = false; });
  // Logo (02/12/2026, Vincent) : pour un administrateur connecté, il ramène à l'accueil « Aujourd'hui » du back-office.
  const logo = document.querySelector(".bo-logo");
  if (logo) { logo.href = "gestion.html"; logo.setAttribute("aria-label", "Accueil du back-office"); logo.onclick = e => { e.preventDefault(); aller("accueil"); }; }
  cloche.onclick = () => aller("notifications");
  // Recherche globale (07/12/2026) : bouton en haut, touche « / » ou Ctrl+K.
  const chercherBt = document.getElementById("bo-chercher");
  if (chercherBt) { chercherBt.innerHTML = `${icone("recherche")}<span>Rechercher</span><kbd>/</kbd>`; chercherBt.onclick = () => ouvrirRecherche({ ouvrir: ouvrirResultat }); }
  brancherRaccourciRecherche(ouvrirResultat);
  const { data: moi } = await supabase.from("profils").select("prenom, nom").eq("id", data.session.user.id).maybeSingle();
  document.getElementById("bo-avatar").textContent = (moi?.prenom || data.session.user.email || "A").trim().charAt(0).toUpperCase();
  // Nom de l'administrateur (02/12/2026, Vincent) : « Prénom NOM », menu Mon compte / Se déconnecter.
  document.getElementById("bo-moi-nom").textContent = [moi?.prenom, (moi?.nom || "").toUpperCase()].filter(Boolean).join(" ") || data.session.user.email;
  const bMoi = document.getElementById("bo-moi"), menuMoi = document.getElementById("bo-moi-menu");
  const fermerMoi = () => { menuMoi.hidden = true; bMoi.setAttribute("aria-expanded", "false"); };
  bMoi.onclick = e => { e.stopPropagation(); const ouvrir = menuMoi.hidden; menuMoi.hidden = !ouvrir; bMoi.setAttribute("aria-expanded", String(ouvrir)); };
  document.addEventListener("click", e => { if (!e.target.closest(".bo-moi")) fermerMoi(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") fermerMoi(); });
  document.getElementById("bo-mon-compte").onclick = () => { fermerMoi(); aller("moncompte"); };
  // Démo (pilote, réservation suivie) : back-office fictif ouvert sur une rubrique (?onglet=demandes), sans l'interrupteur Admin / Démo.
  const ongletDemo = modeDemo() ? new URLSearchParams(location.search).get("onglet") : null;
  if (modeDemo()) { const l = document.getElementById("bo-demo-interrupteur")?.closest("label"); if (l) l.style.display = "none"; }
  // Réservation suivie (pilote) : fiche de la demande suivie (?ref=), telle que l'administrateur la voit.
  const refDemo = modeDemo() ? new URLSearchParams(location.search).get("ref") : null;
  if (refDemo) {
    const { data: d } = await supabase.from("demandes").select("*").eq("reference", refDemo).maybeSingle();
    if (d) { onglet = "demandes"; dessinerNav(); detail(d); return; }
  }
  if (ongletDemo) { aller(ongletDemo); return; }
  liste();
}
/** Va à une rubrique (ou à l'accueil) depuis l'accueil, le menu ou une notification. */
function aller(id, f = null) {
  if (id === "verifier") { window.scrollTo(0, 0); return lancerVerification(); }   // file des dossiers à vérifier (07/12/2026)
  onglet = id;
  if (id === "demandes") filtre = f || null;
  if (id === "dossiers") { filtreDossiers = f || null; rechercheDossiers = ""; affichesDossiers = 50; }
  if (id === "inscriptions") filtreInscriptions = f || "TOUS";
  if (id === "comptes") { filtreComptes = f || "client"; rechercheComptes = ""; }
  liste(); window.scrollTo(0, 0);
}

function ecranConnexion(message = "") {
  document.querySelector(".bo")?.classList.add("sans-menu");
  document.body.classList.add("bo-page-connexion");
  vue.innerHTML = `<form class="bo-connexion" id="connexion">
      <h1>Connexion administrateur</h1>
      <p class="muet">Accès réservé à l'équipe Cleaneroo.</p>
      <label class="champ">E-mail<input type="email" name="email" required autocomplete="username"></label>
      <label class="champ">Mot de passe<input type="password" name="mdp" required minlength="10" autocomplete="current-password"></label>
      ${message ? `<p class="erreur">${esc(message)}</p>` : ""}
      <button class="bouton plein" type="submit">Se connecter</button>
      <p class="petit bo-connexion-note">${icone("cle")} Chaque connexion est enregistrée.</p>
    </form>
    <a class="bo-retour-site" href="./#/vitrine">‹ Retour au site</a>`;
  const f = document.getElementById("connexion");
  f.addEventListener("submit", async e => {
    e.preventDefault();
    const { error } = await supabase.auth.signInWithPassword({ email: f.email.value.trim(), password: f.mdp.value });
    if (error) return ecranConnexion(error.message.includes("Email not confirmed") ? "Confirmez d'abord votre e-mail (lien reçu par e-mail)." : "E-mail ou mot de passe incorrect.");
    demarrer();
  });
}

/** Double authentification (23/12/2026) : « code » = demander le code du jour ; « activer » = première mise en place (QR code). */
async function ecranDoubleAuth(mode, message = "") {
  document.querySelector(".bo")?.classList.add("sans-menu");
  document.body.classList.add("bo-page-connexion");
  const quitter = `<button class="bouton" type="button" id="da-quitter">Se déconnecter</button>`;
  let facteur = null, qr = "", secret = "";
  try {
    const { data: f } = await supabase.auth.mfa.listFactors();
    if (mode === "code") facteur = (f?.totp || []).find(x => x.status === "verified");
    else {
      for (const x of (f?.all || []).filter(x => x.factor_type === "totp" && x.status !== "verified")) await supabase.auth.mfa.unenroll({ factorId: x.id });
      const { data: e, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Cleaneroo ${new Date().toISOString().slice(0, 10)}` });
      if (error) throw error;
      facteur = { id: e.id }; qr = e.totp.qr_code; secret = e.totp.secret;
    }
  } catch (e) { message = "La double authentification n'a pas pu démarrer. Réessayez dans quelques minutes."; }
  vue.innerHTML = `<form class="bo-connexion" id="double-auth">
      <h1>${mode === "code" ? "Code de sécurité" : "Protégez votre compte"}</h1>
      ${mode === "code"
        ? `<p class="muet">Ouvrez votre application d'authentification et saisissez le code à 6 chiffres affiché pour Cleaneroo.</p>`
        : `<p class="muet">Le back-office donne accès aux pièces d'identité des Cleaners : un mot de passe ne suffit plus. Cette étape ne se fait qu'une fois.</p>
           <ol class="petit da-etapes"><li>Installez une application d'authentification sur votre téléphone (Google Authenticator, Microsoft Authenticator…).</li>
           <li>Dans l'application, ajoutez un compte et scannez ce QR code.</li><li>Saisissez le code à 6 chiffres qu'elle affiche.</li></ol>
           ${qr ? `<img class="da-qr" src="${esc(qr)}" alt="QR code à scanner avec l'application d'authentification" width="200" height="200">` : ""}
           ${secret ? `<p class="petit muet">Impossible de scanner ? Saisissez cette clé dans l'application : <code class="da-cle">${esc(secret)}</code></p>` : ""}`}
      <label class="champ">Code à 6 chiffres<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required autofocus></label>
      ${message ? `<p class="erreur">${esc(message)}</p>` : ""}
      <button class="bouton plein" type="submit"${facteur ? "" : " disabled"}>${mode === "code" ? "Valider" : "Activer et continuer"}</button>
      ${quitter}
      <p class="petit bo-connexion-note">${icone("cle")} Téléphone perdu ? L'autre administrateur peut réinitialiser votre double authentification.</p>
    </form>`;
  document.getElementById("da-quitter").onclick = async () => { await supabase.auth.signOut(); ecranConnexion(); };
  const form = document.getElementById("double-auth");
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const bt = form.querySelector('button[type="submit"]'); bt.disabled = true;
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: facteur.id, code: form.code.value.trim() });
    if (error) { bt.disabled = false; const m = form.querySelector(".erreur") || form.insertBefore(document.createElement("p"), bt); m.className = "erreur"; m.textContent = "Code incorrect ou expiré. Saisissez le nouveau code affiché."; form.code.select(); return; }
    demarrer();
  });
}

/* Points de contrôle des documents (11 novembre 2026, règles reprises de l'appli iPhone de Vincent). */
const AIDE_CONTROLE = {
  identite: "À contrôler : pièce en cours de validité, recto et verso, numéro de 9 à 12 caractères. Hors Union européenne, EEE et Suisse : titre de séjour qui autorise à travailler. Cartes d'identité de majeurs délivrées entre 2004 et 2013 (date de fin imprimée entre 2014 et 2023) : valables 5 ans de plus que la date imprimée.",
  urssaf: `À contrôler : attestation de moins de 6 mois, même SIREN que le dossier, code de sécurité de 15 caractères à vérifier sur <a href="https://www.urssaf.fr/accueil/outils-documentation/outils/verification-attestation.html" target="_blank" rel="noopener">urssaf.fr</a> (micro-entrepreneur : <a href="https://www.autoentrepreneur.urssaf.fr/portail/accueil/verification-attestations.html" target="_blank" rel="noopener">autoentrepreneur.urssaf.fr</a>).`,
  siret: "À contrôler : avis de situation INSEE ou Kbis de moins de 3 mois, même SIRET que le dossier, établissement actif.",
  rc_pro: "À contrôler : assureur, numéro de contrat, date de fin, activités couvertes (ménage à domicile, locaux professionnels, vitres…).",
};

/** Inscription suspecte : lien dans le message, ville sans rapport avec le code postal français, téléphone invalide. */
const suspect = i => /(https?:\/\/|www\.|\b[a-z0-9-]+\.(online|xyz|top|site|click|link|ru|id|info|biz|shop|store|live|icu)\b)/i.test(`${i.message || ""} ${i.prenom || ""} ${i.nom || ""}`) ? "Lien suspect"
  : i.telephone && !/^(\+33|0)[1-9]\d{8}$/.test(String(i.telephone).replace(/[\s.-]/g, "")) ? "Téléphone invalide" : "";
const TYPES_INSCRIPTION = { client: "Client", cleaneur: "Cleaner", conciergerie: "Conciergerie", rappel: "À rappeler" };
const CRENEAUX_RAPPEL = { matin: "le matin", midi: "à midi", apres_midi: "l'après-midi", soir: "en soirée" };
let onglet = "accueil";

/** Rubriques du back-office : identifiant, nom, icône. */
const RUBRIQUES_BO = [["prelancement", "Préparation du lancement", "equipe"], ["villes-ouverture", "Carte d'ouverture", "position"], ["conformite", "Dossier de conformité", "garantie"],
  ["parrainage", "Parrainage", "coeur"], ["reponses", "Réponses toutes prêtes", "message"], ["controle-auto", "Contrôle automatique", "recherche"], ["sante", "Santé du site", "garantie"], ["sentinel", "Sentinel X", "garantie"], ["concurrents", "Concurrents", "recherche"], ["coffre", "Coffre-fort", "cle"], ["mise-en-route", "Mise en route des conciergeries", "cle"], ["secretariat", "Secrétariat", "document"], ["affaires", "Centre des affaires", "paiement"], ["prospection", "Prospection", "equipe"], ["recrutement", "Recrutement", "cleaneurs"], ["ouverture", "Ouverture des réservations", "cle"], ["demandes", "Demandes", "calendrier"], ["inscriptions", "Formulaires et rappels", "avis"], ["dossiers", "Dossiers Cleaners", "cleaneurs"], ["carte", "Carte des Cleaners", "position"], ["carte-clients", "Carte des clients", "position"], ["couverture", "Couverture Cleaners", "position"], ["cesu", "Emploi sans SIRET (CESU et TESE)", "document"],
  ["litiges", "Litiges", "garantie"], ["controle", "Selfies et avertissements", "photo"], ["support", "Support", "telephone"], ["secteurs", "Villes où recruter", "position"], ["zones", "Zones et partenaires", "position"], ["risques", "Risques de contournement", "garantie"], ["visites", "Visites", "instantane"], ["ia", "Cleaneroo AI", "instantane"], ["tarifs", "Tarifs", "paiement"], ["design", "Nouveau design (aperçu)", "instantane"], ["signature", "Signature îles (aperçu)", "position"], ["connexions", "Connexions logiciels", "logement"], ["comptes", "Comptes clients", "equipe"], ["notifications", "Notifications", "cloche"], ["moncompte", "Mon compte", "equipe"],
  ["corriger", "À corriger (démo)", "document"], ["pilote", "Pilote et agents", "instantane"]];
/** Menu du haut (2 décembre 2026) : 5 groupes ; le menu de gauche liste les rubriques du groupe ouvert. */
const GROUPES = [["accueil", "Aujourd'hui", ["accueil", "notifications", "moncompte"]], ["pilote", "Pilote", ["pilote", "controle-auto", "sante", "sentinel", "concurrents", "coffre", "secretariat", "affaires"]], ["operations", "Demandes", ["demandes", "litiges", "support", "reponses"]],
  ["cleaners", "Cleaners", ["dossiers", "carte", "secteurs", "controle", "cesu"]], ["clients", "Clients", ["comptes", "carte-clients", "couverture", "mise-en-route", "inscriptions", "parrainage", "zones", "visites", "connexions"]], ["prospection", "Prospection", ["prospection", "recrutement"]],
  ["reglages", "Réglages", ["villes-ouverture", "prelancement", "ouverture", "conformite", "tarifs", "design", "ia", "risques", "corriger"]]];
/** Rubriques déjà passées au style sombre (les autres suivront). */
const RUBRIQUES_SOMBRES = RUBRIQUES_BO.map(x => x[0]);   // toutes les rubriques (harmonisation du 02/12/2026)
const groupeDe = id => GROUPES.find(g => g[2].includes(id)) || GROUPES[0];
let compteurs = {};
let derniersChiffres = null;   // chiffres complets du pilotage, pour le bandeau agent
/** Chiffres clés (en tête et pastilles du menu), relus à chaque changement de rubrique. */
async function chargerCompteurs() {
  // Mêmes données et mêmes règles que l'accueil et les listes (gestion-pilotage.js).
  const c = chiffres(await chargerPilotage());
  derniersChiffres = c;
  compteurs = { aVerifier: c.demandesAVerifier, litiges: c.litiges, dossiers: c.aVerifierDossiers, rappels: c.rappels,
    support: c.supportAValider, cesu: c.cesuAValider, ia: c.iaAReprendre, sansSecteur: c.sansSecteur };   // 09/12/2026
  dessinerNav(); dessinerKpi();
}
function dessinerMenuHaut() {
  const menu = document.getElementById("bo-menu");
  if (!menu) return;
  const badges = { operations: [(compteurs.aVerifier || 0) + (compteurs.litiges || 0) + (compteurs.support || 0), "corail"],
    cleaners: [(compteurs.dossiers || 0) + (compteurs.cesu || 0) + (compteurs.sansSecteur || 0), "corail"], clients: [compteurs.rappels || 0, "bleu"],
    reglages: [compteurs.ia || 0, "bleu"] };
  const actif = groupeDe(onglet)[0];
  menu.innerHTML = GROUPES.map(([id, nom, rubs]) => `<button type="button" data-groupe="${id}" class="${id === actif ? "choisi" : ""}"${id === actif ? ' aria-current="page"' : ""}>${nom}${badges[id]?.[0] ? `<b class="bo-badge ${badges[id][1]}">${badges[id][0]}</b>` : ""}</button>`).join("");
  menu.querySelectorAll("[data-groupe]").forEach(b => b.onclick = () => aller(GROUPES.find(g => g[0] === b.dataset.groupe)[2][0]));
}
function dessinerNav() {
  dessinerMenuHaut();
  const nav = document.getElementById("bo-nav");
  if (!nav) return;
  const [, nomGroupe, rubs] = groupeDe(onglet);
  document.querySelector(".bo")?.classList.toggle("bo-mode-accueil", onglet === "accueil");
  document.body.classList.toggle("bo-fond-photo", onglet === "accueil");
  document.querySelector(".bo")?.classList.toggle("bo-sombre", RUBRIQUES_SOMBRES.includes(onglet));
  const badge = { demandes: compteurs.aVerifier, inscriptions: compteurs.rappels, dossiers: compteurs.dossiers, litiges: compteurs.litiges,
    support: compteurs.support, cesu: compteurs.cesu, ia: compteurs.ia, carte: compteurs.sansSecteur };
  // Menu de gauche dans l'ordre du groupe (07/12/2026) : la rubrique la plus utile en premier.
  nav.innerHTML = `<div class="bo-marque">${nomGroupe}</div>` + rubs.map(id => RUBRIQUES_BO.find(r => r[0] === id)).filter(Boolean).map(([id, nom, ico]) => `<button type="button" data-onglet="${id}" class="${onglet === id ? "choisi" : ""}">
    ${icone(ico)}<span>${nom}</span>${badge[id] ? `<span class="badge ${["inscriptions", "ia", "carte"].includes(id) ? "calme" : ""}">${badge[id]}</span>` : ""}</button>`).join("");
  nav.querySelectorAll("[data-onglet]").forEach(bt => bt.onclick = () => { onglet = bt.dataset.onglet; liste(); window.scrollTo(0, 0); });
}
function dessinerKpi() {
  const k = document.getElementById("bo-kpi");
  if (!k) return;
  // Accueil (02/12/2026) : les chiffres sont sur l'écran « Aujourd'hui » ; plus de rangée de compteurs au-dessus des rubriques.
  k.innerHTML = ""; return;
  const v = x => x ?? "…";
  k.innerHTML = [["demandes", v(compteurs.aVerifier), "Demandes à vérifier", compteurs.aVerifier > 0], ["demandes", v(compteurs.enLigne), "Prestations en cours", false],
    ["inscriptions", v(compteurs.inscrits), `Inscrits au lancement · +${v(compteurs.inscrits7)} en 7 j`, false], ["dossiers", v(compteurs.dossiers), "Dossiers à vérifier", compteurs.dossiers > 0],
    ["litiges", v(compteurs.litiges), "Litiges ouverts", compteurs.litiges > 0]]
    .map(([id, n, t, alerte]) => `<button type="button" class="kpi ${alerte ? "alerte" : ""}" data-kpi="${id}"><b>${n}</b><span>${t}</span></button>`).join("");
  k.querySelectorAll("[data-kpi]").forEach(b => b.onclick = () => { onglet = b.dataset.kpi; if (onglet === "demandes") filtre = "VERIFICATION"; liste(); });
}
/** Titre de la rubrique ouverte (remplace l'ancienne rangée d'onglets, le menu est à gauche). */
const ongletsHtml = () => "";
/** À quoi sert chaque rubrique, en une phrase sous son titre (07/12/2026, Vincent : « on ne sait pas où aller »). */
const DESCRIPTIONS = {
  "villes-ouverture": "Commune par commune : qui attend, combien de Cleaners sont prêts, et où ouvrir en premier.",
  conformite: "Les preuves que Cleaneroo n'est l'employeur de personne, à jour et exportables en PDF.",
  parrainage: "Qui parraine qui, et les avantages gagnés (jamais d'argent versé).",
  "controle-auto": "Le robot contrôle chaque nuit tous les écrans, corrige ce qu'il peut et vous montre ce qui reste.",
  sentinel: "Le centre de sécurité : chaque chiffre vient d'une vraie source, chaque agent non branché est marqué en attente. Rien n'est modifié d'ici.",
  sante: "L'état technique du site : tâches automatiques, programmes serveur, stockage. Lecture seule ; une veille vous prévient en cas de problème.",
  reponses: "Des réponses vérifiées, dans les 4 langues, à copier dans WhatsApp ou un e-mail.",
  pilote: "Les agents lisent vos données et proposent quoi faire, avec leur raison. Rien ne part sans votre accord.",
  demandes: "Les réservations des clients, de la vérification à la validation. Cliquez une ligne pour ouvrir la demande.",
  litiges: "Les signalements des clients après une prestation : réponse attendue sous 72 h.",
  support: "Les questions des clients et des Cleaners, et leurs conversations avec l'équipe.",
  dossiers: "Les Cleaners inscrits : vérifier leurs pièces, relancer, valider. Cliquez une ligne pour ouvrir sa fiche.",
  carte: "Où sont les Cleaners et la zone que chacun couvre.",
  "carte-clients": "Où sont les clients (commune), colorés par situation.",
  couverture: "Combien de Cleaners couvrent chaque département, d'après leur zone et leur rayon.",
  secteurs: "Les villes où des clients attendent un Cleaner : où recruter d'abord.",
  controle: `Les photos du jour à comparer à la pièce d'identité, et les avertissements (au-delà de ${REGLES.AVERTISSEMENTS_MAX} sur 12 mois : compte désactivé).`,
  cesu: "Emploi sans SIRET : salariés CESU (chez les particuliers) et TESE (chez les professionnels) : vérifier, valider, régler le service.",
  comptes: "Les comptes clients. Cleaners et salariés CESU se gèrent dans le groupe Cleaners ; « Tous les comptes », en fin de filtres, les montre tous. Cliquez une ligne pour ouvrir la fiche.",
  inscriptions: "Les formulaires remplis sans compte : demandes de rappel, liste d'attente.",
  recrutement: "Faire venir des Cleaners, territoire par territoire : quoi faire, pubs prêtes, résultats et ambassadeurs.",
  zones: "Les zones où l'on démarche, et les partenaires.", visites: "La fréquentation du site.",
  connexions: "Les conciergeries qui veulent relier leur logiciel de gestion.",
  prelancement: "Les inscrits et les secteurs, avant l'ouverture des réservations.",
  ouverture: "Ce qui manque pour ouvrir les réservations, et l'interrupteur.",
  tarifs: "Les prix du catalogue, publiés pour les nouvelles demandes.", ia: "L'activité de Cleaneroo AI.",
  risques: "Les signaux de contournement de la plateforme.", corriger: "Les notes posées sur les écrans de la démo.",
  notifications: "Toutes les alertes : un clic ouvre la personne ou la demande concernée.",
  moncompte: "Votre nom, votre téléphone, votre e-mail de connexion et votre mot de passe.",
};
const titreBO = () => `<h1 class="bo-titre">${RUBRIQUES_BO.find(r => r[0] === onglet)?.[1] || "Back-office"}</h1><div class="trait-corail"></div>${DESCRIPTIONS[onglet] ? `<p class="bo-description">${DESCRIPTIONS[onglet]}</p>` : ""}`;
const brancherOnglets = () => { dessinerNav(); vue.querySelectorAll("[data-onglet]").forEach(bt => bt.onclick = () => { onglet = bt.dataset.onglet; liste(); }); };

/** Demandes de connexion directe à un logiciel de gestion (page « Importer mes logements », 20/11/2026). */
async function listeConnexions() {
  const { data, error } = await supabase.from("demandes_connexion").select("*").order("cree_le", { ascending: false }).limit(500);
  if (error) { vue.innerHTML = `${titreBO()}<p class="erreur">${esc(error.message)}</p>`; return; }
  vue.innerHTML = `${titreBO()}<p class="muet">Conciergeries qui veulent relier leur logiciel de gestion. Rappelez-les pour activer la connexion ; ne recevez jamais une clé d'accès par e-mail.</p>
    ${data.length ? `<table class="tableau-simple"><tr><th>Date</th><th>Logiciel</th><th>Logements</th><th>Téléphone</th><th>Message</th><th>Statut</th></tr>
    ${data.map(d => `<tr><td>${new Date(d.cree_le).toLocaleDateString("fr-FR")}</td><td>${esc(d.logiciel)}</td><td>${d.logements}</td><td>${esc(d.telephone)}</td><td>${esc(d.message)}</td>
      <td><select data-statut-connexion="${d.id}">${["A_RAPPELER", "EN_COURS", "CONNECTEE", "ABANDON"].map(s => `<option ${d.statut === s ? "selected" : ""}>${s}</option>`).join("")}</select></td></tr>`).join("")}</table>`
      : `<p class="petit">Aucune demande pour l'instant.</p>`}`;
  vue.querySelectorAll("[data-statut-connexion]").forEach(s => s.onchange = () => supabase.from("demandes_connexion").update({ statut: s.value }).eq("id", s.dataset.statutConnexion));
}

let filtreInscriptions = "TOUS";
async function listeInscriptions() {
  const { data, error } = await supabase.from("inscriptions").select("*").order("cree_le", { ascending: false }).limit(1000);
  if (error) { vue.innerHTML = `<p class="erreur">${esc(error.message)}</p>`; return; }
  const n = t => data.filter(i => i.type === t).length;
  const csv = () => {
    const lignes = [["type", "prenom", "nom", "email", "telephone", "code_postal", "ville", "profil", "creneau", "message", "inscrit_le"],
      ...data.map(i => [i.type, i.prenom, i.nom, i.email, i.telephone, i.code_postal, i.ville, i.profil, i.creneau, i.message, i.cree_le])];
    const texte = lignes.map(l => l.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + texte], { type: "text/csv;charset=utf-8" }));
    a.download = "inscriptions-cleaneroo.csv"; a.click();
  };
  const FILTRES_I = [["TOUS", "Tous", data.length], ["rappel", "À rappeler", data.filter(i => i.type === "rappel" && !i.rappele_le).length], ["client", "Clients", n("client")], ["cleaneur", "Cleaners", n("cleaneur")], ["conciergerie", "Conciergeries", n("conciergerie")]];
  if (!FILTRES_I.some(f => f[0] === filtreInscriptions)) filtreInscriptions = "TOUS";
  const visibles = data.filter(i => filtreInscriptions === "TOUS" || i.type === filtreInscriptions);
  const etat = i => i.type === "rappel" ? (i.rappele_le ? ["VALIDE", `Rappelé le ${new Date(i.rappele_le).toLocaleDateString("fr-FR")}`] : ["A_VERIFIER", `À rappeler${CRENEAUX_RAPPEL[i.creneau] ? ` ${CRENEAUX_RAPPEL[i.creneau]}` : ""}`])
    : i.type === "cleaneur" ? (i.valide_le ? ["VALIDE", "Validé (offre de lancement)"] : ["BROUILLON", "À valider"]) : ["BROUILLON", "Liste d'attente"];
  const nomFiltre = FILTRES_I.find(f => f[0] === filtreInscriptions)[1];
  vue.innerHTML = `${titreBO()}
    <p class="bo-explication">Formulaires remplis sur le site <b>sans créer de compte</b> (liste d'attente, « Être rappelé », ancienne inscription Cleaner). Les comptes créés sont dans « Préparation du lancement » et « Dossiers Cleaners ».</p>
    <div class="bo-barre">
      <div class="bo-filtres">${FILTRES_I.map(([id, nom, nb]) => `<button type="button" data-filtre-inscr="${id}" class="${filtreInscriptions === id ? "choisi" : ""}">${nom}<b>${nb}</b></button>`).join("")}</div>
      <button type="button" class="bo-plus bo-plus-droite" id="export">${icone("document")} Télécharger la liste (Excel)</button>
    </div>
    ${visibles.length ? `<div class="bo-tableau-boite"><table class="bo-tableau">
      <thead><tr><th>Type</th><th>Personne</th><th>Contact</th><th>Ville</th><th>Reçu le</th><th>Statut</th><th>Actions</th></tr></thead><tbody>
      ${visibles.map(i => { const [cl, lib] = etat(i); return `<tr>
        <td>${TYPES_INSCRIPTION[i.type] || i.type}${i.type === "rappel" && i.profil ? `<span class="bo-sous">${esc(i.profil)}</span>` : ""}</td>
        <td><b>${esc(`${i.prenom || ""} ${i.nom || ""}`.trim() || "–")}</b>${suspect(i) ? `<span class="bo-manque">${icone("alerte")} ${suspect(i)}</span>` : ""}${i.message ? `<span class="bo-sous">${esc(i.message)}</span>` : ""}</td>
        <td>${i.telephone ? `<a href="tel:${esc(i.telephone)}">${esc(i.telephone)}</a>` : ""}${i.email ? `<span class="bo-sous"><a href="mailto:${esc(i.email)}">${esc(i.email)}</a></span>` : ""}</td>
        <td>${esc(i.ville || "–")}<span class="bo-sous">${esc(i.code_postal || "")}</span></td>
        <td>${new Date(i.cree_le).toLocaleDateString("fr-FR")}</td>
        <td><span class="bo-etat ${cl}">${lib}</span></td>
        <td class="bo-actions">${i.type === "cleaneur" ? (i.valide_le ? `<button type="button" class="bo-mini" data-valider="${i.id}" data-valeur="non">Annuler la validation</button>` : `<button type="button" class="bo-mini" data-valider="${i.id}" data-valeur="oui">Valider</button>`) : ""}
          ${i.type === "rappel" ? `<button type="button" class="bo-mini" data-rappele="${i.id}" data-valeur="${i.rappele_le ? "non" : "oui"}">${i.rappele_le ? "Remettre à rappeler" : "Rappelé"}</button>` : ""}
          <button type="button" class="bo-mini danger" data-spam="${i.id}">Supprimer (spam)</button></td></tr>`; }).join("")}</tbody></table></div>
      <p class="bo-pied">${visibles.length} ${visibles.length > 1 ? "formulaires" : "formulaire"} · filtre « ${nomFiltre} »</p>`
      : `<div class="bo-vide-bloc"><p><b>Aucun formulaire dans « ${nomFiltre} ».</b></p><p>${data.length ? `${data.length} en tout dans les autres filtres.` : "Personne n'a encore rempli de formulaire sans compte."}</p>${data.length ? `<button type="button" class="bo-plus" data-filtre-inscr="TOUS">Voir tous les formulaires</button>` : ""}</div>`}`;
  vue.querySelectorAll("[data-filtre-inscr]").forEach(b => b.onclick = () => { filtreInscriptions = b.dataset.filtreInscr; listeInscriptions(); });
  brancherOnglets();
  document.getElementById("export").onclick = csv;
  vue.querySelectorAll("[data-rappele]").forEach(bt => bt.onclick = async () => {   // 22/12/2026 : rappel fait (fonction marquer_rappele)
    bt.disabled = true;
    const { error } = await supabase.rpc("marquer_rappele", { p_id: bt.dataset.rappele, p_rappele: bt.dataset.valeur === "oui" });
    if (error) { annoncer(`Enregistrement impossible : ${error.message}`, { erreur: true }); bt.disabled = false; return; }
    listeInscriptions();
  });
  vue.querySelectorAll("[data-spam]").forEach(bt => bt.onclick = async () => {
    if (!await confirmer({ titre: "Supprimer ce formulaire ?", texte: "Il est effacé définitivement (spam).", bouton: "Supprimer", danger: true })) return;
    bt.disabled = true;
    const { error } = await supabase.from("inscriptions").delete().eq("id", bt.dataset.spam);
    if (error) { annoncer(`Suppression impossible : ${error.message}`, { erreur: true }); bt.disabled = false; return; }
    annoncer("Formulaire supprimé"); listeInscriptions();
  });
  // Validation d'un dossier Cleaneur : une place de l'offre de lancement est attribuée (ordre de validation).
  vue.querySelectorAll("[data-valider]").forEach(bt => bt.onclick = async () => {
    const oui = bt.dataset.valeur === "oui";
    if (!await confirmer(oui ? { titre: "Valider cette inscription ?", texte: "Une place de l'offre de lancement lui est attribuée.", bouton: "Valider" }
      : { titre: "Annuler la validation ?", bouton: "Annuler la validation", danger: true, annuler: "Garder" })) return;
    bt.disabled = true;
    const { error } = await supabase.rpc("valider_dossier_cleaneur", { inscription: bt.dataset.valider, valide: oui });
    if (error) { annoncer(`Action impossible : ${error.message}`, { erreur: true }); bt.disabled = false; return; }
    annoncer(oui ? "Inscription validée" : "Validation annulée"); listeInscriptions();
  });
}

/* Dossiers des Cleaneurs inscrits avec un compte : profil, documents scannés, validation (place de l'offre de lancement). */
const ETAT_DOSSIER = { BROUILLON: "À compléter", A_VERIFIER: "À vérifier", VALIDE: "Validé", REFUSE: "À corriger" };
const NOM_DOC = Object.fromEntries(DOCUMENTS_CLEANEUR.map(d => [d.type, d.nom]));
nomsAttestations().then(n => Object.assign(NOM_DOC, n));
/** Contrôle des Cleaneurs (13 novembre 2026, déplacé de l'espace Cleaneur) : selfies du jour à comparer à la pièce d'identité, avertissements. */
async function listeControle() {
  vue.innerHTML = `${titreBO()}<p class="muet">Photos de vérification des 7 derniers jours à comparer à la pièce d'identité, et avertissements : au-delà de ${REGLES.AVERTISSEMENTS_MAX} sur 12 mois, le compte du Cleaner est désactivé.</p>
    <div id="selfies-admin" class="selfies-admin"></div><div id="salaries-admin" class="selfies-admin"></div><div id="avertissements-admin"></div>`;
  brancherOnglets();
  blocSelfiesAdmin(vue.querySelector("#selfies-admin"));
  blocSalariesAdmin(vue.querySelector("#salaries-admin"));
  blocAvertissementsAdmin(vue.querySelector("#avertissements-admin"));
}

/* Dossiers Cleaners (02/12/2026, retour de Vincent : « trop gros, si on a 100 demandes ça ne va pas ») : liste dense en lignes,
 * filtres par état avec leur nombre, recherche, tri, 50 lignes à la fois. Les « À vérifier » d'abord. Ligne = ouvrir le dossier. */
let filtreDossiers = null, rechercheDossiers = "", triDossiers = "envoi", affichesDossiers = 50, typeDossiers = "TOUS";
// Salariés CESU dans « Dossiers Cleaners » (03/12/2026, Vincent) : une colonne « Type » distingue indépendants et salariés CESU.
const ETAT_CESU_DOSSIER = { INCOMPLET: "BROUILLON", EN_VERIFICATION: "A_VERIFIER", VALIDE: "VALIDE", RETIRE: "REFUSE" };
async function salariesCesu() {
  const { data: g } = await supabase.rpc("cesu_gestion").then(r => r, () => ({ data: null }));
  const profils = g?.profils || [];
  const fiches = await Promise.all(profils.map(p => supabase.rpc("cesu_fiche_salarie", { p_id: p.id }).then(r => r.data, () => null)));
  return profils.map((p, i) => { const f = fiches[i] || {};
    return { id: p.id, cesu: true, prenom: p.prenom || "", nom: p.nom || "", email: f.email || "", telephone: f.telephone || "", ville: p.ville || "", code_postal: p.code_postal || "",
      zone_km: f.rayon_km, siret: "", dossier: attendEquipe(p) && p.statut !== "VALIDE" ? "A_VERIFIER" : ETAT_CESU_DOSSIER[p.statut] || "BROUILLON", cree_le: p.cree_le, dossier_soumis_le: null, manques: f.manques || [] }; });
}
const ORDRE_DOSSIER = { A_VERIFIER: 0, REFUSE: 1, BROUILLON: 2, VALIDE: 3 };
/* Jeton d'affichage (30/12/2026, Michael : « je n'arrive pas à ouvrir le dossier quand je clique dessus ») : une liste encore en
 * chargement (filtre choisi pendant le premier chargement, téléphone lent) recouvrait la fiche qu'on venait d'ouvrir. Chaque écran
 * des dossiers prend un jeton ; un chargement dépassé ne dessine plus rien. */
let jetonDossiers = 0;
/** Relance préremplie (l'administrateur la relit et l'envoie lui-même). */
function messageRelance(d, m) {
  const manque = [...m.refusees.map(x => `${x} (à renvoyer)`), ...m.pieces.filter(x => !m.refusees.includes(x)), ...m.infos];
  return `Bonjour ${d.prenom || ""},\n\nVotre dossier Cleaneroo est presque prêt. ${manque.length ? `Il manque encore : ${manque.join(", ")}.` : "Il ne reste qu'à l'envoyer pour vérification."}\nVous pouvez le compléter depuis votre espace Cleaner, rubrique « Mon compte ».\n\nÀ bientôt,\nL'équipe Cleaneroo`;
}
/* Parcours des Cleaners (étape 3 de la maquette, 10/12/2026) : les 4 étapes d'un dossier, avec le nombre de Cleaners à chacune.
 * Un clic choisit le même filtre que les boutons de la liste. Vraies données uniquement. */
function parcoursDossiers(data, n, actif) {
  const total = data.length || 0;
  const sansSecteur = data.filter(d => d.dossier === "VALIDE" && !(d.ville || d.code_postal)).length;
  const ETAPES = [["BROUILLON", "Inscription en cours", "Pièces ou informations à envoyer", "#7FB4F0"], ["A_VERIFIER", "Pièces envoyées", "À vérifier par l'équipe", "#F08A68"],
    ["REFUSE", "À corriger", "Une pièce a été refusée", "#F2C27B"], ["VALIDE", "Validés", sansSecteur ? `${sansSecteur} sans ville d'intervention` : "Prêts à recevoir des demandes", "#2BC4B4"]];
  return `<div class="bo-parcours" role="group" aria-label="Parcours des Cleaners">${ETAPES.map(([id, nom, aide, c], i) => { const k = n(id);
    return `<button type="button" class="bo-parcours-etape ${actif === id ? "choisi" : ""}" data-filtre-dossier="${id}" style="--c:${c}" aria-pressed="${actif === id}">
      <span class="bo-parcours-num">0${i + 1}</span><b>${k}</b><span class="bo-parcours-nom">${nom}</span><span class="bo-parcours-aide">${aide}</span>
      ${(c2 => c2 && c2 < k ? `<span class="bo-parcours-detail">${k - c2} Cleaner${k - c2 > 1 ? "s" : ""} indépendant${k - c2 > 1 ? "s" : ""} · ${c2} salarié${c2 > 1 ? "s" : ""} CESU</span>` : "")(data.filter(d => d.dossier === id && d.cesu).length)}
      <span class="bo-parcours-jauge"><i style="width:${total ? Math.round(k / total * 100) : 0}%"></i></span></button>`; }).join('<span class="bo-parcours-fleche" aria-hidden="true">›</span>')}</div>`;
}
/* « Comment avez-vous connu Cleaneroo ? » (22/12/2026) : réponses des Cleaners, liste de REGLES.CONNU_PAR (outils/base-connu-par.sql). */
async function blocConnuPar(boite) {
  if (!boite) return;
  const lire = nom => supabase.rpc(nom).then(r => r.data || [], () => []);
  const [cl, cli] = await Promise.all([lire("stats_connu_par"), lire("stats_connu_par_clients")]);
  if ((!cl.length && !cli.length) || !boite.isConnected) return;
  const groupe = (titre, rows, cle) => {
    if (!rows.length) return "";
    const total = rows.reduce((t, x) => t + x[cle], 0);
    return `<div class="carte"><p style="margin:0 0 6px"><b>${titre}</b> <span class="bo-sous">${total}</span></p>${rows.map(x => `<p style="margin:4px 0">${esc(libelleConnuPar(x.connu_par))} : <b>${x[cle]}</b>
      <span class="bo-sous">${Math.round(x[cle] / total * 100)} %</span></p>`).join("")}</div>`;
  };
  boite.querySelector("div").innerHTML = groupe("Cleaners et salariés CESU", cl, "cleaners") + groupe("Clients", cli, "clients");
  boite.hidden = false;
}
async function listeDossiers() {
  const moi = ++jetonDossiers;
  let data;
  try { data = await dossiersCleaneurs(); } catch (e) { vue.innerHTML = `${titreBO()}<p class="erreur">${esc(e.message)}</p>`; brancherOnglets(); return; }
  const cesuL = await salariesCesu().catch(() => []);
  const tous = [...data, ...cesuL];
  const nType = t => tous.filter(d => t === "TOUS" || (t === "CESU") === !!d.cesu).length;
  data = tous.filter(d => typeDossiers === "TOUS" || (typeDossiers === "CESU") === !!d.cesu);
  const [microL, docsL] = await Promise.all([supabase.rpc("micro_en_cours").then(r => r.data, () => null),
    supabase.from("documents_cleaneur").select("cleaneur_id, type, statut").then(r => r.data, () => null)]);
  if (onglet !== "dossiers" || moi !== jetonDossiers) return;
  const micro = new Map((microL || []).map(m => [m.id, m.micro_demande_le]));
  const docs = docsL || [];
  const n = e => data.filter(d => d.dossier === e).length;
  if (!filtreDossiers) filtreDossiers = n("A_VERIFIER") ? "A_VERIFIER" : "TOUS";
  const FILTRES = [["A_VERIFIER", "À vérifier"], ["REFUSE", "À corriger"], ["BROUILLON", "À compléter"], ["VALIDE", "Validés"], ["TOUS", "Tous"]];
  const q = rechercheDossiers.trim().toLowerCase();
  const date = x => x ? new Date(x).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "–";
  const tri = { envoi: (a, b) => (ORDRE_DOSSIER[a.dossier] - ORDRE_DOSSIER[b.dossier]) || (new Date(b.dossier_soumis_le || b.cree_le) - new Date(a.dossier_soumis_le || a.cree_le)),
    inscription: (a, b) => new Date(b.cree_le) - new Date(a.cree_le), nom: (a, b) => `${a.nom} ${a.prenom}`.localeCompare(`${b.nom} ${b.prenom}`, "fr"),
    ville: (a, b) => (a.ville || "~").localeCompare(b.ville || "~", "fr") }[triDossiers];
  const liste = data.filter(d => filtreDossiers === "TOUS" || d.dossier === filtreDossiers)
    .filter(d => !q || `${d.prenom} ${d.nom} ${d.email} ${d.ville} ${d.code_postal} ${d.telephone} ${d.siret}`.toLowerCase().includes(q)).sort(tri);
  const mDe = d => d.cesu ? { pieces: d.manques, infos: [], refusees: [] } : manquesDossier(d, docs);
  const ligne = d => { const m = mDe(d); const [act, texteAction] = d.cesu
      ? (d.dossier === "A_VERIFIER" ? ["verifier", "À vérifier (rubrique Salariés CESU)"] : d.dossier === "BROUILLON" ? ["relancer", `Relancer : ${d.manques.length} élément${d.manques.length > 1 ? "s" : ""} manquant${d.manques.length > 1 ? "s" : ""}`] : ["", d.dossier === "VALIDE" ? "Aucune" : "Retiré"])
      : actionDossier(d, m);
    const manque = [...m.pieces, ...m.infos];
    return `<tr data-dossier="${d.id}" tabindex="0">
      <td><span class="bo-etat ${d.dossier}">${ETAT_DOSSIER[d.dossier] || "À compléter"}</span></td>
      <td class="bo-m-plein"><b>${esc(`${d.prenom || ""} ${d.nom || ""}`.trim() || "Sans nom")}</b><span class="bo-sous">${esc(d.email)}${d.telephone ? ` · <a href="tel:${esc(d.telephone)}" data-stop>${esc(d.telephone)}</a>` : ""}</span>${micro.has(d.id) ? `<span class="bo-micro">Micro-entreprise en création</span>` : ""}</td>
      <td><span class="bo-type ${d.cesu ? "cesu" : ""}">${d.cesu ? "Salarié CESU" : "Indépendant"}</span></td>
      <td>${d.ville || d.code_postal ? `${esc(d.ville)} <span class="bo-sous">${esc(d.code_postal)} · ${d.zone_km || "?"} km</span>` : `<span class="bo-manque">non renseigné</span>`}</td>
      <td class="bo-m-cache">${date(d.cree_le)}${d.dossier_soumis_le ? `<span class="bo-sous">envoyé ${date(d.dossier_soumis_le)}</span>` : ""}${d.cesu ? "" : `<span class="bo-sous" title="Message de bienvenue (deux heures après la confirmation de l'e-mail)">bienvenue ${d.bienvenue_le ? date(d.bienvenue_le) : "–"}</span>`}</td>
      <td class="bo-m-plein">${d.dossier === "VALIDE" && !m.infos.length ? `<span class="bo-ok">Complet</span>` : manque.length ? `<span class="bo-manque">${esc(manque.slice(0, 3).join(", "))}${manque.length > 3 ? ` +${manque.length - 3}` : ""}</span>` : `<span class="bo-ok">Rien</span>`}${m.refusees.length ? `<span class="bo-sous">refusé : ${esc(m.refusees.join(", "))}</span>` : ""}</td>
      <td class="bo-m-plein"><span class="bo-action-ligne ${act === "verifier" ? "urgent" : act ? "important" : ""}">${esc(texteAction)}</span></td>
      <td class="bo-actions">${act === "verifier" ? `<button type="button" class="bo-mini" data-verifier="${d.id}">Vérifier les pièces</button>` : act === "relancer" ? `<button type="button" class="bo-mini" data-relancer="${d.id}">Relancer</button>` : ""}<button type="button" class="bo-icone" data-ecrire="${d.id}" aria-label="Écrire à ${esc(d.prenom || "ce Cleaner")}" title="Écrire">${icone("message")}</button></td></tr>`; };
  // File de vérification (07/12/2026) : un bouton clair en tête de liste, le plus ancien dossier d'abord.
  const fileVerif = tous.filter(d => !d.cesu && d.dossier === "A_VERIFIER").sort((a, b) => new Date(a.dossier_soumis_le || a.cree_le) - new Date(b.dossier_soumis_le || b.cree_le));
  const depuis = fileVerif[0] ? Math.max(0, Math.floor((Date.now() - new Date(fileVerif[0].dossier_soumis_le || fileVerif[0].cree_le)) / 864e5)) : 0;
  vue.innerHTML = `${titreBO()}
    ${fileVerif.length ? `<div class="bo-appel-action"><span class="bo-appel-ico">${icone("garantie")}</span>
      <div><b>${fileVerif.length} dossier${fileVerif.length > 1 ? "s" : ""} à vérifier</b><span>${depuis ? `Le plus ancien attend depuis ${depuis} jour${depuis > 1 ? "s" : ""}` : "Envoyé aujourd'hui"} · pièce par pièce, avec les points à contrôler</span></div>
      <button type="button" class="bo-bouton-plein" id="lancer-verif">Commencer la vérification ›</button></div>` : ""}
    ${parcoursDossiers(data, n, filtreDossiers)}
    <div class="bo-barre">
      <div class="bo-filtres" role="tablist">${FILTRES.map(([id, nom]) => `<button type="button" data-filtre-dossier="${id}" class="${filtreDossiers === id ? "choisi" : ""}">${nom}<b>${id === "TOUS" ? data.length : n(id)}</b></button>`).join("")}</div>
      <label class="bo-recherche">${icone("recherche")}<input type="search" id="recherche-dossiers" placeholder="Nom, e-mail, ville, téléphone, SIRET" value="${esc(rechercheDossiers)}" aria-label="Rechercher un Cleaner"></label>
      <label class="bo-tri">Type<select id="type-dossiers">${[["TOUS", "Tous"], ["INDEP", "Indépendants"], ["CESU", "Salariés CESU"]].map(([v, l]) => `<option value="${v}" ${typeDossiers === v ? "selected" : ""}>${l} (${nType(v === "INDEP" ? "X" : v)})</option>`).join("")}</select></label>
      <label class="bo-tri">Trier<select id="tri-dossiers">${[["envoi", "Priorité"], ["inscription", "Inscription récente"], ["nom", "Nom"], ["ville", "Ville"]].map(([v, l]) => `<option value="${v}" ${triDossiers === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    </div>
    ${liste.length ? `<div class="bo-tableau-boite"><table class="bo-tableau">
      <thead><tr><th>État</th><th>Cleaner</th><th>Type</th><th>Secteur</th><th>Inscrit le · bienvenue</th><th>Ce qui manque</th><th>Prochaine action</th><th>Actions</th></tr></thead>
      <tbody>${liste.slice(0, affichesDossiers).map(ligne).join("")}</tbody></table></div>
      ${liste.length > affichesDossiers ? `<button type="button" class="bo-plus" id="plus-dossiers">Afficher ${Math.min(50, liste.length - affichesDossiers)} de plus · ${liste.length} au total</button>` : `<p class="bo-pied">${liste.length} ${liste.length > 1 ? "dossiers" : "dossier"}</p>`}`
      : `<div class="bo-vide-bloc"><p><b>${q ? `Aucun Cleaner ne correspond à « ${esc(rechercheDossiers)} »` : `Aucun dossier dans « ${FILTRES.find(f => f[0] === filtreDossiers)[1]} »`}.</b></p>
        <p>${data.length ? `${data.length} dossier${data.length > 1 ? "s" : ""} Cleaner en tout.` : "Aucun Cleaner inscrit pour l'instant."}</p>${data.length && (filtreDossiers !== "TOUS" || q) ? `<button type="button" class="bo-plus" id="voir-tous-dossiers">Voir tous les dossiers</button>` : ""}</div>`}
    <details class="bo-replie" id="stats-supplements" hidden><summary>Suppléments pour imprévu (90 jours)</summary><div></div></details>
    <details class="bo-replie" id="stats-connu-par" hidden><summary>Comment les inscrits nous ont connus</summary><div></div></details>`;
  brancherOnglets();
  blocConnuPar(vue.querySelector("#stats-connu-par"));
  vue.querySelectorAll("[data-filtre-dossier]").forEach(b => b.onclick = () => { filtreDossiers = b.dataset.filtreDossier; affichesDossiers = 50; listeDossiers(); });
  const champ = vue.querySelector("#recherche-dossiers");
  let attente = null;
  champ.oninput = () => { clearTimeout(attente); attente = setTimeout(() => { rechercheDossiers = champ.value; const pos = champ.selectionStart; listeDossiers().then(() => { const c = vue.querySelector("#recherche-dossiers"); c?.focus(); c?.setSelectionRange(pos, pos); }); }, 250); };
  vue.querySelector("#tri-dossiers").onchange = e => { triDossiers = e.target.value; listeDossiers(); };
  vue.querySelector("#type-dossiers").onchange = e => { typeDossiers = e.target.value; listeDossiers(); };
  vue.querySelector("#plus-dossiers")?.addEventListener("click", () => { affichesDossiers += 50; listeDossiers(); });
  vue.querySelector("#lancer-verif")?.addEventListener("click", () => lancerVerification());
  vue.querySelector("#voir-tous-dossiers")?.addEventListener("click", () => { filtreDossiers = "TOUS"; rechercheDossiers = ""; listeDossiers(); });
  const ouvrir = (tr, e) => {
    if (e.target.closest("[data-stop]")) return;
    const d = data.find(x => x.id === tr.dataset.dossier);
    if (d?.cesu) return ficheCesuDansDossiers(d, !!e.target.closest("[data-verifier]"));
    if (e.target.closest("[data-verifier]")) return lancerVerification(d);
    if (e.target.closest("[data-relancer]")) return detailDossier(d, { messagerie: true, brouillon: messageRelance(d, manquesDossier(d, docs)) });
    detailDossier(d, { messagerie: !!e.target.closest("[data-ecrire]") });
  };
  vue.querySelectorAll("tr[data-dossier]").forEach(tr => { tr.onclick = e => ouvrir(tr, e); tr.onkeydown = e => { if (e.key === "Enter") ouvrir(tr, e); }; });
  // Suppléments pour imprévu (90 jours) : repérer les Cleaners qui en demandent trop souvent (plus d'un sur cinq missions = à surveiller).
  const { data: sup } = await supabase.rpc("stats_supplements").then(r => r, () => ({ data: null }));
  const z = vue.querySelector("#stats-supplements");
  if (z && sup?.length) { z.hidden = false; z.querySelector("div").innerHTML = `<p class="petit">Plus d'un supplément pour cinq missions : à surveiller.</p>
    <table class="bo-tableau"><thead><tr><th>Cleaner</th><th>Demandés</th><th>Acceptés</th><th>Missions</th><th>Taux</th></tr></thead><tbody>
    ${sup.map(s => { const taux = s.missions ? s.demandes / s.missions : 1;
      return `<tr><td>${esc(s.prenom || "")} ${esc(s.nom || "")}</td><td>${s.demandes}</td><td>${s.acceptes}</td><td>${s.missions}</td><td><span class="bo-etat ${taux > 0.2 ? "REFUSE" : "VALIDE"}">${Math.round(taux * 100)} %</span></td></tr>`; }).join("")}</tbody></table>`; }
}

/** Fiche d'un salarié CESU ouverte depuis « Dossiers Cleaners » (validation : rubrique Salariés CESU). */
async function ficheCesuDansDossiers(d, verifier) {
  ++jetonDossiers;
  if (verifier) return aller("cesu");
  vue.innerHTML = `<button class="lien-bouton" id="retour">‹ Tous les dossiers</button>
    <h1>${esc(`${d.prenom} ${d.nom}`.trim())}</h1><div class="trait-corail"></div>
    <p class="muet">Salarié(e) CESU · le particulier qui l'emploie sera son employeur ; Cleaneroo met en relation. <button type="button" class="lien-bouton" id="vers-cesu">Validation et réglages : rubrique Salariés CESU ›</button></p>
    <div data-fiche></div>`;
  vue.querySelector("#retour").onclick = () => listeDossiers();
  vue.querySelector("#vers-cesu").onclick = () => aller("cesu");
  const { ficheSalarie } = await import("./gestion-cesu.js");
  await ficheSalarie(vue.querySelector("[data-fiche]"), d.id);
  vue.querySelector("[data-fermer-fiche]")?.addEventListener("click", () => listeDossiers());
  window.scrollTo(0, 0);
}

/* Messagerie avec le Cleaner (01/12/2026, Vincent) : la conversation « Cleaneroo · Support » de son compte (fil support:<id>,
 * outils/base-messagerie.sql), lue et écrite directement depuis son dossier. Il la retrouve dans « Messages » de son espace. */
let minuterieMessagerie = null;   // conversation affichée dans un dossier (une seule à la fois)
export async function blocMessagerieCleaneur(zone, d, ouvrir, brouillon = "") {
  if (!zone) return;
  minuterieMessagerie?.arreter?.();
  const fil = `support:${d.id}`, qui = esc(d.prenom || "le Cleaner");
  // 09/12/2026 : mêmes bulles que « Support » (gestion-messenger.js), Entrée envoie.
  zone.innerHTML = `<details class="carte messagerie-dossier" id="messagerie" ${ouvrir ? "open" : ""} style="margin-top:14px">
    <summary><b>${icone("message")} Messagerie avec ${qui}</b> <span class="petit" data-non-lus></span></summary>
    <div class="msgr-bulles msgr-bulles-dossier" data-fil aria-live="polite"><p class="msgr-chargement">Chargement…</p></div>
    <form class="msgr-saisie" data-envoi autocomplete="off">
      <textarea name="texte" rows="1" maxlength="2000" placeholder="Écrire à ${qui}…" aria-label="Votre message"></textarea>
      <button type="submit" class="msgr-envoyer" aria-label="Envoyer"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6l-.02 6.53L15 12 3.38 13.87z"/></svg></button></form>
    <p class="msgr-aide"><span class="erreur" data-erreur></span>Entrée pour envoyer · Maj + Entrée pour aller à la ligne · ${qui} reçoit une notification et un e-mail.
      <button type="button" class="lien-bouton" data-vers-support>Ouvrir dans Support ›</button></p></details>`;
  const boite = zone.querySelector("[data-fil]"), form = zone.querySelector("[data-envoi]"), err = zone.querySelector("[data-erreur]");
  const personne = { nom: `${d.prenom || ""} ${d.nom || ""}`.trim() || "Cleaner", cle: String(d.id) };
  const conv = filConversation(boite, fil, personne, { apresLecture: data => {
    zone.querySelector("[data-non-lus]").textContent = data.length ? `· ${data.length} message${data.length > 1 ? "s" : ""}` : "· aucun échange"; } });
  minuterieMessagerie = conv;
  zone.querySelector("[data-vers-support]").onclick = () => { ouvrirAuRetour(fil); aller("support"); };
  await conv.charger(true);
  if (brouillon) form.texte.value = brouillon;
  brancherSaisie(form, async texte => {
    err.textContent = "";
    const e = await envoyerSupport(fil, texte);
    if (e) { err.textContent = `${e} `; return false; }
    await conv.charger(true); return true;
  });
  if (ouvrir) { zone.scrollIntoView({ behavior: "smooth", block: "start" }); form.texte.focus(); }
}

/* Vérification pas à pas (07/12/2026, Vincent : « on ne sait pas comment vérifier des profils ») : la file des dossiers « À vérifier »,
 * du plus ancien au plus récent ; d = un dossier précis (bouton de sa ligne ou de sa fiche). Écran : gestion-verification.js. */
async function lancerVerification(d = null) {
  const moi = ++jetonDossiers;
  onglet = "dossiers"; dessinerNav();
  vue.innerHTML = `${titreBO()}<p class="bo-pied">Chargement du dossier…</p>`;
  const tous = await dossiersCleaneurs().catch(() => []);
  if (moi !== jetonDossiers) return;
  const file = tous.filter(x => x.dossier === "A_VERIFIER").sort((a, b) => new Date(a.dossier_soumis_le || a.cree_le) - new Date(b.dossier_soumis_le || b.cree_le));
  const cible = d ? (tous.find(x => x.id === d.id) || d) : file[0];
  if (!cible) { annoncer("Aucun dossier à vérifier pour l'instant."); filtreDossiers = "TOUS"; return listeDossiers(); }
  const { ecranVerification } = await import("./gestion-verification.js");
  if (onglet !== "dossiers") return;
  await ecranVerification(vue, cible, {
    restants: file.filter(x => x.id !== cible.id).length,
    retour: () => { filtreDossiers = null; listeDossiers(); window.scrollTo(0, 0); },
    fiche: x => { detailDossier(x); window.scrollTo(0, 0); },
    suivant: () => { lancerVerification(); window.scrollTo(0, 0); },
  });
}

/* Ouvrir une fiche depuis la recherche, une notification ou une liste (07/12/2026, lot 2). */
async function ouvrirResultat(r) {
  window.scrollTo(0, 0);
  if (r.type === "cleaner") {
    const d = (await dossiersCleaneurs().catch(() => [])).find(x => x.id === r.id);
    if (d) return detailDossier(d);
    const c = (await salariesCesu().catch(() => [])).find(x => x.id === r.id);
    if (c) { onglet = "dossiers"; dessinerNav(); return ficheCesuDansDossiers(c, false); }
    return ouvrirFicheClient(r.item);
  }
  if (r.type === "client") return ouvrirFicheClient(r.item);
  if (r.type === "demande") {
    const { data } = await supabase.from("demandes").select("*").eq("id", r.id).maybeSingle().then(x => x, () => ({ data: null }));
    if (data) { onglet = "demandes"; dessinerNav(); return detail(data); }
    annoncer("Cette demande n'a pas pu s'ouvrir.", { erreur: true }); return;
  }
  if (r.type === "formulaire") return aller("inscriptions", r.item?.type || "TOUS");
}
async function ouvrirFicheClient(compte) {
  onglet = "comptes"; dessinerNav();
  const { ficheClient } = await import("./gestion-fiche-client.js");
  if (onglet !== "comptes") return;
  await ficheClient(vue, compte, {
    retour: () => { listeComptes(); window.scrollTo(0, 0); },
    ouvrirDemande: d => { onglet = "demandes"; dessinerNav(); detail(d); window.scrollTo(0, 0); },
    messagerie: (zone, personne, ouvrir) => blocMessagerieCleaneur(zone, personne, ouvrir),
    apresSuppression: () => { oublierRecherche(); listeComptes(); },
  });
  window.scrollTo(0, 0);
}
/** Ce qu'ouvre une notification, dit sur sa ligne. */
const cibleAlerte = n => { const t = `${n.titre || ""} ${n.texte || ""}`;
  return n.reference === "sante" ? "Voir la santé du site" : n.reference ? "Voir la demande" : /dossier/i.test(n.titre || "") && /vérifier|envoy/i.test(n.titre || "") ? "Vérifier le dossier"
    : /cesu/i.test(t) ? "Voir la fiche CESU" : /client|adresse|inscri|compte|rappel/i.test(n.titre || "") && (n.texte || "").includes(" · ") ? "Voir la fiche" : ""; };
/** Notification → la personne concernée (07/12/2026). Les alertes n'ont pas d'identifiant : la personne est retrouvée par le nom
 *  écrit au début du texte (« Lanto R · Particulier · … ») ; un seul résultat → sa fiche, sinon la recherche déjà tapée. */
async function ouvrirAlerte(n) {
  const titre = `${n.titre || ""}`, texte = `${n.texte || ""}`;
  if (n.reference === "sante") return aller("sante");   // 22/12/2026 : alerte de la veille technique
  if (n.reference) {
    const { data } = await supabase.from("demandes").select("*").eq("reference", n.reference).maybeSingle().then(x => x, () => ({ data: null }));
    if (data) { onglet = "demandes"; dessinerNav(); window.scrollTo(0, 0); return detail(data); }
  }
  if (/dossier/i.test(titre) && /vérifier|envoy/i.test(titre)) return aller("verifier");
  const qui = texte.split(" · ")[0].trim();
  if (/cesu/i.test(`${titre} ${texte}`)) {
    const c = qui ? (await salariesCesu().catch(() => [])).filter(x => chercher(qui, { cleaners: [x] }).length) : [];
    if (c.length === 1) { onglet = "dossiers"; dessinerNav(); window.scrollTo(0, 0); return ficheCesuDansDossiers(c[0], false); }
    return aller("cesu");
  }
  if (qui && qui.length >= 3 && /client|adresse|inscri|compte|rappel/i.test(titre)) {
    const trouver = async force => chercher(qui, await sourcesRecherche(force), 20).filter(r => r.type === "client" || r.type === "cleaner");
    let personnes = await trouver(false);
    if (!personnes.length) personnes = await trouver(true);   // inscription toute récente : la liste en mémoire peut dater d'une minute
    if (personnes.length === 1) return ouvrirResultat(personnes[0]);
    // 25/12/2026 : personne trouvée nulle part → le compte a été supprimé depuis la notification ; on le dit au lieu de « Vérifiez l'orthographe ».
    return ouvrirRecherche({ q: qui, ouvrir: ouvrirResultat, absent: personnes.length ? "" : `Aucun compte au nom de « ${qui} » : il a été supprimé depuis cette notification (par la personne ou depuis le back-office). Rien à faire.` });
  }
  const [rub] = rubriqueAlerte(n);
  return rub ? aller(rub) : aller("notifications");
}

/* Fiche Cleaner (07/12/2026, lot 2) : en-tête avec l'action qui compte (vérifier, relancer, écrire), puis quatre onglets :
 * Dossier (pièces), Profil (contact, secteur, SIRET, contrat, première mission, RC Pro), Missions, Messages. */
async function detailDossier(d, { messagerie = false, pieces = false, brouillon = "", ongletFiche = "" } = {}) {
  const moi = ++jetonDossiers;
  onglet = "dossiers"; dessinerNav();
  // Réponse immédiate au clic (30/12/2026) : sur un téléphone, le chargement de la fiche prend une ou deux secondes.
  if (!vue.querySelector(".bo-fiche-tete")) { vue.innerHTML = `${titreBO()}<p class="bo-pied">Ouverture de la fiche de ${esc(`${d.prenom || ""} ${d.nom || ""}`.trim() || "ce Cleaner")}…</p>`; window.scrollTo(0, 0); }
  const [tousDocs, missions] = await Promise.all([documentsDe(d.id).catch(() => []),
    supabase.from("demandes").select("*").eq("cleaneur_id", d.id).order("creneau", { ascending: false }).limit(200).then(r => r.data || [], () => [])]);
  if (moi !== jetonDossiers) return;
  // Pièce redéposée après « À refaire » : l'ancienne version passe dans « Anciennes versions », sans boutons (10/12/2026).
  // 29/12/2026 (Vincent) : une seule ligne par pièce, la plus récente ; toutes les versions plus anciennes (refusées, à vérifier ou
  // conformes) passent aussi dans « Anciennes versions ». La vérification pièce par pièce regarde déjà la plus récente.
  const remplacees = tousDocs.filter(x => estRemplacee(x, tousDocs) || tousDocs.some(y => y.id !== x.id && y.type === x.type && new Date(y.cree_le) > new Date(x.cree_le)));
  const docs = tousDocs.filter(x => !remplacees.includes(x));
  const m = manquesDossier(d, docs);
  const ouvert = ongletFiche || (messagerie || brouillon ? "messages" : "dossier");
  const etatPiece = { A_VERIFIER: "À vérifier", ACCEPTE: "Conforme", REFUSE: "À refaire" };
  const classePiece = { A_VERIFIER: "A_VERIFIER", ACCEPTE: "VALIDE", REFUSE: "REFUSE" };
  const relancable = ["BROUILLON", "REFUSE"].includes(d.dossier);
  const principal = d.dossier === "A_VERIFIER" ? `<button type="button" class="bo-bouton-plein" data-act="verifier">Vérifier le dossier ›</button>`
    : relancable ? `<button type="button" class="bo-bouton-plein" data-act="relancer">${icone("message")} Relancer ${esc(d.prenom || "")}</button>`
    : `<button type="button" class="bo-bouton-plein" data-act="ecrire">${icone("message")} Écrire</button>`;
  const secondaire = d.dossier === "A_VERIFIER" || relancable ? `<button type="button" class="bo-bouton-verre" data-act="ecrire">${icone("message")} Écrire</button>` : "";
  const quand = x => x.creneau ? new Date(x.creneau).toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit", year: "2-digit" }) : "Flexible";
  const pieceLigne = x => `<li class="bo-piece"><span class="bo-etat ${classePiece[x.statut] || "BROUILLON"}">${etatPiece[x.statut] || x.statut}</span>
      <span class="bo-piece-texte"><b>${esc(nomPieceCleaneur(x.type, d.code_postal) || NOM_DOC[x.type] || x.type)}</b><small>Déposée le ${new Date(x.cree_le).toLocaleDateString("fr-FR")}${x.expire_le ? ` · valable jusqu'au ${new Date(x.expire_le).toLocaleDateString("fr-FR")}` : ""}${x.motif ? ` · motif : ${esc(x.motif)}` : ""}${x.statut === "A_VERIFIER" ? blocAvisIA(x, { court: true }) : ""}</small></span>
      <span class="bo-piece-actions"><button type="button" class="bo-mini" data-voir="${esc(x.chemin)}">Voir</button>
        ${x.statut !== "ACCEPTE" ? `<button type="button" class="bo-mini" data-doc-ok="${x.id}">Conforme</button>` : ""}
        ${x.statut !== "REFUSE" ? `<button type="button" class="bo-mini danger" data-doc-non="${x.id}">À refaire</button>` : ""}</span></li>`;
  const manque = [...m.pieces.filter(x => !m.refusees.includes(x)).map(x => `${x} : non déposée`), ...m.refusees.map(x => `${x} : à refaire`), ...m.infos.map(x => `${x} manquant`)];
  vue.innerHTML = `<nav class="bo-fil" aria-label="Vous êtes ici"><button type="button" data-act="liste">Dossiers Cleaners</button><span aria-hidden="true">›</span><b>${esc(`${d.prenom || ""} ${d.nom || ""}`.trim() || d.email)}</b></nav>
    <header class="bo-fiche-tete">
      <div class="bo-fiche-identite"><span class="bo-fiche-avatar" aria-hidden="true">${esc((d.prenom || d.email || "?").charAt(0).toUpperCase())}</span>
        <div><h1>${esc(`${d.prenom || ""} ${d.nom || ""}`.trim() || "Sans nom")}</h1>
          <p class="bo-fiche-infos"><span class="bo-etat ${d.dossier}">${ETAT_DOSSIER[d.dossier] || "À compléter"}</span> Cleaner indépendant · ${esc(d.ville || "ville non renseignée")}${d.code_postal ? ` (${esc(d.code_postal)})` : ""}${d.zone_km ? ` · ${d.zone_km} km` : ""}</p>
          <p class="bo-fiche-infos"><a href="mailto:${esc(d.email)}">${esc(d.email)}</a>${d.telephone ? ` · <a href="tel:${esc(d.telephone)}">${esc(d.telephone)}</a>` : ""} · inscrit le ${new Date(d.cree_le).toLocaleDateString("fr-FR")}${d.valide_le ? ` · validé le ${new Date(d.valide_le).toLocaleDateString("fr-FR")}` : ""}</p></div></div>
      <div class="bo-fiche-actions">${principal}${secondaire}</div>
    </header>
    ${d.dossier_motif && d.dossier !== "VALIDE" ? `<p class="bo-motif-actuel">Correction demandée : ${esc(d.dossier_motif)}</p>` : ""}
    <div class="bo-onglets-fiche" role="tablist" aria-label="Fiche du Cleaner">
      ${[["dossier", `Dossier · ${docs.length} pièce${docs.length > 1 ? "s" : ""}`], ["profil", "Profil"], ["missions", `Missions · ${missions.length}`], ["messages", "Messages"]]
        .map(([id, nom]) => `<button type="button" role="tab" data-onglet-fiche="${id}" aria-selected="${id === ouvert}" class="${id === ouvert ? "choisi" : ""}">${nom}</button>`).join("")}</div>
    <section class="bo-panneau" data-panneau="dossier" ${ouvert === "dossier" ? "" : "hidden"}>
      ${docs.length && d.dossier !== "A_VERIFIER" ? `<div class="bo-appel-action calme"><span class="bo-appel-ico">${icone("garantie")}</span>
        <div><b>Vérifier les pièces une à une</b><span>Chaque pièce à côté de ses points de contrôle, puis la décision</span></div>
        <button type="button" class="bo-bouton-verre" data-act="verifier">Revoir les pièces ›</button></div>` : ""}
      ${manque.length && d.dossier !== "VALIDE" ? `<div class="bo-manques"><b>Ce qui manque</b><ul>${manque.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
      ${docs.length ? `<ul class="bo-pieces">${docs.map(pieceLigne).join("")}</ul>` : `<div class="bo-vide-bloc"><p><b>Aucune pièce déposée.</b></p><p>${esc(d.prenom || "Le Cleaner")} dépose ses pièces depuis son espace, rubrique « Mon dossier ».</p></div>`}
      ${remplacees.length ? `<details class="bo-replie"><summary>Anciennes versions remplacées · ${remplacees.length}</summary>
        <ul class="bo-pieces">${remplacees.map(x => `<li class="bo-piece"><span class="bo-etat BROUILLON">${x.statut === "ACCEPTE" ? "Ancienne, conforme" : x.statut === "A_VERIFIER" ? "Ancienne, non vérifiée" : "Remplacée"}</span>
          <span class="bo-piece-texte"><b>${esc(nomPieceCleaneur(x.type, d.code_postal) || NOM_DOC[x.type] || x.type)}</b><small>Déposée le ${new Date(x.cree_le).toLocaleDateString("fr-FR")}${x.motif ? ` · motif : ${esc(x.motif)}` : ""}</small></span>
          <span class="bo-piece-actions"><button type="button" class="bo-mini" data-voir="${esc(x.chemin)}">Voir</button></span></li>`).join("")}</ul></details>` : ""}
      <details class="bo-replie bo-plus-actions"><summary>Autres actions sur le dossier</summary>
        <div class="bo-plus-actions-boutons">${d.dossier !== "VALIDE" ? `<button type="button" class="bo-bouton-verre" id="valider">Valider sans vérifier pièce par pièce</button>` : `<button type="button" class="bo-bouton-verre" id="invalider">Annuler la validation</button>`}
          ${d.dossier !== "REFUSE" ? `<button type="button" class="bo-bouton-verre bo-danger" id="refuser">Demander une correction</button>` : ""}</div></details>
    </section>
    <section class="bo-panneau" data-panneau="profil" ${ouvert === "profil" ? "" : "hidden"}>
      <div class="carte"><dl class="detail-demande" style="margin:0">
        <dt>Contact</dt><dd><a href="mailto:${esc(d.email)}">${esc(d.email)}</a>${d.telephone ? ` · <a href="tel:${esc(d.telephone)}">${esc(d.telephone)}</a>` : " · téléphone non renseigné"}</dd>
        <dt>Secteur</dt><dd>${d.code_postal || d.ville ? `${esc(d.code_postal)} ${esc(d.ville)} · ${d.zone_km || "?"} km` : "non renseigné"}</dd>
        <dt>SIRET</dt><dd>${d.siret ? `${esc(d.siret)} · <a href="https://annuaire-entreprises.data.gouv.fr/etablissement/${esc(d.siret)}" target="_blank" rel="noopener">voir dans l'annuaire des entreprises</a>` : "non renseigné"}</dd>
        <dt>Registre officiel</dt><dd id="controle-siret">${d.siret ? "Vérification sur le registre officiel…" : "Aucun SIRET renseigné."}</dd>
        ${d.cesu ? "" : `<dt>Nous a connus par</dt><dd id="connu-par">–</dd>`}
        <dt>Prestations</dt><dd>${(d.prestations || []).map(id => esc(rubrique(id)?.nom || id)).join(", ") || "aucune"}</dd>
      </dl></div>
      <div id="dossier-admin"></div>
    </section>
    <section class="bo-panneau" data-panneau="missions" ${ouvert === "missions" ? "" : "hidden"}>
      ${missions.length ? `<div class="bo-tableau-boite"><table class="bo-tableau"><thead><tr><th>Statut</th><th>Date</th><th>Service</th><th>Client</th><th>Ville</th><th></th></tr></thead><tbody>
        ${missions.map(x => `<tr data-mission="${x.id}" tabindex="0"><td><span class="bo-etat D-${groupeDemande(x.statut)}">${STATUTS[x.statut] || x.statut}</span></td><td>${quand(x)}</td>
          <td>${esc(rubrique(x.rubrique_id)?.nom || x.rubrique_id)}<span class="bo-sous">${esc(x.reference)}</span></td><td>${esc(`${x.prenom || ""} ${x.nom || ""}`.trim() || "–")}</td><td>${esc(x.ville || "–")}</td>
          <td class="bo-actions"><span class="bo-chevron" aria-hidden="true">›</span></td></tr>`).join("")}</tbody></table></div>`
        : `<div class="bo-vide-bloc"><p><b>Aucune mission pour l'instant.</b></p><p>Les missions acceptées par ${esc(d.prenom || "ce Cleaner")} apparaîtront ici.</p></div>`}
    </section>
    <section class="bo-panneau" data-panneau="messages" ${ouvert === "messages" ? "" : "hidden"}><div id="messagerie-cleaneur"></div></section>`;
  const panneau = id => {
    vue.querySelectorAll("[data-onglet-fiche]").forEach(b => { const ok = b.dataset.ongletFiche === id; b.classList.toggle("choisi", ok); b.setAttribute("aria-selected", String(ok)); });
    vue.querySelectorAll("[data-panneau]").forEach(p => { p.hidden = p.dataset.panneau !== id; });
    if (id === "messages") vue.querySelector("#messagerie")?.setAttribute("open", "");
  };
  vue.querySelectorAll("[data-onglet-fiche]").forEach(b => b.onclick = () => panneau(b.dataset.ongletFiche));
  if (!pieces) window.scrollTo(0, 0);
  const recharger = async (ongletApres = "") => { const liste = await dossiersCleaneurs().catch(() => []); const n = liste.find(x => x.id === d.id);
    const actuel = vue.querySelector("[data-onglet-fiche].choisi")?.dataset.ongletFiche; n ? detailDossier(n, { ongletFiche: ongletApres || actuel }) : listeDossiers(); };
  const ecrire = async (texte = "") => { panneau("messages"); await blocMessagerieCleaneur(vue.querySelector("#messagerie-cleaneur"), d, true, texte); };
  vue.querySelectorAll("[data-act]").forEach(b => b.onclick = () => ({ liste: () => listeDossiers(), verifier: () => lancerVerification(d),
    relancer: () => ecrire(messageRelance(d, m)), ecrire: () => ecrire() })[b.dataset.act]());
  if (d.siret) verifierSiret(d.siret, d.prenom, d.nom).then(v => {
    const c = vue.querySelector("#controle-siret"); if (!c) return;
    const icones = { verifie: icone("valide"), non_diffusible: icone("alerte"), indisponible: icone("horloge") };
    c.innerHTML = `${icones[v.etat] || icone("alerte")} ${esc(MESSAGES_SIRET[v.etat] || v.etat)}${v.nomOfficiel ? ` · <b>${esc(v.nomOfficiel)}</b>` : ""}`;
  });
  if (!d.cesu) supabase.from("profils").select("connu_par, connu_par_precision").eq("id", d.id).maybeSingle().then(({ data: c }) => {
    const x = vue.querySelector("#connu-par"); if (!x || !c?.connu_par) return;
    x.textContent = `${libelleConnuPar(c.connu_par)}${c.connu_par_precision ? ` : ${c.connu_par_precision}` : ""}`;
  }, () => {});
  blocDossierAdmin(document.getElementById("dossier-admin"), d.id, () => recharger("profil"), { demanderMotif });
  blocMessagerieCleaneur(vue.querySelector("#messagerie-cleaneur"), d, ouvert === "messages", brouillon);
  vue.querySelectorAll("tr[data-mission]").forEach(tr => { const x = missions.find(y => y.id === tr.dataset.mission);
    tr.onclick = () => { onglet = "demandes"; dessinerNav(); detail(x); window.scrollTo(0, 0); }; tr.onkeydown = e => { if (e.key === "Enter") tr.onclick(); }; });
  vue.querySelectorAll("[data-voir]").forEach(b => b.onclick = async () => { const f = window.open("", "_blank"); try { f.location = await lienDocument(b.dataset.voir); } catch { f?.close(); annoncer("Document impossible à ouvrir pour l'instant.", { erreur: true }); } });
  // Fenêtres maison (07/12/2026) à la place des fenêtres du navigateur ; un message confirme chaque action.
  const erreur = e => annoncer(/sans_siret/.test(e?.message || "") ? "Ce Cleaner n'a pas encore de SIRET actif : il ne peut pas être validé." : `Action impossible : ${e?.message || "réessayez"}`, { erreur: true });
  const { motifsRefus } = await import("./gestion-verification.js");
  vue.querySelectorAll("[data-doc-ok]").forEach(b => b.onclick = async () => { try { await deciderDocument(b.dataset.docOk, true); annoncer("Pièce conforme"); } catch (e) { erreur(e); } recharger("dossier"); });
  vue.querySelectorAll("[data-doc-non]").forEach(b => b.onclick = async () => {
    const doc = docs.find(x => x.id === b.dataset.docNon);
    const motif = await demanderMotif({ titre: `${nomPieceCleaneur(doc?.type, d.code_postal) || NOM_DOC[doc?.type] || "Pièce"} à refaire`, texte: `Le motif s'affiche dans le dossier de ${esc(d.prenom || "ce Cleaner")}.`,
      motifs: motifsRefus(doc?.type, d), bouton: "Marquer à refaire", aide: "Motif (visible par le Cleaner)" });
    if (motif === null) return;
    try { await deciderDocument(b.dataset.docNon, false, motif); annoncer("Pièce marquée à refaire"); } catch (e) { erreur(e); } recharger("dossier");
  });
  document.getElementById("valider")?.addEventListener("click", async () => {
    if (!await confirmer({ titre: `Valider le dossier de ${d.prenom || "ce Cleaner"} ?`, texte: `Toutes ses pièces sont acceptées et il ou elle ${reservationsOuvertes() ? "peut recevoir des missions" : "pourra recevoir des missions dès l'ouverture des réservations (printemps)"}. Pour contrôler pièce par pièce, utilisez plutôt « Vérifier le dossier ».`, bouton: "Valider le dossier" })) return;
    try { await deciderDossier(d.id, true); annoncer("Dossier validé"); } catch (e) { erreur(e); } recharger();
  });
  document.getElementById("invalider")?.addEventListener("click", async () => {
    if (!await confirmer({ titre: "Annuler la validation ?", texte: "Le dossier repasse « À corriger » : le Cleaner ne reçoit plus de missions tant qu'il n'est pas revalidé.", bouton: "Annuler la validation", danger: true, annuler: "Garder validé" })) return;
    try { await deciderDossier(d.id, false, "Validation annulée par l'équipe Cleaneroo."); annoncer("Validation annulée"); } catch (e) { erreur(e); } recharger();
  });
  document.getElementById("refuser")?.addEventListener("click", async () => {
    const motif = await demanderMotif({ titre: "Demander une correction", texte: `Le texte s'affiche dans le dossier de ${esc(d.prenom || "ce Cleaner")} (« Mon dossier »).`, bouton: "Demander la correction", aide: "Ce qu'il faut corriger" });
    if (!motif) return;
    try { await deciderDossier(d.id, false, motif); annoncer("Correction demandée"); } catch (e) { erreur(e); } recharger();
  });
  if (pieces) vue.querySelector(".bo-pieces")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* Ouverture des réservations (24/11/2026) : interrupteur unique, à la place de la date du 31 décembre 2026.
   Il ne s'ouvre que si la SAS est renseignée (raison sociale, SIRET, adresse : table infos_cleaneroo) et Stripe en mode réel. */
const MANQUES = { raison_sociale: "Raison sociale de la SAS", siret: "SIRET de la SAS (14 chiffres)", adresse: "Adresse du siège", stripe: "Stripe en mode réel (clé sk_live dans les secrets Supabase)" };
async function ecranOuverture() {
  vue.innerHTML = titreBO() + `<div class="carte">Vérification…</div>`;
  // Stripe : l'état réel est lu par la fonction « paiement » (seule à connaître la clé) et enregistré en base.
  await supabase.functions.invoke("paiement", { body: { action: "etat_ouverture" } }).catch(() => null);
  const [{ data: ouvertes, error }, { data: manques }] = await Promise.all([supabase.rpc("reservations_ouvertes"), supabase.rpc("manques_ouverture")]);
  if (error) { vue.innerHTML = titreBO() + `<div class="carte"><p class="erreur">Fonction absente : appliquez outils/base-ouverture-reservations.sql dans Supabase.</p></div>`; return brancherOnglets(); }
  const liste = manques || [];
  vue.innerHTML = titreBO() + `<div class="carte">
    <p style="margin-top:0"><b>${ouvertes ? "Réservations ouvertes" : "Réservations fermées"}</b></p>
    <p class="petit">Fermées : les comptes, espaces, logements, agendas, vitrines et dossiers fonctionnent ; réservation, paiement, prise de mission et propositions sont bloqués.</p>
    ${Object.entries(MANQUES).map(([cle, lib]) => `<p class="petit" style="margin:4px 0">${icone(liste.includes(cle) ? "alerte" : "valide")} ${lib}</p>`).join("")}
    ${liste.some(k => k !== "stripe") ? `<form class="bo-societe" data-societe style="margin:14px 0;display:grid;gap:8px;max-width:520px">
      <b>Informations de la société</b>
      <label class="champ"><span>Raison sociale</span><input name="raison" maxlength="120" autocomplete="organization"></label>
      <label class="champ"><span>SIRET (14 chiffres)</span><input name="siret" inputmode="numeric" maxlength="17"></label>
      <label class="champ"><span>Adresse du siège</span><input name="adresse" maxlength="200" autocomplete="street-address"></label>
      <p class="petit muet" style="margin:0">Laissez vide ce qui est déjà renseigné. Ces informations alimentent les mentions légales et les factures.</p>
      <button type="submit" class="bouton secondaire">Enregistrer</button></form>` : ""}
    <p class="erreur" id="erreur-ouverture"></p>
    ${ouvertes ? `<button type="button" class="bouton secondaire" data-ouvrir="non">Fermer les réservations</button>`
      : `<button type="button" class="bouton plein" data-ouvrir="oui" ${liste.length ? "disabled" : ""}>Ouvrir les réservations</button>`}</div>`;
  // 22/12/2026 : saisie de la raison sociale, du SIRET et de l'adresse du siège (fonction enregistrer_infos_societe).
  const fs = vue.querySelector("[data-societe]");
  if (fs) fs.onsubmit = async e => {
    e.preventDefault();
    const { data: r, error: er } = await supabase.rpc("enregistrer_infos_societe", { p_raison_sociale: fs.raison.value, p_siret: fs.siret.value, p_adresse: fs.adresse.value });
    if (er || r !== "ok") { vue.querySelector("#erreur-ouverture").textContent = r === "siret" ? "Le SIRET doit faire 14 chiffres." : `Échec : ${er?.message || "réessayez"}`; return; }
    annoncer("Informations de la société enregistrées"); ecranOuverture();
  };
  vue.querySelector("[data-ouvrir]").onclick = async e => {
    const oui = e.currentTarget.dataset.ouvrir === "oui";
    if (!await confirmer(oui ? { titre: "Ouvrir les réservations ?", texte: "Les réservations et les paiements s'ouvrent à tous les clients.", bouton: "Ouvrir les réservations" }
      : { titre: "Fermer les réservations ?", texte: "Plus aucune réservation ni aucun paiement ne sera possible.", bouton: "Fermer les réservations", danger: true })) return;
    const { data, error: err } = await supabase.rpc("ouvrir_reservations", { p_oui: oui });
    if (err || data !== "ok") { vue.querySelector("#erreur-ouverture").textContent = data?.startsWith?.("manque") ? "Il manque encore des informations (voir ci-dessus)." : "Échec : réessayez."; return; }
    ecranOuverture();
  };
  if (ouvertes) blocAnnonceOuverture(vue.querySelector(".carte"));
  brancherOnglets();
}

/* Annonce de l'ouverture (24/12/2026, base-annonce-ouverture.sql) : prévenir tous les inscrits en une fois, après relecture.
   Jamais automatique ; une seule fois. */
async function blocAnnonceOuverture(apres) {
  const { data: e, error } = await supabase.rpc("annonce_ouverture_etat");
  if (error || !e || !apres?.isConnected) return;
  const t = e.textes || {};
  const boite = document.createElement("div");
  boite.className = "carte";
  boite.innerHTML = e.annoncee_le
    ? `<b>Annonce de l'ouverture</b><p class="petit">${icone("valide")} Envoyée le ${esc(new Date(e.annoncee_le).toLocaleString("fr-FR"))} à tous les inscrits.</p>`
    : `<b>Prévenir les inscrits de l'ouverture</b>
      <p class="petit">Une notification et un e-mail à ${e.clients} client(s) et ${e.cleaners} Cleaner(s). Relisez les textes avant d'envoyer : l'envoi se fait une seule fois.</p>
      <div class="carte" style="background:var(--fond-doux,#F2F5F7)"><b>${esc(t.client_titre)}</b><p class="petit" style="margin:4px 0 0">${esc(t.client_texte)}</p></div>
      <div class="carte" style="background:var(--fond-doux,#F2F5F7)"><b>${esc(t.cleaner_titre)}</b><p class="petit" style="margin:4px 0 0">${esc(t.cleaner_texte)}</p></div>
      <p class="erreur" data-annonce-erreur></p>
      <button type="button" class="bouton plein" data-annoncer>Envoyer l'annonce à tous les inscrits</button>`;
  apres.after(boite);
  boite.querySelector("[data-annoncer]")?.addEventListener("click", async () => {
    if (!await confirmer({ titre: "Envoyer l'annonce ?", texte: `${e.clients + e.cleaners} personnes vont recevoir une notification et un e-mail. Ce n'est pas annulable.`, bouton: "Envoyer" })) return;
    const { data, error: er } = await supabase.rpc("annoncer_ouverture");
    if (er || !String(data || "").startsWith("ok")) { boite.querySelector("[data-annonce-erreur]").textContent = data === "deja" ? "L'annonce a déjà été envoyée." : data === "fermees" ? "Ouvrez d'abord les réservations." : "Échec : réessayez."; return; }
    annoncer(`Annonce envoyée (${String(data).split(":")[1]} personnes)`); ecranOuverture();
  });
}

/* Visites du site et ouvertures de l'appli (table « visites », sans donnée personnelle). */
const APPAREILS = { mobile: "Téléphone", tablette: "Tablette", ordinateur: "Ordinateur" };
async function listeVisites() {
  const { data: st, error } = await supabase.rpc("statistiques_visites");
  if (error || !st?.periodes) { vue.innerHTML = `${titreBO()}<p class="erreur">${esc(error?.message || "Statistiques de visites indisponibles pour l'instant.")}</p>`; brancherOnglets(); return; }
  const [jour, semaine, mois, total] = st.periodes;
  const tuile = (titre, p) => `<div class="carte" style="text-align:center"><div class="petit">${titre}</div>
    <div style="font-size:30px;font-weight:800;color:var(--primaire)">${p.visites}</div><div class="petit">visiteurs uniques · ${p.pages} pages vues</div>
    <div class="petit">${p.appli} ouverture(s) de l'appli</div></div>`;
  const max = Math.max(1, ...st.par_jour.map(d => d.visites + d.appli));
  const barres = st.par_jour.map(d => {
    const date = new Date(d.jour + "T12:00:00");
    return `<div title="${date.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })} : ${d.visites} visiteur(s), ${d.appli} appareil(s) sur l’appli de l'appli"
      style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;gap:1px;height:140px">
      <span style="display:block;height:${Math.round(d.appli * 130 / max)}px;background:var(--corail);border-radius:3px 3px 0 0"></span>
      <span style="display:block;height:${Math.round(d.visites * 130 / max)}px;background:var(--turquoise);border-radius:${d.appli ? 0 : "3px 3px"} 0 0"></span></div>`;
  }).join("");
  const debut = new Date(st.par_jour[0].jour + "T12:00:00"), fin = new Date(st.par_jour.at(-1).jour + "T12:00:00");
  const appareils = Object.entries(st.appareils);
  const totalApp = appareils.reduce((a, [, n]) => a + n, 0) || 1;
  vue.innerHTML = `${titreBO()}
    <p class="muet">Compteur sans cookie ni donnée personnelle. Une même adresse IP compte une seule visite par jour, même avec plusieurs onglets, rechargements ou connexions (l’adresse n’est jamais enregistrée : seule une empreinte qui change chaque jour est gardée).</p>
    <div class="grille-3" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">${tuile("Aujourd'hui", jour)}${tuile("7 derniers jours", semaine)}${tuile("30 derniers jours", mois)}${tuile("Depuis le début", total)}</div>
    <div class="carte" style="margin-top:14px"><b>30 derniers jours</b>
      <div style="display:flex;gap:3px;align-items:flex-end;margin-top:12px">${barres}</div>
      <div class="petit" style="display:flex;justify-content:space-between;margin-top:6px"><span>${debut.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</span><span>${fin.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</span></div>
      <div class="legende-creneaux petit"><span>Visites du site</span><span class="forte">Ouvertures de l'appli</span></div></div>
    <div class="grille-2" style="margin-top:14px">
      <div class="carte"><b>Pages les plus vues (30 jours)</b>${st.pages.map(p => `<div class="ligne-montant"><span>${esc(p.page)}</span><b>${p.n}</b></div>`).join("") || `<p class="muet">Aucune page vue pour l'instant.</p>`}</div>
      <div><div class="carte"><b>Appareils (30 jours)</b>${appareils.map(([a, n]) => `<div class="ligne-montant"><span>${APPAREILS[a] || a}</span><b>${Math.round(n * 100 / totalApp)} %</b></div>`).join("") || `<p class="muet">—</p>`}</div>
        <div class="carte" style="margin-top:14px"><b>D'où viennent les visiteurs (30 jours)</b>${st.origines.map(o => `<div class="ligne-montant"><span>${esc(o.origine)}</span><b>${o.n}</b></div>`).join("") || `<p class="muet">Accès direct uniquement pour l'instant.</p>`}</div></div>
    </div>`;
  brancherOnglets();
}

/* Support (12 novembre 2026) : conversations « Cleaneroo · Support » ouvertes par les clients et les Cleaneurs.
 * 09/12/2026 : les conversations s'ouvrent ici, façon Messenger (gestion-messenger.js), au lieu de la messagerie du site public. */
async function listeSupport() {
  const [{ data: dem }, dossiers, { data: comptes }] = await Promise.all([
    supabase.from("demandes_support").select("*").order("echeance", { ascending: true }).limit(300).then(r => r, () => ({ data: [] })),
    dossiersCleaneurs().catch(() => []), supabase.rpc("admin_liste_comptes").then(r => r, () => ({ data: [] }))]);
  // Raccourci vers le profil quand l'auteur de la demande est déjà inscrit (29/12/2026, Vincent) : par son compte, sinon par son e-mail.
  const compteDe = d => (comptes || []).find(c => (d.auteur && c.id === d.auteur) || (d.email && (c.email || "").toLowerCase() === d.email.trim().toLowerCase()));
  if (onglet !== "support") return;
  // Demandes à valider (assistant Cleaneroo, 20 novembre 2026) : réponse sous 48 h, notifiée au client.
  const attente = (dem || []).filter(d => ["A_VALIDER", "EN_COURS"].includes(d.statut));
  // 29/12/2026 (Vincent) : les demandes résolues ou refusées quittent la liste à valider et vont dans « Demandes traitées ».
  const carteDemande = d => { const retard = ["A_VALIDER", "EN_COURS"].includes(d.statut) && new Date(d.echeance) < new Date();
      return `<details class="carte" style="margin-bottom:10px" ${["A_VALIDER", "EN_COURS"].includes(d.statut) ? "open" : ""}><summary><b>${esc(d.numero)}</b> · ${esc(d.categorie)} · ${esc(d.email)}
        <span class="tampon">${{ A_VALIDER: "À valider", EN_COURS: "En cours", RESOLUE: "Résolue", REFUSEE: "Refusée" }[d.statut]}</span>
        <span class="petit" style="${retard ? "color:var(--corail-texte);font-weight:800" : ""}">avant le ${new Date(d.echeance).toLocaleString("fr-FR")}</span></summary>
        ${(c => c ? `<p><button type="button" class="lien-bouton" data-profil-support="${esc(c.id)}">${icone("equipe")} Voir le profil de ${esc(`${c.prenom || ""} ${c.nom || ""}`.trim() || c.email)} (${roleCompte(c) === "cleaneur" ? "Cleaner" : c.salarie_cesu ? "salarié CESU" : "client"}) ›</button></p>`
          : `<p class="petit muet">Aucun compte Cleaneroo avec cette adresse e-mail.</p>`)(compteDe(d))}
        <p style="white-space:pre-wrap">${esc(d.resume)}</p>${d.reference ? `<p class="petit">Prestation ${esc(d.reference)}</p>` : ""}
        ${d.reponse ? `<p class="petit"><b>Réponse :</b> ${esc(d.reponse)}</p>` : ""}
        <form data-rep-support="${esc(d.id)}"><label class="champ">Réponse au client<textarea name="reponse" rows="3" maxlength="4000">${esc(d.reponse || "")}</textarea></label>
          <select name="statut">${[["EN_COURS", "En cours"], ["RESOLUE", "Résolue"], ["REFUSEE", "Refusée"]].map(([v, t]) => `<option value="${v}" ${d.statut === v ? "selected" : ""}>${t}</option>`).join("")}</select>
          <button class="bouton" type="submit">Enregistrer et notifier</button> <a class="lien-bouton" href="mailto:${esc(d.email)}?subject=${encodeURIComponent(`Votre demande ${d.numero}`)}">Répondre par e-mail</a></form></details>`; };
  const traitees = (dem || []).filter(d => !["A_VALIDER", "EN_COURS"].includes(d.statut));
  const blocDemandes = `<h2 class="titre-section" id="demandes-support">Demandes à valider (${attente.length})</h2>
    ${attente.map(carteDemande).join("") || `<p class="muet">Aucune demande à valider.</p>`}
    ${traitees.length ? `<details class="support-traitees"><summary><h2 class="titre-section" style="display:inline">Demandes traitées (${traitees.length})</h2></summary>
      ${traitees.sort((a, b) => String(b.maj_le || b.echeance).localeCompare(String(a.maj_le || a.echeance))).map(carteDemande).join("")}</details>` : ""}`;
  vue.innerHTML = `${titreBO()}
    ${attente.length ? `<p class="msgr-rappel">${icone("horloge")} ${attente.length} demande${attente.length > 1 ? "s" : ""} de l'assistant à valider sous 48 h. <button type="button" class="lien-bouton" data-vers-demandes>Les voir ›</button></p>` : ""}
    <div data-messenger></div>${blocDemandes}`;
  brancherOnglets();
  vue.querySelector("[data-vers-demandes]")?.addEventListener("click", () => vue.querySelector("#demandes-support")?.scrollIntoView({ behavior: "smooth" }));
  vue.querySelectorAll("[data-profil-support]").forEach(b => b.onclick = () => {
    const c = (comptes || []).find(x => x.id === b.dataset.profilSupport); if (!c) return;
    const dossier = roleCompte(c) === "cleaneur" && (dossiers || []).find(x => x.id === c.id);
    if (dossier) { detailDossier(dossier); window.scrollTo(0, 0); } else ouvrirFicheClient(c);
  });
  vue.querySelectorAll("[data-rep-support]").forEach(f => f.onsubmit = async e => {
    e.preventDefault();
    const { error: er } = await supabase.rpc("repondre_support", { p_id: f.dataset.repSupport, p_statut: f.statut.value, p_reponse: f.reponse.value.trim() });
    if (er) annoncer(`Envoi impossible : ${er.message}`, { erreur: true }); else { annoncer("Réponse enregistrée et envoyée"); listeSupport(); }
  });
  await ecranMessenger(vue.querySelector("[data-messenger]"), { dossiers, versDossier: d => { detailDossier(d); window.scrollTo(0, 0); } });
}

/* Litiges et dommages (11 novembre 2026) : signalements des clients dans les 48 h, décision avec un motif. */
const DECISIONS_LITIGE = [["REPRISE_GRATUITE", "Reprise gratuite"], ["REMBOURSEMENT", "Remboursement"], ["INDEMNISATION", "Dossier transmis à l'assurance"], ["REFUSE", "Refuser"]];
async function listeLitiges() {
  const { data, error } = await supabase.from("litiges").select("*").order("cree_le", { ascending: false }).limit(300);
  if (error) { vue.innerHTML = `<p class="erreur">${esc(error.message)}</p>`; return; }
  const liens = {};
  await Promise.all(data.flatMap(l => l.photos || []).map(async c => {
    const { data: u } = await supabase.storage.from("photos-demandes").createSignedUrl(c, 3600); liens[c] = u?.signedUrl || ""; }));
  const ouverts = data.filter(l => l.statut === "OUVERT").length;
  vue.innerHTML = `${titreBO()}
    <p class="muet">${ouverts} signalement(s) à examiner · ${data.length} au total. Réponse au client sous 72 h. Les dommages relèvent de l'assurance des parties : Cleaneroo fournit le dossier de preuves, sans indemniser.</p>
    ${data.map(l => `<div class="carte" style="margin-bottom:12px">
      <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><b>${esc(l.reference)} · ${l.genre === "DOMMAGE" ? "Dommage" : { INCOMPLETE: "Prestation incomplète", NON_CONFORME: "Prestation non conforme", AUTRE: "Autre" }[l.motif]}</b>
        <span class="tampon">${{ OUVERT: "À examiner", REPRISE_GRATUITE: "Reprise gratuite", REMBOURSEMENT: "Remboursement", INDEMNISATION: "Dossier transmis à l'assurance", REFUSE: "Refusé" }[l.statut]}</span></div>
      <div class="petit">Signalé le ${dateLongue(new Date(l.cree_le))}${l.montant_c ? ` · montant demandé ${euros(l.montant_c)}` : ""}</div>
      <p style="margin:8px 0">${esc(l.description)}</p>
      ${(l.photos || []).length ? `<div style="display:flex;gap:8px;flex-wrap:wrap">${l.photos.map(c => liens[c] ? `<a href="${esc(liens[c])}" target="_blank" rel="noopener"><img src="${esc(liens[c])}" alt="Photo" style="width:96px;height:96px;object-fit:cover;border-radius:10px"></a>` : "").join("")}</div>` : ""}
      ${l.reponse_cleaneur ? `<p class="petit"><b>Réponse du Cleaneur :</b> ${esc(l.reponse_cleaneur)}</p>` : ""}
      ${l.statut === "OUVERT" ? `<form data-decider-litige="${l.id}" novalidate style="margin-top:10px">
        <label class="champ">Décision<select name="statut">${DECISIONS_LITIGE.map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}</select></label>
        <label class="champ">Montant remboursé (€, remboursement seulement)<input name="montant" type="number" min="0" max="3000" inputmode="numeric"></label>
        <label class="champ">Motif envoyé au client<textarea name="decision" rows="2" maxlength="1000"></textarea></label>
        <button class="bouton plein" type="submit">Enregistrer la décision</button></form>`
        : `<p class="petit"><b>Décision :</b> ${esc(l.decision || "")}${l.montant_decide_c ? ` · ${euros(l.montant_decide_c)}` : ""}</p>`}</div>`).join("") || `<p class="muet">Aucun litige.</p>`}`;
  brancherOnglets();
  vue.querySelectorAll("[data-decider-litige]").forEach(f => f.onsubmit = async e => {
    e.preventDefault();
    if (!f.decision.value.trim()) { annoncer("Indiquez le motif de la décision : il est envoyé au client.", { erreur: true }); f.decision.focus(); return; }
    f.querySelector("[type=submit]").disabled = true;
    const { error } = await supabase.rpc("decider_litige", { p_id: f.dataset.deciderLitige, p_statut: f.statut.value, p_decision: f.decision.value.trim(),
      p_montant_c: Math.round((Number(f.montant.value) || 0) * 100) });
    if (error) { annoncer(`Décision impossible : ${error.message}`, { erreur: true }); f.querySelector("[type=submit]").disabled = false; return; }
    listeLitiges();
  });
}

/* Secteurs à recruter (11 novembre 2026) : où des clients attendent une prestation (« Être prévenu ») et où arrivent
   les pré-réservations. Les plus demandés d'abord : c'est là qu'il faut trouver des Cleaneurs. */
let villeChoisie = null;   // Villes où recruter : ville ouverte dans le plan de recrutement (étape 5, 10/12/2026)
async function listeSecteurs() {
  let lignes;
  try { lignes = await secteursARecruter(); } catch (e) { vue.innerHTML = `${titreBO()}<p class="erreur">${esc(e.message)}</p>`; return; }
  if (onglet !== "secteurs") return;
  const total = k => lignes.reduce((t, l) => t + (l[k] || 0), 0);
  // Classement par urgence (étape 5) : une ville regroupe ses services ; l'urgence = clients en attente + pré-réservations.
  const villes = Object.values(lignes.reduce((m, l) => { const v = l.ville || "—"; const x = m[v] || (m[v] = { ville: v, attente: 0, pre: 0, prevenir: 0, services: [] });
    x.attente += l.en_attente || 0; x.pre += l.pre_reservations || 0; x.prevenir += l.a_prevenir || 0; x.services.push(rubrique(l.rubrique_id)?.nom || l.rubrique_id); return m; }, {}))
    .map(v => ({ ...v, score: v.attente + v.pre })).sort((a, b) => b.score - a.score);
  const max = Math.max(1, ...villes.map(v => v.score));
  if (!villes.some(v => v.ville === villeChoisie)) villeChoisie = villes[0]?.ville || null;
  const v = villes.find(x => x.ville === villeChoisie);
  const couleur = x => x.score >= max * 0.66 ? "#E5603A" : x.score >= max * 0.33 ? "#F2C27B" : "#2BC4B4";
  const lien = "https://cleaneroo.fr/#/devenir-cleaneur";
  const annonce = v ? `Cleaner indépendant à ${v.ville} : des clients vous attendent\n\nCleaneroo met en relation des clients avec des professionnels du ménage indépendants. À ${v.ville}, des clients attendent déjà un Cleaner.\n\nVous choisissez les missions que vous acceptez, près de chez vous. Le prix de chaque mission est fixé et affiché à l'avance. Il faut un SIRET (micro-entreprise acceptée) et une assurance responsabilité civile professionnelle.\n\nInscription en quelques minutes : ${lien}` : "";
  vue.innerHTML = `${titreBO()}
    <p class="muet">${total("en_attente")} client(s) en attente · ${total("pre_reservations")} pré-réservation(s) · ${total("a_prevenir")} client(s) à prévenir (un Cleaneur couvre maintenant leur secteur)</p>
    <p class="note">Après le lancement, une prestation ne se réserve que si un Cleaneur validé la propose et couvre l'adresse. Sinon le client laisse ses coordonnées : recrutez en priorité dans les villes du haut de la liste.</p>
    ${villes.length ? `<div class="bo-villes">
      <div class="bo-villes-liste">${villes.map((x, i) => `<button type="button" class="bo-ville ${x.ville === villeChoisie ? "choisi" : ""}" data-ville="${esc(x.ville)}" style="--c:${couleur(x)}" aria-pressed="${x.ville === villeChoisie}">
        <span class="bo-ville-rang">${i + 1}</span>
        <span class="bo-ville-corps"><b>${esc(x.ville)}</b><span class="bo-sous">${x.attente} en attente · ${x.pre} pré-réservation${x.pre > 1 ? "s" : ""}${x.prevenir ? ` · ${x.prevenir} à prévenir` : ""} · ${esc([...new Set(x.services)].slice(0, 2).join(", "))}</span>
          <span class="bo-ville-jauge"><i style="width:${Math.round(x.score / max * 100)}%"></i></span></span>
        <span class="bo-ville-score"><small>clients</small><b>${x.score}</b></span></button>`).join("")}</div>
      ${v ? `<aside class="bo-ville-plan" aria-label="Plan de recrutement pour ${esc(v.ville)}">
        <div class="bo-ville-plan-titre">Plan de recrutement</div>
        <h2>${esc(v.ville)}</h2>
        <p>${v.score} client${v.score > 1 ? "s" : ""} attend${v.score > 1 ? "ent" : ""} un Cleaner ici.${v.prevenir ? ` ${v.prevenir} peu${v.prevenir > 1 ? "vent" : "t"} déjà être prévenu${v.prevenir > 1 ? "s" : ""}.` : ""}</p>
        <ol class="bo-ville-etapes">
          <li><b>Publier une annonce</b><span>Texte prêt ci-dessous, avec le lien direct d'inscription.</span></li>
          <li><b>Partager le lien d'inscription</b><span>${lien}</span></li>
          <li><b>Vérifier les dossiers dès qu'ils arrivent</b><span>Rubrique Dossiers Cleaners, étape « Pièces envoyées ».</span></li>
        </ol>
        <label class="champ" for="annonce-ville">Annonce prête à copier</label>
        <textarea id="annonce-ville" rows="9" readonly>${esc(annonce.replace(/\\n/g, "\n"))}</textarea>
        <button type="button" class="bo-bouton-plein" id="copier-annonce">Copier l'annonce</button> <span class="petit" id="copie-ok" role="status"></span>
      </aside>` : ""}</div>`
      : `<p class="muet">Aucune demande pour l'instant.</p>`}`;
  brancherOnglets();
  vue.querySelectorAll("[data-ville]").forEach(b => b.onclick = () => { villeChoisie = b.dataset.ville; listeSecteurs(); });
  vue.querySelector("#copier-annonce")?.addEventListener("click", async () => {
    const t = vue.querySelector("#annonce-ville"); const ok = vue.querySelector("#copie-ok");
    try { await navigator.clipboard.writeText(t.value); ok.textContent = "Annonce copiée."; } catch { t.select(); ok.textContent = "Sélectionnée : copiez-la avec Ctrl + C."; }
  });
}

async function liste() {
  const charge = chargerCompteurs().catch(() => null);
  const ici = onglet;
  await afficherRubrique(charge);
  // Bandeau agent (09/12/2026) : posé quand les vrais chiffres sont chargés, seulement si on est resté sur la rubrique.
  if (ici !== "accueil") charge.then(() => { if (onglet === ici) poserBandeau(vue, ici, derniersChiffres); });
}

async function afficherRubrique(charge) {
  dessinerNav();
  if (onglet === "accueil") {
    const r = await ecranAccueil(vue, { aller, actif: () => onglet === "accueil", ouvrirAlerte, libelleAlerte: cibleAlerte, chercher: () => ouvrirRecherche({ ouvrir: ouvrirResultat }) });
    majClocheBO(r?.nonLues);
    return;
  }
  majClocheBO();
  // Retour immédiat au clic (02/12/2026) : le titre de la rubrique s'affiche pendant le chargement.
  vue.innerHTML = `${titreBO()}<p class="bo-pied">Chargement…</p>`;
  if (onglet === "notifications") return ecranNotifications();
  if (onglet === "moncompte") return ecranMonCompte();
  if (onglet === "prelancement") { const { ecranPrelancement } = await import("./gestion-prelancement.js"); return ecranPrelancement(vue, titreBO(), brancherOnglets); }
  if (onglet === "ouverture") return ecranOuverture();
  if (onglet === "villes-ouverture") { const { ecranOuvertureVilles } = await import("./gestion-ouverture-villes.js"); const { confirmer: conf } = await import("./gestion-dialogue.js"); return ecranOuvertureVilles(vue, titreBO(), brancherOnglets, conf); }
  if (onglet === "conformite") { const { ecranConformite } = await import("./gestion-conformite.js"); return ecranConformite(vue, titreBO(), brancherOnglets); }
  if (onglet === "parrainage") { const { ecranParrainage } = await import("./gestion-parrainage.js"); return ecranParrainage(vue, titreBO(), brancherOnglets); }
  if (onglet === "prospection") { const { ecranProspection } = await import("./gestion-prospection.js"); return ecranProspection(vue, titreBO(), brancherOnglets); }   // 25/12/2026
  if (onglet === "recrutement") { const { ecranRecrutement } = await import("./gestion-recrutement.js"); return ecranRecrutement(vue, titreBO(), brancherOnglets, o => { onglet = o; liste(); window.scrollTo(0, 0); }); }   // 26/12/2026
  if (onglet === "affaires") { const { ecranAffaires } = await import("./gestion-affaires.js"); return ecranAffaires(vue, titreBO(), brancherOnglets); }   // 23/12/2026
  if (onglet === "mise-en-route") { const { ecranMiseEnRoute } = await import("./gestion-mise-en-route.js"); return ecranMiseEnRoute(vue, titreBO(), brancherOnglets); }   // 26/12/2026
  if (onglet === "secretariat") { const { ecranSecretariat } = await import("./gestion-secretariat.js"); return ecranSecretariat(vue, titreBO(), brancherOnglets); }   // 26/12/2026
  if (onglet === "coffre") { const { ecranCoffre } = await import("./gestion-coffre.js"); return ecranCoffre(vue, titreBO(), brancherOnglets); }   // 23/12/2026
  if (onglet === "concurrents") { const { ecranConcurrents } = await import("./gestion-concurrents.js"); return ecranConcurrents(vue, titreBO(), brancherOnglets); }   // 23/12/2026
  if (onglet === "sante") { const { ecranSante } = await import("./gestion-sante.js"); return ecranSante(vue, titreBO(), brancherOnglets); }
  if (onglet === "sentinel") { const { ecranSentinel } = await import("./gestion-sentinel.js"); return ecranSentinel(vue, titreBO(), brancherOnglets); }   // 27/12/2026, lot 1
  if (onglet === "controle-auto") { const { ecranControleAuto } = await import("./gestion-controle-auto.js"); return ecranControleAuto(vue, titreBO(), brancherOnglets); }
  if (onglet === "reponses") { const { ecranReponses } = await import("./gestion-reponses.js"); return ecranReponses(vue, titreBO(), brancherOnglets); }
  if (onglet === "inscriptions") return listeInscriptions();
  if (onglet === "dossiers") return listeDossiers();
  if (onglet === "visites") return listeVisites();
  if (onglet === "secteurs") return listeSecteurs();
  if (onglet === "risques") { const { ecranRisques } = await import("./gestion-risques.js"); await ecranRisques(vue, titreBO()); return brancherOnglets(); }
  if (onglet === "couverture") {   // 29/12/2026 : densité de Cleaners par département (zone et rayon choisis)
    const { ecranCouverture } = await import("./gestion-couverture.js");
    return ecranCouverture(vue, titreBO(), brancherOnglets);
  }
  if (onglet === "carte-clients") {   // 28/12/2026 : carte des clients, comme celle des Cleaners
    const { ecranCarteClients } = await import("./gestion-carte-clients.js");
    return ecranCarteClients(vue, titreBO(), c => ouvrirFicheClient(c), brancherOnglets);
  }
  if (onglet === "carte") {
    const { ecranCarte } = await import("./gestion-carte.js");
    const ouvrir = async id => {
      const d = (await dossiersCleaneurs().catch(() => [])).find(x => x.id === id); onglet = "dossiers"; dessinerNav();
      if (d) detailDossier(d);
      else { const c = (await salariesCesu().catch(() => [])).find(x => x.id === id); c ? ficheCesuDansDossiers(c, false) : listeDossiers(); }
      window.scrollTo(0, 0); };
    return ecranCarte(vue, titreBO(), ouvrir, brancherOnglets);
  }
  if (onglet === "cesu") { const { ecranCesu } = await import("./gestion-cesu.js"); return ecranCesu(vue, titreBO(), brancherOnglets); }
  if (onglet === "zones") { const { ecranZones } = await import("./gestion-zones.js"); await ecranZones(vue, titreBO(), o => { onglet = o; liste(); window.scrollTo(0, 0); }); return brancherOnglets(); }
  if (onglet === "litiges") return listeLitiges();
  if (onglet === "support") return listeSupport();
  if (onglet === "controle") return listeControle();
  if (onglet === "tarifs") { const { ecranTarifs } = await import("./gestion-tarifs.js"); return ecranTarifs(vue, titreBO()); }
  if (onglet === "signature") { const { ecranSignatureGestion } = await import("./iles-signature.js"); return ecranSignatureGestion(vue, titreBO()); }   // Signature îles (17/12/2026)
  if (onglet === "design") { const { ecranDesign } = await import("./gestion-design.js"); return ecranDesign(vue, titreBO()); }   // refonte Luxury Tech, phase 2 (16/12/2026)
  if (onglet === "connexions") return listeConnexions();
  if (onglet === "comptes") return listeComptes();
  if (onglet === "corriger") { const { ecranNotes } = await import("./gestion-notes.js"); return ecranNotes(vue, titreBO()); }   // notes de la démo (partie 4)
  if (onglet === "ia") { const { ecranIA } = await import("./gestion-ia.js"); return ecranIA(vue, titreBO(), brancherOnglets); }
  if (onglet === "pilote") { const { ecranAgents } = await import("./gestion-agents.js"); return ecranAgents(vue, titreBO(), aller, brancherOnglets, () => onglet === "pilote"); }   // étapes 6 et 7 (10/12/2026)
  return listeDemandes();
}

/* Tous les comptes (02/12/2026) : liste des comptes (e-mail, rôle, inscription, dernière connexion) et suppression
 * des comptes de test pour réutiliser la même adresse e-mail. Fonctions SQL : outils/base-admin-comptes.sql. */
let rechercheComptes = "", filtreComptes = "client";
const ROLE_COMPTE = { client: "Client", cleaneur: "Cleaner", admin: "Administrateur" };
// 09/12/2026 : un salarié CESU n'est pas un client ; un compte de test est signalé et sort des chiffres.
const roleCompte = c => c.salarie_cesu ? "salarie_cesu" : (c.role || "aucun");
async function listeComptes() {
  const { data, error } = await supabase.rpc("admin_liste_comptes");
  if (onglet !== "comptes") return;
  if (error) { vue.innerHTML = `${titreBO()}<p class="erreur">${esc(error.message)}</p>`; return; }
  const comptes = data || [];
  const n = r => comptes.filter(c => roleCompte(c) === r).length;
  // 14/12/2026 (Vincent : « côté admin, dans Clients, tu mets des Cleaners, c'est pas normal ») : cette rubrique est dans le groupe
  // Clients, elle ne montre donc que des clients ; Cleaners et salariés CESU se gèrent dans le groupe Cleaners. « Tous les comptes »
  // reste disponible en dernier filtre (comptes de test à supprimer, admins).
  const estClient = c => roleCompte(c) === "client";
  const FILTRES_C = [["client", "Clients", n("client")], ["NON_CONFIRME", "E-mail non confirmé", comptes.filter(c => estClient(c) && !c.email_confirme).length],
    ...(comptes.some(c => estClient(c) && c.compte_test) ? [["TEST", "Comptes de test", comptes.filter(c => estClient(c) && c.compte_test).length]] : []),
    ["TOUS", "Tous les comptes", comptes.length]];
  // Clients rangés par situation (étape 4 de la maquette, 10/12/2026) : calculé sur les vrais comptes, comptes de test exclus.
  const jours = d => d ? (Date.now() - new Date(d)) / 864e5 : Infinity;
  const SEGMENTS = [["SEG_RELANCER", "À relancer", "Déjà réservé, plus de visite depuis 60 jours", "#F08A68", c => (c.nb_demandes || 0) > 0 && jours(c.derniere_connexion) > 60],
    ["SEG_FIDELES", "Fidèles", "3 demandes ou plus", "#2BC4B4", c => (c.nb_demandes || 0) >= 3],
    ["SEG_NOUVEAUX", "Nouveaux", "Compte créé il y a moins de 30 jours", "#7FB4F0", c => jours(c.cree_le) < 30],
    ["SEG_SANS", "Jamais réservé", "Inscrits sans aucune demande", "#B9A6F0", c => !(c.nb_demandes || 0)],
    ["SEG_NONCONF", "E-mail à confirmer", "Ne recevront pas nos messages", "#F2C27B", c => !c.email_confirme]];
  const clientsReels = comptes.filter(c => roleCompte(c) === "client" && !c.compte_test);
  const seg = SEGMENTS.find(x => x[0] === filtreComptes);
  const dejaReserve = clientsReels.filter(c => (c.nb_demandes || 0) > 0).length;
  const tauxR = clientsReels.length ? Math.round(dejaReserve / clientsReels.length * 100) : null;
  const situations = `<section class="bo-agent" style="--agent:#2BC4B4" aria-label="Résumé de l'agent Fidélité">
      <div class="bo-agent-anneau" role="img" aria-label="${tauxR === null ? "—" : tauxR + " %"} des clients ont déjà réservé"><i style="background:conic-gradient(var(--agent) 0 ${(tauxR || 0) * 3.6}deg, rgba(255,255,255,.08) ${(tauxR || 0) * 3.6}deg 360deg)"></i><span><b>${tauxR === null ? "—" : tauxR + " %"}</b><small>ont déjà réservé</small></span></div>
      <div class="bo-agent-texte"><div class="bo-agent-nom"><i aria-hidden="true"></i>Agent Fidélité · en direct</div><p>${clientsReels.length} client${clientsReels.length > 1 ? "s" : ""}, ${dejaReserve} ${dejaReserve > 1 ? "ont" : "a"} déjà réservé.</p></div>
      <div class="bo-agent-kpis">${SEGMENTS.slice(0, 3).map(x => `<div class="bo-agent-kpi"><b>${clientsReels.filter(x[4]).length}</b><span>${x[1].toLowerCase()}</span></div>`).join("")}</div></section>
    <div class="bo-situations" role="group" aria-label="Clients par situation">${SEGMENTS.map(([id, nom, aide, col, f]) => `<button type="button" class="bo-situation ${filtreComptes === id ? "choisi" : ""}" data-filtre-compte="${id}" style="--c:${col}" aria-pressed="${filtreComptes === id}">
      <b>${clientsReels.filter(f).length}</b><span class="bo-situation-nom">${nom}</span><span class="bo-situation-aide">${aide}</span></button>`).join("")}</div>`;
  const q = rechercheComptes.trim().toLowerCase();
  const visibles = (seg ? clientsReels.filter(seg[4]) : comptes).filter(c => (seg || filtreComptes === "TOUS" || (filtreComptes === "NON_CONFIRME" ? estClient(c) && !c.email_confirme : filtreComptes === "TEST" ? estClient(c) && c.compte_test : roleCompte(c) === filtreComptes))
    && (!q || `${c.email} ${c.prenom || ""} ${c.nom || ""}`.toLowerCase().includes(q)));
  const date = d => d ? new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "–";
  vue.innerHTML = `${titreBO()}
    ${situations}
    <div class="bo-barre">
      <div class="bo-filtres">${FILTRES_C.map(([id, nom, nb]) => `<button type="button" data-filtre-compte="${id}" class="${filtreComptes === id ? "choisi" : ""}">${nom}<b>${nb}</b></button>`).join("")}</div>
      <label class="bo-recherche">${icone("recherche")}<input type="search" id="recherche-comptes" placeholder="E-mail ou nom" value="${esc(rechercheComptes)}" aria-label="Rechercher un compte"></label>
    </div>
    ${visibles.length ? `<div class="bo-tableau-boite"><table class="bo-tableau">
      <thead><tr><th>Compte</th><th>Rôle</th><th>Connexion</th><th>Créé le</th><th>Dernière visite</th><th>Demandes</th><th></th></tr></thead><tbody>
      ${visibles.map(c => `<tr data-compte="${c.id}" tabindex="0">
        <td><b>${esc(c.email || "–")}</b>${(c.prenom || c.nom) ? `<span class="bo-sous">${esc(`${c.prenom || ""} ${c.nom || ""}`.trim())}</span>` : ""}</td>
        <td>${c.salarie_cesu ? `Salarié CESU${c.cesu_statut === "EN_VERIFICATION" ? ` <span class="bo-etat A_VERIFIER">À valider</span>` : ""}` : ROLE_COMPTE[c.role] || "Sans profil"}${c.compte_test ? ` <span class="bo-etat test">Test</span>` : ""}</td>
        <td>${c.fournisseur === "google" ? "Google" : c.fournisseur === "apple" ? "Apple" : "E-mail"}${c.email_confirme ? "" : ` <span class="bo-etat A_VERIFIER">Non confirmé</span>`}</td>
        <td>${date(c.cree_le)}</td><td>${date(c.derniere_connexion)}</td><td>${c.nb_demandes || 0}</td>
        <td class="bo-actions empile">${c.role === "admin" ? `<span class="bo-sous">Protégé</span>` : `<button type="button" class="bo-mini" data-test-compte="${c.id}" data-test="${c.compte_test ? "1" : ""}" title="${c.compte_test ? "Remettre ce compte dans les chiffres" : "Exclure ce compte des chiffres et de la liste « À faire »"}">${c.compte_test ? "Retirer test" : "Test"}</button> <button type="button" class="bo-mini danger" data-supprimer-compte="${c.id}" data-email="${esc(c.email || "")}" data-demandes="${c.nb_demandes || 0}">Supprimer</button>`}<span class="bo-chevron" aria-hidden="true">›</span></td></tr>`).join("")}</tbody></table></div>
      <p class="bo-pied">${visibles.length} ${visibles.length > 1 ? "comptes" : "compte"} affiché${visibles.length > 1 ? "s" : ""} sur ${comptes.length}</p>`
      : `<div class="bo-vide-bloc"><p><b>Aucun compte ne correspond.</b></p><p>${comptes.length} comptes en tout.</p></div>`}`;
  brancherOnglets();
  vue.querySelectorAll("[data-filtre-compte]").forEach(b => b.onclick = () => { filtreComptes = b.dataset.filtreCompte; listeComptes(); });
  const champ = document.getElementById("recherche-comptes");
  let minuteur;
  champ.oninput = () => { clearTimeout(minuteur); minuteur = setTimeout(() => { rechercheComptes = champ.value; listeComptes().then(() => { const c = document.getElementById("recherche-comptes"); c?.focus(); c?.setSelectionRange(c.value.length, c.value.length); }); }, 250); };
  // Ligne = la fiche de la personne (07/12/2026) : Cleaner → fiche Cleaner, sinon fiche client.
  vue.querySelectorAll("tr[data-compte]").forEach(tr => { const ouvrir = e => { if (e.target.closest("[data-supprimer-compte], [data-test-compte], a")) return;
      const c = comptes.find(x => x.id === tr.dataset.compte);
      if (c?.salarie_cesu) return aller("cesu");   // 09/12/2026 : un salarié CESU se gère dans « Salariés CESU »
      ouvrirResultat({ type: c?.role === "cleaneur" ? "cleaner" : "client", id: c?.id, item: c }); };
    tr.onclick = ouvrir; tr.onkeydown = e => { if (e.key === "Enter") ouvrir(e); }; });
  // Compte de test (09/12/2026) : bascule, puis les chiffres et les pastilles sont recalculés.
  vue.querySelectorAll("[data-test-compte]").forEach(bt => bt.onclick = async e => {
    e.stopPropagation();
    const test = !bt.dataset.test;
    bt.disabled = true;
    const { error } = await supabase.rpc("admin_marquer_test", { p_id: bt.dataset.testCompte, p_test: test });
    if (error) { annoncer(`Impossible : ${error.message}`, { erreur: true }); bt.disabled = false; return; }
    annoncer(test ? "Compte marqué « test » : il sort des chiffres" : "Compte remis dans les chiffres");
    oublierRecherche(); chargerCompteurs(); listeComptes();
  });
  vue.querySelectorAll("[data-supprimer-compte]").forEach(bt => bt.onclick = async e => {
    e.stopPropagation();
    const email = bt.dataset.email, nb = +bt.dataset.demandes;
    if (!await confirmerEnTapant({ titre: `Supprimer le compte ${email} ?`, texte: `Son profil, ses documents et ses logements seront effacés. C'est définitif.${nb ? ` Ses ${nb} demande(s) resteront dans l'historique, sans nom.` : ""}`, attendu: email })) return;
    bt.disabled = true; bt.textContent = "Suppression…";
    const { error } = await supabase.rpc("admin_supprimer_compte", { p_id: bt.dataset.supprimerCompte });
    if (error) { annoncer(`Suppression impossible : ${error.message}`, { erreur: true }); bt.disabled = false; bt.textContent = "Supprimer"; return; }
    annoncer(`Compte ${email} supprimé`); oublierRecherche(); listeComptes();
  });
}

/* Demandes (02/12/2026) : chaque statut est dans un seul filtre et « Toutes » = la somme ; une ligne par demande avec la date
 * de prestation, la ville, le client, le Cleaner attribué, le statut et la prochaine action. */
let rechercheDemandes = "", affichesDemandes = 50;
// Vue en colonnes (étape 2 de la maquette, 10/12/2026) : chaque demande avance de gauche à droite. La liste reste disponible.
let vueDemandes = (() => { try { return localStorage.getItem("bo-vue-demandes") || "colonnes"; } catch { return "colonnes"; } })();
const COLONNES_DEMANDES = [["VERIFICATION", "À vérifier", "#F08A68"], ["PUBLIEE", "En ligne, sans Cleaner", "#F2C27B"], ["CONFIRMEE", "Cleaner trouvé", "#7FB4F0"],
  ["EN_COURS", "En cours", "#B9A6F0"], ["A_VALIDER", "À valider par le client", "#9FD9D2"], ["TERMINEE", "Terminées", "#2BC4B4"]];
const depuis = iso => { const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 6e4));
  return m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${Math.floor(m / 1440)} j`; };
const ACTION_DEMANDE = d => {
  const passee = d.creneau && new Date(d.creneau) < new Date();
  const proche = d.creneau && new Date(d.creneau) - Date.now() < 48 * 36e5;
  return { VERIFICATION: passee ? ["urgent", "Date passée : annuler la demande"] : ["urgent", "Vérifier puis mettre en ligne"],
    PUBLIEE: passee ? ["urgent", "Date passée sans Cleaner : annuler ou recontacter"] : proche ? ["urgent", "Trouver un Cleaner (moins de 48 h)"] : ["", "En attente d'un Cleaner"],
    CONFIRMEE: ["", passee ? "Vérifier que la prestation a eu lieu" : "Prestation confirmée"], EN_ROUTE: ["", "Cleaner en route"], SUR_PLACE: ["", "Cleaner sur place"],
    EN_COURS: ["", "Ménage en cours"], A_VALIDER: ["important", "Le client doit valider (relancer après 48 h)"], TERMINEE: ["", "Terminée"], ANNULEE: ["", "Annulée"] }[d.statut] || ["", ""];
};
async function listeDemandes() {
  vue.innerHTML = `${titreBO()}<p class="bo-pied">Chargement des demandes…</p>`;
  const [{ data: brutes, error, count }, cleaners, admins, ouvertes] = await Promise.all([
    supabase.from("demandes").select("*", { count: "exact" }).order("cree_le", { ascending: false }).limit(1000),
    dossiersCleaneurs().catch(() => []),
    supabase.from("profils").select("id").eq("role", "admin").then(r => (r.data || []).map(x => x.id), () => []),
    supabase.rpc("reservations_ouvertes").then(r => r.data === true, () => null)]);
  // 22/12/2026 : les essais de l'équipe (client ou Cleaner administrateur) ne comptent pas comme de l'activité réelle.
  const adm = new Set(admins);
  const data = (brutes || []).filter(d => !adm.has(d.client_id) && !adm.has(d.cleaneur_id));
  const essais = (brutes || []).length - data.length;
  const avertissementEssais = ouvertes === false ? `<p class="bo-description">Réservations clients fermées pour l'instant${essais ? ` : ${essais} demande${essais > 1 ? "s" : ""} d'essai de l'équipe masquée${essais > 1 ? "s" : ""}` : ""}.</p>` : essais ? `<p class="bo-description">${essais} demande${essais > 1 ? "s" : ""} d'essai de l'équipe masquée${essais > 1 ? "s" : ""}.</p>` : "";
  if (onglet !== "demandes") return;   // l'administrateur a changé de rubrique pendant le chargement
  if (error) { vue.innerHTML = `${titreBO()}<p class="erreur">${esc(messageErreur(error))}</p><button type="button" class="bo-plus" id="reessayer">Réessayer</button>`; brancherOnglets(); vue.querySelector("#reessayer").onclick = listeDemandes; return; }
  const noms = Object.fromEntries(cleaners.map(c => [c.id, `${c.prenom || ""} ${c.nom || ""}`.trim() || c.email]));
  const parGroupe = g => data.filter(d => groupeDemande(d.statut) === g).length;
  if (filtre !== "TOUTES" && !GROUPES_DEMANDES.some(g => g[0] === filtre)) filtre = parGroupe("VERIFICATION") ? "VERIFICATION" : "TOUTES";
  const q = rechercheDemandes.trim().toLowerCase();
  const liste = data.filter(d => filtre === "TOUTES" || groupeDemande(d.statut) === filtre)
    .filter(d => !q || `${d.reference} ${d.prenom} ${d.nom} ${d.ville} ${d.code_postal} ${d.email} ${d.telephone} ${noms[d.cleaneur_id] || ""} ${rubrique(d.rubrique_id)?.nom || ""}`.toLowerCase().includes(q))
    .sort((a, b) => ["VERIFICATION", "PUBLIEE", "CONFIRMEE", "EN_COURS", "A_VALIDER"].includes(filtre)
      ? (new Date(a.creneau || "2999-01-01") - new Date(b.creneau || "2999-01-01")) : (new Date(b.creneau || b.cree_le) - new Date(a.creneau || a.cree_le)));
  const quand = d => d.creneau ? `${new Date(d.creneau).toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit" })} · ${heure(new Date(d.creneau).getHours(), new Date(d.creneau).getMinutes())}` : "Flexible";
  const nomFiltre = filtre === "TOUTES" ? "Toutes" : GROUPES_DEMANDES.find(g => g[0] === filtre)[1];
  const ligne = d => { const r = rubrique(d.rubrique_id); const [niv, act] = ACTION_DEMANDE(d);
    return `<tr data-id="${d.id}" tabindex="0">
      <td><span class="bo-etat D-${groupeDemande(d.statut)}">${STATUTS[d.statut] || d.statut}</span>${d.prelancement ? `<span class="bo-sous">Pré-réservation</span>` : ""}</td>
      <td><b>${quand(d)}</b><span class="bo-sous">reçue le ${new Date(d.cree_le).toLocaleDateString("fr-FR")}</span></td>
      <td class="bo-m-plein">${icone(r?.icone || "calendrier")} ${esc(r?.nom || d.rubrique_id)}<span class="bo-sous">${esc(d.reference)} · ${d.sur_devis ? "sur devis" : euros(d.estimation_c)}</span></td>
      <td>${esc(d.ville || "–")}<span class="bo-sous">${esc(d.code_postal || "")}</span></td>
      <td>${esc(`${d.prenom || ""} ${d.nom || ""}`.trim() || "–")}${d.telephone ? `<span class="bo-sous"><a href="tel:${esc(d.telephone)}" data-stop>${esc(d.telephone)}</a></span>` : ""}</td>
      <td class="bo-m-cache">${d.cleaneur_id ? esc(noms[d.cleaneur_id] || "Attribué") : ["VERIFICATION", "PUBLIEE"].includes(d.statut) ? `<span class="bo-manque">Aucun</span>` : `<span class="bo-sous">–</span>`}</td>
      <td class="bo-m-plein"><span class="bo-action-ligne ${niv}">${esc(act)}</span></td>
      <td class="bo-actions bo-m-cache"><span class="bo-chevron" aria-hidden="true">›</span></td></tr>`; };
  const pourColonnes = data.filter(d => !q || `${d.reference} ${d.prenom} ${d.nom} ${d.ville} ${d.code_postal} ${d.email} ${d.telephone} ${noms[d.cleaneur_id] || ""} ${rubrique(d.rubrique_id)?.nom || ""}`.toLowerCase().includes(q));
  const carteDemande = (d, couleur) => { const r = rubrique(d.rubrique_id); const [niv, act] = ACTION_DEMANDE(d);
    const attend = ["VERIFICATION", "PUBLIEE"].includes(d.statut);
    return `<button type="button" class="bo-kb-carte ${niv}" data-id="${d.id}" style="--col:${couleur}">
      <span class="bo-kb-haut"><span class="bo-kb-service">${esc(r?.nom || d.rubrique_id || "Prestation")}</span>${niv === "urgent" ? `<i class="bo-kb-alerte" aria-label="Urgent"></i>` : ""}</span>
      <b>${esc(`${d.prenom || ""} ${d.nom || ""}`.trim() || "Client")}</b>
      <span class="bo-kb-ligne">${esc(d.ville || "–")} · ${quand(d)}</span>
      ${d.cleaneur_id ? `<span class="bo-kb-ligne">Cleaner : ${esc(noms[d.cleaneur_id] || "attribué")}</span>` : ""}
      <span class="bo-kb-action">${attend ? `Reçue il y a ${depuis(d.cree_le)} · ` : ""}${esc(act)}</span></button>`; };
  const colonnesHtml = () => `<div class="bo-kb" role="list">${COLONNES_DEMANDES.map(([g, nom, couleur]) => {
      const tout = pourColonnes.filter(d => groupeDemande(d.statut) === g)
        .sort((a, b) => g === "TERMINEE" ? new Date(b.creneau || b.cree_le) - new Date(a.creneau || a.cree_le) : new Date(a.creneau || "2999-01-01") - new Date(b.creneau || "2999-01-01"));
      const montre = g === "TERMINEE" ? tout.slice(0, 12) : tout.slice(0, 60);
      return `<section class="bo-kb-col" role="listitem" aria-label="${nom}" style="--col:${couleur}">
        <header><span>${nom}</span><b>${tout.length}</b></header>
        ${montre.map(d => carteDemande(d, couleur)).join("") || `<p class="bo-kb-vide">Rien ici.</p>`}
        ${tout.length > montre.length ? `<p class="bo-kb-vide">+ ${tout.length - montre.length} dans la vue Liste</p>` : ""}</section>`; }).join("")}</div>
    <p class="bo-pied">${pourColonnes.length} demande${pourColonnes.length > 1 ? "s" : ""}${q ? ` pour « ${esc(rechercheDemandes)} »` : ""} · les annulées sont dans la vue Liste.</p>`;
  const bascule = `<div class="bo-bascule-vue" role="group" aria-label="Affichage des demandes">
      <button type="button" data-vue="colonnes" class="${vueDemandes === "colonnes" ? "choisi" : ""}" aria-pressed="${vueDemandes === "colonnes"}">Colonnes</button>
      <button type="button" data-vue="liste" class="${vueDemandes === "liste" ? "choisi" : ""}" aria-pressed="${vueDemandes === "liste"}">Liste</button></div>`;
  vue.innerHTML = `${titreBO()}${avertissementEssais}
    <div class="bo-barre">${bascule}
      <div class="bo-filtres"${vueDemandes === "colonnes" ? " hidden" : ""}>${GROUPES_DEMANDES.map(([id, nom]) => `<button type="button" data-filtre="${id}" class="${filtre === id ? "choisi" : ""}">${nom}<b>${parGroupe(id)}</b></button>`).join("")}
        <button type="button" data-filtre="TOUTES" class="${filtre === "TOUTES" ? "choisi" : ""}">Toutes<b>${data.length}</b></button></div>
      <label class="bo-recherche">${icone("recherche")}<input type="search" id="recherche-demandes" placeholder="Référence, client, ville, Cleaner" value="${esc(rechercheDemandes)}" aria-label="Rechercher une demande"></label>
    </div>
    ${count > (brutes || []).length ? `<p class="bo-pied">Les ${(brutes || []).length} demandes les plus récentes sur ${count} sont chargées.</p>` : ""}
    ${vueDemandes === "colonnes" ? colonnesHtml() : liste.length ? `<div class="bo-tableau-boite"><table class="bo-tableau bo-tableau-demandes">
      <thead><tr><th>Statut</th><th>Prestation le</th><th>Service</th><th>Ville</th><th>Client</th><th>Cleaner</th><th>Prochaine action</th><th></th></tr></thead>
      <tbody>${liste.slice(0, affichesDemandes).map(ligne).join("")}</tbody></table></div>
      ${liste.length > affichesDemandes ? `<button type="button" class="bo-plus" id="plus-demandes">Afficher ${Math.min(50, liste.length - affichesDemandes)} de plus · ${liste.length} au total</button>` : `<p class="bo-pied">${liste.length} ${liste.length > 1 ? "demandes" : "demande"} · filtre « ${nomFiltre} »</p>`}`
      : `<div class="bo-vide-bloc"><p><b>${q ? `Aucune demande ne correspond à « ${esc(rechercheDemandes)} »` : `Aucune demande dans « ${nomFiltre} »`}.</b></p>
        <p>${data.length ? `${data.length} demande${data.length > 1 ? "s" : ""} en tout dans les autres filtres.` : "Aucune demande n'a encore été enregistrée : elles arrivent ici dès qu'un client réserve."}</p>
        ${filtre !== "TOUTES" || q ? `<button type="button" class="bo-plus" id="voir-toutes">Voir toutes les demandes</button>` : ""}</div>`}`;
  brancherOnglets();
  vue.querySelectorAll("[data-filtre]").forEach(bt => bt.onclick = () => { filtre = bt.dataset.filtre; affichesDemandes = 50; listeDemandes(); });
  vue.querySelector("#voir-toutes")?.addEventListener("click", () => { filtre = "TOUTES"; rechercheDemandes = ""; listeDemandes(); });
  vue.querySelector("#plus-demandes")?.addEventListener("click", () => { affichesDemandes += 50; listeDemandes(); });
  const champ = vue.querySelector("#recherche-demandes"); let attente = null;
  champ.oninput = () => { clearTimeout(attente); attente = setTimeout(() => { rechercheDemandes = champ.value; const pos = champ.selectionStart; listeDemandes().then(() => { const c = vue.querySelector("#recherche-demandes"); c?.focus(); c?.setSelectionRange(pos, pos); }); }, 250); };
  const ouvrir = (tr, e) => { if (e.target.closest("[data-stop]")) return; detail(data.find(d => d.id === tr.dataset.id)); };
  vue.querySelectorAll("tr[data-id]").forEach(tr => { tr.onclick = e => ouvrir(tr, e); tr.onkeydown = e => { if (e.key === "Enter") ouvrir(tr, e); }; });
  vue.querySelectorAll(".bo-kb-carte[data-id]").forEach(c => c.onclick = () => detail(data.find(d => d.id === c.dataset.id)));
  vue.querySelectorAll("[data-vue]").forEach(bt => bt.onclick = () => { vueDemandes = bt.dataset.vue; try { localStorage.setItem("bo-vue-demandes", vueDemandes); } catch {} listeDemandes(); });
}

/* Fiche demande (07/12/2026, lot 4 ; Vincent : « on ne sait pas quoi cliquer ») : le déroulé de la prestation, le client et le
 * Cleaner avec leur fiche, et seulement les actions utiles à l'étape où elle en est. Les étapes de la mission (en route, sur place,
 * début, fin) sont posées par l'appli du Cleaner ; l'avance manuelle reste possible, à part, pour les cas exceptionnels. */
const FRISE = [["VERIFICATION", "Reçue"], ["PUBLIEE", "En ligne"], ["CONFIRMEE", "Cleaner trouvé"], ["EN_ROUTE", "En route"], ["SUR_PLACE", "Sur place"],
  ["EN_COURS", "Ménage en cours"], ["A_VALIDER", "À valider par le client"], ["TERMINEE", "Terminée"]];
async function detail(d) {
  if (!d) return listeDemandes();
  onglet = "demandes"; dessinerNav();
  const r = rubrique(d.rubrique_id) || { nom: d.rubrique_id || "Prestation", icone: "calendrier", taches: [] };
  const det = d.details || {}, acces = d.acces || {}, et = d.etapes || {};
  const datePassee = d.statut === "VERIFICATION" && d.creneau && new Date(d.creneau) < new Date();
  const [urls, cleaners] = await Promise.all([
    Promise.all((d.photos || []).map(async p => (await supabase.storage.from("photos-demandes").createSignedUrl(p, 3600)).data?.signedUrl).map(x => x.catch(() => null))),
    d.cleaneur_id ? dossiersCleaneurs().catch(() => []) : Promise.resolve([])]);
  const cleaner = cleaners.find(x => x.id === d.cleaneur_id) || null;
  const taches = (r.taches || []).filter(t => (det.taches || []).includes(t.id)).map(t => t.nom);
  const heureDe = iso => iso ? new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  const quandDe = d.creneau ? `${dateLongue(new Date(d.creneau))} à ${heure(new Date(d.creneau).getHours(), new Date(d.creneau).getMinutes())}` : "Flexible (7 jours)";
  const frais = Number(det.fraisServiceC) || 0, remise = Number(d.remise_parrainage_c) || 0, cagnotte = Number(d.cagnotte_c) || 0;
  const iActuel = FRISE.findIndex(([st]) => st === d.statut);
  const heures = { VERIFICATION: d.cree_le, EN_ROUTE: et.en_route, SUR_PLACE: et.sur_place, EN_COURS: et.debut, A_VALIDER: et.fin };
  const frise = d.statut === "ANNULEE" ? `<div class="bo-frise-annulee">${icone("alerte")} Demande annulée</div>`
    : `<ol class="bo-frise">${FRISE.map(([st, lib], i) => `<li class="${i < iActuel ? "fait" : i === iActuel ? "actuelle" : ""}"><span class="bo-frise-point" aria-hidden="true">${i < iActuel ? "✓" : ""}</span>
        <span>${lib}${heures[st] && i <= iActuel ? `<small>${heureDe(heures[st])}</small>` : ""}</span></li>`).join("")}</ol>`;
  // L'action qui compte, selon l'étape.
  const proche = d.creneau && new Date(d.creneau) - Date.now() < 48 * 36e5;
  const conseil = { VERIFICATION: datePassee ? ["urgent", "La date est passée : la demande ne peut plus être mise en ligne. Annulez-la (le client n'est pas facturé)."] : ["urgent", "Vérifiez la demande (adresse, prestation, prix), puis mettez-la en ligne : les Cleaners du secteur la verront."],
    PUBLIEE: proche ? ["urgent", "Moins de 48 h et toujours aucun Cleaner : relancez les Cleaners du secteur ou prévenez le client."] : ["", "En ligne : en attente qu'un Cleaner l'accepte."],
    CONFIRMEE: ["", "Un Cleaner a accepté : la suite se fait dans son appli (en route, sur place, début, fin)."], EN_ROUTE: ["", "Le Cleaner est en route."], SUR_PLACE: ["", "Le Cleaner est sur place."],
    EN_COURS: ["", "Ménage en cours."], A_VALIDER: ["important", "Ménage terminé : le client doit valider (validation automatique sans réclamation). Relancez-le si besoin."],
    TERMINEE: ["", "Prestation terminée et validée."], ANNULEE: ["", "Demande annulée."] }[d.statut] || ["", ""];
  const principal = d.statut === "VERIFICATION" && !datePassee ? `<button type="button" class="bo-bouton-plein" data-act="en-ligne">${icone("valide")} Mettre en ligne</button>`
    : datePassee ? `<button type="button" class="bo-bouton-verre bo-danger" data-act="annuler">Annuler la demande</button>`
    : d.statut === "A_VALIDER" ? `<button type="button" class="bo-bouton-plein" data-act="ecrire-client">${icone("message")} Relancer le client</button>` : "";
  const nomClient = `${d.prenom || ""} ${d.nom || ""}`.trim() || "Client";
  vue.innerHTML = `<nav class="bo-fil" aria-label="Vous êtes ici"><button type="button" data-act="liste">Demandes</button><span aria-hidden="true">›</span><b>${esc(d.reference)}</b></nav>
    <header class="bo-fiche-tete">
      <div class="bo-fiche-identite"><span class="bo-fiche-avatar demande" aria-hidden="true">${icone(r.icone || "calendrier")}</span>
        <div><h1>${esc(r.nom)}</h1>
          <p class="bo-fiche-infos"><span class="bo-etat D-${groupeDemande(d.statut)}">${STATUTS[d.statut] || d.statut}</span>${d.prelancement ? `<span class="bo-type">Pré-réservation</span>` : ""} ${esc(d.reference)} · ${esc(quandDe)}</p>
          <p class="bo-fiche-infos">${esc(d.ville || "")}${d.code_postal ? ` (${esc(d.code_postal)})` : ""} · ${d.sur_devis ? "sur devis" : `${euros(d.estimation_c)} · ${duree(d.duree_min)}`}${d.nombre_cleaneurs === 2 ? " · 2 Cleaners" : ""} · reçue le ${new Date(d.cree_le).toLocaleDateString("fr-FR")}</p></div></div>
      <div class="bo-fiche-actions">${principal}</div>
    </header>
    <p class="bo-conseil ${conseil[0]}">${conseil[1]}</p>
    ${frise}
    <div class="bo-demande-grille">
      <div class="bo-demande-principal">
        <section class="carte"><h2 class="bo-carte-titre">Prestation</h2><dl class="detail-demande" style="margin:0">
          <dt>Créneau</dt><dd>${esc(quandDe)} · ${d.choix_cleaneur === "directe" ? "réservation directe" : "candidatures des Cleaners"}</dd>
          <dt>Estimation</dt><dd>${d.sur_devis ? "Sur devis" : euros(d.estimation_c)} · ${duree(d.duree_min)}${d.credit_impot_c ? ` · crédit d'impôt ${euros(d.credit_impot_c)}` : ""}</dd>
          ${d.sur_devis ? "" : `<dt>Total payé par le client</dt><dd>${euros(d.estimation_c + frais - remise - cagnotte)}${frais ? ` · dont frais de service ${euros(frais)} (${det.fraisServicePct || 0} %)` : ""}${remise ? ` · parrainage −${euros(remise)}` : ""}${cagnotte ? ` · cagnotte −${euros(cagnotte)}` : ""}</dd>`}
          <dt>Détail</dt><dd>${(det.lignes || []).map(l => `${esc(l.libelle)} : ${euros(l.montantC)}`).join("<br>") || "—"}</dd>
          ${taches.length ? `<dt>Tâches</dt><dd>${taches.map(esc).join(", ")}</dd>` : ""}
          ${(det.tachesPerso || []).length ? `<dt>Demandes particulières</dt><dd>${det.tachesPerso.map(esc).join(" · ")}</dd>` : ""}
          ${d.remarque ? `<dt>Précision du client</dt><dd>${esc(d.remarque)}</dd>` : ""}
          ${urls.filter(Boolean).length ? `<dt>Photos</dt><dd class="photos-admin">${urls.filter(Boolean).map(u => `<a href="${u}" target="_blank" rel="noopener"><img src="${u}" alt=""></a>`).join("")}</dd>` : ""}
        </dl></section>
        <section class="carte"><h2 class="bo-carte-titre">Notes internes</h2>
          <textarea id="notes" rows="3" aria-label="Notes internes (visibles seulement par l'équipe)" placeholder="Visibles seulement par l'équipe Cleaneroo">${esc(d.notes_admin)}</textarea>
          <button type="button" class="bo-bouton-verre" data-act="notes" style="margin-top:8px">Enregistrer les notes</button></section>
        <div id="messagerie-demande"></div>
      </div>
      <aside class="bo-demande-cote">
        <section class="carte bo-personne"><h2 class="bo-carte-titre">Client</h2>
          <b>${esc(nomClient)}</b><span class="bo-sous">espace ${esc(d.espace || "particulier")}</span>
          ${d.telephone ? `<a href="tel:${esc(d.telephone)}">${esc(d.telephone)}</a>` : ""}${d.email ? `<a href="mailto:${esc(d.email)}">${esc(d.email)}</a>` : ""}
          <div class="bo-personne-boutons">${d.client_id ? `<button type="button" class="bo-mini" data-act="fiche-client">Voir la fiche ›</button><button type="button" class="bo-mini" data-act="ecrire-client">Écrire</button>` : ""}</div></section>
        <section class="carte bo-personne"><h2 class="bo-carte-titre">Cleaner</h2>
          ${cleaner ? `<b>${esc(`${cleaner.prenom || ""} ${cleaner.nom || ""}`.trim())}</b><span class="bo-sous">${ETAT_DOSSIER[cleaner.dossier] || ""}${cleaner.ville ? ` · ${esc(cleaner.ville)}` : ""}</span>
            ${cleaner.telephone ? `<a href="tel:${esc(cleaner.telephone)}">${esc(cleaner.telephone)}</a>` : ""}
            <div class="bo-personne-boutons"><button type="button" class="bo-mini" data-act="fiche-cleaner">Voir la fiche ›</button><button type="button" class="bo-mini" data-act="ecrire-cleaner">Écrire</button></div>`
            : d.cleaneur_id ? `<span class="bo-sous">Cleaner attribué (fiche introuvable)</span>` : `<span class="bo-manque">Aucun Cleaner pour l'instant</span>`}</section>
        <section class="carte bo-personne"><h2 class="bo-carte-titre">Adresse et accès</h2>
          <span>${esc(d.rue || d.adresse || "")}${d.rue || d.adresse ? "<br>" : ""}${esc(d.code_postal || "")} ${esc(d.ville || "")}</span>
          <span class="bo-sous">${esc(ACCUEIL[d.accueil] || d.accueil || "")}${acces.nom ? ` · ${esc(acces.nom)} ${esc(acces.telephone || "")}` : ""}${acces.emplacement ? ` · ${esc(acces.emplacement)}` : ""}${acces.code ? ` · code : ${esc(acces.code)}` : ""}</span></section>
        <details class="bo-replie bo-plus-actions"><summary>Autres actions</summary><div class="bo-plus-actions-boutons">
          ${SUIVANT[d.statut] && !datePassee && d.statut !== "VERIFICATION" ? `<button type="button" class="bo-bouton-verre" data-act="avancer">Passer à « ${STATUTS[SUIVANT[d.statut]]} »</button>` : ""}
          ${!["TERMINEE", "ANNULEE"].includes(d.statut) && !datePassee ? `<button type="button" class="bo-bouton-verre bo-danger" data-act="annuler">Annuler la demande</button>` : ""}
          ${["TERMINEE", "ANNULEE"].includes(d.statut) ? `<span class="bo-sous">Aucune action : la demande est ${d.statut === "TERMINEE" ? "terminée" : "annulée"}.</span>` : ""}</div></details>
      </aside>
    </div>`;
  const maj = async (champs, message) => {
    const { error } = await supabase.from("demandes").update(champs).eq("id", d.id);
    if (error) { annoncer(messageErreur(error), { erreur: true }); return; }
    if (message) annoncer(message);
    const { data } = await supabase.from("demandes").select("*").eq("id", d.id).single();
    oublierRecherche(); detail(data || { ...d, ...champs });
  };
  const notes = () => vue.querySelector("#notes")?.value ?? d.notes_admin;
  const ecrire = personne => blocMessagerieCleaneur(vue.querySelector("#messagerie-demande"), personne, true);
  const actions = {
    liste: () => { listeDemandes(); window.scrollTo(0, 0); },
    "en-ligne": async () => { if (await confirmer({ titre: "Mettre la demande en ligne ?", texte: "Elle devient visible des Cleaners du secteur, qui peuvent l'accepter.", bouton: "Mettre en ligne" })) maj({ statut: "PUBLIEE", notes_admin: notes() }, "Demande mise en ligne"); },
    annuler: async () => { if (await confirmer({ titre: `Annuler la demande ${d.reference} ?`, texte: datePassee ? "La date est passée : le client n'est pas facturé." : "Le client et le Cleaner éventuel sont prévenus par l'application.", bouton: "Annuler la demande", danger: true, annuler: "Garder la demande" })) maj({ statut: "ANNULEE", notes_admin: notes() }, "Demande annulée"); },
    avancer: async () => { if (await confirmer({ titre: `Passer à « ${STATUTS[SUIVANT[d.statut]]} » ?`, texte: "D'habitude, c'est l'appli du Cleaner qui fait avancer la mission. À utiliser seulement pour corriger un oubli.", bouton: "Passer à l'étape suivante" })) maj({ statut: SUIVANT[d.statut], notes_admin: notes() }, `Demande passée à « ${STATUTS[SUIVANT[d.statut]]} »`); },
    notes: () => maj({ notes_admin: notes() }, "Notes enregistrées"),
    "fiche-client": async () => { const c = ((await sourcesRecherche().catch(() => null))?.comptes || []).find(x => x.id === d.client_id);
      ouvrirFicheClient(c || { id: d.client_id, prenom: d.prenom, nom: d.nom, email: d.email, role: "client" }); },
    "fiche-cleaner": () => { detailDossier(cleaner); window.scrollTo(0, 0); },
    "ecrire-client": () => ecrire({ id: d.client_id, prenom: d.prenom || "le client" }),
    "ecrire-cleaner": () => ecrire(cleaner),
  };
  vue.querySelectorAll("[data-act]").forEach(b => b.onclick = () => actions[b.dataset.act]?.());
  window.scrollTo(0, 0);
}

/** Notifications des administrateurs (02/12/2026) : toutes les alertes, non lues d'abord ; clic = lue + rubrique concernée. */
let filtreNotifs = "nonlues";
async function ecranNotifications() {
  const toutes = await alertesAdmin().catch(() => null);
  if (onglet !== "notifications") return;
  if (!toutes) { vue.innerHTML = `${titreBO()}<p class="erreur">Les notifications n'ont pas pu se charger.</p><button type="button" class="bo-plus" id="reessayer">Réessayer</button>`; vue.querySelector("#reessayer").onclick = ecranNotifications; return; }
  const nonLues = toutes.filter(n => !n.lu);
  if (filtreNotifs === "nonlues" && !nonLues.length) filtreNotifs = "toutes";
  const liste = filtreNotifs === "nonlues" ? nonLues : toutes;
  const quand = iso => new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  vue.innerHTML = `${titreBO()}
    <div class="bo-barre"><div class="bo-filtres">
      <button type="button" data-filtre-notif="nonlues" class="${filtreNotifs === "nonlues" ? "choisi" : ""}">Non lues<b>${nonLues.length}</b></button>
      <button type="button" data-filtre-notif="toutes" class="${filtreNotifs === "toutes" ? "choisi" : ""}">Toutes<b>${toutes.length}</b></button></div>
      ${nonLues.length ? `<button type="button" class="bo-plus bo-plus-droite" id="tout-lu">Tout marquer comme lu</button>` : ""}
      <button type="button" class="bo-plus${nonLues.length ? "" : " bo-plus-droite"}" id="essai-email" title="Les alertes partent aussi par e-mail à toute l'équipe">M'envoyer un e-mail d'essai</button></div>
    <p class="bo-explication" id="retour-essai" hidden></p>
    ${liste.length ? `<div class="bo-tableau-boite"><table class="bo-tableau"><thead><tr><th>Reçue</th><th>Notification</th><th>Rubrique</th><th></th></tr></thead><tbody>
      ${liste.map(n => { const [rub] = rubriqueAlerte(n); const nom = cibleAlerte(n) || RUBRIQUES_BO.find(x => x[0] === rub)?.[1] || "";
        return `<tr data-notif="${esc(n.id)}" data-rubrique="${rub}" tabindex="0"${n.lu ? ' class="bo-lue"' : ""}>
        <td class="bo-m-plein">${n.lu ? "" : `<span class="bo-point-nonlu" aria-label="non lue"></span>`}${quand(n.cree_le)}</td>
        <td class="bo-m-plein"><b>${esc(n.titre)}</b>${n.texte ? `<span class="bo-sous">${esc(n.texte)}</span>` : ""}</td>
        <td>${nom ? `<span class="bo-action-ligne">${esc(nom)} ›</span>` : ""}</td>
        <td class="bo-actions">${n.lu ? "" : `<button type="button" class="bo-mini" data-lu="${esc(n.id)}">Marquer lu</button>`}</td></tr>`; }).join("")}</tbody></table></div>`
      : `<div class="bo-vide-bloc"><p><b>Aucune notification${filtreNotifs === "nonlues" ? " non lue" : ""}.</b></p><p>Les alertes (client sans Cleaner, dossier envoyé, inscription CESU…) arrivent ici.</p></div>`}`;
  brancherOnglets();
  const marquer = ids => supabase.from("notifications").update({ lu: true }).in("id", ids).then(() => null, () => null);
  vue.querySelectorAll("[data-filtre-notif]").forEach(b => b.onclick = () => { filtreNotifs = b.dataset.filtreNotif; ecranNotifications(); });
  vue.querySelector("#tout-lu")?.addEventListener("click", async () => { await marquer(nonLues.map(n => n.id)); majClocheBO(0); ecranNotifications(); });
  vue.querySelector("#essai-email").onclick = async () => {
    const r = vue.querySelector("#retour-essai"), { data, error } = await supabase.rpc("essai_email_equipe");
    r.hidden = false;
    r.textContent = error ? `Échec : ${error.message}` : data === "sans_cle"
      ? "Les e-mails de l'équipe ne sont pas encore branchés : la clé Resend n'est pas enregistrée dans Supabase (voir outils/base-alertes-equipe.sql)."
      : "E-mail d'essai envoyé à toute l'équipe : il arrive d'ici une minute (pensez à regarder les courriers indésirables).";
  };
  vue.querySelectorAll("tr[data-notif]").forEach(tr => {
    const ouvrir = async e => {
      if (e.target.closest("[data-lu]")) { await marquer([tr.dataset.notif]); majClocheBO(); return ecranNotifications(); }
      await marquer([tr.dataset.notif]); majClocheBO();
      ouvrirAlerte(toutes.find(x => String(x.id) === tr.dataset.notif) || {});
    };
    tr.onclick = ouvrir; tr.onkeydown = e => { if (e.key === "Enter") ouvrir(e); };
  });
}

/** Mon compte administrateur (02/12/2026) : nom, téléphone, e-mail de connexion, mot de passe. */
async function ecranMonCompte() {
  const { data: sess } = await supabase.auth.getSession();
  const u = sess?.session?.user;
  const { data: p } = await supabase.from("profils").select("prenom, nom, telephone").eq("id", u?.id).maybeSingle();
  if (onglet !== "moncompte") return;
  const derniere = u?.last_sign_in_at ? new Date(u.last_sign_in_at).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "–";
  vue.innerHTML = `${titreBO()}
    <div class="bo-compte-grille">
      <form class="carte" id="form-moi"><h2 style="margin:0 0 10px;font-size:18px">Mes informations</h2>
        <div class="grille-2"><label class="champ">Prénom<input name="prenom" maxlength="80" value="${esc(p?.prenom || "")}" autocomplete="given-name"></label>
          <label class="champ">Nom<input name="nom" maxlength="80" value="${esc(p?.nom || "")}" autocomplete="family-name"></label></div>
        <label class="champ">Téléphone<input name="telephone" type="tel" maxlength="20" value="${esc(p?.telephone || "")}" autocomplete="tel"></label>
        <label class="champ">E-mail de connexion<input value="${esc(u?.email || "")}" disabled></label>
        <p class="petit">Rôle : administrateur · dernière connexion : ${esc(derniere)}</p>
        <p class="erreur" id="err-moi"></p><button class="bouton plein" type="submit">Enregistrer</button></form>
      <form class="carte" id="form-mdp"><h2 style="margin:0 0 10px;font-size:18px">Mot de passe</h2>
        <label class="champ">Nouveau mot de passe (10 caractères minimum)<input name="mdp" type="password" minlength="10" autocomplete="new-password" required></label>
        <label class="champ">Confirmer<input name="mdp2" type="password" minlength="10" autocomplete="new-password" required></label>
        <p class="erreur" id="err-mdp"></p><button class="bouton plein" type="submit">Changer le mot de passe</button></form>
    </div>
    <button type="button" class="bo-plus" id="deco-compte" style="margin:18px 0 0">Se déconnecter</button>`;
  brancherOnglets();
  const fm = vue.querySelector("#form-moi");
  fm.onsubmit = async e => {
    e.preventDefault();
    const err = vue.querySelector("#err-moi"), tel = fm.telephone.value.replace(/\D/g, "");
    if (tel && !/^0[1-9][0-9]{8}$/.test(tel)) { err.textContent = "Indiquez un numéro à 10 chiffres."; return; }
    const { error } = await supabase.from("profils").update({ prenom: fm.prenom.value.trim(), nom: fm.nom.value.trim(), telephone: tel }).eq("id", u.id);
    if (error) { err.textContent = error.message; return; }
    err.style.color = "#7CE3C1"; err.textContent = "Enregistré.";
    document.getElementById("bo-moi-nom").textContent = [fm.prenom.value.trim(), fm.nom.value.trim().toUpperCase()].filter(Boolean).join(" ");
    document.getElementById("bo-avatar").textContent = (fm.prenom.value.trim() || "A").charAt(0).toUpperCase();
  };
  const fp = vue.querySelector("#form-mdp");
  fp.onsubmit = async e => {
    e.preventDefault();
    const err = vue.querySelector("#err-mdp");
    if (fp.mdp.value.length < 10) { err.textContent = "10 caractères minimum."; return; }
    if (fp.mdp.value !== fp.mdp2.value) { err.textContent = "Les deux mots de passe ne correspondent pas."; return; }
    const { error } = await supabase.auth.updateUser({ password: fp.mdp.value });
    if (error) { err.textContent = error.message; return; }
    fp.reset(); err.style.color = "#7CE3C1"; err.textContent = "Mot de passe changé.";
  };
  vue.querySelector("#deco-compte").onclick = () => document.getElementById("deconnexion").click();
}

/** Pastille de la cloche : alertes non lues des administrateurs. */
async function majClocheBO(n) {
  import("./etat-message.js").then(m => m.marquerDistribues(), () => null);   // messages des clients au Support : « distribués »
  if (n == null) n = (await alertesAdmin().catch(() => [])).filter(x => !x.lu).length;
  const b = document.getElementById("bo-cloche-nb");
  if (b) { b.textContent = n > 99 ? "99+" : String(n); b.hidden = !n; }
}

document.getElementById("deconnexion").addEventListener("click", async e => { e.preventDefault(); await deconnecter(); location.reload(); });
demarrer();

// Décor animé retiré le 2 décembre 2026 : le back-office a sa photo de fond (accueil et connexion).
