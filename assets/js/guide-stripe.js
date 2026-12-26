// Paiements, le pas à pas (23/12/2026, demande de Michael) : comment Stripe fonctionne pour chacun, avec des outils simples.
// Page #/paiements, ouverte depuis le menu de chaque espace, la réservation et « Mes versements ».
//  - Client (particulier, professionnel, conciergerie, hôtel) : payer, quand on est débité, ce qui protège.
//  - Cleaner (indépendant, société) : activer ses versements sur Stripe, ce qu'il faut préparer, simulateur et date de versement.
//  - Employeur CESU / TESE : les frais de mise en relation ; le salaire, lui, passe par l'Urssaf, jamais par Stripe ni Cleaneroo.
// Toutes les valeurs viennent de REGLES. Aucune donnée bancaire n'est demandée ici ni enregistrée par Cleaneroo.
import { tr, traduire, LOCALE } from "./langue.js";
import { icone } from "./icones.js";
import { REGLES, euros, gainCleaneur, dateVersement } from "./regles.js";
import { profilMemorise, typeEspace } from "./entete.js";

const PROFILS = [["client", "Je réserve"], ["cleaner", "Je suis Cleaner"], ["employeur", "J'emploie (CESU, TESE)"]];
/** Texte traduit d'abord, valeurs ensuite : jamais de phrase à moitié traduite. */
const remplir = (t, v = {}) => tr(t).replace(/\{(\w+)\}/g, (m, k) => String(v[k] ?? m));
const jourLong = d => d.toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" });

function etapes(profil) {
  const vH = REGLES.VALIDATION_AUTO_H || 48;
  if (profil === "cleaner") return [
    ["equipe", "Préparez 3 choses", "Votre pièce d'identité, l'IBAN du compte qui recevra l'argent et votre numéro SIRET. Comptez 5 minutes."],
    ["carte-bancaire", "Ouvrez « Mes versements »", "Dans votre espace Cleaner, ouvrez « Mon compte », puis « Mes versements (IBAN) », et touchez « Activer mes versements ». Le bouton ci-dessous vous y emmène. Vous partez sur la page sécurisée de Stripe."],
    ["bouclier-coche", "Vérifiez l'adresse", "La page doit commencer par connect.stripe.com. Cleaneroo ne vous demandera jamais votre IBAN par message, e-mail ou téléphone."],
    ["document", "Remplissez votre identité", "Nom, date de naissance, adresse, puis votre activité de nettoyage. Stripe envoie un code par SMS pour vérifier votre téléphone."],
    ["paiement", "Ajoutez votre IBAN", "Il est saisi chez Stripe et reste chez Stripe : Cleaneroo ne le voit pas et ne le garde pas."],
    ["valide", "Revenez sur Cleaneroo", "Vous êtes ramené automatiquement. « Versements activés » s'affiche : c'est fini. Stripe peut parfois demander une photo de votre pièce d'identité."],
    ["horloge", "Recevez vos paiements", "Chaque mission validée vous est versée {h} h après la fin (le temps pour le client de signaler un problème), puis virée sur votre compte le vendredi.", { h: vH }]];
  if (profil === "employeur") return [
    ["equipe", "Publiez votre offre", "Gratuit. Vous choisissez la personne après un entretien, gratuit lui aussi."],
    ["document", "Signez le contrat à deux", "Les frais de mise en relation se paient à ce moment-là, une seule fois : {cesu} en CESU, {tese} HT en TESE.", { cesu: euros(REGLES.CESU_FRAIS_MER_C), tese: euros(REGLES.TESE_FRAIS_MER_HT_C) }],
    ["bouclier-coche", "Payez sur la page Stripe", "Par carte, sur une page qui commence par checkout.stripe.com. Cleaneroo ne voit jamais votre numéro de carte."],
    ["calendrier", "Chaque mois", "En CESU, {heure} par heure confirmée sont prélevés sur la même carte au début du mois suivant.", { heure: euros(REGLES.CESU_FRAIS_SERVICE_HEURE_C) }],
    ["paiement", "Le salaire, c'est l'Urssaf", "Vous déclarez et payez le salaire sur le site du Cesu (ou du TESE). Il ne passe jamais par Stripe ni par Cleaneroo."]];
  return [
    ["paiement", "Le prix d'abord", "Le prix est affiché avant de réserver, frais de service compris. Rien n'est débité sans votre accord."],
    ["bouclier-coche", "Payez sur la page Stripe", "Carte bancaire (Visa, Mastercard, CB, American Express), sur une page qui commence par checkout.stripe.com. Cleaneroo ne voit jamais votre numéro de carte."],
    ["telephone", "Confirmez avec votre banque", "Votre banque peut demander un code ou une validation dans son application : c'est normal, c'est la sécurité 3-D Secure."],
    ["calendrier", "Les passages suivants", "Pour un entretien régulier, chaque passage suivant est prélevé sur la même carte 3 jours avant. Vous pouvez arrêter à tout moment."],
    ["horloge", "Votre argent est protégé", "Le montant reste bloqué jusqu'à la fin de la prestation. Vous avez {h} h pour signaler un problème : le paiement du Cleaner attend alors la décision.", { h: vH }],
    ["document", "Votre facture", "Elle est dans votre espace dès la prestation validée, prête à télécharger."]];
}

