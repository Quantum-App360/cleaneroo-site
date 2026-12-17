// Signature îles (17/12/2026) : l'espace premium des villas et des conciergeries d'outre-mer, Saint-Barth en tête.
// En APERÇU : visible seulement par la gestion et les testeurs (signature_visible, outils/base-signature.sql).
// Réunit : la carte holographique de l'île, les villas, les rotations entre deux séjours (calendriers déjà importés),
// les arrivées par avion (fonction vol-suivi), la veille climatique (météo MET Norway + mode cyclone),
// les accès sans clé (fonction serrure-code) et la charge de la haute saison.
// Tout ce qui est affiché est une aide à la décision : Cleaneroo ne garantit ni un horaire de vol, ni la météo, ni un résultat.
import { supabase, synchroniserBiens, lireCalendrier, enregistrerBien, session } from "./donnees.js";
import { REGLES } from "./regles.js";
import { esc } from "./commun.js";
import { tr, traduire, LOCALE } from "./langue.js";

const S = REGLES.SIGNATURE;
// Centres approximatifs des territoires (pour la météo d'une villa sans position enregistrée).
const CENTRES = { "97133": [17.90, -62.83], "97150": [18.07, -63.06], "971": [16.25, -61.58], "972": [14.64, -61.02],
  "973": [4.94, -52.33], "974": [-21.11, 55.53], "976": [-12.78, 45.23] };
export const territoireDe = cp => [...REGLES.OUTRE_MER].sort((a, b) => b.cp.length - a.cp.length).find(t => String(cp || "").startsWith(t.cp)) || null;
const centreDe = cp => { cp = String(cp || ""); const k = Object.keys(CENTRES).sort((a, b) => b.length - a.length).find(c => cp.startsWith(c)); return k ? CENTRES[k] : null; };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const jourDe = s => { const [a, m, j] = s.split("-").map(Number); return new Date(a, m - 1, j); };
const ecart = (a, b) => Math.round((jourDe(b) - jourDe(a)) / 864e5);
const joli = s => jourDe(s).toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short" });
const heureLocale = (utc, cp) => { const t = territoireDe(cp); return utc ? new Date(utc).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit", timeZone: t?.fuseau || "Europe/Paris" }) : ""; };
const nomVilla = v => v.nom || v.rue || "";

// Villas d'exemple, affichées seulement quand le compte n'a encore aucun logement d'outre-mer (étiquetées « Exemple »).
function exemples(aujourdhui) {
  const j = n => iso(new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate() + n));
  const v = (id, nom, x, y, sejours) => ({ id, nom, codePostal: "97133", ville: "Saint-Barthélemy", exemple: true, x, y,
    sejours: sejours.map(([a, b]) => ({ debut: j(a), fin: j(b) })) });
  return [v("ex-1", "Villa Exemple Corossol", 30, 42, [[-3, 2], [3, 9], [10, 16]]),
    v("ex-2", "Villa Exemple Lorient", 62, 38, [[-12, -9]]),
    v("ex-3", "Villa Exemple Gouverneur", 52, 66, [[0, 4], [4, 11], [13, 20]])];
}

/** État d'une villa aujourd'hui, à partir de ses séjours (calendrier de location). */
export function etatVilla(sejours, aujourdhui = new Date()) {
  const a = iso(aujourdhui), tri = [...sejours].sort((x, y) => x.debut.localeCompare(y.debut));
  const encours = tri.find(s => s.debut <= a && s.fin > a), depart = tri.find(s => s.fin === a), arrivee = tri.find(s => s.debut === a);
  const passes = tri.filter(s => s.fin <= a), prochain = tri.find(s => s.debut > a);
  if (depart) return { code: "rotation", texte: arrivee ? "Rotation aujourd'hui : départ et arrivée" : "Départ aujourd'hui : ménage à prévoir", ferme: 0, prochain };
  if (encours) return { code: "occupee", texte: "Voyageurs sur place", ferme: 0, prochain };
  const ferme = passes.length ? ecart(passes[passes.length - 1].fin, a) : null;
  return { code: "fermee", texte: ferme === null ? "Aucun séjour connu" : ferme > 1 ? "Fermée depuis {n} jours" : "Fermée depuis 1 jour", ferme, prochain };
}

/** Rotations (fins de séjour) dans l'horizon donné, triées par jour. */
export function rotations(villas, aujourdhui = new Date(), horizon = S.HORIZON_JOURS) {
  const a = iso(aujourdhui), fin = iso(new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate() + horizon));
  return villas.flatMap(v => v.sejours.filter(s => s.fin >= a && s.fin <= fin).map(s => ({ villa: v, jour: s.fin,
    enchainement: v.sejours.some(x => x !== s && x.debut === s.fin) }))).sort((x, y) => x.jour.localeCompare(y.jour));
}

