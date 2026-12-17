// Suivi des vols des voyageurs (Signature îles, 17/12/2026). Le client enregistre le numéro de vol d'une arrivée ;
// la fonction lit l'heure d'atterrissage prévue ou réelle chez AeroDataBox (via RapidAPI) et la garde dans signature_vols.
// Secret requis : AERODATABOX_KEY (clé RapidAPI). Sans clé : « non_configure », rien n'est inventé.
// Cleaneroo transmet l'information telle que le service la donne, sans garantie : le client reste maître de son créneau.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const rep = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const URL_BASE = Deno.env.get("SUPABASE_URL")!;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const jeton = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const db = createClient(URL_BASE, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: `Bearer ${jeton}` } } });
    const { id } = await req.json();
    const { data: vol } = await db.from("signature_vols").select("id, numero, jour, suivi, maj_le").eq("id", id).maybeSingle();
    if (!vol) return rep({ erreur: "introuvable" }, 404);
    if (vol.suivi && Date.now() - Date.parse(vol.maj_le) < 15 * 60e3) return rep(vol.suivi);
    const cle = Deno.env.get("AERODATABOX_KEY");
    if (!cle) return rep({ etat: "non_configure" });
    const r = await fetch(`https://aerodatabox.p.rapidapi.com/flights/number/${encodeURIComponent(vol.numero)}/${vol.jour}`,
      { headers: { "X-RapidAPI-Key": cle, "X-RapidAPI-Host": "aerodatabox.p.rapidapi.com" } });
    if (r.status === 204 || r.status === 404) return rep({ etat: "inconnu" });
    if (!r.ok) return rep({ etat: "service" });
    const liste = await r.json();
    const v = (Array.isArray(liste) ? liste : [liste])[0] || {};
    const a = v.arrival || {};
    const suivi = { etat: "ok", statut: v.status || "", depart: v.departure?.airport?.iata || v.departure?.airport?.name || "",
      arrivee: a.airport?.iata || a.airport?.name || "", prevue: a.scheduledTime?.utc || null,
      revisee: a.revisedTime?.utc || a.predictedTime?.utc || null, reelle: a.runwayTime?.utc || null, source: "AeroDataBox", le: new Date().toISOString() };
    await db.from("signature_vols").update({ suivi, maj_le: new Date().toISOString() }).eq("id", vol.id);
    return rep(suivi);
  } catch (e) {
    return rep({ erreur: String(e).slice(0, 200) }, 500);
  }
});
