// Configuration d'un bien avant toute réservation (28/12/2026, Vincent) : « un client ne peut pas réserver sur un bien qui n'a pas
// été configuré par ses soins ». Chaque catégorie a ses champs obligatoires, et chaque bien sa « demande type » (le ménage habituel,
// repris à la réservation). Logement : surface, chambres, salles de bain, type et nombre de cuisines, usage (j'y habite, locataires,
// meublé, Airbnb/Booking avec le lien du calendrier). Règles pures (testées dans tests.html) ; à reporter dans l'appli (Kotlin et iOS).
import { categorieBien, categoriesDeRubrique, RUBRIQUES, rubrique } from "./catalogue.js";

export const CUISINES = [["separee", "Cuisine séparée"], ["ouverte", "Cuisine ouverte sur le séjour"], ["coin", "Coin cuisine (kitchenette)"], ["aucune", "Pas de cuisine"]];
/** Usage du logement. « courte » = location courte durée (Airbnb, Booking…) : le lien du calendrier peut être ajouté. */
export const USAGES_LOGEMENT = [["principale", "Résidence principale (j'y habite)"], ["secondaire", "Résidence secondaire (je l'occupe de temps en temps)"],
  ["locataires", "Loué à des locataires (bail classique)"], ["meuble", "Location meublée"], ["courte", "Location courte durée (Airbnb, Booking…)"]];
export const FREQUENCES_BIEN = [["ponctuel", "À la demande"], ["semaine", "Chaque semaine"], ["deux_semaines", "Toutes les 2 semaines"], ["mois", "Chaque mois"]];
/** Calendriers que l'on peut relier (même format que l'espace Conciergerie : [{ source, url }]). */
export const SOURCES_CALENDRIER = [["airbnb", "Airbnb"], ["booking", "Booking.com"], ["autre", "Autre calendrier"]];

const entier = (v, min, max) => v !== "" && v != null && Number.isInteger(Number(v)) && Number(v) >= min && Number(v) <= max;

/** Prestations proposées comme « ménage habituel » d'un bien : celles de sa catégorie (location saisonnière pour une location courte durée). */
export function rubriquesDuBien(l) {
  const cat = categorieBien(l);
  return RUBRIQUES.filter(r => categoriesDeRubrique(r.id).includes(cat) && (cat !== "logement" || ["home", "rental", "windows", "textiles"].includes(r.id))).map(r => r.id);
}

/** Ce qui manque pour qu'un bien soit configuré (libellés en français, traduits à l'affichage). Liste vide = rien ne manque. */
export function manquesBien(l) {
  if (!l) return ["Le bien"];
  const m = [], cat = categorieBien(l), d = l.demandeType || {};
  if (cat === "bateau" ? !(l.port || "").trim() : (l.rue || "").trim().length < 3 || !/^[0-9]{5}$/.test(l.codePostal || "") || !(l.ville || "").trim())
    m.push(cat === "bateau" ? "Le port" : "L'adresse complète");
  if (cat === "logement") {
    if (!entier(l.surface, 5, 1000)) m.push("La surface");
    if (!entier(l.chambres, 0, 20)) m.push("Le nombre de chambres");
    if (!entier(l.sdb, 0, 10)) m.push("Le nombre de salles de bain");
    if (!CUISINES.some(c => c[0] === l.cuisine)) m.push("Le type de cuisine");
    if (l.cuisine !== "aucune" && !entier(l.nbCuisines, 1, 5)) m.push("Le nombre de cuisines");
    if (!USAGES_LOGEMENT.some(u => u[0] === l.usage)) m.push("L'usage du logement");
  }
  if (cat === "local" && !entier(l.surface, 5, 100000)) m.push("La surface");
  if (cat === "vehicule" && !(l.immatriculation || "").trim()) m.push("L'immatriculation");
  if ((cat === "loisirs" || cat === "bateau") && !(Number(l.surface) >= 3)) m.push("La longueur");
  if (!rubriquesDuBien(l).includes(d.rubriqueId)) m.push("Le ménage habituel");
  else if (d.rubriqueId === "home" && !(rubrique("home")?.occasions || []).some(o => o.id === d.occasion)) m.push("Le type de ménage habituel");
  if (!FREQUENCES_BIEN.some(f => f[0] === d.frequence)) m.push("La fréquence souhaitée");
  return m;
}

/** Bien configuré par le client lui-même : enregistré depuis le formulaire « Mes biens » (configureLe) et rien ne manque. */
export const bienConfigure = l => !!l && !!l.configureLe && manquesBien(l).length === 0;

/** Liens de calendrier valables (https, ou webcal transformé en https). */
export const calendriersValables = cals => (cals || []).map(c => ({ source: c.source, url: String(c.url || "").trim().replace(/^webcal:/i, "https:") }))
  .filter(c => c.url && SOURCES_CALENDRIER.some(s => s[0] === c.source));
export const lienCalendrierOk = url => /^https:\/\/\S+$/.test(url);
