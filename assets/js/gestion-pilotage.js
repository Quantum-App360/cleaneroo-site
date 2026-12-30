// Back-office : une seule source pour les chiffres et les « actions prioritaires » (2 décembre 2026, demande de Vincent :
// « les compteurs, les filtres et les listes doivent utiliser les mêmes données et les mêmes règles »).
//   · Comptes (clients, Cleaners, dossiers, secteurs, courbe 30 jours) : tableau_prelancement(), qui exclut les administrateurs.
//   · Demandes : table demandes, statuts regroupés comme dans la page « Demandes » (GROUPES_DEMANDES).
//   · Dossiers Cleaners : dossiers_cleaneurs() (comptes Cleaner, administrateurs exclus) + pièces déposées.
//   · Formulaires du site (avant compte) : table inscriptions ; demandes de rappel = type « rappel ».
import { supabase, dossiersCleaneurs, DOCUMENTS_CLEANEUR, nomPieceCleaneur } from "./donnees.js";

/** Statuts des demandes regroupés en filtres : chaque statut est dans exactement un groupe, « Toutes » = la somme. */
export const GROUPES_DEMANDES = [
  ["VERIFICATION", "À vérifier", ["VERIFICATION"]], ["PUBLIEE", "En ligne", ["PUBLIEE"]], ["CONFIRMEE", "Confirmées", ["CONFIRMEE"]],
  ["EN_COURS", "En cours", ["EN_ROUTE", "SUR_PLACE", "EN_COURS"]], ["A_VALIDER", "À valider", ["A_VALIDER"]],
  ["TERMINEE", "Terminées", ["TERMINEE"]], ["ANNULEE", "Annulées", ["ANNULEE"]]];
export const groupeDemande = statut => (GROUPES_DEMANDES.find(g => g[2].includes(statut)) || GROUPES_DEMANDES[0])[0];

/** Pièces obligatoires d'un dossier Cleaner (liste de l'espace Cleaner). */
export const PIECES_OBLIGATOIRES = DOCUMENTS_CLEANEUR.filter(d => d.obligatoire).map(d => [d.type, d.nom]);

/** Ce qui manque à un dossier : pièces obligatoires non déposées (ou refusées) et informations du profil. */
/** Pièce refusée puis redéposée : l'ancienne version (« À refaire ») est remplacée par la plus récente du même type.
 * Elle reste en base pour l'historique, mais ne compte plus et ne s'affiche plus comme une pièce du dossier (10/12/2026). */
export function estRemplacee(x, docs) {
  return x.statut === "REFUSE" && docs.some(y => y.id !== x.id && y.type === x.type && (y.cleaneur_id ?? x.cleaneur_id) === x.cleaneur_id && new Date(y.cree_le) > new Date(x.cree_le));
}
export function piecesActuelles(docs) { return docs.filter(x => !estRemplacee(x, docs)); }

export function manquesDossier(d, docs) {
  const siens = piecesActuelles(docs.filter(x => x.cleaneur_id === d.id));
  const nom = ([t, n]) => nomPieceCleaneur(t, d.code_postal) || n;   // nom selon le territoire du Cleaner (26/12/2026)
  const pieces = PIECES_OBLIGATOIRES.filter(([t]) => !siens.some(x => x.type === t && x.statut !== "REFUSE")).map(nom);
  const refusees = PIECES_OBLIGATOIRES.filter(([t]) => siens.some(x => x.type === t && x.statut === "REFUSE") && !siens.some(x => x.type === t && x.statut !== "REFUSE")).map(nom);
  const aVerifier = siens.filter(x => x.statut === "A_VERIFIER").length;
  const infos = [!d.telephone && "téléphone", !(d.ville || d.code_postal) && "ville", (d.siret || "").length !== 14 && "SIRET", !(d.prestations || []).length && "prestations"].filter(Boolean);
  return { pieces, refusees, aVerifier, infos, deposees: siens.length };
}

/** Prochaine action d'un dossier, dite simplement. */
export function actionDossier(d, m) {
  if (d.dossier === "A_VERIFIER") return ["verifier", m.aVerifier ? `Vérifier ${m.aVerifier} pièce${m.aVerifier > 1 ? "s" : ""}` : "Vérifier le dossier"];
  // 30/12/2026 : pièces refusées puis redéposées (Cleaner qui n'a pas encore renvoyé son dossier) : elles attendent l'équipe.
  if (d.dossier === "REFUSE" && m.aVerifier && !(m.refusees || []).length) return ["verifier", `Pièces corrigées : vérifier ${m.aVerifier} pièce${m.aVerifier > 1 ? "s" : ""}`];
  if (d.dossier === "REFUSE") return ["relancer", "Attendre la correction ou relancer"];
  if (d.dossier === "VALIDE") return ["", m.infos.length ? `Profil à compléter : ${m.infos.join(", ")}` : "Rien à faire"];
  const reste = m.pieces.length + m.infos.length;
  return ["relancer", reste ? `Relancer : ${reste} élément${reste > 1 ? "s" : ""} manquant${reste > 1 ? "s" : ""}` : "Relancer pour l'envoi du dossier"];
}

