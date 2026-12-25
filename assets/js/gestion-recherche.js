// Back-office : recherche globale (07/12/2026, Vincent : « on ne sait pas où aller »). Un seul champ, en haut de chaque écran
// (touche « / » ou Ctrl+K) : un Cleaner, un client, une demande ou un formulaire, par nom, e-mail, téléphone, ville, SIRET ou
// référence. Entrée ou clic : sa fiche s'ouvre. Données déjà lisibles par l'administration : dossiers_cleaneurs,
// admin_liste_comptes, demandes, inscriptions. Aucune nouvelle fonction de la base.
import { supabase, dossiersCleaneurs } from "./donnees.js";
import { rubrique } from "./catalogue.js";
import { icone } from "./icones.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/** Texte comparable : minuscules, sans accents, chiffres du téléphone collés. */
export const normaliser = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/(\d)[\s.-](?=\d)/g, "$1");
const ETATS = { BROUILLON: "À compléter", A_VERIFIER: "À vérifier", VALIDE: "Validé", REFUSE: "À corriger" };
const STATUTS = { VERIFICATION: "À vérifier", PUBLIEE: "En ligne", CONFIRMEE: "Confirmée", EN_ROUTE: "En route", SUR_PLACE: "Sur place", EN_COURS: "En cours", A_VALIDER: "À valider", TERMINEE: "Terminée", ANNULEE: "Annulée" };
const ROLES = { client: "Client", cleaneur: "Cleaner", admin: "Administrateur" };

let cache = null, cacheLe = 0;
/** Tout ce qu'on peut chercher, relu au plus toutes les 60 s. Chaque source qui échoue est simplement absente. */
export async function sourcesRecherche(force = false) {
  if (cache && !force && Date.now() - cacheLe < 60000) return cache;
  const ok = p => p.then(r => (r && "error" in r ? (r.error ? [] : r.data || []) : r || []), () => []);
  const [cleaners, comptes, demandes, formulaires] = await Promise.all([dossiersCleaneurs().catch(() => []), ok(supabase.rpc("admin_liste_comptes")),
    ok(supabase.from("demandes").select("id, reference, statut, rubrique_id, prenom, nom, ville, code_postal, email, telephone, creneau, cree_le, client_id, cleaneur_id").order("cree_le", { ascending: false }).limit(1000)),
    ok(supabase.from("inscriptions").select("id, type, prenom, nom, email, telephone, ville, code_postal, cree_le").order("cree_le", { ascending: false }).limit(1000))]);
  cache = { cleaners, comptes, demandes, formulaires }; cacheLe = Date.now();
  return cache;
}
export const oublierRecherche = () => { cache = null; };

