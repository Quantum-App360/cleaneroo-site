// Recrutement des Cleaners par territoire (26/12/2026, validé par Michael) : #/recrutement/<île> et #/ambassadeur.
// Une page par île, avec sa photo, ses villes et ses missions ; chaque publicité y mène avec son réseau (?via=facebook), jamais un nom.
// Le programme Ambassadeur ne s'affiche que si sa base est installée (outils/base-recrutement.sql) : rien n'est promis avant.
import { supabase, session } from "./donnees.js";
import { tr, traduire, langue } from "./langue.js";
import { esc } from "./commun.js";
import { icone } from "./icones.js";
import { stylesOutreMer, BESOINS, INFOS } from "./outre-mer.js";
import { ILES, REGIONS, PLACES, nomTerritoire, estIle, lienParrain } from "./territoires-recrutement.js";
import { codeParrainMemorise } from "./parrainage.js";

const IMG = "assets/img/";
const INSCRIPTION = "#/devenir-cleaneur/inscription/independant";

function styles() {
  stylesOutreMer();
  if (document.getElementById("styles-recrutement")) return;
  const s = document.createElement("style"); s.id = "styles-recrutement";
  s.textContent = `.rc-podium{list-style:none;padding:0;margin:10px 0;display:grid;gap:6px}.rc-podium li{display:flex;gap:10px;align-items:baseline;padding:8px 12px;border-radius:12px;background:rgba(13,200,141,.08)}.rc-podium li.moi{background:rgba(13,200,141,.22)}.rc-podium em{font-style:normal;font-weight:700;margin-left:auto}

  .rc-or{--menthe:#F5C451;--turq:#C79A2B}.rc-or .ss-btn{background:linear-gradient(120deg,#F5C451,#F8E3A8)}
  .rc-titre em{font-style:normal;display:block;padding-bottom:.12em;background:linear-gradient(90deg,var(--menthe),var(--bleu));-webkit-background-clip:text;background-clip:text;color:transparent}.rc-or .rc-titre em{background:linear-gradient(90deg,#F5C451,#F8E3A8);-webkit-background-clip:text;background-clip:text}
  .rc-atouts{list-style:none;margin:22px 0 0;padding:0;display:grid;gap:10px;font-size:17px;font-weight:700}.rc-atouts li{display:flex;gap:10px;align-items:center}.rc-atouts svg{color:var(--menthe)}
  .rc-etapes{list-style:none;counter-reset:e;margin:24px 0 0;padding:0;display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
  .rc-etapes li{counter-increment:e;padding:20px;border-radius:22px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.12)}
  .rc-etapes li::before{content:counter(e);display:grid;place-items:center;width:38px;height:38px;border-radius:50%;background:var(--menthe);color:#04202A;font-weight:800}
  .rc-etapes b{display:block;margin-top:12px;font-size:18px;color:#fff}.rc-etapes p{margin-top:6px!important;color:var(--doux);line-height:1.5}
  .rc-paliers{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-top:22px}.rc-paliers .ss-carte b{display:block;color:#fff;font-size:19px;margin-top:6px}.rc-paliers .ss-carte p{margin-top:6px!important;color:var(--doux);line-height:1.5}
  .rc-paliers .fait{border-color:var(--menthe);background:rgba(124,227,193,.12)}
  .rc-places{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px;margin-top:18px}.rc-places>a,.rc-places>span{display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:52px;padding:8px 16px;border-radius:16px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);color:#fff;font-weight:700;text-decoration:none}
  .rc-pts{display:inline-flex;gap:4px}.rc-pts i{width:10px;height:10px;border-radius:50%;border:2px solid var(--menthe)}.rc-pts i.pris{background:var(--menthe)}
  .rc-atelier{display:grid;grid-template-columns:minmax(0,340px) 1fr;gap:26px;align-items:start;margin-top:22px}.rc-atelier canvas{width:100%;height:auto;border-radius:20px;display:block;background:#071A17}
  .rc-boutons{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}.rc-jauge{height:12px;border-radius:6px;background:rgba(255,255,255,.12);overflow:hidden;margin:12px 0}.rc-jauge i{display:block;height:100%;background:linear-gradient(90deg,#0FA396,#7CE3C1)}
  @media (max-width:980px){.rc-etapes,.rc-paliers{grid-template-columns:1fr 1fr}.rc-atelier{grid-template-columns:1fr}.rc-atelier canvas{max-width:340px;margin:0 auto}}
  @media (max-width:640px){.rc-etapes,.rc-paliers{grid-template-columns:1fr}.rc .om-hphoto{order:-1;aspect-ratio:1/1;max-height:360px}.rc .ss-heros{padding-top:14px;gap:20px}}
  @supports (animation-timeline:view()){@media (prefers-reduced-motion:no-preference){.rc .ss-sec{animation:rcMonte linear both;animation-timeline:view();animation-range:entry 0% entry 35%}@keyframes rcMonte{from{opacity:.25;transform:translateY(36px)}to{opacity:1;transform:none}}}}`;
  document.head.appendChild(s);
}

