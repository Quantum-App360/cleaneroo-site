/* Bandeau « agent » en tête des rubriques du back-office (étape 1 de la maquette du 09/12/2026).
 * Un anneau, une phrase et 3 chiffres, calculés uniquement à partir des vrais chiffres du pilotage
 * (gestion-pilotage.js, fonction chiffres) : aucune donnée inventée. Rubrique sans chiffres fiables : pas de bandeau. */

const pluriel = (n, mot, motP = mot + "s") => `${n} ${n > 1 ? motP : mot}`;
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : null);
const ok = (...v) => v.every(x => x !== null && x !== undefined);

/** Agents par rubrique : nom, couleur, et calcul à partir des chiffres. */
const AGENTS = {
  demandes: { nom: "Dispatch", couleur: "#E5603A", calcul: c => {
    if (!ok(c.demandesAVerifier, c.demandesAValider, c.demandesEnLigne, c.demandesEnCours)) return null;
    const actives = c.demandesAVerifier + c.demandesAValider + c.demandesEnLigne + c.demandesEnCours;
    return { taux: pct(actives - c.demandesAVerifier, actives), tauxLabel: "déjà vérifiées",
      phrase: c.demandesAVerifier ? `${pluriel(c.demandesAVerifier, "demande")} à vérifier avant la mise en ligne.` : "Aucune demande n'attend de vérification.",
      kpi: [[c.demandesEnLigne, "en ligne"], [c.demandesEnCours, "en cours"], [c.demandesAValider, "à valider par le client"]] };
  } },
  dossiers: { nom: "Recrutement", couleur: "#F2C27B", calcul: c => {
    if (!ok(c.cleaners, c.valides, c.aVerifierDossiers, c.aCompleter)) return null;
    return { taux: pct(c.valides, c.cleaners), tauxLabel: "indépendants validés",
      phrase: c.aVerifierDossiers ? `${pluriel(c.aVerifierDossiers, "dossier")} à vérifier : les pièces sont arrivées.` : "Aucun dossier n'attend de vérification.",
      kpi: [[c.valides, "indépendants validés"], [c.aCompleter, "dossiers indépendants à compléter"], [c.aCorriger ?? 0, "à corriger"]] };   // 22/12/2026 : les salariés CESU ont leur rubrique
  } },
  carte: { nom: "Couverture", couleur: "#7FB4F0", calcul: c => {
    if (!ok(c.secteursPrets, c.secteursARecruter)) return null;
    const aRecruter = c.secteursARecruter.length;
    return { taux: pct(c.secteursPrets, c.secteursPrets + aRecruter), tauxLabel: "villes demandées couvertes",
      phrase: aRecruter ? `${pluriel(aRecruter, "ville")} où des clients attendent sans Cleaner validé.` : "Toutes les villes demandées ont un Cleaner validé.",
      kpi: [[c.valides ?? "…", "Cleaners validés"], [aRecruter, "villes à recruter"], [c.sansSecteur ?? 0, "validés sans secteur"]] };
  } },
  cesu: { nom: "Compta", couleur: "#9FD9D2", calcul: c => {
    // 22/12/2026 : chiffres exacts lus sur l'écran Emploi sans SIRET (avant : « validés » = total moins à valider, donc 100 % à tort).
    if (ok(c.cesuTotal, c.cesuAVerifier, c.cesuValides, c.cesuIncomplets)) return { taux: pct(c.cesuValides, c.cesuTotal), tauxLabel: "salariés validés",
      phrase: c.cesuAVerifier ? `${pluriel(c.cesuAVerifier, "salarié")} CESU ${c.cesuAVerifier > 1 ? "attendent" : "attend"} ta décision (pièce ou dossier).`
        : c.cesuIncomplets ? `Aucun dossier n'attend ta décision ; ${pluriel(c.cesuIncomplets, "profil incomplet", "profils incomplets")} à relancer.` : "Aucun salarié CESU n'attend de validation.",
      kpi: [[c.cesuTotal, "salariés CESU"], [c.cesuAVerifier, "à vérifier"], [c.cesuValides, "validés"]] };
    if (!ok(c.salariesCesu, c.cesuAValider)) return null;
    return null;   // sans les chiffres exacts de l'écran, pas de bandeau plutôt qu'un taux faux
  } },
  litiges: { nom: "Qualité", couleur: "#B9A6F0", calcul: c => {
    if (!ok(c.litiges, c.supportAValider)) return null;
    const retard = c.supportRetard || 0;
    return { taux: pct(c.supportAValider - retard, c.supportAValider) ?? 100, tauxLabel: "réponses dans les délais",
      phrase: c.litiges || retard ? `${pluriel(c.litiges, "litige ouvert", "litiges ouverts")}${retard ? `, ${pluriel(retard, "réponse en retard", "réponses en retard")}` : ""}.` : "Aucun litige ouvert, aucune réponse en retard.",
      kpi: [[c.litiges, "litiges ouverts"], [c.supportAValider, "support à valider"], [retard, "en retard"]] };
  } },
};
AGENTS.verifier = AGENTS.inscriptions = AGENTS.dossiers;
AGENTS.secteurs = AGENTS.zones = AGENTS.carte;
AGENTS.support = AGENTS.controle = AGENTS.litiges;

/** HTML du bandeau, ou "" si la rubrique n'a pas d'agent ou pas de chiffres fiables. */
export function bandeauAgent(onglet, c) {
  const a = AGENTS[onglet];
  const d = a && c ? a.calcul(c) : null;
  if (!d) return "";
  const t = d.taux, deg = t === null ? 0 : Math.max(0, Math.min(100, t)) * 3.6, aff = t === null ? "—" : `${t} %`;
  const kpi = d.kpi.map(([n, l]) => `<div class="bo-agent-kpi"><b>${n}</b><span>${l}</span></div>`).join("");
  return `<section class="bo-agent" style="--agent:${a.couleur}" aria-label="Résumé de l'agent ${a.nom}">
    <div class="bo-agent-anneau" role="img" aria-label="${aff} ${d.tauxLabel}"><i style="background:conic-gradient(var(--agent) 0 ${deg}deg, rgba(255,255,255,.08) ${deg}deg 360deg)"></i><span><b>${aff}</b><small>${d.tauxLabel}</small></span></div>
    <div class="bo-agent-texte"><div class="bo-agent-nom"><i aria-hidden="true"></i>Agent ${a.nom} · en direct</div><p>${d.phrase}</p></div>
    <div class="bo-agent-kpis">${kpi}</div>
  </section>`;
}

/** Pose le bandeau juste sous le titre et la description de la rubrique (sans rien effacer). */
export function poserBandeau(vue, onglet, c) {
  if (!vue || vue.querySelector(".bo-agent")) return;
  const html = bandeauAgent(onglet, c);
  if (!html) return;
  const repere = vue.querySelector(":scope > .bo-description") || vue.querySelector(":scope > .trait-corail") || vue.querySelector(":scope > .bo-titre");
  if (repere) repere.insertAdjacentHTML("afterend", html);
}