const QUESTIONS = {
  client: [["Ma carte est refusée", "Vérifiez le plafond de paiement en ligne de votre carte dans l'application de votre banque, ou essayez une autre carte. Aucun montant n'est pris tant que le paiement n'est pas accepté."],
    ["Je dois annuler", "L'annulation est gratuite jusqu'à {h} h avant ; le montant bloqué est alors libéré par votre banque, en général en quelques jours.", { h: REGLES.ANNULATION_GRATUITE_H }],
    ["Un message me demande ma carte", "Ne répondez pas. Cleaneroo ne demande jamais votre numéro de carte par message, e-mail ou téléphone : le paiement se fait uniquement sur la page Stripe ouverte depuis le site."]],
  cleaner: [["Stripe me demande des documents", "C'est une obligation de vérification des paiements (lutte contre la fraude). Envoyez-les directement sur la page Stripe ; vos versements reprennent dès la vérification faite."],
    ["Je change de compte bancaire", "Dans « Mes versements », touchez « Modifier mes informations » : vous changez votre IBAN sur la page Stripe."],
    ["Pourquoi le vendredi ?", "Les missions validées jusqu'au mercredi sont virées le vendredi de la même semaine, les autres le vendredi suivant."]],
  employeur: [["Et si je n'embauche personne ?", "Vous ne payez rien : les frais de mise en relation ne sont dus qu'à la signature du contrat."],
    ["Le crédit d'impôt ?", "Il porte sur le salaire déclaré au Cesu. Les frais de Cleaneroo n'y ouvrent pas droit."],
    ["Où sont mes relevés ?", "Dans votre espace Emploi CESU : le relevé des heures et des frais de chaque mois."]],
};

/** Simulateur Cleaner : ce qui est versé et ce qui reste, à partir du prix payé par le client. */
function simulateurCleaner(prixE, formule) {
  const g = gainCleaneur(Math.round(prixE * 100), 120, formule);
  return `<dl class="gs-calcul"><dt>${tr("Prix payé par le client")}</dt><dd>${euros(g.prixC)}</dd>
    <dt>${tr("Commission Cleaneroo")}</dt><dd>− ${euros(g.prixC - g.verseC)}</dd>
    <dt>${tr("Frais Stripe")}</dt><dd>− ${euros(g.stripeC)}</dd>
    <dt>${tr("Cotisations Urssaf estimées")}</dt><dd>− ${euros(g.cotisationsC)}</dd>
    <dt class="gs-total">${tr("Ce qu'il vous reste")}</dt><dd class="gs-total">${euros(g.resteC)}</dd></dl>
    <p class="petit muet">${tr("Versé sur votre compte :")} ${euros(g.verseC - g.stripeC)}. ${tr("Les cotisations sont à déclarer vous-même à l'Urssaf (micro-entreprise, taux en vigueur).")}</p>`;
}
function dateVersementTexte(finMission) {
  const valide = new Date(finMission.getTime() + (REGLES.VALIDATION_AUTO_H || 48) * 3600e3);
  return `${tr("Validation au plus tard le")} <b>${jourLong(valide)}</b> · ${tr("virement le")} <b>${jourLong(dateVersement(valide))}</b>`;
}
function prelevementTexte(passage) {
  const p = new Date(passage.getTime() - 3 * 864e5);
  return `${tr("Prélèvement de ce passage le")} <b>${jourLong(p)}</b> · ${tr("montant bloqué jusqu'à la validation, puis versé au Cleaner")}`;
}

