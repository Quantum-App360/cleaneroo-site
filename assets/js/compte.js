// Comptes : « Mon compte » (client, Cleaneur, administration) et « Mes prestations » (biens, prestations à venir et passées).
// Les comptes s'ouvrent avant l'ouverture des réservations (interrupteur en base, 24/11/2026).
// Mêmes écrans que l'application (EcranCompte.kt).
import { bandeauEspace } from "./photos-rubriques.js";
import { guideDossier, brancherGuide } from "./dossier-guide.js";
import { blocParrainage, brancherParrainage, champCodeParrain, oublierCodeParrain, monParrainage } from "./parrainage.js";
import { surveiller } from "./sons.js";
import { chercherAdresse, chargerLeaflet } from "./cartes.js";
import { curseurZoneHtml, brancherCurseurZone } from "./zone-km.js";
import { brancherFormulesCleaneur } from "./formules-cleaneur.js";
import { boutonPartagerCleaneur } from "./devenir-cleaneur.js";
import { afficherFactures } from "./factures.js";
import { blocActivite } from "./activite.js";
import { blocContrat } from "./dossier.js";
import { blocAbonnementPro, brancherAbonnementPro, texteOffreConciergerieCourt } from "./abonnement-pro.js";
import { blocEquipe } from "./equipe.js";
import { installerSousOnglets } from "./sous-onglets.js";
import { blocCarnet, loueSonLogement, effacerJustificatifs } from "./carnet.js";
import { verrouillerPrestations } from "./prestations-cleaneur.js";
import { verifierSiret, MESSAGES_SIRET, SIRET_REFUSE, ficheEntreprise } from "./siret-officiel.js";
import { blocInvitationsPro, brancherInvitationsPro, blocCodeInvitation, brancherCodeInvitation } from "./invitations.js";
import { RUBRIQUES, rubrique, TYPES_LOGEMENT, CATEGORIES_BIEN, categorieBien, typesDeCategorie, SECTEURS_ENTREPRISE } from "./catalogue.js";
import { CUISINES, USAGES_LOGEMENT, FREQUENCES_BIEN, SOURCES_CALENDRIER, rubriquesDuBien, manquesBien, bienConfigure, calendriersValables, lienCalendrierOk } from "./config-bien.js";
import { euros, dateLongue, heure, REGLES, sirenSiretValide, reservationsFermees, offreConciergerieOuverte , creditImpotPossible } from "./regles.js";
import { icone } from "./icones.js";
import { VITRINES, vitrineEspace } from "./vitrine-espaces.js";
import { vitrinePro, brancherVitrinePro, typeVitrinePro } from "./vitrine-pro.js";
import { vitrineHotellerie, brancherVitrineHotellerie, typeVitrine, hubHotellerie, brancherHubHotellerie } from "./hotellerie.js";
import { blocMesEspaces } from "./mes-espaces.js";
import { blocVitrine, brancherVitrine } from "./vitrine.js";
import { brancherBadges } from "./badge.js";
import { editeurTemoins, brancherTemoins } from "./temoins.js";
import { assurerPremierBien, carteAdresseManquante, brancherAdresseManquante } from "./demarrage.js";
import { traduire, tr, langue } from "./langue.js";
import {
  supabase, session, creerCompte, connecter, deconnecter, mdpOublie, nouveauMdp, monProfil, majProfil, ajouterStatut, ecouterDemandes,
  renvoyerConfirmation, confirmerCode, garderInscription, inscriptionEnAttente, oublierInscription,
  DOCUMENTS_CLEANEUR, documentsCleaneur, AIDE_REGULARITE, mesDocuments, deposerDocument, assemblerRectoVerso, analyserDocument, retirerDocument, lienDocument, soumettreDossier,
  demandesDuCompte, mesDemandes, synchroniserBiens, enregistrerBien, supprimerBien,
} from "./donnees.js";
import { oublierMesInformations, reserverPourLogement, nomLogement, iconeBien } from "./reserver.js";
import { tableauDemandes, brancherTableauDemandes } from "./demandes-bureau.js";
import { rendreEntete, memoriserProfil, accueilDuCompte, profilMemorise } from "./entete.js";
import { modeCleaneur, fixerMode } from "./mode.js";
import { ONGLETS, ongletParDefaut, espaceDu, statutsDu, NOMS_ESPACES, barreOnglets, ongletParticulier, ongletPro, ongletEntreprise, ongletHotellerie, brancherRotation, brancherSociete, brancherPro, ongletCleaneur, brancherDossierEnAvant, brancherMissions, demanderGeoloc } from "./espaces.js";
import { brancherEspaceSociete, brancherActiverSociete, brancherSalarie, utiliserCodeEquipeGarde } from "./societe.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const OUVERTURE = "Les interventions commencent dès l'ouverture des réservations.";
const STATUTS = { VERIFICATION: "En cours de vérification", PUBLIEE: "En ligne · candidatures", CONFIRMEE: "Confirmée", EN_ROUTE: "Cleaneur en route",
  SUR_PLACE: "Cleaneur sur place", EN_COURS: "En cours", A_VALIDER: "À valider", TERMINEE: "Terminée", ANNULEE: "Annulée" };
const DOSSIER = {
  BROUILLON: ["À compléter", "Complétez votre profil et ajoutez vos documents, puis envoyez votre dossier."],
  A_VERIFIER: ["En vérification", "Votre dossier est en cours de vérification par l'équipe Cleaneroo. Vous recevrez un e-mail."],
  VALIDE: ["Validé", "Votre dossier est validé. Vous pourrez accepter des missions dès l'ouverture des réservations."],
  REFUSE: ["À corriger", "Votre dossier doit être corrigé :"],
};
const ROLES = { client: "Client", cleaneur: "Cleaneur", admin: "Administrateur" };
/** Statuts cochés à l'inscription : [étiquette, titre, icône, description]. */
const NOMS_STATUTS = {
  // Un particulier qui a plusieurs logements reste Particulier : il les enregistre tous dans « Mes biens » (13 novembre 2026).
  particulier: ["Particulier", "Particulier", "logement", "Je cherche un ménage pour mon logement, ou pour plusieurs."],
  entreprise: ["Professionnel", "Professionnel", "bureaux", "Je réserve le ménage de mes bureaux, commerces ou locaux (SIRET ou SIREN demandé)."],
  hotellerie: ["Hôtel ou camping", "Hôtel ou camping", "location", "Je gère un hôtel, un camping ou une résidence de tourisme (SIRET ou SIREN demandé)."],
  pro: ["Conciergerie", "Conciergerie ou SCI", "location", "Je gère des locations saisonnières pour des propriétaires ou au nom d'une société (SIRET ou SIREN demandé)."],
  cleaneur: ["Cleaneur", "Cleaneur", "cleaneurs", "Je propose mes services en auto-entrepreneur."],
};
/** Liste du secteur d'activité (comptes Entreprise) : seules les prestations utiles à ce métier sont proposées. */
const champSecteur = (valeur = "") => `<label class="champ">Secteur d'activité<select name="secteur"><option value="">Choisissez…</option>${SECTEURS_ENTREPRISE.map(x => `<option value="${x.id}" ${x.id === valeur ? "selected" : ""}>${x.nom}</option>`).join("")}</select>
  <small class="petit">Nous ne vous proposerons que les prestations utiles à votre activité.</small></label>`;
const titre = (t, sous = "") => `<h1>${t}</h1><div class="trait-corail"></div>${sous ? `<p class="muet">${sous}</p>` : ""}`;

/* Arrivée après la connexion (26/11/2026, retour de Michael) : le client arrive sur son tableau de bord, ou revient à la page
   qu'il avait ouverte avant de se connecter (réservation en cours, messages…), et non sur la page d'accueil du site. */
const CLE_ARRIVEE = "cleaneroo-apres-connexion", CLE_RETOUR = "cleaneroo-retour-connexion";
const PAGES_DE_RETOUR = /^#\/(reserver|estimer|messages|notifications|favoris|mes-demandes|mes-biens|suivi|tableau)(\/|$)/;
export function noterRetourConnexion(hash) { try { if (PAGES_DE_RETOUR.test(hash)) sessionStorage.setItem(CLE_RETOUR, hash); else sessionStorage.removeItem(CLE_RETOUR); } catch { /* rien */ } }
function marquerArrivee() { try { sessionStorage.setItem(CLE_ARRIVEE, "1"); } catch { /* rien */ } }
/** Page où envoyer le compte qui vient de se connecter (null : rester sur « Mon compte »). Lue une seule fois. */
function pageArrivee(p) {
  let arrivee = false, retour = "";
  try { arrivee = !!sessionStorage.getItem(CLE_ARRIVEE); retour = sessionStorage.getItem(CLE_RETOUR) || ""; sessionStorage.removeItem(CLE_ARRIVEE); sessionStorage.removeItem(CLE_RETOUR); } catch { /* rien */ }
  if (!arrivee) return null;
  memoriserProfil(p);
  const chez = retour || accueilDuCompte(p);
  return chez && !chez.startsWith("#/compte") && chez !== "#/" ? chez : null;
}

/** Après le lien de confirmation ou de nouveau mot de passe reçu par e-mail (?vers=compte / ?vers=mdp). */
export async function retourEmail() {
  const vers = new URLSearchParams(location.search).get("vers");
  if (!vers) return;
  await session(); // lit la connexion contenue dans le lien
  if (vers === "compte" || vers === "emploi-cesu") marquerArrivee();
  history.replaceState(null, "", `${location.pathname}#/${vers === "emploi-cesu" ? "emploi-cesu" : "compte"}${vers === "mdp" ? "/mdp" : ""}`);
}

