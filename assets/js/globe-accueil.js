// Globe de l'accueil (refonte du 17/12/2026, choix de Michael : option B « le globe », connexions colorées et futuristes).
// Terre en points vivants (vague de lumière, France qui scintille), double auréole, anneaux en orbite, balises lumineuses
// et connexions en dégradé parcourues par des comètes, depuis la métropole vers chaque territoire et entre voisins.
// Un clic sur un territoire : le globe pivote vers lui et la fiche propose « J'ai besoin d'un ménage » ou « Je suis Cleaner ».
// Données des terres : Natural Earth (domaine public) via world-atlas (ISC), échantillonnées en points (assets/data/globe-points.json).
// Moteur 3D : Three.js déjà hébergé sur le site (licence MIT). Sans WebGL ou avec « réduire les animations » : image fixe du globe.
import { REGLES } from "./regles.js";
import { tr } from "./langue.js";

const D = Math.PI / 180, R = 1;
const COULEUR = { metropole: 0x04BEE5, premium: 0xF2B53A, antilles: 0x1BC28E, ocean_indien: 0x8B6CFF };
// Position des balises (latitude, longitude) et décalage des étiquettes pour les îles proches.
const POS = { metropole: [44.56, 6.08, 0, -52], guadeloupe: [16.25, -61.58, 62, 10], martinique: [14.64, -61.02, 58, 34], "saint-barthelemy": [17.9, -62.83, 70, -22],
  "saint-martin": [18.07, -63.06, -56, -26], guyane: [4.0, -53.0], reunion: [-21.11, 55.53, 46, 18], mayotte: [-12.8, 45.15, -40, -14] };
const ANTILLES = ["guadeloupe", "martinique", "saint-barthelemy", "saint-martin"];
// Gap (Hautes-Alpes) : point de départ de Cleaneroo, marqué par le logo ; toutes les connexions partent de là (souhait de Michael, 17/12/2026).
const GAP = [44.56, 6.08];
// Couleur de passage de chaque connexion (violet, rose, or, vert) : chaque arc change de couleur en chemin.
const MILIEUX = [0x8B6CFF, 0xFF5FA2, 0xF2B53A, 0x1BC28E, 0x5B8CFF, 0xFF8A3D];
export const TERRITOIRES = [{ id: "metropole", nom: "Métropole", fuseau: "Europe/Paris" }, ...REGLES.OUTRE_MER.map(t => ({ id: t.id, nom: t.nom, fuseau: t.fuseau, premium: !!t.premium }))]
  .filter(t => POS[t.id]).map(t => ({ ...t, lat: POS[t.id][0], lon: POS[t.id][1], dx: POS[t.id][2] || 0, dy: POS[t.id][3] || 0,
    c: t.id === "metropole" ? COULEUR.metropole : t.premium ? COULEUR.premium : ["reunion", "mayotte"].includes(t.id) ? COULEUR.ocean_indien : COULEUR.antilles }));
const LIENS = [...TERRITOIRES.filter(t => t.id !== "metropole").map(t => ["gap", t.id]), ["guadeloupe", "guyane"], ["martinique", "guyane"], ["reunion", "mayotte"]]
  .filter(([a, b]) => (a === "gap" || POS[a]) && POS[b]);

export const globePossible = () => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  try { const c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"))); } catch { return false; }
};

