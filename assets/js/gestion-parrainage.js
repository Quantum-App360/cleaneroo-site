// Back-office « Parrainage » (10/12/2026, Michael : point 6). Le parrainage existe depuis le 07/11/2026 (parrainage.js) avec ses avantages
// sans trésorerie (26/11/2026 : frais de service offerts, missions sans commission ; jamais d'argent versé). Cet écran ne fait que suivre :
// filleuls par statut, meilleurs parrains, ambassadeurs, derniers parrainages. Données : admin_parrainage() (base-conformite-lancement.sql).
import { supabase } from "./donnees.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const STATUTS = { en_attente: "En attente de la 1re prestation", recompense: "Récompensés", refuse: "Refusés", plafond: "Plafond annuel atteint" };
const TYPES = { client: "Client invite un client", cleaneur: "Cleaner invite un Cleaner", client_cleaneur: "Client fait venir un Cleaner", conciergerie: "Conciergerie", partenaire: "Partenaire" };

export async function ecranParrainage(vue, titre, rebrancher = () => {}) {
  vue.innerHTML = `${titre}<p class="muet">Chargement…</p>`; rebrancher();
  const { data: p, error } = await supabase.rpc("admin_parrainage");
  if (error || !p) { vue.innerHTML = `${titre}<p class="erreur">${esc(/admin_parrainage/.test(error?.message || "") ? "La base n'est pas encore à jour : appliquez outils/base-conformite-lancement.sql." : error?.message || "Indisponible")}</p>`; return rebrancher(); }
  const total = Object.values(p.par_statut || {}).reduce((a, b) => a + b, 0);
  vue.innerHTML = `${titre}
    <p class="muet">Les avantages ne coûtent rien en trésorerie : frais de service offerts aux clients, missions sans commission pour les Cleaners. Rien n'est versé en argent.</p>
    <div class="bo-kpi" style="margin:12px 0">
      <div class="kpi"><b>${total}</b><span>Parrainages</span></div>
      <div class="kpi"><b>${p.trente_jours || 0}</b><span>Sur 30 jours</span></div>
      <div class="kpi"><b>${(p.par_statut || {}).recompense || 0}</b><span>Récompensés</span></div>
      <div class="kpi"><b>${p.ambassadeurs || 0}</b><span>Ambassadeurs</span></div>
      <div class="kpi"><b>${p.avantages_actifs || 0}</b><span>Avantages en cours</span></div></div>
    <div class="grille-2">
      <div class="carte"><h2 style="margin:0 0 8px;font-size:17px">Par statut</h2>${Object.entries(p.par_statut || {}).map(([k, n]) => `<p class="petit" style="margin:4px 0">${esc(STATUTS[k] || k)} : <b>${n}</b></p>`).join("") || `<p class="muet">Aucun parrainage pour l'instant.</p>`}</div>
      <div class="carte"><h2 style="margin:0 0 8px;font-size:17px">Par type</h2>${Object.entries(p.par_type || {}).map(([k, n]) => `<p class="petit" style="margin:4px 0">${esc(TYPES[k] || k)} : <b>${n}</b></p>`).join("") || `<p class="muet">—</p>`}</div></div>
    <div class="carte" style="margin-top:12px"><h2 style="margin:0 0 8px;font-size:17px">Meilleurs parrains</h2>
      ${(p.meilleurs || []).length ? `<table class="tableau-simple"><tr><th>Parrain</th><th>Ville</th><th>Code</th><th>Filleuls</th><th>Récompensés</th></tr>
        ${p.meilleurs.map(x => `<tr><td>${esc(x.prenom)} ${esc(x.nom)}.</td><td>${esc(x.ville || "")}</td><td><code>${esc(x.code || "")}</code></td><td>${x.filleuls}</td><td>${x.recompenses}</td></tr>`).join("")}</table>` : `<p class="muet">Personne n'a encore parrainé.</p>`}</div>
    <div class="carte" style="margin-top:12px"><h2 style="margin:0 0 8px;font-size:17px">Derniers parrainages</h2>
      ${(p.derniers || []).map(x => `<p class="petit" style="margin:4px 0">${new Date(x.le).toLocaleDateString("fr-FR")} · ${esc(x.parrain || "?")} → ${esc(x.filleul || "?")} · ${esc(TYPES[x.type] || x.type)} · ${esc(STATUTS[x.statut] || x.statut)}</p>`).join("") || `<p class="muet">—</p>`}</div>`;
  rebrancher();
}
