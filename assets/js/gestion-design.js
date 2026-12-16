// Refonte Luxury Tech, phase 2 (16/12/2026) : page de démonstration du design system, dans le back-office (Réglages > Nouveau design).
// Rien n'est appliqué au site : la feuille assets/luxury-tech.css n'est chargée qu'ici, et toutes ses règles sont limitées au conteneur .lt.
// Michael valide ce style avant la phase 3 (interrupteur NOUVEAU_DESIGN). Chiffres de la page : exemples, signalés comme tels.
import { icone } from "./icones.js";

const IMG = "/assets/img/";
function chargerFeuille() {
  if (document.getElementById("feuille-luxury-tech")) return;
  const l = document.createElement("link");
  l.id = "feuille-luxury-tech"; l.rel = "stylesheet"; l.href = `/assets/luxury-tech.css?v=${Date.now().toString(36).slice(0, 5)}`;
  document.head.appendChild(l);
}

const JOURS = ["L", "M", "M", "J", "V", "S", "D"];
const NUANCIER = [["--lt-a1", "Bleu Cleaneroo"], ["--lt-a2", "Turquoise"], ["--lt-a3", "Vert"], ["--lt-corail", "Corail"], ["--lt-or", "Or premium"], ["--lt-nuit", "Nuit"]];

