// Page « En route vers le lancement » (#/lancement, adresse courte /lancement/) — 14/12/2026.
// Adaptation du prompt de Michael (« The Road to Launch ») aux règles du site (claude/prompt-site-en-route-vers-le-lancement.md).
// Décisions de Vincent du 14/12/2026 : lancement affiché « printemps 2027 » (sans mois), bloc Applications sans téléphones
// dessinés tant qu'il n'y a pas de vraies captures.
// Règles : aucune date au jour près, aucune fonction inventée, aucune zone montrée ouverte sans validation (la carte ne montre que
// les secteurs publics des Cleaners validés, arrondis par la base, et l'état réel des réservations).
// Les étapes et leur état sont dans ETAPES ci-dessous : les modifier ici suffit (termine | en-cours | a-venir).
import { REGLES, reservationsFermees } from "./regles.js";
import { tr, traduire } from "./langue.js";
import { esc } from "./commun.js";
import { secteursPublics, supabase } from "./donnees.js";
import { chargerLeaflet } from "./cartes.js";

export const ETAPES = [
  { id: "idee", periode: "Juin 2026", titre: "Naissance du projet", etat: "termine",
    texte: "Une idée simple : réserver un ménage à domicile aussi facilement qu'un trajet, avec des Cleaners indépendants vérifiés." },
  { id: "site", periode: "Fin août 2026", titre: "Début de la construction du site", etat: "termine",
    texte: "Réservation, estimation du prix, espaces clients, Cleaners et conciergeries : tout est construit sur mesure." },
  { id: "cleaners", periode: "Décembre 2026", titre: "Inscriptions des Cleaners ouvertes en métropole", etat: "termine",
    texte: "Les Cleaners créent leur compte et envoient leurs documents, vérifiés un par un par l'équipe." },
  { id: "outre-mer", periode: "Décembre 2026", titre: "Pré-inscriptions ouvertes en outre-mer", etat: "termine",
    texte: "Guadeloupe, Martinique, Guyane, La Réunion, Mayotte, Saint-Barthélemy et Saint-Martin." },
  { id: "societe", periode: "Hiver 2026-2027", titre: "Création de la société", etat: "en-cours",
    texte: "Les démarches de création de la société qui exploitera Cleaneroo sont en cours." },
  { id: "applis", periode: "Février 2027", titre: "Applications iPhone et Android", etat: "a-venir",
    texte: "Les applications sont en préparation. Leur sortie sera annoncée ici." },
  { id: "essais", periode: "Mars 2027", titre: "Essais et mise en conformité", etat: "a-venir",
    texte: "Essais, paiement en conditions réelles, dossiers des Cleaners mis en conformité." },
  { id: "lancement", periode: "Printemps 2027", titre: "Lancement", etat: "a-venir",
    texte: "Ouverture des réservations dans les secteurs où des Cleaners sont validés." },
];
const ETATS = { "termine": "Terminé", "en-cours": "En cours", "a-venir": "À venir" };
const lance = () => ETAPES[ETAPES.length - 1].etat === "termine";

export function stylesLancement() { styles(); }