/** Places restantes par territoire ; null tant que la base du programme n'est pas installée (le programme reste alors caché). */
let places;
export async function lirePlaces() {
  if (places !== undefined) return places;
  try { const { data, error } = await supabase.rpc("places_ambassadeurs"); places = error || !data || typeof data !== "object" ? null : data; } catch { places = null; }
  return places;
}
const restantes = (p, id) => Math.max(0, Math.min(PLACES, p?.[id] ?? PLACES));
const points = n => `<span class="rc-pts" role="img" aria-label="${n} ${tr("places libres sur")} ${PLACES}">${Array.from({ length: PLACES }, (_, i) => `<i class="${i < PLACES - n ? "pris" : ""}"></i>`).join("")}</span>`;

/* ------------------------------------------------------------------ #/recrutement/<île> */

export async function pageRecrutement(vue, id = "") {
  if (!estIle(id)) { if (!id) return pageListe(vue); location.replace("#/recrutement"); return; }
  styles();
  const t = ILES.find(x => x.id === id), info = INFOS[id], p = await lirePlaces(), parraine = !!codeParrainMemorise();
  document.title = `${tr("Devenez Cleaner")} · ${tr(t.nom)} · Cleaneroo`;
  vue.innerHTML = `<div class="ss rc${id === "saint-barthelemy" ? " rc-or" : ""}" lang="${esc(langue)}"><div class="ss-in">
    <section class="ss-heros"><div class="ss-aurore" aria-hidden="true"></div>
      <div><span class="ss-chip">${tr("Inscriptions des Cleaners ouvertes")}</span>
        <h1 class="ss-titre rc-titre">${tr("Devenez Cleaner")}<em>${esc(tr(t.nom))}</em></h1>
        <p class="ss-sous">${tr(t.premium ? "Villas, conciergeries, bateaux : Cleaneroo recherche des Cleaners indépendants exigeants, discrets et ponctuels." : "Cleaneroo recherche ses premiers Cleaners indépendants près de chez vous et les met en relation avec des clients.")}</p>
        <ul class="rc-atouts"><li>${icone("valide")} ${tr("Inscription gratuite, sans engagement")}</li><li>${icone("valide")} ${tr("Vous acceptez ou refusez chaque mission")}</li><li>${icone("valide")} ${tr("Le client paie dès la réservation")}</li></ul>
        <div class="ss-cta"><a class="ss-btn" href="${INSCRIPTION}">${tr("Je m'inscris en 2 minutes")}</a><a class="ss-btn2" href="#/creer-micro-entreprise">${tr("Pas encore de micro-entreprise ?")}</a></div>
        ${parraine && p ? `<p class="ss-retenir">${tr("Vous venez de la part d'un Cleaner : une mission sans commission vous sera offerte quand votre dossier sera validé.")}</p>` : ""}</div>
      <div class="om-hphoto"><img src="${IMG}outre-mer/en-tete-${id}.webp" srcset="${IMG}outre-mer/en-tete-${id}-480.webp 480w, ${IMG}outre-mer/en-tete-${id}.webp 900w" sizes="(max-width: 980px) 92vw, 448px" width="900" height="1125" alt="" fetchpriority="high"></div></section>
    <section class="ss-sec"><span class="ss-sur">${tr("LES MISSIONS")}</span><h2>${tr("Ce que vous pourrez faire")}</h2>
      <div class="om-besoins">${info.besoins.map(k => `<div class="om-besoin"><img src="${IMG}${BESOINS[k][2]}" alt="" loading="lazy"><div><h3>${tr(BESOINS[k][0])}</h3></div></div>`).join("")}</div>
      <div class="om-villes">${info.villes.map(v => `<span>${esc(v)}</span>`).join("")}<span>${tr("et toutes les communes")}</span></div></section>
    <section class="ss-sec"><span class="ss-sur">${tr("COMMENT ÇA SE PASSE")}</span><h2>${tr("De l'inscription à la première mission")}</h2>
      <ol class="rc-etapes">${[["Vous vous inscrivez", "Votre nom, votre mobile et votre commune suffisent pour commencer."], ["Vous complétez votre dossier", "Un document à la fois, en photo avec votre téléphone. Vous reprenez quand vous voulez."],
        ["Cleaneroo vérifie", "Identité, SIRET, assurance RC Pro et attestation de régularité sociale, nécessaires avant toute mission."], ["Vous recevez des missions", "À l'ouverture des réservations sur votre territoire. Vous êtes prévenu en premier."]].map(([a, b]) => `<li><b>${tr(a)}</b><p>${tr(b)}</p></li>`).join("")}</ol>
      <p class="ss-retenir">${tr("Les réservations ne sont pas encore ouvertes : nous constituons d'abord le réseau de Cleaners. Aucun revenu n'est garanti.")}</p></section>
    ${p ? `<section class="ss-sec"><div class="ss-carte-forte"><span class="ss-sur">${tr("AMBASSADEUR FONDATEUR")}</span><h2>${tr("Faites grandir le réseau de votre territoire")}</h2>
      <p class="ss-lead">${tr("Recommandez Cleaneroo à d'autres Cleaners : des missions sans commission pour eux et pour vous, et un badge pour les premiers.")}</p>
      <p style="margin-top:14px!important;display:flex;gap:12px;align-items:center;font-weight:800">${points(restantes(p, id))} ${restantes(p, id)} ${tr(restantes(p, id) > 1 ? "places encore libres" : "place encore libre")}</p>
      <div class="ss-cta"><a class="ss-btn2" href="#/ambassadeur">${tr("Découvrir le programme")}</a></div></div></section>` : ""}
    <section class="ss-final"><h2>${tr("Soyez parmi les premiers.")}</h2><div class="om-actions" style="justify-content:center"><a class="ss-btn" href="${INSCRIPTION}">${tr("Je m'inscris en 2 minutes")}</a><a class="om-btn2" href="#/outre-mer/${id}">${tr("Je cherche un ménage")}</a></div>
      <p class="ss-mention">${tr("Cleaneroo est un service de mise en relation et n'est jamais employeur. Les Cleaners sont des professionnels indépendants.")}</p></section></div></div>`;
  traduire(vue);
}

