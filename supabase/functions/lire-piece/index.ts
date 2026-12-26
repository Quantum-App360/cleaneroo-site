// Secrétariat (26/12/2026) : lecture d'une pièce comptable par l'IA (facture de fournisseur, reçu, courrier…).
// Appelée depuis le back-office juste après le dépôt. L'IA lit le type, le fournisseur, la date, les montants TTC et TVA, et propose
// une catégorie de dépense du centre des affaires. Ce n'est qu'une proposition : les champs restent modifiables, et la pièce reste
// « à vérifier » jusqu'au clic d'un administrateur. Rien n'est envoyé à personne.
// Secret requis : ANTHROPIC_API_KEY (déjà utilisé par controle-document).
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding/base64";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const rep = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, "Content-Type": "application/json" } });
const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

// COPIE des catégories de dépense de assets/js/gestion-affaires.js (CATEGORIES.sortie) : à changer aux deux endroits.
const CATEGORIES = ["hebergement", "domaine", "juridique", "assurance", "banque", "marketing", "materiel", "impots", "autre"];
const SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["type", "fournisseur", "libelle", "date_doc", "montant_ttc", "tva", "devise", "categorie", "lisible", "resume"],
  properties: {
    type: { type: "string", enum: ["facture_fournisseur", "recu", "facture_emise", "releve", "courrier", "attestation", "autre"] },
    fournisseur: { type: "string", description: "Nom de l'entreprise qui a émis le document ; vide si absent." },
    libelle: { type: "string", description: "Ce qui a été acheté ou l'objet du courrier, en quelques mots, en français." },
    date_doc: { type: "string", description: "Date du document au format AAAA-MM-JJ ; vide si absente." },
    montant_ttc: { type: "string", description: "Montant total TTC en chiffres avec un point décimal (ex. 12.50) ; vide si absent." },
    tva: { type: "string", description: "Montant total de TVA en chiffres avec un point décimal ; 0 si aucune TVA indiquée ; vide si illisible." },
    devise: { type: "string", description: "Code de la devise (EUR, USD…)." },
    categorie: { type: "string", enum: CATEGORIES, description: "hebergement = hébergement et logiciels (Supabase, Google, Resend…), domaine = nom de domaine, juridique = avocat, expert-comptable, greffe, banque = frais bancaires et de paiement (Stripe), impots = impôts et taxes." },
    lisible: { type: "boolean" },
    resume: { type: "string", description: "Une phrase en français qui résume le document." },
  },
};
const centimes = (t: string) => { const n = Number(String(t || "").replace(",", ".")); return t !== "" && Number.isFinite(n) ? Math.round(n * 100) : null; };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const jeton = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await service.auth.getUser(jeton);
    if (!u?.user) return rep({ erreur: "connexion" }, 401);
    const { data: moi } = await service.from("profils").select("role").eq("id", u.user.id).maybeSingle();
    if (moi?.role !== "admin") return rep({ erreur: "interdit" }, 403);
    const { id } = await req.json().catch(() => ({}));
    const { data: piece } = await service.from("secretariat_pieces").select("*").eq("id", id).maybeSingle();
    if (!piece) return rep({ erreur: "introuvable" }, 404);
    if (!Deno.env.get("ANTHROPIC_API_KEY")) return rep({ erreur: "indisponible" });
    const { data: fichier, error } = await service.storage.from("pieces-comptables").download(piece.chemin);
    if (error || !fichier) return rep({ erreur: "fichier" });
    const data = encodeBase64(new Uint8Array(await fichier.arrayBuffer()));
    const pdf = /\.pdf$/i.test(piece.chemin) || fichier.type === "application/pdf";
    const bloc = pdf ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
      : { type: "image", source: { type: "base64", media_type: ["image/png", "image/webp"].includes(fichier.type) ? fichier.type : "image/jpeg", data } };
    const client = new Anthropic();
    const params = {
      model: "claude-opus-5-5", max_tokens: 4000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      system: "Tu lis des pièces comptables d'une jeune entreprise française (Cleaneroo). Tu recopies ce qui est écrit, sans rien inventer : un champ absent reste vide. Tu ne donnes aucun conseil.",
      output_config: { format: { type: "json_schema", schema: SCHEMA } },
      messages: [{ role: "user", content: [{ type: "text", text: "Lis cette pièce :" }, bloc] }],
    };
    // deno-lint-ignore no-explicit-any
    const r = await client.beta.messages.create(params as any);
    const texte = r.content.find((b) => b.type === "text");
    const res = JSON.parse(texte && texte.type === "text" ? texte.text : "{}");
    const maj: Record<string, unknown> = { ia: { ...res, modele: r.model }, ia_le: new Date().toISOString() };
    // On ne remplit que les champs encore vides : une saisie de l'administrateur n'est jamais écrasée.
    if (!piece.fournisseur && res.fournisseur) maj.fournisseur = res.fournisseur;
    if (!piece.libelle && res.libelle) maj.libelle = res.libelle;
    if (!piece.date_doc && /^\d{4}-\d{2}-\d{2}$/.test(res.date_doc || "")) maj.date_doc = res.date_doc;
    if (piece.montant_ttc_c == null && res.devise === "EUR" && centimes(res.montant_ttc) != null) maj.montant_ttc_c = centimes(res.montant_ttc);
    if (piece.tva_c == null && res.devise === "EUR" && centimes(res.tva) != null) maj.tva_c = centimes(res.tva);
    if (!piece.categorie && CATEGORIES.includes(res.categorie)) maj.categorie = res.categorie;
    if (piece.type === "facture_fournisseur" && res.type) maj.type = res.type;   // type par défaut seulement
    await service.from("secretariat_pieces").update(maj).eq("id", id);
    return rep({ ok: true, resultat: res });
  } catch (e) {
    return rep({ erreur: "panne", detail: String(e).slice(0, 200) });
  }
});
