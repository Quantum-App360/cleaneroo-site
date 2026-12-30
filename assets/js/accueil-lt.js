// Refonte Luxury Tech, phase 3 (16/12/2026) : nouvelle page d'accueil, montrée seulement si le nouveau design est allumé (designActif()).
// Remplace le haut de l'accueil (accroche, preuves, prestations, « Pour qui ? ») ; la suite de l'accueil (lancement, sans SIRET, frise,
// comparatif, avant / après, crédit d'impôt, garanties, avis, appel final) reste celle d'aujourd'hui.
// Mêmes liens et mêmes boutons qu'avant (data-assistant-ia, data-rappel, data-bascule-mode : branchés par app.js comme avant).
// Carte 3D des territoires (carte-3d.js) chargée seulement quand elle arrive à l'écran ; en mode léger : carte 2D.
import { tr, LOCALE } from "./langue.js";
import { icone } from "./icones.js";
import { REGLES, offreConciergerieOuverte } from "./regles.js";
import { RACCOURCIS_VITRINE, chercherRubriques } from "./catalogue.js";
import { PARCOURS, GARANTIES } from "./commun.js";
import { recitAccueil, coffreAccueil, brancherRecitCoffre, friseLancementAccueil, brancherFriseLancement, brancherAvantApresIA, finaleAccueil } from "./accueil-recit.js";
export { friseLancementAccueil, finaleAccueil };

const IMG = "/assets/img/";
/* Photo d'ambiance sous les deux boutons de l'accueil (25/12/2026, Vincent) : emplacement prêt, photo à venir.
 * Deux tailles WebP 16:10, sans texte ni logo : /assets/img/accueil/ambiance-800.webp (800 × 500) et -1600.webp (1600 × 1000).
 * Tant que PHOTO_AMBIANCE est vide, rien ne s'affiche et aucune image n'est demandée. */
const PHOTO_AMBIANCE = "/assets/img/accueil/ambiance";   // photo reçue de Vincent le 25/12/2026 (16:10)
const PHOTO_AMBIANCE_ALT = "Une Cleaner essuie une table basse dans un salon lumineux.";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function chargerFeuilleLT() {
  if (document.getElementById("feuille-luxury-tech")) return;
  const l = document.createElement("link");
  l.id = "feuille-luxury-tech"; l.rel = "stylesheet"; l.href = "/assets/luxury-tech.css?v=" + (new URL(import.meta.url).searchParams.get("v") || Date.now());   // même version que le site (avant : numéro figé, la feuille restait ancienne)
  document.head.appendChild(l);
}

const PREUVES = [["instantane", "Prix affiché avant de réserver", "Sans devis ni négociation"], ["bouclier-coche", "Cleaners vérifiés", "Identité, SIRET et assurance contrôlés"],
  ["carte-bancaire", "Paiement protégé", "Réglé en réservant, versé au Cleaner après validation"], ["appareil-photo", "Compte rendu photo", "Chaque pièce, avant et après"]];
// 27/12/2026 (Vincent : images floues et coupées sur téléphone) : recadrages verticaux 4:5 sur le sujet, tirés des photos
// d'origine (480 × 600 et 753 × 941), au lieu des bandeaux 640 × 360 agrandis et coupés au milieu du mur.
const PROFILS = [["particulier", "Particulier", "espaces/client-particulier-carte"], ["entreprise", "Professionnel", "espaces/client-entreprise-carte"],
  ["pro", "Conciergerie", "espaces/client-pro-carte"], ["hotellerie", "Hôtel ou camping", "espaces/client-hotellerie-carte"]];
// Dos des cartes « Un espace pour chacun » (17/12/2026) : ce que contient chaque espace, uniquement des fonctions qui existent.
const CONTENU_ESPACES = {
  particulier: ["Prix affiché tout de suite, réservation en deux minutes", "Suivi en direct et compte rendu photo de chaque pièce", "Crédit d'impôt selon éligibilité, attestation chaque mois"],
  entreprise: ["Bureaux et locaux, en ponctuel ou en passages réguliers", "Factures au nom de l'entreprise, envoyées automatiquement", "Tous vos sites réunis dans un seul espace"],
  pro: ["Rotations programmées depuis le calendrier de location", "Un Cleaner attitré par logement", "Le relevé du mois prêt pour chaque propriétaire"],
  hotellerie: ["Ménage des chambres et des locatifs selon les départs", "Plan de l'établissement et contrôle photo", "Renfort de Cleaners pour la haute saison"] };

/* Écrans des trois téléphones de la vitrine (textes traduits, une seule langue à l'écran) */
const telClient = () => `<div class="alt-ecran" style="background:radial-gradient(220px 160px at 90% 0%,rgba(4,190,229,.28),transparent 70%),#F5F9F8;color:#0B2F33">
  <div style="font-weight:800;font-size:19px;line-height:1.15">${tr("Le ménage,")}<br><span class="lt-brillant">${tr("100 % digitalisé.")}</span></div>
  <div class="lt-carte" style="margin-top:14px;padding:10px;display:flex;gap:10px;align-items:center;border-radius:18px"><img src="${IMG}rubriques/client-home-640.webp" alt="" style="width:56px;height:56px;border-radius:12px;object-fit:cover">
  <div><div class="lt-sur" style="font-size:9px">${tr("Prochain ménage")}</div><div class="lt-pastille" style="padding:3px 8px;font-size:10px;margin-top:6px"><span class="lt-point"></span>${tr("Cleaner confirmé")}</div></div></div>
  <div class="lt-etapes" style="--n:4;margin-top:12px"><div class="lt-etape faite"><i></i></div><div class="lt-etape faite"><i></i></div><div class="lt-etape en-cours"><i></i></div><div class="lt-etape"><i></i></div></div>
  <div class="lt-btn lt-btn-plein" style="width:100%;margin-top:14px;min-height:42px;font-size:13px;box-sizing:border-box">${tr("Réserver un ménage")}</div>
  <img src="${IMG}client-accueil-780.webp" alt="" style="width:100%;height:160px;object-fit:cover;border-radius:16px;margin-top:12px"></div>`;
const telCleaner = () => `<div class="alt-ecran" style="background:radial-gradient(220px 160px at 100% 0%,rgba(4,190,229,.22),transparent 70%),#06121A;color:#EEF6F9">
  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px"><b style="font-size:14px">${tr("Je suis Cleaner")}</b><span class="lt-pastille" style="font-size:10px;padding:3px 8px;color:#7CF08B"><span class="lt-point"></span>${tr("Disponible")}</span></div>
  <div class="alt-mission">
    <div class="alt-mission-tete"><span>${tr("Nouvelle mission")}</span></div>
    <svg class="alt-plan" viewBox="0 0 200 92" aria-hidden="true">
      <path d="M0 28 H200 M0 64 H200 M46 0 V92 M118 0 V92 M162 0 V92" stroke="rgba(166,185,195,.18)" stroke-width="7"/>
      <path d="M0 46 C60 40 90 70 200 52" stroke="rgba(166,185,195,.12)" stroke-width="4" fill="none"/>
      <circle cx="118" cy="46" r="30" fill="rgba(4,190,229,.14)" stroke="#04BEE5" stroke-dasharray="4 4"/>
      <circle cx="46" cy="70" r="6" fill="#fff"/><path d="M46 70 Q80 40 112 46" stroke="#1AD934" stroke-width="2" stroke-dasharray="3 4" fill="none"/>
    </svg>
    <div class="alt-mission-infos"><b>${tr("Logement · 62 m²")}</b><span>${tr("Demain")} · 9:00 · ${tr("Secteur à 1 km")}</span><span>${tr("Adresse après acceptation")}</span></div>
    <div class="alt-mission-boutons"><b>${tr("Accepter")}</b><span>${tr("Passer")}</span></div>
  </div>
  <em class="alt-exemple">${tr("Exemple")}</em>
  <img src="${IMG}cleaner-accueil-780.webp" alt="" style="width:100%;height:110px;object-fit:cover;object-position:top;border-radius:16px;margin-top:10px"></div>`;
const telPremium = () => `<div class="alt-ecran" style="background:linear-gradient(180deg,rgba(3,11,18,.1),rgba(3,11,18,.95) 62%),url(${IMG}outre-mer/en-tete-saint-barthelemy-480.webp) center/cover;display:flex;flex-direction:column;justify-content:flex-end">
  <span class="lt-pastille" style="align-self:flex-start;color:#F7DB98;border-color:rgba(245,196,81,.6);font-size:9px;letter-spacing:.12em">SAINT-BARTHÉLEMY</span>
  <div style="font-weight:800;font-size:20px;line-height:1.1;margin-top:8px">${tr("Villas et yachts,")}<br><span style="background:linear-gradient(110deg,#F5C451,#7FE3C8);-webkit-background-clip:text;background-clip:text;color:transparent">${tr("prêts à chaque arrivée.")}</span></div>
  <div class="lt-btn" style="margin-top:12px;min-height:40px;font-size:12px;color:#1E1503;background:linear-gradient(110deg,#F5C451,#FFE7A8)">${tr("Découvrir")}</div></div>`;

