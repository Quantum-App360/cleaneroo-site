// Back-office, accueil « Aujourd'hui » (25/12/2026, Michael) : file des pièces en attente et comptes à réorienter.
// Toutes les pièces à vérifier, de tous les comptes (y compris celles envoyées depuis un compte client, invisibles dans la liste
// des dossiers Cleaners), triées de la plus ancienne à la plus récente, en rouge au-delà de 48 heures. Juste dessous, les comptes
// client qui veulent en fait travailler (signaux : pièces, message, réponse « Travailler »), avec l'envoi du guide en un clic.
import { supabase } from "./donnees.js";
import { nomPiece } from "./gestion-verification.js";
import { envoyerSupport } from "./gestion-messenger.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const RAISONS = { pieces: "a envoyé des pièces", message: "a écrit pour travailler", intention: "a répondu « Travailler »" };
export const attente = h => h < 24 ? `${h} h` : `${Math.floor(h / 24)} j`;

/** Regroupe les pièces par personne, la plus ancienne attente d'abord. */
export function grouperPieces(pieces = []) {
  const parPersonne = new Map();
  for (const x of pieces) { const g = parPersonne.get(x.profil_id) || { ...x, types: [], heures: 0 }; g.types.push(x.type); g.heures = Math.max(g.heures, x.heures); parPersonne.set(x.profil_id, g); }
  return [...parPersonne.values()].sort((a, b) => b.heures - a.heures);
}

export const texteGuide = prenom => `Bonjour ${prenom || ""},\n\nMerci pour votre inscription sur Cleaneroo. Votre compte est aujourd'hui un compte client, fait pour réserver des ménages : pour recevoir des missions ou des offres d'emploi, il faut ajouter le bon espace, en 2 minutes, depuis votre compte :\n\n- « Cleaner indépendant » si vous avez un SIRET (auto-entrepreneur) ;\n- « Salarié(e) sans SIRET » si vous n'en avez pas (emploi CESU chez des particuliers).\n\nVos informations et les pièces déjà envoyées sont conservées. Une question ? Répondez simplement à ce message.\n\nL'équipe Cleaneroo`;

export async function blocFileAttente(el, aller = () => {}) {
  if (!el) return;
  const [pi, co] = await Promise.all([supabase.rpc("pieces_en_attente").then(r => r.data || [], () => []), supabase.rpc("comptes_a_reorienter").then(r => r.data || [], () => [])]);
  if (!el.isConnected) return;
  const groupes = grouperPieces(pi), aReorienter = co.filter(x => !x.reoriente_le);
  if (!groupes.length && !aReorienter.length) { el.innerHTML = ""; return; }
  const vieux = groupes.filter(g => g.heures >= 48).length;
  el.innerHTML = `<section class="bo-verre bo-file" aria-labelledby="titre-file">
    <h2 id="titre-file">Pièces en attente${groupes.length ? ` <span class="bo-pastille-corail">${pi.length}</span>` : ""}</h2>
    ${groupes.length ? `<p class="bo-file-sous">${vieux ? `${vieux} personne${vieux > 1 ? "s attendent" : " attend"} depuis plus de 48 h.` : "Tout a moins de 48 h."} De la plus ancienne à la plus récente.</p>
      <p><button type="button" class="bo-inter-bouton" data-rafale>Vérification rapide : ${pi.length} pièce${pi.length > 1 ? "s" : ""}, une par une ›</button></p>
      <ul class="bo-file-liste">${groupes.map(g => `<li class="${g.heures >= 48 ? "retard" : ""}"><span class="bo-file-attente">${attente(g.heures)}</span>
        <span class="bo-file-qui"><b>${esc(`${g.prenom || ""} ${g.nom || ""}`.trim() || "Sans nom")}</b><small>${esc(g.types.map(nomPiece).join(", "))}${g.compte_client ? " · <em>compte client : à réorienter</em>" : ""}</small></span>
        ${g.compte_client ? `<button type="button" class="bo-lien" data-guide="${esc(g.profil_id)}" data-prenom="${esc(g.prenom || "")}">Envoyer le guide ›</button>` : `<button type="button" class="bo-lien" data-aller="verifier">Vérifier ›</button>`}</li>`).join("")}</ul>` : `<p class="bo-file-sous">Aucune pièce en attente.</p>`}
    ${aReorienter.length ? `<h2 style="margin-top:14px">Comptes à réorienter <span class="bo-pastille-corail">${aReorienter.length}</span></h2>
      <p class="bo-file-sous">Comptes client qui veulent en fait travailler. Un e-mail part tout seul une fois ; le guide guide aussi la personne dans son espace.</p>
      <ul class="bo-file-liste">${aReorienter.map(x => `<li><span class="bo-file-attente">client</span><span class="bo-file-qui"><b>${esc(`${x.prenom || ""} ${x.nom || ""}`.trim() || "Sans nom")}</b>
        <small>${esc((x.raisons || []).map(r => RAISONS[r] || r).join(", "))}${x.ville ? ` · ${esc(x.ville)}` : ""} · ${x.guide_envoye_le ? `e-mail envoyé le ${new Date(x.guide_envoye_le).toLocaleDateString("fr-FR")}` : "e-mail prévu demain matin"}</small></span>
        <button type="button" class="bo-lien" data-guide="${esc(x.id)}" data-prenom="${esc(x.prenom || "")}">Envoyer le guide ›</button></li>`).join("")}</ul>` : ""}
    <p class="bo-file-sous" data-etat-file role="status"></p></section>`;
  el.querySelectorAll("[data-aller]").forEach(b => b.onclick = () => aller(b.dataset.aller));
  const rafale = el.querySelector("[data-rafale]");
  if (rafale) rafale.onclick = async () => { const { ouvrirRafale } = await import("./gestion-rafale.js"); ouvrirRafale({ aller, fini: () => blocFileAttente(el, aller) }); };
  el.querySelectorAll("[data-guide]").forEach(b => b.onclick = async () => {
    if (!confirm(`Envoyer le guide « bon espace » à ${b.dataset.prenom || "cette personne"} dans la messagerie Cleaneroo ?`)) return;
    b.disabled = true;
    const erreur = await envoyerSupport(`support:${b.dataset.guide}`, texteGuide(b.dataset.prenom));
    el.querySelector("[data-etat-file]").textContent = erreur || `Guide envoyé à ${b.dataset.prenom || "la personne"}.`;
    if (erreur) b.disabled = false; else b.textContent = "Guide envoyé ✓";
  });
}
