// « Pour un proche » (24/12/2026, Michael) — base : outils/base-proche.sql ; photo : fonction serveur « proche-photo ».
// Réserver pour un parent, un enfant ou un autre proche. Celui qui réserve reste le client : il paie, reçoit la facture et valide.
// Le proche a sa page sans compte (#/proche/<référence>/<jeton>) : jour et heure, prénom et photo du Cleaner, mot de passe du
// jour (le Cleaner le donne en arrivant), « Tout s'est bien passé », « Signaler un souci », « Appeler Cleaneroo ».
// Aucun frais pour Cleaneroo : e-mail (Resend) si le proche a une adresse, sinon le client lui envoie le lien depuis son téléphone.
// Aucune donnée de santé n'est demandée. Données effacées 6 mois après la prestation. Même parcours à reporter dans les applis.
import { supabase } from "./donnees.js";
import { icone } from "./icones.js";
import { tr, traduire } from "./langue.js";
import { dateHeure } from "./regles.js";
import { rubrique } from "./catalogue.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const remplir = (t, v) => tr(t).replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");
export const TELEPHONE_CLEANEROO = "06 98 75 13 38";
export const LIENS_PROCHE = [["parent", "Mon parent"], ["grand_parent", "Mon grand-parent"], ["enfant", "Mon enfant"], ["autre", "Un autre proche"]];
const telValide = t => (t || "").replace(/\D/g, "").length >= 10;
const emailValide = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test((e || "").trim());

/** Contrôle du formulaire (fonction pure, testée) : prénom obligatoire ; e-mail et téléphone facultatifs mais valides. */
export function procheValide(p) {
  if (!p || !(p.prenom || "").trim()) return false;
  if ((p.email || "").trim() && !emailValide(p.email)) return false;
  if ((p.tel || "").trim() && !telValide(p.tel)) return false;
  return true;
}

/** Lien de la page du proche. */
export const lienProche = (reference, jeton) => `${location.origin}/#/proche/${encodeURIComponent(reference)}/${encodeURIComponent(jeton)}`;

/** Message que le client envoie lui-même à son proche (WhatsApp, SMS) : rien n'est payé par Cleaneroo. */
export function messageProche({ prenom, quand, mot, lien }) {
  return [remplir("Bonjour {prenom}, j'ai réservé un ménage pour toi avec Cleaneroo.", { prenom }),
    quand ? remplir("C'est prévu le {quand}.", { quand }) : "",
    mot ? remplir("Mot de passe du jour : {mot}. La personne qui viendra te le donnera en arrivant. Si elle ne le connaît pas, n'ouvre pas.", { mot }) : "",
    remplir("Tout est ici : {lien}", { lien })].filter(Boolean).join("\n\n");
}

/* ------------------------------------------------------------------ Réservation */

/** Bloc « Pour qui ? » de la réservation (espace personnel). b : brouillon ; champs data-champ / data-texte de reserver.js. */
export function blocPourQui(b) {
  const pourProche = b.pourQui === "proche";
  const choix = [["moi", "Pour moi"], ["proche", "Pour un proche"]].map(([id, lib]) =>
    `<button type="button" data-champ="pourQui" data-valeur="${id}" class="${(b.pourQui || "moi") === id ? "choisi" : ""}">${tr(lib)}</button>`).join("");
  let champs = "";
  if (pourProche) {
    const liens = LIENS_PROCHE.map(([id, lib]) => `<button type="button" data-champ="procheLien" data-valeur="${id}" class="${(b.procheLien || "parent") === id ? "choisi" : ""}">${tr(lib)}</button>`).join("");
    const champ = (lib, nom, val, type, extra = "") => `<label class="champ">${tr(lib)}<input type="${type}" data-texte="${nom}" value="${esc(val || "")}" ${extra}></label>`;
    champs = `<div class="carte" style="margin-top:10px">
      <div class="choix" style="margin-bottom:10px">${liens}</div>
      ${champ("Prénom de votre proche", "prochePrenom", b.prochePrenom, "text", 'maxlength="60" autocomplete="off"')}
      ${champ("Son e-mail (facultatif)", "procheEmail", b.procheEmail, "email", 'maxlength="120" autocomplete="off"')}
      ${(b.procheEmail || "").trim() && !emailValide(b.procheEmail) ? `<p class="erreur" style="margin:0">${tr("Adresse e-mail incomplète.")}</p>` : ""}
      ${champ("Son téléphone (facultatif)", "procheTel", b.procheTel, "tel", 'maxlength="20" autocomplete="off"')}
      ${(b.procheTel || "").trim() && !telValide(b.procheTel) ? `<p class="erreur" style="margin:0">${tr("Au moins 10 chiffres.")}</p>` : ""}
      <p class="petit" style="margin:8px 0 0">${tr("L'adresse de la prestation est celle de votre proche.")}</p>
      <p class="petit" style="margin:6px 0 0">${tr("Vous restez le client : vous payez, recevez la facture et validez la prestation. Votre proche reçoit le jour, l'heure, la photo du Cleaner et un mot de passe du jour, que le Cleaner lui donnera en arrivant.")}</p>
      <p class="petit muet" style="margin:6px 0 0">${tr("Nous ne demandons aucune information de santé. Les coordonnées de votre proche servent seulement à le prévenir de cette prestation, puis sont effacées 6 mois après.")}</p>
    </div>`;
  }
  return `<h3 style="margin:26px 0 10px">${tr("Pour qui est cette prestation ?")}</h3><div class="choix">${choix}</div>${champs}`;
}