function styles() {
  if (document.getElementById("styles-lancement")) return;
  const s = document.createElement("style"); s.id = "styles-lancement";
  s.textContent = `
  .rl{--nuit:#06121A;--carte:#0C1C24;--bord:rgba(255,255,255,.10);--vert:#3DDC84;--turq:#22D3EE;--texte:#EAF4F2;--doux:#B5C8C6;
    background:var(--nuit);color:var(--texte);margin:0 calc(50% - 50vw);padding:0 0 56px;overflow:hidden;position:relative}
  .rl *{box-sizing:border-box}.rl-in{max-width:1080px;margin:0 auto;padding:0 22px;position:relative}
  .rl h1,.rl h2,.rl h3{color:#fff;margin:0;letter-spacing:-.02em}.rl p{margin:0}
  .rl-halo{position:absolute;border-radius:50%;pointer-events:none;filter:blur(10px)}
  .rl-heros{padding:56px 0 36px;text-align:center}
  .rl-logo{width:min(380px,78vw);height:auto;display:block;margin:0 auto 26px}
  .rl-titre{font-size:clamp(34px,6vw,60px);line-height:1.05;font-weight:800}
  .rl-grad{background:linear-gradient(90deg,var(--turq),var(--vert));-webkit-background-clip:text;background-clip:text;color:transparent}
  .rl-accroche{font-size:clamp(17px,2.2vw,21px);color:var(--doux);margin:16px auto 0!important;max-width:640px}
  .rl-boutons{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:28px}
  .rl-btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 24px;border-radius:99px;font-weight:800;text-decoration:none;
    background:linear-gradient(90deg,var(--turq),var(--vert));color:#04201A!important}
  .rl-btn.second{background:transparent;color:#fff!important;border:1px solid rgba(255,255,255,.35)}
  .rl-btn:focus-visible,.rl-rep button:focus-visible{outline:3px solid var(--turq);outline-offset:3px}
  .rl .rl-statut{display:inline-flex;gap:8px;align-items:center;margin-top:22px;padding:8px 14px;border-radius:99px;background:rgba(61,220,132,.10);
    border:1px solid rgba(61,220,132,.35);color:#CFF7E2;font-weight:700;font-size:14px}
  .rl-statut i{width:8px;height:8px;border-radius:50%;background:var(--vert);box-shadow:0 0 0 0 rgba(61,220,132,.6);animation:rlPouls 2s infinite}
  @keyframes rlPouls{70%{box-shadow:0 0 0 10px rgba(61,220,132,0)}100%{box-shadow:0 0 0 0 rgba(61,220,132,0)}}
  .rl-rep{position:sticky;top:64px;z-index:5;display:flex;gap:6px;justify-content:center;flex-wrap:wrap;padding:10px;margin:8px auto 10px;
    max-width:max-content;border-radius:99px;background:rgba(6,18,26,.82);backdrop-filter:blur(8px);border:1px solid var(--bord)}
  .rl-rep button{width:30px;height:30px;border-radius:50%;border:1px solid var(--bord);background:transparent;color:var(--doux);font:inherit;font-size:12px;font-weight:800;cursor:pointer}
  .rl-rep button.termine{background:rgba(61,220,132,.16);color:#CFF7E2}
  .rl-rep button.actif{background:linear-gradient(135deg,var(--turq),var(--vert));color:#04201A;border-color:transparent}
  .rl-frise{position:relative;padding:20px 0 10px}
  .rl-ligne{position:absolute;top:0;bottom:0;left:50%;width:4px;transform:translateX(-50%);overflow:visible}
  .rl-ligne path{fill:none;stroke-width:4;stroke-linecap:round}
  .rl-ligne .fond{stroke:rgba(255,255,255,.08)}
  .rl-ligne .trace{stroke:url(#rlDeg);filter:drop-shadow(0 0 6px rgba(61,220,132,.7))}
  .rl-etape{position:relative;display:grid;grid-template-columns:1fr 64px 1fr;align-items:center;margin:0 0 -64px}.rl-etape:last-child{margin-bottom:0}
  .rl-point{grid-column:2;grid-row:1;justify-self:center;width:22px;height:22px;border-radius:50%;background:var(--nuit);border:3px solid rgba(255,255,255,.25);z-index:1;transition:all .4s}
  .rl-etape.termine .rl-point{background:var(--vert);border-color:var(--vert);box-shadow:0 0 14px rgba(61,220,132,.7)}
  .rl-etape.en-cours .rl-point{border-color:var(--turq);box-shadow:0 0 0 6px rgba(34,211,238,.18)}
  .rl-carte{background:var(--carte);border:1px solid var(--bord);border-radius:18px;padding:18px 20px;opacity:0;transform:translateY(16px);transition:opacity .6s,transform .6s}
  .rl-etape.vu .rl-carte{opacity:1;transform:none}
  .rl-etape:nth-child(odd) .rl-carte{grid-column:1;grid-row:1;text-align:right}
  .rl-etape:nth-child(even) .rl-carte{grid-column:3}
  .rl-periode{font-size:13px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--turq)}
  .rl-carte h3{font-size:19px;margin:6px 0 6px}
  .rl-carte p{color:var(--doux);font-size:15px;line-height:1.5}
  .rl-etat{display:inline-block;margin-top:10px;padding:3px 10px;border-radius:99px;font-size:12px;font-weight:800;border:1px solid var(--bord);color:var(--doux)}
  .rl-etat.termine{color:#CFF7E2;border-color:rgba(61,220,132,.4);background:rgba(61,220,132,.10)}
  .rl-etat.en-cours{color:#CFF4FB;border-color:rgba(34,211,238,.45);background:rgba(34,211,238,.10)}
  .rl-bloc{margin-top:44px;background:var(--carte);border:1px solid var(--bord);border-radius:22px;padding:26px}
  .rl-bloc h2{font-size:clamp(24px,3.4vw,32px);margin-bottom:10px}
  .rl-bloc>p{color:var(--doux);line-height:1.55;max-width:760px}
  .rl-tuiles{filter:invert(1) hue-rotate(180deg) brightness(.85) saturate(.6)}
  .rl-map{height:380px;border-radius:16px;overflow:hidden;margin-top:18px;border:1px solid var(--bord);background:#0A1A22}
  .rl-legende{display:flex;flex-wrap:wrap;gap:10px 22px;margin-top:14px;font-size:14px;color:var(--doux)}
  .rl-legende span{display:inline-flex;align-items:center;gap:8px}.rl-legende i{width:12px;height:12px;border-radius:50%;display:inline-block}
  .rl-territoires{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
  .rl-territoires span{padding:5px 12px;border-radius:99px;background:rgba(245,196,81,.10);border:1px solid rgba(245,196,81,.35);color:#FBE7B5;font-size:13px;font-weight:700}
  .rl-deux{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-top:44px}.rl-deux .rl-bloc{margin-top:0}
  .rl-liste{list-style:none;padding:0;margin:14px 0 0;display:grid;gap:10px}
  .rl-liste li{padding-left:26px;position:relative;color:var(--doux);line-height:1.5}
  .rl-liste li:before{content:"";position:absolute;left:4px;top:8px;width:10px;height:10px;border-radius:50%;background:var(--vert)}
  .rl-final{text-align:center;margin-top:52px;padding:40px 22px;border-radius:26px;background:radial-gradient(circle at 50% 0,rgba(61,220,132,.18),transparent 60%),var(--carte);border:1px solid rgba(61,220,132,.3)}
  .rl-final h2{font-size:clamp(28px,4.5vw,44px)}
  .rl-final p{color:var(--doux);margin-top:10px!important}
  .rl-ban{padding:44px 0;margin:30px 0 10px}
  .rl-ban .rl-in{display:grid;grid-template-columns:1fr 1.1fr;gap:36px;align-items:center}
  .rl-ban h2{font-size:clamp(28px,4vw,42px);line-height:1.08}
  .rl-ban .rl-accroche{margin:12px 0 0!important;text-align:left}
  .rl-ban .rl-boutons{justify-content:flex-start;margin-top:22px}
  .rl-mini{position:relative;padding:18px 20px;border-radius:22px;background:var(--carte);border:1px solid var(--bord)}
  .rl-piste{position:relative;display:flex;justify-content:space-between;align-items:center;margin:8px 4px 16px}
  .rl-piste:before{content:"";position:absolute;left:0;right:0;top:50%;height:4px;margin-top:-2px;border-radius:4px;background:rgba(255,255,255,.08)}
  .rl-piste:after{content:"";position:absolute;left:0;top:50%;height:4px;margin-top:-2px;border-radius:4px;width:var(--rl-fait);
    background:linear-gradient(90deg,var(--turq),var(--vert));box-shadow:0 0 10px rgba(61,220,132,.6)}
  .rl-piste i{position:relative;z-index:1;width:16px;height:16px;border-radius:50%;background:var(--nuit);border:3px solid rgba(255,255,255,.25)}
  .rl-piste i.termine{background:var(--vert);border-color:var(--vert)}
  .rl-piste i.en-cours{border-color:var(--turq);box-shadow:0 0 0 5px rgba(34,211,238,.2)}
  .rl-mini dl{margin:0;display:grid;gap:10px}
  .rl-mini dt{font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--turq)}
  .rl-mini dd{margin:2px 0 0;color:#fff;font-weight:700}
  .rl-mini dd small{color:var(--doux);font-weight:500}
  @media (max-width:760px){.rl-ban .rl-in{grid-template-columns:1fr;gap:22px}}
  @media (max-width:760px){
    .rl-ligne{left:18px}
    .rl-etape{grid-template-columns:36px 1fr;gap:12px;margin:0 0 18px}
    .rl-point{grid-column:1;grid-row:1}
    .rl-etape:nth-child(odd) .rl-carte,.rl-etape:nth-child(even) .rl-carte{grid-column:2;grid-row:1;text-align:left}
    .rl-deux{grid-template-columns:1fr}
    .rl-rep{top:58px}.rl-map{height:300px}
  }
  @media (prefers-reduced-motion:reduce){
    .rl-carte{opacity:1;transform:none;transition:none}.rl-statut i{animation:none}.rl-point{transition:none}
  }`;
  document.head.appendChild(s);
}

