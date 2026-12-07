// Back-office : fenêtres et messages maison (07/12/2026, Vincent : « techniquement c'est pas fluide »).
// Remplacent les fenêtres du navigateur (confirm, prompt, alert) : même style que le back-office, motifs prêts à cliquer,
// Échap ou « Annuler » pour fermer, et un message en bas de l'écran après chaque action (« Dossier validé »).
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Ouvre une fenêtre et renvoie une promesse : la valeur choisie, ou null si l'administrateur annule. */
function fenetre(html, lire, brancher = null) {
  return new Promise(resolve => {
    const d = document.createElement("dialog");
    d.className = "bo-dialogue";
    d.innerHTML = `<form method="dialog" class="bo-dialogue-boite">${html}</form>`;
    document.body.append(d);
    let valeur = null;
    const f = d.querySelector("form");
    f.addEventListener("submit", e => {
      const bouton = e.submitter;
      if (bouton?.value !== "ok") { valeur = null; return; }
      const v = lire ? lire(f) : true;
      if (v === undefined) { e.preventDefault(); return; }   // saisie incomplète : la fenêtre reste ouverte
      valeur = v;
    });
    d.addEventListener("close", () => { d.remove(); resolve(valeur); });
    d.addEventListener("click", e => { if (e.target === d) d.close(); });   // clic à côté = annuler
    if (brancher) brancher(d);
    d.showModal();
    (d.querySelector("[autofocus]") || d.querySelector("button[value=ok]"))?.focus();
  });
}

/** Confirmation : { titre, texte, bouton, danger } → true / null. */
export function confirmer({ titre, texte = "", bouton = "Confirmer", danger = false, annuler = "Annuler" }) {
  return fenetre(`<h2>${esc(titre)}</h2>${texte ? `<p>${texte}</p>` : ""}
    <div class="bo-dialogue-boutons"><button type="submit" value="non" class="bo-dialogue-second">${esc(annuler)}</button>
      <button type="submit" value="ok" class="${danger ? "bo-dialogue-danger" : "bo-dialogue-plein"}">${esc(bouton)}</button></div>`);
}

/** Motif : { titre, texte, motifs: [libellés à cliquer], valeur, bouton, danger, obligatoire, aide } → texte saisi / null.
 *  Les motifs cliqués s'ajoutent au texte (séparés par « ; »), que l'administrateur peut retoucher avant d'envoyer. */
export function demanderMotif({ titre, texte = "", motifs = [], valeur = "", bouton = "Envoyer", danger = true, obligatoire = true, aide = "", lignes = 3 }) {
  const html = `<h2>${esc(titre)}</h2>${texte ? `<p>${texte}</p>` : ""}
    ${motifs.length ? `<div class="bo-motifs" role="group" aria-label="Motifs fréquents">${motifs.map(m => `<button type="button" class="bo-motif" data-motif="${esc(m)}" aria-pressed="false">${esc(m)}</button>`).join("")}</div>` : ""}
    <label class="bo-dialogue-champ"><span>${esc(aide || "Motif")}</span><textarea name="motif" rows="${lignes}" maxlength="500" ${motifs.length ? "" : "autofocus"}>${esc(valeur)}</textarea></label>
    <p class="bo-dialogue-erreur" data-erreur hidden>Choisissez un motif ou écrivez-le.</p>
    <div class="bo-dialogue-boutons"><button type="submit" value="non" class="bo-dialogue-second">Annuler</button>
      <button type="submit" value="ok" class="${danger ? "bo-dialogue-danger" : "bo-dialogue-plein"}">${esc(bouton)}</button></div>`;
  return fenetre(html, f => {
    const v = f.motif.value.trim();
    if (obligatoire && !v) { f.querySelector("[data-erreur]").hidden = false; f.motif.focus(); return undefined; }
    return v;
  }, d => d.querySelectorAll("[data-motif]").forEach(b => b.onclick = () => {
    // Motifs à cliquer : ajoutés ou retirés du texte.
    const t = d.querySelector("textarea"), m = b.dataset.motif;
    const parts = t.value.split(/\s*;\s*/).map(x => x.trim()).filter(Boolean);
    const i = parts.indexOf(m);
    if (i >= 0) parts.splice(i, 1); else parts.push(m);
    t.value = parts.join(" ; ");
    b.setAttribute("aria-pressed", String(i < 0));
    d.querySelector("[data-erreur]").hidden = true;
  }));
}

/** Saisie de confirmation (suppression d'un compte) : l'administrateur retape un texte exact. → true / null. */
export function confirmerEnTapant({ titre, texte = "", attendu, bouton = "Supprimer définitivement" }) {
  return fenetre(`<h2>${esc(titre)}</h2>${texte ? `<p>${texte}</p>` : ""}
    <label class="bo-dialogue-champ"><span>Pour confirmer, tapez : <b>${esc(attendu)}</b></span><input name="saisie" autocomplete="off" autofocus></label>
    <p class="bo-dialogue-erreur" data-erreur hidden>Le texte ne correspond pas : rien n'est supprimé.</p>
    <div class="bo-dialogue-boutons"><button type="submit" value="non" class="bo-dialogue-second">Annuler</button>
      <button type="submit" value="ok" class="bo-dialogue-danger">${esc(bouton)}</button></div>`,
  f => { if (f.saisie.value.trim().toLowerCase() !== String(attendu).toLowerCase()) { f.querySelector("[data-erreur]").hidden = false; return undefined; } return true; });
}

/** Message en bas de l'écran (5 s), avec un bouton facultatif : annoncer("Dossier validé", { libelle: "Dossier suivant", action }). */
export function annoncer(texte, { libelle = "", action = null, erreur = false, duree = 5000 } = {}) {
  let zone = document.getElementById("bo-annonces");
  if (!zone) { zone = document.createElement("div"); zone.id = "bo-annonces"; zone.className = "bo-annonces"; zone.setAttribute("aria-live", "polite"); document.body.append(zone); }
  zone.querySelectorAll(".bo-annonce").forEach(x => x.remove());   // un seul message à la fois : le plus récent
  const a = document.createElement("div");
  a.className = `bo-annonce${erreur ? " erreur" : ""}`;
  a.innerHTML = `<span>${esc(texte)}</span>${libelle ? `<button type="button">${esc(libelle)}</button>` : ""}`;
  if (libelle && action) a.querySelector("button").onclick = () => { a.remove(); action(); };
  zone.append(a);
  setTimeout(() => a.classList.add("sortie"), duree);
  setTimeout(() => a.remove(), duree + 400);
}
