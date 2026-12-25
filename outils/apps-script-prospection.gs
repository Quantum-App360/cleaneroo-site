/**
 * Cleaneroo — synchronisation du Sheet « Cleaneroo - Prospection Cleaners France 2 » avec l'espace Prospection du back-office.
 * (25/12/2026, Michael : « l'espace prospection avec le dossier Sheet régulièrement mis à jour »)
 *
 * À installer une seule fois, sur ordinateur, dans le Sheet : Extensions > Apps Script, coller ce fichier à la place du contenu,
 * remplacer CLE ci-dessous par la clé donnée par Claude, enregistrer, choisir « installer » puis Exécuter (et accepter les autorisations).
 * Ensuite tout est automatique : toutes les heures, les lignes de l'onglet « Contacts » partent vers Cleaneroo, et la colonne
 * « Cleaneroo » (ajoutée à droite) reçoit l'étape vue par Cleaneroo : Contacté, A répondu, Inscrit, Vérifié, Ne plus contacter.
 * Le script ne modifie aucune autre colonne de l'onglet « Contacts ».
 *
 * Onglets « Conciergeries », « Hôtels et campings » et « Clients pro » (25/12/2026) : créés par le script s'ils n'existent pas,
 * avec leurs colonnes et la liste « Suivi ». Remplir une ligne par contact (au moins le nom et un téléphone ou un e-mail) :
 * le N° se met tout seul, la ligne arrive dans l'espace Prospection dans l'heure, et la colonne « Cleaneroo » se remplit en retour.
 * Uniquement des professionnels (pas de particuliers dans « Clients pro »).
 */
const URL_CLEANEROO = "https://wmxrmnujuqkdgvdtlnai.supabase.co/functions/v1/sync-prospects";
const CLE = "COLLER_LA_CLE_ICI";
const ONGLET = "Contacts";
const PAQUET = 1500;

const SUIVI = { "À contacter": "a_contacter", "Message envoyé": "contacte", "Pas de réponse": "contacte", "À rappeler": "contacte", "Inscrit": "contacte",
  "Intéressé": "repondu", "Hors cible": "refus", "Pas intéressé": "refus", "Ne plus contacter": "stop", "Opposé au démarchage": "stop" };

const ONGLETS_PRO = [
  { nom: "Conciergeries", type: "conciergerie", prefixe: "C-", taille: "Logements gérés" },
  { nom: "Hôtels et campings", type: "hotel", prefixe: "H-", taille: "Chambres ou emplacements" },
  { nom: "Clients pro", type: "client_pro", prefixe: "P-", taille: "Salariés ou sites" }];
const ENTETE_PRO = taille => ["N°", "Nom", "Téléphone", "E-mail", "Ville", "Département", taille, "Suivi", "Date contact", "Contacté par", "Notes", "Cleaneroo"];
const CHOIX_SUIVI = ["À contacter", "Message envoyé", "À rappeler", "Pas de réponse", "Intéressé", "Inscrit", "Pas intéressé", "Ne plus contacter"];

/** Crée un onglet professionnel s'il manque (en-tête, largeurs, liste « Suivi »), et renvoie la feuille. */
function ongletPro(o) {
  const classeur = SpreadsheetApp.getActive();
  let f = classeur.getSheetByName(o.nom);
  if (f) return f;
  f = classeur.insertSheet(o.nom);
  const entete = ENTETE_PRO(o.taille);
  f.getRange(1, 1, 1, entete.length).setValues([entete]).setFontWeight("bold").setBackground("#0B3D47").setFontColor("#FFFFFF");
  f.setFrozenRows(1);
  f.getRange(2, 8, 999, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(CHOIX_SUIVI, true).setAllowInvalid(true).build());
  f.getRange(2, 9, 999, 1).setNumberFormat("dd/mm/yyyy");
  f.setColumnWidth(2, 220); f.setColumnWidth(11, 260);
  return f;
}