function etapeHtml(e, i) {
  return `<li class="rl-etape ${e.etat}" id="rl-${e.id}" data-i="${i}">
    <div class="rl-carte"><div class="rl-periode">${esc(tr(e.periode))}</div><h3>${esc(tr(e.titre))}</h3><p>${esc(tr(e.texte))}</p>
      <span class="rl-etat ${e.etat}">${esc(tr(ETATS[e.etat]))}</span></div>
    <span class="rl-point" aria-hidden="true"></span></li>`;
}

export async function pageLancement(vue) {
  styles();
  const enCours = ETAPES.findIndex(e => e.etat !== "termine");
  vue.innerHTML = `<div class="rl">
    <div class="rl-halo" style="width:640px;height:640px;left:-220px;top:-260px;background:radial-gradient(circle,rgba(61,220,132,.16),transparent 65%)" aria-hidden="true"></div>
    <div class="rl-halo" style="width:640px;height:640px;right:-240px;top:120px;background:radial-gradient(circle,rgba(34,211,238,.12),transparent 65%)" aria-hidden="true"></div>
    <div class="rl-in">
      <header class="rl-heros">
        <img class="rl-logo" src="/assets/img/logo-allonge.png" alt="Cleaneroo" width="760" height="165">
        <h1 class="rl-titre">${tr("En route vers")} <span class="rl-grad">${tr("le lancement")}</span></h1>
        <p class="rl-accroche">${tr("Une vision. Une technologie. Une nouvelle expérience du nettoyage.")}</p>
        <div class="rl-boutons"><a class="rl-btn" href="#/devenir-cleaneur">${tr("Je deviens Cleaner")}</a><a class="rl-btn second" href="#/compte/creer">${tr("Je cherche un ménage")}</a></div>
        <p class="rl-statut"><i aria-hidden="true"></i>${lance() ? tr("Cleaneroo est lancé") : tr("Lancement prévu au printemps 2027")}</p>
      </header>
      <nav class="rl-rep" aria-label="${esc(tr("Étapes du projet"))}">${ETAPES.map((e, i) => `<button type="button" data-aller="${e.id}" class="${e.etat === "termine" ? "termine" : ""}"
        aria-label="${esc(`${tr(e.periode)} : ${tr(e.titre)}`)}" title="${esc(tr(e.titre))}">${i + 1}</button>`).join("")}</nav>
      <section aria-label="${esc(tr("Les étapes de Cleaneroo"))}">
        <div class="rl-frise">
          <svg class="rl-ligne" aria-hidden="true" preserveAspectRatio="none"><defs><linearGradient id="rlDeg" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="1000">
            <stop offset="0" stop-color="#22D3EE"/><stop offset="1" stop-color="#3DDC84"/></linearGradient></defs>
            <path class="fond" d=""/><path class="trace" d=""/></svg>
          <ol style="list-style:none;margin:0;padding:0">${ETAPES.map(etapeHtml).join("")}</ol>
        </div>
      </section>
      <section class="rl-bloc">
        <h2>${tr("Où en est-on ?")}</h2>
        <p>${tr("La carte montre où les Cleaners sont déjà inscrits, regroupés par secteur d'environ 20 km : jamais de nom ni d'adresse. Une zone n'est ouverte aux réservations qu'après vérification des dossiers par l'équipe.")}</p>
        <div class="rl-map" data-rl-carte role="img" aria-label="${esc(tr("Carte des secteurs où des Cleaners sont inscrits"))}"></div>
        <div class="rl-legende">
          <span><i style="background:#8EA3C8"></i>${tr("Inscriptions ouvertes : toute la métropole")}</span>
          <span><i style="background:#F5C451"></i>${tr("Cleaners inscrits, dossier en vérification")}</span>
          <span><i style="background:#3DDC84"></i>${tr("Cleaners validés")}</span>
          <span data-rl-resa><i style="background:${reservationsFermees() ? "transparent;border:2px solid #22D3EE" : "#22D3EE"}"></i>${reservationsFermees() ? tr("Réservations : pas encore ouvertes") : tr("Réservations ouvertes")}</span>
        </div>
        <p class="petit" style="color:var(--doux);margin-top:14px">${tr("Outre-mer : pré-inscriptions ouvertes")}</p>
        <div class="rl-territoires">${REGLES.OUTRE_MER.map(t => `<span>${esc(tr(t.nom))}</span>`).join("")}</div>
      </section>
      <div class="rl-deux">
        <section class="rl-bloc">
          <h2>${tr("Applications")}</h2>
          <p>${tr("Les applications iPhone et Android sont prévues pour février 2027. En attendant, tout se fait depuis le site, sur téléphone comme sur ordinateur.")}</p>
        </section>
        <section class="rl-bloc">
          <h2>${tr("Paiement et sécurité")}</h2>
          <ul class="rl-liste">
            <li>${tr("Paiement en ligne par Stripe, prestataire de paiement.")}</li>
            <li>${tr("Documents des Cleaners vérifiés par l'équipe avant toute mission.")}</li>
            <li>${tr("Cleaneroo est un service de mise en relation : les Cleaners sont indépendants.")}</li>
          </ul>
        </section>
      </div>
      <section class="rl-final">
        <h2>${lance() ? tr("Cleaneroo est lancé") : tr("Lancement prévu au printemps 2027")}</h2>
        <p>${tr("Inscrivez-vous dès maintenant : vous serez prévenu avant l'ouverture dans votre secteur.")}</p>
        <div class="rl-boutons"><a class="rl-btn" href="#/devenir-cleaneur">${tr("Je deviens Cleaner")}</a><a class="rl-btn second" href="#/compte/creer">${tr("Je cherche un ménage")}</a></div>
      </section>
    </div></div>`;
  traduire(vue);
  brancher(vue, enCours);
  carte(vue).catch(() => {});
}

