// Back-office : vérification rapide des pièces (26/12/2026, Michael : « Ok allons-y », idée n°7).
// Toutes les pièces en attente, de tous les comptes, une par une en grand, avec l'avis de l'IA et les points à contrôler :
// « Conforme » (touche C), « À refaire » avec un motif prêt (touche R puis 1 à 9), « Passer » (touche P), Échap pour fermer.
// Les pièces d'une même personne se suivent (l'identité puis la photo, pour les comparer). Quand les 5 pièces obligatoires
// d'une personne sont conformes, l'écran le signale : la validation du dossier reste dans « Vérifier » (message prêt).
// Aucune nouvelle fonction de la base : pieces_en_attente, documents_cleaneur, profils, decider_document, controle-document.
import { supabase, deciderDocument, lienDocument, analyserDocument } from "./donnees.js";
import { modeDemo } from "./demo.js";
import { nomPiece, pointsControle, motifsRefus, blocAvisIA, ORDRE_PIECES } from "./gestion-verification.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Ordre de passage : la personne qui attend depuis le plus longtemps d'abord ; ses pièces dans l'ordre de vérification. */
export function ordreRafale(pieces = []) {
  const attente = new Map();
  for (const p of pieces) attente.set(p.profil_id, Math.max(attente.get(p.profil_id) || 0, p.heures || 0));
  const rang = t => { const i = ORDRE_PIECES.indexOf(t); return i < 0 ? 99 : i; };
  return [...pieces].sort((a, b) => (attente.get(b.profil_id) - attente.get(a.profil_id)) || String(a.profil_id).localeCompare(String(b.profil_id))
    || rang(a.type) - rang(b.type) || new Date(a.envoye_le) - new Date(b.envoye_le));
}
/** Les 5 pièces obligatoires sont-elles toutes conformes ? (docs : toutes les pièces de la personne, la plus récente par type compte) */
export function piecesToutesConformes(docs = []) {
  const recente = new Map();
  for (const d of [...docs].sort((a, b) => new Date(b.cree_le) - new Date(a.cree_le))) if (!recente.has(d.type)) recente.set(d.type, d);
  return ORDRE_PIECES.every(t => recente.get(t)?.statut === "ACCEPTE");
}

