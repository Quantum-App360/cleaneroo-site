// Page « Un complément de revenu, sans SIRET » (10 décembre 2026, maquette validée par Michael ; route #/sans-siret).
// Elle s'adresse au particulier sans SIRET : il peut être salarié d'un particulier, par le Cesu. Règle absolue : le particulier est
// l'employeur ; Cleaneroo met en relation et n'est jamais employeur. Calculs : cesu.js (mêmes fonctions que l'espace Emploi CESU),
// avec les valeurs du serveur (cesu_parametres). Offres proches : cesu_offres_proches (outils/base-cesu-offres-proches.sql), vrais
// chiffres seulement. Visible quand le CESU l'est (cesu_visible). Illustrations de Vincent (assets/img/espaces/).
import { sansSiretAbsent, SANS_SIRET_ABSENT } from "./territoires.js";
import { supabase } from "./donnees.js";
import { REGLES, euros } from "./regles.js";
import { tr, traduire, LOCALE, langue } from "./langue.js";
import { esc } from "./commun.js";
import { cesuHeure, cesuMois, cesuPlancherNetC, reglesDepuisServeur } from "./cesu.js";
import { cesuVisible } from "./emploi-cesu.js";

let R = REGLES, etatCesu = "inscriptions";
const S = { profil: 0, droit: 0, siret: 0, mode: 0, h: 6, objC: 40000, netC: 0, employeurs: [4, 3, 0], q: 0, facile: false, lecture: false, cp: "", proches: null, cherche: false };

const IMG = "/assets/img/espaces/";
const PROFILS = [
  ["Étudiant", "Un revenu entre les cours, avec des horaires que vous choisissez.", "Possible pendant vos études. Si vous êtes étudiant étranger, votre titre de séjour limite le travail à 964 heures par an.", "service-public.fr"],
  ["Salarié", "Un complément de votre emploi, le soir ou le week-end.", "Possible en plus de votre emploi, dans la limite de 48 heures de travail par semaine en moyenne sur 12 semaines, tous emplois confondus, et jamais plus de 50 heures la même semaine.", "service-public.fr"],
  ["Retraité", "Une activité utile, quelques heures par semaine.", "Possible : les règles du cumul emploi-retraite s'appliquent ; selon votre situation, ce cumul est libre ou plafonné.", "service-public.fr"],
  ["Demandeur d'emploi", "Des heures payées en attendant un poste.", "Possible : déclarez chaque mois vos heures et votre salaire à France Travail, qui adapte votre allocation.", "francetravail.fr"],
  ["Sans activité", "Reprendre une activité, à votre rythme.", "Possible : c'est un vrai emploi salarié, avec vos droits (congés payés, retraite, assurance maladie, chômage).", "urssaf.fr"],
];
const FAQ = [
  ["Dois-je créer une entreprise ?", "Non. En CESU, vous êtes salarié du particulier. Pas de SIRET, pas de facture, pas de cotisations à verser vous-même.", "urssaf.fr"],
  ["Cleaneroo est-il mon employeur ?", "Non, jamais. Votre employeur est le particulier chez qui vous travaillez. Cleaneroo vous met en relation et facilite les démarches.", "cleaneroo.fr"],
  ["Qui déclare mes heures ?", "Le particulier valide vos heures chaque mois. À l'ouverture, Cleaneroo transmettra alors la déclaration à l'Urssaf en son nom, avec son mandat ; d'ici là, le particulier déclare lui-même sur le site de l'Urssaf. L'Urssaf calcule les cotisations et établit votre bulletin.", "urssaf.fr"],
  ["Qui me paie ?", "Le particulier qui vous emploie, par le Cesu. Vous recevez chaque mois un bulletin de salaire établi par l'Urssaf service Cesu.", "urssaf.fr"],
  ["Puis-je avoir plusieurs employeurs ?", "Oui. Chaque particulier est un employeur distinct, avec son propre contrat et ses propres déclarations.", "service-public.fr"],
  ["Combien d'heures au maximum ?", "Tous emplois confondus : 48 heures par semaine en moyenne sur 12 semaines, jamais plus de 50 heures la même semaine ; 35 heures avant 18 ans ; étudiant étranger, 964 heures par an. Sur Cleaneroo, chaque particulier propose de 2 à 7 heures par semaine : pour travailler plus, vous avez plusieurs employeurs.", "service-public.fr"],
  ["Ai-je des congés payés ?", "Oui, comme tout salarié. En CESU, ils sont le plus souvent compris dans le salaire de chaque heure (10 %).", "service-public.fr"],
  ["Ce salaire est-il imposable ?", "Oui. L'impôt est prélevé à la source par l'Urssaf, et le salaire apparaît sur votre déclaration de revenus préremplie.", "impots.gouv.fr"],
  ["Faut-il un diplôme ?", "Non, aucun diplôme n'est exigé pour l'entretien courant d'un logement.", "service-public.fr"],
  ["Puis-je refuser un emploi ?", "Oui. Chaque particulier vous propose son emploi : vous êtes libre d'accepter ou non.", "cleaneroo.fr"],
  ["Et si je crée ma micro-entreprise plus tard ?", "C'est possible à tout moment. Vous pourrez aussi travailler pour des conciergeries, des hôtels et des entreprises, avec des clients différents de vos employeurs CESU.", "service-public.fr"],
];
const DEFILE = ["Sans SIRET", "Bulletin de salaire chaque mois", "Congés payés compris", "Retraite et assurance maladie", "Libre d'accepter ou non", "Votre employeur : le particulier", "Impôt prélevé à la source"];
const COULEURS_EMP = ["#0FA396", "#0A9BD6", "#7A5CF0"];

const eur = c => euros(c);
const minutesMax = () => R.CESU_SEMAINE_MAX_MINUTES || 420;
const hMax = () => minutesMax() / 60;
const heuresSemaine = () => S.mode === 1 ? Math.max(1, Math.ceil(S.objC * 12 / (S.netC * 52))) : S.h;
const pill = on => `ss-pill${on ? " on" : ""}`;

export function stylesSansSiret() { styles(); }

