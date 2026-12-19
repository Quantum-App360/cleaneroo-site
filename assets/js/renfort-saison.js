// Renfort de saison (Mode Voyage, étape 2, 19/12/2026) : une conciergerie ou un hôtel publie un besoin, par exemple
// « 3 Cleaners du 20 décembre au 5 janvier à Gustavia ». Les Cleaners Pro, voyageurs ou du coin, proposent leurs services.
// Le demandeur retient ceux qu'il veut, puis réserve ses missions normalement sur Cleaneroo. Cleaneroo met en relation et
// n'est jamais employeur : pas de coordonnées échangées hors de la plateforme.
// Voir outils/base-voyage-2.sql. Tant que la base n'est pas à jour, l'encart ne s'affiche pas.
import { supabase } from "./donnees.js";
import { tr, traduire } from "./langue.js";
import { esc, afficherToast } from "./commun.js";
import { coordonnees } from "./cartes.js";

const jour = d => new Date(d).toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
const dateCourte = s => new Date(`${s}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });

export async function blocRenfortSaison(z, p) {
  if (!z) return;
  const [mes, rep] = await Promise.all([
    supabase.from("renforts_saison").select("*").eq("demandeur_id", p.id).order("debut", { ascending: false }).limit(20).then(r => r.error ? null : r.data),
    supabase.rpc("reponses_mes_renforts").then(r => r.error ? [] : (r.data || []))]);
  if (mes === null || !z.isConnected) return;     // base pas encore à jour : rien à afficher
  z.innerHTML = `<details class="carte renfort"${mes.length ? " open" : ""}><summary><b>${tr("Renfort de saison")}</b></summary>
    <p class="petit">${tr("Besoin de Cleaners en plus pour la haute saison ? Publiez votre besoin : des Cleaners Pro vérifiés, de la région ou de passage, vous proposent leurs services. Vous retenez ceux qui vous conviennent, puis vous réservez vos missions sur Cleaneroo comme d'habitude.")}</p>
    ${mes.map(r => { const rs = rep.filter(x => x.renfort_id === r.id); return `<div class="renfort-ligne"><b>${esc(r.titre)}</b>
      <p class="petit" style="margin:2px 0 6px">${esc(r.ville)} · ${tr("du")} ${esc(dateCourte(r.debut))} ${tr("au")} ${esc(dateCourte(r.fin))} · ${r.nb_cleaners} ${tr(r.nb_cleaners > 1 ? "Cleaners" : "Cleaner")} · ${tr(r.statut === "OUVERT" ? "Ouvert" : r.statut === "COMPLET" ? "Complet" : "Clos")}</p>
      ${rs.length ? rs.map(x => `<div class="renfort-reponse"><span><b>${esc(x.prenom || "")} ${esc(x.initiale || "")}.</b> · ${x.missions_faites} ${tr(x.missions_faites > 1 ? "missions réalisées" : "mission réalisée")}${x.message ? `<br><span class="petit">« ${esc(x.message)} »</span>` : ""}</span>
        ${x.statut === "PROPOSE" ? `<span><button type="button" class="bouton petit" data-retenir="${esc(x.id)}">${tr("Retenir")}</button> <button type="button" class="lien-bouton" data-decliner="${esc(x.id)}">${tr("Décliner")}</button></span>`
          : `<span class="petit">${tr(x.statut === "RETENU" ? "Retenu" : "Décliné")}</span>`}</div>`).join("") : `<p class="petit muet">${tr("Pas encore de réponse.")}</p>`}</div>`; }).join("")}
    <details class="renfort-ajout"${mes.length ? "" : " open"}><summary class="bouton petit">${tr("Publier un besoin")}</summary>
      <form data-form-renfort class="voyage-form" style="display:grid;gap:8px;margin-top:10px">
        <label class="champ">${tr("Intitulé")}<input name="titre" maxlength="120" required placeholder="${esc(tr("Ex. : Rotations des villas pendant les fêtes"))}"></label>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><label class="champ">${tr("Code postal")}<input name="cp" inputmode="numeric" maxlength="5" required></label><label class="champ">${tr("Ville")}<input name="ville" required></label></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><label class="champ">${tr("Du")}<input type="date" name="debut" required min="${jour(new Date())}"></label><label class="champ">${tr("Au")}<input type="date" name="fin" required min="${jour(new Date())}"></label></div>
        <label class="champ">${tr("Nombre de Cleaners")}<input type="number" name="nb" min="1" max="30" value="2" required></label>
        <label class="champ">${tr("Précisions (facultatif)")}<textarea name="details" maxlength="800" rows="3"></textarea></label>
        <p class="erreur" data-erreur-renfort></p><button class="bouton">${tr("Publier")}</button></form></details>
  </details>`;
  traduire(z);
  const f = z.querySelector("[data-form-renfort]"), err = z.querySelector("[data-erreur-renfort]");
  f.onsubmit = async e => {
    e.preventDefault(); err.textContent = "";
    const cp = f.cp.value.trim(), ville = f.ville.value.trim();
    if (!/^\d{5}$/.test(cp)) return void (err.textContent = tr("Code postal à 5 chiffres."));
    if (f.fin.value < f.debut.value) return void (err.textContent = tr("La date de fin doit suivre la date de début."));
    const pos = await coordonnees("", cp, ville).catch(() => null);
    const { error } = await supabase.from("renforts_saison").insert({ demandeur_id: p.id, titre: f.titre.value.trim(), ville, code_postal: cp, lat: pos?.lat ?? null, lon: pos?.lon ?? null,
      debut: f.debut.value, fin: f.fin.value, nb_cleaners: +f.nb.value, details: f.details.value.trim() || null });
    if (error) { err.textContent = tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."); return; }
    afficherToast(tr("Besoin publié : les Cleaners Pro peuvent maintenant vous proposer leurs services."), "succes"); blocRenfortSaison(z, p);
  };
  const decider = (sel, oui) => z.querySelectorAll(sel).forEach(b => b.onclick = async () => {
    b.disabled = true; const id = b.dataset.retenir || b.dataset.decliner;
    const { error } = await supabase.rpc("decider_renfort", { p_reponse: id, p_retenu: oui });
    if (error) { b.disabled = false; afficherToast(tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."), "erreur"); return; }
    blocRenfortSaison(z, p);
  });
  decider("[data-retenir]", true); decider("[data-decliner]", false);
}
