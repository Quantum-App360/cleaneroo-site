// Offre Yachts des îles (Saint-Barthélemy, Saint-Martin), version 2 du 19/12/2026. Michael a demandé « trop simple, illustration
// yacht de luxe en fond, effet visuel sur les prestations, même les textes doivent être dynamiques », puis a validé la photo 2
// (vue aérienne de Gustavia, générée avec Canva).
// Ce que fait la section :
// - la photo plein cadre est animée en WebGL : la mer ondule, les reflets scintillent et un éclat de soleil passe. Le yacht et
//   les collines ne bougent pas. Sans WebGL, la photo reste fixe ;
// - des points sont posés sur le yacht. Chaque prestation allume ses points et affiche leurs étiquettes ;
// - le titre apparaît mot par mot et la fin de la phrase d'accroche change toute seule ;
// - les prix comptent de 0 jusqu'au vrai montant.
// Tout s'arrête si « réduire les animations » est activé.
import { tr } from "./langue.js";
import { esc } from "./commun.js";
import { euros } from "./regles.js";
import { ficheTerritoire } from "./territoires.js";

const PHOTO = "assets/img/outre-mer/yacht-gustavia.webp";
const RATIO_PHOTO = 2574 / 1448;
// Emplacement du yacht sur la photo (fractions de l'image, origine en haut à gauche) : la mer ne bouge pas à cet endroit.
const BOITE_YACHT = [0.485, 0.26, 0.91, 0.80];
const LIGNE_COLLINES = 0.25;             // au-dessus : collines et maisons, immobiles
const CENTRE_TEL = 0.70;                 // sur téléphone, le cadrage est centré sur le yacht
const LONGUEURS = [12, 18, 24];

// Points sur le yacht : [id, étiquette, x, y] en fractions de la photo
const POINTS = [
  ["fly", "Flybridge", .66, .385],
  ["avant", "Pont avant", .525, .44],
  ["carre", "Carré et cuisine", .66, .535],
  ["cabines", "Cabines et linge", .606, .61],
  ["arriere", "Cockpit et plateforme", .835, .735]];
const TOUS = POINTS.map(p => p[0]);
const CARTES = [
  ["prep", "Préparation entre deux charters", "Rotation complète avant l'arrivée des passagers : cabines, carré, cuisine et sanitaires.", TOUS],
  ["interieur", "Intérieur, cabines et linge", "Lits faits et linge mis en place (linge fourni), réfrigérateur, coffres et toilettes marines.", ["carre", "cabines"]],
  ["pont", "Pont, inox et vitres", "Pont en teck nettoyé sans ponçage, inox et chromes, vitres et hublots, cockpit et flybridge.", ["fly", "avant", "arriere"]],
  ["saison", "Fin de saison", "Nettoyage en profondeur avant l'hivernage ou la remise à l'eau.", TOUS],
  ["equipage", "Équipage de ménage sur plusieurs jours", "Plusieurs Cleaners pour une flotte ou un grand yacht : sur devis, par le Support.", TOUS]];

