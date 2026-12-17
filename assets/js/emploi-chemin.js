// Le chemin, pas à pas (17/12/2026) : parcours explicatif animé du CESU et du TESE, dans chaque espace.
// Trois profils : Cleaner salarié, particulier employeur (CESU), professionnel employeur (TESE).
// Ouverture « surprise » : le bouton s'ouvre en plein écran depuis sa position, puis un chemin lumineux se dessine,
// une comète s'arrête à chaque étape et la fait éclore. Côté client : clair ; côté Cleaner : bleu nuit.
// Rappel juridique affiché à la fin : Cleaneroo met en relation, il n'est jamais l'employeur.
import { tr, traduire } from "./langue.js";
import { esc } from "./commun.js";

// Mots utiles, expliqués simplement sur l'écran d'accueil du chemin.
export const MOTS = {
  CESU: "Chèque emploi service universel : le service de l'URSSAF qui permet à un particulier de déclarer et payer une personne qui travaille chez lui.",
  TESE: "Titre emploi service entreprise : le même principe pour une entreprise (hôtel, camping, agence) ; il fait aussi les bulletins de paie.",
  URSSAF: "L'organisme public qui encaisse les cotisations sociales : c'est là que l'employeur déclare les heures.",
  SIRET: "Le numéro d'une entreprise. En CESU ou en TESE, le Cleaner n'en a pas besoin : il est salarié.",
  SMIC: "Le salaire minimum fixé par la loi. Aucune offre ne peut être en dessous.",
  CDD: "Contrat à durée déterminée : il a une date de fin.",
  CDI: "Contrat à durée indéterminée : il n'a pas de date de fin.",
};
const MOTS_PROFIL = { salarie: ["CESU", "TESE", "SIRET", "URSSAF"], particulier: ["CESU", "URSSAF", "SMIC"], pro: ["TESE", "URSSAF", "SMIC", "CDD", "CDI"] };
const INTRO = {
  salarie: "Vous travaillez chez des particuliers ou pour des professionnels, comme salarié(e). Ce sont eux qui vous emploient et vous paient ; Cleaneroo vous aide à les trouver et à tout organiser.",
  particulier: "Vous embauchez vous-même une personne pour l'entretien de votre domicile. Vous êtes son employeur ; Cleaneroo vous aide à la trouver, prépare le contrat et vous rappelle chaque démarche.",
  pro: "Votre établissement embauche directement un(e) Cleaner comme salarié(e). Vous êtes l'employeur ; Cleaneroo vous aide à recruter, prépare le contrat et vous rappelle chaque démarche.",
};
const QUI_TEXTE = { v: "C'est vous qui agissez", c: "Cleaneroo s'en charge", e: "Votre employeur s'en charge", d: "Vous le faites ensemble" };

