// Compteur de visites Cleaneroo (base Supabase, table « visites ») : sans cookie, sans donnée personnelle.
// Seuls le nom de la page (jamais la référence, le jeton de suivi ni le code postal), le type d'appareil et le site
// d'origine (nom de domaine seul) sont envoyés. « Nouvelle visite » = première page vue dans cet onglet (mémoire de
// l'onglet, effacée à sa fermeture : pas de cookie). Statistiques dans gestion.html, onglet « Visites ».
const BASE = "https://wmxrmnujuqkdgvdtlnai.supabase.co/rest/v1/visites";
const CLE = "sb_publishable_6hnw_AhmOT7nOnqYJOVaSQ_XQSMSZ_H";
const ROUTES_CONNUES = ["", "prestations", "comment-ca-marche", "devenir-cleaneur", "inscription", "compte",
  "confidentialite", "conditions", "mentions-legales", "qui-sommes-nous", "carte", "recherche", "gestion-des-avis", "mes-demandes", "reserver", "demande",
  "outre-mer", "recrutement", "ambassadeur", "sans-siret", "creer-micro-entreprise"];   // 26/12/2026 : pages des territoires et du recrutement, jamais comptées avant

const surLeSite = () => ["cleaneroo.fr", "www.cleaneroo.fr"].includes(location.hostname);

function appareil() {
  const tactile = matchMedia("(pointer: coarse)").matches;
  if (!tactile) return "ordinateur";
  return Math.min(screen.width, screen.height) >= 600 ? "tablette" : "mobile";
}

function origine() {
  try {
    const h = new URL(document.referrer).hostname.replace(/^www\./, "");
    return h && !h.endsWith("cleaneroo.fr") ? h.slice(0, 100) : "";
  } catch { return ""; }
}

function nouvelleVisite() {
  try {
    if (sessionStorage.getItem("cleaneroo-visite")) return false;
    sessionStorage.setItem("cleaneroo-visite", "1");
    return true;
  } catch { return false; }
}

/** Publicité d'où l'on vient (réseau.territoire, ex. facebook.guadeloupe) : jamais une personne. Seulement sur les pages de recrutement. */
export const campagneValable = c => /^[a-z0-9_-]{2,20}\.[a-z-]{3,30}$/.test(c || "") && c.length <= 40 ? c : "";
function campagne(page) {
  if (!/^\/(recrutement|inscription-cleaner|cleaneur)\//.test(page)) return "";   // 26/12/2026 : page Cleaner générale (liens suivis de métropole)
  try { return campagneValable(localStorage.getItem("cleaneroo-canal")); } catch { return ""; }
}

function envoyer(page) {
  if (!surLeSite()) return;
  const nouvelle = nouvelleVisite(), pub = campagne(page);
  const visite = { page: page.slice(0, 80), source: "site", appareil: appareil(), origine: nouvelle ? origine() : "", nouvelle };
  const poster = corps => fetch(BASE, {
    method: "POST", keepalive: true,
    headers: { apikey: CLE, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify(corps),
  });
  // Base sans la colonne « campagne » (outils/base-recrutement.sql pas encore appliqué) : la visite est comptée quand même, sans la publicité.
  poster(pub ? { ...visite, campagne: pub } : visite).then(r => { if (pub && r.status === 400) return poster(visite); }).catch(() => { /* hors ligne : tant pis */ });
}

/** Pages statiques (villes, calculateur, comparatifs) : leur adresse, sans paramètre. */
export function compterStatique() { envoyer(location.pathname); }
/** Événement (ex. calculator_used), sans donnée personnelle. */
export function evenement(nom) { envoyer(`événement : ${nom}`); }

export function compterPage(route, param) {
  let chemin = "/" + (ROUTES_CONNUES.includes(route) ? route : "");
  if ((route === "reserver" || route === "inscription") && /^[a-z-]+$/.test(param || "")) chemin += "/" + param;
  if ((route === "outre-mer" || route === "recrutement") && /^[a-z-]{3,40}$/.test(param || "")) chemin += "/" + param;
  envoyer(chemin);
}
/** Étape atteinte dans l'inscription des Cleaners (1 : vos informations, 2 : votre compte), une fois par onglet : où les gens s'arrêtent. */
export function compterEtapeInscription(n) {
  try { const c = `cleaneroo-etape-${n}`; if (sessionStorage.getItem(c)) return; sessionStorage.setItem(c, "1"); } catch { return; }
  envoyer(`/inscription-cleaner/${n}`);
}