function styles() {
  if (document.getElementById("styles-sans-siret")) return;
  const s = document.createElement("style"); s.id = "styles-sans-siret";
  s.textContent = `
  .ss{--nuit:#050816;--carte:#0A1124;--menthe:#7CE3C1;--turq:#0FA396;--bleu:#0A9BD6;--violet:#7A5CF0;--or:#F5C451;--texte:#E8F0FF;--doux:#BFD0E6;--gris:#8EA3C8;
    background:var(--nuit);color:var(--texte);overflow:hidden;font-family:inherit;margin:0 calc(50% - 50vw + var(--sb, 0px) / 2);padding:0 0 40px}
  .ss *{box-sizing:border-box}.ss-in{max-width:1240px;margin:0 auto;padding:0 22px}
  .ss h1,.ss h2,.ss h3{color:#fff;letter-spacing:-.03em;margin:0}.ss h2{font-size:clamp(28px,4vw,40px)}.ss p{margin:0}
  .ss a{color:var(--menthe)}
  .ss-outils{display:flex;gap:8px;justify-content:flex-end;padding:16px 0 0;flex-wrap:wrap}
  .ss-acc{min-height:44px;padding:0 16px;border-radius:99px;border:1px solid rgba(255,255,255,.22);background:transparent;color:var(--doux);font:inherit;font-weight:800;cursor:pointer}
  .ss-acc.on{border-color:var(--or);background:rgba(245,196,81,.15);color:var(--or)}
  .ss-heros{position:relative;display:grid;grid-template-columns:1.1fr .9fr;gap:40px;align-items:center;padding:30px 0 50px}
  .ss-aurore{position:absolute;left:-30%;top:-40%;width:160%;height:120%;z-index:0;pointer-events:none;background:radial-gradient(ellipse at 28% 45%,rgba(15,163,150,.5),transparent 55%),radial-gradient(ellipse at 78% 35%,rgba(10,155,214,.35),transparent 55%);filter:blur(40px);animation:ssAurore 18s ease-in-out infinite}
  .ss-heros>*{position:relative;z-index:1}.ss-heros>.ss-aurore{position:absolute;z-index:0}
  .ss-chip{display:inline-flex;padding:8px 16px;border-radius:99px;background:rgba(124,227,193,.12);border:1px solid rgba(124,227,193,.4);color:var(--menthe);font-weight:700;font-size:15px}
  .ss-titre{margin-top:18px!important;font-size:clamp(40px,6vw,68px);line-height:1.02;letter-spacing:-.045em;font-weight:800}
  .ss-titre span{background:linear-gradient(90deg,var(--menthe),var(--bleu));-webkit-background-clip:text;background-clip:text;color:transparent}
  .ss-sous{margin-top:18px!important;max-width:640px;font-size:clamp(17px,1.8vw,21px);line-height:1.55;color:var(--doux)}.ss-sous b{color:#fff}
  .ss.facile .ss-sous{font-size:clamp(20px,2.2vw,24px)}
  .ss-cta{display:flex;flex-wrap:wrap;gap:12px;margin-top:26px}
  .ss-btn{display:inline-flex;align-items:center;justify-content:center;min-height:56px;padding:0 28px;border:0;border-radius:99px;background:linear-gradient(120deg,#0A9BD6,#0FA396 60%,#7CE3C1);color:#04202A!important;font:inherit;font-size:17px;font-weight:800;cursor:pointer;text-decoration:none;box-shadow:0 0 40px rgba(15,163,150,.5)}
  .ss-btn2{display:inline-flex;align-items:center;min-height:56px;padding:0 24px;border-radius:99px;border:1px solid rgba(124,227,193,.6);background:rgba(124,227,193,.08);color:var(--menthe);font:inherit;font-size:16px;font-weight:800;cursor:pointer}
  .ss-employeur{display:flex;gap:12px;align-items:flex-start;margin-top:22px;padding:12px 16px;border-radius:16px;background:rgba(5,8,22,.6);border:1px solid rgba(245,196,81,.55);font-size:16px;line-height:1.45;max-width:640px}
  .ss-employeur i{flex:0 0 26px;height:26px;border-radius:50%;background:var(--or);color:var(--nuit);font-style:normal;font-weight:800;display:grid;place-items:center}
  .ss-chiffres{display:flex;gap:26px;margin-top:26px;flex-wrap:wrap}.ss-chiffres b{display:block;font-size:30px;color:#fff;letter-spacing:-.03em}.ss-chiffres span{font-size:14px;color:var(--gris)}
  .ss-photo{position:relative;height:540px;border-radius:34px;background:#0A1124 center/cover no-repeat;box-shadow:0 0 0 2px rgba(255,255,255,.22),0 40px 90px -20px rgba(0,0,0,.8);overflow:hidden;animation:ssFlotte 6s ease-in-out infinite}
  .ss-photo::after{content:"";position:absolute;top:0;bottom:0;width:30%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.25),transparent);animation:ssBalaie 4.5s cubic-bezier(.6,0,.4,1) infinite}
  .ss-etiquette{position:absolute;padding:12px 16px;border-radius:16px;background:rgba(5,8,22,.86);border:1px solid rgba(124,227,193,.45);font-size:14px;z-index:2}
  .ss-etiquette b{display:block;font-size:12px;letter-spacing:.12em;color:var(--menthe)}
  .ss-mois{left:24px;right:24px;bottom:22px}.ss-mois .barre{height:10px;border-radius:5px;background:rgba(255,255,255,.1);margin:8px 0 4px;overflow:hidden}
  .ss-mois .barre i{display:block;height:100%;border-radius:5px;background:linear-gradient(90deg,#0FA396,#7CE3C1);animation:ssRemplit 3.2s cubic-bezier(.2,.8,.2,1) infinite alternate}
  .ss-defile{overflow:hidden;border-top:1px solid rgba(255,255,255,.08);border-bottom:1px solid rgba(255,255,255,.08);padding:14px 0}
  .ss-defile div{display:flex;gap:44px;width:max-content;white-space:nowrap;font-size:17px;font-weight:700;color:var(--doux);animation:ssDefile 40s linear infinite}
  .ss-defile span::before{content:"● ";color:var(--menthe)}
  .ss-sec{padding:60px 0 10px}.ss-sur{font-size:13px;font-weight:800;letter-spacing:.2em;color:var(--menthe);display:block;margin-bottom:6px}
  .ss-lead{margin-top:10px!important;font-size:18px;color:var(--gris);line-height:1.5}
  .ss-carte{padding:24px;border-radius:26px;background:linear-gradient(160deg,rgba(255,255,255,.07),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.12)}
  .ss-carte-forte{padding:26px;border-radius:26px;background:radial-gradient(ellipse at 85% 0%,rgba(15,163,150,.38),transparent 60%),var(--carte);border:1px solid rgba(124,227,193,.4)}
  .ss-g4{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-top:24px}.ss-g2{display:grid;grid-template-columns:1fr 1fr;gap:22px;margin-top:24px}.ss-g5{display:grid;grid-template-columns:repeat(5,1fr);gap:14px;margin-top:24px}
  .ss-role .img{height:150px;border-radius:18px;margin-bottom:14px;background:#0A1124 center/cover no-repeat;display:grid;place-items:center;font-size:28px;font-weight:800}
  .ss-role small{display:block;font-size:12px;font-weight:800;letter-spacing:.14em}.ss-role b{display:block;font-size:22px;color:#fff;margin-top:4px}.ss-role p{margin-top:8px!important;color:var(--doux);font-size:16px;line-height:1.5}
  .ss.facile .ss-role p{font-size:19px}
  .ss-role.cleaneroo{border-style:dashed;border-color:rgba(245,196,81,.6)}
  .ss-retenir{margin-top:16px;padding:16px 20px;border-radius:16px;background:rgba(245,196,81,.08);border:1px solid rgba(245,196,81,.45);font-size:17px;line-height:1.5}.ss-retenir b{color:var(--or)}
  .ss-profil{text-align:left;min-height:140px;padding:20px;border-radius:22px;cursor:pointer;border:1px solid rgba(255,255,255,.12);background:linear-gradient(160deg,rgba(255,255,255,.07),rgba(255,255,255,.02));color:var(--texte);font:inherit}
  .ss-profil.on{border-color:var(--menthe);background:linear-gradient(160deg,rgba(124,227,193,.22),rgba(124,227,193,.04))}.ss-profil b{display:block;font-size:19px;color:#fff}.ss-profil span{display:block;margin-top:8px;font-size:15px;line-height:1.45;color:var(--doux)}
  .ss-q{margin-bottom:22px}.ss-q b{display:block;font-size:18px;color:#fff;margin-bottom:12px}.ss-choix{display:flex;flex-wrap:wrap;gap:10px}
  .ss-pill{min-height:46px;padding:0 18px;border-radius:99px;cursor:pointer;font:inherit;font-size:15px;font-weight:700;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.05);color:var(--texte)}
  .ss-pill.on{border-color:var(--menthe);background:var(--menthe);color:var(--nuit)}
  .ss-verdict small{font-size:13px;font-weight:800;letter-spacing:.18em}.ss-verdict h3{margin-top:8px;font-size:clamp(24px,3vw,32px);line-height:1.15}.ss-verdict p{margin-top:12px!important;font-size:18px;line-height:1.55;color:#D7E2F2}
  .ss-regle{display:flex;gap:12px;margin-top:10px;padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.06);font-size:16px;line-height:1.45}
  .ss-src{margin-top:14px!important;font-size:14px;color:var(--gris)}
  .ss-etapes{position:relative;display:grid;grid-template-columns:repeat(4,1fr);gap:22px;margin-top:34px;text-align:center}
  .ss-etapes::before{content:"";position:absolute;left:10%;right:10%;top:34px;height:3px;background:linear-gradient(90deg,#0FA396,#0A9BD6,#7A5CF0,#F5C451);opacity:.7}
  .ss-etape i{position:relative;display:inline-grid;place-items:center;width:68px;height:68px;border-radius:50%;color:var(--nuit);font-size:26px;font-weight:800;font-style:normal}
  .ss-etape b{display:block;margin-top:14px;font-size:20px;color:#fff}.ss-etape p{margin-top:8px!important;font-size:16px;line-height:1.5;color:var(--doux)}
  .ss-etape em{display:inline-block;margin-top:10px;padding:6px 12px;border-radius:99px;background:rgba(255,255,255,.07);font-size:13px;font-weight:700;font-style:normal}
  .ss-mode{display:inline-flex;gap:6px;padding:6px;border-radius:99px;background:rgba(255,255,255,.05);margin-bottom:20px}
  .ss-mode button{min-height:42px;padding:0 18px;border-radius:99px;border:0;cursor:pointer;font:inherit;font-size:15px;font-weight:800;background:transparent;color:var(--doux)}.ss-mode button.on{background:var(--menthe);color:var(--nuit)}
  .ss-compteur{display:flex;align-items:center;gap:16px;margin-top:12px}.ss-rond{width:54px;height:54px;border-radius:50%;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.06);color:#fff;font:inherit;font-size:26px;cursor:pointer}
  .ss-compteur b{font-size:52px;letter-spacing:-.04em;color:#fff;min-width:140px;text-align:center}
  .ss-gros{font-size:clamp(52px,7vw,82px);letter-spacing:-.05em;color:#fff;font-weight:800;line-height:1.05}
  .ss-barres{display:grid;gap:14px;margin-top:22px}.ss-barres div div{height:12px;border-radius:6px;background:rgba(255,255,255,.08);margin-top:6px;overflow:hidden}.ss-barres i{display:block;height:100%;border-radius:6px;transition:width .6s}
  .ss-ligne{display:flex;justify-content:space-between;gap:10px;font-size:16px}
  .ss-info{margin-top:16px;padding:14px 16px;border-radius:16px;background:rgba(10,155,214,.1);border:1px solid rgba(127,200,240,.4);font-size:15px;line-height:1.5}.ss-info b{color:#7FC8F0}
  .ss-emp{display:grid;grid-template-columns:140px 1fr auto;gap:14px;align-items:center;padding:14px 0;border-bottom:1px solid rgba(255,255,255,.08)}
  .ss-emp .pas{display:flex;align-items:center;gap:10px}.ss-emp .pas b{min-width:64px;text-align:center;font-size:22px;color:#fff}
  .ss-emp .pas button{width:44px;height:44px;border-radius:50%;border:1px solid rgba(255,255,255,.3);background:transparent;color:#fff;font:inherit;font-size:22px;cursor:pointer}
  .ss-pile{display:flex;height:26px;border-radius:13px;overflow:hidden;background:rgba(255,255,255,.07);margin-top:18px;position:relative}
  .ss-pile i{display:block;height:100%}.ss-repere{position:absolute;top:-4px;bottom:-4px;width:2px;background:var(--or)}
  .ss-controles{display:grid;gap:8px;margin-top:16px}.ss-controle{display:flex;gap:10px;font-size:16px;line-height:1.45}.ss-controle i{font-style:normal;font-weight:800}
  .ss-champ{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}.ss-champ input{flex:1;min-width:180px;min-height:54px;padding:0 18px;border-radius:16px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.06);color:#fff;font:inherit;font-size:18px}
  .ss-bulletin{padding:28px 32px;border-radius:22px;background:#F7FAFC;color:#0B1B2B;box-shadow:0 30px 80px -20px rgba(0,0,0,.7)}
  .ss-bulletin .l{display:flex;justify-content:space-between;gap:12px;padding:11px 0;border-bottom:1px solid #DCE3EC;font-size:16px}.ss-bulletin .l.fort{font-size:18px;font-weight:800;color:#0B7A6F}
  .ss-circuit{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px}.ss-circuit span{padding:7px 12px;border-radius:99px;font-size:13px;font-weight:800}
  .ss-droit{display:flex;gap:14px;align-items:flex-start;padding:14px 16px;border-radius:18px;background:linear-gradient(160deg,rgba(255,255,255,.07),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.1)}
  .ss-droit i{flex:0 0 40px;height:40px;border-radius:12px;display:grid;place-items:center;font-weight:800;font-style:normal;color:var(--nuit)}.ss-droit b{color:#fff;font-size:17px}.ss-droit p{color:var(--doux);font-size:15px;margin-top:3px!important}
  .ss-contrat{position:relative;padding:32px 36px;border-radius:20px;background:#FBFCFE;color:#0B1B2B;box-shadow:0 30px 80px -20px rgba(0,0,0,.75)}
  .ss-contrat .l{display:grid;grid-template-columns:190px 1fr;gap:14px;padding:10px 0;border-bottom:1px solid #DCE3EC;font-size:16px}.ss-contrat .l span{color:#5B6B7C}
  .ss-tampon{position:absolute;top:20px;right:20px;transform:rotate(8deg);padding:7px 13px;border:2px solid #0FA396;border-radius:10px;color:#0FA396;font-weight:800;font-size:13px;letter-spacing:.1em}
  .ss-sig{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:20px}.ss-sig div{padding:14px;border:1px dashed #9FB0C3;border-radius:12px;font-size:14px;color:#5B6B7C}.ss-sig b{display:block;color:#0B1B2B;font-size:16px}
  .ss-annee{display:flex;align-items:flex-end;gap:6px;height:150px;margin-top:16px}.ss-annee div{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:6px;height:100%}
  .ss-annee i{width:100%;border-radius:6px 6px 2px 2px;background:linear-gradient(180deg,#7CE3C1,#0FA396)}.ss-annee span{font-size:11px;color:var(--gris)}
  .ss-faq{display:flex;flex-wrap:wrap;gap:10px;align-content:flex-start}.ss-faq .ss-pill{text-align:left;min-height:48px;line-height:1.3;padding:10px 16px}
  .ss-comp ul{list-style:none;margin:14px 0 0;padding:0;display:grid;gap:10px;font-size:17px}.ss-comp li::before{content:"✓  ";font-weight:800;color:var(--menthe)}
  .ss-emp-photo{height:420px;border-radius:30px;background:#0A1124 center/cover no-repeat;box-shadow:0 0 0 2px rgba(255,255,255,.18)}
  .ss-final{margin-top:70px;padding:56px 30px;border-radius:34px;text-align:center;background:radial-gradient(ellipse at 20% 0%,rgba(15,163,150,.5),transparent 60%),radial-gradient(ellipse at 90% 100%,rgba(122,92,240,.35),transparent 60%),var(--carte);border:1px solid rgba(124,227,193,.35)}
  .ss-final h2{font-size:clamp(30px,4.5vw,50px)}.ss-final p{margin:14px auto 0!important;max-width:760px;font-size:19px;color:var(--doux)}
  .ss-mention{margin:24px auto 0!important;max-width:900px;font-size:13px!important;line-height:1.6;color:var(--gris)!important}
  .ss button:focus-visible,.ss a:focus-visible,.ss input:focus-visible{outline:3px solid #fff;outline-offset:3px}
  .ss-bandeau{padding:26px 0 8px}
  .ss-bandeau a{display:flex;align-items:center;gap:18px;padding:16px 20px;border-radius:24px;text-decoration:none;color:#E8F0FF;background:radial-gradient(ellipse at 10% 0%,rgba(15,163,150,.45),transparent 60%),#0A1124;border:1px solid rgba(124,227,193,.45);box-shadow:0 20px 50px -20px rgba(15,163,150,.6)}
  .ss-bandeau-photo{flex:0 0 84px;height:84px;border-radius:18px;background:#0A1124 center/cover no-repeat}
  .ss-bandeau-texte{flex:1;display:grid;gap:6px}.ss-bandeau-texte b{font-size:clamp(19px,2.3vw,26px);letter-spacing:-.02em;color:#fff}
  .ss-bandeau-texte b span{background:linear-gradient(90deg,#7CE3C1,#0A9BD6);-webkit-background-clip:text;background-clip:text;color:transparent}
  .ss-bandeau-texte small{font-size:15px;line-height:1.45;color:#BFD0E6}
  .ss-bandeau-cta{flex:0 0 auto;display:inline-flex;align-items:center;min-height:50px;padding:0 22px;border-radius:99px;background:linear-gradient(120deg,#0A9BD6,#0FA396 60%,#7CE3C1);color:#04202A;font-weight:800}
  @media (max-width:640px){.ss-bandeau a{flex-wrap:wrap}.ss-bandeau-photo{flex-basis:64px;height:64px}.ss-bandeau-cta{width:100%;justify-content:center}}
  .ss.ss-accueil{position:relative;padding:70px 0;margin:30px 0 10px}
  .ss-accueil .ss-in{position:relative;z-index:1}
  .ss-accueil-grille{display:grid;grid-template-columns:1.15fr .85fr;gap:40px;align-items:center}
  .ss-accueil-simu{margin-top:24px;padding:18px 20px;border-radius:22px;background:rgba(255,255,255,.05);border:1px solid rgba(124,227,193,.3)}
  .ss-accueil-simu>span{display:block;font-size:13px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:var(--menthe);margin-bottom:10px}
  .ss-accueil-simu p{margin-top:12px!important;font-size:16px;color:var(--doux)}.ss-accueil-montant{font-size:clamp(34px,4vw,46px);color:#fff;letter-spacing:-.03em;margin-right:6px}
  .ss-accueil-visuel{position:relative;height:460px}
  .ss-accueil-carte{position:absolute;margin:0;width:62%;height:330px;border-radius:28px;background:#0A1124 center/cover no-repeat;box-shadow:0 0 0 2px rgba(255,255,255,.2),0 30px 70px -20px rgba(0,0,0,.8);animation:ssFlotte 7s ease-in-out infinite}
  .ss-accueil-carte.c1{left:0;top:0}.ss-accueil-carte.c2{right:0;bottom:0;animation-delay:-3s}
  .ss-accueil-carte figcaption{position:absolute;left:14px;bottom:14px;padding:10px 14px;border-radius:14px;background:rgba(5,8,22,.85);font-size:14px;color:var(--doux)}
  .ss-accueil-carte figcaption b{display:block;color:#fff;font-size:17px}
  .ss-accueil-cleaneroo{left:50%;top:50%;transform:translate(-50%,-50%);border-color:rgba(245,196,81,.7)!important;border-style:dashed!important;white-space:nowrap}
  .ss-accueil-cleaneroo b{color:var(--or)!important}
  @media (max-width:980px){.ss-accueil-grille{grid-template-columns:1fr}.ss-accueil-visuel{height:380px}.ss-accueil-carte{height:260px}}
  /* 14/12/2026 (Vincent : « le visu beug ») : sur téléphone les deux photos et l'étiquette Cleaneroo se chevauchaient et cachaient
     « Vous · Le salarié ». Elles s'empilent maintenant : photo du salarié, étiquette au milieu, photo du particulier. */
  @media (max-width:600px){.ss-accueil{padding:44px 0}.ss-accueil-visuel{height:auto;display:flex;flex-direction:column}
    .ss-accueil-carte{position:relative;width:88%;height:200px}.ss-accueil-carte.c1{order:1}.ss-accueil-carte.c2{order:3;margin-left:auto}
    .ss-accueil-cleaneroo{order:2;position:relative;left:auto;top:auto;transform:none;align-self:center;margin:-14px 0;white-space:normal;text-align:center;max-width:92%;z-index:3}}
  @keyframes ssAurore{0%,100%{transform:translate(-6%,0)}50%{transform:translate(5%,-4%)}}
  @keyframes ssFlotte{0%,100%{transform:translateY(0)}50%{transform:translateY(-10px)}}
  @keyframes ssBalaie{from{transform:translateX(-120%) skewX(-18deg)}to{transform:translateX(420%) skewX(-18deg)}}
  @keyframes ssRemplit{from{width:0}to{width:100%}}
  @keyframes ssDefile{from{transform:translateX(0)}to{transform:translateX(-50%)}}
  @media (prefers-reduced-motion: reduce){.ss-aurore,.ss-photo,.ss-photo::after,.ss-mois .barre i,.ss-defile div{animation:none}}
  @media (max-width:980px){.ss-heros,.ss-g2{grid-template-columns:1fr}.ss-g4{grid-template-columns:1fr 1fr}.ss-g5{grid-template-columns:1fr 1fr}.ss-photo{height:380px}.ss-etapes{grid-template-columns:1fr 1fr}.ss-etapes::before{display:none}}
  @media (max-width:600px){.ss-g4,.ss-g5,.ss-etapes{grid-template-columns:1fr}.ss-emp{grid-template-columns:1fr}.ss-contrat .l{grid-template-columns:1fr;gap:2px}.ss-contrat,.ss-bulletin{padding:22px}.ss-photo{height:300px}.ss-compteur b{font-size:40px;min-width:100px}}
  `;
  document.head.appendChild(s);
}

