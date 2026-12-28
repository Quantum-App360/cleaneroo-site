// Emploi CESU, outils de l'espace (17/12/2026, choix de Michael : les 8 outils). Tout est calculé avec les vraies données.
// Employeur : cockpit du mois, déclaration Cesu en copier-coller, candidats compatibles, crédit d'impôt de l'année.
// Salarié : pointage chrono, cockpit de la semaine, simulateur « si j'accepte », planning vivant (avec ajout à l'agenda).
import { tr, traduire, LOCALE } from "./langue.js";
import { euros, REGLES } from "./regles.js";
import { esc } from "./commun.js";
import { cesuMois, cesuMinutesMois, CESU_JOURS, CESU_MOMENTS } from "./cesu.js";

const heures = min => { const h = Math.floor(min / 60), m = Math.round(min % 60); return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`; };
const aujourdhui = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const jourCourt = d => new Date(d + "T12:00:00").toLocaleDateString(LOCALE || "fr-FR", { weekday: "short", day: "numeric" });
const decimal = (c, n = 2) => (c / 100).toLocaleString("fr-FR", { minimumFractionDigits: n, maximumFractionDigits: n });
const anneau = (part, couleur = "var(--cz-a)", taille = 120) => {
  const r = 52, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, part || 0));
  return `<svg class="cz-anneau" viewBox="0 0 120 120" width="${taille}" height="${taille}" aria-hidden="true">
    <circle cx="60" cy="60" r="${r}" class="cz-anneau-fond"/><circle cx="60" cy="60" r="${r}" class="cz-anneau-trait" style="stroke:${couleur};stroke-dasharray:${(c * p).toFixed(1)} ${c.toFixed(1)}"/></svg>`;
};
const couleurDe = nom => ["#04BEE5", "#F5C451", "#FA8C66", "#1AD934", "#9B8CFF"][[...String(nom || "")].reduce((a, x) => a + x.charCodeAt(0), 0) % 5];

/* ------------------------------------------------------------------ compatibilité (offre ↔ salarié) */
/** Score de 0 à 100 : créneaux 40 %, tâches 30 %, salaire 20 %, distance 10 %. Détail renvoyé pour l'affichage. */
export function compatibilite(offre, sal) {
  const crO = Object.entries(offre.creneaux || {}).flatMap(([j, ms]) => (ms || []).map(m => j + ":" + m));
  const crS = new Set(Object.entries(sal.creneaux || {}).flatMap(([j, ms]) => (ms || []).map(m => j + ":" + m)));
  const creneaux = crO.length ? crO.filter(x => crS.has(x)).length / crO.length : 1;
  const tO = offre.taches || [], tS = new Set(sal.taches || []);
  const taches = tO.length ? tO.filter(x => tS.has(x)).length / tO.length : 1;
  const p = offre.salaire_propose_c, dmd = sal.salaire_demande_c ?? sal.salaire_souhaite_c ?? p;
  const salaire = !p || dmd <= p ? 1 : Math.max(0, 1 - (dmd - p) / p * 5);
  const distance = sal.km == null ? 0.7 : sal.km <= (sal.rayon_km || 10) ? 1 : 0.3;
  return { score: Math.round(100 * (0.4 * creneaux + 0.3 * taches + 0.2 * salaire + 0.1 * distance)), creneaux, taches, salaire, distance };
}
export function blocCompatibilite(c) {
  const ton = c.score >= 80 ? "#0DC88D" : c.score >= 55 ? "#F5C451" : "#FA8C66";
  const barre = (l, v) => `<div class="cz-crit"><span>${tr(l)}</span><i><b style="width:${Math.round(v * 100)}%"></b></i></div>`;
  return `<div class="cz-compat"><div class="cz-compat-anneau">${anneau(c.score / 100, ton, 64)}<b>${c.score}<small>%</small></b></div>
    <div class="cz-compat-detail"><span class="cz-sur">${tr("Compatibilité")}</span>${barre("Créneaux", c.creneaux)}${barre("Tâches", c.taches)}${barre("Salaire", c.salaire)}${barre("Distance", c.distance)}</div></div>`;
}

/* ================================================================== employeur */

/** Cockpit du mois : heures, salaire, coût après crédit d'impôt, compte à rebours de la déclaration. */
export function cockpitEmployeur(d, R = REGLES) {
  const contrats = (d.contrats || []).filter(c => c.statut === "EN_COURS");
  const offres = d.offres || [];
  const mois = d.mois || [];
  const moisCourant = aujourdhui().slice(0, 7) + "-01";
  const ceMois = mois.filter(m => m.mois === moisCourant);
  const aDeclarer = mois.filter(m => m.statut === "A_DECLARER" || m.statut === "EN_RETARD");
  const prevu = contrats.reduce((a, c) => a + cesuMinutesMois(c.minutes_semaine, c.rythme), 0);
  const fait = ceMois.reduce((a, m) => a + m.minutes_effectuees + m.minutes_dues, 0);
  const net = ceMois.reduce((a, m) => a + m.net_total_c, 0), cout = ceMois.reduce((a, m) => a + m.cout_estime_c, 0);
  // Le mois précédent se déclare au plus tard le 5 : avant le 5, compte à rebours ; après, « en retard » s'il n'est pas déclaré.
  const now = new Date(), retard = mois.some(m => m.statut === "EN_RETARD");
  const urgent = aDeclarer.some(m => m.statut === "A_DECLARER") && now.getDate() <= R.CESU_DECLARATION_JOUR_LIMITE;
  const limite = new Date(now.getFullYear(), now.getMonth() + (urgent ? 0 : 1), R.CESU_DECLARATION_JOUR_LIMITE, 23, 59);
  const jours = Math.max(0, Math.ceil((limite - now) / 864e5));
  const candidatures = offres.flatMap(o => o.candidatures || []).filter(k => !["REFUSEE", "ACCEPTEE"].includes(k.statut));
  if (!contrats.length) return `<div class="cz cz-clair cz-cockpit"><div class="cz-aurore"></div>
    <div class="cz-cockpit-tete"><span class="cz-sur">${tr("Mon recrutement")}</span><h2>${tr("Trouvez la bonne personne, Cleaneroo s'occupe du reste")}</h2></div>
    <div class="cz-tuiles">
      <div class="cz-tuile" style="--c:#04BEE5"><span>${tr("Offres publiées")}</span><b>${offres.filter(o => o.statut === "PUBLIEE").length}</b></div>
      <div class="cz-tuile" style="--c:#F5C451"><span>${tr("Candidatures à traiter")}</span><b>${candidatures.filter(k => k.statut === "ENVOYEE").length}</b></div>
      <div class="cz-tuile" style="--c:#0DC88D"><span>${tr("Entretiens")}</span><b>${candidatures.filter(k => k.statut.startsWith("ENTRETIEN")).length}</b></div>
      <div class="cz-tuile" style="--c:#FA8C66"><span>${tr("Contrats à signer")}</span><b>${(d.contrats || []).filter(c => c.statut === "A_SIGNER").length}</b></div>
    </div></div>`;
  return `<div class="cz cz-clair cz-cockpit"><div class="cz-aurore"></div>
    <div class="cz-cockpit-tete"><span class="cz-sur">${tr("Cockpit du mois")}</span>
      <h2>${new Date().toLocaleDateString(LOCALE || "fr-FR", { month: "long", year: "numeric" })}</h2></div>
    <div class="cz-cockpit-corps">
      <div class="cz-anneau-boite">${anneau(prevu ? fait / prevu : 0, "url(#cz-degrade)", 150)}
        <svg width="0" height="0" style="position:absolute"><defs><linearGradient id="cz-degrade" x1="0" x2="1"><stop offset="0" stop-color="#04BEE5"/><stop offset="1" stop-color="#0DC88D"/></linearGradient></defs></svg>
        <div class="cz-anneau-texte"><b>${heures(fait)}</b><span>${tr("sur")} ${heures(Math.round(prevu))} ${tr("prévues")}</span></div></div>
      <div class="cz-tuiles">
        <div class="cz-tuile" style="--c:#04BEE5"><span>${tr("Salaire net du mois")}</span><b>${euros(net)}</b></div>
        <div class="cz-tuile" style="--c:#0596C4"><span>${tr("Coût avec cotisations")}</span><b>${euros(cout)}</b></div>
        <div class="cz-tuile" style="--c:#0DC88D"><span>${tr("Après crédit d'impôt")}</span><b>${euros(cout - Math.round(cout / 2))}</b></div>
        <div class="cz-tuile${retard || urgent ? " cz-alerte" : ""}" style="--c:${retard || urgent ? "#FA8C66" : "#F5C451"}">
          <span>${tr(retard ? "Déclaration du mois précédent" : urgent ? "Déclaration à faire dans" : "Prochaine déclaration dans")}</span>
          <b>${retard ? tr("En retard") : `${jours} ${tr(jours > 1 ? "jours" : "jour")}`}</b></div>
      </div></div>
    <p class="cz-note">${tr("Montants du mois en cours, mis à jour à chaque passage confirmé. Les cotisations exactes sont calculées par l'Urssaf.")}</p></div>`;
}

/** Déclaration Cesu en copier-coller : les chiffres exacts à saisir sur cesu.urssaf.fr. */
export function blocDeclaration(m) {
  const total = m.minutes_effectuees + m.minutes_dues, h = (total / 60).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const debut = new Date(m.mois + "T12:00:00"), fin = new Date(debut.getFullYear(), debut.getMonth() + 1, 0);
  const f = d => d.toLocaleDateString("fr-FR");
  const champ = (l, v) => `<div class="cz-copie"><span>${tr(l)}</span><b>${esc(v)}</b><button type="button" class="cz-copier" data-copier="${esc(v)}">${tr("Copier")}</button></div>`;
  return `<div class="cz cz-clair cz-declaration"><span class="cz-sur">${tr("Déclaration Cesu en copier-coller")}</span>
    <ol class="cz-etapes"><li>${tr("Ouvrez")} <a href="https://www.cesu.urssaf.fr" target="_blank" rel="noopener">cesu.urssaf.fr ›</a>, ${tr("rubrique « Déclarer une rémunération ».")}</li>
      <li>${tr("Choisissez votre salarié(e) :")} <b>${esc(m.salarie || "")}</b>.</li><li>${tr("Copiez ces chiffres un par un :")}</li></ol>
    ${champ("Période", `${f(debut)} – ${f(fin)}`)}${champ("Nombre d'heures", h)}${champ("Salaire horaire net", decimal(m.salaire_net_c))}${champ("Salaire net total", decimal(m.net_total_c))}
    <p class="cz-note">${tr("Les congés payés (10 %) sont déjà compris dans le salaire horaire. Après l'envoi, revenez ici et appuyez sur « J'ai déclaré ce mois ».")}</p></div>`;
}

/** Crédit d'impôt de l'année : cumul réel + projection jusqu'à décembre, comparé au plafond légal choisi. */
export function blocCreditImpot(d, R = REGLES) {
  const an = aujourdhui().slice(0, 4), moisN = Number(aujourdhui().slice(5, 7));
  let reglage = { premiere: false, charges: 0 };
  try { reglage = { ...reglage, ...JSON.parse(localStorage.getItem("cleaneroo-cesu-plafond") || "{}") }; } catch { /* rien */ }
  const plafond = Math.min(reglage.premiere ? 1800000 : 1500000, (reglage.premiere ? 1500000 : 1200000) + 150000 * reglage.charges);
  const reel = (d.mois || []).filter(m => m.mois.startsWith(an)).reduce((a, m) => a + m.cout_estime_c, 0);
  const projete = reel + (d.contrats || []).filter(c => c.statut === "EN_COURS")
    .reduce((a, c) => a + cesuMois(c.salaire_net_c, c.minutes_semaine, c.rythme, R).coutC * (12 - moisN), 0);
  const credit = x => Math.round(Math.min(x, plafond) / 2);
  return `<div class="cz cz-clair cz-credit" data-credit><span class="cz-sur">${tr("Crédit d'impôt")} ${an}</span>
    <div class="cz-jauge"><i style="width:${Math.min(100, reel / plafond * 100).toFixed(1)}%"></i><em style="left:${Math.min(100, projete / plafond * 100).toFixed(1)}%"></em></div>
    <div class="cz-jauge-legende"><span>${tr("Dépenses de l'année :")} <b>${euros(reel)}</b></span><span>${tr("Plafond :")} <b>${euros(plafond)}</b></span></div>
    <div class="cz-tuiles">
      <div class="cz-tuile" style="--c:#0DC88D"><span>${tr("Crédit d'impôt acquis")}</span><b>${euros(credit(reel))}</b></div>
      <div class="cz-tuile" style="--c:#04BEE5"><span>${tr("Estimation à fin décembre")}</span><b>${euros(credit(projete))}</b></div></div>
    <details class="cz-reglage"><summary>${tr("Ajuster mon plafond")}</summary>
      <label class="case"><input type="checkbox" data-premiere${reglage.premiere ? " checked" : ""}> <span>${tr("C'est ma première année d'emploi d'un salarié à domicile")}</span></label>
      <label class="champ"><span>${tr("Enfants à charge, ou personnes de plus de 65 ans au foyer")}</span><select data-charges>${[0, 1, 2, 3, 4].map(n => `<option${n === reglage.charges ? " selected" : ""}>${n}</option>`).join("")}</select></label>
    </details>
    <p class="cz-note">${tr("Plafond légal : 12 000 € par an, plus 1 500 € par enfant à charge ou personne de plus de 65 ans, dans la limite de 15 000 € (18 000 € la première année). Estimation ; le montant officiel figure sur l'attestation fiscale du Cesu.")}</p></div>`;
}

export function brancherOutilsEmployeur(vue, d, R, redessinerCredit) {
  vue.querySelectorAll("[data-copier]").forEach(b => b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.dataset.copier); b.textContent = tr("Copié"); b.classList.add("ok"); setTimeout(() => { b.textContent = tr("Copier"); b.classList.remove("ok"); }, 1600); } catch { /* copie impossible */ }
  });
  const boite = vue.querySelector("[data-credit]");
  if (boite) {
    const maj = () => {
      try { localStorage.setItem("cleaneroo-cesu-plafond", JSON.stringify({ premiere: boite.querySelector("[data-premiere]").checked, charges: Number(boite.querySelector("[data-charges]").value) })); } catch { /* rien */ }
      const ouvert = boite.querySelector("details").open;
      boite.outerHTML = blocCreditImpot(d, R);
      const n = vue.querySelector("[data-credit]"); n.querySelector("details").open = ouvert; traduire(n);
      brancherOutilsEmployeur(vue, d, R);
    };
    boite.querySelector("[data-premiere]").onchange = maj; boite.querySelector("[data-charges]").onchange = maj;
  }
}

/* ================================================================== salarié */

/** Cockpit de la semaine : heures de la semaine, salaire du mois en cours, prochain passage. */
export function cockpitSalarie(d) {
  const auj = aujourdhui(), passages = d.passages || [];
  const lundi = new Date(auj + "T12:00:00"); lundi.setDate(lundi.getDate() - ((lundi.getDay() + 6) % 7));
  const dimanche = new Date(lundi); dimanche.setDate(lundi.getDate() + 6);
  const l = lundi.toLocaleDateString("sv-SE"), dm = dimanche.toLocaleDateString("sv-SE");
  const semaine = passages.filter(v => v.date >= l && v.date <= dm && !["ABSENCE_PREVUE", "ABSENCE_SALARIE"].includes(v.statut));
  const prevues = semaine.reduce((a, v) => a + v.minutes_prevues, 0);
  const faites = semaine.reduce((a, v) => a + (["CONFIRME", "CORRIGE", "A_CONFIRMER"].includes(v.statut) ? v.minutes_retenues || 0 : v.statut === "ANNULE_DU" ? v.minutes_prevues : 0), 0);
  const moisC = auj.slice(0, 7) + "-01";
  const netMois = (d.mois || []).filter(m => m.mois === moisC).reduce((a, m) => a + m.net_total_c, 0);
  const prochain = passages.find(v => (v.date > auj || (v.date === auj && ["PREVU", "FERIE"].includes(v.statut))) && ["PREVU"].includes(v.statut));
  let rebours = "";
  if (prochain) {
    const t = new Date(`${prochain.date}T${prochain.debut || "09:00"}:00`), ms = t - Date.now();
    rebours = ms <= 0 ? tr("maintenant") : ms < 864e5 ? `${Math.floor(ms / 36e5)} h ${String(Math.floor(ms % 36e5 / 6e4)).padStart(2, "0")}` : `${Math.ceil(ms / 864e5)} ${tr("jours")}`;
  }
  return `<div class="cz cz-nuit cz-cockpit"><div class="cz-aurore"></div>
    <div class="cz-cockpit-tete"><span class="cz-sur">${tr("Ma semaine")}</span><h2>${jourCourt(l)} – ${jourCourt(dm)}</h2></div>
    <div class="cz-cockpit-corps">
      <div class="cz-anneau-boite">${anneau(prevues ? faites / prevues : 0, "#1AD934", 150)}
        <div class="cz-anneau-texte"><b>${heures(faites)}</b><span>${tr("sur")} ${heures(prevues)} ${tr("prévues")}</span></div></div>
      <div class="cz-tuiles">
        <div class="cz-tuile" style="--c:#F5C451"><span>${tr("Salaire net du mois en cours")}</span><b>${euros(netMois)}</b></div>
        <div class="cz-tuile" style="--c:#04BEE5"><span>${tr("Prochain passage")}</span><b>${prochain ? rebours : "—"}</b>
          ${prochain ? `<small>${jourCourt(prochain.date)} · ${prochain.debut || ""} · ${esc(prochain.employeur || "")}</small>` : ""}</div>
        <div class="cz-tuile" style="--c:#1AD934"><span>${tr("Employeurs")}</span><b>${(d.contrats || []).filter(c => c.statut === "EN_COURS").length}</b></div>
      </div></div></div>`;
}

/** Pointage chrono du passage d'aujourd'hui : grand bouton, chrono et salaire qui défile en direct. */
export function blocPointage(v, contrat) {
  const net = contrat?.salaire_net_c || 0;
  if (v.statut === "EN_COURS") return `<div class="cz cz-nuit cz-pointage en-cours" data-zone data-chrono="${esc(v.debut_le)}" data-net="${net}">
    <span class="cz-sur">${tr("Passage en cours")} · ${esc(v.employeur || "")}</span>
    <div class="cz-chrono-disque"><div class="cz-onde"></div><b data-chrono-temps>0:00:00</b><span data-chrono-euros>+ 0,00 €</span></div>
    <button class="cz-gros-bouton fin" data-pointer="${v.id}" data-moment="fin">${tr("J'ai terminé")}</button>
    <p class="cz-note">${tr("Prévu :")} ${heures(v.minutes_prevues)} · ${euros(net)} ${tr("net par heure")}</p><p class="erreur" data-erreur hidden></p></div>`;
  return `<div class="cz cz-nuit cz-pointage" data-zone>
    <span class="cz-sur">${tr("Aujourd'hui")} · ${v.debut || ""} · ${esc(v.employeur || "")}</span>
    <button class="cz-gros-bouton" data-pointer="${v.id}" data-moment="debut"><span>${tr("Je commence")}</span><small>${heures(v.minutes_prevues)}</small></button>
    <p class="cz-note">${tr("Facultatif : vous pouvez noter vos heures ici, ou plus tard.")}</p>
    <button class="lien-bouton" data-absence="${v.id}">${tr("Je ne pourrai pas venir")}</button><p class="erreur" data-erreur hidden></p></div>`;
}
let minuteur = null;
export function lancerChrono(vue) {
  clearInterval(minuteur);
  const boite = vue.querySelector("[data-chrono]");
  if (!boite) return;
  const debut = new Date(boite.dataset.chrono).getTime(), net = Number(boite.dataset.net);
  const tick = () => {
    if (!document.body.contains(boite)) return clearInterval(minuteur);
    const s = Math.max(0, Math.floor((Date.now() - debut) / 1000));
    boite.querySelector("[data-chrono-temps]").textContent = `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
    boite.querySelector("[data-chrono-euros]").textContent = "+ " + euros(Math.floor(net * s / 3600));
  };
  tick(); minuteur = setInterval(tick, 1000);
}

