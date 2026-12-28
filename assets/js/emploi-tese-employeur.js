// Embauche TESE (17/12/2026, décisions de Michael) : écrans propres au TESE, branchés dans le parcours emploi
// (emploi-cesu-parcours.js pour l'employeur, emploi-cesu.js pour le salarié). Mêmes étapes que le CESU ; ce qui change :
// CDD saisonnier ou CDI à temps partiel, convention indiquée par le pro, salaire en BRUT horaire (minimum : le SMIC),
// frais de 79 € HT par Cleaner recruté (à la signature) puis 3 € HT par heure confirmée. Tous les contrôles sont refaits par
// le serveur (outils/base-tese-embauche.sql). Cleaneroo met en relation et n'est jamais employeur.
import { sansSiretAbsent, SANS_SIRET_ABSENT } from "./territoires.js";
import { REGLES, euros } from "./regles.js";
import { tr, LOCALE } from "./langue.js";
import { esc } from "./commun.js";
import { CESU_TACHES, CESU_JOURS, CESU_MOMENTS } from "./cesu.js";
import { tvaFrais } from "./territoires.js";

export const CONVENTIONS = [["HCR", "Hôtels, cafés, restaurants (IDCC 1979)"], ["HPA", "Hôtellerie de plein air (IDCC 1631)"],
  ["IMMOBILIER", "Immobilier (IDCC 1527)"], ["AUTRE", "Une autre convention"]];