/** Charge par semaine (nombre de rotations), sur N semaines à partir du lundi de la semaine en cours. */
export function chargeSemaines(villas, aujourdhui = new Date(), n = S.SEMAINES_SAISON) {
  const lundi = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate() - ((aujourdhui.getDay() + 6) % 7));
  return Array.from({ length: n }, (_, k) => {
    const d = iso(new Date(lundi.getFullYear(), lundi.getMonth(), lundi.getDate() + 7 * k)), f = iso(new Date(lundi.getFullYear(), lundi.getMonth(), lundi.getDate() + 7 * k + 7));
    return { debut: d, n: villas.reduce((t, v) => t + v.sejours.filter(s => s.fin >= d && s.fin < f).length, 0) };
  });
}

/** Aération conseillée : villa fermée depuis assez longtemps et humidité moyenne prévue (3 jours) élevée. */
export function aerationConseillee(etat, meteo) {
  const h = (meteo?.jours || []).slice(0, 3).map(j => j.humidite).filter(Number.isFinite);
  const moyenne = h.length ? Math.round(h.reduce((a, b) => a + b, 0) / h.length) : null;
  return { moyenne, conseil: moyenne !== null && etat.code === "fermee" && (etat.ferme ?? 0) >= S.VILLA_FERMEE_JOURS && moyenne >= S.HUMIDITE_ALERTE_PCT };
}

// Île holographique : contours topographiques dorés, lagon vivant, anneau de balayage, villas en points lumineux.
function ile(villas, nom) {
  const base = [[12, 52], [20, 36], [34, 28], [46, 33], [58, 24], [74, 27], [86, 40], [84, 55], [72, 64], [60, 74], [44, 72], [30, 66], [18, 62]];
  const chemin = f => { const p = base.map(([x, y]) => [50 + (x - 50) * f, 50 + (y - 50) * f]), n = p.length;
    const mi = i => { const q = p[i % n], r = p[(i + 1) % n]; return `${((q[0] + r[0]) / 2).toFixed(1)},${((q[1] + r[1]) / 2).toFixed(1)}`; };
    return `M${mi(0)} ` + Array.from({ length: n }, (_, k) => `Q${p[(k + 1) % n][0].toFixed(1)},${p[(k + 1) % n][1].toFixed(1)} ${mi(k + 1)}`).join(" ") + "Z"; };
  const niveaux = [1, .82, .64, .47, .31, .17];
  return `<svg class="sig-ile" viewBox="0 0 100 100" role="img" aria-label="${esc(tr("Carte de l'île et de vos villas"))}">
    <defs><radialGradient id="sigLagon" cx="50%" cy="52%" r="60%"><stop offset="0" stop-color="#2FD3C6" stop-opacity=".55"/><stop offset=".55" stop-color="#0E6E7A" stop-opacity=".25"/><stop offset="1" stop-color="#041319" stop-opacity="0"/></radialGradient>
    <linearGradient id="sigOr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F6DFA4"/><stop offset="1" stop-color="#C9973F"/></linearGradient></defs>
    <ellipse cx="50" cy="52" rx="49" ry="40" fill="url(#sigLagon)"/>
    ${[44, 38, 32].map((r, i) => `<ellipse class="sig-vague" style="--d:${i * 1.6}s" cx="50" cy="51" rx="${r + 6}" ry="${r - 2}" fill="none" stroke="#2FD3C6" stroke-width=".18"/>`).join("")}
    ${niveaux.map((f, i) => `<path d="${chemin(f)}" fill="${i === 0 ? "rgba(246,223,164,.06)" : "none"}" stroke="url(#sigOr)" stroke-width="${i === 0 ? .55 : .28}" opacity="${(1 - i * .12).toFixed(2)}"/>`).join("")}
    <g class="sig-balayage"><path d="M50 50 L50 6 A44 44 0 0 1 81 19 Z" fill="url(#sigOr)" opacity=".10"/><line x1="50" y1="50" x2="50" y2="6" stroke="#F6DFA4" stroke-width=".25"/></g>
    <circle cx="50" cy="50" r="44" fill="none" stroke="#F6DFA4" stroke-width=".15" stroke-dasharray=".6 1.4" opacity=".6"/>
    ${villas.map((v, i) => { const x = v.x ?? 28 + (i * 23) % 46, y = v.y ?? 38 + (i * 17) % 30;
      return `<g><circle cx="${x}" cy="${y}" r="3.2" fill="#F6DFA4" opacity=".18" class="sig-pouls" style="--d:${i * .4}s"/><circle cx="${x}" cy="${y}" r="1.1" fill="#FFF6DC"/>
        <text x="${x + 2.4}" y="${y - 1.8}" class="sig-etiquette">${esc(nomVilla(v).replace(/^Villa (Exemple )?/, ""))}</text></g>`; }).join("")}
    <text x="50" y="96" text-anchor="middle" class="sig-nom-ile">${esc(nom)}</text></svg>`;
}

