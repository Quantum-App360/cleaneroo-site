// Back-office « Emploi CESU » (1er décembre 2026, prompt-site-espace-cesu.md, parties A et 9.3).
// État du service (off / apercu / public), liste « Avant d'activer » (le serveur refuse « public » tant qu'un point manque),
// comptes testeurs de l'aperçu, profils de salariés à valider (décision humaine ; refus et retrait motivés), signalements.
// Aucune sanction automatique sur un salarié. Fonctions serveur : outils/base-cesu.sql.
import { supabase, lienDocument, deciderDocument } from "./donnees.js";
import { euros } from "./regles.js";
import { CESU_AVANT_ACTIVER, ecartsReglages } from "./cesu.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const date = d => (d ? new Date(d).toLocaleDateString("fr-FR") : "");
const ETATS = { off: "Coupé : rien de CESU n'existe sur le site", apercu: "Aperçu : visible seulement des comptes de gestion et des testeurs",
  inscriptions: "Pré-inscriptions : côté salarié ouvert à tous (présentation, inscription, profil) ; côté employeur fermé (offres, contrats, frais)",
  public: "Public : ouvert à tous" };
const STATUTS = { INCOMPLET: "Incomplet", EN_VERIFICATION: "À vérifier", VALIDE: "Validé", RETIRE: "Retiré" };
const SIGNALEMENTS = { salaire_non_recu: "Salaire non reçu", desaccord_heures: "Désaccord sur les heures", declaration_retard: "Déclaration en retard", autre: "Autre" };

