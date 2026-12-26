// Refonte Luxury Tech (16/12/2026) : cockpit en tête des espaces CONNECTÉS, seulement si le nouveau design est allumé (designActif()).
// Charte : côté client clair (.lt), côté Cleaner sombre à dominante verte (.lt.lt-cleaner).
// Tout est vrai : prochaine intervention, compteurs et graphique viennent des demandes et des logements du compte ;
// le simulateur du Cleaner utilise le vrai tarif (estimation.js) et les vraies commissions (regles.js, Saint-Barthélemy compris).
// Le quartier en 3D est une illustration (aucune adresse, aucun Cleaner inventé) : il est marqué comme tel.
// Branché par app.js (MutationObserver sur #vue) ; rien n'est retiré de la page d'origine, le cockpit s'ajoute sous le bandeau.
import { ficheTerritoire } from "./territoires.js";
import { tr } from "./langue.js";
import { icone } from "./icones.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const FINIES = ["TERMINEE", "ANNULEE"];
const RANG = { VERIFICATION: 0, PUBLIEE: 0, CONFIRMEE: 1, EN_ROUTE: 2, SUR_PLACE: 3, EN_COURS: 3, A_VALIDER: 4, TERMINEE: 4 };
const ETAPES = ["Réservée", "Confirmée", "En route", "Sur place", "Terminée"];
const loc = () => document.documentElement.lang || "fr-FR";
const eur = c => (c / 100).toLocaleString(loc(), { style: "currency", currency: "EUR", maximumFractionDigits: c % 100 ? 2 : 0 });
const hm = min => `${Math.floor(min / 60)} h${min % 60 ? " " + String(min % 60).padStart(2, "0") : ""}`;

/** Quartier 3D chargé à l'arrivée à l'écran (rien en mode léger : carte-3d.js montre alors un plan 2D). */
function quartier(boite, options) {
  if (!boite) return;
  const io = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; io.disconnect();
    import("./carte-3d.js").then(m => m.carteQuartier(boite, options)).catch(() => {}); }, { rootMargin: "200px" });
  io.observe(boite);
}

/** Compte à rebours vivant jusqu'à la prochaine intervention (s'arrête quand la page change). */
function rebours(el, quand) {
  if (!el || !quand) return;
  const pas = () => {
    if (!el.isConnected) return clearInterval(t);
    const ms = new Date(quand).getTime() - Date.now();
    if (ms <= 0) { el.textContent = tr("C'est aujourd'hui"); return clearInterval(t); }
    const j = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1e3) % 60;
    el.innerHTML = [[j, tr("j")], [h, "h"], [m, "min"], [s, "s"]].filter(([v], i) => i > 0 || v > 0)
      .map(([v, u]) => `<span><b>${String(v).padStart(2, "0")}</b><i>${u}</i></span>`).join("");
  };
  const t = setInterval(pas, 1000); pas();
}

/* ---------------------------------------------------------------- Clients (particulier, entreprise, conciergerie, hôtel ou camping) */
const TITRES = { particulier: ["Mon logement, en direct", "Chez vous"], entreprise: ["Mes locaux, en direct", "Vos locaux"],
  pro: ["Mes logements, en direct", "Vos logements"], hotellerie: ["Mon établissement, en direct", "Votre établissement"] };