function styles() {
  if (document.getElementById("styles-signature")) return;
  const s = document.createElement("style"); s.id = "styles-signature";
  s.textContent = `
  .sig{--nuit:#041319;--lagon:#2FD3C6;--or:#E8C27A;--or-clair:#F6DFA4;--sable:#F4E6CC;--ecume:#F8FBFA;
    background:radial-gradient(120% 80% at 70% -10%,#0B3B4A 0,transparent 55%),linear-gradient(180deg,var(--nuit),#020A0E 70%);color:var(--ecume);
    font-family:"Plus Jakarta Sans",system-ui,sans-serif;min-height:100vh;padding:0 0 80px;overflow:hidden}
  .sig a{color:var(--or-clair)}
  .sig-hero{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:24px;align-items:center;max-width:1180px;margin:0 auto;padding:56px 24px 24px}
  .sig-hero::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(0deg,transparent 0 3px,rgba(47,211,198,.025) 3px 4px);pointer-events:none}
  .sig-soleil{position:absolute;left:50%;bottom:-6%;width:min(1100px,120vw);height:46%;transform:translateX(-50%);pointer-events:none;background:radial-gradient(50% 60% at 50% 100%,rgba(246,200,120,.22),rgba(232,150,80,.08) 45%,transparent 70%)}
  .sig-soleil::after{content:"";position:absolute;left:8%;right:8%;bottom:0;height:1px;background:linear-gradient(90deg,transparent,rgba(246,223,164,.7),transparent);box-shadow:0 0 18px rgba(246,223,164,.6);animation:sigHorizon 7s ease-in-out infinite}
  @keyframes sigHorizon{0%,100%{opacity:.5}50%{opacity:1}}
  .sig-sur{color:var(--lagon);font-size:.95rem;margin:0 0 14px}
  .sig h1{font-weight:200;font-size:clamp(2.4rem,5.4vw,4.6rem);line-height:1.02;letter-spacing:-.03em;margin:0 0 18px;
    background:linear-gradient(100deg,var(--sable) 0,var(--or-clair) 40%,#fff 50%,var(--or) 60%,var(--sable) 100%);background-size:220% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:sigReflet 9s ease-in-out infinite}
  .sig-chapo{color:#BFD3D6;font-size:1.08rem;line-height:1.6;max-width:46ch;margin:0}
  .sig-ile{width:100%;height:auto;filter:drop-shadow(0 0 30px rgba(47,211,198,.18))}
  .sig-vague{animation:sigVague 6s ease-in-out infinite;animation-delay:var(--d);transform-origin:50% 51%}
  .sig-balayage{transform-origin:50px 50px;animation:sigTour 14s linear infinite}
  .sig-pouls{transform-box:fill-box;transform-origin:center;animation:sigPouls 2.8s ease-out infinite;animation-delay:var(--d)}
  .sig-etiquette{font-size:2.6px;fill:var(--sable)}
  .sig-nom-ile{font-size:3.4px;fill:var(--or-clair);letter-spacing:.4em;font-weight:300}
  .sig-mesures{display:flex;gap:24px;flex-wrap:wrap;margin-top:28px}
  .sig-mesure{max-width:16ch}
  .sig-mesure b{display:block;font-weight:200;font-size:2.2rem;color:var(--or-clair);line-height:1}
  .sig-mesure span{font-size:.85rem;color:#9FB8BC}
  .sig-corps{max-width:1180px;margin:0 auto;padding:0 24px;display:grid;gap:20px}
  .sig-sec{border:1px solid rgba(232,194,122,.18);border-radius:22px;padding:22px 22px 18px;background:linear-gradient(160deg,rgba(14,110,122,.10),rgba(4,19,25,.55));backdrop-filter:blur(6px)}
  .sig-sec h2{font-weight:300;font-size:1.45rem;letter-spacing:-.01em;margin:0 0 4px;color:var(--sable)}
  .sig-aide{color:#9FB8BC;margin:0 0 16px;font-size:.95rem;max-width:70ch}
  .sig-villas{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px}
  .sig-villa{position:relative;border-radius:16px;padding:16px;background:linear-gradient(150deg,rgba(246,223,164,.08),rgba(47,211,198,.05));border:1px solid rgba(246,223,164,.16);overflow:hidden}
  .sig-villa::after{content:"";position:absolute;inset:-40% -60%;background:linear-gradient(105deg,transparent 40%,rgba(255,246,220,.12) 50%,transparent 60%);transform:translateX(-60%);transition:transform 1.1s ease;pointer-events:none}
  .sig-villa:hover::after{transform:translateX(60%)}
  .sig-villa h3{margin:0 0 6px;font-weight:500;font-size:1.05rem;color:var(--ecume)}
  .sig-etat{display:inline-flex;align-items:center;gap:7px;font-size:.85rem;color:#CFE3E5}
  .sig-etat i{width:8px;height:8px;border-radius:50%;background:var(--lagon);box-shadow:0 0 10px var(--lagon)}
  .sig-etat.rotation i{background:var(--or);box-shadow:0 0 10px var(--or)} .sig-etat.fermee i{background:#7C8E92;box-shadow:none}
  .sig-ex{font-size:.72rem;color:var(--nuit);background:var(--or-clair);border-radius:99px;padding:2px 8px;margin-left:6px;vertical-align:2px}
  .sig-villa p{margin:8px 0 0;font-size:.86rem;color:#A9C0C3}
  .sig-frise{display:grid;gap:8px}
  .sig-rot{display:grid;grid-template-columns:130px 1fr auto;gap:12px;align-items:center;padding:10px 14px;border-radius:12px;background:rgba(4,19,25,.5);border-left:2px solid var(--or)}
  .sig-rot.serre{border-left-color:var(--lagon)} .sig-rot b{font-weight:500} .sig-rot small{color:#9FB8BC}
  .sig-barres{display:flex;align-items:flex-end;gap:8px;height:140px;padding-top:10px}
  .sig-barre{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:6px;font-size:.72rem;color:#9FB8BC}
  .sig-barre i{display:block;width:100%;border-radius:8px 8px 2px 2px;background:linear-gradient(180deg,var(--or-clair),rgba(201,151,63,.25));min-height:3px;transform-origin:bottom;animation:sigMonte 1.2s cubic-bezier(.2,.8,.2,1) both}
  .sig-barre.forte i{background:linear-gradient(180deg,#fff,var(--or));box-shadow:0 0 16px rgba(232,194,122,.45)}
  .sig-grille{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:20px}
  .sig-ligne{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid rgba(246,223,164,.10);font-size:.92rem}
  .sig-ligne:last-child{border-bottom:0}
  .sig-champ{display:flex;gap:8px} .sig-champ input,.sig select{background:rgba(4,19,25,.7);border:1px solid rgba(246,223,164,.25);color:var(--ecume);border-radius:10px;padding:8px 10px;font:inherit;min-width:0;width:auto}
  .sig-champ input{width:9ch}
  .sig-btn{background:linear-gradient(120deg,var(--or-clair),var(--or));color:#1E1503;border:0;border-radius:99px;padding:8px 14px;font:inherit;font-weight:600;cursor:pointer}
  .sig-btn:focus-visible,.sig select:focus-visible,.sig-champ input:focus-visible,.sig a:focus-visible{outline:2px solid var(--lagon);outline-offset:2px}
  .sig-alerte{border-radius:14px;padding:12px 14px;background:rgba(47,211,198,.08);border:1px solid rgba(47,211,198,.3);font-size:.92rem}
  .sig-alerte.rouge,.sig-alerte.violet{background:rgba(220,70,70,.14);border-color:rgba(255,120,120,.5)} .sig-alerte.orange{background:rgba(232,150,60,.12);border-color:rgba(232,150,60,.5)}
  .sig-deja{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
  .sig-deja div{padding:14px;border-radius:14px;background:rgba(246,223,164,.05);border:1px solid rgba(246,223,164,.12)} .sig-deja b{color:var(--or-clair);font-weight:500}
  .sig-deja p{margin:6px 0 0;font-size:.86rem;color:#A9C0C3}
  .sig-note{font-size:.8rem;color:#7F9A9E;margin:10px 0 0}
  .sig-or{color:var(--or-clair)}
  @keyframes sigReflet{0%,100%{background-position:100% 0}50%{background-position:0 0}}
  @keyframes sigVague{0%,100%{opacity:.15;transform:scale(1)}50%{opacity:.55;transform:scale(1.03)}}
  @keyframes sigTour{to{transform:rotate(360deg)}}
  @keyframes sigPouls{0%{transform:scale(.4);opacity:.6}100%{transform:scale(2.6);opacity:0}}
  @keyframes sigMonte{from{transform:scaleY(0)}}
  @media (max-width:820px){.sig-hero{grid-template-columns:1fr;padding-top:32px}.sig-rot{grid-template-columns:1fr}}
  @media (prefers-reduced-motion:reduce){.sig *{animation:none!important;transition:none!important}}`;
  document.head.appendChild(s);
}

