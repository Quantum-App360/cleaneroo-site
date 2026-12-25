// Deux interfaces bien séparées (18 novembre 2026) : le mode client (Particulier, Entreprise, Conciergerie, Hôtels et campings)
// et le mode Cleaneur. Un interrupteur « Mode Cleaneur » / « Retour mode client » passe de l'une à l'autre, avec une animation.
// En mode Cleaneur, un visiteur choisit : Cleaneur indépendant, ou référencer sa société de nettoyage.
// Même fonctionnement dans l'application (ModeCleaneur.kt).
import { tr, traduire } from "./langue.js";
import { icone } from "./icones.js";

const CLE = "cleaneroo-mode";                 // visiteurs : mode de l'appareil (suit les pages ouvertes)
const CLE_COMPTES = "cleaneroo-mode-comptes";   // double profil : dernier espace utilisé, par compte (27/11/2026)
export const ESPACES_CLIENT = ["particulier", "entreprise", "pro", "hotellerie"];
const moi = () => { try { return JSON.parse(localStorage.getItem("cleaneroo-moi") || "null"); } catch { return null; } };
const lireComptes = () => { try { return JSON.parse(localStorage.getItem(CLE_COMPTES) || "{}") || {}; } catch { return {}; } };

/** Profils du compte (27/11/2026, Michael) : l'espace vient toujours du profil ; l'interrupteur n'existe que pour un double profil. */
export function profilsDe(p) {
  if (!p || p.role === "admin") return { client: false, cleaneur: false };
  const st = p.statuts || [];
  return { client: st.some(x => ESPACES_CLIENT.includes(x)) || (!st.length && p.espace !== "cleaneur"),
           cleaneur: st.includes("cleaneur") || (!st.length && p.espace === "cleaneur") };
}
export const estDoubleProfil = p => { const x = profilsDe(p); return x.client && x.cleaneur; };

export function modeCleaneur() {
  const p = moi();
  if (p && p.role !== "admin") {
    const x = profilsDe(p);
    if (x.cleaneur && !x.client) return true;          // Cleaneur seul : toujours son espace Cleaneur
    if (x.client && !x.cleaneur) return false;         // client seul : toujours son espace client
    const m = lireComptes()[p.id || "?"];
    return m ? m === "cleaneur" : p.espace === "cleaneur";   // double profil : dernier espace utilisé, sinon l'espace principal
  }
  try { return localStorage.getItem(CLE) === "cleaneur"; } catch { return false; }
}
export function fixerMode(cleaneur) {
  const p = moi();
  try {
    if (p && estDoubleProfil(p)) localStorage.setItem(CLE_COMPTES, JSON.stringify({ ...lireComptes(), [p.id || "?"]: cleaneur ? "cleaneur" : "client" }));
    else if (!p) localStorage.setItem(CLE, cleaneur ? "cleaneur" : "client");
  } catch { /* navigation privée */ }
  document.body.classList.toggle("mode-cleaneur", modeCleaneur());
}

/** Nom de l'espace client d'un double profil (Particulier, Entreprise…). */
const NOMS_CLIENT = { particulier: "Particulier", entreprise: "Professionnel", pro: "Conciergerie", hotellerie: "Hôtel ou camping" };
const espaceClientDe = p => ESPACES_CLIENT.includes(p?.espace) ? p.espace : (p?.statuts || []).find(x => ESPACES_CLIENT.includes(x)) || "particulier";

/** Compte à un seul profil (27/11/2026) : pastille vers la présentation de l'autre espace, avec l'adhésion intégrée (mes-espaces.js). */
function pastilleEspace(p) {
  const cl = profilsDe(p).cleaneur;
  return `<a class="pastille-espace" href="#/espace/${cl ? "particulier" : "cleaneur"}">${icone(cl ? "logement" : "cleaneurs")}<span>${tr(cl ? "Réserver pour moi" : "Devenir Cleaner")}</span></a>`;
}

