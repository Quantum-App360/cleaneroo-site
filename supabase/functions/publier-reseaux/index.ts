// Publication automatique sur la page Facebook et le compte Instagram de Cleaneroo (26/12/2026). Gratuit : Graph API de Meta.
// Secrets à poser une fois dans Supabase (Edge Functions > Secrets) : META_PAGE_ID, META_PAGE_TOKEN (jeton longue durée de la page),
// META_IG_USER_ID (compte Instagram professionnel relié à la page). Sans eux, rien n'est publié et le back-office l'affiche.
// Appels : la tâche « reseaux-publier » (en-tête x-cle-reseaux = config_privee 'reseaux') ou un administrateur connecté (action « etat »).
import { createClient } from "jsr:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const PAGE = Deno.env.get("META_PAGE_ID") || "", JETON = Deno.env.get("META_PAGE_TOKEN") || "", IG = Deno.env.get("META_IG_USER_ID") || "";
const GRAPH = "https://graph.facebook.com/v21.0";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-cle-reseaux", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reponse = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const connecte = { facebook_page: !!(PAGE && JETON), instagram: !!(IG && JETON) };

async function poster(chemin: string, params: Record<string, string>) {
  const r = await fetch(`${GRAPH}/${chemin}`, { method: "POST", body: new URLSearchParams({ ...params, access_token: JETON }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error?.message || `Meta a répondu ${r.status}`);
  return j;
}
async function publier(p: { plateforme: string; image_url: string; texte: string }) {
  if (p.plateforme === "facebook_page") return (await poster(`${PAGE}/photos`, { url: p.image_url, caption: p.texte })).post_id || "publié";
  const media = await poster(`${IG}/media`, { image_url: p.image_url, caption: p.texte });
  for (let i = 0; i < 5; i++) {   // l'image doit être prête avant la publication
    const etat = await fetch(`${GRAPH}/${media.id}?fields=status_code&access_token=${encodeURIComponent(JETON)}`).then(r => r.json()).catch(() => ({}));
    if (etat.status_code === "FINISHED" || !etat.status_code) break;
    if (etat.status_code === "ERROR") throw new Error("Instagram a refusé l'image");
    await new Promise(r => setTimeout(r, 3000));
  }
  return (await poster(`${IG}/media_publish`, { creation_id: media.id })).id || "publié";
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reponse({ erreur: "methode" }, 405);
  const { data: cle } = await admin.from("config_privee").select("valeur").eq("cle", "reseaux").maybeSingle();
  let autorise = !!cle?.valeur && req.headers.get("x-cle-reseaux") === cle.valeur;
  if (!autorise) {   // administrateur connecté (back-office)
    const jeton = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = jeton ? await admin.auth.getUser(jeton) : { data: null };
    if (u?.user) { const { data: p } = await admin.from("profils").select("role").eq("id", u.user.id).maybeSingle(); autorise = p?.role === "admin"; }
  }
  if (!autorise) return reponse({ erreur: "refuse" }, 403);
  const corps = await req.json().catch(() => ({}));
  if (corps.action === "etat") return reponse({ connecte });
  if (corps.action !== "publier") return reponse({ erreur: "action" }, 400);
  const { data: dus } = await admin.from("reseaux_programmes").select("*").eq("statut", "prevu").lte("prevu_le", new Date().toISOString()).order("prevu_le").limit(4);
  const bilan = [];
  for (const p of dus || []) {
    if (!connecte[p.plateforme as keyof typeof connecte]) { bilan.push({ id: p.id, attente: "non relié" }); continue; }
    try {
      const id = await publier(p);
      await admin.from("reseaux_programmes").update({ statut: "publie", publie_le: new Date().toISOString(), resultat: String(id).slice(0, 500) }).eq("id", p.id);
      bilan.push({ id: p.id, publie: true });
    } catch (e) {
      await admin.from("reseaux_programmes").update({ statut: "erreur", resultat: String((e as Error).message).slice(0, 500) }).eq("id", p.id);
      bilan.push({ id: p.id, erreur: String((e as Error).message) });
    }
  }
  return reponse({ connecte, bilan });
});
