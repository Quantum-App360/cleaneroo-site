// Dossier Cleaner complet (12 novembre 2026, repris de l'appli iPhone de Vincent) : contrat de prestataire signé, mission test
// rémunérée, activités couvertes par la RC Pro, fin de validité des documents, « Ce que je peux recevoir, et ce qui me manque ».
// Même écran dans l'appli (Dossier.kt). Base : outils/base-dossier-complet.sql.
import { icone } from "./icones.js";
import { supabase } from "./donnees.js";
import { REGLES, euros, formationsExigees, formationsConseillees } from "./regles.js";
import { RUBRIQUES } from "./catalogue.js";
import { tr, traduire } from "./langue.js";
import { esc } from "./commun.js";
import { zoneSignature } from "./signature.js";

export const CONTRAT_VERSION = "2026-12-f";   // 21/12/2026 (Vincent) : offre de lancement jusqu'au 28 février 2027, « Cleaner » partout,
// commission client fidèle dans le contrat (à partir de la 3e mission, 15 % / 9 %), paiement décrit pareil que les conditions générales,
// 3 avertissements autorisés sur 12 mois (compte désactivé au 4e). Même valeur en base : outils/base-conditions-21-decembre.sql.
// Version précédente 2026-12-e   // 10/12/2026 (Michael) : le Cleaner accepte ou laisse au prix fixé, frais de trajet soumis au client, responsabilité sociale L7342 détaillée
// Version précédente 2026-12-d   // 26/11/2026 : première mission accompagnée (payée par le client, 0 % de commission) au lieu de la mission test payée par Cleaneroo
// Version précédente 2026-12-c   // 26/11/2026 : paiement encaissé via Stripe et reversé après validation (frais Stripe de la prestation
// à la charge du Cleaner), plus de réserve de garantie (retenue plafonnée), certificats légaux seuls obligatoires, annexe des exigences.
// Même valeur en base : contrat_version_actuelle() (outils/base-contrat-2026-12-c.sql).
/** Contrat de prestataire (texte affiché et signé ; version CONTRAT_VERSION). Valeurs {entre accolades} tirées de REGLES.
 *  Relecture juridique : CONTRAT_CLEANEUR_RELECTURE.md (dépôt de l'appli). Même texte dans l'appli (Dossier.kt). */
