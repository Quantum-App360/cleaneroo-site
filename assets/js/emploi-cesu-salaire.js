// Écran « Salaire non reçu » du salarié CESU (28/12/2026, consignes « espace salarié CESU », lot 2, maquette validée par Vincent) :
// suivi daté (ce que l'employeur devait faire, ce que Cleaneroo a fait), dossier de preuves en PDF, lettre prête, recours,
// limites de Cleaneroo. Route : #/emploi-cesu/non-recu/<contrat>/<mois>. Cleaneroo ne verse, n'avance ni ne garantit aucun salaire.
import { supabase } from "./donnees.js";
import { tr, LOCALE, traduire } from "./langue.js";
import { euros, REGLES } from "./regles.js";
import { esc } from "./commun.js";
import { ouvrirDocument, documentReleve } from "./emploi-pilote.js";

const R = REGLES;
const jour = d => new Date(String(d).length === 10 ? d + "T12:00:00" : d).toLocaleDateString(LOCALE || "fr-FR", { day: "numeric", month: "long" });
const jourAn = d => new Date(String(d).length === 10 ? d + "T12:00:00" : d).toLocaleDateString(LOCALE || "fr-FR", { day: "numeric", month: "long", year: "numeric" });
const moisNom = m => new Date(m + "T12:00:00").toLocaleDateString(LOCALE || "fr-FR", { month: "long", year: "numeric" });
const hm = min => { const h = Math.floor((min || 0) / 60), m = Math.round((min || 0) % 60); return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`; };
/** Retour à l'onglet Salaires de l'espace (menu-lateral.js lit ce choix une fois). */
export function allerSalaires() { try { localStorage.setItem("cleaneroo-sous-onglet-salarie", "salaires"); } catch { /* rien */ } location.hash = "#/emploi-cesu"; }
const rpc = async (nom, args) => { const { data, error } = await supabase.rpc(nom, args); if (error) throw new Error(error.message); return data; };

/** Date limite de déclaration d'un mois (le N du mois suivant, réglage CESU_JOUR_LIMITE_DECLARATION). Fonction pure, testée. */
export function limiteDeclaration(mois, jourLimite = R.CESU_DECLARATION_JOUR_LIMITE || 5) {
  const d = new Date(mois + "T12:00:00"); d.setMonth(d.getMonth() + 1); d.setDate(jourLimite);
  return d.toLocaleDateString("sv-SE");
}

/** Étapes datées du suivi, de la plus ancienne à aujourd'hui (fonction pure, testée). journal : emploi_journal du salarié pour ce contrat. */
export function etapesSuivi(m, journal = []) {
  const e = [];
  const limite = limiteDeclaration(m.mois);
  if (m.declare_le) e.push({ date: m.declare_le, ton: "info", texte: "{e} a déclaré vos heures à l'Urssaf." });
  else e.push({ date: limite, ton: "probleme", texte: "{e} devait déclarer vos heures au plus tard ce jour-là. Ce n'est pas encore fait." });
  if (m.verse_indique_le) e.push({ date: m.verse_indique_le, ton: "info", texte: "{e} indique avoir versé le salaire." });
  for (const j of journal) {
    if (j.type === "attente") e.push({ date: j.cree_le, ton: "info", texte: "Nous avons relancé votre employeur, et vous en avons informé." });
    if (j.type === "recu") e.push({ date: j.cree_le, ton: "info", texte: "Nous vous avons demandé si le salaire était arrivé." });
  }
  if (m.non_recu_le) e.push({ date: m.non_recu_le, ton: "probleme", texte: "Vous avez indiqué ne pas avoir reçu le salaire. {e} a été prévenu(e) le jour même ; ses nouvelles offres sont suspendues." });
  e.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  e.push({ date: null, ton: "a-faire", texte: "L'équipe Cleaneroo suit votre dossier et contacte votre employeur. Sa réponse arrive ici." });
  return e;
}

/** Lettre de relance prête à signer (texte brut, fonction pure, testée). Les coordonnées de l'employeur sont à compléter par le salarié. */
export function lettreRelance(m, { employeur = "", salarie = "" } = {}) {
  return [
    `${salarie || "[Votre prénom et votre nom]"}`, "[Votre adresse]", "",
    `${employeur || "[Prénom et nom de votre employeur]"}`, "[Adresse de votre employeur]", "",
    `Le ${jourAn(new Date().toISOString())}`, "", "Lettre recommandée avec accusé de réception", "",
    `Objet : salaire de ${moisNom(m.mois)} non reçu`, "",
    "Madame, Monsieur,", "",
    `Je travaille pour vous dans le cadre d'un contrat de travail déclaré avec le Cesu. Pour le mois de ${moisNom(m.mois)}, j'ai effectué ${hm((m.minutes_effectuees || 0) + (m.minutes_dues || 0))} de travail, soit un salaire net de ${euros(m.net_total_c || 0)}.`,
    m.declare_le ? `Ces heures ont été déclarées le ${jourAn(m.declare_le)}. À ce jour, je n'ai pas reçu ce salaire.`
      : `Ces heures devaient être déclarées au plus tard le ${jourAn(limiteDeclaration(m.mois))}. À ce jour, elles ne sont pas déclarées et je n'ai pas reçu ce salaire.`,
    "", "Je vous demande de régulariser la situation (déclaration et versement) dans un délai de huit jours à réception de ce courrier.", "",
    "Je vous prie d'agréer, Madame, Monsieur, mes salutations distinguées.", "", "[Signature]",
  ].join("\n");
}