/** Toutes les données du pilotage, en une fois. Chaque morceau qui échoue vaut null (affiché « – »), jamais un faux zéro. */
export async function chargerPilotage() {
  const ok = p => p.then(r => (r && "error" in r ? (r.error ? null : r.data) : r), () => null);
  const [tableau, demandes, dossiers, docs, inscriptions, litiges, ouvertes, manques, aFaire, objectifs, cesu, admins] = await Promise.all([
    ok(supabase.rpc("tableau_prelancement")),
    ok(supabase.from("demandes").select("id, statut, creneau, client_id, cleaneur_id, cree_le").order("cree_le", { ascending: false }).limit(2000)),
    dossiersCleaneurs().catch(() => null),
    ok(supabase.from("documents_cleaneur").select("cleaneur_id, type, statut")),
    ok(supabase.from("inscriptions").select("id, type, valide_le, cree_le, rappele_le").limit(2000)),
    supabase.from("litiges").select("id", { count: "exact", head: true }).eq("statut", "OUVERT").then(r => r.error ? null : r.count, () => null),
    ok(supabase.rpc("reservations_ouvertes")),
    ok(supabase.rpc("manques_ouverture")),
    ok(supabase.rpc("a_faire_admin")),   // 09/12/2026 : CESU à valider, support, Cleaneroo AI, Cleaners sans secteur (base-admin-chiffres-justes.sql)
    ok(supabase.rpc("objectifs_lancement")),   // 22/12/2026 : carte « Objectifs de lancement » (outils/base-objectifs-lancement.sql)
    ok(supabase.rpc("cesu_gestion")),
    ok(supabase.from("profils").select("id").eq("role", "admin")),   // 22/12/2026 : essais de l'équipe retirés des chiffres   // 22/12/2026 : salariés CESU dont une pièce attend l'équipe (a_faire_admin ne voit que EN_VERIFICATION)
  ]);
  // Comptes de test (09/12/2026) : retirés de tout ce que le site compte lui-même (dossiers, pièces, demandes).
  const test = new Set([...(aFaire?.comptes_test || []), ...(tableau?.comptes_test || []), ...(admins || []).map(x => x.id)]);
  const horsTest = l => Array.isArray(l) && test.size ? l.filter(x => !test.has(x.id) && !test.has(x.cleaneur_id) && !test.has(x.client_id)) : l;
  return { tableau, demandes: horsTest(demandes), dossiers: horsTest(dossiers), docs: horsTest(docs) || [], inscriptions, litiges, ouvertes: ouvertes === true,
    manques: Array.isArray(manques) ? manques : null, aFaire, comptesTest: test, objectifs: Array.isArray(objectifs) ? objectifs : null,
    cesuProfils: Array.isArray(cesu?.profils) ? cesu.profils.filter(x => !test.has(x.id)) : null };
}

/* Objectifs de lancement (22/12/2026, Vincent) : cibles, échéances, zones et libellés sont rangés EN BASE (table objectifs_lancement,
 * outils/base-objectifs-lancement.sql), jamais dans ce fichier public. La base compte (objectifs_lancement()) ; le site n'affiche
 * que des nombres. compterObjectif reprend la même règle, pour les tests et la démo. */
