// Back-office : déclaration annuelle de l'activité de placement au préfet (17/12/2026, demande de Michael).
// Code du travail, R5323-8 : avant le 31 mars, chiffre d'affaires du placement de l'année écoulée et personnes à la recherche d'un emploi
// reçues, placées dans l'année et inscrites au 31 décembre, par âge et par sexe. Les chiffres viennent de placement_declaration
// (outils/base-placement-prefet.sql) ; Cleaneroo prépare le texte et le tableau, la gestion n'a plus qu'à l'envoyer.
import { supabase } from "./donnees.js";
import { euros } from "./regles.js";
import { esc } from "./commun.js";

const TRANCHES = [["moins_26", "Moins de 26 ans"], ["de_26_a_49", "26 à 49 ans"], ["50_et_plus", "50 ans et plus"], ["inconnu", "Âge non renseigné"]];
const SEXES = [["F", "Femmes"], ["H", "Hommes"], ["?", "Non renseigné"]];
const MESURES = [["recues", "Personnes reçues dans l'année"], ["placees", "Personnes placées dans l'année"], ["inscrites", "Personnes inscrites au 31 décembre"]];
const dateFr = d => new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

const valeur = (r, t, s, m) => (r.grille || []).find(g => g.tranche === t && g.sexe === s)?.[m] || 0;

function tableau(r, m) {
  const lignes = TRANCHES.filter(([t]) => t !== "inconnu" || SEXES.some(([s]) => valeur(r, t, s, m)));
  const cols = SEXES.filter(([s]) => s !== "?" || TRANCHES.some(([t]) => valeur(r, t, s, m)));
  const tot = (f) => lignes.reduce((a, [t]) => a + f(t), 0);
  return `<table class="tableau-simple"><tr><th>${esc(MESURES.find(x => x[0] === m)[1])}</th>${cols.map(([, l]) => `<th>${l}</th>`).join("")}<th>Total</th></tr>
    ${lignes.map(([t, l]) => `<tr><td>${l}</td>${cols.map(([s]) => `<td>${valeur(r, t, s, m)}</td>`).join("")}<td><b>${cols.reduce((a, [s]) => a + valeur(r, t, s, m), 0)}</b></td></tr>`).join("")}
    <tr><td><b>Total</b></td>${cols.map(([s]) => `<td><b>${tot(t => valeur(r, t, s, m))}</b></td>`).join("")}<td><b>${r.totaux?.[m] ?? 0}</b></td></tr></table>`;
}

function texteDeclaration(r) {
  const l = [`Déclaration annuelle de l'activité de placement — année ${r.annee}`, `(article R5323-8 du Code du travail)`, "",
    `Organisme : Cleaneroo, service de mise en relation pour l'emploi direct (CESU et TESE).`, "",
    `Chiffre d'affaires relatif au placement réalisé en ${r.annee} : ${euros(r.ca_ht_c)} hors taxes.`, ""];
  for (const [m, titre] of MESURES) {
    l.push(`${titre} : ${r.totaux?.[m] ?? 0}`);
    for (const [t, lt] of TRANCHES) {
      const parSexe = SEXES.map(([s, ls]) => [ls, valeur(r, t, s, m)]).filter(([, v]) => v);
      if (parSexe.length) l.push(`  - ${lt} : ${parSexe.map(([ls, v]) => `${ls.toLowerCase()} ${v}`).join(", ")}`);
    }
    l.push("");
  }
  l.push("Personnes reçues : salariés inscrits sur Cleaneroo dans l'année. Personnes placées : salariés ayant signé un contrat de travail avec un employeur dans l'année. Âge au 31 décembre.");
  return l.join("\n");
}

function csv(r) {
  const lignes = [["mesure", "tranche_age", "sexe", "nombre"]];
  for (const [m] of MESURES) for (const [t] of TRANCHES) for (const [s] of SEXES) lignes.push([m, t, s, valeur(r, t, s, m)]);
  lignes.push(["chiffre_affaires_ht_euros", "", "", (r.ca_ht_c / 100).toFixed(2)]);
  return lignes.map(x => x.join(";")).join("\n");
}

/** Remplit [data-placement-prefet] (onglet Emploi sans SIRET du back-office). */
export async function blocPlacementPrefet(vue, annee) {
  const boite = vue.querySelector("[data-placement-prefet]");
  if (!boite) return;
  const an = new Date().getFullYear();
  annee = annee || an - 1;
  const { data: r, error } = await supabase.rpc("placement_declaration", { p_annee: annee });
  if (error || !r) { boite.innerHTML = `<p class="petit erreur">Déclaration au préfet : ${esc(error?.message || "réservé à l'administration")}.</p>`; return; }
  const mois = new Date().getMonth();
  boite.innerHTML = `<div class="carte" style="margin:12px 0"><h3 style="margin:0 0 6px">Déclaration annuelle au préfet (activité de placement)</h3>
    <p class="petit">Obligatoire chaque année <b>avant le 31 mars</b> (article R5323-8 du Code du travail), au préfet du département du siège de Cleaneroo. Cleaneroo prépare tout : chiffre d'affaires et personnes reçues, placées et inscrites, par âge et par sexe. Un rappel arrive automatiquement le 1er mars.</p>
    ${mois <= 2 && annee === an - 1 ? `<p class="carte" style="border-left:4px solid #E8A33D;padding:10px 12px"><b>À envoyer avant le ${dateFr(r.echeance)}.</b></p>` : ""}
    <p><label>Année : <select data-annee-prefet>${[an - 1, an].map(a => `<option value="${a}"${a === annee ? " selected" : ""}>${a}</option>`).join("")}</select></label></p>
    <p>Chiffre d'affaires du placement en ${r.annee} : <b>${euros(r.ca_ht_c)} HT</b>${r.ca_test_ht_c ? ` <small class="muet">(paiements de test exclus : ${euros(r.ca_test_ht_c)})</small>` : ""}</p>
    ${MESURES.map(([m]) => tableau(r, m)).join("")}
    ${r.incomplets ? `<p class="petit erreur">${r.incomplets} profil(s) sans sexe ou année de naissance : ils le voient dans « À faire » de leur espace. Les chiffres « non renseigné » baisseront à mesure qu'ils complètent.</p>` : `<p class="petit">Sexe et année de naissance renseignés pour tous les profils (les données de la déclaration).</p>`}
    <details><summary>Texte prêt à envoyer</summary><pre style="white-space:pre-wrap;font-size:13px">${esc(texteDeclaration(r))}</pre></details>
    <p><button type="button" class="bouton petit-bouton" data-copier-prefet>Copier le texte</button>
      <button type="button" class="bouton petit-bouton secondaire" data-csv-prefet>Télécharger le tableau (CSV)</button> <span class="petit" data-retour-prefet></span></p></div>`;
  boite.querySelector("[data-annee-prefet]").onchange = e => blocPlacementPrefet(vue, Number(e.target.value));
  boite.querySelector("[data-copier-prefet]").onclick = async () => {
    try { await navigator.clipboard.writeText(texteDeclaration(r)); boite.querySelector("[data-retour-prefet]").textContent = "Texte copié."; }
    catch { boite.querySelector("[data-retour-prefet]").textContent = "Copie impossible : ouvrez « Texte prêt à envoyer » et copiez-le."; }
  };
  boite.querySelector("[data-csv-prefet]").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + csv(r)], { type: "text/csv;charset=utf-8" }));
    a.download = `cleaneroo-placement-${r.annee}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
}