export const CHEMINS = {
  salarie: { nom: "Je suis Cleaner salarié(e)", theme: "nuit", etapes: [
    ["Créez votre profil", "Gratuit et sans SIRET : vos quartiers, vos disponibilités, ce que vous savez faire.", "v"],
    ["Recevez des offres près de chez vous", "Des particuliers (CESU) et des professionnels (TESE) publient leurs besoins : heures, jours, salaire.", "v"],
    ["Dites que vous êtes intéressé(e)", "Un simulateur vous montre ce que vous toucherez avant de vous engager.", "v"],
    ["Lisez et signez votre contrat", "Le contrat est écrit dans l'application. Vous le signez en ligne, à votre rythme.", "v"],
    ["Travaillez avec votre planning", "Vos passages s'affichent ; vous confirmez vos heures en un geste, et vous ajoutez l'agenda à votre téléphone.", "v"],
    ["Votre employeur vous déclare et vous paie", "Chaque mois, il déclare vos heures à l'URSSAF (CESU ou TESE) et vous verse votre salaire.", "e"],
    ["Vos documents arrivent tout seuls", "Relevé de chaque mois, récapitulatif de l'année, et une fin de contrat accompagnée si elle arrive.", "c"]] },
  particulier: { nom: "J'emploie chez moi (CESU)", theme: "clair", etapes: [
    ["Publiez votre besoin", "Heures, jours, tâches et salaire horaire : jamais moins que le minimum légal, c'est vérifié pour vous.", "v"],
    ["Recevez des candidatures", "Des Cleaners près de chez vous se proposent ; vous voyez leur profil avant de choisir.", "v"],
    ["Proposez le contrat", "Cleaneroo rédige le contrat à partir de vos choix ; vous relisez avant d'envoyer.", "c"],
    ["Signez à deux, en ligne", "Le salarié signe, vous signez ; les frais de mise en relation se règlent à ce moment-là, une seule fois.", "d"],
    ["Suivez les passages", "Planning, heures à confirmer, absences et remplaçant proposé : tout est sur un seul écran.", "v"],
    ["Déclarez chaque mois sur le CESU", "Cleaneroo prépare les chiffres et vous rappelle la date ; vous déclarez sur cesu.urssaf.fr, c'est vous l'employeur.", "v"],
    ["Profitez de l'avantage fiscal", "Les sommes versées ouvrent droit au crédit d'impôt pour l'emploi à domicile, selon les règles en vigueur.", "v"]] },
  pro: { nom: "J'embauche pour mon établissement (TESE)", theme: "clair", etapes: [
    ["Publiez votre offre", "CDD saisonnier ou CDI à temps partiel, votre convention collective et un salaire brut au moins égal au SMIC.", "v"],
    ["Recevez des candidatures", "Des Cleaners majeurs, d'accord pour le TESE, se proposent près de votre établissement.", "v"],
    ["Proposez le contrat", "Cleaneroo le rédige avec la période d'essai calculée et, si besoin, la demande écrite pour moins de 24 h par semaine.", "c"],
    ["Signez à deux, en ligne", "Les frais de mise en relation sont réglés à la signature, pour chaque Cleaner recruté.", "d"],
    ["Déclarez l'embauche avant le premier jour", "La déclaration d'embauche se fait sur le TESE ; Cleaneroo vous le rappelle trois jours avant.", "v"],
    ["Déclarez les heures chaque mois", "Sur le TESE, qui calcule les cotisations et prépare le bulletin de paie ; Cleaneroo prépare les chiffres.", "v"],
    ["Une fin de contrat accompagnée", "Préavis, indemnités, documents : les étapes s'affichent selon le type de contrat.", "v"]] },
};

/** Bouton d'ouverture, à placer dans un espace : <div data-chemin="salarie|particulier|pro"></div>. */
export function boutonChemin(profil) {
  const c = CHEMINS[profil] || CHEMINS.particulier;
  return `<button type="button" class="ch-lanceur ch-${c.theme}" data-ouvrir-chemin="${profil}">
    <span class="ch-lanceur-trace" aria-hidden="true"><svg viewBox="0 0 120 24"><path d="M2 18 C 22 2, 38 2, 58 12 S 98 22, 118 6"/></svg><i></i></span>
    <span><b>${tr("Le chemin, pas à pas")}</b><small>${tr("Comment ça marche, en 7 étapes animées")}</small></span><span class="aller" aria-hidden="true">›</span></button>`;
}

/** Remplit tous les [data-chemin] de la racine et branche l'ouverture. */
export function brancherChemin(racine) {
  styles();
  racine.querySelectorAll("[data-chemin]").forEach(z => { z.innerHTML = boutonChemin(z.dataset.chemin); });
  racine.querySelectorAll("[data-ouvrir-chemin]").forEach(b => b.onclick = () => ouvrir(b.dataset.ouvrirChemin, b));
  traduire(racine);
}

