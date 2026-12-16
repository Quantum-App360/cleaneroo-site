// Cartes 3D Cleaneroo (refonte Luxury Tech, 16/12/2026) : WebGL avec Three.js, hébergé sur le site (assets/vendor, licence MIT), 0 €.
// Deux scènes :
//  - "territoires" : la métropole et les 7 territoires d'outre-mer en relief, contours lumineux, liaisons animées, clic = vol de caméra + panneau.
//    Contours réels (Natural Earth, domaine public, via world-atlas), simplifiés dans assets/geo/territoires-3d.json. Les îles sont agrandies
//    et rapprochées (encarts), comme sur les cartes de France habituelles.
//  - "quartier" : le secteur d'un Cleaner, avec sa zone, ses opportunités (secteurs, jamais d'adresse) et l'itinéraire. Bâtiments dessinés
//    pour l'aperçu ; la version réelle utilisera les bâtiments IGN (phase 4).
// Chargée seulement à l'ouverture de la carte. Sans WebGL, en mode léger ou avec « réduire les animations » : carte 2D (SVG) sans animation.

const LAYOUT = {   // position (x, z) dans la scène et rayon affiché (unités de scène)
  metropole: [2, -1, 8], guyane: [-9.5, 8.5, 3.2], guadeloupe: [-13, 3.2, 2.2], martinique: [-12.2, 6.6, 1.5],
  "saint-martin": [-16.2, -1.6, 1.1], "saint-barthelemy": [-12.2, -3.6, 1.0], reunion: [15.2, 7.5, 1.9], mayotte: [14.4, 2.6, 1.3] };
const NOMS = { metropole: "Métropole", guyane: "Guyane", guadeloupe: "Guadeloupe", martinique: "Martinique", "saint-martin": "Saint-Martin",
  "saint-barthelemy": "Saint-Barthélemy", reunion: "La Réunion", mayotte: "Mayotte" };
/** Paris par rapport au centre des contours de la métropole (km). */
const parisKm = ([lon0, lat0]) => [(2.35 - lon0) * Math.cos(lat0 * Math.PI / 180) * 111.32, (48.86 - lat0) * 110.57];

