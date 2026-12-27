// Back-office, espace Prospection (25/12/2026, Michael : « l'espace prospection avec le dossier Sheet régulièrement mis à jour ;
// e-mails gérés automatiquement et gratuitement ; WhatsApp prêt, je l'envoie moi-même depuis l'espace »).
// - Contacts du jour : liste priorisée (zones de départ, relances dues) ; un clic ouvre WhatsApp avec le message, le lien personnel
//   et les vrais chiffres de demande ; on revient, le contact est noté et le suivant est prêt. Rien n'est envoyé sans l'administrateur.
// - E-mails : envoyés tout seuls chaque matin aux professionnels qui ont une adresse (réglage : nombre par jour, marche/arrêt).
// - Carte des manques : secteurs sans Cleaner, outre-mer compris (gestion-prospection-carte.js, base-prospection-carte.sql).
// - Tous les contacts : par département, recherche, étapes ; synchronisés toutes les heures avec le Google Sheet de Vincent.
import { supabase } from "./donnees.js";
import { annoncer } from "./gestion-dialogue.js";
import { dessinerCarteManques } from "./gestion-prospection-carte.js";
import { ouvrirRelances } from "./gestion-relances.js";
import { ouvrirReseaux } from "./gestion-reseaux.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const TYPES = { cleaner: "Cleaner ou entreprise individuelle", sans_siret: "Salarié(e) sans SIRET", entreprise: "Entreprise de nettoyage", conciergerie: "Conciergerie", hotel: "Hôtel ou camping", client_pro: "Client professionnel" };
/** Sous-onglets de l'espace (25/12/2026, Michael : « onglets conciergerie, hôtel, clients ») ; « cleaners » regroupe indépendants, entreprises et salariés. */
export const FAMILLES = [["cleaners", "Cleaners", ["cleaner", "entreprise", "sans_siret"]], ["conciergerie", "Conciergeries", ["conciergerie"]], ["hotel", "Hôtels et campings", ["hotel"]], ["client_pro", "Clients pro", ["client_pro"]]];
export const STATUTS = { a_contacter: "À contacter", contacte: "Contacté", repondu: "A répondu", refus: "Pas intéressé", stop: "Ne plus contacter" };
const ETAPES = { a_contacter: ["À contacter", ""], contacte: ["Contacté", "bleu"], repondu: ["A répondu", "bleu"], inscrit: ["Inscrit", "vert"], verifie: ["Vérifié", "vert"], refus: ["Pas intéressé", "gris"], stop: ["Ne plus contacter", "rouge"] };
const SHEET = "https://docs.google.com/spreadsheets/d/1MAmLk2wMfSwyBfq-cY_g2XGR4ugPLxZ11lRoJZhBawg/edit";
export const lienPersonnel = jeton => `https://cleaneroo.fr/#/invitation/${jeton}`;