export async function ouvrirRafale({ aller = () => {}, fini = () => {} } = {}) {
  const { data, error } = await supabase.rpc("pieces_en_attente");
  const file = error ? [] : ordreRafale(data || []);
  const voile = document.createElement("div");
  voile.className = "rf-voile"; voile.setAttribute("role", "dialog"); voile.setAttribute("aria-modal", "true"); voile.setAttribute("aria-label", "Vérification rapide des pièces");
  styles(); document.body.append(voile); document.body.style.overflow = "hidden";
  const bilan = { conformes: 0, refaire: 0, passees: 0, prets: [] };
  const profils = new Map();
  let i = 0, refus = null;
  const lancees = new Set();   // pièces dont l'analyse a été lancée depuis cet écran
  const fermer = () => { document.removeEventListener("keydown", touches); voile.remove(); document.body.style.overflow = ""; fini(bilan); };

  async function dessiner() {
    refus = null;
    if (i >= file.length) return dessinerFin();
    const p = file[i];
    voile.innerHTML = `<div class="rf-boite"><header class="rf-tete"><b>Vérification rapide</b><span>${i + 1} / ${file.length}</span><button type="button" class="rf-x" data-fermer aria-label="Fermer">Fermer</button></header>
      <p class="rf-attente">Chargement de la pièce…</p></div>`;
    voile.querySelector("[data-fermer]").onclick = fermer;
    const [doc, d] = await Promise.all([
      supabase.from("documents_cleaneur").select("*").eq("id", p.document_id).maybeSingle().then(r => r.data),
      profils.get(p.profil_id) || supabase.from("profils").select("*").eq("id", p.profil_id).maybeSingle().then(r => { profils.set(p.profil_id, r.data || {}); return r.data || {}; })]);
    if (!voile.isConnected || file[i] !== p) return;
    if (!doc || doc.statut !== "A_VERIFIER") { i++; return dessiner(); }   // déjà traitée par quelqu'un d'autre entre-temps
    const url = await lienDocument(doc.chemin).catch(() => "");
    const pdf = /\.pdf$/i.test(doc.chemin);
    const nom = `${d.prenom || p.prenom || ""} ${d.nom || p.nom || ""}`.trim() || "Sans nom";
    voile.innerHTML = `<div class="rf-boite"><header class="rf-tete"><b>Vérification rapide</b><span>${i + 1} / ${file.length} · ${bilan.conformes} conforme(s), ${bilan.refaire} à refaire</span>
        <button type="button" class="rf-x" data-fermer aria-label="Fermer">Fermer</button></header>
      <div class="rf-corps"><div class="rf-piece">${!url ? `<p>Fichier introuvable.</p>` : pdf ? `<iframe src="${esc(url)}" title="${esc(nomPiece(doc.type))}"></iframe>` : `<img src="${esc(url)}" alt="${esc(nomPiece(doc.type))} de ${esc(nom)}">`}
          ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener" class="rf-lien">Ouvrir en grand</a>` : ""}</div>
        <aside class="rf-cote"><h2>${esc(nomPiece(doc.type))}</h2><p class="rf-qui"><b>${esc(nom)}</b>${d.code_postal ? ` · ${esc(d.code_postal)}` : ""}${p.compte_client ? " · compte client" : ""} · envoyée il y a ${p.heures < 24 ? `${p.heures} h` : `${Math.floor(p.heures / 24)} j`}</p>
          <ul class="rf-points">${pointsControle(doc.type, d).map(t => `<li>${esc(t)}</li>`).join("")}</ul>
          ${blocAvisIA(doc)}
          <div class="rf-boutons"><button type="button" class="rf-ok" data-ok>Conforme <kbd>C</kbd></button><button type="button" class="rf-non" data-non>À refaire <kbd>R</kbd></button><button type="button" class="rf-passer" data-passer>Passer <kbd>P</kbd></button></div>
          <div class="rf-motifs" hidden><p>Pourquoi ? Le Cleaner verra ce motif dans son dossier.</p>${motifsRefus(doc.type, d).map((m, k) => `<button type="button" data-motif="${esc(m)}">${k < 9 ? `<kbd>${k + 1}</kbd> ` : ""}${esc(m)}</button>`).join("")}</div>
          <p class="rf-etat" role="status"></p></aside></div></div>`;
    voile.querySelector("[data-fermer]").onclick = fermer;
    voile.querySelector("[data-ok]").onclick = () => decider(doc, true);
    voile.querySelector("[data-non]").onclick = () => { const m = voile.querySelector(".rf-motifs"); m.hidden = false; refus = doc; m.querySelector("button")?.focus(); };
    voile.querySelector("[data-passer]").onclick = () => { bilan.passees++; i++; dessiner(); };
    voile.querySelectorAll("[data-motif]").forEach(b => b.onclick = () => decider(doc, false, b.dataset.motif));
    voile.querySelectorAll("[data-analyser]").forEach(b => b.onclick = async () => { b.disabled = true; b.textContent = "Analyse en cours…"; await analyserDocument(doc.id, true); dessiner(); });
    // 27/12/2026 : pièce pas encore analysée (ajoutée avant le contrôle automatique, ou panne) : l'IA l'analyse dès qu'elle s'affiche, une fois.
    if (!doc.ia_avis && !modeDemo() && !lancees.has(doc.id)) {
      lancees.add(doc.id);
      analyserDocument(doc.id).then(r => { if (r?.avis && voile.isConnected && file[i] === p && !refus) dessiner(); });
    }
    voile.querySelector("[data-ok]").focus();
  }
  async function decider(doc, accepte, motif = "") {
    const etat = voile.querySelector(".rf-etat");
    voile.querySelectorAll("button").forEach(b => b.disabled = true);
    try { await deciderDocument(doc.id, accepte, motif); }
    catch (e) { etat.textContent = "Pas enregistré. Réessayez dans un instant."; voile.querySelectorAll("button").forEach(b => b.disabled = false); return; }
    accepte ? bilan.conformes++ : bilan.refaire++;
    const p = file[i], suivante = file[i + 1];
    if (accepte && (!suivante || suivante.profil_id !== p.profil_id)) {   // dernière pièce de la personne : dossier complet ?
      const { data: docs } = await supabase.from("documents_cleaneur").select("type,statut,cree_le").eq("cleaneur_id", p.profil_id);
      if (piecesToutesConformes(docs || [])) bilan.prets.push(`${p.prenom || ""} ${p.nom || ""}`.trim() || "Sans nom");
    }
    i++; dessiner();
  }
  function dessinerFin() {
    voile.innerHTML = `<div class="rf-boite rf-fin"><header class="rf-tete"><b>Vérification rapide</b><button type="button" class="rf-x" data-fermer aria-label="Fermer">Fermer</button></header>
      <h2>${file.length ? "C'est fini pour l'instant" : "Aucune pièce en attente"}</h2>
      ${file.length ? `<p>${bilan.conformes} conforme(s), ${bilan.refaire} à refaire${bilan.passees ? `, ${bilan.passees} passée(s)` : ""}. Les Cleaners voient le résultat dans leur dossier.</p>` : ""}
      ${bilan.prets.length ? `<p><b>Toutes les pièces sont conformes pour :</b> ${bilan.prets.map(esc).join(", ")}. Il reste à valider leur dossier (le message de bienvenue est prêt).</p>
        <button type="button" class="rf-ok" data-valider>Valider les dossiers</button>` : ""}</div>`;
    voile.querySelector("[data-fermer]").onclick = fermer;
    const v = voile.querySelector("[data-valider]"); if (v) v.onclick = () => { fermer(); aller("verifier"); };
  }
  function touches(e) {
    if (e.key === "Escape") return fermer();
    if (e.target.closest?.("textarea, input") || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase(), b = s => voile.querySelector(s);
    if (refus && /^[1-9]$/.test(k)) { const m = voile.querySelectorAll("[data-motif]")[Number(k) - 1]; if (m && !m.disabled) { e.preventDefault(); m.click(); } return; }
    if (k === "c" && b("[data-ok]") && !b("[data-ok]").disabled) { e.preventDefault(); b("[data-ok]").click(); }
    else if (k === "r" && b("[data-non]") && !b("[data-non]").disabled) { e.preventDefault(); b("[data-non]").click(); }
    else if (k === "p" && b("[data-passer]") && !b("[data-passer]").disabled) { e.preventDefault(); b("[data-passer]").click(); }
  }
  document.addEventListener("keydown", touches);
  dessiner();
}

function styles() {
  if (document.getElementById("rf-styles")) return;
  const s = document.createElement("style"); s.id = "rf-styles";
  s.textContent = `
.rf-voile{position:fixed;inset:0;z-index:1000;background:rgba(6,14,24,.82);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:12px}
.rf-boite{width:min(1180px,100%);max-height:100%;overflow:auto;background:#0f2233;color:#eef4f8;border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:14px 18px}
.rf-tete{display:flex;align-items:center;gap:12px;margin-bottom:10px}.rf-tete span{opacity:.7;font-size:.9em;flex:1}
.rf-x{background:none;border:1px solid rgba(255,255,255,.25);color:inherit;border-radius:10px;padding:6px 12px;cursor:pointer}
.rf-corps{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(280px,1fr);gap:16px}
@media (max-width:820px){.rf-corps{grid-template-columns:1fr}}
.rf-piece{background:#08151f;border-radius:12px;min-height:320px;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:8px}
.rf-piece img{max-width:100%;max-height:68vh;object-fit:contain;border-radius:8px}.rf-piece iframe{width:100%;height:68vh;border:0;border-radius:8px;background:#fff}
.rf-lien{color:#7fe3cf;margin-top:6px;font-size:.9em}
.rf-cote h2{margin:0 0 4px;font-size:1.25em}.rf-qui{margin:0 0 10px;opacity:.85}
.rf-points{margin:0 0 10px;padding-left:18px;line-height:1.5}
.rf-boutons{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
.rf-boutons button,.rf-fin button{border:0;border-radius:12px;padding:12px 16px;font-weight:700;cursor:pointer;font-size:1em}
.rf-ok{background:#0dc88d;color:#04261b}.rf-non{background:#ff7a6b;color:#2b0904}.rf-passer{background:rgba(255,255,255,.12);color:inherit}
.rf-boutons button:disabled{opacity:.5;cursor:wait}
kbd{font:inherit;font-size:.75em;border:1px solid currentColor;border-radius:5px;padding:0 5px;margin-left:4px;opacity:.7}
.rf-motifs{display:flex;flex-direction:column;gap:6px}.rf-motifs p{margin:0;opacity:.8;font-size:.9em}
.rf-motifs button{text-align:left;background:rgba(255,122,107,.14);border:1px solid rgba(255,122,107,.45);color:inherit;border-radius:10px;padding:9px 12px;cursor:pointer}
.rf-etat{min-height:1.2em;color:#ffb3a8}.rf-attente{padding:40px;text-align:center;opacity:.7}
.rf-fin{max-width:620px}.rf-fin h2{margin:6px 0 8px}`;
  document.head.append(s);
}
