// Back-office, espace Prospection : onglet « Réseaux » (26/12/2026, Michael : « Vincent gère les réseaux : tout gérer depuis notre
// prospection back-office », TikTok, Instagram, Facebook).
// - À publier aujourd'hui : les 2 groupes Facebook qui attendent le plus, avec le bon visuel et le texte prêts (lien suivi du groupe).
// - Instagram, TikTok, page Facebook : lien de la bio et légende prêts.
// - Mes canaux : groupes et comptes, dernière publication, inscriptions apportées par le lien du canal.
// Rien n'est publié tout seul (Facebook ne le permet plus dans les groupes) : on publie, puis on clique « Publié ». Base : outils/base-reseaux.sql.
import { supabase } from "./donnees.js";
import { annoncer, confirmer } from "./gestion-dialogue.js";
import { ILES, REGIONS, nomTerritoire, estIle, lienPub } from "./territoires-recrutement.js";
import { VISUELS } from "./gestion-recrutement.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const PLATEFORMES = { facebook_groupe: "Groupe Facebook", facebook_page: "Page Facebook Cleaneroo", instagram: "Instagram", tiktok: "TikTok", autre: "Autre" };
export const PAR_JOUR = 2;
const INDEPENDANT = "https://cleaneroo.fr/#/devenir-cleaneur/independant";

/** Code d'un canal : « gr » + 6 lettres (le lien porte ?via=code, lettres seules). */
export const nouveauCode = (alea = Math.random) => "gr" + Array.from({ length: 6 }, () => "abcdefghijklmnopqrstuvwxyz"[Math.floor(alea() * 26)]).join("");
/** Lien suivi du canal : les inscriptions venues par ce lien lui sont comptées (pages de recrutement des îles). */
export const lienCanal = c => lienPub(c.territoire, c.code);
/** Visuel conseillé : Saint-Martin et Saint-Barth ensemble, les autres îles « outre-mer », la métropole « Pas de SIRET ». */
export const visuelPour = c => ["saint-martin", "saint-barthelemy"].includes(c.territoire) ? "saint-martin" : estIle(c.territoire) ? "outre-mer" : "sans-siret";
/** 3 accroches qui tournent : jamais le même début de texte d'un groupe à l'autre ni d'une semaine à l'autre (Facebook repère les textes identiques). */
export const ACCROCHES_RS = ["Vous faites du ménage ? Lisez ceci.", "Professionnel(le) du ménage : Cleaneroo recherche ses premiers Cleaners près de chez vous.", "Vous cherchez des missions de ménage, à votre rythme ? Cleaneroo arrive dans votre secteur."];
const empreinte = s => [...String(s || "")].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 997, 7);
/** Numéro de version du texte pour ce canal : change à chaque publication et diffère d'un canal à l'autre. */
export const versionTexte = (c, n = 0) => (empreinte(c.code) + n) % ACCROCHES_RS.length;
/** Texte à publier, avec le lien suivi du canal ; si le groupe refuse les liens, ils partent en premier commentaire. */
export function texteCanal(c, n = 0) {
  const v = VISUELS.find(x => x.id === visuelPour(c)), lien = lienCanal(c);
  if (c.plateforme === "instagram" || c.plateforme === "tiktok") {
    const nom = nomTerritoire(c.territoire), tag = "#" + nom.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\s'’-]/g, "");
    return `${estIle(c.territoire) ? `Cleaneroo arrive : ${nom}.` : "Cleaneroo recrute des Cleaners."}\nVous faites du ménage ? Choisissez vos missions, vos horaires et votre secteur. Inscription gratuite, sans engagement.\nLes inscriptions des Cleaners sont ouvertes, les réservations ouvriront secteur par secteur.\nLien dans la bio.\n\n#cleaneroo #menage #emploi #independant ${tag}`;
  }
  const texte = `${ACCROCHES_RS[versionTexte(c, n)]}\n\n${v.texte.split(INDEPENDANT).join(lien)}`;
  return c.liens_ok ? texte : `${texte.replace(/https:\/\/\S+/g, "(lien en commentaire)")}\n\n— Premier commentaire à publier juste après —\n${texte.match(/https:\/\/\S+/g)?.filter((x, i, a) => a.indexOf(x) === i).join("\n") || lien}`;
}
/** Groupes du jour : actifs, jamais publiés d'abord, puis ceux qui attendent depuis le plus longtemps ; pas deux fois en 7 jours. */
export function groupesDuJour(canaux, dernieres, maintenant = Date.now(), n = PAR_JOUR) {
  return canaux.filter(c => c.actif && c.plateforme === "facebook_groupe")
    .filter(c => !dernieres[c.id] || maintenant - new Date(dernieres[c.id]).getTime() > 7 * 864e5)
    .sort((a, b) => (dernieres[a.id] ? new Date(dernieres[a.id]).getTime() : 0) - (dernieres[b.id] ? new Date(dernieres[b.id]).getTime() : 0) || a.nom.localeCompare(b.nom, "fr"))
    .slice(0, n);
}

