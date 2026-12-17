// Traduction automatique de la messagerie (Signature îles, 17/12/2026). Réservée aux comptes qui voient l'espace Signature.
// Chaque texte est traduit une seule fois par langue (table traductions_cache). Secret requis : ANTHROPIC_API_KEY.
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const rep = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const URL_BASE = Deno.env.get("SUPABASE_URL")!;
const service = createClient(URL_BASE, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const NOMS: Record<string, string> = { fr: "French", en: "English", it: "Italian", es: "Spanish" };
const empreinte = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))).map(b => b.toString(16).padStart(2, "0")).join("");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const jeton = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const utilisateur = createClient(URL_BASE, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: `Bearer ${jeton}` } } });
    const { data: visible } = await utilisateur.rpc("signature_visible");
    if (!visible) return rep({ erreur: "interdit" }, 403);
    const { textes, langue } = await req.json();
    if (!NOMS[langue] || !Array.isArray(textes) || textes.length > 20) return rep({ erreur: "demande" }, 400);
    const liste = textes.map((t: unknown) => String(t || "").slice(0, 1000));
    const cles = await Promise.all(liste.map((t: string) => empreinte(langue + "|" + t)));
    const { data: connus } = await service.from("traductions_cache").select("cle, texte").in("cle", cles);
    const resultat: (string | null)[] = cles.map(c => connus?.find(x => x.cle === c)?.texte ?? null);
    const manquants = liste.map((t: string, i: number) => resultat[i] === null && t.trim() ? i : -1).filter((i: number) => i >= 0);
    if (manquants.length) {
      const cle = Deno.env.get("ANTHROPIC_API_KEY");
      if (!cle) return rep({ traductions: resultat, etat: "non_configure" });
      const client = new Anthropic({ apiKey: cle });
      const r = await client.messages.create({
        model: "claude-haiku-5-5", max_tokens: 2000,
        system: `You translate chat messages between a cleaning professional and a client. Translate each message into ${NOMS[langue]}. Keep the tone, names, numbers and times. If a message is already in ${NOMS[langue]}, return it unchanged. Answer only with a JSON array of strings, same order and length as the input.`,
        messages: [{ role: "user", content: JSON.stringify(manquants.map((i: number) => liste[i])) }],
      });
      const brut = r.content.map((b: any) => b.type === "text" ? b.text : "").join("").trim().replace(/^```(json)?|```$/g, "");
      const sortie = JSON.parse(brut);
      if (!Array.isArray(sortie) || sortie.length !== manquants.length) return rep({ traductions: resultat, etat: "erreur" });
      const lignes = manquants.map((i: number, k: number) => ({ cle: cles[i], texte: String(sortie[k]).slice(0, 2000) }));
      lignes.forEach((l: { texte: string }, k: number) => { resultat[manquants[k]] = l.texte; });
      await service.from("traductions_cache").upsert(lignes);
    }
    return rep({ traductions: resultat, etat: "ok" });
  } catch (e) {
    return rep({ erreur: String(e).slice(0, 200) }, 500);
  }
});
