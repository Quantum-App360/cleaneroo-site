// Bas de l'accueil, version « wahou » (proposition du 17/12/2026, à valider par Michael avant la mise en ligne).
// 1. « Comment ça marche ? » raconté au défilement : un téléphone reste fixé pendant que l'on fait défiler, son écran change à chaque étape.
// 2. « Votre argent est protégé » : le parcours de l'argent en animation (client → coffre sécurisé → Cleaner après validation).
// Les écrans du téléphone sont des exemples (marqués « Exemple ») : aucun prix, avis ou chiffre réel n'y est inventé.
import { tr } from "./langue.js";
import { icone } from "./icones.js";
import { PARCOURS } from "./commun.js";
import { ETAPES } from "./lancement.js";

const IMG = "/assets/img/";

// Écrans du téléphone, un par étape
const ECRANS = [
  () => `<div class="rc-ecr"><p class="rc-ecr-t">${tr("Que souhaitez-vous nettoyer ?")}</p>
    <div class="rc-puces"><span class="actif">${icone("logement")}${tr("Logement")}</span><span>${icone("canape")}${tr("Canapé")}</span><span>${icone("vehicule")}${tr("Voiture")}</span></div>
    <div class="rc-ligne"><span>${tr("Surface")}</span><b>65 m²</b></div><div class="rc-ligne"><span>${tr("Chambres")}</span><b>2</b></div>
    <div class="rc-prix"><span>${tr("Votre prix")}</span><b class="rc-flou">··,·· €</b><em>${tr("affiché tout de suite")}</em></div></div>`,
  () => `<div class="rc-ecr"><p class="rc-ecr-t">${tr("Paiement sécurisé")}</p>
    <div class="rc-carte-b"><i></i><span>•••• •••• •••• ••••</span><small>3-D Secure</small></div>
    <div class="rc-note">${icone("cadenas")}<span>${tr("Votre argent est conservé en sécurité jusqu'à votre validation.")}</span></div>
    <div class="rc-btn">${tr("Réserver")}</div></div>`,
  () => `<div class="rc-ecr"><p class="rc-ecr-t">${tr("Des Cleaners se proposent")}</p>
    ${[["S", "2,1 km"], ["N", "3,4 km"], ["L", "4,8 km"]].map(([i, d], k) => `<div class="rc-cl" style="--k:${k}"><span class="rc-av">${i}</span><div><b>${tr("Cleaner vérifié")}</b><small>${icone("bouclier-coche")}${tr("Identité, SIRET, assurance")}</small></div><em>${d}</em></div>`).join("")}
    <p class="rc-mini">${tr("Le prix ne change pas : vous choisissez.")}</p></div>`,
  () => `<div class="rc-ecr rc-carte-ecr"><svg viewBox="0 0 220 300" aria-hidden="true"><path class="rc-rues" d="M0 60 H220 M0 150 H220 M0 240 H220 M60 0 V300 M150 0 V300"/>
      <path class="rc-trajet" d="M30 270 C 60 230, 40 170, 100 150 S 170 90, 180 40"/><circle class="rc-dest" cx="180" cy="40" r="9"/>
      <circle class="rc-moi" r="8"><animateMotion dur="6s" repeatCount="indefinite" path="M30 270 C 60 230, 40 170, 100 150 S 170 90, 180 40"/></circle></svg>
    <div class="rc-bandeau"><b>${tr("En route")}</b><span>${tr("Arrivée confirmée par géolocalisation")}</span></div></div>`,
  () => `<div class="rc-ecr"><p class="rc-ecr-t">${tr("Compte rendu")}</p>
    <div class="rc-photos"><img src="${IMG}avant-apres/salle-de-bain-avant.svg" alt=""><img src="${IMG}avant-apres/salle-de-bain-apres.svg" alt=""></div>
    ${["Sol", "Évier", "Miroir"].map((t, k) => `<div class="rc-tache" style="--k:${k}">${icone("valide")}<span>${tr(t)}</span><small>${tr("photo horodatée")}</small></div>`).join("")}
    <div class="rc-btn">${tr("Valider")}</div></div>`,
];

