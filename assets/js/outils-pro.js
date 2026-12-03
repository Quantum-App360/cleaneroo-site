// Outils avancés des conciergeries et des SCI (03/12/2026, demande de Michael : « des outils qui bluffent »).
// Conciergerie : prévision 30 jours, contrôle photo par l'IA (écarts à vérifier avant l'arrivée), score qualité par logement,
//   relevés propriétaires partagés automatiquement chaque mois.
// SCI : comparaison IA entrée / sortie de locataire (fonction biens-ia, jamais de montant), QR code dans le hall (page publique
//   #/signaler/<jeton>, fonction signalement-resident), carnet d'entretien de chaque bien (PDF), coût par bien sur l'année (CSV).
// Base : outils/base-outils-pro.sql. Les fonctions de calcul sont pures et testées (tests.html). À reporter dans l'appli.
import { supabase } from "./donnees.js";
import { REGLES, euros, cleaneursRotation } from "./regles.js";
import { rubrique } from "./catalogue.js";
import { releveProprietaire } from "./conciergerie.js";
import { tr, traduire, LOCALE } from "./langue.js";
import { icone } from "./icones.js";
import { esc } from "./commun.js";

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const jourDe = s => { const [a, m, j] = s.split("-").map(Number); return new Date(a, m - 1, j); };
const memeAdresse = (d, l) => (d.rue || "").trim().toLowerCase() === (l.rue || "").trim().toLowerCase() && (d.code_postal || d.codePostal) === l.codePostal;
/** Le ménage concerne-t-il ce bien ? (logement choisi à la réservation, sinon même adresse) */
export const duBien = (d, b) => d.details?.logementId ? d.details.logementId === b.id : memeAdresse(d, b);
const actif = d => d.statut !== "ANNULEE";
const passe = d => ["SUR_PLACE", "EN_COURS", "A_VALIDER", "TERMINEE"].includes(d.statut);

/* ------------------------------------------------------------------ Calculs (fonctions pures, testées) */

/** Prévision jour par jour : départs, ménages prévus, à programmer, temps et Cleaneurs nécessaires, jour chargé. */
export function previsionPro({ biens, sejours, demandes, jours = REGLES.PREVISION_PRO_JOURS, aujourdhui = new Date() }) {
  const auj = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate());
  const duree = b => { const d = demandes.filter(x => actif(x) && duBien(x, b) && x.duree_min).sort((x, y) => String(y.creneau).localeCompare(String(x.creneau)))[0];
    return d ? d.duree_min : REGLES.MINUTES_MENAGE_LOCATION_DEFAUT; };
  return Array.from({ length: jours }, (_, i) => {
    const jour = iso(new Date(auj.getFullYear(), auj.getMonth(), auj.getDate() + i));
    const departs = biens.filter(b => sejours.some(s => s.bienId === b.id && s.fin === jour));
    const menages = biens.filter(b => demandes.some(d => actif(d) && d.creneau && d.creneau.slice(0, 10) === jour && duBien(d, b)));
    const aFaire = [...new Set([...departs, ...menages])];
    const minutes = aFaire.reduce((m, b) => m + duree(b), 0);
    return { jour, departs: departs.length, menages: menages.length, aProgrammer: departs.filter(b => !menages.includes(b)).length,
      minutes, cleaneurs: minutes ? cleaneursRotation(minutes) : 0, charge: departs.length >= REGLES.JOUR_CHARGE_DEPARTS };
  });
}

