// Guide « Créer ma micro-entreprise » (01/12/2026, prompt-site-onglet-micro-entreprise.md, contenu de guide-creer-micro-entreprise.md).
// Page publique #/creer-micro-entreprise (et /creer-micro-entreprise/), aussi ouverte depuis l'espace Cleaner tant que le SIRET est vide.
// Information générale seulement : Cleaneroo ne fait pas la démarche, ne collecte aucune pièce, aucun numéro de sécurité sociale,
// aucune adresse, et n'envoie rien à un site tiers. Toutes les valeurs viennent de REGLES.MICRO et des taux URSSAF de regles.js.
// Cases cochées : gardées sur l'appareil (localStorage, clé cleaneroo.micro.etapes). Seule exception enregistrée en base, pour un
// Cleaner connecté sans SIRET : la date « J'ai déposé ma demande sur le site officiel » (profils.micro_demande_le).
import { REGLES, euros } from "./regles.js";
import { ficheTerritoire } from "./territoires.js";
import { tr, traduire, LOCALE } from "./langue.js";
import { icone } from "./icones.js";
import { esc } from "./commun.js";

const CLE = "cleaneroo.micro.etapes";
const lireCases = () => { try { return JSON.parse(localStorage.getItem(CLE) || "{}") || {}; } catch { return {}; } };
const ecrireCases = c => { try { localStorage.setItem(CLE, JSON.stringify(c)); } catch { /* navigation privée */ } };
const lien = (url, texte, classe = "") => `<a ${classe ? `class="${classe}" ` : ""}href="${esc(url)}" target="_blank" rel="noopener">${texte}</a>`;
const pct = n => String(n).replace(".", ",");
const eurosRonds = c => euros(c).replace(/,00\s*€$/, " €");
/** Date avec l'année (« 30 novembre 2026 »). */
const dateAn = d => d.toLocaleDateString(LOCALE || "fr-FR", { day: "numeric", month: "long", year: "numeric" });

/** Valeurs du texte (accolades), lues dans les réglages. */
function valeurs() {
  const m = REGLES.MICRO;
  return { urlCreation: m.URL_CREATION, urlUrssaf: m.URL_URSSAF, urlNova: m.URL_NOVA, acreDelaiJours: m.ACRE_DELAI_J,
    versementLiberatoireMois: m.VERSEMENT_LIBERATOIRE_MOIS, plafondCA: eurosRonds(m.PLAFOND_CA_SERVICES_C), franchiseTVA: eurosRonds(m.FRANCHISE_TVA_SERVICES_C),
    seuilCompteDedie: eurosRonds(m.COMPTE_DEDIE_SEUIL_C), dateMaj: dateAn(new Date(m.MAJ + "T12:00:00")), nomPartenaire: m.PARTENAIRE_NOM,
    tauxCotisations: pct(REGLES.URSSAF_SERVICES_PCT), tauxAcre: pct(REGLES.URSSAF_ACRE_PCT) };
}
/** Texte traduit, puis valeurs remplies. */
const t = x => tr(x).replace(/\{(\w+)\}/g, (s, k) => String(valeurs()[k] ?? s));

/** Une liste à cocher : [identifiant, titre, détail (facultatif), action (HTML, facultatif)]. */
function liste(bloc, items, cases) {
  return `<ol class="micro-liste">${items.map(([id, titre, detail, action]) => { const cle = `${bloc}-${id}`;
    return `<li><label class="micro-case"><input type="checkbox" data-case="${cle}" ${cases[cle] ? "checked" : ""}>
      <span><b>${t(titre)}</b>${detail ? `<span class="petit">${t(detail)}</span>` : ""}</span></label>${action ? `<div class="micro-action">${action}</div>` : ""}</li>`; }).join("")}</ol>`;
}

