// 10/12/2026 (Michael) : le Cleaneur accepte ou laisse, sans toucher au prix ; seuls des frais de trajet peuvent être soumis au client.
// Avant : propositions des Cleaneurs (12 novembre 2026, reprises de l'appli iPhone de Vincent) : en mode « candidatures », chaque
// Cleaneur propose un prix (remise ≤ 10 %, hausse ≤ 50 % toujours justifiée), un autre horaire s'il le faut, ses exclusions ;
// le client compare et choisit. Règles : REGLES.PROPOSITION_* et verifierProposition (regles.js, copie dans Regles.kt).
// Même écran dans l'appli (Propositions.kt). Base : outils/base-propositions.sql.
import { icone } from "./icones.js";
import { supabase } from "./donnees.js";
import { euros, fraisDeplacementC } from "./regles.js";
import { tr, traduire } from "./langue.js";
import { esc } from "./commun.js";
import { badgeNiveau } from "./niveaux.js";

/** Accepter une mission (10/12/2026, décision de Michael) : le Cleaneur ne touche pas au prix, il accepte ou il laisse.
 *  « Accepter, trajet compris » : confirmée tout de suite. « Accepter avec frais de trajet » : le client doit accepter ces frais ;
 *  en attendant, l'annonce reste en ligne et un Cleaneur sans frais passe en priorité. Base : outils/base-accepter-mission.sql. */
export const MESSAGES_ACCEPTER = {
  ok_frais: "C'est envoyé : le client doit accepter vos frais de trajet. En attendant, la mission reste visible pour les autres Cleaneurs : un Cleaneur sans frais passe en priorité.",
  ok_choix: "C'est envoyé : ce client choisit lui-même son Cleaneur. Vous êtes prévenu dès qu'il répond.",
  deja_prise: "Un autre Cleaneur a pris cette mission juste avant vous.", indisponible: "Cette mission n'est plus disponible.",
  ouverture: "Les missions commencent dès l'ouverture des réservations.", dossier: "Votre dossier doit être validé pour prendre des missions.",
  formule: "Cette mission est réservée aux Cleaneurs Pro pendant ses 30 premières minutes.",
  qualification: "Cette prestation exige une formation imposée par la loi (Certibiocide). Voir « Formations » pour savoir comment l'obtenir.",
  fermee: "Cette mission tombe pendant une de vos périodes fermées.",
  assurance: "Votre RC Pro ne couvre pas cette activité : mettez-la à jour dans votre dossier.",
  heure: "Choisissez une heure d'arrivée comprise dans la plage du client.",
  mission_test: "Première mission accompagnée : une seule à la fois, chez un particulier et jamais en urgence. Toutes les missions s'ouvrent dès qu'elle est réussie.",
  equipement: "Cette mission demande un matériel que vous n'avez pas coché dans « Mon matériel » (Profil).",
  planning: "Ce créneau chevauche une de vos missions confirmées (30 min de trajet comprises).",
  chevauchement: "Vous avez déjà une acceptation en attente sur un créneau qui chevauche celui-ci.",
  complet: "Cette demande a déjà 5 acceptations avec frais en attente.", frais: "Les frais de trajet vont de 1 € à 60 €.",
  favori: "Le client a demandé un Cleaneur précis : cette mission ne s'ouvre pas aux frais de trajet." };
export const MESSAGES_PROPOSITION = MESSAGES_ACCEPTER;   // ancien nom, gardé pour les autres écrans