/* Trouver des groupes : Facebook ne laisse pas un outil lister ses groupes ; le back-office prépare les recherches, Vincent rejoint et ajoute. */
export const MOTS_GROUPES = ["emploi", "job", "offres d'emploi", "ménage", "aide à domicile", "petites annonces", "bons plans", "entraide"];
export const rechercheGroupes = (lieu, mot) => `https://www.facebook.com/search/groups/?q=${encodeURIComponent(`${mot} ${lieu}`)}`;
const LIEUX_ZONES = { "06": "Alpes-Maritimes", "13": "Bouches-du-Rhône", "34": "Hérault", "83": "Var", "05": "Hautes-Alpes", "974": "Réunion", "971": "Guadeloupe", "972": "Martinique", "973": "Guyane", "976": "Mayotte" };
export function lieuxARechercher(zones = []) {
  const deZones = zones.map(z => String(z).replace(/^\d+[AB]?\s*/, "").trim() || LIEUX_ZONES[String(z).match(/^\d+/)?.[0]] || "").filter(Boolean);
  return [...new Set([...deZones, ...ILES.map(t => t.nom), ...REGIONS.map(r => r.nom)])];
}

const E = { canaux: [], pubs: [], stats: {}, base: true, zones: [], lieu: "", auto: null, prog: [], connecte: null };
async function charger() {
  E.zones = await supabase.from("prospection_reglages").select("zones").eq("id", 1).maybeSingle().then(r => r.data?.zones || [], () => []);
  // Publication automatique (base-reseaux-auto.sql, fonction publier-reseaux) : absente tant que la base n'est pas installée.
  const [a, g, et] = await Promise.all([supabase.rpc("reseaux_auto", { p_action: "etat" }).then(r => r.error ? null : r.data, () => null),
    supabase.from("reseaux_programmes").select("id, plateforme, visuel, prevu_le, statut, resultat").in("statut", ["prevu", "erreur", "publie"]).order("prevu_le", { ascending: false }).limit(15).then(r => r.data || [], () => []),
    supabase.functions.invoke("publier-reseaux", { body: { action: "etat" } }).then(r => r.data?.connecte || null, () => null)]);
  Object.assign(E, { auto: a, prog: g, connecte: et });
  const [c, p, t] = await Promise.all([supabase.from("reseaux_canaux").select("*").order("cree_le"), supabase.from("reseaux_publications").select("canal_id, le, visuel").order("le", { ascending: false }).limit(2000),
    supabase.rpc("tableau_recrutement").then(r => r, () => ({ data: null }))]);
  E.base = !c.error; E.canaux = c.data || []; E.pubs = p.data || []; E.stats = {};
  for (const x of t.data?.pubs || []) { const code = String(x.campagne || "").split(".")[0]; if (/^gr[a-z]{6}$/.test(code)) E.stats[code] = { visites: (E.stats[code]?.visites || 0) + (x.visites || 0), inscrits: (E.stats[code]?.inscrits || 0) + (x.inscrits || 0) }; }
}
const dernieres = () => Object.fromEntries(E.canaux.map(c => [c.id, E.pubs.find(p => p.canal_id === c.id)?.le || null]));
const date = d => d ? new Date(d).toLocaleDateString("fr-FR") : "jamais";

