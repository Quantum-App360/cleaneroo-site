// Back-office « Recrutement » (26/12/2026, validé par Michael) : recruter des Cleaners, territoire par territoire.
// - Quoi faire maintenant : priorités calculées sur les vrais chiffres (règles écrites ici, gratuites, vérifiées par tests.html).
// - Un tableau par territoire : visites de la page, inscriptions commencées, inscrits, dossiers complets, validés.
// - L'atelier : visuel dessiné sur l'appareil (publication, story, carré), 3 accroches, texte prêt et lien suivi par réseau. Rien n'est publié tout seul.
// - Ambassadeurs fondateurs : 3 places par territoire. Données : tableau_recrutement() (outils/base-recrutement.sql).
import { supabase } from "./donnees.js";
import { annoncer, confirmer } from "./gestion-dialogue.js";
import { ILES, REGIONS, TERRITOIRES, PLACES, nomTerritoire, estIle, lienPub } from "./territoires-recrutement.js";
import { INFOS, BESOINS } from "./outre-mer.js";
import { departementDuCp, territoireDu } from "./departements.js";
import { manqueZone } from "./gestion-zones.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const RESEAUX = [["facebook", "Facebook"], ["instagram", "Instagram"], ["tiktok", "TikTok"], ["whatsapp", "WhatsApp"], ["groupe", "Groupe Facebook local"]];
export const ACCROCHES = [["devenir", "Devenez Cleaner"], ["missions", "Vos missions de ménage"], ["premiers", "Soyez parmi les premiers"]];
const OU = { guadeloupe: "en Guadeloupe", martinique: "en Martinique", guyane: "en Guyane", reunion: "à La Réunion", mayotte: "à Mayotte", "saint-martin": "à Saint-Martin", "saint-barthelemy": "à Saint-Barthélemy",
  corse: "en Corse", "ile-de-france": "en Île-de-France", "pays-de-la-loire": "dans les Pays de la Loire", "hauts-de-france": "dans les Hauts-de-France", "grand-est": "dans le Grand Est", "centre-val-de-loire": "en Centre-Val de Loire" };