export function formulaireProposition(m, mienne, km = null) {
  const frais = km == null ? 0 : fraisDeplacementC(km);
  const attente = mienne?.statut === "EN_ATTENTE";
  const auto = m.urgence || m.choix_cleaneur === "directe";   // sans frais : confirmée tout de suite ; sinon le client choisit
  return `<div class="accepter-mission">
    ${attente ? `<p class="petit attente-frais">${icone("horloge")} ${mienne.frais_c
      ? `${tr("En attente du client : vous avez accepté avec")} <b>${euros(mienne.frais_c)}</b> ${tr("de frais de trajet.")} ${tr("La mission reste visible pour les autres Cleaneurs : un Cleaneur sans frais passe en priorité.")}`
      : tr("En attente du client : vous avez accepté, trajet compris. Le client choisit son Cleaneur.")}</p>` : ""}
    ${!attente && !auto ? `<p class="petit">${tr("Ce client choisit lui-même son Cleaneur, au prix estimé : ceux qui viennent sans frais de trajet sont en tête.")}</p>` : ""}
    <div class="boutons">${attente && !mienne.frais_c ? "" : `<button type="button" class="bouton" data-accepter="${esc(m.reference)}" ${auto ? "data-auto" : ""}>${tr("Accepter, trajet compris")}</button>`}
      ${attente ? `<button type="button" class="bouton secondaire" data-retirer-proposition="${esc(m.reference)}">${tr("Retirer mon acceptation")}</button>` : ""}</div>
    ${m.choix_cleaneur === "favori" ? "" : `<details class="frais-trajet"><summary>${tr(attente ? "Modifier mes frais de trajet" : "Accepter avec des frais de trajet")}</summary>
      <label class="champ">${tr("Frais de trajet (€)")}${km != null ? ` <span class="petit">(${Math.round(km)} km)</span>` : ""}
        <input type="number" min="1" max="60" step="1" inputmode="numeric" value="${Math.max(1, Math.round((attente ? mienne.frais_c : frais || 800) / 100))}" data-frais-saisis></label>
      <p class="petit">${tr("Le prix de la prestation ne change pas. Le client doit accepter vos frais ; sans réponse, votre acceptation expire. Un Cleaneur sans frais passe en priorité. Repère : inclus jusqu'à 15 km, puis 8 € jusqu'à 30 km, 15 € jusqu'à 50 km, 60 € au plus.")}</p>
      <button type="button" class="bouton secondaire" data-accepter="${esc(m.reference)}" data-avec-frais>${tr("Envoyer au client")}</button></details>`}
    <p class="petit" data-resultat-proposition data-erreur-prendre></p></div>`;
}

export function brancherPropositions(boite, recharger) {
  boite.querySelectorAll("[data-accepter]").forEach(b => b.onclick = async () => {
    const bloc = b.closest(".accepter-mission"), res = bloc.querySelector("[data-resultat-proposition]");
    const heure = boite.querySelector(`[data-heure-plage="${CSS.escape(b.dataset.accepter)}"]`)?.value || null;
    const fraisC = b.hasAttribute("data-avec-frais") ? Math.round((Number(String(bloc.querySelector("[data-frais-saisis]").value).replace(",", ".")) || 0) * 100) : 0;
    if (b.hasAttribute("data-avec-frais") && (fraisC < 100 || fraisC > 6000)) { res.textContent = tr(MESSAGES_ACCEPTER.frais); res.style.color = "var(--erreur)"; return; }
    b.disabled = true;
    const { data } = await supabase.rpc("accepter_mission", { p_reference: b.dataset.accepter, p_heure: heure, p_frais_c: fraisC }).catch(() => ({ data: null }));
    b.disabled = false;
    if (data === "ok" && !fraisC && b.hasAttribute("data-auto")) return recharger();
    res.textContent = tr(data === "ok" ? (fraisC ? MESSAGES_ACCEPTER.ok_frais : MESSAGES_ACCEPTER.ok_choix) : MESSAGES_ACCEPTER[data] || "Le service est momentanément indisponible. Réessayez dans quelques minutes.");
    res.style.color = data === "ok" ? "var(--succes)" : "var(--erreur)";
    if (data === "ok") setTimeout(recharger, 2500);
  });
  boite.querySelectorAll("[data-retirer-proposition]").forEach(b => b.onclick = async () => {
    b.disabled = true;
    await supabase.rpc("retirer_proposition", { p_reference: b.dataset.retirerProposition });
    recharger();
  });
}

