// Secrétariat › dépôt par e-mail (27/12/2026, idée 8 de Michael : « applique tout »).
// Une facture transférée à l'adresse de réception Resend arrive ici (webhook « email.received ») : les pièces jointes PDF et images
// sont rangées dans le réservoir privé « pieces-comptables » et ajoutées aux Documents du secrétariat, « à vérifier ».
// La lecture par l'IA se lance à l'ouverture du secrétariat par un administrateur (lire-piece demande un administrateur connecté).
// Sécurité : signature du webhook vérifiée (Svix, secret RESEND_DEPOT_WEBHOOK_SECRET), et seuls les expéditeurs autorisés
// (secretariat_reglages « depot_expediteurs », liste d'adresses) sont acceptés. Rien n'est renvoyé, rien n'est publié.
// Secrets requis (collés par Michael ou Vincent dans Supabase) : RESEND_DEPOT_WEBHOOK_SECRET ; RESEND_API_KEY (déjà présent).
import { createClient } from "npm:@supabase/supabase-js@2";
import { decodeBase64, encodeBase64 } from "jsr:@std/encoding/base64";

const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const rep = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: { "Content-Type": "application/json" } });
const TYPES: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

async function signatureValide(req: Request, corps: string): Promise<boolean> {
  const secret = Deno.env.get("RESEND_DEPOT_WEBHOOK_SECRET");
  const id = req.headers.get("svix-id"), ts = req.headers.get("svix-timestamp"), sig = req.headers.get("svix-signature");
  if (!secret || !id || !ts || !sig) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;   // pas de rejeu d'un vieux message
  const cle = await crypto.subtle.importKey("raw", decodeBase64(secret.replace(/^whsec_/, "")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const attendu = encodeBase64(new Uint8Array(await crypto.subtle.sign("HMAC", cle, new TextEncoder().encode(`${id}.${ts}.${corps}`))));
  return sig.split(" ").some(s => { const v = s.split(",")[1] || ""; if (v.length !== attendu.length) return false; let d = 0; for (let i = 0; i < v.length; i++) d |= v.charCodeAt(i) ^ attendu.charCodeAt(i); return d === 0; });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return rep({ erreur: "methode" }, 405);
  const corps = await req.text();
  if (!(await signatureValide(req, corps))) return rep({ erreur: "signature" }, 401);
  const ev = JSON.parse(corps || "{}");
  if (ev.type !== "email.received") return rep({ ok: true, ignore: ev.type });
  const de = String(ev.data?.from || "").toLowerCase().replace(/^.*</, "").replace(/>.*$/, "").trim();
  const { data: r } = await service.from("secretariat_reglages").select("valeur").eq("cle", "depot_expediteurs").maybeSingle();
  const autorises: string[] = Array.isArray(r?.valeur) ? r!.valeur.map((x: string) => String(x).toLowerCase().trim()) : [];
  if (!autorises.includes(de)) return rep({ ok: true, ignore: "expediteur" });   // 200 : Resend ne réessaie pas
  const cle = Deno.env.get("RESEND_API_KEY");
  if (!cle) return rep({ erreur: "cle" }, 500);
  const liste = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(ev.data.email_id)}/attachments`, { headers: { Authorization: `Bearer ${cle}` } }).then(x => x.json()).catch(() => null);
  const pj = (liste?.data || []).filter((a: { content_type: string; size: number }) => TYPES[a.content_type] && a.size <= 15 * 1024 * 1024).slice(0, 10);
  let n = 0;
  for (const a of pj) {
    const f = await fetch(a.download_url).catch(() => null);
    if (!f?.ok) continue;
    const chemin = `email/${new Date().getFullYear()}/${crypto.randomUUID()}.${TYPES[a.content_type]}`;
    const { error } = await service.storage.from("pieces-comptables").upload(chemin, await f.arrayBuffer(), { contentType: a.content_type });
    if (error) continue;
    await service.from("secretariat_pieces").insert({ chemin, nom_fichier: String(a.filename || "piece").slice(0, 200), note: `Reçu par e-mail de ${de}${ev.data.subject ? ` : ${String(ev.data.subject).slice(0, 120)}` : ""}` });
    n++;
  }
  return rep({ ok: true, ranges: n });
});