/** Planning vivant : deux semaines, une couleur par employeur, jours fériés, ajout à l'agenda. */
export function planningVivant(d) {
  const auj = aujourdhui(), lundi = new Date(auj + "T12:00:00"); lundi.setDate(lundi.getDate() - ((lundi.getDay() + 6) % 7));
  const jours = Array.from({ length: 14 }, (_, i) => { const x = new Date(lundi); x.setDate(lundi.getDate() + i); return x.toLocaleDateString("sv-SE"); });
  const parJour = Object.fromEntries(jours.map(j => [j, (d.passages || []).filter(v => v.date === j)]));
  const etat = v => ({ ANNULE_DU: "annule", ABSENCE_PREVUE: "absent", ABSENCE_SALARIE: "absent", FERIE: "ferie", CONFIRME: "fait", CORRIGE: "fait", A_CONFIRMER: "fait" }[v.statut] || "");
  const aVenir = (d.passages || []).filter(v => v.date >= auj && v.statut === "PREVU");
  return `<div class="cz cz-nuit cz-planning"><div class="cz-planning-tete"><span class="cz-sur">${tr("Planning vivant")}</span>
      ${aVenir.length ? `<button class="cz-lien" data-ics>${tr("Ajouter à mon agenda")}</button>` : ""}</div>
    <div class="cz-frise">${jours.map(j => `<div class="cz-jour${j === auj ? " auj" : ""}${j < auj ? " passe" : ""}"><span>${jourCourt(j)}</span>
      ${parJour[j].map(v => `<i class="cz-bloc ${etat(v)}" style="--c:${couleurDe(v.employeur)}" title="${esc(v.employeur || "")}">${v.debut || ""}<small>${heures(v.minutes_prevues)}</small></i>`).join("")}</div>`).join("")}</div>
    <div class="cz-legende">${[...new Set((d.passages || []).map(v => v.employeur).filter(Boolean))].map(n => `<span><i style="--c:${couleurDe(n)}"></i>${esc(n)}</span>`).join("")}
      <span><i class="ferie"></i>${tr("Jour férié")}</span></div></div>`;
}
export function brancherPlanning(vue, d) {
  const b = vue.querySelector("[data-ics]");
  if (!b) return;
  b.onclick = () => {
    const pad = n => String(n).padStart(2, "0"), z = x => `${x.getUTCFullYear()}${pad(x.getUTCMonth() + 1)}${pad(x.getUTCDate())}T${pad(x.getUTCHours())}${pad(x.getUTCMinutes())}00Z`;
    const ev = (d.passages || []).filter(v => v.date >= aujourdhui() && v.statut === "PREVU").map(v => {
      const deb = new Date(`${v.date}T${v.debut || "09:00"}:00`), fin = new Date(deb.getTime() + v.minutes_prevues * 6e4);
      return `BEGIN:VEVENT\r\nUID:cesu-${v.id}@cleaneroo.fr\r\nDTSTAMP:${z(new Date())}\r\nDTSTART:${z(deb)}\r\nDTEND:${z(fin)}\r\nSUMMARY:${tr("Ménage")} · ${(v.employeur || "").replace(/[,;\\]/g, " ")}\r\nEND:VEVENT`;
    });
    const blob = new Blob([`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Cleaneroo//CESU//FR\r\n${ev.join("\r\n")}\r\nEND:VCALENDAR\r\n`], { type: "text/calendar" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "cleaneroo-passages.ics"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
}

/** Simulateur « si j'accepte » sur une offre : salaire du mois avant et après, et compatibilité avec mon profil. */
export function simulateurOffre(o, d, R = REGLES) {
  const actuel = (d.contrats || []).filter(c => c.statut === "EN_COURS").reduce((a, c) => a + cesuMois(c.salaire_net_c, c.minutes_semaine, c.rythme, R).netC, 0);
  const plus = cesuMois(o.salaire_propose_c, o.minutes_semaine, o.rythme, R).netC;
  const c = compatibilite(o, { ...d.profil, km: o.km });
  return `<div class="cz-simu"><div class="cz-simu-ligne"><span>${tr("Mon salaire net par mois")}</span>
      <b>${euros(actuel)}</b><span class="cz-fleche">›</span><b class="cz-apres">${euros(actuel + plus)}</b><em>+ ${euros(plus)}</em></div>
    ${blocCompatibilite(c)}</div>`;
}

/* ================================================================== design 2 (17/12/2026) : héros + onglets */

const moisNom = () => new Date().toLocaleDateString(LOCALE || "fr-FR", { month: "long" });
const prenomsDe = liste => [...new Set(liste.filter(Boolean))].join(tr(" et "));

/** Héros employeur : le mois en grand, une phrase qui dit où on en est, l'action du moment, et le relevé du mois (ticket). */
export function herosEmployeur(d, R = REGLES) {
  const auj = aujourdhui(), moisC = auj.slice(0, 7);
  const contrats = (d.contrats || []).filter(c => c.statut === "EN_COURS");
  // TESE (17/12/2026) : un établissement voit le salaire brut, sans coût estimé ni crédit d'impôt ; un compte qui emploie des deux façons voit les heures.
  const nT = contrats.filter(c => c.dispositif === "TESE").length;
  const mode = contrats.length ? (nT === contrats.length ? "tese" : nT ? "mixte" : "cesu") : d.tese && d.cesu === false ? "tese" : "cesu";
  const ceMois = (d.mois || []).filter(m => m.mois.startsWith(moisC));
  const fait = ceMois.reduce((a, m) => a + m.minutes_effectuees + m.minutes_dues, 0);
  const net = ceMois.reduce((a, m) => a + m.net_total_c, 0), cout = ceMois.reduce((a, m) => a + m.cout_estime_c, 0);
  const aConfirmer = (d.passages || []).filter(v => v.statut === "A_CONFIRMER");
  const aDeclarer = (d.mois || []).filter(m => m.statut === "A_DECLARER" || m.statut === "EN_RETARD");
  const cands = (d.offres || []).flatMap(o => o.candidatures || []).filter(k => k.statut === "ENVOYEE");
  const lignes = (d.passages || []).filter(v => v.date.startsWith(moisC) && v.date <= auj && !["PREVU"].includes(v.statut));
  let phrase, action;
  if (!contrats.length) {
    phrase = cands.length ? `${cands.length} ${tr(cands.length > 1 ? "personnes ont répondu à votre offre." : "personne a répondu à votre offre.")}` : tr("Publiez une offre : les salarié(e)s vérifié(e)s près de chez vous la verront.");
    action = cands.length ? ["recrutement", "Voir les candidatures"] : ["recrutement", "Publier une offre"];
  } else {
    phrase = `${prenomsDe(contrats.map(c => c.salarie))} ${tr(fait ? "a travaillé" : "n'a pas encore travaillé")}${fait ? ` ${heures(fait)}` : ""} ${tr("ce mois-ci.")}`;
    action = aConfirmer.length ? ["mois", "Confirmer les heures"]
      : aDeclarer.length ? ["mois", mode === "tese" ? "Déclarer le mois au TESE" : mode === "mixte" ? "Déclarer le mois" : "Déclarer le mois au Cesu"] : ["salaries", "Voir le planning"];
  }
  const ligne = v => `<li><span>${jourCourt(v.date)}</span><i></i><span>${v.statut === "ANNULE_DU" ? tr("annulé, dû") : v.statut === "FERIE" ? tr("férié") : heures(v.minutes_retenues ?? v.minutes_prevues)}</span></li>`;
  return `<header class="czh">
    <div class="czh-gauche">
      <p class="czh-annee">${tr(mode === "tese" ? "Mes salariés · TESE" : mode === "mixte" ? "Mes salariés" : "Mon salarié à domicile")}</p>
      <h1 class="czh-mois">${moisNom()}</h1>
      <p class="czh-phrase">${esc(phrase)}</p>
      <button type="button" class="czh-action" data-aller-onglet="${action[0]}">${tr(action[1])}</button>
      <p class="czh-role">${tr(mode === "cesu" ? "Vous êtes l'employeur et vous déclarez au Cesu. Cleaneroo trouve la personne, prépare le contrat, suit les heures et fait les calculs ; il ne touche jamais au salaire."
        : "Vous êtes l'employeur et vous déclarez avec le TESE de l'Urssaf. Cleaneroo trouve la personne, prépare le contrat et suit les heures ; il ne touche jamais au salaire.")}</p>
    </div>
    ${contrats.length ? `<aside class="czh-ticket" aria-label="${tr("Relevé du mois")}">
      <p class="czh-ticket-titre">${tr("Relevé du mois")}</p>
      ${lignes.length ? `<ul class="czh-lignes">${lignes.slice(-8).map(ligne).join("")}</ul>` : `<p class="czh-vide">${tr("Aucun passage pour l'instant ce mois-ci.")}</p>`}
      <dl class="czh-totaux">
        <div><dt>${tr("Heures")}</dt><dd>${heures(fait)}</dd></div>
        ${mode === "cesu" ? `<div><dt>${tr("Salaire net à verser")}</dt><dd>${euros(net)}</dd></div>
        <div><dt>${tr("Coût avec cotisations")}</dt><dd>${euros(cout)}</dd></div>
        <div class="czh-net"><dt>${tr("Après crédit d'impôt")}</dt><dd>${euros(cout - Math.round(cout / 2))}</dd></div>`
        : mode === "tese" ? `<div><dt>${tr("Salaire brut du mois")}</dt><dd>${euros(net)}</dd></div>` : ""}
      </dl>
      <p class="czh-ticket-note">${tr(mode === "cesu" ? "Estimation, mise à jour à chaque passage confirmé." : "Mis à jour à chaque passage confirmé. Les cotisations sont calculées par l'Urssaf avec le TESE.")}</p>
    </aside>` : ""}
  </header>`;
}

/** Onglets d'un espace : n'affiche que la partie choisie (data-onglet-panneau). */
export function ongletsEspace(liste, actif) {
  return `<nav class="czo" aria-label="${tr("Rubriques")}">${liste.map(([id, nom, n]) =>
    `<button type="button" class="czo-onglet" data-onglet="${id}" aria-pressed="${id === actif}">${tr(nom)}${n ? `<span class="czo-n">${n}</span>` : ""}</button>`).join("")}</nav>`;
}
export function brancherOnglets(vue, cle) {
  const choisir = id => {
    vue.querySelectorAll("[data-onglet]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.onglet === id)));
    vue.querySelectorAll("[data-onglet-panneau]").forEach(p => p.hidden = p.dataset.ongletPanneau !== id);
    try { sessionStorage.setItem(cle, id); } catch { /* rien */ }
    dispatchEvent(new CustomEvent("cleaneroo:sous-onglet", { detail: { id } }));   // les onglets de l'espace suivent (23/12/2026)
  };
  vue.querySelectorAll("[data-onglet]").forEach(b => b.onclick = () => choisir(b.dataset.onglet));
  vue.querySelectorAll("[data-aller-onglet]").forEach(b => b.onclick = () => { choisir(b.dataset.allerOnglet); vue.querySelector(".czo")?.scrollIntoView({ behavior: "smooth", block: "start" }); });
  let memo = null; try { memo = sessionStorage.getItem(cle); } catch { /* rien */ }
  // Arrivée par un onglet de l'espace Salarié (menu-lateral.js) : cette rubrique d'abord, une seule fois.
  if (cle === "cleaneroo-cesu-onglet-salarie") try { const v = localStorage.getItem("cleaneroo-sous-onglet-salarie"); if (v) { memo = v; localStorage.removeItem("cleaneroo-sous-onglet-salarie"); } } catch { /* rien */ }
  const premier = vue.querySelector("[data-onglet][aria-pressed=true]")?.dataset.onglet;
  choisir(memo && vue.querySelector(`[data-onglet="${memo}"]`) ? memo : premier);
}

/** Héros salarié (espace Cleaner : nuit) : la phrase du jour en grand, et à droite le pointage du jour ou l'anneau de la semaine. */
export function herosSalarie(d) {
  const auj = aujourdhui(), passages = d.passages || [];
  const duJour = passages.find(v => v.date === auj && ["PREVU", "FERIE", "EN_COURS"].includes(v.statut));
  const prochain = passages.find(v => v.date > auj && v.statut === "PREVU");
  const moisC = auj.slice(0, 7) + "-01", ceMois = (d.mois || []).filter(m => m.mois === moisC);
  const net = ceMois.reduce((a, m) => a + m.net_total_c, 0), min = ceMois.reduce((a, m) => a + m.minutes_effectuees + m.minutes_dues, 0);
  const contrat = id => (d.contrats || []).find(c => c.id === id);
  const jourLong = x => new Date(x + "T12:00:00").toLocaleDateString(LOCALE || "fr-FR", { weekday: "long", day: "numeric" });
  const phrase = duJour ? `${tr("Aujourd'hui")}, ${duJour.debut || ""} ${tr("chez")} ${esc(duJour.employeur || "")}.`
    : prochain ? `${tr("Prochain passage")} ${jourLong(prochain.date)}, ${prochain.debut || ""}, ${tr("chez")} ${esc(prochain.employeur || "")}.`
    : (d.contrats || []).some(c => c.statut === "EN_COURS") ? tr("Aucun passage prévu ces prochains jours.") : tr("Votre premier employeur vous attend dans l'onglet Offres.");
  return `<header class="czs">
    <div class="czs-gauche"><p class="czs-sur">${tr("Mon emploi CESU")}</p>
      <h1 class="czs-phrase">${phrase}</h1>
      ${(d.contrats || []).some(c => c.statut === "EN_COURS") ? `<p class="czs-mois">${tr("Ce mois-ci")} <b>${euros(net)}</b> ${tr("net pour")} <b>${heures(min)}</b></p>` : ""}
      <p class="czs-gratuit">${tr("Gratuit pour vous. Votre salaire vous est versé par votre employeur, jamais par Cleaneroo.")}</p></div>
    <div class="czs-droite">${duJour ? blocPointage(duJour, contrat(duJour.contrat_id)) : (d.contrats || []).some(c => c.statut === "EN_COURS") ? cockpitSalarie(d) : ""}</div>
  </header>`;
}

/** Question « Avez-vous reçu votre salaire ? » (28/12/2026) : seule la réponse du salarié ferme le mois ; « non » prévient l'employeur
 *  le jour même et suspend ses nouvelles offres. Le clic « J'ai payé » de l'employeur ne fait qu'indiquer un versement. Fonction pure, testée. */
export function questionSalaire(m) {
  const date = x => new Date(x + "T12:00:00").toLocaleDateString(LOCALE || "fr-FR");
  if (m.paye_le) return m.paye_indique_par === "employeur" ? `<p class="czr-note">${tr("Versement indiqué par votre employeur.")}</p>` : "";
  if (!["DECLARE", "A_DECLARER", "EN_RETARD"].includes(m.statut)) return "";
  const verse = m.verse_indique_le ? `<p class="czr-note">${tr("Votre employeur indique avoir versé ce salaire le")} ${date(m.verse_indique_le)}.</p>` : "";
  if (m.non_recu_le) return `${verse}<div class="czr-alerte"><b>${tr("Vous avez indiqué ne pas avoir reçu ce salaire")} (${date(m.non_recu_le)}).</b>
      <p>${tr("Votre employeur est prévenu et ses nouvelles offres sont suspendues. Dès que le salaire arrive, répondez oui.")}</p>
      <div class="czr-reponses"><button class="bouton plein" data-salaire-recu="${m.contrat_id}" data-mois="${m.mois}" data-recu-oui="1">${tr("Oui, je l'ai reçu")}</button>
      <a class="bouton secondaire" href="#/emploi-cesu/non-recu/${esc(m.contrat_id)}/${esc(String(m.mois).slice(0, 7))}">${tr("Suivi et recours")}</a></div></div>`;
  return `${verse}<div class="czr-question"><b>${tr("Avez-vous reçu votre salaire de ce mois ?")}</b>
      <div class="czr-reponses"><button class="bouton plein" data-salaire-recu="${m.contrat_id}" data-mois="${m.mois}" data-recu-oui="1">${tr("Oui")}</button>
      <button class="bouton secondaire" data-salaire-recu="${m.contrat_id}" data-mois="${m.mois}" data-recu-oui="0">${tr("Non")}</button></div></div>`;
}

/** Relevés du salarié : un relevé par mois et par employeur, les heures qui arrivent au fil des passages, et le suivi
 *  heures confirmées → déclaré à l'Urssaf → payé. « Payé » est indiqué par l'employeur ou confirmé par le salarié (Cleaneroo ne verse rien). */
export function relevesSalarie(d) {
  const mois = d.mois || [];
  if (!mois.length) return `<p class="czp-vide">${tr("Vos relevés arriveront ici, mois par mois, dès votre premier passage.")}</p>`;
  const etape = m => m.paye_le ? 3 : m.statut === "DECLARE" ? 2 : 1;
  const libelle = m => m.paye_le ? ["Payé", "vert"] : m.statut === "DECLARE" ? ["Déclaré à l'Urssaf, en attente de paiement", "or"]
    : m.statut === "EN_RETARD" ? ["Déclaration de l'employeur en retard", "corail"] : m.statut === "A_DECLARER" ? ["À déclarer par l'employeur", "bleu"] : ["Mois en cours", "bleu"];
  const moisNomAn = x => new Date(x + "T12:00:00").toLocaleDateString(LOCALE || "fr-FR", { month: "long", year: "numeric" });
  return `<div class="czr-liste">${mois.map(m => {
    const [l, ton] = libelle(m), e = etape(m), lignes = m.passages || [];
    return `<article class="czr" data-zone>
      <div class="czr-tete"><div><h3>${moisNomAn(m.mois)}</h3><p>${esc(m.dispositif === "TESE" ? `${m.entreprise_nom || ""} · TESE` : m.employeur || "")}</p></div><span class="czr-etat ${ton}">${tr(l)}</span></div>
      <ol class="czr-suivi" aria-label="${tr("Suivi du paiement")}">
        <li class="${e >= 1 ? "fait" : ""}">${tr("Heures confirmées")}</li>
        <li class="${e >= 2 ? "fait" : ""}">${tr("Déclaré à l'Urssaf")}${m.declare_le ? `<small>${new Date(m.declare_le + "T12:00:00").toLocaleDateString(LOCALE || "fr-FR")}</small>` : ""}</li>
        <li class="${e >= 3 ? "fait" : ""}">${tr("Payé")}${m.paye_le ? `<small>${new Date(m.paye_le + "T12:00:00").toLocaleDateString(LOCALE || "fr-FR")}</small>` : ""}</li>
      </ol>
      ${lignes.length ? `<ul class="czr-lignes">${lignes.map(v => `<li><span>${jourCourt(v.date)}</span><i></i><span>${v.statut === "ANNULE_DU" ? `${tr("annulé, dû")} · ` : v.statut === "FERIE" ? `${tr("férié")} · ` : v.statut === "A_CONFIRMER" ? `${tr("à confirmer")} · ` : ""}${heures(v.minutes || 0)}</span></li>`).join("")}</ul>` : ""}
      <dl class="czr-totaux"><div><dt>${tr("Heures")}</dt><dd>${heures((m.minutes_effectuees || 0) + (m.minutes_dues || 0))}</dd></div>
        <div><dt>${tr(m.dispositif === "TESE" ? "Salaire brut du mois" : "Salaire net attendu")}</dt><dd>${euros(m.net_total_c || 0)}</dd></div></dl>
      ${m.dispositif === "TESE" ? `<p class="czr-note">${tr("Le salaire net à recevoir figure sur votre bulletin, établi par l'Urssaf avec le TESE.")}</p>` : ""}
      ${questionSalaire(m)}
      <p class="erreur" data-erreur hidden></p></article>`;
  }).join("")}</div>
  <p class="czr-note">${tr("Votre salaire est versé par votre employeur (virement, Cesu ou Cesu+) ; Cleaneroo ne verse aucun salaire. Votre bulletin de salaire officiel est disponible dans votre espace salarié Cesu de l'Urssaf (ou envoyé par votre employeur avec le TESE).")}</p>`;
}

/* ================================================================== guide de fin de contrat (17/12/2026) */
import { cesuAncienneteMois, cesuPreavis, cesuAjouterJoursOuvrables, cesuApresPreavis, cesuIndemniteLicenciementC } from "./cesu.js";
const jj = d => d.toLocaleDateString(LOCALE || "fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const iso = d => d.toLocaleDateString("sv-SE");

/** Guide pas à pas pour mettre fin à un contrat CESU, côté employeur ou salarié. Il calcule les dates et le préavis ; l'enregistrement final
 *  passe par cesu_finir_contrat. Cleaneroo n'est pas partie au contrat : c'est une aide, pas un conseil juridique. */
export function guideFin(c, role, R = REGLES) {
  const anc = cesuAncienneteMois(c.date_debut), auj = new Date(), essai = c.fin_essai && aujourdhui() <= c.fin_essai;
  const choix = role === "employeur"
    ? [essai && ["essai", "Arrêter pendant la période d'essai"], ["licenciement", "Licenciement"], ["conventionnelle", "Rupture conventionnelle (d'un commun accord)"]]
    : [essai && ["essai", "Arrêter pendant la période d'essai"], ["demission", "Démission"], ["conventionnelle", "Rupture conventionnelle (d'un commun accord)"]];
  return `<div class="czf" data-guide-fin data-fin-contrat="${c.id}" data-role="${role}" data-anciennete="${anc}" data-debut="${c.date_debut}"
      data-net="${c.salaire_net_c}" data-minutes="${c.minutes_semaine}" data-rythme="${c.rythme}">
    <p class="czf-intro">${tr("Ancienneté :")} <b>${anc < 1 ? tr("moins d'un mois") : `${anc} ${tr(anc > 1 ? "mois" : "mois")}`}</b>.
      ${tr("Choisissez la situation : Cleaneroo calcule les dates à respecter et vous donne les modèles de lettre.")}</p>
    <div class="czf-choix">${choix.filter(Boolean).map(([v, l]) => `<label class="case"><input type="radio" name="fin-${c.id}" value="${v}"> <span>${tr(l)}</span></label>`).join("")}</div>
    <div data-etapes></div>
    <p class="czf-note">${tr("Aide fournie par Cleaneroo, qui n'est pas partie au contrat et ne donne pas de conseil juridique. Les règles viennent de la convention collective des particuliers employeurs (IDCC 3239) ; en cas de doute, renseignez-vous sur service-public.fr ou auprès d'un professionnel du droit.")}</p>
  </div>`;
}
function etapesFin(type, boite) {
  const anc = Number(boite.dataset.anciennete), auj = new Date();
  const brutMensuelC = Math.round(cesuMois(Number(boite.dataset.net), Number(boite.dataset.minutes), boite.dataset.rythme).netC * 1000 / (1000 - REGLES.CESU_TAUX_SALARIAL_PM));
  const lettre = texte => `<details class="czf-lettre"><summary>${tr("Modèle de lettre")}</summary><textarea readonly rows="8">${esc(tr(texte))}</textarea>
    <button type="button" class="cz-copier" data-copier-lettre>${tr("Copier")}</button></details>`;
  let html = "", fin = auj;
  if (type === "essai") {
    fin = new Date(auj); fin.setDate(fin.getDate() + 2);
    html = `<ol class="czf-etapes"><li><b>${tr("Prévenez l'autre partie par écrit")}</b><span>${tr("Pendant la période d'essai, il suffit de prévenir : 24 heures avant si la personne a travaillé moins de 8 jours, 48 heures avant sinon.")}</span></li>
      <li><b>${tr("Dernier jour au plus tôt :")} ${jj(fin)}</b><span>${tr("Les heures travaillées jusque-là sont payées normalement.")}</span></li></ol>`;
  } else if (type === "licenciement") {
    const entretien = cesuAjouterJoursOuvrables(auj, 5), notif = cesuAjouterJoursOuvrables(entretien, 2), p = cesuPreavis("licenciement", anc);
    fin = cesuApresPreavis(notif, p);
    const ind = cesuIndemniteLicenciementC(anc, brutMensuelC);
    html = `<ol class="czf-etapes">
      <li><b>${tr("Envoyez la convocation à un entretien préalable")}</b><span>${tr("Par lettre recommandée avec accusé de réception, ou remise en main propre contre signature. Il faut un motif réel et sérieux.")}</span>
        ${lettre("Madame, Monsieur,\n\nJe vous informe que j'envisage de mettre fin à votre contrat de travail. Je vous convoque à un entretien préalable le [date] à [heure], à mon domicile, [adresse].\n\nVeuillez agréer mes salutations distinguées.\n\n[Nom, prénom, signature]")}</li>
      <li><b>${tr("Entretien, au plus tôt le")} ${jj(entretien)}</b><span>${tr("Expliquez les raisons et écoutez la réponse. La décision ne se prend pas pendant l'entretien.")}</span></li>
      <li><b>${tr("Lettre de licenciement, au plus tôt le")} ${jj(notif)}</b><span>${tr("Par lettre recommandée avec accusé de réception, en écrivant clairement le motif.")}</span>
        ${lettre("Madame, Monsieur,\n\nÀ la suite de notre entretien du [date], je vous informe de ma décision de vous licencier pour le motif suivant : [motif précis].\n\nVotre préavis de [durée] commencera à la date de première présentation de cette lettre.\n\nVeuillez agréer mes salutations distinguées.\n\n[Nom, prénom, signature]")}</li>
      <li><b>${tr("Préavis :")} ${tr(p.libelle)}</b><span>${tr("Dernier jour au plus tôt :")} ${jj(fin)}. ${tr("Pendant le préavis, les passages continuent et sont payés.")}</span></li>
      <li><b>${tr("Indemnité de licenciement :")} ${ind ? `${tr("environ")} ${euros(ind)}` : tr("aucune (moins de 8 mois d'ancienneté)")}</b><span>${tr("Estimation à partir du salaire brut moyen ; pas d'indemnité en cas de faute grave ou lourde.")}</span></li>
      <li><b>${tr("Documents à remettre à la fin")}</b><span>${tr("Certificat de travail, attestation France Travail et reçu pour solde de tout compte, avec le dernier salaire et les heures dues.")}</span></li></ol>`;
  } else if (type === "demission") {
    const p = cesuPreavis("demission", anc); fin = cesuApresPreavis(auj, p);
    html = `<ol class="czf-etapes">
      <li><b>${tr("Prévenez votre employeur par écrit")}</b><span>${tr("Par lettre recommandée avec accusé de réception, ou remise en main propre contre signature.")}</span>
        ${lettre("Madame, Monsieur,\n\nJe vous informe de ma décision de démissionner de mon poste. Mon préavis de [durée] commencera à la réception de cette lettre.\n\nVeuillez agréer mes salutations distinguées.\n\n[Nom, prénom, signature]")}</li>
      <li><b>${tr("Préavis :")} ${tr(p.libelle)}</b><span>${tr("Dernier jour au plus tôt :")} ${jj(fin)}. ${tr("Votre employeur peut accepter de vous en dispenser.")}</span></li>
      <li><b>${tr("Documents à recevoir")}</b><span>${tr("Certificat de travail, attestation France Travail et reçu pour solde de tout compte.")}</span></li></ol>`;
  } else {
    fin = new Date(auj); fin.setDate(fin.getDate() + 45);
    html = `<ol class="czf-etapes">
      <li><b>${tr("Mettez-vous d'accord")}</b><span>${tr("Date de fin et indemnité (au moins égale à l'indemnité de licenciement), lors d'un ou plusieurs entretiens.")}</span></li>
      <li><b>${tr("Remplissez la demande en ligne")}</b><span>${tr("Sur le service officiel TéléRC, signée par les deux.")} <a href="https://www.telerc.travail.gouv.fr" target="_blank" rel="noopener">telerc.travail.gouv.fr ›</a></span></li>
      <li><b>${tr("Délais")}</b><span>${tr("15 jours pour changer d'avis, puis 15 jours ouvrables d'examen par l'administration. Le contrat s'arrête après la validation.")}</span></li></ol>`;
  }
  boite.querySelector("[data-etapes]").innerHTML = `${html}
    <div class="czf-fin" data-zone><label class="champ"><span>${tr("Date du dernier jour")}</span><input type="date" data-date-fin value="${iso(fin)}" min="${aujourdhui()}"></label>
      <label class="champ"><span>${tr("Message pour l'autre partie (facultatif)")}</span><input data-motif-fin maxlength="200"></label>
      <button type="button" class="bouton plein" data-enregistrer-fin="${type}">${tr("Enregistrer la fin du contrat")}</button><p class="erreur" data-erreur hidden></p>
      <p class="czf-note">${tr("Enregistrer ici arrête le planning après cette date et prévient l'autre partie. Cela ne remplace pas les lettres ci-dessus.")}</p></div>`;
  traduire(boite.querySelector("[data-etapes]"));
  boite.querySelectorAll("[data-copier-lettre]").forEach(b => b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.previousElementSibling.value); b.textContent = tr("Copié"); setTimeout(() => { b.textContent = tr("Copier"); }, 1600); } catch { /* rien */ }
  });
}
export function brancherGuideFin(racine, rpcFn, recharger, messageFn) {
  racine.querySelectorAll("[data-guide-fin]").forEach(boite => {
    boite.querySelectorAll("input[type=radio]").forEach(r => r.onchange = () => {
      etapesFin(r.value, boite);
      const b = boite.querySelector("[data-enregistrer-fin]");
      b.onclick = async () => {
        const z = b.closest("[data-zone]"), err = z.querySelector("[data-erreur]");
        if (!confirm(tr("Enregistrer la fin du contrat à cette date ? L'autre partie sera prévenue."))) return;
        b.disabled = true; err.hidden = true;
        try {
          const res = await rpcFn("cesu_finir_contrat", { p_contrat: boite.dataset.finContrat, p_date_fin: z.querySelector("[data-date-fin]").value,
            p_motif: z.querySelector("[data-motif-fin]").value.trim(), p_type: b.dataset.enregistrerFin });
          if (res !== "ok") throw new Error(res);
          recharger();
        } catch (x) { b.disabled = false; err.hidden = false; err.textContent = messageFn(x.message); }
      };
    });
  });
}
