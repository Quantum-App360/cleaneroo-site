// Synchronisation du Google Sheet de prospection (25/12/2026, Michael : « l'espace prospection avec le dossier Sheet régulièrement
// mis à jour »). Le script Apps Script du Sheet appelle cette fonction toutes les heures, par paquets de lignes.
// En-tête x-cle-prospection = clé privée « prospection » (config_privee). Actions :
//   POST { action: "lignes", lignes: [...] } → synchroniser_prospects (création ou mise à jour, sans jamais faire reculer un statut)
//   POST { action: "etapes" }                → étapes vues par Cleaneroo (Inscrit, Vérifié…) pour la colonne « Cleaneroo » du Sheet
import { createClient } from "jsr:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const reponse = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });

Deno.serve(async req => {
  if (req.method !== "POST") return reponse({ erreur: "methode" }, 405);
  const { data: cle } = await admin.from("config_privee").select("valeur").eq("cle", "prospection").maybeSingle();
  if (!cle?.valeur || req.headers.get("x-cle-prospection") !== cle.valeur) return reponse({ erreur: "refuse" }, 403);
  let corps: { action?: string; lignes?: unknown[] };
  try { corps = await req.json(); } catch { return reponse({ erreur: "json" }, 400); }
  if (corps.action === "etapes") {
    const { data, error } = await admin.rpc("etapes_prospects_sheet");
    return error ? reponse({ erreur: error.message }, 500) : reponse({ etapes: data || {} });
  }
  if (corps.action === "lignes") {
    const lignes = Array.isArray(corps.lignes) ? corps.lignes.slice(0, 2000) : [];
    const { data, error } = await admin.rpc("synchroniser_prospects", { p_lignes: lignes });
    return error ? reponse({ erreur: error.message }, 500) : reponse(data);
  }
  return reponse({ erreur: "action" }, 400);
});