/** Interrupteur : pour tout compte connecté (27/11/2026) ; double profil → bascule, un seul profil → ajout de l'autre espace.
 *  Visiteur : lien « Devenir Cleaneur » ou retour. */
export function boutonMode() {
  const p = moi();
  // Visiteur : l'interrupteur « Client | Cleaner » de l'en-tête suffit ; le lien « Accueil clients » (qui débordait sous l'en-tête
  // du téléphone) est retiré côté Cleaner (01/12/2026).
  if (!p) return modeCleaneur() ? ""
    : `<a class="lien-connexion lien-mode" href="#/devenir-cleaneur">${tr("Devenir Cleaner")}</a>`;
  if (p.role === "admin") return "";
  if (!estDoubleProfil(p)) return pastilleEspace(p);
  const c = modeCleaneur();
  return `<button type="button" class="bascule-mode${c ? " actif" : ""}" data-bascule-mode aria-pressed="${c}">
    <span class="interrupteur" aria-hidden="true"><i></i></span><span>${tr(NOMS_CLIENT[espaceClientDe(p)])} | ${tr("Cleaneur")}</span></button>`;
}

/** Visiteur (01/12/2026, Vincent) : interrupteur « Cleaner » dans l'en-tête, à côté de « Être rappelé », à toutes les largeurs.
 *  Éteint : site client ; allumé : pages Cleaner (#/mode-cleaneur). Les comptes connectés gardent boutonMode(). */
export function basculeVisiteur() {
  const c = modeCleaneur();
  return `<button type="button" class="bascule-visiteur${c ? " actif" : ""}" data-bascule-mode aria-pressed="${c}" aria-label="${tr("Mode Cleaner")}"
    title="${tr(c ? "Revenir au site client" : "Passer en mode Cleaner")}"><span class="cote-client">${tr("Client")}</span><span class="interrupteur" aria-hidden="true"><i></i></span><span class="cote-cleaner">${tr("Espace Cleaner")}</span></button>`;
}

/** Transition de l'interrupteur des visiteurs (01/12/2026, refaite à la demande de Vincent, environ 1,1 s) :
 *  1. le curseur glisse ; 2. un rideau aux couleurs de l'espace d'arrivée s'ouvre en cercle depuis l'interrupteur, avec des
 *  halos lumineux et des bulles qui montent ; 3. au centre, la tuile du logo apparaît avec un léger rebond, puis le nom de
 *  l'espace, sa promesse et une barre qui se remplit ; 4. la page change dessous, le rideau s'efface en s'agrandissant
 *  et le nouveau contenu arrive en fondu. Rien de tout cela si l'appareil demande moins d'animations. */
function transitionCourte(versCleaneur, origine, puis) {
  document.querySelectorAll(".bascule-visiteur").forEach(b => { b.classList.toggle("actif", versCleaneur); b.setAttribute("aria-pressed", String(versCleaneur)); });
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { puis(); return; }
  const r = origine?.getBoundingClientRect(), x = r ? r.left + r.width / 2 : innerWidth - 60, y = r ? r.top + r.height / 2 : 30;
  const bulles = Array.from({ length: 10 }, (_, i) => `<i style="left:${6 + i * 9.5 + Math.random() * 5}%;--t:${10 + Math.round(Math.random() * 26)}px;--d:${Math.round(Math.random() * 260)}ms;--h:${40 + Math.round(Math.random() * 35)}vh"></i>`).join("");
  const v = document.createElement("div");
  v.className = `transition-mode ${versCleaneur ? "vers-cleaneur" : "vers-client"}`;
  v.setAttribute("aria-hidden", "true");
  v.style.setProperty("--x", `${x}px`); v.style.setProperty("--y", `${y}px`);
  v.innerHTML = `<span class="tm-halo h1"></span><span class="tm-halo h2"></span><span class="tm-bulles">${bulles}</span>
    <span class="tm-centre"><span class="tm-tuile"><img src="/assets/img/logo-marque-400.webp" alt="" width="168" height="168"></span>
      <b>${tr(versCleaneur ? "Espace Cleaner" : "Espace client")}</b>
      <small>${tr(versCleaneur ? "Vos missions, près de chez vous" : "Le ménage, 100 % digitalisé et sécurisé")}</small>
      <span class="tm-barre"><i></i></span></span>`;
  setTimeout(() => {
    document.body.append(v);
    setTimeout(() => {
      puis(); scrollTo(0, 0);
      const vue = document.getElementById("vue");
      vue?.classList.remove("entree-mode"); void vue?.offsetWidth; vue?.classList.add("entree-mode");
      setTimeout(() => vue?.classList.remove("entree-mode"), 800);
      setTimeout(() => v.classList.add("sort"), 140);
    }, 760);
    setTimeout(() => v.remove(), 1500);
  }, 170);   // le curseur a glissé avant que le rideau s'ouvre
}

