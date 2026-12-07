// Back-office, rubrique « À corriger » (démo, partie 4, 4 décembre 2026) : les notes posées par les administrateurs
// sur les écrans de la démo (table notes_demo, captures dans le stockage privé notes-demo). Trois états : à faire, en cours, corrigé.
import { supabase } from "./donnees.js";
import { icone } from "./icones.js";
import { ESPACES_DEMO, espaceDemo, APPAREILS } from "./demo-ecrans.js";
import { SITUATIONS } from "./demo.js";
import { confirmer, annoncer } from "./gestion-dialogue.js";   // fenêtres maison du back-office (07/12/2026)

export const ETATS_NOTES = { a_faire: "À faire", en_cours: "En cours", corrige: "Corrigé" };
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const date = d => new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
let filtre = "a_faire";

/** Adresse du pilote de démo ouvert sur l'écran de la note (même espace, situation, appareil, langue). */
export function lienDemoNote(n) {
  const q = new URLSearchParams({ note: n.id });
  return `/demo.html?${q}`;
}

export async function ecranNotes(vue, titre) {
  vue.innerHTML = `${titre}<p class="muet">Chargement…</p>`;
  const { data, error } = await supabase.from("notes_demo").select("*").order("cree_le", { ascending: false });
  if (error) {
    vue.innerHTML = `${titre}<div class="carte"><b>La liste « À corriger » n'est pas encore installée.</b>
      <p class="petit">Il faut exécuter une fois <code>outils/base-notes-demo.sql</code> dans Supabase (SQL Editor).</p></div>`;
    return;
  }
  const notes = data || [];
  const nb = e => notes.filter(n => n.etat === e).length;
  const liste = notes.filter(n => filtre === "toutes" || n.etat === filtre);
  const urls = new Map(await Promise.all(liste.filter(n => n.capture).map(async n =>
    [n.id, (await supabase.storage.from("notes-demo").createSignedUrl(n.capture, 3600)).data?.signedUrl])));
  vue.innerHTML = `${titre}
    <p class="muet">Notes posées par l'équipe sur les écrans de la démo (bouton « Note sur cet écran » du pilote). Rien n'est corrigé automatiquement.</p>
    <div class="bo-filtres" role="group" aria-label="État">${[...Object.entries(ETATS_NOTES), ["toutes", "Toutes"]].map(([e, nom]) =>
      `<button type="button" class="${filtre === e ? "choisi" : ""}" data-filtre-note="${e}">${nom} <span class="tampon">${e === "toutes" ? notes.length : nb(e)}</span></button>`).join("")}</div>
    ${liste.length ? `<div class="notes-demo">${liste.map(n => `<article class="carte note-demo">
      ${urls.get(n.id) ? `<a href="${esc(urls.get(n.id))}" target="_blank" rel="noopener"><img src="${esc(urls.get(n.id))}" alt="Capture de l'écran"></a>` : ""}
      <div><p class="petit muet">${esc(espaceDemo(n.espace)?.nom || n.espace)} · ${esc(n.ecran)} · ${esc(SITUATIONS[n.situation]?.nom || n.situation || "")}
        · ${esc(APPAREILS[n.appareil]?.nom || n.appareil || "")} · ${esc((n.langue || "").toUpperCase())} · ${date(n.cree_le)}</p>
        <p style="white-space:pre-wrap;margin:6px 0 10px">${esc(n.texte)}</p>
        <div class="note-actions"><label class="petit">État <select data-etat-note="${n.id}">${Object.entries(ETATS_NOTES).map(([e, nom]) =>
          `<option value="${e}" ${n.etat === e ? "selected" : ""}>${nom}</option>`).join("")}</select></label>
          <a class="lien-bouton" href="${lienDemoNote(n)}" target="_blank" rel="noopener">${icone("agrandir")} Ouvrir dans la démo</a>
          <button type="button" class="lien-bouton" style="color:var(--erreur)" data-supprimer-note="${n.id}">Supprimer</button></div></div></article>`).join("")}</div>`
      : `<div class="carte"><p class="muet" style="margin:0">Aucune note ${filtre === "toutes" ? "" : `« ${ETATS_NOTES[filtre].toLowerCase()} »`} pour l'instant.</p></div>`}
    <style>.notes-demo{display:grid;gap:12px}.note-demo{display:grid;grid-template-columns:minmax(0,220px) minmax(0,1fr);gap:16px;align-items:start}
      .note-demo img{width:100%;border-radius:10px;border:1px solid var(--separateur)}.note-actions{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
      .note-demo:not(:has(img)){grid-template-columns:minmax(0,1fr)}@media(max-width:700px){.note-demo{grid-template-columns:minmax(0,1fr)}}</style>`;
  vue.querySelectorAll("[data-filtre-note]").forEach(b => b.onclick = () => { filtre = b.dataset.filtreNote; ecranNotes(vue, titre); });
  vue.querySelectorAll("[data-etat-note]").forEach(s => s.onchange = async () => {
    const { error: e } = await supabase.from("notes_demo").update({ etat: s.value }).eq("id", s.dataset.etatNote);
    if (e) annoncer("Changement impossible : " + e.message, { erreur: true }); else ecranNotes(vue, titre);
  });
  vue.querySelectorAll("[data-supprimer-note]").forEach(b => b.onclick = async () => {
    if (!await confirmer({ titre: "Supprimer cette note ?", texte: "La note et sa capture sont effacées.", bouton: "Supprimer", danger: true })) return;
    const n = notes.find(x => x.id === b.dataset.supprimerNote);
    if (n?.capture) await supabase.storage.from("notes-demo").remove([n.capture]);
    const { error: e } = await supabase.from("notes_demo").delete().eq("id", n.id);
    if (e) annoncer("Suppression impossible : " + e.message, { erreur: true }); else ecranNotes(vue, titre);
  });
}
export { ESPACES_DEMO };
