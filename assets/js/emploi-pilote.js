// Pilote automatique de l'emploi CESU et TESE (17/12/2026, choix de Michael) : ce que Cleaneroo fait tout seul pour l'employeur
// et le Cleaner, et les outils qui vont avec. Serveur : outils/base-emploi-pilote.sql, fonction agenda-emploi.
//  - Agenda synchronisé : un lien privé à ajouter une fois dans Google Agenda, Apple Calendrier ou Outlook ; les passages s'y mettent à jour seuls.
import { supabase, CONFIG } from "./donnees.js";
import { tr, LOCALE, traduire } from "./langue.js";
import { euros, REGLES } from "./regles.js";
const traduireZone = z => { try { traduire(z); } catch { /* rien */ } };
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

/* ------------------------------------------------------------------ fil « pilote automatique » */
// Une ligne du temps traversée par « maintenant » : au-dessus, ce que Cleaneroo va faire (calculé à partir des passages, des mois
// et des contrats) ; en dessous, ce qu'il a fait (emploi_journal). Seules sont annoncées des actions que le serveur fait vraiment
// (emploi_pilote_tick, toutes les heures ; confirmation automatique des heures ; relevés).

const parisJour = (d = new Date()) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const aHeure = (jour, h) => new Date(`${jour}T${String(h).padStart(2, "0")}:00:00`);
const ilYA = d => {
  const s = (Date.now() - new Date(d)) / 1000;
  if (s < 3600) return `${tr("il y a")} ${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86400) return `${tr("il y a")} ${Math.round(s / 3600)} h`;
  return new Date(d).toLocaleDateString(LOCALE || "fr-FR", { day: "numeric", month: "short" });
};
const dans = d => {
  const s = (new Date(d) - Date.now()) / 1000;
  if (s <= 0) return tr("maintenant");
  if (s < 3600) return `${tr("dans")} ${Math.round(s / 60)} min`;
  if (s < 86400) return `${tr("dans")} ${Math.round(s / 3600)} h`;
  return new Date(d).toLocaleDateString(LOCALE || "fr-FR", { weekday: "short", day: "numeric", month: "short" });
};
const ajoutJours = (jour, n) => { const x = new Date(jour + "T12:00:00"); x.setDate(x.getDate() + n); return x.toLocaleDateString("sv-SE"); };
const premierDuMoisSuivant = () => { const x = new Date(); return new Date(x.getFullYear(), x.getMonth() + 1, 1, 9).toISOString(); };

/** Les prochaines actions automatiques (réelles), triées par date. */
export function prochainesActions(d, role, R = REGLES) {
  const out = [], auj = parisJour(), confH = R.CESU_CONFIRMATION_H || 72;
  const passages = d.passages || [], contrats = (d.contrats || []).filter(c => c.statut === "EN_COURS");
  const prochain = passages.filter(v => v.date > auj && v.statut === "PREVU").sort((a, b) => a.date.localeCompare(b.date))[0];
  if (prochain) {
    const veille = aHeure(ajoutJours(prochain.date, -1), 17);
    out.push({ quand: veille > new Date() ? veille : new Date(Date.now() + 3600e3), icone: "rappel",
      texte: role === "employeur" ? `${tr("Rappel du passage envoyé à")} ${prochain.salarie || tr("votre salarié(e)")}` : `${tr("Rappel de votre passage chez")} ${prochain.employeur || tr("votre employeur")}` });
  }
  if (role === "employeur") {
    passages.filter(v => v.statut === "A_CONFIRMER" && v.maj_le).forEach(v => out.push({ quand: new Date(new Date(v.maj_le).getTime() + confH * 3600e3), icone: "valide",
      texte: `${tr("Heures du")} ${jourNom(v.date)} ${tr("comptées comme confirmées si vous ne répondez pas")}` }));
    (d.mois || []).filter(m => m.statut === "A_DECLARER").forEach(m => {
      const fin = new Date(m.mois + "T12:00:00"); fin.setMonth(fin.getMonth() + 1);
      const limite = new Date(fin); limite.setDate((R.CESU_DECLARATION_JOUR_LIMITE || 5) - 1); limite.setHours(17);
      if (limite > new Date()) out.push({ quand: limite, icone: "alerte", texte: `${tr("Dernier rappel pour déclarer")} ${moisNom(m.mois)}` });
    });
    (d.contrats || []).filter(c => c.dispositif === "TESE" && c.statut === "EN_COURS" && c.date_debut > auj)
      .forEach(c => out.push({ quand: aHeure(ajoutJours(c.date_debut, -3), 9), icone: "alerte", texte: `${tr("Rappel de la déclaration d'embauche de")} ${c.salarie || ""}` }));
  }
  if (contrats.length) out.push({ quand: new Date(premierDuMoisSuivant()), icone: "doc",
    texte: tr(role === "employeur" ? "Mois clôturé : heures calculées, chiffres de déclaration prêts" : "Mois clôturé : vos heures et votre salaire calculés") });
  return out.filter(x => x.quand > new Date(Date.now() - 60e3)).sort((a, b) => a.quand - b.quand).slice(0, 4);
}

const ICONES = {
  rappel: '<path d="M12 3a6 6 0 0 0-6 6v4l-2 3h16l-2-3V9a6 6 0 0 0-6-6Zm-2 16a2 2 0 0 0 4 0"/>',
  valide: '<path d="m5 12 5 5 9-10"/>',
  alerte: '<path d="M12 4 3 20h18L12 4Zm0 6v4m0 3v.5"/>',
  doc: '<path d="M7 3h7l4 4v14H7V3Zm7 0v4h4M10 12h5M10 16h5"/>',
  remplacement: '<path d="M7 7h11l-3-3m3 13H7l3 3"/>',
  veille: '<path d="M12 3a6 6 0 0 0-6 6v4l-2 3h16l-2-3V9a6 6 0 0 0-6-6Zm-2 16a2 2 0 0 0 4 0"/>',
  recap: '<path d="M7 3h7l4 4v14H7V3Zm7 0v4h4M10 12h5M10 16h5"/>', releve: '<path d="M7 3h7l4 4v14H7V3Zm7 0v4h4M10 12h5M10 16h5"/>',
  declarer: '<path d="M12 4 3 20h18L12 4Zm0 6v4m0 3v.5"/>', retard: '<path d="M12 4 3 20h18L12 4Zm0 6v4m0 3v.5"/>',
  payer: '<path d="M4 7h16v10H4zM4 11h16"/>', recu: '<path d="M4 7h16v10H4zM4 11h16"/>', dpae: '<path d="M12 4 3 20h18L12 4Zm0 6v4m0 3v.5"/>',
  confirmer: '<path d="m5 12 5 5 9-10"/>', absence: '<path d="M7 7h11l-3-3m3 13H7l3 3"/>',
};
const ico = k => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONES[k] || ICONES.rappel}</svg>`;

/** Emplacement du fil, rempli par brancherPilote (le journal vient du serveur). */
export function blocPilote() { return `<section class="pil" data-pilote aria-label="${tr("Pilote automatique")}"></section>`; }

export async function brancherPilote(racine, d, role) {
  const zone = racine.querySelector("[data-pilote]");
  if (!zone) return;
  const futur = prochainesActions(d, role);
  const journal = await rpc("emploi_mon_journal").catch(() => []);
  const passe = (journal || []).filter(j => j.role === role).slice(0, 5);
  if (!futur.length && !passe.length) { zone.remove(); return; }
  const n = futur.length;
  zone.innerHTML = `<header class="pil-tete"><span class="pil-etat"><i></i>${tr("Pilote automatique")}</span>
      <p>${n ? `${tr("Cleaneroo s'occupe de")} <b>${n}</b> ${tr(n > 1 ? "choses pour vous dans les prochains jours." : "chose pour vous dans les prochains jours.")}` : tr("Tout est à jour. Cleaneroo surveille vos passages et vos mois.")}</p></header>
    <ol class="pil-fil">
      ${futur.slice().reverse().map((x, i) => `<li class="pil-a-venir${i === futur.length - 1 ? " pil-prochain" : ""}"><span class="pil-ico">${ico(x.icone)}</span>
        <div><b>${esc(x.texte)}</b><time datetime="${x.quand.toISOString()}" data-dans="${x.quand.toISOString()}">${esc(dans(x.quand))}</time></div></li>`).join("")}
      <li class="pil-maintenant" aria-hidden="true"><span>${tr("maintenant")}</span></li>
      ${passe.map(j => `<li class="pil-fait"><span class="pil-ico">${ico(j.type)}</span><div><b>${esc(j.titre)}</b><time datetime="${esc(j.le)}">${esc(ilYA(j.le))}</time>
        <small>${esc(j.texte)}</small></div></li>`).join("")}
    </ol>
    <p class="pil-note">${tr("Cleaneroo rappelle, calcule et prépare. Les déclarations et le salaire restent faits par l'employeur.")}</p>`;
  // Le compte à rebours de la prochaine action se met à jour chaque minute.
  const maj = () => { if (!document.body.contains(zone)) return clearInterval(t); zone.querySelectorAll("[data-dans]").forEach(x => { x.textContent = dans(x.dataset.dans); }); };
  const t = setInterval(maj, 60e3);
}

/* ------------------------------------------------------------------ remplaçant automatique */

const heureCourte = t => String(t || "").slice(0, 5).replace(":", "h");
/** Employeur : absences à venir et remplaçants disponibles. */
export async function brancherRemplacementsEmployeur(racine, recharger, agir) {
  const zone = racine.querySelector("[data-remplacements]");
  if (!zone) return;
  const r = await rpc("cesu_mes_remplacements").catch(() => null);
  const abs = r?.absences || [];
  if (!abs.length) { zone.remove(); return; }
  zone.innerHTML = abs.map(a => {
    const ok = (a.propositions || []).find(p => p.statut === "ACCEPTE");
    return `<article class="pil-rempl" data-zone data-passage="${esc(a.passage)}">
      <header><span class="pil-ico">${ico("remplacement")}</span><div><b>${esc(a.salarie || "")} ${tr("absent(e)")} · ${esc(jourNom(a.date))} ${esc(heureCourte(a.debut))}</b>
        <small>${ok ? `${tr("Remplacé(e) par")} ${esc(ok.prenom || "")}. ${tr("Le contrat de remplacement est signé.")}` : tr("Le passage n'est pas dû. Si vous le souhaitez, vous pouvez chercher un remplaçant : c'est vous qui décidez.")}</small></div></header>
      ${ok ? "" : `<div class="pil-rempl-liste" data-liste><button type="button" class="bouton petit-bouton" data-voir-rempl>${tr("Chercher un remplaçant")}</button></div>`}
      <p class="erreur" data-erreur hidden></p></article>`;
  }).join("");
  zone.querySelectorAll("[data-voir-rempl]").forEach(b => b.onclick = async () => {
    const art = b.closest("[data-passage]"), liste = art.querySelector("[data-liste]");
    b.disabled = true;
    const c = await rpc("cesu_remplacants", { p_passage: art.dataset.passage }).catch(() => []);
    liste.innerHTML = !c?.length ? `<p class="petit">${tr("Aucun Cleaner libre pour l'instant. Le passage n'est pas dû ; Cleaneroo vous préviendra si quelqu'un se libère.")}</p>`
      : `<p class="petit">${tr("Choisissez jusqu'à 3 personnes : le premier qui accepte vient. En proposant, vous signez le contrat de remplacement préparé par Cleaneroo (un seul passage, même salaire horaire). Pas de frais de mise en relation pour un remplacement.")}</p>
        <ul>${c.map(x => `<li><b>${esc(x.prenom || "")}</b> <span class="petit">${x.km != null ? `${x.km} km · ` : ""}${x.experience_ans ? `${x.experience_ans} ${tr("ans d'expérience")}` : tr("Débutant(e)")}${x.a_references ? ` · ${tr("a des références")}` : ""}</span>
          ${x.propose ? `<span class="cesu-pastille doux">${esc(tr({ PROPOSE: "Proposé", REFUSE: "Non disponible", POURVU: "Pourvu", ACCEPTE: "Accepté" }[x.propose] || x.propose))}</span>`
            : `<button type="button" class="lien-bouton" data-proposer="${esc(x.id)}">${tr("Lui proposer")}</button>`}</li>`).join("")}</ul>`;
    traduireZone(liste);
    liste.querySelectorAll("[data-proposer]").forEach(p => p.onclick = () => agir(p, () => rpc("cesu_proposer_remplacement", { p_passage: art.dataset.passage, p_salarie: p.dataset.proposer }), recharger));
  });
}
/** Cleaner : remplacements qu'on lui propose. */
export async function brancherRemplacementsSalarie(racine, recharger, agir) {
  const zone = racine.querySelector("[data-remplacements-salarie]");
  if (!zone) return;
  const r = await rpc("cesu_mes_remplacements").catch(() => null);
  const prop = r?.proposes || [];
  if (!prop.length) { zone.remove(); return; }
  zone.innerHTML = `<h2 class="czp-titre">${tr("Remplacements proposés")}</h2>` + prop.map(p => `<article class="pil-rempl" data-zone>
    <header><span class="pil-ico">${ico("remplacement")}</span><div><b>${esc(jourNom(p.date))} · ${esc(heureCourte(p.debut))} · ${hm(p.minutes)} · ${esc(p.ville || "")}</b>
      <small>${euros(p.salaire_net_c)} ${tr("net de l'heure. Le premier qui accepte a le remplacement. En acceptant, vous signez le contrat de remplacement (un seul passage).")}</small></div></header>
    <div class="cesu-boutons"><button type="button" class="bouton plein" data-accepter-rempl="${esc(p.id)}">${tr("J'accepte")}</button>
      <button type="button" class="bouton secondaire" data-refuser-rempl="${esc(p.id)}">${tr("Je ne peux pas")}</button></div>
    <p class="erreur" data-erreur hidden></p></article>`).join("");
  traduireZone(zone);
  zone.querySelectorAll("[data-accepter-rempl]").forEach(b => b.onclick = () => agir(b, () => rpc("cesu_repondre_remplacement", { p_id: b.dataset.accepterRempl, p_accepte: true }), recharger));
  zone.querySelectorAll("[data-refuser-rempl]").forEach(b => b.onclick = () => agir(b, () => rpc("cesu_repondre_remplacement", { p_id: b.dataset.refuserRempl, p_accepte: false }), recharger));
}
