// Espace Emploi TESE (11/12/2026, décision de Michael) : un professionnel (hôtel, camping, conciergerie, entreprise) emploie
// un Cleaner sans SIRET avec le Titre emploi service entreprise de l'Urssaf. Même promesse que le CESU (salarié, sans SIRET),
// seul l'employeur change. Cleaneroo met en relation et n'est jamais employeur. Frais payés par l'entreprise, hors taxes ;
// le salarié ne paie rien. 18 ans minimum. Parcours employeur pas encore ouvert (REGLES.TESE_OUVERT) : la page recueille
// les choix (salarié d'accord, pro intéressé) par tese_choix_salarie / tese_choix_pro (outils/base-tese.sql).
// Route : #/emploi-tese. Style : celui de la page « Pas de SIRET ? » (sans-siret.js), plus quelques classes .te-.
import { supabase, session } from "./donnees.js";
import { REGLES, euros } from "./regles.js";
import { tr, traduire, langue } from "./langue.js";
import { esc } from "./commun.js";
import { stylesSansSiret } from "./sans-siret.js";

const R = REGLES;
const S = { h: 10, semaines: 8 };
// 22/12/2026 (Michael) : le TESE est ouvert depuis le back-office ; la page le lit sur le serveur (tese_ouvert) au lieu de REGLES.TESE_OUVERT.
let OUVERT = false;
const lireOuvert = async () => { OUVERT = await supabase.rpc("tese_ouvert").then(r => r.data === true, () => false); return OUVERT; };
const rpc = async (nom, args = {}) => { const { data, error } = await supabase.rpc(nom, args); if (error) throw new Error(error.message); return data; };

