// Confiance et anti-contournement (23 novembre 2026, version 1.0.69 — base-confiance-2311.sql) :
// • Vitrine des professionnels (conciergerie, hôtel, entreprise, société de nettoyage) : logo, nom commercial, ville, description.
//   Aucune coordonnée : numéros, e-mails, liens et réseaux sont masqués par le serveur (enregistrer_vitrine).
// • Côté client, « Qui vient » : prénom et photo d'identité du Cleaneur (pièce de son dossier), vitrine de sa société.
// • Côté Cleaneur, « Chez qui » : vitrine du client professionnel, sur la mission.
// Mêmes écrans dans l'application (Vitrines.kt).
import { icone } from "./icones.js";
import { supabase, reduirePhoto } from "./donnees.js";
import { tr, traduire } from "./langue.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const urlLogo = chemin => chemin ? supabase.storage.from("vitrines").getPublicUrl(chemin).data.publicUrl : "";
/** SIRET de la société (ou de l'entreprise) : sert à lire la date de création dans le registre officiel. */
const siretVitrine = p => [p.siret_societe, p.siret].map(x => String(x || "").replace(/\D/g, "")).find(x => x.length === 14) || "";
/** Logo : fond blanc (les PNG transparents ne deviennent pas noirs en JPEG), 400 px au plus. */
async function logoJpeg(fichier) {
  const img = await createImageBitmap(fichier);
  const r = Math.min(1, 400 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.width * r)); c.height = Math.max(1, Math.round(img.height * r));
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, ko) => c.toBlob(b => b ? ok(b) : ko(new Error("image")), "image/jpeg", 0.88));
}
const initiales = nom => String(nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(m => m[0].toUpperCase()).join("");

/** Carte de présentation d'une vitrine (lecture seule). */
export function carteVitrine(v, surtitre = "") {
  if (!v || !v.nom) return "";
  const infos = [v.ville, v.depuis ? `${tr("depuis")} ${v.depuis}` : "", v.effectif, v.note ? `★ ${String(v.note).replace(".", ",")}` : ""].filter(Boolean);
  return `<div class="carte vitrine-carte">
    ${v.logo ? `<img class="vitrine-logo" src="${esc(urlLogo(v.logo))}" alt="">` : `<span class="vitrine-logo vide" aria-hidden="true">${esc(initiales(v.nom))}</span>`}
    <div>${surtitre ? `<span class="surtitre">${esc(surtitre)}</span>` : ""}<b>${esc(v.nom)}</b>${v.verifie ? ` <span class="tampon vert">✓ ${tr("Vérifié Cleaneroo")}</span>` : ""}
      ${infos.length ? `<p class="petit" style="margin:2px 0 0">${infos.map(esc).join(" · ")}</p>` : ""}
      ${v.description ? `<p class="petit" style="margin:6px 0 0">${esc(v.description)}</p>` : ""}</div></div>`;
}

/** Éditeur de la vitrine (espace Conciergerie, Hôtels, Entreprise, et Société de nettoyage). */
export function blocVitrine(p) {
  const v = p.vitrine || {};
  return `<div id="vitrine-pro"><h2 class="titre-section">${icone("commerce")} ${tr("Ma vitrine")}</h2>
    <p class="petit" style="margin-top:0">${tr("Ce que voient les Cleaneurs (ou vos clients) avant de travailler avec vous : logo, nom, ville et quelques mots. Pas de numéro, d'e-mail ni de site : ils sont masqués automatiquement, tout passe par Cleaneroo.")}</p>
    <form class="carte" id="form-vitrine" novalidate>
      <div class="vitrine-edition"><label class="vitrine-logo-choix">${v.logo ? `<img class="vitrine-logo" src="${esc(urlLogo(v.logo))}" alt="">` : `<span class="vitrine-logo vide">＋</span>`}
        <span class="petit">${tr("Logo")}</span><input type="file" accept="image/png,image/jpeg,image/webp,image/heic,image/heif" hidden data-logo></label>
        <div style="flex:1"><label class="champ">${tr("Nom commercial")}<input name="nom" maxlength="80" value="${esc(v.nom || p.societe || "")}"></label>
          <div class="grille-2"><label class="champ">${tr("Ville")}<input name="ville" maxlength="60" value="${esc(v.ville || p.ville || "")}"></label>
            <label class="champ">${tr("En activité depuis (année)")}<input name="depuis" inputmode="numeric" maxlength="4" value="${esc(v.depuis || "")}"${siretVitrine(p) ? " readonly" : ""}>
              <small class="petit muet" data-depuis-source>${siretVitrine(p) ? tr("Recherche dans le registre officiel…") : ""}</small></label></div></div></div>
      <label class="champ">${tr("Taille (ex. : 12 biens gérés, 8 salariés)")}<input name="effectif" maxlength="40" value="${esc(v.effectif || "")}"></label>
      <label class="champ">${tr("Présentation (400 caractères)")}<textarea name="description" maxlength="400" rows="4">${esc(v.description || "")}</textarea></label>
      <input type="hidden" name="logo" value="${esc(v.logo || "")}">
      <p class="erreur" data-erreur-vitrine></p>
      <button class="bouton plein" type="submit">${tr("Enregistrer ma vitrine")}</button>
      <div data-apercu-vitrine style="margin-top:12px">${v.nom ? `<p class="petit muet" style="margin:0 0 6px">${tr("Aperçu")}</p>${carteVitrine(v)}` : ""}</div>
    </form></div>`;
}

export function brancherVitrine(vue, p, recharger) {
  const f = vue.querySelector("#form-vitrine");
  if (!f) return;
  const err = f.querySelector("[data-erreur-vitrine]");
  // 09/12/2026 (Vincent : « l'insertion du logo ne fonctionne pas ») : l'envoi demandait d'écraser un fichier existant (upsert),
  // ce qui exige un droit de lecture sur le stockage que personne n'a : aucun logo n'était jamais enregistré. Nom unique, sans écrasement,
  // puis la vitrine est enregistrée tout de suite pour garder le logo.
  f.querySelector("[data-logo]").onchange = async e => {
    const fichier = e.target.files?.[0]; if (!fichier) return;
    err.textContent = tr("Envoi du logo…");
    let image;
    try { image = await logoJpeg(fichier); } catch { err.textContent = tr("Ce format d'image n'est pas pris en charge : choisissez un logo en PNG ou en JPG."); e.target.value = ""; return; }
    try {
      const chemin = `${p.id}/logo-${Date.now()}.jpg`;
      const { error } = await supabase.storage.from("vitrines").upload(chemin, image, { contentType: "image/jpeg", upsert: false, cacheControl: "31536000" });
      if (error) throw error;
      f.logo.value = chemin;
      f.querySelector(".vitrine-logo-choix .vitrine-logo").outerHTML = `<img class="vitrine-logo" src="${esc(urlLogo(chemin))}" alt="">`;
      err.textContent = "";
      if (f.nom.value.trim()) f.requestSubmit(); else err.textContent = tr("Logo ajouté. Indiquez le nom commercial puis enregistrez la vitrine.");
    } catch { err.textContent = tr("Le logo n'a pas pu être envoyé. Réessayez."); }
    e.target.value = "";
  };
  // « En activité depuis » (09/12/2026, Vincent : « ça doit être tiré du Kbis ») : l'année de création inscrite au registre officiel
  // des entreprises (INSEE et registre national des entreprises, la même source que le Kbis). Modifiable seulement si le registre ne répond pas.
  const siret = siretVitrine(p), source = f.querySelector("[data-depuis-source]");
  if (siret) import("./siret-officiel.js").then(m => m.consulterEntreprise(siret)).then(r => {
    const annee = String(r?.fiche?.creeLe || "").slice(0, 4);
    if (r?.etat === "ok" && /^\d{4}$/.test(annee)) {
      f.depuis.value = annee; f.depuis.readOnly = true;
      source.textContent = `${tr("Date de création au registre officiel des entreprises")} : ${new Date(r.fiche.creeLe).toLocaleDateString("fr-FR")}`;
    } else { f.depuis.readOnly = false; source.textContent = tr("Registre officiel indisponible : indiquez l'année vous-même."); }
  }).catch(() => { f.depuis.readOnly = false; source.textContent = tr("Registre officiel indisponible : indiquez l'année vous-même."); });
  f.onsubmit = async e => {
    e.preventDefault();
    if (!f.nom.value.trim()) { err.textContent = tr("Indiquez le nom commercial."); return; }
    const { data, error } = await supabase.rpc("enregistrer_vitrine", { p_vitrine: {
      nom: f.nom.value, ville: f.ville.value, depuis: f.depuis.value, effectif: f.effectif.value, description: f.description.value, logo: f.logo.value } });
    if (error || !data) { err.textContent = tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."); return; }
    const masque = JSON.stringify(data).includes("[coordonnées masquées]");
    err.textContent = masque ? tr("Enregistré. Les coordonnées ont été masquées : tout passe par Cleaneroo.") : "";
    if (!masque) recharger(); else f.querySelector("[data-apercu-vitrine]").innerHTML = carteVitrine({ ...data, verifie: false });
  };
}

/** Client : qui vient faire la prestation (photo d'identité, prénom, société). Inséré avant « avant ». */
export async function blocQuiVient(avant, reference) {
  if (!avant || !reference) return;
  const { data: q } = await supabase.rpc("qui_vient", { p_reference: reference }).catch(() => ({ data: null }));
  if (!q || !avant.isConnected) return;
  let photo = "";
  if (q.photo) { const { data } = await supabase.storage.from("documents-cleaneurs").createSignedUrl(q.photo, 3600).catch(() => ({ data: null })); photo = data?.signedUrl || ""; }
  const boite = document.createElement("div");
  boite.className = "carte qui-vient";
  boite.style.marginBottom = "14px";
  boite.innerHTML = `<div class="qui-vient-tete">${photo ? `<img class="photo-identite" src="${esc(photo)}" alt="">` : `<span class="photo-identite vide">${esc(initiales(q.prenom))}</span>`}
      <div><span class="surtitre">${tr("Votre Cleaneur")}</span><b>${esc(q.prenom || "")}</b>
        <p class="petit" style="margin:2px 0 0">${tr(photo ? "Photo vérifiée par Cleaneroo : c'est bien cette personne qui vient." : "Cleaneur vérifié par Cleaneroo.")}</p></div></div>
    ${q.societe && q.societe.nom ? carteVitrine(q.societe, tr("Sa société")) : ""}
    <p class="petit muet" style="margin:8px 0 0">${icone("message")} ${tr("Pour échanger, utilisez la messagerie de la prestation : vos coordonnées restent privées.")}</p>`;
  avant.parentNode.insertBefore(boite, avant);
  traduire(boite);
}

/** Cleaneur : vitrine du client professionnel sur chaque carte de mission (data-chez-qui). */
export function remplirChezQui(vue) {
  vue.querySelectorAll("[data-chez-qui]").forEach(async boite => {
    if (boite.dataset.rempli) return;
    boite.dataset.rempli = "1";
    const { data } = await supabase.rpc("chez_qui", { p_reference: boite.dataset.chezQui }).catch(() => ({ data: null }));
    if (data && data.nom && boite.isConnected) { boite.innerHTML = carteVitrine(data, tr("Chez")); traduire(boite); }
  });
}