export function yachtsHtml(t, ports) {
  const mots = ["les cabines", "le carré", "la cuisine", "le pont en teck", "le flybridge", "les sanitaires"];
  const titre = tr("Votre yacht, prêt avant l'embarquement.");
  const limites = ["Pas de travaux sous l'eau (coque à flot, hélices) : ils sont réservés aux plongeurs certifiés.",
    "Pas d'antifouling ni de carénage : travaux réglementés, à faire sur une aire de carénage agréée.",
    "Produits sans biocide, adaptés au milieu marin, et aucun rejet dans le port.",
    "Chaque Cleaner fournit une RC Pro ; pour les bateaux, elle doit couvrir les interventions à bord."];
  return `<section class="ss-sec om-yachts yc" data-yachts>
    <div class="yc-scene">
      <div class="yc-photo" style="background-image:url(${PHOTO})"><canvas class="yc-eau" aria-hidden="true"></canvas></div>
      <div class="yc-voile"></div>
      <div class="yc-points" aria-hidden="true">${POINTS.map(([id, nom]) => `<span class="yc-point" data-p="${id}"><i></i><em>${esc(tr(nom))}</em></span>`).join("")}</div>
      <div class="yc-txt">
        <span class="ss-sur">${tr("L'OFFRE YACHTS")}</span>
        <h2 class="yc-titre">${titre.split(" ").map((m, i) => `<span class="yc-mot" style="--i:${i}">${esc(m)}</span>`).join(" ")}</h2>
        <p class="yc-rotatif"><span>${tr("Pendant l'escale, vos Cleaners préparent")}</span> <span class="yc-roue" data-roue>${mots.map((m, i) => `<b class="${i ? "" : "actif"}">${esc(tr(m))}</b>`).join("")}</span></p>
        <p class="yc-lead">${tr(ports[t.id] || ports["saint-barthelemy"])}</p>
        <div class="om-actions"><a class="ss-btn" href="#/reserver/boat">${tr("Estimer mon bateau")}</a><button type="button" class="om-btn2 yc-btn2" data-yc-devis="${esc(t.id)}">${tr("Demander un devis équipage")}</button></div>
      </div>
    </div>

    <div class="yc-cartes">${CARTES.map(([id, h, p, z], i) => `<button type="button" class="yc-carte${i ? "" : " actif"}" data-yc="${id}" data-points="${z.join(" ")}" style="--i:${i}">
      <span class="yc-num" aria-hidden="true"></span><h3>${tr(h)}</h3><p>${tr(p)}</p></button>`).join("")}</div>
    <p class="yc-aide">${tr("Touchez une prestation pour la voir à bord")}</p>

    ${!ficheTerritoire(t.cp.length === 5 ? t.cp : `${t.cp}00`).prix   /* 26/12/2026 : pas de prix calculé en outre-mer avant l'ouverture */
      ? `<div class="yc-tarifs"><h3>${tr("Préparation entre deux charters : prix selon la longueur")}</h3><p class="yc-prix-attente">${tr("Prix communiqués à l'ouverture dans votre territoire")}</p></div>`
      : `<div class="yc-tarifs" data-yacht-prix="${esc(t.cp)}"><h3>${tr("Préparation entre deux charters : prix selon la longueur")}</h3>
      <div class="yc-jauges">${LONGUEURS.map((L, i) => `<div class="yc-jauge" style="--i:${i};--l:${(L / 24).toFixed(3)}">
        <span class="yc-prix" data-yacht-l="${L}">…</span><div class="yc-barre"><i></i></div><b>${L} m · ${Math.round(L * 3.281)} ${tr("pieds")}</b></div>`).join("")}</div>
      <p class="petit">${tr("Prix réels calculés par Cleaneroo pour un bateau à moteur à quai, frais de service compris. Options (linge, flybridge, annexe, teck) en plus.")}</p></div>`}

    <div class="ss-carte om-ylimites"><h3>${tr("Ce que la loi interdit, et que Cleaneroo n'accepte pas")}</h3><ul>${limites.map(x => `<li>${tr(x)}</li>`).join("")}</ul></div>
  </section>`;
}

/* ------------------------------------------------------------------ cadrage commun (photo, WebGL et points) */
/** Partie de la photo visible dans un cadre de rapport rc : [x0, y0, largeur, hauteur], en fractions de la photo. */
function cadrage(rc) {
  if (rc < RATIO_PHOTO) { const w = rc / RATIO_PHOTO, cx = Math.min(1 - w / 2, Math.max(w / 2, innerWidth < 700 ? CENTRE_TEL : .5)); return [cx - w / 2, 0, w, 1]; }
  const h = RATIO_PHOTO / rc; return [0, .5 - h / 2, 1, h];
}
function placerPoints(scene) {
  const ph = scene.querySelector(".yc-photo"), r = ph.getBoundingClientRect(); if (!r.width) return;
  const [x0, y0, w, h] = cadrage(r.width / r.height);
  scene.querySelectorAll("[data-p]").forEach(el => { const p = POINTS.find(q => q[0] === el.dataset.p);
    el.style.left = `${((p[2] - x0) / w) * 100}%`; el.style.top = `${((p[3] - y0) / h) * 100}%`; });
  if (!ph.classList.contains("gl")) ph.style.backgroundPosition = `${w < 1 ? (x0 / (1 - w)) * 100 : 50}% ${h < 1 ? (y0 / (1 - h)) * 100 : 50}%`;
}