export function pageGuideStripe(vue, demande = "") {
  const t = typeEspace(profilMemorise());
  let profil = PROFILS.some(p => p[0] === demande) ? demande : (t === "cleaneur" ? "cleaner" : "client");
  const demain = new Date(Date.now() + 864e5).toISOString().slice(0, 10), semaine = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const dessiner = () => {
    const e = etapes(profil);
    vue.innerHTML = `<section class="bloc gs-page"><div class="etroit">
      <h1>${icone("carte-bancaire")} ${tr("Paiements : le pas à pas")}</h1><div class="trait-corail"></div>
      <p>${tr("Cleaneroo encaisse et verse l'argent par Stripe, prestataire de paiement agréé. Ni votre carte ni votre IBAN ne passent par Cleaneroo.")}</p>
      <div class="gs-profils" role="tablist">${PROFILS.map(([id, nom]) => `<button type="button" role="tab" aria-selected="${id === profil}" data-gs-profil="${id}">${tr(nom)}</button>`).join("")}</div>
      <ol class="gs-etapes">${e.map(([ic, titre, texte, v], i) => `<li style="--i:${i}"><span class="gs-num">${icone(ic)}<b>${i + 1}</b></span><div><h3>${tr(titre)}</h3><p>${remplir(texte, v)}</p></div></li>`).join("")}</ol>
      <section class="carte gs-outil">${profil === "cleaner" ? `<h2>${tr("Simulateur de versement")}</h2>
          <div class="gs-ligne"><label class="champ">${tr("Prix de la mission (€)")}<input type="number" min="20" max="2000" step="1" value="70" data-gs-prix inputmode="decimal"></label>
            <label class="champ">${tr("Formule")}<select data-gs-formule><option value="gratuit">${tr("Gratuite")}</option><option value="pro">Pro</option></select></label></div>
          <div data-gs-resultat></div>
          <h2>${tr("Quand serai-je payé ?")}</h2><label class="champ">${tr("Date de fin de la mission")}<input type="date" value="${demain}" data-gs-fin></label><p data-gs-date></p>
          <p><a class="bouton plein" href="#/compte/cleaneur" data-aller-versements>${tr("Activer mes versements")}</a></p>`
        : profil === "employeur" ? `<h2>${tr("Ce que vous payez à Cleaneroo")}</h2>
          <div class="gs-ligne"><label class="champ">${tr("Heures par semaine")}<input type="number" min="1" max="40" value="4" data-gs-heures></label></div><p data-gs-emploi></p>
          <p class="petit muet">${tr("Le salaire et les cotisations se déclarent au Cesu (ou au TESE) : ils ne sont pas comptés ici.")}</p>`
        : `<h2>${tr("Quand suis-je débité ?")}</h2>
          <label class="champ">${tr("Date d'un passage d'entretien régulier")}<input type="date" value="${semaine}" data-gs-passage></label><p data-gs-prelevement></p>
          <p class="petit muet">${tr("Le premier passage, lui, se paie au moment de la réservation.")}</p>`}</section>
      <section class="gs-faq"><h2>${tr("Questions fréquentes")}</h2>${QUESTIONS[profil].map(([q, r, v]) => `<details class="carte"><summary>${tr(q)}</summary><p>${remplir(r, v)}</p></details>`).join("")}</section>
      <p class="petit muet gs-securite">${icone("bouclier-coche")} ${tr("Une page de paiement Stripe ouverte depuis Cleaneroo commence toujours par checkout.stripe.com (payer) ou connect.stripe.com (recevoir). Au moindre doute, fermez-la et écrivez-nous depuis l'Aide.")}</p>
    </div></section>`;
    traduire(vue);
    vue.querySelectorAll("[data-gs-profil]").forEach(b => b.onclick = () => { profil = b.dataset.gsProfil; dessiner(); });
    // « Activer mes versements » (26/12/2026, Michael : « je ne vois pas Mes versements ») : ouvre « Mon compte » et descend jusqu'au bloc.
    vue.querySelector("[data-aller-versements]")?.addEventListener("click", () => { try { sessionStorage.setItem("cleaneroo-aller", "versements"); } catch { /* rien */ } });
    const prix = vue.querySelector("[data-gs-prix]"), formule = vue.querySelector("[data-gs-formule]"), res = vue.querySelector("[data-gs-resultat]");
    if (prix) { const maj = () => { res.innerHTML = simulateurCleaner(Math.max(0, Number(prix.value) || 0), formule.value); traduire(res); }; prix.oninput = maj; formule.onchange = maj; maj(); }
    const fin = vue.querySelector("[data-gs-fin]"), ld = vue.querySelector("[data-gs-date]");
    if (fin) { const maj = () => { const d = new Date(`${fin.value}T18:00`); ld.innerHTML = isNaN(d) ? "" : dateVersementTexte(d); traduire(ld); }; fin.oninput = maj; maj(); }
    const pas = vue.querySelector("[data-gs-passage]"), lp = vue.querySelector("[data-gs-prelevement]");
    if (pas) { const maj = () => { const d = new Date(`${pas.value}T09:00`); lp.innerHTML = isNaN(d) ? "" : prelevementTexte(d); traduire(lp); }; pas.oninput = maj; maj(); }
    const h = vue.querySelector("[data-gs-heures]"), le = vue.querySelector("[data-gs-emploi]");
    if (h) { const maj = () => { const n = Math.max(0, Number(h.value) || 0), mois = Math.round(n * 52 / 12 * REGLES.CESU_FRAIS_SERVICE_HEURE_C);
      le.innerHTML = `${tr("Une seule fois, à la signature :")} <b>${euros(REGLES.CESU_FRAIS_MER_C)}</b> · ${tr("puis environ")} <b>${euros(mois)}</b> ${tr("par mois en CESU")}`; traduire(le); }; h.oninput = maj; maj(); }
  };
  styles();
  dessiner();
}