/** Page #/signature. */
export async function pageSignature(vue) {
  styles();
  const { data: visible } = await supabase.rpc("signature_visible").then(r => r, () => ({ data: false }));
  if (!visible) {
    vue.innerHTML = `<div class="sig"><section class="sig-hero"><div><p class="sig-sur">${tr("Signature îles")}</p><h1>${tr("Bientôt disponible")}</h1>
      <p class="sig-chapo">${tr("L'espace des villas et des conciergeries d'outre-mer ouvre très bientôt.")}</p></div></section></div>`;
    return traduire(vue);
  }
  const aujourdhui = new Date();
  const s = await session();
  const biens = (await synchroniserBiens().catch(() => [])).filter(b => territoireDe(b.codePostal));
  let villas = [];
  for (const b of biens) {
    const sejours = [];
    for (const c of b.calendriers || []) {
      const r = await lireCalendrier(c.url).catch(() => null);
      (r?.evenements || []).filter(e => !e.bloque).forEach(e => sejours.push({ debut: e.debut, fin: e.fin }));
    }
    villas.push({ ...b, sejours });
  }
  const exemple = !villas.length;
  if (exemple) villas = exemples(aujourdhui);
  villas.forEach(v => { v.etat = etatVilla(v.sejours, aujourdhui); });
  const terr = territoireDe(villas[0].codePostal) || REGLES.OUTRE_MER.find(t => t.id === "saint-barthelemy");
  const rot = rotations(villas, aujourdhui), charge = chargeSemaines(villas, aujourdhui);
  const max = Math.max(1, ...charge.map(c => c.n));
  const { data: alertes } = await supabase.from("territoire_alertes").select("territoire, niveau, message, depuis").then(r => r, () => ({ data: [] }));
  const alerteIci = (alertes || []).filter(a => a.niveau !== "fin" && villas.some(v => territoireDe(v.codePostal)?.id === a.territoire));
  const nomTerr = id => tr(REGLES.OUTRE_MER.find(t => t.id === id)?.nom || id);

  vue.innerHTML = `<div class="sig">
    <section class="sig-hero"><div class="sig-soleil" aria-hidden="true"></div>
      <div>
        <p class="sig-sur">${tr("Signature îles")} · ${esc(tr(terr.nom))}</p>
        <h1>${tr("Vos villas, veillées comme un joyau.")}</h1>
        <p class="sig-chapo">${tr("Rotations entre deux séjours, arrivées des voyageurs, veille du climat, accès sans clé : tout ce qui se passe dans vos villas, sur un seul écran.")}</p>
        <div class="sig-mesures">
          <div class="sig-mesure"><b>${villas.length}</b><span>${tr(villas.length > 1 ? "villas suivies" : "villa suivie")}</span></div>
          <div class="sig-mesure"><b>${rot.length}</b><span>${tr("rotations dans les 14 prochains jours")}</span></div>
          <div class="sig-mesure"><b>${villas.filter(v => v.etat.code === "occupee").length}</b><span>${tr("villas occupées aujourd'hui")}</span></div>
        </div>
        ${exemple ? `<p class="sig-note">${tr("Exemple : ajoutez vos logements d'outre-mer et leur calendrier de location dans votre espace pour voir vos vraies villas ici.")}</p>` : ""}
      </div>
      ${ile(villas, tr(terr.nom))}
    </section>
    <div class="sig-corps">
      ${alerteIci.map(a => `<div class="sig-alerte ${esc(a.niveau)}" role="alert"><b>${tr("Vigilance cyclonique")} : ${esc(tr(a.niveau))}</b> · ${esc(nomTerr(a.territoire))}
        ${a.message ? `<br>${esc(a.message)}` : ""}<br><small>${tr("Suivez toujours les consignes officielles de la préfecture et de Météo-France.")}</small></div>`).join("")}
      <section class="sig-sec"><h2>${tr("Vos villas")}</h2><p class="sig-aide">${tr("L'état de chaque villa se calcule tout seul depuis son calendrier de location.")}</p>
        <div class="sig-villas">${villas.map(v => `<article class="sig-villa"><h3>${esc(nomVilla(v) || tr("Villa"))}${v.exemple ? `<span class="sig-ex">${tr("Exemple")}</span>` : ""}</h3>
          <span class="sig-etat ${v.etat.code}"><i></i>${esc(tr(v.etat.texte).replace("{n}", v.etat.ferme))}</span>
          <p>${v.etat.prochain ? `${tr("Prochaine arrivée")} : ${esc(joli(v.etat.prochain.debut))}` : tr("Aucune arrivée prévue")}</p>
          <p data-aeration="${esc(v.id)}"></p></article>`).join("")}</div></section>
      <section class="sig-sec"><h2>${tr("Les rotations à venir")}</h2><p class="sig-aide">${tr("Chaque fin de séjour appelle un ménage. Quand une arrivée suit le même jour, le créneau est serré : réservez-le en priorité.")}</p>
        <div class="sig-frise">${rot.length ? rot.map(r => `<div class="sig-rot${r.enchainement ? " serre" : ""}"><b>${esc(joli(r.jour))}</b>
          <span>${esc(nomVilla(r.villa))}</span><small>${tr(r.enchainement ? "Départ et arrivée le même jour" : "Départ des voyageurs")}</small></div>`).join("")
          : `<p>${tr("Aucune rotation dans les prochains jours.")}</p>`}</div>
        <p class="sig-note">${tr("Pour programmer toutes ces rotations d'un coup avec vos Cleaners attitrés, utilisez « Programmer tout » dans votre espace.")} <a href="#/compte">${tr("Ouvrir mon espace")}</a></p></section>
      <div class="sig-grille">
        <section class="sig-sec"><h2>${tr("Arrivées par avion")}</h2><p class="sig-aide">${tr("Indiquez le vol des voyageurs : l'heure d'atterrissage est suivie pour ajuster le créneau du Cleaner.")}</p>
          <div data-vols></div></section>
        <section class="sig-sec"><h2>${tr("Veille du climat")}</h2><p class="sig-aide">${tr("Une villa fermée depuis 7 jours ou plus, avec un air très humide, risque l'odeur de renfermé et la moisissure : Cleaneroo vous conseille alors une aération.")}</p>
          <div data-climat><p>${tr("Lecture de la météo…")}</p></div><p class="sig-note">${tr("Prévisions : MET Norway (licence CC BY 4.0). Un conseil, jamais une garantie.")}</p></section>
      </div>
      <div class="sig-grille">
        <section class="sig-sec"><h2>${tr("Accès sans clé")}</h2><p class="sig-aide">${tr("Avec une serrure connectée compatible, un code d'accès valable seulement pendant le créneau de la mission sera remis au seul Cleaner confirmé.")}</p>
          <div data-serrures></div></section>
        <section class="sig-sec"><h2>${tr("La haute saison")}</h2><p class="sig-aide">${tr("Rotations par semaine dans vos villas. Les semaines les plus chargées se réservent en avance.")}</p>
          <div class="sig-barres">${charge.map((c, i) => `<div class="sig-barre${c.n === max && c.n > 0 ? " forte" : ""}"><span>${c.n}</span><i style="height:${Math.round(c.n / max * 90)}px;animation-delay:${i * 70}ms"></i><span>${esc(jourDe(c.debut).toLocaleDateString(LOCALE, { day: "numeric", month: "short" }))}</span></div>`).join("")}</div></section>
      </div>
      <section class="sig-sec"><h2>${tr("Déjà à votre service")}</h2>
        <div class="sig-deja">
          <div><b>${tr("Inspection par intelligence artificielle")}</b><p>${tr("À la fin de chaque mission, l'IA compare les photos du Cleaner aux photos de référence de chaque pièce et signale ce qui manque.")}</p></div>
          <div><b>${tr("Messagerie traduite automatiquement")}</b><p>${tr("Chacun écrit et lit dans sa langue : français, anglais, italien ou espagnol.")}</p></div>
          <div><b>${tr("Relevé pour chaque propriétaire")}</b><p>${tr("Les conciergeries préparent en un clic le relevé du mois de chaque propriétaire.")}</p></div>
        </div>
        <p class="sig-note">${tr("Cleaneroo met en relation et fournit ces outils d'aide ; les missions restent réalisées et décidées par les Cleaners et leurs clients.")}</p></section>
    </div></div>`;
  traduire(vue);
  brancherClimat(vue, villas, exemple);
  brancherVols(vue, villas, exemple, s);
  brancherSerrures(vue, villas, exemple);
}

