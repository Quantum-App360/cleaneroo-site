// Back-office, Pilote > Prospection (25/12/2026, Michael : « kit de prospection, messages prêts par zone, suivi des contacts »).
// Aucun envoi payant : le bouton WhatsApp ouvre WhatsApp sur l'appareil de l'administrateur avec le message déjà écrit,
// le bouton e-mail ouvre sa messagerie. On marque le contact, et l'inscription puis la vérification se voient toutes seules
// (même téléphone ou même e-mail qu'un compte). « Ne plus contacter » (STOP) est respecté. Base : outils/base-prospection.sql.
import { supabase } from "./donnees.js";
import { annoncer } from "./gestion-dialogue.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const TYPES = { cleaner: "Cleaner indépendant (SIRET)", sans_siret: "Salarié(e) sans SIRET", conciergerie: "Conciergerie", entreprise: "Entreprise de nettoyage" };
export const STATUTS = { a_contacter: "À contacter", contacte: "Contacté", repondu: "A répondu", refus: "Pas intéressé", stop: "Ne plus contacter" };

/** Messages prêts à envoyer, par type ; {prenom} et {ville} sont remplacés. Vrais et sans promesse : rien n'est garanti. */
export const MESSAGES = {
  cleaner: { sujet: "Des missions de ménage près de chez vous avec Cleaneroo",
    texte: "Bonjour {prenom},\n\nJe vous contacte de la part de Cleaneroo, une plateforme qui met en relation des Cleaners indépendants avec des particuliers, des conciergeries et des entreprises{ville}.\n\nL'inscription est 100 % gratuite et sans engagement : vous choisissez vos missions, vos horaires et votre zone, et le paiement est sécurisé.\n\nLes réservations ouvrent très bientôt dans votre secteur : vous inscrire maintenant vous permet d'être prêt(e) dès les premières demandes.\nInscription : https://cleaneroo.fr/#/devenir-cleaneur\n\nSi vous ne souhaitez plus être contacté(e), répondez simplement STOP.\n\nL'équipe Cleaneroo" },
  sans_siret: { sujet: "Des heures de ménage chez des particuliers, sans créer d'entreprise",
    texte: "Bonjour {prenom},\n\nJe vous contacte de la part de Cleaneroo. Vous faites du ménage et vous n'avez pas de SIRET ? Cleaneroo vous met en relation avec des particuliers qui vous emploient directement en CESU{ville} : contrat, salaire et déclarations simplifiés.\n\nL'inscription est gratuite et sans engagement, rien ne vous est jamais facturé.\nInscription : https://cleaneroo.fr/#/sans-siret\n\nSi vous ne souhaitez plus être contacté(e), répondez simplement STOP.\n\nL'équipe Cleaneroo" },
  conciergerie: { sujet: "Vos ménages entre deux voyageurs, programmés tout seuls",
    texte: "Bonjour {prenom},\n\nJe vous contacte de la part de Cleaneroo, une plateforme de mise en relation avec des Cleaners vérifiés, pensée pour les conciergeries{ville}.\n\nVos calendriers Airbnb ou Booking sont lus automatiquement, les ménages se programment à chaque départ, avec photos avant et après et factures en un seul endroit. L'offre « Conciergerie fondatrice » est en cours.\n\nSeriez-vous d'accord pour un appel de 10 minutes cette semaine ? Je peux aussi importer vos logements avec vous.\nDécouvrir : https://cleaneroo.fr/#/compte/pro\n\nSi vous ne souhaitez plus être contacté(e), dites-le simplement : nous ne vous écrirons plus.\n\nL'équipe Cleaneroo" },
  entreprise: { sujet: "Des missions pour votre équipe, sans démarchage",
    texte: "Bonjour {prenom},\n\nJe vous contacte de la part de Cleaneroo, une plateforme qui met en relation des entreprises de nettoyage avec des particuliers, des conciergeries et des entreprises{ville}.\n\nVotre entreprise reçoit des missions et les répartit entre vos intervenants depuis un espace dédié : planning, absences et remplacements, contrôle qualité, documents, sans montrer les prix à vos salariés. L'inscription est gratuite et sans engagement.\n\nLes réservations ouvrent très bientôt dans votre secteur.\nInscription : https://cleaneroo.fr/#/devenir-cleaneur/inscription/societe\n\nSi vous ne souhaitez plus être contacté(e), dites-le simplement : nous ne vous écrirons plus.\n\nL'équipe Cleaneroo" },
};
export function messagePour(p) {
  const m = MESSAGES[p.type] || MESSAGES.cleaner;
  // Prénom seulement pour une personne (Cleaner, salarié) ; « Bonjour, » pour une conciergerie ou une entreprise.
  const prenom = ["conciergerie", "entreprise"].includes(p.type) ? "" : String(p.nom || "").trim().split(/\s+/)[0] || "";
  const texte = prenom ? m.texte.replace("{prenom}", prenom) : m.texte.replace(" {prenom},", ",");
  return { sujet: m.sujet, texte: texte.replace("{ville}", p.ville ? ` à ${p.ville} et alentour` : "") };
}
/** Lien WhatsApp (numéro français 06/07 → +33) avec le message déjà écrit ; null sans téléphone. */
export function lienWhatsapp(p) {
  if (!/^0[67]\d{8}$/.test(p.telephone || "")) return null;
  return `https://wa.me/33${p.telephone.slice(1)}?text=${encodeURIComponent(messagePour(p).texte)}`;
}
export const lienEmail = p => p.email ? `mailto:${encodeURIComponent(p.email)}?subject=${encodeURIComponent(messagePour(p).sujet)}&body=${encodeURIComponent(messagePour(p).texte)}` : null;
/** Étape de suivi affichée : vérifié > inscrit > statut saisi. */
export const etape = p => p.statut === "stop" ? "stop" : p.verifie ? "verifie" : p.inscrit ? "inscrit" : p.statut;
const ETAPES = { a_contacter: ["À contacter", ""], contacte: ["Contacté", "bleu"], repondu: ["A répondu", "bleu"], inscrit: ["Inscrit", "vert"], verifie: ["Vérifié", "vert"], refus: ["Pas intéressé", "gris"], stop: ["Ne plus contacter", "rouge"] };