// Chemin en serpentin (viewBox 0 0 400 1000) et position des 7 étapes le long du tracé.
const TRACE = "M200 30 C 360 80, 360 170, 200 190 S 40 300, 200 340 S 360 450, 200 490 S 40 600, 200 640 S 360 750, 200 790 S 40 900, 200 960";

function ouvrir(profil, depuis) {
  let p = CHEMINS[profil] ? profil : "particulier";
  const r = depuis.getBoundingClientRect(), dejaFocus = document.activeElement;
  const fond = document.createElement("div");
  fond.className = "ch-ecran"; fond.setAttribute("role", "dialog"); fond.setAttribute("aria-modal", "true");
  fond.style.setProperty("--ox", `${r.left + r.width / 2}px`); fond.style.setProperty("--oy", `${r.top + r.height / 2}px`);
  document.body.appendChild(fond); document.body.style.overflow = "hidden";
  const reduit = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let etape = -1, lecture = !reduit, survol = false, minuteur = null, anim = null, longueur = 0, actuelle = 0, points = [];

  const rendre = () => {
    const c = CHEMINS[p];
    fond.className = `ch-ecran ch-${c.theme}${fond.classList.contains("ouvert") ? " ouvert" : ""}`;
    fond.setAttribute("aria-label", tr("Le chemin, pas à pas"));
    fond.innerHTML = `<div class="ch-aurore" aria-hidden="true"></div>
      <header class="ch-tete"><div class="ch-profils" role="tablist">${Object.entries(CHEMINS).map(([k, x]) => `<button type="button" role="tab" aria-selected="${k === p}" data-profil="${k}">${esc(tr(x.nom))}</button>`).join("")}</div>
        <button type="button" class="ch-fermer" data-fermer aria-label="${esc(tr("Fermer"))}">✕</button></header>
      <div class="ch-scene">
        <svg class="ch-svg" viewBox="0 0 400 1000" aria-hidden="true"><defs>
          <linearGradient id="chGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="ch-s1"/><stop offset="1" class="ch-s2"/></linearGradient>
          <filter id="chLueur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6" result="f"/><feMerge><feMergeNode in="f"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
          <path class="ch-fond-trace" d="${TRACE}"/>
          <path class="ch-trace" d="${TRACE}" filter="url(#chLueur)"/>
          <g data-stations></g>
          ${[1, 2, 3, 4, 5].map(k => `<circle class="ch-trainee" data-trainee="${k}" r="${7 - k}" style="opacity:${(.5 - k * .08).toFixed(2)}"/>`).join("")}
          <g class="ch-comete" data-comete><circle r="16" class="ch-halo"/><circle r="6" class="ch-coeur"/></g>
        </svg>
        <div class="ch-pile"><article class="ch-carte" aria-live="polite" data-carte></article><div class="ch-barre" aria-hidden="true"><i data-barre></i></div></div>
      </div>
      <footer class="ch-pied">
        <button type="button" class="ch-btn" data-prec>${tr("Précédent")}</button>
        <div class="ch-points">${c.etapes.map((_, i) => `<button type="button" data-aller="${i}" aria-label="${esc(tr("Étape"))} ${i + 1}"></button>`).join("")}</div>
        <button type="button" class="ch-btn" data-pause>${tr(lecture ? "Pause" : "Reprendre")}</button>
        <button type="button" class="ch-btn plein" data-suiv>${tr("Suivant")}</button>
      </footer>`;
    const trace = fond.querySelector(".ch-trace");
    longueur = trace.getTotalLength();
    trace.style.strokeDasharray = `${longueur}`; trace.style.strokeDashoffset = `${longueur}`;
    points = c.etapes.map((_, i) => trace.getPointAtLength(longueur * i / (c.etapes.length - 1)));
    fond.querySelector("[data-stations]").innerHTML = points.map((pt, i) => `<g class="ch-station" data-station="${i}" transform="translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})">
      <circle r="26" class="ch-onde"/><circle r="15" class="ch-anneau"/><text class="ch-num" text-anchor="middle" dy="5">${i + 1}</text>
      ${Array.from({ length: 10 }, (_, k) => `<line class="ch-etincelle" style="--a:${k * 36}deg;--k:${k}" x1="0" y1="-20" x2="0" y2="-30"/>`).join("")}</g>`).join("");
    actuelle = 0; poserComete(0);
    fond.querySelectorAll("[data-profil]").forEach(b => b.onclick = () => { p = b.dataset.profil; rendre(); accueil(); });
    fond.querySelector("[data-fermer]").onclick = fermer;
    fond.querySelector("[data-prec]").onclick = () => { stop(); etape <= 0 ? accueil() : aller(etape - 1); };
    fond.querySelector("[data-suiv]").onclick = () => { if (etape >= c.etapes.length - 1) return fermer(); aller(etape + 1); };
    fond.querySelector("[data-pause]").onclick = e => { lecture = !lecture; e.target.textContent = tr(lecture ? "Pause" : "Reprendre"); programmer(); };
    fond.querySelectorAll("[data-aller]").forEach(b => b.onclick = () => { stop(); aller(Number(b.dataset.aller)); });
    const pile = fond.querySelector(".ch-pile");
    pile.onpointerenter = () => { survol = true; programmer(); }; pile.onpointerleave = () => { survol = false; programmer(); };
    pile.addEventListener("touchstart", () => stop(), { passive: true });
  };
  const poserComete = l => {
    const trace = fond.querySelector(".ch-trace"), pt = trace.getPointAtLength(l);
    trace.style.strokeDashoffset = `${longueur - l}`;
    fond.querySelector("[data-comete]").setAttribute("transform", `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`);
    // Traînée de la comète : cinq éclats qui suivent avec un léger retard.
    fond.querySelectorAll("[data-trainee]").forEach(c => { const q = trace.getPointAtLength(Math.max(0, l - Number(c.dataset.trainee) * 14)); c.setAttribute("cx", q.x.toFixed(1)); c.setAttribute("cy", q.y.toFixed(1)); });
    // La scène suit la comète sur les petits écrans.
    const svg = fond.querySelector(".ch-svg"), scene = fond.querySelector(".ch-scene");
    if (svg && scene.scrollHeight > scene.clientHeight + 4) scene.scrollTop = Math.max(0, pt.y / 1000 * svg.getBoundingClientRect().height - scene.clientHeight * .35);
  };
  const aller = (i, immediat = false) => {
    const c = CHEMINS[p]; etape = i;
    const cible = longueur * i / (c.etapes.length - 1), depart = actuelle, duree = immediat || reduit ? 0 : 900 + Math.abs(cible - depart) * .6;
    cancelAnimationFrame(anim);
    fond.querySelectorAll("[data-station]").forEach(s => s.classList.toggle("vue", Number(s.dataset.station) < i));
    fond.querySelectorAll("[data-station]").forEach(s => s.classList.remove("eclot"));
    fond.querySelector("[data-carte]").classList.remove("entre");
    const t0 = performance.now();
    const pas = t => {
      const k = duree ? Math.min(1, (t - t0) / duree) : 1, e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      actuelle = depart + (cible - depart) * e; poserComete(actuelle);
      if (k < 1) { anim = requestAnimationFrame(pas); return; }
      const st = fond.querySelector(`[data-station="${i}"]`); st.classList.add("vue", "eclot");
      const [titre, texte, qui] = c.etapes[i], carte = fond.querySelector("[data-carte]");
      carte.innerHTML = `<span class="ch-fantome" aria-hidden="true">${i + 1}</span><p class="ch-sur">${tr("Étape")} ${i + 1} / ${c.etapes.length}</p><h2>${esc(tr(titre))}</h2><p>${esc(tr(texte))}</p><p class="ch-qui ch-qui-${qui}">${esc(tr(QUI_TEXTE[qui]))}</p>
        ${i === c.etapes.length - 1 ? `<p class="ch-note">${tr("Cleaneroo met en relation et prépare les documents : il n'est jamais l'employeur. Les obligations d'employeur restent les vôtres, ou celles de votre employeur.")}</p>` : ""}`;
      void carte.offsetWidth; carte.classList.add("entre");
      fond.querySelectorAll("[data-aller]").forEach((b, k) => { b.classList.toggle("fait", k <= i); b.setAttribute("aria-current", k === i ? "step" : "false"); });
      fond.querySelector("[data-suiv]").textContent = tr(i === c.etapes.length - 1 ? "Terminer" : "Suivant");
      fond.querySelector("[data-prec]").disabled = false;
      if (i === c.etapes.length - 1) fond.classList.add("arrivee"); else fond.classList.remove("arrivee");
      programmer();
    };
    anim = requestAnimationFrame(pas);
  };
  const accueil = () => {
    etape = -1; clearTimeout(minuteur);
    const carte = fond.querySelector("[data-carte]");
    carte.innerHTML = `<p class="ch-sur">${tr("Avant de commencer")}</p><h2>${esc(tr(CHEMINS[p].nom))}</h2><p>${esc(tr(INTRO[p]))}</p>
      <h3 class="ch-mots-t">${tr("Les mots à connaître")}</h3><dl class="ch-mots">${MOTS_PROFIL[p].map(m => `<div><dt>${m}</dt><dd>${esc(tr(MOTS[m]))}</dd></div>`).join("")}</dl>
      <p class="ch-aide">${tr("Le chemin avance tout seul. « Pause » pour prendre votre temps, « Précédent » pour revenir en arrière.")}</p>`;
    carte.classList.remove("entre"); void carte.offsetWidth; carte.classList.add("entre");
    fond.querySelector("[data-suiv]").textContent = tr("Commencer");
    programmer();
    fond.querySelector("[data-prec]").disabled = true;
    fond.querySelectorAll("[data-aller]").forEach(b => { b.classList.remove("fait"); b.setAttribute("aria-current", "false"); });
  };
  // Lecture automatique (choix de Michael, 17/12/2026) : chaque carte reste le temps de la lire (8 à 15 s selon le texte),
  // une barre montre la suite qui arrive ; pause dès que la souris ou le doigt est sur la carte, ou après un retour en arrière.
  const duree = () => { const t = etape < 0 ? INTRO[p] + MOTS_PROFIL[p].map(m => MOTS[m]).join("") : CHEMINS[p].etapes[etape].slice(0, 2).join(" ");
    return Math.min(15000, Math.max(8000, 3000 + tr(t).length * 45)); };
  const barre = ms => { const b = fond.querySelector("[data-barre]"); if (!b) return;
    b.style.transition = "none"; b.style.transform = "scaleX(0)"; void b.offsetWidth;
    if (ms) { b.style.transition = `transform ${ms}ms linear`; b.style.transform = "scaleX(1)"; } };
  const programmer = () => { clearTimeout(minuteur);
    if (!lecture || survol || etape >= CHEMINS[p].etapes.length - 1) { barre(0); return; }
    const ms = duree(); barre(ms); minuteur = setTimeout(() => aller(etape + 1), ms); };
  const stop = () => { lecture = false; clearTimeout(minuteur); const b = fond.querySelector("[data-pause]"); if (b) b.textContent = tr("Reprendre"); };
  const touche = e => {
    if (e.key === "Escape") fermer();
    else if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); stop(); if (etape < CHEMINS[p].etapes.length - 1) aller(etape + 1); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); stop(); if (etape > 0) aller(etape - 1); else accueil(); }
  };
  function fermer() {
    clearTimeout(minuteur); cancelAnimationFrame(anim); document.removeEventListener("keydown", touche);
    fond.classList.remove("ouvert"); fond.classList.add("ferme");
    setTimeout(() => { fond.remove(); document.body.style.overflow = ""; dejaFocus?.focus?.(); }, reduit ? 0 : 520);
  }
  document.addEventListener("keydown", touche);
  rendre(); traduire(fond);
  requestAnimationFrame(() => { fond.classList.add("ouvert"); fond.querySelector("[data-suiv]").focus(); setTimeout(accueil, reduit ? 0 : 350); });
}

