// Sauvegarde de la base — fonction serveur Supabase « sauvegarde » (23/12/2026).
// L'offre gratuite de Supabase ne fait aucune sauvegarde automatique. Chaque nuit (tâche « sauvegarde-nuit »), cette fonction copie
// toutes les tables publiques (sauf EXCLUES) dans le stockage privé « sauvegardes », un fichier JSON compressé par table, rangés par
// date : sauvegardes/AAAA-MM-JJ/<table>.json.gz, plus un sommaire (nombre de lignes par table). Les sauvegardes de plus de 7 jours
// sont effacées (registre des traitements : « sauvegardes conservées 7 jours »).
// Elle protège contre une suppression par erreur ou une mauvaise modification ; pas contre la perte du projet Supabase lui-même
// (pour cela : offre payante de Supabase, ou copie hors de Supabase).
// Actions (en-tête x-cle-alertes) : sauvegarder ; verifier (relit une sauvegarde et compare les nombres de lignes à la base).
// Copie hors de Supabase (01/01/2027) : action « exporter » (en-tête x-cle-export, clé « export_sauvegarde » de config_privee),
// appelée chaque semaine par le script Google de Cleaneroo qui range les copies dans le Google Drive « Cleaneroo – Sauvegardes ».
//   partie "base"     : toutes les tables + comptes de connexion + plan de la base, compressé puis chiffré (chiffrer.ts) ;
//   partie "fichiers" : liste des fichiers déposés (pièces, photos), page par page (debut) ;
//   partie "fichier"  : un fichier déposé (bucket, nom), chiffré.
// Rien n'est lisible sans la clé privée gardée hors ligne. Chaque export de la base est noté (sauvegardes/export-dernier.json) ;
// la sauvegarde de nuit alerte les administrateurs si aucune copie hors de Supabase n'a été faite depuis 9 jours.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { chiffrer } from "./chiffrer.ts";

const GARDER_JOURS = 7;
/** Jamais copiées : clés privées et sel des statistiques, positions (effacées après 24 h), visites du site (sans valeur pour une reprise). */
const EXCLUES = new Set(["config_privee", "sel_visites", "positions_cleaneur", "visites"]);
const PAGE = 1000;

const URL_BASE = Deno.env.get("SUPABASE_URL")!;
const CLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const enTetes = { apikey: CLE, Authorization: `Bearer ${CLE}` };

/** Tables publiques, d'après la description de l'API (liste toujours à jour, sans code à modifier). */
async function tables(): Promise<string[]> {
  const r = await fetch(`${URL_BASE}/rest/v1/`, { headers: { ...enTetes, Accept: "application/openapi+json" } });
  const j = await r.json();
  return Object.keys(j.definitions || {}).filter(t => !EXCLUES.has(t)).sort();
}

/** Toutes les lignes d'une table, page par page. Les vues sont lues aussi (sans gêne : seules les tables servent à restaurer). */
async function lignes(table: string): Promise<unknown[]> {
  const tout: unknown[] = [];
  for (let debut = 0; ; debut += PAGE) {
    const r = await fetch(`${URL_BASE}/rest/v1/${encodeURIComponent(table)}?select=*`, {
      headers: { ...enTetes, Range: `${debut}-${debut + PAGE - 1}`, "Range-Unit": "items" } });
    if (!r.ok && r.status !== 416) throw new Error(`${table} ${r.status}`);
    const page = r.status === 416 ? [] : await r.json();
    tout.push(...page);
    if (page.length < PAGE) return tout;
  }
}

async function compresser(texte: string) {
  const flux = new Blob([texte]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(flux).arrayBuffer());
}
async function decompresser(octets: Blob) {
  return await new Response(octets.stream().pipeThrough(new DecompressionStream("gzip"))).text();
}
const jour = (d = new Date()) => d.toISOString().slice(0, 10);

