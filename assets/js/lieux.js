// Pages des lieux d'exception (12/12/2026, grand chantier, partie 4.2.9) : #/lieu/<slug> et les adresses courtes /menage-<slug>/
// créées par outils/generer_pages.py (titre et description en français pour les moteurs de recherche ; la page s'affiche
// ensuite dans la langue du visiteur). Tout ce qui est affiché est vrai :
//  · les prix et la part du Cleaner viennent des règles (regles.js, catalogue.js), au code postal du lieu ;
//  · le compteur lit les demandes qui attendent vraiment un Cleaner près du lieu (attente_quartier, comptes anonymes) ;
//    le centre de la commune vient de l'annuaire public geo.api.gouv.fr, appelé depuis le navigateur ;
//  · « encore N pré-inscrits et Cleaneroo ouvre ici » ne s'affiche que si Michael a fixé un seuil (REGLES.SEUIL_OUVERTURE_LIEU).
// Codes postaux : ceux de la zone Prestige (regles.js), vérifiés sur geo.api.gouv.fr le 12/12/2026.
import { REGLES, euros, pctZone, revenuCleaneurC, zonePrix } from "./regles.js";
import { rubrique } from "./catalogue.js";
import { tr, traduire, langue } from "./langue.js";
import { esc } from "./commun.js";
import { stylesOutreMer } from "./outre-mer.js";

/** [slug, nom, code postal, genre, tournure française facultative] ; genre : station (ski), littoral, ville.
 *  La tournure ([« Ménage au », « Touquet »]) ne sert qu'en français ; les autres langues disent « Cleaning in Le Touquet ». */
export const LIEUX = [
  ["courchevel", "Courchevel", "73120", "station"], ["meribel", "Méribel", "73550", "station"], ["val-thorens", "Val Thorens", "73440", "station"],
  ["val-d-isere", "Val d'Isère", "73150", "station"], ["tignes", "Tignes", "73320", "station"], ["les-arcs", "Les Arcs", "73700", "station"],
  ["megeve", "Megève", "74120", "station"], ["chamonix", "Chamonix-Mont-Blanc", "74400", "station"], ["morzine-avoriaz", "Morzine-Avoriaz", "74110", "station"],
  ["les-gets", "Les Gets", "74260", "station"], ["la-clusaz", "La Clusaz", "74220", "station"], ["alpe-d-huez", "L'Alpe d'Huez", "38750", "station", ["Ménage à", "l'Alpe d'Huez"]],
  ["monaco", "Monaco", "98000", "littoral"], ["cannes", "Cannes", "06400", "littoral"], ["saint-tropez", "Saint-Tropez", "83990", "littoral"],
  ["ile-de-re", "Île de Ré", "17410", "littoral", ["Ménage sur", "l'île de Ré"]], ["arcachon", "Arcachon", "33120", "littoral"], ["cap-ferret", "Cap Ferret", "33970", "littoral", ["Ménage au", "Cap Ferret"]],
  ["biarritz", "Biarritz", "64200", "littoral"], ["saint-jean-de-luz", "Saint-Jean-de-Luz", "64500", "littoral"], ["la-baule", "La Baule", "44500", "littoral"],
  ["deauville", "Deauville", "14800", "littoral"], ["le-touquet", "Le Touquet", "62520", "littoral", ["Ménage au", "Touquet"]], ["porto-vecchio", "Porto-Vecchio", "20137", "littoral"],
  ["saint-remy-de-provence", "Saint-Rémy-de-Provence", "13210", "ville"], ["gordes", "Gordes", "84220", "ville"], ["versailles", "Versailles", "78000", "ville"],
];
export const lieuDe = slug => LIEUX.find(l => l[0] === slug);
/** [« Ménage à », « Méribel »] dans la langue du visiteur. */
export const titreLieu = l => langue === "fr" && l[4] ? l[4] : [tr("Ménage à"), l[1]];

const TEXTES = {
  station: ["Chalets et appartements prêts entre deux semaines", "Rotations du samedi, chalets de plusieurs étages, linge et lits faits : des Cleaners vérifiés, réservés et payés en ligne, avec photos avant et après."],
  littoral: ["Villas, locations de vacances et bateaux", "Ménage entre deux séjours, villas avec piscine, bateaux au port : des Cleaners vérifiés, réservés et payés en ligne, avec photos avant et après."],
  ville: ["Maisons, appartements et locations d'exception", "Ménage régulier ou ponctuel, locations de prestige, conciergeries : des Cleaners vérifiés, réservés et payés en ligne, avec photos avant et après."],
};

function styles() {
  stylesOutreMer();
  if (document.getElementById("styles-lieux")) return;
  const s = document.createElement("style"); s.id = "styles-lieux";
  s.textContent = `
  .lx-chiffres{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:14px;margin-top:18px}
  .lx-chiffres div{padding:18px;border-radius:18px;background:rgba(4,32,42,.55);border:1px solid rgba(124,227,193,.22)}
  .lx-chiffres b{display:block;font-size:26px;font-weight:800;color:#F5C451}.lx-chiffres span{color:#CFE3E0;font-size:14px}
  .lx-autres{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
  .lx-autres a{padding:8px 12px;border-radius:99px;border:1px solid rgba(255,255,255,.18);color:#E3F1F0;text-decoration:none;font-size:14px}
  .lx-autres a:hover{border-color:#7CE3C1}`;
  document.head.appendChild(s);
}