/** Après l'envoi : enregistre le proche sur chaque passage envoyé (référence + jeton). Sans effet si « Pour moi ». */
export async function enregistrerProche(b, passages) {
  if (b?.pourQui !== "proche" || !procheValide({ prenom: b.prochePrenom, email: b.procheEmail, tel: b.procheTel })) return;
  for (const p of passages || []) {
    await supabase.rpc("definir_proche", { p_reference: p.reference, p_jeton: p.jeton, p_prenom: b.prochePrenom.trim(),
      p_lien: b.procheLien || "parent", p_email: (b.procheEmail || "").trim(), p_tel: (b.procheTel || "").trim() }).then(() => null, () => null);
  }
}

/* ------------------------------------------------------------------ Suivi du client */

const EN_COURS = ["CONFIRMEE", "EN_ROUTE", "SUR_PLACE", "EN_COURS"];
const FINI = ["A_VALIDER", "TERMINEE", "ANNULEE"];

/** Encadré « Pour un proche » dans le suivi d'une demande (client, lien référence + jeton). */
export async function blocProcheSuivi(avant, reference, jeton, demande = {}) {
  if (!avant || !reference || !jeton) return;
  const { data: p } = await supabase.rpc("proche_de_demande", { p_reference: reference, p_jeton: jeton }).then(r => r, () => ({ data: null }));
  if (!avant.isConnected) return;
  const boite = document.createElement("div");
  boite.className = "carte proche-suivi";
  boite.style.marginBottom = "14px";
  avant.parentNode.insertBefore(boite, avant);
  const statut = demande.statut || "";
  const rendre = proche => {
    if (!proche) {
      if (FINI.includes(statut)) { boite.remove(); return; }
      boite.innerHTML = `<div class="proche-tete">${icone("coeur", { tuile: true })}<div><b>${tr("Cette prestation est pour un proche ?")}</b>
        <p class="petit" style="margin:2px 0 0">${tr("Indiquez-le : il recevra le jour, l'heure, la photo du Cleaner et un mot de passe du jour.")}</p></div></div>
        <button type="button" class="bouton secondaire petit" data-proche-ajouter style="margin-top:10px">${tr("Indiquer mon proche")}</button>`;
      traduire(boite);
      boite.querySelector("[data-proche-ajouter]").onclick = () => formulaire({});
      return;
    }
    const lien = lienProche(reference, proche.jeton);
    const quand = demande.creneau ? dateHeure(new Date(demande.creneau)) : "";
    const message = messageProche({ prenom: proche.prenom, quand, mot: proche.mot, lien });
    const retours = (proche.retours || []).slice(-3).reverse().map(r => `<li>${r.type === "ok" ? icone("valide") : icone("alerte")} <b>${tr(r.type === "ok" ? "Tout s'est bien passé" : "Souci signalé")}</b>${r.texte ? ` : ${esc(r.texte)}` : ""} <span class="muet">· ${esc(dateHeure(new Date(r.le)))}</span></li>`).join("");
    const chiffres = (proche.telephone || "").replace(/\D/g, "");
    const intl = chiffres.startsWith("0") ? "33" + chiffres.slice(1) : chiffres;
    boite.innerHTML = `<div class="proche-tete">${icone("coeur", { tuile: true })}<div><span class="surtitre">${tr("Pour un proche")}</span><b>${esc(proche.prenom)}</b>
        <p class="petit" style="margin:2px 0 0">${tr("Vous restez le client : vous validez la prestation et recevez la facture.")}</p></div></div>
      <div class="proche-mot"><span class="petit">${tr("Mot de passe du jour")}</span><strong>${esc(proche.mot)}</strong>
        <span class="petit">${tr("Le Cleaner le donnera à votre proche en arrivant. S'il ne le connaît pas, votre proche n'ouvre pas.")}</span></div>
      <p class="petit" style="margin:10px 0 6px">${proche.email && !proche.sans_email ? remplir("{prenom} est prévenu par e-mail à la confirmation, puis quand le Cleaner part.", { prenom: esc(proche.prenom) }) : remplir("Envoyez-lui le lien de sa page depuis votre téléphone : c'est gratuit.", {})}</p>
      <div class="proche-actions">
        ${navigator.share ? `<button type="button" class="bouton petit" data-proche-partager>${icone("partager")} ${remplir("Envoyer à {prenom}", { prenom: esc(proche.prenom) })}</button>` : ""}
        <a class="bouton secondaire petit" href="https://wa.me/${intl ? esc(intl) : ""}?text=${encodeURIComponent(message)}" target="_blank" rel="noopener">WhatsApp</a>
        <a class="bouton secondaire petit" href="sms:${esc(chiffres)}?&body=${encodeURIComponent(message)}">SMS</a>
        <button type="button" class="lien-bouton" data-proche-copier>${tr("Copier le lien")}</button>
      </div>
      ${retours ? `<ul class="proche-retours">${retours}</ul>` : ""}
      ${FINI.includes(statut) ? "" : `<p class="petit" style="margin:10px 0 0"><button type="button" class="lien-bouton" data-proche-modifier>${tr("Modifier")}</button> · <button type="button" class="lien-bouton" data-proche-retirer>${tr("Ce n'est plus pour un proche")}</button></p>`}`;
    traduire(boite);
    boite.querySelector("[data-proche-partager]")?.addEventListener("click", () => navigator.share({ title: "Cleaneroo", text: message }).catch(() => null));
    boite.querySelector("[data-proche-copier]").onclick = async e => {
      try { await navigator.clipboard.writeText(lien); e.currentTarget.textContent = tr("Lien copié"); } catch { prompt(tr("Copiez ce lien"), lien); }
    };
    boite.querySelector("[data-proche-modifier]")?.addEventListener("click", () => formulaire(proche));
    boite.querySelector("[data-proche-retirer]")?.addEventListener("click", async () => {
      await supabase.rpc("retirer_proche", { p_reference: reference, p_jeton: jeton }).then(() => null, () => null);
      rendre(null);
    });
  };
  const formulaire = proche => {
    const v = { pourQui: "proche", procheLien: proche.lien || "parent", prochePrenom: proche.prenom || "", procheEmail: proche.email || "", procheTel: proche.telephone || "" };
    const dessiner = () => {
      boite.innerHTML = `<form data-proche-form>${blocPourQui(v).replace(/<h3[^>]*>.*?<\/h3><div class="choix">.*?<\/div>/s, `<b>${tr("Votre proche")}</b>`)}
        <p class="erreur" data-proche-erreur hidden></p>
        <div style="display:flex;gap:8px;margin-top:10px"><button type="submit" class="bouton petit">${tr("Enregistrer")}</button>
        <button type="button" class="bouton secondaire petit" data-proche-annuler>${tr("Annuler")}</button></div></form>`;
      traduire(boite);
      const f = boite.querySelector("form");
      f.querySelectorAll("[data-champ=procheLien]").forEach(btn => btn.onclick = () => { v.procheLien = btn.dataset.valeur; dessiner(); });
      f.querySelectorAll("[data-texte]").forEach(i => i.oninput = () => { v[i.dataset.texte] = i.value; });
      f.querySelector("[data-proche-annuler]").onclick = () => rendre(proche.jeton ? proche : null);
      f.onsubmit = async e => {
        e.preventDefault();
        const err = f.querySelector("[data-proche-erreur]");
        if (!procheValide({ prenom: v.prochePrenom, email: v.procheEmail, tel: v.procheTel })) { err.hidden = false; err.textContent = tr("Vérifiez le prénom, l'e-mail et le téléphone."); return; }
        const { data } = await supabase.rpc("definir_proche", { p_reference: reference, p_jeton: jeton, p_prenom: v.prochePrenom.trim(), p_lien: v.procheLien,
          p_email: v.procheEmail.trim(), p_tel: v.procheTel.trim() }).then(r => r, () => ({ data: null }));
        if (!data?.ok) { err.hidden = false; err.textContent = tr(data?.erreur === "statut" ? "Cette prestation est terminée : le proche ne peut plus être modifié." : "Enregistrement impossible, réessayez."); return; }
        const { data: maj } = await supabase.rpc("proche_de_demande", { p_reference: reference, p_jeton: jeton }).then(r => r, () => ({ data: null }));
        rendre(maj);
      };
    };
    dessiner();
  };
  rendre(p);
}