/** Résultats d'une recherche, du plus utile au moins utile : Cleaners, clients, demandes, formulaires (fonction pure, testée). */
export function chercher(q, { cleaners = [], comptes = [], demandes = [], formulaires = [] }, max = 8) {
  const mots = normaliser(q).split(/\s+/).filter(Boolean);
  if (!mots.length) return [];
  const correspond = texte => { const t = normaliser(texte); return mots.every(m => t.includes(m)); };
  const idsCleaners = new Set(cleaners.map(c => c.id));
  const res = [];
  for (const c of cleaners) if (correspond(`${c.prenom} ${c.nom} ${c.email} ${c.telephone} ${c.ville} ${c.code_postal} ${c.siret}`))
    res.push({ type: "cleaner", id: c.id, item: c, titre: `${c.prenom || ""} ${c.nom || ""}`.trim() || c.email, detail: [ETATS[c.dossier] || "À compléter", c.ville, c.email].filter(Boolean).join(" · ") });
  for (const c of comptes) if (!idsCleaners.has(c.id) && correspond(`${c.prenom} ${c.nom} ${c.email}`))
    res.push({ type: c.role === "cleaneur" ? "cleaner" : "client", id: c.id, item: c, titre: `${c.prenom || ""} ${c.nom || ""}`.trim() || c.email,
      detail: [ROLES[c.role] || "Compte", c.email, c.nb_demandes ? `${c.nb_demandes} demande${c.nb_demandes > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · ") });
  for (const d of demandes) if (correspond(`${d.reference} ${d.prenom} ${d.nom} ${d.ville} ${d.code_postal} ${d.email} ${d.telephone} ${rubrique(d.rubrique_id)?.nom || ""}`))
    res.push({ type: "demande", id: d.id, item: d, titre: `${d.reference} · ${rubrique(d.rubrique_id)?.nom || d.rubrique_id || "Demande"}`,
      detail: [STATUTS[d.statut] || d.statut, `${d.prenom || ""} ${d.nom || ""}`.trim(), d.ville, d.creneau ? new Date(d.creneau).toLocaleDateString("fr-FR") : ""].filter(Boolean).join(" · ") });
  for (const f of formulaires) if (correspond(`${f.prenom} ${f.nom} ${f.email} ${f.telephone} ${f.ville} ${f.code_postal}`))
    res.push({ type: "formulaire", id: f.id, item: f, titre: `${f.prenom || ""} ${f.nom || ""}`.trim() || f.email || f.telephone || "Formulaire",
      detail: [{ rappel: "Demande de rappel", client: "Liste d'attente client", cleaneur: "Ancienne inscription Cleaner", conciergerie: "Conciergerie" }[f.type] || "Formulaire", f.ville, f.telephone].filter(Boolean).join(" · ") });
  // Plus pertinent d'abord : le nom commence par la recherche, puis l'ordre des groupes.
  const debut = r => normaliser(r.titre).startsWith(mots[0]) ? 0 : 1;
  const ordre = { cleaner: 0, client: 1, demande: 2, formulaire: 3 };
  return res.sort((a, b) => debut(a) - debut(b) || ordre[a.type] - ordre[b.type]).slice(0, max);
}

const LIB_TYPE = { cleaner: ["cleaneurs", "Cleaner"], client: ["equipe", "Client"], demande: ["calendrier", "Demande"], formulaire: ["avis", "Formulaire"] };
let ouverte = null;
/** Fenêtre de recherche. ouvrir(resultat) affiche la fiche choisie. */
export async function ouvrirRecherche({ q = "", ouvrir, absent = "" }) {
  if (ouverte) { ouverte.querySelector("input").value = q || ouverte.querySelector("input").value; ouverte.querySelector("input").dispatchEvent(new Event("input")); return; }
  const d = document.createElement("dialog");
  d.className = "bo-dialogue bo-recherche-globale";
  d.innerHTML = `<div class="bo-dialogue-boite">
    <label class="bo-recherche-champ">${icone("recherche")}<input type="search" placeholder="Nom, e-mail, téléphone, ville, SIRET ou référence" aria-label="Rechercher dans le back-office" autocomplete="off" value="${esc(q)}">
      <kbd>Échap</kbd></label>
    <div class="bo-recherche-resultats" role="listbox" aria-label="Résultats"><p class="bo-recherche-aide">Chargement…</p></div></div>`;
  document.body.append(d); ouverte = d;
  d.addEventListener("close", () => { d.remove(); ouverte = null; });
  d.addEventListener("click", e => { if (e.target === d) d.close(); });
  d.showModal();
  const champ = d.querySelector("input"), zone = d.querySelector(".bo-recherche-resultats");
  champ.focus(); champ.select();
  const sources = await sourcesRecherche();
  let resultats = [], choisi = 0;
  const dessiner = () => {
    const v = champ.value.trim();
    resultats = chercher(v, sources);
    choisi = Math.min(choisi, Math.max(0, resultats.length - 1));
    zone.innerHTML = !v ? `<p class="bo-recherche-aide">Tapez un nom, une adresse e-mail, un téléphone, une ville, un SIRET ou une référence de demande (CLN-…).</p>`
      : !resultats.length ? `<p class="bo-recherche-aide">${absent && v === q.trim() ? esc(absent) : `Aucun résultat pour « ${esc(v)} ». Vérifiez l'orthographe, ou cherchez par e-mail ou téléphone.`}</p>`
      : resultats.map((r, i) => `<button type="button" role="option" class="bo-resultat${i === choisi ? " choisi" : ""}" aria-selected="${i === choisi}" data-i="${i}">
          <span class="bo-resultat-ico ${r.type}">${icone(LIB_TYPE[r.type][0])}</span><span class="bo-resultat-texte"><b>${esc(r.titre)}</b><small>${esc(r.detail)}</small></span>
          <span class="bo-resultat-type">${LIB_TYPE[r.type][1]}</span></button>`).join("");
    zone.querySelectorAll("[data-i]").forEach(b => b.onclick = () => choisir(Number(b.dataset.i)));
  };
  const choisir = i => { const r = resultats[i]; if (!r) return; d.close(); ouvrir(r); };
  champ.addEventListener("input", () => { choisi = 0; dessiner(); });
  champ.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { e.preventDefault(); choisi = Math.min(resultats.length - 1, choisi + 1); dessiner(); zone.querySelector(".choisi")?.scrollIntoView({ block: "nearest" }); }
    else if (e.key === "ArrowUp") { e.preventDefault(); choisi = Math.max(0, choisi - 1); dessiner(); zone.querySelector(".choisi")?.scrollIntoView({ block: "nearest" }); }
    else if (e.key === "Enter") { e.preventDefault(); choisir(choisi); }
  });
  dessiner();
}

/** Raccourcis : « / » ou Ctrl+K (Cmd+K sur Mac) ouvrent la recherche, hors champ de saisie. */
export function brancherRaccourciRecherche(ouvrir) {
  document.addEventListener("keydown", e => {
    const saisie = e.target.closest?.("input, textarea, select, [contenteditable]");
    if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") || (e.key === "/" && !saisie && !document.querySelector("dialog[open]"))) {
      e.preventDefault(); ouvrirRecherche({ ouvrir });
    }
  });
}