export const CONTRAT = [
  ["Parties et objet", "Ce contrat est conclu entre {partieCleaneroo}, qui exploite la plateforme de mise en relation cleaneroo.fr et l'application Cleaneroo, et le Cleaner, professionnel indépendant immatriculé (micro-entreprise ou société). Cleaneroo met le Cleaner en relation avec des clients (particuliers, conciergeries, entreprises) et lui fournit les outils de la plateforme. Chaque prestation est conclue directement entre le client et le Cleaner, qui la réalise en son nom et sous sa responsabilité ; Cleaneroo n'est pas l'employeur du Cleaner."],
  ["Indépendance du Cleaner", "Le Cleaner travaille en toute indépendance : il choisit librement s'il se rend disponible, quand, où et pour quelles missions, sans minimum d'activité ni exclusivité. Refuser une mission ou ne pas répondre n'entraîne aucune sanction. Il peut travailler pour d'autres plateformes et pour ses propres clients, et organise lui-même son travail, son matériel, ses produits et ses déplacements, dans le respect de la sécurité et de la description de la réservation. Rien dans ce contrat ne crée de lien de subordination."],
  ["Conditions pour recevoir des missions", "Pour recevoir des missions, le Cleaner fournit et tient à jour : pièce d'identité, justificatif d'immatriculation (SIRET), attestation de vigilance URSSAF de moins de 6 mois et attestation d'assurance responsabilité civile professionnelle couvrant les activités qu'il exerce. Les prestations pour lesquelles la réglementation impose un certificat (Certibiocide pour la lutte contre les nuisibles et pour la désinfection) ne lui sont proposées qu'avec ce certificat en cours de validité. Les modules de formation et les guides de Cleaneroo sont gratuits et facultatifs : ce sont des conseils de méthode et de sécurité, jamais une condition pour recevoir des missions. Le Cleaner reste seul juge de ses compétences et de sa sécurité : il n'accepte une mission que s'il peut la réaliser en sécurité et si son assurance la couvre, notamment pour le travail en hauteur. Un document expiré suspend seulement les missions qui en dépendent, jusqu'à sa mise à jour. Les exigences de chaque prestation figurent en annexe."],
  ["Première mission accompagnée", "Avant l'activation complète, le Cleaner réalise une première mission accompagnée : une vraie mission chez un particulier, non urgente, payée par le client au prix normal. Cleaneroo n'y prend aucune commission : le Cleaner touche 100 % du prix. Une seule mission à la fois tant qu'elle n'est pas réussie. Elle est réussie si le client laisse un avis d'au moins 4/5 ; sinon, Cleaneroo décide au vu des photos et du compte rendu, et peut demander une nouvelle mission accompagnée."],
  ["Missions et engagement", "Les missions compatibles avec les prestations, la zone, les qualifications et les disponibilités du Cleaner lui sont proposées. Cleaneroo fixe le prix de chaque mission d'après la description faite par le client ; le Cleaner ne le modifie pas. Il accepte la mission à ce prix ou il la laisse : refuser une mission ou ne pas répondre n'entraîne aucune sanction, ni sur son niveau, ni sur son classement, ni sur son accès aux missions. Il choisit son heure d'arrivée dans la plage horaire du client. S'il le souhaite, il peut demander au client des frais de trajet ({fraisMax} € au plus) : le client les accepte ou non ; tant qu'il ne les a pas acceptés, la mission reste ouverte aux autres Cleaners, et un Cleaner qui l'accepte sans frais de trajet est confirmé en priorité. Une mission acceptée engage le Cleaner envers le client : il la réalise lui-même ou, s'il ne le peut plus, utilise la fonction de remplacement, qui la confie à un autre Cleaner validé. Il ne peut pas la confier à une personne non validée par Cleaneroo."],
  ["Réalisation et preuves", "Le Cleaner réalise la prestation décrite dans la réservation avec soin, selon les règles de l'art, les consignes du client et les règles de sécurité. Pour informer le client et prévenir les litiges, l'application enregistre les étapes de la mission (départ, arrivée, début, fin), les photos avant et après, le compte rendu et, le jour de la mission, une photo du Cleaner qui permet au client de reconnaître la personne réservée. Le Cleaner prévient le client de tout retard depuis l'application ; au-delà de {retardTolere} min, le client peut annuler sans frais. Les fiches et formations de Cleaneroo sont des conseils de méthode et de sécurité, pas des directives sur l'organisation de son travail."],
  ["Accès impossible et client absent", "Si le Cleaner ne peut pas entrer dans le logement ou si le client est absent, il le signale depuis l'application ; après {attente} min d'attente, il peut repartir et reçoit une indemnité de {indemnitePct} % du prix de la mission (entre {indemniteMin} € et {indemniteMax} €), payée par le client."],
  ["Prix, commission et formules", "Le prix de chaque mission est affiché avant son acceptation; il ne change pas, sauf frais de trajet demandés par le Cleaner et acceptés par le client, qui lui reviennent entièrement. En contrepartie de la mise en relation et des services de la plateforme, Cleaneroo perçoit une commission sur l'estimation initiale de la réservation : {commissionGratuit} % en formule Gratuite, {commissionPro} % en formule Pro (abonnement de {abonnementPro} par mois, sans engagement, résiliable depuis l'espace du Cleaner). À partir de la {fideliteN}e mission réalisée pour un même client, la commission passe à {commissionFideliteGratuit} % en formule Gratuite et {commissionFidelitePro} % en formule Pro. Sur une mission de renfort (mission remise en urgence après l'annulation tardive ou l'absence d'un autre Cleaner), Cleaneroo ne prélève aucune commission. Les pourboires reviennent en totalité au Cleaner."],
  ["Paiement par le client et commission", "Le client paie le prix de la prestation en ligne, au moment de la réservation, par l'intermédiaire de Stripe, prestataire de services de paiement agréé. Le paiement est encaissé par Cleaneroo par l'intermédiaire de Stripe et conservé jusqu'à la validation de la prestation par le client ou, sans réclamation, automatiquement {validationAuto} h après sa fin. Il est alors reversé sur le compte de versement Stripe du Cleaner, ouvert à son nom lors de son inscription, déduction faite de la commission de Cleaneroo (article « Prix, commission et formules »), des frais de traitement du paiement de la prestation facturés par Stripe ({fraisStripe} par paiement, tarif des cartes européennes standard, susceptible d'évoluer avec le tarif de Stripe) et, le cas échéant, des indemnités prévues à l'article « Annulations et fiabilité ». Les pourboires lui sont reversés en totalité. Les virements sur son compte bancaire ont lieu chaque vendredi pour les missions validées jusqu'au mercredi minuit. En cas d'annulation, le client est remboursé selon les conditions d'annulation. En cas de contestation de paiement par le client auprès de sa banque, Cleaneroo fournit les preuves de la prestation (étapes horodatées, photos, compte rendu signé) pour la contester ; si la contestation aboutit parce que la prestation n'a pas été réalisée ou pas conforme, le montant correspondant peut être retenu sur les versements suivants du Cleaner, dans les conditions de l'article « Annulations et fiabilité »."],

  ["Mandat de facturation", "Le Cleaner donne mandat à Cleaneroo d'établir et d'envoyer en son nom et pour son compte les factures de ses prestations (article 289 du Code général des impôts). Chaque facture indique qu'elle est émise par Cleaneroo au nom et pour le compte du Cleaner et porte ses mentions légales, dont « TVA non applicable, art. 293 B du CGI » tant qu'il bénéficie de la franchise ; il prévient Cleaneroo sans délai s'il la perd. Les factures sont disponibles dans son espace : il peut les contester sous 15 jours, à défaut elles sont réputées acceptées. Le Cleaner reste responsable de ses obligations fiscales. Le mandat prend fin avec le contrat."],
  ["Annulations et fiabilité", "Le Cleaner peut annuler sans frais plus de 24 h avant la mission. À moins de 24 h : indemnité de {penalite24} € et un avertissement. À moins de 2 h, ou en cas d'absence : indemnité de {penalite2} €, ou {penalite2Pct} % du prix si c'est plus, et un avertissement. Ces indemnités reviennent à Cleaneroo : elles compensent la commission à laquelle Cleaneroo renonce sur la mission de renfort qui remplace la mission annulée (le Cleaner qui la réalise garde tout le prix, hors frais de paiement). Elles ne sont pas une sanction de Cleaneroo envers le Cleaner, mais le coût du remplacement en urgence. Elles sont retenues sur les versements suivants du Cleaner, au plus {retenueMax} % de chaque versement, pour qu'il ne reste jamais sans rémunération ; chaque retenue est indiquée dans son espace. Si aucun versement n'intervient dans les 60 jours, Cleaneroo peut lui demander de payer le reste. Un cas de force majeure ou un motif grave justifié (maladie, accident, urgence familiale) dans les 72 h annule l'indemnité et l'avertissement ; une somme déjà retenue lui est alors reversée. Au-delà de {avertissementsMax} avertissements sur 12 mois, le compte est désactivé dans les conditions de l'article « Suspension et fin du contrat »."],
  ["Avis, niveaux et classement", "Après chaque mission, le client et le Cleaner peuvent se noter ; les deux avis sont publiés ensemble. Les missions proposées au Cleaner et leur ordre dépendent principalement : de la compatibilité (prestations, qualifications, distance, disponibilités) ; de la formule (en formule Pro, les missions apparaissent {prioritePro} min plus tôt) ; du niveau (Cleaner, Confirmé, Expert, Élite, selon le nombre de missions et la note moyenne : les niveaux supérieurs voient certaines missions quelques minutes plus tôt) ; des favoris du client ; d'une mission de renfort réalisée dans les dernières 24 h (quelques minutes d'avance) ; du taux d'annulation et des avertissements en cours. Certaines missions (entreprises, conciergeries) sont réservées selon la formule et le niveau, comme indiqué dans l'espace du Cleaner. Le Cleaner peut signaler un avis abusif, que Cleaneroo retire s'il ne respecte pas ses règles."],
  ["Responsabilité, assurance et garantie", "Le Cleaner est responsable de l'exécution de ses prestations et des dommages qu'il cause ; il est assuré en responsabilité civile professionnelle pour chaque activité exercée. Cleaneroo, intermédiaire, ne répond pas de l'exécution des prestations. Cleaneroo n'indemnise pas les dommages : le Cleaner déclare tout dommage qu'il cause à son assureur RC Pro, à qui Cleaneroo fournit, à sa demande ou à celle du client, le dossier de preuves de la mission (photos horodatées, compte rendu, signatures). Les frais facturés par le médiateur de la consommation sont pris en charge par Cleaneroo, sauf faute du Cleaner établie à l'issue de la procédure de contestation de l'article « Suspension et fin du contrat » ; ils sont alors retenus sur ses prochains versements, dans les conditions de l'article « Annulations et fiabilité »."],
  ["Confidentialité et clients", "Le Cleaner garde strictement confidentielles les informations des clients (identité, adresse, codes, clés, guide d'accès, consignes, photos) et ne les utilise que pour la mission ; il ne conserve aucune copie des codes et remet les clés selon les consignes. Pendant 12 mois après sa dernière mission avec un client, il ne démarche pas ce client en dehors de la plateforme avec les coordonnées obtenues par Cleaneroo. L'obligation de confidentialité des codes, des clés, des adresses et des consignes continue sans limite de durée après la fin du contrat."],
  ["Données personnelles", "Cleaneroo traite les données du Cleaner (identité, documents, coordonnées, position pendant le trajet et l'arrivée seulement, photo du jour, photos et comptes rendus de mission, avis, versements) pour gérer son compte, la mise en relation, la sécurité des clients, la facturation et ses obligations légales. Les données sont conservées pendant le contrat puis selon les durées légales (factures : 10 ans). Le Cleaner peut exercer ses droits d'accès, de rectification, d'effacement, d'opposition et de portabilité à contact@cleaneroo.fr et saisir la CNIL. Les photos de mission ne servent qu'au client, à la preuve et aux litiges, jamais à la publicité sans son accord."],
  ["Obligations sociales et fiscales", "Le Cleaner déclare lui-même son chiffre d'affaires et paie ses cotisations et impôts. Comme le prévoit l'article 242 bis du Code général des impôts, Cleaneroo l'informe de ses obligations fiscales et sociales et lui envoie chaque année, avant le 31 janvier, le récapitulatif des sommes perçues ; elle déclare aussi ces sommes à l'administration fiscale."],
  ["Responsabilité sociale de Cleaneroo", "Cleaneroo fixe le prix des prestations : elle assume donc la responsabilité sociale prévue par les articles L7342-1 et suivants du Code du travail. Lorsque le chiffre d'affaires réalisé par le Cleaner sur la plateforme au cours d'une année atteint au moins {seuilPass} % du plafond annuel de la sécurité sociale : Cleaneroo prend en charge sa cotisation à une assurance couvrant les accidents du travail (assurance volontaire de la sécurité sociale, ou contrat collectif aux garanties au moins équivalentes), dans la limite prévue par la loi ; elle prend en charge sa contribution à la formation professionnelle ; s'il demande une validation des acquis de l'expérience ou suit une formation, Cleaneroo en prend en charge les frais et l'indemnise dans les conditions prévues par la loi. Quel que soit son chiffre d'affaires : un refus concerté de fournir ses services pour défendre des revendications professionnelles ne peut engager sa responsabilité contractuelle, ni justifier une rupture du contrat ou une pénalité, sauf abus ; le Cleaner peut constituer une organisation syndicale, y adhérer et faire valoir par elle ses intérêts collectifs. Le seuil applicable et les droits du Cleaner lui sont rappelés dans son espace."],
  ["Suspension et fin du contrat", "Le Cleaner peut mettre fin au contrat à tout moment depuis son compte ; il réalise ou fait remplacer les missions déjà acceptées. Cleaneroo peut, en indiquant le motif par écrit : désactiver immédiatement le compte en cas de manquement grave (fraude, faux document, vol, violence, mise en danger) ou de manquements répétés ; suspendre les missions concernées tant qu'un document obligatoire manque ; dans les autres cas, mettre fin au contrat avec un préavis de 30 jours. Le Cleaner peut contester la décision et présenter ses explications ; Cleaneroo lui répond sous 15 jours."],
  ["Modification du contrat", "Cleaneroo informe le Cleaner de toute modification au moins 15 jours avant son entrée en vigueur ; la nouvelle version lui est présentée pour signature dans son espace. Il peut refuser la modification en mettant fin au contrat avant cette date."],
  ["Signature, langue et litiges", "Le contrat est signé électroniquement dans l'application ; la signature, la date et la version sont conservées comme preuve. Le texte français fait foi, les traductions sont fournies pour information. Le contrat est soumis au droit français. En cas de désaccord, les parties cherchent d'abord une solution amiable pendant 30 jours (contact@cleaneroo.fr), puis peuvent saisir le tribunal compétent."],
];
// Partie au contrat (lot 2, à valider par l'avocat) : « Cleaneroo » tant que REGLES.SOCIETE n'est pas rempli ; ensuite la société
// immatriculée, avec son siège, son SIRET et son représentant.
const partieCleaneroo = () => { const s = REGLES.SOCIETE || {};
  return s.nom && s.siret ? `${s.nom}${s.adresse ? `, ${s.adresse}` : ""}, SIRET ${s.siret}${s.directeur ? `, ${tr("représentée par")} ${s.directeur}` : ""}, ${tr("sous le nom commercial")} Cleaneroo` : "Cleaneroo"; };
