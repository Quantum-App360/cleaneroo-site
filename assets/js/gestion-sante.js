// Back-office « Santé du site » (22/12/2026, demande de Michael) : l'état technique du backend, en français et en lecture seule.
// Données : fonction sante_site() (outils/base-sante-site.sql). La veille veille_sante() prévient les administrateurs toutes les
// heures si une tâche échoue ou s'arrête, ou si des appels aux programmes serveur échouent. Rien ne peut être modifié ici.
import { supabase } from "./donnees.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Nom lisible de chaque tâche automatique (une tâche inconnue garde son nom technique). */
export const TACHES = {
  "alerte-meteo": "Alertes météo (îles)", attentes: "Clients en attente d'un Cleaner", "bienvenue-cleaners": "Messages de bienvenue aux Cleaners",
  "documents-du-mois": "Documents du mois (factures, relevés)", "emploi-pilote": "Pilote automatique CESU et TESE", "expirer-supplements": "Suppléments expirés",
  "factures-descriptions": "Descriptions des factures", "frais-emploi": "Frais mensuels CESU et TESE", "hotels-matin": "Planning du matin des hôtels",
  "offre-conciergerie": "Offre de lancement des conciergeries", "ouvrir-favoris": "Fin d'exclusivité des Cleaners favoris", paiements: "Versements et paiements",
  "pilote-auto": "Pilote automatique des conciergeries", "placement-prefet": "Rappel de la déclaration au préfet", "plan-urgence": "Plan d'urgence (missions sans Cleaner)",
  "propositions-expirees": "Propositions expirées", "rappel-missions": "Rappel des missions du lendemain", "rappels-entretien": "Rappels d'entretien",
  "relance-documents": "Relance des documents expirés", "relance-prix": "Relance des prix en attente", "releves-auto": "Relevés mensuels automatiques",
  "sentinelle-inscriptions": "Contrôle des nouvelles inscriptions", "validation-auto": "Validation automatique sous 48 h", "veille-sante": "Veille de la santé du site",
  "bienvenue-clients": "Messages de bienvenue aux clients", "emails-prospection": "E-mails de prospection", "valeur-cleaneroo": "Valeur estimée de Cleaneroo (historique)", "relances-ambassadeur": "Relance unique du programme Ambassadeur (10 jours)", "reseaux-programmer": "Publications de la semaine (page Facebook et Instagram)", "reseaux-publier": "Publication automatique (page Facebook et Instagram)", "file-emails": "File d'attente des e-mails (8 par minute)", "veille-reglementaire": "Veille sur la loi (lundi matin)", "bilan-du-lundi": "Bilan du lundi (e-mail à l'équipe)", "rappels-echeances": "Rappels des échéances du secrétariat (e-mail à l'équipe)", "secteurs-prets": "Alerte « secteur prêt à ouvrir » (e-mail à l'équipe)", "couverture-prospects": "Secteurs couverts des contacts", "invitations-ambassadeur": "E-mail du programme Ambassadeur",
  "pieces-en-attente": "Pièces des Cleaners à vérifier", "rapports-mensuels": "Rapports mensuels", "rappels-pieces-societes": "Rappel des pièces des sociétés",
  "recaps-annuels": "Récapitulatifs annuels", "relances-dossiers": "Relance des dossiers incomplets par e-mail", "reorienter-comptes": "Comptes à réorienter",
  "sauvegarde-nuit": "Sauvegarde de la nuit", "veille-concurrents": "Veille des concurrents", "purge-donnees": "Effacement des données expirées",
  "purge-proches": "Effacement des proches", "purge-renforts": "Effacement des renforts", "purge-absences": "Effacement des absences", "purge-prospects": "Effacement des anciens contacts",
};
/** Tâches coupées par décision : ce n'est pas une panne (la raison est affichée). */
export const COUPEES_EXPRES = { "relances-dossiers": "Coupée par décision du 25/12/2026 : pas de relance automatique pour le moment." };
const DOSSIERS = { "documents-cleaneurs": "Pièces des Cleaners", publicites: "Vidéos publicitaires", "notes-demo": "Captures « À corriger »", vitrines: "Vitrines" };
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** Fréquence lisible et intervalle attendu (minutes) d'une expression cron simple. Les heures du serveur sont en UTC. */
export function frequence(cron) {
  const [mi, h, jm, mo, js] = String(cron || "").split(" ");
  if (/^\*\/\d+$/.test(mi) && h === "*") { const n = Number(mi.slice(2)); return { texte: `Toutes les ${n} min`, minutes: n }; }
  if (/^\d+$/.test(mi) && h === "*") return { texte: "Toutes les heures", minutes: 60 };
  const heure = /^\d+$/.test(h) ? `${String((Number(h) + 1) % 24).padStart(2, "0")} h ${String(mi).padStart(2, "0")}` : "";   // heure de Paris en hiver
  if (jm === "*" && mo === "*" && js === "*") return { texte: `Chaque jour à ${heure}`, minutes: 1440 };
  if (jm === "*" && mo === "*" && /^\d$/.test(js)) return { texte: `Chaque ${JOURS[Number(js)]} à ${heure}`, minutes: 10080 };
  if (jm === "*" && mo === "*" && js === "1-5") return { texte: `Du lundi au vendredi à ${heure}`, minutes: 4320 };
  if (/^\d+$/.test(jm) && mo === "*") return { texte: `Le ${jm} de chaque mois à ${heure}`, minutes: 44640 };
  if (/^\d+$/.test(jm) && /^\d+$/.test(mo)) return { texte: `Le ${jm} ${MOIS[Number(mo) - 1]} à ${heure}`, minutes: 527040 };
  return { texte: cron, minutes: null };
}