export const TYPES = { CDD_SAISONNIER: "CDD saisonnier", CDI_PARTIEL: "CDI à temps partiel" };
export const MESSAGES_TESE = {
  entreprise: "Indiquez le nom de l'établissement et son SIRET (14 chiffres).", type_contrat: "Choisissez le type de contrat.",
  temps_partiel: "Un CDI à temps partiel fait moins de 35 h par semaine.", dates: "Indiquez les dates de la saison : la fin après le début, 9 mois au plus.",
  derogation: "Choisissez le motif de votre demande pour une durée de moins de 24 heures par semaine.", motif: "Choisissez le motif de votre demande.",
  convention: "Choisissez la convention collective de l'établissement.", tese: "Pour répondre, activez d'abord « employeurs professionnels (TESE) » dans votre espace.",
  age: "Le TESE est réservé aux 18 ans et plus.", essai: "Période d'essai trop longue pour ce contrat.",
  territoire: "Le TESE n'est pas disponible dans ce territoire (Mayotte, Saint-Barthélemy, Saint-Pierre-et-Miquelon).",
  retard_salaire: "Un salaire est signalé non reçu par votre salarié(e) : vos nouvelles offres sont suspendues jusqu'à sa confirmation.", sous_plancher: "Le salaire brut est inférieur au SMIC.", heures: "Entre 1 h et 35 h par semaine.", trop_offres: "Dix offres au plus en même temps.",
};
const heures = min => { const h = Math.floor(min / 60), m = Math.round(min % 60); return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`; };
const aujourdhui = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const dateCourte = d => new Date(d + "T12:00:00").toLocaleDateString(LOCALE || "fr-FR", { day: "numeric", month: "long", year: "numeric" });
// TVA des frais selon le lieu de travail (17/12/2026) : 20 % en métropole, 8,5 % Guadeloupe, Martinique, Réunion, aucune en Guyane,
// à Mayotte, Saint-Barthélemy et Saint-Martin (REGLES.OUTRE_MER). Le prix TESE est fixé hors taxes.
const tvaPm = cp => (/^\d{5}$/.test(cp || "") ? tvaFrais(cp).pm : REGLES.TVA_METROPOLE_PM);
const ttc = (ht, cp) => Math.round(ht * (1000 + tvaPm(cp)) / 1000);
const avecTva = (ht, cp) => tvaPm(cp) ? `${euros(ht)} ${tr("HT")} (${euros(ttc(ht, cp))} ${tr("TTC")})` : `${euros(ht)} (${tr("pas de TVA dans ce territoire")})`;
export const fraisMerTexte = (cp = "") => avecTva(REGLES.TESE_FRAIS_MER_HT_C, cp);
export const fraisHeureTexte = (cp = "") => avecTva(REGLES.TESE_FRAIS_SERVICE_HEURE_HT_C, cp);
export const conventionTexte = o => o.convention === "AUTRE" ? (o.convention_autre || tr("Autre convention")) : tr((CONVENTIONS.find(x => x[0] === o.convention) || [, ""])[1]);
export const estTese = x => x?.dispositif === "TESE";
/** « CDD saisonnier jusqu'au 30 septembre 2027 » ou « CDI à temps partiel ». */
export const contratTexte = x => `${tr(TYPES[x.type_contrat] || "")}${x.type_contrat === "CDD_SAISONNIER" && (x.date_fin || x.fin_souhaitee) ? ` ${tr("jusqu'au")} ${dateCourte(x.date_fin || x.fin_souhaitee)}` : ""}`;
const options = (min, max, pas, sel) => { let h = ""; for (let m = min; m <= max; m += pas) h += `<option value="${m}"${m === sel ? " selected" : ""}>${heures(m)}</option>`; return h; };

/* ------------------------------------------------------------------ employeur : publier une offre */

export function formulaireOffreTese(smicC) {
  return `<form class="carte cesu-form-offre" data-offre-tese data-zone novalidate>
    <p class="petit">${tr("Pour un hôtel, un camping, une conciergerie ou une entreprise : vous employez le Cleaner et le déclarez avec le TESE de l'Urssaf, qui établit le bulletin de salaire.")}</p>
    <div class="cesu-deux"><label class="champ"><span>${tr("Nom de l'établissement")}</span><input name="nom" maxlength="120" autocomplete="organization" required></label>
      <label class="champ"><span>${tr("SIRET de l'établissement")}</span><input name="siret" inputmode="numeric" maxlength="17" required></label></div>
    <div class="cesu-deux"><label class="champ"><span>${tr("Code postal du lieu de travail")}</span><input name="cp" inputmode="numeric" maxlength="5" required></label>
      <label class="champ"><span>${tr("Ville")}</span><input name="ville" maxlength="100" required></label></div>
    <fieldset><legend>${tr("Type de contrat")}</legend>
      <label class="case"><input type="radio" name="type" value="CDD_SAISONNIER" checked> <span>${tr("CDD saisonnier")}</span></label>
      <label class="case"><input type="radio" name="type" value="CDI_PARTIEL"> <span>${tr("CDI à temps partiel")}</span></label></fieldset>
    <div class="cesu-deux"><label class="champ"><span>${tr("Début")}</span><input type="date" name="debut" min="${aujourdhui()}"></label>
      <label class="champ" data-fin><span>${tr("Fin de la saison")}</span><input type="date" name="fin" min="${aujourdhui()}"></label></div>
    <label class="champ"><span>${tr("Convention collective de l'établissement")}</span><select name="convention">${CONVENTIONS.map(([v, l]) => `<option value="${v}">${tr(l)}</option>`).join("")}</select></label>
    <label class="champ" data-conv-autre style="display:none"><span>${tr("Nom de la convention (avec son numéro IDCC si vous le connaissez)")}</span><input name="conv_autre" maxlength="120"></label>
    <p class="petit muet">${tr("La convention figure sur les bulletins de salaire de vos salariés. Sa grille de salaires peut fixer un minimum plus haut que le SMIC : vous restez responsable de l'appliquer.")}</p>
    <div class="cesu-deux"><label class="champ"><span>${tr("Heures par semaine")}</span><select name="minutes">${options(60, 2100, 30, 600)}</select></label>
      <label class="champ"><span>${tr("Salaire brut par heure")}</span><input type="number" name="salaire" step="0.01" min="${(smicC / 100).toFixed(2)}" value="${(smicC / 100).toFixed(2)}"></label></div>
    <p class="petit muet">${tr("Minimum : le SMIC,")} ${euros(smicC)} ${tr("brut par heure. Les congés payés sont gérés avec le TESE.")}</p>
    <fieldset><legend>${tr("Jours et moments possibles")}</legend><div class="cesu-grille-creneaux">${CESU_JOURS.map(([j, nom]) => `<div><b>${tr(nom)}</b>${CESU_MOMENTS.map(([m, l]) =>
      `<label class="case"><input type="checkbox" name="cr" value="${j}:${m}"> <span>${tr(l)}</span></label>`).join("")}</div>`).join("")}</div></fieldset>
    <fieldset><legend>${tr("Tâches")}</legend><div class="cesu-taches">${CESU_TACHES.map(([v, l]) => `<label class="case"><input type="checkbox" name="tache" value="${v}"> <span>${tr(l)}</span></label>`).join("")}</div></fieldset>
    <label class="champ"><span>${tr("Remarques (facultatif)")}</span><textarea name="remarques" maxlength="300" rows="2"></textarea></label>
    <div class="carte cesu-estimation" data-estimation-tese></div>
    <p class="erreur" data-erreur hidden></p><button type="submit" class="bouton plein">${tr("Publier l'offre")}</button></form>`;
}

export function brancherOffreTese(vue, { agir, rpc, recharger, chercherAdresse, traduire }) {
  const f = vue.querySelector("[data-offre-tese]");
  if (!f) return;
  const maj = () => {
    const cdd = f.type.value === "CDD_SAISONNIER";
    f.querySelector("[data-fin]").style.display = cdd ? "" : "none";
    f.querySelector("[data-conv-autre]").style.display = f.convention.value === "AUTRE" ? "" : "none";
    const min = Number(f.minutes.value), brut = Math.round(Number(f.salaire.value) * 100) || 0;
    const semaines = cdd && f.debut.value && f.fin.value ? Math.max(1, Math.round((new Date(f.fin.value) - new Date(f.debut.value)) / (7 * 864e5))) : null;
    const fraisSemaine = Math.round(REGLES.TESE_FRAIS_SERVICE_HEURE_HT_C * min / 60);
    f.querySelector("[data-estimation-tese]").innerHTML = `<b>${tr("Ce que coûte Cleaneroo")}</b>
      <div class="cesu-mois-grille"><div><span class="petit">${tr("Salaire brut par semaine")}</span><b>${euros(Math.round(brut * min / 60))}</b></div>
      <div><span class="petit">${tr("Mise en relation, à la signature")}</span><b>${euros(REGLES.TESE_FRAIS_MER_HT_C)} ${tr("HT")}</b></div>
      <div><span class="petit">${tr("Frais de service par semaine")}</span><b>${euros(fraisSemaine)} ${tr("HT")}</b></div>
      ${semaines ? `<div><span class="petit">${tr("Frais Cleaneroo sur la saison")} (${semaines} ${tr("sem.")})</span><b>${euros(REGLES.TESE_FRAIS_MER_HT_C + fraisSemaine * semaines)} ${tr("HT")}</b></div>` : ""}</div>
      <p class="petit muet">${tr("Les cotisations patronales s'ajoutent au salaire brut ; elles sont calculées par l'Urssaf avec le TESE et dépendent de votre établissement. Cleaneroo ne les estime pas.")} ${tvaPm(f.cp.value) ? `${tr("TVA en sus sur les frais Cleaneroo :")} ${(tvaPm(f.cp.value) / 10).toLocaleString(LOCALE || "fr-FR")} %.` : tr("Pas de TVA sur les frais Cleaneroo dans ce territoire.")}</p>`;
    if (traduire) traduire(f.querySelector("[data-estimation-tese]"));
  };
  f.oninput = maj; f.onchange = maj; maj();
  f.cp.addEventListener("input", () => { f.cp.value = f.cp.value.replace(/\D/g, "").slice(0, 5); });
  f.onsubmit = async e => {
    e.preventDefault();
    const b = f.querySelector("button[type=submit]"), err = f.querySelector("[data-erreur]"), cp = f.cp.value.trim(), ville = f.ville.value.trim();
    const creneaux = {};
    f.querySelectorAll("[name=cr]:checked").forEach(x => { const [j, m] = x.value.split(":"); (creneaux[j] ||= []).push(m); });
    const stop = t => { err.hidden = false; err.textContent = tr(t); };
    if (!f.nom.value.trim() || !/^\d{14}$/.test(f.siret.value.replace(/\s/g, ""))) return stop(MESSAGES_TESE.entreprise);
    if (!/^\d{5}$/.test(cp) || !ville) return stop("Indiquez le code postal et la ville du lieu de travail.");
    if (sansSiretAbsent(cp)) return stop(SANS_SIRET_ABSENT);   // 26/12/2026 : fiche du territoire
    if (!Object.keys(creneaux).length) return stop("Cochez au moins un jour et un moment.");
    const pos = await chercherAdresse(`${cp} ${ville}`, cp).catch(() => null);
    agir(b, () => rpc("tese_publier_offre", { p: { entreprise_nom: f.nom.value.trim(), entreprise_siret: f.siret.value.replace(/\s/g, ""),
      code_postal: cp, ville: pos?.ville || ville, lat: pos?.lat ?? null, lon: pos?.lon ?? null, type_contrat: f.type.value,
      debut_souhaite: f.debut.value || null, fin_souhaitee: f.type.value === "CDD_SAISONNIER" ? f.fin.value || null : null,
      convention: f.convention.value, convention_autre: f.conv_autre.value.trim(), minutes_semaine: Number(f.minutes.value), creneaux,
      taches: [...f.querySelectorAll("[name=tache]:checked")].map(x => x.value), remarques: f.remarques.value.trim(),
      salaire_propose_c: Math.round(Number(f.salaire.value) * 100) } }), recharger);
  };
}

/* ------------------------------------------------------------------ employeur : proposer le contrat TESE */

/** Période d'essai maximale (jours) selon le Code du travail ; la convention peut prévoir moins. */
export function essaiMaxJours(type, debut, fin) {
  if (type !== "CDD_SAISONNIER") return 60;
  if (!debut || !fin) return 14;
  const jours = Math.round((new Date(fin) - new Date(debut)) / 864e5) + 1;
  return Math.min(jours <= 183 ? 14 : 30, Math.max(1, Math.ceil(jours / 7)));
}

export function formContratTese(o, k, ligne) {
  const cdd = o.type_contrat === "CDD_SAISONNIER";
  return `<div class="cesu-sous-form" data-tese-contrat data-type="${esc(o.type_contrat)}">
    <p><b>${contratTexte(o)}</b> · ${esc(o.entreprise_nom || "")} · ${conventionTexte(o)}</p>
    <label class="champ"><span>${tr("Adresse du lieu de travail")}</span><input data-adr maxlength="300" placeholder="${esc(o.code_postal + " " + o.ville)}"></label>
    <div class="cesu-deux"><label class="champ"><span>${tr("Date de début")}</span><input type="date" data-debut min="${aujourdhui()}" value="${esc(o.debut_souhaite || "")}"></label>
      ${cdd ? `<label class="champ"><span>${tr("Date de fin (fin de la saison)")}</span><input type="date" data-fin-cdd min="${aujourdhui()}" value="${esc(o.fin_souhaitee || "")}"></label>` : ""}</div>
    <p><b>${tr("Jours de travail")}</b> <span class="petit">(${tr("total prévu :")} ${heures(o.minutes_semaine)})</span></p><div data-jours>${ligne()}</div>
    <button class="lien-bouton" data-plus-jour>${tr("Ajouter un jour")}</button>
    <div class="cesu-deux"><label class="champ"><span>${tr("Salaire brut par heure")}</span><input type="number" step="0.01" data-sal value="${(Number(k.salaire_demande_c) / 100).toFixed(2)}"></label>
      <label class="champ"><span>${tr("Période d'essai, en jours (0 si aucune)")}</span><input type="number" min="0" step="1" data-essai-j value="0"></label></div>
    <p class="petit muet" data-essai-max></p>
    <p class="petit" data-moins-24h hidden>${tr("Moins de 24 heures par semaine : la loi l'autorise seulement à la demande écrite et motivée du salarié. Le Cleaner la fera dans Cleaneroo au moment de signer ; s'il ne la fait pas, il ne pourra pas signer.")}</p>
    <label class="champ"><span>${tr("Absences prévues (facultatif)")}</span><input data-abs maxlength="300"></label>
    <p class="petit muet">${tr("Le contrat est rédigé à partir de ces informations ; vous le signez en l'envoyant. Le modèle doit encore être validé par notre avocate avant l'ouverture au public. Vous restez responsable de la déclaration préalable à l'embauche, des déclarations TESE et du respect de votre convention collective.")}</p>
    <p class="petit">${tr("Frais de mise en relation pour ce Cleaner, payés en envoyant le contrat :")} ${fraisMerTexte(o.code_postal)}. ${tr("Ensuite, frais de service :")} ${fraisHeureTexte(o.code_postal)} ${tr("par heure confirmée, prélevés chaque mois avec une facture.")}</p>
    <button class="bouton plein" data-envoyer-contrat-tese>${tr("Signer et envoyer le contrat")}</button></div>`;
}

export function brancherContratTese(boite, { agir, rpc, idCandidature, payerFrais, recharger }) {
  const z = boite.querySelector("[data-tese-contrat]"), type = z.dataset.type;
  const majEssai = () => {
    const total = [...z.querySelectorAll("[data-m]")].reduce((a, x) => a + Number(x.value), 0);
    z.querySelector("[data-moins-24h]").hidden = total >= 1440;
    const max = essaiMaxJours(type, z.querySelector("[data-debut]").value, z.querySelector("[data-fin-cdd]")?.value);
    z.querySelector("[data-essai-max]").textContent = `${tr("Au plus")} ${max} ${tr("jours selon le Code du travail ; votre convention peut prévoir moins.")}`;
  };
  z.oninput = majEssai; majEssai();
  z.querySelector("[data-envoyer-contrat-tese]").onclick = e => agir(e.currentTarget, () => rpc("cesu_proposer_contrat", { p_candidature: idCandidature, p: {
    adresse_travail: z.querySelector("[data-adr]").value.trim(), date_debut: z.querySelector("[data-debut]").value || null,
    date_fin: z.querySelector("[data-fin-cdd]")?.value || null,
    jours: [...z.querySelectorAll(".cesu-jour-ligne")].map(l => ({ jour: l.querySelector("[data-j]").value, debut: l.querySelector("[data-h]").value || "09:00", minutes: Number(l.querySelector("[data-m]").value) })),
    salaire_net_c: Math.round(Number(z.querySelector("[data-sal]").value) * 100), essai_jours: Number(z.querySelector("[data-essai-j]").value) || 0,
    absences_prevues: z.querySelector("[data-abs]").value.trim() } }), r => r?.a_payer ? payerFrais(r.id) : recharger());
}

/* ------------------------------------------------------------------ employeur : le mois TESE */

export function blocMoisTese(m, { moisAn, pastille, blocDeclaration }) {
  const etat = m.paye_le ? ["Payé", "vert"] : ({ EN_COURS: ["Mois en cours", ""], A_DECLARER: ["À déclarer", "or"], EN_RETARD: ["Déclaration en retard", "corail"], DECLARE: ["Déclaré, en attente de paiement", "or"] }[m.statut] || [m.statut, ""]);
  const aFaire = m.statut === "A_DECLARER" || m.statut === "EN_RETARD";
  return `<article class="czm${aFaire ? " a-faire" : ""}" data-zone>
    <div class="czm-tete"><h3>${moisAn(m.mois)}<span> · ${esc(m.salarie || "")} · TESE</span></h3>${pastille(etat[0], etat[1])}</div>
    <dl class="czm-chiffres">
      <div><dt>${tr("Heures")}</dt><dd>${heures(m.minutes_effectuees + m.minutes_dues)}</dd>${m.minutes_dues ? `<small>${tr("dont")} ${heures(m.minutes_dues)} ${tr("dues non travaillées")}</small>` : ""}</div>
      <div><dt>${tr("Salaire brut du mois")}</dt><dd>${euros(m.net_total_c)}</dd></div>
      <div><dt>${tr("Taux horaire brut")}</dt><dd>${euros(m.salaire_net_c)}</dd></div>
      <div><dt>${tr("Frais de service Cleaneroo")}</dt><dd>${euros(m.frais_c || 0)}</dd></div>
    </dl>
    ${aFaire ? `<p class="czm-note">${tr("À déclarer dans votre espace TESE (letese.urssaf.fr) : les heures du mois et le salaire brut. L'Urssaf calcule les cotisations et établit le bulletin.")}</p>
      ${blocDeclaration ? blocDeclaration({ ...m, cout_estime_c: 0 }) : ""}
      <button class="bouton plein" data-declarer="${m.contrat_id}" data-mois="${m.mois}" data-tese="1">${tr("J'ai déclaré ce mois au TESE")}</button>` : ""}
    ${m.non_recu_le && !m.paye_le ? `<div class="czm-alerte"><b>${tr("Votre salarié(e) indique ne pas avoir reçu ce salaire.")}</b>
      <p>${tr("Vérifiez votre déclaration et votre versement aujourd'hui. Vos nouvelles offres sont suspendues jusqu'à sa confirmation.")}</p></div>` : ""}
    ${m.statut === "DECLARE" ? m.paye_le ? `<p class="czm-paye">${tr(m.paye_indique_par === "salarie" ? "Salaire payé : réception confirmée par votre salarié(e)." : "Salaire payé.")}</p>`
      : m.verse_indique_le ? `<p class="czm-note">${tr("Versement indiqué le")} ${new Date(m.verse_indique_le + "T12:00:00").toLocaleDateString(LOCALE || "fr-FR")}. ${tr("En attente de la confirmation de votre salarié(e) : seule sa réponse ferme le mois.")}</p>`
      : `<p class="czm-note">${tr("Déclaré au TESE. Versez le salaire net indiqué sur le bulletin, puis indiquez-le ici.")}</p>
        <button class="bouton plein" data-paye="${m.contrat_id}" data-mois="${m.mois}">${tr("J'ai payé le salaire")}</button>` : ""}
    <p class="czm-note">${tr("Montants indicatifs : le salaire net et les cotisations figurent sur le bulletin établi par l'Urssaf.")}</p>
    <p class="erreur" data-erreur hidden></p></article>`;
}

/* ------------------------------------------------------------------ salarié : les offres des professionnels */

export function offresTeseSalarie(offres, accepte) {
  if (!accepte) return "";
  if (!offres.length) return `<h2 class="czp-titre">${tr("Offres des professionnels (TESE)")}</h2><p class="czp-vide">${tr("Aucune offre de professionnel près de chez vous pour l'instant.")}</p>`;
  const JOURS = Object.fromEntries(CESU_JOURS), TACHES = Object.fromEntries(CESU_TACHES);
  return `<h2 class="czp-titre">${tr("Offres des professionnels (TESE)")}</h2><div class="cesu-offres">${offres.map(o => `<div class="carte">
    <b>${esc(o.entreprise_nom || "")}</b> <span class="petit">${esc(o.ville || "")} ${esc(o.code_postal || "")}${o.km != null ? ` · ${o.km} km` : ""}</span>
    <p>${contratTexte(o)} · ${heures(o.minutes_semaine)} ${tr("par semaine")} · ${euros(o.salaire_propose_c)} ${tr("brut par heure")}</p>
    <p class="petit">${Object.keys(o.creneaux || {}).map(j => tr(JOURS[j] || j)).join(", ")}${o.taches?.length ? ` · ${o.taches.map(x => tr(TACHES[x] || x)).join(", ")}` : ""}
      ${o.debut_souhaite ? ` · ${tr("à partir du")} ${dateCourte(o.debut_souhaite)}` : ""}</p>
    <p class="petit muet">${tr("Convention :")} ${esc(conventionTexte(o))}. ${tr("Bulletin de salaire établi par l'Urssaf (TESE) ; vous ne payez rien.")}</p>
    ${o.remarques ? `<p class="petit">« ${esc(o.remarques)} »</p>` : ""}
    ${o.deja_candidat ? `<p class="petit muet">${tr("Candidature envoyée.")}</p>` : `<button class="bouton plein" data-candidater="${o.id}" data-salaire="${o.salaire_propose_c}" data-tese="1">${tr("Je suis intéressé(e)")}</button>`}</div>`).join("")}</div>`;
}

/* ------------------------------------------------------------------ salarié : demande pour moins de 24 h (TESE) */

/** Moins de 24 h par semaine dans un contrat TESE de plus de 7 jours : demande écrite et motivée du salarié (L3123-7). */
export function derogationRequise(c) {
  if (!estTese(c) || c.minutes_semaine >= 1440) return false;
  if (!c.date_fin) return true;
  return (new Date(c.date_fin) - new Date(c.date_debut)) / 864e5 + 1 > 7;
}
export function blocDerogation(c) {
  if (!derogationRequise(c)) return "";
  return `<fieldset class="cesu-derogation"><legend>${tr("Votre demande pour travailler moins de 24 heures par semaine")}</legend>
    <p class="petit">${tr("La loi fixe en principe un minimum de 24 heures par semaine. Ce contrat en prévoit moins : il ne peut être signé qu'à votre demande écrite et motivée. Choisissez votre motif ; votre demande, datée, figurera dans le contrat.")}</p>
    <label class="case"><input type="radio" name="derog-${esc(c.id)}" value="personnel" data-derog> <span>${tr("Contraintes personnelles (famille, santé, autres)")}</span></label>
    <label class="case"><input type="radio" name="derog-${esc(c.id)}" value="cumul" data-derog> <span>${tr("Je cumule plusieurs emplois")}</span></label>
    <label class="case"><input type="radio" name="derog-${esc(c.id)}" value="etudes" data-derog> <span>${tr("Je poursuis des études et j'ai moins de 26 ans")}</span></label></fieldset>`;
}
