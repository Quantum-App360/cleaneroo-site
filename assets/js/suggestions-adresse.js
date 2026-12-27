// Suggestions d'adresses (2 décembre 2026, même principe que les entreprises) : on tape le début d'une adresse,
// la Base Adresse Nationale (service public IGN, data.geopf.fr, gratuit et sans clé) propose les adresses existantes ;
// un clic remplit la rue, le code postal et la ville du même formulaire.
// S'attache tout seul aux champs d'adresse du site (name = rue ou adresse).
// Champs code postal remplis : codePostal, code_postal, cpEntreprise ; ville : ville, communeEntreprise.
// Un champ d'adresse seul (« Adresse ou ville », sans code postal à côté) reçoit l'adresse complète.
import { tr } from "./langue.js";

const API = "https://data.geopf.fr/geocodage/search";
// 27/12/2026 (Vincent) : aussi l'adresse du logement à la création du compte client (adresse_rue, adresse_cp, adresse_ville).
const SELECTEUR = 'input[name="rue"], input[name="adresse"], input[name="adresse_rue"]';
const CP = ["adresse_cp", "codePostal", "code_postal", "cpEntreprise"], VILLE = ["adresse_ville", "ville", "communeEntreprise"];
const cache = new Map();
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Réponse de la Base Adresse Nationale -> propositions (fonction pure). */
export function propositionsAdresse(json) {
  const vues = new Set();
  return (json?.features || []).map(f => {
    const p = f.properties || {};
    return { rue: p.type === "municipality" ? "" : (p.name || ""), codePostal: p.postcode || "", ville: p.city || "", libelle: p.label || "",
      contexte: p.context || "", lat: f.geometry?.coordinates?.[1], lon: f.geometry?.coordinates?.[0], type: p.type || "" };
  }).filter(a => a.libelle && !vues.has(a.libelle) && vues.add(a.libelle));
}

async function chercher(q) {
  if (cache.has(q)) return cache.get(q);
  const r = await fetch(`${API}?q=${encodeURIComponent(q)}&autocomplete=1&limit=6`);
  if (!r.ok) throw new Error(String(r.status));
  const liste = propositionsAdresse(await r.json());
  cache.set(q, liste);
  return liste;
}

function remplir(champ, a) {
  const form = champ.form || champ.closest("form") || document;
  const trouve = noms => noms.map(n => form.querySelector(`[name="${n}"]`)).find(Boolean);
  const cp = trouve(CP), ville = trouve(VILLE);
  const poser = (c, v) => { if (!c || v == null) return; c.value = v; c.dispatchEvent(new Event("input", { bubbles: true })); c.dispatchEvent(new Event("change", { bubbles: true })); };
  poser(champ, cp || ville ? (a.rue || a.libelle) : a.libelle);
  if (a.codePostal) poser(cp, a.codePostal);
  if (a.ville) poser(ville, a.ville);
  champ.dataset.lat = a.lat ?? ""; champ.dataset.lon = a.lon ?? "";
}

function brancher(champ) {
  if (champ.dataset.suggAdresse) return;
  champ.dataset.suggAdresse = "1";
  champ.setAttribute("autocomplete", "off");
  const hote = champ.closest("label") || champ.parentElement;
  hote.classList.add("sugg-hote");
  const boite = document.createElement("div");
  boite.className = "sugg-entreprises sugg-adresses"; boite.hidden = true; boite.setAttribute("role", "listbox");
  boite.id = `sugg-a-${Math.random().toString(36).slice(2, 8)}`;
  champ.setAttribute("aria-controls", boite.id); champ.setAttribute("aria-autocomplete", "list");
  hote.appendChild(boite);
  let minuteur, derniere = "", choisi = -1, liste = [];
  const fermer = () => { boite.hidden = true; choisi = -1; champ.setAttribute("aria-expanded", "false"); };
  const afficher = h => { boite.innerHTML = h; boite.hidden = false; champ.setAttribute("aria-expanded", "true"); };
  const marquer = () => boite.querySelectorAll("[data-i]").forEach((b, i) => b.classList.toggle("actif", i === choisi));
  const choisir = i => { const a = liste[i]; if (!a) return; fermer(); remplir(champ, a); derniere = champ.value.trim(); };
  champ.addEventListener("input", ev => {
    if (!ev.isTrusted) return;
    clearTimeout(minuteur);
    const q = champ.value.trim();
    if (q.length < 3) { fermer(); derniere = ""; return; }
    minuteur = setTimeout(async () => {
      derniere = q;
      try {
        liste = await chercher(q);
        if (derniere !== q || document.activeElement !== champ) return;
        if (!liste.length) { fermer(); return; }
        afficher(liste.map((a, i) => `<button type="button" role="option" class="sugg-ligne" data-i="${i}"><b>${esc(a.rue || a.ville)}</b>
          <small>${esc([a.codePostal, a.ville].filter(Boolean).join(" "))}${a.contexte ? ` · ${esc(a.contexte.split(",").slice(1).join(",").trim())}` : ""}</small></button>`).join("")
          + `<p class="sugg-source">${tr("Source : Base Adresse Nationale")}</p>`);
        choisi = -1;
        boite.querySelectorAll("[data-i]").forEach(b => b.addEventListener("mousedown", e => { e.preventDefault(); choisir(+b.dataset.i); }));
      } catch { fermer(); }   // service indisponible : on tape l'adresse à la main, comme avant
    }, 300);
  });
  champ.addEventListener("keydown", e => {
    if (boite.hidden || !liste.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); choisi = (choisi + (e.key === "ArrowDown" ? 1 : -1) + liste.length) % liste.length; marquer(); }
    else if (e.key === "Enter" && choisi >= 0) { e.preventDefault(); choisir(choisi); }
    else if (e.key === "Escape") fermer();
  });
  champ.addEventListener("blur", () => setTimeout(fermer, 150));
}

/** Branche les suggestions sur les champs d'adresse présents et à venir. */
export function activerSuggestionsAdresse(racine = document) {
  racine.querySelectorAll(SELECTEUR).forEach(brancher);
  new MutationObserver(() => racine.querySelectorAll(SELECTEUR).forEach(brancher)).observe(racine.body || racine, { childList: true, subtree: true });
}