/** Haut de la page d'accueil, nouveau design. */
export function pageAccueilLT({ visiteur = true, fermees = false } = {}) {
  const terr = [["metropole", "Métropole"], ...REGLES.OUTRE_MER.map(t => [t.id, t.nom])];
  return `<div class="lt lt-client accueil-lt">
  <section class="alt-heros glb-heros">
    <div class="alt-aurore" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="alt-conteneur glb-grille">
      <div class="lt-pile glb-texte${PHOTO_AMBIANCE ? " glb-texte-photo" : ""}" style="gap:16px${PHOTO_AMBIANCE ? `;--fond-ambiance:image-set(url(${PHOTO_AMBIANCE}-800.webp) 1x, url(${PHOTO_AMBIANCE}-1600.webp) 2x)` : ""}">
        <span class="lt-sur">${tr("Partout en France, outre-mer compris")}</span>
        <h1 class="lt-titre-1 alt-titre glb-titre">${tr("Le ménage,")} <span class="lt-brillant">${tr("100 % digitalisé,")}</span> ${tr("où que vous soyez.")}</h1>
        <p class="lt-texte alt-sous">${tr("Préparez vos prochaines prestations de ménage pour votre logement ou votre location saisonnière.")}</p>
        <!-- 18/12/2026 (Vincent) : les deux parcours visibles dès le premier écran -->
        <div class="glb-acces" data-glb-acces>
          <a class="lt-btn lt-btn-plein glb-acces-client" href="#/compte/creer">${tr("Créer mon espace client")}</a>
          <a class="lt-btn glb-acces-cleaner" href="#/devenir-cleaneur/inscription">${tr("Devenir Cleaner")}</a>
        </div>
        <!-- 30/12/2026 (Vincent) : recherche de prestation dès le premier écran (plus besoin de descendre jusqu'aux prestations) -->
        <form class="glb-recherche" role="search" data-glb-recherche autocomplete="off">
          <label class="glb-recherche-champ">${icone("recherche")}<input type="search" data-glb-recherche-texte
            placeholder="${esc(tr("Rechercher une prestation : canapé, vitres, Airbnb…"))}" aria-label="${esc(tr("Rechercher une prestation"))}"
            aria-controls="glb-recherche-res" aria-expanded="false"></label>
          <div class="glb-recherche-res" id="glb-recherche-res" data-glb-recherche-res role="listbox" hidden></div>
        </form>
        ${fermees ? `<p class="glb-etat"><span class="lt-point attente"></span><span><b>${tr("Inscriptions ouvertes :")}</b> ${tr("créez votre compte dès maintenant.")} ${tr("Les réservations ouvriront au lancement.")}</span></p>` : ""}
        ${PHOTO_AMBIANCE ? `<figure class="glb-ambiance"><img src="${PHOTO_AMBIANCE}-800.webp" srcset="${PHOTO_AMBIANCE}-800.webp 800w, ${PHOTO_AMBIANCE}-1600.webp 1600w"
          sizes="(max-width: 860px) calc(100vw - 40px), 560px" width="800" height="500" alt="${esc(tr(PHOTO_AMBIANCE_ALT))}" decoding="async" fetchpriority="high"></figure>` : ""}
        <!-- 25/12/2026 (Vincent) : actions secondaires regroupées, moins mises en avant que les deux boutons.
             « Être rappelé » n'y est plus : il est déjà dans l'en-tête (ordinateur) et dans la barre fixe du bas (téléphone). -->
        <div class="glb-aide" role="group" aria-labelledby="glb-aide-titre">
          <p class="glb-aide-titre" id="glb-aide-titre">${tr("Besoin d'aide ?")}</p>
          <div class="glb-raccourcis">
            <button type="button" class="glb-aide-btn lt-voix-bouton" data-lt-voix>${icone("message")}<span>${tr((window.SpeechRecognition || window.webkitSpeechRecognition) ? "Réserver à la voix" : "Réserver en une phrase")}</span></button>
            <button type="button" class="glb-aide-btn" data-assistant-ia>${icone("instantane")}<span>${tr("Décrire mon besoin")}</span></button>
          </div>
        </div>
      </div>
      <div class="glb-cote">
      <p class="glb-consigne">${icone("position")}<span>${tr("Choisir un territoire")}</span></p>
      <div class="glb-boite" data-glb-boite>
        <p class="glb-legende" aria-hidden="true">${tr("Jour et nuit en temps réel")}</p>
        <div class="glb-repli" data-glb-repli>${terr.map(([id, nom]) => `<button type="button" class="lt-btn lt-btn-verre" data-glb-repli-t="${id}">${tr(nom)}</button>`).join("")}</div>
      </div>
      <!-- 27/12/2026 (Vincent) : nombre d'inscrits, au total et par territoire, visible sans cliquer sur le globe -->
      <div class="glb-compteur lt-carte" data-glb-compteur hidden></div>
      </div>
    </div>
    <div class="alt-conteneur glb-fiche-zone"><div class="glb-fiche lt-carte" data-glb-fiche aria-live="polite"></div></div>
    <div class="alt-conteneur alt-preuves">${PREUVES.map(([ic, t, d]) => `<div class="lt-carte alt-preuve">${icone(ic)}<div><b>${tr(t)}</b><span>${tr(d)}</span></div></div>`).join("")}</div>
  </section>
  <nav class="glb-barre" data-glb-barre aria-label="${tr("Accès rapide")}">
    <a class="lt-btn lt-btn-plein" href="#/reserver">${tr("Réserver")}</a><a class="lt-btn glb-btn-cleaner" href="#/devenir-cleaneur">${tr("Devenir Cleaner")}</a></nav>
  ${friseLancementAccueil()}

  <section class="alt-section">
    <div class="alt-conteneur lt-pile" style="gap:22px">
      <div class="lt-pile" style="gap:8px"><span class="lt-sur">${tr("Prestations")}</span><h2 class="lt-titre-2">${tr("Nos prestations")}</h2><p class="lt-texte">${tr("Le prix s'affiche dès que vous décrivez votre besoin.")}</p></div>
      <div class="pr360" data-pr360 role="list" aria-label="${tr("Nos prestations")}">${RACCOURCIS_VITRINE.map(([id, nom, sous]) => `<a class="pr360-carte" role="listitem" href="#/estimer/${id}">
        <img src="${IMG}rubriques/client-${id}-640.webp" alt="" loading="lazy"><span class="pr360-texte"><b>${esc(nom)}</b><span>${esc(sous)}</span><em>${tr("Estimer mon prix")} ›</em></span></a>`).join("")}
        <div class="pr360-sol" aria-hidden="true"></div>
        <button type="button" class="pr360-fleche gauche" data-pr360-fleche="-1" aria-label="${tr("Prestation précédente")}">‹</button>
        <button type="button" class="pr360-fleche droite" data-pr360-fleche="1" aria-label="${tr("Prestation suivante")}">›</button></div>
      <p><a class="lt-btn lt-btn-verre" href="#/prestations">${tr("Voir toutes les prestations ›")}</a></p>
    </div>
  </section>

  <section class="alt-section">
    <div class="alt-conteneur lt-pile" style="gap:22px">
      <div class="lt-pile" style="gap:8px"><span class="lt-sur">${tr("Pour qui ?")}</span><h2 class="lt-titre-2">${tr("Un espace pour chacun")}</h2></div>
      <div class="alt-profils">${PROFILS.map(([id, nom, img]) => `<a class="esp-carte" href="#/compte/${id}" data-esp>
        <span class="esp-face"><img src="${IMG}${img}-480.webp" srcset="${IMG}${img}-480.webp 480w, ${IMG}${img}.webp 753w" sizes="(max-width: 700px) 92vw, 300px" width="480" height="600" alt="" loading="lazy" decoding="async"><span class="esp-nom"><b>${tr(nom)}</b><em>›</em></span></span>
        <span class="esp-dos"><b>${tr(nom)}</b><ul>${CONTENU_ESPACES[id].map(t => `<li>${icone("valide")}<span>${tr(t)}</span></li>`).join("")}</ul><em class="esp-entrer">${tr("Entrer dans l'espace")} ›</em></span></a>`).join("")}</div>
      <div class="lt-carte lt-aura alt-cleaner">
        <img src="${IMG}espaces/cleaner-independant-640.webp" srcset="${IMG}espaces/cleaner-independant-640.webp 640w, ${IMG}espaces/cleaner-independant.webp 1672w" sizes="(max-width: 620px) 92vw, 220px" width="640" height="360" alt="" loading="lazy" decoding="async">
        <div class="lt-pile" style="gap:10px"><span class="lt-sur" style="color:#7CF08B">${tr("Je suis Cleaner")}</span><h3 class="lt-titre-2">${tr("Missions près de chez vous, à votre rythme, payées chaque semaine.")}</h3>
          <div class="lt-ligne"><button type="button" class="lt-btn lt-btn-plein" style="--lt-degrade:linear-gradient(110deg,#12B82A,#1AD934,#7CF08B);color:#04210A" data-bascule-mode>${tr("Passer en mode Cleaner")}</button>
          <a class="lt-btn lt-btn-verre" href="#/sans-siret">${tr("Pas de SIRET ?")}</a></div></div>
      </div>
    </div>
  </section>

</div>`;
}

