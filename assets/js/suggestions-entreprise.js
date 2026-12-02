// Suggestions d'entreprises (2 décembre 2026) : comme une liste de villes pour un code postal.
// On tape un SIRET, un SIREN ou le nom de l'entreprise : le registre officiel (recherche-entreprises.api.gouv.fr,
// API publique et gratuite de l'État, données INSEE et RNE) propose les entreprises trouvées ; un clic remplit le formulaire.
// S'attache tout seul à chaque champ SIRET et raison sociale du site (name = siret, societe, raisonSociale, raison_sociale).
// Champs remplis dans le même formulaire : SIRET, raison sociale et, seulement s'ils existent, les champs d'adresse
// de l'entreprise (rue, cpEntreprise, communeEntreprise). L'adresse ou la ville d'intervention d'un Cleaner n'est jamais touchée.
import { tr } from "./langue.js";

const API = "https://recherche-entreprises.api.gouv.fr/search";
const CHAMPS_SIRET = ["siret"], CHAMPS_NOM = ["societe", "raisonSociale", "raison_sociale"];
const SELECTEUR = [...CHAMPS_SIRET, ...CHAMPS_NOM].map(n => `input[name="${n}"]`).join(",");
const cache = new Map();
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const joli = t => String(t || "").toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
  .replace(/\b(De|Du|Des|La|Le|Les|Et|Sur|En|D|L)\b/g, x => x.toLowerCase()).replace(/^./, c => c.toUpperCase());

/** Texte tapé -> requête : 9 chiffres ou plus pour un numéro, 3 lettres ou plus pour un nom. null si trop court. */
export function requeteEntreprise(texte) {
  const t = String(texte || "").trim();
  if (/^[\d\s.]+$/.test(t)) { const n = t.replace(/\D/g, ""); return n.length >= 9 ? n.slice(0, 14) : null; }
  return t.length >= 3 ? t : null;
}

