// Envoyé, distribué, lu (21/12/2026, Vincent : « un système de lu sur la messagerie interne, que l'on puisse voir si nos
// messages sont distribués »). Commun au site (client, Cleaner) et au back-office (Support).
//   une coche : envoyé ; deux coches grises : distribué (l'appli ou le site du destinataire l'a reçu) ;
//   deux coches turquoise : lu (conversation ouverte), avec l'heure.
// Base : etats_messages(fil) et marquer_messages_distribues() (outils/base-messages-distribues-lus.sql). Tant que ce script
// n'est pas appliqué, rien ne s'affiche et rien ne casse.
import { supabase } from "./donnees.js";

const UNE = `<svg viewBox="0 0 16 12" width="15" height="11" aria-hidden="true"><path d="M1.5 6.5l3.5 3.5 7-8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const DEUX = `<svg viewBox="0 0 20 12" width="18" height="11" aria-hidden="true"><path d="M1 6.5l3.5 3.5 7-8M8 9l1 1 7-8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/** États de mes messages dans un fil : { id: { distribue, lu, luLe } }, ou null si la base ne les donne pas encore. */
export async function etatsMessages(fil) {
  const { data, error } = await supabase.rpc("etats_messages", { p_fil: fil }).then(r => r, () => ({ error: true }));
  if (error || !data) return null;
  return Object.fromEntries(data.map(e => [e.id, { distribue: !!e.distribue_le, lu: !!e.lu, luLe: e.lu_le }]));
}

/** Coches d'un message envoyé. `tr` : fonction de traduction (le back-office reste en français). */
export function coches(etat, tr = x => x) {
  if (!etat) return "";
  const [cls, svg, titre] = etat.lu ? ["lu", DEUX, "Lu"] : etat.distribue ? ["distribue", DEUX, "Distribué"] : ["envoye", UNE, "Envoyé"];
  return `<span class="coches ${cls}" title="${tr(titre)}" role="img" aria-label="${tr(titre)}">${svg}</span>`;
}

/** Ligne sous mon dernier message : « Lu à 14:32 », « Distribué » ou « Envoyé ». */
export function ligneEtat(etat, tr = x => x, locale = "fr-FR") {
  if (!etat) return "";
  const t = etat.lu ? (etat.luLe ? `${tr("Lu à")} ${new Date(etat.luLe).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}` : tr("Lu"))
    : etat.distribue ? tr("Distribué") : tr("Envoyé");
  return `${coches(etat, tr)} ${t}`;
}

/** Tout message en attente pour moi devient « distribué » (au plus une fois toutes les 20 s). */
let dernier = 0;
export function marquerDistribues() {
  if (Date.now() - dernier < 20000) return;
  dernier = Date.now();
  supabase.rpc("marquer_messages_distribues").then(() => null, () => null);
}
