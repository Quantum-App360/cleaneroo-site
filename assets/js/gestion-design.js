// Refonte Luxury Tech, phase 2 (16/12/2026, 2e version) : page de démonstration du design system, dans le back-office (Réglages > Nouveau design).
// Rien n'est appliqué au site : assets/luxury-tech.css n'est chargée qu'ici, toutes ses règles sont limitées au conteneur .lt.
// Vraies cartes 3D (assets/js/carte-3d.js, WebGL) ; le panneau des territoires lit les vrais compteurs (outre_mer_compteurs).
// Les autres chiffres de la page sont des exemples, signalés comme tels. Michael valide ce style avant la phase 3.
import { icone } from "./icones.js";
import { supabase } from "./donnees.js";
import { REGLES, euros } from "./regles.js";
import { confirmer, annoncer } from "./gestion-dialogue.js";

const IMG = "/assets/img/";
function chargerFeuille() {
  if (document.getElementById("feuille-luxury-tech")) return;
  const l = document.createElement("link");
  l.id = "feuille-luxury-tech"; l.rel = "stylesheet"; l.href = "/assets/luxury-tech.css?v=" + (new URL(import.meta.url).searchParams.get("v") || Date.now());
  document.head.appendChild(l);
}
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const JOURS = ["L", "M", "M", "J", "V", "S", "D"];
const NUANCIER = [["--lt-a1", "Bleu Cleaneroo"], ["--lt-a2", "Turquoise"], ["--lt-a3", "Vert"], ["--lt-corail", "Corail"], ["--lt-or", "Or premium"], ["--lt-nuit", "Nuit"]];
const TERR = [["metropole", "Métropole"], ...REGLES.OUTRE_MER.map(t => [t.id, t.nom])];
const PREMIUM = REGLES.OUTRE_MER.filter(t => t.premium).map(t => t.id);

/* ---------------------------------------------------------------- écrans des téléphones de la vitrine */
const ecranClient = () => `<div style="height:100%;background:radial-gradient(220px 160px at 90% 0%,rgba(4,190,229,.5),transparent 70%),#04101A;padding:18px 14px;box-sizing:border-box">
  <div class="lt-petit">Bonjour Camille</div><div style="font-weight:800;font-size:19px;line-height:1.15;margin-top:4px">Votre maison,<br><span class="lt-brillant">prête sans y penser.</span></div>
  <div class="lt-carte" style="margin-top:14px;padding:10px;display:flex;gap:10px;align-items:center;border-radius:18px"><img src="${IMG}rubriques/client-home-640.webp" alt="" style="width:56px;height:56px;border-radius:12px;object-fit:cover">
  <div><div class="lt-sur" style="font-size:9px">Prochain ménage</div><div style="font-weight:700;font-size:13px">Jeudi 9 h</div><div class="lt-pastille" style="padding:3px 8px;font-size:10px;margin-top:4px"><span class="lt-point"></span>Confirmé</div></div></div>
  <div class="lt-etapes" style="--n:4;margin-top:12px"><div class="lt-etape faite"><i></i></div><div class="lt-etape faite"><i></i></div><div class="lt-etape en-cours"><i></i></div><div class="lt-etape"><i></i></div></div>
  <div class="lt-btn lt-btn-plein" style="width:100%;margin-top:14px;min-height:42px;font-size:13px;box-sizing:border-box">Réserver un ménage</div>
  <img src="${IMG}client-accueil-780.webp" alt="" style="width:100%;height:150px;object-fit:cover;border-radius:16px;margin-top:12px;opacity:.9"></div>`;