function enBase64(o: Uint8Array) {
  let s = "";
  for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode(...o.subarray(i, i + 0x8000));
  return btoa(s);
}
const MAX_FICHIER = 40 * 1024 * 1024; // le script Google lit au plus 50 Mo par appel

// deno-lint-ignore no-explicit-any
async function exporter(admin: any, corps: Record<string, unknown>): Promise<Response> {
  const binaire = (octets: Uint8Array, nom: string) => corps.b64
    ? new Response(enBase64(octets), { headers: { "Content-Type": "text/plain", "x-nom": nom } })
    : new Response(octets, { headers: { "Content-Type": "application/octet-stream", "x-nom": nom } });
  const json = (o: unknown, statut = 200) => new Response(JSON.stringify(o), { status: statut, headers: { "Content-Type": "application/json" } });

  if (corps.partie === "fichiers") {
    const { data, error } = await admin.rpc("sauvegarde_fichiers", { p_debut: Number(corps.debut) || 0, p_limite: 500 });
    if (error) return json({ erreur: error.message }, 500);
    return json({ fichiers: data });
  }
  if (corps.partie === "fichier") {
    const bucket = String(corps.bucket || ""), nom = String(corps.nom || "");
    if (!bucket || !nom || bucket === "sauvegardes") return json({ erreur: "fichier" }, 400);
    const { data, error } = await admin.storage.from(bucket).download(nom);
    if (error || !data) return json({ erreur: "introuvable" }, 404);
    if (data.size > MAX_FICHIER) return json({ erreur: "trop_gros", taille: data.size }, 413);
    return binaire(await chiffrer(new Uint8Array(await data.arrayBuffer())), `${bucket}/${nom}`);
  }
  if (corps.partie !== "base") return json({ erreur: "partie" }, 400);

  const tout: Record<string, unknown[]> = {};
  const echecs: string[] = [];
  for (const t of await tables()) {
    try { tout[t] = await lignes(t); } catch (e) { echecs.push(`${t} (${String((e as Error).message ?? e).slice(0, 80)})`); }
  }
  const { data: comptes, error: e1 } = await admin.rpc("sauvegarde_comptes");
  const { data: structure, error: e2 } = await admin.rpc("sauvegarde_structure");
  if (e1) echecs.push(`comptes (${e1.message})`);
  if (e2) echecs.push(`structure (${e2.message})`);
  const le = new Date().toISOString();
  const archive = await chiffrer(await compresser(JSON.stringify({ le, tables: tout, comptes, structure, echecs })));
  const lignesTotal = Object.values(tout).reduce((n, l) => n + l.length, 0);
  await admin.storage.from("sauvegardes").upload("export-dernier.json",
    JSON.stringify({ le, tables: Object.keys(tout).length, lignes: lignesTotal, comptes: comptes?.users?.length ?? 0, octets: archive.length, echecs }),
    { contentType: "application/json", upsert: true });
  if (echecs.length) {
    try { await admin.rpc("alerter_admins", { p_titre: "Copie hors de Supabase incomplète",
      p_texte: `${echecs.length} partie(s) non copiée(s) : ${echecs.join(", ")}`.slice(0, 600) }); } catch { /* sans gravité */ }
  }
  return binaire(archive, `base-${le.slice(0, 10)}`);
}

