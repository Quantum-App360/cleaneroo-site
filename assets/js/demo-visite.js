// Visite guidée à partager (10/12/2026, Michael : point 3). Lien public /demo.html?visite=1 (court : /visite/) pour Vincent, un partenaire
// ou un investisseur : on choisit un rôle (client, Cleaner, particulier sans SIRET, back-office) et on suit le parcours, étape par étape,
// dans le vrai site en mode démo (demo.js : données fictives, rien de réel n'est lu ni écrit). Pas besoin d'être administrateur.
// « Tout voir en même temps » : client et Cleaner côte à côte, qui partagent la même base fictive (une réservation passe de l'un à l'autre).
import { tr, LANGUES, langue, choisirLangue } from "./langue.js";
import { photoEspace } from "./demo-ecrans.js";

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const site = (type, route = "#/", extra = {}) => `/index.html?${new URLSearchParams({ demo: type, situation: "actif", cadre: "1", ...extra })}${route}`;
const bo = onglet => `/gestion.html?${new URLSearchParams({ demo: "admin", situation: "actif", cadre: "1", onglet })}`;

/** Parcours : rôle → étapes [titre, explication, adresse]. Exporté pour les tests. */
export const PARCOURS = {
  client: { nom: "Client", photo: "particulier", phrase: "Réserver un ménage et le suivre jusqu'au bout.", etapes: [
    ["Le site", "Ce que voit un visiteur : les prestations, les prix et l'inscription.", site("visiteur")],
    ["Réserver", "Le client décrit son logement : le prix s'affiche avant de réserver, et le Cleaner ne peut pas le changer.", site("particulier", "#/reserver")],
    ["Suivre", "Chaque réservation se suit en direct : Cleaner confirmé, en route, sur place, terminé, avec photos et compte rendu.", site("particulier", "#/mes-demandes")],
    ["Ses Cleaners", "Le client garde ses Cleaners favoris et les retrouve pour ses prochains ménages.", site("particulier", "#/favoris")],
  ] },
  cleaner: { nom: "Cleaner", photo: "cleaneur", phrase: "Accepter des missions librement, être payé chaque semaine.", etapes: [
    ["Sa journée", "Le Cleaner voit ses missions du jour et peut se rendre disponible pour les urgences.", site("cleaneur", "#/compte/cleaneur", { onglet: "aujourdhui", espace: "cleaneur" })],
    ["Ses missions", "Il accepte une mission au prix fixé, ou la laisse, sans aucune sanction. Sans frais de trajet, il passe en priorité.", site("cleaneur", "#/compte/cleaneur", { onglet: "missions", espace: "cleaneur" }), '[data-sous-onglet="missions"]'],
    ["Ses revenus et ses droits", "Versement chaque vendredi. Une jauge lui montre où il en est du seuil social : au-delà, Cleaneroo prend en charge son assurance accidents du travail et sa formation.", site("cleaneur", "#/compte/cleaneur", { onglet: "compte", espace: "cleaneur" })],
  ] },
  sansSiret: { nom: "Particulier sans SIRET", photo: "cesu", phrase: "Travailler en complément de revenu, salarié d'un particulier.", etapes: [
    ["Découvrir", "La page qui explique qu'on peut travailler sans SIRET : simulateur, accès en 30 secondes, planning.", site("visiteur", "#/sans-siret")],
    ["Son espace", "Le salarié retrouve ses offres, ses contrats et ses heures. Son employeur, c'est le particulier.", site("cesu", "#/emploi-cesu")],
    ["Son profil", "Il indique ses créneaux, sa zone et ses tâches. Le particulier valide les heures, le bulletin de salaire suit.", site("cesu", "#/emploi-cesu/profil")],
  ] },
  admin: { nom: "Back-office", photo: "pro", phrase: "Piloter le lancement et rester conforme.", etapes: [
    ["Le pilote", "Des agents lisent les données et proposent quoi faire, avec leur raison. Rien ne part sans l'équipe.", bo("pilote")],
    ["Où ouvrir", "La carte d'ouverture : commune par commune, qui attend et combien de Cleaners sont prêts.", bo("villes-ouverture")],
    ["La conformité", "Les preuves que Cleaneroo n'est l'employeur de personne, exportables en PDF.", bo("conformite")],
  ] },
};
const ORDRE = ["client", "cleaner", "sansSiret", "admin"];
let etat = { role: null, i: 0, duo: false, appareil: innerWidth < 760 ? "telephone" : "ordinateur" };