/** En-tête selon le compte : liens de son espace et bouton de compte (prénom, type d'espace), ou liens du visiteur. */
export async function majLienCompte() {
  const p = await monProfil().catch(() => undefined);
  if (p === undefined) return;   // hors ligne : on garde l'en-tête affiché
  memoriserProfil(p);
  rendreEntete(p);
  // Son à l'arrivée d'une nouvelle mission (Cleaneur) ou à la prise en charge d'une prestation (client).
  const cle = p ? `${p.id}:${p.role}:${(p.statuts || []).join(",")}` : "";
  if (cle !== surveille) {
    surveille = cle;
    surveiller(p, () => { if (/^#\/(compte|mes-prestations)/.test(location.hash)) dispatchEvent(new HashChangeEvent("hashchange")); });
  }
}
let surveille = null;

/* ------------------------------------------------------------------ Mon compte */

export async function pageCompte(vue, param) {
  param = param ?? location.hash.split("/")[2];
  const ici = location.hash;
  const s = await session();
  if (location.hash !== ici) return;
  if (param === "mdp" && s) return ecranNouveauMdp(vue);
  if (!s) {
    // Un espace = un parcours (23/11/2026, retour de Vincent) : l'adresse décide de la page (indépendant ou société pour un Cleaneur).
    // Nouvelle page d'inscription des Cleaners (01/12/2026) : les anciens liens y mènent.
    if (param === "cleaneur") { location.replace(`#/devenir-cleaneur/inscription/${location.hash.split("/")[3] === "societe" ? "societe" : "independant"}`); return; }
    return ecranConnexion(vue, ["creer", "particulier", "entreprise", "cleaneur", "pro", "hotellerie", "salarie"].includes(param) ? "creer" : "connexion", "", false,
      VITRINES[param] || param === "salarie" ? param : "client");
  }
  let [p, biens, demandes, parrain] = await Promise.all([monProfil().catch(() => null), synchroniserBiens().catch(() => []), demandesDuCompte().catch(() => []), monParrainage().catch(() => null)]);
  if (location.hash !== ici) return;
  // Inscription commencée avec une adresse déjà inscrite, ou e-mail tout juste confirmé : l'espace demandé est ajouté maintenant.
  const ajoute = await appliquerInscriptionEnAttente(p).catch(() => null);
  if (ajoute) { majLienCompte(); location.hash = `#/compte/${ajoute}`; return; }
  if (p?.role === "admin") { memoriserProfil(p); location.replace("gestion.html"); return; }   // compte administrateur : back-office seulement
  if (!p) { vue.innerHTML = `<section class="bloc"><div class="etroit">${titre("Mon espace")}<p class="erreur">${tr("Le service est momentanément indisponible. Réessayez dans quelques minutes.")}</p></div></section>`; traduire(vue); return; }
  memoriserCoordonnees(p);
  { const invitation = utiliserCodeEquipeGarde(); if (invitation) { location.hash = invitation; return; } }   // confirmer d'un clic, jamais tout seul (28/12/2026)
  const arrivee = pageArrivee(p);
  if (arrivee) { location.replace(arrivee); return; }
  // Un espace par statut coché (particulier, pro, cleaneur ; cumulables) ; l'administrateur a les trois.
  const admin = p.role === "admin";
  const statuts = admin ? ["particulier", "entreprise", "pro", "hotellerie", "cleaneur"] : statutsDu(p);
  const cleaneur = statuts.includes("cleaneur");
  const voulu = ONGLETS.some(o => o[0] === param) ? param : null;
  const onglet = voulu && statuts.includes(voulu) ? voulu : admin ? ongletParDefaut(p, biens) : espaceDu(p);
  // L'espace ouvert est mémorisé (menu du haut, ouverture suivante)
  if (admin || !voulu || statuts.includes(voulu)) biens = await assurerPremierBien(p, biens, onglet);   // démarrage : l'adresse de l'inscription devient le premier bien
  if (location.hash !== ici) return;
  if (!admin && onglet !== p.espace) { p.espace = onglet; majProfil({ espace: onglet }).then(() => majLienCompte()).catch(() => null); }
  const docs = cleaneur && onglet === "cleaneur" ? await mesDocuments().catch(() => []) : [];
  // Offre « Conciergerie fondatrice » : Cleaneurs comptés pour le mois bonus et fin de période (tant que la fonction n'est pas en base : rien).
  if (onglet === "pro") { const o = await supabase.rpc("mon_offre_conciergerie").then(r => r.data, () => null);
    if (o) Object.assign(p, { offre_cleaneurs_bonus: o.cleaneurs_bonus || 0, offre_conciergerie_debut: o.debut, offre_conciergerie_fin: o.fin, offre_conciergerie_choix: o.choix || "" }); }
  if (location.hash !== ici) return;
  const demande = !admin && voulu && !statuts.includes(voulu) ? voulu : null;
  const contenu = demande ? vitrineEspace(demande) + `<button type="button" class="bouton plein" data-ajouter-statut="${demande}" style="margin-top:14px">Ajouter cet espace à mon compte</button>`
    : onglet === "hotellerie" ? hubHotellerie(p) + ongletHotellerie(p, biens.filter(l => categorieBien(l) === "logement"), demandes) + blocVitrine(p) + `<details class="carte" style="margin-top:14px"><summary>Mes informations</summary>${formulaireProfil(p, false)}</details>`
    : onglet === "entreprise" ? ongletEntreprise(p, biens, demandes) + blocVitrine(p) + `<details class="carte" style="margin-top:14px"><summary>Mes informations</summary>${formulaireProfil(p, false)}</details>`
    : onglet === "pro" ? ongletPro(p, biens.filter(l => categorieBien(l) === "logement"), false, demandes) + `<div id="carnet-logement"></div><h2 class="titre-section">${icone("paiement", { tuile: true })}${tr("Mon abonnement")}</h2>${blocAbonnementPro(p, biens)}` + blocInvitationsPro() + blocVitrine(p)
      + `<details class="carte" style="margin-top:14px"><summary>Mes informations</summary>${formulaireProfil(p, false)}</details>`
    : onglet === "cleaneur" ? ongletCleaneur(p, docs, { dossier: cleaneur ? blocDossier(p, docs) : "", profil: cleaneur ? formulaireProfil(p, true) : "" }) + (cleaneur ? blocCodeInvitation() : "")
      + (cleaneur && (p.societe_equipe || (p.societe && p.siret_societe)) ? blocVitrine(p) : "")
    : ongletParticulier(p, biens, demandes) + formulaireProfil(p, false) + (loueSonLogement(biens, demandes) ? `<div id="carnet-logement"></div>` : "");
  const etiquette = admin ? ROLES.admin : statuts.map(x => NOMS_STATUTS[x][0]).join(" · ");
  const manquants = admin ? [] : ["particulier", "entreprise", "pro", "hotellerie", "cleaneur"].filter(x => !statuts.includes(x));
  vue.innerHTML = `<section class="bloc"><div class="etroit large-compte">
    ${bandeauEspace(onglet === "cleaneur" && (p.societe_equipe || (p.societe && p.siret_societe)) ? "societe" : onglet, `<span class="surtitre">${onglet === "cleaneur" && p.societe_equipe ? tr("Entreprise de nettoyage") : NOMS_ESPACES[onglet]}</span>
    ${titre(`Bonjour ${esc(p.prenom || "")}`.trim())}
    <p><span class="tampon">${onglet === "cleaneur" && p.societe_equipe ? esc(p.societe || tr("Entreprise de nettoyage")) : etiquette}</span> <span class="petit">${esc(p.email)}</span></p>${onglet === "cleaneur" && cleaneur && !p.employeur_id && !admin ? `<p class="badges-moi" data-badges-moi hidden></p>` : ""}`)}
    ${demande ? "" : carteAdresseManquante(p, onglet)}
    ${admin ? `<div class="carte teintee" style="margin-bottom:14px"><b>Espace administrateur</b>
      <p class="petit" style="margin:4px 0 10px">Demandes, inscriptions et dossiers des Cleaneurs (documents, validation).</p>
      <a class="bouton secondaire" href="gestion.html">Ouvrir le tableau de bord</a></div>` : ""}
    ${statuts.length > 1 ? barreOnglets(onglet, statuts) : ""}
    <div class="contenu-onglet">${onglet === "cleaneur" && cleaneur ? `<div id="jauge-secteur"></div><div id="mon-activite"></div><div data-factures="cleaneur"></div>` : ""}${contenu}${onglet !== "cleaneur" ? `<div id="equipe"></div>` : ""}${onglet === "particulier" ? `<div id="jauge-secteur"></div>` : ""}${["pro", "hotellerie"].includes(onglet) ? `<div id="renfort-saison"></div>` : ""}${onglet !== "cleaneur" ? `<div data-factures="${onglet === "particulier" ? "personnel" : onglet === "entreprise" ? "pro" : onglet}"></div>` : ""}${blocParrainage(parrain, onglet)}</div>
    ${!admin ? blocMesEspaces(p, statuts, { discret: onglet === "cleaneur" }) : ""}
    ${manquants.length && demande ? `<details class="carte ajout-espace" id="ajout-espace" style="margin-top:16px"><summary>Ajouter un espace</summary>
      <p class="petit" style="margin:8px 0 10px">Chaque espace reste séparé : vous passez de l'un à l'autre avec les onglets en haut de votre compte.</p>
      ${manquants.map(x => `<button type="button" class="carte ligne-compte" data-ajouter-statut="${x}">${icone(NOMS_STATUTS[x][2], { tuile: true })}
        <div class="corps"><b>${NOMS_STATUTS[x][1]}</b><p class="petit" style="margin:2px 0 0">${NOMS_STATUTS[x][3]}</p></div><span class="aller" aria-hidden="true">›</span></button>`).join("")}
      ${manquants.some(x => x === "pro" || x === "entreprise" || x === "hotellerie") ? `<form id="form-ajout-pro" class="masque" novalidate style="margin-top:10px">
        <label class="champ">Raison sociale<input name="societe" maxlength="120" autocomplete="organization" value="${esc(p.societe || "")}"></label>
        <label class="champ">SIRET (14 chiffres) ou SIREN (9 chiffres)<input name="siret" inputmode="numeric" maxlength="17" value="${esc(p.siret_societe || "")}"></label>
        <div id="secteur-ajout" class="masque">${champSecteur(p.secteur || "")}</div>
        <p class="erreur" id="erreur-ajout-pro"></p><button class="bouton plein" type="submit">Ajouter l'espace Pro</button></form>` : ""}</details>` : ""}
    <p style="margin-top:18px"><button type="button" class="lien-bouton" id="deconnexion-compte">Se déconnecter</button></p>
    <details class="supprimer-compte"><summary>Supprimer mon compte</summary>
      <p class="petit"><b>Ce qui sera supprimé :</b> votre profil, vos logements, vos photos, vos documents et vos préférences, tout de suite et définitivement.
        Vos réservations à venir sont annulées ; si vous êtes Cleaneur, vos missions acceptées sont remises en ligne pour un autre Cleaneur.</p>
      <p class="petit">Conservées seulement le temps exigé par la loi : les factures (10 ans), sans lien avec votre compte.</p>
      <label class="champ">Pour confirmer, tapez SUPPRIMER<input id="confirmer-suppression" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
      <p class="erreur" id="erreur-suppression"></p>
      <button type="button" class="bouton danger" id="supprimer-compte" disabled>Supprimer définitivement mon compte</button></details>
  </div></section>`;
  traduire(vue);
  if (voulu && !statuts.includes(voulu)) { const aj = vue.querySelector("#ajout-espace"); if (aj) { aj.open = true; aj.scrollIntoView({ block: "center" }); } }
  if (vue.querySelector("#form-profil")) brancherProfil(vue, p, onglet === "cleaneur" && cleaneur);
  brancherAdresseManquante(vue, p, onglet, () => pageCompte(vue, onglet));
  // Prestations du Cleaneur : bloquées sans formation obligatoire ou hors RC Pro, quiz de compétence en cochant.
  if (onglet === "cleaneur" && cleaneur) verrouillerPrestations(vue.querySelector("#form-profil"), p);
  brancherParrainage(vue, parrain, () => pageCompte(vue, onglet));
  afficherFactures(vue.querySelector("[data-factures]"));
  // Jauge d'ouverture du secteur (26/12/2026) : Cleaner et particulier, tant que les réservations ne sont pas ouvertes partout.
  if (vue.querySelector("#jauge-secteur") && p?.code_postal) import("./jauge-secteur.js").then(m => m.blocJauge(vue.querySelector("#jauge-secteur"), p.code_postal, { cleaner: onglet === "cleaneur" })).catch(() => null);
  if (vue.querySelector("#renfort-saison")) import("./renfort-saison.js").then(m => m.blocRenfortSaison(vue.querySelector("#renfort-saison"), p)).catch(() => null);
  // Option « Carnet du logement » (02/01/2027)
  if (vue.querySelector("#carnet-logement")) blocCarnet(vue.querySelector("#carnet-logement"), { biens: biens.filter(l => categorieBien(l) === "logement"), demandes, nomBien: nomDuBien, societe: p.societe || "" }).catch(() => null);
  blocEquipe(vue.querySelector("#equipe"), onglet === "pro", biens);   // Équipe et propriétaires   // onglet « Factures » de l'espace
  document.body.classList.remove("salarie");
  // Arrivée depuis « Inscrire ma société de nettoyage » (orientation.js) : rubrique « Mon compte », bloc « Ma société » ouvert.
  if (onglet === "cleaneur" && cleaneur) { let aller = null; try { aller = sessionStorage.getItem("cleaneroo-aller"); } catch { /* rien */ }
    const bloc = vue.querySelector("#activer-societe");
    if (aller === "activer-societe" && bloc) { try { sessionStorage.removeItem("cleaneroo-aller"); } catch { /* rien */ }
      document.querySelector('[data-sous-onglet="compte"]:not([data-alias])')?.click(); bloc.open = true; setTimeout(() => bloc.scrollIntoView({ behavior: "smooth", block: "start" }), 150); } }
  if (onglet === "cleaneur" && cleaneur) { brancherEspaceSociete(vue, p); brancherActiverSociete(vue, () => pageCompte(vue, "cleaneur")); brancherSalarie(vue, p, () => pageCompte(vue, "cleaneur")); }
  if (onglet === "cleaneur" && cleaneur) { brancherDossier(vue, p); brancherDossierEnAvant(vue); brancherMissions(vue, p); brancherFormulesCleaneur(vue, p, () => pageCompte(vue, "cleaneur")); brancherCodeInvitation(vue); blocActivite(vue.querySelector("#mon-activite"), p); import("./niveaux.js").then(m => m.badgesDuCleaneur(vue.querySelector("[data-badges-moi]"), p)).catch(() => null); }
  if (onglet === "entreprise") brancherSociete(vue, majProfil, () => pageCompte(vue, "entreprise"));
  brancherVitrine(vue, p, () => pageCompte(vue, onglet));   // vitrine des professionnels (23/11/2026)
  if (!admin && onglet !== "cleaneur") import("./orientation.js").then(m => m.blocOrientation(vue.querySelector(".contenu-onglet"), p)).catch(() => null);   // bon espace (25/12/2026)
  if (vue.querySelector("[data-espace-cesu]")) import("./emploi-cesu.js").then(m => m.brancherEspaceCesu(vue)).catch(() => {});   // Emploi CESU (01/12/2026), aperçu
  if (onglet === "hotellerie") { brancherPro(vue, p, biens.filter(l => categorieBien(l) === "logement"), demandes, { majProfil, recharger: () => pageCompte(vue, "hotellerie") }); brancherRotation(vue); brancherHubHotellerie(vue, p); }
  if (onglet === "pro") { brancherPro(vue, p, biens.filter(l => categorieBien(l) === "logement"), demandes, { majProfil, recharger: () => pageCompte(vue) }); brancherInvitationsPro(vue); brancherAbonnementPro(vue, () => { majLienCompte(); pageCompte(vue, "pro"); }); }
  // Onglets à l'intérieur des espaces Cleaneur et Pro (la page ne défile plus sur des dizaines d'écrans).
  if ((onglet === "cleaneur" && cleaneur) || ["pro", "hotellerie", "entreprise", "particulier"].includes(onglet)) installerSousOnglets(vue, onglet);
  if (onglet === "cleaneur" && cleaneur) import("./micro-entreprise.js").then(m => m.focusSiret()).catch(() => null);
  // Ajouter un espace : Particulier ou Cleaneur tout de suite ; Pro avec la société (raison sociale + SIRET/SIREN).
  const ajouter = async (statut, bouton) => {
    if (bouton) bouton.disabled = true;
    if (statut === "cleaneur") demanderGeoloc();   // autorisation demandée dès l'inscription comme Cleaneur
    const r = await ajouterStatut(statut).catch(() => "erreur");
    if (r !== "ok") { if (bouton) bouton.disabled = false; return r; }
    majLienCompte();
    location.hash = `#/compte/${statut}`;
    return r;
  };
  vue.querySelectorAll("[data-ajouter-statut]").forEach(b => b.onclick = () => {
    const x = b.dataset.ajouterStatut;
    // Entreprise ou Conciergerie : la société est demandée, sauf si elle est déjà renseignée.
    if ((x === "pro" || x === "entreprise" || x === "hotellerie") && !(p.societe && sirenSiretValide(p.siret_societe || ""))) {
      const fa = vue.querySelector("#form-ajout-pro"); fa.dataset.statut = x; fa.classList.remove("masque");
      vue.querySelector("#secteur-ajout")?.classList.toggle("masque", x !== "entreprise");
      fa.querySelector("[type=submit]").textContent = tr(x === "entreprise" ? "Ajouter l'espace Entreprise" : x === "hotellerie" ? "Ajouter l'espace Hôtels et campings" : "Ajouter l'espace Conciergerie");
      const d = vue.querySelector("#ajout-espace"); if (d) d.open = true;
      fa.scrollIntoView({ behavior: "smooth", block: "center" }); fa.querySelector("[name=societe]").focus(); return; }
    const noms = { cleaneur: "Cleaneur", particulier: "Particulier", entreprise: "Entreprise", pro: "Conciergerie", hotellerie: "Hôtels et campings" };
    if (!confirm(`${tr("Ajouter l'espace")} ${tr(noms[x])} ${tr("à votre compte ? Vos autres espaces sont conservés.")}`)) return;
    ajouter(x, b);
  });
  const fp = vue.querySelector("#form-ajout-pro");
  if (fp) fp.onsubmit = async e => {
    e.preventDefault();
    const err = vue.querySelector("#erreur-ajout-pro"), siret = fp.siret.value.replace(/\D/g, "");
    if (!fp.societe.value.trim() || !sirenSiretValide(siret)) { err.textContent = tr("Indiquez la raison sociale et un SIRET (14 chiffres) ou un SIREN (9 chiffres) valable."); return; }
    if (fp.dataset.statut === "entreprise" && !fp.secteur?.value) { err.textContent = tr("Choisissez votre secteur d'activité."); return; }
    try { await majProfil({ societe: fp.societe.value.trim(), siret_societe: siret, ...(fp.dataset.statut === "entreprise" ? { secteur: fp.secteur.value } : {}) }); } catch { err.textContent = tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."); return; }
    const r = await ajouter(fp.dataset.statut || "pro", fp.querySelector("[type=submit]"));
    if (r !== "ok") err.textContent = tr("Le service est momentanément indisponible. Réessayez dans quelques minutes.");
  };
  // Espace demandé mais pas encore coché (ex. « Devenir Cleaneur ») : on propose de l'ajouter.
  if (voulu && !statuts.includes(voulu)) {
    const d = vue.querySelector("#ajout-espace");
    if (d) d.open = true;
  }
  vue.querySelector("#devenir-cleaneur")?.addEventListener("click", e => ajouter("cleaneur", e.target));
  vue.querySelector("#deconnexion-compte").onclick = async () => { await deconnecter(); majLienCompte(); location.hash = "#/compte"; pageCompte(vue); };
  // Suppression du compte (confirmation « SUPPRIMER », comme l'appli de Vincent et l'appli Android).
  const champSuppr = vue.querySelector("#confirmer-suppression"), boutonSuppr = vue.querySelector("#supprimer-compte");
  if (champSuppr) {
    champSuppr.oninput = () => { boutonSuppr.disabled = champSuppr.value.trim() !== "SUPPRIMER"; };
    boutonSuppr.onclick = async () => {
      boutonSuppr.disabled = true;
      await effacerJustificatifs().catch(() => null);   // pièces du Carnet
      const { data } = await supabase.rpc("supprimer_mon_compte", { p_confirmation: champSuppr.value.trim() });
      if (data !== "ok") { boutonSuppr.disabled = false; vue.querySelector("#erreur-suppression").textContent = tr(data === "admin" ? "Un compte d'administration ne peut pas être supprimé ici." : "Le service est momentanément indisponible. Réessayez dans quelques minutes."); return; }
      await deconnecter().catch(() => null); majLienCompte(); location.hash = "#/"; alert(tr("Votre compte a été supprimé."));
    };
  }
}

/** Coordonnées du compte reprises par le parcours de réservation (si l'appareil ne les connaît pas encore). */
function memoriserCoordonnees(p) {
  try {
    const actuel = JSON.parse(localStorage.getItem("cleaneroo-profil") || "null");
    if (!actuel?.email) localStorage.setItem("cleaneroo-profil", JSON.stringify({ prenom: p.prenom, nom: p.nom, email: p.email, telephone: p.telephone }));
  } catch { /* navigation privée */ }
}

/** Inscription en mode Cleaneur (22 novembre 2026, retour de Vincent) : « Cleaneur indépendant » et « Société de nettoyage »
 *  ont chacun leur formulaire, sans les statuts client. Inscription, puis « Mon dossier » pour envoyer les documents. */
const QUALITES = ["Gérant(e)", "Président(e)", "Directeur(rice) général(e)", "Responsable d'exploitation", "Associé(e)", "Autre"];
let typeCleaneur = null;
function typeCleaneurVoulu() { return typeCleaneur === "societe" ? "societe" : "independant"; }
function blocInscriptionCleaneur(type) {
  const soc = type === "societe";
  return `<div class="segments" style="margin:0 0 12px"><a href="#/compte/cleaneur/independant" class="${soc ? "" : "choisi"}">${tr("Cleaneur indépendant")}</a>
      <a href="#/compte/cleaneur/societe" class="${soc ? "choisi" : ""}">${tr("Société de nettoyage")}</a></div>
    <p class="petit" style="margin:0 0 10px">${tr(soc ? "Inscription de votre société : vous enverrez ensuite ses documents (Kbis ou SIRET, RC Pro, attestation URSSAF) depuis « Mon dossier »."
      : "Inscription en auto-entrepreneur : vous enverrez ensuite vos documents (pièce d'identité, SIRET, RC Pro, attestation URSSAF) depuis « Mon dossier ».")}</p>
    ${soc ? "" : `<p class="petit note-micro">${icone("document")} ${tr("Pas encore de SIRET ? Créez votre compte maintenant et suivez notre guide.")} <a href="#/creer-micro-entreprise">${tr("Créer ma micro-entreprise")} ›</a></p>`}
    ${soc ? `<div class="grille-2"><label class="champ">${tr("Raison sociale")}<input name="societe" maxlength="120" autocomplete="organization"></label>
      <label class="champ">${tr("SIRET ou SIREN")}<input name="siretSociete" inputmode="numeric" maxlength="17"></label></div><p class="petit" data-fiche-siret></p>
      <p class="petit note-micro">${tr("Pas encore de SIRET ?")} <a href="#/creer-micro-entreprise">${tr("Voir le guide pour créer votre micro-entreprise")} ›</a></p>` : ""}
    <fieldset class="civilite"><legend>${tr("Civilité")}</legend>
      <label class="case"><input type="radio" name="civilite" value="madame"> <span>${tr("Madame")}</span></label>
      <label class="case"><input type="radio" name="civilite" value="monsieur"> <span>${tr("Monsieur")}</span></label></fieldset>
    <div class="grille-2"><label class="champ">${tr("Prénom")}<input name="prenom" required maxlength="80" autocomplete="given-name"></label>
      <label class="champ">${tr("Nom")}<input name="nom" required maxlength="80" autocomplete="family-name"></label></div>
    ${soc ? `<label class="champ">${tr("Votre qualité dans la société")}<select name="qualite"><option value="">${tr("Choisissez…")}</option>${QUALITES.map(q => `<option value="${q}">${tr(q)}</option>`).join("")}</select></label>` : ""}
    <label class="champ">${tr("Téléphone")}<input type="tel" name="telephone" required maxlength="20" autocomplete="tel"></label>
    <div class="grille-2"><label class="champ">${tr("Code postal")}<input name="code_postal" required inputmode="numeric" maxlength="5" autocomplete="postal-code"></label>
      <label class="champ">${tr("Ville où vous intervenez")}<input name="ville" required maxlength="100" autocomplete="address-level2"></label></div>
    ${soc ? `<label class="case"><input type="checkbox" name="engagement"> <span>${tr("En tant qu'employeur, je forme mes salariés (hygiène, sécurité, gestes et produits, équipements de protection) et je réponds de leur formation. Une prestation réglementée n'est confiée qu'à un salarié qui a l'attestation exigée par la loi.")}</span></label>` : ""}`;
}

/** Photo de chaque profil sur « Mon espace » (06/12/2026) : les photos des pages d'inscription. */
const PHOTO_CHOIX = { "#/compte/particulier": "/assets/img/espaces/client-particulier-640.webp", "#/compte/entreprise": "/assets/img/espaces/client-entreprise-bureaux-640.webp",
  "#/compte/hotellerie": "/assets/img/espaces/hotel-chambre-claire.webp", "#/compte/pro": "/assets/img/espaces/conciergerie-salon-clair.webp",
  "#/compte/cleaneur/independant": "/assets/img/espaces/cleaner-independant-640.webp", "#/devenir-cleaneur/inscription/independant": "/assets/img/espaces/cleaner-independant-640.webp",
  "#/devenir-cleaneur/inscription/societe": "/assets/img/espaces/cleaner-societe-640.webp",
  "#/sans-siret": "/assets/img/espaces/cleaner-cesu-640.webp" };   // 27/12/2026 : la carte « Salarié(e) sans SIRET » n'avait pas de photo (icône coupée)
/** Mode Cleaner (02/12/2026, Vincent) : « Créer un compte » ne propose que les façons de travailler comme Cleaner. */
const CHOIX_CLEANER = [["#/devenir-cleaneur/inscription/independant", "Cleaner indépendant", "cleaneurs", "Je travaille à mon compte, en auto-entrepreneur (SIRET)."],
  ["#/devenir-cleaneur/inscription/societe", "Société de nettoyage", "bureaux", "J'ai une entreprise avec des salariés."],
  ["#/sans-siret", "Salarié(e) sans SIRET", "valise", "Je n'ai pas de SIRET : je travaille comme salarié(e) CESU ou TESE."]];
/**
 * Page « Espace Particulier » avant connexion (refonte du 06/12/2026, maquette de Vincent) : deux zones côte à côte,
 * la présentation (accroche, cinq avantages, photo) et le formulaire, visible sans défiler sur ordinateur.
 * Les éléments du formulaire et ses branchements restent ceux de toujours : on ne fait que les placer.
 */
function miseEnPageParticulier(vue, creer) {
  const etroit = vue.querySelector(".bloc > .etroit"), vitrine = etroit?.querySelector(".vitrine-espace"), seg = etroit?.querySelector(".segments");
  if (!etroit || !vitrine || !seg) return;
  // « Créer un compte » d'abord, puis « Se connecter ».
  const bCreer = seg.querySelector('[data-mode="creer"]'); if (bCreer) seg.prepend(bCreer);
  seg.classList.add("onglets-inscription");
  const ouverture = vitrine.nextElementSibling?.tagName === "P" ? vitrine.nextElementSibling : null;
  const gauche = document.createElement("div"), droite = document.createElement("div");
  gauche.className = "ins-presentation"; droite.className = "ins-formulaire";
  gauche.append(vitrine); if (ouverture) gauche.append(ouverture);
  vitrine.querySelector(".vitrine-video")?.remove();   // la vidéo reste sur le tableau de bord : ici, l'inscription passe d'abord
  while (etroit.firstChild) droite.append(etroit.firstChild);
  droite.insertAdjacentHTML("afterbegin", `<p class="ins-formulaire-titre"><b>${tr(creer ? "Créez votre espace en 1 minute" : "Heureux de vous revoir")}</b>
    <span class="petit muet">${tr(creer ? "Gratuit et sans engagement. Les champs marqués * sont obligatoires." : "Connectez-vous pour retrouver vos logements et vos réservations.")}</span></p>`);
  etroit.classList.add("accueil-inscription");
  etroit.append(gauche, droite);
  droite.querySelectorAll("#form-compte input[required], #form-compte select[required]").forEach(c => {
    const l = c.closest("label"); if (l && !l.querySelector(".obligatoire")) l.insertAdjacentHTML("afterbegin", '<span class="obligatoire" aria-hidden="true">* </span>');
  });
}

/**
 * Page « Espace Entreprise » avant connexion (refonte du 06/12/2026, deuxième maquette de Vincent) : en-tête de page,
 * puis photo des bureaux et quatre avantages à gauche ; formulaire à droite. Sur téléphone : titre, formulaire, puis le reste.
 * Les champs, leurs noms et leurs branchements restent ceux de toujours : on les place, on les illustre, on ne les change pas.
 */
const AVANTAGES_PRO = [["bureaux", "Tous vos locaux", "Gérez plusieurs établissements depuis un seul compte."],
  ["calendrier", "Passages réguliers ou ponctuels", "Organisez les prestations selon vos besoins et vos disponibilités."],
  ["photo", "Comptes rendus photo", "Retrouvez les photos et informations des interventions réalisées."],
  ["paiement", "Facturation professionnelle", "Consultez et téléchargez vos factures au nom de votre entreprise."]];
const CHAMPS_PRO = { siretSociete: ["bureaux", "Ex. : 123 456 789 00012"], societe: ["commerce", "Ex. : Mon Entreprise"], prenom: ["equipe", "Ex. : Marie"],
  nom: ["equipe", "Ex. : Dupont"], email: ["message", "Ex. : contact@monentreprise.fr"], mdp: ["cadenas", "10 caractères minimum"], adresse_rue: ["position", ""] };
const FLECHE_PRO = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;
function miseEnPageEntreprise(vue, creer) {
  const etroit = vue.querySelector(".bloc > .etroit"), vitrine = etroit?.querySelector(".vitrine-espace"), seg = etroit?.querySelector(".segments");
  if (!etroit || !vitrine || !seg) return;
  const bCreer = seg.querySelector('[data-mode="creer"]'); if (bCreer) seg.prepend(bCreer);
  seg.classList.add("onglets-inscription", "onglets-pro");
  seg.querySelectorAll("[data-mode]").forEach(b => b.insertAdjacentHTML("afterbegin", icone(b.dataset.mode === "creer" ? "ajouter" : "equipe")));
  if (vitrine.nextElementSibling?.tagName === "P") vitrine.nextElementSibling.remove();
  vitrine.remove();
  const tete = document.createElement("div"), suite = document.createElement("div"), droite = document.createElement("div");
  tete.className = "ins-tete"; suite.className = "ins-suite"; droite.className = "ins-formulaire";
  tete.innerHTML = `<span class="surtitre">${tr("Espace client professionnel")}</span>
    <h1 class="titre-vitrine">${tr("Le nettoyage de vos locaux, organisé en quelques clics.")}</h1><span class="trait-titre" aria-hidden="true"></span>
    <p class="ins-chapo">${tr("Bureaux, commerces, cabinets ou entrepôts : planifiez, suivez et gérez vos prestations de nettoyage depuis un seul espace, simple et efficace.")}</p>`;
  suite.innerHTML = `<figure class="ins-photo"><img src="/assets/img/espaces/client-entreprise-bureaux.webp" alt="" width="1916" height="821" decoding="async"></figure>
    <div class="ins-avantages">${AVANTAGES_PRO.map(([ico, t, d]) => `<div class="carte vitrine-point">${icone(ico, { tuile: true })}<div><b>${tr(t)}</b><p class="petit">${tr(d)}</p></div></div>`).join("")}</div>
    ${reservationsFermees() ? `<p class="ins-lancement">${icone("calendrier")}<span>${tr("Les réservations ouvriront prochainement. Créez dès maintenant votre espace et configurez vos établissements.")}</span></p>` : ""}`;
  while (etroit.firstChild) droite.append(etroit.firstChild);
  droite.insertAdjacentHTML("afterbegin", `<p class="ins-formulaire-titre"><b>${tr(creer ? "Créez votre espace professionnel" : "Heureux de vous revoir")}</b>
    <span class="petit muet">${tr(creer ? "Inscrivez votre entreprise et gérez facilement le nettoyage de vos locaux." : "Connectez-vous pour retrouver vos établissements et vos prestations.")}</span></p>`);
  droite.prepend(seg);
  preparerFormulairePro(droite.querySelector("#form-compte"), creer, { representant: ["Prénom du représentant", "Nom du représentant"], bouton: "Créer mon espace professionnel" });
  etroit.classList.add("accueil-inscription", "inscription-pro");
  etroit.closest(".bloc")?.classList.add("bloc-pro");
  etroit.append(tete, droite, suite);
}

/** Formulaire des espaces professionnels (Entreprise, Hôtellerie) : mêmes champs et mêmes noms qu'avant ; on les ordonne comme sur
 *  les maquettes, on ajoute icônes, exemples et astérisques. cfg : libellés du représentant, texte du bouton, exemples propres à l'espace. */
function preparerFormulairePro(f, creer, cfg) {
  if (!f) return;
  const champ = n => f.querySelector(`[name="${n}"]`)?.closest("label");
  if (creer) {
    champ("siretSociete")?.parentElement.classList.remove("grille-2");   // SIRET puis raison sociale, l'un sous l'autre
    // Formulaire plus court (06/12/2026) : le code de parrainage s'ouvre sur demande, sauf s'il est déjà connu.
    const parrain = f.querySelector('[name="code_parrain"]');
    if (cfg.compact && parrain && !parrain.value) {
      const l = parrain.closest("label"); l.hidden = true;
      l.insertAdjacentHTML("beforebegin", `<button type="button" class="lien-bouton lien-parrain">${tr("J'ai un code de parrainage")}</button>`);
      const b = l.previousElementSibling; b.onclick = () => { l.hidden = false; b.remove(); parrain.focus(); };
    }
    for (const [n, t] of [["prenom", cfg.representant[0]], ["nom", cfg.representant[1]]]) {
      const l = champ(n), txt = l && [...l.childNodes].find(x => x.nodeType === 3 && x.textContent.trim());
      if (txt) txt.textContent = tr(t);
    }
    const apres = champ("prenom")?.parentElement, email = champ("email"), mdp = champ("mdp");
    if (apres && email && mdp) apres.after(email, mdp);   // identifiants juste après le représentant, comme sur la maquette
    const bouton = f.querySelector('button[type="submit"]');
    if (bouton) bouton.innerHTML = `${tr(cfg.bouton)} ${FLECHE_PRO}`;
  }
  for (const [n, [ico, ex]] of Object.entries({ ...CHAMPS_PRO, ...(cfg.exemples || {}) })) {
    const entree = f.querySelector(`[name="${n}"]`), l = entree?.closest("label");
    if (!l || l.classList.contains("avec-ico") || entree.tagName === "SELECT") continue;
    l.classList.add("avec-ico"); l.insertAdjacentHTML("beforeend", `<span class="ico-champ" aria-hidden="true">${icone(ico)}</span>`);
    if (ex && creer && !entree.placeholder) entree.placeholder = tr(ex);
  }
  f.querySelectorAll("input[required], select[required]").forEach(c => {
    const l = c.closest("label"); if (creer && l && !l.querySelector(".obligatoire")) l.insertAdjacentHTML("afterbegin", '<span class="obligatoire" aria-hidden="true">* </span>');
  });
}

/**
 * Page « Espace Hôtellerie » avant connexion (refonte du 06/12/2026, maquette de Vincent) : photo de chambre, présentation et aperçu
 * du planning (illustration, signalée comme telle), formulaire à droite, quatre avantages, bandeau de lancement. Dessous, le contenu
 * de toujours (choix Hôtel ou Camping, calculateur, prix, outils, questions) : rien n'est retiré.
 */
const AVANTAGES_HOTEL = [["lit", "Gestion des chambres", "Suivez l'état de vos chambres et organisez les rotations en toute simplicité."],
  ["calendrier", "Planning centralisé", "Visualisez et planifiez vos ménages sur un planning unique."],
  ["photo", "Suivi photo des interventions", "Consultez les photos et comptes rendus après chaque passage."],
  ["cleaneurs", "Équipes et coordination", "Coordonnez les intervenants et centralisez les informations de vos prestations."]];
const ETATS_PLANNING = { preparer: ["horloge", "À préparer"], cours: ["repeter", "En cours"], fini: ["valide", "Terminée"] };
const LIGNES_PLANNING = [["101", "Ménage de départ", "preparer"], ["102", "Ménage de séjour", "cours"], ["103", "Ménage de départ", "fini"], ["104", "Préparation arrivée", "preparer"]];
/** Pages vitrine à trois zones (Hôtellerie, Conciergerie) : photo, présentation et aperçu (illustration signalée), formulaire à droite,
 *  quatre avantages, bandeau. Le contenu détaillé de toujours (#ht-vitrine, #pro-vitrine) reste dessous, sans son ancien grand bandeau. */
function miseEnPageTroisZones(vue, creer, c) {
  const etroit = vue.querySelector(".bloc > .etroit"), vitrine = etroit?.querySelector(c.vitrine), seg = etroit?.querySelector(".segments");
  if (!etroit || !vitrine || !seg) return;
  const bCreer = seg.querySelector('[data-mode="creer"]'); if (bCreer) seg.prepend(bCreer);
  seg.classList.add("onglets-inscription", "onglets-pro");
  seg.querySelectorAll("[data-mode]").forEach(b => b.insertAdjacentHTML("afterbegin", icone(b.dataset.mode === "creer" ? "ajouter" : "equipe")));
  if (vitrine.nextElementSibling?.tagName === "P") vitrine.nextElementSibling.remove();
  const heros = vitrine.querySelector(".ht-heros"), onglets = heros?.querySelector(".ht-onglets");
  if (heros) heros.hidden = true;
  // Choix du type (Conciergerie/SCI, Hôtel/Camping) en haut de page (06/12/2026) : il pilote le contenu détaillé et le formulaire.
  // Les vrais onglets restent dans le contenu détaillé (leurs branchements n'ont pas changé) ; ceux du haut les actionnent.
  const choixHaut = onglets ? `<div class="choix-haut" role="tablist" aria-label="${tr(c.choix.replace(" :", ""))}">${[...onglets.querySelectorAll("button")]
    .map(b => `<button type="button" role="tab" data-choix="${b.dataset.proType || b.dataset.htType}" aria-selected="${b.getAttribute("aria-selected")}">${b.textContent}</button>`).join("")}</div>` : "";
  const z = (cls, html) => { const d = document.createElement("div"); d.className = cls; d.innerHTML = html; return d; };
  const photo = z("hot-photo", `<img src="${c.photo[0]}" alt="${tr(c.photo[1])}" width="${c.photo[2]}" height="${c.photo[3]}">`);
  const tete = z("ins-tete hot-tete", `${choixHaut}<span class="surtitre">${tr(c.surtitre)}</span>
    <h1 class="titre-vitrine">${tr(c.titre[0])} <span class="titre-degrade">${tr(c.titre[1])}</span></h1>
    <p class="ins-chapo">${tr(c.chapo)}</p>
    ${c.pastilleHtml ? c.pastilleHtml() : `<span class="pastille-ouvertes">${icone("valide")} ${tr(c.pastille)}</span>`}`);
  const plan = z(`hot-planning carte ${c.classePlan || ""}`, c.plan());
  const cartes = z("hot-avantages", c.avantages.map(([ico, t, d]) => `<div class="carte vitrine-point">${icone(ico, { tuile: true })}<div><b>${tr(t)}</b><p class="petit">${tr(d)}</p></div></div>`).join(""));
  const bandeau = c.bandeau() ? z(`hot-bandeau ${c.classeBandeau || ""}`, c.bandeau()) : null;
  const droite = z("ins-formulaire", "");
  [...etroit.childNodes].forEach(n => { if (n !== vitrine) droite.append(n); });
  droite.insertAdjacentHTML("afterbegin", `<p class="ins-formulaire-titre"><b>${tr(creer ? c.form[0] : "Heureux de vous revoir")}</b>
    <span class="petit muet">${tr(creer ? c.form[1] : c.form[2])}</span></p>`);
  droite.prepend(seg);
  preparerFormulairePro(droite.querySelector("#form-compte"), creer, c.formulaire);
  const haut = document.createElement("div");
  haut.className = `etroit accueil-inscription inscription-pro inscription-hotel ${c.classe || ""}`;
  haut.append(...[photo, tete, plan, droite, cartes, bandeau].filter(Boolean));
  etroit.before(haut);
  etroit.classList.add("hot-detail");
  if (onglets) {
    const reel = t => onglets.querySelector(`[data-pro-type="${t}"], [data-ht-type="${t}"]`);
    const caler = () => { const t = onglets.querySelector('[aria-selected="true"]'); const v = t?.dataset.proType || t?.dataset.htType;
      haut.querySelectorAll("[data-choix]").forEach(x => x.setAttribute("aria-selected", String(x.dataset.choix === v)));
      haut.querySelectorAll("[data-seulement]").forEach(x => { x.hidden = x.dataset.seulement !== v; }); };
    haut.querySelectorAll("[data-choix]").forEach(b => b.onclick = () => { reel(b.dataset.choix)?.click(); caler(); });
    onglets.addEventListener("click", () => setTimeout(caler));
    haut.querySelector('#form-compte [name="proType"], #form-compte [name="hotellerieType"]')?.addEventListener("change", e => { reel(e.target.value)?.click(); caler(); });
    caler();
  }
  etroit.closest(".bloc")?.classList.add("bloc-pro", "bloc-hotel");
}
function miseEnPageHotellerie(vue, creer) {
  miseEnPageTroisZones(vue, creer, { vitrine: "#ht-vitrine", choix: "Vous gérez :",
    photo: ["/assets/img/espaces/hotel-chambre-claire.webp", "Chambre d'hôtel préparée, lit fait avec du linge blanc", 1122, 1402],
    surtitre: "Espace hôtellerie", titre: ["Vos chambres impeccables.", "Une organisation simplifiée."],
    chapo: "Planifiez les ménages, suivez les chambres et coordonnez vos interventions depuis un seul espace.", pastille: "Inscriptions ouvertes",
    plan: () => `<header><span class="hot-planning-titre">${icone("calendrier")}<b>${tr("Planning des chambres")}</b></span>
      <span class="hot-exemple">${tr("Exemple")}</span></header>
    <table><thead><tr><th scope="col">${tr("Chambre")}</th><th scope="col">${tr("Date")}</th><th scope="col">${tr("Intervention")}</th><th scope="col">${tr("État")}</th></tr></thead>
      <tbody>${LIGNES_PLANNING.map(([ch, inter, etat]) => `<tr><td><span class="hot-chambre">${icone("lit")}<b>${ch}</b></span></td><td>${tr("Aujourd'hui")}</td><td>${tr(inter)}</td>
        <td><span class="hot-etat hot-${etat}">${icone(ETATS_PLANNING[etat][0])}${tr(ETATS_PLANNING[etat][1])}</span></td></tr>`).join("")}</tbody></table>
    <p class="petit muet hot-legende">${tr("Illustration de votre futur planning : aucune réservation réelle.")}</p>`,
    avantages: AVANTAGES_HOTEL,
    bandeau: () => reservationsFermees() ? `<span class="hot-info" aria-hidden="true">i</span><span><b>${tr("Préparez votre espace dès aujourd'hui")}</b> <i aria-hidden="true">•</i> ${tr("Réservations prochainement disponibles")}</span>` : "",
    form: ["Créez votre espace Hôtellerie", "Préparez la gestion de vos chambres et de vos prestations.", "Connectez-vous pour retrouver vos chambres et vos prestations."],
    formulaire: { compact: true, representant: ["Prénom du responsable", "Nom du responsable"], bouton: "Créer mon espace Hôtellerie",
      exemples: { societe: ["commerce", "Ex. : Hôtel Le Bellevue"], email: ["message", "Ex. : contact@hotel-bellevue.fr"], hotellerieUnites: ["lit", "Ex. : 40"] } } });
}

/** Page « Espace Conciergerie » avant connexion (refonte du 06/12/2026, visuel 2 de Vincent). Sobre : pas de halo ni d'effet. */
const AVANTAGES_CONCIERGERIE = [["logement", "Tous vos logements", "Regroupez et gérez l'ensemble de votre parc immobilier au même endroit."],
  ["calendrier", "Planning intelligent", "Planifiez vos ménages et adaptez-les aux besoins de vos logements."],
  ["valide", "Suivi des interventions", "Suivez les prestations, leurs statuts et les comptes rendus photo."],
  ["equipe", "Gestion simplifiée", "Centralisez vos informations, vos intervenants et vos échanges pour gagner du temps."]];
const LIGNES_CONCIERGERIE = [["Appartement Opéra", "Paris 9e", "Lundi", "10:00 – 11:30", "fini", "Planifié"], ["Le Marais", "Paris 3e", "Mardi", "11:00 – 12:30", "fini", "Planifié"],
  ["Loft Bastille", "Paris 11e", "Mercredi", "14:00 – 15:30", "cours", "En cours"]];
function miseEnPageConciergerie(vue, creer) {
  miseEnPageTroisZones(vue, creer, { vitrine: "#pro-vitrine", choix: "Votre activité :", classe: "inscription-conciergerie", classePlan: "cg-planning",
    photo: ["/assets/img/espaces/conciergerie-salon-clair.webp", "Appartement de location saisonnière prêt pour les voyageurs", 1122, 1402],
    surtitre: "Espace conciergerie", titre: ["Tous vos logements.", "Une seule organisation."],
    chapo: "Planifiez vos ménages, suivez vos interventions et gérez l'ensemble de vos logements depuis une seule plateforme.", pastille: "Les inscriptions sont ouvertes",
    // L'offre fondatrice, meilleur argument, en haut de page (06/12/2026) ; pour une SCI, la pastille « inscriptions ouvertes ».
    pastilleHtml: () => offreConciergerieOuverte() ? `<span class="pastille-offre" data-seulement="conciergerie">${icone("cadeau")}<span><b>${tr("Offre Conciergerie fondatrice")}</b>${texteOffreConciergerieCourt()}</span></span>
      <span class="pastille-ouvertes" data-seulement="sci" hidden>${icone("valide")} ${tr("Les inscriptions sont ouvertes")}</span>` : `<span class="pastille-ouvertes">${icone("valide")} ${tr("Les inscriptions sont ouvertes")}</span>`,
    plan: () => `<nav class="cg-menu" aria-hidden="true"><span class="choisi">${icone("calendrier")}${tr("Planning")}</span><span>${icone("logement")}${tr("Logements")}</span>
        <span>${icone("valide")}${tr("Interventions")}</span><span>${icone("message")}${tr("Messages")}</span></nav>
      <div class="cg-contenu"><header><span class="hot-planning-titre"><b>${tr("Planning des interventions")}</b></span><span class="hot-exemple">${tr("Exemple")}</span></header>
        <ul class="cg-lignes">${LIGNES_CONCIERGERIE.map(([nom, ville, jour, h, etat, lib]) => `<li><span class="cg-logement">${icone("logement", { tuile: true })}<span><b>${nom}</b><small>${ville}</small></span></span>
          <span class="cg-quand">${icone("calendrier")}${tr(jour)} · ${h}</span><span class="hot-etat hot-${etat}">${icone(etat === "fini" ? "valide" : "repeter")}${tr(lib)}</span></li>`).join("")}</ul>
        <p class="petit muet hot-legende">${tr("Illustration de l'écran Planning : aucune intervention réelle.")}</p></div>`,
    avantages: AVANTAGES_CONCIERGERIE,
    bandeau: () => reservationsFermees() ? `<span class="hot-info" aria-hidden="true">i</span><span>${tr("Les réservations ouvriront prochainement. Préparez dès maintenant votre espace Conciergerie.")}</span>` : "",
    form: ["Créez votre espace Conciergerie", "Inscrivez votre conciergerie et préparez la gestion de vos logements.", "Connectez-vous pour retrouver vos logements et vos interventions."],
    formulaire: { compact: true, representant: ["Prénom du responsable", "Nom du responsable"], bouton: "Créer mon espace Conciergerie",
      exemples: { societe: ["commerce", "Ex. : Conciergerie du Lac"], email: ["message", "Ex. : contact@maconciergerie.fr"], proBiens: ["logement", "Ex. : 25"] } } });
}

function ecranConnexion(vue, mode, message = "", ok = false, roleDefaut = "client", emailDefaut = "") {
  const creer = mode === "creer";
  const inscriptionCleaneur = creer && roleDefaut === "cleaneur", type = typeCleaneurVoulu();
  // Espace de l'inscription : celui de l'onglet (un espace = un parcours) ; sans onglet, on demande d'abord le profil.
  const espaceForm = !creer || inscriptionCleaneur ? null : roleDefaut === "salarie" ? "particulier" : NOMS_STATUTS[roleDefaut] ? roleDefaut : null;
  const choixEspace = creer && !inscriptionCleaneur && !espaceForm;
  const idVitrine = roleDefaut === "cleaneur" && type === "societe" ? "societe" : roleDefaut;
  vue.innerHTML = `<section class="bloc"><div class="etroit${choixEspace ? " choix-large" : ""}">
    ${VITRINES[idVitrine] ? (idVitrine === "hotellerie" ? vitrineHotellerie() : idVitrine === "pro" ? vitrinePro() : vitrineEspace(idVitrine)) + `<p class="petit" style="margin:4px 0 12px">${OUVERTURE}</p>` : titre("Mon espace", "Préparez dès maintenant votre espace : profil, biens, demandes ou dossier Cleaneur. " + OUVERTURE)}
    <div class="segments" style="margin:6px 0 14px"><button type="button" data-mode="connexion" class="${creer ? "" : "choisi"}">Se connecter</button>
      <button type="button" data-mode="creer" class="${creer ? "choisi" : ""}">Créer un compte</button></div>
    ${choixEspace ? `<p style="margin:0 0 4px;font-weight:700">${tr("Vous êtes :")}</p><p class="petit" style="margin:0 0 10px">${tr("Choisissez votre profil : le bon formulaire s'ouvre. Vous pourrez ajouter un autre espace plus tard, depuis votre compte.")}</p>
      <div class="statuts-inscription avec-photos">${(modeCleaneur() ? CHOIX_CLEANER : [...Object.entries(NOMS_STATUTS).map(([v, [, t, ico, d]]) => [`#/compte/${v === "cleaneur" ? "cleaneur/independant" : v}`, t, ico, d]), CHOIX_CLEANER[2]])
        .map(([href, t, ico, d]) => `<a class="carte statut-choix" href="${href}">${PHOTO_CHOIX[href] ? `<span class="statut-photo" style="background-image:url('${PHOTO_CHOIX[href]}')" aria-hidden="true"></span>` : ""}${icone(ico, { tuile: true })}
        <span><b>${tr(t)}</b><small>${tr(d)}</small></span><i class="aller" aria-hidden="true">›</i></a>`).join("")}</div>
      ${modeCleaneur() ? `<p class="petit" style="margin:10px 0 0">${tr("Vous cherchez plutôt un ménage ?")} <button type="button" class="lien-bouton" data-mode-client>${tr("Passer en mode Client")}</button></p>` : ""}` : `
    <form class="carte" id="form-compte" novalidate>
      ${inscriptionCleaneur ? blocInscriptionCleaneur(type) : ""}
      ${creer && espaceForm ? `<input type="hidden" name="statut" value="${espaceForm}">
        <p class="petit" style="margin:0 0 10px">${roleDefaut === "salarie" ? tr("Votre accès pour intervenir avec votre employeur.") : `${tr("Création de votre")} <b>${tr(NOMS_STATUTS[espaceForm][0] === "Particulier" ? "espace Particulier" : `espace ${NOMS_STATUTS[espaceForm][0]}`)}</b>.`}
          ${roleDefaut === "salarie" ? "" : `<a href="#/compte/creer">${tr("Ce n'est pas votre cas ? Changer d'espace")}</a>`}</p>
        ${espaceForm === "particulier" && roleDefaut !== "salarie" ? `<p class="note note-travailler"><b>${tr("Vous cherchez du travail ?")}</b> ${tr("Ce formulaire sert à réserver des ménages. Pour travailler avec Cleaneroo :")}
          <a href="#/devenir-cleaneur/inscription/independant">${tr("avec un SIRET")}</a> · <a href="#/sans-siret">${tr("sans SIRET (salarié(e) CESU)")}</a></p>` : ""}
        ${["pro", "entreprise", "hotellerie"].includes(espaceForm) ? `<div class="grille-2">
          <label class="champ">${tr("SIRET ou SIREN")}<input name="siretSociete" inputmode="numeric" maxlength="17"></label>
          <label class="champ">${tr("Raison sociale")}<input name="societe" maxlength="120" autocomplete="organization"></label></div><p class="petit" data-fiche-siret></p>` : ""}
        ${espaceForm === "entreprise" ? champSecteur() : ""}
        ${espaceForm === "pro" ? `<div class="grille-2"><label class="champ">${tr("Votre activité")}<select name="proType">
            <option value="conciergerie"${typeVitrinePro() === "conciergerie" ? " selected" : ""}>${tr("Conciergerie")}</option><option value="sci"${typeVitrinePro() === "sci" ? " selected" : ""}>${tr("SCI")}</option></select></label>
          <label class="champ">${tr("Nombre de biens")}<input name="proBiens" type="number" inputmode="numeric" min="1" max="5000" required></label></div>` : ""}
        ${espaceForm === "hotellerie" ? `<div class="grille-2"><label class="champ">${tr("Votre établissement")}<select name="hotellerieType">
            <option value="hotel"${typeVitrine() === "hotel" ? " selected" : ""}>${tr("Hôtel")}</option><option value="camping"${typeVitrine() === "camping" ? " selected" : ""}>${tr("Camping")}</option></select></label>
          <label class="champ">${tr("Nombre de chambres ou d'hébergements")}<input name="hotellerieUnites" type="number" inputmode="numeric" min="1" max="5000" required></label></div>` : ""}
        <div class="grille-2"><label class="champ">Prénom<input name="prenom" required maxlength="80" autocomplete="given-name"></label>
          <label class="champ">Nom<input name="nom" required maxlength="80" autocomplete="family-name"></label></div>
        ${roleDefaut === "salarie" ? "" : `<label class="champ">${tr(espaceForm === "particulier" ? "Adresse du logement" : "Adresse (siège ou premier site)")}<input name="adresse_rue" required maxlength="160" autocomplete="street-address" placeholder="${tr("Numéro et rue")}"></label>
          <div class="grille-2"><label class="champ">${tr("Code postal")}<input name="adresse_cp" required inputmode="numeric" maxlength="5" autocomplete="postal-code"></label>
            <label class="champ">${tr("Ville")}<input name="adresse_ville" required maxlength="100" autocomplete="address-level2"></label></div>
          <p class="petit muet" style="margin:-4px 0 10px">${tr("Elle nous permet de vérifier que des Cleaners interviennent chez vous. Vous pourrez ajouter d'autres adresses ensuite.")}</p>`}` : ""}
      <label class="champ">E-mail<input type="email" name="email" required maxlength="200" autocomplete="username"></label>
      <label class="champ">Mot de passe${creer ? " (10 caractères minimum)" : ""}<input type="password" name="mdp" required minlength="${creer ? 10 : 1}" autocomplete="${creer ? "new-password" : "current-password"}"></label>
      ${creer && espaceForm && !inscriptionCleaneur && roleDefaut !== "salarie" ? champConnuPar() : ""}
      ${creer ? champCodeParrain() : ""}
      ${creer && inscriptionCleaneur ? `<label class="case"><input type="checkbox" name="cgu"> <span>${tr("J'ai lu le")} <a href="#/conditions-cleaneurs" target="_blank" rel="noopener">${tr("contrat de prestataire")}</a>, ${tr("les")} <a href="#/conditions" target="_blank" rel="noopener">${tr("conditions d'utilisation")}</a> ${tr("et la")} <a href="#/confidentialite" target="_blank" rel="noopener">${tr("politique de confidentialité")}</a>.</span></label>
        <p class="petit muet" style="margin:-4px 0 10px 30px">${tr("Vous signerez le contrat plus tard, depuis votre dossier.")}</p>`
        : creer ? `<label class="case"><input type="checkbox" name="cgu"> <span>J'accepte les <a href="#/conditions">conditions d'utilisation</a> et la <a href="#/confidentialite">politique de confidentialité</a>.</span></label>` : ""}
      ${message ? `<p class="${ok ? "note" : "erreur"}" style="margin:10px 0 0">${message}</p>` : ""}
      <p class="erreur" id="erreur-compte" style="margin:10px 0 0"></p>
      <button class="bouton plein" type="submit" style="margin-top:12px">${inscriptionCleaneur ? tr(type === "societe" ? "Inscrire ma société" : "Valider mon inscription") : creer ? (roleDefaut === "salarie" ? tr("Créer mon accès") : roleDefaut === "hotellerie" ? tr("Valider mon inscription") : VITRINES[roleDefaut] ? `${tr("Créer mon espace")} ${tr(NOMS_STATUTS[roleDefaut][0])}` : "Créer mon compte") : "Se connecter"}</button>
      ${creer ? "" : `<button class="lien-bouton" type="button" id="mdp-oublie">Mot de passe oublié ?</button>`}
      ${REGLES.CONNEXION_GOOGLE ? `<button class="bouton secondaire plein bouton-google" type="button" id="connexion-google" style="margin-top:10px"><img src="/assets/img/logos/google.png" alt="" width="20" height="20">Continuer avec Google</button>` : ""}
      ${REGLES.CONNEXION_APPLE ? `<button class="bouton plein bouton-apple" type="button" id="connexion-apple" style="margin-top:10px"><img src="/assets/img/logos/apple-blanc.png" alt="" width="18" height="18">Continuer avec Apple</button>` : ""}
    </form>`}</div></section>`;
  if (roleDefaut === "particulier") miseEnPageParticulier(vue, creer);
  else if (roleDefaut === "entreprise") miseEnPageEntreprise(vue, creer);
  else if (roleDefaut === "hotellerie") miseEnPageHotellerie(vue, creer);
  else if (roleDefaut === "pro") miseEnPageConciergerie(vue, creer);
  traduire(vue);
  if (creer) import("./invitation-prospect.js").then(m => m.preremplir(vue)).catch(() => null);   // lien personnel (25/12/2026)
  brancherVitrineHotellerie(vue); brancherVitrinePro(vue);
  vue.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => ecranConnexion(vue, b.dataset.mode, "", false, roleDefaut));
  vue.querySelector("[data-mode-client]")?.addEventListener("click", () => { fixerMode(false); rendreEntete(profilMemorise()); ecranConnexion(vue, "creer", "", false, roleDefaut); });

  vue.querySelector("#connexion-apple")?.addEventListener("click", () =>
    supabase.auth.signInWithOAuth({ provider: "apple", options: { redirectTo: location.origin + location.pathname + "?vers=compte" } }));
  // Connexion avec Google (fournisseur activé dans Supabase) : retour sur « Mon compte ».
  vue.querySelector("#connexion-google")?.addEventListener("click", () =>
    supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname + "?vers=compte" } }));
  const f = vue.querySelector("#form-compte");
  if (!f) return;   // écran « Vous êtes : » : les cartes sont des liens
  f.connuPar?.addEventListener("change", () => { const l = f.querySelector("[data-connu-precision]"); l.hidden = f.connuPar.value !== "autre"; if (!l.hidden) f.connuPrecision.focus(); });
  if (emailDefaut) { f.email.value = emailDefaut; f.mdp.focus(); }
  // SIRET tapé : la raison sociale se remplit depuis le registre officiel, et l'entreprise fermée est signalée tout de suite.
  const champSiret = f.querySelector("[name=siretSociete]"), fiche = f.querySelector("[data-fiche-siret]");
  if (champSiret && fiche) champSiret.addEventListener("input", async () => {
    const n = champSiret.value.replace(/\D/g, "");
    if (!sirenSiretValide(n)) { fiche.textContent = ""; return; }
    fiche.textContent = tr("Recherche dans le registre officiel…");
    const e = await ficheEntreprise(n);
    if (champSiret.value.replace(/\D/g, "") !== n) return;
    if (!e) { fiche.textContent = tr("Entreprise introuvable dans le registre officiel : vérifiez le numéro."); return; }
    if (f.societe && !f.societe.value.trim()) f.societe.value = e.nom;
    fiche.innerHTML = e.active ? `✓ ${esc(e.nom)}${e.adresse ? ` · ${esc(e.adresse)}` : ""}` : `${tr("Cette entreprise est fermée dans le registre officiel.")}`;
    // Société de nettoyage qui s'inscrit comme cliente (27/12/2026) : on lui montre le bon parcours, sans l'empêcher de réserver.
    if (!inscriptionCleaneur && e.active) import("./orientation.js").then(m => { if (m.estSocieteNettoyage({ societe: e.nom, naf: e.naf })) { fiche.insertAdjacentHTML("beforeend", `<br>${m.avisInscriptionNettoyage()}`); traduire(fiche); } }).catch(() => null);
  });
  // Erreur affichée sous le formulaire : ce qui a été saisi est conservé.
  const erreur = t => { f.querySelector("#erreur-compte").textContent = tr(t); f.querySelector("[type=submit]").disabled = false; };
  f.onsubmit = async e => {
    e.preventDefault();
    const email = f.email.value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return erreur("Indiquez une adresse e-mail valide.");
    f.querySelector("[type=submit]").disabled = true;
    if (creer) f.querySelector("#erreur-compte").textContent = "";
    if (!creer) {
      const r = await connecter(email, f.mdp.value).catch(() => "erreur");
      if (r === "ok") { marquerArrivee(); majLienCompte(); return pageCompte(vue); }
      return ecranConnexion(vue, mode, tr(r === "confirmer" ? "Confirmez d'abord votre e-mail : ouvrez le lien reçu, puis connectez-vous." : r === "incorrect" ? "E-mail ou mot de passe incorrect." : "Le service est momentanément indisponible. Réessayez dans quelques minutes."));
    }
    if (inscriptionCleaneur) return inscrireCleaneur(f, email, erreur, vue, type);
    if (!f.prenom.value.trim() || !f.nom.value.trim()) return erreur("Indiquez votre prénom et votre nom.");
    if (f.mdp.value.length < 10) return erreur("Le mot de passe doit contenir au moins 10 caractères.");
    if (f.connuPar && !REGLES.CONNU_PAR.some(([k]) => k === f.connuPar.value)) return erreur("Dites-nous comment vous avez connu Cleaneroo.");
    if (f.connuPar?.value === "autre" && f.connuPrecision.value.trim().length < 2) return erreur("Précisez comment vous avez connu Cleaneroo.");
    if (!f.cgu.checked) return erreur("Acceptez les conditions d'utilisation pour créer votre compte.");
    const statuts = [...f.querySelectorAll("[name=statut]")].map(c => c.value);
    if (!statuts.length) return erreur("Cochez au moins un statut : Particulier, Entreprise, Conciergerie ou Cleaneur.");
    const avecSociete = statuts.includes("pro") || statuts.includes("entreprise") || statuts.includes("hotellerie");
    if (statuts.includes("entreprise") && !f.secteur.value) return erreur("Choisissez votre secteur d'activité.");
    if (f.proBiens && !(Number(f.proBiens.value) >= 1)) return erreur("Indiquez le nombre de biens que vous gérez.");
    if (statuts.includes("hotellerie") && !(Number(f.hotellerieUnites?.value) >= 1)) return erreur("Indiquez le nombre de chambres ou d'hébergements de votre établissement.");
    if (avecSociete && (!f.societe.value.trim() || !sirenSiretValide(f.siretSociete.value)))
      return erreur("Indiquez la raison sociale et un SIRET (14 chiffres) ou un SIREN (9 chiffres) valable.");
    // Adresse obligatoire (02/12/2026, Vincent) : elle sert à vérifier qu'un Cleaner couvre le secteur (alerte de gestion sinon).
    const rue = f.adresse_rue ? f.adresse_rue.value.trim() : "", cp = f.adresse_cp ? f.adresse_cp.value.replace(/\D/g, "") : "", vil = f.adresse_ville ? f.adresse_ville.value.trim() : "";
    if (f.adresse_rue && (!rue || !/^\d{5}$/.test(cp) || !vil)) return erreur("Indiquez votre adresse complète : numéro et rue, code postal et ville.");
    const pos = f.adresse_rue ? await chercherAdresse(`${rue} ${cp} ${vil}`, cp).catch(() => null) : null;
    try {
      if (statuts.includes("cleaneur")) demanderGeoloc();   // autorisation de géolocalisation dès l'inscription
      const r = await creerCompte({ email, mdp: f.mdp.value, statuts, prenom: f.prenom.value.trim(), nom: f.nom.value.trim(),
        societe: avecSociete ? f.societe.value.trim() : "", siretSociete: avecSociete ? f.siretSociete.value : "", codeParrain: f.code_parrain.value,
        secteur: statuts.includes("entreprise") ? f.secteur.value : "",
        ...(f.connuPar ? { connuPar: f.connuPar.value, connuPrecision: f.connuPar.value === "autre" ? f.connuPrecision.value.trim().slice(0, REGLES.CONNU_PAR_PRECISION_MAX) : "" } : {}),
        ...(f.proType ? { proType: f.proType.value, proBiens: Number(f.proBiens.value) } : {}),
        ...(statuts.includes("hotellerie") ? { hotellerieType: f.hotellerieType.value, hotellerieUnites: Number(f.hotellerieUnites.value) } : {}),
        ...(f.adresse_rue ? { adresse: [rue, `${cp} ${pos?.ville || vil}`].join(", "), codePostal: cp, ville: pos?.ville || vil, adresseLat: pos?.lat ?? null, adresseLon: pos?.lon ?? null } : {}) });
      oublierCodeParrain();
      if (r === "connecte") { marquerArrivee(); majLienCompte(); return pageCompte(vue); }
      garderInscription({ email, statuts, prenom: f.prenom.value.trim(), nom: f.nom.value.trim(), societe: avecSociete ? f.societe.value.trim() : "",
        siretSociete: avecSociete ? f.siretSociete.value.replace(/\D/g, "") : "" });
      if (r === "existe") return ecranCompteExistant(vue, email, roleDefaut, statuts);
      ecranConfirmerEmail(vue, email, roleDefaut);
    } catch (err) {
      erreur(/registered|already/i.test(err.message) ? "Un compte existe déjà avec cet e-mail : connectez-vous." : /password/i.test(err.message) ? "Mot de passe trop simple : choisissez-en un plus long ou plus varié." : "Le service est momentanément indisponible. Réessayez dans quelques minutes.");
    }
  };
  vue.querySelector("#mdp-oublie")?.addEventListener("click", async () => {
    const email = f.email.value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return erreur("Indiquez d'abord votre e-mail, puis sélectionnez « Mot de passe oublié ? ».");
    await mdpOublie(email).catch(() => null);
    ecranConnexion(vue, "connexion", tr("Si un compte existe avec cet e-mail, vous allez recevoir un lien pour choisir un nouveau mot de passe."), true);
  });
}