const ecranCleaner = () => `<div style="height:100%;background:radial-gradient(220px 160px at 100% 0%,rgba(26,217,52,.3),transparent 70%),#050D0A;padding:18px 14px;box-sizing:border-box;color:#E9F7EC">
  <div style="display:flex;justify-content:space-between;align-items:center"><b>Votre cockpit</b><span class="lt-pastille" style="font-size:10px;padding:3px 8px;color:#7CF08B"><span class="lt-point"></span>Disponible</span></div>
  <div style="margin-top:12px;height:170px;border-radius:18px;position:relative;overflow:hidden;background:#071510;border:1px solid rgba(124,240,139,.25);perspective:400px">
    <div style="position:absolute;left:-40%;right:-40%;top:10%;bottom:-70%;transform:rotateX(58deg);transform-origin:50% 0;background-image:linear-gradient(rgba(124,240,139,.18) 1px,transparent 1px),linear-gradient(90deg,rgba(124,240,139,.18) 1px,transparent 1px);background-size:20px 20px"></div>
    <div class="lt-balayage" style="width:140px;height:140px;margin:-70px 0 0 -70px;background:conic-gradient(rgba(26,217,52,.4),transparent 25%)"></div>
    <div class="lt-repere" style="left:50%;top:55%;--c:#fff"></div><div class="lt-repere" style="left:70%;top:35%;--c:#FA8C66"></div><div class="lt-repere" style="left:30%;top:72%;--c:#1AD934"></div></div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px"><div class="lt-carte" style="padding:10px;border-radius:14px"><div class="lt-petit" style="font-size:10px">À venir</div><b style="font-size:18px">2</b></div>
  <div class="lt-carte" style="padding:10px;border-radius:14px"><div class="lt-petit" style="font-size:10px">Passeport</div><b style="font-size:18px;color:#F5C451">Niv. 2</b></div></div>
  <img src="${IMG}cleaner-accueil-780.webp" alt="" style="width:100%;height:120px;object-fit:cover;object-position:top;border-radius:16px;margin-top:10px"></div>`;
const ecranPremium = () => `<div style="height:100%;background:linear-gradient(180deg,rgba(3,11,18,.1),rgba(3,11,18,.95) 62%),url(${IMG}outre-mer/en-tete-saint-barthelemy-480.webp) center/cover;padding:18px 14px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:flex-end">
  <span class="lt-pastille" style="align-self:flex-start;color:#F7DB98;border-color:rgba(245,196,81,.6);font-size:9px;letter-spacing:.12em">SAINT-BARTH</span>
  <div style="font-weight:800;font-size:22px;line-height:1.08;margin-top:8px">Villas and yachts,<br><span style="background:linear-gradient(110deg,#F5C451,#7FE3C8);-webkit-background-clip:text;background-clip:text;color:transparent">guest-ready.</span></div>
  <div class="lt-petit" style="margin-top:6px;font-size:11px;color:#D3E2E8">Turnarounds between charters, photo reports.</div>
  <div class="lt-btn" style="margin-top:12px;min-height:40px;font-size:12px;color:#1E1503;background:linear-gradient(110deg,#F5C451,#FFE7A8)">Pre-register</div></div>`;

const bouton = (attrs, texte) => `<button type="button" class="lt-btn lt-btn-verre" style="min-height:44px;padding:0 14px;font-size:12px;flex-shrink:0;background:rgba(3,11,18,.75)" ${attrs}>${texte}</button>`;

