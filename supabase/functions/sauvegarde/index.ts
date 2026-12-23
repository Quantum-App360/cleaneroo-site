// Sauvegarde de la base — fonction serveur Supabase « sauvegarde » (23/12/2026).
// L'offre gratuite de Supabase ne fait aucune sauvegarde automatique. Chaque nuit (tâche « sauvegarde-nuit »), cette fonction copie
// toutes les tables publiques (sauf EXCLUES) dans le stockage privé « sauvegardes », un fichier JSON compressé par table, rangés par
// date : sauvegardes/AAAA-MM-JJ/<table>.json.gz, plus un sommaire (nombre de lignes par table). Les sauvegardes de plus de 7 jours
// sont effacées (registre des traitements : « sauvegardes conservées 7 jours »).
// Elle protège contre une suppression par erreur ou une mauvaise modification ; pas contre la perte du projet Supabase lui-même
// (pour cela : offre payante de Supabase, ou copie hors de Supabase).
// Actions (en-tête x-cle-alertes) : sauvegarder ; verifier (relit une sauvegarde et compare les nombres de lignes à la base).
import { createClient } from "jsr:@supabase/supabase-js@2";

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

Deno.serve(async (req) => {
  const reponse = (o: unknown, statut = 200) => new Response(JSON.stringify(o), { status: statut, headers: { "Content-Type": "application/json" } });
  try {
    const admin = createClient(URL_BASE, CLE);
    const { data: cle } = await admin.from("config_privee").select("valeur").eq("cle", "alertes").maybeSingle();
    if (!cle?.valeur || req.headers.get("x-cle-alertes") !== cle.valeur) return reponse({ erreur: "refuse" }, 403);
    const { action, date } = await req.json().catch(() => ({}));
    const depot = admin.storage.from("sauvegardes");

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
    if (echecs.length) {
      try { await admin.rpc("alerter_admins", { p_titre: "Sauvegarde de la nuit incomplète",
        p_texte: `${echecs.length} table(s) non copiée(s) : ${echecs.join(", ")}`.slice(0, 600) }); } catch { /* sans gravité */ }
    }
    return reponse({ dossier, tables: Object.keys(bilan).length, lignes: total, echecs, effaces });
  } catch (e) {
    return reponse({ erreur: "service", detail: String((e as Error).message ?? e) }, 500);
  }
});