/** Variante B de l'article « Annulations et fiabilité » (lot 2, à choisir avec l'avocat ; non affichée) : l'indemnité va au Cleaner du renfort. */
export const ANNULATIONS_VARIANTE_B = "Ces indemnités sont reversées en totalité au Cleaner qui réalise la mission de renfort, en plus du prix de cette mission, sur laquelle Cleaneroo ne prélève aucune commission. Cleaneroo n'en garde rien.";
const valeursContrat = () => ({ partieCleaneroo: partieCleaneroo(), fraisMax: REGLES.FRAIS_DEPLACEMENT.maxC / 100, seuilPass: 13,
  retardTolere: REGLES.RETARD_TOLERE_MIN, attente: REGLES.ATTENTE_ACCES_IMPOSSIBLE_MIN, indemnitePct: REGLES.INDEMNITE_PCT,
  indemniteMin: REGLES.INDEMNITE_MIN_C / 100, indemniteMax: REGLES.INDEMNITE_MAX_C / 100, commissionGratuit: REGLES.COMMISSION_GRATUIT_PB / 100,
  commissionPro: REGLES.COMMISSION_PRO_PB / 100, abonnementPro: euros(REGLES.ABONNEMENT_CLEANEUR_C), validationAuto: REGLES.VALIDATION_AUTO_H,
  penalite24: REGLES.PENALITE_24H_C / 100, penalite2: REGLES.PENALITE_2H_C / 100, penalite2Pct: REGLES.PENALITE_2H_PCT,
  avertissementsMax: REGLES.AVERTISSEMENTS_MAX, prioritePro: REGLES.PRIORITE_PRO_MIN,
  fideliteN: REGLES.FIDELITE_A_PARTIR_DE, commissionFideliteGratuit: REGLES.COMMISSION_FIDELITE_GRATUIT_PB / 100, commissionFidelitePro: REGLES.COMMISSION_FIDELITE_PRO_PB / 100,
  fraisStripe: `${String(REGLES.FRAIS_STRIPE_PCT).replace(".", ",")} % + ${euros(REGLES.FRAIS_STRIPE_FIXE_C)}`, retenueMax: REGLES.RETENUE_MAX_PCT });