/** Contenu du guide. Contexte : { connecte, cleaneur, siret, demandeLe }. */
export function contenuMicro(ctx = {}) {
  const v = valeurs(), m = REGLES.MICRO, cases = lireCases();
  // Outre-mer (26/12/2026, Vincent) : cotisations recouvrées par la caisse du territoire (fiche du territoire) ; pas de renvoi vers
  // le site de l'URSSAF, pas de repère fiscal non vérifié pour le territoire, pas de déclaration SAP là où le crédit d'impôt n'est pas mentionné.
  const f = ficheTerritoire(ctx.cp), om = f.outreMer;
  const bouton = `<a class="bouton plein" href="${esc(v.urlCreation)}" target="_blank" rel="noopener">${icone("partager")} ${tr("Ouvrir le site officiel (gratuit)")}</a>`;
  const suiviDemande = ctx.connecte && ctx.cleaneur && !ctx.siret
    ? `<label class="micro-case micro-demande"><input type="checkbox" data-demande ${ctx.demandeLe ? "checked disabled" : ""}>
        <span><b>${tr("J'ai déposé ma demande sur le site officiel")}</b>${ctx.demandeLe ? `<span class="petit">${tr("Enregistré le")} ${esc(dateAn(new Date(ctx.demandeLe + "T12:00:00")))}</span>` : ""}</span></label>` : "";
  const partenaire = m.PARTENAIRE_ACTIF && m.PARTENAIRE_NOM && m.PARTENAIRE_URL
    ? `<section class="carte micro-bloc micro-cote"><h2>${tr("Je préfère être accompagné")}</h2>
        <p>${t("{nomPartenaire} peut faire la démarche avec vous. Ce service est payant et indépendant de Cleaneroo. Cleaneroo perçoit une commission si vous passez par ce lien. La démarche officielle reste gratuite.")}</p>
        <a class="bouton secondaire" href="${esc(m.PARTENAIRE_URL)}" target="_blank" rel="sponsored noopener">${t("Voir l'offre de {nomPartenaire}")}</a></section>` : "";
  return `<div class="micro">
    <header class="micro-entete"><span class="surtitre">${tr("Guide Cleaner")}</span><h1>${tr("Créer ma micro-entreprise")}</h1>
      <p class="micro-sous">${tr("Le statut le plus simple pour commencer. Gratuit, en ligne, sur le site officiel de l'État.")}</p>
      <p>${tr("Pour recevoir des missions sur Cleaneroo, il vous faut un statut d'indépendant et un numéro SIRET. Si vous n'en avez pas encore, la micro-entreprise (auto-entrepreneur) se crée en ligne sur le guichet unique des formalités d'entreprise. Cleaneroo ne fait pas la démarche à votre place : ce guide vous indique quoi préparer, où aller et quoi faire ensuite.")}</p>
      <div class="note micro-alerte">${icone("alerte")} <span>${tr("La démarche officielle est gratuite. Des sites privés proposent de la faire pour vous contre paiement : vérifiez que l'adresse du site est bien formalites.entreprises.gouv.fr.")}</span></div>
      ${bouton}</header>

    <section class="carte micro-bloc"><h2>${tr("Avant de commencer : à avoir sous la main")}</h2>
      ${liste("pieces", [["identite", "Une pièce d'identité en cours de validité (photo ou scan lisible)"], ["domicile", "Un justificatif de domicile de moins de 3 mois"],
        ["honneur", "Une déclaration sur l'honneur de non-condamnation et de filiation, datée et signée"], ["secu", "Votre numéro de sécurité sociale"],
        ["adresse", "L'adresse de votre entreprise (le plus souvent, votre domicile)"]], cases)}
      <p class="petit">${tr("Selon votre situation, d'autres pièces peuvent être demandées (par exemple un titre de séjour autorisant une activité indépendante). Le site officiel vous les indique.")}</p>
      <p class="petit micro-securite">${icone("cadenas")} ${tr("Ces documents se déposent uniquement sur le site officiel. Ne les envoyez jamais par email, ni à Cleaneroo ni à personne d'autre.")}</p></section>

    <section class="carte micro-bloc"><h2>${tr("La démarche en 5 étapes")}</h2>
      ${liste("etapes", [["compte", "Créez votre compte sur le guichet unique", "Sur formalites.entreprises.gouv.fr. Vous pouvez vous connecter avec FranceConnect."],
        ["choix", "Choisissez « Créer une entreprise », puis « Entrepreneur individuel »", "Indiquez que vous souhaitez le régime micro-entrepreneur quand la question vous est posée."],
        ["activite", "Décrivez votre activité", "Le nettoyage est une activité artisanale de prestations de services. Décrivez-la simplement, par exemple : « Nettoyage courant de logements et de locaux ». Le code d'activité (APE) est attribué par l'INSEE, en général 81.21Z « Nettoyage courant des bâtiments ». Indiquez aussi votre date de début d'activité."],
        ["pieces", "Déposez vos pièces justificatives", "Celles de la liste ci-dessus, au format numérique."],
        ["valider", "Vérifiez, signez et validez", "Vous recevez un récépissé, puis votre numéro SIRET quand l'immatriculation est confirmée. Vérifiez chaque information avant de valider : une fausse déclaration est sanctionnée par la loi."]], cases)}
      ${suiviDemande}
      <div class="micro-bas">${bouton}</div></section>

    <section class="carte micro-bloc"><h2>${tr("Les choix à connaître")}</h2>
      ${[["Déclaration mensuelle ou trimestrielle", om ? "Vous choisissez le rythme auquel vous déclarez votre chiffre d'affaires à l'organisme qui recouvre vos cotisations." : "Vous choisissez le rythme auquel vous déclarez votre chiffre d'affaires à l'URSSAF."],
        ["Versement libératoire de l'impôt", "Option qui permet de payer l'impôt sur le revenu en même temps que les cotisations, en pourcentage du chiffre d'affaires. Elle est soumise à des conditions de revenus. Vous pouvez la demander à la création ou jusqu'à la fin du {versementLiberatoireMois}e mois qui suit."],
        ["ACRE (réduction des cotisations au démarrage)", "Réservée à certaines situations : demandeur d'emploi, moins de 26 ans, bénéficiaire du RSA ou de l'ASS, création dans un quartier prioritaire ou une zone rurale, entre autres. Elle n'est pas automatique : la demande se fait auprès de l'URSSAF dans les {acreDelaiJours} jours qui suivent le début d'activité. Passé ce délai, elle est perdue. Avec l'ACRE, le taux de cotisations est de {tauxAcre} % au lieu de {tauxCotisations} %."],
        ["Salarié, demandeur d'emploi ou retraité ?", "Le cumul avec une micro-entreprise est souvent possible. Vérifiez votre situation avant de valider : contrat de travail, France Travail, caisse de retraite."]]
        .map(([q, r]) => [q, om ? r.replace("auprès de l'URSSAF", "auprès de l'organisme qui recouvre vos cotisations") : r])
        .map(([q, r]) => `<details class="micro-volet"><summary>${t(q)}</summary><p>${t(r)}</p></details>`).join("")}
      <p class="petit">${tr(om ? "Ces choix dépendent de votre situation personnelle. Cleaneroo ne peut pas choisir pour vous : en cas de doute, l'organisme qui recouvre vos cotisations et la chambre de métiers et de l'artisanat vous renseignent gratuitement."
        : "Ces choix dépendent de votre situation personnelle. Cleaneroo ne peut pas choisir pour vous : en cas de doute, l'URSSAF et la chambre de métiers et de l'artisanat de votre département vous renseignent gratuitement.")}</p></section>

    <section class="carte micro-bloc"><h2>${tr("J'ai mon SIRET : la suite")}</h2>
      ${liste("suite", [["siret", "Ajoutez votre SIRET à votre dossier Cleaneroo", "", `<button type="button" class="bouton secondaire petit-bouton" data-siret-recu>${tr("J'ai reçu mon SIRET")}</button>`],
        ...(om ? [["urssaf", "Vos cotisations sociales", "Elles sont recouvrées dans votre territoire par l'organisme indiqué ici. C'est auprès de lui que vous déclarez votre chiffre d'affaires et que vous obtenez votre attestation de régularité sociale.", `<b>${esc(f.caisse)}</b>`]] : []),
        ...(om ? [] : [["urssaf", "Créez votre espace sur autoentrepreneur.urssaf.fr", "C'est là que vous déclarez votre chiffre d'affaires, même s'il est de 0 €. Cotisations : {tauxCotisations} % du chiffre d'affaires pour les prestations de services, hors ACRE.", lien(v.urlUrssaf, `${tr("Ouvrir le site de l'URSSAF")} ›`)]]),
        ["rcpro", "Souscrivez une assurance responsabilité civile professionnelle", "Obligatoire pour recevoir des missions sur Cleaneroo. Elle doit être à votre nom et couvrir vos activités de nettoyage."],
        ...(f.creditImpot ? [["nova", "Vous travaillez surtout chez des particuliers ? Déclarez-vous « services à la personne »", "Gratuit, en ligne sur la plateforme NOVA. Vos clients particuliers peuvent alors bénéficier du crédit d'impôt, selon éligibilité. Cette déclaration encadre vos autres activités (bureaux, véhicules, conciergeries) : vérifiez les conditions avant de la faire.", lien(v.urlNova, `${tr("Ouvrir la plateforme NOVA")} ›`)]] : []),
        ["versements", "Activez vos versements", "Depuis « Mon activité », dans votre compte Cleaneroo, renseignez votre identité et votre IBAN sur la page sécurisée de Stripe pour recevoir vos versements chaque vendredi."]], cases)}</section>

    <section class="carte micro-bloc micro-cote"><h2>${tr("Repères utiles")}</h2><ul class="micro-reperes">
      ${om ? "" : `<li>${t("Plafond de chiffre d'affaires de la micro-entreprise : {plafondCA} par an pour les prestations de services.")}</li>
      <li>${t("TVA : vous n'en facturez pas tant que votre chiffre d'affaires reste sous {franchiseTVA} par an.")}</li>`}
      <li>${t("Compte bancaire dédié : obligatoire si votre chiffre d'affaires dépasse {seuilCompteDedie} deux années de suite.")}</li>
      <li>${tr("Factures : Cleaneroo établit vos factures en votre nom pour chaque mission. Vous n'avez rien à rédiger.")}</li>
      <li><a href="#/devenir-cleaneur">${tr("Ce qu'il vous reste vraiment : voir l'exemple chiffré sur la page Devenir Cleaner.")}</a></li></ul></section>
    ${partenaire}
    <p class="petit micro-pied">${t("Informations générales, à jour au {dateMaj}. Elles ne remplacent pas un conseil personnalisé. Sources : guichet unique des formalités d'entreprise, service-public.fr, URSSAF.")}</p>
  </div>`;
}