/* ------------------------------------------------------------------ morceaux */

function heros() {
  const net = cesuMois(S.netC, heuresSemaine() * 60, "semaine", R).netC;
  const texte = S.facile ? `${tr("Vous pouvez travailler chez un particulier. Il est votre patron. Il vous paie chaque mois.")} <b>${tr("Pas besoin de SIRET.")}</b>`
    : `${tr("Avec le CESU, un particulier vous emploie directement pour l'entretien de son logement. Vous êtes son salarié :")} <b>${tr("pas d'entreprise à créer, pas de facture, pas de cotisations à payer vous-même.")}</b>`;
  return `<div class="ss-outils"><button type="button" class="ss-acc${S.lecture ? " on" : ""}" data-ss-ecouter aria-pressed="${S.lecture}">${tr(S.lecture ? "Arrêter la lecture" : "Écouter la page")}</button>
      <button type="button" class="ss-acc${S.facile ? " on" : ""}" data-ss-facile aria-pressed="${S.facile}">${tr("Facile à lire")}</button></div>
    <div class="ss-heros"><div class="ss-aurore" aria-hidden="true"></div>
      <div><span class="ss-chip">${tr("Emploi CESU · pour les particuliers")}</span>
        <h1 class="ss-titre">${tr("Pas de SIRET ?")}<br><span>${tr("Vous pouvez quand même travailler.")}</span></h1>
        <p class="ss-sous">${texte}</p>
        <div class="ss-cta"><button type="button" class="ss-btn" data-ss-aller="acces">${tr("Vérifier mon accès en 30 secondes")}</button>
          <button type="button" class="ss-btn2" data-ss-aller="simulateur">${tr("Combien je peux gagner")}</button></div>
        <p class="ss-employeur"><i aria-hidden="true">!</i><span><b>${tr("Votre employeur, c'est le particulier.")}</b> ${tr("Cleaneroo vous met en relation : Cleaneroo n'est jamais votre employeur.")}</span></p>
        <div class="ss-chiffres"><div><b>0</b><span>${tr("démarche d'entreprise")}</span></div><div><b>${eur(cesuPlancherNetC(R.CESU_NIVEAU_DEFAUT, R))}</b><span>${tr("net minimum par heure")}</span></div><div><b>100 %</b><span>${tr("salarié, avec vos droits")}</span></div></div></div>
      <div class="ss-photo" style="background-image:url('${IMG}cleaner-cesu.webp')" role="img" aria-label="${esc(tr("Salarié en CESU au domicile d'un particulier"))}">
        <div class="ss-etiquette" style="top:24px;right:20px"><b>${tr("CONGÉS PAYÉS")}</b>${tr("compris dans chaque heure")}</div>
        <div class="ss-etiquette ss-mois"><div class="ss-ligne"><b>${tr("MON MOIS SE REMPLIT")}</b><b style="color:#fff;letter-spacing:0;font-size:15px">${eur(net)}</b></div><div class="barre"><i></i></div>
          <span style="color:#8EA3C8">${heuresSemaine()} h ${tr("par semaine, versés par le particulier qui vous emploie")}</span></div></div></div>`;
}