export function webglPossible() {
  try { const c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl"))); } catch { return false; }
}
export function modeLeger(el) {
  return el?.closest?.(".lt-leger") || matchMedia("(prefers-reduced-motion: reduce)").matches || !webglPossible()
    || (navigator.deviceMemory && navigator.deviceMemory < 3) || navigator.connection?.saveData;
}
/** Lisse un contour trop grossier (Chaikin), pour les petites îles. */
const lisser = (anneau, tours = 2) => { let r = anneau.slice(0, -1);
  for (let k = 0; k < tours; k++) { const n = []; r.forEach((p, i) => { const q = r[(i + 1) % r.length];
    n.push([p[0] * .75 + q[0] * .25, p[1] * .75 + q[1] * .25], [p[0] * .25 + q[0] * .75, p[1] * .25 + q[1] * .75]); }); r = n; }
  return [...r, r[0]]; };
const couleur = (el, v, defaut) => (getComputedStyle(el).getPropertyValue(v).trim() || defaut);
/** Côté client du site : thème clair de la charte (jeton --lt-theme posé par luxury-tech.css) ; Cleaner et back-office : sombre. */
const clair = el => couleur(el, "--lt-theme", "") === "clair";

let geoCache = null;
async function geo() { if (!geoCache) geoCache = fetch("/assets/geo/territoires-3d.json").then(r => r.json()); return geoCache; }

/** Carte des territoires. options : { donnees: {id: {clients, cleaners, ...}}, choix(id), premium: ["saint-barthelemy", ...] } */
export async function carteTerritoires(boite, options = {}) {
  const G = await geo();
  if (modeLeger(boite)) return carte2D(boite, G, options);
  const THREE = await import("/assets/vendor/three.module.min.js");
  const C = clair(boite), ADD = C ? THREE.NormalBlending : THREE.AdditiveBlending;
  const { OrbitControls } = await import("/assets/vendor/OrbitControls.js");
  const a2 = new THREE.Color(couleur(boite, "--lt-a2", "#04BEE5")), a3 = new THREE.Color(couleur(boite, "--lt-a3", "#0DC88D"));
  const or = new THREE.Color("#F5C451"), corail = new THREE.Color("#FA8C66");
  const { scene, camera, renderer, controls, boucle, detruire, labels } = base(THREE, OrbitControls, boite, { cible: [0, 0, 2], pos: [0, 23, 28] });
  scene.fog = new THREE.FogExp2(C ? 0xeef6f5 : 0x030b12, 0.022);
  // Écran étroit (téléphone) : reculer la caméra pour voir tous les territoires
  const recul = Math.max(1, Math.min(2.3, 1.3 / Math.max(0.3, boite.clientWidth / Math.max(1, boite.clientHeight))));
  const VUE = new THREE.Vector3(0, 23, 28).multiplyScalar(recul); camera.position.copy(VUE); scene.fog.density = 0.022 / recul;

  // Sol : grille de points lumineux + halo
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { c: { value: a2 }, t: { value: 0 } },
    vertexShader: "varying vec2 v; void main(){ v = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
    fragmentShader: `uniform vec3 c; uniform float t; varying vec2 v;
      void main(){ vec2 g = abs(fract(v*0.8)-0.5); float d = smoothstep(0.06,0.0,length(g)) ;
      float r = length(v); float fade = smoothstep(40.,8.,r); float onde = 0.5+0.5*sin(r*0.6 - t*1.6);
      gl_FragColor = vec4(c, (d*0.55 + 0.04) * fade * (0.55+0.45*onde)); }` }));
  sol.rotation.x = -Math.PI / 2; sol.position.y = -0.02; scene.add(sol);

  scene.add(new THREE.AmbientLight(C ? 0xffffff : 0x88bbcc, C ? 1.1 : 0.55));
  const lum = new THREE.DirectionalLight(0xffffff, 1.2); lum.position.set(-8, 20, 12); scene.add(lum);
  const lum2 = new THREE.PointLight(a2.getHex(), 40, 60); lum2.position.set(2, 8, 0); scene.add(lum2);

  const territoires = {}, cliquables = [];
  for (const [id, [x, z, rayon]] of Object.entries(LAYOUT)) {
    const t = G[id]; if (!t) continue;
    const k = rayon / Math.max(t.rayonKm, 1), premium = (options.premium || []).includes(id);
    const teinte = premium ? or : id === "metropole" ? a2 : a3;
    const groupe = new THREE.Group(); groupe.position.set(x, 0, z); scene.add(groupe);
    const haut = id === "metropole" ? 0.55 : 0.4;
    for (const brut of t.anneaux) {
      const anneau = brut.length < 60 ? lisser(brut) : brut;
      const forme = new THREE.Shape(anneau.map(([px, py]) => new THREE.Vector2(px * k, py * k)));
      const geom = new THREE.ExtrudeGeometry(forme, { depth: haut, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.04, bevelSegments: 2 });
      geom.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshStandardMaterial({ color: C ? 0xffffff : 0x0b2a36, emissive: teinte, emissiveIntensity: C ? 0.12 : 0.16, metalness: C ? 0.1 : 0.35, roughness: C ? 0.5 : 0.35, transparent: true, opacity: 0.94 });
      const m = new THREE.Mesh(geom, mat); m.userData.id = id; groupe.add(m); cliquables.push(m);
      const pts = anneau.map(([px, py]) => new THREE.Vector3(px * k, haut + 0.07, -py * k));
      const ligne = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: teinte, transparent: true, opacity: 0.95, blending: ADD }));
      groupe.add(ligne);
      const lueur = ligne.clone(); lueur.material = new THREE.LineBasicMaterial({ color: teinte, transparent: true, opacity: 0.3, blending: ADD });
      lueur.scale.setScalar(1.035); lueur.position.y = 0.01; groupe.add(lueur);
    }
    // Faisceau et onde
    const faisceau = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.28, 3.2, 20, 1, true), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: ADD, side: THREE.DoubleSide, uniforms: { c: { value: teinte } },
      vertexShader: "varying float h; void main(){ h = position.y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: "uniform vec3 c; varying float h; void main(){ gl_FragColor = vec4(c, smoothstep(1.6,-1.6,h)*0.55); }" }));
    faisceau.position.y = haut + 1.6; groupe.add(faisceau);
    const onde = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.38, 48), new THREE.MeshBasicMaterial({ color: teinte, transparent: true, blending: ADD, side: THREE.DoubleSide }));
    onde.rotation.x = -Math.PI / 2; onde.position.y = haut + 0.09; groupe.add(onde);
    territoires[id] = { groupe, onde, haut, teinte, rayon };
    labels.ajouter(id, NOMS[id], () => groupe.position.clone().add(new THREE.Vector3(0, haut + 1.3, 0)), premium);
  }

  // Liaisons métropole → territoires, avec particules qui voyagent
  const pk = parisKm(G.metropole.centre), km = LAYOUT.metropole[2] / G.metropole.rayonKm;
  const depart = new THREE.Vector3(LAYOUT.metropole[0] + pk[0] * km, 0.7, LAYOUT.metropole[1] - pk[1] * km);
  const voyageurs = [];
  for (const id of Object.keys(LAYOUT)) {
    if (id === "metropole" || !territoires[id]) continue;
    const fin = territoires[id].groupe.position.clone().setY(territoires[id].haut + 0.2);
    const milieu = depart.clone().lerp(fin, 0.5).setY(5 + depart.distanceTo(fin) * 0.18);
    const courbe = new THREE.QuadraticBezierCurve3(depart, milieu, fin);
    const ligne = new THREE.Line(new THREE.BufferGeometry().setFromPoints(courbe.getPoints(80)),
      new THREE.LineBasicMaterial({ color: territoires[id].teinte, transparent: true, opacity: 0.28, blending: ADD }));
    scene.add(ligne);
    for (let n = 0; n < 3; n++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), new THREE.MeshBasicMaterial({ color: territoires[id].teinte, transparent: true, blending: ADD }));
      scene.add(p); voyageurs.push({ p, courbe, t: Math.random(), v: 0.08 + Math.random() * 0.05 });
    }
  }
  // Poussière d'étoiles
  const nb = 500, pos = new Float32Array(nb * 3);
  for (let i = 0; i < nb; i++) { pos[i * 3] = (Math.random() - .5) * 80; pos[i * 3 + 1] = 2 + Math.random() * 18; pos[i * 3 + 2] = (Math.random() - .5) * 80; }
  const poussiere = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(pos, 3)),
    new THREE.PointsMaterial({ color: a2, size: 0.07, transparent: true, opacity: 0.6, blending: ADD }));
  scene.add(poussiere);

  // Survol et clic
  const ray = new THREE.Raycaster(), souris = new THREE.Vector2();
  let survol = null, choisi = null, vol = null;
  const viser = e => { const r = renderer.domElement.getBoundingClientRect(); souris.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(souris, camera); return ray.intersectObjects(cliquables)[0]?.object.userData.id || null; };
  renderer.domElement.addEventListener("pointermove", e => { survol = viser(e); renderer.domElement.style.cursor = survol ? "pointer" : "grab"; });
  let bas = null;
  renderer.domElement.addEventListener("pointerdown", e => { bas = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener("pointerup", e => {
    if (!bas || Math.hypot(e.clientX - bas[0], e.clientY - bas[1]) > 6) return;
    const id = viser(e); if (id) choisir(id);
  });
  function choisir(id) {
    choisi = id; const t = territoires[id]; if (!t) return;
    const cible = t.groupe.position.clone(), d = Math.max(7, t.rayon * 2.8);
    vol = { t: 0, de: controls.target.clone(), a: cible, pde: camera.position.clone(), pa: cible.clone().add(new THREE.Vector3(0, d * 1.05, d * 1.25)) };
    labels.choisir(id); options.choix?.(id);
  }
  function vueGenerale() { choisi = null; labels.choisir(null);
    vol = { t: 0, de: controls.target.clone(), a: new THREE.Vector3(0, 0, 2), pde: camera.position.clone(), pa: VUE.clone() }; }

  boucle((dt, temps) => {
    sol.material.uniforms.t.value = temps;
    for (const [id, t] of Object.entries(territoires)) {
      const s = 1 + ((temps * 0.6 + id.length * 0.13) % 1) * 2.6; t.onde.scale.setScalar(s); t.onde.material.opacity = 1 - (s - 1) / 2.6;
      const cible = id === survol || id === choisi ? 0.55 : 0.16;
      t.groupe.children.forEach(o => { if (o.isMesh && o.material.emissiveIntensity !== undefined) o.material.emissiveIntensity += (cible - o.material.emissiveIntensity) * 0.15; });
      t.groupe.position.y += ((id === choisi ? 0.35 : 0) - t.groupe.position.y) * 0.1;
    }
    for (const v of voyageurs) { v.t = (v.t + dt * v.v) % 1; v.p.position.copy(v.courbe.getPoint(v.t)); v.p.material.opacity = Math.sin(v.t * Math.PI); }
    poussiere.rotation.y += dt * 0.01;
    if (vol) { vol.t = Math.min(1, vol.t + dt * 0.9); const k = 1 - Math.pow(1 - vol.t, 3);
      controls.target.lerpVectors(vol.de, vol.a, k); camera.position.lerpVectors(vol.pde, vol.pa, k); if (vol.t >= 1) vol = null; }
  });
  return { choisir, vueGenerale, detruire };
}

/** Quartier d'un Cleaner : zone, opportunités par secteur, itinéraire vers la prochaine mission. */
export async function carteQuartier(boite, options = {}) {
  if (modeLeger(boite)) return quartier2D(boite, options);
  const THREE = await import("/assets/vendor/three.module.min.js");
  const C = clair(boite), ADD = C ? THREE.NormalBlending : THREE.AdditiveBlending;
  const { OrbitControls } = await import("/assets/vendor/OrbitControls.js");
  const a2 = new THREE.Color(couleur(boite, "--lt-a2", "#1AD934")), corail = new THREE.Color("#FA8C66");
  const a1 = new THREE.Color(couleur(boite, "--lt-a1", "#04BEE5"));   // turquoise : bâtiments et grille (16/12, moins monochrome)
  const { scene, camera, controls, boucle, detruire, labels } = base(THREE, OrbitControls, boite, { cible: options.cible || [0, 0, 0], pos: options.camera || [9, 11, 12], auto: true });
  scene.fog = new THREE.FogExp2(C ? 0xeef6f5 : 0x06121a, C ? 0.025 : 0.035);
  scene.add(new THREE.AmbientLight(C ? 0xffffff : 0xa9c4d0, C ? 0.95 : 0.5));
  const l = new THREE.DirectionalLight(0xffffff, C ? 1.6 : 1.1); l.position.set(10, 20, 6); scene.add(l);
  // Sol
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: C ? 0xe4efee : 0x06121a, roughness: 0.9 }));
  sol.rotation.x = -Math.PI / 2; scene.add(sol);
  const grille = new THREE.GridHelper(60, 60, a1.getHex(), a1.getHex()); grille.material.transparent = true; grille.material.opacity = 0.08; scene.add(grille);
  // Bâtiments (instanciés), rues tous les 3 îlots
  const n = 900, boite3 = new THREE.BoxGeometry(1, 1, 1); boite3.translate(0, 0.5, 0);
  const bat = new THREE.InstancedMesh(boite3, new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.25, roughness: 0.45, emissive: a1, emissiveIntensity: C ? 0.02 : 0.07 }), n);
  const bas = new THREE.Color(C ? 0xffffff : 0x0d2230), hautC = new THREE.Color(C ? 0x9fdcea : 0x2f5d6e), cc = new THREE.Color();
  const m4 = new THREE.Matrix4(); let i = 0; const graine = s => { const x = Math.sin(s * 12.9898) * 43758.5453; return x - Math.floor(x); };
  for (let gx = -15; gx <= 15 && i < n; gx++) for (let gz = -15; gz <= 15 && i < n; gz++) {
    if (gx % 4 === 0 || gz % 4 === 0) continue;
    const d = Math.hypot(gx, gz); if (d > 15) continue;
    const h = 0.3 + graine(gx * 31 + gz) * (d < 5 ? 2.6 : 1.4);
    m4.makeScale(0.78, h, 0.78).setPosition(gx, 0, gz); bat.setMatrixAt(i, m4); bat.setColorAt(i++, cc.copy(bas).lerp(hautC, Math.min(1, h / 2.6)));
  }
  bat.count = i; scene.add(bat);
  // Zone du Cleaner
  const zone = new THREE.Mesh(new THREE.CircleGeometry(7, 64), new THREE.MeshBasicMaterial({ color: a2, transparent: true, opacity: 0.08, blending: ADD, depthWrite: false }));
  zone.rotation.x = -Math.PI / 2; zone.position.y = 0.03; scene.add(zone);
  const bord = new THREE.Mesh(new THREE.RingGeometry(6.92, 7, 96), new THREE.MeshBasicMaterial({ color: a2, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
  bord.rotation.x = -Math.PI / 2; bord.position.y = 0.04; scene.add(bord);
  // Le Cleaner (épingle) et les opportunités (secteurs, sans adresse)
  const epingle = (c, x, z, h = 2.2) => {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const tete = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 24), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.8 }));
    tete.position.y = h; g.add(tete);
    const pointe = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.9, 24), tete.material); pointe.rotation.x = Math.PI; pointe.position.y = h - 0.6; g.add(pointe);
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 40), new THREE.MeshBasicMaterial({ color: c, transparent: true, blending: ADD, side: THREE.DoubleSide }));
    halo.rotation.x = -Math.PI / 2; halo.position.y = 0.06; g.add(halo); scene.add(g); return { g, halo, tete };
  };
  const moi = epingle(new THREE.Color(C ? "#0596C4" : "#ffffff"), 0, 0, 2.6);
  if (options.etiquetteMoi) labels.ajouter("moi", options.etiquetteMoi, () => moi.g.position.clone().setY(3.8));
  // Repères : options.reperes [[x, z, "corail"|"accent", texte]] ; par défaut, les opportunités d'un Cleaner (aperçu du back-office)
  const reperes = options.reperes || [[4.5, -3, "corail", "3 missions"], [-4.2, 2.6, "accent", "Demain 9 h"], [2.2, 5, "accent", "Vitres"]];
  const opps = reperes.map(([x, z, c, t]) => {
    const e = epingle(c === "corail" ? corail : a2, x, z); labels.ajouter(t, t, () => e.g.position.clone().setY(3.4)); return e; });
  // Itinéraire animé vers la prochaine mission
  const [fx, fz] = reperes.find(r => r[2] === "accent") || [-4.2, 2.6];   // l'itinéraire mène au premier repère « accent »
  const courbe = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.1, 0), new THREE.Vector3(0, 0.1, fz * .8), new THREE.Vector3(fx * .95, 0.1, fz * .8), new THREE.Vector3(fx, 0.1, fz)]);
  const tube = new THREE.Mesh(new THREE.TubeGeometry(courbe, 60, 0.07, 8), new THREE.MeshBasicMaterial({ color: a2, transparent: true, opacity: 0.9, blending: ADD }));
  scene.add(tube);
  const point = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), new THREE.MeshBasicMaterial({ color: C ? 0x0596c4 : 0xffffff })); scene.add(point);
  // Sans repère « accent » (aucune mission réelle à montrer) : pas d'itinéraire inventé.
  if (!reperes.some(r => r[2] === "accent")) { tube.visible = false; point.visible = false; }
  // Radar (espace Cleaner) : secteur lumineux qui balaie la zone
  let radar = null;
  if (options.balayage) {
    radar = new THREE.Mesh(new THREE.CircleGeometry(7, 48, 0, Math.PI / 3), new THREE.MeshBasicMaterial({ color: a2, transparent: true, opacity: 0.22, blending: ADD, depthWrite: false, side: THREE.DoubleSide }));
    radar.rotation.x = -Math.PI / 2; radar.position.y = 0.05; scene.add(radar);
  }
  let tt = 0;
  boucle((dt, temps) => {
    [moi, ...opps].forEach((e, k) => { const s = 1 + ((temps * 0.7 + k * 0.3) % 1) * 2.4; e.halo.scale.setScalar(s); e.halo.material.opacity = 1 - (s - 1) / 2.4;
      e.tete.position.y = (k ? 2.2 : 2.6) + Math.sin(temps * 2 + k) * 0.12; });
    tt = (tt + dt * 0.25) % 1; point.position.copy(courbe.getPoint(tt));
    bord.material.opacity = 0.55 + Math.sin(temps * 2) * 0.25;
    if (radar) radar.rotation.z = -temps * 1.1;
  });
  return { detruire };
}

