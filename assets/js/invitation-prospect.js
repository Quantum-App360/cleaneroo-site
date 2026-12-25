// Lien personnel de prospection (25/12/2026) : #/invitation/<jeton> et #/desinscription/<jeton>.
// L'invitation note le clic (prospect_invitation), garde nom, téléphone, e-mail et ville le temps de l'inscription
// (sessionStorage, effacé à la fermeture de l'onglet) et ouvre le bon formulaire, déjà rempli. La désinscription passe le
// contact en « Ne plus contacter » (prospect_desinscrire) : plus aucun message, ni e-mail ni WhatsApp.
import { supabase } from "./donnees.js";
import { tr, traduire } from "./langue.js";
import { esc } from "./commun.js";

const CLE = "cleaneroo-preremplir";
const DESTINATION = { cleaner: "#/devenir-cleaneur/inscription/independant", entreprise: "#/devenir-cleaneur/inscription/societe",
  sans_siret: "#/sans-siret", conciergerie: "#/compte/pro", hotel: "#/compte/hotellerie", client_pro: "#/compte/entreprise" };
const jetonValide = j => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(j || "");

export async function pageInvitation(vue, jeton) {
  const { data } = jetonValide(jeton) ? await supabase.rpc("prospect_invitation", { p_jeton: jeton }).then(r => r, () => ({ data: null })) : { data: null };
  const aller = (data && DESTINATION[data.type]) || "#/devenir-cleaneur";
  if (data) try { sessionStorage.setItem(CLE, JSON.stringify({ telephone: data.telephone || "", email: data.email || "", ville: data.ville || "",
    societe: ["entreprise", "conciergerie", "hotel", "client_pro"].includes(data.type) ? data.nom || "" : "" })); } catch { /* rien */ }
  vue.innerHTML = `<section class="bloc"><div class="etroit" style="max-width:560px">
    <span class="surtitre">${tr("Votre accès Cleaneroo")}</span>
    <h1 style="margin:6px 0 10px">${data ? `${tr("Bonjour")}${data.type === "cleaner" || data.type === "sans_siret" ? "" : ` ${esc(data.nom)}`},` : tr("Bienvenue chez Cleaneroo")}</h1>
    <p>${tr("Votre accès est prêt : vos coordonnées sont déjà remplies, l'inscription prend une minute. Elle est gratuite et sans engagement.")}</p>
    <p class="petit muet">${tr("Nous préparons l'ouverture dans votre secteur : vous serez prévenu(e) dès qu'elle aura lieu.")}</p>
    <a class="bouton plein" href="${aller}">${tr("Continuer mon inscription")}</a></div></section>`;
  traduire(vue);
}

export async function pageDesinscription(vue, jeton) {
  vue.innerHTML = `<section class="bloc"><div class="etroit" style="max-width:560px"><h1>${tr("Ne plus recevoir de message de Cleaneroo")}</h1>
    <p>${tr("Confirmez : nous ne vous contacterons plus, ni par e-mail ni par WhatsApp.")}</p>
    <button type="button" class="bouton plein" data-confirmer>${tr("Confirmer")}</button><p class="petit" data-etat role="status"></p></div></section>`;
  traduire(vue);
  vue.querySelector("[data-confirmer]").onclick = async e => {
    e.target.disabled = true;
    const { data } = jetonValide(jeton) ? await supabase.rpc("prospect_desinscrire", { p_jeton: jeton }).then(r => r, () => ({ data: null })) : { data: null };
    vue.querySelector("[data-etat]").textContent = tr(data === "ok" ? "C'est fait : vous ne recevrez plus de message de Cleaneroo." : "Ce lien n'est plus valable. Écrivez-nous à contact@cleaneroo.fr et nous vous retirons tout de suite.");
  };
}

/** Pré-remplit les champs vides d'un formulaire d'inscription avec les coordonnées de l'invitation. */
export function preremplir(racine) {
  let v = null; try { v = JSON.parse(sessionStorage.getItem(CLE) || "null"); } catch { /* rien */ }
  if (!v || !racine) return;
  for (const [nom, val] of Object.entries(v)) { const c = racine.querySelector(`input[name="${nom}"]`); if (c && !c.value && val) c.value = val; }
}