function choixLangue() {
  return `<div class="vi-langues" role="group" aria-label="${esc(tr("Langue"))}">${Object.entries(LANGUES).map(([k, l]) =>
    `<button type="button" data-vi-langue="${k}" class="${k === langue ? "choisi" : ""}" title="${esc(l.nom)}"><span class="vi-drapeau">${l.drapeau}</span></button>`).join("")}</div>`;
}
function entete() {
  return `<header class="vi-haut"><a class="vi-marque" href="?visite=1"><img src="/assets/img/logo-marque.svg?v=3" alt="">CLEANEROO</a>
    <span class="vi-chip">${tr("Visite guidée · données fictives")}</span>${choixLangue()}</header>`;
}
function accueil() {
  return `${entete()}<section class="vi-intro"><h1>${tr("Découvrez Cleaneroo de l'intérieur")}</h1>
    <p>${tr("Choisissez un rôle et suivez le parcours, écran par écran. Tout est fictif : vous pouvez cliquer partout.")}</p></section>
    <div class="vi-roles">${ORDRE.map(k => { const p = PARCOURS[k];
      return `<button type="button" class="vi-role" data-vi-role="${k}" style="background-image:linear-gradient(180deg,rgba(4,16,30,.05),rgba(4,16,30,.92)),url('${photoEspace(p.photo)}')">
        <b>${esc(tr(p.nom))}</b><span>${esc(tr(p.phrase))}</span><em>${p.etapes.length} ${tr("étapes")} ›</em></button>`; }).join("")}</div>
    <div class="vi-duo-appel"><button type="button" class="vi-btn2" data-vi-duo>${tr("Tout voir en même temps : client et Cleaner côte à côte")}</button></div>`;
}
function cadre(url, largeurDispo, hauteurDispo, appareil = etat.appareil, clic = "") {
  const a = appareil === "telephone" ? { l: 390, h: 844 } : { l: 1440, h: 900 };
  const k = Math.min(1, largeurDispo / a.l, hauteurDispo / a.h);
  return `<div class="vi-cadre" style="width:${Math.round(a.l * k)}px;height:${Math.round(a.h * k)}px"><iframe src="${esc(url)}"${clic ? ` data-vi-clic="${esc(clic)}"` : ""} title="${esc(tr("Écran de démonstration"))}"
    style="width:${a.l}px;height:${a.h}px;transform:scale(${k})"></iframe></div>`;
}
function parcours() {
  const p = PARCOURS[etat.role], e = p.etapes[etat.i], large = innerWidth >= 980;
  const largeur = innerWidth - (large ? 380 : 32), hauteur = innerHeight - 140;
  return `${entete()}<div class="vi-parcours">
    <aside class="vi-etapes"><button type="button" class="vi-retour" data-vi-accueil>‹ ${tr("Changer de rôle")}</button>
      <h1>${esc(tr(p.nom))}</h1>
      <ol>${p.etapes.map((x, j) => `<li class="${j === etat.i ? "actif" : j < etat.i ? "fait" : ""}"><button type="button" data-vi-etape="${j}"><span>${j + 1}</span>${esc(tr(x[0]))}</button></li>`).join("")}</ol>
      <div class="vi-explication" aria-live="polite"><b>${esc(tr(e[0]))}</b><p>${esc(tr(e[1]))}</p></div>
      <div class="vi-nav"><button type="button" class="vi-btn2" data-vi-prec ${etat.i ? "" : "disabled"}>‹ ${tr("Précédent")}</button>
        ${etat.i < p.etapes.length - 1 ? `<button type="button" class="vi-btn" data-vi-suiv>${tr("Étape suivante")} ›</button>`
          : `<button type="button" class="vi-btn" data-vi-role="${ORDRE[(ORDRE.indexOf(etat.role) + 1) % ORDRE.length]}">${tr("Rôle suivant")} ›</button>`}</div>
      <div class="vi-appareil" role="group">${[["ordinateur", "Ordinateur"], ["telephone", "Téléphone"]].map(([k, n]) => `<button type="button" data-vi-appareil="${k}" class="${etat.appareil === k ? "choisi" : ""}">${tr(n)}</button>`).join("")}</div>
    </aside>
    <div class="vi-scene">${cadre(e[2], Math.max(300, largeur), Math.max(320, hauteur), etat.appareil, e[3] || "")}</div></div>`;
}
function duo() {
  const col = innerWidth >= 900 ? (innerWidth - 64) / 2 : innerWidth - 32;
  return `${entete()}<section class="vi-intro vi-intro-duo"><button type="button" class="vi-retour" data-vi-accueil>‹ ${tr("Changer de rôle")}</button>
    <h1>${tr("Client et Cleaner, en même temps")}</h1><p>${tr("Réservez à gauche avec le client : la mission apparaît à droite chez le Cleaner. Les deux écrans partagent les mêmes données fictives.")}</p></section>
    <div class="vi-duo"><div><h2>${tr("Client")}</h2>${cadre(site("particulier", "#/reserver"), col, innerHeight - 230, "telephone")}</div>
      <div><h2>${tr("Cleaner")}</h2>${cadre(site("cleaneur", "#/compte/cleaneur", { onglet: "missions", espace: "cleaneur" }), col, innerHeight - 230, "telephone", '[data-sous-onglet="missions"]')}</div></div>`;
}
function afficher(racine) {
  racine.className = "vi";
  racine.innerHTML = etat.duo ? duo() : etat.role ? parcours() : accueil();
  // Onglet à ouvrir dans le cadre une fois l'espace chargé (ex. « Agenda » du Cleaner).
  racine.querySelectorAll("iframe[data-vi-clic]").forEach(f => f.addEventListener("load", () => {
    let n = 0; const t = setInterval(() => { n++; const b = f.contentDocument?.querySelector(f.dataset.viClic);
      if (b && !b.hidden) { b.click(); clearInterval(t); } else if (n > 20) clearInterval(t); }, 250); }));
}