/** Messages WhatsApp : premier contact, relance (3 jours), dernière relance (10 jours). Vrais et sans promesse. */
export function messagePour(p, { demande = 0, motif = "premier" } = {}) {
  const lien = p.jeton ? lienPersonnel(p.jeton) : "https://cleaneroo.fr/#/devenir-cleaneur";
  const ville = p.ville ? ` autour de ${p.ville}` : "";
  const chiffre = demande >= 3 ? `\n\n${demande} clients sont déjà inscrits dans votre département.` : "";
  const stop = "\n\nSi vous ne souhaitez plus être contacté(e), répondez simplement STOP.";
  if (motif === "relance") return `Bonjour,\n\nJe me permets de revenir vers vous pour Cleaneroo : votre accès est prêt, vos coordonnées sont déjà remplies et l'inscription prend une minute (gratuite et sans engagement).${chiffre}\n\nMon accès : ${lien}${stop}\n\nL'équipe Cleaneroo`;
  if (motif === "derniere") return `Bonjour,\n\nDernier petit message de ma part : nous préparons l'ouverture de Cleaneroo${ville} et nous vous préviendrons dès qu'elle aura lieu. Si vous souhaitez recevoir des missions, votre accès reste ouvert ici : ${lien}\n\nSinon, pas de souci, je ne vous relancerai plus.\n\nL'équipe Cleaneroo`;
  if (p.type === "conciergerie") return `Bonjour,\n\nJe vous contacte de la part de Cleaneroo, qui met en relation les conciergeries avec des Cleaners vérifiés${ville}. Vos calendriers Airbnb ou Booking sont lus automatiquement et les ménages se programment à chaque départ, avec photos avant et après et factures au même endroit.${chiffre}\n\nVotre accès : ${lien}\nJe peux aussi vous appeler 10 minutes pour importer vos logements avec vous.${stop}\n\nL'équipe Cleaneroo`;
  if (p.type === "hotel") return `Bonjour,\n\nJe vous contacte de la part de Cleaneroo, qui met en relation les hôtels et campings avec des Cleaners vérifiés${ville} : rotations des chambres et des mobil-homes, renforts de saison et parties communes, réservés en quelques clics, avec photos et factures au même endroit.\n\nVotre accès : ${lien}\nJe peux aussi vous appeler 10 minutes pour vous montrer comment préparer la saison.${stop}\n\nL'équipe Cleaneroo`;
  if (p.type === "client_pro") return `Bonjour,\n\nJe vous contacte de la part de Cleaneroo, qui met en relation les entreprises avec des Cleaners vérifiés${ville} : bureaux, commerces et parties communes, au rythme que vous choisissez, avec le prix connu à l'avance, des photos à chaque passage et les factures au même endroit.\n\nVotre accès : ${lien}${stop}\n\nL'équipe Cleaneroo`;
  if (p.type === "sans_siret") return `Bonjour,\n\nJe vous contacte de la part de Cleaneroo. Vous faites du ménage sans SIRET ? Cleaneroo vous met en relation avec des particuliers qui vous emploient directement en CESU${ville} : contrat, salaire et déclarations simplifiés, rien ne vous est jamais facturé.${chiffre}\n\nVotre accès : ${lien}${stop}\n\nL'équipe Cleaneroo`;
  return `Bonjour,\n\nJe vous contacte de la part de Cleaneroo, une plateforme qui met en relation les professionnels du ménage avec des particuliers, des conciergeries et des entreprises${ville}. L'inscription est gratuite et sans engagement : vous choisissez vos missions, vos horaires et votre zone, et le paiement est sécurisé.${chiffre}\n\nNous préparons l'ouverture aux clients et nous vous préviendrons dès qu'elle aura lieu. Votre accès personnel est prêt, vos coordonnées sont déjà remplies.\n${lien}${stop}\n\nL'équipe Cleaneroo`;
}
/** Lien WhatsApp (portable 06/07 → +33) avec le message ; null pour un fixe. */
/** Indicatif international d'un mobile : outre-mer (Antilles, Guyane, Réunion, Mayotte) ou métropole. */
export function indicatif(tel) {
  const t = String(tel || "");
  return /^069[01]/.test(t) ? "590" : /^069[67]/.test(t) ? "596" : /^0694/.test(t) ? "594" : /^069[23]|^0639/.test(t) ? "262" : "33";
}
export function lienWhatsapp(p, options) {
  if (!/^0[67]\d{8}$/.test(p.telephone || "")) return null;
  return `https://wa.me/${indicatif(p.telephone)}${p.telephone.slice(1)}?text=${encodeURIComponent(messagePour(p, options))}`;
}
export const etape = p => p.statut === "stop" ? "stop" : p.verifie ? "verifie" : p.inscrit ? "inscrit" : p.statut;
export const codeDepartement = d => (String(d || "").match(/^(\d+[AB]?)/) || [])[1] || "";

/** Lignes collées « nom ; téléphone ou e-mail ; ville ». */
export function lireCollage(texte, { type, zone }) {
  return String(texte || "").split(/\r?\n/).map(l => l.split(/[;\t]|,(?=\s*\S)/).map(x => x.trim())).filter(c => c[0]).map(c => {
    const estContact = x => /@/.test(x) || /\d{6,}/.test(x.replace(/[\s.\-]/g, ""));
    const contact = c.slice(1).find(estContact) || "", tel = contact.replace(/[\s.\-]/g, "").replace(/^\+33/, "0");
    return { type, zone, departement: zone || null, nom: c[0], telephone: /^0[1-9]\d{8}$/.test(tel) ? tel : null, email: /@/.test(contact) ? contact.toLowerCase() : null,
      ville: c.slice(1).find(x => x && x !== contact && !estContact(x)) || null };
  }).filter(p => p.telephone || p.email);
}

const etat = { famille: "cleaners", onglet: "jour", zone: "", type: "", etape: "", recherche: "", page: 0, jour: [], liste: [], total: 0, compteurs: null, reglages: null, synchro: null, demandes: {}, v2: true };