function roles() {
  const L = [["cleaner-cesu-640.webp", "#7CE3C1", "VOUS", "Le salarié", "Vous faites le ménage chez le particulier et recevez votre salaire, congés payés compris.", "Vous faites le ménage. Vous recevez un salaire."],
    ["client-particulier-640.webp", "#0A9BD6", "VOTRE EMPLOYEUR", "Le particulier", "Il vous embauche, signe le contrat de travail avec vous et valide vos heures chaque mois.", "Il vous emploie. Il vous paie."],
    ["", "#7A5CF0", "ORGANISME OFFICIEL", "L'Urssaf service Cesu", "Il calcule les cotisations, prélève le particulier et établit votre bulletin de salaire.", "Il fait les papiers du salaire."],
    ["", "#F5C451", "MISE EN RELATION", "Cleaneroo", "Vous présente des particuliers près de chez vous et facilite les démarches. Jamais employeur.", "Il vous aide à trouver un employeur. Il ne vous emploie pas."]];
  return `<section class="ss-sec"><h2>${tr("Qui fait quoi ? Quatre rôles, aucun doute.")}</h2><div class="ss-g4">
    ${L.map(([img, c, sur, nom, d, f], k) => `<div class="ss-carte ss-role${k === 3 ? " cleaneroo" : ""}"><div class="img" style="${img ? `background-image:url('${IMG}${img}')` : `border:1px dashed ${c};color:${c};background:rgba(255,255,255,.04)`}">${img ? "" : (k === 2 ? "Urssaf" : "Cleaneroo")}</div>
      <small style="color:${c}">${tr(sur)}</small><b>${tr(nom)}</b><p>${tr(S.facile ? f : d)}</p></div>`).join("")}</div>
    <p class="ss-retenir"><b>${tr("À retenir :")}</b> ${tr("le contrat de travail est signé entre vous et le particulier. Cleaneroo n'est jamais votre employeur, ne fixe pas vos tâches et ne verse pas votre salaire.")}</p></section>`;
}