function page() {
  const cal = Array.from({ length: 21 }, (_, i) => {
    const j = i + 11, passe = i < 2, dispo = !passe && [3, 4, 6, 9, 10, 11, 15, 17].includes(i);
    return `<button type="button" ${passe ? "disabled" : ""} class="${dispo ? "dispo" : ""}" data-jour="${j}" aria-pressed="${j === 15}" aria-label="${j} janvier${dispo ? ", créneaux libres" : ""}">${j}</button>`;
  }).join("");
  return `<div class="lt lt-client" id="lt-demo" style="border-radius:28px;padding:clamp(18px,3vw,36px);margin:0 0 24px">
  <div class="lt-ligne" style="justify-content:space-between">
    <div class="lt-pile" style="gap:8px;max-width:720px">
      <span class="lt-sur">Refonte Luxury Tech · phase 2</span>
      <h2 class="lt-titre-1">Le nouveau style Cleaneroo, <span class="lt-brillant">avant de l'appliquer.</span></h2>
      <p class="lt-texte">Cette page montre chaque pièce du futur design. Rien n'est encore changé sur le site ni dans les applications : vous validez d'abord. Les chiffres affichés ici sont des exemples.</p>
    </div>
  </div>
  <div class="lt-carte" style="margin-top:22px;padding:16px">
    <div class="lt-ligne" style="justify-content:space-between">
      <div class="lt-ligne" role="group" aria-label="Espace">
        <span class="lt-petit" style="font-weight:700">Espace :</span>
        <div class="lt-choix" data-groupe-theme>
          <button type="button" data-theme="lt-client" aria-pressed="true">Client</button>
          <button type="button" data-theme="lt-cleaner" aria-pressed="false">Cleaner</button>
          <button type="button" data-theme="lt-premium" aria-pressed="false">Premium Saint-Barth</button>
        </div>
      </div>
      <div class="lt-choix"><button type="button" data-leger aria-pressed="false">Mode léger (téléphone modeste)</button></div>
    </div>
  </div>

  <section style="margin-top:34px" class="lt-pile">
    <span class="lt-sur">1. Couleurs et textes</span>
    <div class="lt-grille" style="grid-template-columns:repeat(auto-fill,minmax(140px,1fr))">
      ${NUANCIER.map(([v, n]) => `<div class="lt-carte" style="padding:12px"><div style="height:54px;border-radius:12px;background:var(${v});border:1px solid var(--lt-trait)"></div><div style="font-weight:700;margin-top:10px">${n}</div></div>`).join("")}
    </div>
    <div class="lt-carte lt-pile" style="gap:10px">
      <span class="lt-sur">Petit titre de section</span>
      <div class="lt-titre-1">Grand titre</div>
      <div class="lt-titre-2">Titre de partie</div>
      <div class="lt-titre-3">Titre de carte</div>
      <p class="lt-texte">Texte courant : simple, lisible, contrasté. Police Plus Jakarta Sans, celle du site et des applications.</p>
    </div>
  </section>

  <section style="margin-top:34px" class="lt-pile">
    <span class="lt-sur">2. Boutons</span>
    <div class="lt-carte lt-ligne">
      <button type="button" class="lt-btn lt-btn-plein">${icone("ajouter")}Réserver un ménage</button>
      <button type="button" class="lt-btn lt-btn-verre">${icone("calendrier")}Choisir une date</button>
      <button type="button" class="lt-btn lt-btn-fantome">Plus tard</button>
      <button type="button" class="lt-btn lt-btn-plein" data-charge>Payer</button>
      <button type="button" class="lt-btn lt-btn-verre" disabled>Indisponible</button>
      <button type="button" class="lt-btn lt-btn-verre lt-btn-icone" aria-label="Notifications">${icone("cloche")}</button>
    </div>
  </section>

  <section style="margin-top:34px" class="lt-pile">
    <span class="lt-sur">3. Cartes flottantes</span>
    <div class="lt-grille">
      <div class="lt-scene"><div class="lt-carte lt-inclinable" data-inclinable style="display:flex;gap:14px;align-items:center">
        <img src="${IMG}rubriques/client-home-640.webp" alt="" style="width:92px;height:92px;object-fit:cover;border-radius:18px">
        <div><div class="lt-sur" style="color:var(--lt-a3)">Prochain ménage</div><div class="lt-titre-3" style="margin-top:4px">Jeudi 9 h 00</div>
        <div class="lt-petit">Appartement T3 · 2 h 15</div><div class="lt-pastille" style="margin-top:8px"><span class="lt-point"></span>Cleaner confirmé</div></div>
      </div></div>
      <div class="lt-carte"><div class="lt-petit">Encaissé ce mois (exemple)</div><div class="lt-chiffre" data-compteur="1284">0 €</div>
        <div class="lt-barres" style="margin-top:12px">${[40, 62, 35, 80, 55, 95, 70].map((h, i) => `<i style="--h:${h}%;--i:${i}" class="${i === 5 ? "fort" : ""}"></i>`).join("")}</div></div>
      <div class="lt-carte lt-carte-accent lt-pile" style="gap:8px"><div class="lt-sur">Prix transparent</div><div class="lt-chiffre">21,50 €<span class="lt-petit"> /h</span></div>
        <div class="lt-texte">touchés par votre Cleaner, sur le prix payé (exemple).</div></div>
    </div>
  </section>

  <section style="margin-top:34px" class="lt-pile">
    <span class="lt-sur">4. Parcours, champs et calendrier</span>
    <div class="lt-grille">
      <div class="lt-carte lt-pile">
        <div class="lt-etapes" style="--n:4"><div class="lt-etape faite"><i></i><span>Réservé</span></div><div class="lt-etape faite"><i></i><span>Confirmé</span></div>
          <div class="lt-etape en-cours"><i></i><span>En route</span></div><div class="lt-etape"><i></i><span>Terminé</span></div></div>
        <label class="lt-champ">Adresse du logement<input type="text" placeholder="Ex. : 12 rue des Lilas, Gap" autocomplete="off"></label>
        <div class="lt-choix" data-choix><button type="button" aria-pressed="true">Ponctuel</button><button type="button" aria-pressed="false">Chaque semaine</button><button type="button" aria-pressed="false">Chaque mois</button></div>
      </div>
      <div class="lt-carte lt-pile">
        <div class="lt-ligne" style="justify-content:space-between"><b>Janvier</b><span class="lt-petit">Point vert : créneaux libres</span></div>
        <div class="lt-cal">${JOURS.map(j => `<b aria-hidden="true">${j}</b>`).join("")}${cal}</div>
      </div>
    </div>
  </section>

  <section style="margin-top:34px" class="lt-pile">
    <span class="lt-sur">5. Carte de secteur (aperçu ; la vraie vue aérienne IGN en relief arrive à la phase 4)</span>
    <div class="lt-plan">
      <div class="lt-plan-sol"></div>
      <div class="lt-zone" style="left:46%;top:58%;width:240px;height:150px"></div>
      <div class="lt-balayage"></div>
      <div class="lt-repere" style="left:50%;top:55%;--c:#fff"></div>
      <div class="lt-repere" style="left:68%;top:40%;--c:var(--lt-corail)"></div>
      <div class="lt-repere" style="left:30%;top:72%"></div>
      <div class="lt-panneau" style="left:14px;top:14px"><div class="lt-sur" style="color:var(--lt-corail)">Forte demande</div><div style="font-weight:700;margin-top:4px">3 missions à 4 km</div><div class="lt-petit">Secteur seulement, jamais l'adresse</div></div>
    </div>
  </section>

  <section style="margin-top:34px" class="lt-pile">
    <span class="lt-sur">6. Messages, fenêtres et états</span>
    <div class="lt-grille">
      <div class="lt-pile">
        <div class="lt-toast">${icone("valide")}<div><b>Réservation confirmée</b><div class="lt-petit">Votre Cleaner arrive jeudi à 9 h.</div></div></div>
        <div class="lt-ligne"><button type="button" class="lt-btn lt-btn-verre" data-fenetre>Ouvrir une fenêtre</button></div>
      </div>
      <div class="lt-vide">${icone("calendrier")}<div class="lt-titre-3" style="margin-top:10px">Aucune mission pour l'instant</div><p class="lt-texte" style="margin-top:6px">Les réservations ouvrent très bientôt.</p></div>
      <div class="lt-carte lt-pile" aria-label="Chargement en cours"><div class="lt-squelette" style="height:18px;width:60%"></div><div class="lt-squelette" style="height:14px"></div><div class="lt-squelette" style="height:14px;width:80%"></div>
        <div class="lt-carte lt-erreur" style="padding:12px;box-shadow:none"><b>Connexion perdue.</b> <span class="lt-petit">Vos photos sont gardées et partiront au retour du réseau.</span></div></div>
    </div>
  </section>
  <p class="lt-petit" style="margin-top:28px">Accessibilité : zones de toucher de 44 px minimum, contour visible au clavier, réglage « réduire les animations » respecté, mode léger sans flou ni 3D.</p>
</div>`;
}

