// Prestations spécialisées en prix estimé (30/12/2026, décision de Vincent) : fourchette affichée au client, prix confirmé par le
// Cleaner dans la fourchette (après les photos ou une visite d'évaluation), accepté par le client avant tout paiement.
// Base : outils/base-prestations-speciales-fourchette.sql (proposer_prix_special, choisir_visite_speciale, accepter_prix_special,
// refuser_prix_special, propositions_speciales_de, chiffrages_disponibles). Même écran à faire dans l'appli (Chiffrage.kt).
import { icone } from "./icones.js";
import { supabase } from "./donnees.js";
import { REGLES, euros } from "./regles.js";
import { tr, traduire, LOCALE } from "./langue.js";
import { esc } from "./commun.js";
import { badgeNiveau } from "./niveaux.js";
import { LOGEMENTS_SPECIAUX, NIVEAUX_ENCOMBREMENT, TYPES_LIEU } from "./catalogue.js";
import { lancerPaiement } from "./paiement.js";

export const MESSAGES_CHIFFRAGE = {
  ok: "C'est envoyé : le client est prévenu par notification et par e-mail.",
  ok_visite: "C'est envoyé : le client choisit l'un de vos deux créneaux.",
  hors_fourchette: "Votre prix doit être compris dans la fourchette affichée. Au-dessus, seulement après votre visite d'évaluation.",
  justification: "Au-dessus de la fourchette : expliquez l'écart au client (20 caractères au moins).",
  visite: "Une visite est déjà prévue pour cette demande.",
  creneaux: "Proposez deux créneaux, entre 2 heures et 30 jours à l'avance.",
  complet: "Cette demande a déjà 5 propositions en attente.",
  indisponible: "Cette demande n'est plus disponible.", ouverture: "Les missions commencent dès l'ouverture des réservations.",
  dossier: "Votre dossier doit être validé pour prendre des missions.", assurance: "Votre RC Pro ne couvre pas cette activité : mettez-la à jour dans votre dossier.",
  connexion: "Connectez-vous pour continuer.",
  expiree: "Cette proposition a expiré.", deja_prise: "Un professionnel est déjà retenu.", ecart: "Cochez la case pour accepter l'écart avec la fourchette.",
  creneau: "Ce créneau n'est plus disponible.", introuvable: "Proposition introuvable.",
};
const message = code => tr(MESSAGES_CHIFFRAGE[code] || "Le service est momentanément indisponible. Réessayez dans quelques minutes.");
const dateHeure = iso => new Date(iso).toLocaleString(LOCALE, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const nomType = id => (TYPES_LIEU.special || []).find(t => t.id === id)?.nom || "";

/** Réponses du client, en une ligne lisible (type, surface touchée, pièces, encombrement, évacuation, visite souhaitée). */
export function resumeReponses(r = {}) {
  const x = [];
  if (r.type) x.push(tr(nomType(r.type)));
  if (r.logement) x.push(tr((LOGEMENTS_SPECIAUX.find(l => l[0] === r.logement) || [])[1] || ""));
  if (r.pieces) x.push(`${r.pieces} ${tr(r.pieces > 1 ? "pièces touchées" : "pièce touchée")}`);
  if (r.niveau) x.push(tr((NIVEAUX_ENCOMBREMENT.find(n => n[0] === r.niveau) || [])[1] || ""));
  if (r.surface && ["desinfection", "encombre", "deces", "sinistre"].includes(r.type)) x.push(`${r.surface} m²${["deces", "sinistre"].includes(r.type) ? ` ${tr("touchés")}` : ""}`);
  if (r.hauteur && r.type === "guepes") x.push(`${tr("nid à")} ${r.hauteur} m`);
  if (r.evacuation_m3) x.push(`${tr("évacuation")} ${r.evacuation_m3} m³`);
  if (r.urgente) x.push(tr("urgente"));
  if (r.visite_souhaitee) x.push(tr("visite d'évaluation souhaitée"));
  return x.filter(Boolean).join(" · ");
}

/** Cleaner : demandes à chiffrer (référence → fourchette, réponses, visite, ma proposition). */
export async function chargerChiffrages() {
  const { data } = await supabase.rpc("chiffrages_disponibles").then(r => r, () => ({ data: null }));
  return new Map((data || []).map(c => [c.reference, c]));
}

/** Cleaner : carte de chiffrage d'une mission (à la place de « Accepter »). */
export function blocChiffrageCleaner(m, c) {
  const bas = c.fourchette_bas_c, haut = c.fourchette_haut_c, apresVisite = !!c.visite_le && new Date(c.visite_le) <= new Date();
  const maxC = apresVisite ? Math.round(haut * (100 + REGLES.HORS_FOURCHETTE_MAX_PCT) / 100) : haut;
  const valeur = Math.round((c.mon_prix_c || Math.round((bas + haut) / 2)) / 100);
  return `<div class="chiffrage-mission" data-chiffrage="${esc(m.reference)}">
    <p class="fourchette-mission"><b>${tr("Prix estimé")} : ${euros(bas)} – ${euros(haut)}</b> <span class="petit">${tr("prix client de la prestation, avant votre commission")}</span></p>
    ${c.reponses ? `<p class="petit" style="margin:2px 0">${esc(resumeReponses(c.reponses))}</p>` : ""}
    <p class="petit muet" style="margin:2px 0">${tr("Regardez les photos du client, puis proposez votre prix dans la fourchette, ou demandez une visite d'évaluation.")}</p>
    ${c.visite_le ? `<p class="petit attente-frais">${icone("calendrier")} ${tr("Visite d'évaluation prévue le")} <b>${dateHeure(c.visite_le)}</b>.
      ${apresVisite ? tr("Proposez votre prix : au-dessus de la fourchette seulement si vous expliquez l'écart, le client devra l'accepter.") : tr("Vous proposerez votre prix après la visite.")}</p>` : ""}
    ${c.ma_proposition === "CHIFFRAGE" ? `<p class="petit attente-frais">${icone("horloge")} ${tr("En attente du client : vous avez proposé")} <b>${euros(c.mon_prix_c)}</b>.</p>` : ""}
    ${c.ma_proposition === "VISITE" ? `<p class="petit attente-frais">${icone("horloge")} ${tr("En attente du client : visite proposée le")} ${(c.mes_creneaux || []).map(dateHeure).join(` ${tr("ou le")} `)}.</p>` : ""}
    ${c.visite_le && !apresVisite ? "" : `<div class="grille-chiffrage">
      <label class="champ">${tr("Mon prix (€)")}<input type="number" inputmode="numeric" min="${Math.ceil(bas / 100)}" max="${Math.floor(maxC / 100)}" step="1" value="${valeur}" data-prix-chiffrage></label>
      <label class="champ">${tr("Message au client (facultatif)")}<textarea rows="2" maxlength="500" data-message-chiffrage></textarea></label></div>
      <div class="boutons"><button type="button" class="bouton" data-proposer-prix="${esc(m.reference)}">${tr(c.ma_proposition === "CHIFFRAGE" ? "Modifier mon prix" : "Proposer mon prix")}</button></div>`}
    ${c.visite_le ? "" : `<details class="frais-trajet"><summary>${tr("Demander une visite d'évaluation")}</summary>
      <p class="petit">${tr("Proposez deux créneaux : le client en choisit un. Après la visite, vous proposez votre prix.")}</p>
      <div class="grille-chiffrage"><label class="champ">${tr("Créneau 1")}<input type="datetime-local" data-visite="0"></label>
        <label class="champ">${tr("Créneau 2")}<input type="datetime-local" data-visite="1"></label></div>
      <button type="button" class="bouton secondaire" data-demander-visite="${esc(m.reference)}">${tr("Envoyer au client")}</button></details>`}
    <p class="petit" data-resultat-chiffrage></p></div>`;
}

export function brancherChiffrage(boite, recharger) {
  const resultat = (bloc, code, ok) => { const r = bloc.querySelector("[data-resultat-chiffrage]"); r.textContent = message(code); r.style.color = ok ? "var(--succes)" : "var(--erreur)"; };
  boite.querySelectorAll("[data-proposer-prix]").forEach(b => b.onclick = async () => {
    const bloc = b.closest(".chiffrage-mission");
    const prixC = Math.round((Number(String(bloc.querySelector("[data-prix-chiffrage]").value).replace(",", ".")) || 0) * 100);
    b.disabled = true;
    const { data } = await supabase.rpc("proposer_prix_special", { p_reference: b.dataset.proposerPrix, p_prix_c: prixC,
      p_message: bloc.querySelector("[data-message-chiffrage]").value, p_visite: null }).then(r => r, () => ({ data: null }));
    b.disabled = false;
    resultat(bloc, data || "", data === "ok");
    if (data === "ok") setTimeout(recharger, 2500);
  });
  boite.querySelectorAll("[data-demander-visite]").forEach(b => b.onclick = async () => {
    const bloc = b.closest(".chiffrage-mission");
    const creneaux = [...bloc.querySelectorAll("[data-visite]")].map(i => i.value ? new Date(i.value).toISOString() : null);
    if (creneaux.some(x => !x)) return resultat(bloc, "creneaux", false);
    b.disabled = true;
    const { data } = await supabase.rpc("proposer_prix_special", { p_reference: b.dataset.demanderVisite, p_prix_c: null, p_message: "", p_visite: creneaux }).then(r => r, () => ({ data: null }));
    b.disabled = false;
    resultat(bloc, data === "ok" ? "ok_visite" : data || "", data === "ok");
    if (data === "ok") setTimeout(recharger, 2500);
  });
}

/** Client (page de suivi) : prix proposés et visites proposées ; « Accepter et payer » ou « Refuser ». */
export async function blocChiffrageClient(boite, reference, jeton, demande = {}) {
  if (!boite) return;
  const { data: liste } = await supabase.rpc("propositions_speciales_de", { p_reference: reference, p_jeton: jeton || null }).then(r => r, () => ({ data: null }));
  if (!boite.isConnected) return;
  const f = demande.details?.fourchette;
  const pct = Number(demande.details?.fraisServicePct) || 0;
  const avecFrais = c => c + Math.round(c * pct / 100);
  if (!liste?.length) {
    boite.innerHTML = `<div class="carte" style="margin-bottom:14px"><b>${icone("horloge")} ${tr("En attente du prix du professionnel")}</b>
      <p class="petit" style="margin:4px 0 0">${f ? `${tr("Prix estimé")} : ${tr("entre")} ${euros(avecFrais(f.basC))} ${tr("et")} ${euros(avecFrais(f.hautC))}. ` : ""}${tr("Le professionnel confirme son prix dans cette fourchette après avoir vu vos photos, ou après une visite. Aucun paiement maintenant : vous êtes prévenu par notification et par e-mail.")}</p></div>`;
    traduire(boite); return;
  }
  boite.innerHTML = `<h2 class="titre-section">${icone("cleaneurs")} ${tr("Propositions des professionnels")} (${liste.length})</h2>
    <p class="petit" style="margin-top:0">${tr("Acceptez une proposition pour payer au prix confirmé, ou refusez-la sans frais : votre demande reste ouverte aux autres professionnels.")}</p>
    <div class="grille-propositions">${liste.map(p => {
      const heures = Math.max(0, Math.round((new Date(p.expire_le) - Date.now()) / 3600000));
      const tete = `<div class="tete-prop"><b>${esc(p.prenom || "")}</b>${badgeNiveau(p.niveau)}</div>
        <p class="petit" style="margin:2px 0">${p.nb_avis ? `${icone("avis")} ${String(p.note).replace(".", ",")} · ${p.nb_avis} ${tr("avis")}` : tr("Nouveau sur Cleaneroo · aucun avis")}</p>`;
      if (p.type === "VISITE") return `<div class="carte proposition-client" data-id="${esc(p.id)}">${tete}
        <p><b>${tr("Propose une visite d'évaluation")}</b></p>${p.message ? `<p class="petit">« ${esc(p.message)} »</p>` : ""}
        ${(p.visite_creneaux || []).map((c, i) => `<label class="petit case-prop"><input type="radio" name="visite-${esc(p.id)}" value="${esc(c)}" ${i ? "" : "checked"}> ${dateHeure(c)}</label>`).join("")}
        <p class="petit muet">${tr("Répondez sous")} ${heures} h</p>
        <div class="boutons"><button type="button" class="bouton" data-choisir-visite="${esc(p.id)}">${tr("Choisir ce créneau")}</button>
          <button type="button" class="bouton secondaire" data-refuser-special="${esc(p.id)}">${tr("Refuser")}</button></div><p class="erreur" data-erreur-prop></p></div>`;
      return `<div class="carte proposition-client" data-id="${esc(p.id)}">${tete}
        <p class="prix-prop">${euros(avecFrais(p.prix_c))}</p>
        <p class="petit" style="margin:0">${tr("Prix proposé")} ${euros(p.prix_c)}${pct ? ` + ${tr("frais de service Cleaneroo")} (${pct} %)` : ""}</p>
        ${p.message ? `<p class="petit">« ${esc(p.message)} »</p>` : ""}
        ${p.hors_fourchette ? `<p class="petit" style="color:var(--alerte);font-weight:700">${tr("Au-dessus de la fourchette estimée")} (${euros(p.fourchette_haut_c)}) : ${tr("écart de")} ${euros(p.prix_c - p.fourchette_haut_c)}, ${tr("expliqué après la visite.")}</p>
          <label class="petit case-prop"><input type="checkbox" data-accord-ecart> ${tr("J'accepte ce prix au-dessus de la fourchette estimée")}</label>` : ""}
        <label class="petit case-prop"><input type="checkbox" data-cgv> ${tr("J'accepte les conditions générales de vente et la politique d'annulation")}</label>
        <p class="petit muet">${tr("Répondez sous")} ${heures} h</p>
        <div class="boutons"><button type="button" class="bouton" data-accepter-special="${esc(p.id)}">${tr("Accepter et payer")}</button>
          <button type="button" class="bouton secondaire" data-refuser-special="${esc(p.id)}">${tr("Refuser")}</button></div><p class="erreur" data-erreur-prop></p></div>`;
    }).join("")}</div>`;
  traduire(boite);
  const recharger = () => blocChiffrageClient(boite, reference, jeton, demande);
  boite.querySelectorAll("[data-accepter-special]").forEach(b => b.onclick = async () => {
    const c = b.closest(".proposition-client"), err = c.querySelector("[data-erreur-prop]"), ecart = c.querySelector("[data-accord-ecart]");
    if (!c.querySelector("[data-cgv]").checked || (ecart && !ecart.checked)) { err.textContent = tr("Cochez les cases pour confirmer votre choix."); return; }
    b.disabled = true;
    const { data } = await supabase.rpc("accepter_prix_special", { p_id: b.dataset.accepterSpecial, p_jeton: jeton || null, p_accord_ecart: !!ecart?.checked }).then(r => r, () => ({ data: null }));
    if (data !== "ok") { b.disabled = false; err.textContent = message(data || ""); return; }
    const url = await lancerPaiement(reference, jeton).catch(() => null);
    if (url) { location.href = url; return; }
    location.reload();   // le suivi propose alors « Payer ma réservation »
  });
  boite.querySelectorAll("[data-choisir-visite]").forEach(b => b.onclick = async () => {
    const c = b.closest(".proposition-client"), err = c.querySelector("[data-erreur-prop]");
    const creneau = c.querySelector("input[type=radio]:checked")?.value;
    b.disabled = true;
    const { data } = await supabase.rpc("choisir_visite_speciale", { p_id: b.dataset.choisirVisite, p_creneau: creneau, p_jeton: jeton || null }).then(r => r, () => ({ data: null }));
    if (data === "ok") return recharger();
    b.disabled = false; err.textContent = message(data || "");
  });
  boite.querySelectorAll("[data-refuser-special]").forEach(b => b.onclick = async () => {
    b.disabled = true;
    await supabase.rpc("refuser_prix_special", { p_id: b.dataset.refuserSpecial, p_jeton: jeton || null }).then(r => r, () => null);
    recharger();
  });
}