function styles() {
  stylesSansSiret();
  if (document.getElementById("styles-tese")) return;
  const s = document.createElement("style"); s.id = "styles-tese";
  s.textContent = `
  .te-badge{display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border-radius:99px;border:1px solid rgba(245,196,81,.5);background:rgba(245,196,81,.12);color:#F5C451;font-size:13px;font-weight:800;letter-spacing:.08em}
  .te-badge::before{content:"";width:8px;height:8px;border-radius:50%;background:#F5C451;box-shadow:0 0 12px #F5C451;animation:tePouls 1.8s ease-in-out infinite}
  @keyframes tePouls{50%{opacity:.35}}
  .te-boutons{display:flex;gap:12px;flex-wrap:wrap;margin-top:28px}
  .te-btn2{display:inline-flex;align-items:center;justify-content:center;min-height:56px;padding:0 26px;border-radius:99px;border:1px solid rgba(124,227,193,.55);background:rgba(124,227,193,.08);color:#7CE3C1;font:inherit;font-size:17px;font-weight:800;cursor:pointer}
  .te-orbite{position:relative;aspect-ratio:1;max-width:460px;width:100%;margin:0 auto}
  .te-orbite .anneau{position:absolute;inset:8%;border-radius:50%;border:1px dashed rgba(124,227,193,.35);animation:teTour 40s linear infinite}
  .te-orbite .anneau.b{inset:22%;border-color:rgba(127,200,240,.3);animation-duration:28s;animation-direction:reverse}
  @keyframes teTour{to{transform:rotate(360deg)}}
  .te-noeud{position:absolute;transform:translate(-50%,-50%);padding:12px 16px;border-radius:18px;background:rgba(10,17,36,.92);border:1px solid rgba(255,255,255,.16);text-align:center;font-weight:800;font-size:14px;line-height:1.3;box-shadow:0 10px 40px rgba(0,0,0,.4)}
  .te-noeud small{display:block;font-weight:600;color:#8EA3C8;font-size:12px}
  .te-noeud.centre{left:50%;top:50%;padding:22px 26px;border-radius:26px;background:radial-gradient(ellipse at 50% 0%,rgba(15,163,150,.55),transparent 70%),#0A1124;border-color:rgba(124,227,193,.6);font-size:18px}
  .te-noeud.cesu{left:16%;top:22%;border-color:rgba(124,227,193,.5)}.te-noeud.tese{left:84%;top:30%;border-color:rgba(245,196,81,.6)}
  .te-noeud.cleaneroo{left:50%;top:92%;border-style:dashed;color:#BFD0E6}
  .te-noeud.tese{animation:teFlotte 5s ease-in-out infinite}@keyframes teFlotte{50%{transform:translate(-50%,-58%)}}
  .te-g3{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:24px}
  .te-carte h3{font-size:19px;margin:10px 0 6px!important}.te-carte p{color:#BFD0E6;line-height:1.5}
  .te-num{display:inline-flex;width:38px;height:38px;border-radius:12px;align-items:center;justify-content:center;font-weight:800;background:linear-gradient(135deg,#0A9BD6,#0FA396);color:#04202A}
  .te-choix{margin-top:26px;padding:24px;border-radius:26px;background:radial-gradient(ellipse at 90% 0%,rgba(245,196,81,.18),transparent 60%),#0A1124;border:1px solid rgba(245,196,81,.4)}
  .te-choix h3{font-size:22px}.te-choix p{color:#BFD0E6;margin-top:8px!important;line-height:1.5}
  .te-inter{display:flex;align-items:center;gap:14px;margin-top:16px;cursor:pointer;font-weight:800;color:#fff}
  .te-inter input{appearance:none;width:58px;height:32px;border-radius:99px;background:rgba(255,255,255,.18);position:relative;cursor:pointer;flex:none;transition:background .2s}
  .te-inter input::after{content:"";position:absolute;left:4px;top:4px;width:24px;height:24px;border-radius:50%;background:#fff;transition:left .2s}
  .te-inter input:checked{background:linear-gradient(120deg,#0FA396,#7CE3C1)}.te-inter input:checked::after{left:30px}
  .te-inter input:focus-visible{outline:3px solid #F5C451;outline-offset:3px}
  .te-ok{margin-top:10px!important;color:#7CE3C1!important;font-weight:700}
  .te-calc{display:grid;grid-template-columns:1fr 1fr;gap:22px;align-items:center}
  .te-calc label{display:block;font-weight:800;margin-top:14px}.te-calc input[type=range]{width:100%;accent-color:#0FA396;min-height:44px}
  .te-total{font-size:clamp(38px,5vw,54px);font-weight:800;color:#fff;letter-spacing:-.03em}
  .te-table{width:100%;border-collapse:collapse;margin-top:24px;font-size:16px}
  .te-table th,.te-table td{padding:14px 12px;border-bottom:1px solid rgba(255,255,255,.1);text-align:left;vertical-align:top}
  .te-table th{color:#8EA3C8;font-size:13px;letter-spacing:.12em}.te-table td:first-child{color:#BFD0E6;font-weight:700}
  .te-table .cesu{color:#7CE3C1}.te-table .tese{color:#F5C451}
  .te-boite-table{overflow-x:auto;border-radius:22px}
  .te-faq details{padding:18px 20px;border-radius:18px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);margin-top:10px}
  .te-faq summary{cursor:pointer;font-weight:800;color:#fff}.te-faq p{margin-top:10px!important;color:#BFD0E6;line-height:1.55}
  @media (max-width:980px){.te-g3,.te-calc{grid-template-columns:1fr}}
  @media (prefers-reduced-motion:reduce){.te-orbite .anneau,.te-noeud.tese,.te-badge::before{animation:none}}`;
  document.head.appendChild(s);
}

