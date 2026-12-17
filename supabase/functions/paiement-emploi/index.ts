// Paiement des frais Cleaneroo pour l'emploi CESU et TESE (17/12/2026, décision de Michael : paiement à la signature du contrat).
// - creer (employeur connecté) : page de paiement Stripe pour les frais de mise en relation d'un contrat « A_PAYER » ; la carte est gardée
//   chez Stripe pour les frais à l'heure des mois suivants.
// - verifier (employeur connecté, retour de Stripe) : si payé, le contrat part au salarié (cesu_frais_payes) et la facture est émise.
// - prelever (tâche automatique mensuelle, clé x-cle-alertes) : frais à l'heure du mois écoulé, prélevés sur la carte enregistrée, facturés.
// Le salaire ne passe jamais par Cleaneroo ; le salarié ne paie jamais rien. La clé Stripe est dans les secrets Supabase (STRIPE_SECRET_KEY).
import { createClient } from "jsr:@supabase/supabase-js@2";

const SITES = ["https://cleaneroo.fr", "https://www.cleaneroo.fr", "https://quantum-app360.github.io", "http://localhost:8123"];
const entetes = (origine: string) => ({
  "Access-Control-Allow-Origin": SITES.includes(origine) ? origine : SITES[0],
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
});

async function stripe(chemin: string, corps?: Record<string, string>, cleIdem?: string) {
  const cle = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
  const r = await fetch(`https://api.stripe.com/v1/${chemin}`, {
    method: corps ? "POST" : "GET",
    headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/x-www-form-urlencoded", ...(cleIdem ? { "Idempotency-Key": cleIdem } : {}) },
    body: corps ? new URLSearchParams(corps) : undefined,
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j?.error?.code ?? j?.error?.message ?? "stripe");
  return j;
}

Deno.serve(async (req) => {
  const origine = req.headers.get("origin") ?? "";
  const h = entetes(origine);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  const reponse = (o: unknown, statut = 200) => new Response(JSON.stringify(o), { status: statut, headers: h });
  try {
    if (!Deno.env.get("STRIPE_SECRET_KEY")) return reponse({ erreur: "non_configure" }, 503);
    const { action, contrat, session } = await req.json();
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const test = (Deno.env.get("STRIPE_SECRET_KEY") ?? "").startsWith("sk_test_");

    // Tâche automatique : frais à l'heure du mois écoulé.
    if (action === "prelever") {
      const { data: cle } = await admin.from("config_privee").select("valeur").eq("cle", "alertes").maybeSingle();
      if (!cle?.valeur || req.headers.get("x-cle-alertes") !== cle.valeur) return reponse({ erreur: "refuse" }, 403);
      const { data: lignes, error } = await admin.rpc("cesu_frais_a_prelever");
      if (error) throw new Error(error.message);
      const bilan = { payes: 0, echecs: 0 };
      for (const l of lignes || []) {
        let ok = false, intent = "", erreur = "";
        if (!l.stripe_client || !l.stripe_moyen) erreur = "pas_de_carte";
        else {
          try {
            const pi = await stripe("payment_intents", {
              amount: String(l.montant_c), currency: "eur", customer: l.stripe_client, payment_method: l.stripe_moyen,
              off_session: "true", confirm: "true", description: l.libelle, "metadata[mois]": l.mois_id,
            }, `cesu-heures-${l.mois_id}`);
            intent = pi.id; ok = pi.status === "succeeded";
            if (!ok) erreur = pi.status;
          } catch (e) { erreur = String((e as Error).message ?? e); }
        }
        await admin.rpc("cesu_frais_mois_resultat", { p_mois: l.mois_id, p_employeur: l.employeur_id, p_montant: l.montant_c, p_libelle: l.libelle,
          p_intent: intent, p_ok: ok, p_erreur: erreur, p_test: test });
        ok ? bilan.payes++ : bilan.echecs++;
      }
      return reponse(bilan);
    }

    // Actions de l'employeur connecté.
    const jeton = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u } = await admin.auth.getUser(jeton);
    const moi = u?.user?.id;
    if (!moi) return reponse({ erreur: "connexion" }, 401);

    if (action === "creer") {
      const { data: c } = await admin.from("cesu_contrats").select("id, employeur_id, statut, offre_id").eq("id", contrat).maybeSingle();
      if (!c || c.employeur_id !== moi) return reponse({ erreur: "introuvable" }, 404);
      if (c.statut !== "A_PAYER") return reponse({ erreur: "deja_paye" }, 400);
      // Montant TTC selon le dispositif : CESU (frais de l'offre) ou TESE (79 € HT par Cleaner recruté).
      const { data: f } = await admin.rpc("emploi_frais_contrat", { p_contrat: c.id });
      const montant = Number(f?.montant_c ?? 0), dispositif = f?.dispositif === "TESE" ? "TESE" : "CESU";
      if (montant < 50) return reponse({ erreur: "montant" }, 400);
      const { data: pa } = await admin.from("emploi_paiements").insert({ dispositif: dispositif.toLowerCase(), objet: "mise_en_relation", employeur_id: moi, contrat_id: c.id, montant_c: montant, test })
        .select("id").single();
      const { data: mp } = await admin.from("emploi_moyens_paiement").select("stripe_client").eq("employeur_id", moi).maybeSingle();
      const { data: email } = await admin.auth.admin.getUserById(moi);
      const base = SITES.includes(origine) ? origine : SITES[0];
      const s = await stripe("checkout/sessions", {
        mode: "payment",
        "line_items[0][price_data][currency]": "eur",
        "line_items[0][price_data][unit_amount]": String(montant),
        "line_items[0][price_data][product_data][name]": `Cleaneroo · frais de mise en relation (emploi ${dispositif})`,
        "line_items[0][quantity]": "1",
        "payment_intent_data[setup_future_usage]": "off_session",
        "payment_intent_data[metadata][emploi_paiement]": pa.id,
        "payment_intent_data[description]": `Cleaneroo · mise en relation emploi ${dispositif}`,
        ...(mp?.stripe_client ? { customer: mp.stripe_client } : { customer_creation: "always", ...(email?.user?.email ? { customer_email: email.user.email } : {}) }),
        "metadata[emploi_paiement]": pa.id,
        locale: "auto",
        success_url: `${base}/?paiement_emploi={CHECKOUT_SESSION_ID}#/emploi-cesu/employeur`,
        cancel_url: `${base}/#/emploi-cesu/employeur`,
      });
      await admin.from("emploi_paiements").update({ stripe_session: s.id, maj_le: new Date().toISOString() }).eq("id", pa.id);
      return reponse({ url: s.url });
    }

    if (action === "verifier") {
      const { data: pa } = await admin.from("emploi_paiements").select("id, employeur_id, statut").eq("stripe_session", String(session ?? "")).maybeSingle();
      if (!pa || pa.employeur_id !== moi) return reponse({ statut: "inconnu" });
      if (pa.statut === "PAYE") return reponse({ statut: "PAYE" });
      const s = await stripe(`checkout/sessions/${encodeURIComponent(String(session))}?expand[]=payment_intent`);
      if (s.payment_status !== "paid") return reponse({ statut: "EN_ATTENTE" });
      const pi = s.payment_intent || {};
      const { data: res } = await admin.rpc("cesu_frais_payes", { p_paiement: pa.id, p_intent: pi.id ?? "", p_client: s.customer ?? "", p_moyen: pi.payment_method ?? "" });
      return reponse({ statut: res === "ok" || res === "deja" ? "PAYE" : "EN_ATTENTE" });
    }
    return reponse({ erreur: "action" }, 400);
  } catch (e) {
    return reponse({ erreur: "service", detail: String((e as Error).message ?? e) }, 500);
  }
});