function brancher(vue, enCours) {
  const reduit = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const frise = vue.querySelector(".rl-frise"), svg = frise.querySelector(".rl-ligne");
  const fond = svg.querySelector(".fond"), trace = svg.querySelector(".trace");
  const etapes = [...vue.querySelectorAll(".rl-etape")], boutons = [...vue.querySelectorAll(".rl-rep button")];
  let longueur = 0;
  const dimensionner = () => {
    const h = frise.offsetHeight;
    svg.setAttribute("viewBox", `0 0 4 ${h}`); svg.style.height = `${h}px`;
    const d = `M2,0 L2,${h}`; fond.setAttribute("d", d); trace.setAttribute("d", d);
    longueur = h; trace.style.strokeDasharray = `${h}`;
    svg.querySelector("#rlDeg").setAttribute("y2", String(h));   // dégradé en unités réelles : un tracé de largeur nulle n'affiche pas un dégradé « boîte englobante »
    dessiner();
  };
  // La ligne se dessine au défilement, jusqu'au point de l'étape en cours au plus (on ne trace pas l'avenir).
  const dessiner = () => {
    if (!longueur) return;
    const r = frise.getBoundingClientRect(), vu = Math.min(1, Math.max(0, (innerHeight * 0.6 - r.top) / r.height));
    const plafond = enCours < 0 ? 1 : (etapes[enCours].offsetTop + etapes[enCours].offsetHeight / 2) / frise.offsetHeight;
    const part = reduit ? plafond : Math.min(vu, plafond);
    trace.style.strokeDashoffset = `${longueur * (1 - part)}`;
  };
  // Apparition des cartes dès qu'elles entrent à l'écran ; repère « étape en cours de lecture » au milieu de l'écran.
  const apparition = new IntersectionObserver(entrees => entrees.forEach(en => { if (en.isIntersecting) { en.target.classList.add("vu"); apparition.unobserve(en.target); } }),
    { rootMargin: "0px 0px -8% 0px" });
  etapes.forEach(e => apparition.observe(e));
  const obs = new IntersectionObserver(entrees => {
    for (const en of entrees) {
      if (!en.isIntersecting) continue;
      const i = Number(en.target.dataset.i);
      boutons.forEach((b, j) => b.classList.toggle("actif", j === i));
      boutons[i]?.setAttribute("aria-current", "step");
      boutons.forEach((b, j) => j !== i && b.removeAttribute("aria-current"));
    }
  }, { rootMargin: "-35% 0px -45% 0px" });
  etapes.forEach(e => obs.observe(e));
  if (reduit) etapes.forEach(e => e.classList.add("vu"));
  boutons.forEach(b => b.addEventListener("click", () => {
    const cible = vue.querySelector(`#rl-${b.dataset.aller}`);
    cible?.scrollIntoView({ behavior: reduit ? "auto" : "smooth", block: "center" });
    cible?.querySelector(".rl-carte")?.setAttribute("tabindex", "-1"); cible?.querySelector(".rl-carte")?.focus({ preventScroll: true });
  }));
  const surDefile = () => { if (!vue.isConnected) { removeEventListener("scroll", surDefile); removeEventListener("resize", dimensionner); return; } dessiner(); };
  addEventListener("scroll", surDefile, { passive: true });
  addEventListener("resize", dimensionner);
  requestAnimationFrame(dimensionner);
  setTimeout(dimensionner, 600);
}