const POUR_CLEANER = [
  ["1", "Salarié de l'entreprise", "L'hôtel, le camping ou la conciergerie vous emploie directement, avec un contrat de travail écrit adapté à son activité (CDD d'extra en hôtellerie-restauration, CDD saisonnier ou CDI)."],
  ["2", "Rien à payer, jamais", "La mise en relation est payée par l'entreprise. Vous recevez votre salaire, sans frais Cleaneroo."],
  ["3", "Bulletin établi par l'Urssaf", "Avec le TESE, l'Urssaf calcule les cotisations et établit votre bulletin de salaire : congés payés, retraite et assurance maladie compris."],
  ["4", "Sans SIRET", "Pas d'entreprise à créer, pas de facture, pas de chiffre d'affaires à déclarer."],
  ["5", "Libre de choisir", "Vous acceptez ou non chaque proposition, et vous pouvez cumuler employeurs particuliers (CESU) et professionnels (TESE)."],
  ["6", "18 ans et plus", "Il faut avoir 18 ans ou plus et être autorisé à travailler en France."],
];
const ETAPES_PRO = [
  ["Adhérer au TESE", "Gratuit et en ligne sur le site de l'Urssaf. Depuis 2026, vous pouvez l'utiliser pour certains salariés seulement, par exemple vos saisonniers."],
  ["Décrire votre besoin sur Cleaneroo", "Lieu, jours, heures, tâches. Cleaneroo vous présente des Cleaners sans SIRET disponibles près de chez vous."],
  ["Signer le contrat avec le Cleaner", "C'est vous l'employeur : vous choisissez la personne et signez avec elle le contrat de travail."],
  ["Déclarer les heures au TESE", "L'Urssaf établit le bulletin de salaire et prélève les cotisations. Cleaneroo vous rappelle les heures confirmées."],
];
const COMPARE = [
  ["Employeur", "Un particulier", "Un professionnel (hôtel, camping, conciergerie, entreprise)"],
  ["Lieu de travail", "Le logement du particulier", "Les locaux de l'entreprise ou les logements qu'elle gère"],
  ["Service de l'Urssaf", "Cesu", "TESE"],
  ["Contrat", "Contrat de travail écrit au-delà de 3 heures par semaine", "Contrat de travail écrit, adapté à l'activité de l'entreprise"],
  ["Frais Cleaneroo", "Payés par le particulier", "Payés par l'entreprise, hors taxes"],
  ["Pour le salarié", "Rien à payer", "Rien à payer"],
  ["Âge minimum", "16 ans, avec l'autorisation d'un parent", "18 ans"],
];
const FAQ = [
  ["Le TESE est-il déjà ouvert sur Cleaneroo ?", "Pas encore : il ouvrira après l'emploi chez les particuliers. Dites-nous dès maintenant si vous êtes intéressé, nous vous préviendrons à l'ouverture."],
  ["Est-ce que Cleaneroo devient mon employeur ?", "Non, jamais. Votre employeur est l'entreprise qui signe le contrat avec vous. Cleaneroo met en relation et facilite les démarches."],
  ["Puis-je travailler à la fois pour des particuliers et des professionnels ?", "Oui. Le CESU pour les particuliers et le TESE pour les professionnels se cumulent, dans les limites de la durée du travail."],
  ["Combien coûte Cleaneroo à l'entreprise ?", "%MER% hors taxes de mise en relation, une fois par Cleaner recruté, puis %H% hors taxes par heure confirmée. Le salaire et les cotisations sont payés à part, par l'entreprise, via le TESE."],
  ["J'ai déjà un SIRET, est-ce pour moi ?", "Avec un SIRET, vous facturez vos prestations directement sur Cleaneroo. Le TESE est fait pour ceux qui préfèrent être salariés, sans entreprise."],
];

const DECLARER = [
  ["UNE FOIS", "Adhérer au TESE", "Sur letese.urssaf.fr, gratuitement, avec le SIRET de l'entreprise. Vous pouvez le réserver à vos salariés Cleaneroo."],
  ["AVANT LE PREMIER JOUR", "Déclarer l'embauche dans le TESE", "Saisissez le salarié dans votre espace TESE : la déclaration préalable à l'embauche (DPAE) part automatiquement à l'Urssaf. À faire au plus tôt 8 jours avant, et au plus tard avant la première heure de travail."],
  ["AVANT LE PREMIER JOUR", "Signer le contrat de travail", "Le TESE vous propose un modèle de contrat, à compléter et à signer avec le salarié."],
  ["CHAQUE MOIS, AVANT LE 5", "Déclarer les heures du mois", "Recopiez dans le volet social du TESE les heures du mois écoulé. Cleaneroo vous donnera le récapitulatif des heures confirmées, salarié par salarié, prêt à recopier."],
  ["DANS LES JOURS QUI SUIVENT", "Payer le salaire et remettre le bulletin", "Le TESE calcule le salaire net et établit le bulletin de paie. Vous versez le salaire net au salarié et lui remettez son bulletin."],
  ["LE 15 DU MOIS", "Cotisations prélevées", "L'Urssaf prélève les cotisations et l'impôt à la source sur le compte de l'entreprise. Rien d'autre à déclarer pour ces salariés."],
];
const PIECES_SALARIE = ["Une pièce d'identité", "Votre numéro de sécurité sociale", "Votre RIB, pour le versement du salaire", "Votre titre de séjour autorisant à travailler, si vous n'êtes pas citoyen européen"];

