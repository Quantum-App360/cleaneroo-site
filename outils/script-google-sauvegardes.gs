/**
 * Cleaneroo – Sauvegardes (script Google, gratuit) — 01/01/2027.
 * Chaque nuit vers 4 h, range dans le Google Drive « Cleaneroo – Sauvegardes » une copie CHIFFRÉE :
 *   - Base/base-AAAA-MM-JJ.clnr : toutes les tables, les comptes de connexion et le plan de la base (gardées 30 jours) ;
 *   - Fichiers/… .clnr : chaque pièce ou photo déposée (copiée une fois, recopiée si elle change, retirée si elle est effacée).
 * Les copies sont illisibles sans la clé privée de Cleaneroo (gardée hors ligne). Outil de relecture : outils/restaurer_sauvegarde.py.
 * En cas d'échec : e-mail au propriétaire du script. Si plus aucune copie n'arrive, le back-office alerte au bout de 9 jours.
 *
 * Installation (une seule fois) : script.google.com > Nouveau projet > coller ce fichier > Enregistrer >
 * choisir la fonction « installer » > Exécuter > accepter les autorisations (Drive, appels Internet, e-mail).
 * Le script fait aussitôt une première copie puis se relance chaque nuit.
 */
const ADRESSE = "https://wmxrmnujuqkdgvdtlnai.supabase.co/functions/v1/sauvegarde";
const CLE_EXPORT = "__CLE_EXPORT__"; // clé d'accès à l'export (ne permet PAS de lire les copies, qui restent chiffrées)
const DOSSIER = "1ibzQ4mk-p9JzZJrRgwndE3iG0mh3NS4-"; // Google Drive « Cleaneroo – Sauvegardes »
const GARDER_JOURS = 30;
const DUREE_MAX_MS = 5 * 60 * 1000; // Google arrête un script au bout de 6 minutes : on s'arrête avant et on reprend plus tard

function installer() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("sauvegarder").timeBased().everyDays(1).atHour(4).create();
  sauvegarder();
}

function appeler_(corps) {
  const r = UrlFetchApp.fetch(ADRESSE, {
    method: "post", contentType: "application/json", payload: JSON.stringify(Object.assign({ action: "exporter" }, corps)),
    headers: { "x-cle-export": CLE_EXPORT }, muteHttpExceptions: true,
  });
  if (r.getResponseCode() !== 200) throw new Error(`${corps.partie} ${corps.nom || ""} : ${r.getResponseCode()} ${r.getContentText().slice(0, 200)}`);
  return r;
}

function sousDossier_(parent, nom) {
  const it = parent.getFoldersByName(nom);
  return it.hasNext() ? it.next() : parent.createFolder(nom);
}

function sauvegarder() {
  const debut = Date.now();
  const racine = DriveApp.getFolderById(DOSSIER);
  const erreurs = [];
  const bilan = { base: "", fichiers_copies: 0, fichiers_retires: 0, fichiers_total: 0, a_reprendre: false };

  // 1. La base (une copie par jour).
  try {
    const base = sousDossier_(racine, "Base");
    const nom = `base-${Utilities.formatDate(new Date(), "Europe/Paris", "yyyy-MM-dd")}.clnr`;
    const existants = base.getFilesByName(nom);
    while (existants.hasNext()) existants.next().setTrashed(true);
    const blob = appeler_({ partie: "base" }).getBlob().setName(nom).setContentType("application/octet-stream");
    if (blob.getDataAsString().slice(0, 5) !== "CLNR1") throw new Error("copie de la base non chiffrée : refusée");
    base.createFile(blob);
    bilan.base = `${nom} (${Math.round(blob.getBytes().length / 1024)} Ko)`;
    const limite = Date.now() - GARDER_JOURS * 86400000;
    const tous = base.getFiles();
    while (tous.hasNext()) { const f = tous.next(); if (f.getDateCreated().getTime() < limite) f.setTrashed(true); }
  } catch (e) { erreurs.push(`Base : ${e.message}`); }

  // 2. Les fichiers déposés (copie au fil de l'eau, reprise au prochain passage si le temps manque).
  try {
    const dossier = sousDossier_(racine, "Fichiers");
    const it = dossier.getFilesByName("index.json");
    const indexFichier = it.hasNext() ? it.next() : null;
    const index = indexFichier ? JSON.parse(indexFichier.getBlob().getDataAsString()) : {};
    const vus = {};
    let page = 0, liste;
    do {
      liste = JSON.parse(appeler_({ partie: "fichiers", debut: page * 500 }).getContentText()).fichiers || [];
      for (const f of liste) {
        const cle = `${f.bucket_id}/${f.name}`;
        vus[cle] = true;
        bilan.fichiers_total++;
        if (index[cle] && index[cle].maj === f.maj) continue;
        if (Date.now() - debut > DUREE_MAX_MS) { bilan.a_reprendre = true; continue; }
        try {
          const nom = cle.replace(/\//g, "__") + ".clnr";
          if (index[cle]) try { DriveApp.getFileById(index[cle].id).setTrashed(true); } catch (e) { /* déjà retiré */ }
          const blob = appeler_({ partie: "fichier", bucket: f.bucket_id, nom: f.name }).getBlob().setName(nom).setContentType("application/octet-stream");
          index[cle] = { id: dossier.createFile(blob).getId(), maj: f.maj };
          bilan.fichiers_copies++;
        } catch (e) { erreurs.push(`Fichier ${cle} : ${e.message}`); }
      }
      page++;
    } while (liste.length === 500);
    // Effacé dans Cleaneroo (compte supprimé, pièce remplacée) : retiré aussi de la copie (corbeille Google, vidée sous 30 jours).
    if (!bilan.a_reprendre) {
      for (const cle of Object.keys(index)) {
        if (vus[cle]) continue;
        try { DriveApp.getFileById(index[cle].id).setTrashed(true); } catch (e) { /* déjà retiré */ }
        delete index[cle];
        bilan.fichiers_retires++;
      }
    }
    const texte = JSON.stringify(index);
    if (indexFichier) indexFichier.setContent(texte); else dossier.createFile("index.json", texte, "application/json");
  } catch (e) { erreurs.push(`Fichiers : ${e.message}`); }

  // Reprise dans 15 minutes si tout n'a pas pu être copié (premier passage surtout).
  if (bilan.a_reprendre) ScriptApp.newTrigger("reprendre").timeBased().after(15 * 60 * 1000).create();
  console.log(JSON.stringify(bilan));
  if (erreurs.length) {
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), "Cleaneroo – sauvegarde Google Drive incomplète",
      `Bilan : ${JSON.stringify(bilan)}\n\nProblèmes :\n- ${erreurs.join("\n- ")}\n\nLe script réessaiera la nuit prochaine.`);
  }
}

function reprendre() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === "reprendre").forEach(t => ScriptApp.deleteTrigger(t));
  sauvegarder();
}