/* ---------------------------------------------------------------- socle commun : rendu, caméra, commandes, étiquettes, boucle */
function base(THREE, OrbitControls, boite, { cible, pos, auto = false }) {
  boite.style.position = boite.style.position || "relative";
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:grab";
  renderer.domElement.setAttribute("aria-label", "Carte en 3D : glisser pour tourner, pincer ou molette pour zoomer, toucher un lieu pour le choisir");
  renderer.domElement.setAttribute("role", "img");
  boite.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400); camera.position.set(...pos);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...cible); controls.enableDamping = true; controls.dampingFactor = 0.08; controls.maxPolarAngle = Math.PI * 0.44; controls.minDistance = 3; controls.maxDistance = 130;
  controls.enablePan = false; controls.autoRotate = auto; controls.autoRotateSpeed = 0.5;
  const calque = document.createElement("div"); calque.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden"; renderer.domElement.after(calque);
  const etiquettes = [];
  const labels = {
    ajouter(id, texte, ou, premium = false) {
      const d = document.createElement("div"); d.className = "lt-etiquette-3d" + (premium ? " premium" : ""); d.textContent = texte; calque.appendChild(d); etiquettes.push({ id, d, ou });
    },
    choisir(id) { etiquettes.forEach(e => e.d.classList.toggle("choisie", e.id === id)); },
  };
  const taille = () => { const w = boite.clientWidth, h = boite.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / Math.max(h, 1); camera.updateProjectionMatrix(); };
  const ro = new ResizeObserver(taille); ro.observe(boite); taille();
  let visible = true, fin = false, avant = performance.now(), etapes = [];
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(boite);
  const v = new THREE.Vector3();
  function tour(t) {
    if (fin) return; requestAnimationFrame(tour);
    if (!visible || document.hidden) { avant = t; return; }
    const dt = Math.max(0, Math.min(0.05, (t - avant) / 1000)); avant = t;
    etapes.forEach(f => f(dt, t / 1000)); controls.update(); renderer.render(scene, camera);
    const w = boite.clientWidth, h = boite.clientHeight;
    for (const e of etiquettes) { v.copy(e.ou()).project(camera); e.d.style.transform = `translate(-50%,-100%) translate(${(v.x * .5 + .5) * w}px,${(-v.y * .5 + .5) * h}px)`; e.d.style.opacity = v.z < 1 ? "" : "0"; }
  }
  requestAnimationFrame(tour);
  return { scene, camera, renderer, controls, labels, boucle: f => etapes.push(f),
    detruire: () => { fin = true; ro.disconnect(); io.disconnect(); controls.dispose(); renderer.dispose(); renderer.domElement.remove(); calque.remove(); } };
}

