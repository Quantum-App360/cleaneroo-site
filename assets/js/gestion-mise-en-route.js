// Back-office « Mise en route des conciergeries » (26/12/2026, plan ambitieux, action de janvier 2027 : « Importer les logements et
// régler le pilote automatique de chaque conciergerie »). Pour chaque compte de conciergerie ou d'hôtel : ses logements, ceux reliés à un
// calendrier, l'état du pilote. L'équipe importe le tableau envoyé par la conciergerie (même lecture que son propre import : Excel, CSV,
// copier-coller, colonnes reconnues) au nom de son compte, puis met le pilote sur « Proposé » (aucune dépense). « Automatique » reste
// l'accord explicite de la conciergerie, logement par logement, avec son plafond : l'équipe ne l'active jamais (outils/base-mise-en-route-pro.sql).
import { supabase } from "./donnees.js";
import { lireTexte, lireXlsx, reconnaitre, apercu } from "./import-biens.js";
import { envoyerSupport } from "./gestion-messenger.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ESPACES = { pro: "Conciergerie", hotellerie: "Hôtel ou camping" };

/** Étape suivante d'un compte, d'après ses chiffres. */
export function etapeSuivante(c = {}) {
  if (!c.logements) return "importer";
  if (c.avec_calendrier < c.logements) return "calendriers";
  if (c.manuel > 0) return "pilote";
  if (!c.auto) return "accord";
  return "pret";
}
const ETAPES = { importer: "Importer ses logements", calendriers: "Relier les calendriers manquants (liens iCal dans le tableau)", pilote: "Mettre le pilote sur « Proposé »",
  accord: "La conciergerie choisit « Automatique » et son plafond, si elle le souhaite", pret: "Mise en route terminée" };
/** Message à envoyer à la conciergerie une fois ses logements importés. */
export const messageMiseEnRoute = (c, n) => `Bonjour,\n\nNous avons importé vos ${n} logement${n > 1 ? "s" : ""} dans votre espace Cleaneroo${c.propose ? ", et le pilote est réglé sur « Proposé » pour ceux qui sont reliés à un calendrier : à chaque départ de voyageurs, vous êtes prévenu et vous programmez le ménage en un geste" : ""}.\n\nPour que les ménages se programment tout seuls, ouvrez « Logements », puis « Pilote automatique » sur chaque logement, choisissez « Automatique » et fixez votre plafond mensuel : rien n'est programmé au-delà sans vous.\n\nUne question ? Répondez simplement à ce message.\n\nL'équipe Cleaneroo`;

const etat = { vue: null, titre: "", rebrancher: () => {}, comptes: [], choisi: null, lignes: null, entetes: [], colonnes: [], existants: [], message: "" };