export function recitAccueil() {
  const e = PARCOURS.particulier;
  return `<section class="alt-section rc" data-recit>
    <div class="alt-conteneur"><div class="lt-pile" style="gap:8px"><span class="lt-sur">${tr("En 5 étapes")}</span><h2 class="lt-titre-2">${tr("Comment ça marche ?")}</h2></div></div>
    <div class="rc-scene">
      <div class="rc-collant">
        <div class="alt-conteneur rc-grille">
          <div class="rc-textes">${e.map(([ic, t, d], i) => `<div class="rc-texte${i === 0 ? " actif" : ""}" data-rc-texte="${i}"><span class="rc-num">0${i + 1}</span><h3>${tr(t)}</h3><p>${tr(d)}</p></div>`).join("")}
            <div class="rc-progres" aria-hidden="true">${e.map((_, i) => `<i data-rc-point="${i}"${i === 0 ? ' class="actif"' : ""}></i>`).join("")}</div></div>
          <div class="rc-tel-zone"><div class="rc-halo" aria-hidden="true"></div>
            <div class="rc-tel"><div class="rc-encoche"></div><span class="rc-exemple">${tr("Exemple")}</span>
              ${ECRANS.map((f, i) => `<div class="rc-page${i === 0 ? " actif" : ""}" data-rc-page="${i}">${f()}</div>`).join("")}</div></div>
        </div>
      </div>
      ${e.map((_, i) => `<div class="rc-pas" data-rc-pas="${i}"></div>`).join("")}
    </div>
    <div class="rc-mobile">
      <div class="rc-glisse" data-rc-glisse>${e.map(([ic, t, d], i) => `<article class="rc-diapo">
        <div class="rc-tel rc-tel-mini"><div class="rc-encoche"></div><span class="rc-exemple">${tr("Exemple")}</span><div class="rc-page actif">${ECRANS[i]()}</div></div>
        <div class="rc-diapo-txt"><span class="rc-num">0${i + 1}</span><h3>${tr(t)}</h3><p>${tr(d)}</p></div></article>`).join("")}</div>
      <div class="rc-progres rc-progres-mob" aria-hidden="true">${e.map((_, i) => `<i data-rc-mpoint="${i}"${i === 0 ? ' class="actif"' : ""}></i>`).join("")}</div>
      <p class="rc-glisse-aide">${tr("Faites glisser pour voir les étapes")}</p>
    </div>
  </section>`;
}

export function coffreAccueil(integre = false) {
  if (integre) return `<div class="cf2 cf2-integre lt-pile" style="gap:16px" data-coffre>
      <h3 class="cf2-titre">${icone("cadenas")}${tr("Votre argent est protégé, du début à la fin")}</h3>
      ${fluxCoffre()}
    </div>`;
  return `<section class="alt-section cf2" data-coffre>
    <div class="alt-conteneur lt-pile" style="gap:22px">
      <div class="lt-pile" style="gap:8px"><span class="lt-sur">${tr("Paiement protégé")}</span><h2 class="lt-titre-2">${tr("Votre argent est protégé, du début à la fin")}</h2></div>
      ${fluxCoffre()}
    </div>
  </section>`;
}

function fluxCoffre() {
  return `
      <div class="cf2-flux lt-carte">
        <div class="cf2-noeud" data-n="0"><span class="cf2-icone">${icone("carte-bancaire")}</span><b>${tr("Vous")}</b><small>${tr("Vous payez en réservant")}</small></div>
        <div class="cf2-voie" data-v="0"><i class="cf2-piece"></i></div>
        <div class="cf2-noeud cf2-coffre" data-n="1"><span class="cf2-icone">${icone("cadenas")}</span><b>${tr("Coffre sécurisé")}</b><small>${tr("L'argent attend pendant la mission")}</small><em class="cf2-stripe">Stripe</em></div>
        <div class="cf2-voie" data-v="1"><i class="cf2-piece"></i></div>
        <div class="cf2-noeud" data-n="2"><span class="cf2-icone">${icone("cleaneurs")}</span><b>${tr("Le Cleaner")}</b><small>${tr("Payé après votre validation")}</small></div>
      </div>
      <div class="cf2-legende" aria-live="polite" data-cf2-legende></div>
      <p class="cf2-note">${icone("valide")}<span>${tr("Demande annulée ou Cleaner absent sans remplaçant : vous êtes remboursé.")}</span></p>`;
}