async function carte(vue) {
  const boite = vue.querySelector("[data-rl-carte]");
  if (!boite) return;
  const [L, secteurs, inscrits] = await Promise.all([chargerLeaflet(), secteursPublics(null).catch(() => null),
    supabase.rpc("cleaners_inscrits_publics").then(r => r.error ? [] : r.data || [], () => [])]);
  if (!boite.isConnected) return;
  const m = L.map(boite, { scrollWheelZoom: false, attributionControl: true, zoomControl: true }).setView([46.6, 2.4], 5);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap", className: "rl-tuiles" }).addTo(m);
  // Inscrits (base-inscrits-publics.sql, 14/12/2026) : secteurs d'environ 20 km, cercle d'autant plus grand qu'ils sont nombreux.
  const ins = (inscrits || []).filter(s => s.lat != null && s.lon != null);
  for (const s of ins) {
    L.circleMarker([s.lat, s.lon], { radius: Math.min(22, 7 + 3 * Math.sqrt(s.cleaners)), color: "#F5C451", weight: 2, fillColor: "#F5C451", fillOpacity: .35 })
      .bindTooltip(`${s.cleaners} ${tr(s.cleaners > 1 ? "Cleaners inscrits" : "Cleaner inscrit")}`).addTo(m);
  }
  const pts = (secteurs || []).filter(s => s.lat != null && s.lon != null);
  for (const s of pts) {
    L.circle([s.lat, s.lon], { radius: (s.rayon_km || 5) * 1000, color: "#3DDC84", weight: 1, fillColor: "#3DDC84", fillOpacity: .25 }).addTo(m);
  }
  const tous = [...ins, ...pts];
  if (tous.length) m.fitBounds(L.latLngBounds(tous.map(s => [s.lat, s.lon])).pad(0.4), { maxZoom: 8 });
}