/** Branche l'accueil : cartes inclinables, carte 3D au défilement. */
export function brancherAccueilLT(vue) {
  const racine = vue.querySelector(".accueil-lt"); if (!racine) return;
  // Réserver en une phrase, à la voix ou au clavier (voix-lt.js)
  if (racine.querySelector("[data-lt-voix]")) import("./voix-lt.js").then(m => m.brancherPhrase(racine)).catch(() => {});
  chargerFeuilleLT();
  racine.querySelectorAll("[data-inclinable]").forEach(c => {
    c.onpointermove = e => { const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      c.style.setProperty("--ry", `${(x - .5) * 12}deg`); c.style.setProperty("--rx", `${(.5 - y) * 10}deg`); c.style.setProperty("--mx", `${x * 100}%`); c.style.setProperty("--my", `${y * 100}%`); };
    c.onpointerleave = () => { ["--rx", "--ry"].forEach(p => c.style.setProperty(p, "0deg")); };
  });
  brancherGlobe(racine);
  brancherRecherchePrestation(racine);
}

/** Recherche de prestation du haut de page : suggestions au fil de la frappe, Entrée ouvre la première (« Estimer mon prix »). */
function brancherRecherchePrestation(racine) {
  const f = racine.querySelector("[data-glb-recherche]"); if (!f) return;
  const champ = f.querySelector("[data-glb-recherche-texte]"), res = f.querySelector("[data-glb-recherche-res]");
  const afficher = () => {
    const texte = champ.value.trim(), liste = chercherRubriques(texte, tr);
    res.hidden = !texte; champ.setAttribute("aria-expanded", String(!!texte));
    res.innerHTML = liste.length ? liste.map(r => `<a role="option" class="glb-recherche-lien" href="#/estimer/${r.id}">${icone(r.icone, { tuile: true })}
        <span class="glb-recherche-txt"><b>${esc(tr(r.nom))}</b><small>${esc(tr(r.sousTitre))}</small></span><em>${tr("Estimer mon prix")} ›</em></a>`).join("")
      : `<p class="glb-recherche-vide">${tr("Aucune prestation ne correspond.")} <button type="button" class="lien-bouton" data-assistant-ia>${tr("Décrire mon besoin")}</button></p>`;
  };
  champ.addEventListener("input", afficher);
  champ.addEventListener("focus", () => { if (champ.value.trim()) afficher(); });
  f.addEventListener("submit", e => { e.preventDefault(); const a = res.querySelector("a"); if (a) location.hash = a.getAttribute("href"); });
  document.addEventListener("click", e => { if (!f.contains(e.target)) { res.hidden = true; champ.setAttribute("aria-expanded", "false"); } });
  champ.addEventListener("keydown", e => { if (e.key === "Escape") { res.hidden = true; champ.blur(); } });
}

