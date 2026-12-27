// Bon espace (25/12/2026, Michael : « capter la faille automatiquement et les guider vers le bon espace »).
// Des personnes qui veulent travailler créent un compte client. Dans leur espace client, on leur pose la question
// « Vous êtes ici pour… ? » (comptes neufs sans réservation ni bien), et on affiche un guide quand un signal montre
// qu'elles veulent travailler (pièces envoyées, message, réponse « Travailler »). Le serveur envoie aussi un e-mail une fois.
import { supabase, ajouterStatut } from "./donnees.js";
import { tr, traduire } from "./langue.js";
import { icone } from "./icones.js";

const CHEMINS = () => `<div class="orientation-chemins">
    <a class="carte ligne-compte" href="#/devenir-cleaneur/inscription/independant">${icone("cleaneurs", { tuile: true })}<div class="corps"><b>${tr("J'ai un SIRET")}</b>
      <p class="petit" style="margin:2px 0 0">${tr("Auto-entrepreneur : je deviens Cleaner indépendant et je reçois des missions.")}</p></div><span class="aller" aria-hidden="true">›</span></a>
    <a class="carte ligne-compte" href="#/sans-siret">${icone("valise", { tuile: true })}<div class="corps"><b>${tr("Je n'ai pas de SIRET")}</b>
      <p class="petit" style="margin:2px 0 0">${tr("Je travaille comme salarié(e) CESU chez des particuliers, ou en contrat avec une entreprise (TESE).")}</p></div><span class="aller" aria-hidden="true">›</span></a>
    <a class="carte ligne-compte" href="#/devenir-cleaneur/inscription/societe">${icone("bureaux", { tuile: true })}<div class="corps"><b>${tr("J'ai une société de nettoyage")}</b>
      <p class="petit" style="margin:2px 0 0">${tr("Avec des salariés : je référence ma société, je reçois des missions et je les confie à mes équipes.")}</p></div><span class="aller" aria-hidden="true">›</span></a></div>
  <p class="petit muet" style="margin:6px 0 0">${tr("Vos informations et les pièces déjà envoyées sont conservées : vous n'avez pas à tout recommencer.")}</p>`;

/* Société de nettoyage inscrite comme cliente (27/12/2026, Michael : « les clients sont des sociétés de nettoyage, guide-les au bon endroit »).
 * Repérée par son nom ou par son code d'activité officiel (NAF 81.2 : nettoyage). On lui propose d'ouvrir l'espace Cleaner « Ma société »
 * sans recréer de compte ; elle peut répondre qu'elle veut seulement faire nettoyer ses locaux. */
const NOM_NETTOYAGE = /nettoy|propret[ée]|m[ée]nage|\bclean(ing)?\b|multi[\s-]?services?|entretien des locaux|hygi[èe]ne des locaux/i;
/** Fonction pure (testée) : la société semble être une entreprise de nettoyage. */
export const estSocieteNettoyage = ({ societe = "", naf = "" } = {}) => /^81\.2/.test(String(naf || "")) || NOM_NETTOYAGE.test(String(societe || "").replace(/cleaneroo/ig, ""));
const CLE_NON = "cleaneroo-pas-societe-nettoyage";
/** Message de l'inscription d'un client : la société tapée fait du nettoyage, voici le bon parcours. */
export const avisInscriptionNettoyage = () => `<span class="avis-nettoyage">${tr("Votre société fait du nettoyage ? Ce formulaire sert à réserver des ménages. Pour recevoir des missions, inscrivez-la comme société de nettoyage :")}
  <a href="#/devenir-cleaneur/inscription/societe">${tr("inscrire ma société de nettoyage")} ›</a></span>`;