/** Branche le récit (défilement) et le coffre (animation en boucle quand il est à l'écran). */
export function brancherRecitCoffre(vue) {
  const reduit = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const r = vue.querySelector("[data-recit]");
  if (r) {
    const textes = [...r.querySelectorAll("[data-rc-texte]")], pages = [...r.querySelectorAll("[data-rc-page]")], points = [...r.querySelectorAll("[data-rc-point]")];
    const montrer = i => { [textes, pages, points].forEach(l => l.forEach((x, k) => x.classList.toggle("actif", k === i))); };
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) montrer(Number(e.target.dataset.rcPas)); }), { rootMargin: "-45% 0px -45% 0px" });
    r.querySelectorAll("[data-rc-pas]").forEach(p => io.observe(p));
    addEventListener("hashchange", () => io.disconnect(), { once: true });
  }
  const g = vue.querySelector("[data-rc-glisse]");
  if (g) {
    const pts = [...vue.querySelectorAll("[data-rc-mpoint]")];
    g.addEventListener("scroll", () => { const i = Math.round(g.scrollLeft / Math.max(1, g.firstElementChild.offsetWidth + 14));
      pts.forEach((p, k) => p.classList.toggle("actif", k === i)); }, { passive: true });
  }
  const c = vue.querySelector("[data-coffre]");
  if (c) {
    const leg = c.querySelector("[data-cf2-legende]"), PH = [
      [0, "1. Vous payez en réservant, par paiement sécurisé Stripe."],
      [1, "2. Pendant la mission, l'argent reste conservé en sécurité."],
      [2, "3. Vous validez le compte rendu : l'argent est versé au Cleaner."]];
    let k = 0, t = null, vis = false;
    const pas = () => { const [n, txt] = PH[k];
      c.querySelectorAll("[data-n]").forEach(x => x.classList.toggle("actif", Number(x.dataset.n) === n));
      c.querySelectorAll("[data-v]").forEach(x => x.classList.toggle("passe", Number(x.dataset.v) === n - 1 || (n === 1 && x.dataset.v === "0") ? Number(x.dataset.v) < n : false));
      c.querySelector("[data-n='1']").classList.toggle("ouvert", n === 2);
      leg.textContent = tr(txt); leg.classList.remove("entre"); void leg.offsetWidth; leg.classList.add("entre");
      k = (k + 1) % PH.length; if (vis && !reduit) t = setTimeout(pas, 2800); };
    const io = new IntersectionObserver(([e]) => { vis = e.isIntersecting; clearTimeout(t); if (vis) pas(); }, { threshold: .35 });
    io.observe(c); if (reduit) pas();
    addEventListener("hashchange", () => { io.disconnect(); clearTimeout(t); }, { once: true });
  }
}

