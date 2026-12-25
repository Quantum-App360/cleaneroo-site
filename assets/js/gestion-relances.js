// Back-office, espace Prospection : « Dossiers à relancer » (25/12/2026, Michael : « un clic par message, gratuit »).
// Les inscrits dont le dossier est incomplet, avec un message WhatsApp personnel déjà écrit. Rien ne part sans l'administrateur,
// et tout reste bloqué tant que le feu vert n'est pas donné (prospection_reglages.relances_ouvertes). Base : outils/base-relances-whatsapp.sql.
import { supabase } from "./donnees.js";
import { annoncer } from "./gestion-dialogue.js";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const RANGS = ["1re relance", "2e relance", "Dernière relance"];
/** Numéro au format 0612345678, ou null. */
export function mobileFrancais(t) { const n = String(t || "").replace(/\D/g, "").replace(/^(0033|33)(?=\d{9}$)/, "0"); return /^0[67]\d{8}$/.test(n) ? n : null; }
export function messageRelance({ prenom = "", manques = [], cesu = false, nb = 0 }) {
  const derniere = nb >= 2, p = String(prenom || "").trim();
  return `Bonjour${p ? ` ${p}` : ""},\n\nIci l'équipe Cleaneroo. ${derniere ? "C'est notre dernier rappel : nous gardons votre dossier et vous pourrez le compléter quand vous voudrez." : "Merci pour votre inscription."} ${manques.length > 1 ? "Il manque encore" : "Il ne manque plus que"} :\n${manques.map(m => `- ${m}`).join("\n")}\n\nTout se fait dans votre ${cesu ? "espace Emploi CESU" : "espace Cleaner, rubrique « Mon dossier »"} : https://cleaneroo.fr/#/compte/cleaneur\n\n${derniere ? "" : "Nous préparons l'ouverture aux clients et nous vous préviendrons dès qu'elle aura lieu. Rien ne presse, avancez à votre rythme. "}L'inscription reste gratuite et sans engagement.\n\nSi vous ne souhaitez plus recevoir de rappel, répondez simplement STOP.\n\nL'équipe Cleaneroo`;
}
export function lienRelance(d, indicatif) { const t = mobileFrancais(d.telephone); return t ? `https://wa.me/${indicatif(t)}${t.slice(1)}?text=${encodeURIComponent(messageRelance(d))}` : null; }

export async function ouvrirRelances(boite, { ouvertes, indicatif, basculer }) {
  const r = await supabase.rpc("dossiers_a_relancer").then(x => x, () => ({ error: true }));
  if (!boite.isConnected) return;
  if (r.error || !Array.isArray(r.data)) { boite.innerHTML = `<h2>Dossiers à relancer</h2><p style="opacity:.8">La liste ne peut pas s'afficher pour le moment. Réessayez dans un instant.</p>`; return; }
  let liste = r.data;
  const dessiner = () => {
    const dus = liste.filter(d => Date.parse(d.due_le) <= Date.now()), plusTard = liste.length - dus.length;
    boite.innerHTML = `<h2>Dossiers à relancer (${dus.length})</h2>
      <p style="margin-top:0;opacity:.85">Des personnes déjà inscrites, dont le dossier est incomplet. Un clic ouvre WhatsApp avec le message prêt ; vous l'envoyez vous-même. Rythme : 3 jours après l'inscription, puis 14 jours, puis 21 jours, et on s'arrête.${plusTard ? ` ${plusTard} autre${plusTard > 1 ? "s" : ""} dossier${plusTard > 1 ? "s" : ""} à relancer plus tard.` : ""}</p>
      <div class="pr-actions" style="margin-bottom:12px"><span class="pr-etiq ${ouvertes ? "vert" : "orange"}" style="margin:0;font-size:13px">${ouvertes ? "Feu vert donné" : "En attente du feu vert : envois bloqués"}</span>
        <button type="button" class="pr-btn gris" data-feu>${ouvertes ? "Remettre en pause" : "Donner le feu vert"}</button></div>
      <ul class="pr-liste">${dus.map(d => { const wa = lienRelance(d, indicatif);
        return `<li style="grid-template-columns:minmax(0,1fr)"><div><b>${esc(d.prenom || "Sans prénom")}</b><span class="pr-etiq">${RANGS[Math.min(d.nb, 2)]}</span><br><small>${esc([d.ville, `inscription du ${new Date(d.cree_le).toLocaleDateString("fr-FR")}`, `${d.manques.length} élément${d.manques.length > 1 ? "s" : ""} manquant${d.manques.length > 1 ? "s" : ""}`].filter(Boolean).join(" · "))}</small>
          <details><summary><small>Voir le message</small></summary><div class="pr-message">${esc(messageRelance(d))}</div></details></div>
          <div class="pr-actions">${!wa ? `<small>Pas de numéro de mobile</small>` : ouvertes ? `<a class="pr-btn plein" href="${esc(wa)}" target="_blank" rel="noopener" data-relance="${esc(d.id)}">Relancer par WhatsApp</a>` : `<button type="button" class="pr-btn gris" disabled style="opacity:.5;cursor:not-allowed">Relancer par WhatsApp</button>`}
            <button type="button" class="pr-btn gris" data-arret="${esc(d.id)}">Ne plus relancer</button></div></li>`; }).join("") || `<li><div style="opacity:.8">Personne à relancer aujourd'hui.</div></li>`}</ul>`;
    boite.querySelector("[data-feu]").onclick = async () => {
      if (!ouvertes && !confirm("Donner le feu vert aux relances ? Les boutons WhatsApp seront actifs. Rien ne part sans votre clic.")) return;
      if (await basculer(!ouvertes)) { ouvertes = !ouvertes; dessiner(); } };
    const retirer = id => { liste = liste.filter(d => d.id !== id); };
    boite.querySelectorAll("[data-relance]").forEach(a => a.addEventListener("click", async () => {
      const x = await supabase.rpc("relance_whatsapp_envoyee", { p_id: a.dataset.relance }).then(y => y, () => ({ error: true }));
      if (x.error || x.data !== "ok") return annoncer("L'envoi n'a pas été noté. Vérifiez avant de relancer cette personne.");
      retirer(a.dataset.relance); setTimeout(dessiner, 400); }));
    boite.querySelectorAll("[data-arret]").forEach(b => b.onclick = async () => { if (!confirm("Ne plus relancer cette personne ?")) return;
      const x = await supabase.rpc("arreter_relances", { p_id: b.dataset.arret }).then(y => y, () => ({ error: true }));
      if (x.error || x.data !== "ok") return annoncer("Pas enregistré. Réessayez dans un instant.");
      retirer(b.dataset.arret); dessiner(); });
  };
  dessiner();
}
