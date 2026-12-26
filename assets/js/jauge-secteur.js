// Jauge d'ouverture du secteur (26/12/2026, Michael : « Ok allons-y », idée n°1). Espace Cleaner et espace client.
// Uniquement des nombres du secteur (département ou territoire), jamais de nom : jauge_secteur() (outils/base-jauge-secteur.sql).
// Règle affichée = celle de la carte d'ouverture : 1 Cleaner vérifié pour 5 personnes qui attendent. Aucune date, aucune promesse :
// l'ouverture reste une décision de l'équipe (phrase validée le 25/12/2026).
import { supabase } from "./donnees.js";
import { tr, traduire } from "./langue.js";
import { esc } from "./commun.js";

const NOMS = { "971": "Guadeloupe", "972": "Martinique", "973": "Guyane", "974": "La Réunion", "976": "Mayotte", "977": "Saint-Barthélemy", "978": "Saint-Martin" };
export const nomSecteur = s => NOMS[s] || `${tr("département")} ${s}`;
/** Où en est le secteur : "pret", "cleaners" (il manque des Cleaners vérifiés) ou "clients" (des Cleaners, personne n'attend encore). */
export function etatSecteur(j = {}) {
  const v = j.verifies || 0, a = j.attente || 0;
  if (v >= 1 && a >= 1 && v * 5 >= a) return "pret";
  if (v >= 1 && a === 0) return "clients";
  return "cleaners";
}
/** Cleaners vérifiés qui manquent encore selon la règle (au moins 1). */
export const cleanersManquants = (j = {}) => Math.max(1, Math.ceil((j.attente || 0) / 5)) - (j.verifies || 0);

export async function blocJauge(el, codePostal, { cleaner = false } = {}) {
  if (!el || !codePostal) return;
  const { data: j, error } = await supabase.rpc("jauge_secteur", { p_cp: codePostal });
  if (error || !j || !el.isConnected) return;
  const etat = etatSecteur(j), manque = Math.max(0, cleanersManquants(j));
  const objectif = Math.max(1, Math.ceil((j.attente || 0) / 5)), pct = Math.min(100, Math.round((j.verifies || 0) * 100 / objectif));
  const phrase = etat === "pret" ? tr("Votre secteur a assez de Cleaners vérifiés : l'équipe Cleaneroo prépare son ouverture. Nous vous préviendrons.")
    : etat === "clients" ? (cleaner ? tr("Des Cleaners vérifiés sont prêts dans votre secteur : parlez de Cleaneroo autour de vous pour que les premiers clients s'inscrivent.") : tr("Des Cleaners vérifiés sont prêts dans votre secteur. Les réservations ouvriront secteur par secteur. Nous vous préviendrons."))
    : cleaner ? tr("Les réservations ouvriront dans votre secteur quand il y aura assez de Cleaners vérifiés. Complétez votre dossier et invitez vos collègues : chaque Cleaner vérifié rapproche l'ouverture.")
    : tr("Les inscriptions des Cleaners sont ouvertes. Les réservations ouvriront secteur par secteur, quand il y aura assez de Cleaners vérifiés. Nous vous préviendrons.");
  el.innerHTML = `<section class="carte jauge-secteur"><h3 style="margin:0 0 6px">${tr("Ouverture de votre secteur")} · ${esc(nomSecteur(j.secteur))}</h3>
    <div class="jauge-barre" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" style="height:10px;border-radius:99px;background:rgba(127,127,127,.2);overflow:hidden;margin:6px 0 10px"><span style="display:block;height:100%;width:${pct}%;background:#0dc88d"></span></div>
    <p class="petit" style="margin:0 0 6px"><b>${j.verifies}</b> ${tr(j.verifies > 1 ? "Cleaners vérifiés" : "Cleaner vérifié")} · <b>${j.en_verification}</b> ${tr("en vérification")} · <b>${j.inscrits}</b> ${tr(j.inscrits > 1 ? "Cleaners inscrits" : "Cleaner inscrit")} · <b>${j.attente}</b> ${tr(j.attente > 1 ? "personnes qui attendent" : "personne qui attend")}</p>
    ${etat === "cleaners" && manque > 0 ? `<p class="petit" style="margin:0 0 6px">${tr("Il manque encore")} <b>${manque}</b> ${tr(manque > 1 ? "Cleaners vérifiés" : "Cleaner vérifié")}.</p>` : ""}
    <p class="petit muet" style="margin:0">${phrase}</p>
    ${cleaner ? `<p style="margin:8px 0 0"><a class="lien-bouton" href="#/ambassadeur">${tr("Inviter des collègues")}</a></p>` : ""}</section>`;
  traduire(el);
}