/** Dessine le globe dans la boîte. surChoix(territoire) est appelé à chaque choix. Renvoie { choisir, detruire }. */
export async function globeAccueil(boite, { surChoix } = {}) {
  const THREE = await import("/assets/vendor/three.module.min.js");
  const brut = await fetch("/assets/data/globe-points.json").then(r => r.json());
  const vec = (lat, lon, r = R) => { const p = (90 - lat) * D, t = (lon + 180) * D; return new THREE.Vector3(-r * Math.sin(p) * Math.cos(t), r * Math.cos(p), r * Math.sin(p) * Math.sin(t)); };
  const T = id => id === "gap" ? { id, lat: GAP[0], lon: GAP[1], c: 0x04BEE5 } : TERRITOIRES.find(x => x.id === id);
  // Le dessin déborde de 15 % autour de la boîte : l'auréole et les anneaux ne sont jamais coupés.
  let l = boite.clientWidth * 1.3, h = boite.clientHeight * 1.3;
  // Téléphones et petits appareils : rendu allégé (moins de pixels à calculer, image moins lourde pour la batterie)
  const leger = innerWidth < 760 || (navigator.hardwareConcurrency || 8) <= 4;
  const rendu = new THREE.WebGLRenderer({ antialias: !leger, alpha: true, powerPreference: leger ? "low-power" : "high-performance" });
  rendu.setPixelRatio(Math.min(leger ? 1.5 : 2, devicePixelRatio)); rendu.setSize(l, h);
  Object.assign(rendu.domElement.style, { position: "absolute", left: "-15%", top: "-15%", pointerEvents: "none" });
  boite.style.touchAction = "pan-y";   // le débord du dessin ne bloque jamais les boutons voisins
  rendu.domElement.setAttribute("aria-hidden", "true");
  boite.appendChild(rendu.domElement);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, l / h, .1, 100);
  const LOIN = 5.7, PRES = 5.15;
  // Zoom (18/12/2026, demande de Vincent) : boutons + / −, pincement à deux doigts, pincement du pavé tactile (Ctrl + molette)
  // et double-clic. 0 = globe entier, 1 = au plus près.
  const ZMIN = 3.2; let zoom = 0;
  const zLibre = () => LOIN - zoom * (LOIN - ZMIN);
  cam.position.set(0, 0, LOIN);
  const incl = new THREE.Group(), tour = new THREE.Group(); incl.add(tour); scene.add(incl);
  const temps = { value: 0 }, pr = { value: rendu.getPixelRatio() };
  // Jour et nuit en temps réel (17/12/2026) : point où le soleil est au zénith, calculé depuis l'heure exacte (déclinaison et
  // équation du temps, précision de l'ordre du degré, largement suffisante pour l'image).
  const soleil = { value: new THREE.Vector3() };
  const placerSoleil = () => {
    const d = new Date(), j = (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5;
    const g = 2 * Math.PI / 365 * (j - 1 + (d.getUTCHours() - 12) / 24);
    const decl = (0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g)) / D;
    const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    const minutes = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60;
    const lon = -((minutes + eqt) / 4 - 180);
    soleil.value.copy(vec(decl, ((lon + 540) % 360) - 180)).normalize();
  };
  placerSoleil();
  const minuteurSoleil = setInterval(placerSoleil, 60000);
  const jetables = [];
  const garder = (...x) => { jetables.push(...x); return x[0]; };

  // Sphère de verre nacrée, bord lumineux
  tour.add(new THREE.Mesh(garder(new THREE.SphereGeometry(R * .995, leger ? 48 : 96, leger ? 48 : 96)), garder(new THREE.ShaderMaterial({ transparent: true, uniforms: { soleil },
    vertexShader: `varying vec3 n; varying vec3 v; varying vec3 nl; void main(){ nl=normal; n=normalize(normalMatrix*normal); vec4 p=modelViewMatrix*vec4(position,1.); v=normalize(-p.xyz); gl_Position=projectionMatrix*p; }`,
    fragmentShader: `uniform vec3 soleil; varying vec3 n; varying vec3 v; varying vec3 nl;
      void main(){ float f=pow(1.-max(dot(n,v),0.),2.4); float e=dot(normalize(nl),soleil);
        float jour=smoothstep(-.12,.18,e); float aube=exp(-pow(e/.09,2.));
        vec3 cj=mix(vec3(.94,.985,.995),vec3(.55,.86,.96),f); vec3 cn=mix(vec3(.30,.45,.66),vec3(.60,.79,.95),f);
        vec3 c=mix(cn,cj,jour)+vec3(1.,.70,.40)*aube*.18; gl_FragColor=vec4(c,.98); }` }))));
  // Double auréole : turquoise puis violet
  const aura = (r, col, k) => scene.add(new THREE.Mesh(garder(new THREE.SphereGeometry(R * r, leger ? 32 : 64, leger ? 32 : 64)), garder(new THREE.ShaderMaterial({ transparent: true, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: `varying vec3 n; void main(){ n=normalize(normalMatrix*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 n; void main(){ float i=pow(.68-dot(n,vec3(0.,0.,1.)),3.); gl_FragColor=vec4(${col},1.)*i*${k}; }` }))));
  aura(1.13, "0.08,0.70,0.88", ".9"); aura(1.22, "0.45,0.36,1.0", ".35");

  // Terres en points vivants
  const n = brut.length / 2, pos = new Float32Array(n * 3), alea = new Float32Array(n), fr = new Float32Array(n);
  for (let i = 0; i < n; i++) { const la = brut[2 * i] / 10, lo = brut[2 * i + 1] / 10, p = vec(la, lo, R * 1.002);
    pos[3 * i] = p.x; pos[3 * i + 1] = p.y; pos[3 * i + 2] = p.z; alea[i] = Math.random(); fr[i] = la > 41 && la < 51.5 && lo > -5.5 && lo < 9.8 ? 1 : 0; }
  const gp = garder(new THREE.BufferGeometry());
  gp.setAttribute("position", new THREE.BufferAttribute(pos, 3)); gp.setAttribute("alea", new THREE.BufferAttribute(alea, 1)); gp.setAttribute("fr", new THREE.BufferAttribute(fr, 1));
  tour.add(new THREE.Points(gp, garder(new THREE.ShaderMaterial({ transparent: true, uniforms: { temps, pr, soleil },
    vertexShader: `attribute float alea; attribute float fr; uniform float temps; uniform float pr; uniform vec3 soleil; varying float lum; varying float vf; varying float nuit; varying float ville;
      void main(){ vec4 mv=modelViewMatrix*vec4(position,1.);
        nuit=1.-smoothstep(-.12,.12,dot(normalize(position),soleil)); ville=step(.90,alea)*nuit*(.85+.15*sin(temps*2.+alea*60.));
        float vague=smoothstep(.93,1.,sin(position.y*6.+position.x*2.5-temps*1.4)*.5+.5);
        float eclat=fr*(.55+.45*sin(temps*3.+alea*40.));
        lum=max(vague*.9, eclat); vf=fr;
        gl_PointSize=(2.6+lum*1.8+ville*.6)*pr*(${LOIN.toFixed(1)}/-mv.z); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying float lum; varying float vf; varying float nuit; varying float ville;
      void main(){ vec2 d=gl_PointCoord-.5; float r2=dot(d,d); if(r2>.25) discard;
        vec3 base=mix(vec3(.04,.40,.55),vec3(.02,.74,.90),vf); vec3 jour=mix(base,vec3(.0,.82,.95),lum);
        vec3 sombre=mix(vec3(.86,.95,1.),vec3(.55,.95,1.),vf); vec3 lumiere=vec3(1.,.80,.32);
        vec3 c=mix(jour,sombre,nuit); c=mix(c,lumiere,ville); float a=.95;
        gl_FragColor=vec4(c,min(1.,a)); }` }))));

  // Anneaux en orbite (s'effacent quand on s'approche d'un territoire)
  const anneau = (incX, incZ, vit, c1, c2) => {
    const m = new THREE.Mesh(garder(new THREE.TorusGeometry(R * 1.3, .0035, 8, 240)), garder(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { temps, opacite: { value: 1 } },
      vertexShader: `varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec2 u; uniform float temps; uniform float opacite; void main(){ float x=fract(u.x*6.-temps*${vit}); float a=(.18+pow(1.-x,5.)*.75)*opacite;
        gl_FragColor=vec4(mix(vec3(${c1}),vec3(${c2}),u.x),a); }` })));
    m.rotation.set(incX, 0, incZ); scene.add(m); return m; };
  const orbites = [anneau(1.25, .35, ".05", "0.02,0.75,0.90", "0.55,0.40,1.0"), anneau(1.9, -.5, ".035", "0.11,0.76,0.56", "0.95,0.71,0.23")];

  // Balises
  const balises = TERRITOIRES.map(t => {
    const p = vec(t.lat, t.lon), nrm = p.clone().normalize(), haut = t.id === "metropole" ? .2 : t.premium ? .2 : .15, rgb = new THREE.Color(t.c).toArray().map(x => x.toFixed(3)).join(",");
    const g = new THREE.Group(); g.position.copy(p); g.lookAt(p.clone().multiplyScalar(2)); tour.add(g);
    const coeur = new THREE.Mesh(garder(new THREE.CircleGeometry(.014, 24)), garder(new THREE.MeshBasicMaterial({ color: t.c }))); coeur.position.z = .002; g.add(coeur);
    const ondes = [0, 1].map(() => { const o = new THREE.Mesh(garder(new THREE.RingGeometry(.016, .022, 48)), garder(new THREE.MeshBasicMaterial({ color: t.c, transparent: true, depthWrite: false }))); o.position.z = .003; g.add(o); return o; });
    const pilier = new THREE.Mesh(garder(new THREE.CylinderGeometry(.0025, .006, haut, 10, 1, true)), garder(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { temps },
      vertexShader: `varying float y; void main(){ y=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying float y; uniform float temps; void main(){ float a=(1.-y)*.9+.25*sin(temps*4.+y*12.); gl_FragColor=vec4(${rgb},a); }` })));
    pilier.rotation.x = Math.PI / 2; pilier.position.z = haut / 2; if (t.id !== "metropole") g.add(pilier); else { coeur.visible = false; ondes.forEach(o => o.visible = false); }
    return { t, ondes, eclat: 0, haut: p.clone().add(nrm.multiplyScalar(haut)) };
  });

  // Connexions colorées parcourues par des comètes
  const liens = new THREE.Group(); tour.add(liens);   // connexions colorées, masquées quand on zoome sur la France
  const connexions = LIENS.map(([a, b], k) => {
    const A = T(a), B = T(b), pa = a === "gap" ? vec(GAP[0], GAP[1], R * 1.13) : vec(A.lat, A.lon), pb = vec(B.lat, B.lon), m = pa.clone().add(pb).multiplyScalar(.5), d = pa.distanceTo(pb);
    const courbe = new THREE.QuadraticBezierCurve3(pa, m.normalize().multiplyScalar(1 + (b === "metropole" ? .06 : d * (a === "gap" ? .72 : .9))), pb);
    const ca = new THREE.Color(A.c).toArray().join(","), cb = new THREE.Color(B.c).toArray().join(","), vit = .16 + Math.random() * .08, dec = Math.random();
    const cm = new THREE.Color(MILIEUX[k % MILIEUX.length]).toArray().join(",");
    liens.add(new THREE.Mesh(garder(new THREE.TubeGeometry(courbe, 140, .0055, 8, false)), garder(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { temps },
      vertexShader: `varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec2 u; uniform float temps;
        void main(){ float x=u.x; float p=fract(x-temps*${vit.toFixed(3)}+${dec.toFixed(3)}); float q=fract(p+.5);
          float comete=pow(p,10.)+pow(q,10.)*.7; float flux=.38+.14*sin(x*60.-temps*6.);
          vec3 c=x<.5?mix(vec3(${ca}),vec3(${cm}),x*2.):mix(vec3(${cm}),vec3(${cb}),x*2.-1.); c*=(1.-pow(p,24.)*.3); gl_FragColor=vec4(c,min(1.,flux+comete)); }` }))));
    return { b: balises.findIndex(x => x.t.id === b), vit, dec, dernier: 0 };
  });

  // Logo Cleaneroo à Gap, entouré d'un anneau arc-en-ciel qui tourne et pulse
  const pGap = vec(GAP[0], GAP[1]), hub = new THREE.Group(); hub.position.copy(pGap); hub.lookAt(pGap.clone().multiplyScalar(2)); tour.add(hub);
  const arcEnCiel = new THREE.Mesh(garder(new THREE.RingGeometry(.03, .042, 64)), garder(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { temps },
    vertexShader: `varying vec2 u; void main(){ u=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 u; uniform float temps; vec3 teinte(float h){ return clamp(abs(mod(h*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.); }
      void main(){ float a=atan(u.y,u.x)/6.2832+.5; gl_FragColor=vec4(mix(teinte(fract(a+temps*.15)),vec3(.02,.75,.9),.25),.95); }` })));
  arcEnCiel.position.z = .004; hub.add(arcEnCiel);
  const ondeHub = new THREE.Mesh(garder(new THREE.RingGeometry(.042, .048, 64)), garder(new THREE.MeshBasicMaterial({ color: 0x04BEE5, transparent: true, depthWrite: false }))); ondeHub.position.z = .004; hub.add(ondeHub);
  const texLogo = garder(new THREE.TextureLoader().load("/assets/img/logo-marque-400.webp")); texLogo.colorSpace = THREE.SRGBColorSpace;
  const logo = new THREE.Sprite(garder(new THREE.SpriteMaterial({ map: texLogo, transparent: true, depthWrite: false })));
  logo.scale.set(.26, .26, 1); logo.position.copy(pGap.clone().multiplyScalar(1.13)); logo.renderOrder = 3; tour.add(logo);
  // Halo lumineux derrière le logo (dégradé dessiné une fois)
  const cvs = document.createElement("canvas"); cvs.width = cvs.height = 128; const cx = cvs.getContext("2d"), gr = cx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(.35, "rgba(4,190,229,.55)"); gr.addColorStop(1, "rgba(4,190,229,0)"); cx.fillStyle = gr; cx.fillRect(0, 0, 128, 128);
  const halo = new THREE.Sprite(garder(new THREE.SpriteMaterial({ map: garder(new THREE.CanvasTexture(cvs)), transparent: true, depthWrite: false })));
  halo.scale.set(.55, .55, 1); halo.position.copy(logo.position); halo.renderOrder = 2; tour.add(halo);
  // Colonne de lumière entre la surface et le logo
  const fut = new THREE.Mesh(garder(new THREE.CylinderGeometry(.004, .012, .13, 12, 1, true)), garder(new THREE.MeshBasicMaterial({ color: 0x04BEE5, transparent: true, opacity: .55, depthWrite: false })));
  fut.rotation.x = Math.PI / 2; fut.position.z = .065; hub.add(fut);

  // Étiquettes (boutons accessibles au clavier), avec un regroupement « Antilles » sur les petits écrans
  const calque = document.createElement("div"); calque.className = "glb-etiquettes"; boite.appendChild(calque);
  calque.innerHTML = TERRITOIRES.map(t => `<button type="button" class="glb-et${t.premium ? " prem" : ""}" data-glb="${t.id}">${tr(t.nom)}</button>`).join("")
    + `<button type="button" class="glb-et" data-glb-groupe="antilles">${tr("Antilles")}</button>`;
  const boutons = [...calque.querySelectorAll("[data-glb]")], groupe = calque.querySelector("[data-glb-groupe]");
  boutons.forEach(b => b.onclick = () => choisir(b.dataset.glb, { clic: true }));
  let survolMinuteur = 0;
  const proche = e => { const r = rendu.domElement.getBoundingClientRect(); let meilleur = null, dmin = 38;
    balises.forEach((b, i) => { if (boutons[i].style.opacity === "0" && !(ANTILLES.includes(b.t.id) && groupe.style.opacity === "1")) return;
      const q = b.haut.clone().applyMatrix4(tour.matrixWorld).project(cam);
      const d = Math.hypot((q.x + 1) / 2 * r.width - (e.clientX - r.left), (1 - q.y) / 2 * r.height - (e.clientY - r.top)); if (d < dmin) { dmin = d; meilleur = b.t.id; } });
    return meilleur; };
  // Clic sur la France elle-même (18/12/2026, Vincent) : on retrouve le point du globe sous la souris (rayon caméra → sphère),
  // on le ramène en latitude et longitude, et s'il tombe en France métropolitaine (Corse comprise), on zoome dessus.
  const rayon = new THREE.Raycaster(), ndc = new THREE.Vector2(), sphere = new THREE.Sphere(new THREE.Vector3(), R), touche = new THREE.Vector3(), inv = new THREE.Matrix4();
  const surFrance = e => {
    const r = rendu.domElement.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height * 2 - 1));
    rayon.setFromCamera(ndc, cam); if (!rayon.ray.intersectSphere(sphere, touche)) return false;
    tour.updateMatrixWorld(); touche.applyMatrix4(inv.copy(tour.matrixWorld).invert());
    const lat = 90 - Math.acos(Math.max(-1, Math.min(1, touche.y / R))) / D;
    let lon = Math.atan2(touche.z, -touche.x) / D - 180; if (lon < -180) lon += 360;
    return lat > 41.2 && lat < 51.2 && lon > -5.3 && lon < 9.7;
  };
  const survoler = id => { clearTimeout(survolMinuteur); if (id && id !== actif) survolMinuteur = setTimeout(() => choisir(id), 180); };
  boutons.forEach(b => { b.onpointerenter = e => { if (e.pointerType === "mouse") survoler(b.dataset.glb); }; b.onfocus = () => survoler(b.dataset.glb); });
  boite.addEventListener("pointermove", e => {
    if (glisse || e.pointerType !== "mouse") return;
    const meilleur = proche(e);
    boite.style.cursor = meilleur || surFrance(e) ? "pointer" : ""; survoler(meilleur);
  });
  groupe.onclick = () => choisir("guadeloupe");

  // Commandes de zoom
  const cmd = document.createElement("div"); cmd.className = "glb-zoom";
  cmd.innerHTML = `<button type="button" data-glb-zoom="-1" aria-label="${tr("Dézoomer")}" title="${tr("Dézoomer")}">−</button>`
    + `<button type="button" data-glb-zoom="1" aria-label="${tr("Zoomer")}" title="${tr("Zoomer")}">+</button>`
    + `<button type="button" data-glb-zoom="0" class="glb-zoom-ensemble" aria-label="${tr("Vue d'ensemble")}" title="${tr("Vue d'ensemble")}"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
  boite.appendChild(cmd);
  const majZoom = () => { cmd.querySelector('[data-glb-zoom="1"]').disabled = zoom >= 1; cmd.querySelector('[data-glb-zoom="-1"]').disabled = zoom <= 0;
    cmd.classList.toggle("zoome", zoom > .02);
    // Zoomé, le globe est vu dans une « loupe » ronde à la taille de son cadre : il ne déborde jamais sur le texte et l'image voisins.
    rendu.domElement.style.clipPath = zoom > .02 ? "circle(38.4% at 50% 50%)" : ""; };
  const zoomer = dz => { zoom = Math.max(0, Math.min(1, zoom + dz)); if (cible) cible.z = Math.min(PRES, zLibre()); pause = performance.now() + 4000; majZoom(); };
  cmd.addEventListener("click", e => { const b = e.target.closest("[data-glb-zoom]"); if (!b) return; const d = +b.dataset.glbZoom;
    if (d === 0) { zoom = 0; cible = null; auto = true; majZoom(); } else zoomer(d * .25); });
  boite.addEventListener("wheel", e => { if (!e.ctrlKey) return; e.preventDefault(); zoomer(-e.deltaY * .01); }, { passive: false });   // pincement du pavé tactile
  boite.addEventListener("dblclick", e => { if (!e.target.closest("button, .glb-france") && !boite.classList.contains("glb-vue-france") && !surFrance(e)) zoomer(.35); });   // double-clic sur la France : c'est la carte de France qui s'ouvre, pas le zoom
  const doigts = new Map(); let pince = null;
  const ecart = () => { const [a, b] = [...doigts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  boite.addEventListener("pointerdown", e => { if (e.pointerType !== "touch") return; doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (doigts.size === 2) { glisse = null; pince = { d: ecart(), z: zoom }; } });
  boite.addEventListener("pointermove", e => { if (!doigts.has(e.pointerId)) return; doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pince && doigts.size === 2) { zoom = Math.max(0, Math.min(1, pince.z + (ecart() / pince.d - 1) * .9)); pause = performance.now() + 4000; majZoom(); } });
  const finDoigt = e => { doigts.delete(e.pointerId); if (doigts.size < 2) pince = null; };
  boite.addEventListener("pointerup", finDoigt); boite.addEventListener("pointercancel", finDoigt);
  majZoom();

  // Rotation : automatique, au doigt / à la souris, ou vers un territoire
  let cible = null, auto = true, glisse = null, pause = 0, actif = null, visible = true, anim = 0, fini = false;
  tour.rotation.y = -Math.PI / 2 - 2.4 * D + .35; incl.rotation.x = 30 * D;
  const appui = e => { if (doigts.size > 1) return; glisse = { x: e.clientX, y: e.clientY, ry: tour.rotation.y, rx: incl.rotation.x }; cible = null; auto = false; };
  const bouge = e => { if (!glisse) return; const f = Math.max(.12, 1 - zoom * .6); tour.rotation.y = glisse.ry + (e.clientX - glisse.x) * .006 * f; incl.rotation.x = Math.max(-1.3, Math.min(1.3, glisse.rx + (e.clientY - glisse.y) * .004 * f)); };
  const lache = e => { if (!glisse || pince) { glisse = null; return; } const bref = Math.hypot(e.clientX - glisse.x, e.clientY - glisse.y) < 6; glisse = null; pause = performance.now() + 4000;
    // Un toucher bref (sans glisser) près d'une balise choisit ce territoire, sur téléphone aussi
    if (bref) { const id = surFrance(e) ? "metropole" : proche(e); if (id) choisir(id, { clic: true }); } };
  boite.addEventListener("pointerdown", e => { if (!e.target.closest("button")) appui(e); }); addEventListener("pointermove", bouge); addEventListener("pointerup", lache);
  function choisir(id, { clic = false } = {}) {
    const t = T(id); if (!t) return; auto = false; actif = id;
    // 18/12/2026 (Vincent) : un clic sur « Métropole » rapproche le globe de la France pour voir les Cleaners déjà inscrits.
    // (le clic sur la France ouvre désormais la carte de France de l'accueil, plus lisible que le globe vu de près)   // au plus près de la France (au-delà du zoom des boutons)
    let ry = -Math.PI / 2 - t.lon * D; while (ry - tour.rotation.y > Math.PI) ry -= 2 * Math.PI; while (tour.rotation.y - ry > Math.PI) ry += 2 * Math.PI;
    cible = { ry, rx: t.lat * D, z: Math.min(PRES, zLibre()) };
    boutons.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.glb === id)));
    surChoix?.(t, { clic });
  }
  const taille = () => { l = boite.clientWidth * 1.3; h = boite.clientHeight * 1.3; rendu.setSize(l, h); cam.aspect = l / h; cam.updateProjectionMatrix(); };
  const ro = new ResizeObserver(taille); ro.observe(boite);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0 }); io.observe(boite);
  const v = new THREE.Vector3(), cv = new THREE.Vector3(); let t0 = performance.now();
  const lisse = [];
  const boucle = now => {
    if (fini) return;
    anim = requestAnimationFrame(boucle);
    if (leger && now - t0 < 30) return;   // allégé : environ 30 images par seconde au lieu de 60
    const dt = Math.min(50, now - t0); t0 = now;
    if (!visible || document.hidden) return;   // rien n'est calculé hors de l'écran : batterie ménagée
    temps.value = now / 1000;
    if (cible) { tour.rotation.y += (cible.ry - tour.rotation.y) * .06; incl.rotation.x += (cible.rx - incl.rotation.x) * .06; cam.position.z += (cible.z - cam.position.z) * .05; }
    else if (!glisse && (auto || now > pause)) { tour.rotation.y += dt * .00006 * Math.max(0, 1 - zoom * .7); cam.position.z += (zLibre() - cam.position.z) * .05; }
    else cam.position.z += (zLibre() - cam.position.z) * .08;
    orbites[0].rotation.y += dt * .00008; orbites[1].rotation.y -= dt * .00005;
    const vis = Math.max(0, Math.min(1, (cam.position.z - 5.2) / .4)); orbites.forEach(o => { o.visible = vis > .02; o.material.uniforms.opacite.value = vis; });
    connexions.forEach(c => { let p = (temps.value * c.vit - c.dec) % 1; if (p < 0) p += 1; if (p < c.dernier) balises[c.b].eclat = 1; c.dernier = p; });
    balises.forEach((b, i) => { b.ondes.forEach((o, j) => { const k = (now / 1700 + i * .17 + j * .5) % 1; o.scale.setScalar(1 + k * (2.4 + b.eclat * 2)); o.material.opacity = (1 - k) * (.7 + b.eclat * .3); });
      b.eclat = Math.max(0, b.eclat - dt * .0012); });
    hub.visible = liens.visible = zoom < .9;   // zoomé sur la France : le repère de Gap s'efface au profit des Cleaners
    if (nuage) nuage.material.size = (20 + 4 * Math.sin(now / 420)) * rendu.getPixelRatio();
    { const k = (now / 1400) % 1; ondeHub.scale.setScalar(1 + k * 1.8); ondeHub.material.opacity = (1 - k) * .8; arcEnCiel.rotation.z += dt * .0006;
      v.copy(logo.position).applyMatrix4(tour.matrixWorld); logo.visible = halo.visible = v.dot(cam.position) > 1.1; halo.material.opacity = (.75 + .25 * Math.sin(now / 500)) * (1 - Math.min(1, zoom * 1.6));
      logo.material.opacity = 1 - Math.min(.92, zoom * 1.3); }   // zoomé sur la France : le logo s'efface pour laisser voir les Cleaners
    rendu.render(scene, cam);
    // Étiquettes : suivent les balises, cachées derrière le globe ; Antilles regroupées tant qu'on ne s'en approche pas sur petit écran
    cam.getWorldPosition(cv); const cn = cv.clone().normalize(), ech = Math.min(1, l / 1.3 / 700);
    // 18/12/2026 (vidéo de Vincent : « Guadeloupe » passait sous « Saint-Barthélemy ») : le regroupement des Antilles dépendait de
    // l'élan du globe (cible), qui s'annule dès qu'on touche la souris ; les deux affichages se superposaient en clignotant.
    // Il ne dépend plus que de la largeur réelle du globe (téléphone) et du territoire choisi.
    const regrouper = boite.clientWidth < 330 && !ANTILLES.includes(actif);
    // 18/12/2026 (Vincent : « ça chevauche ») : les étiquettes visibles ne se recouvrent plus (on les écarte verticalement,
    // de haut en bas) et restent dans le cadre du globe, sans déborder sur le texte et l'image à gauche.
    const places = [], marge = 4, L = boite.clientWidth, H = boite.clientHeight, ox = (l - L) / 2, oy = (h - H) / 2;
    const pos = balises.map((b, i) => { v.copy(b.haut).applyMatrix4(tour.matrixWorld);
      const devant = v.dot(cv) > 1.25 && !(regrouper && ANTILLES.includes(b.t.id));
      const p = v.clone().project(cam);
      return { i, devant, x: (p.x + 1) / 2 * l + b.t.dx * ech, y: (1 - p.y) / 2 * h + b.t.dy * ech, w: boutons[i].offsetWidth || 90, hh: boutons[i].offsetHeight || 30 }; });
    // 18/12/2026 (vidéo de Vincent : les étiquettes sautaient et le clic sur Saint-Barthélemy choisissait la Guadeloupe) : ordre fixe,
    // du nord au sud (latitude), au lieu de l'ordre à l'écran qui s'inversait d'une image à l'autre quand deux îles étaient à la même hauteur.
    pos.filter(q => q.devant).sort((a, c) => balises[c.i].t.lat - balises[a.i].t.lat || a.i - c.i).forEach(q => {
      q.x = Math.max(ox + q.w / 2 + 2, Math.min(ox + L - q.w / 2 - 2, q.x));
      for (let essai = 0; essai < 12; essai++) {
        const gene = places.find(r => Math.abs(r.x - q.x) < (r.w + q.w) / 2 + marge && Math.abs((r.y - .7 * r.hh) - (q.y - .7 * q.hh)) < (r.hh + q.hh) / 2 + marge - .5);   // - .5 : une étiquette posée pile sous une autre ne la « touche » plus (arrondi), sinon elle restait coincée sur la suivante
        if (!gene) break;
        q.y = gene.y - .7 * gene.hh + (gene.hh + q.hh) / 2 + marge + .7 * q.hh;
      }
      places.push(q);
    });
    balises.forEach((b, i) => {
      const el = boutons[i]; v.copy(b.haut).applyMatrix4(tour.matrixWorld);
      const { devant } = pos[i];
      // Position lissée : l'étiquette glisse vers sa place au lieu de sauter (plus de tremblement sous la souris).
      const pr = lisse[i]; const x = pr && devant ? pr.x + (pos[i].x - pr.x) * .35 : pos[i].x, y = pr && devant ? pr.y + (pos[i].y - pr.y) * .35 : pos[i].y;
      lisse[i] = devant ? { x, y } : null;
      const p = v.clone().project(cam);
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -120%)`;
      el.style.opacity = devant ? 1 : 0; el.style.pointerEvents = devant ? "auto" : "none"; el.tabIndex = devant ? 0 : -1;
      if (b.t.id === "guadeloupe") { groupe.style.transform = `translate(${((p.x + 1) / 2 * l).toFixed(1)}px, ${((1 - p.y) / 2 * h).toFixed(1)}px) translate(-50%, -120%)`;
        const g = regrouper && v.dot(cv) > 1.25; groupe.style.opacity = g ? 1 : 0; groupe.style.pointerEvents = g ? "auto" : "none"; groupe.tabIndex = g ? 0 : -1; }
    });
  };
  anim = requestAnimationFrame(boucle);
  const detruire = () => {
    fini = true; cancelAnimationFrame(anim); clearInterval(minuteurSoleil); ro.disconnect(); io.disconnect();
    removeEventListener("pointermove", bouge); removeEventListener("pointerup", lache);
    jetables.forEach(x => x.dispose?.()); rendu.dispose(); rendu.forceContextLoss?.(); rendu.domElement.remove(); calque.remove(); cmd.remove();
  };
  // Cleaners déjà inscrits (points publics, position arrondie à environ 5 km) : petits points verts lumineux posés sur le globe.
  let nuage = null;
  const tache = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d");
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(.28, "rgba(255,255,255,1)"); g.addColorStop(.36, "rgba(18,162,52,1)"); g.addColorStop(.6, "rgba(25,227,161,.85)"); g.addColorStop(1, "rgba(25,227,161,0)");
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); return garder(new THREE.CanvasTexture(c)); })();
  const montrerCleaners = liste => {
    if (nuage) { tour.remove(nuage); nuage = null; }
    const pts = (liste || []).filter(p => p.lat != null && p.lon != null); if (!pts.length) return;
    const g = garder(new THREE.BufferGeometry()); const pos = [];
    pts.forEach(p => { const v = vec(+p.lat, +p.lon, R * 1.004); pos.push(v.x, v.y, v.z); });
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    nuage = new THREE.Points(g, garder(new THREE.PointsMaterial({ map: tache, size: 13 * rendu.getPixelRatio(), sizeAttenuation: false, transparent: true, depthWrite: false, depthTest: true })));
    nuage.renderOrder = 4; tour.add(nuage);
  };
  return { choisir, detruire, montrerCleaners };
}