async function blocSocieteNettoyage(conteneur, p) {
  if (!p || p.role !== "client" || (p.statuts || []).includes("cleaneur") || !p.societe) return false;
  try { if (localStorage.getItem(CLE_NON) === p.id) return false; } catch { /* rien */ }
  let oui = estSocieteNettoyage({ societe: p.societe });
  if (!oui && p.siret_societe) {
    const cle = `cleaneroo-naf-${p.siret_societe}`;
    let naf = null; try { naf = sessionStorage.getItem(cle); } catch { /* rien */ }
    if (naf == null) { naf = await import("./siret-officiel.js").then(m => m.ficheEntreprise(p.siret_societe)).then(e => e?.naf || "", () => ""); try { sessionStorage.setItem(cle, naf); } catch { /* rien */ } }
    oui = estSocieteNettoyage({ naf });
  }
  if (!oui || !conteneur.isConnected) return false;
  const zone = document.createElement("div");
  zone.className = "carte orientation";
  zone.innerHTML = `<b>${tr("Vous êtes une société de nettoyage ?")}</b>
    <p class="petit" style="margin:4px 0 10px">${tr("Votre compte est un compte client, fait pour réserver des ménages pour vos locaux. Pour recevoir des missions de Cleaneroo, ouvrez l'espace « Ma société » : votre raison sociale et votre SIRET sont déjà remplis, vous ajoutez vos pièces et vos salariés. Rien n'est perdu.")}</p>
    <div class="boutons"><button type="button" class="bouton plein" data-nettoyage="oui">${tr("Inscrire ma société de nettoyage")}</button>
      <button type="button" class="bouton secondaire" data-nettoyage="non">${tr("Non, nous voulons faire nettoyer nos locaux")}</button></div>
    <p class="erreur" data-nettoyage-erreur></p>`;
  traduire(zone);
  zone.querySelector('[data-nettoyage="non"]').onclick = () => { try { localStorage.setItem(CLE_NON, p.id); } catch { /* rien */ } zone.remove(); };
  zone.querySelector('[data-nettoyage="oui"]').onclick = async e => {
    e.target.disabled = true;
    const r = await ajouterStatut("cleaneur").catch(() => "erreur");
    if (r !== "ok") { e.target.disabled = false; zone.querySelector("[data-nettoyage-erreur]").textContent = tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."); return; }
    try { sessionStorage.setItem("cleaneroo-aller", "activer-societe"); localStorage.setItem("cleaneroo-sous-onglet-cleaneur", "compte"); } catch { /* rien */ }
    location.hash = "#/compte/cleaneur";
  };
  conteneur.prepend(zone);
  return true;
}

/** Ajoute en haut de l'espace client la question ou le guide, selon le serveur (mon_orientation). */
export async function blocOrientation(conteneur, p = null) {
  if (!conteneur) return;
  if (await blocSocieteNettoyage(conteneur, p).catch(() => false)) return;
  const { data } = await supabase.rpc("mon_orientation").then(r => r, () => ({ data: null }));
  if (!data || !conteneur.isConnected) return;
  const raisons = data.raisons || [];
  const zone = document.createElement("div");
  zone.className = "carte orientation";
  const guide = () => {
    zone.innerHTML = `<b>${tr("Vous souhaitez travailler avec Cleaneroo ?")}</b>
      <p class="petit" style="margin:4px 0 10px">${tr("Votre compte est un compte client, fait pour réserver des ménages. Pour recevoir des missions ou des offres d'emploi, choisissez votre situation :")}</p>
      ${CHEMINS()}${data.intention !== "travailler" ? `<p class="petit" style="margin:8px 0 0"><button type="button" class="lien-bouton" data-orientation="reserver">${tr("Non, je veux réserver des ménages")}</button></p>` : ""}`;
    traduire(zone); brancher();
  };
  const question = () => {
    zone.innerHTML = `<b>${tr("Vous êtes ici pour…")}</b>
      <div class="boutons" style="margin-top:8px"><button type="button" class="bouton plein" data-orientation="reserver">${tr("Réserver un ménage")}</button>
        <button type="button" class="bouton secondaire" data-orientation="travailler">${tr("Travailler avec Cleaneroo")}</button></div>`;
    traduire(zone); brancher();
  };
  const brancher = () => zone.querySelectorAll("[data-orientation]").forEach(b => b.onclick = async () => {
    const choix = b.dataset.orientation;
    await supabase.rpc("definir_intention", { p_intention: choix }).then(() => null, () => null);
    if (choix === "reserver") { zone.remove(); return; }
    data.intention = "travailler"; guide();
  });
  if (raisons.length || data.intention === "travailler") guide();
  else if (data.demander) question();
  else return;
  conteneur.prepend(zone);
}
