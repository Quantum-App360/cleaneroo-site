// Back-office « Pré-lancement » (27/11/2026, validé par Michael) : avoir de la visibilité sur les clients et les Cleaneurs
// avant d'ouvrir, et savoir où ouvrir en premier. Données : tableau_prelancement() (base-inscriptions-fiables.sql).
import { supabase } from "./donnees.js";
import { esc } from "./commun.js";
import { icone } from "./icones.js";

const NOMS = { particulier: "Particuliers", entreprise: "Entreprises", pro: "Conciergeries", hotellerie: "Hôtellerie", cleaneur: "Cleaneurs" };
const DOSSIERS = [["BROUILLON", "Documents à envoyer"], ["A_VERIFIER", "À vérifier"], ["VALIDE", "Validés"], ["REFUSE", "Refusés"]];
const DOSSIERS_CESU = [["INCOMPLET", "Profil à compléter"], ["EN_VERIFICATION", "À vérifier"], ["VALIDE", "Validés"], ["RETIRE", "Retirés"]];
const jourParis = d => new Date(d).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const vraisCesu = comptes => (comptes || []).filter(c => c.salarie_cesu && !c.compte_test && c.role !== "admin");
/** Salariés CESU inscrits par jour (AAAA-MM-JJ, heure de Paris) ; fonctions pures, testées. */
export const cesuParJour = comptes => vraisCesu(comptes).reduce((o, c) => { if (c.cree_le) { const k = jourParis(c.cree_le); o[k] = (o[k] || 0) + 1; } return o; }, {});
export const dossiersCesu = comptes => vraisCesu(comptes).reduce((o, c) => { const k = c.cesu_statut || "INCOMPLET"; o[k] = (o[k] || 0) + 1; return o; }, {});
const dateHeure = d => new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export async function ecranPrelancement(vue, titre, brancherOnglets) {
  const [{ data: t, error }, comptes] = await Promise.all([supabase.rpc("tableau_prelancement"),
    supabase.rpc("admin_liste_comptes").then(r => r.data || [], () => [])]);
  if (error || !t) { vue.innerHTML = `${titre}<p class="erreur">${esc(error?.message || "Indisponible")}</p>`; brancherOnglets(); return; }
  const totaux = t.totaux || {}, jours = t.jours || [], secteurs = t.secteurs || [], incidents = t.incidents || [];
  // Salariés CESU et comptes de test (09/12/2026) : hors des clients ; les comptes de test sont déjà retirés par la base.
  const clients = Object.entries(totaux).filter(([k]) => k !== "cleaneur" && k !== "salarie_cesu").reduce((s, [, n]) => s + n, 0);
  const nbTest = (t.comptes_test || []).length;
  // Salariés CESU (30/12/2026, Vincent : « intègre les CESU dedans ») : comptés par jour d'inscription (heure de Paris), comptes de test exclus.
  const cesu = cesuParJour(comptes);
  jours.forEach(j => { j.cesu = cesu[j.jour] || 0; });
  const max = Math.max(1, ...jours.map(j => j.clients + j.cleaneurs + j.cesu));
  const s = t.sentinelle;
  const prets = secteurs.filter(x => x.valides > 0 && x.attente > 0);
  vue.innerHTML = `${titre}
    <p class="note">${s ? (s.ok ? `${icone("valide")} Inscriptions vérifiées automatiquement le ${dateHeure(s.le)} : elles fonctionnent.` : `${icone("alerte")} <b>Inscriptions en panne</b> (vérification du ${dateHeure(s.le)}) : ${esc(s.detail || "")}`) : "Première vérification automatique des inscriptions dans l'heure."}</p>
    ${incidents.length ? `<div class="carte" style="border-color:var(--corail);margin:12px 0"><h2 style="margin:0 0 6px;font-size:17px">${icone("alerte")} ${incidents.length} incident(s) d'inscription</h2>
      <p class="petit muet">Ces comptes ont été créés avec un profil minimal : complétez-les ou recontactez la personne.</p>
      ${incidents.map(i => `<div class="petit" style="padding:6px 0;border-top:1px solid var(--separateur)"><b>${esc(i.email || "?")}</b> · ${dateHeure(i.le)}<br><span class="muet">${esc(i.erreur)}</span>
        <button type="button" class="lien-bouton" data-incident="${esc(i.id)}">Marquer comme traité</button></div>`).join("")}</div>` : ""}
    <div class="bo-kpi" style="margin:12px 0">
      <div class="kpi"><b>${clients}</b><span>Clients inscrits</span></div>
      <div class="kpi"><b>${totaux.cleaneur || 0}</b><span>Cleaners inscrits</span></div>
      <div class="kpi"><b>${totaux.salarie_cesu || 0}</b><span>Salariés CESU</span></div>
      <div class="kpi"><b>${(t.dossiers || {}).VALIDE || 0}</b><span>Cleaners validés</span></div>
      <div class="kpi ${prets.length ? "" : "alerte"}"><b>${prets.length}</b><span>Secteurs prêts à ouvrir</span></div>
    </div>
    ${nbTest ? `<p class="petit muet" style="margin:-4px 0 12px">${nbTest} compte${nbTest > 1 ? "s" : ""} de test exclu${nbTest > 1 ? "s" : ""} de ces chiffres (rubrique « Comptes clients », filtre « Tous les comptes »).</p>` : ""}
    <div class="carte" style="margin:0 0 12px" data-bo-outre-mer><h2 style="margin:0 0 8px;font-size:17px">Outre-mer : inscriptions par territoire</h2><p class="petit muet">Chargement…</p></div>
    <div class="grille-2">
      <div class="carte"><h2 style="margin:0 0 8px;font-size:17px">Clients par type</h2>
        ${["particulier", "entreprise", "pro", "hotellerie"].map(k => `<p class="petit" style="margin:4px 0">${NOMS[k]} : <b>${k === "hotellerie" ? ((t.hotellerie || {}).hotel || 0) + ((t.hotellerie || {}).camping || 0) : totaux[k] || 0}</b></p>`).join("")}</div>
      ${(() => { const c = t.conciergeries || {};   // Inscriptions conciergeries et SCI (03/12/2026)
        return `<div class="carte"><h2 style="margin:0 0 8px;font-size:17px">Conciergeries et SCI inscrites</h2>
          <p class="petit" style="margin:4px 0">Conciergeries : <b>${c.conciergerie || 0}</b> · ${c.conciergerie_biens || 0} biens</p>
          <p class="petit" style="margin:4px 0">SCI : <b>${c.sci || 0}</b> · ${c.sci_biens || 0} biens</p>
          ${(c.liste || []).slice(0, 15).map(x => `<p class="petit muet" style="margin:4px 0">${esc(x.societe || "?")} · ${esc(x.ville || "")} · ${x.type === "sci" ? "SCI" : "conciergerie"}${x.biens ? ` · ${x.biens}` : ""} · ${dateHeure(x.le)}</p>`).join("")}</div>`; })()}
      ${(() => { const h = t.hotellerie || {};   // Inscriptions hôtels et campings (03/12/2026)
        return `<div class="carte"><h2 style="margin:0 0 8px;font-size:17px">Hôtels et campings inscrits</h2>
          <p class="petit" style="margin:4px 0">Hôtels : <b>${h.hotel || 0}</b> · ${h.hotel_unites || 0} chambres</p>
          <p class="petit" style="margin:4px 0">Campings : <b>${h.camping || 0}</b> · ${h.camping_unites || 0} hébergements</p>
          ${(h.liste || []).slice(0, 15).map(x => `<p class="petit muet" style="margin:4px 0">${esc(x.societe || "?")} · ${esc(x.ville || "")} · ${x.type === "hotel" ? "hôtel" : "camping"}${x.unites ? ` · ${x.unites}` : ""} · ${dateHeure(x.le)}</p>`).join("")}</div>`; })()}
      <div class="carte"><h2 style="margin:0 0 8px;font-size:17px">Dossiers des Cleaners</h2>
        ${DOSSIERS.map(([k, n]) => `<p class="petit" style="margin:4px 0">${n} : <b>${(t.dossiers || {})[k] || 0}</b></p>`).join("")}</div>
      ${(() => { const st = dossiersCesu(comptes);
        return `<div class="carte"><h2 style="margin:0 0 8px;font-size:17px">Dossiers des salariés CESU</h2>
          ${DOSSIERS_CESU.map(([k, n]) => `<p class="petit" style="margin:4px 0">${n} : <b>${st[k] || 0}</b></p>`).join("")}</div>`; })()}
    </div>
    ${(() => {   // Courbe lisible (02/12/2026) : axe des jours, valeurs au-dessus des barres, total de la période, message si vide.
      const totC = jours.reduce((x, j) => x + j.clients, 0), totN = jours.reduce((x, j) => x + j.cleaneurs, 0);
      const totS = jours.reduce((x, j) => x + j.cesu, 0);
      const court = d => new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
      const graduations = [max, Math.ceil(max / 2), 0].filter((x, i, a) => a.indexOf(x) === i);
      return `<div class="carte" style="margin-top:12px"><h2 style="margin:0 0 4px;font-size:17px">Inscriptions des 30 derniers jours</h2>
      <p class="petit" style="margin:0 0 10px"><span class="leg leg-clients"></span> Clients : <b>${totC}</b> &nbsp; <span class="leg leg-cleaneurs"></span> Cleaners : <b>${totN}</b> &nbsp; <span class="leg leg-cesu"></span> Salariés CESU : <b>${totS}</b> &nbsp;·&nbsp; comptes créés, administrateurs exclus</p>
      ${totC + totN + totS ? `<div class="histo-cadre"><div class="histo-axe-y">${graduations.map(g => `<span>${g}</span>`).join("")}</div>
        <div class="histo-zone"><div class="histo-inscriptions">${jours.map(j => `<div class="histo-col" title="${court(j.jour)} : ${j.clients} client(s), ${j.cleaneurs} Cleaner(s), ${j.cesu} salarié(s) CESU">
          <span class="h-clients" style="height:${(j.clients / max) * 100}%"></span><span class="h-cleaneurs" style="height:${(j.cleaneurs / max) * 100}%"></span><span class="h-cesu" style="height:${(j.cesu / max) * 100}%"></span>${j.clients + j.cleaneurs + j.cesu ? `<b class="histo-val">${j.clients + j.cleaneurs + j.cesu}</b>` : ""}</div>`).join("")}</div>
        <div class="histo-axe-x">${jours.map((j, i) => `<span>${i % 5 === 0 || i === jours.length - 1 ? court(j.jour) : ""}</span>`).join("")}</div></div></div>`
        : `<p class="muet" style="margin:6px 0">Aucune inscription sur les 30 derniers jours. La courbe s'affichera dès le premier compte créé.</p>`}</div>`; })()}
    <div class="carte" style="margin-top:12px"><h2 style="margin:0 0 4px;font-size:17px">Secteurs</h2>
      <p class="petit muet" style="margin:0 0 8px">Prêt à ouvrir : au moins un Cleaner validé et une demande qui attend. Les demandes en attente sont prévenues automatiquement à l'ouverture.</p>
      ${secteurs.length ? `<table class="tableau-simple"><tr><th>Ville</th><th>Clients</th><th>Demandes en attente</th><th>Cleaners validés</th><th>Cleaners en cours</th><th></th></tr>
      ${secteurs.map(x => `<tr><td>${esc(x.ville || "—")}</td><td>${x.clients}</td><td>${x.attente}</td><td>${x.valides ?? "—"}</td><td>${x.en_cours ?? "—"}</td>
        <td>${x.valides > 0 && x.attente > 0 ? `<b style="color:var(--succes)">Prêt à ouvrir</b>` : x.attente > 0 ? "Recruter ici" : ""}</td></tr>`).join("")}</table>`
      : `<p class="muet">Aucun secteur pour l'instant.</p>`}</div>`;
  vue.querySelectorAll("[data-incident]").forEach(b => b.onclick = async () => {
    b.disabled = true;
    const { error: e } = await supabase.rpc("incident_resolu", { p_id: b.dataset.incident });
    if (!e) b.closest("div").remove(); else b.disabled = false;
  });
  blocOutreMer(vue).catch(() => {});
  brancherOnglets();
}