/** Transition « mousse et raclette » (18 novembre 2026) : des bulles de savon gonflent et couvrent l'écran,
 * l'interface change sous la mousse, puis une raclette de laveur de vitres (lame + poignée en T) nettoie l'écran
 * en 4 passages horizontaux, en zigzag de haut en bas, en laissant des gouttes ; des étincelles de propreté brillent à la fin.
 * Mousse verte vers le mode Cleaneur, bleue vers le mode client (≈ 2,6 s ; jamais plus de 4 s). */
const BANDES = 4, PASSE_MS = 330;
function animer(versCleaneur, puis) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { puis(); return; }
  const l = innerWidth, h = innerHeight, hb = h / BANDES, pas = Math.max(64, Math.min(l, h) / 6.5);
  // Mousse découpée en bandes : chaque passage de la raclette essuie la sienne.
  const bandes = Array.from({ length: BANDES }, (_, k) => {
    const bulles = [];
    for (let y = -pas / 2; y < hb + pas / 2; y += pas * 0.75)
      for (let x = -pas / 2 + Math.random() * pas * 0.4; x < l + pas; x += pas * 0.8) {
        const t = pas * (1.05 + Math.random() * 0.6), yy = y + (Math.random() - 0.5) * pas * 0.3;
        bulles.push(`<i style="left:${x - t / 2}px;top:${yy - t / 2}px;width:${t}px;height:${t}px;animation-delay:${Math.round(((BANDES - k) * hb - yy) / h * 260 + Math.random() * 160)}ms"></i>`);
      }
    return `<div class="bande-mousse" style="top:${k * hb}px;height:${hb + 1}px">${bulles.join("")}</div>`;
  });
  const gouttes = [], etincelles = [];
  for (let k = 0; k < BANDES; k++) for (let i = 0; i < 4; i++)
    gouttes.push(`<u style="left:${6 + Math.random() * 88}%;top:${(k + 0.15 + Math.random() * 0.7) * 100 / BANDES}%;animation-delay:${760 + k * PASSE_MS + 120 + i * 50}ms"></u>`);
  for (let i = 0; i < 8; i++) etincelles.push(`<s style="left:${8 + Math.random() * 84}%;top:${8 + Math.random() * 80}%;animation-delay:${760 + BANDES * PASSE_MS + 60 + i * 80}ms;--t:${18 + Math.random() * 22}px"></s>`);
  const v = document.createElement("div");
  v.className = `mousse-mode ${versCleaneur ? "vers-cleaneur" : "vers-client"}`;
  v.setAttribute("aria-hidden", "true");
  v.innerHTML = `<div class="mousse">${bandes.join("")}</div><b class="mousse-titre">${tr(versCleaneur ? "Mode Cleaneur" : "Mode client")}</b>
    <div class="raclette"><span class="lame"></span><span class="tige"></span><span class="poignee"></span></div>${gouttes.join("")}${etincelles.join("")}<div class="reflet"></div>`;
  document.body.append(v);
  setTimeout(puis, 620);                        // l'interface change pendant que la mousse couvre l'écran
  // Essuyage piloté image par image : la mousse disparaît exactement derrière la lame.
  setTimeout(() => {
    const rac = v.querySelector(".raclette"), bandesEl = [...v.querySelectorAll(".bande-mousse")], lr = 30, marge = 130;
    rac.style.height = `${hb}px`;
    const debut = performance.now(), duree = PASSE_MS * 0.9;
    const image = maintenant => {
      if (!v.isConnected) return;
      const t = maintenant - debut, k = Math.min(BANDES - 1, Math.floor(t / PASSE_MS));
      const p = Math.min(1, Math.max(0, (t - k * PASSE_MS) / duree)), droite = k % 2 === 0;
      // Bord de la lame : de -marge à l + marge (vers la droite), ou l'inverse
      const bord = droite ? -marge + p * (l + 2 * marge) : l + marge - p * (l + 2 * marge);
      rac.style.transform = droite ? `translate(${bord - lr}px, ${k * hb}px)` : `translate(${bord}px, ${k * hb}px) scaleX(-1)`;
      bandesEl.forEach((el, i) => {
        if (i < k) el.style.clipPath = i % 2 === 0 ? "inset(0 0 0 100%)" : "inset(0 100% 0 0)";
        else if (i === k) { const e = Math.min(l, Math.max(0, droite ? bord : l - bord)); el.style.clipPath = droite ? `inset(0 0 0 ${e}px)` : `inset(0 ${e}px 0 0)`; }
      });
      if (k === 1 && p > 0.4) v.querySelector(".mousse-titre")?.classList.add("parti");
      if (t < BANDES * PASSE_MS) requestAnimationFrame(image);
      else { bandesEl.forEach(el => el.style.clipPath = "inset(0 0 0 100%)"); rac.style.display = "none"; }
    };
    requestAnimationFrame(image);
  }, 760);
  setTimeout(() => v.remove(), 760 + BANDES * PASSE_MS + 1100);
  setTimeout(() => v.isConnected && v.remove(), 4000);   // jamais plus de 4 s
}