/** Haut de page « globe » (refonte du 17/12/2026) : fiche du territoire avec les deux accès, globe 3D, barre fixe. */
function brancherGlobe(racine) {
  const fiche = racine.querySelector("[data-glb-fiche]"), boite = racine.querySelector("[data-glb-boite]"), barre = racine.querySelector("[data-glb-barre]");
  // 18/12/2026 : le bandeau « Inscriptions ouvertes » du haut de page répète la mention sous les boutons : masqué sur cette page.
  document.body.classList.add("accueil-globe"); addEventListener("hashchange", () => document.body.classList.remove("accueil-globe"), { once: true });
  let infos = null, globe = null;
  // Cleaners déjà inscrits (18/12/2026) : points publics (position arrondie à environ 5 km, comme sur la page « En route vers le lancement »)
  const inscrits = import("./donnees.js").then(d => d.supabase.rpc("inscrits_points_publics")).then(r => r?.error ? [] : r?.data || [], () => [])
    .then(l => import("./cartes.js").then(c => c.placerInscrits(l), () => l));
  const centres = { metropole: [46.6, 2.4, 800], guadeloupe: [16.2, -61.55, 80], martinique: [14.64, -61.02, 60], guyane: [4.2, -53.1, 350],
    reunion: [-21.13, 55.53, 70], mayotte: [-12.82, 45.15, 40], "saint-barthelemy": [17.9, -62.835, 10], "saint-martin": [18.07, -63.05, 12] };
  const km = (a, b, c, d) => { const r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r; return Math.hypot(x, y) * 6371; };
  const inscritsDu = async id => { const l = await inscrits; const c = centres[id];
    if (!c) return []; return (l || []).filter(p => p.lat != null && km(c[0], c[1], +p.lat, +p.lon) <= c[2]); };
  const nbInscrits = async id => (await inscritsDu(id)).length;
  // Carte de France des Cleaners inscrits (18/12/2026, Vincent : le globe vu de près « n'est pas beau, on ne voit rien ») :
  // un clic sur la France remplace le globe par une carte dessinée de la France (contours officiels simplifiés), un point vert par inscrit.
  let france = null;
  // 18/12/2026 (Vincent) : même carte pour chaque île d'outre-mer et la Guyane, cadrée sur le territoire cliqué.
  const T_NOMS = Object.fromEntries((REGLES.OUTRE_MER || []).map(t => [t.id, t.nom]));
  const VILLES = { metropole: [["Paris", 48.86, 2.35], ["Lyon", 45.76, 4.84], ["Marseille", 43.3, 5.37], ["Bordeaux", 44.84, -0.58], ["Toulouse", 43.6, 1.44],
      ["Nantes", 47.22, -1.55], ["Lille", 50.63, 3.06], ["Strasbourg", 48.58, 7.75], ["Nice", 43.7, 7.27], ["Gap", 44.56, 6.08]],
    guadeloupe: [["Pointe-à-Pitre", 16.24, -61.53], ["Basse-Terre", 16.0, -61.73]], martinique: [["Fort-de-France", 14.61, -61.07]], guyane: [["Cayenne", 4.93, -52.33], ["Kourou", 5.16, -52.65]],
    reunion: [["Saint-Denis", -20.88, 55.45], ["Saint-Pierre", -21.34, 55.48]], mayotte: [["Mamoudzou", -12.78, 45.23]], "saint-barthelemy": [["Gustavia", 17.9, -62.85]], "saint-martin": [["Marigot", 18.07, -63.08]] };
  const ouvrirFrance = async (id = "metropole") => {
    if (france) return;
    const [G, liste] = await Promise.all([fetch("/assets/geo/territoires-3d.json").then(r => r.json()).catch(() => null), inscrits]);
    if (!G?.[id]) return;
    const nb = await nbInscrits(id);
    const M = G[id], [lo0, la0] = M.centre, kx = 111.32 * Math.cos(la0 * Math.PI / 180), ky = 110.57;
    const proj = (lat, lon) => [(lon - lo0) * kx, -(lat - la0) * ky];
    const xs = M.anneaux.flat().map(p => p[0]), ys = M.anneaux.flat().map(p => -p[1]), m = id === "metropole" ? 40 : Math.max(4, (Math.max(...xs) - Math.min(...xs)) * .12);
    const vb = [Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) - Math.min(...xs) + 2 * m, Math.max(...ys) - Math.min(...ys) + 2 * m];
    const chemin = M.anneaux.map(a => "M" + a.map(([x, y]) => `${x.toFixed(1)} ${(-y).toFixed(1)}`).join("L") + "Z").join("");
    const villes = VILLES[id] || [];
    // Un point par inscrit ; plusieurs dans la même case : posés en petit cercle autour, pour qu'on les voie tous.
    const pts = (liste || []).filter(p => p.lat != null && p.lon != null).map(p => [...proj(+p.lat, +p.lon), p.genre === "cesu"]).filter(([x, y]) => x > vb[0] && x < vb[0] + vb[2] && y > vb[1] && y < vb[1] + vb[3]);
    const k = vb[2] / 360, ec = 22 * k / 2.9;   // écart des points groupés, à l'échelle du territoire
    const cases = new Map(); pts.forEach(p => { const c = p.map(v => Math.round(v / (ec / 2.7))).join(","); cases.set(c, [...(cases.get(c) || []), p]); });
    const places = [...cases.values()].flatMap(g => g.map(([x, y, s], i) => g.length < 2 ? [x, y, s] : [x + ec * Math.cos(i / g.length * 2 * Math.PI), y + ec * Math.sin(i / g.length * 2 * Math.PI), s]));   // tailles en unités du dessin : lisibles quelle que soit la taille de la carte à l'écran
    france = document.createElement("div"); france.className = "glb-france"; france.style.setProperty("--k", k.toFixed(2));
    france.innerHTML = `<div class="glbf-tete"><b>${id === "metropole" ? "" : esc(tr(T_NOMS[id] || "")) + " · "}${nb ? `${nb} ${tr(nb > 1 ? "Cleaners déjà inscrits" : "Cleaner déjà inscrit")}` : tr("Premiers Cleaners attendus")}</b>${nb ? `<span>${tr("Position arrondie à environ 5 km")}</span>` : ""}</div>
    <div class="glbf-carte"><svg viewBox="${vb.map(v => v.toFixed(0)).join(" ")}" role="img" aria-label="${tr("Carte des Cleaners inscrits")}">
      <defs><linearGradient id="glbf-sol" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E6FBF6"/><stop offset="1" stop-color="#C9EEF6"/></linearGradient>
        <filter id="glbf-ombre" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="#0B2F33" flood-opacity=".18"/></filter></defs>
      <path d="${chemin}" fill="url(#glbf-sol)" stroke="#04BEE5" stroke-width="${(1.3 * k).toFixed(1)}" stroke-linejoin="round" filter="url(#glbf-ombre)"/>
      ${villes.map(([n, la, lo]) => { const [x, y] = proj(la, lo); return `<g class="glbf-ville${n === "Gap" ? " gap" : ""}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(2.2 * k).toFixed(1)}"/></g>`; }).join("")}
      ${places.map(([x, y, s], i) => `<g class="glbf-pt${s ? " sans" : ""}" style="--d:${(i % 12) * .18}s"><circle class="onde" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(6.5 * k).toFixed(1)}"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(6 * k).toFixed(1)}" stroke-width="${(2 * k).toFixed(1)}"/></g>`).join("")}
      <!-- noms des villes par-dessus les points, pour rester lisibles -->
      ${villes.map(([n, la, lo]) => { const [x, y] = proj(la, lo); return `<g class="glbf-ville${n === "Gap" ? " gap" : ""}"><text x="${(x + 8 * k).toFixed(1)}" y="${(y + 3.6 * k).toFixed(1)}" font-size="${(10.5 * k).toFixed(1)}" stroke-width="${(3 * k).toFixed(1)}">${n}</text></g>`; }).join("")}
    </svg></div>
    <button type="button" class="glbf-retour" aria-label="${tr("Revenir au globe")}">‹ ${tr("Globe")}</button>`;
    boite.appendChild(france);
    // 18/12/2026 (Vincent : « soigne la transition ») : enchaînement sans coupure.
    //  1. le globe 3D tourne vers le territoire pendant que la vraie carte se charge, invisible, à la même taille que lui ;
    //  2. fondu croisé globe 3D → globe de la carte (même place, même taille : on ne voit pas le changement) ;
    //  3. plongée sur le territoire, puis le titre, les boutons et les points apparaissent ;
    //  4. au retour, chemin inverse : la carte remonte vers l'espace et se fond dans le globe 3D.
    // Sans WebGL ou si la carte ne se charge pas : le dessin SVG, en fondu simple.
    const ici = france, zoneCarte = france.querySelector(".glbf-carte");
    let carte = null;
    const secours = () => { if (france !== ici || carte) return; boite.classList.add("glb-vue-france"); ici.classList.add("visible", "posee"); };
    const delai = setTimeout(secours, 4000);
    import("./carte-france-accueil.js").then(async m => {
      const el = document.createElement("div"); el.className = "glbf-gl"; zoneCarte.appendChild(el);
      zoneCarte.classList.add("avec-gl");
      const c = await m.carteFranceAccueil(el, { points: liste || [], duTerritoire: await inscritsDu(id), territoire: id, contour: M,
        pret: () => { if (france !== ici) return; clearTimeout(delai); boite.classList.add("glb-vue-france"); ici.classList.add("visible"); },
        pose: () => { if (france === ici) ici.classList.add("posee"); } });
      if (!c || france !== ici) { c?.detruire(); el.remove(); zoneCarte.classList.remove("avec-gl"); clearTimeout(delai); secours(); return; }
      carte = c;
    }).catch(() => { zoneCarte.classList.remove("avec-gl"); clearTimeout(delai); secours(); });
    france.querySelector(".glbf-retour").onclick = async () => {
      const f = france; france = null; clearTimeout(delai); f.classList.remove("posee");
      if (carte && f.classList.contains("visible")) await carte.sortir();
      boite.classList.remove("glb-vue-france"); f.classList.remove("visible");
      setTimeout(() => { carte?.detruire(); f.remove(); }, 700); };
  };
  const montrer = async id => {
    const om = REGLES.OUTRE_MER.find(t => t.id === id);
    if (om && !infos) infos = await import("./outre-mer.js").catch(() => null);
    const besoins = om ? (infos?.INFOS?.[id]?.besoins || []).map(k => tr(infos.BESOINS[k][0])) : ["Logements", "Locations saisonnières", "Vitres", "Textiles", "Véhicules", "Bureaux"].map(tr);
    const heure = new Date().toLocaleTimeString(LOCALE, { timeZone: om?.fuseau || "Europe/Paris", hour: "2-digit", minute: "2-digit" });
    const photo = om ? `${IMG}outre-mer/en-tete-${id}-480.webp` : `${IMG}espaces/client-particulier-640.webp`;
    fiche.classList.toggle("prem", !!om?.premium);
    fiche.innerHTML = `<div class="glb-photo" style="background-image:url('${photo}');background-position:${om ? "50% 22%" : "70% 36%"}"></div>
      <div class="glb-corps"><div class="glb-nom"><b>${esc(tr(om?.nom || "Métropole"))}</b>${om?.premium ? `<span class="glb-prem">${tr("PREMIUM")}</span>` : ""}</div>
        <p>${esc(besoins.join(" · "))}</p><small>${tr("Heure locale")} : ${heure}</small>
        <div class="glb-inscrits" data-glb-inscrits></div>
        <a class="glb-plus" href="#/outre-mer/${id}">${tr("Voir la page")} ${esc(tr(om?.nom || "Métropole"))} ›</a></div>`;   // Métropole aussi (28/12/2026, Vincent)
    const n = await nbInscrits(id), zone = fiche.querySelector("[data-glb-inscrits]");
    if (!zone || !n) return;
    zone.innerHTML = `<span class="glb-inscrits-nb"><span class="lt-point"></span>${n} ${tr(n > 1 ? "Cleaners déjà inscrits" : "Cleaner déjà inscrit")}</span>
      <button type="button" class="lt-btn glb-voir-cleaners">${tr("Voir les Cleaners sur la carte")}</button>
      <a class="glb-plus" href="#/lancement">${tr("Carte détaillée")} ›</a>`;
    zone.querySelector(".glb-voir-cleaners").onclick = () => { boite.scrollIntoView({ behavior: "smooth", block: "center" });
      ouvrirFrance(id); };
  };
  montrer("metropole");
  // Compteur des inscrits (27/12/2026, Vincent : « le nombre d'inscrits total, et le nombre par île, en visu », sans avoir à cliquer).
  // Mêmes chiffres que la fiche et la carte (points publics, position arrondie) ; un clic sur une ligne ouvre la carte du territoire.
  const compteur = racine.querySelector("[data-glb-compteur]");
  inscrits.then(async () => {
    if (!compteur?.isConnected) return;
    const lignes = await Promise.all([["metropole", "Métropole"], ...REGLES.OUTRE_MER.map(t => [t.id, t.nom])].map(async ([id, nom]) => [id, nom, await nbInscrits(id)]));
    const total = lignes.reduce((n, l) => n + l[2], 0);
    if (!total) return;
    const om = lignes.filter(l => l[0] !== "metropole"), nOm = om.reduce((n, l) => n + l[2], 0);
    const max = Math.max(...lignes.map(l => l[2]), 1);
    const ordre = [lignes[0], ...om.sort((a, b) => b[2] - a[2] || a[1].localeCompare(b[1], "fr"))];
    // 27/12/2026 (Vincent : « plus petit… on clique sur le total et la répartition s'affiche ») : repliée par défaut.
    compteur.innerHTML = `<button type="button" class="glbc-tete" aria-expanded="false" aria-controls="glbc-liste"><span class="glbc-total" data-glbc-total>${total}</span>
        <span class="glbc-legende"><b>${tr(total > 1 ? "Cleaners déjà inscrits" : "Cleaner déjà inscrit")}</b><small>${nOm ? `${tr("dont")} ${nOm} ${tr("en outre-mer")} · ` : ""}${tr("Voir par territoire")}</small></span>
        <span class="glbc-chevron" aria-hidden="true">›</span></button>
      <ul class="glbc-liste" id="glbc-liste" hidden>${ordre.map(([id, nom, n]) => `<li><button type="button" class="glbc-ligne${n ? "" : " vide"}" data-glbc="${id}" aria-label="${esc(tr(nom))} : ${n}">
        <span class="glbc-nom">${esc(tr(nom))}</span><span class="glbc-barre" aria-hidden="true"><i style="width:${n ? Math.max(6, Math.round(n / max * 100)) : 0}%"></i></span>
        <span class="glbc-nb">${n}</span></button></li>`).join("")}</ul>`;
    compteur.hidden = false;
    const tete = compteur.querySelector(".glbc-tete"), liste = compteur.querySelector(".glbc-liste");
    tete.onclick = () => { const ouvert = tete.getAttribute("aria-expanded") !== "true";
      tete.setAttribute("aria-expanded", String(ouvert)); liste.hidden = !ouvert; compteur.classList.toggle("ouvert", ouvert); };
    // Le total monte de 0 au chiffre réel (court, et rien si l'utilisateur préfère moins d'animations).
    const el = compteur.querySelector("[data-glbc-total]");
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const t0 = performance.now(); el.textContent = "0";
      const pas = t => { const k = Math.min(1, (t - t0) / 900); el.textContent = String(Math.round(total * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(pas); };
      requestAnimationFrame(pas);
    }
    compteur.querySelectorAll("[data-glbc]").forEach(b => b.onclick = async () => {
      const id = b.dataset.glbc;
      montrer(id); globe?.choisir?.(id);
      if (france) { france.querySelector(".glbf-retour")?.click(); await new Promise(ok => setTimeout(ok, 750)); }
      boite.scrollIntoView({ behavior: "smooth", block: "center" });
      ouvrirFrance(id);
    });
  });
  racine.querySelectorAll("[data-glb-repli-t]").forEach(b => b.onclick = () => montrer(b.dataset.glbRepliT));
  // Barre fixe « Réserver / Devenir Cleaner » : visible dès que la fiche sort de l'écran
  const acces = racine.querySelector("[data-glb-acces]");
  if (barre && acces) { const io = new IntersectionObserver(([e]) => barre.classList.toggle("visible", !e.isIntersecting), { threshold: 0 }); io.observe(acces);
    addEventListener("hashchange", () => io.disconnect(), { once: true }); }
  // Vitesse sur téléphone (24/12/2026) : le globe 3D (bibliothèque de 675 Ko) se charge une fois la page affichée et au repos,
  // pour ne pas retarder le premier affichage ; la fiche du territoire est déjà visible sans lui.
  const auRepos = () => new Promise(ok => { const go = () => (window.requestIdleCallback ? requestIdleCallback(() => ok(), { timeout: 2500 }) : setTimeout(ok, 600));
    document.readyState === "complete" ? go() : addEventListener("load", go, { once: true }); });
  auRepos().then(() => import("./globe-accueil.js")).then(async m => {
    if (!m.globePossible() || !boite.isConnected) return;
    boite.classList.add("glb-3d");
    globe = await m.globeAccueil(boite, { surChoix: (t, o) => { montrer(t.id); if (o?.clic) ouvrirFrance(t.id); } });
    globe?.choisir?.("metropole");   // au chargement : le globe tourné vers le territoire affiché (la métropole)
    inscrits.then(l => globe?.montrerCleaners?.(l));
  }).catch(() => boite.classList.remove("glb-3d"));
  addEventListener("hashchange", () => globe?.detruire?.(), { once: true });
}