// Outre-mer (12/12/2026) : inscriptions par territoire, via outre_mer_compteurs() (outils/base-outre-mer.sql).
export async function blocOutreMer(vue) {
  const boite = vue.querySelector("[data-bo-outre-mer]"); if (!boite) return;
  const [{ data, error }, { REGLES }] = await Promise.all([supabase.rpc("outre_mer_compteurs"), import("./regles.js")]);
  if (error || !data) { boite.querySelector("p").textContent = error?.message || "Indisponible"; return; }
  const lignes = REGLES.OUTRE_MER.map(t => ({ t, c: data[t.id] || {} }));
  const tot = k => lignes.reduce((s, l) => s + (l.c[k] || 0), 0);
  boite.innerHTML = `<h2 style="margin:0 0 8px;font-size:17px">Outre-mer : inscriptions par territoire</h2>
    <table class="petit" style="width:100%;border-collapse:collapse"><thead><tr style="text-align:left"><th>Territoire</th><th>Clients</th><th>Cleaners</th><th>Sans SIRET</th><th>Pros</th><th>Heure locale</th><th>Page</th></tr></thead><tbody>
    ${lignes.map(({ t, c }) => `<tr style="border-top:1px solid var(--separateur)"><td><b>${esc(t.nom)}</b>${t.premium ? " · premium" : ""}</td><td>${c.clients || 0}</td><td>${c.cleaners || 0}</td><td>${c.sans_siret || 0}</td><td>${c.pros || 0}</td>
      <td>${new Date().toLocaleTimeString("fr-FR", { timeZone: t.fuseau, hour: "2-digit", minute: "2-digit" })}</td><td><a href="#/outre-mer/${esc(t.id)}">Voir</a></td></tr>`).join("")}
    <tr style="border-top:2px solid var(--separateur)"><td><b>Total</b></td><td><b>${tot("clients")}</b></td><td><b>${tot("cleaners")}</b></td><td><b>${tot("sans_siret")}</b></td><td><b>${tot("pros")}</b></td><td></td><td></td></tr></tbody></table>
    <p class="petit muet" style="margin-top:8px">Comptés à partir du code postal du profil. Les compteurs publics des pages territoires ne s'affichent qu'à partir de 5 inscrits.</p>`;
}
