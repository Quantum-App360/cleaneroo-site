// Contrôle des Cleaneurs (back-office, 13 novembre 2026) : selfies du jour à comparer à la pièce d'identité, avertissements et bannissement.
// Module à part, sans dépendance vers l'application, pour être chargé par gestion.html.
import { icone } from "./icones.js";
import { REGLES, dateLongue } from "./regles.js";
import { tr, traduire } from "./langue.js";
import { confirmer, demanderMotif, annoncer } from "./gestion-dialogue.js";   // fenêtres maison du back-office (07/12/2026)
import { avertissementsCleaneurs, avertirCleaneur, leverBannissement, selfiesAVerifier, lienSelfie, lienDocument, deciderSelfie } from "./donnees.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Administration : avertir un Cleaneur, lever un bannissement. */
export async function blocAvertissementsAdmin(boite) {
  const liste = (await avertissementsCleaneurs().catch(() => [])) || [];
  if (!boite.isConnected) return;
  boite.innerHTML = `<h2 class="titre-section">${icone("alerte")} ${tr("Avertissements des Cleaneurs")}</h2>
    <p class="petit" style="margin-top:0">${REGLES.AVERTISSEMENTS_MAX} avertissements autorisés sur 12 mois : au suivant, le compte du Cleaner est désactivé et il ne peut plus prendre de missions.</p>
    ${liste.length ? liste.map(c => `<div class="carte ligne-compte" data-avert-admin="${esc(c.id)}"><div class="corps">
      <b>${esc(`${c.prenom || ""} ${c.nom || ""}`.trim() || "—")}</b> <span class="tampon${c.banni ? "" : c.nombre ? "" : " vert"}">${c.banni ? "Désactivé" : `${c.nombre} / ${REGLES.AVERTISSEMENTS_MAX}`}</span>
      <p class="petit" style="margin:2px 0 0">${esc(c.ville || "")}${c.dernier ? ` · ${esc(c.dernier)}` : ""}</p></div>
      ${c.banni ? `<button type="button" class="bouton secondaire" data-lever>Réactiver le compte</button>` : `<button type="button" class="bouton secondaire" data-avertir>${tr("Donner un avertissement")}</button>`}</div>`).join("")
      : `<div class="vide-compte"><p class="muet">${tr("Aucun Cleaneur inscrit pour l'instant.")}</p></div>`}`;
  traduire(boite);
  boite.querySelectorAll("[data-avertir]").forEach(b => b.onclick = async () => {
    const motif = (await demanderMotif({ titre: "Donner un avertissement", texte: `Au-delà de ${REGLES.AVERTISSEMENTS_MAX} avertissements sur 12 mois, le compte du Cleaner est désactivé. Le motif lui est visible.`, motifs: ["Retard important", "Absence sans prévenir", "Travail bâclé", "Comportement inapproprié"], bouton: "Donner l'avertissement", aide: "Motif (visible par le Cleaner)" }) || "").trim();
    if (motif.length < 3) return;
    await avertirCleaneur(b.closest("[data-avert-admin]").dataset.avertAdmin, motif).catch(e => { annoncer("L'action n'a pas été enregistrée : " + (e?.message || "réessayez"), { erreur: true }); return null; });
    blocAvertissementsAdmin(boite);
  });
  boite.querySelectorAll("[data-lever]").forEach(b => b.onclick = async () => {
    if (!await confirmer({ titre: "Réactiver le compte ?", texte: "Ses avertissements sont effacés et il peut de nouveau recevoir des missions.", bouton: "Réactiver le compte" })) return;
    await leverBannissement(b.closest("[data-avert-admin]").dataset.avertAdmin).catch(e => { annoncer("L'action n'a pas été enregistrée : " + (e?.message || "réessayez"), { erreur: true }); return null; });
    blocAvertissementsAdmin(boite);
  });
}