/* ---------------------------------------------------------------- versions 2D (mode léger) */
function carte2D(boite, G, options) {
  const ns = "http://www.w3.org/2000/svg";
  const chemins = Object.entries(LAYOUT).map(([id, [x, z, r]]) => {
    const t = G[id]; if (!t) return ""; const k = r / t.rayonKm;
    const d = t.anneaux.map(a => "M" + a.map(([px, py]) => `${(x + px * k).toFixed(2)} ${(z - py * k).toFixed(2)}`).join("L") + "Z").join("");
    return `<path d="${d}" data-id="${id}" class="${(options.premium || []).includes(id) ? "premium" : ""}" tabindex="0" role="button" aria-label="${NOMS[id]}"></path>`;
  }).join("");
  const fond = document.createElement("div"); fond.style.cssText = "position:absolute;inset:0;padding:20px 20px 60px";
  fond.innerHTML = `<svg xmlns="${ns}" viewBox="-18 -11 36 23" class="lt-carte-2d">${chemins}</svg>`; boite.prepend(fond);
  fond.querySelectorAll("[data-id]").forEach(p => { const go = () => options.choix?.(p.dataset.id); p.onclick = go; p.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } }; });
  return { choisir: () => {}, vueGenerale: () => {}, detruire: () => fond.remove() };
}
function quartier2D(boite) {
  const fond = document.createElement("div"); fond.style.cssText = "position:absolute;inset:0";
  fond.innerHTML = `<svg viewBox="0 0 100 60" class="lt-carte-2d" role="img" aria-label="Votre secteur"><circle cx="50" cy="30" r="22" class="zone"></circle><circle cx="50" cy="30" r="2.4" fill="#fff"></circle>
    <circle cx="66" cy="20" r="2" fill="#FA8C66"></circle><circle cx="34" cy="40" r="2" class="opp"></circle><circle cx="58" cy="46" r="2" class="opp"></circle></svg>`;
  boite.prepend(fond);
  return { detruire: () => fond.remove() };
}