/* ------------------------------------------------------------------ Cleaner */

/** Mission confirmée pour un proche : prénom de la personne et mot de passe à donner en arrivant (data-mot-proche="référence"). */
export function remplirMotsProche(racine = document) {
  racine.querySelectorAll("[data-mot-proche]").forEach(async el => {
    if (el.dataset.rempli) return;
    el.dataset.rempli = "1";
    const { data } = await supabase.rpc("mot_passage_mission", { p_reference: el.dataset.motProche }).then(r => r, () => ({ data: null }));
    if (!data?.mot || !el.isConnected) return;
    el.innerHTML = `<div class="proche-mot cleaner">${icone("cadenas")} <span>${remplir("Prestation pour un proche du client : {prenom}. Donnez-lui ce mot de passe en arrivant :", { prenom: esc(data.prenom) })}</span>
      <strong>${esc(data.mot)}</strong></div>`;
    traduire(el);
  });
}

/* ------------------------------------------------------------------ Page du proche */

const ETAT_PROCHE = { VERIFICATION: "Réservation en cours de vérification", PUBLIEE: "Nous cherchons votre Cleaner", CONFIRMEE: "C'est confirmé",
  EN_ROUTE: "Le Cleaner est en route", SUR_PLACE: "Le Cleaner est arrivé", EN_COURS: "Le ménage est en cours", A_VALIDER: "Le ménage est terminé",
  TERMINEE: "Le ménage est terminé", ANNULEE: "Ce ménage est annulé" };