function pageListe(vue) {
  styles(); document.title = `${tr("Devenez Cleaner")} · Cleaneroo`;
  vue.innerHTML = `<div class="ss rc" lang="${esc(langue)}"><div class="ss-in"><section class="ss-sec"><h1 class="ss-titre">${tr("Devenez Cleaner")}</h1><p class="ss-lead">${tr("Choisissez votre territoire.")}</p>
    <div class="om-photos">${ILES.map(t => `<a class="om-photo" href="#/recrutement/${t.id}"><img src="${IMG}outre-mer/en-tete-${t.id}-480.webp" alt="" loading="lazy"><span style="color:#fff">${esc(tr(t.nom))}</span></a>`).join("")}</div>
    <div class="ss-cta"><a class="ss-btn2" href="#/devenir-cleaneur">${tr("Je suis en métropole")}</a></div></section></div></div>`;
  traduire(vue);
}

/* ------------------------------------------------------------------ #/ambassadeur */

const PALIERS = [["valides", 1, "Dossier d'un filleul validé", "1 mission sans commission pour vous et 1 pour votre filleul."],
  ["valides", 3, "3 dossiers validés", "Badge Ambassadeur fondateur, dans la limite de 3 places par territoire. Votre propre dossier doit être validé."],
  ["actifs", 1, "Filleul à 3 missions terminées", "3 missions sans commission pour vous."],
  ["actifs", 3, "3 filleuls actifs, puis 10", "Formule Pro offerte 3 mois, puis 12 mois."]];

