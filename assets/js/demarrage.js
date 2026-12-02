// Démarrage de l'espace connecté (02/12/2026, retour de Vincent : « il y a des manques dans l'espace connecté »).
// Avant l'ouverture des réservations, chaque espace guide vers ce qui se prépare dès maintenant :
//   · l'adresse saisie à l'inscription devient le premier bien (logement d'un Particulier, local d'un Professionnel) ;
//   · un compte sans adresse (inscription Google) la donne d'abord ;
//   · « Mon logement » remplace l'accueil vide du Particulier, « Pour bien démarrer » guide la Conciergerie et l'Hôtel.
import { icone } from "./icones.js";
import { tr } from "./langue.js";
import { TYPES_LOGEMENT } from "./catalogue.js";
import { enregistrerBien, majProfil, supabase } from "./donnees.js";
import { chercherAdresse } from "./cartes.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ESPACES_CLIENT = ["particulier", "entreprise", "pro", "hotellerie"];
const cleAuto = p => `cleaneroo-bien-auto-${p?.id || ""}`;
const dejaFait = p => { try { return localStorage.getItem(cleAuto(p)) === "1"; } catch { return false; } };
const noterFait = p => { try { localStorage.setItem(cleAuto(p), "1"); } catch { /* rien */ } };

/** Le compte a-t-il une adresse complète (rue, code postal, ville) ? */
export const aUneAdresse = p => !!(p && String(p.adresse || "").trim().length >= 3 && /^[0-9]{5}$/.test(String(p.code_postal || "").trim()) && String(p.ville || "").trim());

/** Premier bien créé à partir de l'adresse du compte, une seule fois par compte : le client le complète ensuite dans « Mes biens ». */
export async function assurerPremierBien(p, biens, espace) {
  if (!p || p.role === "admin" || !["particulier", "entreprise"].includes(espace) || (biens || []).length || !aUneAdresse(p) || dejaFait(p)) return biens || [];
  const commun = { id: "l" + Date.now(), nom: "", rue: String(p.adresse).trim(), codePostal: String(p.code_postal).trim(), ville: String(p.ville).trim(),
    accueil: "PRESENT", tiersNom: "", tiersTel: "", boiteEmplacement: "", aCompleter: true };
  const t = TYPES_LOGEMENT.find(x => x.id === "appartement");
  const bien = espace === "entreprise" ? { ...commun, categorie: "local", typeLocal: "bureaux" }
    : { ...commun, typeLogementId: t.id, surface: t.surface, chambres: t.chambres, sdb: t.sdb, niveaux: t.niveaux };
  noterFait(p);
  try { await enregistrerBien(bien); return [bien]; } catch { return biens || []; }
}

/** Compte sans adresse (inscription Google) : l'adresse est demandée en premier, rien d'autre ne s'en passe. */
export function carteAdresseManquante(p, espace) {
  if (!p || p.role === "admin" || !ESPACES_CLIENT.includes(espace) || aUneAdresse(p)) return "";
  const pro = espace !== "particulier";
  return `<form class="carte adresse-manquante" data-adresse-manquante novalidate>
    <div class="adresse-manquante-haut">${icone("position", { tuile: true })}<div><b>${tr(pro ? "Indiquez l'adresse de votre premier site" : "Indiquez l'adresse de votre logement")}</b>
      <p class="petit">${tr("Elle nous permet de vérifier qu'un Cleaner intervient près de chez vous et prépare vos futures réservations.")}</p></div></div>
    <label class="champ">${tr(pro ? "Adresse (numéro et rue)" : "Adresse du logement (numéro et rue)")}<input name="rue" maxlength="200" autocomplete="street-address" value="${esc(p.adresse || "")}" required></label>
    <div class="grille-2"><label class="champ">${tr("Code postal")}<input name="cp" inputmode="numeric" maxlength="5" autocomplete="postal-code" value="${esc(p.code_postal || "")}" required></label>
      <label class="champ">${tr("Ville")}<input name="ville" maxlength="100" autocomplete="address-level2" value="${esc(p.ville || "")}" required></label></div>
    <p class="erreur" data-erreur-adresse></p>
    <button class="bouton plein" type="submit">${tr("Enregistrer mon adresse")}</button></form>`;
}
export function brancherAdresseManquante(vue, p, espace, apres) {
  const f = vue.querySelector("[data-adresse-manquante]");
  if (!f) return;
  f.onsubmit = async e => {
    e.preventDefault();
    const err = f.querySelector("[data-erreur-adresse]");
    const rue = f.rue.value.trim(), cp = f.cp.value.trim(), ville = f.ville.value.trim();
    if (rue.length < 3 || !/^[0-9]{5}$/.test(cp) || !ville) { err.textContent = tr("Indiquez l'adresse, le code postal et la ville."); return; }
    f.querySelector("[type=submit]").disabled = true;
    try {
      await majProfil({ adresse: rue, code_postal: cp, ville });
      // Même contrôle qu'à l'inscription : sans Cleaner dans ce secteur, l'équipe est prévenue (outils/base-secteur-client-apres-coup.sql).
      const pos = await chercherAdresse(`${rue} ${cp} ${ville}`, cp).catch(() => null);
      await supabase.rpc("verifier_secteur_client", { p_lat: pos?.lat ?? null, p_lon: pos?.lon ?? null }).then(() => null, () => null);
      const q = { ...p, adresse: rue, code_postal: cp, ville };
      await assurerPremierBien(q, [], espace);
      apres?.();
    } catch { err.textContent = tr("L'enregistrement n'a pas abouti. Réessayez dans un instant."); f.querySelector("[type=submit]").disabled = false; }
  };
}

