// Back-office : messagerie façon Messenger (09/12/2026, Vincent : « je n'arrive pas à ouvrir le message … fais plus un style de
// Messenger »). Avant, une conversation ouvrait la messagerie du site public dans un autre onglet, où le fil d'un autre compte ne
// s'affichait pas. Maintenant : liste des conversations à gauche (photo, nom, dernier message, heure, non lus), la conversation à
// droite en bulles, la saisie en bas (Entrée envoie). Sur téléphone : la liste, puis la conversation avec un retour.
// Aucune nouvelle fonction de la base : fils_support, messages_du_fil (marque comme lus), envoyer_message (notification + e-mail).
import { supabase } from "./donnees.js";
import { icone } from "./icones.js";
import { etatsMessages, coches, ligneEtat } from "./etat-message.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nomComplet = f => [f.prenom, f.nom].filter(Boolean).join(" ").trim();
const initiales = nom => (nom || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(m => m[0].toUpperCase()).join("") || "?";
/** Teinte stable par personne (même couleur à chaque ouverture). */
const teinte = cle => { let h = 0; for (const c of String(cle || "")) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
export const avatar = (nom, cle, taille = "") => `<span class="msgr-avatar ${taille}" style="--teinte:${teinte(cle)}" aria-hidden="true">${esc(initiales(nom))}</span>`;
const jourDe = iso => new Date(iso).toDateString();
/** Heure dans la liste : « 14:26 » aujourd'hui, « Hier », le jour de la semaine cette semaine, sinon « 8 déc. ». */
export function heureListe(iso, maintenant = new Date()) {
  if (!iso) return "";
  const d = new Date(iso), ecart = (new Date(maintenant).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5;
  if (ecart <= 0) return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (ecart === 1) return "Hier";
  if (ecart < 7) return d.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "");
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}
const libelleJour = (iso, maintenant = new Date()) => {
  const ecart = (new Date(maintenant).setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 864e5;
  return ecart <= 0 ? "Aujourd'hui" : ecart === 1 ? "Hier" : new Date(iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
};
const ETATS = { BROUILLON: "dossier à compléter", A_VERIFIER: "dossier à vérifier", VALIDE: "dossier validé", REFUSE: "dossier à corriger" };
const ICONE_ENVOI = `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6l-.02 6.53L15 12 3.38 13.87z"/></svg>`;

/**
 * Bulles d'une conversation. Côté droit : l'équipe Cleaneroo (moi ou un autre administrateur, ou un message automatique) ;
 * côté gauche : la personne. Messages groupés (même côté, moins de 5 minutes d'écart), séparateur à chaque jour, heure sous le
 * dernier message d'un groupe.
 */
export function htmlBulles(messages, { nom = "", cle = "" } = {}, maintenant = new Date(), etats = null) {
  if (!messages?.length) return `<div class="msgr-vide-fil">${avatar(nom, cle, "grand")}<b>${esc(nom || "Conversation")}</b><p>Aucun message pour l'instant. Écrivez le premier : la personne reçoit une notification et un e-mail.</p></div>`;
  const cote = m => m.role === "support" ? "moi" : "autre";
  let html = "", jour = "";
  messages.forEach((m, i) => {
    const prec = messages[i - 1], suiv = messages[i + 1];
    if (jourDe(m.cree_le) !== jour) { jour = jourDe(m.cree_le); html += `<div class="msgr-jour"><span>${esc(libelleJour(m.cree_le, maintenant))}</span></div>`; }
    const meme = x => x && cote(x) === cote(m) && jourDe(x.cree_le) === jour && Math.abs(new Date(x.cree_le) - new Date(m.cree_le)) < 3e5;
    const debut = !meme(prec), fin = !meme(suiv);
    const equipe = cote(m) === "moi" && !m.de_moi;   // écrit par l'autre administrateur ou envoyé automatiquement
    html += `<div class="msgr-ligne ${cote(m)}${debut ? " debut" : ""}${fin ? " fin" : ""}" data-id="${esc(m.id)}">
      ${cote(m) === "autre" ? (fin ? avatar(nom, cle, "petit") : `<span class="msgr-avatar-vide"></span>`) : ""}
      <div class="msgr-bloc">${debut && equipe ? `<small class="msgr-auteur">Équipe Cleaneroo</small>` : ""}
        <div class="msgr-bulle">${m.photo ? `<img alt="Photo envoyée" loading="lazy" data-photo-chemin="${esc(m.photo)}">` : ""}${m.texte ? `<p>${esc(m.texte)}</p>` : ""}</div>
        ${m.de_moi && !m.photo && !etats?.[m.id]?.lu ? `<span class="msgr-actions"><button type="button" data-modifier="${esc(m.id)}">Modifier</button><button type="button" data-supprimer="${esc(m.id)}">Supprimer</button></span>` : ""}
        ${fin ? `<small class="msgr-heure">${new Date(m.cree_le).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}${cote(m) === "moi" ? " " + coches(etats?.[m.id]) : ""}</small>` : ""}</div></div>`;
  });
  // Sous le dernier message de l'équipe, s'il termine la conversation : envoyé, distribué ou lu (21/12/2026)
  const der = messages[messages.length - 1];
  if (der && cote(der) === "moi" && etats?.[der.id]) html += `<p class="msgr-etat">${ligneEtat(etats[der.id])}</p>`;
  return html;
}

/** Photos jointes : liens temporaires du stockage privé « messages ». */
const liensPhotos = {};
async function afficherPhotos(boite) {
  for (const img of boite.querySelectorAll("[data-photo-chemin]")) {
    const c = img.dataset.photoChemin;
    if (!liensPhotos[c]) liensPhotos[c] = (await supabase.storage.from("messages").createSignedUrl(c, 3600).catch(() => ({})))?.data?.signedUrl || "";
    if (liensPhotos[c]) img.src = liensPhotos[c]; else img.replaceWith(Object.assign(document.createElement("p"), { className: "petit", textContent: "Photo jointe (lien expiré)" }));
  }
}

/** Saisie : la zone grandit avec le texte ; Entrée envoie, Maj + Entrée va à la ligne. */
export function brancherSaisie(form, envoyer) {
  const zone = form.texte;
  const ajuster = () => { zone.style.height = "auto"; zone.style.height = Math.min(zone.scrollHeight, 180) + "px"; };
  zone.addEventListener("input", ajuster);
  zone.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
  form.onsubmit = async e => {
    e.preventDefault();
    const texte = zone.value.trim();
    if (!texte) return;
    const b = form.querySelector("button[type=submit]"); b.disabled = true;
    if (await envoyer(texte)) { zone.value = ""; ajuster(); }
    b.disabled = false; zone.focus();
  };
  if (zone.value) ajuster();
}

/** Filtre de la liste des discussions (26/12/2026, Michael : « Toutes, Non lues et Lues ») ; 30/12/2026 (Vincent) : « Échanges » (la
 *  personne a écrit ou un administrateur a répondu lui-même) et « Automatiques » (seulement des messages envoyés tout seuls). */
export const filtreFil = (f, filtre) => filtre === "nonlues" ? !!f.non_lus : filtre === "lues" ? !f.non_lus
  : filtre === "echanges" ? f.echange === true : filtre === "auto" ? f.echange === false : true;
/** Échange ou non, d'après fils_support_echanges() (outils/base-support-echanges.sql) ; sans ces chiffres : inconnu. */
export const avecEchanges = (fils, echanges) => {
  if (!echanges) return fils;
  const parFil = new Map(echanges.map(e => [e.fil, e]));
  return fils.map(f => { const e = parFil.get(f.fil); return { ...f, echange: e ? e.messages_personne + e.messages_equipe > 0 : false }; });
};

/** Envoi d'un message de l'équipe ; renvoie un texte d'erreur, ou "" si c'est parti. */
export async function envoyerSupport(fil, texte) {
  const { data, error } = await supabase.rpc("envoyer_message", { p_fil: fil, p_texte: texte, p_photo: "" });
  if (error) return error.message;
  if (data === "ok") return "";
  return data === "interdit" ? "Envoi refusé : ce compte n'a pas les droits d'administration." : "Envoi impossible, réessayez.";
}

/** Une conversation ouverte : bulles rafraîchies toutes les 10 s, sans faire sauter la lecture si on est remonté. */
export function filConversation(boite, fil, personne, { apresLecture = () => {} } = {}) {
  let signature = "", minuterie = null;
  const charger = async (forcer = false) => {
    if (!boite.isConnected) { clearInterval(minuterie); return null; }
    const [{ data, error }, etats] = await Promise.all([supabase.rpc("messages_du_fil", { p_fil: fil }), etatsMessages(fil)]);
    if (error) { if (!signature) boite.innerHTML = `<p class="erreur">${esc(error.message)}</p>`; return null; }
    const sig = (data || []).map(m => m.id + ":" + (etats?.[m.id] ? (etats[m.id].lu ? "l" : etats[m.id].distribue ? "d" : "e") : "")).join();
    if (sig === signature && !forcer) return data;
    const bas = !signature || boite.scrollHeight - boite.scrollTop - boite.clientHeight < 80;
    const connus = new Set(signature.split(",").map(x => x.split(":")[0]));
    signature = sig;
    boite.innerHTML = htmlBulles(data || [], personne, new Date(), etats);
    if (connus.size > 1) boite.querySelectorAll(".msgr-ligne[data-id]").forEach(x => { if (!connus.has(x.dataset.id)) x.classList.add("arrivee"); });
    afficherPhotos(boite);
    if (bas || forcer) boite.scrollTop = boite.scrollHeight;
    apresLecture(data || []);
    return data;
  };
  minuterie = setInterval(() => charger(), 10000);
  brancherActions(boite, () => charger(true));
  return { charger, arreter: () => clearInterval(minuterie) };
}

/** Modifier ou supprimer son message tant que la personne ne l'a pas lu (24/12/2026). L'e-mail de notification, parti à
 *  l'envoi, ne peut pas être rappelé : c'est dit avant la confirmation. */
const REPONSES = { interdit: "Seul l'auteur du message peut le modifier.", deja_lu: "Trop tard : la personne a déjà lu ce message.",
  introuvable: "Ce message n'existe plus.", vide: "Le message ne peut pas être vide.", photo: "Un message avec photo ne peut pas être supprimé ici." };
function brancherActions(boite, recharger) {
  if (boite.dataset.actions) return;
  boite.dataset.actions = "1";
  boite.addEventListener("click", async e => {
    const mod = e.target.closest("[data-modifier]"), sup = e.target.closest("[data-supprimer]");
    if (!mod && !sup) return;
    const ligne = e.target.closest(".msgr-ligne"), bloc = ligne?.querySelector(".msgr-bloc");
    if (!bloc || bloc.querySelector(".msgr-edition")) return;
    const id = (mod || sup).dataset.modifier || (mod || sup).dataset.supprimer;
    const texte = ligne.querySelector(".msgr-bulle p")?.textContent || "";
    const zone = document.createElement("div");
    zone.className = "msgr-edition";
    zone.innerHTML = mod
      ? `<textarea rows="4" maxlength="2000" aria-label="Nouveau texte du message">${esc(texte)}</textarea>
         <p class="petit muet">L'e-mail de notification est déjà parti avec l'ancien texte ; la messagerie et la notification seront corrigées.</p>
         <div><button type="button" class="bouton petit" data-ok>Enregistrer</button> <button type="button" class="bouton petit secondaire" data-non>Annuler</button></div>`
      : `<p class="petit"><b>Supprimer ce message ?</b> La personne ne le verra plus dans sa messagerie. L'e-mail de notification, déjà parti, ne peut pas être rappelé.</p>
         <div><button type="button" class="bouton petit danger" data-ok>Supprimer</button> <button type="button" class="bouton petit secondaire" data-non>Annuler</button></div>`;
    bloc.appendChild(zone);
    zone.querySelector("textarea")?.focus();
    zone.querySelector("[data-non]").onclick = () => zone.remove();
    zone.querySelector("[data-ok]").onclick = async ev => {
      ev.currentTarget.disabled = true;
      const { data, error } = mod
        ? await supabase.rpc("modifier_message", { p_id: id, p_texte: zone.querySelector("textarea").value })
        : await supabase.rpc("supprimer_message", { p_id: id });
      if (error || data !== "ok") {
        ev.currentTarget.disabled = false;
        zone.querySelector(".msgr-erreur")?.remove();
        zone.insertAdjacentHTML("beforeend", `<p class="erreur msgr-erreur">${esc(REPONSES[data] || error?.message || "Action impossible, réessayez.")}</p>`);
        return;
      }
      recharger();
    };
  });
}

let filOuvert = null;   // conversation ouverte, gardée quand on revient dans « Support »
/** Ouvre une conversation précise au prochain affichage de « Support » (depuis un dossier, par exemple). */
export const ouvrirAuRetour = fil => { filOuvert = fil; };

/**
 * Écran « Discussions » du Support.
 * options : dossiers (dossiers Cleaners, pour dire « Cleaner · ville · dossier »), versDossier(d) (ouvre la fiche du Cleaner).
 */
export async function ecranMessenger(zone, { dossiers = [], versDossier = null } = {}) {
  const parId = new Map((dossiers || []).map(d => [String(d.id), d]));
  let fils = [], filtre = "tous", recherche = "", fil = null;
  zone.innerHTML = `<div class="msgr" data-msgr>
    <aside class="msgr-liste" aria-label="Conversations">
      <div class="msgr-liste-tete"><h2>Discussions</h2><span class="msgr-compte" data-compte></span></div>
      <label class="msgr-recherche">${icone("recherche")}<input type="search" data-recherche placeholder="Rechercher une personne" aria-label="Rechercher une personne"></label>
      <div class="msgr-filtres" role="tablist"><button type="button" data-f="tous" class="choisi">Toutes</button><button type="button" data-f="nonlues">Non lues</button><button type="button" data-f="lues">Lues</button><button type="button" data-f="echanges" hidden>Échanges</button><button type="button" data-f="auto" hidden>Automatiques</button></div>
      <ul class="msgr-items" data-items><li class="msgr-chargement">Chargement…</li></ul>
    </aside>
    <section class="msgr-fil" data-fil aria-live="polite"></section></div>`;
  const racine = zone.querySelector("[data-msgr]"), items = zone.querySelector("[data-items]"), panneau = zone.querySelector("[data-fil]");
  let courant = null;

  const infosPersonne = f => {
    const id = f.fil.slice(8), d = parId.get(id);
    return { nom: nomComplet(f) || "Compte supprimé", cle: id, dossier: d || null,
      detail: d ? ["Cleaner", d.ville, ETATS[d.dossier]].filter(Boolean).join(" · ") : "Client ou compte sans dossier Cleaner" };
  };
  const dessinerListe = () => {
    const nonLues = fils.filter(f => f.non_lus).length;
    zone.querySelector("[data-compte]").textContent = nonLues ? `${nonLues} non lue${nonLues > 1 ? "s" : ""}` : "";
    zone.querySelectorAll("[data-f]").forEach(b => { b.classList.toggle("choisi", b.dataset.f === filtre); if (b.dataset.f === "nonlues") b.innerHTML = `Non lues${nonLues ? ` <b>${nonLues}</b>` : ""}`; });
    const connu = fils.some(f => f.echange !== undefined), nbEch = fils.filter(f => f.echange === true).length, nbAuto = fils.filter(f => f.echange === false).length;
    zone.querySelectorAll("[data-f=echanges], [data-f=auto]").forEach(b => { b.hidden = !connu; });
    const be = zone.querySelector("[data-f=echanges]"), ba = zone.querySelector("[data-f=auto]");
    be.innerHTML = `Échanges${nbEch ? ` <b>${nbEch}</b>` : ""}`; ba.innerHTML = `Automatiques${nbAuto ? ` <b>${nbAuto}</b>` : ""}`;
    const r = recherche.toLowerCase();
    const vus = fils.filter(f => filtreFil(f, filtre) && (!r || infosPersonne(f).nom.toLowerCase().includes(r) || String(f.dernier || "").toLowerCase().includes(r)));
    items.innerHTML = vus.length ? vus.map(f => { const p = infosPersonne(f);
      return `<li><button type="button" class="msgr-item${f.non_lus ? " non-lu" : ""}${f.fil === fil ? " actif" : ""}" data-ouvrir="${esc(f.fil)}"${f.fil === fil ? ' aria-current="true"' : ""}>
        ${avatar(p.nom, p.cle)}<span class="msgr-item-texte"><span class="msgr-item-ligne"><b>${esc(p.nom)}</b><time datetime="${esc(f.dernier_le)}">${esc(heureListe(f.dernier_le))}</time></span>
        <span class="msgr-item-ligne"><span class="msgr-apercu">${esc(f.dernier === "📷" ? "Photo" : f.dernier || "")}</span>${f.non_lus ? `<span class="msgr-pastille" aria-label="${f.non_lus} non lu${f.non_lus > 1 ? "s" : ""}">${f.non_lus}</span>` : ""}</span></span></button></li>`; }).join("")
      : `<li class="msgr-chargement">${fils.length ? (filtre === "nonlues" && !r ? "Tout est lu." : filtre === "lues" && !r ? "Aucune conversation lue." : filtre === "echanges" && !r ? "Aucun échange pour l'instant." : filtre === "auto" && !r ? "Aucune conversation automatique seulement." : "Personne ne correspond à la recherche.") : "Aucune conversation pour l'instant."}</li>`;
    items.querySelectorAll("[data-ouvrir]").forEach(b => b.onclick = () => ouvrir(b.dataset.ouvrir));
  };
  const chargerListe = async () => {
    const [{ data, error }, echanges] = await Promise.all([supabase.rpc("fils_support"),
      supabase.rpc("fils_support_echanges").then(r => (r.error ? null : r.data), () => null)]);
    if (error) { items.innerHTML = `<li class="erreur">${esc(error.message)}</li>`; return; }
    fils = avecEchanges((data || []).map(f => f.fil === fil ? { ...f, non_lus: 0 } : f), echanges);   // la conversation ouverte est lue au fur et à mesure
    dessinerListe();
  };
  const videDroite = () => { panneau.innerHTML = `<div class="msgr-accueil">${icone("message", { tuile: true })}<b>Vos discussions</b><p>Choisissez une conversation à gauche pour la lire et répondre.</p></div>`; };

  async function ouvrir(f) {
    const info = fils.find(x => x.fil === f) || { fil: f, prenom: "", nom: "" };
    const p = infosPersonne(info);
    fil = filOuvert = f; courant?.arreter();
    racine.classList.add("fil-ouvert");
    panneau.innerHTML = `<header class="msgr-fil-tete">
        <button type="button" class="msgr-retour" data-retour aria-label="Retour aux conversations">‹</button>
        ${avatar(p.nom, p.cle)}<div class="msgr-fil-nom"><b>${esc(p.nom)}</b><span>${esc(p.detail)}</span></div>
        ${p.dossier && versDossier ? `<button type="button" class="bo-mini" data-dossier>Voir le dossier</button>` : ""}</header>
      <div class="msgr-bulles" data-bulles><p class="msgr-chargement">Chargement…</p></div>
      <form class="msgr-saisie" data-envoi autocomplete="off">
        <textarea name="texte" rows="1" maxlength="2000" placeholder="Écrire à ${esc(info.prenom || p.nom)}…" aria-label="Votre message"></textarea>
        <button type="submit" class="msgr-envoyer" aria-label="Envoyer">${ICONE_ENVOI}</button></form>
      <p class="msgr-aide"><span data-erreur class="erreur"></span>Entrée pour envoyer · Maj + Entrée pour aller à la ligne · ${esc(info.prenom || "la personne")} reçoit une notification et un e-mail.</p>`;
    panneau.querySelector("[data-retour]").onclick = () => { racine.classList.remove("fil-ouvert"); fil = filOuvert = null; courant?.arreter(); videDroite(); dessinerListe(); };
    panneau.querySelector("[data-dossier]")?.addEventListener("click", () => versDossier(p.dossier));
    const boite = panneau.querySelector("[data-bulles]");
    courant = filConversation(boite, f, p, { apresLecture: () => { const x = fils.find(y => y.fil === f); if (x?.non_lus) { x.non_lus = 0; dessinerListe(); } } });
    dessinerListe();
    await courant.charger(true);
    const form = panneau.querySelector("[data-envoi]"), err = panneau.querySelector("[data-erreur]");
    brancherSaisie(form, async texte => {
      err.textContent = "";
      const e = await envoyerSupport(f, texte);
      if (e) { err.textContent = `${e} `; return false; }
      await courant.charger(true); chargerListe();
      return true;
    });
    if (window.matchMedia("(min-width: 901px)").matches) form.texte.focus(); else racine.scrollIntoView({ block: "start" });
  }

  zone.querySelector("[data-recherche]").oninput = e => { recherche = e.target.value.trim(); dessinerListe(); };
  zone.querySelectorAll("[data-f]").forEach(b => b.onclick = () => { filtre = b.dataset.f; dessinerListe(); });
  await chargerListe();
  const minuterieListe = setInterval(() => { if (!zone.isConnected) { clearInterval(minuterieListe); courant?.arreter(); return; } chargerListe(); }, 20000);
  const aOuvrir = filOuvert && fils.some(f => f.fil === filOuvert) ? filOuvert : filOuvert?.startsWith("support:") ? filOuvert : null;
  if (aOuvrir) await ouvrir(aOuvrir); else videDroite();
}