/** Texte traduit puis valeurs remplies. */
export const texteContrat = x => tr(x).replace(/\{(\w+)\}/g, (m, k) => String(valeursContrat()[k] ?? m));


/* ------------------------------------------------------------------ Annexe du contrat : exigences par prestation (2026-12-c)
   Générée depuis les MÊMES règles que la base : formationsExigees (regles.js) = formations_exigees() (certificats imposés par la loi,
   seuls bloquants) ; formationsConseillees = modules Cleaneroo facultatifs. Un test (tests.html) vérifie l'accord avec la base. */
const NOMS_MODULES = { socle: "Socle Cleaneroo", domicile: "Entretien du domicile", location: "Rotation location courte durée", vitres: "Vitres et surfaces vitrées",
  hauteur: "Travail en hauteur", "remise-etat": "Remise en état et fin de chantier", "cuisine-pro": "Cuisines professionnelles et dégraissage", haccp: "Hygiène alimentaire (HACCP)",
  auto: "Nettoyage automobile", polissage: "Polissage et rénovation", textiles: "Canapés, matelas et tapis", "locaux-pro": "Locaux professionnels et parties communes",
  machines: "Autolaveuse et monobrosse", bionettoyage: "Bionettoyage (cabinets médicaux)", exterieurs: "Extérieurs et haute pression", evenementiel: "Événements",
  biocides: "Certibiocide « désinfection »", nuisibles: "Certibiocide « nuisibles »", electrique: "Locaux électriques (habilitation B0 / H0)", specialise: "Interventions spécialisées" };
