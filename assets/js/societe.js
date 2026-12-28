// Espace « Ma société » (16 novembre 2026, validé par l'utilisateur) : une société de nettoyage avec des salariés.
// La société est un compte Cleaneur vérifié. Elle invite ses salariés par un lien ; Cleaneroo vérifie leur pièce d'identité ;
// elle prend les missions puis les attribue à un chef d'équipe (et des équipiers). Le salarié prend sa photo de vérification du jour, son trajet
// et son compte rendu comme un Cleaneur ; la société reçoit le paiement et les factures à son nom.
// Cinq rubriques : Tableau de bord · Planning · Missions · Équipe · Activité. Même espace dans l'appli (Societe.kt).
// Base : outils/base-societe-equipe.sql.
import { supabase, majProfil, deposerDocument, analyserDocument } from "./donnees.js";
import { rubrique } from "./catalogue.js";
import { REGLES, euros, dateLongue, heure, duree, sirenSiretValide, cleaneursRotation } from "./regles.js";
import { icone } from "./icones.js";
import { urlLogo } from "./vitrine.js";
import { tr, traduire, LOCALE } from "./langue.js";
import { esc, chargeur } from "./commun.js";
import { boutonGuidage } from "./guidage.js";
import { chargerFormations, textes } from "./formations.js";
import { MODULES_EXIGES_PAR_LA_LOI } from "./regles.js";
import { absenceDe, missionsAReattribuer, suggererIntervenants, DOCUMENTS_ENTREPRISE, etatDocument, lectureQualite, remplacements, prevision30, occupation, versCsv, centimesEnEuros, POINTS_CONTROLE, stockBas } from "./entreprise.js";
import { TYPES_PERIODE, aujourdhuiParis, bornesActivite, decalerActivite, joursDe, resumeActivite, evolutionPct, parMois, jourParis, heureParis } from "./activite-societe.js";

const appel = (nom, args) => supabase.rpc(nom, args).then(r => { if (r.error) throw new Error(r.error.message); return r.data; });
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const plusJours = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const ACTIVES = ["CONFIRMEE", "EN_ROUTE", "SUR_PLACE", "EN_COURS"];
const ETATS = { CONFIRMEE: "Confirmée", EN_ROUTE: "En route", SUR_PLACE: "Sur place", EN_COURS: "En cours", A_VALIDER: "À valider", TERMINEE: "Terminée" };
const STATUTS_SALARIE = { INVITE: ["Invité", "gris"], A_VERIFIER: ["Identité à vérifier", ""], ACTIF: ["Actif", "vert"], REFUSE: ["Identité refusée", "rouge"] };
/** Raison d'une suggestion d'intervenant (entreprise.js), traduite ; « 2 autres missions ce jour-là » : le nombre reste devant. */
const trRaison = r => /^\d+ /.test(r) ? r.replace(/^(\d+) (.*)$/, (_, n, t) => `${n} ${tr(t)}`) : tr(r);
const remplir = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");
const alerteDiscrete = (el, texte) => { const n = document.createElement("span"); n.className = "petit note-discrete"; n.textContent = ` ${texte}`; el.after(n); setTimeout(() => n.remove(), 5000); };
const LIEN = code => `https://cleaneroo.fr/#/rejoindre/${code}`;
/** Cleaneurs nécessaires pour une mission : 2 au-delà de 6 h, plus pour une rotation d'hôtel ou de camping. */
const besoin = m => Math.max(m.nombre_cleaneurs || 1, m.rubrique_id === "hospitality" ? cleaneursRotation(m.duree_min || 0) : 1);
let rubriqueSociete = (() => { try { return localStorage.getItem("cleaneroo-rubrique-societe") || "tableau"; } catch { return "tableau"; } })();
// 09/12/2026 (Vincent : « je veux à gauche un onglet Mes effectifs ») : le menu de gauche ouvre une rubrique précise de la société.
const memoriserRubrique = id => { rubriqueSociete = id; try { localStorage.setItem("cleaneroo-rubrique-societe", id); } catch { /* rien */ } };
addEventListener("cleaneroo:aller-rubrique-societe", e => {
  const id = e.detail?.id; if (!id) return;
  memoriserRubrique(id);
  document.querySelector(`#espace-societe [data-rubrique-societe="${id}"]`)?.click();
  // Depuis le menu de gauche : on arrive directement sur la société, pas en haut de la page de l'espace.
  setTimeout(() => document.querySelector("#espace-societe")?.scrollIntoView({ block: "start" }), 80);
});
/** Période affichée dans « Activité » : par défaut la semaine en cours (jour de référence null = aujourd'hui). */
const periodeActivite = { type: "semaine", jour: null };

