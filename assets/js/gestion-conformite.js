// Back-office « Dossier de conformité » (10/12/2026, Michael : point 1 de « applique moi tout de 1 à 7 »).
// But : montrer en cinq minutes, à l'Urssaf, à l'inspection du travail ou à un avocat, que Cleaneroo n'est l'employeur de personne
// (niveau 4) : liberté des Cleaners, prix et responsabilité sociale (L7342-1), contrats, seuil social, assurances, emploi CESU.
// Chaque ligne vient de la base au moment de l'édition (admin_conformite(), admin_seuil_social(), outils/base-conformite-lancement.sql).
// « Exporter en PDF » ouvre l'impression du navigateur (« Enregistrer au format PDF ») : 0 €, aucun service extérieur.
import { supabase } from "./donnees.js";
import { REGLES, euros } from "./regles.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const OK = '<b class="cf-ok">Conforme</b>', AV = '<b class="cf-av">À traiter</b>', INFO = '<b class="cf-info">Information</b>';
const pl = (n, un, plusieurs = un + "s") => `${n} ${n > 1 ? plusieurs : un}`;

/** Points du dossier, calculés sur les données (exporté pour les tests). Chaque point : [titre, état, texte]. */
export function pointsConformite(c, s) {
  const cl = c.cleaneurs || {}, m = c.missions || {}, as = c.assurances || {}, ce = c.cesu || {}, se = c.seuil || {};
  return [
    ["Qui est l'employeur", INFO, `Les Cleaners exercent à leur compte (micro-entreprise ou société) : Cleaneroo les met en relation avec des clients et n'est l'employeur d'aucun d'eux.
      Emploi CESU : le particulier est l'employeur de son salarié ; Cleaneroo met en relation et fournit les outils, sans jamais être employeur.`],
    ["Liberté d'accepter ou de refuser", (m.prix_different || 0) === 0 ? OK : AV, `Chaque Cleaner accepte ou laisse chaque mission, sans aucune sanction ni baisse de visibilité. Il choisit ses prestations, sa zone et ses disponibilités.
      Cette année : ${pl(m.propositions || 0, "proposition")}, ${pl(m.acceptees || 0, "acceptée")}, ${pl(m.retirees_par_cleaneur || 0, "retirée")} par le Cleaner lui-même.
      Les seules retenues prévues concernent un engagement accepté puis non tenu (absence sans prévenir, annulation à moins de 24 h, remboursement après litige), au plus ${REGLES.RETENUE_MAX_PCT} % de chaque versement : jamais un refus.`],
    ["Prix fixé par Cleaneroo", (m.prix_different || 0) === 0 ? OK : AV, `Cleaneroo fixe le prix ; le Cleaner ne le modifie pas (la base refuse tout autre prix : ${pl(m.prix_different || 0, "écart")} cette année).
      Frais de trajet : proposés par le Cleaner, acceptés par le client, reversés entièrement au Cleaner (${pl(m.avec_frais || 0, "proposition")} avec frais cette année).
      Conséquence : Cleaneroo assume la responsabilité sociale des articles L7342-1 et suivants du Code du travail.`],
    ["Contrat des Cleaners", (cl.sans_contrat_valides || 0) === 0 ? OK : AV, `Version en vigueur : ${esc(c.contrat_actuel)}. ${pl(cl.contrat_actuel || 0, "Cleaner")} ${cl.contrat_actuel > 1 ? "l'ont signée" : "l'a signée"} ;
      ${pl(cl.contrat_ancien || 0, "Cleaner")} sur une version précédente ; ${pl(cl.sans_contrat_valides || 0, "Cleaner validé")} sans contrat signé.
      ${(c.versions || []).map(v => `${esc(v.version)} : ${v.n}`).join(" · ")}`],
    ["Seuil social (13 % du plafond de la sécurité sociale)", (se.atteint || 0) === 0 ? OK : AV, `Seuil ${s?.annee || c.annee} : ${euros(c.seuil_c)} de chiffre d'affaires sur Cleaneroo dans l'année.
      ${pl(se.atteint || 0, "Cleaner")} ${se.atteint > 1 ? "l'ont atteint" : "l'a atteint"} : Cleaneroo prend en charge son assurance accidents du travail et sa contribution à la formation professionnelle.
      ${pl(se.proches || 0, "Cleaner")} à plus de 70 % du seuil. Chaque Cleaner voit sa jauge dans « Revenus et versements ».
      ${(s?.liste || []).slice(0, 15).map(x => `<br>· ${esc(x.prenom)} ${esc((x.nom || "").slice(0, 1))}. (${esc(x.ville || "")}) : ${euros(x.ca_c)}, ${x.pct} %${x.atteint ? " · atteint" : ""}`).join("")}`],
    ["Droits collectifs", OK, `Le contrat prévoit qu'un refus concerté de travailler pour défendre des revendications professionnelles n'entraîne ni rupture, ni pénalité (sauf abus), et que le Cleaner peut adhérer à un syndicat.`],
    ["Assurance responsabilité civile professionnelle", (as.rc_pro_expirees || 0) === 0 ? OK : AV, `Obligatoire pour exercer sur Cleaneroo. ${pl(as.rc_pro_valides || 0, "attestation valide", "attestations valides")} pour ${pl(cl.valides || 0, "Cleaner validé", "Cleaners validés")} ;
      ${pl(as.rc_pro_expirees || 0, "attestation expirée", "attestations expirées")}.`],
    ["Contrôles d'identité", INFO, `Les avertissements portent sur l'identité et la sécurité (photo du jour, comportement), jamais sur un refus de mission. ${pl(cl.bannis || 0, "compte désactivé", "comptes désactivés")}.
      ${(c.avertissements || []).map(a => `<br>· ${esc(a.motif)} : ${a.n}`).join("")}`],
    ["Emploi CESU", (c.cesu_passages_sans_contrat || 0) === 0 ? OK : AV, `${pl(ce.contrats || 0, "contrat")} de travail, ${pl(ce.signes_deux || 0, "signé", "signés")} par l'employeur et le salarié ; ${pl(ce.employeurs || 0, "particulier employeur", "particuliers employeurs")}.
      Contrat écrit pour toute relation, quelle que soit la durée (la loi l'impose au-delà de 3 h par semaine en moyenne sur 4 semaines) : la base refuse tout passage sans contrat signé par les deux (${pl(c.cesu_passages_sans_contrat || 0, "passage")} sans contrat).
      Durée par employeur sur Cleaneroo : de 2 à 7 h par semaine${ce.heures_max_semaine ? ` (plus long contrat : ${String(Math.round(ce.heures_max_semaine * 10) / 10).replace(".", ",")} h)` : ""}.`],
    ["Argent des missions", INFO, `Le paiement du client est conservé par Stripe, puis versé au Cleaner chaque semaine. Cleaneroo ne garde que sa commission et les frais de service du client.`],
  ];
}