const nbPubs = c => E.pubs.filter(p => p.canal_id === c.id).length;
function carte(c) {
  const v = VISUELS.find(x => x.id === visuelPour(c));
  return `<div class="rs-carte" data-canal="${c.id}"><img src="${v.mini}" alt="" loading="lazy"><div>
    <b>${esc(c.nom)}</b><p class="petit muet" style="margin:2px 0 8px">${esc(PLATEFORMES[c.plateforme])} · ${esc(nomTerritoire(c.territoire))}${c.plateforme === "facebook_groupe" ? ` · ${c.liens_ok ? "liens acceptés" : "liens refusés : en premier commentaire"}` : ""}</p>
    <div class="rs-act">${c.url ? `<a class="pr-btn gris" href="${esc(c.url)}" target="_blank" rel="noopener">Ouvrir ${c.plateforme === "facebook_groupe" ? "le groupe" : "le compte"}</a>` : ""}
      <a class="pr-btn gris" href="${v.image}" download>Télécharger le visuel</a><button type="button" class="pr-btn gris" data-copier-texte="${c.id}">Copier le texte</button>
      ${["instagram", "tiktok", "facebook_page"].includes(c.plateforme) ? `<button type="button" class="pr-btn gris" data-copier-lien="${c.id}">Copier le lien de la bio</button>` : ""}
      <button type="button" class="pr-btn plein" data-publie="${c.id}">Publié</button></div>
    <details><summary class="petit">Lire le texte</summary><p class="petit" style="white-space:pre-line;overflow-wrap:anywhere">${esc(texteCanal(c, nbPubs(c)))}</p></details>
    <span class="petit" data-etat-canal="${c.id}" role="status"></span></div></div>`;
}

const NOMS_PL = { facebook_page: "Page Facebook", instagram: "Instagram" };
function blocAuto() {
  if (!E.auto) return `<h2 style="margin-top:18px">Publication automatique</h2><p class="petit muet">La publication automatique de la page Facebook et d'Instagram attend l'installation de sa base (outils/base-reseaux-auto.sql).</p>`;
  const c = E.connecte || {}, relie = k => c[k] ? `<b style="color:#2ED3B7">reliée</b>` : `<b>pas encore reliée</b>`;
  const ligne = x => `<tr><td>${new Date(x.prevu_le).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td><td>${esc(NOMS_PL[x.plateforme])}</td><td>${esc(VISUELS.find(v => v.id === x.visuel)?.titre || x.visuel || "")}</td>
    <td>${x.statut === "publie" ? "Publié" : x.statut === "erreur" ? `<span title="${esc(x.resultat || "")}">Erreur</span>` : "Prévu"}</td><td>${x.statut === "prevu" ? `<button type="button" class="pr-btn gris" data-annuler-prog="${x.id}">Annuler</button>` : ""}</td></tr>`;
  return `<h2 style="margin-top:18px">Publication automatique (page Facebook et Instagram)</h2>
    <p class="petit" style="margin-top:0">Page Facebook : ${relie("facebook_page")} · Instagram : ${relie("instagram")}. Gratuit, par l'API officielle de Meta. Chaque dimanche soir, 3 publications par compte sont programmées pour la semaine (lundi, mercredi et vendredi à 18 h), en faisant tourner les visuels.</p>
    ${!c.facebook_page && !c.instagram ? `<p class="petit muet">Pour relier les comptes : suivre la marche à suivre envoyée à Vincent (application Meta, puis 3 secrets dans Supabase). Tant que rien n'est relié, rien n'est publié.</p>` : ""}
    <div class="rs-act"><button type="button" class="pr-btn ${E.auto.actif ? "gris" : "plein"}" data-auto="${E.auto.actif ? "eteindre" : "allumer"}">${E.auto.actif ? "Mettre en pause" : "Allumer la publication automatique"}</button></div>
    ${E.prog.length ? `<div class="bo-defile" style="margin-top:8px"><table class="pr-table"><thead><tr><th>Quand</th><th>Compte</th><th>Visuel</th><th>État</th><th></th></tr></thead><tbody>${E.prog.map(ligne).join("")}</tbody></table></div>` : ""}
    <p class="petit muet">TikTok : publication automatique possible seulement après validation de l'application par TikTok (plusieurs semaines). En attendant, légende et visuel prêts plus haut.</p>`;
}