async function cockpitClient(ancre, espace) {
  const [{ demandesDuCompte, synchroniserBiens }, { rubrique }, { prochaine }] = await Promise.all([import("./donnees.js"), import("./catalogue.js"), import("./tableau.js")]);
  const [demandes, biens] = await Promise.all([demandesDuCompte().catch(() => []), synchroniserBiens().catch(() => [])]);
  if (!ancre.isConnected) return;
  const d = prochaine(demandes), r = d && rubrique(d.rubrique_id);
  const aVenir = demandes.filter(x => !FINIES.includes(x.statut)).length, faites = demandes.filter(x => x.statut === "TERMINEE");
  const heures = faites.reduce((t, x) => t + (Number(x.duree_min) || 0), 0);
  // Six derniers mois : prestations réalisées ou prévues, par mois (date de passage, sinon date de demande)
  const mois = Array.from({ length: 6 }, (_, i) => { const x = new Date(); x.setDate(1); x.setMonth(x.getMonth() - 5 + i); return x; });
  const parMois = mois.map(m => demandes.filter(x => x.statut !== "ANNULEE").filter(x => { const q = new Date(x.creneau || x.cree_le); return q.getFullYear() === m.getFullYear() && q.getMonth() === m.getMonth(); }).length);
  const max = Math.max(1, ...parMois), rang = d ? RANG[d.statut] ?? 0 : -1;
  const [titre, moi] = TITRES[espace] || TITRES.particulier;
  const html = `<div class="lt lt-connecte" data-lt-connecte>
    <div class="lt-connecte-grille">
      <div class="lt-carte lt-aura lt-connecte-direct">
        <div class="lt-ligne" style="justify-content:space-between"><span class="lt-sur">${tr(titre)}</span><span class="lt-pastille" style="font-size:11px;padding:4px 10px">${tr("Illustration")}</span></div>
        <div class="lt-scene-3d lt-connecte-3d" data-quartier-connecte></div>
        ${d ? `<div class="lt-connecte-prochaine">
            <div><span class="lt-petit">${tr("Prochaine intervention")}</span><b>${esc(r ? tr(r.nom) : "")}</b>
              <span class="lt-petit">${d.creneau ? esc(new Date(d.creneau).toLocaleDateString(loc(), { weekday: "long", day: "numeric", month: "long" })) : tr("Date à fixer")}${d.ville ? " · " + esc(d.ville) : ""}</span></div>
            ${d.creneau ? `<div class="lt-rebours" data-rebours aria-live="off"></div>` : ""}
          </div>
          <div class="lt-etapes" style="--n:5;margin-top:12px">${ETAPES.map((e, i) => `<div class="lt-etape${i < rang ? " faite" : i === rang ? " en-cours" : ""}"><i></i><span>${tr(e)}</span></div>`).join("")}</div>
          ${d.reference && d.jeton ? `<a class="lt-btn lt-btn-plein" style="margin-top:14px;width:100%" href="#/demande/${esc(d.reference)}/${esc(d.jeton)}">${icone("position")} ${tr("Suivre en direct")}</a>` : ""}`
        : `<div class="lt-vide" style="margin-top:12px"><b>${tr("Aucune intervention prévue")}</b><p class="lt-petit" style="margin:6px 0 12px">${tr("Le prix s'affiche tout de suite, avant de réserver.")}</p>
            <a class="lt-btn lt-btn-plein" href="#/reserver">${icone("ajouter")} ${tr("Préparer une réservation")}</a></div>`}
      </div>
      <div class="lt-carte lt-connecte-chiffres">
        <span class="lt-sur">${tr("Mon suivi")}</span>
        <div class="lt-connecte-tuiles">
          ${[[aVenir, "À venir", "calendrier"], [faites.length, "Réalisées", "termine"], [biens.length, espace === "entreprise" ? "Adresses" : "Logements", "logement"], [heures ? hm(heures) : "0 h", "De ménage fait", "horloge"]]
            .map(([v, n, ic], i) => `<div class="lt-connecte-tuile" style="--i:${i}">${icone(ic)}<b data-compte="${typeof v === "number" ? v : ""}">${typeof v === "number" ? 0 : esc(v)}</b><span>${tr(n)}</span></div>`).join("")}
        </div>
        <div class="lt-ligne" style="justify-content:space-between;margin-top:16px"><span class="lt-petit">${tr("Interventions sur 6 mois")}</span><span class="lt-petit">${parMois.reduce((a, b) => a + b, 0)}</span></div>
        <div class="lt-barres lt-connecte-barres">${parMois.map((n, i) => `<i class="${i === 5 ? "fort" : ""}" style="--h:${Math.max(4, Math.round(n / max * 100))}%;--i:${i}" title="${n}"></i>`).join("")}</div>
        <div class="lt-connecte-mois">${mois.map(m => `<span>${esc(m.toLocaleDateString(loc(), { month: "short" }).replace(".", ""))}</span>`).join("")}</div>
        <button type="button" class="lt-btn lt-btn-verre lt-voix-bouton" data-lt-voix style="margin-top:14px">${icone("message")} ${tr((window.SpeechRecognition || window.webkitSpeechRecognition) ? "Réserver à la voix" : "Réserver en une phrase")}</button>
        <div class="lt-connecte-garanties">${[["bouclier-coche", "Cleaners vérifiés"], ["appareil-photo", "Compte rendu photo"], ["cadenas", "Paiement après validation"]]
          .map(([ic, t]) => `<span>${icone(ic)}${tr(t)}</span>`).join("")}</div>
      </div>
    </div></div>`;
  ancre.insertAdjacentHTML("afterend", html);
  const bloc = ancre.nextElementSibling;
  rebours(bloc.querySelector("[data-rebours]"), d?.creneau);
  import("./voix-lt.js").then(m => m.brancherPhrase(bloc)).catch(() => {});
  // Compteurs qui montent
  bloc.querySelectorAll("[data-compte]").forEach(b => { const fin = Number(b.dataset.compte); if (!b.dataset.compte) return; let k = 0;
    const t0 = performance.now(), pas = t => { k = Math.min(1, (t - t0) / 700); b.textContent = Math.round(fin * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(pas); }; requestAnimationFrame(pas); });
  quartier(bloc.querySelector("[data-quartier-connecte]"), { etiquetteMoi: tr(moi), reperes: [], cible: [0, 0, 0], camera: [8, 10, 12] });
}

/* ---------------------------------------------------------------- Cleaner (sombre, vert) : radar de zone et simulateur de revenus */
async function cockpitCleaner(ancre, visiteur = false) {
  const [{ monProfil }, R, E] = await Promise.all([import("./donnees.js"), import("./regles.js"), import("./estimation.js")]);
  const p = visiteur ? {} : await monProfil().catch(() => null);
  if (!ancre.isConnected || !p) return;
  const cp = p.code_postal || "", zone = p.zone_km || R.REGLES.ZONE_KM_DEFAUT || 10, fermees = R.reservationsFermees?.();
  const html = `${visiteur ? `<section class="lt lt-cleaner lt-dv-cockpit" data-lt-connecte><div class="alt-conteneur">
      <span class="lt-sur">${tr("Votre futur espace Cleaner")}</span><h2 class="lt-titre-2" style="margin:8px 0 18px">${tr("Votre zone, vos missions, vos revenus.")}</h2>` : ""}<div class="lt lt-cleaner lt-connecte"${visiteur ? "" : " data-lt-connecte"}>
    <div class="lt-connecte-grille">
      <div class="lt-carte lt-aura lt-connecte-direct">
        <div class="lt-ligne" style="justify-content:space-between"><span class="lt-sur">${tr("Mon radar de missions")}</span><span class="lt-pastille" style="font-size:11px;padding:4px 10px"><span class="lt-point"></span>${tr("Zone de")} ${esc(zone)} km</span></div>
        <div class="lt-scene-3d lt-connecte-3d" data-quartier-cleaner></div>
        <p class="lt-petit" style="margin:12px 0 0">${tr(fermees ? "Les réservations ouvrent très bientôt : les demandes de votre zone apparaîtront ici et dans « Missions », adresse exacte après acceptation." : "Les nouvelles demandes de votre zone s'affichent dans « Missions », adresse exacte après acceptation.")}</p>
        <p class="lt-petit" style="margin:6px 0 0;opacity:.75">${tr("Illustration : aucune adresse de client n'est montrée.")}</p>
      </div>
      <div class="lt-carte lt-connecte-chiffres" data-simu-cleaner>
        <span class="lt-sur">${tr("Combien je gagne")}</span>
        <label class="lt-ins-curseur lt-connecte-curseur"><span>${tr("Ménages par semaine")} <b data-v>5</b></span><input type="range" min="1" max="30" step="1" value="5"></label>
        <div class="lt-connecte-formules">
          <div data-f="gratuit"><span class="lt-petit">${tr("Formule Gratuit")}</span><b class="lt-chiffre" data-net>—</b><span class="lt-petit">${tr("par mois")}</span><em data-meilleure hidden>${tr("La meilleure pour vous")}</em></div>
          <div data-f="pro"><span class="lt-petit">${tr("Formule Pro")}</span><b class="lt-chiffre" data-net>—</b><span class="lt-petit">${tr("par mois, abonnement déduit")}</span><em data-meilleure hidden>${tr("La meilleure pour vous")}</em></div>
        </div>
        <p class="lt-petit" data-seuil style="margin:12px 0 0"></p>
        <p class="lt-petit" style="margin:6px 0 0;opacity:.75" data-base></p>
      </div>
    </div></div>${visiteur ? "</div></section>" : ""}`;
  ancre.insertAdjacentHTML("afterend", html);
  const bloc = ancre.nextElementSibling, simu = bloc.querySelector("[data-simu-cleaner]");
  if (visiteur) bloc.querySelector(".lt-sur + span, .lt-pastille")?.replaceChildren(tr("Exemple"));
  // Prix réel d'un ménage standard (62 m², ponctuel) dans la zone du Cleaner, frais de service exclus (ce que touche le Cleaner se calcule dessus)
  const b = { rubriqueId: "home", formuleId: "ponctuel", surface: 62, chambres: 2, sdb: 1, niveaux: 1, fenetres: 8, typeLieuId: "", salissure: "NORMAL",
    taches: [], tachesPerso: [], consommablesChoisis: [], engagementMois: 0, flexible: false, panier: [], codePostal: cp };
  const prix = E.calculer(E.entreeEstimation(b, true, null)).totalC;
  simu.querySelector("[data-base]").textContent = `${tr("Estimation sur un ménage standard de 62 m² au tarif en vigueur")} (${eur(prix)}), ${tr("avant cotisations sociales.")}`;
  const maj = () => {
    const n = Number(simu.querySelector("input").value); simu.querySelector("[data-v]").textContent = n;
    const ca = Math.round(prix * n * 52 / 12), g = R.revenuCleaneurC(ca, "gratuit", false, cp), pr = R.revenuCleaneurC(ca, "pro", false, cp);
    simu.querySelector('[data-f="gratuit"] [data-net]').textContent = eur(g);
    simu.querySelector('[data-f="pro"] [data-net]').textContent = eur(Math.max(0, pr));
    simu.querySelector('[data-f="gratuit"] [data-meilleure]').hidden = !(g >= pr);
    simu.querySelector('[data-f="pro"] [data-meilleure]').hidden = !(pr > g);
    simu.querySelectorAll("[data-f]").forEach(x => x.classList.toggle("meilleure", !x.querySelector("[data-meilleure]").hidden));
    // Seuil : chiffre d'affaires mensuel à partir duquel la formule Pro rapporte plus
    const RL = R.reglesDuLieu ? R.reglesDuLieu(cp) : R.REGLES, ecart = (RL.COMMISSION_GRATUIT_PB - RL.COMMISSION_PRO_PB) / 10000;
    if (ecart > 0) { const seuil = Math.ceil(RL.ABONNEMENT_CLEANEUR_C / ecart), menages = Math.ceil(seuil / prix * 12 / 52);
      simu.querySelector("[data-seuil]").textContent = `${tr("La formule Pro rapporte plus à partir de")} ${eur(seuil)} ${tr("de chiffre d'affaires par mois, soit environ")} ${menages} ${tr(menages > 1 ? "ménages par semaine." : "ménage par semaine.")}`; }
  };
  simu.querySelector("input").oninput = maj; maj();
  quartier(bloc.querySelector("[data-quartier-cleaner]"), { etiquetteMoi: tr("Vous"), reperes: [], balayage: true, cible: [0, 0, 0], camera: [9, 11, 12] });
}

/** Appelée à chaque changement de #vue (app.js) : ajoute le cockpit une seule fois par page. */
export function enrichirConnecteLT(vue) {
  enrichirBiensLT(vue);
  if (/^#\/mes-demandes/.test(location.hash)) heroPrestations(vue).catch(() => {});
  relief(vue);
  if (vue.querySelector("#ma-journee")) journeeCleaner(vue).catch(() => {});
  if (vue.querySelector("[data-dispo]")) gainsMissions(vue).catch(() => {});
  anneauDossier(vue);
  if (vue.querySelector(".ht-grille-plan")) etageHotel3D(vue).catch(() => {});
  if (/^#\/compte\/particulier/.test(location.hash) || location.hash === "#/compte") coffreFiscal(vue).catch(() => {});
  if (vue.querySelector("[data-lt-connecte],[data-lt-connecte-attente]")) return;
  // Devenir Cleaner (page publique, côté Cleaner : sombre vert) : aperçu du futur espace sous l'en-tête
  const dv = vue.querySelector("section.heros-cleaner");
  if (dv && document.body.classList.contains("page-devenir")) { dv.dataset.ltConnecteAttente = "1"; cockpitCleaner(dv, true).catch(() => {}); return; }
  // Accueil d'un client (#/tableau)
  const tdb = vue.querySelector("section.tableau .conteneur");
  if (tdb) {
    const ancre = tdb.querySelector(":scope > .bandeau-espace") || tdb.querySelector(".tableau-entete")?.closest(".bandeau-espace, .tableau-entete");
    if (!ancre) return;
    ancre.dataset.ltConnecteAttente = "1";
    let espace = "particulier"; try { espace = JSON.parse(localStorage.getItem("cleaneroo-moi") || "{}").espace || "particulier"; } catch { /* rien */ }
    cockpitClient(ancre, espace === "entreprise" || espace === "pro" ? espace : "particulier").catch(() => {});
    return;
  }
  // Mon espace (#/compte/…) : Cleaner, entreprise, conciergerie, hôtel ou camping (le particulier a son cockpit sur l'accueil)
  const compte = vue.querySelector(".large-compte");
  if (!compte) return;
  // Bandeau photo de l'espace, sinon la ligne « tampon · e-mail » qui termine l'en-tête (espaces sans photo)
  const ancre = compte.querySelector(":scope > .bandeau-espace") || compte.querySelector(".bandeau-espace") || compte.querySelector(":scope > p:has(.tampon)");
  if (!ancre) return;
  if (compte.querySelector("#missions-cleaneur")) { ancre.dataset.ltConnecteAttente = "1"; cockpitCleaner(ancre).catch(() => {}); return; }
  const onglet = (location.hash.split("/")[2] || "").split("?")[0];
  const espace = ["entreprise", "pro", "hotellerie"].includes(onglet) ? onglet
    : (() => { try { return JSON.parse(localStorage.getItem("cleaneroo-moi") || "{}").espace; } catch { return ""; } })();
  if (!["entreprise", "pro", "hotellerie"].includes(espace)) return;
  ancre.dataset.ltConnecteAttente = "1";
  cockpitClient(ancre, espace).catch(() => {});
}

/* ---------------------------------------------------------------- Particulier > Mes réservations : outils de suivi dans le détail
   Compte à rebours, progression pendant l'intervention (durée réelle de la demande), crédit d'impôt, ajout à l'agenda (.ics).
   Appelée par demandes-bureau.js à chaque prestation choisie, seulement si le nouveau design est allumé. */
const ics = s => String(s || "").replace(/[\;,]/g, m => "\\" + m).replace(/\n/g, "\\n");
const icsDate = d => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
export function outilsSuivi(panneau, d, nomPresta, lieu) {
  if (!panneau || !d || d.statut === "ANNULEE") return;
  const debut = d.creneau ? new Date(d.creneau) : null, min = Number(d.duree_min) || 0;
  const fin = debut && min ? new Date(debut.getTime() + min * 6e4) : null;
  const enCours = ["SUR_PLACE", "EN_COURS"].includes(d.statut), finie = ["TERMINEE", "A_VALIDER"].includes(d.statut);
  const blocs = [];
  if (debut && !enCours && !finie && debut > new Date()) blocs.push(`<div class="lt-suivi-bloc"><span class="lt-petit">${tr("Début dans")}</span><div class="lt-rebours" data-rebours-suivi></div></div>`);
  if (enCours && debut && fin) blocs.push(`<div class="lt-suivi-bloc"><span class="lt-petit">${tr("Intervention en cours")} · ${tr("fin estimée à")} ${heureCourte(fin)}</span><div class="lt-suivi-progres"><i data-progres></i></div></div>`);
  if (d.credit_impot_c > 0 && d.estimation_c && ficheTerritoire(d.code_postal).creditImpot) blocs.push(`<div class="lt-suivi-bloc lt-suivi-credit"><span class="lt-petit">${tr("Après crédit d'impôt (50 %)")}</span><b>${eur(d.estimation_c - d.credit_impot_c)}</b></div>`);
  if (debut && !finie) blocs.push(`<button type="button" class="lt-btn lt-btn-verre lt-suivi-agenda" data-ics>${icone("calendrier")} ${tr("Ajouter à mon agenda")}</button>`);
  if (!blocs.length) return;
  panneau.querySelector(".lt-suivi")?.remove();
  const html = `<div class="lt lt-suivi">${blocs.join("")}</div>`;
  const ancre = panneau.querySelector(".somme-demande");
  ancre ? ancre.insertAdjacentHTML("beforebegin", html) : panneau.insertAdjacentHTML("beforeend", html);
  rebours(panneau.querySelector("[data-rebours-suivi]"), d.creneau);
  const barre = panneau.querySelector("[data-progres]");
  if (barre) { const pas = () => { if (!barre.isConnected) return clearInterval(t); const k = Math.min(1, Math.max(0, (Date.now() - debut) / (fin - debut))); barre.style.width = `${Math.round(k * 100)}%`; }; const t = setInterval(pas, 15000); pas(); }
  panneau.querySelector("[data-ics]")?.addEventListener("click", () => {
    const fin2 = fin || new Date(debut.getTime() + 2 * 36e5);
    const texte = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Cleaneroo//FR", "BEGIN:VEVENT", `UID:${d.reference}@cleaneroo.fr`, `DTSTAMP:${icsDate(new Date())}`,
      `DTSTART:${icsDate(debut)}`, `DTEND:${icsDate(fin2)}`, `SUMMARY:${ics("Cleaneroo · " + nomPresta)}`, `LOCATION:${ics(lieu)}`, `DESCRIPTION:${ics(tr("Réf.") + " " + d.reference)}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([texte], { type: "text/calendar" })); a.download = `cleaneroo-${d.reference}.ics`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });
}
const heureCourte = q => q.toLocaleTimeString(loc(), { hour: "2-digit", minute: "2-digit" });

/* ---------------------------------------------------------------- Compte rendu : « Revoir le ménage » (lecture automatique pièce par pièce)
   Reprend le compte rendu déjà affiché (vraies photos avant / après, vraies tâches, vrai avis de l'IA) et le rejoue comme un film :
   le rideau glisse de « avant » à « après », les tâches se cochent une à une, puis pièce suivante. Rien n'est inventé. */
export function replayMenage(boite) {
  const pieces = [...boite.querySelectorAll(".piece-rendu")].filter(p => p.querySelector(".comparateur"));
  if (!pieces.length || boite.querySelector("[data-replay]")) return;
  const titre = boite.querySelector(".titre-section");
  titre?.insertAdjacentHTML("afterend", `<div class="lt lt-replay-appel"><button type="button" class="lt-btn lt-btn-plein" data-replay>${icone("repeter")} ${tr("Revoir le ménage")}</button>
    <span class="lt-petit">${pieces.length} ${tr(pieces.length > 1 ? "pièces en avant / après" : "pièce en avant / après")}</span></div>`);
  boite.querySelector("[data-replay]").onclick = () => ouvrirReplay(pieces);
}
function ouvrirReplay(pieces) {
  const donnees = pieces.map(p => ({ nom: p.querySelector(".haut b")?.textContent || "", ia: p.querySelector(".haut .tampon")?.outerHTML || "",
    avant: p.querySelector(".comparateur img:not(.apres)")?.src, apres: p.querySelector(".comparateur img.apres")?.src,
    heures: [...p.querySelectorAll("figcaption")].map(f => f.textContent), taches: [...p.querySelectorAll(".taches-rendu li")].map(l => [l.textContent.replace(/^[✓○]\s*/, ""), l.classList.contains("fait")]) }));
  const fond = document.createElement("div");
  fond.className = "lt lt-replay"; fond.setAttribute("role", "dialog"); fond.setAttribute("aria-modal", "true"); fond.setAttribute("aria-label", tr("Revoir le ménage"));
  fond.innerHTML = `<div class="lt-replay-boite">
    <div class="lt-replay-haut"><span class="lt-sur">${tr("Revoir le ménage")}</span><button type="button" class="lt-btn lt-btn-verre" data-fermer aria-label="${tr("Fermer")}">✕</button></div>
    <div class="lt-replay-pistes">${donnees.map((_, i) => `<i data-piste="${i}"><b></b></i>`).join("")}</div>
    <div class="lt-replay-scene"><img data-av alt=""><img data-ap alt="" class="apres"><span class="lt-replay-ligne"></span><span class="lt-replay-et av">${tr("Avant")}</span><span class="lt-replay-et ap">${tr("Après")}</span></div>
    <div class="lt-replay-bas"><div><b data-nom></b><span class="lt-petit" data-heures></span><span data-ia></span></div><ul data-taches></ul></div>
    <div class="lt-replay-commandes"><button type="button" class="lt-btn lt-btn-verre" data-prec aria-label="${tr("Pièce précédente")}">‹</button>
      <button type="button" class="lt-btn lt-btn-plein" data-pause>${tr("Pause")}</button><button type="button" class="lt-btn lt-btn-verre" data-suiv aria-label="${tr("Pièce suivante")}">›</button></div></div>`;
  document.body.appendChild(fond);
  const $ = s => fond.querySelector(s);
  let i = 0, t0 = 0, enPause = false, raf = 0, ecoule = 0;
  const DUREE = 5200, reduit = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const montrer = k => {
    i = (k + donnees.length) % donnees.length; const d = donnees[i]; ecoule = 0; t0 = performance.now();
    $("[data-av]").src = d.avant || ""; $("[data-ap]").src = d.apres || "";
    $("[data-nom]").textContent = d.nom; $("[data-heures]").textContent = d.heures.join(" · "); $("[data-ia]").innerHTML = d.ia;
    $("[data-taches]").innerHTML = d.taches.map(([n, f], j) => `<li class="${f ? "fait" : ""}" style="--j:${j}">${esc(n)}</li>`).join("");
    fond.querySelectorAll("[data-piste]").forEach((p, j) => p.querySelector("b").style.width = j < i ? "100%" : "0%");
  };
  const tour = t => {
    if (!fond.isConnected) return;
    if (!enPause) ecoule = t - t0; else t0 = t - ecoule;
    const k = Math.min(1, ecoule / DUREE), rideau = reduit ? (k < .5 ? 0 : 100) : Math.min(100, Math.max(0, (k - .12) / .55 * 100));
    $(".lt-replay-scene").style.setProperty("--pos", `${100 - rideau}%`);
    fond.querySelector(`[data-piste="${i}"] b`).style.width = `${k * 100}%`;
    fond.querySelectorAll("[data-taches] li").forEach((l, j, tout) => l.classList.toggle("vue", k > .25 + .6 * j / Math.max(1, tout.length)));
    if (k >= 1 && !enPause) { if (i < donnees.length - 1) montrer(i + 1); else { enPause = true; $("[data-pause]").textContent = tr("Revoir"); } }
    raf = requestAnimationFrame(tour);
  };
  const fermer = () => { cancelAnimationFrame(raf); fond.remove(); document.removeEventListener("keydown", clavier); };
  const clavier = e => { if (e.key === "Escape") fermer(); if (e.key === "ArrowRight") montrer(i + 1); if (e.key === "ArrowLeft") montrer(i - 1); };
  document.addEventListener("keydown", clavier);
  $("[data-fermer]").onclick = fermer; fond.onclick = e => { if (e.target === fond) fermer(); };
  $("[data-prec]").onclick = () => montrer(i - 1); $("[data-suiv]").onclick = () => montrer(i + 1);
  $("[data-pause]").onclick = e => { if (e.target.textContent === tr("Revoir")) { enPause = false; montrer(0); e.target.textContent = tr("Pause"); return; }
    enPause = !enPause; e.target.textContent = tr(enPause ? "Lecture" : "Pause"); };
  montrer(0); raf = requestAnimationFrame(tour); $("[data-pause]").focus();
}

/* ---------------------------------------------------------------- Particulier > Mes logements : jumeau numérique 3D de chaque logement
   Pièces et état des photos témoins lus dans le bloc « Photos témoins » du logement (mêmes données), surface lue dans sa fiche.
   Clic sur une pièce en 3D : ouvre la prise de la photo de référence de cette pièce. Réalité augmentée si le téléphone le permet. */
function enrichirBiensLT(vue) {
  vue.querySelectorAll(".bien-particulier").forEach(carte => {
    const temoins = carte.querySelector("[data-temoins]"), actions = carte.querySelector(".actions-bien");
    if (!temoins || !actions || actions.querySelector("[data-lt-jumeau]")) return;
    const menuPlus = actions.querySelector(".plus-bien-menu");   // fiche d'un bien : rangé dans « Plus » (23/12/2026)
    (menuPlus || actions).insertAdjacentHTML("afterbegin", `<button type="button" class="${menuPlus ? "" : "bouton secondaire petit "}lt-btn-jumeau" data-lt-jumeau>${icone("plan")} ${tr("Jumeau numérique 3D")}</button>`);
    actions.querySelector("[data-lt-jumeau]").onclick = async e => {
      const ouvert = carte.querySelector(".lt-jumeau");
      if (ouvert) { ouvert._scene?.detruire?.(); ouvert.remove(); e.currentTarget.classList.remove("actif"); return; }
      e.currentTarget.classList.add("actif");
      const pieces = [...temoins.querySelectorAll(".temoin")].map(l => ({ id: l.querySelector("[data-temoin-piece]")?.dataset.temoinPiece, nom: l.querySelector(".nom")?.textContent.trim() || "", pris: l.classList.contains("pris") })).filter(p => p.id);
      const surface = Number((carte.querySelector(".corps .petit")?.textContent.match(/(\d+(?:[.,]\d+)?)\s*m²/) || [])[1]?.replace(",", ".")) || 50;
      const faites = pieces.filter(p => p.pris).length;
      actions.insertAdjacentHTML("afterend", `<div class="lt lt-jumeau">
        <div class="lt-ligne" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><span class="lt-sur">${tr("Jumeau numérique")}</span>
          <span class="lt-petit"><i class="lt-pastille-ok"></i>${tr("Photo de référence faite")} · <i class="lt-pastille-a"></i>${tr("À photographier")} · ${faites}/${pieces.length}</span></div>
        <div class="lt-scene-3d lt-jumeau-3d"></div>
        <p class="lt-petit" style="margin:8px 0 0">${tr("Touchez une pièce pour prendre sa photo de référence. Plan schématique d'après la surface et les pièces enregistrées.")}</p>
        <button type="button" class="lt-btn lt-btn-plein" data-lt-ar hidden>${icone("agrandir")} ${tr("Voir chez moi en réalité augmentée")}</button></div>`);
      const bloc = actions.nextElementSibling;
      const m = await import("./carte-3d.js");
      const sc = await m.jumeau3D(bloc.querySelector(".lt-jumeau-3d"), { pieces, surface, choisir: id => {
        temoins.open = true; temoins.querySelector(`[data-temoin-piece="${CSS.escape(id)}"]`)?.click(); } }).catch(() => null);
      bloc._scene = sc;
      if (!sc) { bloc.querySelector(".lt-jumeau-3d").innerHTML = `<p class="lt-petit" style="padding:16px">${tr("La 3D n'est pas disponible sur cet appareil.")}</p>`; return; }
      if (sc.ar) { const b = bloc.querySelector("[data-lt-ar]"); b.hidden = false; b.onclick = () => sc.lancerAR().catch(() => { b.textContent = tr("Réalité augmentée indisponible"); b.disabled = true; }); }
    };
  });
}

/* ---------------------------------------------------------------- Particulier > Mes factures : coffre-fort fiscal de l'année
   Chiffres de la VRAIE attestation fiscale (fonction attestation_fiscale de la base, la même que le PDF) : sommes éligibles
   (case 7DB), crédit d'impôt estimé (50 %, plafond légal de regles.js), jauge du plafond, dépenses éligibles par mois.
   Cleaneroo n'avance pas le crédit d'impôt : c'est rappelé. Rien n'est affiché s'il n'y a aucune prestation cette année. */
async function coffreFiscal(vue) {
  const h2 = [...vue.querySelectorAll("h2.titre-section")].find(h => /factures|invoices|fatture|facturas/i.test(h.textContent));
  if (!h2 || h2.previousElementSibling?.matches?.("[data-lt-coffre]") || h2.dataset.ltCoffre) return;
  h2.dataset.ltCoffre = "1";
  const [{ supabase }, R] = await Promise.all([import("./donnees.js"), import("./regles.js")]);
  const annee = new Date().getFullYear();
  const { data: a } = await supabase.rpc("attestation_fiscale", { p_annee: annee, p_mois: null }).then(x => x, () => ({ data: null }));
  const lignes = (a?.lignes || []).filter(l => l.eligible);
  if (!h2.isConnected || !lignes.length) return;
  const eligibleC = lignes.reduce((t, l) => t + (Number(l.montant_c) || 0), 0), plafond = R.REGLES.CREDIT_IMPOT_PLAFOND_C, pct = R.REGLES.CREDIT_IMPOT_PCT;
  const creditC = Math.round(Math.min(eligibleC, plafond) * pct / 100), part = Math.min(100, Math.round(eligibleC / plafond * 100));
  const parMois = Array.from({ length: 12 }, (_, m) => lignes.filter(l => new Date(l.date_prestation || l.date).getMonth() === m).reduce((t, l) => t + (Number(l.montant_c) || 0), 0));
  const max = Math.max(1, ...parMois), moisCourant = new Date().getMonth();
  h2.insertAdjacentHTML("beforebegin", `<div class="lt lt-coffre" data-lt-coffre>
    <div class="lt-ligne" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><span class="lt-sur">${tr("Coffre-fort fiscal")} ${annee}</span><span class="lt-pastille" style="font-size:11px">${icone("cadenas")} ${tr("Données de votre attestation officielle")}</span></div>
    <div class="lt-coffre-grille">
      <div class="lt-anneau lt-coffre-anneau" style="--p:${part}"><div><b>${eur(creditC)}</b><span>${tr("crédit d'impôt estimé")}</span></div></div>
      <div class="lt-coffre-chiffres">
        <div><span class="lt-petit">${tr("À déclarer (case 7DB)")}</span><b>${eur(eligibleC)}</b></div>
        <div><span class="lt-petit">${tr("Plafond annuel utilisé")}</span><b>${part} %</b></div>
        <div><span class="lt-petit">${tr("Prestations éligibles")}</span><b>${lignes.length}</b></div>
      </div>
      <div class="lt-coffre-mois"><div class="lt-barres">${parMois.map((c, m) => `<i class="${m === moisCourant ? "fort" : ""}" style="--h:${Math.max(3, Math.round(c / max * 100))}%;--i:${m}" title="${eur(c)}"></i>`).join("")}</div>
        <div class="lt-connecte-mois">${parMois.map((_, m) => `<span>${esc(new Date(annee, m, 1).toLocaleDateString(loc(), { month: "narrow" }))}</span>`).join("")}</div></div>
    </div>
    <div class="lt-ligne" style="gap:10px;flex-wrap:wrap;margin-top:14px"><button type="button" class="lt-btn lt-btn-plein" data-attestation="${annee}">${icone("document")} ${tr("Attestation annuelle")} ${annee} (PDF)</button>
      <span class="lt-petit">${tr("Cleaneroo n'avance pas le crédit d'impôt : déclarez ces sommes, les impôts vous remboursent 50 % dans la limite du plafond légal.")}</span></div></div>`);
  const { brancherAttestations } = await import("./attestations.js");
  brancherAttestations(h2.previousElementSibling);
}

/* ---------------------------------------------------------------- Mes prestations : bandeau « Prochaine intervention » (effet waouh, vraies données)
   Anneau géant qui se remplit du jour de la réservation jusqu'au passage, compte à rebours, statut qui pulse, quartier 3D (illustration). */
async function heroPrestations(vue) {
  const onglets = vue.querySelector(".onglets-demandes");
  if (!onglets || vue.querySelector("[data-lt-hero-presta]") || onglets.dataset.ltHero) return;
  onglets.dataset.ltHero = "1";
  const [{ demandesDuCompte }, { rubrique }, { prochaine }] = await Promise.all([import("./donnees.js"), import("./catalogue.js"), import("./tableau.js")]);
  const demandes = await demandesDuCompte().catch(() => []);
  if (!onglets.isConnected) return;
  const d = prochaine(demandes), r = d && rubrique(d.rubrique_id), rang = d ? RANG[d.statut] ?? 0 : -1;
  const faites = demandes.filter(x => x.statut === "TERMINEE"), aVenir = demandes.filter(x => !FINIES.includes(x.statut)).length;
  const heures = faites.reduce((t, x) => t + (Number(x.duree_min) || 0), 0);
  const C = 2 * Math.PI * 92;
  onglets.insertAdjacentHTML("beforebegin", `<div class="lt lt-presta-hero" data-lt-hero-presta>
    <div class="lt-presta-hero-fond" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="lt-presta-hero-texte">
      <span class="lt-sur">${tr(d ? "Prochaine intervention" : "Aucune intervention prévue")}</span>
      ${d ? `<h2>${esc(r ? tr(r.nom) : "")}</h2>
        <p>${d.creneau ? esc(new Date(d.creneau).toLocaleDateString(loc(), { weekday: "long", day: "numeric", month: "long" })) + " · " + esc(heureCourte(new Date(d.creneau))) : tr("Date à fixer")}${d.ville ? " · " + esc(d.ville) : ""}</p>
        <span class="lt-presta-statut"><i></i>${tr(ETAPES[Math.max(0, rang)])}</span>
        ${d.reference && d.jeton ? `<a class="lt-btn lt-btn-plein" href="#/demande/${esc(d.reference)}/${esc(d.jeton)}">${icone("position")} ${tr("Suivre en direct")}</a>` : ""}`
      : `<h2>${tr("Votre prochain ménage en deux minutes")}</h2><p>${tr("Le prix s'affiche tout de suite, avant de réserver.")}</p>
        <div class="lt-ligne" style="gap:10px;flex-wrap:wrap"><a class="lt-btn lt-btn-plein" href="#/reserver">${icone("ajouter")} ${tr("Préparer une réservation")}</a>${(await import("./voix-lt.js")).boutonPhrase()}</div>`}
      <div class="lt-presta-compteurs">${[[aVenir, "À venir"], [faites.length, "Réalisées"], [heures ? hm(heures) : "0 h", "De ménage fait"]].map(([v, n]) => `<div><b>${esc(v)}</b><span>${tr(n)}</span></div>`).join("")}</div>
    </div>
    ${d && d.creneau ? `<div class="lt-presta-anneau"><svg viewBox="0 0 200 200" aria-hidden="true"><defs><linearGradient id="ltg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0596C4"/><stop offset=".55" stop-color="#04BEE5"/><stop offset="1" stop-color="#0DC88D"/></linearGradient></defs>
        <circle cx="100" cy="100" r="92" class="fond"/><circle cx="100" cy="100" r="92" class="plein" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-anneau/><circle cx="100" cy="100" r="74" class="interieur"/></svg>
        <div class="lt-presta-anneau-texte"><span class="lt-petit">${tr("Début dans")}</span><div class="lt-rebours" data-rebours-hero></div></div></div>` : ""}
    <div class="lt-presta-3d lt-scene-3d" data-quartier-hero></div></div>`);
  const hero = onglets.previousElementSibling;
  import("./voix-lt.js").then(m => m.brancherPhrase(hero)).catch(() => {});
  if (d?.creneau) {
    rebours(hero.querySelector("[data-rebours-hero]"), d.creneau);
    const debut = new Date(d.cree_le || Date.now() - 864e5).getTime(), fin = new Date(d.creneau).getTime();
    const k = Math.min(1, Math.max(0.02, (Date.now() - debut) / Math.max(1, fin - debut)));
    requestAnimationFrame(() => setTimeout(() => { const c = hero.querySelector("[data-anneau]"); if (c) c.style.strokeDashoffset = String(C * (1 - k)); }, 150));
  }
  quartier(hero.querySelector("[data-quartier-hero]"), { etiquetteMoi: tr("Chez vous"), reperes: [], cible: [0, 0, 0], camera: [7, 9, 10] });
  // Relief 3D qui suit la souris
  hero.addEventListener("pointermove", e => { const b = hero.getBoundingClientRect(); hero.style.setProperty("--rx", `${((e.clientY - b.top) / b.height - .5) * -4}deg`); hero.style.setProperty("--ry", `${((e.clientX - b.left) / b.width - .5) * 6}deg`); });
  hero.addEventListener("pointerleave", () => { hero.style.setProperty("--rx", "0deg"); hero.style.setProperty("--ry", "0deg"); });
}

/** Relief 3D léger qui suit la souris sur les cartes cliquables des espaces (ordinateur seulement, animations réduites respectées). */
function relief(vue) {
  if (vue.dataset.ltRelief || !matchMedia("(hover: hover) and (pointer: fine)").matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  vue.dataset.ltRelief = "1";
  const SEL = "a.carte, .ligne-compte, .ligne-compte-app, .tuile-tdb, .lt-connecte-tuile, .vitrine-point, .chiffre-jour, .raccourci, .tuile-chiffre";
  vue.addEventListener("pointermove", e => { const c = e.target.closest?.(SEL); if (!c) return; const b = c.getBoundingClientRect();
    c.style.setProperty("--rx", `${((e.clientY - b.top) / b.height - .5) * -5}deg`); c.style.setProperty("--ry", `${((e.clientX - b.left) / b.width - .5) * 5}deg`);
    c.style.setProperty("--mx", `${e.clientX - b.left}px`); c.style.setProperty("--my", `${e.clientY - b.top}px`); c.classList.add("lt-releve"); });
  vue.addEventListener("pointerout", e => { const c = e.target.closest?.(SEL); if (c && !c.contains(e.relatedTarget)) { c.style.removeProperty("--rx"); c.style.removeProperty("--ry"); c.classList.remove("lt-releve"); } });
}

/* ---------------------------------------------------------------- Cleaner > Agenda : « Ma journée en un coup d'œil » (vue Jour)
   Frise horaire 7 h – 21 h avec les vraies missions du jour (heure, durée, prestation), temps libres entre deux missions,
   trait « maintenant » qui avance, et le bilan du jour : temps de travail, chiffre d'affaires, net estimé avec la vraie commission. */
async function journeeCleaner(vue) {
  const j = vue.querySelector("#ma-journee");
  if (!j || j.querySelector("[data-lt-journee]")) return;
  if (j.querySelector("[data-vue-journee].choisi")?.dataset.vueJournee !== "jour") return;
  let porteur = j.parentElement; while (porteur && !porteur._missions) porteur = porteur.parentElement;
  const toutes = porteur?._missions || [];
  const titre = j.querySelector(".nav-journee b")?.textContent || "";
  // Jour affiché : celui de la frise (décalage ‹ ›) — retrouvé d'après les missions listées, sinon aujourd'hui
  const lignes = [...j.querySelectorAll(".ligne-journee")].length;
  const auj = new Date(); auj.setHours(0, 0, 0, 0);
  const memeJour = m => { const d = new Date(m.creneau); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const jours = [...new Set(toutes.filter(m => m.creneau && !["ANNULEE"].includes(m.statut)).map(memeJour))];
  const cible = /aujourd|today|oggi|hoy/i.test(titre) ? auj.getTime() : (jours.find(t => toutes.filter(m => m.creneau && memeJour(m) === t).length === lignes) ?? auj.getTime());
  const liste = toutes.filter(m => m.creneau && m.statut !== "ANNULEE" && memeJour(m) === cible).sort((a, b) => new Date(a.creneau) - new Date(b.creneau));
  if (!liste.length) return;
  const [{ monProfil }, R, { rubrique }] = await Promise.all([import("./donnees.js"), import("./regles.js"), import("./catalogue.js")]);
  const p = await monProfil().catch(() => ({})) || {};
  if (!j.isConnected || j.querySelector("[data-lt-journee]")) return;
  const { proOffert } = await import("./formules-cleaneur.js");
  const formule = p.role === "admin" || proOffert(p) || p.formule_cleaneur === "pro" ? "pro" : "gratuit", cp = p.code_postal || "";
  const H0 = 7, H1 = 21, pos = d => Math.max(0, Math.min(100, ((d.getHours() + d.getMinutes() / 60) - H0) / (H1 - H0) * 100));
  const travail = liste.reduce((t, m) => t + (Number(m.duree_min) || 0), 0), ca = liste.reduce((t, m) => t + (m.estimation_c || 0), 0);
  const net = Math.max(0, R.revenuCleaneurC(ca, formule, true, cp));   // journée : commission seule (l'abonnement Pro est mensuel)
  const blocs = liste.map((m, i) => { const d = new Date(m.creneau), f = new Date(d.getTime() + (m.duree_min || 60) * 6e4), r = rubrique(m.rubrique_id);
    return `<div class="lt-frise-bloc" style="left:${pos(d)}%;width:${Math.max(3, pos(f) - pos(d))}%;--i:${i}" title="${esc(tr(r?.nom || ""))}"><b>${heureCourte(d)}</b><span>${esc(tr(r?.nom || ""))}</span></div>`; }).join("");
  const libres = liste.slice(1).map((m, i) => { const fin = new Date(new Date(liste[i].creneau).getTime() + (liste[i].duree_min || 60) * 6e4), deb = new Date(m.creneau), min = Math.round((deb - fin) / 6e4);
    return min > 0 ? `<div class="lt-frise-libre" style="left:${pos(fin)}%;width:${pos(deb) - pos(fin)}%"><span>${hm(min)}</span></div>` : ""; }).join("");
  const graduations = Array.from({ length: H1 - H0 + 1 }, (_, k) => k % 2 ? "" : `<i style="left:${k / (H1 - H0) * 100}%"><span>${H0 + k} h</span></i>`).join("");
  j.querySelector(".nav-journee")?.insertAdjacentHTML("afterend", `<div class="lt lt-cleaner lt-journee" data-lt-journee>
    <div class="lt-frise">${graduations}${libres}${blocs}${cible === auj.getTime() ? `<div class="lt-frise-maintenant" data-maintenant></div>` : ""}</div>
    <div class="lt-journee-chiffres">
      <div><span>${tr("Missions")}</span><b>${liste.length}</b></div><div><span>${tr("Temps de travail")}</span><b>${hm(travail)}</b></div>
      <div><span>${tr("Chiffre d'affaires")}</span><b>${eur(ca)}</b></div><div class="net"><span>${tr("Net estimé")} (${tr(formule === "pro" ? "Formule Pro" : "Formule Gratuit")}${formule === "pro" ? ", " + tr("hors abonnement") : ""})</span><b>${eur(net)}</b></div>
    </div></div>`);
  const trait = j.querySelector("[data-maintenant]");
  if (trait) { const pas = () => { if (!trait.isConnected) return clearInterval(t); trait.style.left = `${pos(new Date())}%`; }; const t = setInterval(pas, 30000); pas(); }
}

/* ---------------------------------------------------------------- Cleaner > Missions disponibles : gain net sur chaque mission
   Prix affiché de la mission (le vrai) moins la vraie commission de la formule du Cleaner (Saint-Barthélemy compris). */
let profilCache = null;
async function gainsMissions(vue) {
  const cartes = [...vue.querySelectorAll("[data-dispo]")].filter(c => !c.querySelector(".lt-gain"));
  if (!cartes.length) return;
  const [{ monProfil }, R, { proOffert }] = await Promise.all([import("./donnees.js"), import("./regles.js"), import("./formules-cleaneur.js")]);
  profilCache = profilCache || await monProfil().catch(() => ({})) || {};
  const p = profilCache, formule = p.role === "admin" || proOffert(p) || p.formule_cleaneur === "pro" ? "pro" : "gratuit";
  cartes.forEach(c => {
    const b = c.querySelector(".haut b"); if (!b || c.querySelector(".lt-gain")) return;
    const centimes = Math.round(parseFloat(b.textContent.replace(/[^\d,.-]/g, "").replace(/\s/g, "").replace(",", ".")) * 100);
    if (!Number.isFinite(centimes) || centimes <= 0) return;
    const net = R.revenuCleaneurC(centimes, formule, true, p.code_postal || "");
    c.querySelector(".haut").insertAdjacentHTML("afterend", `<div class="lt-gain-ligne"><span class="lt-gain" title="${esc(tr("Après la commission de votre formule"))}">${tr("Vous touchez")} <b>${eur(net)}</b></span></div>`);
  });
}

/** Cleaner > Préparez votre lancement : anneau d'avancement du dossier (mêmes étapes et même compte que la jauge d'origine). */
function anneauDossier(vue) {
  const carte = vue.querySelector(".lancement-cleaner"); if (!carte || carte.querySelector(".lt-anneau-dossier")) return;
  const n = carte.querySelector(".demarrage-jauge b")?.textContent.match(/(\d+)\s*\/\s*(\d+)/); if (!n) return;
  const pct = Math.round(+n[1] / Math.max(1, +n[2]) * 100);
  carte.querySelector(".lancement-cleaner-haut")?.insertAdjacentHTML("beforeend", `<div class="lt lt-cleaner lt-anneau-dossier"><div class="lt-anneau" style="--p:${pct}"><span>${pct} %</span></div></div>`);
}


/* ---------------------------------------------------------------- Hôtel > Pilotage > Plan : l'étage affiché en 3D (vraies chambres, vraies couleurs d'état) */
async function etageHotel3D(vue) {
  const plan = vue.querySelector(".ht-grille-plan .ht-plan .ht-etage");
  if (!plan) return;
  const cle = [...plan.querySelectorAll("[data-ht-unite]")].map(t => t.dataset.htUnite + t.style.background).join("|");
  const prec = vue.querySelector(".lt-etage-3d");
  if (prec && prec.dataset.cle === cle) return;
  prec?._scene?.detruire?.(); prec?.remove();
  const rangees = [...plan.querySelectorAll(".ht-rangee")].slice(0, 2).map(r => [...r.querySelectorAll("[data-ht-unite]")].map(t => ({ id: t.dataset.htUnite, code: t.querySelector("b")?.textContent.replace("VIP", "").trim() || "", couleur: t.style.background })));
  const puces = [...vue.querySelectorAll("[data-ht-niveau]")], rang = Math.max(0, puces.findIndex(p => p.classList.contains("choisi")));
  plan.closest(".ht-grille-plan").insertAdjacentHTML("beforebegin", `<div class="lt lt-etage-3d" data-cle="${esc(cle)}"><div class="lt-ligne" style="justify-content:space-between"><span class="lt-sur">${tr("Étage en 3D, en direct")}</span><span class="lt-petit">${tr("Touchez une chambre pour ouvrir sa fiche")}</span></div><div class="lt-scene-3d lt-etage-3d-boite"></div></div>`);
  const bloc = vue.querySelector(".lt-etage-3d");
  const m = await import("./carte-3d.js");
  bloc._scene = await m.etage3D(bloc.querySelector(".lt-etage-3d-boite"), { rangees, etages: Math.max(1, puces.length), rang, choisir: id => vue.querySelector(`.ht-plan [data-ht-unite="${CSS.escape(id)}"]`)?.click() }).catch(() => null);
  if (!bloc._scene) bloc.remove();
}