const nomModule = id => tr(NOMS_MODULES[id] || id);
/** Lignes de l'annexe : [prestation, certificats exigés par la loi, modules conseillés]. Les prestations spécialisées sont détaillées. */
export function lignesAnnexe() {
  const lignes = [];
  for (const r of RUBRIQUES) {
    const variantes = r.id === "special" ? [["rats", tr("dératisation, désinsectisation")], ["desinfection", tr("désinfection et autres interventions")]] : [["", ""]];
    for (const [t, precision] of variantes)
      lignes.push([`${tr(r.nom)}${precision ? ` (${precision})` : ""}`, formationsExigees(r.id, t).map(nomModule), formationsConseillees(r.id, t).map(nomModule)]);
  }
  return lignes;
}
export function annexeContrat() {
  return `<h3 style="margin:26px 0 6px">${tr("Annexe : exigences par prestation")}</h3>
    <p class="petit">${tr("Seuls les certificats exigés par la loi conditionnent l'accès aux missions. Les modules conseillés sont gratuits et facultatifs. Selon les tâches d'une mission, des modules conseillés s'ajoutent (travail en hauteur, autolaveuse et monobrosse, polissage, désinfection) ; l'assurance du Cleaner doit couvrir ces tâches.")}</p>
    <div class="table-annexe" role="table">
      <div class="ligne-annexe entete" role="row"><span role="columnheader">${tr("Prestation")}</span><span role="columnheader">${tr("Exigé par la loi")}</span><span role="columnheader">${tr("Conseillé (facultatif)")}</span></div>
      ${lignesAnnexe().map(([n, loi, cons]) => `<div class="ligne-annexe" role="row"><span role="cell">${esc(n)}</span><span role="cell">${loi.length ? esc(loi.join(", ")) : tr("Aucun")}</span><span role="cell">${esc(cons.join(", "))}</span></div>`).join("")}
    </div>`;
}