/** Étapes d'un logement : ce qui est fait et ce qui reste. */
function etapesLogement(l) {
  const temoins = Object.values(l.temoins || {}).filter(Boolean).length;
  return [
    ["Adresse", !!(l.rue && l.codePostal)],
    ["Type, surface et pièces", !l.aCompleter && !!(l.surface || l.typeLogementId)],
    ["Photos de l'état attendu (facultatif)", temoins > 0],
  ];
}
const liste = etapes => `<ul class="liste-preparation">${etapes.map(([e, ok]) => `<li class="${ok ? "fait" : ""}"><span class="coche" aria-hidden="true">${ok ? "✓" : ""}</span><span>${tr(e)}</span></li>`).join("")}</ul>`;
const jauge = etapes => { const n = etapes.filter(e => e[1]).length; return `<div class="demarrage-jauge"><div class="jauge"><span style="width:${Math.round(n / etapes.length * 100)}%"></span></div><b>${n}/${etapes.length}</b></div>`; };

/** Accueil du Particulier sans prestation : son logement, ce qui reste à compléter, puis réserver. */
export function carteMonLogement(biens, nomLogement) {
  const logements = (biens || []).filter(l => !l.categorie);
  const l = logements[0];
  if (!l) return `<div class="vivant-corps">${icone("logement", { tuile: true })}<div><h2>${tr("Ajoutez votre logement")}</h2>
      <p class="muet">${tr("Enregistrez-le une fois : il sera proposé automatiquement à chaque réservation.")}</p></div></div>
    <div class="boutons"><a class="bouton" href="#/mes-biens">${tr("Ajouter mon logement")}</a></div>`;
  const etapes = etapesLogement(l), complet = etapes.slice(0, 2).every(e => e[1]);
  return `<div class="vivant-haut"><span class="pastille-etat">${tr(logements.length > 1 ? "Mes logements" : "Mon logement")}</span></div>
    <div class="vivant-corps">${icone("logement", { tuile: true })}<div><h2>${esc(nomLogement(l))}</h2>
      <p class="muet">${esc(l.rue)}, ${esc(l.codePostal)} ${esc(l.ville)}${logements.length > 1 ? ` · +${logements.length - 1} ${tr(logements.length > 2 ? "autres" : "autre")}` : ""}</p></div></div>
    ${jauge(etapes)}${liste(etapes)}
    <div class="boutons"><a class="bouton" href="#/mes-biens">${tr(complet ? "Voir mes logements" : "Compléter mon logement")}</a>
      <a class="bouton secondaire" href="#/reserver" data-choisir-prestation>${tr("Voir les prix")}</a></div>`;
}

/** Conciergerie et Hôtel : trois étapes pour démarrer, tant que les logements et les calendriers ne sont pas en place. */
export function carteDemarragePro(biens, hotellerie = false) {
  const logements = biens || [];
  const relies = logements.filter(l => (l.calendriers || []).some(c => c.url)).length;
  const etapes = [
    [hotellerie ? "Ajoutez ou importez vos hébergements" : "Ajoutez ou importez vos logements", logements.length > 0,
      `<a class="lien-bouton" href="#liste-biens">${tr("Ajouter")} ›</a><a class="lien-bouton" href="#/importer-biens">${tr("Importer un tableau")} ›</a>`],
    ["Reliez vos calendriers (Airbnb, Booking, logiciel de gestion)", relies > 0, `<a class="lien-bouton" href="#liste-biens">${tr("Relier")} ›</a>`],
    ["Invitez vos Cleaners habituels (facultatif)", false, `<a class="lien-bouton" href="#liste-invitations">${tr("Inviter")} ›</a>`],
  ];
  if (etapes[0][1] && etapes[1][1]) return "";
  const obligatoires = etapes.slice(0, 2);
  return `<section class="carte demarrage-pro"><div class="demarrage-pro-haut"><b>${tr("Pour bien démarrer")}</b>
      <span class="petit muet">${tr("Préparez tout maintenant : vos ménages seront programmés dès l'ouverture des réservations.")}</span></div>
    ${jauge(obligatoires)}
    <ol class="etapes-demarrage">${etapes.map(([e, ok, liens], i) => `<li class="${ok ? "fait" : ""}"><span class="num">${ok ? "✓" : i + 1}</span><span class="texte-etape">${tr(e)}</span>
      ${ok ? "" : `<span class="liens-etape">${liens}</span>`}</li>`).join("")}</ol></section>`;
}
