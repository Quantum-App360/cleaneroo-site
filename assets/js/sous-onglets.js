// Onglets à l'intérieur des espaces Cleaneur et Pro (12 novembre 2026, contrôle du site) : la page ne défile plus sur des dizaines
// d'écrans ; chaque bloc reste en place (ses boutons continuent de marcher), seul le groupe choisi est affiché. Même découpage dans
// l'appli (SousOnglets.kt). Onglet mémorisé sur l'appareil.
import { tr, traduire } from "./langue.js";
import { icone } from "./icones.js";
import { encartInstallation } from "./installation.js";
import { sansSiret } from "./menu-lateral.js";

// 01/12/2026 (prompt « L'app web au plus près de l'app iPhone ») : les rubriques suivent les onglets de l'app. Les anciennes rubriques
// restent des alias (liens, mémoire de l'appareil, appels .click() d'autres fichiers) : « gains » et « profil » ouvrent « Mon compte »…
const GROUPES = {
  // Cleaneur : Société · Accueil · Agenda · Mon compte (les Messages sont une page). Avant : Ma société · Aujourd'hui · Missions · Gains · Profil.
  cleaneur: { onglets: [["societe", "Société"], ["aujourdhui", "Accueil"], ["missions", "Agenda"], ["compte", "Mon compte"]],
    alias: { gains: "compte", profil: "compte" }, defaut: "aujourdhui", details: "compte",
    regles: [["#liste-compte-app, .encart-installation, .dossier-en-avant, #ma-formule", "compte"], ["#espace-societe", "societe"], ["#espace-salarie", "aujourdhui"], ["#cleaneur-aujourdhui", "aujourdhui"], ["#cleaneur-missions", "missions"],
      ["#cleaneur-profil", "compte"], ["#cleaneur-gains", "compte"], ["#activer-societe", "compte"],
      ["#mon-activite, #formules-cleaneur, [data-factures], .parrainage, .bloc-parrainage", "compte"], ["#bloc-invitation, #comment-cleaneur", "compte"], ["#vitrine-pro", "societe"]] },
  // Particulier : le compte en trois rubriques (l'accueil est #/tableau, les réservations #/mes-demandes).
  particulier: { onglets: [["profil", "Votre profil"], ["factures", "Paiements et factures"], ["carnet", "Carnet"], ["parrainage", "Parrainage"]],
    defaut: "profil", details: null,
    regles: [["#carnet-logement", "carnet"], [".acces-particulier, #form-profil, #equipe", "profil"], ["[data-factures]", "factures"], [".parrainage, .bloc-parrainage", "parrainage"]] },
  // Conciergerie : Aujourd'hui · Planning · Logements · Ménages · Gestion (Équipe, Indicateurs et rapports, Abonnement, Compte).
  pro: { onglets: [["aujourdhui", "Aujourd'hui"], ["planning", "Planning"], ["biens", "Logements"], ["menages", "Ménages"], ["carnet", "Carnet"], ["gestion", "Gestion"]],
    alias: { equipe: "gestion", rapports: "gestion", compte: "gestion" }, defaut: "aujourdhui", details: null,
    regles: [["#carnet-logement", "carnet"], [".entete-pro, .grille-raccourcis, #chiffres-pro, #pro-aujourdhui, #a-programmer", "aujourdhui"], ["#semaine-pro, #agenda-pro", "planning"],
      ["#carte-biens, #liste-biens, #aucun-bien, .aide-ical, .outils-biens", "biens"], ["#pro-menages, #titre-menages", "menages"], ["#pro-rapports, #titre-rapports", "gestion"],
      ["#liste-invitations, #equipe", "gestion"],
      ["#abonnement-pro, [data-factures], .parrainage, .bloc-parrainage, #vitrine-pro", "gestion"], ["details:has(#form-profil)", "gestion"]] },
};
// Hôtel ou camping : Pilotage · Rotation · Hébergements · Qualité · Gestion (même espace que la Conciergerie ; le planning et le
// calculateur de rotation vont dans Rotation, les rapports dans Qualité).
GROUPES.hotellerie = { onglets: [["aujourdhui", "Pilotage"], ["menages", "Rotation"], ["biens", "Hébergements"], ["qualite", "Qualité"], ["gestion", "Gestion"]],
  alias: { planning: "menages", rapports: "qualite", equipe: "gestion", compte: "gestion" }, defaut: "aujourdhui", details: null,
  regles: [["#hotellerie-hub", "aujourdhui"], [".calculateur-rotation", "menages"], [".entete-pro, .grille-raccourcis, #chiffres-pro, #pro-aujourdhui, #a-programmer", "aujourdhui"], ["#semaine-pro, #agenda-pro", "menages"],
    ["#carte-biens, #liste-biens, #aucun-bien, .aide-ical, .outils-biens", "biens"], ["#pro-menages, #titre-menages", "menages"], ["#pro-rapports, #titre-rapports", "qualite"],
    ["#liste-invitations, #equipe", "gestion"], ["#abonnement-pro, [data-factures], .parrainage, .bloc-parrainage, #vitrine-pro", "gestion"], ["details:has(#form-profil)", "gestion"]] };