function acces() {
  const Q = [["Avez-vous le droit de travailler en France ?", ["Oui", "Non", "Je ne sais pas"], "droit"], ["Votre situation aujourd'hui", PROFILS.map(p => p[0]), "profil"], ["Avez-vous un SIRET ?", ["Non", "Oui"], "siret"]];
  let v;
  if (S.droit === 1) v = { c: "#F5C451", sur: "PAS ENCORE POSSIBLE", t: "Le CESU demande d'être autorisé à travailler en France.", p: "Dès que vous l'êtes, vous pourrez être salarié en CESU, sans SIRET.", r: [], s: "service-public.fr" };
  else if (S.droit === 2) v = { c: "#F5C451", sur: "À VÉRIFIER", t: "Vérifions votre droit de travailler.", p: "Les citoyens français et européens peuvent travailler en France. Pour les autres nationalités, cela dépend de votre titre de séjour.", r: ["Votre titre de séjour indique si vous êtes autorisé à travailler."], s: "service-public.fr" };
  else v = { c: "#7CE3C1", sur: "BONNE NOUVELLE", t: "Vous pouvez être salarié en CESU, sans SIRET.", p: PROFILS[S.profil][2], r: ["Chez des particuliers, pour l'entretien de leur logement.", S.siret ? "Avec votre SIRET, vous pouvez aussi être Cleaner indépendant, avec des clients différents." : "Pas d'entreprise à créer : votre employeur vous déclare."], s: PROFILS[S.profil][3] };
  return `<section class="ss-sec" id="ss-acces"><h2>${tr("C'est pour vous si vous êtes…")}</h2>
    <p class="ss-lead">${tr("Toute personne autorisée à travailler en France peut être salariée en CESU, quelle que soit sa situation.")}</p>
    <div class="ss-g5">${PROFILS.map((p, k) => `<button type="button" class="ss-profil${S.profil === k ? " on" : ""}" data-ss-profil="${k}" aria-pressed="${S.profil === k}"><b>${tr(p[0])}</b><span>${tr(p[1])}</span></button>`).join("")}</div>
    <div style="margin-top:50px"><span class="ss-sur">${tr("OUTIL 1")}</span><h2>${tr("Mon accès en 30 secondes")}</h2></div>
    <div class="ss-g2"><div class="ss-carte">${Q.map(([q, ch, cle], n) => `<div class="ss-q"><b>${n + 1}. ${tr(q)}</b><div class="ss-choix">${ch.map((c, k) => `<button type="button" class="${pill(S[cle] === k)}" data-ss-q="${cle}" data-k="${k}" aria-pressed="${S[cle] === k}">${tr(c)}</button>`).join("")}</div></div>`).join("")}</div>
      <div class="ss-carte-forte ss-verdict" style="border-color:${v.c}" aria-live="polite"><small style="color:${v.c}">${tr(v.sur)}</small><h3>${tr(v.t)}</h3><p>${tr(v.p)}</p>
        ${v.r.map(x => `<div class="ss-regle"><span style="color:${v.c};font-weight:800">✓</span><span>${tr(x)}</span></div>`).join("")}
        <p class="ss-src">${tr("Source officielle :")} ${esc(v.s)}</p></div></div></section>`;
}

function parcours() {
  const E = [["#0FA396", "Je me pré-inscris", "Gratuit, sans SIRET : votre ville, vos disponibilités.", "Avec Cleaneroo"],
    ["#0A9BD6", "Un particulier me propose un emploi", "Près de chez vous, avec ses horaires et son salaire horaire. Vous acceptez ou non.", "Mise en relation"],
    ["#7A5CF0", "Nous signons le contrat", "Le contrat de travail est conclu entre vous et le particulier, votre employeur.", "Vous et le particulier"],
    ["#F5C451", "Chaque mois, je suis payé", "Le particulier valide vos heures ; la déclaration part à l'Urssaf en son nom ; l'Urssaf établit votre bulletin.", "Particulier et Urssaf"]];
  return `<section class="ss-sec"><h2>${tr("De la pré-inscription au premier salaire")}</h2><div class="ss-etapes">
    ${E.map(([c, t, d, q], k) => `<div class="ss-etape"><i style="background:${c};box-shadow:0 0 30px ${c}">${k + 1}</i><b>${tr(t)}</b><p>${tr(d)}</p><em style="color:${c}">${tr(q)}</em></div>`).join("")}</div>
    <p class="ss-src" style="text-align:center">${tr("Déclaration transmise par Cleaneroo au nom du particulier : disponible à l'ouverture. D'ici là, le particulier déclare lui-même sur le site de l'Urssaf.")}</p></section>`;
}

function simulateur() {
  const h = heuresSemaine(), m = cesuMois(S.netC, h * 60, "semaine", R), cp = Math.round(m.netC * R.CESU_CP_PCT / (100 + R.CESU_CP_PCT));
  const max = Math.max(m.netC, m.cotisationsC, 1);
  const nbEmp = Math.ceil(h / hMax());
  const tarifs = [cesuPlancherNetC(R.CESU_NIVEAU_DEFAUT, R), 1200, 1300, 1500];
  return `<section class="ss-sec" id="ss-simulateur"><span class="ss-sur">${tr("OUTIL 2")}</span><h2>${tr("Combien je peux gagner")}</h2>
    <div class="ss-g2"><div class="ss-carte">
      <div class="ss-mode" role="group"><button type="button" class="${S.mode === 0 ? "on" : ""}" data-ss-mode="0" aria-pressed="${S.mode === 0}">${tr("Selon mes heures")}</button><button type="button" class="${S.mode === 1 ? "on" : ""}" data-ss-mode="1" aria-pressed="${S.mode === 1}">${tr("Selon mon objectif")}</button></div>
      ${S.mode === 0 ? `<b style="display:block;font-size:18px;color:#fff">${tr("Heures par semaine")}</b>
        <div class="ss-compteur"><button type="button" class="ss-rond" data-ss-h="-1" aria-label="${esc(tr("Moins d'heures"))}">−</button><b>${h} h</b><button type="button" class="ss-rond" data-ss-h="1" aria-label="${esc(tr("Plus d'heures"))}">+</button></div>
        <div class="ss-choix" style="margin-top:12px">${[2, 4, 7, 14, 21].map(x => `<button type="button" class="${pill(S.h === x)}" data-ss-hfixe="${x}">${x} h</button>`).join("")}</div>`
      : `<b style="display:block;font-size:18px;color:#fff">${tr("Je veux gagner, net par mois")}</b>
        <div class="ss-choix" style="margin-top:12px">${[20000, 40000, 60000, 80000, 100000].map(o => `<button type="button" class="${pill(S.objC === o)}" data-ss-obj="${o}">${eur(o)}</button>`).join("")}</div>
        <div class="ss-info" style="background:rgba(124,227,193,.1);border-color:rgba(124,227,193,.4)">${tr("Il vous faut environ")}<b style="display:block;font-size:40px;color:#fff;letter-spacing:-.03em">${h} h ${tr("par semaine")}</b>${tr("au salaire horaire choisi ci-dessous.")}</div>`}
      <b style="display:block;font-size:18px;color:#fff;margin-top:26px">${tr("Salaire net par heure (congés payés compris)")}</b>
      <div class="ss-choix" style="margin-top:12px">${tarifs.map(n => `<button type="button" class="${pill(S.netC === n)}" data-ss-net="${n}">${eur(n)} / h</button>`).join("")}</div>
      <p class="ss-info"><b>${nbEmp <= 1 ? `${tr("Un seul particulier suffit pour")} ${h} h ${tr("par semaine.")}` : `${tr("Pour")} ${h} h ${tr("par semaine : au moins")} ${nbEmp} ${tr("particuliers employeurs.")}`}</b><br>
        ${tr("Chaque particulier propose de 2 à 7 heures par semaine. Limite légale, tous emplois confondus : 48 heures par semaine en moyenne sur 12 semaines, jamais plus de 50 heures la même semaine.")}</p>
      <p class="ss-src">${tr("Jamais moins que le minimum de la convention collective, congés payés compris.")}</p></div>
    <div class="ss-carte-forte" aria-live="polite"><span class="ss-sur">${tr("VOUS TOUCHEZ")}</span><div class="ss-gros">${eur(m.netC)}</div>
      <p style="font-size:18px;color:var(--doux)">${tr("net par mois, soit")} <b style="color:#fff">${eur(m.netC * 12)}</b> ${tr("net par an, versés par le particulier qui vous emploie, par le Cesu.")}</p>
      <div class="ss-barres">${[["Salaire net pour vous", m.netC, "#7CE3C1"], ["dont congés payés (inclus)", cp, "#0A9BD6"], ["Cotisations (votre protection sociale)", m.cotisationsC, "#7A5CF0"]]
        .map(([t, v, c]) => `<div><div class="ss-ligne" style="height:auto;background:none;margin:0"><span>${tr(t)}</span><b>${eur(v)}</b></div><div><i style="width:${Math.round(v * 100 / max)}%;background:${c}"></i></div></div>`).join("")}</div>
      <p class="ss-src">${tr("Pour le particulier employeur :")} ${eur(m.coutC)} ${tr("par mois, dont la moitié lui revient en crédit d'impôt. Il lui reste")} ${eur(m.apresCreditC)}, ${tr("plus les frais de service Cleaneroo")} (${eur(m.fraisC)}). ${tr("Montants estimés sur 52 semaines par an.")}</p></div></div></section>`;
}