function page() {
  const cal = Array.from({ length: 21 }, (_, i) => {
    const j = i + 11, passe = i < 2, dispo = !passe && [3, 4, 6, 9, 10, 11, 15, 17].includes(i);   // 11 janvier 2027 = lundi
    return `<button type="button" ${passe ? "disabled" : ""} class="${dispo ? "dispo" : ""}" data-jour="${j}" aria-pressed="${j === 15}" aria-label="${j} janvier${dispo ? ", créneaux libres" : ""}">${j}</button>`;
  }).join("");
  const courbe = [30, 42, 38, 55, 48, 70, 64, 82, 76, 95];
  const pts = courbe.map((v, i) => `${(i * 300 / (courbe.length - 1)).toFixed(1)},${(100 - v).toFixed(1)}`).join(" L");
  return `<div class="lt lt-client" id="lt-demo" style="border-radius:28px;padding:clamp(16px,3vw,40px);margin:0 0 24px;overflow:hidden">
  <div class="lt-carte" style="position:sticky;top:8px;z-index:20;padding:12px 14px;border-radius:20px;background:var(--lt-verre-plein)">
    <div class="lt-ligne" style="justify-content:space-between">
      <div class="lt-ligne" role="group" aria-label="Espace"><span class="lt-petit" style="font-weight:700">Espace :</span>
        <div class="lt-choix"><button type="button" data-theme="lt-client" aria-pressed="true">Client</button><button type="button" data-theme="lt-cleaner" aria-pressed="false">Cleaner</button><button type="button" data-theme="lt-premium" aria-pressed="false">Premium Saint-Barth</button></div></div>
      <div class="lt-choix"><button type="button" data-leger aria-pressed="false">Mode léger</button></div>
    </div>
  </div>

  <section class="lt-carte lt-aura" style="margin-top:18px;border-radius:24px" data-interrupteur>
    <div class="lt-ligne" style="justify-content:space-between;align-items:flex-start">
      <div class="lt-pile" style="gap:6px;max-width:640px"><span class="lt-sur">Interrupteur du nouveau design</span>
        <div class="lt-titre-3" data-etat-design></div>
        <p class="lt-texte" style="font-size:14px">Aperçu : vous seul voyez le nouveau design, sur cet appareil. Pour tous : chaque visiteur le voit ; on peut l'éteindre à tout moment, l'ancien style revient aussitôt. Espaces déjà refaits : page d'accueil.</p></div>
      <div class="lt-ligne"><a class="lt-btn lt-btn-plein" href="/#/vitrine" target="_blank" rel="noopener" data-apercu-on>${icone("instantane")}Voir le site en aperçu</a>
        <button type="button" class="lt-btn lt-btn-verre" data-apercu-off>Arrêter l'aperçu</button>
        <button type="button" class="lt-btn lt-btn-verre" data-pour-tous></button></div>
    </div>
  </section>
  <section class="lt-grille" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));align-items:center;margin-top:36px;gap:30px">
    <div class="lt-pile" style="gap:14px">
      <span class="lt-sur">Refonte Luxury Tech · aperçu à valider</span>
      <h2 class="lt-titre-1" style="font-size:clamp(38px,5.4vw,72px)">Le ménage,<br><span class="lt-brillant">nouvelle dimension.</span></h2>
      <p class="lt-texte" style="font-size:18px;max-width:520px">Le site sera la vitrine : vraie 3D, lumière, mouvement. Les applications garderont le même style, en plus léger. Rien n'est encore appliqué : vous validez d'abord. Les chiffres de démonstration sont marqués « exemple ».</p>
      <div class="lt-ligne"><button type="button" class="lt-btn lt-btn-plein" data-aller="lt-commandement">${icone("position")}Voir la carte 3D</button><button type="button" class="lt-btn lt-btn-verre" data-aller="lt-cockpit">Cockpit Cleaner</button></div>
    </div>
    <div class="lt-vitrine" aria-label="Aperçu des trois espaces sur téléphone">
      <div class="lt-tel g"><div>${ecranCleaner()}</div></div><div class="lt-tel c"><div>${ecranClient()}</div></div><div class="lt-tel d"><div>${ecranPremium()}</div></div>
    </div>
  </section>

  <section id="lt-commandement" style="margin-top:60px" class="lt-pile">
    <span class="lt-sur">Centre de commandement · carte 3D réelle</span>
    <h3 class="lt-titre-2">Toute la France, outre-mer compris, sous la main.</h3>
    <p class="lt-texte">Glissez pour tourner, molette ou pincement pour zoomer, touchez un territoire pour y voler. Les compteurs du panneau sont les vrais chiffres de la base.</p>
    <div class="lt-scene-3d" style="height:min(620px,78vh);margin-top:8px" data-carte-territoires>
      <div class="lt-panneau lt-aura" style="right:14px;top:14px;max-width:260px;z-index:3;border-radius:20px" data-panneau-terr><div class="lt-sur">Vue générale</div><div class="lt-petit" style="margin-top:6px">Chargement des compteurs…</div></div>
      <div style="position:absolute;left:14px;bottom:14px;right:14px;z-index:3;display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px">
        ${bouton('data-vol=""', "Vue générale")}${TERR.map(([id, nom]) => bouton(`data-vol="${id}"`, esc(nom))).join("")}
      </div>
    </div>
  </section>

  <section id="lt-cockpit" style="margin-top:60px" class="lt-pile">
    <span class="lt-sur">Cockpit Cleaner · son secteur en 3D</span>
    <h3 class="lt-titre-2">Les opportunités autour de lui, jamais l'adresse d'un client.</h3>
    <div class="lt-grille" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));align-items:stretch">
      <div class="lt-scene-3d" style="min-height:460px" data-carte-quartier>
        <div class="lt-panneau" style="left:14px;top:14px;z-index:3"><div class="lt-sur" style="color:var(--lt-corail)">Forte demande</div><div style="font-weight:700;margin-top:4px">3 missions à 4 km (exemple)</div><div class="lt-petit">Secteur d'environ 1 km, pas d'adresse</div></div>
        <div class="lt-panneau" style="right:14px;bottom:14px;z-index:3;font-size:12px">Quartier dessiné pour l'aperçu ; en vrai : bâtiments IGN</div>
      </div>
      <div class="lt-pile">
        <div class="lt-carte lt-aura" style="display:flex;gap:16px;align-items:center"><div class="lt-anneau" style="--p:68">68 %</div><div><div class="lt-titre-3">Objectif du mois</div><div class="lt-petit">exemple : 17 missions sur 25</div></div></div>
        <div class="lt-carte"><div class="lt-ligne" style="justify-content:space-between"><span class="lt-petit">Encaissé (exemple)</span><span class="lt-pastille"><span class="lt-point"></span>+12 %</span></div>
          <div class="lt-chiffre" data-compteur="1284">0 €</div>
          <svg class="lt-courbe" viewBox="0 0 300 100" preserveAspectRatio="none" style="width:100%;height:90px;margin-top:6px" aria-hidden="true">
            <defs><linearGradient id="lt-aire" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#04BEE5"></stop><stop offset="1" stop-color="#04BEE5" stop-opacity="0"></stop></linearGradient></defs>
            <path class="aire" d="M${pts} L300,100 L0,100Z"></path><path class="trait" d="M${pts}"></path></svg></div>
        <div class="lt-carte lt-carte-accent"><div class="lt-sur">Prochaine mission</div><div class="lt-titre-3" style="margin-top:6px">Demain 9 h · Location T2</div><div class="lt-petit" style="margin-top:4px">Adresse visible une fois la mission confirmée</div></div>
      </div>
    </div>
  </section>

  <section style="margin-top:60px" class="lt-pile">
    <span class="lt-sur">Les pièces du design system</span>
    <div class="lt-grille" style="grid-template-columns:repeat(auto-fill,minmax(130px,1fr))">
      ${NUANCIER.map(([v, n]) => `<div class="lt-carte" style="padding:10px"><div style="height:48px;border-radius:12px;background:var(${v});border:1px solid var(--lt-trait)"></div><div style="font-weight:700;font-size:13px;margin-top:8px">${n}</div></div>`).join("")}
    </div>
    <div class="lt-carte lt-ligne">
      <button type="button" class="lt-btn lt-btn-plein">${icone("ajouter")}Réserver un ménage</button>
      <button type="button" class="lt-btn lt-btn-verre">${icone("calendrier")}Choisir une date</button>
      <button type="button" class="lt-btn lt-btn-fantome">Plus tard</button>
      <button type="button" class="lt-btn lt-btn-plein" data-charge>Payer</button>
      <button type="button" class="lt-btn lt-btn-verre" disabled>Indisponible</button>
      <button type="button" class="lt-btn lt-btn-verre lt-btn-icone" aria-label="Notifications">${icone("cloche")}</button>
    </div>
    <div class="lt-grille">
      <div class="lt-scene"><div class="lt-carte lt-inclinable" data-inclinable style="display:flex;gap:14px;align-items:center">
        <img src="${IMG}rubriques/client-pool-640.webp" alt="" style="width:92px;height:92px;object-fit:cover;border-radius:18px">
        <div><div class="lt-sur" style="color:var(--lt-a3)">Carte inclinable</div><div class="lt-titre-3" style="margin-top:4px">Piscine et extérieurs</div><div class="lt-petit">Passez la souris dessus</div></div></div></div>
      <div class="lt-carte lt-pile">
        <div class="lt-etapes" style="--n:4"><div class="lt-etape faite"><i></i><span>Réservé</span></div><div class="lt-etape faite"><i></i><span>Confirmé</span></div><div class="lt-etape en-cours"><i></i><span>En route</span></div><div class="lt-etape"><i></i><span>Terminé</span></div></div>
        <label class="lt-champ">Adresse du logement<input type="text" placeholder="Ex. : 12 rue des Lilas, Gap" autocomplete="off"></label>
        <div class="lt-choix" data-choix><button type="button" aria-pressed="true">Ponctuel</button><button type="button" aria-pressed="false">Chaque semaine</button></div>
      </div>
      <div class="lt-carte lt-pile"><div class="lt-ligne" style="justify-content:space-between"><b>Janvier 2027</b><span class="lt-petit">Point vert : créneaux libres</span></div>
        <div class="lt-cal">${JOURS.map(j => `<b aria-hidden="true">${j}</b>`).join("")}${cal}</div></div>
      <div class="lt-pile"><div class="lt-toast">${icone("valide")}<div><b>Réservation confirmée</b><div class="lt-petit">Votre Cleaner arrive jeudi à 9 h.</div></div></div>
        <button type="button" class="lt-btn lt-btn-verre" data-fenetre>Ouvrir une fenêtre</button>
        <div class="lt-vide">${icone("calendrier")}<div class="lt-titre-3" style="margin-top:10px">Aucune mission pour l'instant</div><p class="lt-texte" style="margin-top:6px">Les réservations ouvrent très bientôt.</p></div></div>
    </div>
  </section>
  <p class="lt-petit" style="margin-top:28px">Accessibilité : zones de toucher de 44 px, contour visible au clavier, « réduire les animations » respecté. Mode léger (et téléphones sans 3D) : carte 2D, sans flou ni animation. Cartes 3D : Three.js hébergé sur le site (licence MIT), contours Natural Earth (domaine public).</p>
</div>`;
}

