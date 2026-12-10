// Back-office « Réponses toutes prêtes » (10/12/2026, Michael : point 7). Réponses types du support, dans les 4 langues, signées
// « L'équipe Cleaneroo » (les fondateurs restent anonymes). Copier, ouvrir WhatsApp ou un e-mail : rien ne part sans l'administrateur.
// Gratuit, sans IA. Chaque phrase doit rester vraie : à relire quand une règle change (prix, versements, garantie, CESU).
import { REGLES } from "./regles.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LANGUES = { fr: "Français", en: "English", it: "Italiano", es: "Español" };
const BONJOUR = { fr: "Bonjour {prenom},", en: "Hello {prenom},", it: "Buongiorno {prenom},", es: "Hola {prenom}:" };
const SIGNATURE = { fr: "L'équipe Cleaneroo", en: "The Cleaneroo team", it: "Il team Cleaneroo", es: "El equipo de Cleaneroo" };

/** Réponses : [id, public, titre, { fr, en, it, es }]. {h} = délai de signalement (garantie). */
export const REPONSES = [
  ["ouverture", "Tous", "Quand ouvrez-vous ?", {
    fr: "Les réservations ouvrent très bientôt. Inscrivez-vous dès maintenant sur cleaneroo.fr : vous serez prévenu dès l'ouverture dans votre ville.",
    en: "Bookings open very soon. Sign up now on cleaneroo.fr: you will be notified as soon as we open in your town.",
    it: "Le prenotazioni aprono molto presto. Iscriviti subito su cleaneroo.fr: sarai avvisato appena apriamo nella tua città.",
    es: "Las reservas abren muy pronto. Inscríbase ya en cleaneroo.fr: le avisaremos en cuanto abramos en su ciudad." }],
  ["prix", "Client", "Comment est fixé le prix ?", {
    fr: "Cleaneroo calcule le prix d'après la description de votre logement et des tâches. Il s'affiche avant que vous réserviez, et le Cleaner ne peut pas le modifier.",
    en: "Cleaneroo calculates the price from the description of your home and the tasks. It is shown before you book, and the Cleaner cannot change it.",
    it: "Cleaneroo calcola il prezzo in base alla descrizione della tua casa e delle attività. Viene mostrato prima della prenotazione e il Cleaner non può modificarlo.",
    es: "Cleaneroo calcula el precio según la descripción de su vivienda y de las tareas. Se muestra antes de reservar y el Cleaner no puede modificarlo." }],
  ["paiement", "Client", "Le paiement est-il sécurisé ?", {
    fr: "Oui. Vous payez en ligne par l'intermédiaire de Stripe, un prestataire de paiement sécurisé. Le Cleaner est payé après la prestation.",
    en: "Yes. You pay online through Stripe, a secure payment provider. The Cleaner is paid after the service.",
    it: "Sì. Paghi online tramite Stripe, un fornitore di pagamento sicuro. Il Cleaner viene pagato dopo la prestazione.",
    es: "Sí. Paga en línea a través de Stripe, un proveedor de pagos seguro. El Cleaner cobra después del servicio." }],
  ["probleme", "Client", "Un problème après le ménage", {
    fr: "Nous sommes désolés. Signalez le problème depuis votre espace, sur la page de la prestation, dans les {h} h qui suivent, avec une description et des photos. Nous vous répondons rapidement.",
    en: "We are sorry. Report the problem from your account, on the service page, within {h} hours, with a description and photos. We will get back to you quickly.",
    it: "Ci dispiace. Segnala il problema dal tuo spazio, nella pagina della prestazione, entro {h} ore, con una descrizione e delle foto. Ti risponderemo rapidamente.",
    es: "Lo sentimos. Indique el problema desde su espacio, en la página del servicio, en las {h} horas siguientes, con una descripción y fotos. Le responderemos rápidamente." }],
  ["dommage", "Client", "Un objet abîmé", {
    fr: "Déclarez le dommage depuis la page de la prestation. Cleaneroo n'est pas assureur : le dommage relève de l'assurance responsabilité civile professionnelle du Cleaner ou de votre assurance habitation. Vous pourrez télécharger un dossier prêt à envoyer à l'assureur, avec les photos et le compte rendu de la mission.",
    en: "Report the damage from the service page. Cleaneroo is not an insurer: the damage is covered by the Cleaner's professional liability insurance or your home insurance. You can download a file ready to send to the insurer, with the photos and the report of the job.",
    it: "Dichiara il danno dalla pagina della prestazione. Cleaneroo non è un assicuratore: il danno rientra nell'assicurazione di responsabilità civile professionale del Cleaner o nella tua assicurazione casa. Potrai scaricare un fascicolo pronto da inviare all'assicuratore, con le foto e il resoconto dell'intervento.",
    es: "Declare el daño desde la página del servicio. Cleaneroo no es una aseguradora: el daño corresponde al seguro de responsabilidad civil profesional del Cleaner o a su seguro de hogar. Podrá descargar un expediente listo para enviar a la aseguradora, con las fotos y el informe del servicio." }],
  ["devenir", "Cleaner", "Comment devenir Cleaner ?", {
    fr: "Créez votre espace Cleaner sur cleaneroo.fr et déposez vos documents (pièce d'identité, SIRET, assurance responsabilité civile professionnelle). Nous vérifions votre dossier avant votre première mission. L'inscription est gratuite.",
    en: "Create your Cleaner account on cleaneroo.fr and upload your documents (ID, SIRET, professional liability insurance). We check your file before your first job. Signing up is free.",
    it: "Crea il tuo spazio Cleaner su cleaneroo.fr e carica i tuoi documenti (documento d'identità, SIRET, assicurazione di responsabilità civile professionale). Verifichiamo il fascicolo prima del primo intervento. L'iscrizione è gratuita.",
    es: "Cree su espacio Cleaner en cleaneroo.fr y suba sus documentos (identidad, SIRET, seguro de responsabilidad civil profesional). Verificamos su expediente antes del primer servicio. La inscripción es gratuita." }],
  ["sans-siret", "Cleaner", "Je n'ai pas de SIRET", {
    fr: "Vous pouvez quand même travailler : avec le CESU, un particulier vous emploie directement comme salarié, sans entreprise à créer. Tout est expliqué sur cleaneroo.fr/sans-siret. Cleaneroo met en relation et n'est jamais votre employeur.",
    en: "You can still work: with CESU, a private household employs you directly as an employee, with no business to set up. Everything is explained on cleaneroo.fr/sans-siret. Cleaneroo connects you and is never your employer.",
    it: "Puoi lavorare lo stesso: con il CESU, un privato ti assume direttamente come dipendente, senza aprire un'attività. È tutto spiegato su cleaneroo.fr/sans-siret. Cleaneroo mette in contatto e non è mai il tuo datore di lavoro.",
    es: "Puede trabajar igualmente: con el CESU, un particular le contrata directamente como asalariado, sin crear una empresa. Todo está explicado en cleaneroo.fr/sans-siret. Cleaneroo pone en contacto y nunca es su empleador." }],
  ["dossier", "Cleaner", "Mon dossier est en vérification", {
    fr: "Merci pour votre dossier. Il est en cours de vérification : nous vous prévenons dès qu'il est validé, ou s'il manque un document.",
    en: "Thank you for your file. It is being checked: we will let you know as soon as it is approved, or if a document is missing.",
    it: "Grazie per il tuo fascicolo. È in fase di verifica: ti avviseremo appena sarà convalidato, o se manca un documento.",
    es: "Gracias por su expediente. Está en verificación: le avisaremos en cuanto se valide, o si falta algún documento." }],
  ["refus", "Cleaner", "Puis-je refuser une mission ?", {
    fr: "Oui, toujours. Vous acceptez ou laissez chaque mission librement, sans aucune sanction sur votre niveau, votre classement ou votre accès aux missions.",
    en: "Yes, always. You accept or leave each job freely, with no penalty on your level, your ranking or your access to jobs.",
    it: "Sì, sempre. Accetti o lasci ogni intervento liberamente, senza alcuna sanzione sul tuo livello, sulla tua classifica o sul tuo accesso agli interventi.",
    es: "Sí, siempre. Acepta o deja cada servicio libremente, sin ninguna sanción en su nivel, su clasificación o su acceso a los servicios." }],
  ["versement", "Cleaner", "Quand suis-je payé ?", {
    fr: "Vos missions validées sont versées chaque semaine, le vendredi, sur le compte bancaire enregistré dans votre espace.",
    en: "Your approved jobs are paid out every week, on Friday, to the bank account saved in your account.",
    it: "I tuoi interventi convalidati vengono versati ogni settimana, il venerdì, sul conto bancario registrato nel tuo spazio.",
    es: "Sus servicios validados se abonan cada semana, el viernes, en la cuenta bancaria registrada en su espacio." }],
  ["parrainage", "Tous", "Le parrainage", {
    fr: "Votre code de parrainage est dans votre espace. Partagez-le : vos filleuls et vous gagnez des réservations sans frais de service (ou des missions sans commission pour les Cleaners), selon les conditions affichées dans votre espace.",
    en: "Your referral code is in your account. Share it: you and the people you refer earn bookings with no service fee (or jobs with no commission for Cleaners), under the conditions shown in your account.",
    it: "Il tuo codice di presentazione è nel tuo spazio. Condividilo: tu e le persone che presenti ottenete prenotazioni senza commissioni di servizio (o interventi senza commissione per i Cleaner), alle condizioni indicate nel tuo spazio.",
    es: "Su código de recomendación está en su espacio. Compártalo: usted y sus recomendados obtienen reservas sin gastos de servicio (o servicios sin comisión para los Cleaners), según las condiciones indicadas en su espacio." }],
  ["suppression", "Tous", "Supprimer mon compte", {
    fr: "Vous pouvez supprimer votre compte vous-même depuis « Mon compte ». Les factures sont conservées 10 ans, comme la loi l'impose.",
    en: "You can delete your account yourself from \"My account\". Invoices are kept for 10 years, as required by law.",
    it: "Puoi eliminare il tuo account da solo da «Il mio account». Le fatture sono conservate 10 anni, come impone la legge.",
    es: "Puede eliminar su cuenta usted mismo desde «Mi cuenta». Las facturas se conservan 10 años, como exige la ley." }],
];