/** Nombre de comptes qui remplissent un objectif automatique. comptes : { role, statuts, compte_test, salarie_cesu, code_postal, dossier, banni_le, pro_type }. */
export function compterObjectif(o, comptes) {
  const zone = o.zone || [], cp2 = c => String(c.code_postal || "").trim().slice(0, 2);
  const reels = (comptes || []).filter(c => c.role !== "admin" && !c.compte_test);
  const cleaner = c => c.role === "cleaneur" || (c.statuts || []).includes("cleaneur");
  const client = c => !cleaner(c) && !c.salarie_cesu;
  const vise = { cleaners_valides: c => cleaner(c) && c.dossier === "VALIDE" && !c.banni_le, clients: client,
    pros_hebergement: c => client(c) && (c.pro_type === "conciergerie" || (c.statuts || []).includes("hotellerie")) }[o.mode];
  if (!vise) return null;
  const concernes = reels.filter(vise);
  return { valeur: concernes.filter(c => zone.includes(cp2(c))).length, sans_cp: concernes.filter(c => !String(c.code_postal || "").trim()).length };
}
/** Ce qu'affiche une ligne : progression, jours restants, alerte seulement si l'échéance est passée sans la cible atteinte. */
export function etatObjectif(o, maintenant = new Date()) {
  const valeur = o.valeur ?? null, atteint = valeur !== null && valeur >= o.cible;
  const fin = new Date(`${o.echeance}T23:59:59`), depasse = maintenant > fin;   // l'échéance compte jusqu'au soir du jour dit
  const jours = depasse ? -Math.ceil((maintenant - fin) / 864e5) : Math.floor((fin - maintenant) / 864e5);
  return { valeur, atteint, pct: valeur === null ? 0 : Math.min(100, Math.round(valeur / o.cible * 100)), jours, depasse, alerte: depasse && !atteint };
}

/** Chiffres clés (mêmes règles partout). */
export function chiffres(p) {
  const t = p.tableau || {}, tot = t.totaux || {};
  // Salariés CESU (09/12/2026) : comptés à part, jamais comme des clients.
  const clients = p.tableau ? Object.entries(tot).filter(([k]) => k !== "cleaneur" && k !== "salarie_cesu").reduce((s, [, n]) => s + n, 0) : null;
  const af = p.aFaire || {}, nb = x => (x ? x.n || 0 : null);
  const dem = p.demandes, nbDem = g => dem ? dem.filter(d => groupeDemande(d.statut) === g).length : null;
  const dos = p.dossiers, nbDos = e => dos ? dos.filter(d => (d.dossier || "BROUILLON") === e).length : null;
  const secteurs = t.secteurs || [];
  const jours = t.jours || [];
  const semaine = jours.slice(-7).reduce((s, j) => s + j.clients + j.cleaneurs, 0);
  return {
    clients, cleaners: dos ? dos.length : null, valides: nbDos("VALIDE"), aCompleter: nbDos("BROUILLON"), aVerifierDossiers: nbDos("A_VERIFIER"), aCorriger: nbDos("REFUSE"),
    demandesAVerifier: nbDem("VERIFICATION"), demandesAValider: nbDem("A_VALIDER"), demandesEnLigne: nbDem("PUBLIEE"), demandesEnCours: nbDem("EN_COURS"),
    litiges: p.litiges, nouveaux7j: p.tableau ? semaine : null,
    secteursPrets: secteurs.filter(s => s.valides > 0 && s.attente > 0).length,
    secteursARecruter: secteurs.filter(s => s.attente > 0 && !(s.valides > 0)),
    rappels: p.inscriptions ? p.inscriptions.filter(i => i.type === "rappel" && !i.rappele_le).length : null,   // 22/12/2026 : rappels faits exclus
    salariesCesu: p.tableau ? tot.salarie_cesu || 0 : null,
    // 22/12/2026 : même règle que l'écran Emploi sans SIRET (gestion-cesu.js, attendEquipe) : dossier envoyé OU pièce envoyée à vérifier.
    cesuAValider: p.cesuProfils ? p.cesuProfils.filter(x => x.statut === "EN_VERIFICATION" || x.identite?.statut === "A_VERIFIER" || x.autorisation?.statut === "A_VERIFIER").length : nb(af.cesu_a_valider),
    iaAReprendre: nb(af.ia_a_reprendre),
    supportAValider: nb(af.support_a_valider), supportEcheance: af.support_a_valider?.echeance || null, supportRetard: af.support_a_valider?.en_retard || 0,
    // 22/12/2026 : la phrase « chacun a reçu un message de bienvenue » n'est dite que si c'est vrai.
    sansBienvenue: dos ? dos.filter(d => (d.dossier || "BROUILLON") === "BROUILLON" && !d.bienvenue_le).length : 0,
    sansSecteur: nb(af.valides_sans_secteur), sansSecteurNoms: af.valides_sans_secteur?.noms || [],
  };
}