// 3. Frise du lancement sur l'accueil (souhait de Michael, 17/12/2026) : les étapes de lancement.js (ETAPES), un tracé lumineux
// rempli jusqu'à l'étape en cours, qui pulse ; les étapes à venir restent pâles. Survol ou toucher : le détail de l'étape.
export function friseLancementAccueil() {
  const iCours = Math.max(0, ETAPES.findIndex(e => e.etat !== "termine"));
  const pct = (iCours / (ETAPES.length - 1)) * 100;
  return `<section class="alt-section fl" data-frise-lancement style="--fl:${pct.toFixed(1)}%">
    <div class="alt-conteneur lt-pile" style="gap:22px">
      <div class="fl-tete"><div class="lt-pile" style="gap:8px"><span class="lt-sur">${tr("Notre feuille de route")}</span><h2 class="lt-titre-2">${tr("En route vers le lancement")}</h2></div>
        <a class="lt-btn lt-btn-verre" href="#/lancement">${tr("Voir toutes les étapes")} ›</a></div>
      <div class="fl-piste" role="list">
        <div class="fl-rail" aria-hidden="true"><i></i><b></b></div>
        ${ETAPES.map((e, i) => `<button type="button" role="listitem" class="fl-etape ${e.etat}" data-fl="${i}" aria-describedby="fl-detail">
          <span class="fl-point"></span><small>${esc(tr(e.periode))}</small><span class="fl-titre">${esc(tr(e.titre))}</span></button>`).join("")}
      </div>
      <div class="fl-detail lt-carte" id="fl-detail" data-fl-detail aria-live="polite"></div>
    </div>
  </section>`;
}
export function brancherFinale(vue) {
  const f = vue.querySelector("[data-finale]"); if (!f) return;
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) f.classList.add("vue");
    // La barre fixe « Réserver / Devenir Cleaner » s'efface quand les mêmes boutons sont à l'écran
    document.querySelector("[data-glb-barre]")?.classList.toggle("cachee", e.isIntersecting); }, { threshold: .3 }); io.observe(f);
  addEventListener("hashchange", () => io.disconnect(), { once: true });
}
export function brancherFriseLancement(vue) {
  brancherFinale(vue);
  const f = vue.querySelector("[data-frise-lancement]"); if (!f) return;
  const d = f.querySelector("[data-fl-detail]"), ETAT = { "termine": "Terminé", "en-cours": "En cours", "a-venir": "À venir" };
  const montrer = i => { const e = ETAPES[i];
    f.querySelectorAll("[data-fl]").forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.fl) === i)));
    d.className = `fl-detail lt-carte ${e.etat}`; d.innerHTML = `<span class="fl-etat">${esc(tr(ETAT[e.etat]))} · ${esc(tr(e.periode))}</span><b>${esc(tr(e.titre))}</b><p>${esc(tr(e.texte))}</p>`; };
  f.querySelectorAll("[data-fl]").forEach(b => { b.onmouseenter = b.onfocus = b.onclick = () => montrer(Number(b.dataset.fl)); });
  montrer(Math.max(0, ETAPES.findIndex(e => e.etat !== "termine")));
  // Le tracé se remplit quand la frise arrive à l'écran
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { f.classList.add("vue"); io.disconnect(); } }, { threshold: .3 }); io.observe(f);
}
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// 4. Avant / après « IA » (17/12/2026) : sur l'accueil, la comparaison se balaie seule à son arrivée à l'écran, un trait lumineux suit
// la poignée et l'IA coche les zones vérifiées au fur et à mesure que l'« après » apparaît. Illustrations de Vincent, marquées « Exemple ».
const ZONES_IA = { "salle-de-bain": ["Évier", "Miroir", "Sol"], canape: ["Assise", "Dossier", "Coussins"], voiture: ["Sièges", "Tableau de bord", "Tapis"] };
export function brancherAvantApresIA(vue) {
  const z = vue.querySelector(".accueil-lt-suite ~ .avant-apres-bloc [data-avant-apres], .avant-apres-bloc [data-avant-apres]"); if (!z || z.dataset.ia) return;
  z.dataset.ia = "1";
  const cadre = z.querySelector(".aa-cadre"), curseur = cadre.querySelector("input[type=range]");
  cadre.classList.add("aa-ia");
  cadre.insertAdjacentHTML("beforeend", `<span class="aa-laser" aria-hidden="true"></span><div class="aa-puces" aria-live="polite"></div><span class="aa-badge-ia">${icone("instantane")}${tr("Contrôle IA")}</span>`);
  const puces = cadre.querySelector(".aa-puces");
  let type = "salle-de-bain";
  const majPuces = () => { const apres = 100 - Number(curseur.value);
    puces.innerHTML = ZONES_IA[type].map((n, k) => `<span class="aa-puce${apres > 35 + k * 18 ? " vue" : ""}">${icone("valide")}${tr(n)}</span>`).join(""); };
  const avant = curseur.oninput;
  curseur.oninput = () => { avant?.(); majPuces(); };
  z.querySelectorAll("[data-aa]").forEach(b => { const o = b.onclick; b.onclick = () => { type = b.dataset.aa; o?.(); majPuces(); balayer(); }; });
  // Balayage automatique : de « avant » vers « après », puis retour au milieu
  let anim = 0;
  const balayer = () => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    cancelAnimationFrame(anim); const t0 = performance.now(), cle = [[0, 88], [1400, 12], [2300, 12], [3300, 50]];
    const pas = now => { const t = now - t0; let v = 50;
      for (let i = 0; i < cle.length - 1; i++) if (t >= cle[i][0] && t <= cle[i + 1][0]) { const k = (t - cle[i][0]) / (cle[i + 1][0] - cle[i][0]), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; v = cle[i][1] + (cle[i + 1][1] - cle[i][1]) * e; }
      curseur.value = String(Math.round(v)); curseur.oninput(); if (t < cle[cle.length - 1][0]) anim = requestAnimationFrame(pas); };
    anim = requestAnimationFrame(pas); };
  curseur.addEventListener("pointerdown", () => cancelAnimationFrame(anim));
  majPuces();
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); balayer(); } }, { threshold: .5 }); io.observe(cadre);
}