/* Inscription (26/11/2026, retour de Vincent) : deux écrans vrais au lieu d'un message sur la page de connexion. */
const NOMS_INSCRIPTION = { cleaneur: "Cleaneur", particulier: "Particulier", entreprise: "Entreprise", pro: "Conciergerie", hotellerie: "Hôtels et campings" };

/** Adresse déjà inscrite (Supabase n'envoie alors aucun e-mail) : se connecter ; l'espace demandé s'ajoute ensuite au compte. */
export function ecranCompteExistant(vue, email, roleDefaut, statuts) {
  const espaces = statuts.map(x => tr(NOMS_INSCRIPTION[x] || x)).join(", ");
  window.scrollTo(0, 0);
  vue.innerHTML = `<section class="bloc"><div class="etroit">${titre(tr("Vous avez déjà un compte"))}
    <div class="carte etape-inscription"><span class="tuile-ia">${icone("equipe")}</span>
      <p style="margin:0"><b>${esc(email)}</b> ${tr("a déjà un compte Cleaneroo.")}</p>
      <p class="petit" style="margin:6px 0 0">${tr("Connectez-vous avec la méthode utilisée à sa création. Les informations que vous venez de saisir sont gardées : l'espace")} <b>${esc(espaces)}</b> ${tr("sera ajouté à votre compte.")}</p>
      <div class="boutons-inscription">
        ${REGLES.CONNEXION_GOOGLE ? `<button type="button" class="bouton plein bouton-google" data-google><img src="/assets/img/logos/google.png" alt="" width="20" height="20">${tr("Continuer avec Google")}</button>` : ""}
        ${REGLES.CONNEXION_APPLE ? `<button type="button" class="bouton plein bouton-apple" data-apple><img src="/assets/img/logos/apple-blanc.png" alt="" width="18" height="18">${tr("Continuer avec Apple")}</button>` : ""}
        <button type="button" class="bouton ${REGLES.CONNEXION_GOOGLE ? "secondaire" : ""} plein" data-connexion>${tr("Me connecter avec mon mot de passe")}</button>
        <button type="button" class="lien-bouton" data-oubli>${tr("Mot de passe oublié ou jamais créé ?")}</button>
      </div><p class="note" data-message hidden></p>
      <p class="petit muet" style="margin:10px 0 0">${tr("Ce n'est pas votre adresse ?")} <button type="button" class="lien-bouton" data-autre>${tr("Utiliser une autre adresse")}</button></p></div></div></section>`;
  traduire(vue);
  vue.querySelector("[data-apple]")?.addEventListener("click", () =>
    supabase.auth.signInWithOAuth({ provider: "apple", options: { redirectTo: location.origin + location.pathname + "?vers=compte" } }));
  vue.querySelector("[data-google]")?.addEventListener("click", () =>
    supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname + "?vers=compte" } }));
  vue.querySelector("[data-connexion]").onclick = () => ecranConnexion(vue, "connexion", "", false, roleDefaut, email);
  vue.querySelector("[data-oubli]").onclick = async () => {
    await mdpOublie(email).catch(() => null);
    const m = vue.querySelector("[data-message]"); m.hidden = false;
    m.textContent = tr("C'est envoyé : ouvrez l'e-mail reçu pour choisir un mot de passe. Vous serez ensuite connecté.");
  };
  vue.querySelector("[data-autre]").onclick = () => { oublierInscription(); ecranConnexion(vue, "creer", "", false, roleDefaut); };
}