function pageLieu(l) {
  const [slug, , cp, genre] = l;
  const pct = pctZone(cp), home = rubrique("home");
  const heureClientC = Math.round(home.tauxHoraireC * (100 + pct) / 100);
  const gratuitC = revenuCleaneurC(heureClientC, "gratuit", false, cp), proC = revenuCleaneurC(heureClientC, "pro", true, cp);
  const zone = zonePrix(cp) === "PRESTIGE" ? `${tr("Zone Prestige")} (+${pct} %)` : "";
  const [titre, lead] = TEXTES[genre];
  return `<section class="ss-heros"><div class="ss-aurore" aria-hidden="true"></div><div>
      <span class="om-badge">${tr("PRÉ-INSCRIPTIONS OUVERTES")}</span>
      <h1 class="ss-titre">${esc(titreLieu(l)[0])} <span style="background:linear-gradient(120deg,#F5C451,#7CE3C1);-webkit-background-clip:text;background-clip:text;color:transparent">${esc(titreLieu(l)[1])}</span></h1>
      <p class="ss-lead"><b>${tr(titre)}.</b> ${tr(lead)}</p>
      <div class="om-actions"><a class="ss-btn" href="#/reserver">${tr("Je cherche un ménage")}</a><a class="om-btn2" href="#/devenir-cleaneur">${tr("Je deviens Cleaner")}</a>
        <a class="om-btn2" href="#/compte/hotellerie">${tr("Pré-inscrire ma conciergerie")}</a></div></div></section>
    <section class="ss-sec"><span class="ss-sur">${tr("PRIX TRANSPARENTS")}</span><h2>${tr("Le même prix pour tous, fixé par le lieu")}</h2>
      <div class="lx-chiffres">
        <div><b>${euros(heureClientC)}</b><span>${tr("de l'heure de ménage, frais de service en plus")}${zone ? ` · ${zone}` : ""}</span></div>
        <div><b>${euros(gratuitC)} – ${euros(proC)}</b><span>${tr("de l'heure pour votre Cleaner, avant ses cotisations (formule Gratuit ou Pro)")}</span></div>
        <div data-lx-attente><b>…</b><span>${tr("demandes attendent déjà un Cleaner dans le secteur")}</span></div>
      </div>
      <p class="petit">${tr("Le prix dépend seulement du lieu et du moment, jamais de la personne. Cleaneroo est un service de mise en relation et n'est jamais employeur.")}</p></section>
    <section class="ss-sec"><span class="ss-sur">${tr("AUTRES LIEUX D'EXCEPTION")}</span>
      <div class="lx-autres">${LIEUX.filter(x => x[0] !== slug).map(x => `<a href="#/lieu/${x[0]}">${esc(x[1])}</a>`).join("")}<a href="#/outre-mer/saint-barthelemy">Saint-Barthélemy</a></div></section>
    <section class="ss-final"><h2>${tr("Soyez parmi les premiers.")}</h2><p>${tr("Les pré-inscrits sont prévenus en premier à l'ouverture des réservations.")}</p>
      <div class="om-actions" style="justify-content:center"><a class="ss-btn" href="#/reserver">${tr("Je cherche un ménage")}</a><a class="om-btn2" href="#/devenir-cleaneur">${tr("Je deviens Cleaner")}</a></div></section>`;
}

/** Compteur réel : demandes en attente à 15 km autour du centre de la commune (annuaire public), sinon la case est retirée. */
async function remplirAttente(vue, cp) {
  const boite = vue.querySelector("[data-lx-attente]"); if (!boite) return;
  try {
    const r = await fetch(`https://geo.api.gouv.fr/communes?codePostal=${encodeURIComponent(cp)}&fields=centre&limit=1`).then(x => x.json());
    const [lon, lat] = r?.[0]?.centre?.coordinates || [];
    if (!Number.isFinite(lat)) throw new Error("centre");
    const { attenteQuartier } = await import("./attente.js");
    const a = await attenteQuartier(lat, lon, 15);
    if (!a || !Number.isFinite(a.total)) throw new Error("attente");
    const seuil = REGLES.SEUIL_OUVERTURE_LIEU;
    boite.querySelector("b").textContent = String(a.total);
    if (seuil > a.total) boite.querySelector("span").textContent = `${tr("demandes en attente : encore")} ${seuil - a.total} ${tr("pré-inscrits et Cleaneroo ouvre ici")}`;
  } catch { boite.remove(); }
}

/** Route #/lieu/<slug>. */
export async function pageLieuException(vue, slug) {
  styles();
  const l = lieuDe(slug);
  if (!l) { location.replace("#/outre-mer"); return; }
  vue.innerHTML = `<div class="ss" lang="${esc(langue)}"><div class="ss-in">${pageLieu(l)}</div></div>`;
  traduire(vue);
  document.title = `${titreLieu(l).join(" ")} · Cleaneroo`;
  remplirAttente(vue, l[2]);
}