/* ---------------------------------------------------------------- Hôtel en 3D (espace Hôtellerie, nouveau design, 16/12/2026)
 * Un bâtiment de verre en coupe : 3 étages de 6 chambres, chacune allumée selon son état (à préparer, en cours, terminée),
 * des Cleaners lumineux qui glissent dans les couloirs vers la chambre en cours, un balayage holographique qui monte et descend.
 * etats : tableau de 18 valeurs "prep" | "cours" | "fini" ; renvoie { etat(i, e), detruire() }. Mode léger : null (l'appelant garde ses tuiles). */
export async function hotel3D(boite, { etats = [], numeros = [] } = {}) {
  if (modeLeger(boite)) return null;
  const THREE = await import("/assets/vendor/three.module.min.js");
  const C = clair(boite), ADD = C ? THREE.NormalBlending : THREE.AdditiveBlending;
  const { OrbitControls } = await import("/assets/vendor/OrbitControls.js");
  const { scene, camera, controls, boucle, detruire, labels } = base(THREE, OrbitControls, boite, { cible: [0, 2.6, 0], pos: [7.5, 6, 10], auto: true });
  controls.autoRotateSpeed = 0.35; controls.maxPolarAngle = Math.PI * 0.48;
  scene.fog = new THREE.FogExp2(C ? 0xeef6f5 : 0x04101a, C ? 0.02 : 0.03);
  scene.add(new THREE.AmbientLight(C ? 0xffffff : 0x88bbcc, C ? 1.0 : 0.6));
  const l = new THREE.DirectionalLight(0xffffff, 0.9); l.position.set(6, 14, 8); scene.add(l);
  const COUL = { prep: new THREE.Color("#F5C451"), cours: new THREE.Color("#04BEE5"), fini: new THREE.Color("#0DC88D") };
  // Sol : grille lumineuse et ombre portée
  const grille = new THREE.GridHelper(40, 40, C ? 0x0596c4 : 0x04bee5, C ? 0x0596c4 : 0x04bee5); grille.material.transparent = true; grille.material.opacity = C ? 0.14 : 0.1; scene.add(grille);
  const socle = new THREE.Mesh(new THREE.BoxGeometry(13.4, 0.2, 3.6), new THREE.MeshStandardMaterial({ color: C ? 0xdcebee : 0x0a2230, metalness: C ? 0.1 : 0.4, roughness: C ? 0.6 : 0.4 }));
  socle.position.y = 0.1; scene.add(socle);
  // Chambres : boîtes de verre teinté + arêtes lumineuses
  const W = 2, H = 1.25, D = 2.4, chambres = [];
  for (let e = 0; e < 3; e++) for (let c = 0; c < 6; c++) {
    const i = e * 6 + c, et = etats[i] || "prep";
    const mat = new THREE.MeshStandardMaterial({ color: C ? 0xffffff : 0x0b2a36, emissive: COUL[et], emissiveIntensity: 0.35, transparent: true, opacity: C ? 0.7 : 0.55, metalness: 0.2, roughness: 0.15 });
    const boiteCh = new THREE.Mesh(new THREE.BoxGeometry(W * 0.92, H * 0.88, D), mat);
    const x = (c - 2.5) * W, y = 0.2 + H / 2 + e * H; boiteCh.position.set(x, y, 0); scene.add(boiteCh);
    const aretes = new THREE.LineSegments(new THREE.EdgesGeometry(boiteCh.geometry), new THREE.LineBasicMaterial({ color: COUL[et], transparent: true, opacity: 0.9, blending: ADD }));
    aretes.position.copy(boiteCh.position); scene.add(aretes);
    chambres.push({ boiteCh, aretes, et, flash: 0, x, y });
    if (numeros[i]) labels.ajouter(`ch${i}`, String(numeros[i]), () => new THREE.Vector3(x, y + H * 0.15, D / 2 + 0.05));
  }
  // Couloirs (devant les chambres) et Cleaners lumineux
  for (let e = 0; e < 3; e++) {
    const couloir = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.04, 0.5), new THREE.MeshBasicMaterial({ color: 0x04bee5, transparent: true, opacity: 0.18 }));
    couloir.position.set(0, 0.22 + e * H, D / 2 + 0.45); scene.add(couloir);
  }
  const cleaners = [0, 1, 2].map(e => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 16), new THREE.MeshBasicMaterial({ color: C ? 0x0b2f33 : 0xffffff }));
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 16), new THREE.MeshBasicMaterial({ color: 0x1ad934, transparent: true, opacity: 0.35, blending: ADD }));
    s.add(halo); s.position.set(-6, 0.45 + e * H, D / 2 + 0.45); scene.add(s); return { s, e, cible: -6 };
  });
  // Balayage holographique
  const scan = new THREE.Mesh(new THREE.PlaneGeometry(13, 3.2), new THREE.MeshBasicMaterial({ color: 0x04bee5, transparent: true, opacity: 0.12, side: THREE.DoubleSide, blending: ADD, depthWrite: false }));
  scan.rotation.x = -Math.PI / 2; scene.add(scan);
  const bordScan = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-6.5, -1.6], [6.5, -1.6], [6.5, 1.6], [-6.5, 1.6]].map(([x, z]) => new THREE.Vector3(x, 0, z))),
    new THREE.LineBasicMaterial({ color: C ? 0x0596c4 : 0x7fe3f7, transparent: true, opacity: 0.8 }));
  scan.add(bordScan); bordScan.rotation.x = Math.PI / 2;
  boucle((dt, t) => {
    scan.position.y = 0.3 + (Math.sin(t * 0.7) * 0.5 + 0.5) * 3.7;
    chambres.forEach(ch => {
      const c = COUL[ch.et], pulse = ch.et === "cours" ? 0.35 + Math.sin(t * 3 + ch.x) * 0.2 : 0.3;
      ch.boiteCh.material.emissive.lerp(c, 0.1); ch.aretes.material.color.lerp(c, 0.1);
      ch.flash = Math.max(0, ch.flash - dt * 1.5);
      ch.boiteCh.material.emissiveIntensity = pulse + ch.flash * 1.2 + (Math.abs(scan.position.y - ch.y) < 0.4 ? 0.35 : 0);
    });
    cleaners.forEach(k => {
      const enCours = chambres.filter((ch, i) => Math.floor(i / 6) === k.e && ch.et === "cours");
      if (enCours.length) k.cible = enCours[0].x;
      k.s.position.x += (k.cible - k.s.position.x) * Math.min(1, dt * 1.6);
    });
  });
  return {
    etat(i, e) { const ch = chambres[i]; if (!ch) return; ch.et = e; ch.flash = 1; },
    detruire,
  };
}