async function brancherClimat(vue, villas, exemple) {
  const boite = vue.querySelector("[data-climat]"), lignes = [];
  for (const v of villas) {
    const pos = Number.isFinite(v.lat) ? [v.lat, v.lon] : centreDe(v.codePostal);
    const meteo = pos ? await supabase.functions.invoke("meteo", { body: { lat: pos[0], lon: pos[1] } }).then(r => r.data, () => null) : null;
    const a = aerationConseillee(v.etat, meteo);
    const z = vue.querySelector(`[data-aeration="${CSS.escape(v.id)}"]`);
    if (z && a.conseil) z.innerHTML = `<b class="sig-or">${tr("Aération conseillée")}</b>`;
    lignes.push(`<div class="sig-ligne"><span>${esc(nomVilla(v))}</span><span>${a.moyenne === null ? tr("Humidité indisponible") : `${tr("Humidité")} ${a.moyenne} %`}${a.conseil ? ` · <b class="sig-or">${tr("aération conseillée")}</b>` : ""}</span></div>`);
  }
  boite.innerHTML = lignes.join("") + (exemple ? `<p class="sig-note">${tr("Exemple : humidité réelle prévue à Saint-Barthélemy, villas fictives.")}</p>` : "");
  traduire(boite);
}

async function brancherVols(vue, villas, exemple, s) {
  const boite = vue.querySelector("[data-vols]");
  const a = iso(new Date());
  const arrivees = villas.flatMap(v => v.sejours.filter(x => x.debut >= a).slice(0, 2).map(x => ({ v, jour: x.debut }))).sort((x, y) => x.jour.localeCompare(y.jour)).slice(0, 6);
  if (!arrivees.length) { boite.innerHTML = `<p>${tr("Aucune arrivée prévue.")}</p>`; return traduire(boite); }
  const { data: vols } = exemple || !s ? { data: [] } : await supabase.from("signature_vols").select("id, bien_id, jour, numero, suivi").then(r => r, () => ({ data: [] }));
  boite.innerHTML = arrivees.map((r, i) => { const vol = (vols || []).find(x => x.bien_id === r.v.id && x.jour === r.jour);
    return `<div class="sig-ligne"><span><b>${esc(joli(r.jour))}</b><br><small>${esc(nomVilla(r.v))}</small></span>
      <span>${vol ? `${esc(vol.numero)} <small data-vol-suivi="${esc(vol.id)}">${tr("Lecture…")}</small>`
        : exemple ? `<small>${tr("Exemple")}</small>` : `<form class="sig-champ" data-vol-form="${i}"><input name="numero" placeholder="${esc(tr("N° de vol"))}" aria-label="${esc(tr("Numéro de vol"))}" maxlength="8" required><button class="sig-btn">${tr("Suivre")}</button></form>`}</span></div>`; }).join("");
  traduire(boite);
  const lire = async (id, cp) => {
    const z = boite.querySelector(`[data-vol-suivi="${CSS.escape(id)}"]`); if (!z) return;
    const { data: r } = await supabase.functions.invoke("vol-suivi", { body: { id } }).then(x => x, () => ({ data: null }));
    z.textContent = !r || r.erreur ? tr("Suivi indisponible pour le moment")
      : r.etat === "non_configure" ? tr("Suivi en attente : service des vols pas encore branché")
      : r.etat === "inconnu" ? tr("Vol introuvable ce jour-là")
      : r.etat === "ok" ? `${tr("Atterrissage")} ${heureLocale(r.reelle || r.revisee || r.prevue, cp)}${r.revisee && r.revisee !== r.prevue ? ` (${tr("prévu")} ${heureLocale(r.prevue, cp)})` : ""}`
      : tr("Suivi indisponible pour le moment");
  };
  arrivees.forEach(r => { const vol = (vols || []).find(x => x.bien_id === r.v.id && x.jour === r.jour); if (vol) lire(vol.id, r.v.codePostal); });
  boite.querySelectorAll("[data-vol-form]").forEach(f => f.onsubmit = async e => {
    e.preventDefault();
    const r = arrivees[Number(f.dataset.volForm)], numero = f.numero.value.toUpperCase().replace(/\s+/g, "");
    if (!/^[A-Z0-9]{2,3}[0-9]{1,4}[A-Z]?$/.test(numero)) { f.numero.setCustomValidity(tr("Exemple de format : PV2071")); f.reportValidity(); f.numero.setCustomValidity(""); return; }
    const { data, error } = await supabase.from("signature_vols").insert({ bien_id: r.v.id, jour: r.jour, numero }).select("id").single();
    if (error) { f.insertAdjacentHTML("afterend", `<small>${tr("Le vol n'a pas pu être enregistré.")}</small>`); return; }
    f.parentElement.innerHTML = `${esc(numero)} <small data-vol-suivi="${esc(data.id)}">${tr("Lecture…")}</small>`;
    lire(data.id, r.v.codePostal);
  });
}