/** Contrat : texte, signature au doigt (enregistrée avec la version et la date). */
export function blocContrat(boite, profil, apres = () => {}) {
  if (!boite) return;
  if (profil?.contrat_signe_le && profil.contrat_version === CONTRAT_VERSION) {
    boite.innerHTML = `<p class="petit" style="color:var(--succes)">${icone("valide")} ${tr("Contrat de prestataire signé le")} ${new Date(profil.contrat_signe_le).toLocaleDateString("fr-FR")} (${tr("version")} ${esc(profil.contrat_version || "")})</p>`;
    traduire(boite); return;
  }
  const ancienne = profil?.contrat_signe_le && profil.contrat_version !== CONTRAT_VERSION;
  boite.innerHTML = `<details class="carte" style="margin:10px 0" ${ancienne ? "open" : ""}><summary><b>${icone("document")} ${tr("Contrat de prestataire à signer")}</b></summary>
    ${ancienne ? `<p class="erreur">${tr("Nouvelle version du contrat : lisez-la et signez-la pour continuer à recevoir des missions.")}</p>` : ""}
    <p class="petit"><b>${tr("Contrat de prestataire Cleaneroo")}</b> · ${tr("Version")} ${CONTRAT_VERSION}</p>
    ${CONTRAT.map(([t, x], i) => `<p class="petit" style="margin:8px 0 0"><b>${i + 1}. ${tr(t)}.</b> ${esc(texteContrat(x))}</p>`).join("")}
    ${annexeContrat()}
    <div data-zone-contrat></div></details>`;
  traduire(boite);
  // Société Cleaneroo pas encore immatriculée (REGLES.SOCIETE.siret vide) : le contrat se lit, mais ne se signe pas encore.
  if (!REGLES.SOCIETE?.siret) {
    const z = boite.querySelector("[data-zone-contrat]");
    z.innerHTML = `<p class="note" style="margin-top:12px">${icone("horloge")} ${tr("Le contrat se signera dès l'immatriculation de la société Cleaneroo, avant votre première mission. En attendant, vous pouvez le lire et envoyer votre dossier complet : il sera vérifié et validé sans attendre.")}</p>`;
    traduire(z); return;
  }
  zoneSignature(boite.querySelector("[data-zone-contrat]"), null, { titre: "Signer le contrat",
    envoyer: async png => (await supabase.rpc("signer_contrat", { p_version: CONTRAT_VERSION, p_signature: png })).data,
    apres: () => { boite.innerHTML = `<p class="petit" style="color:var(--succes)">${icone("valide")} ${tr("Contrat signé.")}</p>`; apres(); } });
}

