/**
 * Cleaneroo — synchronisation du Sheet « Cleaneroo - Prospection Cleaners France 2 » avec l'espace Prospection du back-office.
 * (25/12/2026, Michael : « l'espace prospection avec le dossier Sheet régulièrement mis à jour »)
 *
 * À installer une seule fois, sur ordinateur, dans le Sheet : Extensions > Apps Script, coller ce fichier à la place du contenu,
 * remplacer CLE ci-dessous par la clé donnée par Claude, enregistrer, choisir « installer » puis Exécuter (et accepter les autorisations).
 * Ensuite tout est automatique : toutes les heures, les lignes de l'onglet « Contacts » partent vers Cleaneroo, et la colonne
 * « Cleaneroo » (ajoutée à droite) reçoit l'étape vue par Cleaneroo : Contacté, A répondu, Inscrit, Vérifié, Ne plus contacter.
 * Le script ne modifie aucune autre colonne du Sheet.
 */
const URL_CLEANEROO = "https://wmxrmnujuqkdgvdtlnai.supabase.co/functions/v1/sync-prospects";
const CLE = "COLLER_LA_CLE_ICI";
const ONGLET = "Contacts";
const PAQUET = 1500;

const SUIVI = { "À contacter": "a_contacter", "Message envoyé": "contacte", "Pas de réponse": "contacte", "À rappeler": "contacte", "Inscrit": "contacte",
  "Intéressé": "repondu", "Hors cible": "refus", "Pas intéressé": "refus", "Ne plus contacter": "stop", "Opposé au démarchage": "stop" };

/** À lancer une fois : crée la synchronisation toutes les heures, puis fait un premier envoi. */
function installer() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === "synchroniser").forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("synchroniser").timeBased().everyHours(1).create();
  synchroniser();
}

function appeler(corps) {
  const r = UrlFetchApp.fetch(URL_CLEANEROO, { method: "post", contentType: "application/json", headers: { "x-cle-prospection": CLE },
    payload: JSON.stringify(corps), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error("Cleaneroo a répondu " + r.getResponseCode() + " : " + r.getContentText().slice(0, 200));
  return JSON.parse(r.getContentText());
}

function telephone(v) {
  let d = String(v || "").replace(/\D/g, "");
  if (d.startsWith("33") && d.length === 11) d = "0" + d.slice(2);
  return /^0[1-9]\d{8}$/.test(d) ? d : "";
}

function synchroniser() {
  const feuille = SpreadsheetApp.getActive().getSheetByName(ONGLET);
  const valeurs = feuille.getDataRange().getValues();
  const iEntete = valeurs.findIndex(l => l[0] === "N°");
  if (iEntete < 0) throw new Error("En-tête « N° » introuvable dans l'onglet " + ONGLET);
  const entete = valeurs[iEntete].map(String), col = nom => entete.indexOf(nom);
  // Colonne « Cleaneroo » (retour des étapes), créée à droite si besoin.
  let cCleaneroo = col("Cleaneroo");
  if (cCleaneroo < 0) { cCleaneroo = entete.length; feuille.getRange(iEntete + 1, cCleaneroo + 1).setValue("Cleaneroo").setFontWeight("bold"); }
  const lignes = [];
  for (let i = iEntete + 1; i < valeurs.length; i++) {
    const l = valeurs[i], v = nom => (col(nom) >= 0 ? l[col(nom)] : "");
    if (!l[0] || !v("Entreprise")) continue;
    const verif = String(v("À vérifier") || ""), suivi = String(v("Suivi") || "");
    let statut = SUIVI[suivi] || "a_contacter";
    if (verif === "Opposé au démarchage") statut = "stop";
    const dep = (String(v("Dép.") || "") + " " + String(v("Département") || "")).trim();
    const notes = [v("Métier") && v("Métier") !== "Nettoyage (entreprise)" ? "Métier : " + v("Métier") : "", verif && verif !== "Opposé au démarchage" ? verif : "",
      v("SIRET") ? "SIRET " + v("SIRET") : "", v("Site internet") ? "Site : " + v("Site internet") : "", v("Contacté par") ? "Contacté par " + v("Contacté par") : "",
      v("Notes") ? String(v("Notes")) : ""].filter(Boolean).join(" · ");
    const date = v("Date contact");
    let tel = telephone(v("Téléphone (WhatsApp)")), tel2 = String(v("Tél. 2") || "");
    if (!tel) tel = telephone(tel2);
    lignes.push({ ref: "V2-" + l[0], type: v("Individuelle ou société") === "Société" ? "entreprise" : "cleaner", nom: String(v("Entreprise")),
      telephone: tel, telephone2: tel2 && telephone(tel2) !== tel ? tel2 : "", email: String(v("E-mail") || ""), ville: String(v("Ville") || ""),
      departement: dep, region: String(v("Région") || ""), source: "Fichier Vincent (" + String(v("Source") || "") + ")", statut, note: notes,
      contacte_le: date instanceof Date ? date.toISOString() : "" });
  }
  let creees = 0, maj = 0;
  for (let i = 0; i < lignes.length; i += PAQUET) {
    const r = appeler({ action: "lignes", lignes: lignes.slice(i, i + PAQUET) });
    creees += r.creees || 0; maj += r.mises_a_jour || 0;
  }
  // Retour : étape Cleaneroo dans la colonne « Cleaneroo », pour les lignes qui en ont une.
  const etapes = appeler({ action: "etapes" }).etapes || {};
  const sortie = [];
  for (let i = iEntete + 1; i < valeurs.length; i++) sortie.push([valeurs[i][0] ? (etapes["V2-" + valeurs[i][0]] || "") : ""]);
  if (sortie.length) feuille.getRange(iEntete + 2, cCleaneroo + 1, sortie.length, 1).setValues(sortie);
  console.log(lignes.length + " lignes envoyées : " + creees + " ajoutées, " + maj + " mises à jour.");
}
