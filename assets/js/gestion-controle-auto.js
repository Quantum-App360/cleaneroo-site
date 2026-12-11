// Back-office « Contrôle automatique » (10/12/2026, Michael : « un tableau de bord de suivi pour qu'on ait une visu »).
// Lit les fichiers écrits par le contrôle régulier (outils/controle_ecrans.py, lancé par la tâche planifiée de nuit) :
//   /assets/data/controle/historique.json (un résumé par contrôle) et /assets/data/controle/dernier.json (détail du dernier).
// Affiche : état du dernier contrôle, courbe des problèmes, ce que le robot a corrigé, ce qui reste, avec un lien vers l'écran de la démo.
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const TYPES = {
  non_traduit: "Texte non traduit", autre_langue: "Texte dans une autre langue", suspect: "Texte suspect", debordement: "Élément qui déborde",
  coupe: "Texte de bouton coupé", chevauchement: "Éléments qui se chevauchent", lien: "Lien cassé", image: "Image cassée", sans_nom: "Bouton sans nom",
  erreur: "Erreur de la page", chargement: "Écran bloqué sur « Chargement »",
};
const ESPACES = { visiteur: "Visiteur", particulier: "Particulier", entreprise: "Professionnel", hotellerie: "Hôtel ou camping", pro: "Conciergerie ou SCI", cleaneur: "Cleaner", cesu: "Salarié sans SIRET (CESU et TESE)", admin: "Back-office" };
const APP = { ordinateur: "Ordinateur", tablette: "Tablette", telephone: "Téléphone" };
const date = d => new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Courbe en barres des derniers contrôles (exportée pour les tests). */
export function barres(hist, n = 30) {
  const h = hist.slice(-n), max = Math.max(1, ...h.map(x => x.problemes));
  return h.map(x => ({ date: x.date, problemes: x.problemes, hauteur: Math.round(100 * x.problemes / max), corrige: (x.corrections || []).length }));
}