/** Actions prioritaires : chaque ligne ouvre la bonne rubrique avec le bon filtre. Vide = vraiment rien à faire. */
export function actionsPrioritaires(p, c = chiffres(p)) {
  const a = [];
  // bouton : le verbe affiché sur la ligne (07/12/2026, Vincent : « on ne sait pas quoi cliquer »).
  const BOUTONS = { demandes: "Vérifier", litiges: "Traiter", verifier: "Vérifier", dossiers: "Voir", prelancement: "Voir", inscriptions: "Rappeler", support: "Répondre", cesu: "Vérifier", ia: "Reprendre" };
  const ajout = (n, niveau, titre, detail, onglet, filtre, bouton = BOUTONS[onglet] || "Voir") => { if (n) a.push({ n, niveau, titre, detail, onglet, filtre, bouton }); };
  ajout(c.demandesAVerifier, "urgent", `${c.demandesAVerifier} demande${c.demandesAVerifier > 1 ? "s" : ""} à vérifier`, "À contrôler puis mettre en ligne", "demandes", "VERIFICATION");
  ajout(c.litiges, "urgent", `${c.litiges} litige${c.litiges > 1 ? "s" : ""} ouvert${c.litiges > 1 ? "s" : ""}`, "Réponse attendue de Cleaneroo", "litiges");
  // 09/12/2026 : demandes de support (réponse promise sous 48 h), avec l'échéance la plus proche.
  const echeance = c.supportEcheance ? new Date(c.supportEcheance).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  ajout(c.supportAValider, c.supportRetard ? "urgent" : "important", `${c.supportAValider} demande${c.supportAValider > 1 ? "s" : ""} de support à valider`,
    c.supportRetard ? `${c.supportRetard} en retard : l'échéance de réponse est dépassée` : `Réponse à donner avant le ${echeance}`, "support");
  ajout(c.aVerifierDossiers, "urgent", `${c.aVerifierDossiers} dossier${c.aVerifierDossiers > 1 ? "s" : ""} Cleaner à vérifier`, "Pièces envoyées : vérifier une à une, puis décider", "verifier");   // ouvre la vérification pas à pas (07/12/2026)
  ajout(c.cesuAValider, "important", `${c.cesuAValider} salarié${c.cesuAValider > 1 ? "s" : ""} CESU à vérifier`, "Pièce ou dossier envoyé : à accepter ou refuser", "cesu");
  ajout(c.iaAReprendre, "important", `${c.iaAReprendre} analyse${c.iaAReprendre > 1 ? "s" : ""} Cleaneroo AI à reprendre`, "Envoyées en validation humaine : répondre au client, puis marquer traité", "ia");
  ajout(c.sansSecteur, "important", `${c.sansSecteur} Cleaner${c.sansSecteur > 1 ? "s" : ""} validé${c.sansSecteur > 1 ? "s" : ""} sans secteur`,
    `${c.sansSecteurNoms.slice(0, 3).join(", ")} : ville d'intervention à renseigner, sinon aucune ville ne peut ouvrir grâce à ${c.sansSecteur > 1 ? "eux" : "lui"}`, "dossiers", "VALIDE");
  ajout(c.demandesAValider, "important", `${c.demandesAValider} prestation${c.demandesAValider > 1 ? "s" : ""} à valider par le client`, "Relancer le client si besoin", "demandes", "A_VALIDER", "Voir");
  ajout(c.aCorriger, "important", `${c.aCorriger} dossier${c.aCorriger > 1 ? "s" : ""} à corriger`, "Pièces refusées, le Cleaner doit les renvoyer", "dossiers", "REFUSE");
  // 09/12/2026 (message de bienvenue) : simple information jusqu'au mois qui précède le démarrage, plus une action « Relancer ».
  ajout(c.aCompleter, "info", `${c.aCompleter} dossier${c.aCompleter > 1 ? "s" : ""} Cleaner à compléter`, (c.sansBienvenue ? `${c.aCompleter - c.sansBienvenue} ont reçu le message de bienvenue avec ce qui leur manque ; ${c.sansBienvenue} pas encore (le message part après la confirmation de leur e-mail)` : "Chacun a reçu un message de bienvenue avec ce qui lui manque") + " : pas de relance avant le mois qui précède le démarrage", "dossiers", "BROUILLON", "Voir");
  if (c.secteursARecruter.length) ajout(c.secteursARecruter.length, "important",
    `${c.secteursARecruter.length} secteur${c.secteursARecruter.length > 1 ? "s" : ""} sans Cleaner validé`,
    `${c.secteursARecruter.slice(0, 3).map(s => s.ville).filter(Boolean).join(", ")} : des clients attendent`, "prelancement");
  ajout(c.rappels, "info", `${c.rappels} demande${c.rappels > 1 ? "s" : ""} de rappel`, "Formulaire « Être rappelé » du site", "inscriptions", "rappel");
  return a;
}

/** Points qui bloquent l'ouverture des réservations (fonction manques_ouverture). */
export const POINTS_OUVERTURE = { raison_sociale: "Raison sociale de la SAS", siret: "SIRET de la SAS", adresse: "Adresse du siège", stripe: "Stripe en mode réel" };
