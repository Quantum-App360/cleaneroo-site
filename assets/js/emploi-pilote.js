// Pilote automatique de l'emploi CESU et TESE (17/12/2026, choix de Michael) : ce que Cleaneroo fait tout seul pour l'employeur
// et le Cleaner, et les outils qui vont avec. Serveur : outils/base-emploi-pilote.sql, fonction agenda-emploi.
//  - Agenda synchronisé : un lien privé à ajouter une fois dans Google Agenda, Apple Calendrier ou Outlook ; les passages s'y mettent à jour seuls.
import { supabase, CONFIG } from "./donnees.js";
import { tr, LOCALE } from "./langue.js";
import { euros } from "./regles.js";
import { esc } from "./commun.js";

const rpc = async (nom, args = {}) => { const { data, error } = await supabase.rpc(nom, args); if (error) throw new Error(error.message); return data; };

/* ------------------------------------------------------------------ agenda synchronisé */

const lienHttps = j => `${CONFIG.supabaseUrl}/functions/v1/agenda-emploi?j=${encodeURIComponent(j)}`;
function boutonsAgenda(j) {
  const https = lienHttps(j), webcal = https.replace(/^https:/, "webcal:");
  return `<div class="czp-agenda-liens">
    <a class="bouton petit-bouton" href="https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}" target="_blank" rel="noopener">${tr("Google Agenda")}</a>
    <a class="bouton petit-bouton" href="${esc(webcal)}">${tr("iPhone, iPad, Mac")}</a>
    <a class="bouton petit-bouton" href="https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(https)}&name=Cleaneroo" target="_blank" rel="noopener">${tr("Outlook")}</a>
    <button type="button" class="lien-bouton" data-agenda-copier="${esc(https)}">${tr("Copier le lien")}</button></div>
    <p class="petit muet">${tr("Ce lien est personnel : ne le partagez pas. Votre agenda le relit tout seul (en général plusieurs fois par jour) : passages ajoutés, déplacés ou annulés se mettent à jour.")}
      <button type="button" class="lien-bouton" data-agenda-nouveau>${tr("Changer de lien")}</button></p>`;
}

