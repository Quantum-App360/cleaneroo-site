/* Pilote et agents (étapes 6 et 7 de la maquette, 10/12/2026), version gratuite : aucune IA payante, aucun envoi automatique.
 * Les « agents » sont des règles écrites à l'avance, appliquées aux vraies données du back-office (gestion-pilotage.js,
 * comptes, villes à recruter). Chacun propose des actions avec leur raison ; l'administrateur décide (« Ouvrir » mène à
 * la bonne rubrique, « Plus tard » masque la proposition 24 h sur cet appareil). Le copilote répond à des questions
 * toutes faites avec les mêmes données. Les réglages d'autonomie sont affichés et verrouillés sur « Propose » :
 * rien n'agit seul tant que Michael et Vincent ne l'ont pas décidé, domaine par domaine. */
import { supabase, secteursARecruter } from "./donnees.js";
import { chargerPilotage, chiffres, groupeDemande } from "./gestion-pilotage.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pl = (n, un, plusieurs = un + "s") => `${n} ${n > 1 ? plusieurs : un}`;
const jours = d => (d ? (Date.now() - new Date(d)) / 864e5 : Infinity);
const heures = d => (d ? (new Date(d) - Date.now()) / 36e5 : Infinity);
const CLE_PLUS_TARD = "bo-agents-plus-tard";

const AGENTS = {
  dispatch: ["Dispatch", "#E5603A", "Trouve un Cleaner pour chaque demande"],
  recrutement: ["Recrutement", "#F2C27B", "Fait avancer les dossiers et les villes"],
  fidelite: ["Fidélité", "#2BC4B4", "Garde les clients"],
  qualite: ["Qualité", "#B9A6F0", "Litiges et support"],
  compta: ["Compta", "#9FD9D2", "Validations et salariés CESU"],
};