function planning() {
  const E = S.employeurs, total = E.reduce((a, b) => a + b, 0), m = Math.max(total, 1);
  const etudiant = S.profil === 0;
  const C = [[E.every(x => x === 0 || (x >= 2 && x <= hMax())), "Chaque particulier : entre 2 et 7 heures par semaine (règle Cleaneroo)."],
    [total <= 48, "48 heures au plus par semaine en moyenne sur 12 semaines, tous emplois confondus."],
    [total <= 50, "Jamais plus de 50 heures la même semaine."]];
  if (etudiant) C.push([total * 52 <= 964, "Étudiant étranger : 964 heures par an au plus (environ 18 heures par semaine)."]);
  const netTotal = E.reduce((a, x) => a + cesuMois(S.netC, x * 60, "semaine", R).netC, 0);
  return `<section class="ss-sec"><span class="ss-sur">${tr("OUTIL 3")}</span><h2>${tr("Mon planning à plusieurs employeurs")}</h2>
    <p class="ss-lead">${tr("Répartissez vos heures entre plusieurs particuliers. Chacun est votre employeur, avec son propre contrat. Les limites sont vérifiées en direct.")}</p>
    <div class="ss-g2"><div class="ss-carte">${E.map((x, k) => `<div class="ss-emp"><b style="color:${COULEURS_EMP[k]};font-size:17px">${tr("Particulier")} ${["A", "B", "C"][k]}</b>
        <div class="pas"><button type="button" data-ss-emp="${k}" data-d="-1" aria-label="${esc(tr("Moins d'heures"))}">−</button><b>${x} h</b><button type="button" data-ss-emp="${k}" data-d="1" aria-label="${esc(tr("Plus d'heures"))}">+</button></div>
        <span style="color:var(--doux);font-size:15px">${eur(cesuMois(S.netC, x * 60, "semaine", R).netC)} / ${tr("mois")}</span></div>`).join("")}
      <div class="ss-pile" aria-hidden="true">${E.map((x, k) => `<i style="width:${x * 100 / Math.max(50, m)}%;background:${COULEURS_EMP[k]}"></i>`).join("")}<span class="ss-repere" style="left:${48 * 100 / Math.max(50, m)}%"></span></div>
      <p class="ss-src">${tr("Le trait doré marque 48 heures par semaine.")}</p></div>
    <div class="ss-carte-forte" aria-live="polite"><span class="ss-sur">${tr("MA SEMAINE")}</span><div class="ss-gros">${total} h</div>
      <p style="font-size:18px;color:var(--doux)">${tr("soit")} <b style="color:#fff">${eur(netTotal)}</b> ${tr("net par mois, avec")} ${E.filter(x => x > 0).length} ${tr("employeur(s).")}</p>
      <div class="ss-controles">${C.map(([ok, t]) => `<div class="ss-controle"><i style="color:${ok ? "#7CE3C1" : "#F5C451"}">${ok ? "✓" : "!"}</i><span>${tr(t)}</span></div>`).join("")}</div></div></div></section>`;
}

function proches() {
  const r = S.proches;
  let res = "";
  if (S.cherche) res = `<p class="ss-src">${tr("Recherche…")}</p>`;
  else if (r === "invalide") res = `<p class="ss-info">${tr("Indiquez un code postal à 5 chiffres.")}</p>`;
  else if (r === "absent") res = `<p class="ss-info">${tr(SANS_SIRET_ABSENT)}</p>`;
  else if (r === "erreur") res = `<p class="ss-info">${tr("Le service est momentanément indisponible. Réessayez dans quelques minutes.")}</p>`;
  else if (r) res = r.departement > 0
    ? `<div class="ss-carte-forte" style="margin-top:16px"><div class="ss-gros">${r.departement}</div><p style="font-size:18px;color:var(--doux)">${tr("offre(s) d'emploi ouverte(s) dans votre département, dont")} ${r.commune} ${tr("dans votre commune.")}</p></div>`
    : `<div class="ss-carte-forte" style="margin-top:16px"><b style="font-size:22px;color:#fff">${tr("Les premières offres arrivent bientôt près de chez vous.")}</b><p style="margin-top:10px!important;font-size:17px;color:var(--doux)">${tr("Aucune offre ouverte pour l'instant dans votre département. Pré-inscrivez-vous : vous serez prévenu dès qu'un particulier cherche quelqu'un près de chez vous.")}</p></div>`;
  return `<section class="ss-sec"><span class="ss-sur">${tr("OUTIL 4")}</span><h2>${tr("Des emplois près de chez moi ?")}</h2>
    <p class="ss-lead">${tr("Les vrais chiffres des offres publiées par des particuliers, rien d'estimé.")}</p>
    <form class="ss-champ" data-ss-proches><label class="sr" for="ss-cp" style="position:absolute;left:-9999px">${tr("Votre code postal")}</label>
      <input id="ss-cp" inputmode="numeric" maxlength="5" pattern="[0-9]{5}" autocomplete="postal-code" placeholder="${esc(tr("Votre code postal"))}" value="${esc(S.cp)}">
      <button type="submit" class="ss-btn">${tr("Voir les offres")}</button></form><div aria-live="polite">${res}</div></section>`;
}