let cartes = [];
export async function ecranDesign(vue, titre) {
  chargerFeuille();
  cartes.forEach(c => c?.detruire?.()); cartes = [];
  vue.innerHTML = `${titre}${page()}`;
  const demo = vue.querySelector("#lt-demo");
  const { carteTerritoires, carteQuartier } = await import("./carte-3d.js");

  // Interrupteur : aperçu privé (ce navigateur) et publication pour tous (version de tarifs avec NOUVEAU_DESIGN)
  const majEtat = () => {
    const apercu = (() => { try { return localStorage.getItem("cleaneroo-apercu-lt") === "1"; } catch { return false; } })();
    demo.querySelector("[data-etat-design]").textContent = REGLES.NOUVEAU_DESIGN === true ? "Allumé pour tous les visiteurs" : apercu ? "Éteint pour les visiteurs · aperçu actif sur cet appareil" : "Éteint pour les visiteurs";
    demo.querySelector("[data-pour-tous]").textContent = REGLES.NOUVEAU_DESIGN === true ? "Éteindre pour tous" : "Allumer pour tous";
  };
  majEtat();
  demo.querySelector("[data-apercu-on]").onclick = () => { try { localStorage.setItem("cleaneroo-apercu-lt", "1"); } catch { /* rien */ } majEtat(); };
  demo.querySelector("[data-apercu-off]").onclick = () => { try { localStorage.removeItem("cleaneroo-apercu-lt"); } catch { /* rien */ } majEtat(); };
  demo.querySelector("[data-pour-tous]").onclick = async () => {
    const allumer = REGLES.NOUVEAU_DESIGN !== true;
    if (!await confirmer({ titre: allumer ? "Allumer le nouveau design pour tous ?" : "Éteindre le nouveau design ?",
      texte: allumer ? "Tous les visiteurs verront les espaces déjà refaits avec le nouveau design. Vous pourrez l'éteindre à tout moment." : "Tous les visiteurs reviennent à l'ancien style.",
      bouton: allumer ? "Allumer" : "Éteindre" })) return;
    const { data: act } = await supabase.from("tarifs").select("donnees").eq("actif", true).order("version", { ascending: false }).limit(1).maybeSingle();
    const donnees = JSON.parse(JSON.stringify(act?.donnees || {}));
    donnees.regles = { ...(donnees.regles || {}), NOUVEAU_DESIGN: allumer };
    const { error } = await supabase.rpc("publier_tarifs", { p_donnees: donnees, p_note: allumer ? "Nouveau design allumé" : "Nouveau design éteint" });
    if (error) { annoncer(`Refusé : ${error.message}`, { erreur: true }); return; }
    const { chargerTarifs } = await import("./tarifs.js"); await chargerTarifs(supabase); majEtat();
    annoncer(allumer ? "Nouveau design allumé pour tous." : "Nouveau design éteint : l'ancien style est revenu.");
  };

  // Panneau des territoires : vrais compteurs de la base
  let compteurs = {};
  try { const { data } = await supabase.rpc("outre_mer_compteurs"); compteurs = data || {}; } catch { compteurs = {}; }
  const panneau = demo.querySelector("[data-panneau-terr]");
  const total = c => c ? (c.clients || 0) + (c.cleaners || 0) + (c.sans_siret || 0) + (c.pros || 0) : 0;
  const montrer = id => {
    if (!id) { const t = Object.values(compteurs).reduce((s, c) => s + total(c), 0);
      panneau.innerHTML = `<div class="lt-sur">Outre-mer · vue générale</div><div class="lt-chiffre" style="font-size:30px;margin-top:6px">${t}</div><div class="lt-petit">pré-inscrits dans les 7 territoires (chiffre réel)</div>`; return; }
    const r = REGLES.OUTRE_MER.find(t => t.id === id), c = compteurs[id] || {};
    const heure = new Date().toLocaleTimeString("fr-FR", { timeZone: r?.fuseau || "Europe/Paris", hour: "2-digit", minute: "2-digit" });
    panneau.innerHTML = `<div class="lt-sur" style="${r?.premium ? "color:var(--lt-or)" : ""}">${esc(r?.nom || "Métropole")}${r?.premium ? " · premium" : ""}</div>
      <div class="lt-ligne" style="gap:18px;margin-top:8px"><div><div class="lt-chiffre" style="font-size:26px">${r ? total(c) : "—"}</div><div class="lt-petit">pré-inscrits</div></div><div><div class="lt-chiffre" style="font-size:26px">${heure}</div><div class="lt-petit">heure locale</div></div></div>
      ${r ? `<div class="lt-petit" style="margin-top:8px;line-height:1.6">Cleaners : ${(c.cleaners || 0) + (c.sans_siret || 0)} · Clients : ${c.clients || 0} · Pros : ${c.pros || 0}<br>Smic brut : ${euros(r.smic_brut_c)} · TVA des frais : ${r.tva_pm ? (r.tva_pm / 10).toLocaleString("fr-FR") + " %" : "aucune"}</div>`
        : `<div class="lt-petit" style="margin-top:8px">Chiffres de la métropole : « Préparation du lancement ».</div>`}`;
  };
  montrer("");

  // Cartes 3D (reconstruites quand on change d'espace ou de mode, pour reprendre les couleurs)
  const construire = async () => {
    cartes.forEach(c => c?.detruire?.()); cartes = [];
    const t = await carteTerritoires(demo.querySelector("[data-carte-territoires]"), { premium: PREMIUM, choix: montrer });
    demo.querySelectorAll("[data-vol]").forEach(b => b.onclick = () => { if (b.dataset.vol) { t.choisir(b.dataset.vol); montrer(b.dataset.vol); } else { t.vueGenerale(); montrer(""); } });
    cartes.push(t, await carteQuartier(demo.querySelector("[data-carte-quartier]")));
  };
  await construire();

  const themes = demo.querySelectorAll("[data-theme]");
  themes.forEach(b => b.onclick = () => {
    demo.classList.remove("lt-client", "lt-cleaner", "lt-premium"); demo.classList.add(b.dataset.theme);
    themes.forEach(x => x.setAttribute("aria-pressed", String(x === b))); construire();
  });
  const leger = demo.querySelector("[data-leger]");
  leger.onclick = () => { const on = !demo.classList.contains("lt-leger"); demo.classList.toggle("lt-leger", on); leger.setAttribute("aria-pressed", String(on)); construire(); };
  demo.querySelectorAll("[data-aller]").forEach(b => b.onclick = () => demo.querySelector("#" + b.dataset.aller)?.scrollIntoView({ behavior: "smooth" }));
  demo.querySelectorAll("[data-choix]").forEach(g => g.querySelectorAll("button").forEach(b => b.onclick = () => g.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b)))));
  demo.querySelectorAll("[data-jour]").forEach(b => b.onclick = () => demo.querySelectorAll("[data-jour]").forEach(x => x.setAttribute("aria-pressed", String(x === b))));
  demo.querySelectorAll("[data-inclinable]").forEach(c => {
    c.onpointermove = e => { const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      c.style.setProperty("--ry", `${(x - .5) * 14}deg`); c.style.setProperty("--rx", `${(.5 - y) * 12}deg`); c.style.setProperty("--mx", `${x * 100}%`); c.style.setProperty("--my", `${y * 100}%`); };
    c.onpointerleave = () => { ["--rx", "--ry"].forEach(p => c.style.setProperty(p, "0deg")); };
  });
  demo.querySelectorAll("[data-compteur]").forEach(el => {
    const fin = Number(el.dataset.compteur), calme = matchMedia("(prefers-reduced-motion: reduce)").matches, t0 = performance.now();
    const pas = t => { const k = calme ? 1 : Math.min(1, (t - t0) / 1100); el.textContent = `${Math.round(fin * (1 - Math.pow(1 - k, 3))).toLocaleString("fr-FR")} €`; if (k < 1) requestAnimationFrame(pas); };
    requestAnimationFrame(pas);
  });
  demo.querySelectorAll("[data-charge]").forEach(b => b.onclick = () => {
    const txt = b.innerHTML; b.disabled = true; b.innerHTML = `<span class="lt-roue" aria-hidden="true"></span>Paiement…`;
    setTimeout(() => { b.disabled = false; b.innerHTML = txt; }, 1600);
  });
  demo.querySelector("[data-fenetre]").onclick = () => {
    const conteneur = document.createElement("div"); conteneur.className = demo.className; conteneur.style.background = "none";
    conteneur.innerHTML = `<div class="lt-voile"><div class="lt-fenetre" role="dialog" aria-modal="true" aria-labelledby="lt-f-titre"><div class="lt-sur">Confirmation</div><h3 class="lt-titre-2" id="lt-f-titre" style="margin-top:8px">Annuler ce ménage ?</h3>
      <p class="lt-texte" style="margin-top:10px">L'annulation est gratuite jusqu'à ${REGLES.ANNULATION_GRATUITE_H} h avant l'intervention.</p>
      <div class="lt-ligne" style="margin-top:20px;justify-content:flex-end"><button type="button" class="lt-btn lt-btn-verre" data-fermer>Garder</button><button type="button" class="lt-btn lt-btn-danger" data-fermer>Annuler le ménage</button></div></div></div>`;
    document.body.appendChild(conteneur);
    const v = conteneur.firstElementChild, fermer = () => { conteneur.remove(); document.removeEventListener("keydown", touche); };
    const touche = e => { if (e.key === "Escape") fermer(); };
    v.onclick = e => { if (e.target === v || e.target.hasAttribute("data-fermer")) fermer(); };
    document.addEventListener("keydown", touche); v.querySelector("[data-fermer]").focus();
  };
}