/** Texte complet d'une réponse (exporté pour les tests). */
export function texteReponse(id, langue = "fr", prenom = "") {
  const r = REPONSES.find(x => x[0] === id); if (!r) return "";
  const l = LANGUES[langue] ? langue : "fr";
  const debut = prenom.trim() ? BONJOUR[l].replace("{prenom}", prenom.trim()) : BONJOUR[l].replace(" {prenom}", "").replace("{prenom}", "");
  return `${debut}\n\n${r[3][l].replace("{h}", REGLES.GARANTIE_DECLARATION_H)}\n\n${SIGNATURE[l]}`;
}

export function ecranReponses(vue, titre, rebrancher = () => {}) {
  let langue = "fr", prenom = "", filtre = "Tous";
  const dessiner = () => {
    const liste = REPONSES.filter(r => filtre === "Tous" || r[1] === filtre || r[1] === "Tous");
    vue.innerHTML = `${titre}
      <p class="muet">Choisissez la langue de la personne, tapez son prénom, puis copiez la réponse ou ouvrez WhatsApp ou un e-mail. Rien n'est envoyé sans vous.</p>
      <div class="rep-barre"><div class="rep-groupe">${Object.entries(LANGUES).map(([k, n]) => `<button type="button" class="${k === langue ? "choisi" : ""}" data-rep-langue="${k}">${n}</button>`).join("")}</div>
        <div class="rep-groupe">${["Tous", "Client", "Cleaner"].map(f => `<button type="button" class="${f === filtre ? "choisi" : ""}" data-rep-filtre="${f}">${f === "Tous" ? "Toutes" : f + "s"}</button>`).join("")}</div>
        <label class="champ" style="margin:0;min-width:200px">Prénom<input data-rep-prenom value="${esc(prenom)}" maxlength="40" autocomplete="off"></label></div>
      <div class="rep-grille">${liste.map(r => { const t = texteReponse(r[0], langue, prenom);
        return `<div class="carte rep-carte"><span class="petit muet">${esc(r[1])}</span><h2>${esc(r[2])}</h2><pre>${esc(t)}</pre>
          <div class="rep-actions"><button type="button" class="bouton petit-bouton" data-rep-copier="${r[0]}">Copier</button>
          <a class="bouton secondaire petit-bouton" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(t)}">WhatsApp</a>
          <a class="bouton secondaire petit-bouton" href="mailto:?subject=${encodeURIComponent("Cleaneroo")}&body=${encodeURIComponent(t)}">E-mail</a></div></div>`; }).join("")}</div>
      <style>.rep-barre{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin:10px 0 14px}.rep-groupe{display:flex;gap:6px;flex-wrap:wrap}
        .rep-groupe button{border:1px solid var(--separateur,#ccd);background:transparent;color:inherit;border-radius:99px;padding:7px 14px;font:inherit;cursor:pointer}
        .rep-groupe button.choisi{background:#0FA396;border-color:#0FA396;color:#fff}
        .rep-grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:12px}.rep-carte h2{font-size:16px;margin:2px 0 8px}
        .rep-carte pre{white-space:pre-wrap;font:inherit;font-size:14px;line-height:1.5;margin:0 0 10px}.rep-actions{display:flex;gap:6px;flex-wrap:wrap}.rep-actions .bouton{min-height:36px!important;padding:6px 14px!important;font-size:14px!important;width:auto!important}</style>`;
    vue.querySelectorAll("[data-rep-langue]").forEach(b => b.onclick = () => { langue = b.dataset.repLangue; dessiner(); });
    vue.querySelectorAll("[data-rep-filtre]").forEach(b => b.onclick = () => { filtre = b.dataset.repFiltre; dessiner(); });
    const champ = vue.querySelector("[data-rep-prenom]");
    champ.onchange = () => { prenom = champ.value; dessiner(); vue.querySelector("[data-rep-prenom]")?.focus(); };
    vue.querySelectorAll("[data-rep-copier]").forEach(b => b.onclick = async () => {
      try { await navigator.clipboard.writeText(texteReponse(b.dataset.repCopier, langue, prenom)); b.textContent = "Copié"; } catch { b.textContent = "Copie impossible"; }
      setTimeout(() => { b.textContent = "Copier"; }, 1800);
    });
    rebrancher();
  };
  dessiner();
}
