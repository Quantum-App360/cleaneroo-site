// Contrôle automatique d'une pièce du dossier Cleaner par IA (10 décembre 2026, demande de Vincent).
// Appelée juste après le dépôt (par le Cleaner), par la base elle-même à chaque nouvelle pièce (27/12/2026, Vincent : « directement
// à l'ajout du document, sans que nous devions le demander » : outils/base-controle-auto.sql, en-tête x-cle-alertes), ou depuis le
// back-office (« Analyser de nouveau », force: true). Une pièce n'est analysée qu'une fois, même si plusieurs appels arrivent ensemble.
// L'IA lit la pièce et donne un AVIS (conforme / à vérifier / non conforme) avec ses raisons. La décision « Conforme » ou
// « À refaire » reste celle de l'administrateur : cette fonction ne change jamais le statut de la pièce.
// Résultat enregistré dans documents_cleaneur (ia_avis, ia_resultat, ia_le) : outils/base-documents-ia.sql.
// Secret requis : ANTHROPIC_API_KEY (déjà utilisé par controle-ia). Sans clé : ia_avis « erreur ».
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding/base64";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const rep = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, "Content-Type": "application/json" } });
const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

/** Ce que doit être chaque pièce, et ce qu'il faut y contrôler. Âge maximal en jours, compté depuis la date du document. */
const PIECES: Record<string, { attendu: string; controle: string; ageMax?: number }> = {
  identite: { attendu: "pièce d'identité : carte nationale d'identité (recto et verso), passeport (page d'identité) ou titre de séjour qui autorise à travailler",
    controle: "nom et prénom, date de fin de validité. Une carte d'identité française d'un majeur délivrée entre 2004 et 2013 reste valable 5 ans après la date imprimée. Une carte ne montrant qu'une face est incomplète." },
  photo_identite: { attendu: "photo du visage de la personne, prise de face (portrait type photo d'identité)",
    controle: "un seul visage, de face, net, sans lunettes de soleil, casquette ni masque, fond neutre. Ce n'est PAS un document papier." },
  siret: { attendu: "justificatif SIRET : extrait Kbis, extrait d'immatriculation au RNE, ou avis de situation au répertoire SIRENE (INSEE)",
    controle: "SIRET ou SIREN (les 9 premiers chiffres du SIRET), nom ou dénomination, date d'édition. Une attestation URSSAF, un relevé ou une facture ne sont PAS un justificatif SIRET.", ageMax: 92 },
  urssaf: { attendu: "attestation de vigilance URSSAF (ou attestation de vigilance micro-entrepreneur)",
    controle: "SIREN, nom, date d'édition, code de sécurité de 15 caractères. Un Kbis ou un avis de situation INSEE n'est PAS une attestation de vigilance.", ageMax: 183 },
  rc_pro: { attendu: "attestation d'assurance responsabilité civile professionnelle",
    controle: "nom de l'assuré, assureur, numéro de contrat, période de validité, activités couvertes (ménage, nettoyage…)." },
  certibiocide: { attendu: "certificat individuel Certibiocide (« nuisibles » pour la dératisation et la désinsectisation)",
    controle: "nom, type de certificat, date de fin de validité." },
  sap: { attendu: "récépissé de déclaration « services à la personne » (SAP)", controle: "numéro de déclaration SAP, nom ou dénomination, SIREN, date." },
};

/** Outre-mer (26/12/2026, Vincent) : organisme qui recouvre les cotisations sociales, par code postal.
 * COPIE de REGLES.OUTRE_MER (assets/js/regles.js, champ caisse) : à changer aux deux endroits. Saint-Barth et Saint-Martin avant la Guadeloupe. */
const CAISSES: [string, string][] = [["97133", "Caisse de prévoyance sociale de Saint-Barthélemy (CPS)"], ["97150", "CGSS de Guadeloupe et de Saint-Martin"],
  ["971", "CGSS de Guadeloupe"], ["972", "CGSS de Martinique"], ["973", "CGSS de Guyane"], ["974", "CGSS de La Réunion"], ["976", "Caisse de sécurité sociale de Mayotte (CSSM)"]];