function bulletin() {
  const h = heuresSemaine(), m = cesuMois(S.netC, h * 60, "semaine", R), hh = cesuHeure(S.netC, R);
  const brut = Math.round(hh.brutC * m.minutesMois / 60), cp = Math.round(brut * R.CESU_CP_PCT / (100 + R.CESU_CP_PCT));
  const L = [["Heures du mois (moyenne)", `${(Math.round(m.minutesMois / 6) / 10).toLocaleString(LOCALE)} h`], ["Salaire brut, congés payés compris", eur(brut)], ["dont indemnité de congés payés (10 %)", eur(cp)],
    ["Cotisations salariales", `− ${eur(brut - m.netC)}`], ["Salaire net versé", eur(m.netC), 1], ["Impôt sur le revenu", tr("prélevé à la source par l'Urssaf")]];
  const D = [["CP", "#7CE3C1", "Congés payés", "Compris dans chaque heure payée."], ["R", "#0A9BD6", "Retraite", "Vos heures comptent pour votre retraite."], ["AM", "#7A5CF0", "Assurance maladie", "Comme tout salarié."],
    ["CH", "#F5C451", "Assurance chômage", "Vos heures ouvrent des droits."], ["B", "#F06A4A", "Bulletin chaque mois", "Établi par l'Urssaf service Cesu dès que vos heures sont déclarées."], ["€", "#2FD39A", "Salaire minimum garanti", "Jamais sous le minimum conventionnel."]];
  const circuit = ["1. Le particulier valide vos heures", "2. Déclaration envoyée à l'Urssaf en son nom", "3. L'Urssaf établit le bulletin", "4. Vous le recevez"];
  return `<section class="ss-sec"><span class="ss-sur">${tr("OUTIL 5")}</span><h2>${tr("Aperçu de mon bulletin de salaire")}</h2>
    <div class="ss-g2" style="align-items:start"><div class="ss-bulletin"><div class="ss-circuit">${circuit.map((t, k) => `<span style="background:${["#E6F6F3", "#E7F2FB", "#EFEBFD", "#FDF4E1"][k]};color:${["#0B7A6F", "#0A6BA8", "#5B46C9", "#9A6A00"][k]}">${tr(t)}</span>`).join("")}</div>
      <b style="font-size:20px">${tr("Bulletin de salaire · un mois moyen")}</b><p style="font-size:14px;color:#5B6B7C;margin-top:4px!important">${tr("Employeur : un particulier · Salarié : vous · Urssaf service Cesu")}</p>
      <div style="margin-top:16px;border-top:1px solid #DCE3EC">${L.map(([t, v, f]) => `<div class="l${f ? " fort" : ""}"><span>${tr(t)}</span><b>${v}</b></div>`).join("")}</div>
      <p style="font-size:13px;color:#5B6B7C;margin-top:12px!important">${tr("Aperçu indicatif : votre vrai bulletin est établi par l'Urssaf.")}</p></div>
    <div style="display:grid;gap:12px">${D.map(([i, c, t, d]) => `<div class="ss-droit"><i style="background:${c}">${i}</i><div><b>${tr(t)}</b><p>${tr(d)}</p></div></div>`).join("")}</div></div></section>`;
}

function contrat() {
  const h = heuresSemaine(), hh = cesuHeure(S.netC, R), net = cesuMois(S.netC, h * 60, "semaine", R).netC;
  const L = [["Employeur", "Le particulier, à son domicile"], ["Salarié", "Vous"], ["Emploi", "Employé(e) familial(e) : entretien du logement"],
    ["Durée", `${h} h ${tr("par semaine")}`], ["Salaire", `${eur(S.netC)} ${tr("net par heure")} (${eur(hh.brutC)} ${tr("brut")}), ${tr("congés payés compris")}`],
    ["Déclaration", "Chaque mois, après validation des heures par le particulier, transmise à l'Urssaf service Cesu en son nom"], ["Bulletin de salaire", "Établi chaque mois par l'Urssaf service Cesu"]];
  const MO = ["Jan", "Fév", "Mar", "Avr", "Mai", "Juin", "Juil", "Août", "Sep", "Oct", "Nov", "Déc"];
  return `<section class="ss-sec"><span class="ss-sur">${tr("OUTIL 6")}</span><h2>${tr("Mon futur contrat, déjà rempli")}</h2>
    <p class="ss-lead">${tr("Vos heures et votre salaire, repris du simulateur. Un aperçu pour comprendre ce que vous signerez avec le particulier.")}</p>
    <div class="ss-g2" style="align-items:start"><div class="ss-contrat"><span class="ss-tampon">${tr("APERÇU")}</span>
      <b style="display:block;font-size:21px;padding-right:90px">${tr("Contrat de travail · salarié du particulier employeur")}</b>
      <p style="font-size:14px;color:#5B6B7C;margin-top:4px!important">${tr("Convention collective de la branche du secteur des particuliers employeurs et de l'emploi à domicile")}</p>
      <div style="margin-top:16px;border-top:1px solid #DCE3EC">${L.map(([t, v]) => `<div class="l"><span>${tr(t)}</span><b>${tr(v)}</b></div>`).join("")}</div>
      <div class="ss-sig"><div>${tr("Signature de l'employeur")}<b>${tr("Le particulier")}</b></div><div>${tr("Signature du salarié")}<b>${tr("Vous")}</b></div></div>
      <p style="font-size:13px;color:#5B6B7C;margin-top:14px!important">${tr("Cleaneroo n'est pas partie à ce contrat : il est conclu entre le particulier et vous.")}</p></div>
    <div style="display:grid;gap:14px"><div class="ss-carte-forte"><span class="ss-sur">${tr("MON ANNÉE")}</span><div class="ss-gros" style="font-size:42px">${eur(net * 12)}</div>
      <p style="font-size:15px;color:var(--doux)">${tr("cumulés sur 12 mois, avec un salaire lissé chaque mois")}</p>
      <div class="ss-annee" aria-hidden="true">${MO.map((x, k) => `<div><i style="height:${Math.round((k + 1) / 12 * 120)}px"></i><span>${tr(x)}</span></div>`).join("")}</div></div>
      <p class="ss-retenir" style="margin:0"><b>${tr("Bon à savoir :")}</b> ${tr("au-delà de 3 heures par semaine en moyenne sur 4 semaines, le contrat de travail écrit est obligatoire.")}</p></div></div></section>`;
}

function questions() {
  const [q, r, s] = FAQ[S.q];
  return `<section class="ss-sec"><span class="ss-sur">${tr("OUTIL 7")}</span><h2>${tr("Vos questions, réponse immédiate")}</h2>
    <div class="ss-g2"><div class="ss-faq">${FAQ.map(([x], k) => `<button type="button" class="${pill(S.q === k)}" data-ss-faq="${k}" aria-pressed="${S.q === k}">${tr(x)}</button>`).join("")}</div>
      <div class="ss-carte-forte" aria-live="polite"><span class="ss-sur">${tr("RÉPONSE")}</span><h3 style="font-size:26px;line-height:1.2">${tr(q)}</h3><p style="margin-top:12px!important;font-size:18px;line-height:1.6;color:#D7E2F2">${tr(r)}</p>
        <p class="ss-src">${tr("Source :")} ${esc(s)}</p></div></div></section>`;
}

function comparatif() {
  const A = ["Aucun SIRET, aucune démarche d'entreprise", "Salaire, congés payés et protection sociale de salarié", REGLES.TESE_OUVERT ? "Chez des particuliers (CESU) et chez des professionnels (TESE)" : "Chez des particuliers (CESU), et bientôt chez des professionnels (TESE)", "Votre employeur vous déclare : rien à calculer", "Idéal pour un complément de revenu"];
  const B = ["Tous les clients : conciergeries, hôtels, entreprises", "Vous facturez au prix affiché, payé chaque vendredi", "Crédit d'impôt pour vos clients si vous êtes déclaré « services à la personne »", "Vous déclarez votre chiffre d'affaires et payez vos cotisations", "Idéal pour en faire une vraie activité"];
  return `<section class="ss-sec"><h2>${tr("Salarié CESU ou micro-entreprise : lequel me convient ?")}</h2>
    <div class="ss-g2"><div class="ss-carte ss-comp" style="border-color:rgba(124,227,193,.5)"><span class="ss-sur">${tr("POUR COMMENCER")}</span><h3 style="font-size:28px">${tr("Salarié CESU")}</h3><ul>${A.map(x => `<li>${tr(x)}</li>`).join("")}</ul></div>
      <div class="ss-carte ss-comp" style="border-color:rgba(127,200,240,.45)"><span class="ss-sur" style="color:#7FC8F0">${tr("POUR ALLER PLUS LOIN")}</span><h3 style="font-size:28px">${tr("Micro-entreprise (SIRET)")}</h3><ul>${B.map(x => `<li>${tr(x)}</li>`).join("")}</ul></div></div>
    <p class="ss-lead">${tr("Vous pouvez commencer en CESU, puis créer votre micro-entreprise plus tard : la démarche officielle est gratuite et le site vous guide pas à pas. Les deux statuts peuvent se cumuler, avec des clients différents.")}</p></section>`;
}

function employeur() {
  return `<section class="ss-sec"><div class="ss-g2" style="align-items:center"><div class="ss-emp-photo" style="background-image:url('/assets/img/client-accueil-780.webp')" role="img" aria-label="${esc(tr("Logement d'un particulier"))}"></div>
    <div><span class="ss-sur">${tr("ET POUR LE PARTICULIER QUI VOUS EMPLOIE")}</span><h2>${tr("Moitié prix grâce au crédit d'impôt")}</h2>
      <p class="ss-lead" style="color:var(--doux)">${tr("Chaque mois, il valide vos heures ; la déclaration part alors à l'Urssaf service Cesu, qui calcule les cotisations et vous envoie votre bulletin. La moitié de ce que coûte l'emploi lui revient en crédit d'impôt, dans les limites prévues par la loi. Au-delà de 3 heures par semaine en moyenne sur 4 semaines, un contrat de travail écrit est obligatoire.")}</p>
      <p class="ss-lead" style="color:var(--doux)">${tr("C'est lui, l'employeur : il signe le contrat de travail avec vous et valide vos heures. Cleaneroo met en relation et facilite les démarches, sans jamais être l'employeur.")}</p></div></div></section>`;
}

function pros() {
  const mer = euros(REGLES.TESE_FRAIS_MER_HT_C), h = euros(REGLES.TESE_FRAIS_SERVICE_HEURE_HT_C);
  return `<section class="ss-sec" id="ss-tese"><span class="ss-sur">${tr(REGLES.TESE_OUVERT ? "ET POUR LES PROFESSIONNELS" : "BIENTÔT : ET POUR LES PROFESSIONNELS")}</span><h2>${tr("Hôtels, campings, conciergeries : le TESE")}</h2>
    <div class="ss-g2"><div class="ss-carte"><p class="ss-lead" style="margin:0">${tr("Le TESE (Titre emploi service entreprise) est le service gratuit de l'Urssaf qui permet à une entreprise d'employer un salarié sans gérer la paie : l'Urssaf établit le bulletin de salaire et calcule les cotisations. Depuis 2026, une entreprise peut l'utiliser pour certains salariés seulement, par exemple un saisonnier.")}</p></div>
      <div class="ss-carte"><ul>
        <li>${tr("C'est l'entreprise qui vous emploie, avec un contrat de travail écrit adapté à son activité (CDD d'extra en hôtellerie-restauration, CDD saisonnier ou CDI).")}</li>
        <li>${tr("Vous êtes salarié : salaire, congés payés et protection sociale, sans SIRET.")}</li>
        <li>${tr("Pour l'entreprise :")} ${mer} ${tr("HT de mise en relation, une fois par Cleaner recruté, puis")} ${h} ${tr("HT par heure confirmée.")}</li>
        <li>${tr("Pour vous : rien à payer, jamais.")}</li></ul></div></div>
    <p class="ss-lead">${tr("Ce parcours ouvrira sur Cleaneroo après celui des particuliers. Pré-inscrivez-vous dès maintenant : vous serez prévenu. Cleaneroo met en relation et n'est jamais l'employeur.")}</p>
    <p style="margin-top:20px"><a class="ss-btn" href="#/emploi-tese">${tr("Découvrir l'espace TESE")}</a></p></section>`;
}

function final() {
  const lien = etatCesu === "inscriptions" ? "#/emploi-cesu/preinscription" : "#/emploi-cesu";
  return `<section class="ss-final"><h2>${tr("Votre premier emploi CESU commence ici.")}</h2>
    <p>${tr("Sans SIRET, sans frais, à votre rythme. Pré-inscrivez-vous : vous êtes prévenu dès que des particuliers recherchent quelqu'un près de chez vous.")}</p>
    <p style="margin-top:26px!important"><a class="ss-btn" href="${lien}">${tr("Je m'inscris gratuitement")}</a></p>
    <p class="ss-mention">${tr("Le CESU concerne les personnes autorisées à travailler en France, employées par un particulier pour des tâches à son domicile. L'employeur est toujours le particulier ; Cleaneroo est un service de mise en relation et n'est jamais employeur. Règles générales en vigueur en décembre 2026 ; pour votre situation, consultez urssaf.fr (service Cesu) et service-public.fr.")}</p></section>`;
}

/* ------------------------------------------------------------------ page */

function texteLu() {
  return [tr("Pas de SIRET ?"), tr("Vous pouvez quand même travailler."), tr("Avec le CESU, un particulier vous emploie directement pour l'entretien de son logement. Vous êtes son salarié :"),
    tr("pas d'entreprise à créer, pas de facture, pas de cotisations à payer vous-même."), tr("Votre employeur, c'est le particulier."), tr("Cleaneroo vous met en relation : Cleaneroo n'est jamais votre employeur.")].join(" ");
}

function rendre(vue) {
  const y = window.scrollY;
  vue.innerHTML = `<div class="ss${S.facile ? " facile" : ""}" lang="${esc(langue)}"><div class="ss-in">${heros()}</div>
    <div class="ss-defile" aria-hidden="true"><div>${[...DEFILE, ...DEFILE].map(x => `<span>${tr(x)}</span>`).join("")}</div></div>
    <div class="ss-in">${roles()}${acces()}${parcours()}${simulateur()}${planning()}${proches()}${bulletin()}${contrat()}${questions()}${comparatif()}${employeur()}${pros()}${final()}</div></div>`;
  traduire(vue);
  window.scrollTo(0, y);
  brancher(vue);
}

function brancher(vue) {
  const r = () => rendre(vue);
  vue.querySelectorAll("[data-ss-aller]").forEach(b => b.onclick = () => document.getElementById("ss-" + b.dataset.ssAller)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  vue.querySelector("[data-ss-facile]").onclick = () => { S.facile = !S.facile; r(); };
  vue.querySelector("[data-ss-ecouter]").onclick = () => {
    try {
      const sy = window.speechSynthesis;
      if (S.lecture) { sy.cancel(); S.lecture = false; return r(); }
      const u = new SpeechSynthesisUtterance(texteLu()); u.lang = LOCALE; u.rate = .95; u.onend = () => { S.lecture = false; r(); };
      sy.cancel(); sy.speak(u); S.lecture = true; r();
    } catch { S.lecture = false; }
  };
  vue.querySelectorAll("[data-ss-profil]").forEach(b => b.onclick = () => { S.profil = +b.dataset.ssProfil; r(); });
  vue.querySelectorAll("[data-ss-q]").forEach(b => b.onclick = () => { S[b.dataset.ssQ] = +b.dataset.k; r(); });
  vue.querySelectorAll("[data-ss-mode]").forEach(b => b.onclick = () => { S.mode = +b.dataset.ssMode; r(); });
  vue.querySelectorAll("[data-ss-h]").forEach(b => b.onclick = () => { S.h = Math.min(48, Math.max(1, S.h + +b.dataset.ssH)); r(); });
  vue.querySelectorAll("[data-ss-hfixe]").forEach(b => b.onclick = () => { S.h = +b.dataset.ssHfixe; r(); });
  vue.querySelectorAll("[data-ss-obj]").forEach(b => b.onclick = () => { S.objC = +b.dataset.ssObj; r(); });
  vue.querySelectorAll("[data-ss-net]").forEach(b => b.onclick = () => { S.netC = +b.dataset.ssNet; r(); });
  vue.querySelectorAll("[data-ss-emp]").forEach(b => b.onclick = () => { const k = +b.dataset.ssEmp; S.employeurs[k] = Math.min(hMax(), Math.max(0, S.employeurs[k] + +b.dataset.d)); r(); });
  vue.querySelectorAll("[data-ss-faq]").forEach(b => b.onclick = () => { S.q = +b.dataset.ssFaq; r(); });
  const f = vue.querySelector("[data-ss-proches]");
  f.onsubmit = async e => {
    e.preventDefault();
    S.cp = f.querySelector("input").value.replace(/\D/g, "").slice(0, 5);
    if (!/^\d{5}$/.test(S.cp)) { S.proches = "invalide"; return r(); }
    if (sansSiretAbsent(S.cp)) { S.proches = "absent"; return r(); }   // 26/12/2026 : fiche du territoire
    S.cherche = true; r();
    try { const { data, error } = await supabase.rpc("cesu_offres_proches", { p_code_postal: S.cp }); S.proches = error || !data ? "erreur" : data; }
    catch { S.proches = "erreur"; }
    S.cherche = false; r();
  };
}

/** Route #/sans-siret. */
export async function pageSansSiret(vue) {
  styles();
  if (!(await cesuVisible())) { vue.innerHTML = `<section class="bloc"><div class="etroit"><h1>${tr("Page introuvable")}</h1><p><a class="bouton" href="#/devenir-cleaneur">${tr("Devenir Cleaner")}</a></p></div></section>`; traduire(vue); return; }
  try { const { data } = await supabase.rpc("cesu_parametres"); if (data) { R = reglesDepuisServeur(data); etatCesu = data.etat || etatCesu; } } catch { /* valeurs de regles.js */ }
  if (!S.netC) S.netC = cesuPlancherNetC(R.CESU_NIVEAU_DEFAUT, R);
  rendre(vue);
}

/** Section de la page d'accueil (10/12/2026, Michael) : immersive, avec un mini-simulateur, seulement si le CESU est visible. */
export async function brancherBandeauSansSiret(racine) {
  const boite = racine?.querySelector("[data-bandeau-sans-siret]");
  if (!boite || !(await cesuVisible())) return;
  styles();
  try { const { data } = await supabase.rpc("cesu_parametres"); if (data) { R = reglesDepuisServeur(data); etatCesu = data.etat || etatCesu; } } catch { /* valeurs de regles.js */ }
  const net = cesuPlancherNetC(R.CESU_NIVEAU_DEFAUT, R);
  let h = 4;
  const montant = () => eur(cesuMois(net, h * 60, "semaine", R).netC);
  const lien = etatCesu === "inscriptions" ? "#/emploi-cesu/preinscription" : "#/emploi-cesu";
  boite.outerHTML = `<section class="ss ss-accueil" aria-labelledby="ss-accueil-titre"><div class="ss-aurore" aria-hidden="true"></div><div class="ss-in ss-accueil-grille">
    <div><span class="ss-chip">${tr("Nouveau · Travailler sans SIRET")}</span>
      <h2 id="ss-accueil-titre" class="ss-titre" style="font-size:clamp(34px,4.6vw,56px)">${tr("Pas de SIRET ?")}<br><span>${tr("Vous pouvez quand même travailler.")}</span></h2>
      <p class="ss-sous">${tr("Avec le CESU, un particulier vous emploie directement pour l'entretien de son logement. Vous êtes son salarié :")} <b>${tr("pas d'entreprise à créer, pas de facture, pas de cotisations à payer vous-même.")}</b></p>
      <div class="ss-accueil-simu"><span>${tr("Combien je peux gagner")}</span>
        <div class="ss-choix" role="group">${[2, 4, 7, 14].map(x => `<button type="button" class="${pill(x === h)}" data-ss-accueil-h="${x}" aria-pressed="${x === h}">${x} h / ${tr("semaine")}</button>`).join("")}</div>
        <p aria-live="polite"><b class="ss-accueil-montant">${montant()}</b> <span>${tr("net par mois, au salaire minimum, congés payés compris")}</span></p></div>
      <div class="ss-cta"><a class="ss-btn" href="#/sans-siret">${tr("Découvrir les 7 outils")}</a><a class="ss-btn2" href="${lien}">${tr("Je m'inscris gratuitement")}</a></div></div>
    <div class="ss-accueil-visuel">
      <figure class="ss-accueil-carte c1" style="background-image:url('${IMG}cleaner-cesu-640.webp')"><figcaption><b>${tr("Vous")}</b>${tr("Le salarié")}</figcaption></figure>
      <figure class="ss-accueil-carte c2" style="background-image:url('${IMG}client-particulier-640.webp')"><figcaption><b>${tr("Le particulier")}</b>${tr("Votre employeur")}</figcaption></figure>
      <p class="ss-etiquette ss-accueil-cleaneroo"><b>${tr("CLEANEROO")}</b>${tr("Mise en relation, jamais employeur")}</p></div></div></section>`;
  const sec = racine.querySelector(".ss-accueil");
  traduire(sec);
  sec.querySelectorAll("[data-ss-accueil-h]").forEach(b => b.onclick = () => {
    h = +b.dataset.ssAccueilH;
    sec.querySelectorAll("[data-ss-accueil-h]").forEach(x => { const on = +x.dataset.ssAccueilH === h; x.className = pill(on); x.setAttribute("aria-pressed", on); });
    sec.querySelector(".ss-accueil-montant").textContent = montant();
  });
}
