// Back-office « Emploi CESU » (1er décembre 2026, prompt-site-espace-cesu.md, parties A et 9.3).
// État du service (off / apercu / public), liste « Avant d'activer » (le serveur refuse « public » tant qu'un point manque),
// comptes testeurs de l'aperçu, profils de salariés à valider (décision humaine ; refus et retrait motivés), signalements.
// Aucune sanction automatique sur un salarié. Fonctions serveur : outils/base-cesu.sql.
import { supabase, lienDocument, deciderDocument } from "./donnees.js";
import { euros, REGLES, libelleConnuPar } from "./regles.js";
import { CESU_AVANT_ACTIVER, ecartsReglages } from "./cesu.js";
import { confirmer, demanderMotif, annoncer } from "./gestion-dialogue.js";
import { bandeauAgent } from "./gestion-bandeau.js";   // fenêtres maison du back-office (07/12/2026)

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const date = d => (d ? new Date(d).toLocaleDateString("fr-FR") : "");
const ETATS = { off: "Coupé : rien de CESU n'existe sur le site", apercu: "Aperçu : visible seulement des comptes de gestion et des testeurs",
  inscriptions: "Inscriptions ouvertes : côté salarié ouvert à tous (inscription, profil, dossier) ; côté employeur fermé (offres, contrats, frais) jusqu'au feu vert",
  public: "Public : ouvert à tous" };
const STATUTS = { INCOMPLET: "Incomplet", EN_VERIFICATION: "À vérifier", VALIDE: "Validé", RETIRE: "Retiré" };
const SIGNALEMENTS = { salaire_non_recu: "Salaire non reçu", desaccord_heures: "Désaccord sur les heures", declaration_retard: "Déclaration en retard", autre: "Autre" };

/* Circuit des salariés CESU (étape 3 de la maquette, 10/12/2026) : où en sont les profils, et l'activité qui en découle. Vraies données. */
// 22/12/2026 : un profil « attend l'équipe » dès qu'une pièce envoyée est à vérifier (identité, autorisation parentale), même si le
// profil est encore « incomplet » : avant, la pièce de Safia A. attendait sans être comptée nulle part.
export const attendEquipe = x => x.statut === "EN_VERIFICATION" || x.identite?.statut === "A_VERIFIER" || x.autorisation?.statut === "A_VERIFIER";
export function chiffresCesu(g) {
  const p = g.profils || [];
  const aVerifier = p.filter(attendEquipe).length, valides = p.filter(x => x.statut === "VALIDE").length;
  return { total: p.length, aVerifier, valides, incomplets: p.filter(x => x.statut === "INCOMPLET" && !attendEquipe(x)).length };
}
/** Rubrique du circuit d'un profil (26/12/2026, Michael : « au clic de chaque rubrique, les dossiers concernés doivent sortir »). */
export const categorieCesu = x => attendEquipe(x) ? "a_verifier" : x.statut === "VALIDE" ? "valide" : x.statut === "INCOMPLET" ? "incomplet" : "autre";
function circuitCesu(g) {
  const c = g.compteurs || {}, k = chiffresCesu(g);
  const E = [["Profil incomplet", k.incomplets, "Pièces ou informations à envoyer", "#7FB4F0", "incomplet"], ["À vérifier", k.aVerifier, "Pièce ou dossier envoyé : décision de l'équipe", "#F08A68", "a_verifier"],
    ["Validés", k.valides, "Visibles des particuliers", "#2BC4B4", "valide"], ["Contrats en cours", c.contrats ?? 0, `${c.offres ?? 0} offre${(c.offres ?? 0) > 1 ? "s" : ""} publiée${(c.offres ?? 0) > 1 ? "s" : ""}`, "#B9A6F0"],
    ["Déclarations en retard", c.retards ?? 0, (c.retards ?? 0) ? "À relancer auprès du particulier" : "Aucun retard", (c.retards ?? 0) ? "#E5603A" : "#9FD9D2"]];
  const total = Math.max(1, ...E.map(e => e[1]));
  // Les trois premières rubriques filtrent la liste « Salariés inscrits » (un second clic rend toute la liste).
  return `<div class="bo-parcours plie" role="group" aria-label="Circuit des salariés CESU">${E.map(([nom, k, aide, col, filtre], i) => { const t = filtre ? "button" : "div";
    return `<${t} ${filtre ? `type="button" data-filtre-cesu="${filtre}" aria-pressed="false" title="Afficher seulement : ${esc(nom)}"` : ""} class="bo-parcours-etape" style="--c:${col};cursor:${filtre ? "pointer" : "default"}">
    <span class="bo-parcours-num">0${i + 1}</span><b>${k}</b><span class="bo-parcours-nom">${nom}</span><span class="bo-parcours-aide">${esc(aide)}</span>
    <span class="bo-parcours-jauge"><i style="width:${Math.round(k / total * 100)}%"></i></span></${t}>`; }).join('<span class="bo-parcours-fleche" aria-hidden="true">›</span>')}</div>`;
}