export async function ecranProspection(vue, titre = "", rebrancher = () => {}) {
  vue.innerHTML = `${titre}<p class="bo-pied">Chargement de la prospection…</p>`;
  // Arrivée depuis « Zones et partenaires » › Prospecter (27/12/2026) : département et famille de la zone.
  try { const v = JSON.parse(sessionStorage.getItem("bo-prospection-zone") || "null"); sessionStorage.removeItem("bo-prospection-zone");
    if (v?.zone) { etat.zone = v.zone; etat.page = 0; if (FAMILLES.some(f => f[0] === v.famille)) etat.famille = v.famille; etat.depuisZone = v.zone; } } catch { /* rien */ }
  await charger();
  dessiner(vue, titre); rebrancher();
}

async function charger() {
  const lire = q => q.then(r => r, () => ({ error: true }));
  const [co, re, sy, jo, li] = await Promise.all([
    lire(supabase.rpc("prospects_compteurs", { p_zone: etat.zone || null, p_famille: etat.famille })),
    lire(supabase.from("prospection_reglages").select("*").eq("id", 1).maybeSingle()),
    lire(supabase.from("prospects_synchro").select("le, lues, creees, mises_a_jour, erreurs").order("le", { ascending: false }).limit(1)),
    lire(supabase.rpc("prospects_du_jour", { p_zone: etat.zone || "zones", p_limite: 50, p_famille: etat.famille })),
    lire(supabase.rpc("prospects_suivi", { p_zone: etat.zone || null, p_type: etat.type || null, p_etape: etat.etape || null, p_recherche: etat.recherche || null, p_limite: 100, p_decalage: etat.page * 100, p_famille: etat.famille }))]);
  etat.v2 = !jo.error && !re.error;
  Object.assign(etat, { compteurs: co.data || null, reglages: re.data || null, synchro: (sy.data || [])[0] || null, jour: jo.data || [], liste: li.data || [], total: (li.data || [])[0]?.total || 0 });
  // Rien dans les zones de départ (ou aucune zone choisie) : tous les départements.
  if (etat.v2 && !etat.zone && !etat.jour.length) { const t = await lire(supabase.rpc("prospects_du_jour", { p_zone: null, p_limite: 50, p_famille: etat.famille })); etat.jour = t.data || []; }
  const deps = [...new Set(etat.jour.map(p => codeDepartement(p.departement)).filter(Boolean))].filter(d => !(d in etat.demandes));
  await Promise.all(deps.map(async d => { const r = await lire(supabase.rpc("demande_departement", { p_dep: d })); etat.demandes[d] = r.data || 0; }));
}

const STYLE = `<style>.pr{display:grid;gap:14px}.pr-bloc{padding:16px 18px;border-radius:16px;background:#031114;border:1px solid rgba(255,255,255,.08)}.pr-bloc h2{margin:0 0 10px;font-size:18px}
  .pr-familles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}.pr-familles button{all:unset;cursor:pointer;padding:12px 14px;border-radius:14px;background:#031114;border:1px solid rgba(255,255,255,.1);font-weight:700;display:flex;justify-content:space-between;gap:8px}
  .pr-familles button.choisi{border-color:#2ED3B7;box-shadow:0 0 0 1px #2ED3B7 inset}.pr-familles span{opacity:.7;font-weight:500}
  .pr-onglets{display:flex;gap:6px;flex-wrap:wrap}.pr-onglets button{all:unset;cursor:pointer;padding:8px 14px;border-radius:999px;background:rgba(255,255,255,.06);font-weight:600}.pr-onglets button.choisi{background:#2ED3B7;color:#04202A}
  .pr-entonnoir{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px}.pr-entonnoir button{all:unset;cursor:pointer;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.05);display:grid;gap:2px}
  .pr-entonnoir button.choisi{outline:2px solid #2ED3B7}.pr-entonnoir b{font-size:22px}.pr-entonnoir span{font-size:12px;opacity:.75}
  .pr-filtres,.pr-form{display:flex;flex-wrap:wrap;gap:8px;align-items:end}.pr select,.pr input,.pr textarea{background:#06191c;color:inherit;border:1px solid rgba(255,255,255,.15);border-radius:8px;padding:6px 8px;font:inherit}
  .pr label{display:grid;gap:4px;font-size:12px;opacity:.9}.pr-liste{list-style:none;margin:0;padding:0;display:grid;gap:6px}
  .pr-liste li{display:grid;grid-template-columns:1fr auto;gap:10px;align-items:center;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.04)}
  .pr-liste small{opacity:.75}.pr-actions{display:flex;gap:6px;flex-wrap:wrap;align-items:center}.pr-btn{all:unset;cursor:pointer;padding:6px 12px;border-radius:8px;background:rgba(46,211,183,.18);font-size:13px;font-weight:600}
  .pr-btn.plein{background:#25D366;color:#04202A;padding:10px 16px;font-size:15px}.pr-btn.gris{background:rgba(255,255,255,.08);font-weight:500}.pr-etiq{font-size:11px;padding:2px 7px;border-radius:6px;background:rgba(255,255,255,.08);margin-left:6px}
  .pr-etiq.vert{background:rgba(46,211,183,.22)}.pr-etiq.bleu{background:rgba(127,180,240,.22)}.pr-etiq.rouge{background:rgba(229,72,77,.22)}.pr-etiq.orange{background:rgba(242,194,123,.25)}
  .pr-rafale{display:grid;gap:10px}.pr-carte{padding:14px;border-radius:14px;background:rgba(255,255,255,.05)}.pr-carte h3{margin:0 0 4px;font-size:20px}
  .pr-message{white-space:pre-wrap;font-size:13px;background:rgba(255,255,255,.04);padding:10px;border-radius:10px;margin:8px 0;max-height:220px;overflow:auto}.pr-note{font-size:12px;opacity:.7;margin:8px 0 0}</style>`;