export function demarrerVisite(racine) {
  try { sessionStorage.setItem("cleaneroo-demo-resa", "ouvertes"); } catch { /* rien */ }   // la visite montre le service ouvert (données fictives)
  document.title = `${tr("Visite guidée")} · Cleaneroo`;
  const st = document.createElement("style");
  st.textContent = `
  body{background:#050816!important;color:#E8F0FF}.vi{min-height:100vh;font-family:"Plus Jakarta Sans",system-ui,sans-serif;background:radial-gradient(900px 500px at 10% -10%,rgba(15,163,150,.35),transparent),radial-gradient(800px 500px at 100% 0,rgba(10,155,214,.28),transparent),#050816}
  .vi-haut{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:14px 20px}.vi-marque{display:flex;align-items:center;gap:8px;color:#fff;text-decoration:none;font-weight:800;letter-spacing:.18em;font-size:13px}.vi-marque img{width:30px;height:30px}
  .vi-chip{padding:6px 12px;border-radius:99px;border:1px solid rgba(124,227,193,.5);color:#7CE3C1;font-size:13px;font-weight:700}
  .vi-langues{margin-left:auto;display:flex;gap:4px}.vi-langues button{border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);border-radius:10px;padding:6px 8px;cursor:pointer}.vi-langues button.choisi{border-color:#7CE3C1;background:rgba(124,227,193,.18)}
  .vi-drapeau svg{width:22px;height:15px;display:block;border-radius:2px}
  .vi-intro{max-width:900px;margin:30px auto 10px;padding:0 20px;text-align:center}.vi-intro h1{font-size:clamp(30px,4.4vw,52px);letter-spacing:-.03em;margin:0 0 10px;color:#fff}.vi-intro p{color:#BFD0E6;font-size:18px;margin:0}
  .vi-roles{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:16px;max-width:1200px;margin:28px auto;padding:0 20px}
  .vi-role{min-height:300px;border-radius:26px;border:1px solid rgba(255,255,255,.16);background-size:cover;background-position:center;color:#fff;text-align:left;padding:22px;display:flex;flex-direction:column;justify-content:flex-end;gap:6px;cursor:pointer;font:inherit;transition:transform .25s,box-shadow .25s}
  .vi-role:hover,.vi-role:focus-visible{transform:translateY(-4px);box-shadow:0 24px 60px -20px rgba(15,163,150,.7)}.vi-role b{font-size:24px}.vi-role span{color:#D5E2F3}.vi-role em{font-style:normal;color:#7CE3C1;font-weight:800}
  .vi-duo-appel{text-align:center;margin:10px 0 40px}
  .vi-btn,.vi-btn2{font:inherit;font-weight:800;border-radius:99px;padding:12px 20px;cursor:pointer}.vi-btn{border:0;background:linear-gradient(120deg,#0A9BD6,#0FA396);color:#04101E}.vi-btn2{border:1px solid rgba(124,227,193,.5);background:transparent;color:#7CE3C1}.vi-btn2:disabled{opacity:.4;cursor:default}
  .vi-parcours{display:grid;grid-template-columns:340px 1fr;gap:20px;padding:0 20px 20px}.vi-etapes h1{color:#fff;margin:8px 0 12px;font-size:28px}
  .vi-retour{background:none;border:0;color:#7CE3C1;font:inherit;font-weight:700;cursor:pointer;padding:0}
  .vi-etapes ol{list-style:none;margin:0 0 14px;padding:0;display:grid;gap:6px}.vi-etapes li button{width:100%;display:flex;align-items:center;gap:10px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:#D5E2F3;border-radius:14px;padding:10px 12px;font:inherit;cursor:pointer;text-align:left}
  .vi-etapes li button span{display:grid;place-items:center;width:26px;height:26px;border-radius:50%;background:rgba(255,255,255,.1);font-weight:800;font-size:13px}
  .vi-etapes li.actif button{border-color:#7CE3C1;background:rgba(124,227,193,.12);color:#fff}.vi-etapes li.actif span,.vi-etapes li.fait span{background:#0FA396;color:#04101E}
  .vi-explication{padding:16px;border-radius:18px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);margin-bottom:14px}.vi-explication b{color:#fff;font-size:17px}.vi-explication p{margin:6px 0 0;line-height:1.55;color:#D5E2F3}
  .vi-nav{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}.vi-appareil{display:flex;gap:6px}.vi-appareil button{border:1px solid rgba(255,255,255,.18);background:transparent;color:#D5E2F3;border-radius:99px;padding:7px 14px;font:inherit;cursor:pointer}.vi-appareil button.choisi{background:#fff;color:#04101E}
  .vi-scene{display:flex;justify-content:center;align-items:flex-start}.vi-cadre{overflow:hidden;border-radius:18px;box-shadow:0 0 0 2px rgba(255,255,255,.18),0 30px 80px -30px rgba(0,0,0,.9);background:#fff}.vi-cadre iframe{border:0;transform-origin:0 0;display:block}
  .vi-duo{display:grid;grid-template-columns:1fr 1fr;gap:24px;padding:10px 20px 30px;justify-items:center}.vi-duo h2{text-align:center;color:#7CE3C1;margin:0 0 8px}
  .vi-intro-duo{text-align:left}
  @media (max-width:979px){.vi-parcours{grid-template-columns:1fr}.vi-duo{grid-template-columns:1fr}}
  @media (prefers-reduced-motion:reduce){.vi-role{transition:none}}`;
  document.head.appendChild(st);
  afficher(racine);
  racine.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.viLangue) { try { sessionStorage.setItem("demo:cleaneroo-langue", b.dataset.viLangue); } catch { /* rien */ } choisirLangue(b.dataset.viLangue); return; }
    if (b.dataset.viRole) etat = { ...etat, role: b.dataset.viRole, i: 0, duo: false };
    else if (b.hasAttribute("data-vi-accueil")) etat = { ...etat, role: null, duo: false };
    else if (b.hasAttribute("data-vi-duo")) etat = { ...etat, duo: true };
    else if (b.dataset.viEtape) etat.i = +b.dataset.viEtape;
    else if (b.hasAttribute("data-vi-suiv")) etat.i++;
    else if (b.hasAttribute("data-vi-prec")) etat.i = Math.max(0, etat.i - 1);
    else if (b.dataset.viAppareil) etat.appareil = b.dataset.viAppareil;
    else return;
    afficher(racine); scrollTo(0, 0);
  });
  addEventListener("resize", () => afficher(racine));
}