/** Bascule (double profil) : vers son espace Cleaneur ou son tableau de bord client. */
export function basculer() {
  const p0 = moi();
  if (!p0) {   // visiteur : site client ⇄ pages Cleaner (01/12/2026)
    const vers = !modeCleaneur(), dansAppli = /^\/(index\.html)?$/.test(location.pathname);
    transitionCourte(vers, document.activeElement?.closest?.("[data-bascule-mode]") || document.querySelector(".bascule-visiteur"), () => {
      fixerMode(vers);
      const cible = vers ? "#/mode-cleaneur" : "#/";
      if (dansAppli) { location.hash = cible; window.dispatchEvent(new Event("cleaneroo-mode")); } else location.href = "/" + cible;
    });
    return;
  }
  if (p0.role === "admin") return;
  // Compte à un seul profil (27/11/2026, Michael : interrupteur pour tous) : l'autre espace s'ajoute en un geste
  // (page « Ajouter cet espace à mon compte » de compte.js) ; il devient ensuite un double profil.
  if (!estDoubleProfil(p0)) { location.hash = profilsDe(p0).cleaneur ? "#/espace/particulier" : "#/espace/cleaneur"; return; }
  const vers = !modeCleaneur();
  animer(vers, () => {
    fixerMode(vers);
    majPastilleMode();
    // Vers le mode Cleaneur : on arrive sur l'espace de travail (Accueil du jour), pas sur une page d'explications.
    if (vers) { try { localStorage.setItem("cleaneroo-sous-onglet-cleaneur", "aujourdhui"); } catch { /* rien */ } }
    const p = moi();
    location.hash = vers ? "#/compte/cleaneur" : espaceClientDe(p) === "particulier" ? "#/tableau" : `#/compte/${espaceClientDe(p)}`;
    window.dispatchEvent(new Event("cleaneroo-mode"));
  });
}