const titreSec = (sur, titre, id = "") => `<span class="ss-sur"${id ? ` id="${id}"` : ""}>${tr(sur)}</span><h2>${tr(titre)}</h2>`;

function heros() {
  return `<section class="ss-heros"><div class="ss-aurore" aria-hidden="true"></div>
    <div><span class="te-badge">${tr(OUVERT ? "OUVERT SUR CLEANEROO" : "BIENTÔT SUR CLEANEROO")}</span>
      <h1 class="ss-titre">${tr("Sans SIRET,")}<br><span style="background:linear-gradient(120deg,#7CE3C1,#F5C451);-webkit-background-clip:text;background-clip:text;color:transparent">${tr("chez les pros aussi.")}</span></h1>
      <p class="ss-lead">${tr("Avec le TESE, le service gratuit de l'Urssaf, un hôtel, un camping ou une conciergerie peut vous employer comme salarié, sans que vous ayez d'entreprise. Même promesse que le CESU : seul l'employeur change.")}</p>
      <div class="te-boutons"><button type="button" class="ss-btn" data-aller="te-cleaner">${tr("Je suis Cleaner")}</button>
        <button type="button" class="te-btn2" data-aller="te-pro">${tr("Je suis un professionnel")}</button></div></div>
    <div class="te-orbite" role="img" aria-label="${esc(tr("Le Cleaner salarié, employé par un particulier (CESU) ou par un professionnel (TESE) ; Cleaneroo met en relation."))}">
      <div class="anneau"></div><div class="anneau b"></div>
      <div class="te-noeud cesu">${tr("Particulier")}<small>CESU</small></div>
      <div class="te-noeud tese">${tr("Professionnel")}<small>TESE</small></div>
      <div class="te-noeud centre">${tr("Vous, salarié")}<small>${tr("sans SIRET")}</small></div>
      <div class="te-noeud cleaneroo">Cleaneroo<small>${tr("met en relation")}</small></div></div></section>`;
}

function cleaner() {
  return `<section class="ss-sec">${titreSec("POUR VOUS, CLEANER", "Salarié d'un professionnel, sans SIRET", "te-cleaner")}
    <div class="te-g3">${POUR_CLEANER.map(([n, t, d]) => `<div class="ss-carte te-carte"><span class="te-num">${n}</span><h3>${tr(t)}</h3><p>${tr(d)}</p></div>`).join("")}</div>
    <div class="te-choix" data-tese-choix data-mode="salarie"></div></section>`;
}

function pro() {
  return `<section class="ss-sec">${titreSec("POUR LES PROFESSIONNELS", "Hôtels, campings, conciergeries : employez sans gérer la paie", "te-pro")}
    <div class="ss-g4">${ETAPES_PRO.map(([t, d], k) => `<div class="ss-carte te-carte"><span class="te-num">${k + 1}</span><h3>${tr(t)}</h3><p>${tr(d)}</p></div>`).join("")}</div>
    <div class="ss-carte-forte" style="margin-top:22px"><div class="te-calc">
      <div><h3 style="font-size:22px">${tr("Ce que coûte Cleaneroo")}</h3>
        <label for="te-h">${tr("Heures par semaine")} : <span data-te-h>${S.h}</span> h</label><input id="te-h" type="range" min="1" max="35" step="1" value="${S.h}">
        <label for="te-s">${tr("Nombre de semaines")} : <span data-te-s>${S.semaines}</span></label><input id="te-s" type="range" min="1" max="52" step="1" value="${S.semaines}"></div>
      <div><p class="ss-lead" style="margin:0!important">${tr("Frais Cleaneroo hors taxes")}</p><div class="te-total" data-te-total></div>
        <p class="ss-lead" data-te-detail style="font-size:15px"></p>
        <p class="ss-lead" style="font-size:14px">${tr("Le salaire et les cotisations sont payés à part, par l'entreprise, via le TESE. Le salarié ne paie rien.")}</p></div></div></div>
    <div class="te-choix" data-tese-choix data-mode="pro"></div></section>`;
}