/** Lignes d'un onglet professionnel : N° complété si vide ; renvoie les lignes à envoyer et de quoi écrire le retour. */
function lignesPro(o) {
  const f = ongletPro(o), v = f.getDataRange().getValues();
  if (v.length < 2) return { f, lignes: [], refs: [] };
  let max = v.slice(1).reduce((m, l) => Math.max(m, Number(l[0]) || 0), 0);
  const nouveauxN = [], lignes = [], refs = [];
  for (let i = 1; i < v.length; i++) {
    const l = v[i];
    if (!String(l[1] || "").trim()) { refs.push(""); continue; }
    if (!l[0]) { max += 1; l[0] = max; nouveauxN.push([i + 1, max]); }
    const ref = o.prefixe + l[0]; refs.push(ref);
    const tel = telephone(l[2]), date = l[8];
    lignes.push({ ref, type: o.type, nom: String(l[1]), telephone: tel, email: String(l[3] || ""), ville: String(l[4] || ""), departement: String(l[5] || ""),
      taille: String(l[6] || "").replace(/\D/g, ""), statut: SUIVI[String(l[7] || "")] || "a_contacter",
      note: [l[9] ? "Contacté par " + l[9] : "", l[10] ? String(l[10]) : ""].filter(Boolean).join(" · "),
      source: "Sheet, onglet " + o.nom, contacte_le: date instanceof Date ? date.toISOString() : "" });
  }
  nouveauxN.forEach(([ligne, n]) => f.getRange(ligne, 1).setValue(n));
  return { f, lignes, refs };
}

/* ------------------------------------------------------------------ Remplissage automatique des onglets professionnels
 * (25/12/2026, Michael : « remplis le dossier Sheet avec tout ce que tu trouves »). Chaque mois, et à l'installation, le script
 * ajoute les nouveaux établissements des zones de départ (réglées dans l'espace Prospection ; Hautes-Alpes et Var par défaut),
 * à partir de sources publiques officielles :
 *  - Hôtels et campings : liste des hébergements classés d'Atout France (data.gouv.fr) — nom, adresse, site, chambres/emplacements ;
 *  - Conciergeries : annuaire des entreprises de l'État (recherche-entreprises.api.gouv.fr), entreprises actives « conciergerie » ;
 *  - Clients pro : même annuaire, syndics de copropriété actifs (entretien des parties communes).
 * Ces sources ne donnent pas de téléphone : l'équipe le complète (site internet, appel) et la ligne part alors vers Cleaneroo.
 * Jamais de doublon (repère « Réf. » dans les Notes), et aucune ligne existante n'est modifiée. */
const ATOUT_FRANCE_CSV = "https://www.data.gouv.fr/api/1/datasets/r/3ce290bf-07ec-4d63-b12b-d0496193a535";
const ANNUAIRE = "https://recherche-entreprises.api.gouv.fr/search";
const ZONES_PAR_DEFAUT = ["05 Hautes-Alpes", "83 Var"];
const codeDep = z => { const m = String(z || "").match(/^(\d{2,3}|2[AB])/i); return m ? m[1].toUpperCase() : ""; };
const prefixeCP = code => /^2[AB]$/.test(code) ? "20" : code;

function zonesDepart() {
  try { const z = appeler({ action: "reglages" }).zones || []; if (z.length) return z; } catch (e) { console.log("Zones : " + e); }
  return ZONES_PAR_DEFAUT;
}

/** Ajoute des lignes à un onglet professionnel, sans doublon (repère dans les Notes). */
function ajouterLignes(o, nouvelles) {
  const f = ongletPro(o), v = f.getDataRange().getValues();
  const deja = new Set(v.slice(1).map(l => (String(l[10] || "").match(/Réf\. ([^·]+)/) || [])[1]).filter(Boolean).map(x => x.trim()));
  const nomsVilles = new Set(v.slice(1).map(l => (String(l[1]) + "|" + String(l[4])).toLowerCase()));
  let max = v.slice(1).reduce((m, l) => Math.max(m, Number(l[0]) || 0), 0);
  const aEcrire = nouvelles.filter(n => !deja.has(n.ref) && !nomsVilles.has((n.nom + "|" + n.ville).toLowerCase()))
    .map(n => [++max, n.nom, "", "", n.ville, n.departement, n.taille || "", "À contacter", "", "", n.notes + " · Réf. " + n.ref, ""]);
  if (aEcrire.length) f.getRange(f.getLastRow() + 1, 1, aEcrire.length, 12).setValues(aEcrire);
  return aEcrire.length;
}