export async function pageAmbassadeur(vue) {
  styles(); document.title = `${tr("Ambassadeur")} · Cleaneroo`;
  const p = await lirePlaces();
  if (!p) { vue.innerHTML = `<div class="ss rc" lang="${esc(langue)}"><div class="ss-in"><section class="ss-sec"><h1 class="ss-titre">${tr("Ambassadeur")}</h1><p class="ss-lead">${tr("Le programme ouvrira prochainement.")}</p>
      <div class="ss-cta"><a class="ss-btn" href="#/recrutement">${tr("Devenez Cleaner")}</a></div></section></div></div>`; traduire(vue); return; }
  const s = await session().catch(() => null);
  const m = s ? await supabase.rpc("mon_programme_ambassadeur").then(r => r.data, () => null) : null;
  // Défi de la semaine (26/12/2026) : classement anonyme du territoire, jamais de nom.
  const cl = m?.code ? await supabase.rpc("classement_ambassadeurs").then(r => r.error ? null : r.data, () => null) : null;
  vue.innerHTML = `<div class="ss rc" lang="${esc(langue)}"><div class="ss-in">
    <section class="ss-sec"><span class="ss-chip">${tr("AMBASSADEUR FONDATEUR")}</span><h1 class="ss-titre">${tr("Faites venir vos collègues,")} <span>${tr("gagnez des missions sans commission.")}</span></h1>
      <p class="ss-sous">${tr("Vous connaissez de bons professionnels du ménage ? Recommandez-leur Cleaneroo. Vous restez libre : aucune obligation, aucun objectif, aucune exclusivité.")}</p>
      ${m ? "" : `<div class="ss-cta"><a class="ss-btn" href="${INSCRIPTION}">${tr("Je m'inscris en 2 minutes")}</a><a class="ss-btn2" href="#/compte">${tr("Se connecter")}</a></div>`}</section>
    ${m?.code ? blocMoi(m) : ""}
    ${m?.code ? blocDefi(cl) : ""}
    <section class="ss-sec"><h2>${tr("Ce que vous gagnez")}</h2><div class="rc-paliers">${PALIERS.map(([k, n, t, d]) => `<div class="ss-carte ${m && (m[k] || 0) >= n ? "fait" : ""}"><b>${tr(t)}</b><p>${tr(d)}</p></div>`).join("")}</div>
      <p class="ss-src">${tr("Rien n'est versé en argent. Une simple inscription ne rapporte rien : seul un dossier validé compte. Un seul niveau de parrainage, 10 filleuls récompensés par an au plus. Missions sans commission valables 12 mois, utilisables dès l'ouverture des réservations.")}</p></section>
    <section class="ss-sec"><h2>${tr("Les places par territoire")}</h2><div class="rc-places">${ILES.map(t => `<a href="#/recrutement/${t.id}">${esc(tr(t.nom))} ${points(restantes(p, t.id))}</a>`).join("")}${REGIONS.map(t => `<span>${esc(t.nom)} ${points(restantes(p, t.id))}</span>`).join("")}</div>
      <p class="ss-mention">${tr("L'ambassadeur recommande Cleaneroo à titre personnel : il n'est ni salarié ni représentant de Cleaneroo.")}</p></section></div></div>`;
  traduire(vue);
  if (m?.code) brancherAtelier(vue, m);
}

/** Défi de la semaine : rang et inscriptions des 5 premiers du territoire, sans aucun nom. */
export function blocDefi(c) {
  if (!c) return "";
  const rang = r => `${tr("Rang")} ${r}`;
  const lignes = (c.podium || []).map(x => `<li class="${x.moi ? "moi" : ""}"><b>${rang(x.rang)}</b> <span>${x.n} ${tr(x.n > 1 ? "inscriptions" : "inscription")}</span>${x.moi ? ` <em>${tr("vous")}</em>` : ""}</li>`).join("");
  const moi = c.mon_rang ? `${tr("Votre rang cette semaine dans votre territoire :")} <b>${c.mon_rang}</b>` : tr("Personne ne s'est encore inscrit par votre lien cette semaine : une seule inscription vous place dans le classement.");
  return `<section class="ss-sec"><div class="ss-carte-forte rc-defi"><h2>${tr("Le défi de la semaine")}</h2>
      <p>${moi}</p>${lignes ? `<ol class="rc-podium">${lignes}</ol>` : `<p class="ss-src">${tr("Le classement démarre avec la première inscription de la semaine dans votre territoire.")}</p>`}
      <p class="ss-src">${tr("Inscriptions venues par votre lien ces 7 derniers jours. Le classement est anonyme : aucun nom n'est affiché.")}</p></div></section>`;
}