/** Page du proche, sans compte, en gros caractères. */
export async function pageProche(vue, reference, jeton) {
  document.body.classList.add("page-proche");
  const { data: d } = await supabase.rpc("page_proche", { p_reference: reference, p_jeton: jeton }).then(r => r, () => ({ data: null }));
  if (!d) {
    vue.innerHTML = `<section class="bloc"><div class="conteneur etroit proche-page"><h1>${tr("Page introuvable")}</h1>
      <p>${tr("Ce lien n'est plus valable. Demandez à votre proche de vous renvoyer le lien de la prestation.")}</p>
      <p><a class="bouton" href="tel:${TELEPHONE_CLEANEROO.replace(/\s/g, "")}">${icone("telephone")} ${tr("Appeler Cleaneroo")}</a></p></div></section>`;
    traduire(vue); return;
  }
  const quand = d.creneau ? dateHeure(new Date(d.creneau)) : "";
  const r = rubrique(d.rubrique_id);
  const retours = d.retours || [];
  const dejaOk = retours.some(x => x.type === "ok");
  const peutRepondre = !["VERIFICATION", "PUBLIEE", "ANNULEE"].includes(d.statut);
  vue.innerHTML = `<section class="bloc"><div class="conteneur etroit proche-page">
    <p class="surtitre">${remplir("Bonjour {prenom}", { prenom: esc(d.prenom) })}</p>
    <h1>${tr(ETAT_PROCHE[d.statut] || "Votre ménage")}</h1>
    <p class="proche-intro">${d.client ? remplir("{client} a réservé ce ménage pour vous avec Cleaneroo. Vous n'avez rien à payer.", { client: esc(d.client) }) : tr("Ce ménage a été réservé pour vous avec Cleaneroo. Vous n'avez rien à payer.")}</p>
    <div class="carte proche-quand">${icone("calendrier", { tuile: true })}<div><span class="petit">${tr("Quand")}</span><b>${esc(quand || tr("Date à confirmer"))}</b>
      ${r ? `<span class="petit">${esc(tr(r.nom))}${d.ville ? ` · ${esc(d.ville)}` : ""}</span>` : ""}</div></div>
    ${d.cleaner ? `<div class="carte proche-qui" data-proche-qui><span class="photo-identite vide" aria-hidden="true">${esc((d.cleaner || "?").slice(0, 1).toUpperCase())}</span>
      <div><span class="petit">${tr("La personne qui vient")}</span><b>${esc(d.cleaner)}</b><span class="petit">${tr("Identité vérifiée par Cleaneroo.")}</span></div></div>` : ""}
    ${d.mot ? `<div class="proche-mot grand"><span>${tr("Mot de passe du jour")}</span><strong>${esc(d.mot)}</strong>
      <span>${remplir("À son arrivée, {cleaner} vous donnera ce mot de passe. S'il ne le connaît pas, n'ouvrez pas et appelez-nous.", { cleaner: esc(d.cleaner || tr("le Cleaner")) })}</span></div>` : ""}
    ${peutRepondre ? `<div class="proche-boutons">
      <button type="button" class="bouton grand" data-retour="ok" ${dejaOk ? "disabled" : ""}>${icone("valide")} ${tr(dejaOk ? "Merci, c'est noté" : "Tout s'est bien passé")}</button>
      <button type="button" class="bouton secondaire grand" data-souci>${icone("alerte")} ${tr("Signaler un souci")}</button>
    </div>
    <form class="carte proche-souci" data-souci-form hidden><label class="champ">${tr("Que s'est-il passé ?")}<textarea rows="3" maxlength="500"></textarea></label>
      <button type="submit" class="bouton">${tr("Envoyer")}</button></form>
    <p class="succes" data-proche-merci hidden></p>` : ""}
    <a class="bouton secondaire grand proche-appel" href="tel:${TELEPHONE_CLEANEROO.replace(/\s/g, "")}">${icone("telephone")} ${remplir("Appeler Cleaneroo : {tel}", { tel: TELEPHONE_CLEANEROO })}</a>
    <p class="petit muet" style="margin-top:24px">${tr("Cleaneroo ne vous demandera jamais d'argent, de mot de passe ni de coordonnées bancaires.")}</p>
    ${d.a_email && !d.sans_email ? `<p class="petit"><button type="button" class="lien-bouton" data-sans-email>${tr("Ne plus recevoir d'e-mails pour cette prestation")}</button></p>` : ""}
  </div></section>`;
  traduire(vue);
  // Photo vérifiée du Cleaner (lien temporaire de 10 minutes, fonction serveur « proche-photo »).
  if (d.cleaner) supabase.functions.invoke("proche-photo", { body: { reference, jeton } }).then(({ data }) => {
    const place = vue.querySelector("[data-proche-qui] .photo-identite");
    if (data?.photo && place) place.outerHTML = `<img class="photo-identite" src="${esc(data.photo)}" alt="${esc(remplir("Photo de {cleaner}", { cleaner: d.cleaner }))}">`;
  }).catch(() => null);
  const merci = vue.querySelector("[data-proche-merci]");
  const envoyer = async (type, texte = "") => {
    const { data } = await supabase.rpc("retour_proche", { p_reference: reference, p_jeton: jeton, p_type: type, p_texte: texte }).then(x => x, () => ({ data: null }));
    merci.hidden = false;
    merci.textContent = tr(data === "ok" ? (type === "ok" ? "Merci ! Votre proche est prévenu." : "Merci, c'est envoyé. Votre proche et l'équipe Cleaneroo sont prévenus.") : "L'envoi n'a pas abouti. Appelez-nous si besoin.");
  };
  vue.querySelector("[data-retour=ok]")?.addEventListener("click", e => { e.currentTarget.disabled = true; envoyer("ok"); });
  vue.querySelector("[data-souci]")?.addEventListener("click", () => { const f = vue.querySelector("[data-souci-form]"); f.hidden = false; f.querySelector("textarea").focus(); });
  vue.querySelector("[data-souci-form]")?.addEventListener("submit", e => {
    e.preventDefault(); const t = e.currentTarget.querySelector("textarea").value; e.currentTarget.hidden = true; envoyer("souci", t);
  });
  vue.querySelector("[data-sans-email]")?.addEventListener("click", async e => {
    await supabase.rpc("proche_sans_email", { p_reference: reference, p_jeton: jeton }).then(() => null, () => null);
    e.currentTarget.parentElement.textContent = tr("C'est noté : vous ne recevrez plus d'e-mails pour cette prestation.");
  });
}