/* ---------------------------------------------------------------- Jumeau numérique d'un logement (Mes logements, nouveau design, 16/12/2026)
 * Plan 3D schématique construit avec les VRAIES pièces du logement (celles des photos témoins : séjour, cuisine, chambres, salles de bain…)
 * et sa vraie surface. Sol de chaque pièce : vert si sa photo de référence est faite, or sinon. Clic sur une pièce : options.choisir(id).
 * Réalité augmentée (WebXR) quand le téléphone le permet : le plan se pose devant soi, à l'échelle d'une maquette.
 * pieces : [{ id, nom, pris }] ; surface en m². Renvoie { ar: bool, lancerAR(), detruire() } ou null en mode léger. */
const POIDS_PIECE = [[/s[ée]jour|salon|living|pi[eè]ce de vie/i, 3], [/cuisine/i, 1.5], [/chambre/i, 2], [/salle de bain|salle d'eau|sdb|douche/i, 1], [/wc|toilette/i, .55], [/entr[ée]e|couloir/i, .8]];
export async function jumeau3D(boite, { pieces = [], surface = 50, choisir } = {}) {
  if (modeLeger(boite) || !pieces.length) return null;
  const THREE = await import("/assets/vendor/three.module.min.js");
  const C = clair(boite), ADD = C ? THREE.NormalBlending : THREE.AdditiveBlending;
  const { OrbitControls } = await import("/assets/vendor/OrbitControls.js");
  const S = Math.max(15, Math.min(400, Number(surface) || 50));
  const { scene, camera, controls, renderer, boucle, detruire, labels } = base(THREE, OrbitControls, boite, { cible: [0, 0, 0], pos: [0, Math.sqrt(S) * .78, Math.sqrt(S) * .82], auto: true });
  controls.autoRotateSpeed = 0.4;
  // Écran étroit (téléphone) : on recule pour voir tout le logement
  const aspect = boite.clientWidth / Math.max(1, boite.clientHeight), Lm = Math.sqrt(S * 1.5);
  const hfov = 2 * Math.atan(Math.tan(camera.fov * Math.PI / 360) * aspect), d = Math.max(Lm * .62 / Math.tan(hfov / 2), Lm * .9);
  camera.position.set(0, 1, .62).normalize().multiplyScalar(d * 1.32);   // cadrage : tout le logement tient dans l'écran, même étroit
  scene.fog = new THREE.FogExp2(C ? 0xeef6f5 : 0x04101a, 0.25 / d);
  scene.add(new THREE.AmbientLight(0xffffff, C ? 1.0 : 0.6));
  const dl = new THREE.DirectionalLight(0xffffff, 1.1); dl.position.set(8, 18, 10); scene.add(dl);
  const maquette = new THREE.Group(); scene.add(maquette);
  // Répartition : surfaces proportionnelles au type de pièce, rangées remplies puis étirées à la même largeur (schéma, pas un relevé)
  const poids = p => (POIDS_PIECE.find(([r]) => r.test(p.nom)) || [0, 1])[1];
  const total = pieces.reduce((t, p) => t + poids(p), 0), L = Math.sqrt(S * 1.5), P = Math.sqrt(S) / 1.55;
  const rangees = []; let r = [], larg = 0;
  [...pieces].sort((a, b) => poids(b) - poids(a)).forEach(p => { const a = S * poids(p) / total, w = a / P; if (larg + w > L * 1.08 && r.length) { rangees.push([r, larg]); r = []; larg = 0; } r.push([p, w]); larg += w; });
  if (r.length) rangees.push([r, larg]);
  // Chaque rangée a la profondeur que demande sa surface : une rangée de petites pièces (salle de bain, entrée) reste étroite
  const H = 1.3, OR = new THREE.Color("#F5C451"), VERT = new THREE.Color("#0DC88D"), sols = [];
  const aire = p => S * poids(p) / total, profTotale = rangees.reduce((t, [liste]) => t + liste.reduce((u, [p]) => u + aire(p), 0) / L, 0);
  let zc = -profTotale / 2;
  rangees.forEach(([liste]) => {
    const prof = liste.reduce((u, [p]) => u + aire(p), 0) / L, z = zc + prof / 2; zc += prof;
    let x = -L / 2;
    liste.forEach(([p]) => {
      const lw = aire(p) / prof, cx = x + lw / 2; x += lw;
      const coul = p.pris ? VERT : OR;
      const sol = new THREE.Mesh(new THREE.BoxGeometry(lw - .12, .08, prof - .12), new THREE.MeshStandardMaterial({ color: C ? coul.clone().lerp(new THREE.Color(0xffffff), .35) : 0x0b2a36, emissive: coul, emissiveIntensity: C ? .25 : .5, transparent: true, opacity: .95 }));
      sol.position.set(cx, .04, z); sol.userData = { id: p.id, coul }; maquette.add(sol); sols.push(sol);
      const murs = new THREE.Mesh(new THREE.BoxGeometry(lw - .12, H, prof - .12), new THREE.MeshStandardMaterial({ color: C ? 0xdff2f6 : 0x0b2a36, transparent: true, opacity: C ? .16 : .12, depthWrite: false }));
      murs.position.set(cx, H / 2, z); maquette.add(murs);
      const aretes = new THREE.LineSegments(new THREE.EdgesGeometry(murs.geometry), new THREE.LineBasicMaterial({ color: C ? 0x0596c4 : 0x7fe3f7, transparent: true, opacity: .85 }));
      aretes.position.copy(murs.position); maquette.add(aretes);
      const ou = new THREE.Vector3(cx, .15, z);   // étiquette posée au sol, au centre de la pièce (bordure or : photo à faire)
      labels.ajouter(p.id, p.nom, () => ou.clone().applyMatrix4(maquette.matrixWorld), !p.pris);
    });
  });
  const profond = profTotale / rangees.length;
  // Balayage lumineux qui traverse le logement
  const scan = new THREE.Mesh(new THREE.PlaneGeometry(.06, profond * rangees.length + .4), new THREE.MeshBasicMaterial({ color: 0x04bee5, transparent: true, opacity: .55, blending: ADD, depthWrite: false }));
  scan.rotation.x = -Math.PI / 2; scan.scale.y = 1; scan.position.y = .1; const scanMur = new THREE.Mesh(new THREE.PlaneGeometry(profond * rangees.length + .4, H), new THREE.MeshBasicMaterial({ color: 0x04bee5, transparent: true, opacity: .12, blending: ADD, depthWrite: false, side: THREE.DoubleSide }));
  scanMur.rotation.y = Math.PI / 2; scanMur.position.y = H / 2; maquette.add(scan, scanMur);
  boucle((dt, t) => {
    const x = -L / 2 + ((t * .18) % 1) * L; scan.position.x = x; scanMur.position.x = x;
    sols.forEach((s, i) => { s.material.emissiveIntensity = (C ? .3 : .45) + Math.max(0, .45 - Math.abs(s.position.x - x)) * .9 + Math.sin(t * 2 + i) * .03; });
  });
  // Clic sur une pièce
  const ray = new THREE.Raycaster(), m = new THREE.Vector2(); let bas = null;
  renderer.domElement.addEventListener("pointerdown", e => { bas = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener("pointerup", e => {
    if (!bas || Math.hypot(e.clientX - bas[0], e.clientY - bas[1]) > 6) return;
    const r2 = renderer.domElement.getBoundingClientRect(); m.set((e.clientX - r2.left) / r2.width * 2 - 1, -(e.clientY - r2.top) / r2.height * 2 + 1);
    ray.setFromCamera(m, camera); const h = ray.intersectObjects(sols)[0]; if (h) { labels.choisir(h.object.userData.id); choisir?.(h.object.userData.id); }
  });
  // Réalité augmentée : maquette au 1/40e posée à 60 cm devant le téléphone
  const ar = matchMedia("(pointer: coarse)").matches && !!(navigator.xr && await navigator.xr.isSessionSupported?.("immersive-ar").catch(() => false));
  async function lancerAR() {
    const session = await navigator.xr.requestSession("immersive-ar", { optionalFeatures: ["local-floor"] });
    renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType("local"); await renderer.xr.setSession(session);
    const avant = { s: maquette.scale.clone(), p: maquette.position.clone() };
    maquette.scale.setScalar(1 / 40); maquette.position.set(0, -.35, -.6); scene.fog = null; controls.enabled = false;
    renderer.setAnimationLoop(() => renderer.render(scene, camera));
    session.addEventListener("end", () => { renderer.setAnimationLoop(null); renderer.xr.enabled = false; maquette.scale.copy(avant.s); maquette.position.copy(avant.p); controls.enabled = true; });
  }
  return { ar, lancerAR, detruire };
}

/* ---------------------------------------------------------------- Étage d'hôtel en 3D (espace connecté Hôtel > Pilotage > Plan, nouveau design, 16/12/2026)
 * Les VRAIES chambres de l'étage affiché, de part et d'autre du couloir, chacune à la couleur de son état réel (celle des tuiles du plan),
 * les autres étages en dalles de verre au-dessus et au-dessous. Clic sur une chambre : options.choisir(id).
 * rangees : [[{ id, code, couleur }], [{...}]] (côté gauche, côté droit) ; etages : nombre total ; rang : rang de l'étage affiché (0 = bas). */
export async function etage3D(boite, { rangees = [[], []], etages = 1, rang = 0, choisir } = {}) {
  if (modeLeger(boite)) return null;
  const THREE = await import("/assets/vendor/three.module.min.js");
  const C = clair(boite), ADD = C ? THREE.NormalBlending : THREE.AdditiveBlending;
  const { OrbitControls } = await import("/assets/vendor/OrbitControls.js");
  const n = Math.max(1, ...rangees.map(r => r.length)), L = n * 1.3, HE = 1.4;
  const { scene, camera, controls, renderer, boucle, detruire, labels } = base(THREE, OrbitControls, boite, { cible: [0, rang * HE + .5, 0], pos: [L * .42, rang * HE + L * .33 + 2.2, L * .5 + 2.6], auto: true });
  controls.autoRotateSpeed = 0.3;
  scene.fog = new THREE.FogExp2(C ? 0xeef6f5 : 0x04101a, 0.02);
  scene.add(new THREE.AmbientLight(0xffffff, C ? 1 : .6)); const dl = new THREE.DirectionalLight(0xffffff, 1); dl.position.set(6, 14, 8); scene.add(dl);
  // Dalles des étages (verre), l'étage affiché plus lumineux
  for (let k = 0; k < etages; k++) {
    const dalle = new THREE.Mesh(new THREE.BoxGeometry(L + .8, .08, 4.6), new THREE.MeshStandardMaterial({ color: C ? 0xdcebee : 0x0a2230, transparent: true, opacity: k === rang ? .95 : .25, depthWrite: k === rang }));
    dalle.position.y = k * HE; scene.add(dalle);
    if (k !== rang) { const bord = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(L + .8, HE * .9, 4.6)), new THREE.LineBasicMaterial({ color: C ? 0x0596c4 : 0x7fe3f7, transparent: true, opacity: .18 })); bord.position.y = k * HE + HE * .45; scene.add(bord); }
  }
  // Couloir lumineux et chambres
  const couloir = new THREE.Mesh(new THREE.PlaneGeometry(L, .7), new THREE.MeshBasicMaterial({ color: 0x04bee5, transparent: true, opacity: .25, blending: ADD, depthWrite: false }));
  couloir.rotation.x = -Math.PI / 2; couloir.position.y = rang * HE + .06; scene.add(couloir);
  const boites = [];
  rangees.forEach((r, cote) => r.forEach((u, i) => {
    const coul = new THREE.Color(u.couleur || "#04BEE5");
    const mat = new THREE.MeshStandardMaterial({ color: C ? coul.clone().lerp(new THREE.Color(0xffffff), .3) : 0x0b2a36, emissive: coul, emissiveIntensity: C ? .3 : .5, transparent: true, opacity: .8 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.15, .9, 1.7), mat);
    b.position.set(-L / 2 + .65 + i * 1.3, rang * HE + .5, cote ? 1.25 : -1.25); b.userData = { id: u.id }; scene.add(b); boites.push(b);
    const ar = new THREE.LineSegments(new THREE.EdgesGeometry(b.geometry), new THREE.LineBasicMaterial({ color: C ? 0x0596c4 : 0x7fe3f7, transparent: true, opacity: .8 })); ar.position.copy(b.position); scene.add(ar);
    const ou = b.position.clone().add(new THREE.Vector3(0, .62, 0)); labels.ajouter(u.id, u.code, () => ou);
  }));
  const scan = new THREE.Mesh(new THREE.PlaneGeometry(L + .8, 4.6), new THREE.MeshBasicMaterial({ color: 0x04bee5, transparent: true, opacity: .1, blending: ADD, depthWrite: false, side: THREE.DoubleSide }));
  scan.rotation.x = -Math.PI / 2; scene.add(scan);
  boucle((dt, t) => { scan.position.y = rang * HE + .1 + (Math.sin(t * 1.2) * .5 + .5) * 1; boites.forEach((b, i) => { b.material.emissiveIntensity = (C ? .28 : .45) + Math.sin(t * 2 + i * .7) * .06; }); });
  const ray = new THREE.Raycaster(), m = new THREE.Vector2(); let bas = null;
  renderer.domElement.addEventListener("pointerdown", e => { bas = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener("pointerup", e => { if (!bas || Math.hypot(e.clientX - bas[0], e.clientY - bas[1]) > 6) return;
    const r2 = renderer.domElement.getBoundingClientRect(); m.set((e.clientX - r2.left) / r2.width * 2 - 1, -(e.clientY - r2.top) / r2.height * 2 + 1);
    ray.setFromCamera(m, camera); const h = ray.intersectObjects(boites)[0]; if (h) { labels.choisir(h.object.userData.id); choisir?.(h.object.userData.id); } });
  return { detruire };
}