function declarer() {
  return `<section class="ss-sec">${titreSec("PAS À PAS", "Comment déclarer avec le TESE")}
    <p class="ss-lead">${tr("Cleaneroo ne fait pas les déclarations à la place de l'entreprise : c'est l'employeur qui déclare, dans son espace TESE. Voici le chemin, du premier jour à chaque fin de mois.")}</p>
    <div class="te-g3">${DECLARER.map(([quand, t, d], k) => `<div class="ss-carte te-carte"><span class="te-num">${k + 1}</span> <span class="ss-sur" style="display:inline;margin-left:8px;color:#F5C451">${tr(quand)}</span><h3>${tr(t)}</h3><p>${tr(d)}</p></div>`).join("")}</div>
    <div class="ss-g2"><div class="ss-carte"><h3 style="font-size:20px">${tr("Ce que le TESE ne fait pas")}</h3>
        <p class="ss-lead" style="font-size:16px">${tr("L'adhésion à un service de santé au travail reste obligatoire pour l'employeur, comme la mutuelle d'entreprise lorsque la convention collective la prévoit. Votre expert-comptable ou l'Urssaf peuvent vous guider.")}</p></div>
      <div class="ss-carte"><h3 style="font-size:20px">${tr("Pour vous, Cleaner : à donner à votre employeur")}</h3>
        <ul>${PIECES_SALARIE.map(x => `<li>${tr(x)}</li>`).join("")}</ul>
        <p class="ss-lead" style="font-size:15px">${tr("Ces documents vont à votre employeur, pas à Cleaneroo. Cleaneroo ne vous demandera jamais votre numéro de sécurité sociale ni vos coordonnées bancaires. Rien de plus à envoyer à Cleaneroo : votre profil Emploi sans SIRET suffit.")}</p></div></div>
    <p style="margin-top:18px"><a class="te-btn2" href="${esc(R.TESE_URL)}" target="_blank" rel="noopener">${tr("Ouvrir le site officiel du TESE")} ↗</a></p></section>`;
}

function comparatif() {
  return `<section class="ss-sec">${titreSec("CESU ET TESE", "Deux employeurs possibles, une même promesse")}
    <div class="te-boite-table"><table class="te-table"><thead><tr><th></th><th class="cesu">CESU</th><th class="tese">TESE</th></tr></thead>
      <tbody>${COMPARE.map(([a, b, c]) => `<tr><td>${tr(a)}</td><td>${tr(b)}</td><td>${tr(c)}</td></tr>`).join("")}</tbody></table></div></section>`;
}

function faq() {
  const mer = euros(R.TESE_FRAIS_MER_HT_C), h = euros(R.TESE_FRAIS_SERVICE_HEURE_HT_C);
  return `<section class="ss-sec te-faq">${titreSec("QUESTIONS", "Vos questions, nos réponses")}
    ${FAQ.map(([q, r], i) => [q, i === 0 && OUVERT ? "Oui. Les hôtels, campings et conciergeries publient leurs offres depuis le compte de leur établissement, et les Cleaners sans SIRET qui acceptent les employeurs professionnels les voient dans leur espace Emploi." : r]).map(([q, r]) => `<details><summary>${tr(q)}</summary><p>${tr(r).replace("%MER%", mer).replace("%H%", h)}</p></details>`).join("")}</section>`;
}