const caisseDuCodePostal = (cp: string) => { const c = String(cp || "").replace(/\s/g, ""); return /^\d{5}$/.test(c) ? (CAISSES.find(([k]) => k.length === 5 && c === k) || CAISSES.find(([k]) => k.length === 3 && c.startsWith(k)))?.[1] || "" : ""; };
/** Pièce « vigilance » d'un Cleaner d'outre-mer : attestation de la caisse du territoire, jamais refusée parce qu'elle n'est pas de l'URSSAF. */
const pieceRegularite = (caisse: string) => ({ attendu: `attestation de régularité sociale (preuve d'être à jour de ses cotisations sociales) délivrée par l'organisme qui recouvre les cotisations dans le territoire du Cleaner : ${caisse}. Une attestation de vigilance URSSAF est aussi acceptée.`,
  controle: `SIREN, nom, date d'édition. L'attestation peut venir de ${caisse} (CGSS, CPS ou CSSM selon le territoire) : ne la refuse JAMAIS parce qu'elle n'est pas de l'URSSAF ou qu'elle n'a pas de code de sécurité URSSAF. Un Kbis ou un avis de situation INSEE n'est PAS une attestation de régularité sociale.`, ageMax: 183 });

const TYPES = ["carte_identite", "passeport", "titre_sejour", "photo_visage", "kbis_ou_rne", "avis_situation_insee", "attestation_vigilance_urssaf", "attestation_regularite_sociale",
  "attestation_rc_pro", "certibiocide", "recepisse_sap", "autre", "illisible"];
const OUI_NON = ["oui", "non", "incertain", "sans_objet"];
const SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["type_reconnu", "bon_type", "lisible", "complet", "nom_lu", "nom_correspond", "siret_lu", "siret_correspond", "date_document",
    "date_fin_validite", "signes_falsification", "avis", "points", "motif_fr", "motif_en", "motif_it", "motif_es", "resume"],
  properties: {
    type_reconnu: { type: "string", enum: TYPES },
    bon_type: { type: "boolean", description: "La pièce est-elle bien du type attendu ?" },
    lisible: { type: "boolean" },
    complet: { type: "boolean", description: "Toutes les faces ou pages utiles sont présentes et non coupées." },
    nom_lu: { type: "string", description: "Nom de la personne ou de l'entreprise lu sur la pièce, tel quel ; vide si absent." },
    nom_correspond: { type: "string", enum: OUI_NON, description: "Le nom lu correspond-il au titulaire du compte (personne ou entreprise) ?" },
    siret_lu: { type: "string", description: "SIRET (14 chiffres) ou SIREN (9 chiffres) lu, chiffres seulement ; vide si absent." },
    siret_correspond: { type: "string", enum: OUI_NON, description: "Le SIRET/SIREN lu correspond-il au SIRET du compte (au moins les 9 premiers chiffres) ?" },
    date_document: { type: "string", description: "Date d'édition ou de délivrance, au format AAAA-MM-JJ ; vide si absente." },
    date_fin_validite: { type: "string", description: "Date de fin de validité au format AAAA-MM-JJ ; vide si absente." },
    signes_falsification: { type: "boolean", description: "Indices visibles de retouche ou de montage." },
    avis: { type: "string", enum: ["conforme", "a_verifier", "non_conforme"] },
    points: { type: "array", items: { type: "object", additionalProperties: false, required: ["statut", "texte"],
      properties: { statut: { type: "string", enum: ["ok", "attention", "probleme"] }, texte: { type: "string", description: "Constat court, en français." } } } },
    motif_fr: { type: "string", description: "Si la pièce n'est pas conforme : message court, poli et concret au Cleaner pour qu'il dépose la bonne pièce. Vide sinon." },
    motif_en: { type: "string" }, motif_it: { type: "string" }, motif_es: { type: "string" },
    resume: { type: "string", description: "Une phrase pour l'administrateur, en français." },
  },
};