// 5. Fin de page (17/12/2026) : le logo Cleaneroo, siège à Gap, au centre ; des connexions lumineuses partent vers la métropole et
// chaque territoire d'outre-mer (liens vers la réservation ou la page du territoire), parcourues par des éclats de lumière.
const NOEUDS = [["metropole", "Métropole", "#04BEE5"], ["guadeloupe", "Guadeloupe", "#1BC28E"], ["martinique", "Martinique", "#1BC28E"],
  ["saint-barthelemy", "Saint-Barthélemy", "#E3A72F"], ["saint-martin", "Saint-Martin", "#E3A72F"], ["guyane", "Guyane", "#1BC28E"], ["reunion", "La Réunion", "#8B6CFF"], ["mayotte", "Mayotte", "#8B6CFF"]];
export function finaleAccueil() {
  const W = 1000, H = 520, cx = 500, cy = 260;
  const pos = NOEUDS.map((n, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / NOEUDS.length; return [cx + Math.cos(a) * 400, cy + Math.sin(a) * 205]; });
  const chemin = ([x, y]) => { const mx = (cx + x) / 2, my = (cy + y) / 2, dx = -(y - cy) * .18, dy = (x - cx) * .18; return `M${cx} ${cy} Q${(mx + dx).toFixed(0)} ${(my + dy).toFixed(0)} ${x.toFixed(0)} ${y.toFixed(0)}`; };
  return `<section class="alt-section fn" data-finale>
    <div class="alt-conteneur">
      <div class="fn-scene">
        <svg class="fn-svg" viewBox="0 0 ${W} ${H}" aria-hidden="true"><defs>${NOEUDS.map(([id, , c]) => `<linearGradient id="fn-g-${id}" gradientUnits="userSpaceOnUse" x1="${cx}" y1="${cy}" x2="${pos[NOEUDS.findIndex(n => n[0] === id)][0].toFixed(0)}" y2="${pos[NOEUDS.findIndex(n => n[0] === id)][1].toFixed(0)}"><stop offset="0" stop-color="#04BEE5"/><stop offset=".55" stop-color="#8B6CFF"/><stop offset="1" stop-color="${c}"/></linearGradient>`).join("")}</defs>
          <ellipse class="fn-orbite" cx="${cx}" cy="${cy}" rx="400" ry="205"/><ellipse class="fn-orbite o2" cx="${cx}" cy="${cy}" rx="300" ry="150"/>
          ${NOEUDS.map(([id], i) => `<path class="fn-lien" d="${chemin(pos[i])}" stroke="url(#fn-g-${id})" style="--d:${(i * .35).toFixed(2)}s"/>
            <circle class="fn-eclat" r="5" fill="${NOEUDS[i][2]}"><animateMotion dur="${(2.6 + i * .2).toFixed(1)}s" begin="${(i * .3).toFixed(1)}s" repeatCount="indefinite" path="${chemin(pos[i])}"/></circle>`).join("")}
        </svg>
        ${NOEUDS.map(([id, nom, c], i) => `<a class="fn-noeud" href="${id === "metropole" ? "#/reserver" : `#/outre-mer/${id}`}" style="left:${(pos[i][0] / W * 100).toFixed(2)}%;top:${(pos[i][1] / H * 100).toFixed(2)}%;--c:${c}"><i></i>${tr(nom)}</a>`).join("")}
        <div class="fn-coeur"><span class="fn-anneau" aria-hidden="true"></span><img src="${IMG}logo-marque-400.webp" alt="Cleaneroo" width="120" height="120"></div>
      </div>
      <div class="fn-texte lt-pile">
        <h2 class="lt-titre-2">${tr("Cleaneroo : de Gap à toute la France, outre-mer compris.")}</h2>
        <p class="lt-texte">${tr("Un seul réseau, les mêmes garanties partout : des Cleaners vérifiés, un prix affiché tout de suite et un paiement protégé.")}</p>
        <div class="lt-ligne" style="justify-content:center"><a class="lt-btn lt-btn-plein" href="#/reserver">${tr("Réserver")}</a><a class="lt-btn glb-btn-cleaner" href="#/devenir-cleaneur">${tr("Devenir Cleaner")}</a></div>
      </div>
    </div>
  </section>`;
}