/* ------------------------------------------------------------------ la mer qui bouge (WebGL) */
const VS = `attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;v.y=1.-v.y;gl_Position=vec4(p,0.,1.);}`;
// 20/12/2026 (capture de Vincent : photo striée, étirée en lignes) : sur les Mac et iPhone récents, « mediump » calcule en
// demi-précision ; les coordonnées d'une photo de 2 574 px et un temps qui grandit sans fin s'y dégradent en bandes.
// Haute précision quand l'appareil la propose, et temps remis à zéro régulièrement.
const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v;uniform sampler2D img;uniform float t,zoom,dy,hz;uniform vec4 bx,cad;
float boite(vec2 u,vec4 b,float f){vec2 a=smoothstep(b.xy-f,b.xy+f,u)*(1.-smoothstep(b.zw-f,b.zw+f,u));return a.x*a.y;}
void main(){
  vec2 u=cad.xy+v*cad.zw; u=(u-(cad.xy+cad.zw*.5))/zoom+(cad.xy+cad.zw*.5); u.y+=dy;
  float eau=smoothstep(hz,hz+.08,u.y)*(1.-boite(u,bx,.025));
  float a=t*.9;
  vec2 d=vec2(sin(u.y*46.+a+sin(u.x*13.+a*.6)*2.2)+sin(u.y*91.-a*1.3)*.4, cos(u.x*38.-a*.8+cos(u.y*17.+a*.5)*2.)+cos(u.x*77.+a*1.1)*.35);
  vec2 uu=clamp(u+d*.0021*eau,0.,1.);
  vec3 c=texture2D(img,uu).rgb;
  float n=sin(uu.x*420.+t*2.7)*sin(uu.y*360.-t*2.1)*sin((uu.x+uu.y)*250.+t*1.7);
  float lum=dot(c,vec3(.33));
  c+=vec3(1.,.97,.9)*smoothstep(.93,1.,n)*eau*(.25+lum*.6);
  float bande=exp(-pow((u.x*.8+u.y*.5-fract(t*.035)*2.2+.4)*7.,2.));
  c+=vec3(1.,.93,.78)*bande*.10*eau;
  gl_FragColor=vec4(c,1.);
}`;

function animerEau(scene, calme) {
  const cv = scene.querySelector(".yc-eau"), photo = scene.querySelector(".yc-photo");
  const gl = cv.getContext("webgl", { antialias: false });
  if (!gl) return;
  const img = new Image(); img.decoding = "async"; img.src = PHOTO;
  img.onload = () => {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
    gl.useProgram(pr);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const lp = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 0, 0);
    const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const U = n => gl.getUniformLocation(pr, n);
    gl.uniform4f(U("bx"), ...BOITE_YACHT); gl.uniform1f(U("hz"), LIGNE_COLLINES);
    const leger = innerWidth < 760;
    const taille = () => { const r = cv.getBoundingClientRect(), k = Math.min(leger ? 1.25 : 1.75, devicePixelRatio || 1);
      cv.width = Math.max(2, r.width * k | 0); cv.height = Math.max(2, r.height * k | 0); gl.viewport(0, 0, cv.width, cv.height);
      gl.uniform4f(U("cad"), ...cadrage(r.width / r.height)); };
    taille(); addEventListener("resize", taille);
    let visible = true, t0 = performance.now(), dernier = 0;
    new IntersectionObserver(es => { visible = es[0].isIntersecting; }).observe(scene);
    const image = now => {
      if (!document.body.contains(cv) || arret) return;
      requestAnimationFrame(image);
      if (!visible || document.hidden || (leger && now - dernier < 33)) return; dernier = now;
      const r = scene.getBoundingClientRect(), defil = Math.max(-1, Math.min(1, (r.top + r.height / 2 - innerHeight / 2) / innerHeight));
      const e = Math.min(1, (now - t0) / 5000), zoom = calme ? 1 : 1.06 - .06 * (1 - Math.pow(1 - e, 3));   // léger recul à l'arrivée
      // temps sur un cycle de 10 min : les sinus restent précis
      gl.uniform1f(U("t"), calme ? 0 : ((now - t0) / 1000) % 600); gl.uniform1f(U("zoom"), zoom); gl.uniform1f(U("dy"), calme ? 0 : defil * .02);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (!photo.classList.contains("gl")) photo.classList.add("gl");
    };
    requestAnimationFrame(image);
    // Garde-fou (20/12/2026, deux rendus cassés vus sur le Mac de Vincent : photo en bandes, puis en quatre aplats) :
    // on compare régulièrement quelques points de l'image animée à la vraie photo, là où rien ne bouge (collines, yacht).
    // Si ça ne correspond pas, ou si la carte graphique perd le dessin, l'animation s'arrête et la photo fixe reste.
    const ref = document.createElement("canvas"); ref.width = 200; ref.height = Math.round(200 / RATIO_PHOTO);
    const c2 = ref.getContext("2d", { willReadFrequently: true }); c2.drawImage(img, 0, 0, ref.width, ref.height);
    const TEMOINS = [[.10, .04], [.45, .03], [.15, .08]];   // fractions de la photo : ciel uni, hors de l'eau (le reste bouge ou est trop détaillé)
    const abandon = () => { arret = true; photo.classList.remove("gl"); cv.style.display = "none"; placerPoints(scene); };
    let arret = false, rates = 0;
    cv.addEventListener("webglcontextlost", e => { e.preventDefault(); abandon(); });
    const verifier = () => { if (arret || !document.body.contains(cv)) return;
      requestAnimationFrame(() => {   // juste après le dessin de cette image, avant qu'elle soit effacée
        if (!visible || document.hidden) return;
        const [x0, y0, w, h] = cadrage(cv.clientWidth / cv.clientHeight), px = new Uint8Array(4); let ecart = 0;
        for (const [fx, fy] of TEMOINS) {
          const vx = (fx - x0) / w, vy = (fy - y0) / h; if (vx < .02 || vx > .98 || vy < .02 || vy > .98) continue;
          gl.readPixels(vx * cv.width | 0, (1 - vy) * cv.height | 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          const q = c2.getImageData(fx * ref.width | 0, fy * ref.height | 0, 1, 1).data;
          ecart = Math.max(ecart, Math.abs(px[0] - q[0]) + Math.abs(px[1] - q[1]) + Math.abs(px[2] - q[2]));
        }
        // La photo n'a aucun noir pur : plusieurs points noirs sur une grille = dessin perdu
        let noirs = 0;
        for (let i = 1; i < 4; i++) for (let j = 1; j < 4; j++) { gl.readPixels(cv.width * i / 4 | 0, cv.height * j / 4 | 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (px[0] + px[1] + px[2] < 6) noirs++; }
        rates = ecart > 120 || noirs >= 3 ? rates + 1 : 0; window.__yc = [ecart, noirs];
        if (rates >= 2) abandon();
      }); };
    setTimeout(verifier, 5600); setTimeout(verifier, 6400);   // après le léger recul d'arrivée (5 s) const garde = setInterval(() => { if (arret || !document.body.contains(cv)) return clearInterval(garde); verifier(); }, 8000);
  };
}

/* ------------------------------------------------------------------ devis équipage */
// 21/12/2026 (Vincent : le bouton menait à l'assistant général) : petit formulaire dédié, sur place. La demande part au Support
// par le circuit existant (table demandes_support + e-mail « support »), avec tout ce qu'il faut pour chiffrer : pas d'aller-retour.
const ILES = { "saint-barthelemy": "Saint-Barthélemy", "saint-martin": "Saint-Martin" };
const numeroDevis = () => { const d = new Date(); return `SUP-${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`; };
async function ouvrirDevis(ile) {
  const [{ supabase, session, monProfil }] = await Promise.all([import("./donnees.js")]);
  const s = await session().catch(() => null), profil = s ? await monProfil().catch(() => null) : null;
  const d = document.createElement("dialog"); d.className = "fenetre-rappel yc-devis";
  const choix = (nom, options) => `<select name="${nom}">${options.map(o => `<option value="${esc(o)}">${esc(tr(o))}</option>`).join("")}</select>`;
  d.innerHTML = `<form method="dialog" novalidate>
    <button class="fermer" type="button" data-fermer aria-label="${tr("Fermer")}">×</button>
    <h2>${tr("Devis équipage")}</h2>
    <p class="muet">${tr("Quelques informations sur votre bateau : le Support vous répond sous 48 h avec un devis.")}</p>
    <div class="yc-devis-grille">
      <label class="champ">${tr("Île")}<select name="ile">${Object.entries(ILES).map(([k, n]) => `<option value="${esc(n)}"${k === ile ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
      <label class="champ">${tr("Port ou mouillage")}<input name="port" maxlength="80" placeholder="${tr(ile === "saint-martin" ? "ex. : Marina Fort Louis, Anse Marcel" : "ex. : port de Gustavia")}"></label>
      <label class="champ">${tr("Type de bateau")}${choix("type", ["Yacht à moteur", "Voilier", "Catamaran", "Flotte de plusieurs bateaux"])}</label>
      <label class="champ">${tr("Longueur (m)")}<input name="longueur" type="number" min="5" max="150" inputmode="numeric" required></label>
      <label class="champ">${tr("Cabines")}<input name="cabines" type="number" min="0" max="30" inputmode="numeric"></label>
      <label class="champ">${tr("Cleaners souhaités")}<input name="cleaners" type="number" min="2" max="20" inputmode="numeric" placeholder="${tr("si vous savez")}"></label>
      <label class="champ">${tr("Rythme")}${choix("rythme", ["Une seule fois", "À chaque rotation", "Toute la saison"])}</label>
      <label class="champ">${tr("Dates ou période")}<input name="dates" maxlength="80" placeholder="${tr("ex. : du 2 au 6 janvier")}"></label>
    </div>
    <label class="champ">${tr("Précisions (facultatif)")}<textarea name="message" rows="3" maxlength="1500"></textarea></label>
    <div class="yc-devis-grille">
      ${profil ? "" : `<label class="champ">${tr("Votre e-mail")}<input name="email" type="email" required maxlength="200" autocomplete="email"></label>`}
      <label class="champ">${tr("Téléphone (facultatif)")}<input name="tel" type="tel" maxlength="30" autocomplete="tel" value="${esc(profil?.telephone || "")}"></label>
    </div>
    <p class="erreur" data-erreur></p>
    <button class="bouton plein" type="submit">${tr("Envoyer la demande de devis")}</button>
  </form>`;
  document.body.appendChild(d); d.showModal();
  const fermer = () => { d.close(); d.remove(); };
  d.querySelector("[data-fermer]").onclick = fermer; d.addEventListener("cancel", e => { e.preventDefault(); fermer(); });
  const f = d.querySelector("form");
  f.onsubmit = async ev => {
    ev.preventDefault();
    const err = f.querySelector("[data-erreur]"), email = profil?.email || f.email?.value.trim() || "", L = +f.longueur.value;
    if (!(L >= 5 && L <= 150)) { err.textContent = tr("Indiquez la longueur du bateau, en mètres."); f.longueur.focus(); return; }
    if (!/^\S+@\S+\.\S+$/.test(email)) { err.textContent = tr("Indiquez une adresse e-mail valable."); return; }
    const v = k => (f[k]?.value || "").trim();
    const resume = [`Devis équipage yacht · ${v("ile")}${v("port") ? " · " + v("port") : ""}`, `Bateau : ${v("type")}, ${L} m${v("cabines") ? `, ${v("cabines")} cabines` : ""}`,
      `Cleaners souhaités : ${v("cleaners") || "à proposer"} · Rythme : ${v("rythme")}${v("dates") ? " · Dates : " + v("dates") : ""}`,
      v("tel") ? `Téléphone : ${v("tel")}` : "", v("message") ? `Précisions : ${v("message")}` : ""].filter(Boolean).join("\n");
    const n = numeroDevis(), btn = f.querySelector("[type=submit]"); btn.disabled = true; err.textContent = "";
    const ligne = { numero: n, email, prenom: profil?.prenom || null, espace: profil ? (document.body.classList.contains("mode-cleaneur") ? "cleaneur" : "client") : "visiteur",
      categorie: "Devis équipage yacht", reference: null, resume, conversation: [] };
    if (profil && s?.user?.id) ligne.auteur = s.user.id;
    const { error } = await supabase.from("demandes_support").insert(ligne);
    if (error) { btn.disabled = false; err.textContent = tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."); return; }
    supabase.functions.invoke("support", { body: { numero: n } }).catch(() => null);   // e-mail au support et accusé de réception
    f.innerHTML = `<button class="fermer" type="button" data-fermer aria-label="${tr("Fermer")}">×</button>
      <h2>${tr("Demande envoyée")}</h2><p>${tr("Numéro")} : <b>${n}</b></p>
      <p class="muet">${tr("Le Support vous répond sous 48 h avec un devis, par e-mail et dans vos notifications.")}</p>
      <button class="bouton plein" type="button" data-fermer>${tr("Fermer")}</button>`;
    f.querySelectorAll("[data-fermer]").forEach(b => b.onclick = fermer);
  };
}

/* ------------------------------------------------------------------ comportements */
export function brancherYachts(vue) {
  const s = vue.querySelector("[data-yachts]"); if (!s) return;
  const calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scene = s.querySelector(".yc-scene");
  s.querySelector("[data-yc-devis]")?.addEventListener("click", e => ouvrirDevis(e.currentTarget.dataset.ycDevis));
  // Téléphone : les prestations passent juste sous la photo, pour voir les points s'allumer en les touchant
  if (innerWidth < 700) scene.insertBefore(s.querySelector(".yc-cartes"), scene.querySelector(".yc-txt"));
  placerPoints(scene); addEventListener("resize", () => placerPoints(scene));
  animerEau(scene, calme);
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("vu"); io.unobserve(e.target); if (e.target.matches(".yc-tarifs")) compter(e.target); } }), { threshold: .2 });
  s.querySelectorAll(".yc-scene, .yc-cartes, .yc-tarifs").forEach(x => io.observe(x));
  // Mot qui change dans la phrase d'accroche
  const roue = s.querySelector("[data-roue]"), mots = [...roue.children]; let k = 0;
  if (!calme) { const id = setInterval(() => { if (!document.body.contains(roue)) return clearInterval(id);
    const p = mots[k]; p.classList.remove("actif"); p.classList.add("sort"); setTimeout(() => p.classList.remove("sort"), 650);
    k = (k + 1) % mots.length; mots[k].classList.add("actif"); }, 2300); }
  // Prestations : allument leurs points sur le yacht
  const cartes = [...s.querySelectorAll(".yc-carte")];
  const choisir = c => {
    cartes.forEach(x => x.classList.toggle("actif", x === c));
    const z = c.dataset.points.split(" ");
    s.querySelectorAll("[data-p]").forEach(p => { const on = z.includes(p.dataset.p); p.classList.toggle("on", on); p.style.setProperty("--d", on ? `${z.indexOf(p.dataset.p) * 120}ms` : "0ms"); });
    scene.dataset.prestation = c.dataset.yc;
  };
  let auto = null; const stop = () => { clearInterval(auto); auto = null; };
  cartes.forEach(c => ["mouseenter", "focus", "click"].forEach(ev => c.addEventListener(ev, () => { stop(); choisir(c); })));
  choisir(cartes[0]);
  if (!calme) { let i = 0; auto = setInterval(() => { if (!document.body.contains(s)) return stop(); i = (i + 1) % cartes.length; choisir(cartes[i]);
    const rang = cartes[i].parentElement; if (rang.scrollWidth > rang.clientWidth) rang.scrollTo({ left: cartes[i].offsetLeft - 16, behavior: "smooth" }); }, 4500); }
}