/** Branche les cases, la date de dépôt et le bouton « J'ai reçu mon SIRET ». */
export function brancherMicro(racine, ctx = {}) {
  racine.querySelectorAll("[data-case]").forEach(c => c.onchange = () => { const x = lireCases(); x[c.dataset.case] = c.checked; ecrireCases(x); });
  const d = racine.querySelector("[data-demande]");
  if (d) d.onchange = async () => {
    if (!d.checked) return;
    d.disabled = true;
    const jour = new Date(), iso = `${jour.getFullYear()}-${String(jour.getMonth() + 1).padStart(2, "0")}-${String(jour.getDate()).padStart(2, "0")}`;
    try { const { majProfil } = await import("./donnees.js"); await majProfil({ micro_demande_le: iso });
      d.closest("label").querySelector("span").insertAdjacentHTML("beforeend", `<span class="petit">${tr("Enregistré le")} ${esc(dateAn(jour))}</span>`); }
    catch { d.checked = false; d.disabled = false; alert(tr("L'enregistrement n'a pas abouti. Réessayez dans quelques minutes.")); }
  };
  racine.querySelector("[data-siret-recu]")?.addEventListener("click", () => {
    if (!ctx.connecte) { location.hash = "#/compte/cleaneur/independant"; return; }
    try { localStorage.setItem("cleaneroo-sous-onglet-cleaneur", "compte"); } catch { /* rien */ }
    sessionStorage.setItem("cleaneroo-focus-siret", "1");
    location.hash = "#/compte/cleaneur";
  });
}

