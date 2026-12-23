// Back-office « Coffre-fort » (23/12/2026, demande de Michael) : les documents confidentiels de Cleaneroo.
// Fichiers dans le réservoir privé « coffre » (administrateurs seulement), fiches dans coffre_documents (outils/base-coffre.sql).
// Chaque ouverture passe par coffre_ouvrir() : notée dans un journal que personne ne peut modifier, bloquée après 30 ouvertures
// en 10 minutes. Le fichier s'ouvre par un lien valable 60 secondes, son empreinte SHA-256 est vérifiée, et les PDF et images
// portent en filigrane le nom de la personne qui les consulte et la date. Pas de suppression : un document se range aux archives.
import { supabase } from "./donnees.js";

const PDFLIB = new URL("../vendor/pdf-lib-1.17.1.js", import.meta.url).href;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const jour = d => d ? new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "";
const heure = d => new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const taille = o => o == null ? "" : o < 1024 * 1024 ? `${Math.max(1, Math.round(o / 1024))} ko` : `${(o / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`;

export const CATEGORIES = { societe: "Société (statuts, Kbis)", juridique: "Juridique", contrats: "Contrats", banque: "Banque", fiscal: "Fiscal et comptable",
  assurance: "Assurances", propriete: "Marque et propriété intellectuelle", partenaires: "Partenaires", autre: "Autre" };
const ACTIONS = { ouverture: "Ouverture", ajout: "Ajout", archivage: "Rangé aux archives", restauration: "Sorti des archives", alerte: "Alerte", refus: "Ouverture refusée" };
const RESERVOIRS = { coffre: "Coffre", "documents-cleaneurs": "Pièce d'un Cleaner", "selfies-cleaneurs": "Selfie d'un Cleaner", "preuves-concurrents": "Preuve concurrent" };

const etat = { vue: null, titre: "", rebrancher: () => {}, docs: [], journal: [], noms: {}, onglet: "documents", archives: false, moi: null };

export async function empreinte(donnees) {
  const h = await crypto.subtle.digest("SHA-256", donnees instanceof ArrayBuffer ? donnees : await donnees.arrayBuffer());
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("");
}

/** Note l'ouverture puis renvoie un lien valable 60 secondes. Erreur « coffre_bloque » ou « coffre_alerte » si c'est refusé. */
export async function lienCoffre(reservoir, chemin, action = "ouverture") {
  const { data: permis, error } = await supabase.rpc("coffre_ouvrir", { p_bucket: reservoir, p_chemin: chemin, p_action: action });
  if (error) throw new Error(/coffre_bloque/.test(error.message) ? "coffre_bloque" : error.message);
  if (permis === false) throw new Error("coffre_alerte");
  const { data, error: e2 } = await supabase.storage.from(reservoir).createSignedUrl(chemin, 60);
  if (e2) throw new Error(e2.message);
  return data.signedUrl;
}

export async function ecranCoffre(vue, titre, rebrancher = () => {}) {
  Object.assign(etat, { vue, titre, rebrancher });
  styles();
  vue.innerHTML = `${titre}<p class="bo-pied">Ouverture du coffre…</p>`;
  const [d, j, p, u] = await Promise.all([
    supabase.from("coffre_documents").select("*").order("ajoute_le", { ascending: false }),
    supabase.from("coffre_journal").select("*").order("le", { ascending: false }).limit(200),
    supabase.from("profils").select("id, prenom").eq("role", "admin"),
    supabase.auth.getUser()]);
  if (d.error) {
    vue.innerHTML = `${titre}<p class="erreur">${esc(/coffre/.test(d.error.message) ? "Le coffre n'est pas encore installé dans la base (outils/base-coffre.sql)." : "Le coffre n'a pas pu être ouvert. Réessayez dans un instant.")}</p>`;
    return rebrancher();
  }
  const prenom = s => s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : "";
  Object.assign(etat, { docs: d.data || [], journal: j.data || [], noms: Object.fromEntries((p.data || []).map(x => [x.id, prenom(x.prenom)])), moi: u.data?.user || null });
  dessiner();
}

const recharger = () => ecranCoffre(etat.vue, etat.titre, etat.rebrancher);
const nom = id => etat.noms[id] || (id ? "Autre compte" : "—");

