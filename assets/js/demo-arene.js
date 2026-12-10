/* L'arène (10 décembre 2026, maquette « Studio démo · l'arène » validée par Michael) : en tête du sommaire de la démo.
 *  - les espaces en monolithes de verre sur un anneau 3D, avec les photos des espaces (illustrations de Vincent) ;
 *  - des rayons lumineux relient l'espace choisi aux espaces avec lesquels il échange ;
 *  - « Plonger » : le monolithe grandit, puis l'espace s'ouvre (vraie page dans son cadre, comme avant) ;
 *  - santé : la couleur de chaque monolithe vient du dernier rapport du robot de contrôle (demo-controle.js), jamais inventée ;
 *  - « Scanner » : un faisceau tourne autour de l'anneau, puis ouvre le contrôle des écrans ;
 *  - mode présentation : l'anneau tourne seul, une phrase par espace (pour un rendez-vous).
 * Purement visuel : aucune donnée n'est lue ni écrite en dehors du rapport déjà enregistré par le robot. */
import { tr } from "./langue.js";
import { ESPACES_DEMO, photoEspace, ecransEspace } from "./demo-ecrans.js";

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** Espaces qui échangent avec chacun (messages, demandes, missions) : sert aux rayons lumineux. */
export const LIENS_ARENE = {
  visiteur: ["particulier", "cleaneur"], particulier: ["cleaneur", "admin"], entreprise: ["cleaneur", "admin"], hotellerie: ["cleaneur", "admin"],
  pro: ["cleaneur", "admin"], cleaneur: ["particulier", "admin", "societe"], societe: ["cleaneur", "admin"], cesu: ["particulier", "admin"],
  admin: ["particulier", "cleaneur", "pro", "hotellerie"],
};

/** Santé d'un espace d'après le dernier rapport : null si l'espace n'a pas été contrôlé. */
export function santeEspace(rapport, type) {
  const lignes = (rapport?.resultats || []).filter(x => x.espace === type);
  if (!lignes.length) return null;
  const problemes = lignes.reduce((s, x) => s + x.problemes.length, 0);
  return { controles: lignes.length, problemes, niveau: problemes === 0 ? "ok" : problemes <= 3 ? "moyen" : "alerte" };
}

const COULEUR_SANTE = { ok: "#2FD39A", moyen: "#F5C451", alerte: "#F06A4A" };