/** Lignes collées « nom ; téléphone ou e-mail ; ville » (séparateur ; , ou tabulation). */
export function lireCollage(texte, { type, zone }) {
  return String(texte || "").split(/\r?\n/).map(l => l.split(/[;\t]|,(?=\s*\S)/).map(x => x.trim())).filter(c => c[0]).map(c => {
    const estContact = x => /@/.test(x) || /\d{6,}/.test(x.replace(/[\s.\-]/g, ""));
    const contact = c.slice(1).find(estContact) || "", tel = contact.replace(/[\s.\-]/g, "").replace(/^\+33/, "0");
    return { type, zone, nom: c[0], telephone: /^0[67]\d{8}$/.test(tel) ? tel : null, email: /@/.test(contact) ? contact.toLowerCase() : null,
      ville: c.slice(1).find(x => x && x !== contact && !estContact(x)) || null };
  }).filter(p => p.telephone || p.email);
}

const etat = { liste: [], zone: "", type: "", statut: "" };

export async function ecranProspection(vue, titre = "", rebrancher = () => {}) {
  vue.innerHTML = `${titre}<p class="bo-pied">Chargement de la prospection…</p>`;
  const { data, error } = await supabase.rpc("prospects_suivi").then(r => r, () => ({ error: true }));
  etat.liste = data || [];
  dessiner(vue, titre, !!error);
  rebrancher();
}