const SYSTEME = `Tu contrôles les pièces justificatives des Cleaners (indépendants qui font des ménages) inscrits sur Cleaneroo.
On te donne la pièce attendue, ce qu'il faut y contrôler, et les informations du compte. Lis la pièce et rends ton avis.
- « conforme » : c'est bien la pièce attendue, lisible, complète, au nom du titulaire du compte, en cours de validité, sans indice de falsification.
- « non_conforme » : mauvaise pièce (par exemple une attestation URSSAF déposée à la place d'un Kbis), illisible, incomplète, à un autre nom ou SIRET, expirée ou trop ancienne.
- « a_verifier » : tu ne peux pas trancher (qualité moyenne, nom proche mais différent, date absente, doute).
Ne devine pas : ce que tu ne lis pas est « incertain » ou vide. Les dates sont jugées par rapport à la date du jour donnée.
Rédige motif_fr, motif_en, motif_it et motif_es pour le Cleaner (vouvoiement, sans jargon), seulement si l'avis n'est pas « conforme ».`;

const jours = (a: string, b: Date) => Math.floor((b.getTime() - new Date(a).getTime()) / 86400000);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  let id = "";
  const enregistrer = (avis: string, resultat: unknown) =>
    service.from("documents_cleaneur").update({ ia_avis: avis, ia_resultat: resultat, ia_le: new Date().toISOString() }).eq("id", id);
  try {
    const corps = await req.json();
    id = corps.id;
    // Appel de la base (nouvelle pièce ou rattrapage) : clé privée des tâches automatiques, comme les autres fonctions.
    const cleServeur = req.headers.get("x-cle-alertes");
    let estAdmin = false;
    if (cleServeur) {
      const { data: cle } = await service.from("config_privee").select("valeur").eq("cle", "alertes").maybeSingle();
      if (!cle?.valeur || cleServeur !== cle.valeur) { id = ""; return rep({ erreur: "refuse" }, 403); }
    }
    const { data: doc } = await service.from("documents_cleaneur").select("*").eq("id", id).maybeSingle();
    if (!doc) { id = ""; return rep({ erreur: "introuvable" }, 404); }
    if (!cleServeur) {
      const jeton = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const { data: u } = await service.auth.getUser(jeton);
      if (!u?.user) { id = ""; return rep({ erreur: "connexion" }, 401); }
      const { data: moi } = await service.from("profils").select("role").eq("id", u.user.id).maybeSingle();
      estAdmin = moi?.role === "admin";
      if (doc.cleaneur_id !== u.user.id && !estAdmin) { id = ""; return rep({ erreur: "interdit" }, 403); }
    }
    let piece = PIECES[doc.type];
    if (!piece) { id = ""; return rep({ avis: null, raison: "type" }); }
    // Une seule analyse à la fois (27/12/2026) : la pièce est « réservée » (ia_le posé, avis vide) pendant 5 minutes.
    // Seul un administrateur peut relancer une pièce déjà analysée (« Analyser de nouveau »).
    const force = corps.force === true && (estAdmin || !!cleServeur);
    if (!force) {
      if (doc.ia_avis) { id = ""; return rep({ avis: doc.ia_avis, resultat: doc.ia_resultat, deja: true }); }
      const limite = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      const { data: pris } = await service.from("documents_cleaneur").update({ ia_le: new Date().toISOString() })
        .eq("id", id).is("ia_avis", null).or(`ia_le.is.null,ia_le.lt.${limite}`).select("id");
      if (!pris?.length) { id = ""; return rep({ avis: null, en_cours: true }); }
    }
    if (!Deno.env.get("ANTHROPIC_API_KEY")) { await enregistrer("erreur", { raison: "indisponible" }); return rep({ avis: "erreur", raison: "indisponible" }); }

    const { data: p } = await service.from("profils").select("*").eq("id", doc.cleaneur_id).maybeSingle();
    const caisse = doc.type === "urssaf" ? caisseDuCodePostal(p?.code_postal || "") : "";
    if (caisse) piece = pieceRegularite(caisse);   // Cleaner d'outre-mer : caisse du territoire (26/12/2026)
    const { data: fichier, error } = await service.storage.from("documents-cleaneurs").download(doc.chemin);
    if (error || !fichier) { await enregistrer("erreur", { raison: "fichier" }); return rep({ avis: "erreur", raison: "fichier" }); }
    const data = encodeBase64(new Uint8Array(await fichier.arrayBuffer()));
    const pdf = /\.pdf$/i.test(doc.chemin) || fichier.type === "application/pdf";
    const bloc = pdf
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
      : { type: "image", source: { type: "base64", media_type: ["image/png", "image/webp"].includes(fichier.type) ? fichier.type : "image/jpeg", data } };
    const aujourdhui = new Date();
    const compte = [`Titulaire du compte : ${[p?.prenom, p?.nom].filter(Boolean).join(" ") || "non renseigné"}`,
      `Entreprise : ${p?.raison_sociale || "non renseignée"}`, `SIRET du compte : ${p?.siret || "non renseigné"}`,
      `Date du jour : ${aujourdhui.toISOString().slice(0, 10)}`].join("\n");
    const contenu = [{ type: "text", text: `Pièce attendue : ${piece.attendu}\nÀ contrôler : ${piece.controle}${piece.ageMax ? `\nÂge maximal accepté : ${piece.ageMax} jours depuis la date d'édition.` : ""}\n\n${compte}\n\nPièce déposée :` }, bloc];

    const client = new Anthropic();
    const params = {
      model: "claude-opus-5-5", max_tokens: 8000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      system: SYSTEME, output_config: { format: { type: "json_schema", schema: SCHEMA } }, messages: [{ role: "user", content: contenu }],
    };
    // deno-lint-ignore no-explicit-any
    const r = await client.beta.messages.create(params as any);
    if (r.stop_reason === "refusal" || r.stop_reason === "max_tokens") { await enregistrer("erreur", { raison: r.stop_reason }); return rep({ avis: "erreur", raison: r.stop_reason }); }
    const texte = r.content.find((b) => b.type === "text");
    const res = JSON.parse(texte && texte.type === "text" ? texte.text : "{}");

    // Règles fermes, refaites ici : l'avis « conforme » de l'IA ne passe que si tout est vérifié.
    const bloquant: string[] = [];
    if (!res.bon_type) bloquant.push("Ce n'est pas la pièce attendue.");
    if (!res.lisible || !res.complet) bloquant.push("Pièce illisible ou incomplète.");
    if (res.nom_correspond === "non") bloquant.push("Nom différent de celui du compte.");
    if (res.siret_correspond === "non") bloquant.push("SIRET différent de celui du compte.");
    if (res.date_fin_validite && /^\d{4}-\d{2}-\d{2}$/.test(res.date_fin_validite) && jours(res.date_fin_validite, aujourdhui) > 0 && doc.type !== "identite") bloquant.push("Pièce expirée.");
    if (piece.ageMax && /^\d{4}-\d{2}-\d{2}$/.test(res.date_document || "") && jours(res.date_document, aujourdhui) > piece.ageMax) bloquant.push(`Pièce de plus de ${piece.ageMax} jours.`);
    let avis = res.avis;
    if (bloquant.length) avis = "non_conforme";
    else if (avis === "conforme" && (res.signes_falsification || [res.nom_correspond, res.siret_correspond].includes("incertain")
      || (piece.ageMax && !res.date_document))) avis = "a_verifier";
    const resultat = { ...res, avis, bloquant, modele: r.model, le: aujourdhui.toISOString() };
    await enregistrer(avis, resultat);
    return rep({ avis, resultat });
  } catch (e) {
    if (id) await enregistrer("erreur", { raison: "panne" });
    return rep({ avis: "erreur", raison: "panne", detail: String(e).slice(0, 200) }, 200);
  }
});
