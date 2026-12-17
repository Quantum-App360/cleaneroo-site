// Météo du camping ou de l'hôtel (03/12/2026) : prévision sur 7 jours depuis MET Norway (api.met.no, Locationforecast 2.0),
// données sous licence NLOD 2.0 / CC BY 4.0, gratuites y compris pour un usage commercial, avec citation de la source.
// Conditions respectées : User-Agent identifiant Cleaneroo, coordonnées à 4 décimales au plus (ici 2), réponses gardées 1 h.
import { createClient } from "jsr:@supabase/supabase-js@2";

const ENTETES = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Content-Type": "application/json" };
const repondre = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: ENTETES });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: ENTETES });
  try {
    const { lat, lon } = await req.json();
    const la = Math.round(Number(lat) * 100) / 100, lo = Math.round(Number(lon) * 100) / 100;
    if (!isFinite(la) || !isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) return repondre({ erreur: "position" }, 400);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const cle = `${la},${lo}`;
    const { data: c } = await admin.from("meteo_cache").select("donnees, expire_le").eq("cle", cle).maybeSingle();
    if (c && new Date(c.expire_le) > new Date()) return repondre(c.donnees);
    const r = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${la}&lon=${lo}`,
      { headers: { "User-Agent": "Cleaneroo/1.0 https://cleaneroo.fr contact@cleaneroo.fr", "Accept-Encoding": "gzip" } });
    if (!r.ok) return c ? repondre(c.donnees) : repondre({ erreur: "service" }, 502);
    const j = await r.json();
    // Résumé par jour (heure de Paris) : température min et max, pluie totale, vent maximal, symbole de midi.
    const jours: Record<string, { min: number; max: number; pluie: number; vent: number; symbole: string; midi?: boolean; hum?: number; nh?: number }> = {};
    for (const t of j?.properties?.timeseries || []) {
      const d = new Date(t.time), jour = d.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
      const h = Number(d.toLocaleString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", hour12: false }));
      const det = t.data?.instant?.details || {}, x = jours[jour] ||= { min: 99, max: -99, pluie: 0, vent: 0, symbole: "" };
      if (typeof det.air_temperature === "number") { x.min = Math.min(x.min, det.air_temperature); x.max = Math.max(x.max, det.air_temperature); }
      if (typeof det.relative_humidity === "number") { x.hum = (x.hum || 0) + det.relative_humidity; x.nh = (x.nh || 0) + 1; }
      if (typeof det.wind_speed === "number") x.vent = Math.max(x.vent, Math.round(det.wind_speed * 3.6));
      const p1 = t.data?.next_1_hours?.details?.precipitation_amount, p6 = t.data?.next_6_hours?.details?.precipitation_amount;
      // Pas horaire les premiers jours, puis toutes les 6 h : chaque relevé compte une seule fois.
      if (typeof p1 === "number") x.pluie += p1; else if (typeof p6 === "number") x.pluie += p6;
      const s = t.data?.next_1_hours?.summary?.symbol_code || t.data?.next_6_hours?.summary?.symbol_code || "";
      const midi = h >= 10 && h <= 14;
      if (s && (midi ? !x.midi : !x.symbole)) { x.symbole = s; if (midi) x.midi = true; }
    }
    const donnees = { source: "MET Norway", licence: "CC BY 4.0", jours: Object.entries(jours).slice(0, 8).map(([jour, x]) =>
      ({ jour, min: Math.round(x.min), max: Math.round(x.max), pluie: Math.round(x.pluie * 10) / 10, vent: x.vent, humidite: x.nh ? Math.round((x.hum || 0) / x.nh) : null, symbole: x.symbole.replace(/_(day|night|polartwilight)$/, "") })) };
    const expire = new Date(Math.max(Date.now() + 3600e3, Date.parse(r.headers.get("Expires") || "") || 0)).toISOString();
    await admin.from("meteo_cache").upsert({ cle, donnees, expire_le: expire });
    return repondre(donnees);
  } catch (e) {
    return repondre({ erreur: String(e).slice(0, 200) }, 500);
  }
});