/** Les prix montent de 0 jusqu'au vrai montant, une fois remplis par remplirPrixYachts (outre-mer.js). */
function compter(boite) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  boite.querySelectorAll("[data-yacht-l]").forEach((el, i) => {
    const essai = (n = 0) => { const v = +el.dataset.c; if (!v) return n < 40 && setTimeout(() => essai(n + 1), 150);
      const t0 = performance.now() + 300 + i * 260, d = 1300;
      const pas = t => { const p = Math.min(1, Math.max(0, (t - t0) / d)), e = 1 - Math.pow(1 - p, 3); el.textContent = euros(Math.round(v * e)); if (p < 1) requestAnimationFrame(pas); };
      requestAnimationFrame(pas); };
    essai();
  });
}

export const STYLES_YACHTS = `
.yc .yc-scene{position:relative;border-radius:30px;overflow:hidden;min-height:640px;isolation:isolate;box-shadow:0 40px 90px -40px rgba(0,0,0,.8);border:1px solid rgba(255,255,255,.12)}
.yc .yc-photo,.yc .yc-points{position:absolute;inset:0}
.yc .yc-photo{background-size:cover;z-index:-2;transform:scale(1.06);transition:transform 5s cubic-bezier(.2,.7,.2,1)}
.yc .yc-scene.vu .yc-photo{transform:scale(1)}.yc .yc-photo.gl{transform:none;transition:none;background-image:none!important}
.yc .yc-eau{position:absolute;inset:0;width:100%;height:100%;display:block}
.yc .yc-voile{position:absolute;inset:0;z-index:-1;background:linear-gradient(100deg,rgba(2,16,26,.88) 0,rgba(2,16,26,.62) 30%,rgba(2,16,26,.05) 55%),linear-gradient(0deg,rgba(2,16,26,.55),transparent 35%)}
.yc .yc-txt{position:relative;padding:48px 44px 110px;max-width:600px}
.yc .yc-titre{font-size:clamp(34px,4.8vw,60px);line-height:1.02;letter-spacing:-.025em;margin:10px 0 16px;color:#fff}
.yc .yc-mot{display:inline-block;opacity:0;transform:translateY(.55em) rotate(2deg);filter:blur(8px);transition:opacity .8s,transform .8s cubic-bezier(.2,.8,.2,1),filter .8s;transition-delay:calc(var(--i)*95ms + .2s)}
.yc .yc-scene.vu .yc-mot{opacity:1;transform:none;filter:none}
.yc .yc-scene.vu .yc-mot:last-child{background:linear-gradient(90deg,#FFE3A3,#F5C451 40%,#7CF3E6);-webkit-background-clip:text;background-clip:text;color:transparent}
.yc .yc-rotatif{font-size:clamp(18px,2vw,22px);color:#EAF6F4;margin:0 0 12px;line-height:1.35}
.yc .yc-roue{display:inline-grid;vertical-align:bottom;height:1.35em;overflow:hidden}
.yc .yc-roue b{grid-area:1/1;color:#FFD983;font-weight:800;white-space:nowrap;transform:translateY(105%);opacity:0;transition:transform .6s cubic-bezier(.2,.8,.2,1),opacity .6s}
.yc .yc-roue b.actif{transform:none;opacity:1}.yc .yc-roue b.sort{transform:translateY(-105%);opacity:0}
.yc .yc-lead{color:#D2E6E4;max-width:470px;line-height:1.6;margin:0 0 20px}
.yc .yc-btn2{background:rgba(255,255,255,.08);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}
.yc .yc-points{pointer-events:none}
.yc .yc-point{position:absolute;transform:translate(-50%,-50%)}
.yc .yc-point i{position:relative;display:block;width:14px;height:14px;border-radius:50%;background:#fff;box-shadow:0 0 0 3px rgba(255,255,255,.35);opacity:.45;transform:scale(.6);transition:all .45s cubic-bezier(.2,.8,.2,1);transition-delay:var(--d)}
.yc .yc-point i:after{content:"";position:absolute;inset:-10px;border-radius:50%;border:2px solid #7CF3E6;opacity:0}
.yc .yc-point.on i{opacity:1;transform:scale(1);background:#7CF3E6;box-shadow:0 0 0 4px rgba(124,243,230,.35),0 0 24px 6px rgba(124,243,230,.55)}
.yc .yc-point.on i:after{animation:ycOnde 1.9s ease-out infinite;animation-delay:var(--d)}
.yc .yc-point em{position:absolute;left:22px;top:50%;transform:translate(-6px,-50%);white-space:nowrap;font-style:normal;font-weight:700;font-size:13px;color:#fff;padding:6px 11px;border-radius:999px;background:rgba(4,28,40,.6);border:1px solid rgba(124,243,230,.45);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);opacity:0;transition:all .45s;transition-delay:var(--d)}
.yc .yc-point.on em{opacity:1;transform:translate(0,-50%)}
.yc .yc-point[data-p="arriere"] em{left:auto;right:22px;transform:translate(6px,-50%)}.yc .yc-point[data-p="arriere"].on em{transform:translate(0,-50%)}
.yc .yc-scene[data-prestation="saison"] .yc-point.on i{background:#FFD983;box-shadow:0 0 0 4px rgba(255,217,131,.35),0 0 24px 6px rgba(255,217,131,.55)}
@keyframes ycOnde{from{transform:scale(.6);opacity:.9}to{transform:scale(2.4);opacity:0}}
.yc .yc-cartes{position:relative;z-index:2;display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin:-74px 20px 0}
.yc .yc-carte{position:relative;display:flex;flex-direction:column;justify-content:flex-start;align-items:stretch;text-align:left;font:inherit;color:inherit;cursor:pointer;padding:16px 16px 18px;border-radius:20px;border:1px solid rgba(255,255,255,.16);background:rgba(8,30,42,.72);backdrop-filter:blur(16px) saturate(140%);-webkit-backdrop-filter:blur(16px) saturate(140%);overflow:hidden;
  opacity:0;transform:translateY(26px);transition:opacity .7s,transform .7s cubic-bezier(.2,.8,.2,1),background .35s,border-color .35s,box-shadow .35s;transition-delay:calc(var(--i)*90ms),calc(var(--i)*90ms),0s,0s,0s}
.yc .yc-cartes.vu .yc-carte{opacity:1;transform:none}
.yc .yc-carte:before{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.22) 50%,transparent 70%);transform:translateX(-120%);transition:transform .9s}
.yc .yc-carte.actif:before{transform:translateX(120%)}
.yc .yc-carte h3{margin:0;font-size:15px;line-height:1.3;color:#fff}
.yc .yc-carte p{margin:8px 0 0;font-size:13px;line-height:1.5;color:#BFD6D3}
.yc .yc-num{display:block;width:28px;height:3px;border-radius:3px;background:rgba(255,255,255,.25);margin-bottom:12px;transition:width .45s,background .45s}
.yc .yc-carte.actif{border-color:rgba(124,243,230,.6);background:rgba(10,52,62,.82);box-shadow:0 18px 40px -18px rgba(124,243,230,.45)}
.yc .yc-carte.actif .yc-num{width:56px;background:linear-gradient(90deg,#7CF3E6,#FFD983)}
.yc .yc-carte:focus-visible{outline:2px solid #7CF3E6;outline-offset:2px}
.yc .yc-aide{text-align:center;font-size:13px;color:#7E97A5;margin:12px 0 0}
.yc .yc-tarifs{margin-top:24px;padding:24px;border-radius:24px;border:1px solid rgba(245,196,81,.35);background:linear-gradient(135deg,rgba(245,196,81,.10),rgba(124,227,193,.05))}
.yc .yc-prix-attente{margin:10px 0 0;font-size:17px;font-weight:700;color:#F5C451}
.yc .yc-tarifs h3{margin:0 0 14px;font-size:17px;color:#fff}
.yc .yc-jauges{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin-bottom:14px}
.yc .yc-jauge{display:flex;flex-direction:column;gap:8px}
.yc .yc-prix{font-size:clamp(24px,3.2vw,36px);font-weight:800;color:#F5C451;font-variant-numeric:tabular-nums;white-space:nowrap}
.yc .yc-barre{height:6px;border-radius:6px;background:rgba(255,255,255,.08);overflow:hidden}
.yc .yc-barre i{display:block;height:100%;width:calc(var(--l)*100%);border-radius:6px;background:linear-gradient(90deg,#1FB5A8,#7CF3E6,#FFD983);transform:scaleX(0);transform-origin:left;transition:transform 1.3s cubic-bezier(.2,.8,.2,1);transition-delay:calc(var(--i)*260ms + .3s)}
.yc .yc-tarifs.vu .yc-barre i{transform:none}
.yc .yc-jauge b{font-size:13px;color:#CFE3E0}
.yc .om-ylimites{margin-top:14px}
@media (max-width:1000px){.yc .yc-cartes{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:minmax(230px,62%);overflow-x:auto;scroll-snap-type:x mandatory;padding:4px 20px 10px;margin:-64px -20px 0;scrollbar-width:none}
  .yc .yc-cartes::-webkit-scrollbar{display:none}.yc .yc-carte{scroll-snap-align:start}}
@media (max-width:700px){.yc .yc-scene{min-height:0;background:#02101A}
  .yc .yc-photo,.yc .yc-points{bottom:auto;height:300px}
  .yc .yc-voile{background:linear-gradient(0deg,#02101A 0,#02101A calc(100% - 300px),rgba(2,16,26,.6) calc(100% - 250px),rgba(2,16,26,0) calc(100% - 150px))}
  .yc .yc-txt{padding:18px 22px 36px}
  .yc .yc-scene .yc-cartes{margin:246px 0 0;padding:4px 16px 10px;grid-auto-columns:78%}
  .yc .yc-scene + .yc-aide{display:none}
  .yc .yc-point em{font-size:11px;padding:4px 8px;left:18px}.yc .yc-point[data-p="arriere"] em{right:18px}
  .yc .yc-jauges{gap:10px}.yc .yc-prix{font-size:18px}.yc .yc-jauge b{font-size:11px}}
@media (prefers-reduced-motion:reduce){.yc *{animation:none!important;transition:none!important}.yc .yc-mot,.yc .yc-carte{opacity:1;transform:none;filter:none}.yc .yc-barre i{transform:none}}
`;