/** Carte « Agenda synchronisé » (employeur et Cleaner). */
export function blocAgenda() {
  return `<section class="czp-carte czp-agenda" data-zone-agenda>
    <h2 class="czp-titre">${tr("Agenda synchronisé")}</h2>
    <p>${tr("Vos passages apparaissent tout seuls dans l'agenda de votre téléphone, et se mettent à jour à chaque changement.")}</p>
    <div data-agenda-corps><button type="button" class="bouton plein" data-agenda-activer>${tr("Activer l'agenda synchronisé")}</button></div>
    <p class="erreur" data-agenda-erreur hidden></p></section>`;
}
export function brancherAgenda(racine) {
  const zone = racine.querySelector("[data-zone-agenda]");
  if (!zone) return;
  const corps = zone.querySelector("[data-agenda-corps]"), err = zone.querySelector("[data-agenda-erreur]");
  const afficher = j => {
    corps.innerHTML = boutonsAgenda(j);
    corps.querySelector("[data-agenda-copier]").onclick = async e => {
      try { await navigator.clipboard.writeText(e.currentTarget.dataset.agendaCopier); e.currentTarget.textContent = tr("Lien copié"); }
      catch { prompt(tr("Copiez ce lien :"), e.currentTarget.dataset.agendaCopier); }
    };
    corps.querySelector("[data-agenda-nouveau]").onclick = async () => {
      if (!confirm(tr("Changer de lien ? L'ancien cessera de fonctionner : il faudra ajouter le nouveau dans votre agenda."))) return;
      charger(true);
    };
  };
  const charger = async (nouveau = false) => {
    err.hidden = true;
    try { const j = await rpc("emploi_lien_agenda", { p_nouveau: nouveau }); if (!j) throw new Error(); afficher(j); }
    catch { err.hidden = false; err.textContent = tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."); }
  };
  zone.querySelector("[data-agenda-activer]")?.addEventListener("click", () => charger(false));
}

/* ------------------------------------------------------------------ documents automatiques */
// Relevé de chaque mois et récapitulatif de chaque année, établis par Cleaneroo à partir des heures confirmées.
// Affichés en aperçu, puis « Télécharger en PDF » (impression du navigateur, page A4). Ils ne remplacent pas les documents
// officiels de l'Urssaf (bulletin de salaire, attestation fiscale), ce que chaque document rappelle.

const moisNom = m => new Date(m + "T12:00:00").toLocaleDateString(LOCALE || "fr-FR", { month: "long", year: "numeric" });
const jourNom = d => new Date(d + "T12:00:00").toLocaleDateString(LOCALE || "fr-FR", { weekday: "long", day: "numeric", month: "long" });
const hm = min => { const h = Math.floor((min || 0) / 60), m = Math.round((min || 0) % 60); return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`; };
const aujourdhuiFr = () => new Date().toLocaleDateString(LOCALE || "fr-FR", { day: "numeric", month: "long", year: "numeric" });
const ETATS = { EN_COURS: "Mois en cours", A_DECLARER: "À déclarer", EN_RETARD: "Déclaration en retard", DECLARE: "Déclaré à l'Urssaf" };

function entete(titre, sous) {
  return `<header class="doc-tete"><div class="doc-marque">Cleaneroo</div><div><h1>${esc(titre)}</h1><p>${esc(sous)}</p></div></header>`;
}
const pied = tese => `<footer class="doc-pied">${tr("Document établi par Cleaneroo le")} ${aujourdhuiFr()}, ${tr("à partir des heures pointées et confirmées.")}
  ${tr(tese ? "Il ne remplace pas le bulletin de salaire établi par l'Urssaf avec le TESE." : "Il ne remplace ni le bulletin de salaire ni l'attestation fiscale établis par l'Urssaf (Cesu).")}
  ${tr("Cleaneroo est un service de mise en relation : il n'est pas l'employeur et ne verse aucun salaire.")}</footer>`;

/** Relevé d'un mois. role = "employeur" | "salarie" ; m = ligne de mois (avec passages pour le salarié). */
export function documentReleve(m, role) {
  const tese = m.dispositif === "TESE", avec = role === "employeur" ? (m.salarie || "") : (tese ? m.entreprise_nom : m.employeur) || "";
  const total = (m.minutes_effectuees || 0) + (m.minutes_dues || 0);
  const lignes = (m.passages || []).map(v => `<tr><td>${esc(jourNom(v.date))}</td><td>${esc(tr({ ANNULE_DU: "Annulé par l'employeur (dû)", FERIE: "Jour férié", A_CONFIRMER: "À confirmer", CORRIGE: "Corrigé" }[v.statut] || "Travaillé"))}</td><td class="n">${hm(v.minutes)}</td></tr>`).join("");
  const chiffres = [[tr("Heures du mois"), hm(total)], ...(m.minutes_dues ? [[tr("dont heures dues non travaillées"), hm(m.minutes_dues)]] : []),
    [tr(tese ? "Taux horaire brut" : "Salaire horaire net"), euros(m.salaire_net_c || 0)], [tr(tese ? "Salaire brut du mois" : "Salaire net du mois"), euros(m.net_total_c || 0)],
    ...(role === "employeur" && !tese ? [[tr("Coût estimé avec cotisations"), euros(m.cout_estime_c || 0)], [tr("Après crédit d'impôt de 50 % (estimation)"), euros((m.cout_estime_c || 0) - Math.round((m.cout_estime_c || 0) / 2))]] : []),
    ...(role === "employeur" ? [[tr("Frais de service Cleaneroo (facturés à part)"), euros(m.frais_c || 0)]] : []),
    [tr("Situation"), tr(m.paye_le ? "Déclaré et payé" : ETATS[m.statut] || m.statut)]];
  return `<article class="doc">${entete(`${tr("Relevé du mois")} · ${moisNom(m.mois)}`, `${tr(role === "employeur" ? "Salarié(e) :" : "Employeur :")} ${avec} · ${tese ? "TESE" : "CESU"}`)}
    <table class="doc-chiffres">${chiffres.map(([l, v]) => `<tr><th>${l}</th><td class="n">${esc(v)}</td></tr>`).join("")}</table>
    ${lignes ? `<h2>${tr("Détail des passages")}</h2><table class="doc-lignes"><tr><th>${tr("Date")}</th><th>${tr("Nature")}</th><th class="n">${tr("Durée")}</th></tr>${lignes}</table>` : ""}
    ${pied(tese)}</article>`;
}

/** Récapitulatif d'une année. */
export function documentAnnuel(mois, an, role) {
  const de = mois.filter(m => m.mois.startsWith(String(an)));
  const parQui = {};
  for (const m of de) {
    const cle = role === "employeur" ? (m.salarie || "") : ((m.dispositif === "TESE" ? m.entreprise_nom : m.employeur) || "");
    const x = parQui[cle] ||= { minutes: 0, net: 0, cout: 0, frais: 0, tese: m.dispositif === "TESE" };
    x.minutes += (m.minutes_effectuees || 0) + (m.minutes_dues || 0); x.net += m.net_total_c || 0; x.cout += m.cout_estime_c || 0; x.frais += m.frais_c || 0;
  }
  const lignes = Object.entries(parQui);
  const tot = lignes.reduce((a, [, x]) => ({ minutes: a.minutes + x.minutes, net: a.net + (x.tese ? 0 : x.net), brut: a.brut + (x.tese ? x.net : 0), cout: a.cout + x.cout, frais: a.frais + x.frais }), { minutes: 0, net: 0, brut: 0, cout: 0, frais: 0 });
  const titre = role === "employeur" ? tr("Récapitulatif annuel pour vos impôts") : tr("Récapitulatif annuel de vos revenus");
  return `<article class="doc">${entete(`${titre} · ${an}`, tr(role === "employeur" ? "Emploi direct CESU et TESE" : "Salaires CESU et TESE"))}
    <table class="doc-lignes"><tr><th>${tr(role === "employeur" ? "Salarié(e)" : "Employeur")}</th><th class="n">${tr("Heures")}</th><th class="n">${tr("Salaire")}</th>${role === "employeur" ? `<th class="n">${tr("Coût estimé")}</th><th class="n">${tr("Frais Cleaneroo")}</th>` : ""}</tr>
      ${lignes.map(([qui, x]) => `<tr><td>${esc(qui)} · ${x.tese ? "TESE" : "CESU"}</td><td class="n">${hm(x.minutes)}</td><td class="n">${euros(x.net)} ${tr(x.tese ? "brut" : "net")}</td>${role === "employeur" ? `<td class="n">${x.tese ? "—" : euros(x.cout)}</td><td class="n">${euros(x.frais)}</td>` : ""}</tr>`).join("")}</table>
    <table class="doc-chiffres"><tr><th>${tr("Heures de l'année")}</th><td class="n">${hm(tot.minutes)}</td></tr>
      ${tot.net ? `<tr><th>${tr("Salaires nets (CESU)")}</th><td class="n">${euros(tot.net)}</td></tr>` : ""}${tot.brut ? `<tr><th>${tr("Salaires bruts (TESE)")}</th><td class="n">${euros(tot.brut)}</td></tr>` : ""}
      ${role === "employeur" && tot.cout ? `<tr><th>${tr("Dépenses estimées ouvrant droit au crédit d'impôt (CESU)")}</th><td class="n">${euros(tot.cout)}</td></tr>
        <tr><th>${tr("Crédit d'impôt estimé (50 %, avant plafond)")}</th><td class="n">${euros(Math.round(tot.cout / 2))}</td></tr>` : ""}</table>
    <p class="doc-note">${tr(role === "employeur" ? "Le montant à déclarer aux impôts est celui de l'attestation fiscale envoyée par l'Urssaf (Cesu) en début d'année. Ce récapitulatif sert à la vérifier."
      : "Les montants officiels figurent sur vos bulletins de salaire et sur votre déclaration de revenus pré-remplie. Ce récapitulatif sert à les vérifier.")}</p>
    ${pied(tot.brut > 0 && !tot.net)}</article>`;
}

/** Carte « Mes documents » : un relevé par mois, un récapitulatif par année. */
export function blocDocuments(mois, role) {
  if (!mois?.length) return "";
  const ans = [...new Set(mois.map(m => m.mois.slice(0, 4)))].sort().reverse();
  const anCourant = String(new Date().getFullYear());
  return `<section class="czp-carte czp-docs" data-zone-docs>
    <h2 class="czp-titre">${tr("Mes documents")}</h2>
    <p class="petit">${tr("Préparés automatiquement par Cleaneroo chaque mois et chaque année. Vous êtes prévenu dès qu'un document est prêt.")}</p>
    <ul class="czp-docs-liste">${ans.map(a => `<li><button type="button" class="lien-bouton" data-doc-an="${a}">${tr(role === "employeur" ? "Récapitulatif annuel pour vos impôts" : "Récapitulatif annuel de vos revenus")} ${a}${a === anCourant ? ` (${tr("en cours")})` : ""}</button></li>`).join("")}
      ${mois.filter(m => m.statut !== "EN_COURS" || (m.minutes_effectuees || 0) > 0).slice(0, 18).map((m, i) => `<li><button type="button" class="lien-bouton" data-doc-mois="${i}">${tr("Relevé")} ${moisNom(m.mois)}${role === "employeur" && m.salarie ? ` · ${esc(m.salarie)}` : ""}</button></li>`).join("")}</ul></section>`;
}
export function brancherDocuments(racine, mois, role) {
  const zone = racine.querySelector("[data-zone-docs]");
  if (!zone) return;
  const liste = mois.filter(m => m.statut !== "EN_COURS" || (m.minutes_effectuees || 0) > 0).slice(0, 18);
  zone.querySelectorAll("[data-doc-mois]").forEach(b => b.onclick = () => ouvrirDocument(documentReleve(liste[Number(b.dataset.docMois)], role)));
  zone.querySelectorAll("[data-doc-an]").forEach(b => b.onclick = () => ouvrirDocument(documentAnnuel(mois, b.dataset.docAn, role)));
}

/** Aperçu plein écran + « Télécharger en PDF » (impression du navigateur, seul le document est imprimé). */
export function ouvrirDocument(html) {
  document.querySelector(".doc-fenetre")?.remove();
  const f = document.createElement("div");
  f.className = "doc-fenetre"; f.setAttribute("role", "dialog"); f.setAttribute("aria-modal", "true");
  f.innerHTML = `<div class="doc-barre"><button type="button" class="bouton plein" data-doc-pdf>${tr("Télécharger en PDF")}</button>
    <button type="button" class="bouton secondaire" data-doc-fermer>${tr("Fermer")}</button></div><div class="doc-page">${html}</div>`;
  document.body.appendChild(f); document.body.classList.add("doc-ouvert");
  const fermer = () => { f.remove(); document.body.classList.remove("doc-ouvert"); removeEventListener("keydown", echap); };
  const echap = e => { if (e.key === "Escape") fermer(); };
  addEventListener("keydown", echap);
  f.querySelector("[data-doc-fermer]").onclick = fermer;
  f.querySelector("[data-doc-pdf]").onclick = () => print();
  f.querySelector("[data-doc-fermer]").focus();
}