/** Fiche du registre -> proposition (fonction pure). numero : chiffres tapés, pour choisir le bon établissement. */
export function proposition(e, numero = "") {
  const etabs = [e.siege, ...(e.matching_etablissements || [])].filter(Boolean);
  const et = (numero.length === 14 && etabs.find(x => x.siret === numero)) || e.siege || etabs[0] || {};
  const cp = et.code_postal || "", commune = et.libelle_commune || "";
  const complete = et.adresse || "";
  const rue = complete.replace(new RegExp(`\\s*${cp}\\s+${commune.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "i"), "").trim();
  return { nom: e.nom_complet || e.nom_raison_sociale || "", siret: et.siret || "", rue: joli(rue), codePostal: cp, commune: joli(commune),
    adresse: [joli(rue), [cp, joli(commune)].filter(Boolean).join(" ")].filter(Boolean).join(", "),
    active: e.etat_administratif === "A" && (!et.etat_administratif || et.etat_administratif === "A"),
    creeLe: et.date_creation || e.date_creation || "" };
}

async function chercher(q) {
  if (cache.has(q)) return cache.get(q);
  const r = await fetch(`${API}?q=${encodeURIComponent(q)}&per_page=6`);
  if (!r.ok) throw new Error(String(r.status));
  const chiffres = /^\d+$/.test(q) ? q : "";
  const liste = ((await r.json()).results || []).filter(e => !chiffres || e.siren === chiffres.slice(0, 9)).map(e => proposition(e, chiffres));
  cache.set(q, liste);
  return liste;
}

function remplir(form, p) {
  const poser = (noms, v) => noms.forEach(n => { const c = form.querySelector(`[name="${n}"]`); if (c && v) { c.value = v; c.dispatchEvent(new Event("input", { bubbles: true })); c.dispatchEvent(new Event("change", { bubbles: true })); } });
  poser(CHAMPS_NOM, p.nom); poser(["rue"], p.rue); poser(["cpEntreprise"], p.codePostal); poser(["communeEntreprise"], p.commune);
  poser(CHAMPS_SIRET, p.siret);   // en dernier : l'inscription des Cleaners contrôle le SIRET à sa saisie
}

function brancher(champ) {
  if (champ.dataset.suggEntreprise) return;
  champ.dataset.suggEntreprise = "1";
  champ.setAttribute("autocomplete", "off");
  const hote = champ.closest("label") || champ.parentElement;
  hote.classList.add("sugg-hote");
  const boite = document.createElement("div");
  boite.className = "sugg-entreprises"; boite.hidden = true; boite.setAttribute("role", "listbox");
  boite.id = `sugg-${Math.random().toString(36).slice(2, 8)}`;
  champ.setAttribute("aria-controls", boite.id); champ.setAttribute("aria-autocomplete", "list");
  hote.appendChild(boite);
  let minuteur, derniere = "", choisi = -1, liste = [], saisieManuelle = false;
  const fermer = () => { boite.hidden = true; choisi = -1; champ.setAttribute("aria-expanded", "false"); };
  const marquer = () => boite.querySelectorAll("[data-i]").forEach((b, i) => b.classList.toggle("actif", i === choisi));
  const afficher = (contenu) => { boite.innerHTML = contenu; boite.hidden = false; champ.setAttribute("aria-expanded", "true"); };
  const choisir = i => {
    const p = liste[i]; if (!p) return;
    fermer(); saisieManuelle = false;
    remplir(champ.form || hote.closest("form") || document, p);
    derniere = requeteEntreprise(champ.value) || "";
  };
  champ.addEventListener("input", ev => {
    if (!ev.isTrusted) return;   // valeur posée par un clic sur une proposition
    saisieManuelle = true;
    clearTimeout(minuteur);
    const q = requeteEntreprise(champ.value);
    if (!q) { fermer(); derniere = ""; return; }
    if (q === derniere && !boite.hidden) return;
    minuteur = setTimeout(async () => {
      derniere = q;
      afficher(`<p class="sugg-info">${tr("Recherche dans le registre officiel…")}</p>`);
      try {
        liste = await chercher(q);
        if (derniere !== q || !saisieManuelle) return;
        if (!liste.length) { afficher(`<p class="sugg-info">${tr("Aucune entreprise trouvée. Vérifiez le numéro ou le nom.")}</p>`); return; }
        afficher(liste.map((p, i) => `<button type="button" role="option" class="sugg-ligne" data-i="${i}">
          <b>${esc(p.nom)}</b>${p.active ? "" : ` <span class="sugg-fermee">${tr("Fermée")}</span>`}
          <small>${p.siret ? `SIRET ${esc(p.siret.replace(/^(\d{3})(\d{3})(\d{3})(\d{5})$/, "$1 $2 $3 $4"))}` : ""}${p.adresse ? ` · ${esc(p.adresse)}` : ""}</small></button>`).join("")
          + `<p class="sugg-source">${tr("Source : registre officiel des entreprises (INSEE)")}</p>`);
        choisi = -1;
        boite.querySelectorAll("[data-i]").forEach(b => b.addEventListener("mousedown", e => { e.preventDefault(); choisir(+b.dataset.i); }));
      } catch { if (derniere === q) afficher(`<p class="sugg-info">${tr("Le registre officiel ne répond pas : remplissez les champs vous-même.")}</p>`); }
    }, 350);
  });
  champ.addEventListener("keydown", e => {
    if (boite.hidden || !liste.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); choisi = (choisi + (e.key === "ArrowDown" ? 1 : -1) + liste.length) % liste.length; marquer(); }
    else if (e.key === "Enter" && choisi >= 0) { e.preventDefault(); choisir(choisi); }
    else if (e.key === "Escape") fermer();
  });
  champ.addEventListener("blur", () => setTimeout(fermer, 150));
}

/** Branche les suggestions sur les champs présents et à venir (les pages du site sont dessinées à la volée). */
export function activerSuggestionsEntreprise(racine = document) {
  racine.querySelectorAll(SELECTEUR).forEach(brancher);
  new MutationObserver(() => racine.querySelectorAll(SELECTEUR).forEach(brancher)).observe(racine.body || racine, { childList: true, subtree: true });
}