/** Nouvelle adresse : plus qu'une étape. Le lien de l'e-mail connecte directement (retourEmail) et ouvre l'espace créé. */
export function ecranConfirmerEmail(vue, email, roleDefaut, apres = "") {
  // apres : page à ouvrir une fois l'e-mail confirmé (inscription Emploi CESU : "emploi-cesu", 02/12/2026).
  // 07/12/2026 (Vincent) : un Cleaner qui vient de s'inscrire (ou un(e) salarié(e) CESU) peut tout de suite partager l'inscription à un autre Cleaner.
  const cleaneur = roleDefaut === "cleaneur";
  window.scrollTo(0, 0);
  vue.innerHTML = `<section class="bloc"><div class="etroit">${titre(tr("Plus qu'une étape : confirmez votre e-mail"))}
    <div class="carte etape-inscription"><span class="tuile-ia">${icone("message")}</span>
      <p style="margin:0">${tr("Nous venons d'envoyer un e-mail de confirmation à")} <b>${esc(email)}</b>.</p>
      <p class="petit" style="margin:6px 0 0">${tr("Saisissez le code à 6 chiffres reçu, ou cliquez sur le lien de l'e-mail.")}</p>
      <form data-code class="code-confirmation" novalidate><label class="champ"><span>${tr("Code de confirmation")}</span>
        <input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="123456" required></label>
        <button type="submit" class="bouton plein">${tr("Confirmer mon compte")}</button></form>
      <p class="petit" style="margin:6px 0 0">${tr(apres === "emploi-cesu" ? "Vous serez connecté directement et arriverez dans votre espace Emploi CESU pour terminer votre profil." : cleaneur ? "Vous serez connecté directement et arriverez sur « Mon dossier » pour envoyer vos documents." : "Vous serez connecté directement à votre espace.")}</p>
      <p class="petit muet" style="margin:6px 0 0">${tr("Rien reçu après 2 minutes ? Regardez dans les courriers indésirables (expéditeur Cleaneroo), puis renvoyez l'e-mail.")}</p>
      <div class="boutons-inscription"><button type="button" class="bouton secondaire plein" data-renvoyer>${tr("Renvoyer l'e-mail")}</button>
        <button type="button" class="lien-bouton" data-changer>${tr("Modifier mon adresse e-mail")}</button>
        <button type="button" class="lien-bouton" data-deja>${tr("J'ai confirmé : me connecter")}</button></div>
      <p class="note" data-message hidden></p>
      ${cleaneur || apres === "emploi-cesu" ? `<div class="partage-cleaneur partage-inscription">${boutonPartagerCleaneur()}</div>` : ""}</div></div></section>`;
  traduire(vue);
  const b = vue.querySelector("[data-renvoyer]"), m = vue.querySelector("[data-message]");
  const attendre = s => { b.disabled = true; const t = setInterval(() => { if (!b.isConnected) return clearInterval(t);
    b.textContent = s > 0 ? `${tr("Renvoyer l'e-mail")} (${s--} s)` : (clearInterval(t), b.disabled = false, tr("Renvoyer l'e-mail")); }, 1000); };
  attendre(60);
  b.onclick = async () => {
    try { await renvoyerConfirmation(email, apres || "compte"); m.hidden = false; m.className = "note"; m.textContent = tr("E-mail renvoyé."); }
    catch { m.hidden = false; m.className = "erreur"; m.textContent = tr("Envoi impossible pour le moment : réessayez dans une minute."); }
    attendre(60);
  };
  const fc = vue.querySelector("[data-code]");
  fc.code.oninput = () => { fc.code.value = fc.code.value.replace(/\D/g, "").slice(0, 6); if (fc.code.value.length === 6) fc.requestSubmit(); };
  fc.onsubmit = async e => {
    e.preventDefault();
    const code = fc.code.value.replace(/\D/g, "");
    if (code.length !== 6) { m.hidden = false; m.className = "erreur"; m.textContent = tr("Saisissez les 6 chiffres du code."); return; }
    const bt = fc.querySelector("button"); bt.disabled = true;
    const r = await confirmerCode(email, code).catch(() => "erreur");
    bt.disabled = false;
    if (r === "ok") { marquerArrivee(); majLienCompte(); if (apres) { location.hash = `#/${apres}`; return; } return pageCompte(vue); }
    m.hidden = false; m.className = "erreur";
    m.textContent = tr(r === "invalide" ? "Code incorrect ou expiré. Vérifiez-le, ou renvoyez l'e-mail pour en recevoir un nouveau." : "Le service est momentanément indisponible. Réessayez dans quelques minutes.");
  };
  vue.querySelector("[data-changer]").onclick = () => ecranConnexion(vue, "creer", "", false, roleDefaut);
  vue.querySelector("[data-deja]").onclick = () => ecranConnexion(vue, "connexion", "", false, roleDefaut, email);
}

