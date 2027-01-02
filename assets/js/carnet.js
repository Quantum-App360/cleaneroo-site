// Option « Carnet du logement » (2 janvier 2027, demande de Michael) : hôtes de location saisonnière, conciergeries et SCI.
// Onglet « Carnet » de l'espace Conciergerie (et du compte d'un particulier qui loue) : pour chaque logement, derniers ménages,
// incidents, dépenses avec justificatifs, entretiens à prévoir, bilan annuel PDF et dossier ZIP pour le comptable.
// Sans l'option : onglet verrouillé (présentation, prix, exemple). Rien n'est débité avant l'ouverture des paiements en ligne.
// Après l'arrêt : lecture, export et suppression restent possibles. Cleaneroo classe, sans jamais dire ce qui est déductible.
// Base : outils/base-carnet-logement.sql. Prix : REGLES.OPTION_CARNET. Les calculs sont purs et testés (tests.html).
import { supabase, photoPropre } from "./donnees.js";
import { REGLES, euros, prixOptionCarnetC } from "./regles.js";
import { incidentsDe } from "./conciergerie.js";
import { duBien } from "./outils-pro.js";
import { tr, LOCALE } from "./langue.js";
import { icone } from "./icones.js";
import { esc } from "./commun.js";

export const CATEGORIES_CARNET = { menage: "Ménages Cleaneroo", plateforme: "Commissions des plateformes", assurance: "Assurance et charges", equipement: "Équipement",
  linge: "Location de linge", reparation: "Réparations", produits: "Produits et consommables", taxe: "Taxes", autre: "Autre dépense" };
/** Entretiens proposés au départ : [libellé, dans combien de mois]. */
const ENTRETIENS_CONSEILLES = [["Tester le détecteur de fumée", 1], ["Vérifier la literie et les alèses", 3], ["Contrôler les joints de la salle d'eau", 6], ["Faire entretenir la chaudière", 9]];
const ERREUR = "Le service est momentanément indisponible. Réessayez dans quelques minutes.";
const DEBIT = "Rien n'est débité avant l'ouverture des paiements en ligne. À l'ouverture, votre accord vous sera redemandé.";
const BUCKET = "carnet-justificatifs", MAX_PDF = 2 * 1024 * 1024;
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const jourFr = j => { const d = new Date(`${String(j).slice(0, 10)}T12:00:00`); return isNaN(d) ? "—" : d.toLocaleDateString(LOCALE, { day: "numeric", month: "short", year: "numeric" }); };

/** Un particulier voit le Carnet seulement s'il loue : calendrier de location relié ou ménage entre voyageurs. Fonction pure. */
export const loueSonLogement = (biens, demandes) => biens.some(b => (b.calendriers || []).some(c => c.url)) || demandes.some(d => d.rubrique_id === "rental" && d.statut !== "ANNULEE");