export async function ecranCesu(vue, titre, rebrancher = () => {}) {
  const { data: g, error } = await supabase.rpc("cesu_gestion");
  if (error || !g) {
    vue.innerHTML = `${titre}<p class="erreur">${esc(error && /cesu_gestion/.test(error.message) ? "La base n'est pas encore à jour : appliquez outils/base-cesu.sql." : error?.message || "Réservé à l'administration.")}</p>`;
    return rebrancher();
  }
  const r = g.reglages || {}, aa = r.avant_activer || {}, manques = g.manques || [];
  const ecarts = ecartsReglages(r);
  vue.innerHTML = `${titre}
    <p class="muet">Le particulier est l'employeur ; Cleaneroo met en relation et ne verse aucun salaire. Gratuit pour le salarié.</p>
    <h2 class="titre-section" style="margin-top:6px">Salariés pré-inscrits (${(g.profils || []).length})</h2>
    <p class="petit">Cliquez sur une personne pour voir ses coordonnées, ce qui manque à son dossier, et la relancer.</p>
    <div data-fiche></div>
    ${(g.profils || []).length ? `<table class="tableau-simple"><tr><th>Inscrit le</th><th>Nom</th><th>Secteur</th><th>Expérience</th><th>Salaire souhaité</th><th>Majeur</th><th>Pièce d'identité</th><th>Statut</th><th></th></tr>
      ${g.profils.map(p => `<tr class="ligne-cesu" data-fiche-id="${p.id}" tabindex="0" style="cursor:pointer"><td>${date(p.cree_le)}</td><td><b>${esc(p.prenom)} ${esc(p.nom)}</b></td><td>${esc(p.code_postal)} ${esc(p.ville)}</td><td>${p.experience_ans} an(s)</td>
        <td>${p.salaire_souhaite_c ? euros(p.salaire_souhaite_c) + " net/h" : ""}</td><td>${p.majeur ? "oui" : "non"}</td>
        <td>${p.identite ? `${esc({ ACCEPTE: "acceptée", A_VERIFIER: "à vérifier", REFUSE: "refusée" }[p.identite.statut] || p.identite.statut)}
          <button type="button" class="lien-bouton" data-voir="${esc(p.identite.chemin)}">Voir</button>
          ${p.identite.statut === "A_VERIFIER" ? `<button type="button" class="lien-bouton" data-accepter-piece="${p.identite.id}">Accepter</button>` : ""}` : "non envoyée"}</td><td>${esc(STATUTS[p.statut] || p.statut)}</td>
        <td>${p.statut === "EN_VERIFICATION" ? `<button type="button" class="bouton petit-bouton" data-valider="${p.id}">Valider</button> <button type="button" class="lien-bouton" data-refuser="${p.id}">Refuser</button>`
          : p.statut === "VALIDE" ? `<button type="button" class="lien-bouton" data-refuser="${p.id}">Retirer</button>` : `<button type="button" class="lien-bouton" data-fiche-ouvrir="${p.id}">Fiche et relance ›</button>`}</td></tr>`).join("")}</table>`
      : `<p class="petit">Aucun profil pour l'instant.</p>`}
    <div class="carte" style="margin:12px 0"><h3 style="margin:0 0 6px">État du service</h3>
      <p style="margin:0 0 10px"><b>${esc(ETATS[g.etat] || g.etat)}</b></p>
      <div class="segments">${["off", "apercu", "inscriptions", "public"].map(e => `<button type="button" data-etat="${e}" class="${g.etat === e ? "choisi" : ""}" ${e === "public" && manques.length ? "disabled title=\"Liste « Avant d'activer » incomplète\"" : ""}>${{ off: "Coupé", apercu: "Aperçu", inscriptions: "Pré-inscriptions", public: "Public" }[e]}</button>`).join("")}</div>
      <p class="petit" data-retour-etat></p></div>
    <div class="carte" style="margin:12px 0"><h3 style="margin:0 0 6px">Avant d'activer (${8 - manques.length}/8)</h3>
      <p class="petit">Chaque point est coché par un compte de gestion, avec son nom et la date. Tant qu'il en manque un, le service ne peut pas être ouvert au public. Le point 1 retire aussi le bandeau « Modèle en cours de validation juridique ».</p>
      <ol>${CESU_AVANT_ACTIVER.map((t, i) => { const c = aa[String(i + 1)];
        return `<li><label class="case"><input type="checkbox" data-point="${i + 1}" ${c ? "checked" : ""}> <span>${esc(t)}${c ? ` <small class="muet">· ${esc(c.par)}, le ${date(c.le)}</small>` : ""}</span></label></li>`; }).join("")}</ol></div>
    <div class="carte" style="margin:12px 0"><h3 style="margin:0 0 6px">Comptes testeurs de l'aperçu</h3>
      <p class="petit">Adresses e-mail des comptes qui voient le service en aperçu (en plus des comptes de gestion). Une par ligne.</p>
      <textarea data-testeurs rows="3" style="width:100%">${esc((r.testeurs || []).join("\n"))}</textarea>
      <button type="button" class="bouton petit-bouton" data-enregistrer-testeurs>Enregistrer</button> <span class="petit" data-retour-testeurs></span></div>
    <div class="carte" style="margin:12px 0"><h3 style="margin:0 0 6px">Réglages du serveur</h3>
      <p class="petit">Minimum de salaire niveau I : ${euros(r.minima_brut_c?.["1"] ?? 0)} brut · Smic : ${euros(r.smic_brut_c ?? 0)} brut · frais de mise en relation : ${euros(r.frais_mer_c ?? 0)} · frais de service : ${euros(r.frais_service_heure_c ?? 0)} par heure.
      ${ecarts.length ? `<br><b class="erreur">Différents de regles.js : ${esc(ecarts.join(", "))}.</b>` : "<br>Identiques à regles.js."} Modification depuis cet écran : prochaine étape.</p></div>
    <h2 class="titre-section">Signalements ouverts</h2>
    ${(g.signalements || []).length ? `<ul>${g.signalements.map(s => `<li>${date(s.cree_le)} · <b>${esc(SIGNALEMENTS[s.type] || s.type)}</b> · ${esc(s.texte)}</li>`).join("")}</ul>` : `<p class="petit">Aucun signalement.</p>`}
    <p class="petit muet">Offres publiées : ${g.compteurs?.offres ?? 0} · contrats en cours : ${g.compteurs?.contrats ?? 0} · déclarations en retard : ${g.compteurs?.retards ?? 0}.</p>`;
  const recharger = () => ecranCesu(vue, titre, rebrancher);
  vue.querySelectorAll("[data-etat]").forEach(b => b.onclick = async () => {
    if (b.dataset.etat === g.etat) return;
    if (b.dataset.etat === "off" && !confirm("Couper le service Emploi CESU ? Plus rien de CESU n'apparaîtra sur le site, même en aperçu.")) return;
    const { data, error: e } = await supabase.rpc("cesu_changer_etat", { p_etat: b.dataset.etat });
    if (e || data !== "ok") { vue.querySelector("[data-retour-etat]").textContent = e?.message || (String(data).startsWith("manque") ? `Refusé : points manquants ${String(data).slice(7)}.` : data); return; }
    recharger();
  });
  vue.querySelectorAll("[data-point]").forEach(c => c.onchange = async () => { await supabase.rpc("cesu_cocher_avant_activer", { p_point: Number(c.dataset.point), p_oui: c.checked }); recharger(); });
  vue.querySelector("[data-enregistrer-testeurs]").onclick = async () => {
    const liste = vue.querySelector("[data-testeurs]").value.split(/[\s,;]+/).filter(Boolean);
    const { data, error: e } = await supabase.rpc("cesu_maj_testeurs", { p_emails: liste });
    vue.querySelector("[data-retour-testeurs]").textContent = e ? e.message : data === "ok" ? "Enregistré." : data;
  };
  vue.querySelectorAll("tr[data-fiche-id]").forEach(tr => {
    const ouvrir = e => { if (e.target.closest("button:not([data-fiche-ouvrir]), a")) return; ficheSalarie(vue.querySelector("[data-fiche]"), tr.dataset.ficheId); };
    tr.onclick = ouvrir; tr.onkeydown = e => { if (e.key === "Enter") ouvrir(e); };
  });
  vue.querySelectorAll("[data-voir]").forEach(b => b.onclick = async () => { try { window.open(await lienDocument(b.dataset.voir), "_blank", "noopener"); } catch (e) { alert(e.message); } });
  vue.querySelectorAll("[data-accepter-piece]").forEach(b => b.onclick = async () => {
    if (!confirm("Pièce d'identité lisible, valide, et titulaire majeur(e) ?")) return;
    try { await deciderDocument(b.dataset.accepterPiece, true, ""); recharger(); } catch (e) { alert(e.message); }
  });
  vue.querySelectorAll("[data-valider]").forEach(b => b.onclick = async () => {
    const { data } = await supabase.rpc("cesu_valider_profil", { p_id: b.dataset.valider, p_valide: true, p_motif: "" });
    if (data === "identite") return alert("La pièce d'identité doit d'abord être acceptée (rubrique Dossiers Cleaneurs).");
    recharger();
  });
  vue.querySelectorAll("[data-refuser]").forEach(b => b.onclick = async () => {
    const motif = prompt("Motif, communiqué au salarié (obligatoire) :");
    if (!motif || !motif.trim()) return;
    await supabase.rpc("cesu_valider_profil", { p_id: b.dataset.refuser, p_valide: false, p_motif: motif.trim() });
    recharger();
  });
  rebrancher();
}

/* Fiche d'un salarié pré-inscrit (03/12/2026) : coordonnées, ce qui manque au dossier, relance prête à envoyer.
 * Fonction serveur : public.cesu_fiche_salarie (outils/base-alertes-equipe.sql). La relance part du téléphone ou de la messagerie
 * de l'administrateur (liens tel:, sms:, mailto:) : rien n'est envoyé automatiquement. */
export function messageRelanceCesu(f) {
  const POUR_LUI = { "Pièce d'identité": "votre pièce d'identité", "Tâches qu'elle ou il sait faire": "les tâches que vous savez faire",
    "Créneaux de disponibilité": "vos disponibilités (jours et moments)", "Présentation": "une courte présentation de vous",
    "Confirmation de l'adresse e-mail": "la confirmation de votre adresse e-mail (lien reçu par e-mail)" };
  const manques = (f.manques || []).map(m => POUR_LUI[m] || m);
  return `Bonjour ${f.prenom || ""},\n\nMerci pour votre pré-inscription à l'emploi CESU sur Cleaneroo.`
    + (manques.length ? ` Pour que des particuliers puissent vous proposer un emploi, il reste à compléter dans votre espace :\n${manques.map(m => `- ${m}`).join("\n")}\n\nConnectez-vous sur cleaneroo.fr, rubrique Emploi CESU : cela prend quelques minutes.`
      : " Votre profil est complet : nous le vérifions et revenons vers vous rapidement.")
    + `\n\nL'équipe Cleaneroo`;
}
async function ficheSalarie(boite, id) {
  if (!boite) return;
  boite.innerHTML = `<div class="carte" style="margin:10px 0"><p class="petit">Chargement de la fiche…</p></div>`;
  const { data: f, error } = await supabase.rpc("cesu_fiche_salarie", { p_id: id });
  if (error || !f) { boite.innerHTML = `<div class="carte" style="margin:10px 0"><p class="erreur">${esc(error && /cesu_fiche_salarie/.test(error.message) ? "La base n'est pas à jour : appliquez outils/base-alertes-equipe.sql." : error?.message || "Fiche introuvable.")}</p></div>`; return; }
  const msg = messageRelanceCesu(f), tel = String(f.telephone || "").replace(/[^\d+]/g, "");
  const JOURS = { lun: "lundi", mar: "mardi", mer: "mercredi", jeu: "jeudi", ven: "vendredi", sam: "samedi", dim: "dimanche" };
  const creneaux = Object.entries(f.creneaux || {}).filter(([, v]) => (v || []).length).map(([j, v]) => `${JOURS[j] || j} (${v.join(", ")})`).join(" · ");
  boite.innerHTML = `<div class="carte fiche-cesu" style="margin:10px 0">
    <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap">
      <div><h3 style="margin:0 0 4px">${esc(f.prenom)} ${esc(f.nom)}</h3>
        <p class="petit" style="margin:0">${esc(STATUTS[f.statut] || f.statut)} · inscrit(e) le ${date(f.cree_le)} · ${esc(f.code_postal)} ${esc(f.ville)}, rayon ${f.rayon_km} km${f.derniere_connexion ? ` · dernière connexion le ${date(f.derniere_connexion)}` : ""}</p></div>
      <button type="button" class="lien-bouton" data-fermer-fiche>Fermer</button></div>
    <p style="margin:12px 0 6px"><b>Coordonnées</b><br>
      ${tel ? `<a href="tel:${esc(tel)}">${esc(f.telephone)}</a>` : "Téléphone non renseigné"} · <a href="mailto:${esc(f.email)}">${esc(f.email)}</a>${f.email_confirme ? "" : " (e-mail non confirmé)"}</p>
    <p style="margin:8px 0 6px"><b>Dossier</b><br>
      ${(f.manques || []).length ? `Il manque : ${f.manques.map(esc).join(", ")}.` : "Rien ne manque : profil à vérifier."}
      <br><span class="petit">Expérience : ${f.experience_ans} an(s)${(f.taches || []).length ? ` · tâches : ${f.taches.map(esc).join(", ")}` : ""}${creneaux ? ` · disponibilités : ${esc(creneaux)}` : ""}${f.salaire_souhaite_c ? ` · salaire souhaité : ${euros(f.salaire_souhaite_c)} net/h` : ""}</span>
      ${f.presentation ? `<br><span class="petit">« ${esc(f.presentation)} »</span>` : ""}</p>
    <p style="margin:12px 0 4px"><b>Relance</b> <span class="petit">(message prêt, modifiable)</span></p>
    <textarea data-message-relance rows="7" style="width:100%">${esc(msg)}</textarea>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
      ${tel ? `<a class="bouton petit-bouton" data-envoi="sms" href="#">Envoyer par SMS</a><a class="bouton petit-bouton secondaire" href="tel:${esc(tel)}">Appeler</a>` : ""}
      <a class="bouton petit-bouton secondaire" data-envoi="mail" href="#">Envoyer par e-mail</a>
      <button type="button" class="bouton petit-bouton secondaire" data-copier-relance>Copier le message</button></div>
    <p class="petit muet" style="margin:8px 0 0">Le message part de votre téléphone ou de votre messagerie : rien n'est envoyé automatiquement.</p></div>`;
  const zone = boite.querySelector("[data-message-relance]");
  boite.querySelector("[data-fermer-fiche]").onclick = () => { boite.innerHTML = ""; };
  boite.querySelectorAll("[data-envoi]").forEach(a => a.onclick = e => {
    e.preventDefault();
    const texte = encodeURIComponent(zone.value);
    location.href = a.dataset.envoi === "sms" ? `sms:${tel}?&body=${texte}`
      : `mailto:${encodeURIComponent(f.email)}?subject=${encodeURIComponent("Votre pré-inscription Emploi CESU · Cleaneroo")}&body=${texte}`;
  });
  boite.querySelector("[data-copier-relance]").onclick = async e => {
    try { await navigator.clipboard.writeText(zone.value); e.target.textContent = "Copié"; } catch { zone.select(); }
  };
  boite.scrollIntoView({ behavior: "smooth", block: "start" });
}
