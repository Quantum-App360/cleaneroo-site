// Seuil social (10/12/2026, contrat 2026-12-e, article « Responsabilité sociale de Cleaneroo ») : le contrat promet que
// « le seuil applicable et les droits du Cleaneur lui sont rappelés dans son espace ». Jauge dans « Revenus et versements » :
// chiffre d'affaires réalisé sur Cleaneroo dans l'année civile, comparé à 13 % du plafond annuel de la sécurité sociale.
// Données : mon_seuil_social() (outils/base-conformite-lancement.sql). Rien ne s'affiche si la base ne répond pas.
import { supabase } from "./donnees.js";
import { euros } from "./regles.js";
import { tr } from "./langue.js";
import { icone } from "./icones.js";

export async function blocSeuilSocial(boite) {
  if (!boite) return;
  let s = null;
  try { ({ data: s } = await supabase.rpc("mon_seuil_social")); } catch { s = null; }
  if (!s || s.seuil_c == null) { boite.innerHTML = ""; return; }
  const pct = Math.max(0, Math.min(100, Number(s.pct) || 0));
  boite.innerHTML = `<div class="carte seuil-social">
    <b>${icone("garantie")} ${tr("Vos droits sociaux sur Cleaneroo")} · ${s.annee}</b>
    <p class="petit" style="margin:6px 0 4px">${tr("Chiffre d'affaires réalisé sur Cleaneroo cette année :")} <b>${euros(s.ca_c)}</b> / ${euros(s.seuil_c)}
      <span class="muet">(${tr("13 % du plafond annuel de la sécurité sociale")})</span></p>
    <div class="seuil-jauge" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${tr("Seuil social")}"><span style="width:${pct}%"></span></div>
    <p class="petit" style="margin:8px 0 0">${s.atteint
      ? `${icone("valide")} <b>${tr("Seuil atteint :")}</b> ${tr("Cleaneroo prend en charge votre assurance accidents du travail et votre contribution à la formation professionnelle, dans les limites prévues par la loi. Vous pouvez aussi demander la prise en charge d'une formation ou d'une validation des acquis de l'expérience.")}`
      : `${tr("Une fois ce seuil atteint, Cleaneroo prend en charge votre assurance accidents du travail et votre contribution à la formation professionnelle, dans les limites prévues par la loi.")}`}</p>
    <p class="petit muet" style="margin:6px 0 0">${tr("Quel que soit votre chiffre d'affaires : vous êtes libre d'accepter ou de refuser chaque mission, sans aucune sanction, et vous pouvez adhérer à un syndicat.")}</p>
    <style>.seuil-jauge{height:10px;border-radius:99px;background:rgba(127,140,160,.25);overflow:hidden}.seuil-jauge span{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#0A9BD6,#0FA396)}</style>
  </div>`;
}