/** Score qualité d'un logement sur les derniers jours : 100 moins des points par écart IA, retard, avis bas, incident, signalement. */
export function scoreQualite({ bien, demandes, controles = [], signalements = [], avis = [], aujourdhui = new Date() }) {
  const depuis = iso(new Date(aujourdhui.getTime() - REGLES.SCORE_QUALITE_JOURS * 864e5));
  const ds = demandes.filter(d => passe(d) && d.creneau && d.creneau.slice(0, 10) >= depuis && duBien(d, bien));
  const refs = new Set(ds.map(d => d.reference));
  const P = REGLES.SCORE_QUALITE_POIDS;
  const cs = controles.filter(c => refs.has(c.reference));
  const ecartsIA = cs.filter(c => c.ia_statut === "ecart" && !c.justification).length;
  const retards = ds.filter(d => Number(d.etapes?.retard?.minutes) > 0).length;
  const notes = avis.filter(a => refs.has(a.reference)).map(a => Number(a.note)).filter(n => n > 0);
  const avisBas = notes.filter(n => n <= 3).length;
  const sig = signalements.filter(s => refs.has(s.reference)).length;
  const incidents = (Array.isArray(bien.incidents) ? bien.incidents : []).filter(i => i.statut !== "RESOLU").length;
  const score = Math.max(0, Math.min(100, 100 - P.ecartIA * ecartsIA - P.retard * retards - P.avisBas * avisBas - P.incident * incidents - P.signalement * sig));
  const [s1, s2] = REGLES.SCORE_QUALITE_SEUILS;
  return { score, menages: ds.length, niveau: !ds.length ? "inconnu" : score >= s1 ? "excellent" : score >= s2 ? "surveiller" : "revoir",
    ecartsIA, piecesControlees: cs.length, retards, avisBas, note: notes.length ? Math.round(10 * notes.reduce((a, b) => a + b, 0) / notes.length) / 10 : null,
    signalements: sig, incidents };
}

/** Coût des ménages par bien et par mois sur une année (centimes). */
export function coutParBien({ biens, demandes, annee }) {
  return biens.map(b => {
    const mois = Array(12).fill(0);
    demandes.filter(d => actif(d) && d.creneau && Number(d.creneau.slice(0, 4)) === annee && duBien(d, b))
      .forEach(d => { mois[Number(d.creneau.slice(5, 7)) - 1] += d.estimation_c || 0; });
    return { bien: b, mois, totalC: mois.reduce((a, c) => a + c, 0) };
  });
}

/** Carnet d'entretien d'un bien : chaque passage réalisé, du plus récent au plus ancien. */
export function carnetEntretien({ bien, demandes, controles = [], signalements = [] }) {
  return demandes.filter(d => passe(d) && d.creneau && duBien(d, bien)).sort((a, b) => b.creneau.localeCompare(a.creneau)).map(d => {
    const cs = controles.filter(c => c.reference === d.reference);
    return { reference: d.reference, jour: d.creneau.slice(0, 10), prestation: rubrique(d.rubrique_id)?.nom || d.rubrique_id, statut: d.statut,
      pieces: cs.length, photos: cs.filter(c => c.photo_apres).length, ecartsIA: cs.filter(c => c.ia_statut === "ecart" && !c.justification).length,
      signalements: signalements.filter(s => s.reference === d.reference).length };
  });
}

/** Mois dont les relevés automatiques restent à partager (le mois précédent), ou null. */
export function relevesAutoAFaire({ actif: on, dernierMois, aujourdhui = new Date() }) {
  if (!on) return null;
  const mois = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth() - 1, 1);
  return dernierMois && dernierMois >= iso(mois) ? null : mois;
}

/* ------------------------------------------------------------------ Écrans */

