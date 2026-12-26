// Veille réglementaire (26/12/2026, étape 5). Pour chaque règle de veille_regles, l'IA cherche sur le web (sites officiels en priorité)
// la valeur en vigueur aujourd'hui et la compare à celle que Cleaneroo utilise. Résultat enregistré ; si une valeur semble avoir changé,
// e-mail à l'équipe (email_equipe). Rien n'est modifié dans les prix ni dans le code : c'est une alerte, à vérifier par un humain.
// Appels : cron du lundi (en-tête x-cle-veille = config_privee « veille ») ou bouton du back-office (jeton d'un administrateur).
// Secret requis : ANTHROPIC_API_KEY (déjà utilisé par controle-document).
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cle-veille", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const rep = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, "Content-Type": "application/json" } });
const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const SCHEMA = {
  type: "object", additionalProperties: false, required: ["valeur_trouvee", "identique", "date_effet", "source_url", "resume", "certitude"],
  properties: {
    valeur_trouvee: { type: "string", description: "Valeur en vigueur aujourd'hui, telle que la source la donne ; vide si introuvable." },
    identique: { type: "boolean", description: "La valeur en vigueur est-elle la même que celle utilisée par Cleaneroo ?" },
    date_effet: { type: "string", description: "Date d'entrée en vigueur de la valeur trouvée (AAAA-MM-JJ) ; vide si inconnue." },
    source_url: { type: "string", description: "Adresse de la source consultée, de préférence un site officiel (service-public.gouv.fr, legifrance, urssaf, impots.gouv.fr)." },
    resume: { type: "string", description: "Une ou deux phrases en français, simples." },
    certitude: { type: "string", enum: ["haute", "moyenne", "basse"] },
  },
};

async function verifier(regle: Record<string, string>) {
  const client = new Anthropic();
  const params = {
    model: "claude-opus-5-5", max_tokens: 6000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    system: "Tu fais une veille réglementaire française pour une jeune entreprise. Tu cherches sur le web, en priorité sur les sites officiels, la valeur en vigueur aujourd'hui. Tu ne devines jamais : si tu ne trouves pas, valeur_trouvee est vide, identique vaut true et certitude « basse ».",
    tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 4 }],
    output_config: { format: { type: "json_schema", schema: SCHEMA } },
    messages: [{ role: "user", content: `Date du jour : ${new Date().toISOString().slice(0, 10)}.\nSujet : ${regle.sujet}\nValeur utilisée par Cleaneroo : ${regle.valeur}\nSource habituelle : ${regle.source || "aucune"}\nQuelle est la valeur en vigueur aujourd'hui ?` }],
  };
  // deno-lint-ignore no-explicit-any
  const r = await client.beta.messages.create(params as any);
  const blocs = r.content.filter((b) => b.type === "text");
  const texte = blocs.length ? (blocs[blocs.length - 1] as { text: string }).text : "{}";
  return JSON.parse(texte);
}

async function tout(seulement?: string) {
  let q = service.from("veille_regles").select("*").order("ordre");
  if (seulement) q = q.eq("id", seulement);
  const { data: regles } = await q;
  const changes: string[] = [];
  for (const g of regles || []) {
    try {
      const res = await verifier(g);
      const changement = res.identique === false && res.valeur_trouvee && res.certitude !== "basse";
      await service.from("veille_regles").update({ statut: changement ? "changement" : "ok", trouve: res.valeur_trouvee || null, resume: res.resume || null,
        lien: res.source_url || null, verifie_le: new Date().toISOString() }).eq("id", g.id);
      if (changement && g.statut !== "changement") changes.push(`${g.sujet} : ${res.valeur_trouvee} (nous utilisons ${g.valeur})`);
    } catch (_e) {
      await service.from("veille_regles").update({ statut: "erreur", verifie_le: new Date().toISOString() }).eq("id", g.id);
    }
  }
  if (changes.length) await service.rpc("email_equipe", { p_titre: changes.length === 1 ? "Veille : une règle semble avoir changé" : `Veille : ${changes.length} règles semblent avoir changé`,
    p_texte: `${changes.join(" ; ")}. À vérifier sur la source, puis à valider dans le back-office (Secrétariat > Veille) : rien n'a été modifié.` });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const cle = req.headers.get("x-cle-veille");
    let permis = false;
    if (cle) { const { data } = await service.from("config_privee").select("valeur").eq("cle", "veille").maybeSingle(); permis = !!data?.valeur && data.valeur === cle; }
    else {
      const jeton = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      const { data: u } = await service.auth.getUser(jeton);
      if (u?.user) { const { data: moi } = await service.from("profils").select("role").eq("id", u.user.id).maybeSingle(); permis = moi?.role === "admin"; }
    }
    if (!permis) return rep({ erreur: "interdit" }, 403);
    if (!Deno.env.get("ANTHROPIC_API_KEY")) return rep({ erreur: "indisponible" });
    const { id } = await req.json().catch(() => ({}));
    // Travail en arrière-plan : la réponse part tout de suite (le cron n'attend que 20 secondes).
    // deno-lint-ignore no-explicit-any
    const er = (globalThis as any).EdgeRuntime;
    if (er?.waitUntil) er.waitUntil(tout(id)); else await tout(id);
    return rep({ ok: true, lance: true });
  } catch (e) {
    return rep({ erreur: "panne", detail: String(e).slice(0, 200) });
  }
});