function styles() {
  if (document.getElementById("styles-chemin")) return;
  const s = document.createElement("style"); s.id = "styles-chemin";
  s.textContent = `
  .ch-lanceur{display:flex;align-items:center;gap:14px;width:100%;margin:12px 0;padding:14px 16px;border-radius:18px;cursor:pointer;text-align:left;font:inherit;border:1px solid;position:relative;overflow:hidden}
  .ch-lanceur.ch-clair{background:linear-gradient(120deg,#F2FBFD,#E6F7F4);border-color:rgba(4,150,190,.25);color:#0B2F33}
  .ch-lanceur.ch-nuit{background:linear-gradient(120deg,rgba(14,60,90,.55),rgba(6,24,44,.8));border-color:rgba(80,220,230,.3);color:#EAF6F8}
  .ch-lanceur b{display:block;font-size:1.02rem} .ch-lanceur small{opacity:.75} .ch-lanceur .aller{margin-left:auto;font-size:1.4rem;opacity:.6}
  .ch-lanceur:focus-visible{outline:2px solid #04BEE5;outline-offset:2px}
  .ch-lanceur-trace{position:relative;width:74px;flex:none}
  .ch-lanceur-trace svg{width:74px;height:20px;display:block} .ch-lanceur-trace path{fill:none;stroke:#04BEE5;stroke-width:2.4;stroke-linecap:round;stroke-dasharray:140;stroke-dashoffset:140;animation:chTraceBtn 3.2s ease-in-out infinite}
  .ch-lanceur-trace i{position:absolute;left:0;top:50%;width:8px;height:8px;margin-top:-4px;border-radius:50%;background:#fff;box-shadow:0 0 10px 3px #04BEE5;offset-path:path("M2 18 C 22 2, 38 2, 58 12 S 98 22, 118 6");offset-distance:0%;animation:chCometeBtn 3.2s ease-in-out infinite;transform:scale(.62);transform-origin:0 0}
  .ch-ecran{position:fixed;inset:0;z-index:100000;display:grid;grid-template-rows:auto 1fr auto;clip-path:circle(0 at var(--ox) var(--oy));transition:clip-path .75s cubic-bezier(.7,0,.2,1);font-family:"Plus Jakarta Sans",system-ui,sans-serif}
  .ch-ecran.ouvert{clip-path:circle(150% at var(--ox) var(--oy))} .ch-ecran.ferme{clip-path:circle(0 at var(--ox) var(--oy));transition-duration:.5s}
  .ch-clair.ch-ecran{background:#F7FCFD;color:#0B2F33;--c1:#04BEE5;--c2:#1BC28E;--pale:rgba(11,47,51,.10);--carte:rgba(255,255,255,.82)}
  .ch-nuit.ch-ecran{background:#041226;color:#EAF6F8;--c1:#3FE0EE;--c2:#7CF0B5;--pale:rgba(234,246,248,.12);--carte:rgba(10,30,56,.78);--sur-plein:#04122A}
  .ch-nuit .ch-profils button[aria-selected=true]{color:#04122A}
  .ch-aurore{position:absolute;inset:-20%;pointer-events:none;background:radial-gradient(40% 35% at 20% 20%,color-mix(in srgb,var(--c1) 22%,transparent),transparent),radial-gradient(35% 30% at 85% 70%,color-mix(in srgb,var(--c2) 20%,transparent),transparent);animation:chAurore 14s ease-in-out infinite alternate}
  .ch-tete{position:relative;display:flex;align-items:center;gap:12px;padding:14px 18px}
  .ch-profils{display:flex;gap:6px;flex-wrap:wrap;flex:1}
  .ch-profils button{font:inherit;font-size:.88rem;border:1px solid var(--pale);background:transparent;color:inherit;border-radius:99px;padding:7px 13px;cursor:pointer}
  .ch-profils button[aria-selected=true]{background:linear-gradient(120deg,var(--c1),var(--c2));color:#fff;border-color:transparent}
  .ch-fermer{font:inherit;font-size:1.1rem;width:40px;height:40px;border-radius:50%;border:1px solid var(--pale);background:transparent;color:inherit;cursor:pointer}
  .ch-scene{position:relative;display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:24px;align-items:center;max-width:1100px;width:100%;margin:0 auto;padding:0 20px;min-height:0;overflow:auto}
  .ch-svg{width:100%;max-height:calc(100vh - 170px);height:auto}
  .ch-s1{stop-color:var(--c1)} .ch-s2{stop-color:var(--c2)}
  .ch-fond-trace{fill:none;stroke:var(--pale);stroke-width:3;stroke-dasharray:2 10;stroke-linecap:round}
  .ch-trace{fill:none;stroke:url(#chGrad);stroke-width:5;stroke-linecap:round}
  .ch-halo{fill:var(--c1);opacity:.25;animation:chHalo 1.4s ease-in-out infinite} .ch-coeur{fill:#fff;filter:drop-shadow(0 0 8px var(--c1))}
  .ch-anneau{fill:var(--carte);stroke:var(--pale);stroke-width:2;transition:stroke .4s,fill .4s}
  .ch-num{font-size:14px;font-weight:700;fill:currentColor;opacity:.5;transition:opacity .4s}
  .ch-onde{fill:none;stroke:var(--c1);stroke-width:2;opacity:0}
  .ch-station.vue .ch-anneau{stroke:var(--c1);fill:color-mix(in srgb,var(--c1) 14%,var(--carte))} .ch-station.vue .ch-num{opacity:1}
  .ch-station.eclot .ch-onde{animation:chOnde 1.1s ease-out}
  .ch-etincelle{stroke:var(--c2);stroke-width:2.4;stroke-linecap:round;opacity:0;transform:rotate(var(--a))}
  .ch-station.eclot .ch-etincelle{animation:chEtincelle .8s ease-out both;animation-delay:calc(var(--k) * 18ms)}
  .ch-trainee{fill:var(--c2)}
  .ch-fantome{position:absolute;right:20px;top:-14px;font-size:7rem;font-weight:800;line-height:1;background:linear-gradient(160deg,var(--c1),var(--c2));-webkit-background-clip:text;background-clip:text;color:transparent;opacity:.13;pointer-events:none}
  .ch-pile{min-width:0}
  .ch-barre{height:4px;margin:10px 18px 0;border-radius:99px;background:var(--pale);overflow:hidden}
  .ch-barre i{display:block;height:100%;background:linear-gradient(90deg,var(--c1),var(--c2));transform:scaleX(0);transform-origin:left}
  .ch-carte{position:relative;max-height:calc(100vh - 200px);overflow:auto;background:var(--carte);backdrop-filter:blur(14px);border:1px solid var(--pale);border-radius:24px;padding:26px 26px 22px;box-shadow:0 30px 60px -30px rgba(0,0,0,.35);opacity:0;transform:translateY(18px) scale(.98)}
  .ch-carte.entre{animation:chEntre .6s cubic-bezier(.2,.9,.2,1) both}
  .ch-carte h2{margin:4px 0 12px;font-size:clamp(1.5rem,2.8vw,2.2rem);line-height:1.15;letter-spacing:-.01em}
  .ch-carte p{margin:0;line-height:1.7;max-width:58ch;font-size:1.12rem} .ch-sur{font-size:.95rem!important;opacity:.75}
  .ch-qui{display:inline-block;margin-top:16px!important;font-size:.95rem!important;font-weight:600;padding:6px 12px;border-radius:99px;background:color-mix(in srgb,var(--c1) 16%,transparent)}
  .ch-qui-c{background:color-mix(in srgb,var(--c2) 18%,transparent)}
  .ch-mots-t{margin:18px 0 8px;font-size:1.05rem} .ch-mots{display:grid;gap:8px;margin:0}
  .ch-mots div{display:grid;grid-template-columns:72px 1fr;gap:10px;align-items:baseline} .ch-mots dt{font-weight:800;color:var(--c1)} .ch-mots dd{margin:0;line-height:1.55;font-size:1rem}
  .ch-aide{margin-top:14px!important;font-size:.95rem!important;opacity:.8}
  .ch-note{margin-top:14px!important;font-size:.85rem;opacity:.75;border-top:1px solid var(--pale);padding-top:12px}
  .ch-pied{position:relative;display:flex;align-items:center;justify-content:center;gap:10px;padding:14px 18px 18px;flex-wrap:wrap}
  .ch-btn{font:inherit;border-radius:99px;padding:10px 18px;border:1px solid var(--pale);background:transparent;color:inherit;cursor:pointer}
  .ch-btn.plein{background:linear-gradient(120deg,var(--c1),var(--c2));color:var(--sur-plein,#fff);border-color:transparent;font-weight:600}
  .ch-btn:disabled{opacity:.35;cursor:default}
  .ch-btn:focus-visible,.ch-profils button:focus-visible,.ch-fermer:focus-visible,.ch-points button:focus-visible{outline:2px solid var(--c1);outline-offset:2px}
  .ch-points{display:flex;gap:6px} .ch-points button{width:10px;height:10px;border-radius:50%;border:0;padding:0;background:var(--pale);cursor:pointer;transition:transform .3s,background .3s}
  .ch-points button.fait{background:var(--c1)} .ch-points button[aria-current=step]{transform:scale(1.5)}
  .ch-ecran.arrivee .ch-trace{animation:chArrivee 1.6s ease-in-out infinite}
  @keyframes chTraceBtn{0%{stroke-dashoffset:140}60%,100%{stroke-dashoffset:0}}
  @keyframes chCometeBtn{0%{offset-distance:0%;opacity:1}60%{offset-distance:100%;opacity:1}100%{offset-distance:100%;opacity:0}}
  @keyframes chAurore{to{transform:translate(4%,-3%) rotate(6deg)}}
  @keyframes chHalo{50%{transform:scale(1.5);opacity:.1}}
  @keyframes chOnde{0%{opacity:.9;transform:scale(.6)}100%{opacity:0;transform:scale(2.2)}}
  @keyframes chEtincelle{0%{opacity:0;transform:rotate(var(--a)) translateY(0)}30%{opacity:1}100%{opacity:0;transform:rotate(var(--a)) translateY(-16px)}}
  @keyframes chEntre{from{opacity:0;transform:translateY(18px) scale(.98)}to{opacity:1;transform:none}}
  @keyframes chArrivee{50%{stroke-width:8}}
  @media (max-width:760px){.ch-scene{grid-template-columns:1fr;align-items:start;gap:12px}.ch-svg{max-height:none;width:70%;margin:0 auto;display:block}.ch-pile{position:sticky;bottom:0}.ch-carte{padding:18px;max-height:60vh}.ch-carte p{font-size:1.02rem}.ch-mots div{grid-template-columns:58px 1fr}.ch-profils button{font-size:.8rem;padding:6px 10px}}
  @media (prefers-reduced-motion:reduce){.ch-ecran,.ch-ecran *,.ch-lanceur *{animation:none!important;transition:none!important}.ch-carte{opacity:1;transform:none}}`;
  document.head.appendChild(s);
}