export async function ecranMiseEnRoute(vue, titre, rebrancher = () => {}) {
  Object.assign(etat, { vue, titre, rebrancher });
  vue.innerHTML = `${titre}<p class="bo-pied">Chargement…</p>`;
  const { data, error } = await supabase.rpc("admin_comptes_pro");
  etat.comptes = error ? null : data || [];
  dessiner();
}
function dessiner() {
  const v = etat.vue, c = etat.comptes?.find(x => x.id === etat.choisi);
  if (!etat.comptes) { v.innerHTML = `${etat.titre}<p class="erreur">La base de la mise en route n'est pas installée (outils/base-mise-en-route-pro.sql).</p>`; return etat.rebrancher(); }
  v.innerHTML = `${etat.titre}
    <p class="muet">Une conciergerie envoie son tableau de logements (Excel, CSV ou copier-coller) : vous l'importez ici à sa place, puis le pilote passe en « Proposé ». Elle n'a plus qu'à choisir « Automatique » et son plafond.</p>
    ${etat.comptes.length ? `<div class="bo-defile"><table class="tableau-simple"><tr><th>Compte</th><th>Type</th><th>Logements</th><th>Avec calendrier</th><th>Pilote</th><th>Étape suivante</th><th></th></tr>
      ${etat.comptes.map(x => `<tr${x.id === etat.choisi ? ' class="choisi"' : ""}><td><b>${esc(x.nom || "Sans nom")}</b><br><small>${esc(x.ville || "")}</small></td><td>${esc(ESPACES[x.espace] || x.espace)}</td>
        <td>${x.logements}</td><td>${x.avec_calendrier}</td><td><small>${x.manuel} manuel · ${x.propose} proposé · ${x.auto} automatique</small></td><td>${esc(ETAPES[etapeSuivante(x)])}</td>
        <td><button type="button" class="bouton petit-bouton" data-choisir="${esc(x.id)}">Mettre en route ›</button></td></tr>`).join("")}</table></div>`
      : `<p class="petit">Aucune conciergerie ni aucun hôtel inscrit pour l'instant. Dès qu'un compte s'inscrit, il apparaît ici.</p>`}
    ${c ? blocCompte(c) : ""}
    <p class="petit" data-etat-mer role="status"></p>`;
  brancher();
  etat.rebrancher();
}
function blocCompte(c) {
  const ap = etat.lignes ? apercu(etat.lignes, etat.colonnes, etat.existants) : [];
  const nb = k => ap.filter(x => x.etat === k).length;
  return `<section class="carte" style="margin-top:14px"><h3 style="margin:0 0 6px">${esc(c.nom || "Compte")} · ${esc(ESPACES[c.espace] || "")}</h3>
    <ol class="petit" style="margin:0 0 10px;padding-left:18px"><li>Importer le tableau de ses logements (le modèle est dans son espace : Logements › Importer).</li>
      <li>Mettre le pilote sur « Proposé » pour les logements reliés à un calendrier.</li><li>Lui envoyer le message prêt ci-dessous.</li></ol>
    <label class="champ">Fichier reçu (Excel ou CSV)<input type="file" accept=".xlsx,.csv,.txt,text/csv" data-fichier-mer></label>
    <label class="champ">Ou collez le tableau (avec la ligne des titres)<textarea rows="4" data-colle-mer placeholder="Référence;Nom;Adresse;Code postal;Ville;…"></textarea></label>
    <button type="button" class="bouton secondaire petit-bouton" data-lire-mer>Lire le tableau</button>
    ${etat.lignes ? `<p style="margin:10px 0 4px"><b>${ap.length} ligne${ap.length > 1 ? "s" : ""}</b> : ${nb("nouveau")} nouveau${nb("nouveau") > 1 ? "x" : ""}, ${nb("maj")} mise${nb("maj") > 1 ? "s" : ""} à jour, ${nb("incomplet")} à compléter, ${nb("doublon")} doublon${nb("doublon") > 1 ? "s" : ""}.</p>
      <p class="petit muet">Colonnes reconnues : ${etat.colonnes.filter(Boolean).length} sur ${etat.entetes.length}.${nb("incomplet") ? " Les lignes à compléter (adresse, code postal ou ville manquants) ne sont pas importées." : ""}</p>
      <button type="button" class="bouton petit-bouton" data-importer-mer ${nb("nouveau") + nb("maj") ? "" : "disabled"}>Importer ${nb("nouveau") + nb("maj")} logement${nb("nouveau") + nb("maj") > 1 ? "s" : ""} dans son compte</button>` : ""}
    <hr style="opacity:.15;margin:14px 0">
    <button type="button" class="bouton secondaire petit-bouton" data-pilote-mer>Mettre le pilote sur « Proposé »</button>
    <span class="petit muet">Seulement les logements reliés à un vrai calendrier et encore en manuel. Jamais « Automatique ».</span>
    <hr style="opacity:.15;margin:14px 0">
    <label class="champ">Message à lui envoyer (messagerie Cleaneroo)<textarea rows="8" data-message-mer>${esc(etat.message || messageMiseEnRoute(c, c.logements))}</textarea></label>
    <button type="button" class="bouton petit-bouton" data-envoyer-mer>Envoyer le message</button></section>`;
}
const dire = t => { const e = etat.vue.querySelector("[data-etat-mer]"); if (e) e.textContent = t; };
async function rafraichir() { const { data } = await supabase.rpc("admin_comptes_pro"); etat.comptes = data || etat.comptes; dessiner(); }

function brancher() {
  const v = etat.vue;
  v.querySelectorAll("[data-choisir]").forEach(b => b.onclick = async () => {
    Object.assign(etat, { choisi: b.dataset.choisir, lignes: null, entetes: [], colonnes: [], message: "" });
    const { data } = await supabase.from("biens").select("id, donnees").eq("client_id", etat.choisi);
    etat.existants = (data || []).map(r => ({ ...r.donnees, id: r.id }));
    dessiner(); v.querySelector("section.carte")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  const lire = v.querySelector("[data-lire-mer]");
  if (lire) lire.onclick = async () => {
    const f = v.querySelector("[data-fichier-mer]").files?.[0], colle = v.querySelector("[data-colle-mer]").value;
    let lignes = [];
    try { lignes = f ? (/\.xlsx$/i.test(f.name) ? await lireXlsx(await f.arrayBuffer()) : lireTexte(await f.text())) : lireTexte(colle); }
    catch { return dire("Ce fichier n'a pas pu être lu. Essayez en CSV ou en copier-coller."); }
    if (lignes.length < 2) return dire("Il faut au moins la ligne des titres et un logement.");
    etat.entetes = lignes[0]; etat.colonnes = reconnaitre(lignes[0]); etat.lignes = lignes.slice(1);
    dessiner();
  };
  const imp = v.querySelector("[data-importer-mer]");
  if (imp) imp.onclick = async () => {
    const c = etat.comptes.find(x => x.id === etat.choisi);
    const ap = apercu(etat.lignes, etat.colonnes, etat.existants).filter(x => x.etat === "nouveau" || x.etat === "maj"), t = Date.now();
    if (!confirm(`Importer ${ap.length} logement(s) dans le compte « ${c?.nom || ""} » ?`)) return;
    imp.disabled = true;
    const biens = ap.map((x, i) => ({ ...x.bien, id: x.bien.id || `l${t}${String(i).padStart(4, "0")}`, importeLe: new Date().toISOString() }));
    const { data, error } = await supabase.rpc("admin_importer_biens", { p_client: etat.choisi, p_biens: biens });
    if (error) { imp.disabled = false; return dire(/compte_non_pro/.test(error.message) ? "Ce compte n'est ni une conciergerie ni un hôtel." : "L'import n'a pas abouti. Réessayez."); }
    etat.lignes = null; await rafraichir(); dire(`${data} logement(s) importé(s) dans son compte.`);
  };
  const pil = v.querySelector("[data-pilote-mer]");
  if (pil) pil.onclick = async () => {
    const { data, error } = await supabase.rpc("admin_pilote_propose", { p_client: etat.choisi });
    if (error) return dire("Le réglage n'a pas abouti. Réessayez.");
    await rafraichir(); dire(data ? `Pilote réglé sur « Proposé » pour ${data} logement(s).` : "Aucun logement à régler : il faut un vrai calendrier relié et un pilote encore en manuel.");
  };
  const msg = v.querySelector("[data-message-mer]"); if (msg) msg.oninput = () => { etat.message = msg.value; };
  const env = v.querySelector("[data-envoyer-mer]");
  if (env) env.onclick = async () => {
    const c = etat.comptes.find(x => x.id === etat.choisi);
    if (!confirm(`Envoyer ce message à « ${c?.nom || ""} » dans la messagerie Cleaneroo ?`)) return;
    env.disabled = true;
    const erreur = await envoyerSupport(`support:${etat.choisi}`, v.querySelector("[data-message-mer]").value);
    if (erreur) { env.disabled = false; return dire(erreur); }
    env.textContent = "Message envoyé"; dire("Message envoyé.");
  };
}