function dessiner(boite) {
  if (!E.base) { boite.innerHTML = `<p class="af-alerte">La base des réseaux n'est pas encore installée (outils/base-reseaux.sql).</p>`; return; }
  const d = dernieres(), jour = groupesDuJour(E.canaux, d), comptes = E.canaux.filter(c => c.actif && c.plateforme !== "facebook_groupe");
  const options = `<optgroup label="Outre-mer">${ILES.map(t => `<option value="${t.id}">${esc(t.nom)}</option>`).join("")}</optgroup><optgroup label="Métropole">${REGIONS.map(t => `<option value="${t.id}">${esc(t.nom)}</option>`).join("")}</optgroup>`;
  boite.innerHTML = `<style>.rs-carte{display:grid;grid-template-columns:96px minmax(0,1fr);gap:12px;padding:12px;border-radius:14px;background:rgba(255,255,255,.04);margin-bottom:10px}.rs-carte img{width:96px;border-radius:10px}.rs-act{display:flex;flex-wrap:wrap;gap:6px}.rs-form{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,180px),1fr));gap:8px;align-items:end}.rs-form label{display:grid;gap:4px;font-size:13px}</style>
    <h2>À publier aujourd'hui <span class="petit muet">· ${PAR_JOUR} groupes par jour, chacun au plus une fois par semaine</span></h2>
    ${jour.length ? jour.map(carte).join("") : `<p class="muet">${E.canaux.some(c => c.plateforme === "facebook_groupe") ? "Tous les groupes ont eu leur publication cette semaine. Ajoutez-en d'autres plus bas." : "Ajoutez vos groupes Facebook plus bas : le back-office vous en proposera 2 par jour."}</p>`}
    <h2 style="margin-top:18px">Page Facebook, Instagram et TikTok</h2>
    ${comptes.length ? comptes.map(carte).join("") : `<p class="muet">Ajoutez les comptes Cleaneroo plus bas : leur lien de bio suivi et une légende prête s'afficheront ici.</p>`}
    ${blocAuto()}
    <h2 style="margin-top:18px">Trouver des groupes</h2>
    <p class="petit muet" style="margin-top:0">Vos zones de départ d'abord, puis tout l'outre-mer et toutes les régions. Choisissez un lieu : chaque bouton ouvre la recherche de groupes Facebook correspondante. Rejoignez les groupes actifs (publications récentes, beaucoup de membres), puis ajoutez-les plus bas.</p>
    <div class="rs-act" style="margin-bottom:8px">${lieuxARechercher(E.zones).map(l => `<button type="button" class="pr-btn ${E.lieu === l ? "plein" : "gris"}" data-lieu="${esc(l)}">${esc(l)}</button>`).join("")}</div>
    ${E.lieu ? `<div class="rs-act">${MOTS_GROUPES.map(m => `<a class="pr-btn gris" href="${rechercheGroupes(E.lieu, m)}" target="_blank" rel="noopener">${esc(m)} ${esc(E.lieu)}</a>`).join("")}</div>` : ""}
    <h2 style="margin-top:18px">Mes canaux</h2>
    ${E.canaux.length ? `<div class="bo-defile"><table class="pr-table"><thead><tr><th>Canal</th><th>Territoire</th><th>Dernière publication</th><th>Publications</th><th>Visites</th><th>Inscrits</th><th></th></tr></thead><tbody>
      ${E.canaux.map(c => `<tr class="${c.actif ? "" : "muet"}"><td>${esc(c.nom)}<br><span class="petit muet">${esc(PLATEFORMES[c.plateforme])}</span></td><td><select class="rs-terr" data-territoire-canal="${c.id}" aria-label="Territoire de ${esc(c.nom)}">${options.replace(`value="${c.territoire}"`, `value="${c.territoire}" selected`)}</select></td><td>${date(d[c.id])}</td><td>${E.pubs.filter(p => p.canal_id === c.id).length}</td>
        <td>${E.stats[c.code]?.visites ?? 0}</td><td><b>${E.stats[c.code]?.inscrits ?? 0}</b></td><td><button type="button" class="pr-btn gris" data-basculer="${c.id}">${c.actif ? "Mettre en pause" : "Réactiver"}</button>
          <button type="button" class="pr-btn gris rs-supprimer" data-supprimer-canal="${c.id}" aria-label="Supprimer ${esc(c.nom)}">Supprimer</button></td></tr>`).join("")}</tbody></table></div>
      <p class="petit muet">Visites et inscrits : comptés par le lien du canal (90 jours), outre-mer et métropole. Aucune donnée personnelle.</p>` : ""}
    <form class="rs-form" data-ajout style="margin-top:12px"><label>Plateforme<select name="plateforme">${Object.entries(PLATEFORMES).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join("")}</select></label>
      <label>Nom du groupe ou du compte<input name="nom" required maxlength="120" placeholder="Ex. : Emploi Guadeloupe"></label>
      <label>Adresse (facultatif)<input name="url" type="url" maxlength="300" placeholder="https://www.facebook.com/groups/…"></label>
      <label>Territoire<select name="territoire" required><option value="">Choisissez le territoire du groupe</option>${options}</select></label>
      <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="liens_ok" checked> Liens acceptés dans les publications</label>
      <button type="submit" class="pr-btn plein">Ajouter le canal</button></form>`;
  brancher(boite);
}

function brancher(boite) {
  const canal = id => E.canaux.find(c => c.id === id), etat = (id, t) => { const e = boite.querySelector(`[data-etat-canal="${id}"]`); if (e) e.textContent = t; };
  const copier = async (id, texte, ok) => { try { await navigator.clipboard.writeText(texte); etat(id, ok); } catch { etat(id, "Copie impossible : ouvrez « Lire le texte » et sélectionnez-le."); } };
  boite.querySelectorAll("[data-copier-texte]").forEach(b => b.onclick = () => copier(b.dataset.copierTexte, texteCanal(canal(b.dataset.copierTexte), nbPubs(canal(b.dataset.copierTexte))), "Texte copié."));
  boite.querySelectorAll("[data-copier-lien]").forEach(b => b.onclick = () => copier(b.dataset.copierLien, lienCanal(canal(b.dataset.copierLien)), "Lien copié : collez-le dans la bio du compte."));
  // Territoire d'un canal modifiable (29/12/2026, Vincent : groupe « Alpes-Maritimes » enregistré en Guadeloupe, donc mauvais visuel).
  boite.querySelectorAll("[data-territoire-canal]").forEach(sel => sel.onchange = async () => { sel.disabled = true;
    const { error } = await supabase.from("reseaux_canaux").update({ territoire: sel.value }).eq("id", sel.dataset.territoireCanal);
    if (error) { sel.disabled = false; return annoncer("Pas enregistré. Réessayez dans un instant."); }
    await charger(); dessiner(boite); annoncer("Territoire changé : le visuel, le texte et le lien suivent."); });
  // Supprimer un canal (29/12/2026, Vincent) : ses publications notées partent avec lui ; les inscriptions déjà faites restent.
  boite.querySelectorAll("[data-supprimer-canal]").forEach(b => b.onclick = async () => { const c = canal(b.dataset.supprimerCanal);
    const n = E.pubs.filter(p => p.canal_id === c.id).length;
    if (!await confirmer({ titre: `Supprimer « ${c.nom} » ?`, texte: `Le canal disparaît de la liste${n ? `, avec ses ${n} publication${n > 1 ? "s" : ""} notée${n > 1 ? "s" : ""}` : ""}. Les inscriptions déjà venues par son lien restent comptées dans les inscriptions. Pour l'arrêter sans l'effacer, utilisez plutôt « Mettre en pause ».`, bouton: "Supprimer", danger: true })) return;
    b.disabled = true;
    const { error } = await supabase.from("reseaux_canaux").delete().eq("id", c.id);
    if (error) { b.disabled = false; return annoncer("Pas supprimé. Réessayez dans un instant."); }
    await charger(); dessiner(boite); annoncer(`« ${c.nom} » supprimé.`); });
  boite.querySelectorAll("[data-publie]").forEach(b => b.onclick = async () => { const c = canal(b.dataset.publie); b.disabled = true;
    const { error } = await supabase.from("reseaux_publications").insert({ canal_id: c.id, visuel: visuelPour(c) });
    if (error) { b.disabled = false; return annoncer("Pas enregistré. Réessayez dans un instant."); }
    await charger(); dessiner(boite); });
  boite.querySelectorAll("[data-auto]").forEach(b => b.onclick = async () => { b.disabled = true;
    const { error } = await supabase.rpc("reseaux_auto", { p_action: b.dataset.auto });
    if (error) { b.disabled = false; return annoncer("Pas enregistré. Réessayez dans un instant."); } await charger(); dessiner(boite); });
  boite.querySelectorAll("[data-annuler-prog]").forEach(b => b.onclick = async () => {
    const { error } = await supabase.from("reseaux_programmes").update({ statut: "annule" }).eq("id", b.dataset.annulerProg);
    if (error) return annoncer("Pas enregistré. Réessayez dans un instant."); await charger(); dessiner(boite); });
  boite.querySelectorAll("[data-lieu]").forEach(b => b.onclick = () => { E.lieu = E.lieu === b.dataset.lieu ? "" : b.dataset.lieu; dessiner(boite); });
  boite.querySelectorAll("[data-basculer]").forEach(b => b.onclick = async () => { const c = canal(b.dataset.basculer);
    const { error } = await supabase.from("reseaux_canaux").update({ actif: !c.actif }).eq("id", c.id);
    if (error) return annoncer("Pas enregistré. Réessayez dans un instant."); await charger(); dessiner(boite); });
  const f = boite.querySelector("[data-ajout]");
  if (f) f.onsubmit = async ev => { ev.preventDefault(); const v = Object.fromEntries(new FormData(f));
    const ligne = { code: nouveauCode(), plateforme: v.plateforme, nom: String(v.nom || "").trim(), url: String(v.url || "").trim() || null, territoire: v.territoire, liens_ok: !!v.liens_ok };
    if (ligne.url && !/^https:\/\//.test(ligne.url)) return annoncer("L'adresse doit commencer par https://");
    const { error } = await supabase.from("reseaux_canaux").insert(ligne);
    if (error) return annoncer("Pas enregistré : " + error.message);
    await charger(); dessiner(boite); };
}

export async function ouvrirReseaux(boite) {
  if (!boite) return;
  await charger(); if (boite.isConnected) dessiner(boite);
}