/** Connecté avec une inscription en attente : les espaces demandés s'ajoutent au compte, avec les informations saisies
 *  (seulement les champs encore vides du profil). Renvoie l'espace à ouvrir, ou null. */
async function appliquerInscriptionEnAttente(p) {
  const x = inscriptionEnAttente(), s = await session();
  if (!x || !p || !s) return null;
  oublierInscription();
  // Seulement pour le compte de l'adresse saisie (un autre compte connecté sur cet appareil n'est pas modifié).
  if (String(x.email || "").toLowerCase() !== String(s.user.email || "").toLowerCase()) return null;
  const manquants = (x.statuts || []).filter(st => !(p.statuts || []).includes(st));
  for (const st of manquants) await ajouterStatut(st).catch(() => null);
  const champs = { prenom: x.prenom, nom: x.nom, telephone: x.telephone, civilite: x.civilite, qualite: x.qualite, societe: x.societe, siret_societe: x.siretSociete,
    code_postal: x.code_postal, ville: x.ville, zone_lat: x.zone_lat, zone_lon: x.zone_lon, siret: x.siret, adresse: x.adresse, raison_sociale: x.raison_sociale };
  const vides = Object.fromEntries(Object.entries(champs).filter(([k, v]) => v && !p[k]));
  if (Object.keys(vides).length) await majProfil(vides).catch(() => null);
  if (!manquants.length) return null;
  if (manquants.includes("cleaneur")) try { localStorage.setItem("cleaneroo-sous-onglet-cleaneur", "profil"); } catch { /* rien */ }
  return manquants.includes("cleaneur") ? "cleaneur" : manquants[0];
}

/** Inscription du Cleaneur (indépendant ou société) ; il arrive ensuite sur « Mon dossier » pour ses documents. */
async function inscrireCleaneur(f, email, erreur, vue, type) {
  const soc = type === "societe", civilite = f.querySelector("[name=civilite]:checked")?.value || "", tel = f.telephone.value.replace(/[^0-9+]/g, "");
  if (soc && (!f.societe.value.trim() || !sirenSiretValide(f.siretSociete.value)))
    return erreur("Indiquez la raison sociale et un SIRET (14 chiffres) ou un SIREN (9 chiffres) valable.");
  if (!civilite) return erreur("Choisissez votre civilité.");
  if (!f.prenom.value.trim() || !f.nom.value.trim()) return erreur("Indiquez votre prénom et votre nom.");
  if (soc && !f.qualite.value) return erreur("Indiquez votre qualité dans la société.");
  if (tel.replace(/\D/g, "").length < 10) return erreur("Indiquez un numéro de téléphone valable.");
  // Ville obligatoire (01/12/2026, Vincent) : elle place le Cleaner sur la carte des secteurs et dans la liste des dossiers.
  const cp = f.code_postal.value.trim();
  let ville = f.ville.value.trim();
  if (!/^[0-9]{5}$/.test(cp) || ville.length < 2) return erreur("Indiquez le code postal et la ville où vous intervenez.");
  let centre = null, serviceOk = true;
  try {   // service officiel des communes (IGN) : s'il ne répond pas, l'inscription n'est pas bloquée
    const r = await fetch(`https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(ville)}&postcode=${cp}&type=municipality&limit=1`);
    if (!r.ok) throw new Error(String(r.status));
    const g = (await r.json()).features?.[0];
    centre = g ? { lat: g.geometry.coordinates[1], lon: g.geometry.coordinates[0], nom: g.properties.city || g.properties.name || "" } : null;
  } catch { serviceOk = false; }
  if (serviceOk && !centre) return erreur("Ville introuvable pour ce code postal : vérifiez l'orthographe.");
  if (centre?.nom) ville = centre.nom;
  if (soc && !f.engagement.checked) return erreur("Cochez l'engagement de formation de vos salariés pour continuer.");
  if (f.mdp.value.length < 10) return erreur("Le mot de passe doit contenir au moins 10 caractères.");
  if (!f.cgu.checked) return erreur("Cochez la case : vous avez lu le contrat de prestataire, les conditions d'utilisation et la politique de confidentialité.");
  try {
    demanderGeoloc();   // autorisation de géolocalisation dès l'inscription
    const r = await creerCompte({ email, mdp: f.mdp.value, statuts: ["cleaneur"], prenom: f.prenom.value.trim(), nom: f.nom.value.trim(),
      societe: soc ? f.societe.value.trim() : "", siretSociete: soc ? f.siretSociete.value : "", codeParrain: f.code_parrain.value,
      civilite, telephone: tel, qualite: soc ? f.qualite.value : "", typeCleaneur: type, engagement: soc && f.engagement.checked,
      codePostal: cp, ville, zoneLat: centre?.lat ?? null, zoneLon: centre?.lon ?? null });
    oublierCodeParrain();
    try { localStorage.setItem("cleaneroo-sous-onglet-cleaneur", "profil"); } catch { /* rien */ }
    typeCleaneur = null;
    if (r === "connecte") { majLienCompte(); return pageCompte(vue); }
    garderInscription({ email, statuts: ["cleaneur"], prenom: f.prenom.value.trim(), nom: f.nom.value.trim(), telephone: tel, civilite,
      code_postal: cp, ville, zone_lat: centre?.lat ?? null, zone_lon: centre?.lon ?? null,
      societe: soc ? f.societe.value.trim() : "", siretSociete: soc ? f.siretSociete.value.replace(/\D/g, "") : "", qualite: soc ? f.qualite.value : "" });
    if (r === "existe") return ecranCompteExistant(vue, email, "cleaneur", ["cleaneur"]);
    ecranConfirmerEmail(vue, email, "cleaneur");
  } catch (err) {
    erreur(/registered|already/i.test(err.message) ? "Un compte existe déjà avec cet e-mail : connectez-vous." : /password/i.test(err.message) ? "Mot de passe trop simple : choisissez-en un plus long ou plus varié." : "Le service est momentanément indisponible. Réessayez dans quelques minutes.");
  }
}