function dessiner(vue, titre, erreur) {
  const zones = [...new Set(etat.liste.map(p => p.zone).filter(Boolean))].sort();
  const vus = etat.liste.filter(p => (!etat.zone || p.zone === etat.zone) && (!etat.type || p.type === etat.type) && (!etat.statut || etape(p) === etat.statut));
  const compte = e => etat.liste.filter(p => (!etat.zone || p.zone === etat.zone) && etape(p) === e).length;
  vue.innerHTML = `${titre}<div class="pr">
    <style>.pr{display:grid;gap:14px}.pr-bloc{padding:16px 18px;border-radius:16px;background:#031114;border:1px solid rgba(255,255,255,.08)}.pr-bloc h2{margin:0 0 10px;font-size:18px}
      .pr-entonnoir{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px}.pr-entonnoir button{all:unset;cursor:pointer;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.05);display:grid;gap:2px}
      .pr-entonnoir button.choisi{outline:2px solid #2ED3B7}.pr-entonnoir b{font-size:22px}.pr-entonnoir span{font-size:12px;opacity:.75}
      .pr-filtres,.pr-form{display:flex;flex-wrap:wrap;gap:8px;align-items:end}.pr select,.pr input,.pr textarea{background:#06191c;color:inherit;border:1px solid rgba(255,255,255,.15);border-radius:8px;padding:6px 8px;font:inherit}
      .pr label{display:grid;gap:4px;font-size:12px;opacity:.9}.pr-liste{list-style:none;margin:0;padding:0;display:grid;gap:6px}
      .pr-liste li{display:grid;grid-template-columns:1fr auto;gap:10px;align-items:center;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.04)}
      .pr-liste small{opacity:.75}.pr-actions{display:flex;gap:6px;flex-wrap:wrap;align-items:center}.pr-btn{all:unset;cursor:pointer;padding:5px 10px;border-radius:8px;background:rgba(46,211,183,.15);font-size:13px}
      .pr-btn.gris{background:rgba(255,255,255,.08)}.pr-etiq{font-size:11px;padding:2px 7px;border-radius:6px;background:rgba(255,255,255,.08);margin-left:6px}.pr-etiq.vert{background:rgba(46,211,183,.22)}
      .pr-etiq.bleu{background:rgba(127,180,240,.22)}.pr-etiq.rouge{background:rgba(229,72,77,.22)}.pr-message{white-space:pre-wrap;font-size:13px;background:rgba(255,255,255,.04);padding:10px;border-radius:10px;margin:6px 0}</style>
    ${erreur ? `<p class="af-alerte">La base de la prospection n'est pas encore installée (outils/base-prospection.sql).</p>` : ""}
    <section class="pr-bloc"><h2>Suivi${etat.zone ? ` · ${esc(etat.zone)}` : ""}</h2>
      <div class="pr-entonnoir">${["a_contacter", "contacte", "repondu", "inscrit", "verifie"].map(e => `<button type="button" data-filtre-etape="${e}" class="${etat.statut === e ? "choisi" : ""}"><b>${compte(e)}</b><span>${ETAPES[e][0]}</span></button>`).join("")}</div>
      <div class="pr-filtres" style="margin-top:10px">
        <label>Zone<select data-zone><option value="">Toutes</option>${zones.map(z => `<option${z === etat.zone ? " selected" : ""}>${esc(z)}</option>`).join("")}</select></label>
        <label>Type<select data-type><option value="">Tous</option>${Object.entries(TYPES).map(([k, v]) => `<option value="${k}"${k === etat.type ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></label>
        ${etat.statut ? `<button type="button" class="pr-btn gris" data-filtre-etape="">Voir toutes les étapes</button>` : ""}</div></section>
    <section class="pr-bloc"><h2>Ajouter des contacts</h2>
      <form class="pr-form" data-ajout>
        <label>Type<select name="type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select></label>
        <label>Zone<input name="zone" maxlength="60" placeholder="Ex. : Var" value="${esc(etat.zone)}" list="pr-zones"><datalist id="pr-zones">${zones.map(z => `<option value="${esc(z)}">`).join("")}</datalist></label>
        <label>Nom<input name="nom" maxlength="120" placeholder="Ex. : Conciergerie du Port"></label>
        <label>Portable (06/07)<input name="telephone" inputmode="tel" maxlength="14"></label>
        <label>E-mail<input name="email" type="email" maxlength="200"></label>
        <label>Ville<input name="ville" maxlength="100"></label>
        <label>Source<input name="source" maxlength="120" placeholder="Ex. : Google Maps, annonce"></label>
        <button class="pr-btn" type="submit">Ajouter</button></form>
      <details style="margin-top:10px"><summary>Coller une liste (une personne par ligne : nom ; téléphone ou e-mail ; ville)</summary>
        <textarea data-collage rows="5" style="width:100%;margin-top:8px" placeholder="Conciergerie du Port ; 0612345678 ; Toulon"></textarea>
        <button type="button" class="pr-btn" data-importer style="margin-top:6px">Ajouter la liste (type et zone choisis ci-dessus)</button></details>
      <p style="font-size:12px;opacity:.7;margin:8px 0 0">Seulement des coordonnées publiques ou professionnelles (annonces, sites, annuaires). Téléphones : portables 06/07 uniquement. Les contacts non inscrits sont effacés 12 mois après le dernier contact ; « Ne plus contacter » est définitif.</p></section>
    <section class="pr-bloc"><h2>Contacts (${vus.length})</h2>
      ${vus.length ? `<ul class="pr-liste">${vus.map(p => { const e = etape(p), wa = lienWhatsapp(p), ml = lienEmail(p), bloque = ["stop", "refus"].includes(p.statut);
        return `<li><div><b>${esc(p.nom)}</b><span class="pr-etiq ${ETAPES[e][1]}">${ETAPES[e][0]}</span><br>
          <small>${esc(TYPES[p.type] || p.type)} · ${esc([p.ville, p.zone].filter(Boolean).join(" · "))}${p.telephone ? ` · ${esc(p.telephone)}` : ""}${p.email ? ` · ${esc(p.email)}` : ""}${p.contacte_le ? ` · contacté le ${new Date(p.contacte_le).toLocaleDateString("fr-FR")}` : ""}${p.note ? ` · ${esc(p.note)}` : ""}</small></div>
          <div class="pr-actions">${!bloque && wa ? `<a class="pr-btn" href="${esc(wa)}" target="_blank" rel="noopener" data-contacte="${p.id}">WhatsApp</a>` : ""}${!bloque && ml ? `<a class="pr-btn" href="${esc(ml)}" data-contacte="${p.id}">E-mail</a>` : ""}
            <select data-statut="${p.id}" aria-label="Statut">${Object.entries(STATUTS).map(([k, v]) => `<option value="${k}"${p.statut === k ? " selected" : ""}>${v}</option>`).join("")}</select>
            <button type="button" class="pr-btn gris" data-supprimer="${p.id}" aria-label="Supprimer">Supprimer</button></div></li>`; }).join("")}</ul>`
        : `<p style="opacity:.75">Aucun contact${etat.zone || etat.type || etat.statut ? " avec ces filtres" : " pour l'instant : ajoutez les premiers ci-dessus"}.</p>`}</section>
    <section class="pr-bloc"><h2>Messages prêts à envoyer</h2><p style="font-size:13px;opacity:.8;margin-top:0">Le prénom et la ville sont ajoutés tout seuls quand vous passez par les boutons WhatsApp ou E-mail.</p>
      ${Object.entries(MESSAGES).map(([k, m]) => `<details><summary><b>${esc(TYPES[k])}</b> · ${esc(m.sujet)}</summary><div class="pr-message">${esc(m.texte.replace("{prenom}", "…").replace("{ville}", ""))}</div>
        <button type="button" class="pr-btn gris" data-copier="${k}">Copier le message</button></details>`).join("")}</section></div>`;
  brancher(vue, titre);
}

function brancher(vue, titre) {
  const recharger = () => ecranProspection(vue, titre);
  vue.querySelector("[data-zone]").onchange = e => { etat.zone = e.target.value; dessiner(vue, titre); };
  vue.querySelector("[data-type]").onchange = e => { etat.type = e.target.value; dessiner(vue, titre); };
  vue.querySelectorAll("[data-filtre-etape]").forEach(b => b.onclick = () => { etat.statut = etat.statut === b.dataset.filtreEtape ? "" : b.dataset.filtreEtape; dessiner(vue, titre); });
  const f = vue.querySelector("[data-ajout]");
  const ajouter = async lignes => {
    const { data: s } = await supabase.auth.getSession();
    const { error } = await supabase.from("prospects").insert(lignes.map(l => ({ ...l, cree_par: s?.session?.user?.id || null })));
    if (error) { annoncer(/duplicate|unique/i.test(error.message) ? "Ce contact est déjà dans la liste." : /prospects_contact|check/i.test(error.message) ? "Indiquez un portable 06/07 ou un e-mail valable." : "Pas enregistré. Réessayez dans un instant."); return false; }
    etat.zone = lignes[0]?.zone || etat.zone; recharger(); return true;
  };
  f.onsubmit = async e => { e.preventDefault();
    const tel = f.telephone.value.replace(/[\s.\-]/g, "").replace(/^\+33/, "0");
    if (!f.nom.value.trim()) return annoncer("Indiquez le nom.");
    if (tel && !/^0[67]\d{8}$/.test(tel)) return annoncer("Portable 06 ou 07 uniquement (10 chiffres).");
    if (!tel && !f.email.value.trim()) return annoncer("Indiquez un portable ou un e-mail.");
    await ajouter([{ type: f.type.value, zone: f.zone.value.trim(), nom: f.nom.value.trim(), telephone: tel || null, email: f.email.value.trim().toLowerCase() || null,
      ville: f.ville.value.trim() || null, source: f.source.value.trim() || null }]); };
  vue.querySelector("[data-importer]").onclick = async () => {
    const lignes = lireCollage(vue.querySelector("[data-collage]").value, { type: f.type.value, zone: f.zone.value.trim() });
    if (!lignes.length) return annoncer("Aucune ligne lisible : nom ; portable 06/07 ou e-mail ; ville.");
    await ajouter(lignes);
  };
  vue.querySelectorAll("[data-contacte]").forEach(a => a.addEventListener("click", async () => {
    const p = etat.liste.find(x => x.id === a.dataset.contacte);
    await supabase.from("prospects").update({ statut: p?.statut === "a_contacter" ? "contacte" : p?.statut, contacte_le: new Date().toISOString(), maj_le: new Date().toISOString() }).eq("id", a.dataset.contacte);
    setTimeout(recharger, 800);
  }));
  vue.querySelectorAll("[data-statut]").forEach(s => s.onchange = async () => {
    if (s.value === "stop" && !confirm("Ne plus jamais contacter cette personne ?")) { s.value = etat.liste.find(x => x.id === s.dataset.statut)?.statut || "a_contacter"; return; }
    await supabase.from("prospects").update({ statut: s.value, maj_le: new Date().toISOString() }).eq("id", s.dataset.statut); recharger(); });
  vue.querySelectorAll("[data-supprimer]").forEach(b => b.onclick = async () => { if (!confirm("Supprimer ce contact de la liste ?")) return;
    await supabase.from("prospects").delete().eq("id", b.dataset.supprimer); recharger(); });
  vue.querySelectorAll("[data-copier]").forEach(b => b.onclick = async () => {
    try { await navigator.clipboard.writeText(MESSAGES[b.dataset.copier].texte.replace(" {prenom},", ",").replace("{ville}", "")); b.textContent = "Copié ✓"; } catch { annoncer("Copie impossible : sélectionnez le texte à la main."); } });
}