/** HTML de l'arène. `i` : espace face à l'écran ; `presentation` : l'anneau tourne seul. */
export function arene({ i = 0, avant = null, rapport = null, presentation = false, scan = false } = {}) {
  const E = ESPACES_DEMO, n = E.length, pas = 360 / n, rayon = Math.round(150 / Math.tan(Math.PI / n)) + 40;
  const brut = i; i = ((i % n) + n) % n;
  // L'anneau part de l'ancienne position puis tourne vers la nouvelle (la page la règle juste après l'affichage).
  const rotFinale = -brut * pas, rotDepart = avant === null ? rotFinale : -avant * pas;
  const face = E[i], liens = LIENS_ARENE[face.type] || [];
  const sante = E.map(e => santeEspace(rapport, e.type));
  const aRevoir = sante.reduce((s, x) => s + (x?.problemes || 0), 0), controle = sante.some(Boolean);
  const monolithes = E.map((e, k) => {
    let d = ((k - i) % n + n) % n; if (d > n / 2) d -= n;
    const s = sante[k], lie = liens.includes(e.type), couleur = s ? COULEUR_SANTE[s.niveau] : e.couleur;
    const etat = s ? (s.problemes ? `${s.problemes} ${tr(s.problemes > 1 ? "points à revoir" : "point à revoir")}` : tr("Tout est bon")) : tr("Pas encore contrôlé");
    return `<button type="button" class="ar-mono ${d === 0 ? "face" : ""} ${lie ? "lie" : ""}" data-arene-i="${k}" aria-label="${esc(tr(e.nom))}"
      style="--angle:${k * pas}deg;--rayon:${rayon}px;--couleur:${couleur};--loin:${Math.abs(d)};--photo:url('${photoEspace(e.type)}');--delai:${(k * 0.18).toFixed(2)}s">
      <span class="ar-photo"></span><span class="ar-voile"></span>${scan ? `<span class="ar-faisceau"></span>` : ""}
      <span class="ar-texte"><small style="color:${s ? couleur : "#BFD7FF"}">${esc(etat)}</small><b>${esc(tr(e.nom))}</b><span>${ecransEspace(e.type).length} ${tr("écrans")}</span></span>
      <span class="ar-colonne"></span></button>`;
  }).join("");
  const points = E.map((e, k) => `<button type="button" class="ar-point ${k === i ? "choisi" : ""}" data-arene-i="${k}" aria-label="${esc(tr(e.nom))}" style="--couleur:${e.couleur}"></button>`).join("");
  const rayons = liens.map((t, k) => `<span class="ar-rayon" style="--k:${k};--n:${liens.length}"></span>`).join("");
  const titre = controle && !presentation ? `${aRevoir} ${tr(aRevoir > 1 ? "points à revoir" : "point à revoir")}` : tr(face.nom);
  const sous = presentation ? tr(face.phrase)
    : controle ? tr("Couleurs du dernier contrôle des écrans : vert, tout est bon ; jaune, quelques points ; rouge, à revoir en priorité.")
      : tr("Faites tourner l'arène, choisissez un espace, plongez dedans : il s'ouvre tel que son utilisateur le voit vraiment.");
  return `<section class="ar ${presentation ? "presentation" : ""}" aria-label="${esc(tr("L'arène des espaces"))}">
    <div class="ar-aurore a1"></div><div class="ar-aurore a2"></div><div class="ar-sol"><i></i></div>
    <div class="ar-tete"><div class="ar-sur">${presentation ? tr("Présentation") : controle ? tr("Contrôle des écrans") : tr("Studio démo")} · ${n} ${tr("espaces")}</div>
      <h1>${esc(titre)}</h1><p>${esc(sous)}</p></div>
    <div class="ar-scene"><div class="ar-anneau" data-rot="${rotFinale}deg" style="--rot:${rotDepart}deg;--rayon:${rayon}px">${monolithes}</div>${rayons}</div>
    <div class="ar-commandes">
      <button type="button" class="ar-rond" data-arene-pas="-1" aria-label="${esc(tr("Espace précédent"))}">‹</button>
      <div class="ar-points">${points}</div>
      <button type="button" class="ar-rond" data-arene-pas="1" aria-label="${esc(tr("Espace suivant"))}">›</button>
      <button type="button" class="ar-plonger" data-arene-plonger="${face.type}">${tr("Plonger dans")} ${esc(tr(face.nom))}</button>
      <button type="button" class="ar-second" data-arene-scan>${tr(controle ? "Relancer le contrôle" : "Scanner tous les espaces")}</button>
      <button type="button" class="ar-second ar-cmd" data-palette><span>${tr("Aller à…")}</span><kbd>Ctrl K</kbd></button>
      <button type="button" class="ar-second ${presentation ? "actif" : ""}" data-arene-presentation aria-pressed="${presentation}">${tr(presentation ? "Arrêter la présentation" : "Mode présentation")}</button>
    </div></section>`;
}

/** Étape 2 (10/12/2026) : la plongée. La vraie page de l'espace (son cadre, fourni par la page) au centre de l'arène,
 *  les autres espaces en rail à gauche pour sauter de l'un à l'autre, et à droite sa santé, ses liens et ses écrans.
 *  `entete` : le titre et les réglages de l'écran (choix de l'écran, note), `cadre` : le cadre de la vraie page. */