/* ---------------------------------------------------------------- Espace Particulier enrichi (nouveau design, 16/12/2026)
 * Ajoute sur la page d'arrivée et d'inscription : halos animés en fond, un écran « Suivi en direct » vivant (exemple : carte, trajet,
 * Cleaner qui avance, étapes), une bordure lumineuse autour du formulaire et une bande de garanties sous le formulaire.
 * Rien n'est retiré de la page ; seulement quand le nouveau design est allumé. */
export function enrichirEspaceLT(vue) {
  const page = vue.querySelector(".accueil-inscription:not(.inscription-pro)");
  if (!page || page.dataset.lt) return;
  page.dataset.lt = "1";
  chargerFeuilleLT();
  page.insertAdjacentHTML("afterbegin", `<div class="lt-ins-aurore" aria-hidden="true"><i></i><i></i><i></i></div>`);
  const pres = page.querySelector(".ins-presentation .vitrine-espace");
  pres?.insertAdjacentHTML("beforeend", `<div class="lt lt-ins-direct"><div class="lt-carte lt-ins-simu" data-simu>
      <div class="lt-ligne" style="justify-content:space-between"><span class="lt-sur">${tr("Votre prix en direct")}</span>
        <div class="lt-choix" data-simu-formule><button type="button" aria-pressed="true" data-f="ponctuel">${tr("Ponctuel")}</button><button type="button" aria-pressed="false" data-f="regulier">${tr("Chaque semaine")}</button></div></div>
      <div class="lt-ins-simu-grille">
        <div class="lt-pile" style="gap:12px">
          <label class="lt-ins-curseur"><span>${tr("Surface")} <b data-v="surface">62 m²</b></span><input type="range" min="15" max="250" step="5" value="62" data-c="surface"></label>
          <div class="lt-ins-compteurs">
            <div><span>${tr("Chambres")}</span><div><button type="button" data-moins="chambres" aria-label="−">−</button><b data-v="chambres">2</b><button type="button" data-plus="chambres" aria-label="+">+</button></div></div>
            <div><span>${tr("Salles de bain")}</span><div><button type="button" data-moins="sdb" aria-label="−">−</button><b data-v="sdb">1</b><button type="button" data-plus="sdb" aria-label="+">+</button></div></div>
          </div>
        </div>
        <div class="lt-ins-prix">
          <div class="lt-chiffre lt-brillant" data-prix>—</div>
          <div class="lt-petit" data-duree></div>
          <div class="lt-petit" data-credit></div>
          <div class="lt-pastille" style="margin-top:8px;font-size:12px"><span class="lt-point"></span><span data-cleaner></span></div>
        </div>
      </div>
      <p class="lt-petit" style="margin:10px 0 0">${tr("Prix réel du tarif en vigueur, frais de service compris, ménage standard sans option.")} ${tr("* selon éligibilité")}</p>
    </div></div>`);
  pres?.insertAdjacentHTML("beforeend", `<div class="lt lt-ins-direct" aria-label="${tr("Suivi en direct")} (${tr("Exemple")})">
    <div class="lt-carte lt-aura lt-ins-ecran">
      <div class="lt-ligne" style="justify-content:space-between"><span class="lt-sur">${tr("Votre quartier, en direct")}</span><span class="lt-pastille" style="font-size:11px;padding:4px 10px">${tr("Exemple")}</span></div>
      <div class="lt-scene-3d lt-ins-3d" data-quartier-client></div>
      <div class="lt-ligne" style="justify-content:space-between;margin-top:12px"><div><b style="display:block">${tr("Cleaner en route")}</b><span class="lt-petit">${tr("Arrivée dans 12 min")}</span></div>
        <div class="lt-anneau" style="--p:72;width:62px;height:62px;font-size:14px">72 %</div></div>
      <div class="lt-etapes" style="--n:4;margin-top:12px"><div class="lt-etape faite"><i></i><span>${tr("Réservé")}</span></div><div class="lt-etape faite"><i></i><span>${tr("Confirmé")}</span></div>
        <div class="lt-etape en-cours"><i></i><span>${tr("En route")}</span></div><div class="lt-etape"><i></i><span>${tr("Terminé")}</span></div></div>
      <p class="lt-petit" style="margin:10px 0 0">${tr("Compte rendu photo de chaque pièce, à la fin.")}</p>
    </div></div>`);
  const form = page.querySelector(".ins-formulaire");
  form?.classList.add("lt-ins-form");
  form?.insertAdjacentHTML("beforeend", `<div class="lt-ins-garanties">${[["cadenas", "Paiement sécurisé par Stripe"], ["bouclier-coche", "Cleaners vérifiés"], ["credit-impot", "Crédit d'impôt selon éligibilité"]]
    .map(([ic, t]) => `<span>${icone(ic)}${tr(t)}</span>`).join("")}</div>`);
  // Simulateur : vrais tarifs (estimation.js), mêmes règles que la réservation
  const simu = page.querySelector("[data-simu]");
  if (simu) {
    const etat = { surface: 62, chambres: 2, sdb: 1, formule: "ponctuel" }, bornes = { chambres: [0, 8], sdb: [1, 5] };
    let affiche = 0, anim = 0;
    const eur = c => (c / 100).toLocaleString(document.documentElement.lang || "fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: c % 100 ? 2 : 0 });
    const calculerPrix = async () => {
      const [E, R] = await Promise.all([import("./estimation.js"), import("./regles.js")]);
      const b = { rubriqueId: "home", formuleId: etat.formule, surface: etat.surface, chambres: etat.chambres, sdb: etat.sdb, niveaux: 1, fenetres: 8, typeLieuId: "", salissure: "NORMAL",
        taches: [], tachesPerso: [], consommablesChoisis: [], engagementMois: 0, flexible: false, panier: [], codePostal: "" };
      const r = E.calculer(E.entreeEstimation(b, true, null));
      simu.querySelector("[data-duree]").textContent = `${tr("Durée")} : ${Math.floor(r.dureeMin / 60)} h ${String(r.dureeMin % 60).padStart(2, "0")}`;
      simu.querySelector("[data-credit]").textContent = r.creditImpotC > 0 ? `${tr("Après crédit d'impôt*")} : ${eur(r.apresCreditImpotC)}` : "";
      simu.querySelector("[data-cleaner]").textContent = `${tr("Votre Cleaner touche au moins")} ${eur(R.revenuCleaneurC(r.totalC, "gratuit"))}`;
      const cible = r.totalAPayerC, depart = affiche, t0 = performance.now(); cancelAnimationFrame(anim);
      const pas = t => { const k = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : Math.min(1, (t - t0) / 450);
        affiche = Math.round(depart + (cible - depart) * (1 - Math.pow(1 - k, 3))); simu.querySelector("[data-prix]").textContent = eur(affiche); if (k < 1) anim = requestAnimationFrame(pas); };
      anim = requestAnimationFrame(pas);
    };
    const maj = () => { simu.querySelector('[data-v="surface"]').textContent = `${etat.surface} m²`; simu.querySelector('[data-v="chambres"]').textContent = etat.chambres;
      simu.querySelector('[data-v="sdb"]').textContent = etat.sdb; calculerPrix().catch(() => {}); };
    simu.querySelector('[data-c="surface"]').oninput = e => { etat.surface = Number(e.target.value); maj(); };
    simu.querySelectorAll("[data-plus],[data-moins]").forEach(bt => bt.onclick = () => { const k = bt.dataset.plus || bt.dataset.moins, [mi, ma] = bornes[k];
      etat[k] = Math.max(mi, Math.min(ma, etat[k] + (bt.dataset.plus ? 1 : -1))); maj(); });
    simu.querySelectorAll("[data-f]").forEach(bt => bt.onclick = () => { etat.formule = bt.dataset.f; simu.querySelectorAll("[data-f]").forEach(x => x.setAttribute("aria-pressed", String(x === bt))); maj(); });
    maj();
  }
  // Quartier en 3D : le Cleaner arrive chez vous (chargé quand il arrive à l'écran)
  const q = page.querySelector("[data-quartier-client]");
  if (q) {
    const io = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; io.disconnect();
      import("./carte-3d.js").then(m => m.carteQuartier(q, { etiquetteMoi: tr("Cleaner en route"), reperes: [[-6, 5, "accent", tr("Votre logement")]], cible: [-3, 0, 2.5], camera: [5, 9, 12] })).catch(() => {}); }, { rootMargin: "200px" });
    io.observe(q);
  }
  // Cartes des avantages : légère inclinaison au survol
  page.querySelectorAll(".vitrine-point").forEach(c => {
    c.onpointermove = e => { const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      c.style.transform = `perspective(700px) rotateY(${(x - .5) * 8}deg) rotateX(${(.5 - y) * 8}deg) translateY(-3px)`; };
    c.onpointerleave = () => { c.style.transform = ""; };
  });
}