async function brancherSerrures(vue, villas, exemple) {
  const boite = vue.querySelector("[data-serrures]");
  const etat = exemple ? null : await supabase.functions.invoke("serrure-code", { body: {} }).then(r => r.data?.etat, () => null);
  const choix = [["", "Pas de serrure connectée"], ["nuki", "Nuki"], ["igloohome", "igloohome"], ["autre", "Autre marque"]];
  boite.innerHTML = villas.map(v => `<div class="sig-ligne"><span>${esc(nomVilla(v))}</span>
    <select data-serrure="${esc(v.id)}" aria-label="${esc(tr("Serrure de la villa"))}"${v.exemple ? " disabled" : ""}>${choix.map(([k, n]) => `<option value="${k}"${(v.serrure || "") === k ? " selected" : ""}>${esc(tr(n))}</option>`).join("")}</select></div>`).join("")
    + `<p class="sig-note">${tr(etat === "en_preparation" ? "Connexion avec le fabricant en préparation." : "La connexion avec les fabricants n'est pas encore ouverte : déclarez votre serrure, vous serez prévenu dès qu'elle l'est.")}</p>`;
  traduire(boite);
  boite.querySelectorAll("[data-serrure]").forEach(sel => sel.onchange = async () => {
    const v = villas.find(x => x.id === sel.dataset.serrure); if (!v) return;
    const { sejours: _s, etat: _e, ...bien } = v;
    await enregistrerBien({ ...bien, serrure: sel.value }).catch(() => null);
  });
}