/** Nombre de choses qui attendent dans l'autre espace (a-faire.js), affiché sur l'interrupteur d'un double profil. */
let enAttenteAutre = 0;
export function fixerAttenteAutre(n) { enAttenteAutre = n || 0; majPastilleMode(); }

/** Interrupteur compact de l'en-tête (20/11/2026), seulement pour un double profil (27/11/2026), avec la pastille de l'autre espace. */
export function majPastilleMode() {
  document.querySelector(".pastille-mode")?.remove();
  const zone = document.querySelector(".entete .actions-entete");
  if (!zone) return;
  let b = zone.querySelector(".bascule-mini");
  const p = moi();
  // Une seule pastille « Devenir Cleaner / Réserver pour moi » (02/12/2026 : elle apparaissait deux fois, celle de l'en-tête
  // et celle ajoutée ici) : on les retire toutes avant d'en remettre une.
  zone.querySelectorAll(".pastille-espace").forEach(x => x.remove());
  if (!p || p.role === "admin") { b?.remove(); return; }
  if (!estDoubleProfil(p)) { b?.remove(); zone.insertAdjacentHTML("afterbegin", pastilleEspace(p)); traduire(zone.querySelector(".pastille-espace")); return; }
  if (!b) {
    b = document.createElement("button");
    b.type = "button"; b.className = "bascule-mini"; b.setAttribute("data-bascule-mode", "");
    zone.prepend(b);
  }
  const c = modeCleaneur();
  const autre = tr(c ? NOMS_CLIENT[espaceClientDe(p)] : "Cleaneur");
  b.classList.toggle("actif", c);
  b.setAttribute("aria-pressed", String(c));
  b.title = `${tr(estDoubleProfil(p) ? "Passer à l'espace" : "Ajouter l'espace")} ${autre}${enAttenteAutre ? ` (${enAttenteAutre} ${tr(enAttenteAutre > 1 ? "choses vous attendent" : "chose vous attend")})` : ""}`;
  b.setAttribute("aria-label", b.title);
  b.innerHTML = `<span class="interrupteur" aria-hidden="true"><i></i></span><small>${tr(c ? "Cleaneur" : NOMS_CLIENT[espaceClientDe(p)])}</small>${enAttenteAutre ? `<span class="pastille-autre">${enAttenteAutre > 9 ? "9+" : enAttenteAutre}</span>` : ""}`;
}

/** Branche tous les interrupteurs présents dans la page (délégation : un seul écouteur). */
export function brancherBascule() {
  majPastilleMode();
  if (document.body.dataset.basculeBranchee) return;
  document.body.dataset.basculeBranchee = "1";
  document.addEventListener("click", e => {
    if (e.target.closest("[data-bascule-mode]")) { e.preventDefault(); basculer(); }
  });
  document.body.classList.toggle("mode-cleaneur", modeCleaneur());
}

/** Accueil du mode Cleaneur : deux façons de rejoindre Cleaneroo. */
export function blocChoixCleaneur() {
  return `<div class="choix-cleaneur">
    <a class="carte choix-cleaneur-carte" href="#/compte/cleaneur/independant">${icone("cleaneurs", { tuile: true })}
      <div><b>${tr("Je suis Cleaneur indépendant")}</b>
      <p class="petit">${tr("Auto-entrepreneur : choisissez vos missions près de chez vous, déroulé guidé, paiement après validation du client.")}</p></div>
      <span class="aller" aria-hidden="true">›</span></a>
    <a class="carte choix-cleaneur-carte" href="#/compte/cleaneur/societe">${icone("bureaux", { tuile: true })}
      <div><b>${tr("Je référence ma société de nettoyage")}</b>
      <p class="petit">${tr("Vous avez des salariés : planning, missions attribuées à vos équipes, factures au nom de la société.")}</p></div>
      <span class="aller" aria-hidden="true">›</span></a>
    <div data-carte-cesu hidden></div>
  </div>`;
}
