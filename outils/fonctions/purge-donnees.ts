// Effacement automatique des données (23/12/2026) — fonction serveur « purge-donnees », appelée chaque nuit par purge_appeler() (pg_cron).
// Lance purge_donnees() (base : lignes expirées + liste des fichiers à effacer), puis efface ces fichiers par l'API de stockage.
// Durées : voir outils/base-purge-donnees.sql et la politique de confidentialité. Appel protégé par l'en-tête x-cle-alertes.
import { createClient } from "jsr:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  const { data: cle } = await admin.from("config_privee").select("valeur").eq("cle", "alertes").maybeSingle();
  if (!cle?.valeur || req.headers.get("x-cle-alertes") !== cle.valeur) return new Response("refusé", { status: 403 });
  const { data, error } = await admin.rpc("purge_donnees");
  if (error) return new Response(JSON.stringify({ erreur: error.message }), { status: 500, headers: { "Content-Type": "application/json" } });
  const parReservoir: Record<string, string[]> = {};
  for (const f of (data?.fichiers || []) as { b: string; c: string }[]) if (f?.b && f?.c) (parReservoir[f.b] ||= []).push(f.c);
  const effaces: Record<string, number> = {};
  for (const [b, chemins] of Object.entries(parReservoir)) {
    effaces[b] = 0;
    for (let i = 0; i < chemins.length; i += 100) {
      const { data: ok } = await admin.storage.from(b).remove(chemins.slice(i, i + 100));
      effaces[b] += ok?.length || 0;
    }
  }
  return new Response(JSON.stringify({ lignes: data?.lignes, fichiers: effaces }), { headers: { "Content-Type": "application/json" } });
});