Deno.serve(async (req) => {
  const reponse = (o: unknown, statut = 200) => new Response(JSON.stringify(o), { status: statut, headers: { "Content-Type": "application/json" } });
  try {
    const admin = createClient(URL_BASE, CLE);
    const corps = await req.json().catch(() => ({}));
    const { action, date } = corps;
    const depot = admin.storage.from("sauvegardes");
    if (action === "exporter") {
      const { data: ce } = await admin.from("config_privee").select("valeur").eq("cle", "export_sauvegarde").maybeSingle();
      if (!ce?.valeur || req.headers.get("x-cle-export") !== ce.valeur) return reponse({ erreur: "refuse" }, 403);
      return await exporter(admin, corps);
    }
    const { data: cle } = await admin.from("config_privee").select("valeur").eq("cle", "alertes").maybeSingle();
    if (!cle?.valeur || req.headers.get("x-cle-alertes") !== cle.valeur) return reponse({ erreur: "refuse" }, 403);

    if (action === "verifier") {
      const dossier = String(date || jour());
      const { data: f, error } = await depot.download(`${dossier}/sommaire.json`);
      if (error || !f) return reponse({ erreur: "introuvable", dossier }, 404);
      const sommaire = JSON.parse(await f.text());
      const ecarts: Record<string, unknown> = {};
      let relues = 0;
      for (const [t, n] of Object.entries(sommaire.tables as Record<string, number>)) {
        const { data: g } = await depot.download(`${dossier}/${t}.json.gz`);
        const copie = g ? JSON.parse(await decompresser(g)).length : -1;
        relues++;
        if (copie !== n) ecarts[t] = { sommaire: n, fichier: copie };
      }
      return reponse({ dossier, tables: relues, lignes: sommaire.lignes, ecarts });
    }

    if (action !== "sauvegarder") return reponse({ erreur: "action" }, 400);
    const dossier = jour();
    const bilan: Record<string, number> = {};
    const echecs: string[] = [];
    let total = 0;
    for (const t of await tables()) {
      try {
        const l = await lignes(t);
        const { error } = await depot.upload(`${dossier}/${t}.json.gz`, await compresser(JSON.stringify(l)),
          { contentType: "application/gzip", upsert: true });
        if (error) throw error;
        bilan[t] = l.length; total += l.length;
      } catch (e) { echecs.push(`${t} (${String((e as Error).message ?? e).slice(0, 80)})`); }
    }
    await depot.upload(`${dossier}/sommaire.json`, JSON.stringify({ le: new Date().toISOString(), lignes: total, tables: bilan, echecs }),
      { contentType: "application/json", upsert: true });

    // Sauvegardes de plus de GARDER_JOURS jours : effacées (fichiers par fichiers, par l'API du stockage).
    const limite = jour(new Date(Date.now() - GARDER_JOURS * 86400_000));
    const { data: dossiers } = await depot.list("", { limit: 100 });
    let effaces = 0;
    for (const d of dossiers || []) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.name) || d.name >= limite) continue;
      const { data: fichiers } = await depot.list(d.name, { limit: 1000 });
      const chemins = (fichiers || []).map(f => `${d.name}/${f.name}`);
      if (chemins.length) { await depot.remove(chemins); effaces += chemins.length; }
    }
    // Copie hors de Supabase : alerte si la dernière a plus de 9 jours (script Google arrêté, clé changée, etc.).
    try {
      const { data: d } = await depot.download("export-dernier.json");
      const le = d ? Date.parse(JSON.parse(await d.text()).le) : 0;
      if (Date.now() - le > 9 * 86400_000) {
        await admin.rpc("alerter_admins", { p_titre: "Copie hors de Supabase en retard",
          p_texte: le ? `Dernière copie chiffrée vers Google Drive le ${new Date(le).toISOString().slice(0, 10)}. Vérifier le script Google « Cleaneroo – Sauvegardes ».`
            : "Aucune copie chiffrée vers Google Drive n'a encore été faite. Installer le script Google « Cleaneroo – Sauvegardes »." });
      }
    } catch { /* sans gravité */ }
    if (echecs.length) {
      try { await admin.rpc("alerter_admins", { p_titre: "Sauvegarde de la nuit incomplète",
        p_texte: `${echecs.length} table(s) non copiée(s) : ${echecs.join(", ")}`.slice(0, 600) }); } catch { /* sans gravité */ }
    }
    return reponse({ dossier, tables: Object.keys(bilan).length, lignes: total, echecs, effaces });
  } catch (e) {
    return reponse({ erreur: "service", detail: String((e as Error).message ?? e) }, 500);
  }
});