/** Propositions reçues par le client sur sa demande (page de suivi), avec comparaison et choix. */
export async function blocPropositionsClient(boite, reference, jeton) {
  if (!boite) return;
  const { data: liste } = await supabase.rpc("propositions_de", { p_reference: reference, p_jeton: jeton || null });
  if (!boite.isConnected) return;
  if (!liste?.length) { boite.innerHTML = `<div class="carte" style="margin-bottom:14px"><b>${icone("horloge")} ${tr("En attente d'un Cleaneur")}</b>
    <p class="petit" style="margin:4px 0 0">${tr("Vous êtes prévenu dès qu'un Cleaneur accepte. Des frais de trajet ne sont jamais ajoutés sans votre accord.")}</p></div>`; traduire(boite); return; }
  const heure = iso => new Date(iso).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  boite.innerHTML = `<h2 class="titre-section">${icone("cleaneurs")} ${tr("Cleaneurs qui acceptent votre demande")} (${liste.length})</h2>
    <p class="petit" style="margin-top:0">${tr("Le prix de votre prestation ne change pas. Ceux qui viennent sans frais de trajet sont en tête ; des frais de trajet ne sont jamais ajoutés sans votre accord. En attendant votre réponse, la demande reste ouverte aux autres Cleaneurs.")}</p>
    <div class="grille-propositions">${liste.map(p => {
      const minutes = Math.max(0, Math.round((new Date(p.expire_le) - Date.now()) / 60000));
      return `<div class="carte proposition-client" data-id="${esc(p.id)}">
        <div class="tete-prop"><b>${esc(p.prenom || "")}</b>${badgeNiveau(p.niveau)}</div>
        <p class="petit" style="margin:2px 0">${p.nb_avis ? `${icone("avis")} ${String(p.note).replace(".", ",")} · ${p.nb_avis} ${tr("avis")}` : tr("Nouveau sur Cleaneroo · aucun avis")}</p>
        <p class="prix-prop">${euros(p.prix_c + (p.frais_c || 0))}</p>
        ${p.frais_c ? `<p class="petit" style="margin:0">${tr("dont")} ${euros(p.frais_c)} ${tr("de frais de trajet")}</p>` : `<p class="petit" style="margin:0;color:var(--succes);font-weight:700">${tr("Trajet compris, sans frais")}</p>`}
        ${p.autre_horaire ? `<p class="petit">${icone("horloge")} ${tr("Arrivée prévue :")} <b>${heure(p.autre_horaire)}</b></p>` : ""}
        ${p.enchainement ? `<label class="petit case-prop"><input type="checkbox" data-risque> ${tr("Cleaneur en mission juste avant : j'accepte le risque d'un léger retard")}</label>` : ""}
        <label class="petit case-prop"><input type="checkbox" data-cgv> ${tr("J'accepte les conditions générales de vente et la politique d'annulation")}</label>
        <p class="petit muet">${tr("Répondez sous")} ${minutes} min</p>
        <div class="boutons"><button type="button" class="bouton" data-choisir="${esc(p.id)}">${tr("Oui, je choisis")} ${esc(p.prenom || "")}</button>
          <button type="button" class="bouton secondaire" data-refuser="${esc(p.id)}">${tr("Refuser")}</button></div>
        <p class="erreur" data-erreur-prop></p></div>`; }).join("")}</div>`;
  traduire(boite);
  styles();
  boite.querySelectorAll("[data-choisir]").forEach(b => b.onclick = async () => {
    const c = b.closest(".proposition-client"), err = c.querySelector("[data-erreur-prop]");
    if (!c.querySelector("[data-cgv]").checked
        || (c.querySelector("[data-risque]") && !c.querySelector("[data-risque]").checked)) {
      err.textContent = tr("Cochez les cases pour confirmer votre choix."); return; }
    b.disabled = true;
    const { data } = await supabase.rpc("accepter_proposition", { p_id: b.dataset.choisir, p_jeton: jeton || null, p_accepte_risque: !!c.querySelector("[data-risque]")?.checked });
    if (data === "ok") { location.reload(); return; }
    b.disabled = false;
    err.textContent = tr(data === "expiree" ? "Cette proposition a expiré." : data === "deja_prise" ? "Un Cleaneur est déjà confirmé." : "Le service est momentanément indisponible. Réessayez dans quelques minutes.");
  });
  boite.querySelectorAll("[data-refuser]").forEach(b => b.onclick = async () => {
    b.disabled = true;
    await supabase.rpc("refuser_proposition", { p_id: b.dataset.refuser, p_jeton: jeton || null });
    blocPropositionsClient(boite, reference, jeton);
  });
}

function styles() {
  if (document.getElementById("styles-propositions")) return;
  const s = document.createElement("style");
  s.id = "styles-propositions";
  s.textContent = `.grille-propositions{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px;margin-bottom:14px}
    .proposition-client{margin:0;display:flex;flex-direction:column;gap:4px}.tete-prop{display:flex;align-items:center;gap:6px;font-size:1.05rem}
    .prix-prop{font-size:1.5rem;font-weight:800;margin:4px 0;color:var(--primaire,#1F8A80)}.case-prop{display:flex;gap:6px;align-items:flex-start;cursor:pointer}
    .accepter-mission{margin-top:8px}.accepter-mission .frais-trajet{margin-top:8px}.accepter-mission .frais-trajet summary{cursor:pointer;font-weight:700;min-height:44px;display:flex;align-items:center}
    .attente-frais{background:var(--fond-doux,#EEF8F6);border-radius:10px;padding:8px 10px}`;
  document.head.appendChild(s);
}