// Professionnel (ex-Entreprise) : Accueil (prochaine prestation, chiffres, réserver) · Mon compte (société, informations, factures).
GROUPES.entreprise = { onglets: [["accueil", "Accueil"], ["compte", "Mon compte"]], alias: { prestations: "accueil" }, defaut: "accueil", details: "compte",
  regles: [["#liste-compte-app, .encart-installation", "compte"], [".entete-pro, .tuiles-chiffres, .mise-en-avant, .guide-video, .grille-raccourcis", "accueil"],
    ["details:has(#form-profil), [data-factures], .parrainage, .bloc-parrainage, #equipe, #vitrine-pro", "compte"]] };
const CLE = e => `cleaneroo-sous-onglet-${e}`;

/** Groupe d'un bloc : règle qui correspond (le bloc ou ce qu'il contient), sinon null. */
function groupeDe(el, g) {
  for (const [sel, nom] of g.regles) { try { if (el.matches(sel) || el.querySelector(sel)) return nom; } catch { /* :has non pris en charge */ } }
  if (g.details && el.tagName === "DETAILS") return g.details;
  return null;
}

/** Range chaque enfant d'un conteneur : un titre sans règle prend le groupe du bloc qui le suit, le reste celui du bloc précédent. */
function ranger(conteneur, g, depart) {
  const enfants = [...conteneur.children].filter(e => !e.classList.contains("sous-onglets"));
  let courant = depart;
  enfants.forEach((el, i) => {
    if (el.id === "missions-cleaneur") { el.dataset.sous = "tous"; ranger(el, g, courant); return; }
    if (el.dataset.toujours) { el.dataset.sous = "tous"; return; }
    let nom = groupeDe(el, g);
    if (!nom && /^H[23]$/.test(el.tagName)) nom = enfants.slice(i + 1).map(x => x.id === "missions-cleaneur" ? null : groupeDe(x, g)).find(Boolean) || courant;
    courant = nom || courant;
    el.dataset.sous = courant;
  });
}

/* « Mon compte » en liste, comme l'app (01/12/2026) : tuile d'icône colorée, libellé, chevron. Une ligne ouvre une rubrique de la
 * page (et fait défiler jusqu'au bloc), une autre page, ou déconnecte. [libellé, icône, couleur, rubrique, bloc ou page]. */