function blocMoi(m) {
  const n = Math.min(3, m.valides || 0);
  return `<section class="ss-sec"><div class="ss-carte-forte"><h2>${m.ambassadeur_le ? `${icone("valide")} ${tr("Vous êtes Ambassadeur fondateur")}` : tr("Votre progression")}</h2>
      <div class="rc-jauge" role="img" aria-label="${n} / 3"><i style="width:${n / 3 * 100}%"></i></div>
      <p><b>${n} / 3</b> ${tr("dossiers validés")} · ${m.filleuls || 0} ${tr((m.filleuls || 0) > 1 ? "filleuls inscrits" : "filleul inscrit")} · ${m.missions_offertes || 0} ${tr((m.missions_offertes || 0) > 1 ? "missions sans commission" : "mission sans commission")}</p>
      ${m.mon_dossier !== "VALIDE" ? `<p class="ss-retenir">${tr("Complétez aussi votre dossier : il doit être validé pour obtenir le badge.")} <a href="#/compte/cleaneur">${tr("Mon dossier")}</a></p>` : ""}
      ${!m.ambassadeur_le && m.places === 0 ? `<p class="ss-retenir">${tr("Les 3 places de votre territoire sont prises. Vos missions sans commission et la formule Pro offerte restent valables.")}</p>` : ""}</div></section>
    <section class="ss-sec"><h2>${tr("Votre affiche personnelle")}</h2><p class="ss-lead">${tr("Votre QR code est dessus : chaque Cleaner qui s'inscrit avec est compté pour vous. Partagez-la, ou imprimez-la.")}</p>
      <div class="rc-atelier"><canvas data-toile width="1080" height="1350" role="img" aria-label="${esc(tr("Votre affiche personnelle"))}"></canvas>
      <div><div class="ss-choix" role="group">${[["post", "Publication"], ["story", "Story"]].map(([k, l]) => `<button type="button" class="ss-pill${k === "post" ? " on" : ""}" data-format="${k}">${tr(l)}</button>`).join("")}</div>
        <div class="rc-boutons"><button type="button" class="ss-btn" data-partager>${tr("Partager")}</button><button type="button" class="ss-btn2" data-telecharger>${tr("Télécharger")}</button><a class="ss-btn2" data-wa target="_blank" rel="noopener">${tr("WhatsApp")}</a><button type="button" class="ss-btn2" data-copier>${tr("Copier le lien")}</button></div>
        <p class="ss-src" data-etat aria-live="polite"></p><p class="ss-src">${tr("Partagez à des personnes que vous connaissez, ou dans des groupes qui l'autorisent. Dites simplement que vous recommandez Cleaneroo et que vous y gagnez un avantage.")}</p></div></div></section>`;
}

async function brancherAtelier(vue, m) {
  const A = await import("./affiche.js"), toile = vue.querySelector("[data-toile]"), etat = vue.querySelector("[data-etat]");
  if (!toile) return;
  const lien = lienParrain(m.territoire, m.code), nom = tr(nomTerritoire(m.territoire) || "près de chez vous");
  const texte = `${tr("Je recommande Cleaneroo aux professionnels du ménage : inscription gratuite, sans engagement, et une mission sans commission offerte quand le dossier est validé. J'y gagne aussi un avantage.")} ${lien}`;
  let format = "post";
  const dessiner = () => A.dessinerAffiche(toile, { id: m.territoire, format, surtitre: tr("Cleaneroo recherche des Cleaners"), titre: tr("Devenez Cleaner"), nom, atouts: [tr("Inscription gratuite"), tr("Sans engagement")],
    adresse: "www.cleaneroo.fr", mention: tr("Réservations bientôt ouvertes"), recommande: m.prenom ? `${tr("Recommandé par")} ${m.prenom}` : "@cleaneroo", lien }).catch(() => { etat.textContent = tr("L'affiche ne peut pas s'afficher pour le moment. Votre lien fonctionne quand même."); });
  await dessiner();
  const fichier = () => A.enFichier(toile, `cleaneroo-${m.territoire || "cleaner"}-${format}.jpg`);
  vue.querySelectorAll("[data-format]").forEach(b => b.onclick = () => { format = b.dataset.format; vue.querySelectorAll("[data-format]").forEach(x => x.classList.toggle("on", x === b)); dessiner(); });
  vue.querySelector("[data-wa]").href = `https://wa.me/?text=${encodeURIComponent(texte)}`;
  vue.querySelector("[data-telecharger]").onclick = async () => A.telecharger(await fichier());
  vue.querySelector("[data-copier]").onclick = async () => { try { await navigator.clipboard.writeText(lien); etat.textContent = tr("Lien copié ✓"); } catch { etat.textContent = lien; } };
  vue.querySelector("[data-partager]").onclick = async () => { const f = await fichier(); if (await A.partager(f, texte) === "indisponible") { A.telecharger(f); etat.textContent = tr("Image téléchargée : ajoutez-la à votre message."); } };
}