export const ou = id => OU[id] || `en ${nomTerritoire(id)}`;
const motCle = s => "#" + String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/['’]/g, " ").split(/[\s-]+/).map(x => x.charAt(0).toUpperCase() + x.slice(1)).join("");

/** Texte de la publicité : vrai, sans promesse de revenu ni date d'ouverture ; statut et assurance toujours annoncés. */
export function textePub(id, accroche = "devenir", reseau = "facebook") {
  const o = ou(id), info = INFOS[id], villes = info?.villes || [], O = o.charAt(0).toUpperCase() + o.slice(1);
  const quoi = info ? info.besoins.map(k => BESOINS[k][0].toLowerCase()).join(", ") : "maisons, locations de vacances, bureaux, véhicules";
  const zone = villes.length > 3 ? `${villes[0]}, ${villes[1]}, ${villes[2]}, ${villes[3]} et partout ${o}` : `Partout ${o}`;
  const lien = lienPub(id, reseau);
  if (reseau === "whatsapp") return `Bonjour ! Cleaneroo arrive ${o} et recherche ses premiers Cleaners indépendants. L'inscription est gratuite et sans engagement, et vous acceptez ou refusez chaque mission. Les réservations ouvriront bientôt : inscrivez-vous dès maintenant ici ${lien}\n\nL'équipe Cleaneroo`;
  const debut = id === "saint-barthelemy" ? { devenir: "Saint-Barthélemy. L'exigence de l'île, votre savoir-faire.\n\nVillas, conciergeries, yachts : Cleaneroo recherche des Cleaners indépendants attentifs au détail, discrets et ponctuels.",
      missions: "Villas et yachts : chaque détail compte à Saint-Barth.\n\nCleaneroo recherche des Cleaners indépendants pour des interventions haut de gamme.", premiers: "Saint-Barth : rejoignez les premiers Cleaners de l'île.\n\nVillas, conciergeries, bateaux : présentez votre profil dès maintenant." }[accroche]
    : { devenir: `${O} : devenez Cleaner avec Cleaneroo !\n\n${zone} : nous recherchons nos premiers Cleaners indépendants (${quoi}).`,
      missions: `Professionnel(le) du ménage ${o} ?\n\nCleaneroo vous mettra en relation avec des clients près de chez vous : ${quoi}. ${zone}.`,
      premiers: `Cleaneroo arrive ${o}. Soyez parmi les premiers Cleaners !\n\n${zone} : inscrivez-vous maintenant pour être prêt(e) à l'ouverture (${quoi}).` }[accroche];
  const groupe = reseau === "groupe" ? "\n\nMerci à l'administrateur du groupe d'accepter cette annonce. Questions en commentaire ou en message privé." : "";
  return `${debut}\n\n✅ Inscription gratuite et sans engagement\n✅ Vous acceptez ou refusez chaque mission\n✅ Le client paie dès la réservation\n\nStatut d'indépendant et assurance RC Pro nécessaires. Pas encore micro-entrepreneur ? Notre guide est gratuit.\nLes réservations ouvriront bientôt.\n\n${reseau === "instagram" || reseau === "tiktok" ? `➡ Lien : ${lien.replace("https://", "")}` : `➡ ${lien}`}\n@cleaneroo${groupe}${reseau === "groupe" ? "" : `\n\n${[motCle(nomTerritoire(id)), ...villes.slice(0, 2).map(motCle), "#Menage", "#Cleaneroo"].join(" ")}`}`;
}

/** Priorités : ce qui rapporte le plus de Cleaners validés d'abord. Règles simples, sans IA payante. t = tableau_recrutement().territoires */
export function priorites(t = {}, maintenant = Date.now()) {
  const r = [], jours = d => d ? Math.floor((maintenant - new Date(d).getTime()) / 864e5) : null;
  for (const { id, nom } of TERRITOIRES) {
    const x = { visites: 0, commences: 0, inscrits: 0, complets: 0, a_verifier: 0, valides: 0, ambassadeurs: 0, publications: 0, derniere: null, ...(t[id] || {}) }, ile = estIle(id), j = jours(x.derniere);
    if (x.a_verifier > 0) r.push([100 + x.a_verifier, id, `${nom} : ${x.a_verifier} dossier${x.a_verifier > 1 ? "s" : ""} complet${x.a_verifier > 1 ? "s" : ""} à vérifier`, "C'est l'étape la plus proche d'un Cleaner validé.", "dossiers"]);
    if (x.inscrits - x.complets >= 3) r.push([60 + Math.min(20, x.inscrits - x.complets), id, `${nom} : ${x.inscrits - x.complets} dossiers incomplets`, "Un message aide souvent à finir : Prospection, « Dossiers à relancer » (après votre feu vert).", "prospection"]);
    if (x.commences >= 10 && x.inscrits < x.commences * .2) r.push([55, id, `${nom} : beaucoup d'inscriptions abandonnées`, `${x.commences} commencées, ${x.inscrits} terminées sur 90 jours. À regarder ensemble avant de publier plus.`, "atelier"]);
    if (x.visites >= 30 && x.commences < x.visites * .1) r.push([50, id, `${nom} : la page est vue, peu s'inscrivent`, "Essayez une autre accroche ou un autre groupe.", "atelier"]);
    if (ile && !x.publications) r.push([45, id, `${nom} : première publication à faire`, "Le visuel et le texte sont prêts dans l'atelier.", "atelier"]);
    if (ile && x.publications && j >= 7) r.push([40, id, `${nom} : dernière publication il y a ${j} jours`, "Changez d'accroche pour ne pas répéter la même annonce.", "atelier"]);
    if (x.valides >= 1 && !x.ambassadeurs) r.push([35, id, `${nom} : proposer le programme Ambassadeur`, `${x.valides} Cleaner${x.valides > 1 ? "s" : ""} validé${x.valides > 1 ? "s" : ""} et aucun ambassadeur.`, "ambassadeurs"]);
  }
  return r.sort((a, b) => b[0] - a[0]).map(([, id, titre, raison, action]) => ({ id, titre, raison, action }));
}

const S = { vue: "suivi", id: "guadeloupe", reseau: "facebook", accroche: "devenir", format: "post", lieu: "", d: null, base: true };
const STYLE = `<style>.rec-visuels{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr));gap:14px}.rec-visuel{display:grid;gap:8px;align-content:start}.rec-visuel img{width:100%;border-radius:12px;display:block}.rec{display:grid;gap:14px;min-width:0}.rec>*{min-width:0}.rec-bloc{padding:16px 18px;border-radius:16px;background:#031114;border:1px solid rgba(255,255,255,.08)}.rec-bloc h2{margin:0 0 10px;font-size:18px}
  .rec-puces{display:flex;gap:6px;flex-wrap:wrap}.rec-puces button,.rec-btn{all:unset;box-sizing:border-box;cursor:pointer;min-height:40px;display:inline-flex;align-items:center;padding:6px 14px;border-radius:999px;background:rgba(255,255,255,.07);font-weight:600;font-size:14px}
  .rec-puces button.choisi{background:#2ED3B7;color:#04202A}.rec-puces button:focus-visible,.rec-btn:focus-visible,.rec-ile:focus-visible{outline:2px solid #2ED3B7;outline-offset:2px}.rec-btn{border-radius:10px;background:rgba(46,211,183,.18)}.rec-btn.plein{background:#2ED3B7;color:#04202A}
  .rec-prio{list-style:none;margin:0;padding:0;display:grid;gap:8px}.rec-prio li{display:grid;grid-template-columns:1fr auto;gap:12px;align-items:center;padding:12px 14px;border-radius:12px;background:rgba(255,255,255,.04)}.rec-prio li:first-child{border:1px solid rgba(46,211,183,.55)}.rec small,.rec-note{opacity:.75;font-size:13px}
  .rec-iles{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}.rec-ile{all:unset;cursor:pointer;border-radius:16px;overflow:hidden;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);display:flex;flex-direction:column;justify-content:flex-start}
  .rec-ile .ph{display:flex;align-items:flex-end;height:96px;padding:10px 12px;background-size:cover;background-position:50% 22%;font-weight:800;font-size:18px;text-shadow:0 1px 8px #000}.rec-ile .co{padding:12px}
  .rec-ent{display:grid;gap:5px}.rec-ent div{display:grid;grid-template-columns:112px 1fr 34px;gap:8px;align-items:center;font-size:12.5px}.rec-ent i{display:block;height:9px;border-radius:0 4px 4px 0;background:#2ED3B7;min-width:2px}.rec-ent b{text-align:right;font-variant-numeric:tabular-nums}
  .rec-at{display:grid;grid-template-columns:minmax(0,320px) minmax(0,1fr);gap:20px}.rec-at canvas{width:100%;height:auto;border-radius:14px;display:block;background:#071A17}.rec textarea,.rec input,.rec select{width:100%;box-sizing:border-box;background:#06191c;color:inherit;border:1px solid rgba(255,255,255,.15);border-radius:10px;padding:10px;font:inherit;font-size:14px}
  .rec-champ{display:grid;gap:6px;margin-bottom:12px;font-size:13px}.rec-act{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}.rec table{width:100%;border-collapse:collapse;font-size:14px}.rec th,.rec td{text-align:left;padding:7px 8px;border-bottom:1px solid rgba(255,255,255,.08)}.rec .n{text-align:right;font-variant-numeric:tabular-nums}.rec-def{overflow-x:auto}
  @media (max-width:820px){.rec-at{grid-template-columns:1fr}.rec-at canvas{max-width:300px;margin:0 auto}.rec-prio li{grid-template-columns:1fr}}</style>`;

export async function ecranRecrutement(vue, titre = "", rebrancher = () => {}, ouvrirRubrique = null) {
  vue.innerHTML = `${titre}<p class="bo-pied">Chargement du recrutement…</p>`;
  // Arrivée depuis « Zones et partenaires » › Recruter (27/12/2026) : atelier du territoire de la zone.
  let t = null; try { t = sessionStorage.getItem("bo-recrutement-territoire"); sessionStorage.removeItem("bo-recrutement-territoire"); } catch { /* rien */ }
  if (t && TERRITOIRES.some(x => x.id === t)) { S.id = t; S.vue = "atelier"; }
  await charger(); dessiner(vue, titre, rebrancher, ouvrirRubrique);
}
async function charger() {
  const [r, e] = await Promise.all([supabase.rpc("tableau_recrutement").then(x => x, () => ({ error: true })), supabase.rpc("emails_ambassadeur").then(x => x.data, () => null)]);
  S.emails = e || null;
  S.zones = await supabase.rpc("etat_zones").then(x => x.data || [], () => []);
  S.base = !r.error && !!r.data; S.d = r.data || { territoires: {}, pubs: [], historique: [], ambassadeurs: [], manques: {} };
}
const val = (id, k) => S.d.territoires?.[id]?.[k] || 0;
const entonnoir = id => { const L = [["Visites", "visites"], ["Commencées", "commences"], ["Inscrits", "inscrits"], ["Dossiers complets", "complets"], ["Validés", "valides"]], max = Math.max(1, ...L.map(l => val(id, l[1])));
  return `<div class="rec-ent">${L.map(([l, k]) => `<div><span>${l}</span><i style="width:${val(id, k) / max * 100}%"></i><b>${val(id, k)}</b></div>`).join("")}</div>`; };

function dessiner(vue, titre, rebrancher, ouvrirRubrique) {
  const onglets = [["suivi", "Quoi faire et suivi"], ["atelier", "Atelier des pubs"], ["ambassadeurs", "Ambassadeurs"]];
  vue.innerHTML = `${titre}<div class="rec">${STYLE}
    ${S.base ? "" : `<p class="af-alerte">Les chiffres, l'historique et le programme Ambassadeur attendent l'installation de la base « Recrutement » (outils/base-recrutement.sql). L'atelier des pubs fonctionne déjà.</p>`}
    <nav class="rec-puces" aria-label="Recrutement">${onglets.map(([k, l]) => `<button type="button" data-vue="${k}" class="${S.vue === k ? "choisi" : ""}" ${S.vue === k ? 'aria-current="page"' : ""}>${l}</button>`).join("")}</nav>
    ${S.vue === "suivi" ? suivi() : S.vue === "atelier" ? atelier() : ambassadeurs()}</div>`;
  const redessiner = () => dessiner(vue, titre, rebrancher, ouvrirRubrique);
  vue.querySelectorAll("[data-vue]").forEach(b => b.onclick = () => { S.vue = b.dataset.vue; redessiner(); });
  vue.querySelectorAll("[data-ile]").forEach(b => b.onclick = () => { S.id = b.dataset.ile; S.vue = "atelier"; redessiner(); vue.scrollIntoView?.({ block: "start" }); });
  vue.querySelectorAll("[data-agir]").forEach(b => b.onclick = () => { const a = b.dataset.agir; S.id = b.dataset.terr;
    if (["dossiers", "prospection"].includes(a) && ouvrirRubrique) return ouvrirRubrique(a); S.vue = a === "ambassadeurs" ? a : "atelier"; redessiner(); });
  if (S.vue === "atelier") brancherAtelier(vue, redessiner);
  vue.querySelectorAll("[data-copier-visuel]").forEach(b => b.onclick = async () => { const v = VISUELS.find(x => x.id === b.dataset.copierVisuel), e = vue.querySelector(`[data-etat-visuel="${v.id}"]`);
    try { await navigator.clipboard.writeText(v.texte); e.textContent = "Texte copié."; } catch { e.textContent = "Copie impossible : ouvrez « Lire le texte » et sélectionnez-le."; } });
  if (S.vue === "ambassadeurs") brancherEmails(vue, redessiner);
  rebrancher();
}

function suivi() {
  const P = S.base ? priorites(S.d.territoires) : [], reg = REGIONS.filter(r => S.d.territoires?.[r.id]), man = Object.entries(S.d.manques || {}).sort((a, b) => b[1] - a[1]);
  const lib = c => { const [r, t] = String(c).split("."); return `${RESEAUX.find(x => x[0] === r)?.[1] || ({ direct: "Lien direct", ambassadeur: "Ambassadeur", ig: "Instagram", fb: "Facebook" })[r] || r}${t ? ` · ${nomTerritoire(t)}` : ""}`; };
  const manquent = (S.zones || []).filter(z => z.etat === "en_attente" || z.etat === "en_pause");
  const blocZones = manquent.length ? `<section class="rec-bloc"><h2>Zones qui attendent des Cleaners</h2><ul class="rec-prio">${manquent.map(z => { const terr = territoireDu(departementDuCp(z.code_postal));
    return `<li><div><b>${esc(z.ville)} : ${z.cleaneurs_actifs} Cleaner(s) actif(s) sur 5</b><br><small>${esc(manqueZone(z).join(", ") || "En pause")} · ${z.attentes} client(s) attendent sur « Être prévenu »</small></div>${terr ? `<button type="button" class="rec-btn" data-agir="atelier" data-terr="${terr}">Préparer la pub</button>` : ""}</li>`; }).join("")}</ul>
    <p class="rec-note">Venu de Back-office › Zones et partenaires. Une zone s'ouvre aux clients avec 5 Cleaners actifs (mission test réussie), dont au moins un pour le logement et un pour la location saisonnière.</p></section>` : "";
  return `${blocZones}${S.base ? `<section class="rec-bloc"><h2>Quoi faire maintenant</h2>${P.length ? `<ul class="rec-prio">${P.slice(0, 6).map(p => `<li><div><b>${esc(p.titre)}</b><br><small>${esc(p.raison)}</small></div><button type="button" class="rec-btn" data-agir="${p.action}" data-terr="${p.id}">${({ dossiers: "Voir les dossiers", prospection: "Ouvrir Prospection", atelier: "Préparer la pub", ambassadeurs: "Voir" })[p.action]}</button></li>`).join("")}</ul>` : `<p class="rec-note">Rien d'urgent.</p>`}</section>` : ""}
    <section class="rec-bloc"><h2>Outre-mer, territoire par territoire</h2><div class="rec-iles">${ILES.map(t => `<button type="button" class="rec-ile" data-ile="${t.id}"><span class="ph" style="background-image:linear-gradient(transparent,rgba(3,17,20,.85)),url(/assets/img/outre-mer/en-tete-${t.id}-480.webp)">${esc(t.nom)}</span><span class="co" style="display:block">${entonnoir(t.id)}<small style="display:block;margin-top:8px">${val(t.id, "publications") ? `${val(t.id, "publications")} publication${val(t.id, "publications") > 1 ? "s" : ""}, la dernière le ${new Date(S.d.territoires[t.id].derniere).toLocaleDateString("fr-FR")}` : "Aucune publication notée"}</small></span></button>`).join("")}</div>
      <p class="rec-note">Visites et inscriptions commencées : 90 derniers jours, comptées depuis le 26 décembre 2026, sans donnée personnelle. Une personne qui revient un autre jour est comptée de nouveau. Inscrits, complets et validés : depuis le début, hors comptes de test.</p></section>
    ${reg.length ? `<section class="rec-bloc"><h2>Régions de métropole</h2><div class="rec-def"><table><thead><tr><th>Région</th><th class="n">Inscrits</th><th class="n">Complets</th><th class="n">Validés</th></tr></thead><tbody>${reg.sort((a, b) => val(b.id, "inscrits") - val(a.id, "inscrits")).map(r => `<tr><td>${esc(r.nom)}</td><td class="n">${val(r.id, "inscrits")}</td><td class="n">${val(r.id, "complets")}</td><td class="n">${val(r.id, "valides")}</td></tr>`).join("")}</tbody></table></div></section>` : ""}
    ${man.length ? `<section class="rec-bloc"><h2>Ce qui manque dans les dossiers</h2><div class="rec-ent">${man.map(([m, n]) => `<div style="grid-template-columns:minmax(150px,1.2fr) 1fr 34px"><span>${esc(m)}</span><i style="width:${n / man[0][1] * 100}%"></i><b>${n}</b></div>`).join("")}</div></section>` : ""}
    ${S.d.pubs?.length ? `<section class="rec-bloc"><h2>D'où viennent les Cleaners</h2><div class="rec-def"><table><thead><tr><th>Origine</th><th class="n">Visites</th><th class="n">Inscrits</th><th class="n">Validés</th></tr></thead><tbody>${S.d.pubs.map(p => `<tr><td>${esc(lib(p.campagne))}</td><td class="n">${p.visites}</td><td class="n">${p.inscrits}</td><td class="n">${p.valides}</td></tr>`).join("")}</tbody></table></div></section>` : ""}`;
}

/* ------------------------------------------------------------------ Visuels prêts à publier (26/12/2026, Michael : « rajoute les visuels au back-office ») */
const OUVERTURE = "Les inscriptions des Cleaners sont ouvertes. Les réservations ouvriront secteur par secteur, quand il y aura assez de Cleaners vérifiés. Nous vous préviendrons.";
const LIENS = "Je travaille seul(e) : https://cleaneroo.fr/#/devenir-cleaneur/independant\nJ'ai une entreprise : https://cleaneroo.fr/#/devenir-cleaneur/societe";
export const VISUELS = [
  { id: "outre-mer", titre: "Outre-mer (Guadeloupe, Martinique, Saint-Martin, Saint-Barth, La Réunion)", image: "/assets/img/recrutement/visuels/outre-mer.jpg", mini: "/assets/img/recrutement/visuels/outre-mer-mini.jpg",
    texte: `Bonjour à tous,\n\nCleaneroo arrive en Guadeloupe, en Martinique, à Saint-Martin, à Saint-Barthélemy et à La Réunion, et recherche des professionnels du ménage : villas et locations saisonnières entre deux voyageurs, maisons, appartements, bureaux.\n\nCleaneroo met en relation les Cleaners avec des particuliers, des conciergeries, des hôtels et des entreprises. Ce n'est pas un emploi salarié : vous travaillez à votre compte.\n- Vous choisissez vos missions, vos horaires et votre secteur\n- Vous voyez le montant de chaque mission avant de l'accepter\n- Paiement sécurisé, inscription gratuite et sans engagement\n\n${OUVERTURE}\n\n${LIENS}\n\nUne question ? Écrivez-nous en message privé.\nL'équipe Cleaneroo` },
  { id: "saint-martin", titre: "Saint-Martin et Saint-Barth (français et anglais)", image: "/assets/img/recrutement/visuels/saint-martin-saint-barth.jpg", mini: "/assets/img/recrutement/visuels/saint-martin-saint-barth-mini.jpg",
    texte: `Vous faites du ménage à Saint-Martin ou à Saint-Barth ? Lisez ceci.\n\nVillas, locations saisonnières, appartements, bureaux : Cleaneroo arrive et recherche ses premiers Cleaners.\n- Vous choisissez vos missions, aucune obligation d'accepter\n- Vous voyez le montant de chaque mission avant de dire oui\n- Paiement sécurisé, inscription gratuite et sans engagement\n\n${OUVERTURE}\n\n${LIENS}\n\nUne question ? Commentez INFO ou écrivez-nous en message privé.\nCleaneroo met en relation les Cleaners indépendants et les clients. Ce n'est pas un emploi salarié.\n\n—\n\nDo you work in cleaning in Saint-Martin or St Barth? Cleaneroo is looking for its first Cleaners.\n- Choose your own jobs, hours and area\n- See the amount for each job before accepting\n- Secure payment, free sign-up, no commitment\n\nCleaner sign-ups are open. Bookings will open area by area once there are enough verified Cleaners.\nSelf-employed: https://cleaneroo.fr/#/devenir-cleaneur/independant\nCleaning company: https://cleaneroo.fr/#/devenir-cleaneur/societe\n(Choose English with the flag at the top of the page.)` },
  // Saint-Barth seul (27/12/2026, Michael : « court texte recrutement St Barth », « intégrer à l'espace pub »). Pas de CESU à Saint-Barth : SIRET seulement.
  { id: "saint-barth", titre: "Saint-Barth (texte court)", image: "/assets/img/recrutement/partage-saint-barthelemy.jpg", mini: "/assets/img/recrutement/visuels/saint-barth-mini.jpg",
    texte: `Saint-Barth : Cleaneroo recrute ses premiers Cleaners\n\nVous faites du ménage dans les villas, chez des particuliers ou pour des conciergeries ? Rejoignez Cleaneroo, la plateforme d'interventions de ménage 100 % digitalisées.\n\nVous restez indépendant, vous choisissez vos missions, vos horaires et votre zone. Inscription gratuite et sans engagement.\n\n${OUVERTURE}\n\nInscrivez-vous : https://cleaneroo.fr/recrutement-saint-barthelemy/` },
  // La Réunion seule (27/12/2026, Michael : « et pour La Réunion »). CESU ouvert à La Réunion : avec ou sans SIRET.
  { id: "reunion", titre: "La Réunion (texte court)", image: "/assets/img/recrutement/partage-reunion.jpg", mini: "/assets/img/recrutement/visuels/reunion-mini.jpg",
    texte: `La Réunion : Cleaneroo recrute ses premiers Cleaners\n\nVous faites du ménage dans les locations saisonnières, chez des particuliers ou pour des conciergeries ? Rejoignez Cleaneroo, la plateforme d'interventions de ménage 100 % digitalisées.\n\nVous choisissez vos missions, vos horaires et votre zone. Inscription gratuite et sans engagement.\n- Avec un SIRET : vous restez indépendant.\n- Sans SIRET : vous pouvez travailler en CESU, salarié(e) du particulier, sans entreprise à créer.\n\n${OUVERTURE}\n\nInscrivez-vous : https://cleaneroo.fr/recrutement-reunion/\nSans SIRET : https://cleaneroo.fr/sans-siret/` },
  { id: "sans-siret", titre: "Pas de SIRET ? (CESU, partout en France)", image: "/assets/img/partage-sans-siret.jpg", mini: "/assets/img/recrutement/visuels/pas-de-siret-mini.jpg",
    texte: `Vous faites du ménage mais vous n'avez pas de SIRET ? Vous pouvez quand même travailler avec Cleaneroo.\n\nAvec le CESU, vous êtes salarié(e) du particulier chez qui vous intervenez :\n- un vrai salaire déclaré, avec congés payés\n- un bulletin de salaire chaque mois\n- pas d'entreprise à créer\n- inscription gratuite, sans engagement\n\nCleaneroo vous met en relation avec des particuliers près de chez vous et vous guide pas à pas. Le particulier vous déclare et vous paie via le CESU.\n\n${OUVERTURE}\n\nTout est expliqué ici : https://cleaneroo.fr/sans-siret/\nVous avez un SIRET ? https://cleaneroo.fr/#/devenir-cleaneur/independant\n\nCleaneroo met en relation et n'est pas l'employeur.` }];
function visuelsPrets() {
  return `<section class="rec-bloc"><h2>Visuels prêts à publier</h2><p class="rec-note">Image et texte déjà prêts. Téléchargez l'image, copiez le texte, publiez. Dans un groupe, lisez d'abord ses règles ; s'il refuse les liens, mettez-les en premier commentaire.</p>
    <div class="rec-visuels">${VISUELS.map(v => `<div class="rec-visuel"><img src="${v.mini}" alt="${esc(v.titre)}" loading="lazy"><b>${esc(v.titre)}</b>
      <div class="rec-act"><a class="rec-btn plein" href="${v.image}" download>Télécharger l'image</a><button type="button" class="rec-btn" data-copier-visuel="${v.id}">Copier le texte</button></div>
      <details><summary>Lire le texte</summary><p style="white-space:pre-line;overflow-wrap:anywhere">${esc(v.texte)}</p></details><span class="rec-note" data-etat-visuel="${v.id}" role="status"></span></div>`).join("")}</div></section>`;
}

function atelier() {
  const h = (S.d.historique || []).filter(x => x.territoire === S.id);
  const choix = (attr, liste, actif) => `<div class="rec-puces">${liste.map(([k, l]) => `<button type="button" data-${attr}="${k}" class="${actif === k ? "choisi" : ""}" aria-pressed="${actif === k}">${esc(l)}</button>`).join("")}</div>`;
  return `${visuelsPrets()}<section class="rec-bloc"><h2>Atelier des pubs</h2><div class="rec-at"><div><canvas data-toile width="1080" height="1350" role="img" aria-label="Aperçu du visuel"></canvas>
      <div style="margin-top:10px">${choix("format", [["post", "Publication"], ["story", "Story"], ["carre", "Carré"]], S.format)}</div></div>
    <div><label class="rec-champ">Territoire<select data-territoire><optgroup label="Outre-mer">${ILES.map(t => `<option value="${t.id}" ${t.id === S.id ? "selected" : ""}>${esc(t.nom)}</option>`).join("")}</optgroup><optgroup label="Métropole">${REGIONS.map(t => `<option value="${t.id}" ${t.id === S.id ? "selected" : ""}>${esc(t.nom)}</option>`).join("")}</optgroup></select></label>
      <div class="rec-champ">Où publier ?${choix("reseau", RESEAUX, S.reseau)}</div><div class="rec-champ">Accroche${choix("accroche", ACCROCHES, S.accroche)}</div>
      <label class="rec-champ">Texte (modifiable avant de copier)<textarea data-texte rows="13">${esc(textePub(S.id, S.accroche, S.reseau))}</textarea></label>
      <div class="rec-act"><button type="button" class="rec-btn plein" data-partager>Partager image et texte</button><button type="button" class="rec-btn" data-copier>Copier le texte</button><button type="button" class="rec-btn" data-telecharger>Télécharger l'image</button><a class="rec-btn" href="${esc(lienPub(S.id, S.reseau))}" target="_blank" rel="noopener">Voir la page</a></div>
      ${S.base ? `<div style="display:grid;grid-template-columns:1fr auto;gap:8px;align-items:end"><label class="rec-champ" style="margin:0">Nom du groupe ou précision (facultatif)<input data-lieu maxlength="120" value="${esc(S.lieu)}" placeholder="Ex. : Emploi Guadeloupe"></label><button type="button" class="rec-btn plein" data-publie>Marquer comme publié</button></div>` : ""}
      <p class="rec-note">Rien ne part tout seul : vous publiez. Dans un groupe, lisez d'abord ses règles, une annonce suffit.</p></div></div></section>
    ${h.length ? `<section class="rec-bloc"><h2>Déjà publié · ${esc(nomTerritoire(S.id))}</h2><div class="rec-def"><table><tbody>${h.map(x => `<tr><td>${new Date(x.le).toLocaleDateString("fr-FR")}</td><td>${esc(RESEAUX.find(r => r[0] === x.reseau)?.[1] || x.reseau)}</td><td>${esc(x.lieu)}</td><td class="n"><button type="button" class="rec-btn" data-annuler="${x.id}">Retirer</button></td></tr>`).join("")}</tbody></table></div></section>` : ""}`;
}

async function brancherAtelier(vue, redessiner) {
  const q = s => vue.querySelector(s), regler = (attr, cle) => vue.querySelectorAll(`[data-${attr}]`).forEach(b => b.onclick = () => { S[cle] = b.dataset[attr]; redessiner(); });
  regler("format", "format"); regler("reseau", "reseau"); regler("accroche", "accroche");
  q("[data-territoire]").onchange = e => { S.id = e.target.value; redessiner(); };
  const texte = () => q("[data-texte]").value;
  q("[data-copier]").onclick = async () => { try { await navigator.clipboard.writeText(texte()); annoncer("Texte copié."); } catch { q("[data-texte]").select(); annoncer("Sélectionné : copiez-le avec votre clavier."); } };
  if (q("[data-lieu]")) q("[data-lieu]").oninput = e => { S.lieu = e.target.value; };
  q("[data-publie]")?.addEventListener("click", async e => { e.target.disabled = true;
    const { error } = await supabase.from("publications_recrutement").insert({ territoire: S.id, reseau: S.reseau, lieu: S.lieu.trim() });
    annoncer(error ? "Pas enregistré. Réessayez dans un instant." : "Publication notée."); if (error) { e.target.disabled = false; return; } S.lieu = ""; await charger(); redessiner(); });
  vue.querySelectorAll("[data-annuler]").forEach(b => b.onclick = async () => { b.disabled = true; const { error } = await supabase.from("publications_recrutement").delete().eq("id", b.dataset.annuler); if (error) { b.disabled = false; return annoncer("Pas retiré. Réessayez dans un instant."); } await charger(); redessiner(); });
  const A = await import("./affiche.js"), toile = q("[data-toile]"); if (!toile) return;
  const or = S.id === "saint-barthelemy";
  await A.dessinerAffiche(toile, { id: S.id, format: S.format, surtitre: or ? "Villas, conciergeries, yachts" : estIle(S.id) ? "Cleaneroo arrive chez vous" : "Cleaneroo recherche des Cleaners",
    titre: ACCROCHES.find(a => a[0] === S.accroche)[1], nom: ou(S.id), atouts: ["Inscription gratuite", "Sans engagement", "Vos missions, vos choix"], adresse: "www.cleaneroo.fr", compte: "@cleaneroo", mention: "Réservations bientôt ouvertes" })
    .catch(() => annoncer("Le visuel ne peut pas s'afficher pour le moment."));
  const fichier = () => A.enFichier(toile, `cleaneroo-${S.id}-${S.reseau}-${S.format}.jpg`);
  q("[data-telecharger]").onclick = async () => A.telecharger(await fichier());
  q("[data-partager]").onclick = async () => { const f = await fichier(), t = texte(); try { await navigator.clipboard.writeText(t); } catch { /* le texte reste à l'écran */ }
    if (await A.partager(f, t) === "indisponible") { A.telecharger(f); annoncer("Image téléchargée et texte copié : collez-les dans votre publication."); } };
}

/** E-mail « programme Ambassadeur » (outils/base-emails-ambassadeur.sql) : éteint par défaut, une seule fois par Cleaner. */
export const nbCleaners = n => `${n} Cleaner${n > 1 ? "s" : ""}`;
function blocEmails(e) {
  if (!e) return "";
  return `<section class="rec-bloc"><h2>E-mail automatique aux Cleaners</h2>
    <p style="margin-top:0"><b>${e.actif ? "Allumé" : "Éteint"}</b> · ${nbCleaners(e.envoyes)} déjà invité${e.envoyes > 1 ? "s" : ""} · ${nbCleaners(e.a_envoyer)} à inviter</p>
    <p class="rec-note">Un seul e-mail par Cleaner, 40 par jour au plus. Les nouveaux inscrits le reçoivent 2 jours après avoir confirmé leur adresse. Jamais aux Cleaners qui ont coupé les e-mails.</p>
    <div class="rec-act">${e.actif ? `<button type="button" class="rec-btn" data-mail="eteindre">Éteindre</button>` : `<button type="button" class="rec-btn" data-mail="allumer">Envoyer et allumer</button>`}<button type="button" class="rec-btn" data-mail="essai">M'envoyer un essai</button></div>
    ${e.texte ? `<details><summary>Lire l'e-mail (avec votre lien)</summary><p><b>${esc(e.titre)}</b></p><p style="white-space:pre-line;overflow-wrap:anywhere">${esc(e.texte.replace(/^## /gm, ""))}</p></details>` : ""}</section>`;
}
function brancherEmails(vue, redessiner) {
  vue.querySelectorAll("[data-mail]").forEach(b => b.onclick = async () => {
    const a = b.dataset.mail, n = S.emails.a_envoyer;
    if (a === "allumer" && !await confirmer({ titre: `Envoyer à ${nbCleaners(n)} ?`, texte: "L'e-mail part tout de suite (40 par jour au plus), puis automatiquement à chaque nouveau Cleaner. Un e-mail parti ne peut pas être repris.", bouton: "Envoyer et allumer" })) return;
    b.disabled = true;
    const { data, error } = await supabase.rpc("emails_ambassadeur", { p_action: a }).then(x => x, () => ({ error: true }));
    if (error || !data) { b.disabled = false; return annoncer("L'action n'a pas abouti. Réessayez dans un instant."); }
    S.emails = data; redessiner();
    annoncer(a === "essai" ? "Essai envoyé à votre adresse." : a === "allumer" ? `E-mail envoyé à ${nbCleaners(data.partis)}. L'envoi automatique est allumé.` : "L'envoi automatique est éteint.");
  });
}

function ambassadeurs() {
  const A = S.d.ambassadeurs || [];
  return `<section class="rec-bloc"><h2>Ambassadeurs fondateurs</h2>
    <p style="margin-top:0;opacity:.85">${PLACES} places par territoire, attribuées automatiquement au Cleaner validé qui a fait venir 3 Cleaners au dossier validé. Récompenses : missions sans commission et formule Pro offerte, jamais d'argent.</p>
    ${A.length ? `<div class="rec-def"><table><thead><tr><th>Ambassadeur</th><th>Territoire</th><th class="n">Filleuls validés</th><th>Depuis</th></tr></thead><tbody>${A.map(a => `<tr><td>${esc(a.prenom)} ${esc(a.initiale)}. · ${esc(a.ville || "")}</td><td>${esc(nomTerritoire(a.territoire))}</td><td class="n">${a.valides}</td><td>${new Date(a.le).toLocaleDateString("fr-FR")}</td></tr>`).join("")}</tbody></table></div>` : `<p class="rec-note">Pas encore d'ambassadeur.</p>`}</section>
    ${blocEmails(S.emails)}
    <section class="rec-bloc"><h2>Places par territoire</h2><div class="rec-def"><table><tbody>${TERRITOIRES.map(t => `<tr><td>${esc(t.nom)}</td><td class="n">${val(t.id, "ambassadeurs")} / ${PLACES}</td></tr>`).join("")}</tbody></table></div>
    <div class="rec-act"><a class="rec-btn" href="/#/ambassadeur" target="_blank" rel="noopener">Voir la page du programme</a></div></section>`;
}