/* ---------------------------------------------------------------- Espaces professionnels enrichis (nouveau design, 16/12/2026)
 * Sous la page d'inscription (sans toucher à sa grille) : une section « cockpit » propre à chaque espace.
 *  - Conciergerie : simulateur d'abonnement (vraies tranches de regles.js) et vos logements en 3D.
 *  - Hôtellerie : tableau des chambres qui vit (exemple) et votre établissement en 3D.
 *  - Entreprise : simulateur de prix des bureaux (vrais tarifs) et vos locaux en 3D. */
export function enrichirEspaceProLT(vue) {
  const page = vue.querySelector(".accueil-inscription.inscription-pro");
  if (!page || page.dataset.lt) return;
  page.dataset.lt = "1";
  chargerFeuilleLT();
  const conc = page.classList.contains("inscription-conciergerie"), hotel = !conc && page.classList.contains("inscription-hotel");
  const type = conc ? "conciergerie" : hotel ? "hotel" : "entreprise";
  page.querySelector(".ins-formulaire")?.classList.add("lt-ins-form");
  page.querySelectorAll(".hot-planning li, .hot-planning tbody tr").forEach((l, i) => l.style.setProperty("--i", i));
  const outil = {
    conciergerie: () => `<div class="lt-carte lt-pro-outil" data-simu-abo>
      <div class="lt-ligne" style="justify-content:space-between"><span class="lt-sur">${tr("Votre abonnement")}</span>${offreConciergerieOuverte() ? `<span class="lt-pastille" style="color:#F7DB98;border-color:rgba(245,196,81,.5)">${tr("Offre Conciergerie fondatrice")}</span>` : ""}</div>
      <label class="lt-ins-curseur" style="margin-top:14px"><span>${tr("Logements")} <b data-v="n">12</b></span><input type="range" min="1" max="150" value="12" data-c="n"></label>
      <div class="lt-pro-prix"><div class="lt-chiffre lt-brillant" data-prix>—</div><span class="lt-petit">${tr("par mois HT")}</span></div>
      <ul class="lt-pro-inclus" data-inclus></ul>
      <p class="lt-petit" data-seuil></p>
    </div>`,
    hotel: () => `<div class="lt-carte lt-pro-outil lt-hotel" data-chambres>
      <div class="lt-ligne" style="justify-content:space-between"><span class="lt-sur">${tr("Planning des chambres")}</span><span class="lt-pastille"><span class="lt-point"></span>${tr("Exemple")}</span></div>
      <div class="lt-hotel-scene lt-scene-3d" data-hotel-3d>
        <div class="lt-hotel-hud">
          ${[["prep", "À préparer", "#F5C451"], ["cours", "En cours", "#04BEE5"], ["fini", "Terminée", "#0DC88D"]].map(([k, n, c]) => `<div class="lt-hotel-jauge" style="--c:${c}"><div class="lt-anneau" data-anneau="${k}" style="--p:0;width:58px;height:58px;font-size:16px;background:radial-gradient(closest-side,var(--lt-nuit-2) 76%,transparent 78% 100%),conic-gradient(${c} calc(var(--p)*1%),var(--lt-trait) 0)"><b data-n="${k}">0</b></div><span>${tr(n)}</span></div>`).join("")}
        </div>
      </div>
      <div class="lt-pro-grille" data-tuiles>${Array.from({ length: 18 }, (_, i) => `<div class="lt-pro-chambre" data-etat="prep"><b>${101 + (i % 6) + Math.floor(i / 6) * 100}</b><i></i></div>`).join("")}</div>
      <div class="lt-pro-barre"><i data-barre></i></div>
      <div class="lt-hotel-fil"><span class="lt-sur">${tr("Activité en direct")}</span><ul data-fil></ul></div>
    </div>`,
    entreprise: () => `<div class="lt-carte lt-pro-outil" data-simu-bureaux>
      <div class="lt-ligne" style="justify-content:space-between"><span class="lt-sur">${tr("Votre prix en direct")}</span>
        <div class="lt-choix"><button type="button" aria-pressed="true" data-f="regulier">${tr("Entretien régulier")}</button><button type="button" aria-pressed="false" data-f="ponctuel">${tr("Nettoyage ponctuel")}</button></div></div>
      <label class="lt-ins-curseur" style="margin-top:14px"><span>${tr("Surface")} <b data-v="s">150 m²</b></span><input type="range" min="30" max="1000" step="10" value="150" data-c="s"></label>
      <div class="lt-pro-prix"><div class="lt-chiffre lt-brillant" data-prix>—</div><span class="lt-petit" data-duree></span></div>
      <p class="lt-petit">${tr("Prix réel du tarif en vigueur, frais de service compris, sans option.")}</p>
    </div>`,
  }[type]();
  const titre = { conciergerie: "Tous vos logements, en direct", hotel: "Votre établissement, en direct", entreprise: "Vos locaux, en direct" }[type];
  page.insertAdjacentHTML("afterend", `<section class="lt lt-client lt-pro-cockpit">
    <div class="alt-conteneur">
      <div class="lt-pile" style="gap:8px;margin-bottom:22px"><span class="lt-sur">${tr("Votre futur cockpit")}</span><h2 class="lt-titre-2">${tr(titre)}</h2></div>
      <div class="lt-pro-grille-cockpit">${outil}
        <div class="lt-carte lt-aura lt-pro-3d-boite"><div class="lt-ligne" style="justify-content:space-between"><span class="lt-sur">${tr("Votre quartier, en direct")}</span><span class="lt-pastille">${tr("Exemple")}</span></div>
          <div class="lt-scene-3d lt-pro-3d" data-quartier-pro></div></div>
      </div>
    </div></section>`);
  const section = page.nextElementSibling;
  const eur = (c, d = 0) => (c / 100).toLocaleString(document.documentElement.lang || "fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: d, maximumFractionDigits: 2 });
  // Conciergerie : vraies tranches d'abonnement
  const abo = section.querySelector("[data-simu-abo]");
  if (abo) {
    const maj = async () => {
      const R = await import("./regles.js"), n = Number(abo.querySelector('[data-c="n"]').value);
      abo.querySelector('[data-v="n"]').textContent = n;
      const t = R.tranchePour(n);
      if (!t) { abo.querySelector("[data-prix]").textContent = tr("Sur devis"); abo.querySelector("[data-inclus]").innerHTML = ""; abo.querySelector("[data-seuil]").textContent = ""; return; }
      abo.querySelector("[data-prix]").textContent = eur(R.prixAbonnementProC(t, n));
      abo.querySelector("[data-inclus]").innerHTML = (t.inclus || []).map(x => `<li>${icone("valide")}${tr(x)}</li>`).join("");
      abo.querySelector("[data-seuil]").textContent = `${tr("Plus avantageux que les frais de service dès")} ${eur(R.seuilAbonnementProC(t, n))} ${tr("de ménages par mois.")}`;
    };
    abo.querySelector('[data-c="n"]').oninput = () => maj().catch(() => {}); maj().catch(() => {});
  }
  // Hôtellerie : chambres qui passent d'un état à l'autre (exemple)
  const ch = section.querySelector("[data-chambres]");
  if (ch) {
    const tuiles = [...ch.querySelectorAll(".lt-pro-chambre")], ordre = ["prep", "cours", "fini"], numeros = tuiles.map(t => t.querySelector("b").textContent);
    const depart = ["fini", "fini", "cours", "prep", "fini", "prep", "cours", "fini", "prep", "prep", "fini", "cours", "prep", "fini", "prep", "cours", "prep", "fini"];
    tuiles.forEach((t, i) => { t.dataset.etat = depart[i]; });
    let hotel = null;
    const compter = () => { const n = e => tuiles.filter(t => t.dataset.etat === e).length;
      for (const k of ordre) { ch.querySelector(`[data-n="${k}"]`).textContent = n(k); ch.querySelector(`[data-anneau="${k}"]`).style.setProperty("--p", Math.round(n(k) / tuiles.length * 100)); }
      ch.querySelector("[data-barre]").style.width = `${Math.round(n("fini") / tuiles.length * 100)}%`; };
    const fil = ch.querySelector("[data-fil]"), libelle = { prep: "À préparer", cours: "Cleaner arrivé", fini: "Photo envoyée" };
    const noter = (i, e) => { const h = new Date().toLocaleTimeString(document.documentElement.lang || "fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      fil.insertAdjacentHTML("afterbegin", `<li style="--c:${{ prep: "#F5C451", cours: "#04BEE5", fini: "#0DC88D" }[e]}"><time>${h}</time><b>${tr("Chambre")} ${numeros[i]}</b><span>${tr(libelle[e])}</span></li>`);
      while (fil.children.length > 4) fil.lastElementChild.remove(); };
    compter();
    import("./carte-3d.js").then(m => m.hotel3D(ch.querySelector("[data-hotel-3d]"), { etats: depart, numeros })).then(h => {
      hotel = h; ch.classList.toggle("lt-hotel-3d-ok", !!h); }).catch(() => {});
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const tick = () => { if (!ch.isConnected) { hotel?.detruire?.(); return; }
        const i = Math.floor(Math.random() * tuiles.length), t = tuiles[i];
        t.dataset.etat = ordre[(ordre.indexOf(t.dataset.etat) + 1) % 3]; t.classList.remove("flash"); void t.offsetWidth; t.classList.add("flash");
        hotel?.etat(i, t.dataset.etat); noter(i, t.dataset.etat); compter(); setTimeout(tick, 1600); };
      setTimeout(tick, 1600);
    }
  }
  // Entreprise : vrais tarifs des bureaux
  const bu = section.querySelector("[data-simu-bureaux]");
  if (bu) {
    let formule = "regulier";
    const maj = async () => {
      const E = await import("./estimation.js"), s = Number(bu.querySelector('[data-c="s"]').value);
      bu.querySelector('[data-v="s"]').textContent = `${s} m²`;
      const b = { rubriqueId: "office", formuleId: formule, typeLieuId: "bureaux", surface: s, chambres: 0, sdb: 1, niveaux: 1, fenetres: 8, salissure: "NORMAL",
        taches: [], tachesPerso: [], consommablesChoisis: [], engagementMois: 0, flexible: false, panier: [], codePostal: "" };
      const r = E.calculer(E.entreeEstimation(b, false, null));
      bu.querySelector("[data-prix]").textContent = r.devisObligatoire ? tr("Sur devis") : eur(r.totalAPayerC, 2);
      bu.querySelector("[data-duree]").textContent = r.devisObligatoire ? "" : `${tr("par passage")} · ${tr("Durée")} : ${Math.floor(r.dureeMin / 60)} h ${String(r.dureeMin % 60).padStart(2, "0")}${r.nombreCleaneurs > 1 ? ` · ${r.nombreCleaneurs} Cleaners` : ""}`;
    };
    bu.querySelector('[data-c="s"]').oninput = () => maj().catch(() => {});
    bu.querySelectorAll("[data-f]").forEach(x => x.onclick = () => { formule = x.dataset.f; bu.querySelectorAll("[data-f]").forEach(y => y.setAttribute("aria-pressed", String(y === x))); maj().catch(() => {}); });
    maj().catch(() => {});
  }
  // Quartier en 3D, chargé à l'arrivée à l'écran
  const q = section.querySelector("[data-quartier-pro]");
  const reperes = { conciergerie: [[-6, 5, "accent", "Appartement Opéra"], [5, -4, "accent", "Le Marais"], [4, 5.5, "corail", "Loft Bastille"]],
    hotel: [[-6, 5, "accent", tr("Votre établissement")]], entreprise: [[-6, 5, "accent", tr("Vos locaux")]] }[type];
  const io = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; io.disconnect();
    import("./carte-3d.js").then(m => m.carteQuartier(q, { etiquetteMoi: tr("Cleaner en route"), reperes, cible: [-2, 0, 2], camera: [8, 13, 17] })).catch(() => {}); }, { rootMargin: "200px" });
  io.observe(q);
}