// --- Back-office : interrupteur d'ouverture et mode cyclone -------------------------------------------------------------
const NIVEAUX = [["jaune", "Jaune : soyez attentifs"], ["orange", "Orange : préparez-vous"], ["rouge", "Rouge : protégez-vous (missions à reprogrammer)"], ["violet", "Violet : confinement (missions à reprogrammer)"], ["gris", "Gris : prudence après le passage"], ["fin", "Fin d'alerte"]];

/** Écran « Signature îles » du back-office. */
export async function ecranSignatureGestion(vue, titre) {
  const { data: etat } = await supabase.rpc("signature_etat");
  const { data: alertes } = await supabase.from("territoire_alertes").select("territoire, niveau, message, depuis");
  vue.innerHTML = `${titre}<div class="carte" style="margin:12px 0;border-left:4px solid #E8C27A">
      <h3 style="margin:0 0 6px">Ouverture de Signature îles</h3>
      <p class="petit">État actuel : <b data-sig-etat>${esc({ off: "fermé pour tous", apercu: "aperçu (gestion et testeurs)", public: "ouvert à tous" }[etat] || "inconnu")}</b>. Page : <a href="#/signature">#/signature</a>.</p>
      <p class="petit">Avant d'ouvrir à tous : brancher le service des vols (secret AERODATABOX_KEY), vérifier les textes, et décider des frais d'une mission annulée pour cyclone.</p>
      <p><button type="button" class="bouton secondaire" data-sig="off">Fermer</button> <button type="button" class="bouton secondaire" data-sig="apercu">Aperçu</button> <button type="button" class="bouton" data-sig="public">Ouvrir à tous</button></p></div>
    <div class="carte" style="margin:12px 0"><h3 style="margin:0 0 6px">Mode cyclone</h3>
      <p class="petit">À déclencher d'après la vigilance officielle de Météo-France. En rouge ou violet, les clients, les Cleaners des missions des 72 prochaines heures et les propriétaires de logements du territoire sont prévenus. Aucune mission n'est annulée automatiquement. En alerte rouge ou violette, chaque mission de la liste peut être annulée pour force majeure : client remboursé intégralement sans frais, Cleaner sans pénalité.</p>
      <form data-cyclone style="display:grid;gap:8px;max-width:520px">
        <label>Territoire <select name="t">${REGLES.OUTRE_MER.map(t => `<option value="${t.id}">${esc(t.nom)}</option>`).join("")}</select></label>
        <label>Niveau <select name="n">${NIVEAUX.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join("")}</select></label>
        <label>Message (facultatif) <input name="m" maxlength="300"></label>
        <button class="bouton">Enregistrer l'alerte</button><p class="petit" data-cyclone-res aria-live="polite"></p></form>
      <div data-cyclone-liste>${(alertes || []).map(a => `<p class="petit">${esc(REGLES.OUTRE_MER.find(t => t.id === a.territoire)?.nom || a.territoire)} : <b>${esc(a.niveau)}</b> depuis le ${esc(new Date(a.depuis).toLocaleString("fr-FR"))}</p>`).join("") || `<p class="petit muet">Aucune alerte enregistrée.</p>`}</div>
      <div data-cyclone-missions></div></div>`;
  vue.querySelectorAll("[data-sig]").forEach(b => b.onclick = async () => {
    if (b.dataset.sig === "public" && !confirm("Ouvrir Signature îles à tous les visiteurs ?")) return;
    const { data, error } = await supabase.rpc("signature_definir_etat", { p_etat: b.dataset.sig });
    vue.querySelector("[data-sig-etat]").textContent = error ? error.message : ({ off: "fermé pour tous", apercu: "aperçu (gestion et testeurs)", public: "ouvert à tous" }[data]);
  });
  const f = vue.querySelector("[data-cyclone]");
  const missions = async () => {
    const t = REGLES.OUTRE_MER.find(x => x.id === f.t.value);
    const { data } = await supabase.rpc("cyclone_missions", { p_cp: t.cp });
    vue.querySelector("[data-cyclone-missions]").innerHTML = `<h4 style="margin:12px 0 4px">Missions des 72 prochaines heures (${esc(t.nom)})</h4>`
      + ((data || []).map(m => `<p class="petit">${esc(new Date(m.creneau).toLocaleString("fr-FR", { timeZone: t.fuseau }))} · ${esc(m.ville || "")} · ${esc(m.reference)} · ${esc(m.statut)}
          <button type="button" class="bouton secondaire petit" data-cyclone-annuler="${esc(m.reference)}">Annuler (force majeure, remboursement intégral)</button></p>`).join("") || `<p class="petit muet">Aucune.</p>`);
    vue.querySelectorAll("[data-cyclone-annuler]").forEach(b => b.onclick = async () => {
      if (!confirm(`Annuler la mission ${b.dataset.cycloneAnnuler} pour force majeure ? Le client est remboursé intégralement et le Cleaner n'a aucune pénalité.`)) return;
      const { data: r, error } = await supabase.rpc("cyclone_annuler", { p_reference: b.dataset.cycloneAnnuler });
      b.replaceWith(Object.assign(document.createElement("b"), { textContent: error ? `Erreur : ${error.message}` : r === "ok" ? "Annulée, remboursement lancé" : r === "pas_alerte" ? "Aucune alerte rouge ou violette enregistrée pour ce territoire" : "Déjà terminée ou annulée" }));
    });
  };
  f.t.onchange = missions; missions();
  f.onsubmit = async e => {
    e.preventDefault();
    const t = REGLES.OUTRE_MER.find(x => x.id === f.t.value);
    if (["rouge", "violet", "fin"].includes(f.n.value) && !confirm(`Prévenir maintenant les clients et Cleaners de ${t.nom} ?`)) return;
    const { data, error } = await supabase.rpc("cyclone_definir", { p_territoire: t.id, p_cp: t.cp, p_niveau: f.n.value, p_message: f.m.value });
    f.querySelector("[data-cyclone-res]").textContent = error ? `Erreur : ${error.message}` : `Alerte enregistrée. Personnes prévenues : ${data}.`;
  };
}