export async function ecranCesu(vue, titre, rebrancher = () => {}) {
  const { data: g, error } = await supabase.rpc("cesu_gestion");
  if (error || !g) {
    vue.innerHTML = `${titre}<p class="erreur">${esc(error && /cesu_gestion/.test(error.message) ? "La base n'est pas encore à jour : appliquez outils/base-cesu.sql." : error?.message || "Réservé à l'administration.")}</p>`;
    return rebrancher();
  }
  const r = g.reglages || {}, aa = r.avant_activer || {}, manques = g.manques || [];
  const ecarts = ecartsReglages(r);
  const k = chiffresCesu(g);
  vue.innerHTML = `${titre}
    ${bandeauAgent("cesu", { cesuTotal: k.total, cesuAVerifier: k.aVerifier, cesuValides: k.valides, cesuIncomplets: k.incomplets })}
    <p class="muet">Le particulier est l'employeur ; Cleaneroo met en relation et ne verse aucun salaire. Gratuit pour le salarié.</p>
    ${circuitCesu(g)}
    <h2 class="titre-section" style="margin-top:6px" id="cesu-liste">Salariés inscrits (${(g.profils || []).length})<span data-filtre-etat class="petit" style="font-weight:600;margin-left:10px"></span></h2>
    <p class="petit">Cliquez sur une personne pour voir ses coordonnées, ce qui manque à son dossier, et la relancer.</p>
    <div data-fiche></div>
    ${(g.profils || []).length ? `<div class="bo-defile"><table class="tableau-simple"><tr><th>Inscrit le</th><th>Nom</th><th>Secteur</th><th>Expérience</th><th>Salaire souhaité</th><th>Âge</th><th>Pièce d'identité</th><th>Statut</th><th></th></tr>
      ${g.profils.map(p => `<tr class="ligne-cesu" data-fiche-id="${p.id}" data-cat="${categorieCesu(p)}" tabindex="0" style="cursor:pointer"><td>${date(p.cree_le)}</td><td><b>${esc(p.prenom)} ${esc(p.nom)}</b></td><td>${esc(p.code_postal)} ${esc(p.ville)}</td><td>${p.experience_ans} an(s)</td>
        <td>${p.salaire_souhaite_c ? euros(p.salaire_souhaite_c) + " net/h" : ""}</td><td>${p.mineur ? `<b>16-17 ans</b><br><small>${esc(p.representant_legal || "représentant non indiqué")}</small><br>autorisation : ${p.autorisation
          ? `${esc({ ACCEPTE: "acceptée", A_VERIFIER: "à vérifier", REFUSE: "refusée" }[p.autorisation.statut] || p.autorisation.statut)} <button type="button" class="lien-bouton" data-voir="${esc(p.autorisation.chemin)}">Voir</button>${p.autorisation.statut === "A_VERIFIER" ? ` <button type="button" class="lien-bouton" data-accepter-piece="${p.autorisation.id}">Accepter</button>` : ""}`
          : "non envoyée"}` : p.majeur ? "oui" : "non"}</td>
        <td>${p.identite ? `${esc({ ACCEPTE: "acceptée", A_VERIFIER: "à vérifier", REFUSE: "refusée" }[p.identite.statut] || p.identite.statut)}
          <button type="button" class="lien-bouton" data-voir="${esc(p.identite.chemin)}">Voir</button>
          ${p.identite.statut === "A_VERIFIER" ? `<button type="button" class="lien-bouton" data-accepter-piece="${p.identite.id}">Accepter</button>` : ""}` : "non envoyée"}</td><td>${esc(STATUTS[p.statut] || p.statut)}</td>
        <td>${p.statut === "EN_VERIFICATION" ? `<button type="button" class="bouton petit-bouton" data-valider="${p.id}">Valider</button> <button type="button" class="lien-bouton" data-refuser="${p.id}">Refuser</button>`
          : p.statut === "VALIDE" ? `<button type="button" class="lien-bouton" data-refuser="${p.id}">Retirer</button>` : `<button type="button" class="lien-bouton" data-fiche-ouvrir="${p.id}">Fiche et relance ›</button>`}</td></tr>`).join("")}</table></div>`
      : `<p class="petit">Aucun profil pour l'instant.</p>`}
    <div class="carte" style="margin:12px 0"><h3 style="margin:0 0 6px">État du service</h3>
      <p style="margin:0 0 10px"><b>${esc(ETATS[g.etat] || g.etat)}</b></p>
      <div class="segments">${["off", "apercu", "inscriptions", "public"].map(e => `<button type="button" data-etat="${e}" class="${g.etat === e ? "choisi" : ""}" ${e === "public" && manques.length ? "disabled title=\"Liste « Avant d'activer » incomplète\"" : ""}>${{ off: "Coupé", apercu: "Aperçu", inscriptions: "Inscriptions", public: "Public" }[e]}</button>`).join("")}</div>
      <p class="petit" data-retour-etat></p></div>
    <div class="carte" style="margin:12px 0"><h3 style="margin:0 0 6px">Avant d'activer (${CESU_AVANT_ACTIVER.length - manques.length}/${CESU_AVANT_ACTIVER.length})</h3>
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
    ${(g.signalements || []).length ? `<ul>${g.signalements.map(s => `<li data-zone>${date(s.cree_le)} · <b>${esc(SIGNALEMENTS[s.type] || s.type)}</b> · ${esc(s.texte)}
      ${s.type === "salaire_non_recu" ? `<br><span class="petit">Offres de l'employeur suspendues jusqu'au oui du salarié ou à la levée par l'équipe.</span>` : ""}
      <br><button type="button" class="bouton petit-bouton" data-traiter-signalement="${esc(s.id)}">${s.type === "salaire_non_recu" ? "Traité : lever la suspension" : "Marquer traité"}</button> <span class="petit" data-retour-traite></span></li>`).join("")}</ul>` : `<p class="petit">Aucun signalement.</p>`}
    <p class="petit muet">Offres publiées : ${g.compteurs?.offres ?? 0} · contrats en cours : ${g.compteurs?.contrats ?? 0} · déclarations en retard : ${g.compteurs?.retards ?? 0}.</p>
    <div data-placement-prefet></div>
    <div data-tese-gestion></div>`;
  blocTeseGestion(vue).catch(() => {});
  // Signalement traité (28/12/2026) : pour un salaire non reçu, lève aussi la suspension des offres de l'employeur.
  vue.querySelectorAll("[data-traiter-signalement]").forEach(b => b.onclick = async () => {
    if (!confirm("Marquer ce signalement comme traité ?")) return;
    b.disabled = true; const { data, error } = await supabase.rpc("cesu_traiter_signalement", { p_id: b.dataset.traiterSignalement });
    const r = b.parentElement.querySelector("[data-retour-traite]"); r.textContent = error ? error.message : data === "ok" ? "Traité." : "Déjà traité.";
    if (error) b.disabled = false; });
  import("./gestion-placement.js").then(m => m.blocPlacementPrefet(vue)).catch(() => {});
  const recharger = () => ecranCesu(vue, titre, rebrancher);
  vue.querySelectorAll("[data-etat]").forEach(b => b.onclick = async () => {
    if (b.dataset.etat === g.etat) return;
    if (b.dataset.etat === "off" && !await confirmer({ titre: "Couper le service Emploi CESU ?", texte: "Plus rien de CESU n'apparaîtra sur le site, même en aperçu.", bouton: "Couper le service", danger: true })) return;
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
  const NOMS_FILTRE = { incomplet: "Profil incomplet", a_verifier: "À vérifier", valide: "Validés" };
  vue.querySelectorAll("[data-filtre-cesu]").forEach(b => b.onclick = () => {
    const f = b.getAttribute("aria-pressed") === "true" ? "" : b.dataset.filtreCesu;
    vue.querySelectorAll("[data-filtre-cesu]").forEach(x => { const on = x.dataset.filtreCesu === f; x.classList.toggle("choisi", on); x.setAttribute("aria-pressed", String(on)); });
    let n = 0; vue.querySelectorAll("tr[data-cat]").forEach(tr => { const voir = !f || tr.dataset.cat === f; tr.hidden = !voir; if (voir) n++; });
    const etat = vue.querySelector("[data-filtre-etat]");
    if (etat) etat.innerHTML = f ? `· ${esc(NOMS_FILTRE[f])} : ${n} <button type="button" class="lien-bouton" data-filtre-tout>Tout afficher</button>` : "";
    etat?.querySelector("[data-filtre-tout]")?.addEventListener("click", () => vue.querySelector(`[data-filtre-cesu="${f}"]`)?.click());
    if (f) vue.querySelector("#cesu-liste")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  vue.querySelectorAll("tr[data-fiche-id]").forEach(tr => {
    const ouvrir = e => { if (e.target.closest("button:not([data-fiche-ouvrir]), a")) return; ficheSalarie(vue.querySelector("[data-fiche]"), tr.dataset.ficheId); };
    tr.onclick = ouvrir; tr.onkeydown = e => { if (e.key === "Enter") ouvrir(e); };
  });
  vue.querySelectorAll("[data-voir]").forEach(b => b.onclick = async () => { try { window.open(await lienDocument(b.dataset.voir), "_blank", "noopener"); } catch (e) { annoncer(`Document impossible à ouvrir : ${e.message}`, { erreur: true }); } });
  vue.querySelectorAll("[data-accepter-piece]").forEach(b => b.onclick = async () => {
    if (!await confirmer({ titre: "Accepter la pièce d'identité ?", texte: "Lisible, en cours de validité, et titulaire majeur(e).", bouton: "Accepter la pièce" })) return;
    try { await deciderDocument(b.dataset.accepterPiece, true, ""); annoncer("Pièce acceptée"); recharger(); } catch (e) { annoncer(`Action impossible : ${e.message}`, { erreur: true }); }
  });
  vue.querySelectorAll("[data-valider]").forEach(b => b.onclick = async () => {
    const { data } = await supabase.rpc("cesu_valider_profil", { p_id: b.dataset.valider, p_valide: true, p_motif: "" });
    if (data === "identite") return annoncer("La pièce d'identité doit d'abord être acceptée (bouton « Accepter la pièce »).", { erreur: true });
    annoncer("Profil validé"); recharger();
  });
  vue.querySelectorAll("[data-refuser]").forEach(b => b.onclick = async () => {
    const motif = await demanderMotif({ titre: "Refuser le profil", texte: "Le motif est communiqué au salarié.", motifs: ["Pièce d'identité illisible", "Pièce d'identité périmée", "Informations incomplètes"], bouton: "Refuser le profil", aide: "Motif (obligatoire)" });
    if (!motif) return;
    await supabase.rpc("cesu_valider_profil", { p_id: b.dataset.refuser, p_valide: false, p_motif: motif });
    annoncer("Profil refusé, motif envoyé"); recharger();
  });
  rebrancher();
}

/* Fiche d'un salarié inscrit (03/12/2026) : coordonnées, ce qui manque au dossier, relance prête à envoyer.
 * Fonction serveur : public.cesu_fiche_salarie (outils/base-alertes-equipe.sql). La relance part par la messagerie Cleaneroo
 * (conversation « Cleaneroo · Support » de la personne, notifiée) ; SMS, appel et e-mail restent possibles. */
export function messageRelanceCesu(f) {
  const POUR_LUI = { "Pièce d'identité": "votre pièce d'identité", "Tâches qu'elle ou il sait faire": "les tâches que vous savez faire",
    "Créneaux de disponibilité": "vos disponibilités (jours et moments)", "Présentation": "une courte présentation de vous",
    "Confirmation de l'adresse e-mail": "la confirmation de votre adresse e-mail (lien reçu par e-mail)" };
  const manques = (f.manques || []).map(m => POUR_LUI[m] || m);
  return `Bonjour ${f.prenom || ""},\n\nMerci pour votre inscription à l'emploi CESU sur Cleaneroo.`
    + (manques.length ? ` Pour que des particuliers puissent vous proposer un emploi, il reste à compléter dans votre espace :\n${manques.map(m => `- ${m}`).join("\n")}\n\nConnectez-vous sur cleaneroo.fr, rubrique Emploi CESU : cela prend quelques minutes.`
      : " Votre profil est complet : nous le vérifions et revenons vers vous rapidement.")
    + `\n\nL'équipe Cleaneroo`;
}
export async function ficheSalarie(boite, id) {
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
      ${tel ? `<a href="tel:${esc(tel)}">${esc(f.telephone)}</a>` : "Téléphone non renseigné"} · <a href="mailto:${esc(f.email)}">${esc(f.email)}</a>${f.email_confirme ? "" : " (e-mail non confirmé)"}
      <br><span class="petit">Nous a connus par : <span data-connu-par>–</span></span></p>
    <p style="margin:8px 0 6px"><b>Dossier</b><br>
      ${(f.manques || []).length ? `Il manque : ${f.manques.map(esc).join(", ")}.` : "Rien ne manque : profil à vérifier."}
      <br><span class="petit">Expérience : ${f.experience_ans} an(s)${(f.taches || []).length ? ` · tâches : ${f.taches.map(esc).join(", ")}` : ""}${creneaux ? ` · disponibilités : ${esc(creneaux)}` : ""}${f.salaire_souhaite_c ? ` · salaire souhaité : ${euros(f.salaire_souhaite_c)} net/h` : ""}</span>
      ${f.presentation ? `<br><span class="petit">« ${esc(f.presentation)} »</span>` : ""}</p>
    <div data-messagerie-cesu></div>
    <p class="petit" style="margin:10px 0 0">Autres moyens : ${tel ? `<a href="#" data-autre-envoi="sms">SMS</a> · <a href="tel:${esc(tel)}">appeler</a> · ` : ""}<a href="#" data-autre-envoi="mail">e-mail</a> (avec le même message).</p></div>`;
  boite.querySelector("[data-fermer-fiche]").onclick = () => { boite.innerHTML = ""; };
  // « Comment avez-vous connu Cleaneroo ? » (22/12/2026, outils/base-connu-par.sql)
  supabase.from("profils").select("connu_par, connu_par_precision").eq("id", id).maybeSingle().then(({ data: c }) => {
    const x = boite.querySelector("[data-connu-par]"); if (!x || !c?.connu_par) return;
    x.textContent = `${libelleConnuPar(c.connu_par)}${c.connu_par_precision ? ` : ${c.connu_par_precision}` : ""}`;
  }, () => {});
  // Messagerie Cleaneroo (03/12/2026, Vincent) : la conversation « Cleaneroo · Support » du compte, message de relance pré-rempli.
  const { blocMessagerieCleaneur } = await import("./gestion.js");
  const zoneMsg = boite.querySelector("[data-messagerie-cesu]");
  await blocMessagerieCleaneur(zoneMsg, { id: f.id, prenom: f.prenom }, true, msg);
  const texteActuel = () => zoneMsg.querySelector("textarea")?.value || msg;
  boite.querySelectorAll("[data-autre-envoi]").forEach(a => a.onclick = e => {
    e.preventDefault();
    const texte = encodeURIComponent(texteActuel());
    location.href = a.dataset.autreEnvoi === "sms" ? `sms:${tel}?&body=${texte}`
      : `mailto:${encodeURIComponent(f.email)}?subject=${encodeURIComponent("Votre inscription Emploi CESU · Cleaneroo")}&body=${texte}`;
  });
  boite.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* TESE (11/12/2026) : même onglet que le CESU. Salariés d'accord pour un employeur professionnel, professionnels intéressés. */
export async function blocTeseGestion(vue) {
  const boite = vue.querySelector("[data-tese-gestion]"); if (!boite) return;
  const { data: t, error } = await supabase.rpc("tese_gestion");
  if (error || !t) { boite.innerHTML = `<h2 class="titre-section">TESE (employeurs professionnels)</h2><p class="petit">${esc(error && /tese_gestion/.test(error.message) ? "La base n'est pas encore à jour : appliquez outils/base-tese.sql." : "Indisponible.")}</p>`; return; }
  const sal = t.salaries || [], pros = t.pros || [];
  const ouvert = await supabase.rpc("tese_ouvert").then(r => r.data === true, () => false);
  boite.innerHTML = `<h2 class="titre-section">TESE (employeurs professionnels)</h2>
    <p class="muet">${ouvert ? "Parcours ouvert : les professionnels connectés publient leurs offres (#/emploi-cesu/employeur)." : "Parcours pas encore ouvert : on recueille les intérêts."} Frais payés par l'entreprise : ${euros(REGLES.TESE_FRAIS_MER_HT_C)} HT une fois par Cleaner recruté + ${euros(REGLES.TESE_FRAIS_SERVICE_HEURE_HT_C)} HT par heure confirmée. Gratuit pour le salarié. 18 ans minimum. Page publique : <a href="#/emploi-tese">#/emploi-tese</a>.</p>
    <div class="carte" style="margin:10px 0"><h3 style="margin:0 0 6px">Ouverture du TESE</h3>
      ${ouvert ? `<p><b>Ouvert.</b> Les salariés sans SIRET ont été prévenus.</p>` : `<p class="petit">À utiliser seulement quand le parcours employeur professionnel est prêt. Le bouton ouvre le TESE et prévient automatiquement, une seule fois, chaque salarié sans SIRET par un message dans sa messagerie Support (avec une notification) : ceux qui ont accepté le TESE apprennent que des professionnels peuvent les employer, les autres sont invités à l'activer.</p>
      <p class="petit"><b>Embauche fermée jusqu'à l'ouverture de Cleaneroo</b> (décision du 22/12/2026) : les pros ne peuvent ni publier d'offre, ni signer, ni payer. Les 8 salariés prévenus le 22/12 ont reçu une précision ; le bouton ne leur renvoie pas de message.</p><button type="button" class="bouton petit-bouton" data-tese-ouvrir>Ouvrir l'embauche TESE aux professionnels</button> <span class="petit" data-tese-retour></span>`}</div>
    <div class="cartes-chiffres" style="display:flex;gap:12px;flex-wrap:wrap;margin:10px 0">
      <div class="carte"><b style="font-size:26px">${sal.length}</b><br><span class="petit">salariés d'accord pour le TESE</span></div>
      <div class="carte"><b style="font-size:26px">${t.sans_reponse ?? 0}</b><br><span class="petit">salariés sans réponse</span></div>
      <div class="carte"><b style="font-size:26px">${pros.length}</b><br><span class="petit">professionnels intéressés</span></div></div>
    ${sal.length ? `<h3>Salariés d'accord</h3><table class="tableau-simple"><tr><th>Le</th><th>Nom</th><th>Secteur</th><th>Statut</th></tr>${sal.map(x => `<tr><td>${x.le ? date(x.le) : ""}</td><td><b>${esc(x.prenom || "")} ${esc(x.nom || "")}</b></td><td>${esc(x.code_postal || "")} ${esc(x.ville || "")}</td><td>${esc(STATUTS[x.statut] || x.statut)}</td></tr>`).join("")}</table>` : ""}
    ${pros.length ? `<h3>Professionnels intéressés</h3><table class="tableau-simple"><tr><th>Le</th><th>Établissement</th><th>Contact</th><th>Secteur</th><th>Type</th></tr>${pros.map(x => `<tr><td>${x.le ? date(x.le) : ""}</td><td><b>${esc(x.societe || "")}</b></td><td>${esc(x.prenom || "")} ${esc(x.nom || "")}</td><td>${esc(x.code_postal || "")} ${esc(x.ville || "")}</td><td>${esc({ hotel: "Hôtel", camping: "Camping" }[x.type] || "")}${x.unites ? ` · ${x.unites}` : ""}</td></tr>`).join("")}</table>` : `<p class="petit">Aucun professionnel intéressé pour l'instant.</p>`}`;
  boite.querySelector("[data-tese-ouvrir]")?.addEventListener("click", async e => {
    if (!(await confirmer({ titre: "Ouvrir le TESE et prévenir les salariés ?", texte: "Les notifications partent tout de suite à tous les salariés sans SIRET et ne peuvent pas être reprises.", bouton: "Ouvrir et prévenir" }))) return;
    e.target.disabled = true;
    const { data, error } = await supabase.rpc("tese_ouvrir");
    const retour = boite.querySelector("[data-tese-retour]");
    if (error) { e.target.disabled = false; retour.textContent = "Échec : " + error.message; return; }
    retour.textContent = data?.deja ? "Le TESE était déjà ouvert." : `TESE ouvert : ${data?.prevenus ?? 0} salarié(s) prévenu(s).`;
  });
}