/* ---------------------------------------------------------------- Bas de l'accueil (refonte du 17/12/2026, étape 2)
 * « Comment ça marche ? » animé (un tracé lumineux avance d'étape en étape), « La technologie qui travaille pour vous »
 * (quatre démonstrations animées de ce qui existe vraiment) et une bande de confiance unique (garanties + crédit d'impôt).
 * Plus court que l'ancien bas de page : le tableau comparatif et les anciennes bandes sont remplacés. */
export function suiteAccueilLT(avis = "") {
  const etapes = PARCOURS.particulier;
  const tech = [
    ["ia", "Inspection par intelligence artificielle", "À la fin de la mission, l'IA vérifie les photos de chaque pièce et signale ce qui manque avant le départ du Cleaner."],
    ["suivi", "Suivi en direct", "« En route », arrivée confirmée par géolocalisation : vous savez qui vient, et quand."],
    ["langues", "Messagerie traduite", "Un message reçu dans une autre langue se traduit en un geste : français, anglais, italien ou espagnol."],
    ["notif", "Prévenu à chaque étape", "Cleaner confirmé, en route, compte rendu prêt : une notification à chaque moment important."]];
  const scene = id => id === "ia" ? `<div class="tk-ia"><img src="${IMG}avant-apres/salle-de-bain-apres.svg" alt=""><i class="tk-scan"></i>
      ${["Évier", "Miroir", "Sol"].map((z, i) => `<span class="tk-ok" style="--i:${i}">${icone("valide")}${tr(z)}</span>`).join("")}</div>`
    : id === "suivi" ? `<div class="tk-suivi"><svg viewBox="0 0 200 110" aria-hidden="true"><path class="tk-rue" d="M10 95 C 50 95, 50 40, 95 45 S 150 90, 190 20"/><circle class="tk-maison" cx="190" cy="20" r="7"/><circle class="tk-cleaner" r="6"><animateMotion dur="5s" repeatCount="indefinite" path="M10 95 C 50 95, 50 40, 95 45 S 150 90, 190 20"/></circle></svg><span class="tk-etiq">${tr("En route")}</span></div>`
    : id === "langues" ? `<div class="tk-langues"><div class="tk-bulle" data-tk-bulle>Je suis arrivée, je commence par la cuisine.</div><span class="tk-drapeaux"><b>FR</b><b>EN</b><b>IT</b><b>ES</b></span></div>`
    : `<div class="tk-notifs">${["Cleaner confirmé", "En route", "Compte rendu prêt"].map((n, i) => `<div class="tk-notif" style="--i:${i}">${icone(["valide", "position", "appareil-photo"][i])}<span>${tr(n)}</span></div>`).join("")}</div>`;
  return `<div class="lt lt-client accueil-lt accueil-lt-suite">
  <section class="alt-section">
    <div class="alt-conteneur">
      <div class="lt-carte cf-bande">
        <div class="lt-pile" style="gap:8px"><span class="lt-sur">${tr("En toute confiance")}</span><h2 class="lt-titre-2">${tr("Vos garanties Cleaneroo")}</h2></div>
        <div class="cf-grille">${GARANTIES.map(([ic, t, d, lien, libLien]) => `<div class="cf-item">${icone(ic)}<div><b>${tr(t)}</b><span>${tr(d.split(". ")[0].replace(/\.$/, ""))}.</span>${lien ? ` <a href="${lien}">${tr(libLien)}</a>` : ""}</div></div>`).join("")}</div>
        <div class="cf-credit">${icone("credit-impot")}<p><b>${tr("Crédit d'impôt selon éligibilité")}</b> · ${tr("Possible si le Cleaneur est déclaré « services à la personne » : le ménage, les vitres et les textiles à votre domicile peuvent alors ouvrir droit à un crédit d'impôt, selon votre situation et dans la limite des plafonds légaux. L'attestation fiscale des prestations éligibles vous est envoyée chaque mois.")}</p></div>
      </div>
    </div>
  </section>
  </div>
  ${avis}
  <div class="lt lt-client accueil-lt accueil-lt-suite">
  ${recitAccueil()}
  <section class="alt-section">
    <div class="alt-conteneur lt-pile" style="gap:22px">
      <div class="lt-pile" style="gap:8px"><span class="lt-sur">${tr("100 % digitalisé")}</span><h2 class="lt-titre-2">${tr("La technologie qui travaille pour vous")}</h2></div>
      <div class="tk-grille">${tech.map(([id, t, d]) => `<article class="lt-carte tk-carte"><div class="tk-scene">${scene(id)}</div><h3>${tr(t)}</h3><p>${tr(d)}</p></article>`).join("")}</div>
      ${coffreAccueil(true)}
    </div>
  </section>
</div>`;
}