/** « Ce que je peux recevoir, et ce qui me manque » (tableau de bord du Cleaner). */
export async function blocCeQuiMeManque(boite) {
  if (!boite) return;
  const { data: m } = await supabase.rpc("ce_qui_me_manque");
  if (!boite.isConnected || !m) return;
  const lignes = [
    [m.dossier === "VALIDE", "Dossier administratif validé"],
    // Société pas encore immatriculée : le contrat ne se signe pas encore, il ne bloque rien (03/12/2026).
    REGLES.SOCIETE?.siret ? [m.contrat_signe, "Contrat de prestataire signé"] : [true, "Contrat de prestataire : à signer dès l'immatriculation de Cleaneroo, avant votre première mission"],
    [m.mission_test === "REUSSIE", m.mission_test === "A_REFAIRE" ? `${tr("Première mission accompagnée à refaire")}${m.mission_test_motif ? " : " + m.mission_test_motif : ""}` : "Première mission accompagnée réussie"],
    // Seule la loi bloque une mission (Certibiocide « nuisibles » et « désinfection ») ; les autres modules sont conseillés, jamais bloquants.
    ...(() => { const l = m.formations_manquantes || [], loi = l.filter(x => ["nuisibles", "biocides"].includes(x)), autres = l.length - loi.length;
      return [[!loi.length, loi.length ? `${loi.length} ${tr("certificat(s) exigé(s) par la loi pour vos prestations")}` : "Certificats exigés par la loi : en règle"],
        ...(autres ? [[true, `${autres} ${tr("module(s) de formation conseillé(s), facultatif(s)")}`]] : [])]; })(),
    [!m.documents_expirent?.length, m.documents_expirent?.length ? `${m.documents_expirent.length} ${tr("document(s) qui expirent bientôt")}` : "Documents à jour"],
  ];
  const ok = lignes.every(l => l[0]);
  boite.innerHTML = `<details class="carte"${ok ? "" : " open"}><summary><b>${ok ? icone("valide") : icone("document")} ${tr("Ce que je peux recevoir, et ce qui me manque")}</b></summary>
    <ul class="manque">${lignes.map(([fait, texte]) => `<li class="${fait ? "fait" : ""}">${fait ? icone("valide") : ""} ${tr(texte)}</li>`).join("")}</ul>
    ${m.rc_pro_activites ? `<p class="petit">${tr("Activités couvertes par votre RC Pro :")} ${m.rc_pro_activites.map(a => tr(ACTIVITES_RC_PRO.find(x => x[0] === a)?.[1] || a)).join(", ")}</p>` : ""}
    ${ok ? `<p class="petit">${tr("Vous recevez toutes les missions de vos prestations, dans votre zone et vos disponibilités.")}</p>` : ""}</details>`;
  traduire(boite);
  if (!document.getElementById("styles-manque")) { const s = document.createElement("style"); s.id = "styles-manque";
    s.textContent = `.manque{list-style:none;padding:0;margin:8px 0}.manque li{padding:4px 0}.manque li.fait{color:var(--texte2,#425E62)}`; document.head.appendChild(s); }
}