function remplirHotels(zones) {
  const codes = zones.map(z => ({ zone: z, cp: prefixeCP(codeDep(z)) })).filter(z => z.cp);
  const texte = UrlFetchApp.fetch(ATOUT_FRANCE_CSV, { followRedirects: true }).getContentText("UTF-8");
  const sep = (texte.split("\n")[0].match(/;/g) || []).length > (texte.split("\n")[0].match(/,/g) || []).length ? ";" : ",";
  const lignes = Utilities.parseCsv(texte, sep), e = lignes[0].map(x => String(x).trim().toUpperCase());
  const c = nom => e.findIndex(x => x.startsWith(nom));
  const iNom = c("NOM COMMERCIAL"), iCP = c("CODE POSTAL"), iVille = c("COMMUNE"), iAdr = c("ADRESSE"), iSite = c("SITE INTERNET"), iType = c("TYPOLOGIE"),
    iClas = c("CLASSEMENT"), iCh = c("NOMBRE DE CHAMBRES"), iEmp = c("NOMBRE D'EMPLACEMENTS"), iUn = c("NOMBRE D'UNITES"), iLog = c("NOMBRE DE LOGEMENTS");
  const nombre = x => /^\d+$/.test(String(x || "").trim()) ? String(x).trim() : "";
  const nouvelles = [];
  for (const l of lignes.slice(1)) {
    const cp = String(l[iCP] || "").trim(), z = codes.find(z => cp.startsWith(z.cp));
    if (!z || !String(l[iNom] || "").trim()) continue;
    const type = String(l[iType] || "").trim();
    nouvelles.push({ ref: "AF " + (String(l[iNom]).trim() + " " + cp).toUpperCase(), nom: String(l[iNom]).trim(), ville: String(l[iVille] || "").trim(), departement: z.zone,
      taille: nombre(l[iCh]) || nombre(l[iEmp]) || nombre(l[iUn]) || nombre(l[iLog]),
      notes: [type ? type.charAt(0) + type.slice(1).toLowerCase() : "", l[iClas] && l[iClas] !== "-" ? l[iClas] : "", l[iAdr] ? l[iAdr] + " " + cp : "", l[iSite] && l[iSite] !== "-" ? "Site : " + l[iSite] : "", "Source : Atout France"].filter(Boolean).join(" · ") });
  }
  return ajouterLignes(ONGLETS_PRO[1], nouvelles);
}

function chercherAnnuaire(requete, zones, o) {
  const nouvelles = [];
  for (const z of zones) {
    const code = codeDep(z); if (!code) continue;
    for (let page = 1; page <= 20; page++) {
      const r = UrlFetchApp.fetch(ANNUAIRE + "?q=" + encodeURIComponent(requete) + "&departement=" + code + "&etat_administratif=A&per_page=25&page=" + page, { muteHttpExceptions: true });
      if (r.getResponseCode() !== 200) break;
      const j = JSON.parse(r.getContentText());
      for (const x of j.results || []) {
        const s = x.siege || {};
        if (x.etat_administratif !== "A" || !String(s.code_postal || "").startsWith(prefixeCP(code))) continue;
        nouvelles.push({ ref: "SIRET " + (s.siret || x.siren), nom: x.nom_complet, ville: s.libelle_commune || "", departement: z, taille: "",
          notes: [s.adresse || "", "SIRET " + (s.siret || ""), "Source : annuaire des entreprises"].filter(Boolean).join(" · ") });
      }
      if (page >= (j.total_pages || 1)) break;
      Utilities.sleep(200);
    }
  }
  return ajouterLignes(o, nouvelles);
}

/** Remplit les trois onglets professionnels (à l'installation, puis chaque mois). */
function remplirOnglets() {
  const zones = zonesDepart();
  const h = remplirHotels(zones);
  const c = chercherAnnuaire("conciergerie", zones, ONGLETS_PRO[0]);
  const p = chercherAnnuaire("syndic de copropriete", zones, ONGLETS_PRO[2]);
  console.log("Onglets remplis (" + zones.join(", ") + ") : " + h + " hôtels et campings, " + c + " conciergeries, " + p + " clients pro.");
}

/* ------------------------------------------------------------------ Robot e-mails (25/12/2026)
 * Pour les lignes sans e-mail dont le site internet est connu (Notes « Site : … »), le robot lit la page d'accueil du site et
 * sa page contact, et recopie l'adresse de contact publiée par l'établissement lui-même dans la colonne E-mail. La ligne part
 * alors dans Cleaneroo, qui envoie l'e-mail de présentation tout seul (professionnels uniquement, lien de désinscription).
 * 30 sites par heure au plus ; un site déjà lu est marqué « Site lu » et n'est jamais relu. */