/** État d'une tâche : ok, attente (pas encore son tour), retard, echec, coupee. */
export function etatTache(t, maintenant = Date.now()) {
  if (!t.active) return ["coupee", COUPEES_EXPRES[t.nom] ? "Coupée exprès" : "Coupée"];
  if (t.statut === "failed" || t.echecs_24h > 0) return ["echec", t.echecs_24h > 1 ? `${t.echecs_24h} échecs en 24 h` : "Dernier passage en échec"];
  const f = frequence(t.frequence);
  // Jamais passée : tâche récente ou à fréquence longue (la veille signale une tâche fréquente qui ne passe pas en 2 h).
  if (!t.dernier) return f.minutes && f.minutes >= 1440 ? ["attente", "Pas encore son tour"] : ["attente", "Nouvelle : premier passage à venir"];
  const retard = f.minutes ? (maintenant - new Date(t.dernier)) / 6e4 > f.minutes * 2 + 10 : false;
  return retard ? ["retard", "En retard"] : ["ok", "Fonctionne"];
}

const depuis = d => {
  if (!d) return "jamais";
  const m = Math.round((Date.now() - new Date(d)) / 6e4);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  if (m < 1440) return `il y a ${Math.round(m / 60)} h`;
  return `le ${new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}`;
};
const taille = o => (o >= 1e9 ? `${(o / 1e9).toFixed(1).replace(".", ",")} Go` : o >= 1e6 ? `${Math.round(o / 1e6)} Mo` : `${Math.max(1, Math.round(o / 1e3))} Ko`);
const COULEURS = { ok: "#2BC4B4", attente: "#7FB4F0", retard: "#F2C27B", echec: "#E5603A", coupee: "#6F8E91" };
const pastille = ([k, texte]) => `<span style="display:inline-flex;align-items:center;gap:6px;white-space:nowrap"><i aria-hidden="true" style="width:9px;height:9px;border-radius:50%;background:${COULEURS[k]}"></i>${esc(texte)}</span>`;