function ecranNouveauMdp(vue, message = "") {
  vue.innerHTML = `<section class="bloc"><div class="etroit">${titre("Nouveau mot de passe")}
    <form class="carte" id="form-mdp"><label class="champ">Nouveau mot de passe (10 caractères minimum)<input type="password" name="mdp" required minlength="10" autocomplete="new-password"></label>
    ${message ? `<p class="erreur">${message}</p>` : ""}<button class="bouton plein" type="submit">Enregistrer</button></form></div></section>`;
  traduire(vue);
  const f = vue.querySelector("#form-mdp");
  f.onsubmit = async e => {
    e.preventDefault();
    if (f.mdp.value.length < 10) return ecranNouveauMdp(vue, tr("Le mot de passe doit contenir au moins 10 caractères."));
    try { await nouveauMdp(f.mdp.value); location.hash = "#/compte"; }
    catch { ecranNouveauMdp(vue, tr("Mot de passe trop simple : choisissez-en un plus long ou plus varié.")); }
  };
}

function formulaireProfil(p, cleaneur) {
  return `<form class="carte" id="form-profil" novalidate style="margin-top:14px"><b>${cleaneur ? "Mon profil de Cleaneur" : "Mes informations"}</b>
    <div class="grille-2" style="margin-top:12px"><label class="champ">Prénom<input name="prenom" maxlength="80" value="${esc(p.prenom)}" autocomplete="given-name"></label>
      <label class="champ">Nom<input name="nom" maxlength="80" value="${esc(p.nom)}" autocomplete="family-name"></label></div>
    ${cleaneur ? "" : `<label class="champ">${tr("Adresse e-mail")}<input value="${esc(p.email || "")}" disabled></label>
    <label class="champ">${tr((p.statuts || []).includes("particulier") && p.espace === "particulier" ? "Adresse (numéro et rue)" : "Adresse du siège ou du premier site")}<input name="adresse" maxlength="200" value="${esc(p.adresse || "")}" autocomplete="street-address"></label>`}
    <div class="grille-2"><label class="champ">Téléphone<input name="telephone" type="tel" maxlength="20" value="${esc(p.telephone)}" autocomplete="tel"></label>
      <label class="champ">Code postal<input name="code_postal" inputmode="numeric" maxlength="5" value="${esc(p.code_postal)}" autocomplete="postal-code"></label></div>
    <label class="champ">Ville<input name="ville" maxlength="100" value="${esc(p.ville)}" autocomplete="address-level2"></label>
    ${!cleaneur && (p.statuts || []).includes("entreprise") ? champSecteur(p.secteur || "") : ""}
    ${cleaneur ? `<label class="champ">Numéro SIRET (14 chiffres)<input name="siret" inputmode="numeric" maxlength="17" value="${esc(p.siret)}"></label>
      <label class="champ">Adresse professionnelle (numéro et rue)<input name="adresse" maxlength="160" value="${esc(p.adresse || "")}" autocomplete="street-address"></label>
      <p class="petit" style="margin:2px 0 6px">Déclaration « services à la personne » (si vous en avez une) : elle figure sur vos factures et sur les attestations fiscales de vos clients particuliers (crédit d'impôt).</p>
      <div class="grille-2"><label class="champ">Numéro de déclaration SAP (récépissé NOVA)<input name="sap_numero" maxlength="40" value="${esc(p.sap_numero || "")}"></label>
        <label class="champ">Date de la déclaration SAP<input name="sap_date" type="date" value="${esc(p.sap_date || "")}"></label></div>
      <p style="margin:12px 0 4px;font-weight:600;font-size:14px">${tr("Votre zone d'intervention")}</p>
      ${curseurZoneHtml(p.zone_km || REGLES.ZONE_KM_DEFAUT, "zone_km")}
      <p style="margin:6px 0 4px;font-weight:600;font-size:14px">Prestations que je propose</p>
      ${RUBRIQUES.map(r => `<label class="case"><input type="checkbox" name="prestation" value="${r.id}" ${p.prestations?.includes(r.id) ? "checked" : ""}> <span>${icone(r.icone)} ${r.nom}</span></label>`).join("")}` : ""}
    <p class="erreur" id="erreur-profil" style="margin:8px 0 0"></p>
    <button class="bouton plein" type="submit" style="margin-top:10px">Enregistrer</button>
  </form>`;
}

/* Carte du périmètre : cercle de N km autour de la commune du Cleaneur (OpenStreetMap + Base Adresse Nationale). */
// Leaflet : chargé une seule fois par cartes.js (boutons + et − dans la langue du site, 10/12/2026).
/** Position de la commune (code postal, et ville si connue). null si introuvable. */
async function positionCommune(cp, ville) {
  const q = encodeURIComponent(ville || cp);
  const r = await fetch(`https://data.geopf.fr/geocodage/search?q=${q}&postcode=${cp}&type=municipality&limit=1`);
  const f = (await r.json()).features?.[0];
  return f ? { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], nom: f.properties.city || f.properties.label } : null;
}
// 14/12/2026 : curseur de 5 à 200 km et carte à l'échelle (zone-km.js), à la place de la liste 5 à 100 km.
function brancherCarte(f) {
  const racine = f.querySelector(".zk");
  if (!racine) return;
  let cle = "", memo = null;
  const centre = async () => {
    const cp = f.code_postal.value.trim(), ville = f.ville.value.trim(), k = cp + "|" + ville.toLowerCase();
    if (!/^[0-9]{5}$/.test(cp)) return null;
    if (k !== cle) { cle = k; memo = await positionCommune(cp, ville).catch(() => null); }
    return memo;
  };
  const z = brancherCurseurZone(racine, { centre });
  f.code_postal.addEventListener("change", z.majCentre);
  f.ville.addEventListener("change", z.majCentre);
}

