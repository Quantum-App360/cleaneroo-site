// Petit « i » d'explication (17/12/2026, demande de Michael) : à côté des mots CESU, TESE, Cesu+ et SIRET dans les titres, les libellés
// et les cases à cocher, pour ceux qui ne connaissent pas. L'explication s'ouvre au survol (souris), au toucher (téléphone) ou au clavier.
// Ajouté automatiquement à chaque affichage de page (observateur sur #vue), à la première apparition de chaque mot.
import { tr } from "./langue.js";

const TERMES = [
  { cle: "cesu_plus", motif: /\bCesu\s?\+|\bCESU\s?\+/, titre: "Cesu+",
    texte: "Option gratuite du Cesu : l'Urssaf prélève le salaire et les cotisations sur le compte de l'employeur, puis verse le salaire au salarié. L'employeur peut aussi recevoir son crédit d'impôt tout de suite." },
  { cle: "cesu", motif: /\bCESU\b|\bCesu\b/, titre: "CESU",
    texte: "Le chèque emploi service universel est le service de l'Urssaf qui permet à un particulier de déclarer et payer simplement la personne qui travaille chez lui. Le salarié a un vrai contrat, un bulletin de salaire, des congés payés et ses droits (retraite, chômage, maladie). Aucun SIRET n'est demandé." },
  { cle: "tese", motif: /\bTESE\b|\bTese\b/, titre: "TESE",
    texte: "Le titre emploi service entreprise est le service de l'Urssaf qui permet à une entreprise (hôtel, camping, conciergerie) de déclarer simplement ses salariés : l'Urssaf calcule les cotisations et fait le bulletin de salaire. Pour le salarié : un vrai contrat de travail, sans SIRET." },
  { cle: "sexe", motif: /^\s*Sexe\b/, titre: "Pourquoi cette question ?",
    texte: "Chaque année, Cleaneroo doit déclarer au préfet le nombre de personnes qu'il aide à trouver un emploi, réparties par âge et par sexe (article R5323-8 du Code du travail). Votre réponse sert uniquement à ces chiffres : elle n'est jamais montrée aux employeurs et n'a aucun effet sur les offres que vous recevez." },
  { cle: "naissance", motif: /Année de naissance/, titre: "Pourquoi cette question ?",
    texte: "Elle sert à la même déclaration annuelle au préfet (âge des personnes accompagnées vers l'emploi) et à vérifier l'âge minimum : 16 ans pour le CESU, 18 ans pour le TESE. Elle n'est jamais montrée aux employeurs." },
  { cle: "siret", motif: /\bSIRET\b/, titre: "SIRET",
    texte: "Numéro qui identifie une entreprise, par exemple une micro-entreprise. Il est demandé aux Cleaners indépendants, jamais aux salariés en CESU ou en TESE." },
];
const CIBLES = "h1, h2, h3, h4, legend, label > span, .case > span, .czp-titre, .titre-section, .cz-sur, .czs-sur, .czh-annee, .czo-onglet, summary";

let bulle = null, ouvertPar = null;
function creerBulle() {
  if (bulle) return bulle;
  bulle = document.createElement("div");
  bulle.className = "glossaire-bulle"; bulle.id = "glossaire-bulle"; bulle.setAttribute("role", "tooltip"); bulle.hidden = true;
  document.body.appendChild(bulle);
  document.addEventListener("keydown", e => { if (e.key === "Escape") fermer(); });
  document.addEventListener("click", e => { if (ouvertPar && !e.target.closest(".glossaire-i") && !e.target.closest(".glossaire-bulle")) fermer(); });
  addEventListener("scroll", () => fermer(), { passive: true });
  return bulle;
}
function ouvrir(bouton) {
  const t = TERMES.find(x => x.cle === bouton.dataset.glossaire); if (!t) return;
  const b = creerBulle();
  b.innerHTML = `<b>${tr(t.titre)}</b><span>${tr(t.texte)}</span>`;
  b.hidden = false; ouvertPar = bouton; bouton.setAttribute("aria-expanded", "true"); bouton.setAttribute("aria-describedby", b.id);
  const r = bouton.getBoundingClientRect(), l = Math.min(320, innerWidth - 24);
  b.style.width = l + "px";
  const x = Math.max(12, Math.min(innerWidth - l - 12, r.left + r.width / 2 - l / 2));
  const haut = r.top > b.offsetHeight + 20;
  b.style.left = x + "px"; b.style.setProperty("--fleche", Math.max(16, Math.min(l - 16, r.left + r.width / 2 - x)) + "px"); b.style.top = (haut ? r.top - b.offsetHeight - 10 : r.bottom + 10) + "px";
  b.dataset.sens = haut ? "haut" : "bas";
}
function fermer() {
  if (!bulle || bulle.hidden) return;
  bulle.hidden = true; ouvertPar?.setAttribute("aria-expanded", "false"); ouvertPar?.removeAttribute("aria-describedby"); ouvertPar = null;
}
const bouton = t => `<button type="button" class="glossaire-i" data-glossaire="${t.cle}" aria-expanded="false" aria-label="${tr("Qu'est-ce que")} ${t.titre} ?">i</button>`;

/** Ajoute le « i » après les éléments de la zone qui parlent de CESU, TESE, Cesu+ ou SIRET (une seule fois par élément). */
export function brancherGlossaire(racine = document.getElementById("vue")) {
  if (!racine) return;
  racine.querySelectorAll(CIBLES).forEach(el => {
    if (el.dataset.glossaireFait || el.closest("a, button:not(.czo-onglet), .glossaire-bulle, .ss-hero h1") || el.querySelector(".glossaire-i")) return;
    const texte = el.textContent || "";
    // Un champ peut désigner son terme lui-même (data-glossaire-terme) : le « i » apparaît alors dans toutes les langues.
    const t = el.dataset.glossaireTerme ? TERMES.find(x => x.cle === el.dataset.glossaireTerme) : TERMES.find(x => x.motif.test(texte));
    el.dataset.glossaireFait = "1";
    // Un seul « i » par mot et par page : à la première apparition, pour ne pas charger l'écran.
    if (!t || racine.querySelector(`.glossaire-i[data-glossaire="${t.cle}"]`)) return;
    if (el.matches(".czo-onglet")) return;   // pas de bouton dans un bouton
    el.insertAdjacentHTML("beforeend", " " + bouton(t));
  });
  racine.querySelectorAll(".glossaire-i:not([data-branche])").forEach(b => {
    b.dataset.branche = "1";
    b.addEventListener("mouseenter", () => ouvrir(b));
    b.addEventListener("mouseleave", () => { setTimeout(() => { if (ouvertPar === b && !b.matches(":focus")) fermer(); }, 120); });
    b.addEventListener("focus", () => ouvrir(b));
    b.addEventListener("blur", () => { if (ouvertPar === b) fermer(); });
    b.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); ouvertPar === b ? fermer() : ouvrir(b); });
  });
}