/** Bloc de la page d'accueil (14/12/2026, Vincent : « mettre le visuel sur l'accueil ») : où en est le projet, en un coup d'œil. */
export function brancherBandeauLancement(racine) {
  const boite = racine?.querySelector("[data-bandeau-lancement]");
  if (!boite) return;
  styles();
  const faites = ETAPES.filter(e => e.etat === "termine").length;
  const iCours = ETAPES.findIndex(e => e.etat !== "termine");
  const cours = ETAPES.find(e => e.etat === "en-cours") || ETAPES[iCours];
  const suivante = ETAPES.slice(iCours + 1).find(e => e.etat === "a-venir");
  const pct = iCours < 0 ? 100 : (iCours / (ETAPES.length - 1)) * 100;
  boite.outerHTML = `<section class="rl rl-ban" aria-labelledby="rl-ban-titre">
    <div class="rl-halo" style="width:560px;height:560px;left:-200px;top:-220px;background:radial-gradient(circle,rgba(61,220,132,.14),transparent 65%)" aria-hidden="true"></div>
    <div class="rl-in">
      <div>
        <h2 id="rl-ban-titre">${tr("En route vers")} <span class="rl-grad">${tr("le lancement")}</span></h2>
        <p class="rl-accroche">${tr("Une vision. Une technologie. Une nouvelle expérience du nettoyage.")}</p>
        <p class="rl-statut"><i aria-hidden="true"></i>${lance() ? tr("Cleaneroo est lancé") : tr("Lancement prévu au printemps 2027")}</p>
        <div class="rl-boutons"><a class="rl-btn" href="#/lancement">${tr("Voir toutes les étapes")}</a></div>
      </div>
      <div class="rl-mini">
        <div class="rl-piste" style="--rl-fait:${pct}%" role="img" aria-label="${esc(`${faites} ${tr("étapes terminées sur")} ${ETAPES.length}`)}">
          ${ETAPES.map(e => `<i class="${e.etat}" title="${esc(tr(e.titre))}"></i>`).join("")}</div>
        <dl>
          <div><dt>${tr("Étapes terminées")}</dt><dd>${faites} / ${ETAPES.length}</dd></div>
          ${cours ? `<div><dt>${tr("En cours")}</dt><dd>${esc(tr(cours.titre))} <small>· ${esc(tr(cours.periode))}</small></dd></div>` : ""}
          ${suivante ? `<div><dt>${tr("Prochaine étape")}</dt><dd>${esc(tr(suivante.titre))} <small>· ${esc(tr(suivante.periode))}</small></dd></div>` : ""}
        </dl>
      </div>
    </div></section>`;
  traduire(racine.querySelector(".rl-ban") || racine);
}