function dessiner(vue, titre) {
  const c = etat.compteurs?.etapes || {}, zones = etat.compteurs?.zones || [];
  const onglets = [["jour", `Contacts du jour (${etat.jour.length})`], ["relances", "Dossiers à relancer"], ["carte", "Carte des manques"], ["reseaux", "Réseaux"], ["tous", `Tous les contacts${etat.compteurs ? ` (${(etat.compteurs.total || 0).toLocaleString("fr-FR")})` : ""}`], ["reglages", "E-mails et Sheet"]];
  vue.innerHTML = `${titre}<div class="pr">${STYLE}
    ${!etat.v2 ? `<p class="af-alerte">La base de la prospection automatique n'est pas encore installée : contacts du jour, e-mails automatiques et synchronisation du Sheet attendent son installation.</p>` : ""}
    <nav class="pr-familles" aria-label="Qui prospecter">${FAMILLES.map(([k, l]) => `<button type="button" data-famille="${k}" class="${etat.famille === k ? "choisi" : ""}">${esc(l)}${etat.compteurs?.familles ? ` <span>${(etat.compteurs.familles[k] || 0).toLocaleString("fr-FR")}</span>` : ""}</button>`).join("")}</nav>
    <section class="pr-bloc"><div class="pr-filtres" style="justify-content:space-between">
      <div class="pr-onglets">${onglets.map(([k, l]) => `<button type="button" data-pr-onglet="${k}" class="${etat.onglet === k ? "choisi" : ""}">${esc(l)}</button>`).join("")}</div>
      <label>Département<select data-zone><option value="">${etat.reglages?.zones?.length ? "Zones de départ" : "Tous"}</option>${zones.map(z => `<option value="${esc(z.zone)}"${z.zone === etat.zone ? " selected" : ""}>${esc(z.zone)} (${z.n})</option>`).join("")}${etat.zone && !zones.some(z => z.zone === etat.zone) ? `<option value="${esc(etat.zone)}" selected>${esc(etat.zone)} (0)</option>` : ""}</select></label></div>
      ${etat.depuisZone ? `<p class="pr-note" style="margin:8px 0 0">Filtré sur ${esc(etat.depuisZone)}, depuis Zones et partenaires.${!etat.total ? " Aucun professionnel enregistré dans ce département pour l'instant : ajoutez-en avec « Ajouter des contacts »." : ""}</p>` : ""}
      <div class="pr-entonnoir" style="margin-top:10px">${["a_contacter", "contacte", "repondu", "inscrit", "verifie"].map(e => `<button type="button" data-filtre-etape="${e}" class="${etat.etape === e && etat.onglet === "tous" ? "choisi" : ""}"><b>${(c[e] || 0).toLocaleString("fr-FR")}</b><span>${ETAPES[e][0]}</span></button>`).join("")}</div></section>
    ${etat.onglet === "jour" ? ongletJour() : etat.onglet === "relances" ? `<section class="pr-bloc" data-relances><p>Chargement des dossiers…</p></section>` : etat.onglet === "carte" ? `<section class="pr-bloc" data-carte><p>Chargement de la carte…</p></section>` : etat.onglet === "reseaux" ? `<section class="pr-bloc" data-reseaux><p>Chargement des réseaux…</p></section>` : etat.onglet === "tous" ? ongletTous() : ongletReglages()}</div>`;
  brancher(vue, titre);
}

function ongletJour() {
  if (!etat.jour.length) return `<section class="pr-bloc"><h2>Contacts du jour</h2><p style="opacity:.8">${etat.v2 ? "Personne à contacter aujourd'hui pour ce département : choisissez-en un autre, ou ajoutez des contacts." : "Disponible dès l'installation de la base."}</p></section>`;
  const p = etat.jour[0], dem = etat.demandes[codeDepartement(p.departement)] || 0, wa = lienWhatsapp(p, { demande: dem, motif: p.motif });
  const MOTIF = { premier: ["Premier message", ""], relance: ["Relance (3 jours)", "orange"], derniere: ["Dernière relance (10 jours)", "orange"] };
  return `<section class="pr-bloc pr-rafale"><h2>Contacts du jour <span style="font-size:13px;opacity:.7;font-weight:400">· ${etat.jour.length} à faire, les zones de départ et les relances d'abord</span></h2>
    <div class="pr-carte"><span class="pr-etiq ${MOTIF[p.motif]?.[1] || ""}" style="margin:0">${MOTIF[p.motif]?.[0] || ""}</span>
      <h3 style="margin-top:8px">${esc(p.nom)}</h3><p style="margin:0;opacity:.8">${esc([p.ville, p.departement, p.telephone].filter(Boolean).join(" · "))}${p.note ? `<br><small>${esc(p.note)}</small>` : ""}</p>
      <div class="pr-message">${esc(messagePour(p, { demande: dem, motif: p.motif }))}</div>
      <div class="pr-actions"><a class="pr-btn plein" href="${esc(wa)}" target="_blank" rel="noopener" data-envoi="${p.id}">Ouvrir WhatsApp et envoyer</a>
        <button type="button" class="pr-btn gris" data-passer="${p.id}">Passer (demain)</button>
        <button type="button" class="pr-btn gris" data-stop="${p.id}">Ne plus contacter</button></div>
      <p class="pr-note">Envoyez le message dans WhatsApp puis revenez ici : le contact est noté « Contacté » et le suivant s'affiche. Une réponse « STOP » : bouton « Ne plus contacter ».</p></div>
    <ul class="pr-liste">${etat.jour.slice(1, 8).map(x => `<li><div><b>${esc(x.nom)}</b> <small>${esc([x.ville, x.departement].filter(Boolean).join(" · "))}</small></div><span class="pr-etiq ${MOTIF[x.motif]?.[1] || ""}">${MOTIF[x.motif]?.[0] || ""}</span></li>`).join("")}</ul></section>`;
}

const typesFamille = () => (FAMILLES.find(f => f[0] === etat.famille) || FAMILLES[0])[2];
function ongletTous() {
  const pages = Math.ceil(etat.total / 100);
  return `<section class="pr-bloc"><h2>Tous les contacts (${Number(etat.total).toLocaleString("fr-FR")})</h2>
    <div class="pr-filtres"><label>Rechercher<input data-recherche value="${esc(etat.recherche)}" placeholder="Nom, ville ou numéro"></label>
      ${typesFamille().length > 1 ? `<label>Type<select data-type><option value="">Tous</option>${typesFamille().map(k => `<option value="${k}"${k === etat.type ? " selected" : ""}>${esc(TYPES[k])}</option>`).join("")}</select></label>` : ""}
      ${etat.etape ? `<button type="button" class="pr-btn gris" data-filtre-etape="">Toutes les étapes</button>` : ""}</div>
    <ul class="pr-liste" style="margin-top:10px">${etat.liste.map(p => { const e = etape(p), wa = lienWhatsapp(p), bloque = ["stop", "refus"].includes(p.statut);
      return `<li><div><b>${esc(p.nom)}</b><span class="pr-etiq ${ETAPES[e]?.[1] || ""}">${ETAPES[e]?.[0] || e}</span><br>
        <small>${esc(TYPES[p.type] || p.type)}${p.taille ? ` · ${p.taille} ${p.type === "hotel" ? "chambres" : p.type === "conciergerie" ? "logements" : "salariés"}` : ""} · ${esc([p.ville, p.departement].filter(Boolean).join(" · "))}${p.telephone ? ` · ${esc(p.telephone)}` : ""}${p.telephone2 ? ` / ${esc(p.telephone2)}` : ""}${p.email ? ` · ${esc(p.email)}` : ""}${p.contacte_le ? ` · contacté le ${new Date(p.contacte_le).toLocaleDateString("fr-FR")}` : ""}</small></div>
        <div class="pr-actions">${!bloque && wa ? `<a class="pr-btn" href="${esc(wa)}" target="_blank" rel="noopener" data-envoi="${p.id}">WhatsApp</a>` : ""}${!bloque && !wa && p.telephone ? `<a class="pr-btn gris" href="tel:${esc(p.telephone)}">Appeler</a>` : ""}
          <select data-statut="${p.id}" aria-label="Statut">${Object.entries(STATUTS).map(([k, v]) => `<option value="${k}"${p.statut === k ? " selected" : ""}>${v}</option>`).join("")}</select></div></li>`; }).join("")
      || `<li><div style="opacity:.8">Aucun contact avec ces filtres.</div></li>`}</ul>
    ${pages > 1 ? `<div class="pr-actions" style="margin-top:10px">${etat.page > 0 ? `<button type="button" class="pr-btn gris" data-page="-1">‹ Précédents</button>` : ""}<span style="opacity:.7">Page ${etat.page + 1} / ${pages}</span>${etat.page + 1 < pages ? `<button type="button" class="pr-btn gris" data-page="1">Suivants ›</button>` : ""}</div>` : ""}
    <details style="margin-top:14px"><summary><b>Ajouter des contacts</b></summary>
      <form class="pr-form" data-ajout style="margin-top:8px">
        <label>Type<select name="type">${typesFamille().map(k => `<option value="${k}">${esc(TYPES[k])}</option>`).join("")}</select></label>
        ${etat.famille !== "cleaners" ? `<label>${etat.famille === "hotel" ? "Chambres ou emplacements" : etat.famille === "conciergerie" ? "Logements gérés" : "Salariés ou sites"}<input name="taille" type="number" min="0" max="100000" style="width:90px"></label>` : ""}
        <label>Département<input name="zone" maxlength="60" placeholder="Ex. : 83 Var" value="${esc(etat.zone)}"></label>
        <label>Nom<input name="nom" maxlength="120"></label><label>Téléphone<input name="telephone" inputmode="tel" maxlength="14"></label>
        <label>E-mail<input name="email" type="email" maxlength="200"></label><label>Ville<input name="ville" maxlength="100"></label>
        <button class="pr-btn" type="submit">Ajouter</button></form>
      <textarea data-collage rows="4" style="width:100%;margin-top:8px" placeholder="Une ligne par contact : nom ; téléphone ou e-mail ; ville"></textarea>
      <button type="button" class="pr-btn" data-importer style="margin-top:6px">Ajouter la liste collée</button>
      <p class="pr-note">Coordonnées publiques ou professionnelles uniquement. Les contacts non inscrits sont effacés 12 mois après le dernier contact ; « Ne plus contacter » est définitif.</p></details></section>`;
}

function ongletReglages() {
  const r = etat.reglages || {}, s = etat.synchro;
  return `<section class="pr-bloc"><h2>E-mails automatiques</h2>
      <p style="margin-top:0;opacity:.85">Chaque matin en semaine, si l'envoi est activé, Cleaneroo écrit tout seul aux Cleaners et entreprises de nettoyage qui ont une adresse e-mail, dans les zones de départ seulement (partout si aucune zone n'est choisie). Les conciergeries, hôtels et clients pro attendent l'ouverture. Chacun reçoit un premier message avec son accès personnel, puis une seule relance 7 jours après s'il n'a pas cliqué. Lien « Ne plus recevoir » dans chaque e-mail, respecté tout de suite. Offre gratuite d'e-mails : une centaine par jour en tout, inscriptions et paiements compris.</p>
      <form class="pr-form" data-reglages><label><span><input type="checkbox" name="actifs"${r.emails_actifs !== false ? " checked" : ""}> Envoi automatique activé</span></label>
        <label>E-mails de prospection par jour (au plus 60)<input name="parjour" type="number" min="0" max="60" value="${r.emails_par_jour ?? 25}" style="width:90px"></label>
        <label>Zones de départ (départements, séparés par des virgules)<input name="zones" value="${esc((r.zones || []).join(", "))}" placeholder="Ex. : 83 Var, 05 Hautes-Alpes, 974 La Réunion" size="34"></label>
        <button class="pr-btn" type="submit">Enregistrer</button></form></section>
    <section class="pr-bloc"><h2>Google Sheet de Vincent</h2>
      <p style="margin-top:0;opacity:.85">Le Sheet « Cleaneroo - Prospection Cleaners France 2 » envoie ses lignes ici toutes les heures ; la colonne « Cleaneroo » du Sheet reçoit en retour Inscrit ou Vérifié. Un statut ne recule jamais, « Ne plus contacter » l'emporte toujours.</p>
      <p>${s ? `Dernière synchronisation : <b>${new Date(s.le).toLocaleString("fr-FR")}</b> · ${s.lues} lignes lues, ${s.creees} ajoutées, ${s.mises_a_jour} mises à jour${s.erreurs ? `, ${s.erreurs} erreurs` : ""}` : "Pas encore de synchronisation : le script du Sheet n'a pas encore tourné."}</p>
      <a class="pr-btn gris" href="${SHEET}" target="_blank" rel="noopener">Ouvrir le Sheet</a></section>`;
}

let contours = null;
/** Nom de zone tel qu'il est écrit dans les contacts (« 83 Var ») ; Saint-Barthélemy et Saint-Martin sont rangés dans la Guadeloupe. */
export function zoneDuSecteur(code, nom, zones = []) {
  const c = code === "977" || code === "978" ? "971" : code;
  return zones.map(z => z.zone).find(z => codeDepartement(z) === c) || (c === code ? `${code} ${nom}` : "971 Guadeloupe");
}
async function ouvrirCarte(vue, titre, recharger) {
  const boite = vue.querySelector("[data-carte]");
  try {
    const [geo, r] = await Promise.all([contours || fetch("/assets/geo/departements.json").then(x => { if (!x.ok) throw new Error("contours"); return x.json(); }), supabase.rpc("prospection_carte")]);
    contours = geo;
    if (r.error || !r.data) throw new Error("chiffres");
    if (!boite.isConnected) return;
    dessinerCarteManques(boite, geo, r.data, {
      zones: (etat.reglages?.zones || []).map(codeDepartement),
      prospecter: (code, nom) => {
        if (r.data.origine !== "direct") return annoncer("Les contacts arriveront ici dès la première synchronisation du Sheet de Vincent.");
        Object.assign(etat, { famille: "cleaners", onglet: "tous", zone: zoneDuSecteur(code, nom, etat.compteurs?.zones), type: "", etape: "", page: 0, recherche: code === "977" ? "Barth" : code === "978" ? "Martin" : "" });
        recharger(); },
      ajouterZone: async (code, nom) => {
        const zones = etat.reglages?.zones || [], z = zoneDuSecteur(code, nom, etat.compteurs?.zones);
        if (zones.includes(z)) return annoncer(`${z} est déjà dans les zones de départ.`);
        if (zones.length >= 10) return annoncer("Dix zones de départ au plus : retirez-en une dans « E-mails et Sheet ».");
        const { error } = await supabase.from("prospection_reglages").update({ zones: [...zones, z], maj_le: new Date().toISOString() }).eq("id", 1);
        annoncer(error ? "Pas enregistré. Réessayez dans un instant." : `${z} ajouté aux zones de départ.`); if (!error) recharger(); } });
  } catch { if (boite.isConnected) boite.innerHTML = `<h2>Carte des manques</h2><p style="opacity:.8">La carte ne peut pas s'afficher pour le moment. Réessayez dans un instant.</p>`; }
}

