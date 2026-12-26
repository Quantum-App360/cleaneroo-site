// Back-office, accueil : « À décider » (26/12/2026, étape 2 « gestion par exception »). Seulement ce qui demande une décision
// humaine ; tout le reste tourne seul. Mêmes chiffres que le bilan du lundi (a_decider, outils/base-a-decider.sql).
import { supabase } from "./donnees.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/** Garde les seules lignes non nulles, les plus nombreuses d'abord. */
export const aDecider = (liste = []) => liste.filter(x => Number(x.nombre) > 0).sort((a, b) => b.nombre - a.nombre);

export async function blocADecider(el, aller = () => {}) {
  if (!el) return;
  const { data, error } = await supabase.rpc("a_decider");
  if (error || !el.isConnected) return;
  const l = aDecider(data || []);
  el.innerHTML = `<section class="bo-verre bo-file" aria-labelledby="titre-decider"><h2 id="titre-decider">À décider${l.length ? ` <span class="bo-pastille-corail">${l.length}</span>` : ""}</h2>
    ${l.length ? `<ul class="bo-file-liste">${l.map(x => `<li><span class="bo-file-attente">${esc(x.nombre)}</span><span class="bo-file-qui"><b>${esc(x.titre)}</b></span>
      <button type="button" class="bo-lien" data-decider="${esc(x.onglet)}">Voir ›</button></li>`).join("")}</ul>`
      : `<p class="bo-file-sous">Aucune décision à prendre : tout tourne. Le bilan du lundi arrive chaque semaine par e-mail.</p>`}</section>`;
  el.querySelectorAll("[data-decider]").forEach(b => b.onclick = () => b.dataset.decider === "accueil" ? el.nextElementSibling?.scrollIntoView({ behavior: "smooth" }) : aller(b.dataset.decider));
}