export function plongee({ type, rapport = null, entete = "", cadre = "", ecran = null, comparer = null } = {}) {
  const E = ESPACES_DEMO, e = E.find(x => x.type === type) || E[0];
  const s = santeEspace(rapport, e.type), liens = LIENS_ARENE[e.type] || [];
  const couleur = s ? COULEUR_SANTE[s.niveau] : e.couleur;
  const etatTexte = !s ? tr("Pas encore contrôlé") : s.problemes === 0 ? tr("Tout est bon")
    : `${s.problemes} ${tr(s.problemes > 1 ? "points à revoir" : "point à revoir")}`;
  const rail = E.map(x => `<button type="button" class="ar-rail-b ${x.type === e.type ? "choisi" : ""}" data-arene-aller="${x.type}"
      title="${esc(tr(x.nom))}" aria-label="${esc(tr(x.nom))}" ${x.type === e.type ? 'aria-current="true"' : ""}
      style="--photo:url('${photoEspace(x.type)}');--couleur:${(santeEspace(rapport, x.type) ? COULEUR_SANTE[santeEspace(rapport, x.type).niveau] : "#8A94AD")}"><i></i></button>`).join("");
  const ecrans = ecransEspace(e.type).map((x, k) => `<button type="button" class="ar-ecran-b ${ecran && ecran.route === x.route && (ecran.onglet || null) === (x.onglet || null) ? "choisi" : ""}"
      data-ecran="${e.type}" data-i="${k}">${esc(tr(x.nom))}</button>`).join("");
  return `<section class="ar ar-plongee" style="--couleur:${couleur};--sante:${s ? COULEUR_SANTE[s.niveau] : "#8A94AD"};--photo:url('${photoEspace(e.type)}')">
    <div class="ar-aurore a1"></div><div class="ar-aurore a2"></div><div class="ar-fond"></div>
    <nav class="ar-rail" aria-label="${esc(tr("Espaces"))}">
      <button type="button" class="ar-rail-b ar-remonter" data-sommaire title="${esc(tr("Revenir à l'arène"))}" aria-label="${esc(tr("Revenir à l'arène"))}">‹</button>${rail}</nav>
    <div class="ar-centre">${entete}<div class="ar-duo ${comparer ? "actif" : ""}">
      <figure class="ar-halo">${comparer ? `<figcaption>${esc(tr(e.nom))}</figcaption>` : ""}${cadre}<div class="ar-calque" data-calque="${e.type}" aria-label="${esc(tr("Cliquez sur l'écran pour y poser une épingle"))}"></div></figure>
      ${comparer ? `<figure class="ar-halo ar-halo2"><figcaption>${esc(comparer.nom)}</figcaption>${comparer.cadre}</figure>` : ""}</div></div>
    <aside class="ar-panneau">
      <small class="ar-sur">${tr("Studio démo")}</small>
      <h2>${esc(tr(e.nom))}</h2><p>${esc(tr(e.phrase))}</p>
      <div class="ar-sante"><i></i><b>${etatTexte}</b></div>
      <button type="button" class="ar-second" data-arene-scan>${tr(s ? "Relancer le contrôle" : "Contrôle des écrans")}</button>
      <button type="button" class="ar-second ar-cmd" data-palette><span>${tr("Aller à…")}</span><kbd>Ctrl K</kbd></button>
      <h3>${tr("Notes pour Vincent")}</h3>
      <p data-nb-notes>${tr("Chargement…")}</p>
      <div class="ar-outils"><button type="button" class="ar-second" data-arene-epingler="${e.type}" aria-pressed="false">${tr("Épingler un point")}</button>
        <button type="button" class="ar-second" data-arene-rapport>${tr("Rapport pour Vincent")}</button></div>
      ${liens.length ? `<h3>${tr("Échange avec")}</h3><div class="ar-liens">${liens.map(t => { const x = E.find(y => y.type === t); return x ? `<button type="button" class="ar-lien" data-arene-aller="${t}" style="--couleur:${x.couleur}"><i></i>${esc(tr(x.nom))}</button>` : ""; }).join("")}</div>` : ""}
      <h3>${tr("écrans")} · ${ecransEspace(e.type).length}</h3><div class="ar-ecrans">${ecrans}</div>
    </aside></section>`;
}