/** Page publique #/creer-micro-entreprise. */
export async function pageMicro(vue) {
  let ctx = { connecte: false };
  try {
    const { session, monProfil } = await import("./donnees.js");
    if (await session()) { const p = await monProfil(); ctx = { connecte: true, cleaneur: (p?.statuts || []).includes("cleaneur") || p?.role === "cleaneur", siret: !!p?.siret, demandeLe: p?.micro_demande_le || null, cp: p?.code_postal || "" }; }
  } catch { /* visiteur ou hors ligne */ }
  vue.innerHTML = `<section class="bloc"><div class="conteneur micro-page">${contenuMicro(ctx)}</div></section>`;
  traduire(vue);
  brancherMicro(vue, ctx);
}

/** Au retour sur le dossier après « J'ai reçu mon SIRET » : le curseur va dans le champ SIRET. */
export function focusSiret() {
  try { if (!sessionStorage.getItem("cleaneroo-focus-siret")) return; sessionStorage.removeItem("cleaneroo-focus-siret"); } catch { return; }
  let n = 0;
  const essai = () => { const c = document.querySelector('#form-profil input[name="siret"]');
    if (c) { c.closest("details")?.setAttribute("open", ""); c.scrollIntoView({ behavior: "smooth", block: "center" }); c.focus(); } else if (++n < 20) setTimeout(essai, 250); };
  essai();
}