const RECOURS = [
  ["Envoyer la lettre à votre employeur", "La lettre est prête avec vos dates et vos montants. Complétez les adresses, relisez-la, signez-la et envoyez-la en recommandé avec accusé de réception."],
  ["Demander l'aide d'un conseiller, gratuitement", "Un point-justice, un syndicat de salariés ou l'inspection du travail (Dreets) vous renseigne sans frais. Votre dossier PDF vous sert de base."],
  ["Saisir le conseil de prud'hommes", "C'est le juge des salaires. Vous avez trois ans pour réclamer un salaire, et l'avocat n'est pas obligatoire. Un conseiller peut vous aider à préparer la demande."],
];

export async function ecranNonRecu(vue, d, contratId, moisId) {
  const m = (d.mois || []).find(x => x.contrat_id === contratId && String(x.mois).slice(0, 7) === String(moisId).slice(0, 7));
  const c = (d.contrats || []).find(x => x.id === contratId);
  if (!m || !c) { vue.innerHTML = `<section class="bloc"><div class="etroit cz-nuit-page"><p><a href="#/emploi-cesu">‹ ${tr("Mon emploi CESU")}</a></p><p>${tr("Ce mois n'est plus disponible.")}</p></div></section>`; traduire(vue); return; }
  const { data: journal } = await supabase.from("emploi_journal").select("type, titre, cree_le").eq("contrat_id", contratId).order("cree_le").then(r => r, () => ({ data: [] }));
  const employeur = m.employeur || c.employeur || tr("votre employeur");
  const etapes = etapesSuivi(m, (journal || []).filter(j => (j.titre || "").toLowerCase().includes(new Date(m.mois + "T12:00:00").toLocaleDateString("fr-FR", { month: "long" })) || j.type === "attente"));
  const texte = t => esc(tr(t)).replace("{e}", esc(employeur));
  const paye = !!m.paye_le;
  vue.innerHTML = `<section class="bloc cz-nuit-page"><div class="etroit czn">
    <p><a class="czn-retour" href="#/emploi-cesu" data-vers-salaires>‹ ${tr("Mes salaires")}</a></p>
    <h1 class="czn-titre">${euros(m.net_total_c || 0)} ${tr("attendus de")} ${esc(employeur)}</h1>
    <p class="czn-sous">${tr("Pour")} ${hm((m.minutes_effectuees || 0) + (m.minutes_dues || 0))}, ${tr("en")} ${moisNom(m.mois)}. ${tr(paye ? "Vous avez confirmé avoir reçu ce salaire." : "Vous n'êtes pas seul(e) : voici où on en est.")}</p>
    <ol class="czn-suivi">${etapes.map(e => `<li class="czn-pas ${e.ton}"><span class="czn-date">${e.date ? jour(e.date) : tr("Aujourd'hui")}</span><span>${texte(e.texte)}</span></li>`).join("")}</ol>
    <section><h2>${tr("Vos preuves sont prêtes")}</h2>
      <p class="czn-doux">${tr("Votre contrat, vos heures du mois et les rappels envoyés, réunis dans un document.")}</p>
      <button type="button" class="czn-clair" data-dossier>${tr("Ouvrir mon dossier (PDF)")}</button>
      <button type="button" class="czn-cadre" data-lettre>${tr("Ouvrir la lettre prête à envoyer")}</button></section>
    <section><h2>${tr("Si rien ne bouge")}</h2>
      ${RECOURS.map(([t, x]) => `<details class="czn-recours"><summary>${tr(t)}</summary><p>${tr(x)}</p></details>`).join("")}</section>
    <section class="czn-limites"><h2>${tr("Ce que Cleaneroo peut faire, et ce qu'il ne peut pas")}</h2>
      <p>${tr("Nous relançons votre employeur, nous gardons vos preuves et nous vous aidons dans vos démarches. Nous ne sommes pas votre employeur : nous ne pouvons ni payer à sa place, ni avancer, ni garantir votre salaire.")}</p></section>
    <div class="czn-actions">${paye ? "" : `<button type="button" class="czn-vert" data-paye-finalement>${tr("J'ai finalement été payé(e)")}</button>`}
      <a class="czn-cadre" href="#/aide">${tr("Écrire à l'équipe")}</a></div>
    <p class="erreur" data-erreur hidden></p>
  </div></section>`;
  traduire(vue);
  vue.querySelector("[data-vers-salaires]").onclick = e => { e.preventDefault(); allerSalaires(); };
  vue.querySelector("[data-dossier]").onclick = () => ouvrirDocument(`${documentReleve(m, "salarie")}
    <section class="doc-bloc"><h2>${tr("Suivi du salaire")}</h2><ul>${etapes.filter(e => e.date).map(e => `<li>${jourAn(e.date)} : ${texte(e.texte)}</li>`).join("")}</ul>
    <h2>${tr("Contrat")}</h2><p>${esc(employeur)} · ${euros(c.salaire_net_c || 0)} ${tr("net par heure")} · ${tr("depuis le")} ${c.date_debut ? jourAn(c.date_debut) : "—"}</p>
    ${c.texte_fige ? `<pre class="cesu-texte-contrat">${esc(c.texte_fige)}</pre>` : ""}</section>`);
  vue.querySelector("[data-lettre]").onclick = () => ouvrirDocument(`<pre class="doc-lettre">${esc(lettreRelance(m, { employeur: m.employeur || "" }))}</pre>`);
  vue.querySelector("[data-paye-finalement]")?.addEventListener("click", async e => {
    if (!confirm(tr("Confirmez-vous avoir reçu ce salaire ?"))) return;
    e.currentTarget.disabled = true;
    try { await rpc("cesu_salaire_recu", { p_contrat: contratId, p_mois: m.mois, p_recu: true }); allerSalaires(); }
    catch (x) { const er = vue.querySelector("[data-erreur]"); er.hidden = false; er.textContent = x.message; e.currentTarget.disabled = false; }
  });
}