export async function ecranControleAuto(vue, titre, rebrancher = () => {}) {
  vue.innerHTML = `${titre}<p class="muet">Chargement…</p>`; rebrancher();
  const lire = async f => { try { const r = await fetch(`/assets/data/controle/${f}?t=${Date.now()}`); return r.ok ? r.json() : null; } catch { return null; } };
  const [hist, dernier, appris] = await Promise.all([lire("historique.json"), lire("dernier.json"), lire("apprentissage.json")]);
  if (!hist?.length) { vue.innerHTML = `${titre}<p class="muet">Aucun contrôle automatique pour l'instant : le premier aura lieu cette nuit.</p>`; return rebrancher(); }
  const d = hist[hist.length - 1], avant = hist[hist.length - 2], ecart = avant ? d.problemes - avant.problemes : 0;
  const b = barres(hist), lignes = [];
  (dernier?.resultats || []).forEach(x => x.problemes.forEach(p => lignes.push({ ...p, espace: x.espace, ecran: x.ecran, langue: x.langue, appareil: x.appareil, route: x.route })));
  const parType = Object.entries(d.parType || {}).sort((a, c) => c[1] - a[1]);
  const corrections = hist.slice().reverse().filter(x => (x.corrections || []).length).slice(0, 10);
  vue.innerHTML = `${titre}
    <p class="muet">Deux fois par jour (3h17 et 15h17), le robot ouvre tous les écrans de la démo (8 espaces, 4 langues, ordinateur, tablette et téléphone), relève les problèmes,
      corrige ceux qui peuvent l'être sans risque (traductions, mise en page), vérifie que tous les tests passent, puis met en ligne. Il apprend de chaque défaut pour ne plus le refaire. Le reste vous est signalé ici.</p>
    <div class="bo-kpi" style="margin:12px 0">
      <div class="kpi"><b>${d.controles}</b><span>Écrans contrôlés</span></div>
      <div class="kpi"><b style="color:${d.problemes ? "#C2410C" : "#12A234"}">${d.problemes}</b><span>Problèmes restants${avant ? ` (${ecart > 0 ? "+" : ""}${ecart})` : ""}</span></div>
      <div class="kpi"><b style="color:#12A234">${d.sains}</b><span>Écrans sans problème</span></div>
      <div class="kpi"><b>${(d.corrections || []).length}</b><span>Corrigés au dernier passage</span></div></div>
    <p class="petit muet">Dernier contrôle : ${date(d.date)}${d.duree ? ` · ${Math.round(d.duree / 60)} min` : ""}${d.complet === false ? " · incomplet" : ""}</p>
    <div class="carte" style="margin-top:12px"><h2 style="margin:0 0 10px;font-size:17px">Problèmes, contrôle après contrôle</h2>
      <div class="ca-barres" role="img" aria-label="Nombre de problèmes des ${b.length} derniers contrôles">${b.map(x => `<div title="${esc(date(x.date))} : ${x.problemes} problème(s)${x.corrige ? `, ${x.corrige} correction(s)` : ""}">
        <span style="height:${Math.max(3, x.hauteur)}%;background:${x.problemes ? "#E58A00" : "#12A234"}"></span>${x.corrige ? "<i></i>" : ""}</div>`).join("")}</div>
      <p class="petit muet" style="margin:6px 0 0">Point vert sous une barre : le robot a corrigé quelque chose ce jour-là.</p></div>
    <div class="grille-2" style="margin-top:12px">
      <div class="carte"><h2 style="margin:0 0 8px;font-size:17px">Par type</h2>${parType.map(([k, n]) => `<p class="petit" style="margin:4px 0">${esc(TYPES[k] || k)} : <b>${n}</b></p>`).join("") || `<p class="petit" style="color:#12A234"><b>Aucun problème.</b></p>`}</div>
      <div class="carte"><h2 style="margin:0 0 8px;font-size:17px">Dernières corrections du robot</h2>${corrections.map(x => `<p class="petit" style="margin:6px 0"><b>${esc(date(x.date))}</b><br>${x.corrections.map(c => `· ${esc(c)}`).join("<br>")}</p>`).join("") || `<p class="muet petit">Rien à corriger pour l'instant.</p>`}</div></div>
    <div class="carte" style="margin-top:12px"><h2 style="margin:0 0 8px;font-size:17px">Ce que le robot a appris (${(appris?.lecons || []).filter(l => !l.perimee).length} leçons)</h2>
      <p class="petit muet" style="margin:0 0 8px">Chaque défaut rencontré devient une règle : le robot la relit à chaque passage et vérifie d'avance qu'il ne revient pas.</p>
      ${(appris?.lecons || []).filter(l => !l.perimee).map(l => `<details style="margin:6px 0"><summary><b>${esc(l.probleme)}</b> <span class="petit muet">· vu ${l.vu} fois · depuis le ${esc(new Date(l.depuis).toLocaleDateString("fr-FR"))}</span></summary>
        <p class="petit" style="margin:6px 0 0"><b>Cause :</b> ${esc(l.cause)}<br><b>Règle :</b> ${esc(l.regle)}<br><b>Prévention :</b> ${esc(l.prevention)}</p></details>`).join("") || `<p class="petit muet">Aucune leçon pour l'instant.</p>`}</div>
    <div class="carte" style="margin-top:12px"><h2 style="margin:0 0 8px;font-size:17px">Ce qui reste à voir</h2>
      ${lignes.length ? `<table class="tableau-simple"><tr><th>Espace</th><th>Écran</th><th>Langue</th><th>Appareil</th><th>Problème</th><th>Détail</th><th></th></tr>
        ${lignes.slice(0, 200).map(l => `<tr><td>${esc(ESPACES[l.espace] || l.espace)}</td><td>${esc(l.ecran)}</td><td>${esc(String(l.langue).toUpperCase())}</td><td>${esc(APP[l.appareil] || l.appareil)}</td>
          <td>${esc(TYPES[l.type] || l.type)}</td><td><small>${esc(l.detail)}</small></td>
          <td><a class="bouton secondaire petit-bouton" target="_blank" rel="noopener" href="/demo.html">Voir</a></td></tr>`).join("")}</table>
        ${lignes.length > 200 ? `<p class="petit muet">… et ${lignes.length - 200} autre(s).</p>` : ""}` : `<p class="petit" style="color:#12A234"><b>Tous les écrans sont sans problème.</b></p>`}</div>
    <style>.ca-barres{display:flex;align-items:flex-end;gap:4px;height:140px;padding:4px 0;border-bottom:1px solid rgba(127,140,160,.3)}
      .ca-barres>div{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;position:relative;min-width:6px}
      .ca-barres span{display:block;width:100%;border-radius:4px 4px 0 0}.ca-barres i{position:absolute;bottom:-9px;width:6px;height:6px;border-radius:50%;background:#12A234}</style>`;
  rebrancher();
}
