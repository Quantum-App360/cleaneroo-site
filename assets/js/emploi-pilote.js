// Pilote automatique de l'emploi CESU et TESE (17/12/2026, choix de Michael) : ce que Cleaneroo fait tout seul pour l'employeur
// et le Cleaner, et les outils qui vont avec. Serveur : outils/base-emploi-pilote.sql, fonction agenda-emploi.
//  - Agenda synchronisé : un lien privé à ajouter une fois dans Google Agenda, Apple Calendrier ou Outlook ; les passages s'y mettent à jour seuls.
import { supabase, CONFIG } from "./donnees.js";
import { tr } from "./langue.js";
import { esc } from "./commun.js";

const rpc = async (nom, args = {}) => { const { data, error } = await supabase.rpc(nom, args); if (error) throw new Error(error.message); return data; };

/* ------------------------------------------------------------------ agenda synchronisé */

const lienHttps = j => `${CONFIG.supabaseUrl}/functions/v1/agenda-emploi?j=${encodeURIComponent(j)}`;
function boutonsAgenda(j) {
  const https = lienHttps(j), webcal = https.replace(/^https:/, "webcal:");
  return `<div class="czp-agenda-liens">
    <a class="bouton petit-bouton" href="https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}" target="_blank" rel="noopener">${tr("Google Agenda")}</a>
    <a class="bouton petit-bouton" href="${esc(webcal)}">${tr("iPhone, iPad, Mac")}</a>
    <a class="bouton petit-bouton" href="https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(https)}&name=Cleaneroo" target="_blank" rel="noopener">${tr("Outlook")}</a>
    <button type="button" class="lien-bouton" data-agenda-copier="${esc(https)}">${tr("Copier le lien")}</button></div>
    <p class="petit muet">${tr("Ce lien est personnel : ne le partagez pas. Votre agenda le relit tout seul (en général plusieurs fois par jour) : passages ajoutés, déplacés ou annulés se mettent à jour.")}
      <button type="button" class="lien-bouton" data-agenda-nouveau>${tr("Changer de lien")}</button></p>`;
}

/** Carte « Agenda synchronisé » (employeur et Cleaner). */
export function blocAgenda() {
  return `<section class="czp-carte czp-agenda" data-zone-agenda>
    <h2 class="czp-titre">${tr("Agenda synchronisé")}</h2>
    <p>${tr("Vos passages apparaissent tout seuls dans l'agenda de votre téléphone, et se mettent à jour à chaque changement.")}</p>
    <div data-agenda-corps><button type="button" class="bouton plein" data-agenda-activer>${tr("Activer l'agenda synchronisé")}</button></div>
    <p class="erreur" data-agenda-erreur hidden></p></section>`;
}
export function brancherAgenda(racine) {
  const zone = racine.querySelector("[data-zone-agenda]");
  if (!zone) return;
  const corps = zone.querySelector("[data-agenda-corps]"), err = zone.querySelector("[data-agenda-erreur]");
  const afficher = j => {
    corps.innerHTML = boutonsAgenda(j);
    corps.querySelector("[data-agenda-copier]").onclick = async e => {
      try { await navigator.clipboard.writeText(e.currentTarget.dataset.agendaCopier); e.currentTarget.textContent = tr("Lien copié"); }
      catch { prompt(tr("Copiez ce lien :"), e.currentTarget.dataset.agendaCopier); }
    };
    corps.querySelector("[data-agenda-nouveau]").onclick = async () => {
      if (!confirm(tr("Changer de lien ? L'ancien cessera de fonctionner : il faudra ajouter le nouveau dans votre agenda."))) return;
      charger(true);
    };
  };
  const charger = async (nouveau = false) => {
    err.hidden = true;
    try { const j = await rpc("emploi_lien_agenda", { p_nouveau: nouveau }); if (!j) throw new Error(); afficher(j); }
    catch { err.hidden = false; err.textContent = tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."); }
  };
  zone.querySelector("[data-agenda-activer]")?.addEventListener("click", () => charger(false));
}