const NIVEAUX = { excellent: ["Excellent", "ok"], surveiller: ["À surveiller", "attention"], revoir: ["À revoir", "alerte"], inconnu: ["Pas encore de ménage", "muet"] };
const nomMoisDe = d => d.toLocaleDateString(LOCALE, { month: "long", year: "numeric" });
const telecharger = (nom, contenu, type) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([contenu], { type })); a.download = nom; a.click(); };
const csv = lignes => "﻿" + lignes.map(l => l.map(v => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\r\n");
function imprimer(titre, corps) {
  const w = window.open("", "_blank"); if (!w) return;
  w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(titre)}</title><style>body{font-family:system-ui,sans-serif;padding:24px;color:#14232E}
    table{border-collapse:collapse;width:100%;font-size:13px}th,td{border-bottom:1px solid #dde5e7;padding:6px;text-align:left}h1{font-size:20px}</style>
    <h1>${esc(titre)}</h1>${corps}<p><small>Cleaneroo · cleaneroo.fr</small></p><script>print()<\/script>`);
  w.document.close();
}

/** Section « Outils avancés » de l'espace Conciergerie (conciergeries et SCI). */
export async function blocOutilsPro(boite, { biens, sejours, demandes, nomBien, societe = "" }) {
  if (!boite) return;
  const refs = demandes.filter(d => d.reference).map(d => d.reference);
  const lire = (t, col) => refs.length ? supabase.from(t).select(col).in("reference", refs.slice(0, 300)).then(r => r.data || [], () => []) : Promise.resolve([]);
  const [controles, signalements, avis] = await Promise.all([
    lire("controles_pieces", "reference, piece_id, nom, ia_statut, ia_resultat, justification, photo_apres"),
    lire("signalements_arrivee", "reference, type, texte, cree_le"),
    lire("avis", "reference, note")]);
  if (!boite.isConnected) return;
  const ctx = { biens, sejours, demandes, nomBien, societe, controles, signalements, avis };
  boite.classList.add("outils-pro");   // icônes au style de la page Conciergeries et SCI (tuile sombre, trait doré)
  boite.innerHTML = `
    <div class="carte outil-pro" id="op-prevision"></div>
    <div class="carte outil-pro" id="op-ia"></div>
    <div class="carte outil-pro" id="op-qualite"></div>
    <div class="carte outil-pro" id="op-releves"></div>
    <div class="carte outil-pro" id="op-locataire"></div>
    <div class="carte outil-pro" id="op-qr"></div>
    <div class="carte outil-pro" id="op-carnet"></div>
    <div class="carte outil-pro" id="op-cout"></div>`;
  prevision(boite.querySelector("#op-prevision"), ctx);
  controleIA(boite.querySelector("#op-ia"), ctx);
  qualite(boite.querySelector("#op-qualite"), ctx);
  relevesAuto(boite.querySelector("#op-releves"), ctx);
  locataire(boite.querySelector("#op-locataire"), ctx);
  qrResidents(boite.querySelector("#op-qr"), ctx);
  carnet(boite.querySelector("#op-carnet"), ctx);
  cout(boite.querySelector("#op-cout"), ctx);
}

const entete = (ic, titre, texte) => `<div class="op-entete">${icone(ic, { tuile: true })}<div><h3>${tr(titre)}</h3><p class="petit">${tr(texte)}</p></div></div>`;
const choixBien = (biens, nomBien, attr) => `<select ${attr} aria-label="${esc(tr("Bien"))}">${biens.map(b => `<option value="${esc(b.id)}">${esc(nomBien(b))}</option>`).join("")}</select>`;

function prevision(z, { biens, sejours, demandes }) {
  const p = previsionPro({ biens, sejours, demandes });
  const max = Math.max(1, ...p.map(x => x.departs + x.menages));
  const charges = p.filter(x => x.charge);
  z.innerHTML = `${entete("calendrier", "Prévision 30 jours", "Lue dans vos calendriers Airbnb et Booking : départs, ménages et Cleaneurs nécessaires, jour par jour.")}
    <div class="op-barres" role="img" aria-label="${esc(tr("Prévision 30 jours"))}">${p.map(x => `<div class="op-barre${x.charge ? " charge" : ""}" title="${esc(`${x.jour} · ${x.departs} ${tr("départs")} · ${x.cleaneurs} Cleaneurs`)}">
      <i style="height:${Math.round(100 * Math.max(x.departs, x.menages) / max)}%"></i><small>${jourDe(x.jour).getDate()}</small></div>`).join("")}</div>
    <div class="tuiles-chiffres tuiles-conciergerie">
      <div class="tuile-chiffre"><b>${p.reduce((a, x) => a + x.departs, 0)}</b><span>${tr("Départs")}</span></div>
      <div class="tuile-chiffre alerte"><b>${p.reduce((a, x) => a + x.aProgrammer, 0)}</b><span>${tr("Ménages à programmer")}</span></div>
      <div class="tuile-chiffre"><b>${Math.max(0, ...p.map(x => x.cleaneurs))}</b><span>${tr("Cleaneurs le jour le plus chargé")}</span></div>
      <div class="tuile-chiffre"><b>${charges.length}</b><span>${tr("Jours chargés")}</span></div></div>
    ${charges.length ? `<p class="petit">${tr("Jours chargés")} : ${charges.slice(0, 8).map(x => `<b>${jourDe(x.jour).toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short" })}</b> (${x.departs})`).join(", ")}</p>` : ""}`;
  traduire(z);
}

function controleIA(z, { biens, demandes, controles, nomBien }) {
  const depuis = iso(new Date(Date.now() - 7 * 864e5));
  const lignes = demandes.filter(d => passe(d) && d.creneau && d.creneau.slice(0, 10) >= depuis).flatMap(d => {
    const b = biens.find(x => duBien(d, x)); if (!b) return [];
    return controles.filter(c => c.reference === d.reference && c.ia_statut === "ecart" && !c.justification).map(c => ({ d, b, c }));
  });
  const ok = controles.filter(c => c.ia_statut === "ok").length;
  z.innerHTML = `${entete("photo", "Contrôle photo par l'IA", "Chaque pièce photographiée en fin de ménage est vérifiée par l'IA, avec vos photos témoins comme référence. Voici ce qu'il faut regarder avant l'arrivée du voyageur.")}
    ${lignes.length ? lignes.map(({ d, b, c }) => `<div class="pro-ligne"><b>${esc(nomBien(b))} · ${esc(tr(c.nom || c.piece_id))}</b>
      <span class="petit">${esc(c.ia_resultat?.[`resume_${(LOCALE || "fr").slice(0, 2)}`] || c.ia_resultat?.resume_fr || tr("Écart repéré par l'IA"))} · ${jourDe(d.creneau.slice(0, 10)).toLocaleDateString(LOCALE)}</span>
      <a class="pro-etat attention" href="#/demande/${esc(d.reference)}/${esc(d.jeton)}">${tr("Voir")}</a></div>`).join("")
      : `<p class="petit">${icone("termine")} ${tr("Aucun écart à vérifier sur les 7 derniers jours.")}${ok ? ` ${ok} ${tr("pièces contrôlées sans écart.")}` : ""}</p>`}
    <p class="petit muet">${tr("Ajoutez des photos témoins dans la fiche de chaque logement : l'IA vérifie alors que tout est à sa place (serviettes, coussins, tapis de bain).")}</p>`;
  traduire(z);
}

function qualite(z, { biens, demandes, controles, signalements, avis, nomBien }) {
  const l = biens.map(b => ({ b, ...scoreQualite({ bien: b, demandes, controles, signalements, avis }) })).sort((a, b) => (a.niveau === "inconnu") - (b.niveau === "inconnu") || a.score - b.score);
  z.innerHTML = `${entete("avis", "Score qualité par logement", `${tr("Sur les")} ${REGLES.SCORE_QUALITE_JOURS} ${tr("derniers jours : contrôles IA, retards, avis, incidents et signalements. Les logements à revoir d'abord.")}`)}
    ${l.length ? l.map(x => { const [lib, cl] = NIVEAUX[x.niveau]; return `<div class="pro-ligne"><b>${esc(nomBien(x.b))}</b>
      <span class="petit">${x.menages} ${tr("ménages")} · ${x.ecartsIA} ${tr("écarts IA")} · ${x.retards} ${tr("retards")} · ${x.note ? `${tr("note")} ${String(x.note).replace(".", ",")}/5` : tr("pas d'avis")} · ${x.incidents} ${tr("incidents ouverts")}</span>
      <span class="pro-etat ${cl}">${x.niveau === "inconnu" ? tr(lib) : `${x.score} · ${tr(lib)}`}</span></div>`; }).join("") : `<p class="petit muet">${tr("Ajoutez vos biens pour voir leur score.")}</p>`}`;
  traduire(z);
}

async function relevesAuto(z, { biens, sejours, demandes, nomBien, societe }) {
  const { data: p } = await supabase.from("profils").select("releves_auto, releves_auto_mois").maybeSingle().then(r => r, () => ({ data: null }));
  const { data: eq } = await supabase.rpc("mon_equipe").then(r => r, () => ({ data: null }));
  const proprios = (eq || []).filter(m => m.role === "PROPRIETAIRE" && m.statut === "ACTIF");
  const dessiner = (etat = "") => {
    z.innerHTML = `${entete("document", "Relevés propriétaires automatiques", "Chaque mois, le relevé de chaque propriétaire part tout seul : nuits, ménages et incidents du mois précédent, dans son espace, avec une notification.")}
      <label class="op-interrupteur"><input type="checkbox" data-releves-auto ${p?.releves_auto ? "checked" : ""}> <span>${tr("Partager automatiquement chaque mois")}</span></label>
      <p class="petit">${proprios.length ? `${proprios.length} ${tr(proprios.length > 1 ? "propriétaires invités" : "propriétaire invité")}.` : tr("Invitez vos propriétaires dans « Équipe et propriétaires » : ils recevront leur relevé.")}
        ${p?.releves_auto_mois ? ` ${tr("Dernier envoi")} : ${nomMoisDe(jourDe(p.releves_auto_mois))}.` : ""}</p><p class="petit" data-releves-etat>${etat}</p>`;
    traduire(z);
    z.querySelector("[data-releves-auto]").onchange = async ev => {
      await supabase.rpc("regler_releves_auto", { p_actif: ev.target.checked }); if (p) p.releves_auto = ev.target.checked; envoyer();
    };
  };
  const envoyer = async () => {
    const mois = relevesAutoAFaire({ actif: p?.releves_auto, dernierMois: p?.releves_auto_mois });
    if (!mois || !proprios.length) return;
    const nomMois = nomMoisDe(mois);
    let n = 0;
    for (const m of proprios) {
      const r = releveProprietaire({ biens: biens.filter(b => (m.biens || []).includes(b.id)), mois, sejours, demandes, nomBien });
      const { data } = await supabase.rpc("publier_releve", { p_membre: m.id, p_mois: iso(mois), p_donnees: { ...r, conciergerie: societe, nomMois } });
      if (data === "ok") n++;
    }
    if (n) { await supabase.rpc("marquer_releves_auto", { p_mois: iso(mois) }); p.releves_auto_mois = iso(mois);
      dessiner(`${tr("Relevés de")} ${nomMois} ${tr("partagés")} : ${n}.`); }
  };
  dessiner(); envoyer();
}

function locataire(z, { biens, demandes, nomBien }) {
  const dessiner = bienId => {
    const b = biens.find(x => x.id === bienId) || biens[0];
    const ds = b ? demandes.filter(d => passe(d) && d.creneau && duBien(d, b)).sort((x, y) => x.creneau.localeCompare(y.creneau)) : [];
    const opt = (d, sel) => `<option value="${esc(d.reference)}"${sel ? " selected" : ""}>${jourDe(d.creneau.slice(0, 10)).toLocaleDateString(LOCALE)} · ${esc(tr(rubrique(d.rubrique_id)?.nom || d.rubrique_id))}</option>`;
    z.innerHTML = `${entete("instantane", "Entrée et sortie de locataire, comparées par l'IA", "Choisissez le ménage d'entrée et le ménage de sortie : l'IA compare les photos pièce par pièce et liste ce qui a changé. Elle ne fixe jamais de montant : la décision vous revient.")}
      ${biens.length ? `<div class="op-choix">${choixBien(biens, nomBien, "data-loc-bien")}
        ${ds.length >= 2 ? `<label class="champ">${tr("Ménage d'entrée")}<select data-loc-entree>${ds.map((d, i) => opt(d, i === 0)).join("")}</select></label>
          <label class="champ">${tr("Ménage de sortie")}<select data-loc-sortie>${ds.map((d, i) => opt(d, i === ds.length - 1)).join("")}</select></label>
          <button type="button" class="bouton" data-loc-comparer>${tr("Comparer avec l'IA")}</button>` : `<p class="petit muet">${tr("Il faut au moins deux ménages réalisés avec photos sur ce bien (entrée puis sortie).")}</p>`}</div>
        <div data-loc-resultat></div>` : `<p class="petit muet">${tr("Ajoutez vos biens pour comparer.")}</p>`}`;
    traduire(z);
    const sb = z.querySelector("[data-loc-bien]"); if (sb) { sb.value = b.id; sb.onchange = () => dessiner(sb.value); }
    const bt = z.querySelector("[data-loc-comparer]"); if (!bt) return;
    bt.onclick = async () => {
      const res = z.querySelector("[data-loc-resultat]"), entree = z.querySelector("[data-loc-entree]").value, sortie = z.querySelector("[data-loc-sortie]").value;
      if (entree === sortie) { res.innerHTML = `<p class="erreur">${tr("Choisissez deux ménages différents.")}</p>`; return; }
      bt.disabled = true; res.innerHTML = `<p class="petit">${tr("L'IA compare les photos…")}</p>`;
      const { data, error } = await supabase.functions.invoke("biens-ia", { body: { action: "locataire", bien: b.id, entree, sortie } });
      bt.disabled = false;
      const lg = (LOCALE || "fr").slice(0, 2), r = data?.resultat;
      if (error || !data || !r) {
        res.innerHTML = `<p class="petit">${tr(data?.statut === "sans_photos" ? "Pas de photos de pièces communes aux deux ménages : impossible de comparer." : "Le service est momentanément indisponible. Réessayez dans quelques minutes.")}</p>`;
      } else {
        res.innerHTML = `<div class="pro-ligne"><b>${tr(r.verdict === "ok" ? "Aucune différence nette" : "Différences repérées")}</b><span class="petit">${esc(r[`resume_${lg}`] || r.resume_fr)}</span></div>
          ${(r.pieces || []).filter(x => (x[`differences_${lg}`] || x.differences_fr || []).length).map(x => `<div class="pro-ligne"><b>${esc(x.piece)}</b>
            <span class="petit">${(x[`differences_${lg}`] || x.differences_fr).map(esc).join(" · ")}</span></div>`).join("")}
          <p class="petit muet">${tr("L'IA ne fixe jamais de montant ni de retenue sur le dépôt de garantie.")}</p>`;
      }
      traduire(res);
    };
  };
  dessiner(biens[0]?.id);
}

async function qrResidents(z, { biens, nomBien }) {
  const { data: sigs } = await supabase.from("signalements_residents").select("*").order("cree_le", { ascending: false }).limit(50).then(r => r, () => ({ data: [] }));
  const CAT = { proprete: "Propreté", eclairage: "Éclairage", fuite: "Fuite", casse: "Casse", poubelles: "Poubelles", autre: "Autre" };
  const dessiner = () => {
    const ouverts = (sigs || []).filter(s => s.statut === "OUVERT");
    z.innerHTML = `${entete("qr", "QR code dans le hall", "Affichez le QR code dans le hall : les résidents signalent un problème (propreté, éclairage, fuite) avec une photo, sans compte. Vous êtes prévenu tout de suite.")}
      ${biens.length ? `<div class="op-choix">${choixBien(biens, nomBien, "data-qr-bien")}<button type="button" class="bouton secondaire" data-qr-afficher>${tr("Afficher le QR code")}</button></div><div data-qr-zone></div>` : ""}
      <h4>${tr("Signalements des résidents")} (${ouverts.length})</h4>
      ${ouverts.length ? ouverts.map(s => `<div class="pro-ligne"><b>${esc(nomBien(biens.find(b => b.id === s.bien_id) || {}))} · ${tr(CAT[s.categorie] || "Autre")}</b>
        <span class="petit">${esc(s.texte)} · ${new Date(s.cree_le).toLocaleDateString(LOCALE)}${s.photo ? ` · <button type="button" class="lien-bouton" data-qr-photo="${esc(s.photo)}">${tr("Photo")}</button>` : ""}</span>
        <button type="button" class="pro-etat ok" data-qr-traite="${esc(s.id)}">${tr("Traité")}</button></div>`).join("") : `<p class="petit muet">${tr("Aucun signalement en attente.")}</p>`}`;
    traduire(z);
    z.querySelector("[data-qr-afficher]")?.addEventListener("click", async () => {
      const bienId = z.querySelector("[data-qr-bien]").value, zone = z.querySelector("[data-qr-zone]");
      const { data: jeton } = await supabase.rpc("qr_resident", { p_bien: bienId });
      if (!jeton) { zone.innerHTML = `<p class="erreur">${tr("Le service est momentanément indisponible. Réessayez dans quelques minutes.")}</p>`; return; }
      const { qrSvg } = await import("./qr.js");
      const lien = `${location.origin}/#/signaler/${jeton}`, nom = nomBien(biens.find(b => b.id === bienId) || {});
      zone.innerHTML = `<div class="op-qr">${qrSvg(lien, 180)}<div><p class="petit">${esc(lien)}</p><button type="button" class="bouton" data-qr-imprimer>${tr("Imprimer l'affiche")}</button></div></div>`;
      traduire(zone);
      zone.querySelector("[data-qr-imprimer]").onclick = () => imprimer(nom, `<div style="text-align:center"><h2>${esc(tr("Un problème dans l'immeuble ?"))}</h2>
        <p>${esc(tr("Scannez ce QR code avec votre téléphone : propreté, éclairage, fuite, poubelles. Sans compte, en une minute."))}</p>${qrSvg(lien, 320)}<p>${esc(nom)}</p></div>`);
    });
    z.querySelectorAll("[data-qr-traite]").forEach(b => b.onclick = async () => {
      await supabase.rpc("traiter_signalement_resident", { p_id: b.dataset.qrTraite });
      const s = sigs.find(x => x.id === b.dataset.qrTraite); if (s) s.statut = "TRAITE"; dessiner();
    });
    z.querySelectorAll("[data-qr-photo]").forEach(b => b.onclick = async () => {
      const { data } = await supabase.storage.from("photos-residents").createSignedUrl(b.dataset.qrPhoto, 3600);
      if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
    });
  };
  dessiner();
}

function carnet(z, { biens, demandes, controles, signalements, nomBien }) {
  const dessiner = bienId => {
    const b = biens.find(x => x.id === bienId) || biens[0];
    const l = b ? carnetEntretien({ bien: b, demandes, controles, signalements }) : [];
    const ligne = x => `${jourDe(x.jour).toLocaleDateString(LOCALE)} · ${tr(x.prestation)} · ${x.photos} ${tr("photos")}${x.ecartsIA ? ` · ${x.ecartsIA} ${tr("écarts IA")}` : ""}${x.signalements ? ` · ${x.signalements} ${tr("signalements")}` : ""}`;
    z.innerHTML = `${entete("document", "Carnet d'entretien", "L'historique daté et photographié de chaque passage, bien par bien : à présenter en assemblée, à un locataire ou à un acheteur.")}
      ${biens.length ? `<div class="op-choix">${choixBien(biens, nomBien, "data-carnet-bien")}<button type="button" class="bouton secondaire" data-carnet-pdf ${l.length ? "" : "disabled"}>${tr("Carnet à imprimer (PDF)")}</button></div>
        ${l.length ? l.slice(0, 8).map(x => `<div class="pro-ligne"><b>${jourDe(x.jour).toLocaleDateString(LOCALE, { day: "numeric", month: "long", year: "numeric" })}</b><span class="petit">${esc(ligne(x))}</span></div>`).join("")
          : `<p class="petit muet">${tr("Aucun passage réalisé sur ce bien pour l'instant.")}</p>`}` : ""}`;
    traduire(z);
    const sb = z.querySelector("[data-carnet-bien]"); if (sb) { sb.value = b.id; sb.onchange = () => dessiner(sb.value); }
    const pdf = z.querySelector("[data-carnet-pdf]");
    if (pdf) pdf.onclick = () => imprimer(`${tr("Carnet d'entretien")} · ${nomBien(b)}`, `<p>${esc(`${b.rue || ""}, ${b.codePostal || ""} ${b.ville || ""}`)}</p>
      <table><tr><th>${esc(tr("Date"))}</th><th>${esc(tr("Prestation"))}</th><th>${esc(tr("Photos"))}</th><th>${esc(tr("Écarts IA"))}</th><th>${esc(tr("Signalements"))}</th><th>${esc(tr("Référence"))}</th></tr>
      ${l.map(x => `<tr><td>${jourDe(x.jour).toLocaleDateString(LOCALE)}</td><td>${esc(tr(x.prestation))}</td><td>${x.photos}</td><td>${x.ecartsIA}</td><td>${x.signalements}</td><td>${esc(x.reference)}</td></tr>`).join("")}</table>`);
  };
  dessiner(biens[0]?.id);
}

function cout(z, { biens, demandes, nomBien }) {
  let annee = new Date().getFullYear();
  const dessiner = () => {
    const l = coutParBien({ biens, demandes, annee }), total = l.reduce((a, x) => a + x.totalC, 0);
    const mois = Array.from({ length: 12 }, (_, i) => new Date(annee, i, 1).toLocaleDateString(LOCALE, { month: "short" }));
    z.innerHTML = `${entete("paiement", "Coût par bien sur l'année", "Les dépenses de ménage de chaque bien, mois par mois, prêtes pour la comptabilité de votre SCI.")}
      <div class="entete-rapport"><button type="button" class="lien-bouton" data-an="-1" aria-label="${esc(tr("Année précédente"))}">‹</button><b>${annee}</b>
        <button type="button" class="lien-bouton" data-an="1" aria-label="${esc(tr("Année suivante"))}">›</button><span class="espace"></span>
        <button type="button" class="bouton secondaire petit" data-cout-csv>${tr("Exporter (Excel)")}</button></div>
      <div class="op-tableau"><table><tr><th>${tr("Bien")}</th>${mois.map(m => `<th>${esc(m)}</th>`).join("")}<th>${tr("Total")}</th></tr>
        ${l.map(x => `<tr><td>${esc(nomBien(x.bien))}</td>${x.mois.map(c => `<td>${c ? euros(c) : "—"}</td>`).join("")}<td><b>${euros(x.totalC)}</b></td></tr>`).join("")}
        <tr><th>${tr("Total")}</th>${mois.map((_, i) => `<th>${euros(l.reduce((a, x) => a + x.mois[i], 0))}</th>`).join("")}<th>${euros(total)}</th></tr></table></div>
      <p class="petit muet">${tr("Au prix de chaque réservation, ménages annulés exclus.")}</p>`;
    traduire(z);
    z.querySelectorAll("[data-an]").forEach(b => b.onclick = () => { annee += Number(b.dataset.an); dessiner(); });
    z.querySelector("[data-cout-csv]").onclick = () => telecharger(`cleaneroo-cout-par-bien-${annee}.csv`,
      csv([["bien", "adresse", ...Array.from({ length: 12 }, (_, i) => `${annee}-${String(i + 1).padStart(2, "0")}`), "total_eur"],
        ...l.map(x => [nomBien(x.bien), `${x.bien.rue || ""}, ${x.bien.codePostal || ""} ${x.bien.ville || ""}`, ...x.mois.map(c => (c / 100).toFixed(2).replace(".", ",")), (x.totalC / 100).toFixed(2).replace(".", ",")])]),
      "text/csv;charset=utf-8");
  };
  dessiner();
}

/* ------------------------------------------------------------------ Page publique du QR code (#/signaler/<jeton>) */
export async function pageSignalerResident(vue, jeton) {
  const CATS = [["proprete", "Propreté"], ["eclairage", "Éclairage"], ["fuite", "Fuite"], ["casse", "Casse"], ["poubelles", "Poubelles"], ["autre", "Autre"]];
  const { data } = await supabase.functions.invoke("signalement-resident", { body: { action: "info", jeton } }).catch(() => ({ data: null }));
  if (!data?.statut) {
    vue.innerHTML = `<section class="bloc"><div class="conteneur etroit"><div class="carte"><h1>${tr("QR code introuvable")}</h1><p>${tr("Ce QR code n'est plus valable. Prévenez le gestionnaire de l'immeuble.")}</p></div></div></section>`;
    traduire(vue); return;
  }
  vue.innerHTML = `<section class="bloc"><div class="conteneur etroit"><div class="carte">
    <span class="surtitre">${tr("Signaler un problème")}</span><h1>${esc(data.nom || tr("Votre immeuble"))}</h1>${data.ville ? `<p class="petit">${esc(data.ville)}</p>` : ""}
    <form id="form-resident" novalidate>
      <div class="ht-puces" role="radiogroup">${CATS.map(([id, nom], i) => `<label><input type="radio" name="categorie" value="${id}"${i ? "" : " checked"}> ${tr(nom)}</label>`).join("")}</div>
      <label class="champ">${tr("Que se passe-t-il ?")}<textarea name="texte" maxlength="600" required rows="3"></textarea></label>
      <label class="champ">${tr("Photo (facultative)")}<input name="photo" type="file" accept="image/*" capture="environment"></label>
      <p class="erreur" data-erreur></p><button class="bouton plein" type="submit">${tr("Envoyer")}</button></form>
    <p class="petit muet">${tr("Aucun compte demandé. Votre message est transmis au gestionnaire de l'immeuble.")}</p></div></div></section>`;
  traduire(vue);
  const f = vue.querySelector("#form-resident");
  f.onsubmit = async ev => {
    ev.preventDefault();
    const texte = f.texte.value.trim(), err = vue.querySelector("[data-erreur]");
    if (texte.length < 2) { err.textContent = tr("Décrivez le problème en quelques mots."); return; }
    f.querySelector("button").disabled = true;
    let photo = null;
    if (f.photo.files[0]) { const { reduirePhoto } = await import("./donnees.js"); const blob = await reduirePhoto(f.photo.files[0], 1280, 0.7);
      photo = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); }); }
    const { data: r } = await supabase.functions.invoke("signalement-resident", { body: { action: "signaler", jeton, categorie: f.categorie.value, texte, photo } }).catch(() => ({ data: null }));
    if (r?.statut === "ok") { f.outerHTML = `<p class="ok">${icone("termine")} ${tr("Merci : votre signalement a bien été transmis au gestionnaire.")}</p>`; traduire(vue); }
    else { f.querySelector("button").disabled = false; err.textContent = tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."); }
  };
}
