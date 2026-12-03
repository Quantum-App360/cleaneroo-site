// Hôtels et campings (3 décembre 2026) : deux aides de l'IA pour les Cleaners d'un établissement.
//  • action « signalement » : le Cleaner dicte un problème dans sa langue ; l'IA le traduit en français pour la réception,
//    le classe (plomberie, électricité…) et dit s'il est urgent. Le signalement est enregistré dans signalements_unite.
//  • action « edl » (03/12/2026) : photos de l'état des lieux de sortie comparées avec celles de l'entrée ; l'IA liste ce qui a changé
//    (casse, tache, objet manquant), en 4 langues. Résultat dans etats_des_lieux.ia_comparaison. L'IA ne fixe jamais de montant.
//  • action « controle » : photo du logement après le ménage ; l'IA vérifie lit fait, sanitaires, sols, serviettes, coussins.
//    Résultat dans unites_jour (ia_statut ok / ecart / erreur, ia_resume en 4 langues).
// L'IA ne calcule jamais de prix. Accès réservé au Cleaner qui a une mission du jour chez l'établissement (ou à l'établissement lui-même).
// Secret requis : ANTHROPIC_API_KEY (déjà utilisé par controle-ia). Sans clé : le signalement est gardé sans traduction.
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding/base64";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const rep = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, "Content-Type": "application/json" } });
const URL_BASE = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const service = createClient(URL_BASE, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CATEGORIES = ["plomberie", "electricite", "climatisation", "casse", "nuisibles", "linge", "autre"];

const SCHEMA_SIGNALEMENT = {
  type: "object", additionalProperties: false, required: ["texte_fr", "categorie", "urgent"],
  properties: {
    texte_fr: { type: "string", description: "Le problème reformulé en une phrase courte et claire, en français, pour la réception." },
    categorie: { type: "string", enum: CATEGORIES },
    urgent: { type: "boolean", description: "true seulement si le logement ne peut pas être loué en l'état ou s'il y a un danger (fuite importante, panne d'électricité, vitre brisée…)." },
  },
};
const SCHEMA_CONTROLE = {
  type: "object", additionalProperties: false, required: ["exploitable", "verdict", "points", "resume_fr", "resume_en", "resume_it", "resume_es"],
  properties: {
    exploitable: { type: "boolean" },
    verdict: { type: "string", enum: ["ok", "ecart"] },
    points: { type: "array", items: { type: "object", additionalProperties: false, required: ["element", "etat"],
      properties: { element: { type: "string", description: "Élément vérifié, en français (lit, salle de bain, sols, serviettes, coussins…)." }, etat: { type: "string", enum: ["ok", "ecart"] } } } },
    resume_fr: { type: "string" }, resume_en: { type: "string" }, resume_it: { type: "string" }, resume_es: { type: "string" },
  },
};

const liste = { type: "array", items: { type: "string" } };
const SCHEMA_EDL = {
  type: "object", additionalProperties: false,
  required: ["verdict", "differences_fr", "differences_en", "differences_it", "differences_es", "resume_fr", "resume_en", "resume_it", "resume_es"],
  properties: {
    verdict: { type: "string", enum: ["ok", "ecart"] },
    differences_fr: liste, differences_en: liste, differences_it: liste, differences_es: liste,
    resume_fr: { type: "string" }, resume_en: { type: "string" }, resume_it: { type: "string" }, resume_es: { type: "string" },
  },
};
async function photosDe(chemins: string[] | null, prefixe: string) {
  const out: unknown[] = [];
  for (const c of (chemins || []).filter((x) => x.startsWith(prefixe)).slice(0, 3)) {
    const { data: f } = await service.storage.from("photos-unites").download(c);
    if (!f) continue;
    const type = ["image/jpeg", "image/png", "image/webp"].includes(f.type) ? f.type : "image/jpeg";
    out.push({ type: "image", source: { type: "base64", media_type: type, data: encodeBase64(new Uint8Array(await f.arrayBuffer())) } });
  }
  return out;
}

async function appelIA(system: string, contenu: unknown[], schema: unknown) {
  const client = new Anthropic();
  const params = { model: "claude-opus-5-5", max_tokens: 4000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", system,
    output_config: { format: { type: "json_schema", schema } }, messages: [{ role: "user", content: contenu }] };
  // deno-lint-ignore no-explicit-any
  const r = await client.beta.messages.create(params as any);
  if (r.stop_reason === "refusal" || r.stop_reason === "max_tokens") return null;
  const t = r.content.find((b) => b.type === "text");
  return JSON.parse(t && t.type === "text" ? t.text : "{}");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const corps = await req.json();
    const jeton = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await service.auth.getUser(jeton);
    if (!u?.user) return rep({ erreur: "connexion" }, 401);
    // Les droits sont vérifiés avec le jeton de l'utilisateur (mêmes règles que la base).
    const moi = createClient(URL_BASE, ANON, { global: { headers: { Authorization: `Bearer ${jeton}` } }, auth: { persistSession: false } });
    const { data: unite } = await moi.from("unites").select("id, client_id, code, nature").eq("id", corps.unite).maybeSingle();
    if (!unite) return rep({ erreur: "introuvable" }, 404);

    if (corps.action === "signalement") {
      const texte = String(corps.texte || "").trim().slice(0, 1000);
      const langue = ["fr", "en", "it", "es"].includes(corps.langue) ? corps.langue : "fr";
      if (texte.length < 2) return rep({ erreur: "texte" }, 400);
      let res: { texte_fr?: string; categorie?: string; urgent?: boolean } | null = null;
      try {
        res = await appelIA(`Tu aides la réception d'un hôtel ou d'un camping. Un Cleaner signale un problème dans le logement ${unite.code}, dans sa langue.
Traduis-le en une phrase française courte et polie, classe-le et dis s'il est urgent. N'invente rien : reste fidèle à ce qui est dit.`, [{ type: "text", text: texte }], SCHEMA_SIGNALEMENT);
      } catch { res = null; }
      const ligne = { client_id: unite.client_id, unite_id: unite.id, auteur_id: u.user.id, texte_original: texte, langue,
        texte_fr: res?.texte_fr || (langue === "fr" ? texte : null), categorie: CATEGORIES.includes(res?.categorie || "") ? res!.categorie : "autre", urgent: !!res?.urgent };
      const { data, error } = await moi.from("signalements_unite").insert(ligne).select("id, texte_fr, categorie, urgent").single();
      if (error) return rep({ erreur: "interdit" }, 403);
      return rep({ statut: "ok", ...data });
    }

    if (corps.action === "edl") {
      const { data: sortie } = await service.from("etats_des_lieux").select("*").eq("id", String(corps.edl || "")).maybeSingle();
      if (!sortie || sortie.unite_id !== unite.id || sortie.moment !== "sortie") return rep({ erreur: "introuvable" }, 404);
      const { data: entree } = await service.from("etats_des_lieux").select("*").eq("unite_id", unite.id).eq("moment", "entree")
        .lt("cree_le", sortie.cree_le).not("photos", "is", null).order("cree_le", { ascending: false }).limit(1).maybeSingle();
      const prefixe = `${unite.client_id}/${unite.id}/`;
      const avant = await photosDe(entree?.photos, prefixe), apres = await photosDe(sortie.photos, prefixe);
      if (!avant.length || !apres.length) return rep({ statut: "sans_entree" });
      let res = null;
      try {
        res = await appelIA(`Tu aides l'accueil d'un camping ou d'un hôtel à faire l'état des lieux du logement ${unite.code}.
Les premières photos ont été prises à l'arrivée du client, les suivantes à son départ. Compare-les et liste seulement ce qui a changé et se voit clairement :
casse, tache, trou, objet ou meuble manquant ou déplacé hors du logement, saleté importante. Ne compte pas le lit défait, la vaisselle sale, les ordures, l'angle ou la lumière différents.
Si rien de net n'a changé : verdict « ok » et listes vides. Ne donne jamais de montant ni de retenue sur la caution : la décision revient à l'accueil.
Phrases courtes et neutres, en français, anglais, italien et espagnol.`,
          [{ type: "text", text: "Photos à l'arrivée :" }, ...avant, { type: "text", text: "Photos au départ :" }, ...apres], SCHEMA_EDL);
      } catch { res = null; }
      if (!res) return rep({ statut: "erreur" });
      await service.from("etats_des_lieux").update({ ia_comparaison: res }).eq("id", sortie.id);
      return rep({ statut: res.verdict, resultat: res });
    }

    if (corps.action === "controle") {
      const chemin = String(corps.chemin || "");
      if (!chemin.startsWith(`${unite.client_id}/${unite.id}/`)) return rep({ erreur: "chemin" }, 400);
      const { data: f, error } = await moi.storage.from("photos-unites").download(chemin);
      if (error || !f) return rep({ erreur: "photo" }, 404);
      const type = ["image/jpeg", "image/png", "image/webp"].includes(f.type) ? f.type : "image/jpeg";
      const photo = { type: "image", source: { type: "base64", media_type: type, data: encodeBase64(new Uint8Array(await f.arrayBuffer())) } };
      let res = null;
      try {
        res = await appelIA(`Tu contrôles la qualité d'un ménage dans un ${unite.nature === "chambre" || unite.nature === "suite" ? "hôtel" : "camping"} pour Cleaneroo.
On te donne la photo du logement ${unite.code} après le ménage. Vérifie ce que la photo permet de voir : lit fait et draps tendus, sanitaires propres, sols, serviettes en place, coussins et objets rangés.
Sois juste : ne signale ni l'usure, ni ce qui ne se voit pas. verdict « ok » seulement sans écart visible. Photo floue ou inutilisable : exploitable false, verdict « ecart ».
Résumé court, poli, adressé au Cleaner, en français, anglais, italien et espagnol.`, [photo], SCHEMA_CONTROLE);
      } catch { res = null; }
      const statut = !res ? "erreur" : (res.exploitable && res.verdict === "ok" ? "ok" : "ecart");
      await service.from("unites_jour").update({ ia_statut: statut, ia_resume: res, photo_url: chemin, maj_le: new Date().toISOString() })
        .eq("unite_id", unite.id).eq("jour", new Date().toISOString().slice(0, 10));
      return rep({ statut, resultat: res });
    }
    return rep({ erreur: "action" }, 400);
  } catch {
    return rep({ erreur: "serveur" }, 500);
  }
});