/** Activités qu'une RC Pro peut couvrir (copie de activite_rc_pro en base). */
export const ACTIVITES_RC_PRO = [["domicile", "Ménage à domicile"], ["locaux", "Locaux professionnels et parties communes"], ["vitres", "Vitres"],
  ["chantier", "Fin de chantier"], ["cuisines_pro", "Cuisines professionnelles"], ["medical", "Bionettoyage médical"], ["vehicules", "Véhicules"],
  ["textiles", "Textiles"], ["exterieurs", "Extérieurs et haute pression"], ["evenementiel", "Événementiel"], ["specialise", "Interventions spécialisées"], ["nautique", "Nautisme (bateaux)"]];

/** Gestion : mission test, activités RC Pro et contrat d'un Cleaner. */
export async function blocDossierAdmin(boite, idCleaneur, recharger, { demanderMotif = null } = {}) {
  const { data: i } = await supabase.rpc("infos_dossier", { p_cleaneur: idCleaneur });
  if (!boite || !i) return;
  const act = i.rc_pro_activites;
  boite.innerHTML = `<h2 style="margin-top:20px">Première mission accompagnée, RC Pro et contrat</h2>
    <div class="carte"><p><b>Contrat :</b> ${i.contrat_signe_le ? `signé le ${new Date(i.contrat_signe_le).toLocaleDateString("fr-FR")} (version ${esc(i.contrat_version || "")})` : "pas encore signé"}</p>
      <p><b>Première mission accompagnée (0 % de commission, payée par le client) :</b> ${{ A_PLANIFIER: "à planifier", REUSSIE: "réussie", A_REFAIRE: "à refaire" }[i.mission_test]}${i.mission_test_motif ? ` · ${esc(i.mission_test_motif)}` : ""}</p>
      <div class="boutons"><button class="bouton" data-test="1">Première mission réussie</button><button class="bouton danger" data-test="0">À refaire</button></div>
      <p style="margin-top:14px"><b>Activités couvertes par la RC Pro</b> <span class="petit">(rien de coché = pas encore restreint)</span></p>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:4px">${ACTIVITES_RC_PRO.map(([v, t]) =>
        `<label class="petit"><input type="checkbox" value="${v}" data-activite ${act?.includes(v) ? "checked" : ""}> ${t}</label>`).join("")}</div>
      <button class="bouton secondaire" data-enregistrer-activites style="margin-top:8px">Enregistrer les activités</button></div>`;
  boite.querySelectorAll("[data-test]").forEach(b => b.onclick = async () => {
    const reussie = b.dataset.test === "1";
    // Fenêtre maison du back-office si elle est fournie (07/12/2026), sinon celle du navigateur.
    const motif = reussie ? "" : demanderMotif ? await demanderMotif({ titre: "Première mission à refaire", texte: "Le motif est visible par le Cleaner.",
      motifs: ["Qualité insuffisante", "Retard important", "Consignes non respectées", "Client mécontent"], valeur: "", bouton: "Marquer à refaire", aide: "Motif (visible par le Cleaner)" })
      : prompt("Motif (visible par le Cleaner) :", "Qualité insuffisante");
    if (motif === null) return;
    await supabase.rpc("decider_mission_test", { p_cleaneur: idCleaneur, p_reussie: reussie, p_motif: motif || "" });
    recharger();
  });
  boite.querySelector("[data-enregistrer-activites]").onclick = async () => {
    const choix = [...boite.querySelectorAll("[data-activite]:checked")].map(c => c.value);
    await supabase.rpc("definir_activites_rc_pro", { p_cleaneur: idCleaneur, p_activites: choix.length ? choix : null });
    recharger();
  };
}