function brancher(vue, titre) {
  const recharger = async () => { await charger(); dessiner(vue, titre); };
  if (etat.onglet === "carte") ouvrirCarte(vue, titre, recharger);
  if (etat.onglet === "reseaux") ouvrirReseaux(vue.querySelector("[data-reseaux]"));
  if (etat.onglet === "relances") ouvrirRelances(vue.querySelector("[data-relances]"), { ouvertes: etat.reglages?.relances_ouvertes === true, indicatif, basculer: async v => {
    const { error } = await supabase.from("prospection_reglages").update({ relances_ouvertes: v, maj_le: new Date().toISOString() }).eq("id", 1);
    if (error) { annoncer("Pas enregistré. Réessayez dans un instant."); return false; }
    etat.reglages = { ...etat.reglages, relances_ouvertes: v }; return true; } });
  const maj = (id, champs) => supabase.from("prospects").update({ ...champs, maj_le: new Date().toISOString() }).eq("id", id);
  vue.querySelectorAll("[data-famille]").forEach(b => b.onclick = () => { etat.famille = b.dataset.famille; etat.type = ""; etat.etape = ""; etat.page = 0; recharger(); });
  vue.querySelectorAll("[data-pr-onglet]").forEach(b => b.onclick = () => { etat.onglet = b.dataset.prOnglet; dessiner(vue, titre); });
  vue.querySelector("[data-zone]").onchange = e => { etat.zone = e.target.value; etat.page = 0; recharger(); };
  vue.querySelectorAll("[data-filtre-etape]").forEach(b => b.onclick = () => { etat.etape = etat.etape === b.dataset.filtreEtape ? "" : b.dataset.filtreEtape; etat.onglet = "tous"; etat.page = 0; recharger(); });
  vue.querySelector("[data-type]")?.addEventListener("change", e => { etat.type = e.target.value; etat.page = 0; recharger(); });
  const rech = vue.querySelector("[data-recherche]");
  if (rech) { let t; rech.oninput = () => { clearTimeout(t); t = setTimeout(() => { etat.recherche = rech.value.trim(); etat.page = 0; recharger().then(() => vue.querySelector("[data-recherche]")?.focus()); }, 500); }; }
  vue.querySelectorAll("[data-page]").forEach(b => b.onclick = () => { etat.page = Math.max(0, etat.page + Number(b.dataset.page)); recharger(); });
  // Envoi WhatsApp : le lien s'ouvre, on note l'envoi ; au retour sur l'onglet, le suivant est prêt.
  vue.querySelectorAll("[data-envoi]").forEach(a => a.addEventListener("click", async () => {
    const id = a.dataset.envoi;
    const r = await supabase.rpc("prospect_whatsapp_envoye", { p_id: id }).then(x => x, () => ({ error: true }));
    if (r.error) await maj(id, { statut: "contacte", contacte_le: new Date().toISOString() });
    etat.jour = etat.jour.filter(x => x.id !== id);
    setTimeout(() => dessiner(vue, titre), 400);
  }));
  vue.querySelectorAll("[data-passer]").forEach(b => b.onclick = async () => {
    await maj(b.dataset.passer, { ignore_jusqu: new Date(Date.now() + 864e5).toISOString().slice(0, 10) });
    etat.jour = etat.jour.filter(x => x.id !== b.dataset.passer); dessiner(vue, titre); });
  vue.querySelectorAll("[data-stop]").forEach(b => b.onclick = async () => { if (!confirm("Ne plus jamais contacter ce contact ?")) return;
    await maj(b.dataset.stop, { statut: "stop" }); etat.jour = etat.jour.filter(x => x.id !== b.dataset.stop); dessiner(vue, titre); });
  vue.querySelectorAll("[data-statut]").forEach(s => s.onchange = async () => {
    if (s.value === "stop" && !confirm("Ne plus jamais contacter ce contact ?")) { s.value = etat.liste.find(x => x.id === s.dataset.statut)?.statut || "a_contacter"; return; }
    await maj(s.dataset.statut, { statut: s.value }); recharger(); });
  const f = vue.querySelector("[data-ajout]");
  const ajouter = async lignes => {
    const { error } = await supabase.from("prospects").insert(lignes);
    if (error) return annoncer(/duplicate|unique/i.test(error.message) ? "Ce contact est déjà dans la liste." : "Indiquez un numéro à 10 chiffres ou un e-mail valable.");
    annoncer(`${lignes.length} contact${lignes.length > 1 ? "s ajoutés" : " ajouté"}.`); recharger();
  };
  if (f) f.onsubmit = async e => { e.preventDefault();
    const tel = f.telephone.value.replace(/[\s.\-]/g, "").replace(/^\+33/, "0");
    if (!f.nom.value.trim()) return annoncer("Indiquez le nom.");
    if (tel && !/^0[1-9]\d{8}$/.test(tel)) return annoncer("Numéro à 10 chiffres.");
    if (!tel && !f.email.value.trim()) return annoncer("Indiquez un téléphone ou un e-mail.");
    await ajouter([{ type: f.type.value, zone: f.zone.value.trim(), departement: f.zone.value.trim() || null, nom: f.nom.value.trim(), telephone: tel || null,
      email: f.email.value.trim().toLowerCase() || null, ville: f.ville.value.trim() || null, source: "Ajout manuel", taille: f.taille?.value ? Number(f.taille.value) : null }]); };
  vue.querySelector("[data-importer]")?.addEventListener("click", async () => {
    const lignes = lireCollage(vue.querySelector("[data-collage]").value, { type: f.type.value, zone: f.zone.value.trim() });
    if (!lignes.length) return annoncer("Aucune ligne lisible : nom ; téléphone ou e-mail ; ville.");
    await ajouter(lignes.map(l => ({ ...l, source: "Liste collée" })));
  });
  const fr = vue.querySelector("[data-reglages]");
  if (fr) fr.onsubmit = async e => { e.preventDefault();
    const zones = fr.zones.value.split(",").map(z => z.trim()).filter(Boolean).slice(0, 10);
    const { error } = await supabase.from("prospection_reglages").update({ emails_actifs: fr.actifs.checked, emails_par_jour: Math.max(0, Math.min(60, Number(fr.parjour.value) || 0)), zones, maj_le: new Date().toISOString() }).eq("id", 1);
    annoncer(error ? "Pas enregistré. Réessayez dans un instant." : "Réglages enregistrés."); if (!error) recharger(); };
}