export function ecranDesign(vue, titre) {
  chargerFeuille();
  vue.innerHTML = `${titre}${page()}`;
  const demo = vue.querySelector("#lt-demo");
  // Thèmes d'espace et mode léger
  const themes = demo.querySelectorAll("[data-theme]");
  themes.forEach(b => b.onclick = () => {
    demo.classList.remove("lt-client", "lt-cleaner", "lt-premium"); demo.classList.add(b.dataset.theme);
    themes.forEach(x => x.setAttribute("aria-pressed", String(x === b)));
  });
  const leger = demo.querySelector("[data-leger]");
  leger.onclick = () => { const on = !demo.classList.contains("lt-leger"); demo.classList.toggle("lt-leger", on); leger.setAttribute("aria-pressed", String(on)); };
  // Choix uniques (pastilles, calendrier)
  demo.querySelectorAll("[data-choix]").forEach(g => g.querySelectorAll("button").forEach(b => b.onclick = () => g.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b)))));
  demo.querySelectorAll("[data-jour]").forEach(b => b.onclick = () => demo.querySelectorAll("[data-jour]").forEach(x => x.setAttribute("aria-pressed", String(x === b))));
  // Carte inclinable : suit le pointeur (désactivée en mode léger et avec « réduire les animations » par la feuille)
  demo.querySelectorAll("[data-inclinable]").forEach(c => {
    c.onpointermove = e => { const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      c.style.setProperty("--ry", `${(x - .5) * 14}deg`); c.style.setProperty("--rx", `${(.5 - y) * 12}deg`); c.style.setProperty("--mx", `${x * 100}%`); c.style.setProperty("--my", `${y * 100}%`); };
    c.onpointerleave = () => { ["--rx", "--ry"].forEach(p => c.style.setProperty(p, "0deg")); };
  });
  // Compteur animé
  demo.querySelectorAll("[data-compteur]").forEach(el => {
    const fin = Number(el.dataset.compteur), calme = matchMedia("(prefers-reduced-motion: reduce)").matches, t0 = performance.now();
    const pas = t => { const k = calme ? 1 : Math.min(1, (t - t0) / 1100); el.textContent = `${Math.round(fin * (1 - Math.pow(1 - k, 3))).toLocaleString("fr-FR")} €`; if (k < 1) requestAnimationFrame(pas); };
    requestAnimationFrame(pas);
  });
  // Bouton qui charge
  demo.querySelectorAll("[data-charge]").forEach(b => b.onclick = () => {
    const txt = b.innerHTML; b.disabled = true; b.innerHTML = `<span class="lt-roue" aria-hidden="true"></span>Paiement…`;
    setTimeout(() => { b.disabled = false; b.innerHTML = txt; }, 1600);
  });
  // Fenêtre
  demo.querySelector("[data-fenetre]").onclick = () => {
    const v = document.createElement("div"); v.className = "lt-voile";
    v.innerHTML = `<div class="lt-fenetre" role="dialog" aria-modal="true" aria-labelledby="lt-f-titre"><div class="lt-sur">Confirmation</div><h3 class="lt-titre-2" id="lt-f-titre" style="margin-top:8px">Annuler ce ménage ?</h3>
      <p class="lt-texte" style="margin-top:10px">L'annulation est gratuite jusqu'à 24 h avant l'intervention (exemple).</p>
      <div class="lt-ligne" style="margin-top:20px;justify-content:flex-end"><button type="button" class="lt-btn lt-btn-verre" data-fermer>Garder</button><button type="button" class="lt-btn lt-btn-danger" data-fermer>Annuler le ménage</button></div></div>`;
    const conteneur = document.createElement("div"); conteneur.className = demo.className; conteneur.style.background = "none"; conteneur.appendChild(v);
    document.body.appendChild(conteneur);
    const fermer = () => conteneur.remove();
    v.onclick = e => { if (e.target === v || e.target.hasAttribute("data-fermer")) fermer(); };
    document.addEventListener("keydown", function esc(e) { if (e.key === "Escape") { fermer(); document.removeEventListener("keydown", esc); } });
    v.querySelector("[data-fermer]").focus();
  };
}