const LIGNES_COMPTE = {
  cleaneur: [["Votre profil", "cleaneurs", "#12A234", "compte", "cleaneur-profil"], ["Dossier professionnel", "document", "#3D7FE8", "compte", "dossier"],
    ["Revenus et versements", "paiement", "#0FA396", "compte", "cleaneur-gains"], ["Mes versements (IBAN)", "carte-bancaire", "#0B7F75", "compte", "versements"], ["Mon activité et cotisations", "credit-impot", "#DE8200", "compte", "mon-activite"],
    ["Contrat de prestataire", "cadenas", "#7A5CF0", null, "#/conditions-cleaneurs"], ["Créer ma micro-entreprise", "document", "#0E9FD3", null, "#/creer-micro-entreprise", "sansSiret"],
    ["Assistance", "message", "#0A9BD6", null, "#/aide"]],
  particulier: [["Votre profil", "equipe", "#0A9BD6", "profil", null], ["Adresses et sites", "cle", "#0FA396", null, "#/mes-biens"],
    ["Paiements et factures", "paiement", "#3D7FE8", "factures", null], ["Mes Cleaneurs favoris", "coeur", "#E5383B", null, "#/favoris"],
    ["Parrainage", "cadeau", "#DE8200", "parrainage", null], ["Assistance", "message", "#6E737D", null, "#/aide"]],
  entreprise: [["Votre profil et votre société", "bureaux", "#3D7FE8", "compte", "form-profil"], ["Adresses et sites", "cle", "#0FA396", null, "#/mes-biens"],
    ["Paiements et factures", "paiement", "#0A9BD6", "compte", "factures-entreprise"], ["Mes Cleaneurs favoris", "coeur", "#E5383B", null, "#/favoris"],
    ["Assistance", "message", "#6E737D", null, "#/aide"]],
};
function listeCompte(c, espace, choisir) {
  const lignes = (LIGNES_COMPTE[espace] || []).filter(l => l[5] !== "sansSiret" || sansSiret());
  if (!lignes.length || c.querySelector("#liste-compte-app")) return;
  const d = document.createElement("div");
  d.id = "liste-compte-app"; d.className = "liste-compte-app carte";
  if (espace === "particulier") d.dataset.toujours = "1";
  d.innerHTML = lignes.map(([t, ic, coul, sous, cible], i) => `<a class="ligne-compte-app" href="${cible?.startsWith("#/") ? cible : "#"}" data-ligne="${i}">
      <span class="tuile-ligne" style="background:${coul}">${icone(ic)}</span><span class="libelle-ligne">${tr(t)}</span><span class="chevron" aria-hidden="true">›</span></a>`).join("")
    + `<button type="button" class="ligne-compte-app sortie" data-sortie><span class="tuile-ligne" style="background:#C4343F">${icone("agrandir")}</span><span class="libelle-ligne">${tr("Se déconnecter")}</span></button>`;
  c.prepend(d);
  // Dossier Cleaner pas encore validé (08/12/2026) : il passe avant la liste, tout en haut de « Mon compte ».
  const dossier = c.querySelector(":scope > .dossier-en-avant");
  if (dossier) d.before(dossier);
  encartInstallation(d);
  if (espace === "particulier") d.previousElementSibling?.classList.contains("encart-installation") && (d.previousElementSibling.dataset.toujours = "1");
  d.addEventListener("click", e => {
    if (e.target.closest("[data-sortie]")) { document.getElementById("deconnexion-compte")?.click(); return; }
    const a = e.target.closest("[data-ligne]"); if (!a) return;
    const [, , , sous, cible] = lignes[Number(a.dataset.ligne)];
    if (cible?.startsWith("#/")) return;   // autre page : lien normal
    e.preventDefault();
    if (sous) choisir(sous);
    const bloc = cible && (document.getElementById(cible) || (cible === "factures-entreprise" ? c.querySelector("[data-factures]") : null));
    const ouvrir = bloc?.closest("details"); if (ouvrir) ouvrir.open = true;
    (bloc || c).scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

export function installerSousOnglets(vue, espace) {
  const g = GROUPES[espace], c = vue.querySelector(".contenu-onglet");
  if (!g || !c) return;
  let actif = g.defaut;
  const alias = id => (g.alias || {})[id] || id;
  try { actif = alias(localStorage.getItem(CLE(espace)) || g.defaut); } catch { /* rien */ }
  if (!g.onglets.some(([id]) => id === actif)) actif = g.defaut;
  const barre = document.createElement("nav");
  barre.className = "sous-onglets"; barre.setAttribute("aria-label", tr("Rubriques de l'espace"));
  barre.innerHTML = g.onglets.map(([id, nom]) => `<button type="button" data-sous-onglet="${id}">${nom}</button>`).join("")
    // Anciennes rubriques : boutons cachés qui ouvrent la nouvelle (les autres fichiers peuvent toujours les « cliquer »).
    + Object.keys(g.alias || {}).map(id => `<button type="button" data-sous-onglet="${id}" data-alias hidden></button>`).join("");
  c.prepend(barre); traduire(barre);
  const choisir = (id, defiler = false) => {
    id = alias(id);
    actif = id; c.dataset.sousActif = id;
    barre.querySelectorAll("button:not([data-alias])").forEach(b => { const oui = b.dataset.sousOnglet === id; b.classList.toggle("choisi", oui); b.setAttribute("aria-pressed", String(oui)); });
    try { localStorage.setItem(CLE(espace), id); } catch { /* rien */ }
    dispatchEvent(new CustomEvent("cleaneroo:sous-onglet", { detail: { espace, id } }));
    if (defiler) barre.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  barre.onclick = e => { const b = e.target.closest("[data-sous-onglet]"); if (b) choisir(b.dataset.sousOnglet, true); };
  let attente = null;
  listeCompte(c, espace, id => choisir(id, false));
  // Onglets sans contenu (ex. « Ma société » pour un Cleaneur indépendant) : masqués ; une société ouvre par défaut sur « Ma société ».
  const tout = () => { ranger(c, g, g.defaut);
    barre.querySelectorAll("[data-sous-onglet]:not([data-alias])").forEach(b => { b.hidden = !c.querySelector(`[data-sous="${b.dataset.sousOnglet}"]`) && b.dataset.sousOnglet !== g.defaut; }); };
  tout();
  let memorise = null; try { memorise = localStorage.getItem(CLE(espace)); } catch { /* rien */ }
  if (memorise) actif = alias(memorise);
  // Entreprise de nettoyage (24/12/2026) : son accueil est le tableau de bord de la société, pas l'accueil d'un Cleaner seul.
  if (c.querySelector("#espace-societe") && (!memorise || alias(memorise) === "aujourdhui")) actif = "societe";
  if (barre.querySelector(`[data-sous-onglet="${actif}"]`)?.hidden) actif = g.defaut;
  choisir(actif);
  new MutationObserver(() => { clearTimeout(attente); attente = setTimeout(tout, 60); }).observe(c, { childList: true, subtree: true });
  // Un lien vers un bloc d'un autre onglet (ex. « Missions disponibles ») ouvre d'abord le bon onglet.
  c.addEventListener("click", e => {
    const a = e.target.closest('a[href^="#"]:not([href^="#/"])');
    const cible = a && document.getElementById(a.getAttribute("href").slice(1));
    const nom = cible?.closest("[data-sous]:not([data-sous='tous'])")?.dataset.sous;
    if (nom && nom !== actif) choisir(nom);
    // 02/01/2027 : l'adresse ne change pas (« #liste-biens » était lu comme une page inconnue et renvoyait à l'accueil du site).
    if (cible) { e.preventDefault(); const plie = cible.closest("details"); if (plie) plie.open = true; requestAnimationFrame(() => cible.scrollIntoView({ behavior: "smooth", block: "start" })); }
  }, true);
  styles(g);
}

function styles() {
  if (document.getElementById("styles-sous-onglets")) return;
  const s = document.createElement("style"); s.id = "styles-sous-onglets";
  const tous = Object.values(GROUPES).flatMap(g => g.onglets.map(([id]) => id));
  s.textContent = `.sous-onglets{position:sticky;top:76px;z-index:20;display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin:0 0 18px;padding:6px;
      background:color-mix(in srgb,var(--surface) 92%,transparent);backdrop-filter:blur(8px);border:1px solid var(--separateur);border-radius:16px}
    .sous-onglets::-webkit-scrollbar{display:none}
    .sous-onglets button{flex:1 0 auto;min-height:42px;padding:0 16px;border:0;border-radius:12px;background:none;font:inherit;font-weight:700;font-size:15px;color:var(--texte2);cursor:pointer;white-space:nowrap}
    .sous-onglets button.choisi{background:var(--primaire);color:var(--fond);box-shadow:0 4px 12px rgba(20,107,99,.25)}
    ${[...new Set(tous)].map(id => `[data-sous-actif="${id}"] [data-sous]:not([data-sous="${id}"]):not([data-sous="tous"])`).join(",")}{display:none!important}
    @media (max-width:560px){.sous-onglets{top:64px;border-radius:14px}.sous-onglets button{padding:0 12px;font-size:14px}}`;
  document.head.appendChild(s);
}
