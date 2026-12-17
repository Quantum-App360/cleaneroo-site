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
  </section>`;
}

export function coffreAccueil() {
  return `<section class="alt-section cf2" data-coffre>
    <div class="alt-conteneur lt-pile" style="gap:22px">
      <div class="lt-pile" style="gap:8px"><span class="lt-sur">${tr("Paiement protégé")}</span><h2 class="lt-titre-2">${tr("Votre argent est protégé, du début à la fin")}</h2></div>
      <div class="cf2-flux lt-carte">
        <div class="cf2-noeud" data-n="0"><span class="cf2-icone">${icone("carte-bancaire")}</span><b>${tr("Vous")}</b><small>${tr("Vous payez en réservant")}</small></div>
        <div class="cf2-voie" data-v="0"><i class="cf2-piece"></i></div>
        <div class="cf2-noeud cf2-coffre" data-n="1"><span class="cf2-icone">${icone("cadenas")}</span><b>${tr("Coffre sécurisé")}</b><small>${tr("L'argent attend pendant la mission")}</small><em class="cf2-stripe">Stripe</em></div>
        <div class="cf2-voie" data-v="1"><i class="cf2-piece"></i></div>
        <div class="cf2-noeud" data-n="2"><span class="cf2-icone">${icone("cleaneurs")}</span><b>${tr("Le Cleaner")}</b><small>${tr("Payé après votre validation")}</small></div>
      </div>
      <div class="cf2-legende" aria-live="polite" data-cf2-legende></div>
      <p class="cf2-note">${icone("valide")}<span>${tr("Demande annulée ou Cleaner absent sans remplaçant : vous êtes remboursé.")}</span></p>
    </div>
  </section>`;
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
export function brancherFriseLancement(vue) {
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
