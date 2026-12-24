// Photo du Cleaner pour la page du proche (« Pour un proche », 24/12/2026) — fonction serveur Supabase « proche-photo ».
// Le proche n'a pas de compte : le stockage privé « documents-cleaneurs » ne lui est pas ouvert. Cette fonction vérifie la
// référence et le jeton de sa page, puis renvoie un lien temporaire (10 minutes) vers la photo d'identité vérifiée du Cleaner,
// seulement une fois la mission confirmée et jusqu'à sa fin. Jamais d'autre pièce ni de coordonnée.
import { createClient } from "jsr:@supabase/supabase-js@2";

const SITES = ["https://cleaneroo.fr", "https://www.cleaneroo.fr", "https://quantum-app360.github.io", "http://localhost:8123", "http://localhost:8770"];
const ACTIFS = ["CONFIRMEE", "EN_ROUTE", "SUR_PLACE", "EN_COURS", "A_VALIDER", "TERMINEE"];

Deno.serve(async (req) => {
  const origine = req.headers.get("origin") ?? "";
  const h = {
    "Access-Control-Allow-Origin": SITES.includes(origine) ? origine : SITES[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
  };
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  const reponse = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: h });
  try {
    const { reference, jeton } = await req.json();
    if (!/^CLN-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(String(reference ?? "")) || !/^[0-9a-f-]{36}$/i.test(String(jeton ?? ""))) return reponse({ photo: null });
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: p } = await admin.from("proches_demande").select("demande_id").eq("reference", reference).eq("jeton", jeton).maybeSingle();
    if (!p) return reponse({ photo: null });
    const { data: d } = await admin.from("demandes").select("cleaneur_id, statut").eq("id", p.demande_id).maybeSingle();
    if (!d?.cleaneur_id || !ACTIFS.includes(d.statut)) return reponse({ photo: null });
    const { data: chemin } = await admin.rpc("photo_cleaneur", { p_cleaneur: d.cleaneur_id });
    if (!chemin) return reponse({ photo: null });
    const { data: lien } = await admin.storage.from("documents-cleaneurs").createSignedUrl(String(chemin), 600);
    return reponse({ photo: lien?.signedUrl ?? null });
  } catch {
    return reponse({ photo: null });
  }
});