function final() {
  return `<section class="ss-final"><h2>${tr(OUVERT ? "Le TESE est ouvert." : "Soyez prêt pour l'ouverture.")}</h2>
    <p>${tr(OUVERT ? "Cleaner : acceptez les employeurs professionnels dans votre espace. Professionnel : publiez votre première offre depuis le compte de votre établissement." : "Cleaner ou professionnel, dites-nous dès maintenant que le TESE vous intéresse : vous serez prévenu en premier.")}</p>
    <div class="te-boutons" style="justify-content:center"><button type="button" class="ss-btn" data-aller="te-cleaner">${tr("Je suis Cleaner")}</button>
      <button type="button" class="te-btn2" data-aller="te-pro">${tr("Je suis un professionnel")}</button></div>
    <p class="ss-mention">${tr("Le TESE (Titre emploi service entreprise) est un service de l'Urssaf. L'employeur est toujours l'entreprise qui signe le contrat de travail ; Cleaneroo est un service de mise en relation et n'est jamais employeur. Réservé aux personnes de 18 ans et plus, autorisées à travailler en France. Règles générales en vigueur en décembre 2026 ; pour votre situation, consultez letese.urssaf.fr et service-public.fr.")}</p></section>`;
}

function majCalcul(vue) {
  const total = R.TESE_FRAIS_MER_HT_C + R.TESE_FRAIS_SERVICE_HEURE_HT_C * S.h * S.semaines;
  vue.querySelector("[data-te-h]").textContent = S.h;
  vue.querySelector("[data-te-s]").textContent = S.semaines;
  vue.querySelector("[data-te-total]").textContent = euros(total);
  vue.querySelector("[data-te-detail]").textContent = `${euros(R.TESE_FRAIS_MER_HT_C)} ${tr("de mise en relation")} + ${S.h * S.semaines} h × ${euros(R.TESE_FRAIS_SERVICE_HEURE_HT_C)}`;
}

/* ------------------------------------------------------------------ choix (page TESE et espace Emploi CESU) */

async function lireChoix() {
  const s = await session().catch(() => null);
  if (!s) return { connecte: false };
  const c = await rpc("tese_mes_choix").catch(() => null);
  return { connecte: true, ...(c || {}) };
}

function htmlChoix(mode, c, sombre) {
  const titre = t => sombre ? `<h3>${tr(t)}</h3>` : `<h2 class="titre-section">${tr(t)}</h2>`;
  if (mode === "salarie") {
    if (c.connecte && c.a_profil_cesu) return `${titre("Employeurs professionnels (TESE)")}
      <p>${tr(OUVERT ? "Acceptez-vous d'être employé aussi par des hôtels, campings ou conciergeries ?" : "Acceptez-vous d'être employé aussi par des hôtels, campings ou conciergeries, dès l'ouverture du TESE sur Cleaneroo ?")}</p>
      <label class="te-inter"><input type="checkbox" data-te-inter="salarie"${c.salarie ? " checked" : ""}> <span>${tr("Oui, je suis intéressé")}</span></label><p class="te-ok" data-te-ok hidden></p>`;
    return `${titre("Intéressé ? Inscrivez-vous gratuitement")}
      <p>${tr("L'inscription Emploi sans SIRET est la même pour les particuliers et les professionnels : cochez simplement la case TESE.")}</p>
      <p style="margin-top:16px"><a class="ss-btn" href="#/emploi-cesu/preinscription" data-te-cleaner>${tr("Je m'inscris gratuitement")}</a></p>`;
  }
  if (OUVERT && c.connecte && c.a_profil_cesu === false) return `${titre("Vous voulez employer un Cleaner sans SIRET ?")}
      <p>${tr("Publiez votre offre : les Cleaners sans SIRET proches de votre établissement, qui acceptent les employeurs professionnels, la voient et peuvent y répondre.")}</p>
      <p style="margin-top:16px"><a class="ss-btn" href="#/emploi-cesu/employeur">${tr("Publier une offre")}</a></p>`;
  if (OUVERT && !c.connecte) return `${titre("Vous voulez employer un Cleaner sans SIRET ?")}
      <p>${tr("Créez gratuitement le compte de votre établissement, puis publiez votre offre.")}</p>
      <p style="margin-top:16px"><a class="ss-btn" href="#/compte/hotellerie" data-te-pro>${tr("Créer le compte de mon établissement")}</a></p>`;
  if (c.connecte && c.a_profil_cesu === false) return `${titre("Vous voulez employer un Cleaner sans SIRET ?")}
      <label class="te-inter"><input type="checkbox" data-te-inter="pro"${c.pro ? " checked" : ""}> <span>${tr("Oui, mon établissement est intéressé par le TESE")}</span></label><p class="te-ok" data-te-ok hidden></p>`;
  if (c.connecte) return `${titre("Vous voulez employer un Cleaner sans SIRET ?")}<p>${tr("Connectez-vous avec le compte de votre établissement pour indiquer votre intérêt.")}</p>`;
  return `${titre("Vous voulez employer un Cleaner sans SIRET ?")}
      <p>${tr("Pré-inscrivez votre établissement : c'est gratuit, et votre intérêt pour le TESE est noté automatiquement.")}</p>
      <p style="margin-top:16px"><a class="ss-btn" href="#/compte/hotellerie" data-te-pro>${tr("Pré-inscrire mon établissement")}</a></p>`;
}