function dessiner() {
  const { vue, titre, docs, journal } = etat;
  const actifs = docs.filter(x => !x.archive), aujourdhui = new Date().toISOString().slice(0, 10);
  const echus = actifs.filter(x => x.conserver_jusqu_au && x.conserver_jusqu_au < aujourdhui);
  const il7 = Date.now() - 7 * 864e5, il1 = Date.now() - 864e5;
  const ouvertures = journal.filter(x => x.action === "ouverture" && new Date(x.le) > il7).length;
  const alertes = journal.filter(x => x.action === "alerte");
  const recente = alertes.find(x => new Date(x.le) > il1);
  vue.innerHTML = `${titre}
    <div class="cf-haut">
      ${porte(actifs.length)}
      <div class="cf-chiffres">
        <div class="cf-chiffre"><b>${actifs.length}</b><span>document${actifs.length > 1 ? "s" : ""} au coffre</span></div>
        <div class="cf-chiffre"><b>${actifs.filter(x => x.niveau === "secret").length}</b><span>classés « secret »</span></div>
        <div class="cf-chiffre"><b>${ouvertures}</b><span>ouverture${ouvertures > 1 ? "s" : ""} sur 7 jours</span></div>
        <div class="cf-chiffre ${alertes.length ? "cf-rouge" : ""}"><b>${alertes.length}</b><span>alerte${alertes.length > 1 ? "s" : ""} au journal</span></div>
      </div>
    </div>
    ${recente ? `<p class="cf-alerte" role="alert"><b>Alerte</b> : ${esc(nom(recente.par))} a ouvert plus de 30 documents en 10 minutes (${esc(heure(recente.le))}). Les ouvertures de ce compte ont été bloquées 10 minutes. Si ce n'était pas vous, changez le mot de passe du compte.</p>` : ""}
    ${echus.length ? `<p class="cf-info">${echus.length} document${echus.length > 1 ? "s ont" : " a"} dépassé sa date de conservation : décidez de le garder (nouvelle date) ou de le ranger aux archives.</p>` : ""}
    <div class="cf-onglets" role="tablist">
      <button role="tab" aria-selected="${etat.onglet === "documents"}" data-onglet-cf="documents">Documents</button>
      <button role="tab" aria-selected="${etat.onglet === "journal"}" data-onglet-cf="journal">Journal des accès</button>
    </div>
    <div id="cf-contenu">${etat.onglet === "journal" ? vueJournal() : vueDocuments()}</div>`;
  vue.querySelectorAll("[data-onglet-cf]").forEach(b => b.onclick = () => { etat.onglet = b.dataset.ongletCf; dessiner(); });
  brancher();
  etat.rebrancher();
}

/* La porte du coffre : une molette qui tourne d'un cran à chaque ouverture. */
function porte(n) {
  const crans = Array.from({ length: 24 }, (_, i) => { const a = i * 15 * Math.PI / 180, r1 = i % 6 ? 60 : 54;
    return `<line x1="${(80 + Math.cos(a) * r1).toFixed(1)}" y1="${(80 + Math.sin(a) * r1).toFixed(1)}" x2="${(80 + Math.cos(a) * 66).toFixed(1)}" y2="${(80 + Math.sin(a) * 66).toFixed(1)}"/>`; }).join("");
  return `<svg class="cf-porte" viewBox="0 0 160 160" role="img" aria-label="Coffre-fort : ${n} document${n > 1 ? "s" : ""}">
    <circle cx="80" cy="80" r="76" class="cf-anneau"/><circle cx="80" cy="80" r="70" class="cf-fond"/>
    <g class="cf-molette" id="cf-molette">${crans}<circle cx="80" cy="80" r="40" class="cf-centre"/>
      <path d="M80 44v12M80 104v12M44 80h12M104 80h12" class="cf-branches"/></g>
    <text x="80" y="78" text-anchor="middle" class="cf-n">${n}</text><text x="80" y="95" text-anchor="middle" class="cf-l">documents</text></svg>`;
}

function vueDocuments() {
  const liste = etat.docs.filter(x => !!x.archive === etat.archives), aujourdhui = new Date().toISOString().slice(0, 10);
  const parCat = Object.keys(CATEGORIES).map(c => [c, liste.filter(x => x.categorie === c)]).filter(([, l]) => l.length);
  return `
    <details class="cf-ajout"${etat.docs.length ? "" : " open"}><summary>Ranger un document au coffre</summary>
      <form id="cf-form" class="cf-form">
        <label>Fichier (PDF, image, document ; 25 Mo au plus)<input type="file" name="fichier" required></label>
        <label>Titre<input name="titre" maxlength="160" required placeholder="Exemple : Statuts signés"></label>
        <label>Catégorie<select name="categorie">${Object.entries(CATEGORIES).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select></label>
        <label>Niveau<select name="niveau"><option value="confidentiel">Confidentiel</option><option value="secret">Secret</option></select></label>
        <label>À conserver jusqu'au (facultatif)<input type="date" name="conserver"></label>
        <label class="cf-large">Note (facultatif)<textarea name="description" maxlength="1000" rows="2"></textarea></label>
        <p class="cf-large"><button class="bouton plein" type="submit">Ranger au coffre</button> <span class="petit" id="cf-etat" role="status"></span></p>
      </form></details>
    <p class="cf-bascule"><label><input type="checkbox" id="cf-archives"${etat.archives ? " checked" : ""}> Voir les archives</label></p>
    ${parCat.length ? parCat.map(([c, l]) => `<h3 class="cf-h3">${esc(CATEGORIES[c])}</h3><div class="cf-grille">${l.map(x => `
      <article class="cf-doc">
        <div class="cf-doc-haut"><b>${esc(x.titre)}</b><span class="cf-niveau ${x.niveau}">${x.niveau === "secret" ? "Secret" : "Confidentiel"}</span></div>
        <p class="petit">${esc(x.nom_fichier)} · ${esc(taille(x.taille))} · ajouté le ${esc(jour(x.ajoute_le))} par ${esc(nom(x.ajoute_par))}</p>
        ${x.description ? `<p class="petit">${esc(x.description)}</p>` : ""}
        ${x.conserver_jusqu_au ? `<p class="petit ${x.conserver_jusqu_au < aujourdhui ? "cf-echu" : ""}">À conserver jusqu'au ${esc(jour(x.conserver_jusqu_au))}</p>` : ""}
        <p class="cf-actions"><button class="bouton petit-bouton" data-ouvrir="${x.id}">Ouvrir</button>
          <button class="bouton petit-bouton secondaire" data-ranger="${x.id}">${x.archive ? "Sortir des archives" : "Ranger aux archives"}</button></p>
        <p class="petit cf-verif" data-verif="${x.id}" role="status"></p>
      </article>`).join("")}</div>`).join("")
    : `<p class="cf-vide">${etat.archives ? "Aucun document aux archives." : "Le coffre est vide. Rangez-y les statuts, contrats, documents bancaires et tout ce qui doit rester entre associés."}</p>`}`;
}

function vueJournal() {
  if (!etat.journal.length) return `<p class="cf-vide">Aucun accès noté pour le moment.</p>`;
  const titreDe = x => x.document ? etat.docs.find(d => d.id === x.document)?.titre : null;
  return `<p class="petit">Les 200 derniers accès. Ce journal ne peut être ni modifié ni effacé, même par un administrateur.</p>
    <div class="cf-defile"><table class="cf-table"><thead><tr><th>Quand</th><th>Qui</th><th>Action</th><th>Document</th></tr></thead><tbody>
    ${etat.journal.map(x => `<tr class="${x.action === "alerte" || x.action === "refus" ? "cf-ligne-rouge" : ""}">
      <td>${esc(heure(x.le))}</td><td>${esc(nom(x.par))}</td><td>${esc(ACTIONS[x.action] || x.action)}${x.detail ? `<br><span class="petit">${esc(x.detail)}</span>` : ""}</td>
      <td>${esc(titreDe(x) || RESERVOIRS[x.bucket] || x.bucket)}</td></tr>`).join("")}
    </tbody></table></div>`;
}

function brancher() {
  const { vue } = etat;
  vue.querySelector("#cf-archives")?.addEventListener("change", e => { etat.archives = e.target.checked; dessiner(); });
  vue.querySelector("#cf-form")?.addEventListener("submit", ajouter);
  vue.querySelectorAll("[data-ouvrir]").forEach(b => b.onclick = () => ouvrir(etat.docs.find(x => x.id === b.dataset.ouvrir), b));
  vue.querySelectorAll("[data-ranger]").forEach(b => b.onclick = async () => {
    const x = etat.docs.find(d => d.id === b.dataset.ranger); b.disabled = true;
    const { error } = await supabase.from("coffre_documents").update({ archive: !x.archive }).eq("id", x.id);
    if (!error) await supabase.rpc("coffre_ouvrir", { p_bucket: "coffre", p_chemin: x.chemin, p_action: x.archive ? "restauration" : "archivage" });
    recharger();
  });
}

async function ajouter(e) {
  e.preventDefault();
  const f = e.target, info = f.querySelector("#cf-etat"), btn = f.querySelector("button[type=submit]");
  const fichier = f.fichier.files[0];
  if (!fichier) return;
  if (fichier.size > 25 * 1024 * 1024) { info.textContent = "Ce fichier dépasse 25 Mo."; return; }
  btn.disabled = true; info.textContent = "Rangement en cours…";
  try {
    const propre = fichier.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").slice(-80) || "document";
    const chemin = `${new Date().getFullYear()}/${crypto.randomUUID()}-${propre}`;
    const somme = await empreinte(fichier);
    const { error: e1 } = await supabase.storage.from("coffre").upload(chemin, fichier, { contentType: fichier.type || "application/octet-stream" });
    if (e1) throw e1;
    const { error: e2 } = await supabase.from("coffre_documents").insert({ titre: f.titre.value.trim(), categorie: f.categorie.value, niveau: f.niveau.value,
      description: f.description.value.trim() || null, conserver_jusqu_au: f.conserver.value || null, chemin, nom_fichier: fichier.name.slice(0, 200),
      type_mime: fichier.type || null, taille: fichier.size, empreinte: somme });
    if (e2) throw e2;
    await supabase.rpc("coffre_ouvrir", { p_bucket: "coffre", p_chemin: chemin, p_action: "ajout" });
    recharger();
  } catch {
    btn.disabled = false; info.textContent = "Le document n'a pas pu être rangé. Réessayez dans un instant.";
  }
}

async function ouvrir(x, bouton) {
  const verif = etat.vue.querySelector(`[data-verif="${x.id}"]`);
  const fen = window.open("", "_blank");   // ouverte tout de suite, sinon le navigateur la bloque
  bouton.disabled = true; verif.textContent = "Ouverture…";
  document.getElementById("cf-molette")?.classList.add("cf-tourne");
  try {
    const lien = await lienCoffre("coffre", x.chemin);
    const brut = await (await fetch(lien)).arrayBuffer();
    const intact = !x.empreinte || (await empreinte(brut)) === x.empreinte;
    const qui = `${nom(etat.moi?.id)} · ${etat.moi?.email || ""}`.trim();
    const marque = `CONFIDENTIEL CLEANEROO — consulté par ${qui} le ${new Date().toLocaleString("fr-FR")}`;
    const blob = await filigrane(brut, x.type_mime, marque);
    const url = URL.createObjectURL(blob);
    if (fen) fen.location = url; else window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 120000);
    verif.textContent = intact ? "Empreinte vérifiée : le fichier n'a pas été modifié depuis son dépôt." : "Attention : l'empreinte ne correspond plus au fichier déposé.";
    verif.className = `petit cf-verif ${intact ? "cf-ok" : "cf-echu"}`;
  } catch (err) {
    fen?.close();
    verif.textContent = err.message === "coffre_alerte" || err.message === "coffre_bloque"
      ? "Trop d'ouvertures en peu de temps : le coffre est bloqué 10 minutes pour ce compte et une alerte est notée au journal."
      : "Le document n'a pas pu être ouvert. Réessayez dans un instant.";
    if (err.message === "coffre_alerte") setTimeout(recharger, 1500);
  } finally {
    bouton.disabled = false;
    setTimeout(() => document.getElementById("cf-molette")?.classList.remove("cf-tourne"), 900);
  }
}

/** Ajoute le filigrane sur chaque page d'un PDF ou sur une image. Les autres fichiers sont rendus tels quels. */
export async function filigrane(brut, type, texte) {
  try {
    if (type === "application/pdf") {
      const { PDFDocument, StandardFonts, rgb, degrees } = await import(PDFLIB);
      const pdf = await PDFDocument.load(brut, { ignoreEncryption: true });
      const police = await pdf.embedFont(StandardFonts.Helvetica);
      const propre = texte.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[—–]/g, "-").replace(/[^\x20-\x7E]/g, "");
      for (const page of pdf.getPages()) {
        const { width, height } = page.getSize(), t = Math.max(9, Math.min(16, width / 48));
        for (let y = height * 0.15; y < height; y += height / 3)
          page.drawText(propre, { x: width * 0.08, y, size: t, font: police, color: rgb(0.85, 0.1, 0.1), opacity: 0.22, rotate: degrees(28) });
        page.drawText(propre, { x: 18, y: 12, size: 7, font: police, color: rgb(0.4, 0.4, 0.4), opacity: 0.8 });
      }
      return new Blob([await pdf.save()], { type: "application/pdf" });
    }
    if (/^image\/(png|jpe?g|webp|gif)$/.test(type || "")) {
      const img = await createImageBitmap(new Blob([brut], { type }));
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
      const g = c.getContext("2d"); g.drawImage(img, 0, 0);
      const t = Math.max(14, Math.round(img.width / 45));
      g.font = `600 ${t}px sans-serif`; g.fillStyle = "rgba(220,30,30,.28)";
      g.save(); g.translate(img.width / 2, img.height / 2); g.rotate(-0.45);
      for (let y = -img.height; y < img.height; y += t * 7) g.fillText(texte, -img.width * 0.9, y);
      g.restore();
      return await new Promise(r => c.toBlob(r, "image/png"));
    }
  } catch { /* fichier illisible : rendu tel quel */ }
  return new Blob([brut], { type: type || "application/octet-stream" });
}

function styles() {
  if (document.getElementById("cf-styles")) return;
  const s = document.createElement("style"); s.id = "cf-styles";
  s.textContent = `
  .cf-haut{display:grid;grid-template-columns:minmax(150px,210px) 1fr;gap:24px;align-items:center;margin:6px 0 16px}
  .cf-porte{width:100%;height:auto;display:block}
  .cf-anneau{fill:none;stroke:#7CE3C1;stroke-width:2;opacity:.5}.cf-fond{fill:rgba(15,163,150,.12);stroke:rgba(124,227,193,.25)}
  .cf-molette line{stroke:#7CE3C1;stroke-width:2.2;stroke-linecap:round}.cf-centre{fill:rgba(2,16,20,.6);stroke:#7CE3C1;stroke-width:1.5}
  .cf-branches{stroke:rgba(124,227,193,.5);stroke-width:3;stroke-linecap:round}
  .cf-molette{transform-origin:80px 80px;transition:transform .9s cubic-bezier(.3,1.4,.5,1)}.cf-molette.cf-tourne{transform:rotate(135deg)}
  .cf-n{font-size:26px;font-weight:800;fill:#E3F1F0}.cf-l{font-size:9px;fill:#9FB9BA}
  @media (prefers-reduced-motion:reduce){.cf-molette{transition:none}}
  .cf-chiffres{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
  .cf-chiffre{border:1px solid rgba(124,227,193,.2);border-radius:16px;padding:14px 16px;background:linear-gradient(160deg,rgba(15,163,150,.14),rgba(2,16,20,.2))}
  .cf-chiffre b{display:block;font-size:28px;line-height:1.1;color:#7CE3C1;font-variant-numeric:tabular-nums}.cf-chiffre span{font-size:13px;color:#C9DDDC}
  .cf-chiffre.cf-rouge b{color:#FF9A7A}
  .cf-alerte{border:1px solid rgba(229,96,58,.6);background:rgba(229,96,58,.12);border-radius:14px;padding:10px 14px}
  .cf-info{border:1px solid rgba(242,194,123,.35);background:rgba(242,194,123,.08);border-radius:14px;padding:10px 14px}
  .cf-onglets{display:flex;gap:6px;margin:16px 0;padding:4px;border-radius:999px;background:rgba(255,255,255,.05);width:max-content;max-width:100%}
  .cf-onglets button{border:0;background:none;color:#C9DDDC;font:inherit;font-weight:600;padding:8px 16px;border-radius:999px;cursor:pointer}
  .cf-onglets button[aria-selected=true]{background:#2EC4B6;color:#021014}
  .cf-ajout{border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:12px 16px;margin:0 0 12px}.cf-ajout summary{cursor:pointer;font-weight:700}
  .cf-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-top:12px}.cf-form label{display:grid;gap:4px;font-size:13px}
  .cf-large{grid-column:1/-1}
  .cf-h3{margin:20px 0 8px;font-size:16px;color:#C9DDDC}
  .cf-grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}
  .cf-doc{padding:14px;border-radius:16px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.03)}
  .cf-doc p{margin:6px 0}.cf-doc-haut{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}
  .cf-niveau{font-size:11px;font-weight:700;border-radius:999px;padding:3px 9px;white-space:nowrap}
  .cf-niveau.confidentiel{background:rgba(127,180,240,.18);color:#BFD9F7}.cf-niveau.secret{background:rgba(229,96,58,.2);color:#FFB49A}
  .cf-actions{display:flex;flex-wrap:wrap;gap:8px}
  .cf-echu{color:#FF9A7A}.cf-ok{color:#7CE3C1}
  .cf-vide{padding:18px;border:1px dashed rgba(255,255,255,.18);border-radius:16px;color:#C9DDDC}
  .cf-defile{overflow-x:auto}.cf-table{width:100%;border-collapse:collapse;font-size:14px}.cf-table th{text-align:left;font-size:12px;color:#9FB9BA;font-weight:600;padding:8px}
  .cf-table td{padding:9px 8px;border-top:1px solid rgba(255,255,255,.08);vertical-align:top}.cf-ligne-rouge td{background:rgba(229,96,58,.1)}
  @media (max-width:640px){.cf-haut{grid-template-columns:1fr}.cf-porte{max-width:160px;margin:0 auto}}`;
  document.head.appendChild(s);
}