function styles() {
  if (document.getElementById("gs-styles")) return;
  const s = document.createElement("style"); s.id = "gs-styles";
  s.textContent = `
  .gs-profils{display:flex;flex-wrap:wrap;gap:6px;margin:18px 0}.gs-profils button{border:1px solid var(--separateur,#d9e3e6);background:var(--surface,#fff);color:inherit;font:inherit;font-weight:700;padding:9px 16px;border-radius:999px;cursor:pointer}
  .gs-profils button[aria-selected=true]{background:var(--degrade,#0FA396);color:#fff;border-color:transparent}
  .gs-etapes{list-style:none;margin:0 0 20px;padding:0;display:grid;gap:12px;position:relative}
  .gs-etapes li{display:flex;gap:14px;align-items:flex-start;animation:gs-entre .45s ease both;animation-delay:calc(var(--i) * 90ms)}
  .gs-etapes h3{margin:2px 0 4px;font-size:17px}.gs-etapes p{margin:0;color:var(--texte2,#4a5b60)}
  .gs-num{position:relative;flex:none;display:grid;place-items:center;width:46px;height:46px;border-radius:15px;background:var(--degrade,#0FA396);color:#fff}
  .gs-num .ico{width:22px;height:22px}.gs-num b{position:absolute;right:-6px;top:-6px;min-width:20px;height:20px;border-radius:999px;background:var(--corail,#FA8C66);color:#fff;font-size:11px;display:grid;place-items:center}
  @keyframes gs-entre{from{opacity:0;transform:translateY(8px)}}@media (prefers-reduced-motion:reduce){.gs-etapes li{animation:none}}
  .gs-outil{padding:18px;margin:0 0 18px}.gs-outil h2{font-size:18px;margin:4px 0 10px}.gs-ligne{display:flex;flex-wrap:wrap;gap:12px}.gs-ligne .champ{flex:1 1 180px}
  .gs-calcul{display:grid;grid-template-columns:1fr auto;gap:6px 14px;margin:10px 0;font-variant-numeric:tabular-nums}.gs-calcul dt{color:var(--texte2,#4a5b60)}.gs-calcul dd{margin:0;text-align:right;font-weight:700}
  .gs-calcul .gs-total{font-size:18px;color:var(--primaire,#0FA396);border-top:1px solid var(--separateur,#d9e3e6);padding-top:6px}
  .gs-faq details{margin:8px 0;padding:12px 16px}.gs-faq summary{cursor:pointer;font-weight:700}
  .gs-securite{display:flex;gap:8px;align-items:flex-start;margin-top:16px}
  .lien-guide-paiement{display:inline-flex;align-items:center;gap:6px;font-weight:700}`;
  document.head.appendChild(s);
}