/** Montant saisi (« 1 234,50 ») en centimes, null s'il n'est pas lisible. Fonction pure. */
export function centimes(t) {
  const s = String(t ?? "").replace(/[\s€]/g, "").replace(",", ".");
  return /^\d{1,6}(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null;
}

/** Bilan d'un logement pour une année. Les factures Cleaneroo s'ajoutent seules ; le coût d'un incident reste à part (jamais compté deux fois). Fonction pure. */
export function bilanCarnet({ bien, annee, lignes = [], factures = [], demandes = [], aujourdhui = iso(new Date()) }) {
  const dans = j => String(j || "").slice(0, 4) === String(annee);
  const siennes = demandes.filter(d => duBien(d, bien)), refs = new Set(siennes.map(d => d.reference));
  const auto = factures.filter(f => f.type !== "commission" && dans(f.date_emission) && refs.has(f.reference)).map(f => ({ id: `f-${f.id}`, auto: true, jour: String(f.date_emission).slice(0, 10),
    libelle: `${f.type === "frais" ? "Frais de service" : "Ménage"} ${f.reference}`, categorie: "menage", montantC: f.total_ttc_c || 0, piece: true, numero: f.numero }));
  const saisies = lignes.filter(l => l.bien_id === bien.id && l.genre === "depense" && dans(l.jour)).map(l => ({ id: l.id, auto: false, jour: l.jour, libelle: l.libelle,
    categorie: CATEGORIES_CARNET[l.categorie] ? l.categorie : "autre", montantC: l.montant_c || 0, piece: !!l.justificatif, chemin: l.justificatif || "" }));
  const depenses = [...auto, ...saisies].sort((a, b) => b.jour.localeCompare(a.jour));
  const parCategorie = Object.keys(CATEGORIES_CARNET).map(c => { const x = depenses.filter(d => d.categorie === c); return { categorie: c, pieces: x.length, montantC: x.reduce((t, d) => t + d.montantC, 0) }; })
    .filter(x => x.pieces).sort((a, b) => b.montantC - a.montantC);
  const menages = siennes.filter(d => d.statut === "TERMINEE" && dans(d.creneau)).sort((a, b) => String(b.creneau).localeCompare(String(a.creneau)));
  const entretiens = lignes.filter(l => l.bien_id === bien.id && l.genre === "entretien").sort((a, b) => a.jour.localeCompare(b.jour));
  return { bien, annee: Number(annee), depenses, parCategorie, totalC: depenses.reduce((t, d) => t + d.montantC, 0), manquants: depenses.filter(d => !d.piece),
    menages, incidents: incidentsDe(bien).filter(i => dans(i.date)), entretiens, aPrevoir: entretiens.filter(e => !e.fait), enRetard: entretiens.filter(e => !e.fait && e.jour < aujourdhui) };
}

/** Une cellule de tableur ne doit jamais être lue comme une formule. */
const cellule = v => { const s = String(v ?? ""); return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`; };
/** Tableau des dépenses pour le comptable. Fonction pure, testée. */
export function csvCarnet(bilans, nomBien) {
  return "\ufeff" + [["logement", "date", "categorie", "libelle", "montant_ttc_eur", "justificatif"], ...bilans.flatMap(b => b.depenses.slice().reverse().map(d => [nomBien(b.bien), d.jour, CATEGORIES_CARNET[d.categorie], d.libelle,
    (d.montantC / 100).toFixed(2).replace(".", ","), d.auto ? `Facture ${d.numero}` : d.piece ? "oui" : "MANQUANT"]))].map(l => l.map(cellule).join(";")).join("\r\n");
}

/** Lecture par paquets de 1000 (limite du serveur). */
async function toutLire(requete) {
  const tout = [];
  for (let i = 0; i < 20; i++) {
    const { data, error } = await requete().range(i * 1000, i * 1000 + 999);
    if (error) throw new Error(error.message);
    tout.push(...(data || []));
    if ((data || []).length < 1000) break;
  }
  return tout;
}

/** Suppression du compte : les justificatifs déposés partent avec lui. */
export async function effacerJustificatifs() {
  const { data: { session } } = await supabase.auth.getSession(); if (!session) return;
  const z = supabase.storage.from(BUCKET);
  for (let i = 0; i < 50; i++) {
    const { data } = await z.list(session.user.id, { limit: 100 }); if (!data?.length) return;
    const { error } = await z.remove(data.map(f => `${session.user.id}/${f.name}`)); if (error) return;
  }
}

/** Logement fictif de l'exemple PDF. */
function exemple() {
  const an = new Date().getFullYear() - 1, ref = { logementId: "ex" };
  const bien = { id: "ex", nom: "Chalet des Mélèzes", incidents: [{ date: `${an}-03-14`, texte: "Robinet de cuisine qui fuit", statut: "RESOLU", montantC: 14500 }, { date: `${an}-08-08`, texte: "Store du séjour cassé", statut: "RESOLU", montantC: 24500 }] };
  const l = (genre, jour, libelle, categorie, montant_c, justificatif) => ({ id: libelle, bien_id: "ex", genre, jour, libelle, categorie, montant_c, justificatif, fait: false });
  const demandes = ["02-14", "04-18", "07-11", "08-22"].map((j, i) => ({ reference: `EX-${i + 1}`, statut: "TERMINEE", creneau: `${an}-${j}T10:00:00`, details: ref }));
  return bilanCarnet({ bien, annee: an, demandes, factures: demandes.map((d, i) => ({ id: i, type: "prestation", reference: d.reference, numero: `EX-F${i + 1}`, date_emission: d.creneau.slice(0, 10), total_ttc_c: 6500 })),
    lignes: [l("depense", `${an}-03-16`, "Réparation du robinet", "reparation", 14500, "x"), l("depense", `${an}-08-14`, "Store du séjour", "reparation", 24500, "x"), l("depense", `${an}-10-03`, "Bouilloire", "equipement", 3900, ""),
      l("depense", `${an}-11-05`, "Assurance habitation", "assurance", 21200, "x"), l("depense", `${an}-12-31`, "Commissions de l'année", "plateforme", 118000, "x"),
      l("entretien", `${an + 1}-02-10`, "Contrôler les joints de la salle d'eau", "", 0, ""), l("entretien", `${an + 1}-09-15`, "Faire entretenir la chaudière", "", 0, "")] });
}

const ouverts = new Set();
let anneeVue = new Date().getFullYear(), filtre = "";

export async function blocCarnet(boite, { biens, demandes, nomBien, societe = "" }) {
  if (!boite) return;
  styles();
  const n = biens.length, prixC = prixOptionCarnetC(Math.max(1, n)), ttc = c => Math.round(c * 1.2), O = REGLES.OPTION_CARNET;
  const cadenas = ferme => { const b = document.querySelector('.sous-onglets [data-sous-onglet="carnet"]'); b?.querySelector(".cadenas-carnet")?.remove();
    if (ferme) b?.insertAdjacentHTML("beforeend", ` <span class="cadenas-carnet">${icone("cadenas")}</span>`); };
  let option = null, lignes = [], factures = [], moi = null, baseAbsente = false;
  const dire = t => { const e = boite.querySelector("[data-etat-carnet]"); if (e) e.textContent = t ? tr(t) : ""; };
  const lire = async () => {
    const { data: { session } } = await supabase.auth.getSession(); moi = session?.user?.id;
    const o = await supabase.from("carnet_options").select("*").eq("client_id", moi).maybeSingle();
    // Base pas encore installée (outils/base-carnet-logement.sql) : présentation seule, activation fermée ; tout s'ouvre dès qu'elle l'est.
    baseAbsente = ["42P01", "PGRST205"].includes(o.error?.code);
    if (baseAbsente) { option = null; return; }
    if (o.error) throw new Error(o.error.message);
    option = o.data;
    if (!option) return;
    [lignes, factures] = await Promise.all([toutLire(() => supabase.from("carnet_lignes").select("*").eq("client_id", moi).order("jour", { ascending: false }).order("id")),
      toutLire(() => supabase.from("factures").select("id,numero,type,reference,date_emission,total_ttc_c").eq("client_id", moi).neq("type", "commission").order("date_emission", { ascending: false }).order("id"))]);
  };
  const recharger = async () => { try { await lire(); dessiner(); } catch { boite.innerHTML = `<p class="erreur">${tr(ERREUR)}</p>`; } };
  const choisir = async actif => {
    const phrase = actif ? `${tr("Activer l'option Carnet ?")} ${n || 1} ${tr(n > 1 ? "logements" : "logement")} : ${euros(prixC)} ${tr("HT par mois")} (${euros(ttc(prixC))} ${tr("TTC")}). ${tr(DEBIT)}`
      : tr("Arrêter l'option Carnet ? Vos données restent visibles et téléchargeables, sans nouvel ajout.");
    if (!confirm(phrase)) return;
    const { data, error } = await supabase.rpc("choisir_option_carnet", { p_actif: actif });
    if (error || data !== "ok") { dire(ERREUR); return; }
    await recharger();
  };
  const tarif = () => `<div class="prix-carnet"><b>${euros(prixC)} <small>${tr("HT par mois")}</small></b><span class="petit">${euros(ttc(prixC))} ${tr("TTC")} · ${n || 1} ${tr(n > 1 ? "logements" : "logement")}</span></div>`;
  const note = `<p class="petit muet">${tr("Cleaneroo classe vos pièces et ne donne pas de conseil fiscal : votre expert-comptable décide de ce qui est déductible.")}</p>`;

  function verrouille() {
    cadenas(true);
    const points = [["appareil-photo", "L'état du logement", "Les ménages et les incidents de l'année, réunis au même endroit."], ["paiement", "Les dépenses rangées", "Vos factures Cleaneroo arrivent seules. Ajoutez les autres en photo ou en PDF."],
      ["cloche", "L'entretien à prévoir", "Chaudière, literie, détecteur de fumée : ce qui est à faire, et pour quand."], ["document", "Le bilan de l'année", "Un PDF par logement et un dossier complet pour votre comptable."]];
    boite.innerHTML = `<div class="carte carnet-ferme"><img src="/assets/img/rubriques/client-rental-640.webp" alt="" loading="lazy" width="640" height="480">
      <div class="corps"><span class="badge-formule">${icone("cadenas")} ${tr("Option payante")}</span><h2>${tr("Le carnet de santé de vos logements")}</h2>
        <p>${tr("Pour les hôtes Airbnb, les conciergeries et les SCI.")}</p>${tarif()}
        <div class="boutons"><button type="button" class="bouton" data-carnet-activer${n && !baseAbsente ? "" : " disabled"}>${tr("Activer l'option")}</button><button type="button" class="bouton secondaire" data-carnet-exemple>${tr("Voir un exemple (PDF)")}</button></div>
        ${baseAbsente ? `<p class="petit">${tr("L'activation n'est pas encore ouverte. L'exemple est déjà disponible.")}</p>` : n ? "" : `<p class="petit">${tr("Ajoutez d'abord un logement pour activer le carnet.")}</p>`}<p class="petit" data-etat-carnet role="status"></p></div></div>
      <div class="points-carnet">${points.map(([i, t, x]) => `<div class="carte">${icone(i, { tuile: true })}<b>${tr(t)}</b><span class="petit">${tr(x)}</span></div>`).join("")}</div>
      <p class="petit">${tr("Jusqu'à 40 logements, par logement et par mois :")} ${euros(O.parLogementC)} ${tr("HT")} (${euros(ttc(O.parLogementC))} ${tr("TTC")}). ${tr("Pour chaque logement au-delà :")} ${euros(O.auDelaC)} ${tr("HT")} (${euros(ttc(O.auDelaC))} ${tr("TTC")}).</p>
      <p class="petit">${tr("Sans engagement.")} ${tr(DEBIT)}</p>${note}`;
    boite.querySelector("[data-carnet-activer]").onclick = () => choisir(true);
    boite.querySelector("[data-carnet-exemple]").onclick = e => pdf(exemple(), e.currentTarget, true);
  }

  async function pdf(b, bouton, fictif = false) {
    bouton.disabled = true;
    try { const { carnetPdf, remettre } = await import("./pdf.js");
      await remettre(await carnetPdf(b, { nom: fictif ? b.bien.nom : nomBien(b.bien), societe: fictif ? "" : societe, categories: CATEGORIES_CARNET, exemple: fictif }), `cleaneroo-carnet-${fictif ? "exemple" : b.bien.id.replace(/[^\w-]/g, "")}-${b.annee}.pdf`, "application/pdf", { partager: true }); }
    catch { dire(ERREUR); } finally { bouton.disabled = false; }
  }
  async function dossier(bilans, bouton) {
    bouton.disabled = true; dire("Préparation du dossier…");
    try {
      const { carnetPdf, zipFichiers, remettre } = await import("./pdf.js"), fichiers = {}; let absents = 0;
      const court = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w-]+/g, "-").slice(0, 50);
      fichiers["depenses.csv"] = new TextEncoder().encode(csvCarnet(bilans, nomBien));
      for (const [i, b] of bilans.entries()) {
        const d = `${String(i + 1).padStart(3, "0")}-${court(nomBien(b.bien))}`;
        fichiers[`${d}/bilan-${b.annee}.pdf`] = await carnetPdf(b, { nom: nomBien(b.bien), societe, categories: CATEGORIES_CARNET });
        for (const x of b.depenses.filter(y => y.chemin)) {
          const { data } = await supabase.storage.from(BUCKET).createSignedUrl(x.chemin, 300);
          const r = data?.signedUrl ? await fetch(data.signedUrl).catch(() => null) : null;
          if (r?.ok) fichiers[`${d}/justificatifs/${x.jour}-${court(x.libelle)}-${String(x.id).slice(0, 6)}.${x.chemin.split(".").pop()}`] = new Uint8Array(await r.arrayBuffer()); else absents++;
        }
      }
      await remettre(await zipFichiers(fichiers), `cleaneroo-carnet-${anneeVue}.zip`, "application/zip", { partager: true });
      dire(absents ? "Dossier prêt, mais des justificatifs n'ont pas pu être ajoutés. Réessayez." : "Dossier prêt. Les factures Cleaneroo se téléchargent dans « Mes factures ».");
    } catch { dire(ERREUR); } finally { bouton.disabled = false; }
  }

  function dessiner() {
    if (!option) { verrouille(); return; }
    const actif = option.actif; cadenas(!actif);
    const bilans = biens.map(bien => bilanCarnet({ bien, annee: anneeVue, lignes, factures, demandes }));
    const alerte = b => b.enRetard.length * 3 + b.manquants.length * 2 + b.incidents.filter(i => i.statut !== "RESOLU").length * 3;
    bilans.sort((a, b) => alerte(b) - alerte(a) || nomBien(a.bien).localeCompare(nomBien(b.bien), "fr", { numeric: true }));
    const s = f => bilans.reduce((t, b) => t + f(b), 0), manquants = s(b => b.manquants.length), retard = s(b => b.enRetard.length);
    const annees = [...new Set([new Date().getFullYear(), anneeVue, ...lignes.filter(l => l.genre === "depense").map(l => Number(l.jour.slice(0, 4))), ...factures.map(f => Number(String(f.date_emission).slice(0, 4)))])].filter(Boolean).sort((a, b) => b - a);
    boite.innerHTML = `<h2 class="titre-section">${icone("document", { tuile: true })}${tr("Carnet des logements")}</h2>
      ${actif ? "" : `<div class="note alerte"><b>${tr("Option arrêtée")}</b> · ${tr("Vous pouvez encore tout lire, télécharger et supprimer.")} <button type="button" class="lien-bouton" data-carnet-activer>${tr("Réactiver l'option")}</button></div>`}
      <div class="barre-carnet"><label class="champ">${tr("Année")}<select id="annee-carnet">${annees.map(a => `<option${a === anneeVue ? " selected" : ""}>${a}</option>`).join("")}</select></label>
        ${n > 8 ? `<label class="champ">${tr("Rechercher un logement")}<input id="cherche-carnet" type="search" value="${esc(filtre)}"></label>` : ""}
        <button type="button" class="bouton secondaire" data-carnet-zip${n ? "" : " disabled"}>${tr("Dossier pour le comptable (ZIP)")}</button></div>
      <p class="petit" data-etat-carnet role="status"></p>
      <div class="tuiles-chiffres tuiles-conciergerie"><div class="tuile-chiffre"><b>${s(b => b.menages.length)}</b><span>${tr("Ménages terminés")}</span></div>
        <div class="tuile-chiffre"><b>${euros(s(b => b.totalC))}</b><span>${tr("Dépenses de l'année")}</span></div>
        <div class="tuile-chiffre${manquants ? " alerte" : ""}"><b>${manquants}</b><span>${tr("Justificatifs manquants")}</span></div>
        <div class="tuile-chiffre${retard ? " alerte" : ""}"><b>${s(b => b.aPrevoir.length)}</b><span>${tr("Entretiens à prévoir")}</span></div></div>
      <div class="liste-carnet">${bilans.map(b => `<details class="carte fiche-carnet" data-fiche="${esc(b.bien.id)}"${ouverts.has(b.bien.id) ? " open" : ""}><summary><span><b>${esc(nomBien(b.bien))}</b><small>${euros(b.totalC)} · ${b.menages.length} ${tr(b.menages.length > 1 ? "ménages" : "ménage")}</small></span>
        ${alerte(b) ? `<span class="tampon spam">${tr("À compléter")}</span>` : `<span class="tampon vert">${tr("À jour")}</span>`}</summary><div data-corps></div></details>`).join("") || `<p class="muet">${tr("Aucun logement pour l'instant.")}</p>`}</div>
      <p class="petit" data-aucun-carnet hidden>${tr("Aucun logement ne correspond.")}</p>
      ${note}${actif ? `<div class="carte pied-carnet">${tarif()}<span class="petit">${tr(DEBIT)}</span><button type="button" class="lien-bouton" data-carnet-arreter>${tr("Arrêter l'option")}</button></div>` : ""}`;
    boite.querySelector("#annee-carnet").onchange = e => { anneeVue = Number(e.target.value); dessiner(); };
    boite.querySelector("[data-carnet-activer]")?.addEventListener("click", () => choisir(true));
    boite.querySelector("[data-carnet-arreter]")?.addEventListener("click", () => choisir(false));
    boite.querySelector("[data-carnet-zip]").onclick = e => dossier(bilans, e.currentTarget);
    const champ = boite.querySelector("#cherche-carnet");
    const chercher = () => { let vus = 0; const q = filtre.toLowerCase().trim();
      boite.querySelectorAll("[data-fiche]").forEach(f => { const b = biens.find(x => x.id === f.dataset.fiche); f.hidden = !`${nomBien(b)} ${b.ville || ""}`.toLowerCase().includes(q); if (!f.hidden) vus++; });
      boite.querySelector("[data-aucun-carnet]").hidden = vus > 0 || !q; };
    if (champ) { champ.oninput = () => { filtre = champ.value; chercher(); }; if (filtre) chercher(); }
    boite.querySelectorAll("[data-fiche]").forEach(f => { const b = bilans.find(x => x.bien.id === f.dataset.fiche);
      const remplir = () => { const z = f.querySelector("[data-corps]"); if (!z.firstChild) fiche(z, b, actif); };
      if (f.open) remplir();
      f.ontoggle = () => { if (f.open) { ouverts.add(b.bien.id); remplir(); } else ouverts.delete(b.bien.id); }; });
  }

  function fiche(z, b, actif) {
    const auj = iso(new Date()), vide = t => `<p class="petit muet">${tr(t)}</p>`, dernier = b.menages[0];
    z.innerHTML = `<section><h3>${tr("État du logement")}</h3>
        ${dernier ? `<p class="petit">${tr("Dernier ménage terminé :")} <b>${jourFr(dernier.creneau)}</b>${dernier.jeton ? ` · <a href="#/demande/${encodeURIComponent(dernier.reference)}/${encodeURIComponent(dernier.jeton)}">${tr("Voir le compte rendu")}</a>` : ""}</p>` : vide("Aucun ménage terminé cette année.")}
        ${b.incidents.map(i => `<div class="ligne-carnet"><span><b>${esc(i.texte)}</b><small>${jourFr(i.date)}${i.montantC ? ` · ${euros(i.montantC)}` : ""}</small></span><span class="tampon ${i.statut === "RESOLU" ? "vert" : "spam"}">${tr(i.statut === "RESOLU" ? "Résolu" : "À régler")}</span></div>`).join("") || vide("Aucun incident noté cette année.")}</section>
      <section><h3>${tr("Dépenses")} · ${euros(b.totalC)}</h3>
        ${b.depenses.map(d => `<div class="ligne-carnet"><span><b>${esc(tr(d.libelle))}</b><small>${jourFr(d.jour)} · ${tr(CATEGORIES_CARNET[d.categorie])}${d.auto ? ` · ${esc(d.numero)}` : ""}</small></span><b class="montant">${euros(d.montantC)}</b>
          ${d.auto ? `<span class="tampon vert">${tr("Ajoutée automatiquement")}</span>` : `${d.piece ? `<button type="button" class="lien-bouton" data-voir="${esc(d.id)}">${tr("Voir la pièce")}</button>` : actif ? `<label class="lien-bouton joindre">${tr("Joindre la pièce")}<input type="file" accept="image/*,application/pdf" data-joindre="${esc(d.id)}"></label>` : `<span class="tampon spam">${tr("Pièce manquante")}</span>`}
            <button type="button" class="lien-bouton" data-retirer="${esc(d.id)}">${tr("Retirer")}</button>`}</div>`).join("") || vide("Aucune dépense notée cette année.")}
        ${actif ? `<form class="form-carnet" data-form="depense" novalidate><label class="champ">${tr("Libellé")}<input name="libelle" maxlength="160"></label>
          <label class="champ">${tr("Catégorie")}<select name="categorie">${Object.entries(CATEGORIES_CARNET).filter(([k]) => k !== "menage").map(([k, t]) => `<option value="${k}">${tr(t)}</option>`).join("")}</select></label>
          <label class="champ">${tr("Montant TTC (€)")}<input name="montant" inputmode="decimal" maxlength="12"></label><label class="champ">${tr("Date")}<input name="jour" type="date" value="${anneeVue === new Date().getFullYear() ? auj : `${anneeVue}-12-31`}"></label>
          <label class="champ large">${tr("Photo ou PDF de la pièce (facultatif, 2 Mo au plus)")}<input name="piece" type="file" accept="image/*,application/pdf"></label>
          <button class="bouton petit" type="submit">${tr("Ajouter la dépense")}</button><p class="erreur" role="alert"></p></form><p class="petit muet">${tr("N'ajoutez ni nom de voyageur ni pièce d'identité.")}</p>` : ""}</section>
      <section><h3>${tr("Entretien du logement")}</h3>
        ${b.entretiens.map(e => `<div class="ligne-carnet"><span><b>${esc(tr(e.libelle))}</b><small>${jourFr(e.jour)}</small></span><span class="tampon ${e.fait ? "vert" : e.jour < auj ? "spam" : ""}">${tr(e.fait ? "Fait" : e.jour < auj ? "En retard" : "À prévoir")}</span>
          ${actif && !e.fait ? `<button type="button" class="lien-bouton" data-fait="${esc(e.id)}">${tr("Marquer fait")}</button>` : ""}<button type="button" class="lien-bouton" data-retirer="${esc(e.id)}">${tr("Retirer")}</button></div>`).join("") || vide("Aucun entretien prévu.")}
        ${actif ? `${b.entretiens.length ? "" : `<button type="button" class="bouton secondaire petit" data-conseilles>${tr("Ajouter les 4 entretiens conseillés")}</button>`}
          <form class="form-carnet" data-form="entretien" novalidate><label class="champ">${tr("Entretien à prévoir")}<input name="libelle" maxlength="160"></label><label class="champ">${tr("Date")}<input name="jour" type="date" value="${auj}"></label>
          <button class="bouton petit" type="submit">${tr("Ajouter l'entretien")}</button><p class="erreur" role="alert"></p></form>` : ""}</section>
      <p><button type="button" class="bouton" data-bilan>${tr("Bilan PDF")} ${b.annee}</button></p>`;
    const ligne = x => lignes.find(l => String(l.id) === String(x));
    const ecrire = async f => { dire(""); try { const { error } = await f(); if (error) throw error; await recharger(); return true; } catch { dire(ERREUR); return false; } };
    const envoyer = async fichier => {
      const estPdf = fichier.type === "application/pdf";
      if (!estPdf && !fichier.type.startsWith("image/")) throw new Error("Choisissez une photo ou un PDF.");
      if (estPdf && fichier.size > MAX_PDF) throw new Error("Ce PDF dépasse 2 Mo.");
      const contenu = estPdf ? fichier : await photoPropre(fichier);
      if (!contenu) throw new Error("Cette photo ne peut pas être lue. Essayez en JPEG ou en PDF.");
      const chemin = `${moi}/${crypto.randomUUID()}.${estPdf ? "pdf" : "jpg"}`;
      const { error } = await supabase.storage.from(BUCKET).upload(chemin, contenu, { contentType: estPdf ? "application/pdf" : "image/jpeg" });
      if (error) throw new Error(ERREUR);
      return chemin;
    };
    const oublier = chemin => chemin && supabase.storage.from(BUCKET).remove([chemin]).catch(() => null);
    z.querySelector("[data-bilan]").onclick = e => pdf(b, e.currentTarget);
    z.querySelectorAll("[data-voir]").forEach(x => x.onclick = async () => { const w = window.open("", "_blank");
      const { data } = await supabase.storage.from(BUCKET).createSignedUrl(ligne(x.dataset.voir)?.justificatif, 300);
      if (data?.signedUrl && w) { w.opener = null; w.location.href = data.signedUrl; } else { w?.close(); dire(ERREUR); } });
    z.querySelectorAll("[data-joindre]").forEach(x => x.onchange = async () => { if (!x.files[0]) return; x.disabled = true; dire("Envoi de la pièce…"); let chemin = "";
      try { chemin = await envoyer(x.files[0]); } catch (e) { x.disabled = false; x.value = ""; dire(e.message); return; }
      if (!await ecrire(() => supabase.from("carnet_lignes").update({ justificatif: chemin }).eq("id", x.dataset.joindre))) { oublier(chemin); x.disabled = false; } });
    z.querySelectorAll("[data-retirer]").forEach(x => x.onclick = async () => { const l = ligne(x.dataset.retirer); if (!l || !confirm(tr("Retirer cette ligne et sa pièce ?"))) return;
      if (await ecrire(() => supabase.from("carnet_lignes").delete().eq("id", l.id))) oublier(l.justificatif); });
    z.querySelectorAll("[data-fait]").forEach(x => x.onclick = () => ecrire(() => supabase.from("carnet_lignes").update({ fait: true }).eq("id", x.dataset.fait)));
    const dansMois = m => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + m); return iso(d); };
    z.querySelector("[data-conseilles]")?.addEventListener("click", e => { e.currentTarget.disabled = true;
      ecrire(() => supabase.from("carnet_lignes").insert(ENTRETIENS_CONSEILLES.map(([libelle, m]) => ({ id: crypto.randomUUID(), bien_id: b.bien.id, genre: "entretien", jour: dansMois(m), libelle, fait: false })))); });
    z.querySelectorAll("form").forEach(f => f.onsubmit = async e => {
      e.preventDefault();
      const dep = f.dataset.form === "depense", err = f.querySelector(".erreur"), ch = f.elements, libelle = ch.libelle.value.trim(), jour = ch.jour.value, c = dep ? centimes(ch.montant.value) : 0;
      const faute = !libelle ? "Indiquez un libellé." : dep && c === null ? "Indiquez un montant valable, par exemple 39,90." : !/^20\d\d-\d\d-\d\d$/.test(jour) ? "Indiquez une date." : "";
      err.textContent = faute ? tr(faute) : ""; if (faute) return;
      const b2 = f.querySelector("[type=submit]"); b2.disabled = true; let chemin = "";
      if (dep && ch.piece.files[0]) { dire("Envoi de la pièce…"); try { chemin = await envoyer(ch.piece.files[0]); } catch (x) { err.textContent = tr(x.message); dire(""); b2.disabled = false; return; } }
      if (dep) anneeVue = Number(jour.slice(0, 4));
      const ok = await ecrire(() => supabase.from("carnet_lignes").insert({ id: crypto.randomUUID(), bien_id: b.bien.id, genre: f.dataset.form, jour, libelle, montant_c: c, categorie: dep ? ch.categorie.value : "", justificatif: chemin, fait: false }));
      if (!ok) { oublier(chemin); b2.disabled = false; }
    });
  }
  await recharger();
}

function styles() {
  if (document.getElementById("styles-carnet")) return;
  const s = document.createElement("style"); s.id = "styles-carnet";
  s.textContent = `.cadenas-carnet svg{width:14px;height:14px;vertical-align:-2px}
    .carnet-ferme{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:24px;align-items:center;padding:0;overflow:hidden}
    .carnet-ferme img{width:100%;height:100%;min-height:220px;object-fit:cover;display:block}.carnet-ferme .corps{padding:24px 24px 24px 0}.carnet-ferme h2{margin:10px 0 6px}.carnet-ferme .badge-formule svg{width:14px;height:14px;vertical-align:-2px}
    .carnet-ferme .boutons{display:flex;flex-wrap:wrap;gap:10px}.prix-carnet{display:flex;flex-direction:column;margin:10px 0 14px}.prix-carnet b{font-size:28px}.prix-carnet small{font-size:15px;font-weight:600}
    .points-carnet{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:12px;margin:14px 0}.points-carnet .carte{display:flex;flex-direction:column;gap:6px;margin:0}
    .barre-carnet{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin-bottom:10px}.barre-carnet .champ{margin:0}
    .liste-carnet{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;margin:14px 0}.fiche-carnet{margin:0}.fiche-carnet[hidden]{display:none}
    .fiche-carnet summary{display:flex;justify-content:space-between;align-items:center;gap:12px;cursor:pointer;min-height:44px}.fiche-carnet summary small,.ligne-carnet small{display:block;color:var(--texte2);font-weight:400}
    .fiche-carnet .tampon{white-space:nowrap;flex:none}.fiche-carnet section{margin-top:16px}.fiche-carnet h3{margin:0 0 6px;font-size:17px}
    .ligne-carnet{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;padding:9px 0;border-bottom:1px solid var(--separateur)}.ligne-carnet>span:first-child{flex:1 1 200px;min-width:0;overflow-wrap:anywhere}
    .ligne-carnet .montant{white-space:nowrap}.joindre{position:relative;cursor:pointer}.joindre input{position:absolute;inset:0;opacity:0;width:100%;cursor:pointer}.joindre:focus-within{outline:2px solid var(--primaire);outline-offset:2px}
    .form-carnet{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:10px;align-items:end;margin-top:12px}.form-carnet .champ{margin:0;min-width:0}.form-carnet .champ input,.form-carnet .champ select{width:100%;min-width:0}.form-carnet .large,.form-carnet .erreur{grid-column:1/-1;margin:0}
    .pied-carnet{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center}.pied-carnet .prix-carnet{margin:0}.pied-carnet>.petit{flex:1 1 240px}
    @media (max-width:640px){.carnet-ferme{grid-template-columns:minmax(0,1fr)}.carnet-ferme img{height:190px;min-height:0}.carnet-ferme .corps{padding:0 18px 20px}}`;
  document.head.appendChild(s);
}