/** Anime le bas de l'accueil : étapes qui avancent seules quand la section est à l'écran (pause au survol), bulle multilingue. */
/** Prestations en rotation à 360° (17/12/2026) : tournent seules, s'arrêtent sous la souris ou au toucher, se font tourner au doigt. */
function brancherEspaces(vue) {
  vue.querySelectorAll("[data-esp]").forEach(c => {
    c.addEventListener("pointerdown", e => { c.dataset.toucher = e.pointerType === "mouse" ? "" : "1"; });
    c.addEventListener("click", e => { if (c.dataset.toucher === "1" && !c.classList.contains("retournee")) {
      e.preventDefault(); vue.querySelectorAll("[data-esp].retournee").forEach(x => x.classList.remove("retournee")); c.classList.add("retournee"); } });
  });
}

function brancherPrestations360(vue) {
  const z = vue.querySelector("[data-pr360]"); if (!z) return;
  const cartes = [...z.querySelectorAll(".pr360-carte")], n = cartes.length, reduit = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let a = 0, pause = false, glisse = null, t0 = performance.now(), fini = false, visible = true, cible = null;
  const pas = 2 * Math.PI / n, cran = v => Math.round(v / pas) * pas;
  const placer = () => { const R = Math.min(460, z.clientWidth * .38);
    cartes.forEach((c, i) => { const th = a + i * 2 * Math.PI / n, x = Math.sin(th) * R, p = (Math.cos(th) + 1) / 2;
      c.style.transform = `translate(-50%, -50%) translateX(${x.toFixed(1)}px) scale(${(.62 + .38 * p).toFixed(3)}) rotateY(${(-Math.sin(th) * 38).toFixed(1)}deg)`;
      c.style.opacity = (.35 + .65 * p).toFixed(3); c.style.zIndex = String(Math.round(p * 100)); c.style.filter = `blur(${((1 - p) * 1.6).toFixed(2)}px)`;
      c.tabIndex = p > .9 ? 0 : -1; c.classList.toggle("devant", p > .9); }); };
  const boucle = t => { if (fini) return; requestAnimationFrame(boucle); const dt = Math.min(50, t - t0); t0 = t;
    if (!visible) return;
    if (cible != null && !glisse) { a += (cible - a) * Math.min(1, dt * .012); if (Math.abs(cible - a) < .002) { a = cible; cible = null; } }
    else if (!pause && !glisse && !reduit) a -= dt * .00018;
    placer(); };
  z.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") pause = true; });
  z.addEventListener("pointerleave", () => { pause = false; });
  // 18/12/2026 (Vincent) : faire défiler à la souris. Glisser (les images et liens ne partent plus en « glisser-déposer » du navigateur),
  // molette horizontale ou pavé tactile, flèches ‹ › ; au lâcher, la carte la plus proche se place devant.
  z.addEventListener("dragstart", e => e.preventDefault());
  cartes.forEach(c => { c.draggable = false; c.querySelector("img")?.setAttribute("draggable", "false"); });
  z.addEventListener("pointerdown", e => { if (e.target.closest("[data-pr360-fleche]")) return; if (e.pointerType === "mouse") e.preventDefault();
    glisse = { x: e.clientX, a, bouge: false }; cible = null; z.classList.add("glisse"); });
  addEventListener("pointermove", e => { if (!glisse) return; const dx = e.clientX - glisse.x; if (Math.abs(dx) > 6) glisse.bouge = true; a = glisse.a + dx * .006; });
  addEventListener("pointerup", () => { if (!glisse) return; if (glisse.bouge) { z.dataset.glisse = "1"; cible = cran(a); } glisse = null; z.classList.remove("glisse"); setTimeout(() => delete z.dataset.glisse, 0); });
  let finMolette = 0;
  z.addEventListener("wheel", e => { if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; e.preventDefault(); cible = null; a -= e.deltaX * .004;
    clearTimeout(finMolette); finMolette = setTimeout(() => { cible = cran(a); }, 160); }, { passive: false });
  z.querySelectorAll("[data-pr360-fleche]").forEach(b => b.onclick = () => { cible = cran((cible ?? a) - +b.dataset.pr360Fleche * pas); pause = true; });
  cartes.forEach(c => c.addEventListener("click", e => { if (z.dataset.glisse) e.preventDefault(); }));
  cartes.forEach((c, i) => c.addEventListener("focus", () => { a = -i * 2 * Math.PI / n; pause = true; }));
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(z);
  addEventListener("hashchange", () => { fini = true; io.disconnect(); }, { once: true });
  placer(); requestAnimationFrame(boucle);
}

export function brancherSuiteAccueilLT(vue) {
  brancherPrestations360(vue); brancherEspaces(vue);
  brancherRecitCoffre(vue); brancherFriseLancement(vue); setTimeout(() => brancherAvantApresIA(vue), 0);
  const cm = vue.querySelector("[data-cm]");
  if (!cm) { brancherBulle(vue); return; }
  const etapes = PARCOURS.particulier, carte = cm.querySelector("[data-cm-carte]"), rempli = cm.querySelector("[data-cm-rempli]"), comete = cm.querySelector("[data-cm-comete]");
  const stations = [...cm.querySelectorAll("[data-cm-etape]")];
  const reduit = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let i = 0, minuteur = null, survol = false, visible = false;
  const montrer = k => {
    i = k; const [, t, d] = etapes[k], pct = k / (etapes.length - 1) * 100;
    rempli.style.setProperty("--cm", `${pct}%`); comete.style.setProperty("--cm", `${pct}%`);
    stations.forEach((s, j) => { s.setAttribute("aria-selected", String(j === k)); s.classList.toggle("passee", j < k); });
    carte.classList.remove("entre"); void carte.offsetWidth;
    carte.innerHTML = `<span class="cm-num">${k + 1}</span><div><h3>${tr(t)}</h3><p>${tr(d)}</p></div>`; carte.classList.add("entre");
  };
  const suivant = () => { clearTimeout(minuteur); if (!reduit && visible && !survol) minuteur = setTimeout(() => { montrer((i + 1) % etapes.length); suivant(); }, 4800); };
  stations.forEach((s, k) => { s.onclick = () => { montrer(k); suivant(); }; s.onkeydown = e => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); const n = (k + (e.key === "ArrowRight" ? 1 : etapes.length - 1)) % etapes.length; stations[n].focus(); montrer(n); } }; });
  cm.onpointerenter = () => { survol = true; clearTimeout(minuteur); }; cm.onpointerleave = () => { survol = false; suivant(); };
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) suivant(); else clearTimeout(minuteur); }, { threshold: .3 });
  io.observe(cm); montrer(0);
  addEventListener("hashchange", () => { io.disconnect(); clearTimeout(minuteur); }, { once: true });
  brancherBulle(vue);
}
function brancherBulle(vue) {
  const reduit = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Bulle de la messagerie : le même message dans les 4 langues
  const bulle = vue.querySelector("[data-tk-bulle]"), textes = ["Je suis arrivée, je commence par la cuisine.", "I've arrived, I'm starting with the kitchen.", "Sono arrivata, comincio dalla cucina.", "He llegado, empiezo por la cocina."];
  let b = 0; const tb = bulle && !reduit ? setInterval(() => { if (!bulle.isConnected) return clearInterval(tb); b = (b + 1) % 4; bulle.classList.remove("change"); void bulle.offsetWidth; bulle.textContent = textes[b]; bulle.classList.add("change");
    bulle.parentElement.querySelectorAll(".tk-drapeaux b").forEach((x, j) => x.classList.toggle("actif", j === b)); }, 2600) : null;
  bulle?.parentElement.querySelector(".tk-drapeaux b")?.classList.add("actif");
  addEventListener("hashchange", () => { if (tb) clearInterval(tb); }, { once: true });
}
