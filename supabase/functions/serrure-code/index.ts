// Codes d'accès temporaires des serrures connectées (Signature îles, 17/12/2026).
// En attente : aucune connexion fabricant n'est encore ouverte (il faut un accord avec chaque fabricant, Nuki ou igloohome).
// La fonction répond « non_configure » tant qu'aucune clé n'est posée : aucun code n'est jamais inventé.
// Règle prévue : un code valable seulement pendant le créneau de la mission, remis uniquement au Cleaner confirmé.
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const pret = !!(Deno.env.get("NUKI_API_TOKEN") || Deno.env.get("IGLOOHOME_API_KEY"));
  return new Response(JSON.stringify({ etat: pret ? "en_preparation" : "non_configure" }), { headers: { ...CORS, "Content-Type": "application/json" } });
});