/** Administration : selfies récents à côté de la pièce d'identité, pour confirmer que c'est la même personne. */
export async function blocSelfiesAdmin(boite) {
  const liste = (await selfiesAVerifier().catch(() => [])) || [];
  if (!boite.isConnected) return;
  boite.innerHTML = `<h2 class="titre-section">${icone("appareil-photo")} ${tr("Photos de vérification des Cleaneurs (7 derniers jours)")}</h2>
    ${liste.length ? liste.map(s => `<div class="carte" data-selfie-admin="${esc(s.id)}"><div class="paire">
      <img alt="${esc(tr("Photo de vérification du jour"))}" data-lien-selfie="${esc(s.chemin)}"><img alt="${esc(tr("Pièce d'identité"))}" ${s.identite ? `data-lien-identite="${esc(s.identite)}"` : ""}>
      <div style="flex:1 1 180px"><b>${esc(`${s.prenom || ""} ${s.nom || ""}`.trim())}</b><p class="petit" style="margin:2px 0 6px">${esc(dateLongue(new Date(s.jour)))} · ${tr({ A_VERIFIER: "À vérifier", VALIDE: "Validé", REFUSE: "Refusé" }[s.statut])}</p>
        ${s.statut === "A_VERIFIER" ? `<div class="boutons" style="margin:0"><button type="button" class="bouton" data-decider="1">C'est bien la même personne</button>
          <button type="button" class="bouton secondaire" data-decider="0">Refuser</button></div>` : ""}</div></div></div>`).join("")
      : `<div class="vide-compte"><p class="muet">${tr("Aucune photo de vérification pour l'instant.")}</p></div>`}`;
  traduire(boite);
  boite.querySelectorAll("[data-lien-selfie]").forEach(async i => { try { i.src = await lienSelfie(i.dataset.lienSelfie); } catch { /* rien */ } });
  boite.querySelectorAll("[data-lien-identite]").forEach(async i => { try { i.src = await lienDocument(i.dataset.lienIdentite); } catch { /* rien */ } });
  boite.querySelectorAll("[data-decider]").forEach(b => b.onclick = async () => {
    const id = b.closest("[data-selfie-admin]").dataset.selfieAdmin, ok = b.dataset.decider === "1";
    const motif = ok ? "" : await demanderMotif({ titre: "Refuser la photo du jour", texte: "Le motif est visible par le Cleaner.", motifs: ["Pas la même personne que sur la pièce d'identité", "Visage pas visible", "Photo floue"], bouton: "Refuser", aide: "Motif (visible par le Cleaner)" });
    if (motif === null) return;
    await deciderSelfie(id, ok, motif).catch(e => { annoncer("L'action n'a pas été enregistrée : " + (e?.message || "réessayez"), { erreur: true }); return null; });
    blocSelfiesAdmin(boite);
  });
}


/* Salariés des sociétés de nettoyage (16 novembre 2026) : pièce d'identité à vérifier avant leur première mission. */
export async function blocSalariesAdmin(boite) {
  if (!boite) return;
  const { supabase } = await import("./donnees.js");
  const liste = await supabase.rpc("salaries_a_verifier").then(r => r.data || [], () => []);
  if (!boite.isConnected) return;
  boite.innerHTML = `<h2 class="titre-section">${icone("document")} ${tr("Salariés des sociétés (identité)")}</h2>
    ${liste.length ? liste.map(s => `<div class="carte" data-salarie-admin="${esc(s.id)}"><div class="paire">
      <img alt="${esc(tr("Pièce d'identité"))}" ${s.identite ? `data-lien-identite="${esc(s.identite)}"` : ""}>
      <div style="flex:1 1 180px"><b>${esc(`${s.prenom || ""} ${s.nom || ""}`.trim())}</b><p class="petit" style="margin:2px 0 6px">${esc(s.societe || "")} · ${tr({ A_VERIFIER: "À vérifier", ACTIF: "Actif", REFUSE: "Refusé" }[s.statut] || s.statut)}${s.identite ? "" : ` · ${tr("pièce d'identité pas encore envoyée")}`}</p>
        ${s.statut === "A_VERIFIER" && s.identite ? `<div class="boutons" style="margin:0"><button type="button" class="bouton" data-decider-salarie="1">${tr("Identité vérifiée")}</button>
          <button type="button" class="bouton secondaire" data-decider-salarie="0">${tr("Refuser")}</button></div>` : ""}</div></div></div>`).join("")
      : `<div class="vide-compte"><p class="muet">${tr("Aucun salarié à vérifier.")}</p></div>`}`;
  traduire(boite);
  boite.querySelectorAll("[data-lien-identite]").forEach(async i => { try { i.src = await lienDocument(i.dataset.lienIdentite); } catch { /* rien */ } });
  boite.querySelectorAll("[data-decider-salarie]").forEach(b => b.onclick = async () => {
    const id = b.closest("[data-salarie-admin]").dataset.salarieAdmin, ok = b.dataset.deciderSalarie === "1";
    const motif = ok ? "" : await demanderMotif({ titre: "Refuser l'identité du salarié", texte: "Le motif est visible par le salarié et son employeur.", motifs: ["Pièce d'identité illisible", "Pièce d'identité périmée", "Pas la même personne"], bouton: "Refuser", aide: "Motif" });
    if (motif === null) return;
    await supabase.rpc("decider_salarie", { p_id: id, p_valide: ok, p_motif: motif }).then(r => { if (r.error) annoncer("L'action n'a pas été enregistrée : " + r.error.message, { erreur: true }); }, e => { annoncer("L'action n'a pas été enregistrée : " + (e?.message || "réessayez"), { erreur: true }); return null; });
    blocSalariesAdmin(boite);
  });
}