/** Remplit chaque [data-tese-choix] de la vue (page TESE, sombre, ou espace Emploi CESU, clair). */
export async function brancherChoixTese(racine) {
  const boites = [...racine.querySelectorAll("[data-tese-choix]")];
  if (!boites.length) return;
  const [c] = await Promise.all([lireChoix(), lireOuvert()]);
  for (const b of boites) {
    const sombre = !!b.closest(".ss"), mode = b.dataset.mode || "salarie";
    if (!sombre && !(c.connecte && c.a_profil_cesu)) { b.remove(); continue; }
    b.innerHTML = sombre ? htmlChoix(mode, c, true) : `<div class="carte">${htmlChoix(mode, c, false)}</div>`;
    traduire(b);
    b.querySelector("[data-te-cleaner]")?.addEventListener("click", () => { try { sessionStorage.setItem("cleaneroo-tese-cleaner", "1"); } catch { /* navigation privée */ } });
    b.querySelector("[data-te-pro]")?.addEventListener("click", () => { try { sessionStorage.setItem("cleaneroo-tese-pro", "1"); } catch { /* navigation privée */ } });
    const inter = b.querySelector("[data-te-inter]"), ok = b.querySelector("[data-te-ok]");
    if (inter) inter.onchange = async () => {
      inter.disabled = true;
      const r = await rpc(inter.dataset.teInter === "pro" ? "tese_choix_pro" : "tese_choix_salarie", { [inter.dataset.teInter === "pro" ? "p_interesse" : "p_accepte"]: inter.checked }).catch(() => "erreur");
      inter.disabled = false; ok.hidden = false;
      if (r === "age") { inter.checked = false; ok.textContent = tr("Le TESE est réservé aux 18 ans et plus. Le CESU reste ouvert dès 16 ans."); return; }
      if (r !== "ok") { inter.checked = !inter.checked; ok.textContent = tr("Le service est momentanément indisponible. Réessayez dans quelques minutes."); return; }
      ok.textContent = tr(inter.checked ? (OUVERT ? "C'est noté : les offres des professionnels proches de chez vous apparaîtront dans votre espace." : "C'est noté : vous serez prévenu dès l'ouverture.") : "C'est noté.");
    };
  }
}

/* ------------------------------------------------------------------ page */

/** Route #/emploi-tese. */
export async function pageEmploiTese(vue) {
  styles();
  await lireOuvert();
  vue.innerHTML = `<div class="ss" lang="${esc(langue)}"><div class="ss-in">${heros()}${cleaner()}${pro()}${declarer()}${comparatif()}${faq()}${final()}</div></div>`;
  traduire(vue);
  vue.querySelectorAll("[data-aller]").forEach(b => b.onclick = () => document.getElementById(b.dataset.aller)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  const h = vue.querySelector("#te-h"), s = vue.querySelector("#te-s");
  h.oninput = () => { S.h = Number(h.value); majCalcul(vue); };
  s.oninput = () => { S.semaines = Number(s.value); majCalcul(vue); };
  majCalcul(vue);
  await brancherChoixTese(vue);
}