function brancherProfil(vue, p, cleaneur) {
  const f = vue.querySelector("#form-profil");
  if (cleaneur) brancherCarte(f);
  f.onsubmit = async e => {
    e.preventDefault();
    const err = vue.querySelector("#erreur-profil");
    const tel = f.telephone.value.replace(/\D/g, ""), cp = f.code_postal.value.trim();
    if (tel && !/^0[1-9][0-9]{8}$/.test(tel)) { err.textContent = tr("Indiquez un numéro de téléphone à 10 chiffres."); return; }
    if (cp && !/^[0-9]{5}$/.test(cp)) { err.textContent = tr("Indiquez un code postal à 5 chiffres."); return; }
    const champs = { prenom: f.prenom.value.trim(), nom: f.nom.value.trim(), telephone: tel, code_postal: cp, ville: f.ville.value.trim() };
    if (!cleaneur && f.adresse) champs.adresse = f.adresse.value.trim();
    if (f.secteur && f.secteur.value) { champs.secteur = f.secteur.value; memoriserProfil({ ...p, secteur: f.secteur.value }); }
    if (cleaneur) {
      const siret = f.siret.value.replace(/\D/g, "");
      if (siret && siret.length !== 14) { err.textContent = tr("Le numéro SIRET compte 14 chiffres."); return; }
      // SIRET contrôlé sur le registre officiel : existant, actif et au nom du Cleaneur (contre les faux comptes).
      if (siret) {
        err.textContent = tr("Vérification du SIRET sur le registre officiel…");
        const v = await verifierSiret(siret, champs.prenom, champs.nom);
        if (SIRET_REFUSE.includes(v.etat)) { err.textContent = `${tr(MESSAGES_SIRET[v.etat])}${v.nomOfficiel ? ` (${v.nomOfficiel})` : ""}`; return; }
        err.textContent = v.etat === "verifie" ? "" : tr(MESSAGES_SIRET[v.etat]);
      }
      // Mentions des factures et attestations fiscales (22/11/2026) : adresse et déclaration « services à la personne ».
      Object.assign(champs, { adresse: f.adresse.value.trim(), sap_numero: f.sap_numero.value.trim(), sap_date: f.sap_date.value || null });
      Object.assign(champs, { siret, zone_km: Number(f.zone_km.value) || REGLES.ZONE_KM_DEFAUT,
        prestations: [...f.querySelectorAll("[name=prestation]:checked")].map(c => c.value) });
      // Centre de la zone d'intervention : sert à savoir quels secteurs sont couverts (« Être prévenu »).
      const centre = cp ? await positionCommune(cp, champs.ville).catch(() => null) : null;
      if (centre) Object.assign(champs, { zone_lat: centre.lat, zone_lon: centre.lon });
    }
    f.querySelector("[type=submit]").disabled = true;
    try { await majProfil(champs); pageCompte(vue); majLienCompte(); }
    catch { err.textContent = tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."); f.querySelector("[type=submit]").disabled = false; }
  };
}

/* ------------------------------------------------------------------ Dossier Cleaneur : documents scannés avec le téléphone */

const STATUT_DOC = { A_VERIFIER: "En vérification", ACCEPTE: "Accepté", REFUSE: "Refusé" };

function blocDossier(p, docs) {
  const [etat, texte] = DOSSIER[p.dossier] || DOSSIER.BROUILLON;
  const modifiable = p.dossier !== "A_VERIFIER" && p.dossier !== "VALIDE";
  const guide = modifiable ? guideDossier(p, docs) : "";   // une étape à la fois (26/12/2026)
  const pieces = documentsCleaneur(p.code_postal);   // nom et aide selon le territoire (26/12/2026)
  const manquants = pieces.filter(d => d.obligatoire && !docs.some(x => x.type === d.type && x.statut !== "REFUSE"));
  // Guide micro-entreprise (01/12/2026) : encart tant que le SIRET est vide, puis simple lien.
  const micro = p.siret ? `<p class="petit" style="margin:0 0 8px"><a href="#/creer-micro-entreprise">${tr("Guide micro-entreprise")} ›</a></p>`
    : `<div class="note encart-micro" style="margin:0 0 12px"><span><b>${tr("Pas encore de SIRET ?")}</b> ${tr("La micro-entreprise se crée gratuitement en ligne. Notre guide vous indique quoi préparer et quoi faire ensuite.")}</span>
      <a class="bouton secondaire petit-bouton" href="#/creer-micro-entreprise">${tr("Créer ma micro-entreprise")}</a></div>`;
  return `${micro}<div class="carte" id="dossier"><div style="display:flex;justify-content:space-between;gap:10px;align-items:center"><b>Mon dossier Cleaneur</b><span class="tampon">${etat}</span></div>
    <p class="petit" style="margin:6px 0 4px">${texte}${p.dossier === "REFUSE" && p.dossier_motif ? ` <b>${esc(p.dossier_motif)}</b>` : ""}</p>
    ${guide}<details ${guide ? "" : "open"}><summary style="cursor:pointer;min-height:44px;display:flex;align-items:center"><b>${tr("Voir toutes mes pièces")}</b></summary>
    <p class="petit" style="margin:0 0 10px">Photographiez chaque document avec votre téléphone (bien à plat, lisible en entier) ou ajoutez un fichier PDF.</p>
    ${pieces.map(d => {
      // Pièce redéposée après un refus : l'ancienne version refusée ne s'affiche plus (10/12/2026).
      const liste = docs.filter(x => x.type === d.type && !(x.statut === "REFUSE" && docs.some(y => y.id !== x.id && y.type === x.type && new Date(y.cree_le) > new Date(x.cree_le))));
      // Documents liés à une activité (08/12/2026, Vincent) : d'abord la question oui/non, le justificatif seulement si « oui ».
      if (d.question) {
        if (!modifiable && !liste.length) return "";
        // Réponse enregistrée en base (colonnes traite_nuisibles / declare_sap, outils/base-dossier-questions.sql), sinon sur l'appareil.
        const enBase = typeof p[d.colonne] === "boolean" ? p[d.colonne] : null;
        const oui = liste.length > 0 || (d.type === "sap" && !!p.sap_numero) || (enBase ?? reponseDossier(d.type) === "oui");
        return `<div class="question-dossier" style="border-top:1px solid var(--separateur);padding:12px 0" data-question-doc="${d.type}" data-nom="${esc(d.nom)}">
          <b>${tr(d.question)}</b>
          <div class="oui-non" role="radiogroup">${["non", "oui"].map(v => `<label><input type="radio" name="q-${d.type}" value="${v}" ${(v === "oui") === oui ? "checked" : ""} ${liste.length || !modifiable ? "disabled" : ""}><span>${tr(v === "oui" ? "Oui" : "Non")}</span></label>`).join("")}</div>
          <div data-si-oui ${oui ? "" : "hidden"}><p class="petit" style="margin:8px 0 0"><b>${d.nom}</b> · ${tr(d.siOui)}</p>
          ${liste.map(x => `<div class="petit" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:6px">
            <button type="button" class="lien-bouton" style="padding:0;min-height:36px" data-voir="${esc(x.chemin)}">Voir le document</button>
            <span class="tampon">${STATUT_DOC[x.statut] || esc(x.statut || "")}</span>${x.motif ? `<span class="erreur">${esc(x.motif)}</span>` : ""}${avisPiece(x)}
            ${x.statut !== "ACCEPTE" && modifiable ? `<button type="button" class="lien-bouton" style="padding:0;min-height:36px;color:var(--erreur)" data-retirer="${x.id}">Retirer</button>` : ""}</div>`).join("")}
          ${modifiable && d.type === "certibiocide" ? `<label class="champ petit" style="max-width:240px;margin-top:6px">${tr("Valable jusqu'au (facultatif)")}<input type="date" data-expire="${d.type}"></label>` : ""}
          ${modifiable ? `<div class="boutons-photo"><label class="bouton secondaire">${icone("photo")} Scanner avec l'appareil photo<input type="file" accept="image/*" capture="environment" hidden data-doc="${d.type}"></label>
          <label class="bouton secondaire">Choisir un fichier<input type="file" accept="image/*,application/pdf" hidden data-doc="${d.type}"></label></div>` : ""}</div></div>`;
      }
      return `<div style="border-top:1px solid var(--separateur);padding:12px 0">
        <b>${d.nom}</b>${d.obligatoire ? "" : ` <span class="petit">(facultatif)</span>`}<div class="petit">${d.caisse ? `${tr(AIDE_REGULARITE)} ${esc(d.caisse)}.` : d.aide}</div>
        ${liste.map(x => `<div class="petit" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:6px">
          <button type="button" class="lien-bouton" style="padding:0;min-height:36px" data-voir="${esc(x.chemin)}">Voir le document</button>
          <span class="tampon">${STATUT_DOC[x.statut] || esc(x.statut || "")}</span>${x.motif ? `<span class="erreur">${esc(x.motif)}</span>` : ""}${avisPiece(x)}
          ${x.statut !== "ACCEPTE" && modifiable ? `<button type="button" class="lien-bouton" style="padding:0;min-height:36px;color:var(--erreur)" data-retirer="${x.id}">Retirer</button>` : ""}</div>`).join("")}
        ${modifiable && ["identite", "rc_pro", "urssaf", "certibiocide"].includes(d.type) ? `<label class="champ petit" style="max-width:240px;margin-top:6px">${tr("Valable jusqu'au (facultatif)")}<input type="date" data-expire="${d.type}"></label>` : ""}
        ${d.camera ? (modifiable || !liste.some(x => x.statut !== "REFUSE") ? `<div class="boutons-photo"><label class="bouton secondaire">${icone("photo")} ${tr("Prendre ma photo")}<input type="file" accept="image/*" capture="user" hidden data-doc="${d.type}"></label></div>` : "")
          : modifiable && d.type === "identite" ? blocRectoVerso()
          : modifiable ? `<div class="boutons-photo"><label class="bouton secondaire">${icone("photo")} Scanner avec l'appareil photo<input type="file" accept="image/*" capture="environment" hidden data-doc="${d.type}"></label>
          <label class="bouton secondaire">Choisir un fichier<input type="file" accept="image/*,application/pdf" hidden data-doc="${d.type}"></label></div>` : ""}
      </div>`;
    }).join("")}</details>
    <div id="contrat-prestataire"></div>
    <p class="erreur" id="erreur-dossier" style="margin:6px 0 0"></p>
    ${modifiable ? `<button type="button" class="bouton plein" id="envoyer-dossier" style="margin-top:8px" data-manquants="${esc(manquants.map(d => d.nom).join(", "))}" ${manquants.length ? "disabled" : ""}>Envoyer mon dossier pour vérification</button>
      <p class="petit" style="margin:6px 0 0" data-il-manque>${manquants.length ? `Il manque : ${manquants.map(d => d.nom).join(", ")}.` : ""}</p>` : ""}
  </div>`;
}

/** Pièce d'identité (29/12/2026, Vincent) : carte d'identité ou titre de séjour en deux photos, recto puis verso, assemblées en une
 *  seule pièce ; passeport ou PDF déjà recto verso : un seul fichier. */
function blocRectoVerso() {
  const cote = (c, nom) => `<div class="rv-cote" data-cote="${c}"><b>${tr(nom)}</b><span class="petit" data-etat-cote>${tr("À ajouter")}</span>
    <div class="boutons-photo"><label class="bouton secondaire">${icone("photo")} ${tr("Scanner")}<input type="file" accept="image/*" capture="environment" hidden data-rv="${c}"></label>
    <label class="bouton secondaire">${tr("Choisir")}<input type="file" accept="image/*" hidden data-rv="${c}"></label></div></div>`;
  return `<div class="rv-bloc" data-rv-bloc><p class="petit" style="margin:8px 0 4px"><b>${tr("Carte d'identité ou titre de séjour : les deux faces")}</b></p>
    <div class="rv-cotes">${cote("recto", "Recto (face avec la photo)")}${cote("verso", "Verso")}</div>
    <details class="petit" style="margin-top:6px"><summary>${tr("Passeport, ou PDF déjà recto verso : un seul fichier")}</summary>
      <div class="boutons-photo"><label class="bouton secondaire">${icone("photo")} Scanner avec l'appareil photo<input type="file" accept="image/*" capture="environment" hidden data-doc="identite"></label>
      <label class="bouton secondaire">Choisir un fichier<input type="file" accept="image/*,application/pdf" hidden data-doc="identite"></label></div></details></div>`;
}

/** Avis du contrôle automatique (10/12/2026), montré au Cleaner tant que l'équipe n'a pas décidé :
 * seulement un problème à corriger, ou « en cours » juste après le dépôt. */
function avisPiece(x) {
  if (x.statut !== "A_VERIFIER") return "";
  if (x.ia_avis === "non_conforme") {
    const motif = x.ia_resultat?.[`motif_${langue}`] || x.ia_resultat?.motif_fr || tr("Ce document ne semble pas correspondre à la pièce demandée.");
    return `<span class="erreur" style="flex-basis:100%">${esc(tr("Vérification automatique :"))} ${esc(motif)} ${esc(tr("Vous pouvez déposer le bon document."))}</span>`;
  }
  if (!x.ia_avis && Date.now() - new Date(x.cree_le).getTime() < 3 * 60 * 1000) return `<span class="petit">${esc(tr("Vérification automatique en cours…"))}</span>`;
  return "";
}

/** Réponse oui/non à une question du dossier, gardée sur l'appareil tant que le justificatif n'est pas déposé. */
function reponseDossier(type, valeur) {
  try { if (valeur) localStorage.setItem(`cleaneroo-dossier-${type}`, valeur); return localStorage.getItem(`cleaneroo-dossier-${type}`); } catch { return null; }
}
/** « Oui » sans justificatif : le document devient obligatoire avant l'envoi du dossier. */
function majEnvoiDossier(vue) {
  const bouton = vue.querySelector("#envoyer-dossier"), texte = vue.querySelector("[data-il-manque]");
  if (!bouton) return;
  const manque = (bouton.dataset.manquants || "").split(", ").filter(Boolean);
  vue.querySelectorAll("[data-question-doc]").forEach(q => {
    const oui = q.querySelector('input[value="oui"]')?.checked, depose = q.querySelector("[data-voir]");
    if (oui && !depose) manque.push(q.dataset.nom || "");
  });
  bouton.disabled = manque.length > 0;
  if (texte) texte.textContent = manque.length ? `${tr("Il manque :")} ${manque.join(", ")}.` : "";
}

function brancherDossier(vue, p) {
  brancherGuide(vue, () => pageCompte(vue, "cleaneur"));
  blocContrat(vue.querySelector("#contrat-prestataire"), p);
  vue.querySelectorAll("[data-question-doc] input[type=radio]").forEach(r => r.onchange = () => {
    const q = r.closest("[data-question-doc]");
    reponseDossier(q.dataset.questionDoc, r.value);
    const colonne = DOCUMENTS_CLEANEUR.find(d => d.type === q.dataset.questionDoc)?.colonne;
    if (colonne) majProfil({ [colonne]: r.value === "oui" }).catch(() => null);   // colonne absente : la réponse reste sur l'appareil
    q.querySelector("[data-si-oui]").hidden = r.value !== "oui";
    majEnvoiDossier(vue);
  });
  majEnvoiDossier(vue);
  const err = vue.querySelector("#erreur-dossier");
  vue.querySelectorAll("[data-doc]").forEach(inp => inp.onchange = async () => {
    const f = inp.files[0];
    if (!f) return;
    err.textContent = tr("Envoi en cours…");
    try {
      const id = await deposerDocument(inp.dataset.doc, f, vue.querySelector(`[data-expire="${inp.dataset.doc}"]`)?.value || null);
      pageCompte(vue);
      // Contrôle automatique : l'avis s'affiche dès qu'il arrive, si la page « Mon dossier » est toujours ouverte.
      analyserDocument(id).then(r => { if (r?.avis && vue.isConnected && vue.querySelector("#dossier")) pageCompte(vue); });
    }
    catch (e) { err.textContent = /lourd/.test(e.message) ? tr("Fichier trop lourd (10 Mo maximum).") : tr("Le document n'a pas pu être envoyé. Réessayez."); }
  });
  // Recto puis verso : envoyés ensemble, en une seule pièce, dès que les deux faces sont là.
  const faces = {};
  vue.querySelectorAll("[data-rv]").forEach(inp => inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    if (!/^image\//.test(f.type)) { err.textContent = tr("Choisissez une photo (JPEG ou PNG)."); return; }
    faces[inp.dataset.rv] = f;
    const etat = inp.closest("[data-cote]").querySelector("[data-etat-cote]"); etat.textContent = tr("Ajouté"); etat.classList.add("ok");
    if (!faces.recto || !faces.verso) { err.textContent = tr(faces.recto ? "Recto ajouté : ajoutez maintenant le verso." : "Verso ajouté : ajoutez maintenant le recto."); return; }
    err.textContent = tr("Envoi en cours…");
    try {
      const image = await assemblerRectoVerso(faces.recto, faces.verso);
      const id = await deposerDocument("identite", image, vue.querySelector('[data-expire="identite"]')?.value || null, { rectoVerso: true });
      pageCompte(vue);
      analyserDocument(id).then(r => { if (r?.avis && vue.isConnected && vue.querySelector("#dossier")) pageCompte(vue); });
    } catch (e) { err.textContent = tr("Le document n'a pas pu être envoyé. Réessayez."); }
  });
  vue.querySelectorAll("[data-voir]").forEach(b => b.onclick = async () => {
    const fen = window.open("", "_blank");
    try { fen.location = await lienDocument(b.dataset.voir); } catch { fen?.close(); }
  });
  vue.querySelectorAll("[data-retirer]").forEach(b => b.onclick = async () => {
    const docs = await mesDocuments().catch(() => []);
    const d = docs.find(x => x.id === b.dataset.retirer);
    if (d && confirm(tr("Retirer ce document ?"))) { await retirerDocument(d).catch(() => null); pageCompte(vue); }
  });
  vue.querySelector("#envoyer-dossier")?.addEventListener("click", async e => {
    e.target.disabled = true;
    const r = await soumettreDossier().catch(() => "erreur");
    if (r === "ok") return pageCompte(vue);
    e.target.disabled = false;
    err.textContent = tr(r === "profil" ? "Complétez d'abord votre profil : prénom, nom, téléphone, code postal, SIRET et au moins une prestation."
      : r === "documents" ? "Ajoutez les 4 documents obligatoires avant d'envoyer votre dossier."
      : r === "photo" ? "Ajoutez votre photo d'identité (prise avec l'appareil photo) avant d'envoyer votre dossier."
      : r === "contrat" ? "Signez d'abord le contrat de prestataire (juste au-dessus)."
      : "Le service est momentanément indisponible. Réessayez dans quelques minutes.");
  });
}

/* ------------------------------------------------------------------ « Devenir Cleaneur » : accès direct à son espace selon le compte */

export async function afficherAccesCleaneur(racine) {
  const bloc = racine.querySelector("[data-acces-cleaneur]");
  if (!bloc) return;
  const p = await monProfil().catch(() => null);
  // Page Devenir Cleaner (06/12/2026) : un seul appel final ; le visiteur garde « Prêt à commencer ? », un compte connecté a sa carte.
  if (!p && bloc.dataset.accesDefaut !== undefined) return;
  const carte = (titre, texte, bouton, lien, second = "") => `<div class="carte teintee" style="margin-bottom:16px"><b>${titre}</b>
    <p class="petit" style="margin:4px 0 10px">${texte}</p><div class="boutons" style="margin-top:0"><a class="bouton" href="${lien}">${bouton}</a>${second}</div></div>`;
  bloc.innerHTML = !p ? carte("Créez votre compte Cleaneur", "Préparez dès maintenant votre profil et votre dossier : tout sera prêt pour vos premières missions dès l'ouverture.",
      "Créer mon compte Cleaneur", "#/compte/cleaneur", `<a class="bouton secondaire" href="#/compte">J'ai déjà un compte</a>`)
    : p.role === "admin" ? carte("Accès administrateur", "Votre espace Cleaneur est ouvert sans dossier ni documents.", "Ouvrir mon espace Cleaneur", "#/compte/cleaneur")
    : p.role === "cleaneur" ? carte("Mon espace Cleaneur", "Votre profil, votre dossier et vos missions sont dans votre compte.", "Ouvrir mon espace Cleaneur", "#/compte/cleaneur")
    : carte("Vous avez déjà un compte client", "Ouvrez votre espace Cleaneur avec le même compte pour préparer votre dossier.", "Devenir Cleaneur avec ce compte", "#/compte/cleaneur");
  traduire(bloc);
}

/* ------------------------------------------------------------------ Mes prestations : biens, à venir, passées, ajouter */

const FINIES = ["TERMINEE", "ANNULEE"];

/** Nom d'un logement : celui donné, sinon « Type · Ville ». */
const nomDuBien = l => nomLogement(l);

/** Écoute en temps réel de « Mes demandes » (arrêtée dès qu'on change de page). */
let arretEcoute = null;
export function arreterEcouteDemandes() { if (arretEcoute) arretEcoute(); arretEcoute = null; }
const ONGLETS_DEMANDES = [["en-cours", "En cours", "position"], ["a-venir", "À venir", "calendrier"], ["passees", "Passées", "termine"], ["annulees", "Annulées", "avis"]];
const EN_COURS = ["EN_ROUTE", "SUR_PLACE", "EN_COURS", "A_VALIDER"];
const ongletDemande = d => d.statut === "ANNULEE" ? "annulees" : d.statut === "TERMINEE" ? "passees" : EN_COURS.includes(d.statut) ? "en-cours" : "a-venir";

/**
 * « Mes demandes » (4 onglets : en cours, à venir, passées, annulées ; mises à jour en temps réel) ou « Mes biens ».
 * mode : "demandes" ou "biens" ; sous : onglet des demandes.
 */
/** « Mes biens » : catégorie affichée (une seule à la fois, la page reste légère). */
let ongletBiens = null;
export async function pageMesPrestations(vue, mode = "demandes", sous = null) {
  // Espace Professionnel : un bien sans catégorie est un local (bureaux, commerce), pas un logement (audit du 23/12/2026).
  const pro = profilMemorise()?.espace === "entreprise";
  const categorieBien = l => { const c = (l && l.categorie) || "logement"; return pro && c === "logement" ? "local" : c; };
  const ici = location.hash;
  const s = await session();
  const [compte, locales, biens] = await Promise.all([
    s ? demandesDuCompte().catch(() => []) : [], mesDemandes().catch(() => []), synchroniserBiens().catch(() => []),
  ]);
  if (!ongletBiens || !CATEGORIES_BIEN.some(c => c[0] === ongletBiens)) ongletBiens = (CATEGORIES_BIEN.find(([c]) => biens.some(l => categorieBien(l) === c)) || CATEGORIES_BIEN[0])[0];
  // Demandes du compte et de cet appareil, sans doublon ; le lien de suivi a besoin du jeton.
  const toutes = [...(compte || [])];
  (locales || []).forEach(d => { if (!toutes.some(x => x.reference === d.reference)) toutes.push(d); });
  const quand = d => d.creneau ? new Date(d.creneau).getTime() : new Date(d.cree_le).getTime();
  const parOnglet = Object.fromEntries(ONGLETS_DEMANDES.map(([id]) => [id, toutes.filter(d => ongletDemande(d) === id)
    .sort((a, b) => ["passees", "annulees"].includes(id) ? quand(b) - quand(a) : quand(a) - quand(b))]));
  const actif = ONGLETS_DEMANDES.some(o => o[0] === sous) ? sous : parOnglet["en-cours"].length ? "en-cours" : "a-venir";
  const carte = d => {
    const r = rubrique(d.rubrique_id);
    const date = d.creneau ? `${dateLongue(new Date(d.creneau))} · ${heure(new Date(d.creneau).getHours())}` : tr("Date à fixer");
    const teinte = d.statut === "TERMINEE" ? " vert" : d.statut === "ANNULEE" ? " gris" : "";
    return `<a class="carte ligne-compte" href="#/demande/${esc(d.reference)}/${esc(d.jeton)}">${icone(r.icone, { tuile: true })}
      <div class="corps"><div class="haut"><h3>${r.nom}</h3><span class="tampon${teinte}">${STATUTS[d.statut] || d.statut}</span></div>
      <p class="muet">${date} · ${esc((() => { const l = biens.find(x => (x.rue || "").trim().toLowerCase() === (d.rue || "").trim().toLowerCase() && x.codePostal === (d.code_postal || d.codePostal)); return l ? nomDuBien(l) : d.ville; })())}</p>
      <p class="petit">Réf. ${esc(d.reference)} · ${d.sur_devis ? "Sur devis" : `estimé ${euros(d.estimation_c)}`}</p></div><span class="aller" aria-hidden="true">›</span></a>`;
  };
  const vide = (t, plus = "") => `<div class="vide-compte"><p class="muet">${t}</p>${plus ? `<p class="petit">${plus}</p>` : ""}</div>`;
  if (location.hash !== ici) return;
  const VIDES = { "en-cours": "Aucune prestation en cours.", "a-venir": "Aucune prestation à venir.", passees: "Aucune prestation passée.", annulees: "Aucune prestation annulée." };
  vue.innerHTML = mode === "biens" ? `<section class="bloc"><div class="etroit">
    ${titre("Mes biens")}
    <p class="petit" style="margin-top:0">Logements, voitures, camping-cars, bateaux : enregistrez-les une fois, ils sont proposés automatiquement pour les bonnes prestations.</p>
    <nav class="onglets-biens" aria-label="${esc(tr("Catégories de biens"))}">${CATEGORIES_BIEN.map(([c, nomCat, ico]) => { const n = biens.filter(l => categorieBien(l) === c).length;
      return `<button type="button" class="${c === ongletBiens ? "actif" : ""}" data-onglet-biens="${c}">${icone(ico)}<span>${tr({ logement: "Logements", local: "Locaux", vehicule: "Voitures", loisirs: "Camping-cars", bateau: "Bateaux" }[c])}</span>${n ? `<em>${n}</em>` : ""}</button>`; }).join("")}</nav>
    ${(() => { const liste = biens.filter(l => categorieBien(l) === ongletBiens);
      return liste.length ? liste.map(l => { const c = ongletBiens, ok = bienConfigure(l); return `<div class="carte ligne-compte bien-particulier${ok ? "" : " bien-a-configurer"}">${icone(iconeBien(l), { tuile: true })}
      <div class="corps"><b>${esc(nomDuBien(l))}</b>${ok ? "" : ` <span class="tampon orange">${tr("À configurer")}</span>`}<div class="petit">${c === "bateau" ? esc([l.port, l.place].filter(Boolean).join(", ") || l.ville) : `${esc(l.rue)}, ${esc(l.codePostal)} ${esc(l.ville)}`}${l.immatriculation ? ` · ${esc(l.immatriculation)}` : ""}${c === "logement" ? `${l.surface ? ` · ${l.surface} m²` : ""}${l.chambres ? ` · ${l.chambres} ${tr("ch.")}` : ""}${l.sdb ? ` · ${l.sdb} ${tr("sdb")}` : ""}` : ["loisirs", "bateau"].includes(c) && l.surface ? ` · ${l.surface} m` : ""}
        ${ok ? "" : `<p class="petit bien-manques">${tr("Avant de réserver, complétez :")} ${manquesBien(l).map(x => tr(x)).join(", ")}.</p>`}
        <div class="actions-bien">${ok ? `<button type="button" class="bouton petit" data-reserver-bien="${esc(l.id)}">${tr("Réserver")}</button>`
          : `<button type="button" class="bouton petit" data-modifier-bien="${esc(l.id)}">${tr("Configurer pour réserver")}</button>`}
          <details class="plus-bien"><summary class="bouton secondaire petit">${tr("Plus")} <span aria-hidden="true">▾</span></summary><div class="plus-bien-menu">
          <button type="button" data-besoin-bien="${esc(l.id)}">${icone("instantane")} ${tr("Décrire un besoin")}</button>
          <button type="button" data-modifier-bien="${esc(l.id)}">${tr("Modifier")}</button>
          ${c === "logement" ? `<button type="button" data-badge-bien="${esc(l.id)}">${tr("Badge « Logement contrôlé »")}</button>` : ""}
          <button type="button" class="plus-bien-retirer" data-retirer-bien="${esc(l.id)}">${tr("Retirer")}</button></div></details></div><div data-zone-badge></div>${c === "logement" ? editeurTemoins(l) : ""}</div></div></div>`; }).join("")
        : vide({ logement: "Aucun logement enregistré.", local: "Aucun local enregistré.", vehicule: "Aucune voiture enregistrée.", loisirs: "Aucun van, camping-car ou caravane enregistré.", bateau: "Aucun bateau enregistré." }[ongletBiens],
          "Enregistrez-le une fois : il sera proposé automatiquement pour les bonnes prestations."); })()}
    <details class="carte" style="margin-top:12px" id="ajout-bien"><summary style="cursor:pointer;font-weight:700" id="titre-form-bien">＋ ${tr({ logement: "Ajouter un logement", local: "Ajouter un local", vehicule: "Ajouter une voiture", loisirs: "Ajouter un van, un camping-car ou une caravane", bateau: "Ajouter un bateau" }[ongletBiens])}</summary>
      <form id="form-bien" novalidate style="margin-top:12px">
        <label class="champ">Nom (facultatif)<input name="nom" maxlength="60"></label>
        <label class="champ">Type<select name="type"></select></label>
        <div data-pour="vehicule loisirs bateau"><label class="champ"><span data-libelle-immat>Immatriculation (facultatif)</span><input name="immatriculation" maxlength="20" autocomplete="off" style="text-transform:uppercase"></label></div>
        <div data-pour="loisirs bateau"><label class="champ" data-libelle-longueur>Longueur (m)<input name="longueur" type="number" min="3" max="40" step="0.5"></label></div>
        <div data-pour="bateau"><div class="grille-2"><label class="champ">Port<input name="port" maxlength="80"></label>
          <label class="champ">Ponton et place<input name="place" maxlength="60"></label></div>
          <label class="champ">Accès au ponton (badge, code)<input name="accesPonton" maxlength="120"></label></div>
        <label class="champ" data-libelle-adresse>Adresse<input name="rue" maxlength="200" autocomplete="street-address"></label>
        <div class="grille-2"><label class="champ">Code postal<input name="codePostal" inputmode="numeric" maxlength="5" autocomplete="postal-code"></label>
          <label class="champ">Ville<input name="ville" maxlength="100" autocomplete="address-level2"></label></div>
        <div data-pour="logement local"><div class="grille-3"><label class="champ">Surface (m²)<input name="surface" type="number" inputmode="numeric" min="5" max="100000" required></label>
          <label class="champ" data-pour="logement">Chambres<input name="chambres" type="number" inputmode="numeric" min="0" max="20" required></label>
          <label class="champ" data-pour="logement">Salles de bain<input name="sdb" type="number" inputmode="numeric" min="0" max="10" required></label></div></div>
        <div data-pour="logement"><div class="grille-2"><label class="champ">${tr("Cuisine")}<select name="cuisine" required><option value="">${tr("Choisissez")}</option>
            ${CUISINES.map(([v, t]) => `<option value="${v}">${tr(t)}</option>`).join("")}</select></label>
          <label class="champ" data-champ-nbcuisines>${tr("Nombre de cuisines")}<input name="nbCuisines" type="number" inputmode="numeric" min="1" max="5" required></label></div>
          <label class="champ">${tr("Usage du logement")}<select name="usage" required><option value="">${tr("Choisissez")}</option>
            ${USAGES_LOGEMENT.map(([v, t]) => `<option value="${v}">${tr(t)}</option>`).join("")}</select></label>
          <div data-bloc-calendriers hidden><p class="petit" style="margin:2px 0 6px">${tr("Facultatif : reliez le calendrier de l'annonce. Les ménages entre deux voyageurs pourront être programmés d'après les départs.")}</p>
            ${SOURCES_CALENDRIER.map(([id, nom]) => `<label class="champ">${tr("Lien du calendrier")} ${nom}<input name="cal_${id}" type="url" inputmode="url" maxlength="600" placeholder="https://…ics"></label>`).join("")}
            <details class="aide-ical petit"><summary>${tr("Où trouver le lien de mon calendrier ?")}</summary>
              <p><b>Airbnb</b> : ${tr("Annonces › votre annonce › Disponibilités › Synchroniser les calendriers › Exporter le calendrier. Copiez le lien.")}</p>
              <p><b>Booking.com</b> : ${tr("Extranet › Tarifs et disponibilités › Synchronisation des calendriers › Exporter le calendrier. Copiez le lien.")}</p>
              <p>${tr("Le lien se termine souvent par « .ics ». Il ne donne accès qu'aux dates, jamais aux coordonnées de vos voyageurs.")}</p></details></div></div>
        <fieldset class="demande-type"><legend>${tr("Votre demande type")}</legend>
          <p class="petit" style="margin:0 0 8px">${tr("Le ménage que vous demandez d'habitude pour ce bien : il sera prérempli à chaque réservation, et modifiable.")}</p>
          <label class="champ">${tr("Ménage habituel")}<select name="dtRubrique" required></select></label>
          <label class="champ" data-champ-occasion>${tr("Type de ménage")}<select name="dtOccasion" required><option value="">${tr("Choisissez")}</option>
            ${(rubrique("home")?.occasions || []).map(o => `<option value="${o.id}">${tr(o.nom)}</option>`).join("")}</select></label>
          <label class="champ">${tr("Fréquence souhaitée")}<select name="dtFrequence" required><option value="">${tr("Choisissez")}</option>
            ${FREQUENCES_BIEN.map(([v, t]) => `<option value="${v}">${tr(t)}</option>`).join("")}</select></label></fieldset>
        <p class="erreur" id="erreur-bien"></p>
        <button class="bouton plein" type="submit">Enregistrer ce bien</button></form></details>
    ${biens.length ? `<p style="margin-top:18px"><button type="button" class="lien-bouton" style="color:var(--erreur);padding:0" id="oublier">Oublier mes informations sur cet appareil</button></p>` : ""}
  </div></section>` : `<section class="bloc"><div class="etroit">
    ${titre("Mes réservations")}
    <a class="bouton plein" href="#/reserver" data-choisir-prestation style="margin-bottom:10px">＋ Nouvelle demande</a>
    ${s ? "" : `<div class="note" style="margin:8px 0 6px"><span>Créez votre compte pour retrouver vos biens et vos prestations sur tous vos appareils et dans l'application. <a href="#/compte/creer">Créer mon compte</a> · <a href="#/compte">Se connecter</a></span></div>`}
    <nav class="onglets-compte onglets-demandes" aria-label="Mes prestations">${ONGLETS_DEMANDES.map(([id, nom, ico]) => `<a href="#/mes-demandes/${id}" class="${id === actif ? "actif" : ""}" ${id === actif ? 'aria-current="page"' : ""}>${icone(ico)}<span>${nom}</span>${parOnglet[id].length ? `<em>${parOnglet[id].length}</em>` : ""}</a>`).join("")}</nav>
    ${s ? `<p class="petit direct"><i></i>Mis à jour en temps réel</p>` : ""}
    ${parOnglet[actif].length ? `<div class="liste-demandes-cartes">${parOnglet[actif].map(carte).join("")}</div>${tableauDemandes(parOnglet[actif], biens)}` : vide(VIDES[actif], actif === "a-venir" ? OUVERTURE : "")}
    ${s ? "" : `<p class="petit" style="margin-top:18px">Vous avez réservé depuis un autre appareil ? Ouvrez le lien de suivi reçu après la réservation : la demande s'ajoutera ici.</p>`}
  </div></section>`;
  traduire(vue);
  if (mode === "demandes") brancherTableauDemandes(vue, parOnglet[actif], biens);
  // Temps réel : la page se redessine dès qu'une demande change (prise en charge, en route, arrivée…).
  arreterEcouteDemandes();
  if (mode === "demandes" && s) {
    let attente = null;
    ecouterDemandes(() => { clearTimeout(attente); attente = setTimeout(() => { if (location.hash.startsWith("#/mes-demandes")) pageMesPrestations(vue, "demandes", actif); }, 400); })
      .then(arret => { if (location.hash.startsWith("#/mes-demandes")) arretEcoute = arret; else arret(); });
  }
  if (mode !== "biens") return;
  const f = vue.querySelector("#form-bien");
  // Catégorie du bien : type, champs et libellés propres (logement, voiture, camping-car, bateau).
  let categorie = "logement";
  const LIBELLE_ADRESSE = { logement: "Adresse", local: "Adresse", vehicule: "Lieu de stationnement", loisirs: "Lieu de stationnement", bateau: "Adresse du port" };
  const choisirCategorie = (c, garder = false) => {
    categorie = c;
    vue.querySelectorAll("[data-pour]").forEach(d => { d.hidden = !d.dataset.pour.split(" ").includes(c); });
    f.querySelector("[data-libelle-immat]").textContent = tr(c === "vehicule" ? "Immatriculation" : "Immatriculation (facultatif)");
    remplirMenages();
    const types = typesDeCategorie(c);
    f.type.innerHTML = types.map(t => `<option value="${t.id}">${esc(tr(t.nom))}</option>`).join("");
    f.querySelector("[data-libelle-adresse]").firstChild.textContent = tr(LIBELLE_ADRESSE[c]);
    f.nom.placeholder = tr({ logement: "Ex. : Appartement du centre", local: "Ex. : Agence du port, Camping des Pins", vehicule: "Ex. : Clio grise", loisirs: "Ex. : Fourgon Hymer", bateau: "Ex. : Jeanneau Sun Odyssey « Belle Bleue »" }[c]);
    if (!garder) { f.type.value = c === "logement" ? "appartement" : types[0].id; defauts(); f.longueur.value = c === "bateau" ? 10 : c === "loisirs" ? 7 : ""; }
  };
  // 28/12/2026 (Vincent) : le client saisit lui-même surface, chambres et salles de bain ; le type ne sert plus qu'à proposer un exemple.
  const defauts = () => { if (categorie !== "logement") return; const t = TYPES_LOGEMENT.find(x => x.id === f.type.value); if (!t) return;
    f.surface.placeholder = `${tr("Ex. :")} ${t.surface}`; f.chambres.placeholder = `${tr("Ex. :")} ${t.chambres}`; f.sdb.placeholder = `${tr("Ex. :")} ${t.sdb}`; };
  const remplirMenages = (garder = f.dtRubrique.value) => { const ids = rubriquesDuBien({ categorie: categorie === "logement" ? undefined : categorie });
    f.dtRubrique.innerHTML = `<option value="">${tr("Choisissez")}</option>` + ids.map(id => `<option value="${id}">${esc(tr(rubrique(id)?.nom || id))}</option>`).join("");
    if (ids.includes(garder)) f.dtRubrique.value = garder; majChampsConfig(); };
  const majChampsConfig = () => { f.querySelector("[data-champ-occasion]").hidden = f.dtRubrique.value !== "home";
    f.querySelector("[data-champ-nbcuisines]").hidden = f.cuisine.value === "aucune";
    f.querySelector("[data-bloc-calendriers]").hidden = !(categorie === "logement" && f.usage.value === "courte"); };
  f.dtRubrique.onchange = f.cuisine.onchange = majChampsConfig;
  f.usage.onchange = () => { if (f.usage.value === "courte" && !f.dtRubrique.value) f.dtRubrique.value = "rental"; majChampsConfig(); };
  vue.querySelectorAll("[data-onglet-biens]").forEach(x => x.onclick = () => { ongletBiens = x.dataset.ongletBiens; pageMesPrestations(vue, "biens"); });
  f.type.onchange = defauts;
  choisirCategorie(ongletBiens);
  const ongletOuvert = vue.querySelector(".onglets-biens .actif"); if (ongletOuvert) ongletOuvert.parentElement.scrollLeft = ongletOuvert.offsetLeft - ongletOuvert.parentElement.offsetWidth / 2 + ongletOuvert.offsetWidth / 2;
  f.onsubmit = async e => {
    e.preventDefault();
    const err = vue.querySelector("#erreur-bien");
    const cals = calendriersValables(SOURCES_CALENDRIER.map(([id]) => ({ source: id, url: f["cal_" + id].value })));
    if (categorie === "logement" && f.usage.value === "courte" && cals.some(c => !lienCalendrierOk(c.url))) { err.textContent = tr("Collez le lien complet du calendrier (il commence par https://)."); return; }
    const ancien = biens.find(x => x.id === f.dataset.modifier) || {};
    const commun = { ...ancien, id: ancien.id || "l" + Date.now(), nom: f.nom.value.trim(), rue: f.rue.value.trim(), codePostal: f.codePostal.value.trim(), ville: f.ville.value.trim(),
      accueil: ancien.accueil || "PRESENT", tiersNom: ancien.tiersNom || "", tiersTel: ancien.tiersTel || "", boiteEmplacement: ancien.boiteEmplacement || "", aCompleter: undefined,
      demandeType: { rubriqueId: f.dtRubrique.value, occasion: f.dtRubrique.value === "home" ? f.dtOccasion.value : "", frequence: f.dtFrequence.value },
      configureLe: new Date().toISOString() };
    const nb = v => v.trim() === "" ? null : Number(v);
    let bien;
    ongletBiens = categorie;
    if (categorie === "local") bien = { ...commun, categorie: "local", typeLocal: f.type.value, surface: nb(f.surface.value) };
    else if (categorie === "logement") {
      const t = TYPES_LOGEMENT.find(x => x.id === f.type.value);
      bien = { ...commun, categorie: undefined, typeLogementId: t.id, surface: nb(f.surface.value), chambres: nb(f.chambres.value), sdb: nb(f.sdb.value), niveaux: t.niveaux,
        cuisine: f.cuisine.value, nbCuisines: f.cuisine.value === "aucune" ? 0 : nb(f.nbCuisines.value), usage: f.usage.value,
        calendriers: f.usage.value === "courte" ? [...(ancien.calendriers || []).filter(c => !SOURCES_CALENDRIER.some(s => s[0] === c.source)), ...cals] : (ancien.calendriers || []) };
    } else bien = { ...commun, categorie, typeLieuId: f.type.value, immatriculation: f.immatriculation.value.trim().toUpperCase(),
      ...(categorie !== "vehicule" ? { surface: Math.max(3, Math.min(40, Math.round(Number(f.longueur.value) || 0))) || (categorie === "bateau" ? 10 : 7) } : {}),
      ...(categorie === "bateau" ? { port: f.port.value.trim(), place: f.place.value.trim(), accesPonton: f.accesPonton.value.trim() } : {}) };
    // Rien ne manque, sinon le bien n'est pas enregistré (28/12/2026 : on ne réserve que sur un bien configuré par le client).
    const manque = manquesBien(bien);
    if (manque.length) { err.textContent = `${tr("À compléter :")} ${manque.map(x => tr(x)).join(", ")}.`; return; }
    await enregistrerBien(bien).catch(() => null);
    // Configuration demandée par la réservation : on y retourne, avec ce bien.
    let retour = null; try { retour = sessionStorage.getItem("cleaneroo-retour-reservation"); sessionStorage.removeItem("cleaneroo-retour-reservation"); } catch { /* rien */ }
    if (retour) { const { reprendreReservationAvec } = await import("./reserver.js"); reprendreReservationAvec(bien.id); return; }
    pageMesPrestations(vue, "biens");
  };
  // Modifier un bien : le formulaire se remplit avec ses informations.
  vue.querySelectorAll("[data-modifier-bien]").forEach(b => b.onclick = () => {
    const l = biens.find(x => x.id === b.dataset.modifierBien); if (!l) return;
    choisirCategorie(categorieBien(l), true);
    f.dataset.modifier = l.id; f.nom.value = l.nom || ""; f.type.value = categorieBien(l) === "logement" ? l.typeLogementId || "appartement" : categorieBien(l) === "local" ? l.typeLocal || "bureaux" : l.typeLieuId || f.type.options[0].value;
    f.rue.value = l.rue || ""; f.codePostal.value = l.codePostal || ""; f.ville.value = l.ville || "";
    f.surface.value = categorieBien(l) === "logement" || categorieBien(l) === "local" ? l.surface ?? "" : ""; f.chambres.value = l.chambres ?? ""; f.sdb.value = l.sdb ?? "";
    f.cuisine.value = l.cuisine || ""; f.nbCuisines.value = l.nbCuisines || ""; f.usage.value = l.usage || "";
    SOURCES_CALENDRIER.forEach(([id]) => { f["cal_" + id].value = (l.calendriers || []).find(c => c.source === id)?.url || ""; });
    remplirMenages(l.demandeType?.rubriqueId || ""); f.dtOccasion.value = l.demandeType?.occasion || ""; f.dtFrequence.value = l.demandeType?.frequence || "";
    majChampsConfig();
    f.immatriculation.value = l.immatriculation || ""; f.longueur.value = categorieBien(l) === "logement" ? "" : l.surface || ""; f.port.value = l.port || ""; f.place.value = l.place || ""; f.accesPonton.value = l.accesPonton || "";
    vue.querySelector("#titre-form-bien").textContent = `${tr("Modifier")} · ${nomDuBien(l)}`;
    f.querySelector("[type=submit]").textContent = tr("Enregistrer les modifications");
    const d = vue.querySelector("#ajout-bien"); d.open = true; d.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  vue.querySelectorAll("[data-reserver-bien]").forEach(b => b.onclick = () => reserverPourLogement(b.dataset.reserverBien));
  // Menu « Plus » d'un bien : se referme après un choix ou un clic ailleurs.
  vue.addEventListener("click", e => { vue.querySelectorAll(".plus-bien[open]").forEach(d => { if (!d.contains(e.target) || e.target.closest(".plus-bien-menu button")) d.open = false; }); });
  // Cleaneroo AI pour un bien : l'assistant s'ouvre avec ce bien, sa proposition reprend son adresse à la réservation.
  vue.querySelectorAll("[data-besoin-bien]").forEach(b => b.onclick = () => {
    const l = biens.find(x => x.id === b.dataset.besoinBien);
    import("./assistant-ia.js").then(m => m.ouvrirAssistantIA(l ? `${nomLogement(l)} : ` : "", { nouveau: true, bien: l?.id || "" })).catch(() => null);
  });
  // Arrivée depuis la réservation ou « Réserver » sur un bien à configurer (28/12/2026) : le formulaire s'ouvre sur le bon bien.
  { let demande = null; try { demande = JSON.parse(sessionStorage.getItem("cleaneroo-configurer-bien") || "null"); } catch { /* rien */ }
    const viser = demande && (biens.find(x => x.id === demande.id) ? categorieBien(biens.find(x => x.id === demande.id)) : demande.categorie);
    if (demande && viser && viser !== ongletBiens && CATEGORIES_BIEN.some(c => c[0] === viser)) { ongletBiens = viser; return pageMesPrestations(vue, "biens"); }
    if (demande) { try { sessionStorage.removeItem("cleaneroo-configurer-bien"); } catch { /* rien */ }
      const bouton = demande.id && vue.querySelector(`[data-modifier-bien="${CSS.escape(demande.id)}"]`);
      if (bouton) bouton.click(); else { const d = vue.querySelector("#ajout-bien"); d.open = true; setTimeout(() => d.scrollIntoView({ behavior: "smooth", block: "start" }), 50); } } }
  brancherBadges(vue);
  brancherTemoins(vue, biens, () => pageMesPrestations(vue, "biens"));
  vue.querySelectorAll("[data-retirer-bien]").forEach(b => b.onclick = async () => {
    if (!confirm(tr("Retirer ce bien ?"))) return;
    await supprimerBien(b.dataset.retirerBien).catch(() => null);
    pageMesPrestations(vue, "biens");
  });
  vue.querySelector("#oublier")?.addEventListener("click", () => {
    if (!confirm(tr("Effacer vos coordonnées et vos biens de cet appareil ? Ceux de votre compte sont conservés."))) return;
    oublierMesInformations();
    pageMesPrestations(vue, "biens");
  });
}

/** « Comment avez-vous connu Cleaneroo ? » à l'inscription des clients (24/12/2026, Vincent ; valeurs : REGLES.CONNU_PAR). */
function champConnuPar() {
  return `<label class="champ">${tr("Comment avez-vous connu Cleaneroo ?")}<select name="connuPar" required>
      <option value="">${tr("Choisissez une réponse")}</option>
      ${REGLES.CONNU_PAR.map(([v, t]) => `<option value="${v}">${tr(REGLES.CONNU_PAR_CLIENT[v] || t)}</option>`).join("")}</select></label>
    <label class="champ" data-connu-precision hidden>${tr("Précisez")}<input name="connuPrecision" maxlength="${REGLES.CONNU_PAR_PRECISION_MAX}" autocomplete="off"></label>`;
}