/* ------------------------------------------------------------------ Activation (Cleaneur indépendant → société) */
export function blocActiverSociete(p) {
  if (p.role !== "cleaneur" || p.employeur_id || p.societe_equipe) return "";
  return `<details class="carte" id="activer-societe"><summary><b>${tr("Vous êtes une société de nettoyage avec des salariés ?")}</b></summary>
    <p class="petit">${tr("Activez l'espace « Ma société » : invitez vos salariés, attribuez-leur les missions, suivez leur planning. Les factures sont émises au nom de votre société.")}</p>
    <form id="form-activer-societe" novalidate>
      <label class="champ">Raison sociale<input name="societe" maxlength="120" value="${esc(p.societe || "")}" autocomplete="organization"></label>
      <label class="champ">SIRET de la société<input name="siret" inputmode="numeric" maxlength="17" value="${esc(p.siret_societe || p.siret || "")}"></label>
      <label class="case"><input type="checkbox" name="engagement"><span>${tr("En tant qu'employeur, je forme mes salariés (hygiène, sécurité, gestes et produits, équipements de protection) et je réponds de leur formation. Une prestation réglementée n'est confiée qu'à un salarié qui a l'attestation exigée par la loi.")}</span></label>
      <p class="erreur" id="erreur-activer-societe"></p>
      <button class="bouton plein" type="submit">${tr("Activer l'espace Ma société")}</button></form></details>`;
}
export function brancherActiverSociete(vue, recharger) {
  const f = vue.querySelector("#form-activer-societe");
  if (!f) return;
  f.onsubmit = async e => {
    e.preventDefault();
    const err = f.querySelector("#erreur-activer-societe"), siret = f.siret.value.replace(/\D/g, "");
    if (!f.societe.value.trim() || !sirenSiretValide(siret)) { err.textContent = tr("Indiquez la raison sociale et un SIRET (14 chiffres) ou un SIREN (9 chiffres) valable."); return; }
    if (!f.engagement.checked) { err.textContent = tr("Cochez l'engagement de formation de vos salariés pour continuer."); return; }
    try {
      await majProfil({ societe: f.societe.value.trim(), siret_societe: siret });
      const r = await appel("activer_societe_equipe", { p_oui: true });
      if (r !== "ok") throw new Error(r);
      try { localStorage.setItem("cleaneroo-sous-onglet-cleaneur", "societe"); } catch { /* rien */ }
      recharger();
    } catch { err.textContent = tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."); }
  };
}

/* ------------------------------------------------------------------ Espace « Ma société » */
export function blocSociete(p) {
  if (!p.societe_equipe) return "";
  return `<div id="espace-societe" class="espace-societe">${chargeur("Chargement de votre société…", { petit: true })}</div>`;
}

export async function brancherEspaceSociete(vue, p) {
  const boite = vue.querySelector("#espace-societe");
  if (!boite) return;
  let [salaries, missions, tableau, portefeuille, catalogue] = await Promise.all([appel("mes_salaries").catch(() => []), appel("missions_societe").catch(() => []),
    appel("tableau_cleaneur").catch(() => null), appel("mon_portefeuille").catch(() => null), chargerFormations().catch(() => [])]);
  // Espace Entreprise (24/12/2026) : absences, intervenant habituel de chaque client, pièces de l'entreprise (base-entreprise-nettoyage.sql).
  const [absences, habitues, pieces, roles, qualite] = await Promise.all([
    supabase.from("absences_salaries").select("id, membre_id, debut, fin, type").eq("societe_id", p.id).gte("fin", iso(new Date())).order("debut").then(r => r.data || [], () => []),
    appel("habitues_societe").catch(() => []),
    supabase.from("documents_cleaneur").select("type, statut, expire_le, cree_le").eq("cleaneur_id", p.id).order("cree_le", { ascending: false }).then(r => r.data || [], () => []),
    // Chefs d'équipe et qualité (base-entreprise-chefs-qualite.sql)
    appel("roles_equipe").catch(() => []), appel("qualite_societe", { p_jours: 90 }).catch(() => [])]);
  // Suite (24/12/2026, base-entreprise-plus.sql) : secteurs et heures, formations proposées, contrôles internes, stock.
  const [profilsEq, proposees, aControler, stock] = await Promise.all([appel("profils_equipe").catch(() => []), appel("formations_proposees_societe").catch(() => []),
    appel("missions_a_controler").catch(() => []), supabase.from("stock_societe").select("id, nom, quantite, seuil, unite, signale_le").eq("societe_id", p.id).order("nom").then(r => r.data || [], () => [])]);
  const profilDe = id => (profilsEq || []).find(x => x.membre_id === id) || {};
  const secteurs = Object.fromEntries((profilsEq || []).filter(x => x.secteur).map(x => [x.membre_id, x.secteur]));
  const roleDe = id => (roles || []).find(r => r.id === id) || { role: "intervenant", chef_groupe: null };
  const habituelDe = ref => (habitues || []).find(h => h.reference === ref)?.membre_id || null;
  const titreModule = id => { const m = catalogue.find(x => x.id === id); return m ? textes(m).titre : id; };
  const formationsDe = s => (s.formations || []).filter(id => id !== "socle");
  const recharger = () => brancherEspaceSociete(vue, p);
  if (!boite.isConnected) return;
  const actifs = salaries.filter(s => s.statut === "ACTIF");
  const auj = new Date(); auj.setHours(0, 0, 0, 0);
  const duJour = m => m.creneau && iso(new Date(m.creneau)) === iso(auj);
  const aAttribuer = missions.filter(m => m.statut === "CONFIRMEE" && !m.chef_id);
  const aVenir = missions.filter(m => ACTIVES.includes(m.statut));
  const debutMois = new Date(auj.getFullYear(), auj.getMonth(), 1);
  const caMois = missions.filter(m => ["TERMINEE", "A_VALIDER"].includes(m.statut) && m.creneau && new Date(m.creneau) >= debutMois).reduce((s, m) => s + (m.estimation_c || 0), 0);
  const quand = m => m.creneau ? `${dateLongue(new Date(m.creneau))} · ${heure(new Date(m.creneau).getHours())}` : tr("Date à fixer");
  const qui = m => m.chef_id ? `${esc(m.chef_prenom || "")}${(m.equipiers_prenoms || []).length ? ` + ${esc(m.equipiers_prenoms.join(", "))}` : ""}` : `<span class="a-attribuer">${tr("À attribuer")}</span>`;
  const ligneMission = (m, attribuer = true) => { const r = rubrique(m.rubrique_id) || {};
    return `<div class="carte ligne-compte mission-societe">${icone(r.icone || "termine", { tuile: true })}
      <div class="corps"><div class="haut"><h3>${esc(r.nom || "")}</h3><span class="tampon ${m.chef_id ? "vert" : ""}">${tr(ETATS[m.statut] || m.statut)}</span></div>
        <p class="muet">${quand(m)} · ${esc(m.ville)}${m.duree_min ? ` · ${duree(m.duree_min)}` : ""}</p>
        <p class="petit">${icone("cleaneurs")} ${qui(m)} · ${tr("Besoin")} : ${besoin(m)} ${tr(besoin(m) > 1 ? "Cleaneurs" : "Cleaneur")}</p></div>
      ${attribuer && m.statut === "CONFIRMEE" ? `<button type="button" class="bouton petit" data-attribuer="${esc(m.reference)}">${tr(m.chef_id ? "Modifier" : "Attribuer")}</button>` : ""}</div>`; };

  const RUBRIQUES = [["tableau", "Tableau de bord", "instantane"], ["planning", "Planning", "calendrier"], ["missions", "Missions", "termine"], ["equipe", "Équipe", "cleaneurs"], ["absences", "Absences", "horloge"], ["documents", "Documents", "document"], ["qualite", "Qualité", "avis"], ["stock", "Stock", "stock"], ["activite", "Activité", "paiement"], ["vitrine", "Ma vitrine", "commerce"]];
  const nomDe = id => id === p.id ? tr("Moi (gérant)") : (salaries.find(s => s.membre_id === id)?.prenom || "");
  const aReattribuer = missionsAReattribuer(missions, absences);
  const etatsPieces = DOCUMENTS_ENTREPRISE.map(([type, nom, jours]) => ({ type, nom, ...etatDocument(pieces.find(d => d.type === type), jours) }));
  const tableauDeBord = () => `
    <div class="tuiles-chiffres tuiles-societe">
      <div class="tuile-chiffre"><b>${missions.filter(m => duJour(m) && ACTIVES.includes(m.statut)).length}</b><span>${tr("Missions aujourd'hui")}</span></div>
      <div class="tuile-chiffre ${aAttribuer.length ? "alerte" : "succes"}"><b>${aAttribuer.length}</b><span>${tr("À attribuer")}</span></div>
      <div class="tuile-chiffre"><b>${actifs.length}</b><span>${tr(actifs.length > 1 ? "Salariés actifs" : "Salarié actif")}</span></div>
      <div class="tuile-chiffre"><b>${actifs.filter(s => ["A_VERIFIER", "VALIDE"].includes(s.selfie_du_jour)).length}/${actifs.length}</b><span>${tr("Photos de vérification du jour")}</span></div>
      <div class="tuile-chiffre"><b>${euros(caMois)}</b><span>${tr("Chiffre d'affaires du mois")}</span></div>
      <div class="tuile-chiffre"><b>${euros(prevision30(missions))}</b><span>${tr("Prévu sur 30 jours")}</span></div>
      <div class="tuile-chiffre"><b>${tableau?.note_moyenne ? `★ ${String(tableau.note_moyenne).replace(".", ",")}` : "—"}</b><span>${tr("Note de l'équipe")}</span></div>
    </div>
    ${alertes()}
    ${occupationBloc()}
    <h3 class="sous-titre-societe">${tr("Aujourd'hui")}</h3>
    ${missions.filter(m => duJour(m) && ACTIVES.includes(m.statut)).map(m => ligneMission(m)).join("") || `<p class="muet">${tr("Aucune mission aujourd'hui.")}</p>`}
    <h3 class="sous-titre-societe">${tr("Prochaines missions")}</h3>
    ${aVenir.filter(m => !duJour(m)).slice(0, 6).map(m => ligneMission(m)).join("") || `<p class="muet">${tr("Aucune mission à venir. Prenez des missions dans l'onglet « Missions » de votre espace.")}</p>`}`;
  const alertes = () => {
    const l = [];
    const demain = iso(plusJours(auj, 1));
    aAttribuer.filter(m => m.creneau && iso(new Date(m.creneau)) <= demain).forEach(m => l.push(`${tr("Mission sans intervenant")} : ${esc(rubrique(m.rubrique_id)?.nom || "")} · ${quand(m)}`));
    const aVerifier = salaries.filter(s => s.statut === "A_VERIFIER");
    aReattribuer.forEach(x => l.push(`${tr("À réattribuer")} : ${esc(rubrique(x.mission.rubrique_id)?.nom || "")} · ${quand(x.mission)} · ${esc(x.absents.map(nomDe).join(", "))} ${tr(x.absents.length > 1 ? "absents" : "absent")}`));
    etatsPieces.filter(d => d.etat !== "valable").forEach(d => l.push(`${tr(d.nom)} : ${tr(d.etat === "manquant" ? "à déposer" : d.etat === "expire" ? "expirée, à renouveler" : "à renouveler bientôt")}`));
    stockBas(stock).forEach(a => l.push(`${tr("Stock bas")} : ${esc(a.nom)} (${String(a.quantite).replace(".", ",")}${a.unite ? ` ${esc(a.unite)}` : ""})`));
    aControler.filter(m => m.controle?.resultat === "a_reprendre").slice(0, 3).forEach(m => l.push(`${tr("Contrôle : point à reprendre")} · ${esc(rubrique(m.rubrique_id)?.nom || "")} · ${esc(m.ville || "")}`));
    if (aVerifier.length) l.push(`${aVerifier.length} ${tr(aVerifier.length > 1 ? "salariés en attente de vérification d'identité" : "salarié en attente de vérification d'identité")}`);
    salaries.filter(s => s.statut === "A_VERIFIER" && !s.identite).forEach(s => l.push(`${esc(s.prenom)} : ${tr("pièce d'identité à envoyer depuis son accès")}`));
    return l.length ? `<div class="carte alerte-societe">${l.map(x => `<p>${icone("alerte")} ${x}</p>`).join("")}</div>` : "";
  };
  const planning = () => {
    const jours = [...Array(7)].map((_, i) => plusJours(auj, i));
    const lignes = [{ membre_id: p.id, prenom: tr("Moi (gérant)") }, ...actifs];
    const cellule = (membre, j) => missions.filter(m => ACTIVES.concat(["A_VALIDER", "TERMINEE"]).includes(m.statut) && m.creneau && iso(new Date(m.creneau)) === iso(j)
        && ((membre.membre_id === p.id && !m.chef_id) || m.chef_id === membre.membre_id || (m.equipiers || []).includes(membre.membre_id)))
      .map(m => `<span class="creneau-societe ${m.chef_id === membre.membre_id || (!m.chef_id && membre.membre_id === p.id) ? "chef" : ""}" title="${esc(rubrique(m.rubrique_id)?.nom || "")} · ${esc(m.ville)}">${heure(new Date(m.creneau).getHours())} ${icone(rubrique(m.rubrique_id)?.icone || "termine")}</span>`).join("");
    return `<p class="petit" style="margin-top:0">${tr("Chaque salarié, jour par jour, sur 7 jours. En couleur pleine : chef d'équipe ; en contour : équipier.")}</p>
      <div class="planning-societe"><table><thead><tr><th></th>${jours.map(j => `<th>${esc(j.toLocaleDateString(LOCALE, { weekday: "short", day: "numeric" }))}</th>`).join("")}</tr></thead>
      <tbody>${lignes.map(s => `<tr><th>${esc(s.prenom)}</th>${jours.map(j => { const a = absenceDe(s.membre_id, iso(j), absences);
        return `<td${a ? ' class="absent-societe"' : ""}>${a ? `<span class="tampon gris">${tr(a.type === "conge" ? "Congé" : "Absent")}</span>` : ""}${cellule(s, j)}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`;
  };
  const missionsOnglet = () => `
    <p class="petit" style="margin-top:0">${tr("Prenez une mission (onglet « Missions » de votre espace), puis attribuez-la ici : le chef d'équipe prend la photo de vérification, le trajet et le compte rendu ; les équipiers l'accompagnent.")}</p>
    <h3 class="sous-titre-societe">${tr("À attribuer")} (${aAttribuer.length})</h3>
    ${aAttribuer.map(m => ligneMission(m)).join("") || `<p class="muet">${tr("Toutes vos missions ont un intervenant.")}</p>`}
    <h3 class="sous-titre-societe">${tr("Attribuées")}</h3>
    ${aVenir.filter(m => m.chef_id).map(m => ligneMission(m)).join("") || `<p class="muet">${tr("Aucune mission attribuée.")}</p>`}
    <h3 class="sous-titre-societe">${tr("Terminées (45 derniers jours)")}</h3>
    ${missions.filter(m => ["A_VALIDER", "TERMINEE"].includes(m.statut)).slice(-10).reverse().map(m => ligneMission(m, false)).join("") || `<p class="muet">${tr("Aucune mission terminée.")}</p>`}`;
  const equipe = () => `
    <div class="carte"><b>${tr("Inviter un salarié")}</b>
      <p class="petit" style="margin:4px 0 8px">${tr("Il reçoit un lien pour créer son accès, puis envoie sa pièce d'identité : Cleaneroo la vérifie avant sa première mission.")}</p>
      <form id="form-inviter-salarie" novalidate><div class="grille-2"><label class="champ">Prénom<input name="prenom" maxlength="80" required></label>
        <label class="champ">Nom<input name="nom" maxlength="80"></label></div>
        <label class="champ">Téléphone ou e-mail (facultatif)<input name="contact" maxlength="120"></label>
        <p class="erreur" id="erreur-inviter"></p><button class="bouton plein" type="submit">${tr("Créer le lien d'invitation")}</button></form>
      <div id="lien-invitation"></div></div>
    <p class="petit">${tr("Vous êtes garant de la formation de vos salariés. Chacun peut suivre les formations Cleaneroo depuis son accès et y déposer ses attestations ; une prestation réglementée (Certibiocide) n'est attribuée qu'à un salarié qui l'a.")}</p>
    <div class="carte"><b>${tr("Moi (gérant)")}</b> <span class="petit muet">· ${tr("si vous intervenez aussi")}</span><div class="actions-bien">${controlesProfil({ id: "gerant", membre_id: p.id })}</div></div>
    <h3 class="sous-titre-societe">${tr("Mon équipe")} (${salaries.length})</h3>
    ${salaries.map(s => { const [lib, teinte] = STATUTS_SALARIE[s.statut] || [s.statut, ""];
      return `<div class="carte ligne-compte salarie">${`<span class="avatar-favori grand">${esc((s.prenom || "?").charAt(0).toUpperCase())}</span>`}
        <div class="corps"><div class="haut"><h3>${esc(s.prenom)} ${esc(s.nom)}</h3><span class="tampon ${teinte}">${tr(lib)}</span></div>
          <p class="petit">${s.statut === "INVITE" ? tr("N'a pas encore ouvert son lien.") : `${s.identite ? "✓" : "✗"} ${tr("Pièce d'identité")} · ${["A_VERIFIER", "VALIDE"].includes(s.selfie_du_jour) ? "✓" : "—"} ${tr("Photo de vérification du jour")}`}
            · ${s.missions_a_venir} ${tr(s.missions_a_venir > 1 ? "missions à venir" : "mission à venir")} · ${s.missions_terminees} ${tr(s.missions_terminees > 1 ? "terminées" : "terminée")}${s.note ? ` · ★ ${String(s.note).replace(".", ",")} (${s.nb_avis})` : ""}</p>
          ${s.statut !== "INVITE" ? `<p class="petit formations-salarie">${icone("formation")} ${(s.formations || []).includes("socle") ? `✓ ${tr("Socle Cleaneroo")}` : `<span class="muet">${tr("Socle Cleaneroo à suivre")}</span>`}
            ${formationsDe(s).map(id => `<span class="tampon ${MODULES_EXIGES_PAR_LA_LOI.includes(id) ? "" : "vert"}">${esc(titreModule(id))}</span>`).join(" ")}</p>` : ""}
          ${s.statut === "REFUSE" && s.motif ? `<p class="petit erreur">${esc(s.motif)}</p>` : ""}
          <div class="actions-bien">${s.statut === "INVITE" ? `<button type="button" class="lien-bouton" data-renvoyer="${esc(s.code)}" data-prenom="${esc(s.prenom)}">${tr("Renvoyer le lien")}</button>` : ""}
            ${s.statut === "ACTIF" ? controlesRole(s) + controlesProfil(s) : ""}
            <button type="button" class="lien-bouton" style="color:var(--erreur)" data-retirer-salarie="${esc(s.id)}">${tr("Retirer de l'équipe")}</button></div></div></div>`; }).join("")
      || `<p class="muet">${tr("Aucun salarié pour l'instant : invitez le premier ci-dessus.")}</p>`}`;
  const activite = () => `
    <div id="activite-periode" class="activite-periode">${chargeur("Calcul de votre activité…", { petit: true })}</div>
    <h3 class="sous-titre-societe">${tr("Depuis le début de l'année")}</h3>
    <div class="tuiles-chiffres">
      <div class="tuile-chiffre"><b>${euros(portefeuille?.prestations_c || 0)}</b><span>${tr("Prestations facturées cette année")}</span></div>
      <div class="tuile-chiffre"><b>${euros(portefeuille?.commissions_c || 0)}</b><span>${tr("Commissions Cleaneroo")}</span></div>
      <div class="tuile-chiffre"><b>${euros((portefeuille?.pourboires_c || 0) + (portefeuille?.primes_c || 0))}</b><span>${tr("Pourboires et primes")}</span></div>
      <div class="tuile-chiffre"><b>${tableau?.missions_terminees ?? 0}</b><span>${tr("Missions terminées")}</span></div>
    </div>
    <h3 class="sous-titre-societe">${tr("Par salarié")}</h3>
    <div class="carte"><table class="tableau-simple"><thead><tr><th>${tr("Salarié")}</th><th>${tr("Terminées")}</th><th>${tr("À venir")}</th><th>${tr("Note")}</th></tr></thead>
      <tbody>${actifs.map(s => `<tr><td>${esc(s.prenom)} ${esc(s.nom)}</td><td>${s.missions_terminees}</td><td>${s.missions_a_venir}</td><td>${s.note ? `★ ${String(s.note).replace(".", ",")}` : "—"}</td></tr>`).join("") || `<tr><td colspan="4" class="muet">${tr("Aucun salarié actif.")}</td></tr>`}</tbody></table></div>
    <p class="petit">${tr("Les factures sont émises au nom de votre société (rubrique « Activité » de votre espace). Vous restez l'employeur de vos salariés : contrats, salaires et déclarations restent à votre charge.")}</p>
    <div class="carte"><b>${tr("Export pour votre comptable")}</b>
      <p class="petit" style="margin:4px 0 8px">${tr("Missions terminées du mois, montants payés par les clients, versements et numéros de facture, dans un fichier qui s'ouvre avec Excel. Ce n'est pas une fiche de paie.")}</p>
      <div class="boutons"><select id="mois-export">${[...Array(12)].map((_, i) => { const d = new Date(auj.getFullYear(), auj.getMonth() - i, 1);
        return `<option value="${iso(d)}">${esc(majuscule(d.toLocaleDateString(LOCALE, { month: "long", year: "numeric" })))}</option>`; }).join("")}</select>
      <button type="button" class="bouton" data-export-comptable>${icone("document")} ${tr("Télécharger le fichier")}</button></div><p class="erreur" id="erreur-export"></p></div>`;
  // « Ma vitrine » (09/12/2026, Vincent : « en onglet, pas dans le défilement de la page ») : l'éditeur de vitrine de la page
  // (#vitrine-pro, compte.js) ne s'affiche que dans cet onglet.
  // Chef d'équipe (24/12/2026) : rôle et rattachement, choisis par le gérant dans « Équipe ».
  const chefs = actifs.filter(s => roleDe(s.id).role === "chef");
  const controlesRole = s => { const r = roleDe(s.id);
    return `<label class="champ-ligne petit">${tr("Rôle")} <select data-role-salarie="${esc(s.id)}"><option value="intervenant"${r.role !== "chef" ? " selected" : ""}>${tr("Intervenant")}</option>
        <option value="chef"${r.role === "chef" ? " selected" : ""}>${tr("Chef d'équipe")}</option></select></label>
      ${r.role !== "chef" && chefs.some(c => c.id !== s.id) ? `<label class="champ-ligne petit">${tr("Chef")} <select data-chef-salarie="${esc(s.id)}"><option value="">${tr("Aucun")}</option>
        ${chefs.filter(c => c.id !== s.id).map(c => `<option value="${esc(c.membre_id)}"${r.chef_groupe === c.membre_id ? " selected" : ""}>${esc(c.prenom)}</option>`).join("")}</select></label>` : ""}`; };
  // Secteur (villes ou débuts de codes postaux) et heures habituelles par semaine : suggestion et taux d'occupation.
  const controlesProfil = s => { const pr = profilDe(s.membre_id);
    return `<label class="champ-ligne petit">${tr("Secteur")} <input data-secteur="${esc(s.id)}" maxlength="300" placeholder="${esc(tr("Ex. : Gap, Tallard, 05"))}" value="${esc(pr.secteur || "")}" size="18"></label>
      <label class="champ-ligne petit">${tr("Heures par semaine")} <input data-heures="${esc(s.id)}" type="number" min="0" max="60" step="0.5" value="${pr.heures_semaine ?? ""}" style="width:70px"></label>`; };
  // Qualité (24/12/2026, qualite_societe) : 90 derniers jours, par intervenant ; le gérant repère qui accompagner.
  const qualiteOnglet = () => { const lignes = [{ membre_id: p.id, prenom: tr("Moi (gérant)"), nom: "" }, ...actifs].map(s => ({ s, q: (qualite || []).find(x => x.membre_id === s.membre_id) }))
      .filter(x => x.q);
    return `<p class="petit" style="margin-top:0">${tr("Les 90 derniers jours, par intervenant : missions terminées, avis des clients, réclamations et ponctualité (arrivée au plus tard 15 minutes après l'heure prévue).")}</p>
    ${lignes.length ? `<div class="carte"><table class="tableau-simple"><thead><tr><th>${tr("Intervenant")}</th><th>${tr("Missions")}</th><th>${tr("Note")}</th><th>${tr("Avis de 3 ou moins")}</th><th>${tr("Réclamations")}</th><th>${tr("Ponctualité")}</th><th></th></tr></thead>
      <tbody>${lignes.map(({ s, q }) => { const l = lectureQualite(q);
        return `<tr><td>${esc(s.prenom)} ${esc(s.nom || "")}</td><td>${q.missions}</td><td>${q.note != null ? `★ ${String(q.note).replace(".", ",")} <span class="petit muet">(${q.nb_avis})</span>` : "—"}</td>
          <td>${q.avis_bas}</td><td>${q.reclamations}</td><td>${l.ponctualite != null ? `${l.ponctualite} %` : "—"}</td>
          <td>${l.accompagner ? `<span class="tampon" title="${esc(l.raisons.map(r => tr(r)).join(" · "))}">${tr("À accompagner")}</span>` : `<span class="tampon vert">${tr("Bien")}</span>`}</td>
          <td>${s.membre_id !== p.id ? choixFormation(s) : ""}</td></tr>`; }).join("")}</tbody></table></div>
      ${lignes.some(x => lectureQualite(x.q).accompagner) ? `<p class="petit">${tr("« À accompagner » : un échange ou une formation peut aider. Survolez l'étiquette pour voir pourquoi.")}</p>` : ""}`
      : `<p class="muet">${tr("Pas encore de mission terminée sur les 90 derniers jours.")}</p>`}
    ${blocControles(aControler, "gerant")}`; };
  // Formation ciblée : le gérant propose un module Cleaneroo à un intervenant (notification + e-mail).
  const choixFormation = s => { const deja = (proposees || []).filter(f => f.membre_id === s.membre_id).map(f => f.module);
    const modules = catalogue.filter(m => !(s.formations || []).includes(m.id));
    return modules.length ? `<select data-formation-pour="${esc(s.membre_id)}" class="petit"><option value="">${tr("Proposer une formation")}</option>
      ${modules.map(m => `<option value="${esc(m.id)}">${esc(textes(m).titre)}${deja.includes(m.id) ? ` (${tr("proposée")})` : ""}</option>`).join("")}</select>` : `<span class="petit muet">${tr("Tout est suivi")}</span>`; };
  // Stock de produits et de matériel (gérant) ; les intervenants signalent un article presque vide depuis leur accès.
  const stockOnglet = () => `
    <div class="carte"><b>${tr("Ajouter un article")}</b>
      <form id="form-stock" class="grille-absence" novalidate>
        <label class="champ">${tr("Article")}<input name="nom" maxlength="80" required placeholder="${esc(tr("Ex. : Nettoyant multi-surfaces"))}"></label>
        <label class="champ">${tr("Quantité")}<input name="quantite" type="number" min="0" step="0.5" value="0"></label>
        <label class="champ">${tr("Alerte à partir de")}<input name="seuil" type="number" min="0" step="0.5" value="1"></label>
        <label class="champ">${tr("Unité")}<input name="unite" maxlength="20" placeholder="${esc(tr("Ex. : bidons"))}"></label>
        <p class="erreur" id="erreur-stock"></p><button class="bouton plein" type="submit">${tr("Ajouter")}</button></form></div>
    <h3 class="sous-titre-societe">${tr("Mon stock")} (${stock.length})</h3>
    ${stock.length ? `<div class="carte"><table class="tableau-simple"><thead><tr><th>${tr("Article")}</th><th>${tr("Quantité")}</th><th>${tr("Alerte à partir de")}</th><th></th></tr></thead><tbody>
      ${stock.map(a => `<tr class="${Number(a.quantite) <= Number(a.seuil) ? "stock-bas" : ""}"><td>${esc(a.nom)}${a.signale_le && new Date(a.signale_le) > plusJours(auj, -7) ? ` <span class="tampon">${tr("Signalé presque vide")}</span>` : ""}</td>
        <td><button type="button" class="lien-bouton" data-stock-moins="${esc(a.id)}" aria-label="${esc(tr("Retirer un"))}">−</button> <b>${String(a.quantite).replace(".", ",")}</b>${a.unite ? ` ${esc(a.unite)}` : ""} <button type="button" class="lien-bouton" data-stock-plus="${esc(a.id)}" aria-label="${esc(tr("Ajouter un"))}">+</button></td>
        <td>${String(a.seuil).replace(".", ",")}</td><td><button type="button" class="lien-bouton" style="color:var(--erreur)" data-stock-suppr="${esc(a.id)}">${tr("Supprimer")}</button></td></tr>`).join("")}</tbody></table></div>`
      : `<p class="muet">${tr("Aucun article pour l'instant : ajoutez vos produits et votre matériel ci-dessus.")}</p>`}
    <p class="petit">${tr("Un article en rouge est arrivé à son seuil d'alerte : il apparaît aussi dans votre tableau de bord.")}</p>`;
  // Taux d'occupation sur 7 jours (heures prévues ÷ heures habituelles, renseignées dans « Équipe »).
  const occupationBloc = () => { const lignes = [{ membre_id: p.id, prenom: tr("Moi (gérant)") }, ...actifs].map(s => ({ s, o: occupation(s.membre_id === p.id ? null : s.membre_id, missions, profilDe(s.membre_id).heures_semaine) }))
      .filter(x => x.s.membre_id !== p.id);
    if (!lignes.length) return "";
    return `<h3 class="sous-titre-societe">${tr("Occupation sur 7 jours")}</h3><div class="carte occupation-societe">${lignes.map(({ s, o }) => `<div class="ligne-occupation"><span>${esc(s.prenom)}</span>
      <span class="barre-occupation"><i style="width:${Math.min(100, o.taux ?? 0)}%" class="${o.taux > 100 ? "trop" : o.taux != null && o.taux < 50 ? "peu" : ""}"></i></span>
      <span class="petit">${String(o.heures).replace(".", ",")} h${o.taux != null ? ` · ${o.taux} %` : ` · <span class="muet">${tr("heures habituelles à renseigner")}</span>`}</span></div>`).join("")}</div>`; };
  // Remplacement en un clic : un remplaçant conseillé pour chaque mission touchée par une absence ; le gérant valide.
  const propositions = remplacements({ missions, absences, candidats: actifs, habitues, secteurs });
  const remplacementBloc = () => !propositions.length ? "" : `<div class="carte remplacement-societe"><b>${tr("Remplacement en un clic")}</b>
      <p class="petit" style="margin:4px 0 8px">${tr("Pour chaque mission, le remplaçant conseillé est déjà choisi : vérifiez, changez si besoin, puis validez tout.")}</p>
      ${propositions.map((x, i) => `<div class="ligne-remplacement"><div><b>${esc(rubrique(x.mission.rubrique_id)?.nom || "")}</b> · ${quand(x.mission)} · ${esc(x.mission.ville)}
          <p class="petit muet" style="margin:2px 0 0">${esc(x.absents.map(nomDe).join(", "))} ${tr(x.absents.length > 1 ? "absents" : "absent")}${x.remplacant ? ` · ${esc(x.remplacant.raisons.map(trRaison).join(" · "))}` : ""}</p></div>
        <select data-remplacant="${i}"><option value="">${tr("Personne (à voir plus tard)")}</option>${actifs.filter(a => !x.absents.includes(a.membre_id)).map(a => `<option value="${esc(a.membre_id)}"${x.remplacant?.membre_id === a.membre_id ? " selected" : ""}>${esc(a.prenom)}</option>`).join("")}</select></div>`).join("")}
      <p class="erreur" id="erreur-remplacement"></p><button type="button" class="bouton plein" data-valider-remplacements>${tr("Valider les remplacements")}</button></div>`;
  const absencesOnglet = () => `
    <div class="carte"><b>${tr("Noter une absence")}</b>
      <p class="petit" style="margin:4px 0 8px">${tr("Congé ou absence : les missions concernées sont signalées et un remplaçant vous est proposé. Aucun motif n'est demandé.")}</p>
      <form id="form-absence" class="grille-absence" novalidate>
        <label class="champ">${tr("Intervenant")}<select name="membre">${[{ membre_id: p.id, prenom: tr("Moi (gérant)") }, ...actifs].map(s => `<option value="${esc(s.membre_id)}">${esc(s.prenom)}${s.nom ? ` ${esc(s.nom)}` : ""}</option>`).join("")}</select></label>
        <label class="champ">${tr("Du")}<input type="date" name="debut" min="${iso(auj)}" required></label>
        <label class="champ">${tr("Au")}<input type="date" name="fin" min="${iso(auj)}" required></label>
        <label class="champ">${tr("Type")}<select name="type"><option value="conge">${tr("Congé")}</option><option value="absence">${tr("Absence")}</option></select></label>
        <p class="erreur" id="erreur-absence"></p><button class="bouton plein" type="submit">${tr("Enregistrer l'absence")}</button></form></div>
    ${remplacementBloc()}
    <h3 class="sous-titre-societe">${tr("Missions à réattribuer")} (${aReattribuer.length})</h3>
    ${aReattribuer.map(x => ligneMission(x.mission)).join("") || `<p class="muet">${tr("Aucune mission touchée par une absence.")}</p>`}
    <h3 class="sous-titre-societe">${tr("Absences à venir")}</h3>
    ${absences.map(a => `<div class="carte ligne-compte">${icone("horloge", { tuile: true })}<div class="corps"><div class="haut"><h3>${esc(nomDe(a.membre_id))}</h3>
        <span class="tampon gris">${tr(a.type === "conge" ? "Congé" : "Absence")}</span></div>
        <p class="muet">${esc(dateLongue(new Date(`${a.debut}T12:00:00`)))}${a.fin !== a.debut ? ` → ${esc(dateLongue(new Date(`${a.fin}T12:00:00`)))}` : ""}</p></div>
        <button type="button" class="lien-bouton" data-supprimer-absence="${esc(a.id)}">${tr("Supprimer")}</button></div>`).join("") || `<p class="muet">${tr("Aucune absence notée.")}</p>`}`;
  const documentsOnglet = () => `
    <p class="petit" style="margin-top:0">${tr("Les pièces de votre entreprise doivent rester valables pour recevoir des missions. Nous vous prévenons 30 jours avant leur fin.")}</p>
    ${etatsPieces.map(d => { const [lib, teinte] = { valable: ["Valable", "vert"], bientot: ["À renouveler bientôt", ""], expire: ["Expirée", "rouge"], manquant: ["À déposer", "rouge"] }[d.etat];
      return `<div class="carte ligne-compte">${icone("document", { tuile: true })}<div class="corps"><div class="haut"><h3>${tr(d.nom)}</h3><span class="tampon ${teinte}">${tr(lib)}</span></div>
        <p class="muet">${d.fin ? `${tr("Valable jusqu'au")} ${esc(dateLongue(new Date(`${d.fin}T12:00:00`)))}` : tr("Pas encore déposée")}</p></div>
        <a class="bouton petit secondaire" href="#dossier" data-aller-dossier>${tr(d.etat === "valable" ? "Voir" : "Déposer")}</a></div>`; }).join("")}
    <h3 class="sous-titre-societe">${tr("Pièces d'identité de l'équipe")}</h3>
    <div class="carte"><table class="tableau-simple"><thead><tr><th>${tr("Intervenant")}</th><th>${tr("Pièce d'identité")}</th><th>${tr("Statut")}</th></tr></thead>
      <tbody>${salaries.map(s => `<tr><td>${esc(s.prenom)} ${esc(s.nom || "")}</td><td>${s.identite ? "✓" : "—"}</td><td>${tr((STATUTS_SALARIE[s.statut] || [s.statut])[0])}</td></tr>`).join("")
        || `<tr><td colspan="3" class="muet">${tr("Aucun salarié pour l'instant.")}</td></tr>`}</tbody></table></div>
    <p class="petit">${tr("Vous restez l'employeur de vos intervenants : contrats, salaires, déclarations et documents sociaux sont tenus par votre entreprise, pas par Cleaneroo.")}</p>`;
  const contenu = { tableau: tableauDeBord, planning, missions: missionsOnglet, equipe, absences: absencesOnglet, documents: documentsOnglet, qualite: qualiteOnglet, stock: stockOnglet, activite, vitrine: () => "" };
  if (!contenu[rubriqueSociete]) rubriqueSociete = "tableau";
  // Logo de la vitrine en fond du bandeau (09/12/2026, Vincent).
  const logo = p.vitrine?.logo ? urlLogo(p.vitrine.logo) : "";

  boite.innerHTML = `<div class="entete-pro carte entete-societe${logo ? " avec-logo" : ""}"${logo ? ` style="--logo-societe:url('${esc(logo)}')"` : ""}><div><span class="surtitre">${tr("Ma société")}</span>
      <h2 style="margin:6px 0 2px">${esc(p.societe || tr("Votre société"))}</h2>
      <p class="petit" style="margin:0">${tr("Prenez les missions, attribuez-les à vos salariés et suivez votre équipe en direct.")}</p></div></div>
    <nav class="onglets-biens onglets-societe">${RUBRIQUES.map(([id, nom, ico]) => `<button type="button" class="${id === rubriqueSociete ? "actif" : ""}" data-rubrique-societe="${id}">${icone(ico)}<span>${tr(nom)}</span>${id === "missions" && aAttribuer.length ? `<em>${aAttribuer.length}</em>` : ""}</button>`).join("")}</nav>
    <div class="contenu-societe">${contenu[rubriqueSociete]()}</div>`;
  traduire(boite);
  vue.querySelector("#vitrine-pro")?.toggleAttribute("hidden", rubriqueSociete !== "vitrine");
  if (rubriqueSociete === "activite") afficherActivitePeriode(boite.querySelector("#activite-periode"), { p, missions, salaries, tableau });
  boite.querySelectorAll("[data-rubrique-societe]").forEach(b => b.onclick = () => { memoriserRubrique(b.dataset.rubriqueSociete); brancherEspaceSociete(vue, p); });
  dispatchEvent(new CustomEvent("cleaneroo:rubrique-societe", { detail: { id: rubriqueSociete } }));
  // Attribuer une mission : chef d'équipe et équipiers
  boite.querySelectorAll("[data-attribuer]").forEach(b => b.onclick = () => fenetreAttribution(missions.find(m => m.reference === b.dataset.attribuer), actifs, p, recharger, titreModule,
    { missions, absences, habituel: habituelDe(b.dataset.attribuer), secteurs }));
  // Absences : noter, supprimer
  const fa = boite.querySelector("#form-absence");
  if (fa) fa.onsubmit = async e => {
    e.preventDefault();
    const err = fa.querySelector("#erreur-absence");
    if (!fa.debut.value || !fa.fin.value || fa.fin.value < fa.debut.value) { err.textContent = tr("Indiquez des dates valables : la fin ne peut pas être avant le début."); return; }
    const r = await appel("noter_absence", { p_membre: fa.membre.value, p_debut: fa.debut.value, p_fin: fa.fin.value, p_type: fa.type.value }).catch(() => "erreur");
    if (r === "ok") { recharger(); return; }
    err.textContent = tr(r === "passe" ? "Cette absence est déjà passée." : r === "dates" ? "Indiquez des dates valables : la fin ne peut pas être avant le début." : "Le service est momentanément indisponible. Réessayez dans quelques minutes.");
  };
  boite.querySelectorAll("[data-role-salarie]").forEach(sel => sel.onchange = async () => {
    await appel("definir_role_salarie", { p_id: sel.dataset.roleSalarie, p_role: sel.value, p_chef: null }).catch(() => null); recharger(); });
  boite.querySelectorAll("[data-chef-salarie]").forEach(sel => sel.onchange = async () => {
    await appel("definir_role_salarie", { p_id: sel.dataset.chefSalarie, p_role: "intervenant", p_chef: sel.value || null }).catch(() => null); recharger(); });
  // Remplacements : validation groupée (attribuer_mission pour chacune).
  boite.querySelector("[data-valider-remplacements]")?.addEventListener("click", async ev => {
    ev.target.disabled = true;
    let echecs = 0;
    for (const [i, x] of propositions.entries()) {
      const choisi = boite.querySelector(`[data-remplacant="${i}"]`)?.value || null;
      const chefAbsent = x.absents.includes(x.mission.chef_id);
      let chef = x.mission.chef_id, equipiers = (x.mission.equipiers || []).filter(id => !x.absents.includes(id));
      if (chefAbsent) { chef = choisi || equipiers[0] || null; equipiers = equipiers.filter(id => id !== chef); }
      else if (choisi && choisi !== chef && !equipiers.includes(choisi)) equipiers.push(choisi);
      if (!chef) continue;
      const r = await appel("attribuer_mission", { p_reference: x.mission.reference, p_chef: chef, p_equipiers: equipiers }).catch(() => "erreur");
      if (r !== "ok") echecs++;
    }
    if (echecs) { boite.querySelector("#erreur-remplacement").textContent = remplir(tr("{n} mission(s) n'ont pas pu être réattribuées : faites-le une par une."), { n: echecs }); ev.target.disabled = false; return; }
    recharger();
  });
  // Secteur et heures : enregistrés en quittant le champ.
  const enregistrerProfil = async id => { const sec = boite.querySelector(`[data-secteur="${id}"]`)?.value || "", h = boite.querySelector(`[data-heures="${id}"]`)?.value;
    const heures = h === "" || h == null ? null : Math.max(0, Math.min(60, Number(h)));
    await (id === "gerant" ? appel("definir_profil_gerant", { p_secteur: sec, p_heures: heures }) : appel("definir_profil_salarie", { p_id: id, p_secteur: sec, p_heures: heures })).catch(() => null); };
  boite.querySelectorAll("[data-secteur], [data-heures]").forEach(c => c.onchange = () => enregistrerProfil(c.dataset.secteur || c.dataset.heures));
  // Formation proposée
  boite.querySelectorAll("[data-formation-pour]").forEach(sel => sel.onchange = async () => {
    if (!sel.value) return;
    const titre = textes(catalogue.find(m => m.id === sel.value) || {}).titre || sel.value;
    const r = await appel("proposer_formation", { p_membre: sel.dataset.formationPour, p_module: sel.value, p_titre: titre }).catch(() => "erreur");
    alerteDiscrete(sel, tr(r === "ok" ? "Formation proposée : l'intervenant est prévenu." : r === "deja" ? "Déjà proposée cette semaine." : "Le service est momentanément indisponible. Réessayez dans quelques minutes."));
    sel.value = "";
  });
  // Stock
  const fs = boite.querySelector("#form-stock");
  if (fs) fs.onsubmit = async e => {
    e.preventDefault();
    if (!fs.nom.value.trim()) { fs.querySelector("#erreur-stock").textContent = tr("Indiquez le nom de l'article."); return; }
    const { error } = await supabase.from("stock_societe").insert({ societe_id: p.id, nom: fs.nom.value.trim(), quantite: Math.max(0, Number(fs.quantite.value) || 0),
      seuil: Math.max(0, Number(fs.seuil.value) || 0), unite: fs.unite.value.trim() || null });
    if (error) { fs.querySelector("#erreur-stock").textContent = tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."); return; }
    recharger();
  };
  const changerStock = async (id, delta) => { const a = stock.find(x => x.id === id); if (!a) return;
    await supabase.from("stock_societe").update({ quantite: Math.max(0, Number(a.quantite) + delta), maj_le: new Date().toISOString(), ...(delta > 0 ? { signale_le: null } : {}) }).eq("id", id); recharger(); };
  boite.querySelectorAll("[data-stock-plus]").forEach(b => b.onclick = () => changerStock(b.dataset.stockPlus, 1));
  boite.querySelectorAll("[data-stock-moins]").forEach(b => b.onclick = () => changerStock(b.dataset.stockMoins, -1));
  boite.querySelectorAll("[data-stock-suppr]").forEach(b => b.onclick = async () => { if (!confirm(tr("Supprimer cet article du stock ?"))) return;
    await supabase.from("stock_societe").delete().eq("id", b.dataset.stockSuppr); recharger(); });
  // Export pour le comptable
  boite.querySelector("[data-export-comptable]")?.addEventListener("click", async () => {
    const mois = boite.querySelector("#mois-export").value, err = boite.querySelector("#erreur-export");
    const lignes = await appel("export_societe", { p_mois: mois }).catch(() => null);
    if (!lignes) { err.textContent = tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."); return; }
    if (!lignes.length) { err.textContent = tr("Aucune mission terminée ce mois-là."); return; }
    const csv = versCsv([tr("Référence"), tr("Date"), tr("Prestation"), tr("Ville"), tr("Intervenant"), tr("Payé par le client (€)"), tr("Versé à l'entreprise (€)"), tr("Versement"), tr("Facture")],
      lignes.map(l => [l.reference, l.date_mission, rubrique(l.prestation)?.nom || l.prestation, l.ville, l.intervenant || "", centimesEnEuros(l.montant_client_c), centimesEnEuros(l.verse_c), l.statut_versement || "", l.numero_facture || ""]));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `cleaneroo-${mois.slice(0, 7)}.csv`; document.body.appendChild(a); a.click(); a.remove();
    err.textContent = "";
  });
  brancherControles(boite, aControler, recharger);
  boite.querySelectorAll("[data-supprimer-absence]").forEach(b => b.onclick = async () => { await appel("supprimer_absence", { p_id: b.dataset.supprimerAbsence }).catch(() => null); recharger(); });
  boite.querySelectorAll("[data-aller-dossier]").forEach(a => a.onclick = e => { e.preventDefault(); document.querySelector('.sous-onglets [data-sous-onglet="compte"]')?.click(); setTimeout(() => document.getElementById("dossier")?.scrollIntoView({ block: "start" }), 120); });
  // Inviter, renvoyer le lien, retirer
  const f = boite.querySelector("#form-inviter-salarie");
  if (f) f.onsubmit = async e => {
    e.preventDefault();
    const err = f.querySelector("#erreur-inviter");
    if (!f.prenom.value.trim()) { err.textContent = tr("Indiquez le prénom du salarié."); return; }
    try {
      const code = await appel("inviter_salarie", { p_prenom: f.prenom.value.trim(), p_nom: f.nom.value.trim(), p_contact: f.contact.value.trim() });
      if (!/^[A-Z0-9]{8}$/.test(code || "")) throw new Error(code);
      afficherLien(boite.querySelector("#lien-invitation"), code, f.prenom.value.trim(), p.societe);
      f.reset(); salaries = await appel("mes_salaries").catch(() => salaries);
    } catch { err.textContent = tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."); }
  };
  boite.querySelectorAll("[data-renvoyer]").forEach(b => b.onclick = () => { rubriqueSociete = "equipe"; afficherLien(boite.querySelector("#lien-invitation"), b.dataset.renvoyer, b.dataset.prenom, p.societe); boite.querySelector("#lien-invitation").scrollIntoView({ behavior: "smooth", block: "center" }); });
  boite.querySelectorAll("[data-retirer-salarie]").forEach(b => b.onclick = async () => {
    if (!confirm(tr("Retirer ce salarié de l'équipe ? Ses missions à venir reviennent à la société, à réattribuer."))) return;
    await appel("retirer_salarie", { p_id: b.dataset.retirerSalarie }).catch(() => null); recharger();
  });
}

/* ------------------------------------------------------------------ Activité : résumé par période (calculs dans activite-societe.js) */
const SUR_LA_PRECEDENTE = { jour: "sur la veille", semaine: "sur la semaine précédente", mois: "sur le mois précédent", annee: "sur l'année précédente" };
const dateCivile = (j, options) => new Date(`${j}T12:00:00Z`).toLocaleDateString(LOCALE, { timeZone: "UTC", ...options });
const majuscule = t => t.charAt(0).toUpperCase() + t.slice(1);
function titrePeriode(type, { debut, fin }) {
  if (type === "jour") return majuscule(dateCivile(debut, { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
  if (type === "mois") return majuscule(dateCivile(debut, { month: "long", year: "numeric" }));
  if (type === "annee") return `${tr("Année")} ${debut.slice(0, 4)}`;
  const memeAn = debut.slice(0, 4) === fin.slice(0, 4), memeMois = debut.slice(0, 7) === fin.slice(0, 7);
  const du = dateCivile(debut, memeMois ? { day: "numeric" } : memeAn ? { day: "numeric", month: "long" } : { day: "numeric", month: "long", year: "numeric" });
  return `${tr("Semaine du")} ${du} ${tr("au")} ${dateCivile(fin, { day: "numeric", month: "long", year: "numeric" })}`;
}
const ligneBarre = (libelle, detail, valeurC, maxC) => `<div class="ligne-activite"><div class="nom-activite"><b>${libelle}</b>${detail ? `<span class="petit muet">${detail}</span>` : ""}</div>
  <div class="barre-activite" aria-hidden="true"><span style="width:${maxC > 0 ? Math.max(valeurC > 0 ? 2 : 0, Math.round(valeurC * 100 / maxC)) : 0}%"></span></div><b class="montant-activite">${euros(valeurC)}</b></div>`;

let calculActivite = 0;
async function afficherActivitePeriode(zone, { p, missions, salaries, tableau }) {
  if (!zone) return;
  stylesActivite();
  const numero = ++calculActivite;
  const auj = aujourdhuiParis(), jour = periodeActivite.jour || auj, type = periodeActivite.type;
  const b = bornesActivite(type, jour), precedente = bornesActivite(type, decalerActivite(type, jour, -1));
  // Toute la période (et la précédente, pour la comparaison) ; à défaut de la fonction en base, les 45 derniers jours déjà chargés.
  let lignes = null;
  try { lignes = await appel("activite_societe", { p_debut: precedente.debut, p_fin: b.fin }); } catch { lignes = null; }
  if (numero !== calculActivite || !zone.isConnected) return;
  const partiel = !lignes && precedente.debut < jourParis(Date.now() - 45 * 864e5);
  lignes = lignes || missions;
  const pro = tableau?.formule === "pro", tauxPb = pro ? REGLES.COMMISSION_PRO_PB : REGLES.COMMISSION_GRATUIT_PB;
  const noms = new Map(salaries.map(s => [s.membre_id, `${s.prenom || ""}${s.nom ? ` ${s.nom.charAt(0).toUpperCase()}.` : ""}`.trim()]));
  const options = { tauxCommissionPb: tauxPb, gerant: { id: p.id, nom: tr("Moi (gérant)") }, nomDe: (id, defaut) => noms.get(id) || defaut };
  const r = resumeActivite(lignes, b, options), avant = resumeActivite(lignes, precedente, options);
  const evo = evolutionPct(r.caC, avant.caC);
  const maxSal = Math.max(0, ...r.salaries.map(s => s.ca_c));
  const missionsMot = n => `${n} ${tr(n > 1 ? "missions" : "mission")}`;
  let detail = "";
  if (type === "jour") {
    const duJour = lignes.filter(m => m.statut === "TERMINEE" && m.creneau && jourParis(m.creneau) === b.debut);
    const max = Math.max(0, ...duJour.map(m => m.estimation_c || 0));
    detail = duJour.length ? duJour.map(m => ligneBarre(`${heure(...heureParis(m.creneau))} · ${esc(rubrique(m.rubrique_id)?.nom || "")}`,
      `${esc(m.chef_id ? (noms.get(m.chef_id) || m.chef_prenom || "") : tr("Moi (gérant)"))}${(m.equipiers || []).length ? ` + ${(m.equipiers || []).length}` : ""}${m.duree_min ? ` · ${duree(m.duree_min)}` : ""}`,
      m.estimation_c || 0, max)).join("") : "";
  } else {
    const cases = type === "annee" ? parMois(r.parJour, b.debut.slice(0, 4)).map(([mois, c]) => [majuscule(dateCivile(`${mois}-01`, { month: "long" })), c])
      : joursDe(b).filter(j => type === "semaine" || r.parJour.get(j)).map(j => [majuscule(dateCivile(j, { weekday: "long", day: "numeric" })), r.parJour.get(j) || 0]);
    const max = Math.max(0, ...cases.map(c => c[1]));
    detail = cases.length ? cases.map(([lib, c]) => ligneBarre(esc(lib), "", c, max)).join("") : "";
  }
  const vide = `<p class="muet" style="margin:4px 0">${tr("Aucune mission terminée sur cette période.")}</p>`;
  zone.innerHTML = `<div class="entete-activite">
      <div><span class="petit muet">${tr("Ma société")} · ${esc(p.societe || tr("Votre société"))} · ${tr("Activité")}</span><h3 style="margin:2px 0 0">${esc(titrePeriode(type, b))}</h3></div>
      <div class="choix-periode" role="group" aria-label="${tr("Période")}">${TYPES_PERIODE.map(([id, nom]) => `<button type="button" class="${id === type ? "actif" : ""}" aria-pressed="${id === type}" data-type-periode="${id}">${tr(nom)}</button>`).join("")}</div></div>
    <div class="navigation-periode"><button type="button" class="bouton petit secondaire" data-periode-sens="-1" aria-label="${tr("Période précédente")}">‹ ${tr("Précédent")}</button>
      <button type="button" class="bouton petit secondaire" data-periode-auj ${jour === auj ? "disabled" : ""}>${tr("Aujourd'hui")}</button>
      <button type="button" class="bouton petit secondaire" data-periode-sens="1" aria-label="${tr("Période suivante")}">${tr("Suivant")} ›</button></div>
    ${partiel ? `<p class="petit note alerte">${tr("Seuls les 45 derniers jours sont disponibles pour l'instant : les montants de cette période peuvent être incomplets.")}</p>` : ""}
    <div class="tuiles-activite">
      <div class="carte tuile-activite"><span>${tr("Chiffre d'affaires")}</span><b>${euros(r.caC)}</b>
        <small class="${evo === null ? "muet" : evo >= 0 ? "hausse" : "baisse"}">${evo === null ? tr("Pas de comparaison possible") : `${evo > 0 ? "+" : evo < 0 ? "−" : ""}${Math.abs(evo)} % ${tr(SUR_LA_PRECEDENTE[type])}`}</small></div>
      <div class="carte tuile-activite"><span>${tr("Net après commission")}</span><b>${euros(r.netC)}</b><small class="muet">${tr(pro ? "Formule Pro" : "Formule Gratuite")}, ${tauxPb / 100} %</small></div>
      <div class="carte tuile-activite"><span>${tr("Missions terminées")}</span><b>${r.missions}</b><small class="muet">${duree(r.minutes)} ${tr("travaillées")}</small></div>
      <div class="carte tuile-activite"><span>${tr("Par heure travaillée")}</span><b>${r.minutes ? euros(r.parHeureC) : "—"}</b><small class="muet">${tr("Moyenne de l'équipe")}</small></div>
    </div>
    ${r.aValider ? `<p class="petit">${icone("horloge")} ${tr("En attente de validation")} : ${missionsMot(r.aValider)} · ${euros(r.aValiderC)} (${tr("comptées dans le chiffre d'affaires une fois validées")})</p>` : ""}
    <h3 class="sous-titre-societe">${tr("Par salarié")}</h3>
    <div class="carte liste-activite">${r.salaries.map(s => ligneBarre(esc(s.nom), `${missionsMot(s.missions)} · ${duree(s.minutes)} · ${euros(s.parHeureC)} ${tr("par heure")}`, s.ca_c, maxSal)).join("") || vide}</div>
    <h3 class="sous-titre-societe">${tr(type === "jour" ? "Missions du jour" : type === "annee" ? "Mois par mois" : "Jour par jour")}</h3>
    <div class="carte liste-activite">${detail || vide}</div>
    <p class="petit muet">${tr("Montant d'une mission partagé à parts égales entre le chef d'équipe et ses équipiers ; heures : durée prévue de chaque mission. Date retenue : jour de l'intervention, heure de Paris.")}</p>`;
  traduire(zone);
  const relancer = () => afficherActivitePeriode(zone, { p, missions, salaries, tableau });
  zone.querySelectorAll("[data-type-periode]").forEach(x => x.onclick = () => { periodeActivite.type = x.dataset.typePeriode; relancer(); });
  zone.querySelectorAll("[data-periode-sens]").forEach(x => x.onclick = () => { periodeActivite.jour = decalerActivite(type, jour, Number(x.dataset.periodeSens)); relancer(); });
  zone.querySelector("[data-periode-auj]").onclick = () => { periodeActivite.jour = null; relancer(); };
}
function stylesActivite() {
  if (document.getElementById("styles-activite-societe")) return;
  const s = document.createElement("style");
  s.id = "styles-activite-societe";
  s.textContent = `.entete-activite{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:10px}
    .choix-periode{display:flex;gap:6px;flex-wrap:wrap}
    .choix-periode button{border:1px solid var(--separateur);background:var(--surface);color:var(--texte);border-radius:10px;padding:8px 14px;font:inherit;cursor:pointer}
    .choix-periode button.actif{background:var(--creux);border-color:var(--primaire);color:var(--primaire);font-weight:700}
    .navigation-periode{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
    .tuiles-activite{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:8px}
    .tuile-activite{display:flex;flex-direction:column;gap:4px;margin:0}
    .tuile-activite span{font-size:14px;color:var(--texte2)}
    .tuile-activite b{font-size:26px;font-weight:800;color:var(--texte)}
    .tuile-activite small{font-size:13px}
    .tuile-activite small.hausse{color:var(--succes)} .tuile-activite small.baisse{color:var(--corail-texte)}
    .liste-activite{padding-top:4px;padding-bottom:4px}
    .ligne-activite{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(80px,1fr) auto;align-items:center;gap:14px;padding:10px 0;border-bottom:1px solid var(--separateur)}
    .ligne-activite:last-child{border-bottom:0}
    .nom-activite{display:flex;flex-direction:column;gap:2px;min-width:0}
    .barre-activite{height:8px;border-radius:8px;background:var(--creux);overflow:hidden}
    .barre-activite span{display:block;height:100%;border-radius:8px;background:var(--primaire)}
    .montant-activite{text-align:right;white-space:nowrap}
    @media (max-width:720px){.tuiles-activite{grid-template-columns:repeat(2,1fr)}}
    @media (max-width:480px){.ligne-activite{grid-template-columns:1fr auto}.barre-activite{grid-column:1/-1;grid-row:2}}`;
  document.head.appendChild(s);
}

/** Lien d'invitation : à copier ou à envoyer par SMS / WhatsApp. */
function afficherLien(boite, code, prenom, societe) {
  if (!boite) return;
  const lien = LIEN(code);
  const message = `${tr("Bonjour")} ${prenom}, ${societe || tr("votre employeur")} ${tr("vous invite à rejoindre son équipe sur Cleaneroo")} : ${lien}`;
  boite.innerHTML = `<div class="lien-salarie"><p class="petit" style="margin:10px 0 6px"><b>${tr("Lien d'invitation de")} ${esc(prenom)}</b></p>
    <input class="texte" readonly value="${esc(lien)}" data-selectionner>
    <div class="boutons"><button type="button" class="bouton petit" data-copier>${tr("Copier le lien")}</button>
      <a class="bouton petit secondaire" href="sms:?&body=${encodeURIComponent(message)}">SMS</a>
      <a class="bouton petit secondaire" href="https://wa.me/?text=${encodeURIComponent(message)}" target="_blank" rel="noopener">WhatsApp</a></div></div>`;
  traduire(boite);
  boite.querySelector("[data-copier]").onclick = async e => { try { await navigator.clipboard.writeText(lien); e.target.textContent = tr("Lien copié ✓"); } catch { /* rien */ } };
}

/** Fenêtre d'attribution : un chef d'équipe (soi-même ou un salarié actif) et des équipiers. */
function fenetreAttribution(m, actifs, p, recharger, titreModule = id => id, contexte = {}) {
  if (!m) return;
  // Suggestion d'intervenant (24/12/2026, entreprise.js) : habituel du client, disponible, sans absence ni autre mission au même moment.
  const suggestions = suggererIntervenants({ mission: m, candidats: [{ membre_id: p.id, prenom: tr("Moi-même"), formations: m.formations_exigees || [] }, ...actifs],
    missions: contexte.missions || [], absences: contexte.absences || [], habituel: contexte.habituel || null, secteurs: contexte.secteurs || {} });
  const conseil = suggestions.find(x => x.possible);
  const pourquoi = id => suggestions.find(x => x.membre_id === id);
  const n = besoin(m);
  const exigees = m.formations_exigees || [];
  const forme = s => exigees.every(id => (s.formations || []).includes(id));
  const fond = document.createElement("div");
  fond.className = "fenetre-fond";
  fond.innerHTML = `<div class="fenetre carte" role="dialog" aria-modal="true">
    <h2 style="margin-top:0">${tr("Attribuer la mission")}</h2>
    <p class="muet" style="margin:0 0 8px">${esc(rubrique(m.rubrique_id)?.nom || "")} · ${m.creneau ? `${dateLongue(new Date(m.creneau))} · ${heure(new Date(m.creneau).getHours())}` : ""} · ${esc(m.ville)}</p>
    <p class="petit"><b>${tr("Besoin")} : ${n} ${tr(n > 1 ? "Cleaneurs" : "Cleaneur")}</b></p>
    ${exigees.length ? `<p class="petit note alerte">${tr("Formation exigée par la loi")} : <b>${esc(exigees.map(titreModule).join(", "))}</b>. ${tr("Seuls les salariés qui l'ont validée peuvent intervenir.")}</p>` : ""}
    <p class="petit" style="margin:12px 0 4px"><b>${tr("Chef d'équipe")}</b> · ${tr("photo de vérification, trajet, étapes et compte rendu")}</p>
    ${conseil && actifs.length ? `<p class="petit note" style="margin:6px 0">${icone("avis")} ${tr("Suggéré")} : <b>${esc(conseil.prenom)}</b> · ${esc(conseil.raisons.map(trRaison).join(" · "))}</p>` : ""}
    ${[{ membre_id: p.id, prenom: tr("Moi-même"), formations: exigees }, ...actifs].map(s => { const sg = pourquoi(s.membre_id); const ok = forme(s) && sg?.possible !== false;
      const coche = m.chef_id ? m.chef_id === s.membre_id : (conseil ? conseil.membre_id === s.membre_id : p.id === s.membre_id);
      return `<label class="case ${ok ? "" : "desactive"}"><input type="radio" name="chef" value="${esc(s.membre_id)}" ${forme(s) ? "" : "disabled"} ${coche && forme(s) ? "checked" : ""}><span>${esc(s.prenom)} ${esc(s.nom || "")}${sg?.raisons?.length ? ` · <span class="petit ${sg.possible ? "" : "muet"}">${esc(sg.raisons.map(trRaison).join(" · "))}</span>` : ""}${conseil?.membre_id === s.membre_id ? ` <span class="tampon vert">${tr("Suggéré")}</span>` : ""}</span></label>`; }).join("")}
    ${actifs.length ? `<p class="petit" style="margin:12px 0 4px"><b>${tr("Équipiers")}</b></p>
      ${actifs.map(s => `<label class="case ${forme(s) ? "" : "desactive"}"><input type="checkbox" name="equipier" value="${esc(s.membre_id)}" ${forme(s) ? "" : "disabled"} ${(m.equipiers || []).includes(s.membre_id) ? "checked" : ""}><span>${esc(s.prenom)} ${esc(s.nom || "")}${forme(s) ? "" : ` · <span class="petit">${tr("formation manquante")}</span>`}</span></label>`).join("")}`
      : `<p class="petit">${tr("Invitez vos salariés dans l'onglet « Équipe » pour leur attribuer des missions.")}</p>`}
    <p class="erreur" id="erreur-attribution"></p>
    <div class="boutons"><button type="button" class="bouton plein" data-valider>${tr("Attribuer")}</button><button type="button" class="bouton secondaire" data-fermer>${tr("Annuler")}</button></div></div>`;
  document.body.appendChild(fond); traduire(fond);
  const fermer = () => fond.remove();
  fond.querySelector("[data-fermer]").onclick = fermer;
  fond.onclick = e => { if (e.target === fond) fermer(); };
  fond.querySelector("[data-valider]").onclick = async () => {
    const chef = fond.querySelector("[name=chef]:checked")?.value || p.id;
    const equipiers = [...fond.querySelectorAll("[name=equipier]:checked")].map(c => c.value).filter(id => id !== chef);
    const err = fond.querySelector("#erreur-attribution");
    const r = await appel("attribuer_mission", { p_reference: m.reference, p_chef: chef, p_equipiers: equipiers }).catch(() => "erreur");
    if (r === "ok") { fermer(); recharger(); return; }
    err.textContent = tr(r === "formation" ? "Un intervenant choisi n'a pas la formation exigée par la loi pour cette prestation." : r === "statut" ? "La mission a déjà commencé : elle ne peut plus être réattribuée." : r === "membre" ? "Un salarié choisi n'est pas encore vérifié." : "Le service est momentanément indisponible. Réessayez dans quelques minutes.");
  };
}

/* ------------------------------------------------------------------ Salarié : son employeur, sa pièce d'identité */
export function blocSalarie(p) {
  if (!p.employeur_id) return "";
  return `<div id="espace-salarie">${chargeur("Chargement…", { petit: true })}</div>`;
}
export async function brancherSalarie(vue, p, recharger) {
  const boite = vue.querySelector("#espace-salarie");
  if (!boite) return;
  document.body.classList.add("salarie");
  const e = await appel("mon_employeur").catch(() => null);
  if (!boite.isConnected || !e) return;
  const [lib, teinte] = STATUTS_SALARIE[e.statut] || ["", ""];
  boite.innerHTML = `<div class="carte entete-societe"><span class="surtitre">${tr("Mon employeur")}</span>
      <h2 style="margin:6px 0 2px">${esc(e.societe || "")}</h2><p style="margin:0"><span class="tampon ${teinte}">${tr(lib)}</span></p>
      <p class="petit">${tr(e.statut === "ACTIF" ? "Vos missions apparaissent ici dès que votre employeur vous les attribue. Avant la première de la journée : votre photo de vérification." : "Envoyez votre pièce d'identité : Cleaneroo la vérifie, puis votre employeur peut vous attribuer des missions.")}</p>
      ${e.statut === "REFUSE" && e.motif ? `<p class="petit erreur">${esc(e.motif)}</p>` : ""}
      ${e.identite && e.statut !== "REFUSE" ? `<p class="petit">✓ ${tr("Pièce d'identité envoyée")}</p>` : `<label class="bouton">${icone("photo")} ${tr("Envoyer ma pièce d'identité")}<input type="file" accept="image/*,application/pdf" hidden data-identite-salarie></label>
        <p class="erreur" id="erreur-identite"></p>`}
      <p class="petit"><a href="#/formation/socle">${icone("formation")} ${tr("Mes formations")}</a> · ${tr("conseillées par Cleaneroo ; votre employeur peut vous en demander d'autres.")}</p>
      ${e.telephone ? `<p class="petit">${tr("Une question ?")} <a href="tel:${esc(e.telephone)}">${tr("Appeler")} ${esc(e.prenom || "")}</a></p>` : ""}</div>`;
  traduire(boite);
  if (e.statut === "ACTIF") { blocGroupe(boite); blocMaJournee(boite); }
  boite.querySelector("[data-identite-salarie]")?.addEventListener("change", async ev => {
    const fichier = ev.target.files?.[0]; if (!fichier) return;
    try { analyserDocument(await deposerDocument("identite", fichier)); recharger(); }
    catch { boite.querySelector("#erreur-identite").textContent = tr("Le document n'a pas pu être envoyé. Réessayez."); }
  });
}

/* ------------------------------------------------------------------ Contrôle interne des missions (24/12/2026, controler_mission)
 * Le chef d'équipe (missions de son groupe) ou le gérant relit le compte rendu (photos avant / après, tâches) et coche les points.
 * Contrôle interne à l'entreprise : le client n'en est pas informé, rien n'est bloqué ni retenu. */
function blocControles(liste, qui) {
  const titre = `<h3 class="sous-titre-societe">${tr("Contrôle des missions (14 derniers jours)")}</h3>`;
  if (!liste?.length) return `${titre}<p class="muet">${tr(qui === "chef" ? "Aucune mission terminée par votre groupe ces 14 derniers jours." : "Aucune mission terminée ces 14 derniers jours.")}</p>`;
  const faits = liste.filter(m => m.controle).length;
  return `${titre}<p class="petit" style="margin-top:0">${remplir(tr("{f} sur {n} contrôlées. Relisez le compte rendu et ses photos, puis cochez ce qui est conforme."), { f: faits, n: liste.length })}</p>
    ${liste.map(m => `<div class="carte ligne-compte mission-societe">${icone(m.controle ? (m.controle.resultat === "conforme" ? "valide" : "alerte") : "photo", { tuile: true })}<div class="corps">
      <div class="haut"><h3>${esc(rubrique(m.rubrique_id)?.nom || "")}</h3><span class="tampon ${m.controle ? (m.controle.resultat === "conforme" ? "vert" : "rouge") : "gris"}">${tr(m.controle ? (m.controle.resultat === "conforme" ? "Conforme" : "À reprendre") : "À contrôler")}</span></div>
      <p class="muet">${m.creneau ? esc(dateLongue(new Date(m.creneau))) : ""} · ${esc(m.ville || "")} · ${esc([m.chef_prenom, ...(m.equipiers_prenoms || [])].filter(Boolean).join(", "))}</p>
      ${m.controle?.commentaire ? `<p class="petit">« ${esc(m.controle.commentaire)} » · ${esc(m.controle.controleur || "")}</p>` : ""}</div>
      <button type="button" class="bouton petit ${m.controle ? "secondaire" : ""}" data-controler="${esc(m.reference)}">${tr(m.controle ? "Revoir" : "Contrôler")}</button></div>`).join("")}`;
}
function brancherControles(boite, liste, apres) {
  boite.querySelectorAll("[data-controler]").forEach(b => b.onclick = () => fenetreControle(liste.find(m => m.reference === b.dataset.controler), apres));
}
async function fenetreControle(m, apres) {
  if (!m) return;
  const lien = async chemin => chemin ? (await supabase.storage.from("photos-controles").createSignedUrl(chemin, 3600).catch(() => ({})))?.data?.signedUrl || "" : "";
  const fond = document.createElement("div");
  fond.className = "fenetre-fond";
  fond.innerHTML = `<div class="fenetre carte" role="dialog" aria-modal="true"><h2 style="margin-top:0">${tr("Contrôle de la mission")}</h2>
    <p class="muet">${esc(rubrique(m.rubrique_id)?.nom || "")} · ${m.creneau ? esc(dateLongue(new Date(m.creneau))) : ""} · ${esc(m.ville || "")}</p>
    <div data-pieces-controle>${chargeur("Chargement des photos…", { petit: true })}</div>
    <p class="petit" style="margin:12px 0 4px"><b>${tr("Points vérifiés")}</b></p>
    ${POINTS_CONTROLE.map(([id, lib]) => `<label class="case"><input type="checkbox" name="point" value="${id}" ${m.controle?.points?.[id] ? "checked" : ""}><span>${tr(lib)}</span></label>`).join("")}
    <label class="champ">${tr("Commentaire pour l'équipe (facultatif)")}<textarea name="commentaire" maxlength="1000" rows="2">${esc(m.controle?.commentaire || "")}</textarea></label>
    <p class="petit muet">${tr("Contrôle interne à votre entreprise : le client n'en est pas informé.")}</p>
    <p class="erreur" id="erreur-controle"></p>
    <div class="boutons"><button type="button" class="bouton plein" data-resultat="conforme">${tr("Conforme")}</button><button type="button" class="bouton secondaire" data-resultat="a_reprendre">${tr("À reprendre")}</button><button type="button" class="bouton secondaire" data-fermer>${tr("Annuler")}</button></div></div>`;
  document.body.appendChild(fond); traduire(fond);
  const fermer = () => fond.remove();
  fond.querySelector("[data-fermer]").onclick = fermer;
  fond.onclick = e => { if (e.target === fond) fermer(); };
  const lignes = await Promise.all((m.pieces || []).map(async x => { const t = x.taches || [], [av, ap] = await Promise.all([lien(x.photo_avant), lien(x.photo_apres)]);
    return `<div class="piece-cr"><b>${esc(tr(x.nom || ""))}</b> <span class="muet">· ${t.filter(y => y.fait).length}/${t.length} ${tr("tâches")}</span>
      <div class="photos-cr">${[[av, "Avant"], [ap, "Après"]].filter(([u]) => u).map(([u, n]) => `<figure><img src="${esc(u)}" alt="${esc(tr(n))}" loading="lazy"><figcaption>${tr(n)}</figcaption></figure>`).join("")}</div>
      ${x.justification ? `<p class="petit muet">« ${esc(x.justification)} »</p>` : ""}</div>`; }));
  const zone = fond.querySelector("[data-pieces-controle]");
  if (zone) zone.innerHTML = lignes.join("") || `<p class="petit muet">${tr("Aucune pièce enregistrée pour cette mission.")}</p>`;
  fond.querySelectorAll("[data-resultat]").forEach(b => b.onclick = async () => {
    const points = Object.fromEntries([...fond.querySelectorAll("[name=point]")].map(c => [c.value, c.checked]));
    const r = await appel("controler_mission", { p_reference: m.reference, p_points: points, p_resultat: b.dataset.resultat, p_commentaire: fond.querySelector("[name=commentaire]").value }).catch(() => "erreur");
    if (r === "ok") { fermer(); apres(); return; }
    fond.querySelector("#erreur-controle").textContent = tr("Le service est momentanément indisponible. Réessayez dans quelques minutes.");
  });
}

/* ------------------------------------------------------------------ « Ma journée » d'un intervenant (24/12/2026, ma_journee_salarie)
 * Ses missions du jour dans l'ordre : heure, adresse, itinéraire, accès, équipe. Jamais de prix. Les étapes (J'arrive, compte rendu)
 * se font sur la fiche de la mission, dans « Missions ». Plus : formations proposées par l'employeur, signaler un produit presque vide. */
async function blocMaJournee(boite) {
  const [jour, proposees, stock, catalogue] = await Promise.all([appel("ma_journee_salarie").catch(() => null), appel("mes_formations_proposees").catch(() => []),
    appel("stock_equipe").catch(() => []), chargerFormations().catch(() => [])]);
  if (!boite.isConnected) return;
  const zone = document.createElement("div");
  zone.className = "carte ma-journee";
  const missions = jour || [];
  const accesTexte = m => { const a = m.acces || {};
    return m.accueil === "BOITE" ? `${tr("Boîte à clés :")} ${esc(a.emplacement || "")}${a.code ? ` · ${tr("Code :")} ${esc(a.code)}` : ""}`
      : m.accueil === "TIERS" ? `${tr("Accueil par :")} ${esc(a.nom || "")}` : m.accueil === "AUTONOME" ? `${tr("Accès autonome :")} ${esc(a.code || "")}` : tr("Le client sera présent."); };
  zone.innerHTML = `<span class="surtitre">${esc(majuscule(new Date().toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" })))}</span>
    <h3 style="margin:6px 0 8px">${tr("Ma journée")} (${missions.length})</h3>
    ${missions.map((m, i) => `<div class="etape-journee"><span class="numero-etape">${i + 1}</span><div class="corps">
        <div class="haut"><b>${m.creneau ? heure(new Date(m.creneau).getHours()) : ""} · ${esc(rubrique(m.rubrique_id)?.nom || "")}</b><span class="tampon ${["A_VALIDER", "TERMINEE"].includes(m.statut) ? "vert" : ""}">${tr(ETATS[m.statut] || m.statut)}</span></div>
        <p style="margin:2px 0">${esc(m.rue || "")}, ${esc(m.code_postal || "")} ${esc(m.ville || "")}${m.duree_min ? ` · ${duree(m.duree_min)}` : ""}</p>
        <p class="petit" style="margin:2px 0">${icone("cle")} ${accesTexte(m)}</p>
        ${m.remarque ? `<p class="petit" style="margin:2px 0">${icone("message")} ${esc(m.remarque)}</p>` : ""}
        <p class="petit muet" style="margin:2px 0">${tr(m.role === "chef" ? "Vous êtes chef d'équipe" : "Équipier")}${m.role === "chef" ? (m.equipiers_prenoms?.length ? ` · ${tr("avec")} ${esc(m.equipiers_prenoms.join(", "))}` : "") : ` · ${tr("Chef")} : ${esc(m.chef_prenom || "")}`}</p>
        ${["CONFIRMEE", "EN_ROUTE", "SUR_PLACE", "EN_COURS"].includes(m.statut) ? `<div class="boutons" style="margin-top:6px">${boutonGuidage({ rue: m.rue, cp: m.code_postal, ville: m.ville, ...(Number.isFinite(m.lat) && Number.isFinite(m.lon) ? { lat: m.lat, lon: m.lon } : {}) }, { classe: "bouton secondaire petit" })}
          ${m.role === "chef" ? `<a class="bouton plein petit" href="#mes-missions-a-venir" data-ouvrir-mission="${esc(m.reference)}">${tr("Ouvrir la mission")}</a>` : ""}</div>` : ""}</div></div>`).join("")
      || `<p class="muet">${tr("Aucune mission aujourd'hui.")}</p>`}
    ${(proposees || []).length ? `<p class="petit" style="margin:12px 0 4px"><b>${icone("formation")} ${tr("Formations proposées par votre employeur")}</b></p>
      ${proposees.map(f => { const mod = catalogue.find(x => x.id === f.module); return `<p class="petit" style="margin:2px 0"><a href="#/formation/${esc(f.module)}">${esc(mod ? textes(mod).titre : f.module)}</a></p>`; }).join("")}` : ""}
    ${(stock || []).length ? `<p class="petit" style="margin:12px 0 4px"><b>${icone("stock")} ${tr("Un produit presque vide ?")}</b></p>
      <div class="boutons"><select data-stock-signal><option value="">${tr("Choisir l'article")}</option>${stock.map(a => `<option value="${esc(a.id)}">${esc(a.nom)}${a.bas ? ` (${tr("déjà bas")})` : ""}</option>`).join("")}</select>
        <button type="button" class="bouton secondaire petit" data-signaler-stock>${tr("Prévenir mon employeur")}</button></div>` : ""}`;
  traduire(zone);
  boite.after(zone);
  zone.querySelector("[data-signaler-stock]")?.addEventListener("click", async ev => {
    const id = zone.querySelector("[data-stock-signal]").value; if (!id) return;
    const r = await appel("signaler_stock", { p_id: id }).catch(() => "erreur");
    alerteDiscrete(ev.target, tr(r === "ok" ? "Votre employeur est prévenu." : r === "deja" ? "Déjà signalé aujourd'hui." : "Le service est momentanément indisponible. Réessayez dans quelques minutes."));
  });
  zone.querySelectorAll("[data-ouvrir-mission]").forEach(a => a.onclick = () => setTimeout(() => document.querySelector(`[data-mission="${CSS.escape(a.dataset.ouvrirMission)}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 150));
}

/* ------------------------------------------------------------------ Chef d'équipe : son groupe (24/12/2026, mon_groupe)
 * Planning du groupe sur 7 jours et missions des 14 prochains jours ; il peut réaffecter une mission confirmée entre les membres
 * de son groupe. Jamais de prix ni de chiffre d'affaires. Le gérant est prévenu de chaque réaffectation. */
async function blocGroupe(boite) {
  const g = await appel("mon_groupe").catch(() => null);
  if (!g || !boite.isConnected) return;
  const membres = g.membres || [], missions = g.missions || [], absences = g.absences || [];
  const nom = id => membres.find(m => m.membre_id === id)?.prenom || "";
  const auj = new Date(); auj.setHours(0, 0, 0, 0);
  const jours = [...Array(7)].map((_, i) => plusJours(auj, i));
  const zone = document.createElement("div");
  zone.className = "carte groupe-chef";
  const dessiner = () => {
    zone.innerHTML = `<span class="surtitre">${tr("Chef d'équipe")}</span><h3 style="margin:6px 0 4px">${tr("Mon groupe")} (${membres.length})</h3>
      <div class="planning-societe"><table><thead><tr><th></th>${jours.map(j => `<th>${esc(j.toLocaleDateString(LOCALE, { weekday: "short", day: "numeric" }))}</th>`).join("")}</tr></thead>
      <tbody>${membres.map(m => `<tr><th>${esc(m.prenom)}</th>${jours.map(j => { const a = absenceDe(m.membre_id, iso(j), absences);
        const ms = missions.filter(x => x.creneau && iso(new Date(x.creneau)) === iso(j) && (x.chef_id === m.membre_id || (x.equipiers || []).includes(m.membre_id)));
        return `<td${a ? ' class="absent-societe"' : ""}>${a ? `<span class="tampon gris">${tr(a.type === "conge" ? "Congé" : "Absent")}</span>` : ""}${ms.map(x => `<span class="creneau-societe ${x.chef_id === m.membre_id ? "chef" : ""}" title="${esc(rubrique(x.rubrique_id)?.nom || "")} · ${esc(x.ville || "")}">${heure(new Date(x.creneau).getHours())}</span>`).join("")}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>
      <h3 class="sous-titre-societe">${tr("Missions du groupe")}</h3>
      ${missions.map(x => `<div class="carte ligne-compte mission-societe">${icone(rubrique(x.rubrique_id)?.icone || "termine", { tuile: true })}<div class="corps">
          <div class="haut"><h3>${esc(rubrique(x.rubrique_id)?.nom || "")}</h3><span class="tampon">${tr(ETATS[x.statut] || x.statut)}</span></div>
          <p class="muet">${x.creneau ? `${esc(dateLongue(new Date(x.creneau)))} · ${heure(new Date(x.creneau).getHours())}` : ""} · ${esc(x.ville || "")}</p>
          <p class="petit">${icone("cleaneurs")} ${esc(nom(x.chef_id) || tr("Hors groupe"))}${(x.equipiers || []).length ? ` + ${esc(x.equipiers.map(nom).filter(Boolean).join(", "))}` : ""}</p></div>
          ${x.statut === "CONFIRMEE" ? `<button type="button" class="bouton petit" data-reaffecter="${esc(x.reference)}">${tr("Réaffecter")}</button>` : ""}</div>`).join("")
        || `<p class="muet">${tr("Aucune mission pour le groupe dans les 14 prochains jours.")}</p>`}`;
    traduire(zone);
    appel("missions_a_controler").then(liste => { if (!zone.isConnected) return; const c = document.createElement("div"); c.innerHTML = blocControles(liste, "chef"); traduire(c); zone.appendChild(c);
      brancherControles(c, liste, () => { c.remove(); dessiner(); }); }).catch(() => {});
    zone.querySelectorAll("[data-reaffecter]").forEach(b => b.onclick = () => reaffecter(missions.find(x => x.reference === b.dataset.reaffecter)));
  };
  const reaffecter = m => {
    const exigees = m.formations_exigees || [];
    const forme = id => exigees.every(f => ((g.formations || {})[id] || []).includes(f));
    const sugg = suggererIntervenants({ mission: m, candidats: membres.map(x => ({ ...x, formations: (g.formations || {})[x.membre_id] || [] })), missions, absences });
    const pourquoi = id => sugg.find(x => x.membre_id === id);
    const fond = document.createElement("div");
    fond.className = "fenetre-fond";
    fond.innerHTML = `<div class="fenetre carte" role="dialog" aria-modal="true"><h2 style="margin-top:0">${tr("Réaffecter la mission")}</h2>
      <p class="muet">${esc(rubrique(m.rubrique_id)?.nom || "")} · ${m.creneau ? `${esc(dateLongue(new Date(m.creneau)))} · ${heure(new Date(m.creneau).getHours())}` : ""} · ${esc(m.ville || "")}</p>
      <p class="petit" style="margin:12px 0 4px"><b>${tr("Chef de la mission")}</b></p>
      ${membres.map(x => { const sg = pourquoi(x.membre_id); return `<label class="case ${forme(x.membre_id) && sg?.possible !== false ? "" : "desactive"}"><input type="radio" name="chef" value="${esc(x.membre_id)}" ${forme(x.membre_id) ? "" : "disabled"} ${m.chef_id === x.membre_id ? "checked" : ""}>
        <span>${esc(x.prenom)}${sg?.raisons?.length ? ` · <span class="petit">${esc(sg.raisons.map(trRaison).join(" · "))}</span>` : ""}</span></label>`; }).join("")}
      <p class="petit" style="margin:12px 0 4px"><b>${tr("Équipiers")}</b></p>
      ${membres.map(x => `<label class="case ${forme(x.membre_id) ? "" : "desactive"}"><input type="checkbox" name="equipier" value="${esc(x.membre_id)}" ${forme(x.membre_id) ? "" : "disabled"} ${(m.equipiers || []).includes(x.membre_id) ? "checked" : ""}><span>${esc(x.prenom)}</span></label>`).join("")}
      <p class="erreur" id="erreur-reaffecter"></p>
      <div class="boutons"><button type="button" class="bouton plein" data-valider>${tr("Réaffecter")}</button><button type="button" class="bouton secondaire" data-fermer>${tr("Annuler")}</button></div></div>`;
    document.body.appendChild(fond); traduire(fond);
    const fermer = () => fond.remove();
    fond.querySelector("[data-fermer]").onclick = fermer;
    fond.onclick = ev => { if (ev.target === fond) fermer(); };
    fond.querySelector("[data-valider]").onclick = async () => {
      const chef = fond.querySelector("[name=chef]:checked")?.value;
      const err = fond.querySelector("#erreur-reaffecter");
      if (!chef) { err.textContent = tr("Choisissez le chef de la mission."); return; }
      const eq = [...fond.querySelectorAll("[name=equipier]:checked")].map(c => c.value).filter(id => id !== chef);
      const r = await appel("reaffecter_groupe", { p_reference: m.reference, p_chef: chef, p_equipiers: eq }).catch(() => "erreur");
      if (r === "ok") { fermer(); const n = await appel("mon_groupe").catch(() => null); if (n) { missions.splice(0, missions.length, ...(n.missions || [])); } dessiner(); return; }
      err.textContent = tr(r === "formation" ? "Un intervenant choisi n'a pas la formation exigée par la loi pour cette prestation." : r === "statut" ? "La mission a déjà commencé : elle ne peut plus être réattribuée."
        : "Le service est momentanément indisponible. Réessayez dans quelques minutes.");
    };
  };
  dessiner();
  boite.after(zone);
}

/* ------------------------------------------------------------------ Page « Rejoindre l'équipe » (lien d'invitation) */
export const CLE_CODE_EQUIPE = "cleaneroo-code-equipe";
export async function pageRejoindre(vue, code, connecte) {
  const inv = await supabase.rpc("invitation_salarie", { p_code: code }).then(r => r.data, () => null);
  // 28/12/2026 (compte client de test devenu « Salarié d'entreprise ») : on montre avec quel compte on rejoint, et on prévient
  // qu'un compte client deviendrait un compte Cleaner salarié. Rejoindre se fait toujours par un clic, jamais tout seul.
  const moi = connecte ? await supabase.from("profils").select("email, role, espace").eq("id", (await supabase.auth.getUser()).data?.user?.id || "").maybeSingle().then(r => r.data, () => null) : null;
  const client = moi && moi.role === "client";
  vue.innerHTML = `<section class="bloc"><div class="etroit">
    ${inv ? `<h1>${tr("Rejoindre l'équipe")} ${esc(inv.societe)}</h1>
      <p class="muet">${tr("Bonjour")} ${esc(inv.prenom)}, ${esc(inv.societe)} ${tr("vous invite à intervenir avec Cleaneroo : vos missions, votre photo de vérification du jour, le trajet et le compte rendu, depuis votre téléphone.")}</p>
      <ol class="petit"><li>${tr("Créez votre accès (ou connectez-vous)")}</li><li>${tr("Envoyez votre pièce d'identité")}</li><li>${tr("Votre employeur vous attribue vos missions")}</li></ol>
      ${moi ? `<p class="petit">${tr("Compte connecté :")} <b>${esc(moi.email)}</b></p>` : ""}
      ${client ? `<p class="avertissement">${tr("Ce compte est un compte client. En rejoignant l'équipe, il deviendra un compte Cleaner salarié. Pour garder votre compte client, déconnectez-vous et créez un accès avec une autre adresse e-mail.")}</p>` : ""}
      ${connecte ? `<button type="button" class="bouton plein" data-rejoindre>${tr(client ? "Rejoindre quand même avec ce compte" : "Rejoindre l'équipe")}</button>`
        : `<a class="bouton plein" href="#/compte/salarie" data-garder-code>${tr("Créer mon accès")}</a> <a class="bouton secondaire" href="#/compte" data-garder-code>${tr("J'ai déjà un compte")}</a>`}
      <p class="erreur" id="erreur-rejoindre"></p>`
    : `<h1>${tr("Lien d'invitation non valable")}</h1><p class="muet">${tr("Ce lien a expiré ou a été retiré. Demandez un nouveau lien à votre employeur.")}</p>`}
  </div></section>`;
  traduire(vue);
  vue.querySelectorAll("[data-garder-code]").forEach(a => a.addEventListener("click", () => { try { localStorage.setItem(CLE_CODE_EQUIPE, JSON.stringify({ code, le: Date.now() })); } catch { /* rien */ } }));
  vue.querySelector("[data-rejoindre]")?.addEventListener("click", async () => {
    const r = await appel("rejoindre_equipe", { p_code: code }).catch(() => "erreur");
    if (r === "ok") { try { localStorage.removeItem(CLE_CODE_EQUIPE); } catch { /* rien */ } location.hash = "#/compte/cleaneur"; return; }
    vue.querySelector("#erreur-rejoindre").textContent = tr(r === "independant" ? "Votre compte est celui d'un Cleaneur indépendant : utilisez un autre compte pour rejoindre une équipe."
      : r === "code" ? "Ce lien a expiré ou a été retiré. Demandez un nouveau lien à votre employeur." : "Le service est momentanément indisponible. Réessayez dans quelques minutes.");
  });
}
/** Lien d'invitation gardé avant la connexion (fonction pure, testée) : valable 2 heures ; l'ancien format (code seul, sans date) n'est plus utilisé. */
export function codeEquipeValable(brut, maintenant = Date.now()) {
  try { const v = JSON.parse(brut); return v && typeof v.code === "string" && maintenant - Number(v.le) < 2 * 3600e3 ? v.code : null; } catch { return null; }
}
/** Après la connexion : un lien d'invitation gardé ramène à la page d'invitation, où la personne confirme d'un clic.
 * Jusqu'au 28/12/2026 il était utilisé tout seul, et sans date : un compte client de test, connecté plus tard sur le même téléphone,
 * a ainsi été transformé en « Salarié d'entreprise ». Renvoie le lien vers la page d'invitation, ou null. */
export function utiliserCodeEquipeGarde() {
  let brut = null; try { brut = localStorage.getItem(CLE_CODE_EQUIPE); localStorage.removeItem(CLE_CODE_EQUIPE); } catch { /* rien */ }
  const code = brut && codeEquipeValable(brut);
  return code ? `#/rejoindre/${encodeURIComponent(code)}` : null;
}