/** Toutes les propositions, calculées sur les vraies données. Chaque proposition : agent, niveau, titre, raison, destination. */
function propositions(p, c, comptes, villes, an = null) {
  const P = [];
  const ajout = (agent, niveau, id, titre, raison, onglet, filtre = null, bouton = "Ouvrir") => P.push({ agent, niveau, id, titre, raison, onglet, filtre, bouton });
  const dem = (p.demandes || []);
  // Dispatch
  const passees = dem.filter(d => ["VERIFICATION", "PUBLIEE"].includes(d.statut) && d.creneau && new Date(d.creneau) < new Date());
  if (passees.length) ajout("dispatch", "urgent", "passees", `${pl(passees.length, "demande")} à date passée`, "La date est passée sans Cleaner : la demande doit être annulée (le client n'est pas facturé) ou le client recontacté.", "demandes", groupeDemande(passees[0].statut));
  const proches = dem.filter(d => d.statut === "PUBLIEE" && d.creneau && heures(d.creneau) >= 0 && heures(d.creneau) < 48);
  if (proches.length) ajout("dispatch", "urgent", "proches", `${pl(proches.length, "demande")} dans moins de 48 h sans Cleaner`, "Elles sont en ligne mais personne ne les a acceptées. Relancez les Cleaners du secteur ou prévenez le client.", "demandes", "PUBLIEE");
  const aVerif = dem.filter(d => d.statut === "VERIFICATION").sort((a, b) => new Date(a.cree_le) - new Date(b.cree_le));
  if (aVerif.length) { const j = Math.floor(jours(aVerif[0].cree_le));
    ajout("dispatch", j >= 1 ? "urgent" : "important", "verif", `${pl(aVerif.length, "demande")} à vérifier`, `La plus ancienne attend ${j >= 1 ? `depuis ${pl(j, "jour")}` : "depuis aujourd'hui"}. Tant qu'elle n'est pas vérifiée, aucun Cleaner ne la voit.`, "demandes", "VERIFICATION", "Vérifier"); }
  // Compta : validation client
  const aValider = dem.filter(d => d.statut === "A_VALIDER" && jours(d.cree_le) > 2);
  if (aValider.length) ajout("compta", "important", "a-valider", `${pl(aValider.length, "prestation")} à valider par le client`, "Le ménage est fini : sans validation du client, le Cleaner n'est pas encore payé. Une relance après 48 h est prévue par la règle.", "demandes", "A_VALIDER", "Relancer");
  if (c.cesuAValider) ajout("compta", "important", "cesu", `${pl(c.cesuAValider, "salarié")} CESU à vérifier`, "Une pièce ou un dossier envoyé attend votre décision. Une fois le dossier validé, le profil devient visible des particuliers.", "cesu", null, "Vérifier");
  // Recrutement
  if (c.aVerifierDossiers) ajout("recrutement", "urgent", "dossiers", `${pl(c.aVerifierDossiers, "dossier")} Cleaner à vérifier`, "Les pièces sont arrivées. Chaque dossier validé, c'est un Cleaner de plus pour servir les demandes.", "verifier", null, "Vérifier");
  if (c.sansSecteur) ajout("recrutement", "important", "secteur", `${pl(c.sansSecteur, "Cleaner validé", "Cleaners validés")} sans ville d'intervention`, `${c.sansSecteurNoms.slice(0, 3).join(", ")} : sans ville renseignée, aucune ville ne peut ouvrir grâce à ${c.sansSecteur > 1 ? "eux" : "lui"}.`, "dossiers", "VALIDE");
  if (villes.length) { const v = villes[0];
    ajout("recrutement", v.score >= 3 ? "important" : "", "ville", `Recruter à ${v.ville}`, `${pl(v.score, "client")} y ${v.score > 1 ? "attendent" : "attend"} un Cleaner : c'est la ville la plus demandée sans Cleaner validé. Un plan et une annonce sont prêts.`, "secteurs"); }
  // Qualité
  if (c.litiges) ajout("qualite", "urgent", "litiges", `${pl(c.litiges, "litige ouvert", "litiges ouverts")}`, "Une réponse de Cleaneroo est attendue sous 72 h. Un litige qui traîne fait perdre le client et le Cleaner.", "litiges", null, "Traiter");
  if (c.supportAValider) ajout("qualite", c.supportRetard ? "urgent" : "important", "support", `${pl(c.supportAValider, "demande")} de support à valider`, c.supportRetard ? `${pl(c.supportRetard, "réponse en retard", "réponses en retard")} : l'échéance promise est dépassée.` : "Réponse promise sous 48 h.", "support", null, "Répondre");
  // Fidélité (relance seulement proposée : le message reste à écrire et à envoyer par un humain)
  const clients = comptes.filter(x => (x.role === "client") && !x.salarie_cesu && !x.compte_test);
  const relancer = clients.filter(x => (x.nb_demandes || 0) > 0 && jours(x.derniere_connexion) > 60);
  if (relancer.length) ajout("fidelite", "important", "relancer", `${pl(relancer.length, "client")} à relancer`, "Ils ont déjà réservé mais ne sont pas revenus depuis plus de 60 jours. Un message personnel marche mieux qu'une réduction.", "comptes", "SEG_RELANCER");
  const nonConf = clients.filter(x => !x.email_confirme && jours(x.cree_le) > 2);
  if (nonConf.length) ajout("fidelite", "", "email", `${pl(nonConf.length, "client")} sans e-mail confirmé`, "Sans confirmation, ils ne reçoivent pas les messages de leurs réservations.", "comptes", "SEG_NONCONF");
  // Ce qui cloche (10/12/2026, point 5) : admin_anomalies() (base-conformite-lancement.sql). Signaler seulement, jamais sanctionner.
  if (an) {
    if (an.sans_cleaneur) ajout("dispatch", "urgent", "an-sans", `${pl(an.sans_cleaneur, "mission")} en ligne depuis plus de 24 h sans Cleaner`, "Personne ne l'a acceptée : vérifiez la ville et prévenez le client si besoin.", "demandes", "PUBLIEE");
    if (an.frais_en_attente) ajout("dispatch", "important", "an-frais", `${pl(an.frais_en_attente, "demande")} de frais de trajet sans réponse du client`, "Le client n'a pas répondu depuis plus de 12 h : la mission reste ouverte aux autres Cleaners, un rappel au client peut aider.", "demandes", "PUBLIEE");
    if (an.cesu_a_confirmer || an.cesu_desaccords) ajout("compta", "important", "an-cesu", `${pl((an.cesu_a_confirmer || 0) + (an.cesu_desaccords || 0), "passage CESU", "passages CESU")} à régler`, `${an.cesu_a_confirmer ? `${pl(an.cesu_a_confirmer, "passage")} non confirmé par l'employeur depuis plus de 3 jours. ` : ""}${an.cesu_desaccords ? `${pl(an.cesu_desaccords, "désaccord")} sur les heures.` : ""} Sans heures confirmées, pas de bulletin de salaire.`, "cesu");
    if (an.cesu_mois_retard) ajout("compta", "urgent", "an-cesu-mois", `${pl(an.cesu_mois_retard, "mois CESU")} en retard de déclaration`, "Le salarié attend son bulletin : prévenez le particulier employeur.", "cesu");
    if ((an.telephones_doubles || []).length) ajout("qualite", "important", "an-doubles", `${pl(an.telephones_doubles.length, "numéro de téléphone utilisé", "numéros de téléphone utilisés")} par plusieurs comptes`, `Numéros finissant par ${an.telephones_doubles.slice(0, 3).map(x => x.telephone).join(", ")} : vérifiez s'il s'agit de doublons.`, "comptes");
    if (an.annulations_repetees) ajout("qualite", "", "an-annul", `${pl(an.annulations_repetees, "client")} avec 3 annulations ou plus en 30 jours`, "À regarder avant la prochaine réservation : une explication vaut mieux qu'une sanction.", "comptes");
    if (an.rc_pro_expirees) ajout("recrutement", "urgent", "an-rc", `${pl(an.rc_pro_expirees, "assurance professionnelle expirée", "assurances professionnelles expirées")}`, "Un Cleaner validé doit avoir une assurance responsabilité civile professionnelle à jour : demandez la nouvelle attestation.", "dossiers", "VALIDE");
    if (an.seuil_proches) ajout("compta", "important", "an-seuil", `${pl(an.seuil_proches, "Cleaner")} proche${an.seuil_proches > 1 ? "s" : ""} du seuil social`, "À 70 % ou plus de 13 % du plafond de la sécurité sociale : préparez l'assurance accidents du travail et la contribution formation (contrat, article « Responsabilité sociale »).", "conformite");
  }
  const ordre = { urgent: 0, important: 1, "": 2 };
  return P.sort((a, b) => ordre[a.niveau] - ordre[b.niveau]);
}

/** Villes regroupées et classées (comme « Villes où recruter »). */
function villesClassees(lignes) {
  return Object.values(lignes.reduce((m, l) => { const v = l.ville || "—"; const x = m[v] || (m[v] = { ville: v, score: 0 });
    x.score += (l.en_attente || 0) + (l.pre_reservations || 0); return m; }, {})).sort((a, b) => b.score - a.score);
}

/** Questions du copilote : réponse calculée, et rubrique à ouvrir. */
function questions(p, c, comptes, villes, P) {
  const dem = p.demandes || [];
  const semaine = dem.filter(d => jours(d.cree_le) <= 7);
  const clients = comptes.filter(x => x.role === "client" && !x.salarie_cesu && !x.compte_test);
  const urgentes = P.filter(x => x.niveau === "urgent");
  return [
    ["Que dois-je faire en premier ?", P.length ? `${P.slice(0, 3).map((x, i) => `${i + 1}. ${x.titre}`).join(" ")}` : "Rien d'urgent : toutes les propositions des agents sont traitées.", P[0]?.onglet, P[0]?.filtre],
    ["Où manque-t-il des Cleaners ?", villes.length ? `${villes.slice(0, 3).map(v => `${v.ville} (${pl(v.score, "client")})`).join(", ")}.` : "Aucune ville n'attend de Cleaner.", "secteurs"],
    ["Combien de demandes cette semaine ?", `${pl(semaine.length, "demande reçue", "demandes reçues")} en 7 jours, dont ${semaine.filter(d => groupeDemande(d.statut) === "VERIFICATION").length} encore à vérifier.`, "demandes"],
    ["Quels dossiers attendent ?", `${c.aVerifierDossiers ?? 0} à vérifier, ${c.aCompleter ?? 0} à compléter, ${c.aCorriger ?? 0} à corriger. ${pl(c.valides ?? 0, "Cleaner validé", "Cleaners validés")}.`, "dossiers"],
    ["Quels clients relancer ?", (() => { const r = clients.filter(x => (x.nb_demandes || 0) > 0 && jours(x.derniere_connexion) > 60); return r.length ? `${r.slice(0, 5).map(x => `${x.prenom || ""} ${x.nom || ""}`.trim() || x.email).join(", ")}${r.length > 5 ? ` et ${r.length - 5} autres` : ""}.` : "Aucun client à relancer pour l'instant."; })(), "comptes", "SEG_RELANCER"],
    ["Résume la situation pour Vincent", `Point du ${new Date().toLocaleDateString("fr-FR")} : ${pl(semaine.length, "demande")} cette semaine, ${pl(c.valides ?? 0, "Cleaner validé", "Cleaners validés")}, ${pl(c.aVerifierDossiers ?? 0, "dossier", "dossiers")} à vérifier, ${pl(c.litiges ?? 0, "litige ouvert", "litiges ouverts")}. ${villes[0] ? `Ville la plus demandée sans Cleaner : ${villes[0].ville}.` : ""} ${urgentes.length ? `${pl(urgentes.length, "point urgent", "points urgents")} : ${urgentes.map(x => x.titre).join(", ")}.` : "Rien d'urgent."}`, null, null, true],
  ];
}

let questionChoisie = 0;

export async function ecranAgents(vue, titre, aller, rebrancher = () => {}, actif = () => true) {
  vue.innerHTML = `${titre}<p class="bo-pied">Les agents lisent les données…</p>`;
  const [p, comptesR, secteurs, an] = await Promise.all([chargerPilotage(), supabase.rpc("admin_liste_comptes").then(r => r.data || [], () => []), secteursARecruter().catch(() => []),
    supabase.rpc("admin_anomalies").then(r => r.data || null, () => null)]);
  if (!actif()) return;
  const c = chiffres(p), villes = villesClassees(secteurs);
  let plusTard = {}; try { plusTard = JSON.parse(localStorage.getItem(CLE_PLUS_TARD) || "{}"); } catch {}
  const tout = propositions(p, c, comptesR, villes, an);
  const P = tout.filter(x => !(plusTard[x.id] && Date.now() - plusTard[x.id] < 864e5));
  const Q = questions(p, c, comptesR, villes, tout);
  const q = Q[Math.min(questionChoisie, Q.length - 1)];
  const parAgent = k => tout.filter(x => x.agent === k).length;
  const carte = x => { const [nom, col] = AGENTS[x.agent];
    return `<article class="bo-prop ${x.niveau}" style="--c:${col}">
      <div class="bo-prop-haut"><span class="bo-prop-agent">Agent ${nom}</span>${x.niveau === "urgent" ? `<span class="bo-prop-urgent">Urgent</span>` : x.niveau === "important" ? `<span class="bo-prop-important">Important</span>` : ""}</div>
      <h3>${esc(x.titre)}</h3>
      <p><b>Pourquoi :</b> ${esc(x.raison)}</p>
      <div class="bo-prop-boutons"><button type="button" class="bo-bouton-plein" data-ouvrir="${x.id}">${esc(x.bouton)} ›</button><button type="button" class="bo-bouton-verre" data-plus-tard="${x.id}">Plus tard</button></div></article>`; };
  vue.innerHTML = `${titre}
    <section class="bo-agent" style="--agent:#2BC4B4" aria-label="Résumé des agents">
      <div class="bo-agent-anneau" role="img" aria-label="${P.length} propositions"><i style="background:conic-gradient(var(--agent) 0 ${tout.length ? Math.round((tout.length - P.length) / tout.length * 360) : 360}deg, rgba(255,255,255,.08) 0 360deg)"></i><span><b>${P.length}</b><small>proposition${P.length > 1 ? "s" : ""} à décider</small></span></div>
      <div class="bo-agent-texte"><div class="bo-agent-nom"><i aria-hidden="true"></i>Pilote · en direct</div>
        <p>${P.length ? `${pl(P.filter(x => x.niveau === "urgent").length, "point urgent", "points urgents")}, ${pl(P.length, "proposition")} en tout.` : "Tout est traité. Les agents surveillent."}</p></div>
      <div class="bo-agent-kpis">${Object.entries(AGENTS).slice(0, 3).map(([k, [nom]]) => `<div class="bo-agent-kpi"><b>${parAgent(k)}</b><span>agent ${nom}</span></div>`).join("")}</div>
    </section>
    <div class="bo-agents-equipe">${Object.entries(AGENTS).map(([k, [nom, col, role]]) => `<div class="bo-agent-carte" style="--c:${col}"><span class="bo-agent-pastille" aria-hidden="true">${nom[0]}</span><b>${nom}</b><span>${role}</span><em>${pl(parAgent(k), "proposition")}</em></div>`).join("")}</div>
    <h2 class="titre-section">Propositions à décider</h2>
    <p class="muet">Rien ne part sans vous : « Ouvrir » vous mène au bon endroit pour agir, « Plus tard » masque la proposition 24 heures sur cet appareil.</p>
    <div class="bo-props">${P.map(carte).join("") || `<p class="muet">Aucune proposition en attente.${tout.length > P.length ? ` ${pl(tout.length - P.length, "proposition masquée", "propositions masquées")} pour plus tard.` : ""}</p>`}</div>
    ${tout.length > P.length ? `<button type="button" class="bo-plus" id="tout-revoir">Revoir les ${pl(tout.length - P.length, "proposition masquée", "propositions masquées")}</button>` : ""}
    <h2 class="titre-section">Copilote</h2>
    <p class="muet">Des questions toutes faites, répondues avec vos vraies données (sans IA payante).</p>
    <div class="bo-copilote">
      <div class="bo-copilote-questions">${Q.map((x, i) => `<button type="button" data-question="${i}" class="${i === questionChoisie ? "choisi" : ""}" aria-pressed="${i === questionChoisie}">${esc(x[0])}</button>`).join("")}</div>
      <div class="bo-copilote-reponse" role="status"><div class="bo-copilote-q">${esc(q[0])}</div><p>${esc(q[1])}</p>
        <div class="bo-prop-boutons">${q[4] ? `<button type="button" class="bo-bouton-plein" id="copier-resume">Copier le résumé</button><span class="petit" id="copie-resume"></span>` : q[2] ? `<button type="button" class="bo-bouton-plein" id="ouvrir-reponse">Voir le détail ›</button>` : ""}</div></div>
    </div>
    <h2 class="titre-section">Ce que le pilote a le droit de faire</h2>
    <p class="muet">Pour l'instant, chaque agent propose et vous décidez. Passer un domaine en « Agit seul » se décidera entre Michael et Vincent, domaine par domaine. L'argent, les sanctions et la validation des Cleaners resteront toujours une décision humaine.</p>
    <div class="bo-autonomie">${[["Trouver un Cleaner", false], ["Relancer les clients", false], ["Recruter", false], ["Valider les Cleaners", true], ["Sanctions", true], ["Argent et gestes commerciaux", true]].map(([nom, toujours]) => `<div class="bo-autonomie-ligne"><b>${nom}</b>
      <div class="bo-autonomie-choix" aria-label="${nom}"><span>Rien</span><span class="choisi">Propose</span><span class="${toujours ? "interdit" : "plus-tard"}">Agit seul</span></div>
      <small>${toujours ? "Toujours une décision humaine" : "Verrouillé en attendant votre accord"}</small></div>`).join("")}</div>`;
  rebrancher();
  const recharger = () => ecranAgents(vue, titre, aller, rebrancher, actif);
  vue.querySelectorAll("[data-ouvrir]").forEach(b => b.onclick = () => { const x = tout.find(y => y.id === b.dataset.ouvrir); if (x) aller(x.onglet, x.filtre); });
  vue.querySelectorAll("[data-plus-tard]").forEach(b => b.onclick = () => { plusTard[b.dataset.plusTard] = Date.now(); try { localStorage.setItem(CLE_PLUS_TARD, JSON.stringify(plusTard)); } catch {} recharger(); });
  vue.querySelector("#tout-revoir")?.addEventListener("click", () => { try { localStorage.removeItem(CLE_PLUS_TARD); } catch {} recharger(); });
  vue.querySelectorAll("[data-question]").forEach(b => b.onclick = () => { questionChoisie = Number(b.dataset.question); recharger(); });
  vue.querySelector("#ouvrir-reponse")?.addEventListener("click", () => aller(q[2], q[3] || null));
  vue.querySelector("#copier-resume")?.addEventListener("click", async () => { const ok = vue.querySelector("#copie-resume");
    try { await navigator.clipboard.writeText(q[1]); ok.textContent = " Résumé copié."; } catch { ok.textContent = " Copie impossible : sélectionnez le texte."; } });
}
