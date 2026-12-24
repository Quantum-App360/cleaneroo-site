// Bon espace (25/12/2026, Michael : « capter la faille automatiquement et les guider vers le bon espace »).
// Des personnes qui veulent travailler créent un compte client. Dans leur espace client, on leur pose la question
// « Vous êtes ici pour… ? » (comptes neufs sans réservation ni bien), et on affiche un guide quand un signal montre
// qu'elles veulent travailler (pièces envoyées, message, réponse « Travailler »). Le serveur envoie aussi un e-mail une fois.
import { supabase } from "./donnees.js";
import { tr, traduire } from "./langue.js";
import { icone } from "./icones.js";

const CHEMINS = () => `<div class="orientation-chemins">
    <a class="carte ligne-compte" href="#/devenir-cleaneur/inscription/independant">${icone("cleaneurs", { tuile: true })}<div class="corps"><b>${tr("J'ai un SIRET")}</b>
      <p class="petit" style="margin:2px 0 0">${tr("Auto-entrepreneur : je deviens Cleaner indépendant et je reçois des missions.")}</p></div><span class="aller" aria-hidden="true">›</span></a>
    <a class="carte ligne-compte" href="#/sans-siret">${icone("valise", { tuile: true })}<div class="corps"><b>${tr("Je n'ai pas de SIRET")}</b>
      <p class="petit" style="margin:2px 0 0">${tr("Je travaille comme salarié(e) CESU chez des particuliers, ou en contrat avec une entreprise (TESE).")}</p></div><span class="aller" aria-hidden="true">›</span></a></div>
  <p class="petit muet" style="margin:6px 0 0">${tr("Vos informations et les pièces déjà envoyées sont conservées : vous n'avez pas à tout recommencer.")}</p>`;

/** Ajoute en haut de l'espace client la question ou le guide, selon le serveur (mon_orientation). */
export async function blocOrientation(conteneur) {
  if (!conteneur) return;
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