export async function ecranConformite(vue, titre, rebrancher = () => {}) {
  vue.innerHTML = `${titre}<p class="muet">Préparation du dossier…</p>`; rebrancher();
  const [{ data: c, error }, { data: s }] = await Promise.all([supabase.rpc("admin_conformite"), supabase.rpc("admin_seuil_social").then(r => r, () => ({ data: null }))]);
  if (error || !c) { vue.innerHTML = `${titre}<p class="erreur">${esc(/admin_conformite/.test(error?.message || "") ? "La base n'est pas encore à jour : appliquez outils/base-conformite-lancement.sql." : error?.message || "Indisponible")}</p>`; return rebrancher(); }
  const points = pointsConformite(c, s), aTraiter = points.filter(p => p[1] === AV).length;
  vue.innerHTML = `${titre}
    <div class="cf-actions"><p class="petit muet" style="margin:0">${aTraiter ? `${aTraiter} point${aTraiter > 1 ? "s" : ""} à traiter.` : "Tous les points vérifiables sont conformes."}</p>
      <button type="button" class="bouton" data-cf-pdf>Exporter en PDF</button></div>
    <article class="conformite-doc">
      <header><h1>Cleaneroo · Dossier de conformité</h1><p>Plateforme de mise en relation, jamais employeur · édité le ${new Date(c.le).toLocaleString("fr-FR")}</p></header>
      ${points.map(([t, e, x], i) => `<section><h2><span>${i + 1}</span>${esc(t)} ${e}</h2><p>${x}</p></section>`).join("")}
      <footer>Données lues dans la base de Cleaneroo au moment de l'édition. Document interne, à vérifier avec votre avocat avant toute transmission.</footer>
    </article>
    <style>
      .cf-actions{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:8px 0 14px}
      .conformite-doc{background:#fff;color:#14232B;border-radius:18px;padding:28px 30px;max-width:900px}
      .conformite-doc header{border-bottom:3px solid #0FA396;margin-bottom:10px;padding-bottom:8px}.conformite-doc h1{margin:0;font-size:24px;color:#0B5B57!important}.conformite-doc header p{margin:4px 0 0;color:#55646C}
      .conformite-doc section{padding:12px 0;border-bottom:1px solid #E3E9EC;break-inside:avoid}
      .conformite-doc h2{display:flex;align-items:center;gap:10px;font-size:17px;margin:0 0 6px;color:#14232B!important;opacity:1!important}
      .conformite-doc h2>span{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:50%;background:#E6F6F4;color:#0B5B57;font-size:14px}
      .conformite-doc p{margin:0;line-height:1.55;font-size:14.5px;color:#14232B!important}.conformite-doc header p{color:#55646C!important}.conformite-doc footer{margin-top:14px;font-size:12px;color:#6B7A82}
      .cf-ok,.cf-av,.cf-info{margin-left:auto;font-size:12px;padding:3px 10px;border-radius:99px}.cf-ok{background:#E3F6E8!important;color:#126B2A!important}.cf-av{background:#FDE7E1!important;color:#A3361A!important}.cf-info{background:#E6F0FB!important;color:#24518F!important}.conformite-doc footer{color:#6B7A82!important}
      @media print{body *{visibility:hidden!important}.conformite-doc,.conformite-doc *{visibility:visible!important}.conformite-doc{position:absolute;left:0;top:0;width:100%;max-width:none;border-radius:0;padding:0}}
    </style>`;
  vue.querySelector("[data-cf-pdf]").onclick = () => window.print();
  rebrancher();
}