export async function ecranSante(vue, titre, rebrancher = () => {}) {
  vue.innerHTML = `${titre}<p class="bo-pied">Lecture de l'état du site…</p>`;
  const { data: s, error } = await supabase.rpc("sante_site");
  if (error || !s) {
    vue.innerHTML = `${titre}<p class="erreur">${esc(/sante_site/.test(error?.message || "") ? "La base n'est pas encore à jour : appliquez outils/base-sante-site.sql." : error?.message || "Réservé à l'administration.")}</p>`;
    return rebrancher();
  }
  const taches = (s.taches || []).map(t => ({ ...t, etat: etatTache(t) }));
  const nb = k => taches.filter(t => t.etat[0] === k).length;
  const appels = s.appels_24h || {}, total = Object.values(appels).reduce((a, b) => a + b, 0);
  const rates = Object.entries(appels).filter(([c]) => c === "sans_reponse" || Number(c) >= 400).reduce((a, [, n]) => a + n, 0);
  const grave = nb("echec") + nb("retard") + (rates >= 3 ? 1 : 0);
  const verdict = grave ? ["echec", `${grave} point${grave > 1 ? "s" : ""} à regarder`] : ["ok", "Tout fonctionne"];
  const ordre = { echec: 0, retard: 1, coupee: 2, attente: 3, ok: 4 };
  taches.sort((a, b) => ordre[a.etat[0]] - ordre[b.etat[0]] || (TACHES[a.nom] || a.nom).localeCompare(TACHES[b.nom] || b.nom, "fr"));
  vue.innerHTML = `${titre}
    <section class="bo-agent" style="--agent:${COULEURS[verdict[0]]}" aria-label="Résumé de la santé du site">
      <div class="bo-agent-texte"><div class="bo-agent-nom"><i aria-hidden="true"></i>Santé du site · lu ${esc(depuis(s.le))}</div>
        <p>${esc(verdict[1])}.</p></div>
      <div class="bo-agent-kpis"><div class="bo-agent-kpi"><b>${taches.length - nb("echec") - nb("retard") - taches.filter(t => t.etat[0] === "coupee" && !COUPEES_EXPRES[t.nom]).length}/${taches.length}</b><span>tâches en ordre</span></div>
        <div class="bo-agent-kpi"><b>${total}</b><span>appels serveur en 24 h</span></div>
        <div class="bo-agent-kpi"><b>${rates}</b><span>appels en échec</span></div></div>
    </section>
    <p class="muet">Lecture seule : rien ne peut être modifié ici. Une veille passe toutes les heures et vous prévient par une notification (et un e-mail) si une tâche échoue ou s'arrête.${s.alertes_7j ? ` ${s.alertes_7j} alerte${s.alertes_7j > 1 ? "s" : ""} envoyée${s.alertes_7j > 1 ? "s" : ""} ces 7 derniers jours.` : ""}</p>

    <h2 class="titre-section">Tâches automatiques (${taches.length})</h2>
    <div class="bo-defile"><table class="tableau-simple"><tr><th>Tâche</th><th>Fréquence</th><th>Dernier passage</th><th>En 24 h</th><th>État</th></tr>
      ${taches.map(t => `<tr><td><b>${esc(TACHES[t.nom] || t.nom)}</b>${t.erreur && t.etat[0] === "echec" ? `<span class="bo-sous" style="color:#F08A68">${esc(t.erreur)}</span>` : ""}${t.etat[0] === "coupee" && COUPEES_EXPRES[t.nom] ? `<span class="bo-sous">${esc(COUPEES_EXPRES[t.nom])}</span>` : ""}</td>
        <td>${esc(frequence(t.frequence).texte)}</td><td>${esc(depuis(t.dernier))}</td><td>${t.passages_24h || 0}</td><td>${pastille(t.etat)}</td></tr>`).join("")}
    </table></div>

    <div class="grille-2" style="margin-top:14px">
      <div class="carte"><h3 style="margin:0 0 6px">Programmes serveur (24 h)</h3>
        <p class="petit" style="margin:2px 0">${total ? `${total - rates} appel${total - rates > 1 ? "s" : ""} réussi${total - rates > 1 ? "s" : ""} · ${rates} en échec` : "Aucun appel enregistré."}</p>
        ${(s.appels_erreurs || []).length ? `<ul class="petit" style="margin:6px 0 0;padding-left:18px">${s.appels_erreurs.map(e => `<li>${esc(depuis(e.le))} · ${e.code ? `code ${e.code}` : "pas de réponse"}${e.detail ? ` · ${esc(e.detail)}` : ""}</li>`).join("")}</ul>` : ""}
        <p class="petit muet" style="margin:8px 0 0">Les appels faits directement depuis le site (paiement, traduction…) n'apparaissent pas ici : leur journal détaillé est dans le tableau de bord Supabase.</p></div>
      <div class="carte"><h3 style="margin:0 0 6px">Stockage</h3>
        <p class="petit" style="margin:2px 0">Base de données : <b>${taille(s.base_octets || 0)}</b></p>
        ${(s.stockage || []).map(d => `<p class="petit" style="margin:2px 0">${esc(DOSSIERS[d.dossier] || d.dossier)} : <b>${taille(d.octets || 0)}</b> · ${d.fichiers} fichier${d.fichiers > 1 ? "s" : ""}</p>`).join("")}</div>
      <div class="carte"><h3 style="margin:0 0 6px">Paiements et réservations</h3>
        <p class="petit" style="margin:2px 0">${pastille(s.paiements_reels ? ["ok", "Paiements réels (Stripe)"] : ["attente", "Paiements en mode test"])}</p>
        <p class="petit" style="margin:6px 0 0">${pastille(s.reservations_ouvertes ? ["ok", "Réservations ouvertes"] : ["attente", "Réservations fermées"])}</p></div>
    </div>`;
  rebrancher();
}