const ROBOT_PAR_HEURE = 30;
const MAUVAIS_MAIL = /(example|exemple|sentry|wixpress|domain\.|votre|your|nom@|email@|@2x|\.(png|jpe?g|gif|webp|svg)$)/i;
function emailsDansPage(html, domaine) {
  const brut = String(html || "").replace(/&#64;|&commat;|\s?\[at\]\s?|\s?\(at\)\s?/gi, "@");
  const vus = (brut.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []).map(e => e.toLowerCase()).filter(e => !MAUVAIS_MAIL.test(e));
  const uniques = [...new Set(vus)];
  const memeDomaine = uniques.filter(e => domaine && e.split("@")[1].endsWith(domaine));
  const rang = e => /^(contact|info|accueil|reception|reservation|booking|hello|bonjour)/.test(e) ? 0 : 1;
  return (memeDomaine.length ? memeDomaine : uniques).sort((a, b) => rang(a) - rang(b))[0] || "";
}
function lireSite(url) {
  try {
    const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, validateHttpsCertificates: false, headers: { "User-Agent": "Mozilla/5.0 (Cleaneroo)" } });
    return r.getResponseCode() < 400 ? r.getContentText().slice(0, 600000) : "";
  } catch (e) { return ""; }
}
function trouverEmail(site) {
  let url = String(site || "").trim();
  if (!url) return "";
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  const domaine = (url.match(/^https?:\/\/(?:www\.)?([^\/?#]+)/i) || [])[1] || "";
  const accueil = lireSite(url);
  let mail = emailsDansPage(accueil, domaine);
  if (mail) return mail;
  const liens = (accueil.match(/href=["']([^"']*(contact|nous-joindre|coordonnees|acces|infos-pratiques)[^"']*)["']/gi) || []).slice(0, 2)
    .map(l => l.replace(/^href=["']|["']$/g, ""))
    .map(l => /^https?:/i.test(l) ? l : url.replace(/\/+$/, "").replace(/^(https?:\/\/[^\/]+).*$/, "$1") + (l.startsWith("/") ? l : "/" + l));
  for (const l of liens.length ? liens : [url.replace(/\/+$/, "") + "/contact"]) {
    mail = emailsDansPage(lireSite(l), domaine);
    if (mail) return mail;
  }
  return "";
}
/** Le robot : cherche l'e-mail public des établissements sur leur propre site (lancé avant chaque synchronisation). */
function robotEmails() {
  let n = 0;
  for (const o of ONGLETS_PRO) {
    const f = ongletPro(o), v = f.getDataRange().getValues();
    for (let i = 1; i < v.length && n < ROBOT_PAR_HEURE; i++) {
      const notes = String(v[i][10] || ""), site = (notes.match(/Site : (\S+)/) || [])[1];
      if (!site || v[i][3] || /Site lu/.test(notes) || /Ne plus contacter|Pas intéressé/.test(String(v[i][7]))) continue;
      n++;
      const mail = trouverEmail(site);
      if (mail) f.getRange(i + 1, 4).setValue(mail);
      f.getRange(i + 1, 11).setValue(notes + (mail ? " · Site lu : e-mail trouvé" : " · Site lu : pas d'e-mail"));
    }
  }
  console.log("Robot e-mails : " + n + " sites lus.");
}

/** À lancer une fois : crée la synchronisation toutes les heures, puis fait un premier envoi. */
function installer() {
  ScriptApp.getProjectTriggers().filter(t => ["synchroniser", "remplirOnglets"].includes(t.getHandlerFunction())).forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("synchroniser").timeBased().everyHours(1).create();
  ScriptApp.newTrigger("remplirOnglets").timeBased().onMonthDay(1).atHour(6).create();
  ONGLETS_PRO.forEach(ongletPro);
  remplirOnglets();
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
  else if (/^(590|596|594|262)/.test(d) && d.length === 12) d = "0" + d.slice(3);  // outre-mer : +590 690…, +262 692…
  return /^0[1-9]\d{8}$/.test(d) ? d : "";
}

function synchroniser() {
  try { robotEmails(); } catch (e) { console.log("Robot e-mails : " + e); }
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
  // Onglets professionnels (conciergeries, hôtels, clients pro).
  const pros = ONGLETS_PRO.map(lignesPro);
  pros.forEach(p => lignes.push(...p.lignes));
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
  pros.forEach(p => { if (p.refs.length) p.f.getRange(2, 12, p.refs.length, 1).setValues(p.refs.map(r => [r ? (etapes[r] || "") : ""])); });
  console.log(lignes.length + " lignes envoyées : " + creees + " ajoutées, " + maj + " mises à jour.");
}
