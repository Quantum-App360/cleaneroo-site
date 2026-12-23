// Veille automatique des concurrents (23/12/2026) — fonction serveur « veille-concurrents », lancée par veille_lancer() (base) :
// chaque lundi à 6 h 37 par pg_cron, ou à la demande depuis le back-office. Appel protégé par l'en-tête x-cle-alertes.
// { concurrent: id } : lit le site public du concurrent (accueil + pages légales trouvées depuis l'accueil), le registre des
//   entreprises et le BODACC, puis passe le contrôle de conformité. Chaque manque devient un INDICE (concurrent_alertes) à vérifier
//   à la main et à faire valider par l'avocate : jamais publié, jamais une accusation. Un indice qui disparaît est marqué « corrigé ».
// { general: true } : nouveaux entrants au registre et noms de domaine proches de « cleaneroo ».
// Sources publiques uniquement, une page à la fois, identifiée comme robot de veille.
import { createClient } from "jsr:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const UA = "Mozilla/5.0 (compatible; CleanerooVeille/1.0; +https://cleaneroo.fr)";

async function lire(url: string, ms = 12000): Promise<string | null> {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, redirect: "follow", headers: { "User-Agent": UA, "Accept-Language": "fr-FR,fr;q=0.9" } });
    if (!r.ok) return null;
    return (await r.text()).slice(0, 1_500_000);
  } catch { return null; } finally { clearTimeout(t); }
}
async function json(url: string) { const t = await lire(url); try { return t ? JSON.parse(t) : null; } catch { return null; } }

const ENT: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", eacute: "é", egrave: "è", ecirc: "ê", agrave: "à", acirc: "â",
  ccedil: "ç", ocirc: "ô", ucirc: "û", ugrave: "ù", icirc: "î", iuml: "ï", euro: "€", rsquo: "'", lsquo: "'", laquo: "«", raquo: "»", hellip: "…", ndash: "–", mdash: "—", deg: "°", copy: "©", reg: "®" };
function texte(html: string) {
  return html.replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, k) => ENT[k.toLowerCase()] ?? m).replace(/[ \t\u00a0\u202f]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}
async function empreinte(t: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("");
}
/** Nature d'une page d'après son lien. */
function nature(href: string, libelle: string): string | null {
  const s = `${href} ${libelle}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/mentions?[-_ ]?legales|legal[-_ ]?notice|imprint|informations?[-_ ]?legales/.test(s)) return "mentions";
  if (/\bcgv\b|conditions[-_ ]generales[-_ ]de[-_ ]vente|terms[-_ ]of[-_ ]sale/.test(s)) return "cgv";
  if (/\bcgu\b|conditions[-_ ]generales|conditions[-_ ]d.utilisation|terms|cgs\b/.test(s)) return "cgu";
  if (/confidentialite|privacy|donnees[-_ ]personnelles|rgpd|gdpr/.test(s)) return "confidentialite";
  if (/cookie/.test(s)) return "cookies";
  return null;
}
const extrait = (t: string, re: RegExp, n = 220) => { const m = re.exec(t); if (!m) return null; const i = Math.max(0, m.index - 60); return t.slice(i, i + n).replace(/\s+/g, " ").trim(); };

type Indice = { code: string; theme: string; gravite: number; titre: string; detail: string; base_legale: string; source_url?: string | null; extrait?: string | null; cle?: string };

async function concurrent(id: string) {
  const { data: c } = await admin.from("concurrents").select("id, nom, site, siren, categorie").eq("id", id).maybeSingle();
  if (!c) return { erreur: "inconnu" };
  const indices: Indice[] = [], verifies = new Set<string>();   // codes contrôlés ce passage (pour marquer « corrigé »)
  const pages: { url: string; nature: string; html: string; texte: string; lisible: boolean }[] = [];

  // 1. Site : accueil puis pages légales trouvées dans ses liens (6 au plus, même domaine ou sous-domaines).
  if (c.site) {
    const base = new URL(c.site.startsWith("http") ? c.site : `https://${c.site}`);
    const html = await lire(base.toString());
    if (html) {
      const t = texte(html);
      pages.push({ url: base.toString(), nature: "accueil", html, texte: t, lisible: t.length > 600 });
      const liens = new Map<string, string>();
      for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]{0,200}?)<\/a>/gi)) {
        let u: URL; try { u = new URL(m[1], base); } catch { continue; }
        if (!/^https?:$/.test(u.protocol)) continue;
        const racine = base.hostname.split(".").slice(-2).join(".");
        if (!u.hostname.endsWith(racine)) continue;
        const n = nature(u.pathname, texte(m[2]));
        if (n && ![...liens.values()].filter(x => x === n).length) liens.set(u.toString(), n);
      }
      for (const [u, n] of [...liens].slice(0, 6)) {
        const h = await lire(u); if (!h) continue;
        const t2 = texte(h); pages.push({ url: u, nature: n, html: h, texte: t2, lisible: t2.length > 600 });
      }
    }
  }
  const accueil = pages.find(p => p.nature === "accueil");
  const legales = pages.filter(p => p.nature !== "accueil" && p.lisible);
  const tout = pages.filter(p => p.lisible).map(p => p.texte).join("\n");
  const url = (n: string) => pages.find(p => p.nature === n)?.url || accueil?.url || c.site;

  // Changements de pages (CGU, mentions…) et mémoire des textes.
  for (const p of pages) {
    const e = await empreinte(p.texte);
    const { data: avant } = await admin.from("concurrent_pages").select("id, empreinte, texte").eq("concurrent_id", c.id).eq("url", p.url).maybeSingle();
    if (avant && avant.empreinte !== e && p.lisible && p.nature !== "accueil") {
      const anciennes = new Set(String(avant.texte || "").split("\n").map(s => s.trim()).filter(s => s.length > 30));
      const nouvelles = p.texte.split("\n").map(s => s.trim()).filter(s => s.length > 30 && !anciennes.has(s));
      indices.push({ code: "page_modifiee", cle: `${c.id}|page|${p.url}|${e}`, theme: "autre", gravite: 1,
        titre: `Page modifiée : ${p.nature === "cgu" ? "conditions générales d'utilisation" : p.nature === "cgv" ? "conditions générales de vente" : p.nature === "mentions" ? "mentions légales" : p.nature === "confidentialite" ? "politique de confidentialité" : "page légale"}`,
        detail: nouvelles.length ? `${nouvelles.length} passage(s) nouveau(x). Exemple : « ${nouvelles[0].slice(0, 280)} »` : "Des passages ont été retirés ou déplacés.",
        base_legale: "Changement à relire : une nouvelle clause peut créer un écart (ou en corriger un).", source_url: p.url });
    }
    await admin.from("concurrent_pages").upsert({ concurrent_id: c.id, url: p.url, nature: p.nature, empreinte: e, texte: p.texte.slice(0, 200000), lisible: p.lisible,
      vu_le: new Date().toISOString(), ...(avant && avant.empreinte !== e ? { change_le: new Date().toISOString() } : {}) }, { onConflict: "concurrent_id,url" });
  }

  // 2. Contrôle de conformité : seulement si les pages sont lisibles (sinon rien n'est affirmé).
  const ajoute = (cond: boolean, i: Indice) => { verifies.add(i.code); if (cond) indices.push(i); };
  // Éditeur de logiciel pour professionnels, souvent étranger : le droit de la consommation et la LCEN ne le visent pas (pas d'indice inventé).
  const pro = /logiciel|b2b|saas/i.test(c.categorie || "");
  if (accueil?.lisible && !pro) {
    const m = pages.find(p => p.nature === "mentions" && p.lisible);
    ajoute(!pages.some(p => p.nature === "mentions"), { code: "mentions_absentes", theme: "mentions_legales", gravite: 3,
      titre: "Aucune page de mentions légales trouvée depuis l'accueil", detail: "Aucun lien « mentions légales » dans la page d'accueil. À confirmer en parcourant le site à la main.",
      base_legale: "Loi n° 2004-575 (LCEN), article 1-1 (ex-art. 6 III) : identité de l'éditeur, directeur de la publication et hébergeur accessibles facilement.", source_url: accueil.url });
    if (m) {
      const manque = [[/capital/i, "capital social"], [/\b(rcs|siren|siret|registre du commerce|CHE-?\s?\d{3}|IDE|UID)\b|\b\d{3} ?\d{3} ?\d{3}\b/i, "immatriculation (RCS, SIREN ou registre étranger)"],
        [/(directeur|directrice|responsable)\s+(de\s+(la\s+)?)?publication/i, "directeur de la publication"], [/h[ée]berg/i, "hébergeur"],
        [/(si[èe]ge|adresse)/i, "adresse du siège"], [/(t[ée]l[ée]phone|\+33|\b0[1-9](\s?\d{2}){4}\b)/i, "téléphone"]].filter(([r]) => !(r as RegExp).test(m.texte)).map(x => x[1]);
      ajoute(manque.length > 0, { code: "mentions_incompletes", theme: "mentions_legales", gravite: manque.length >= 3 ? 3 : 2,
        titre: `Mentions légales incomplètes : ${manque.join(", ")}`, detail: `Éléments introuvables dans la page de mentions légales : ${manque.join(", ")}.`,
        base_legale: "LCEN art. 1-1 ; Code de commerce R123-237 (RCS et capital sur les documents de la société).", source_url: m.url });
    }
    if (legales.length) {
      ajoute(!/m[ée]diat(eur|rice|ion)/i.test(tout), { code: "mediateur_absent", theme: "mediateur", gravite: 3,
        titre: "Aucun médiateur de la consommation indiqué", detail: "Ni les conditions ni les mentions ne citent de médiateur de la consommation (nom et site). Ne vaut que s'ils vendent à des particuliers.",
        base_legale: "Code de la consommation L612-1 et L616-1 : le professionnel indique les coordonnées du médiateur dont il relève. Amende administrative jusqu'à 15 000 € (L641-1).", source_url: url("cgu") });
      ajoute(!/r[ée]tractation/i.test(tout), { code: "retractation_absente", theme: "cgv", gravite: 3,
        titre: "Droit de rétractation non mentionné", detail: "Aucune mention du droit de rétractation de 14 jours (ou de son exception pour une prestation exécutée avec l'accord exprès du client).",
        base_legale: "Code de la consommation L221-5 et L221-18 ; à défaut d'information, le délai est prolongé de 12 mois (L221-20).", source_url: url("cgv") });
      ajoute(!/(crit[èe]res?|ordre|modalit[ée]s).{0,80}(classement|r[ée]f[ée]rencement|affichage|pr[ée]sentation)|(classement|r[ée]f[ée]rencement).{0,80}crit[èe]res?/i.test(tout),
        { code: "classement_absent", theme: "cgv", gravite: 2, titre: "Critères de classement des offres non expliqués",
          detail: "Une plateforme de mise en relation doit expliquer comment elle classe et référence les offres et si un paiement l'influence.",
          base_legale: "Code de la consommation L111-7 et D111-7 (information loyale des plateformes) ; règlement (UE) 2019/1150.", source_url: url("cgu") });
      ajoute(/\bavis\b|note moyenne|★/i.test(accueil.texte) && !/(avis|notes?).{0,120}(contr[ôo]l|v[ée]rifi|mod[ée]r)|(contr[ôo]l|v[ée]rifi|mod[ée]r).{0,120}(avis|notes?)/i.test(tout),
        { code: "avis_controle_absent", theme: "avis", gravite: 2, titre: "Avis affichés sans explication du contrôle",
          detail: "Le site montre des avis ou des notes mais n'explique pas s'ils sont contrôlés, ni comment.",
          base_legale: "Code de la consommation L111-7-2 et D111-17 (avis en ligne) ; pratique commerciale trompeuse si des avis ne sont pas authentiques (L121-2, jusqu'à 300 000 € et 2 ans).", source_url: accueil.url });
      ajoute(!pages.some(p => p.nature === "confidentialite") && !/(donn[ée]es personnelles|rgpd|confidentialit)/i.test(tout), { code: "rgpd_absente", theme: "donnees_personnelles", gravite: 3,
        titre: "Pas de politique de confidentialité trouvée", detail: "Aucune page ni passage sur les données personnelles alors que le site collecte des comptes.",
        base_legale: "RGPD art. 12 à 14 (information des personnes) ; plainte possible auprès de la CNIL.", source_url: accueil.url });
      ajoute(!/point de contact/i.test(tout), { code: "dsa_contact", theme: "autre", gravite: 1, titre: "Pas de point de contact unique (DSA)",
        detail: "Les conditions ne désignent pas de point de contact pour les autorités et les utilisateurs.", base_legale: "Règlement (UE) 2022/2065 (DSA), articles 11 et 12.", source_url: url("cgu") });
      ajoute(!/(signal|notifi).{0,80}(contenu|annonce|illicite)/i.test(tout), { code: "dsa_signalement", theme: "autre", gravite: 2, titre: "Pas de moyen de signaler un contenu illicite (DSA)",
        detail: "Aucune procédure de signalement des contenus ou annonces illicites n'est décrite.", base_legale: "Règlement (UE) 2022/2065 (DSA), article 16.", source_url: url("cgu") });
      const court = /\b(\d{1,3})\s*(h\b|heures?)[^.]{0,120}?(r[ée]clamation|contestation|signaler|r[ée]clamer)|(r[ée]clamation|contestation)[^.]{0,120}?\b(\d{1,3})\s*(h\b|heures?)/i.exec(tout);
      const heures = court ? Number(court[1] || court[5]) : 0;
      ajoute(heures > 0 && heures <= 72, { code: "clause_reclamation_courte", theme: "cgv", gravite: 2, titre: `Délai de réclamation très court (${heures} h)`,
        detail: "Un délai aussi court pour se plaindre peut être jugé abusif s'il prive le client de son droit d'agir.",
        base_legale: "Code de la consommation L212-1 et R212-2 (clauses présumées abusives) ; la clause est alors réputée non écrite.", source_url: url("cgu"),
        extrait: extrait(tout, /(r[ée]clamation|contestation)[^.]{0,120}?\b\d{1,3}\s*(h\b|heures?)|\b\d{1,3}\s*(h\b|heures?)[^.]{0,120}?(r[ée]clamation|contestation)/i) });
      ajoute(/(en aucun cas|aucunement|nullement)[^.]{0,50}(tenue?s? (pour )?responsables?|engager?a? sa responsabilit|[êe]tre responsables?)/i.test(tout), { code: "clause_exoneration", theme: "cgv", gravite: 2,
        titre: "Clause d'exonération totale de responsabilité", detail: "Une clause écarte toute responsabilité : interdite envers un consommateur si elle supprime son droit à réparation.",
        base_legale: "Code de la consommation R212-1, 6° (clause noire, réputée non écrite).", source_url: url("cgu"), extrait: extrait(tout, /(en aucun cas|aucunement|nullement)[^.]{0,50}(tenue?s? (pour )?responsables?|engager?a? sa responsabilit|[êe]tre responsables?)/i) });
    }
    // Crédit d'impôt annoncé sans numéro de déclaration « services à la personne » visible.
    const credit = /cr[ée]dit d.imp[ôo]t|avance imm[ée]diate|50\s?%[^.]{0,40}(imp[ôo]t|d[ée]duct)/i;
    ajoute(credit.test(tout) && !/SAP\s?\d{9}|SAP\s?:?\s?\d{3}\s?\d{3}\s?\d{3}|d[ée]claration[^.]{0,40}services? (à|a) la personne[^.]{0,60}\d{9}/i.test(tout),
      { code: "credit_impot_sans_sap", theme: "credit_impot", gravite: 4, titre: "Crédit d'impôt annoncé sans numéro SAP visible",
        detail: "Le site promet le crédit d'impôt ou l'avance immédiate sans afficher de numéro de déclaration « services à la personne ». À vérifier sur NOVA (qui est déclaré : la plateforme ou chaque intervenant ?).",
        base_legale: "Code du travail L7232-1-1 et L7233-1 ; CGI art. 199 sexdecies. Promettre un avantage fiscal non ouvert = pratique commerciale trompeuse (Code de la consommation L121-2).",
        source_url: accueil.url, extrait: extrait(tout, credit) });
    // Prix hors taxes montrés à des particuliers.
    ajoute(/\d+(,\d+)?\s?€\s?HT\b/.test(accueil.texte) && !/TTC/.test(accueil.texte), { code: "prix_ht", theme: "prix", gravite: 2, titre: "Prix affichés hors taxes sans prix TTC",
      detail: "Les prix montrés aux particuliers doivent être toutes taxes comprises.", base_legale: "Code de la consommation L112-1 ; arrêté du 3 décembre 1987, art. 2.", source_url: accueil.url });
    // Cookies : outils de mesure ou de publicité sans bandeau de consentement reconnu dans la page.
    const traceurs = /(googletagmanager|google-analytics|gtag\(|fbq\(|connect\.facebook\.net|hotjar|clarity\.ms|tiktok\.com\/i18n|snap\.licdn)/i.exec(accueil.html);
    const bandeau = /(tarteaucitron|axeptio|didomi|onetrust|cookiebot|usercentrics|cookieyes|iubenda|quantcast|sirdata|consentmanager|complianz|klaro|cookie-?law|cookie-?consent|__tcfapi)/i.test(accueil.html);
    ajoute(!!traceurs && !bandeau, { code: "cookies_sans_bandeau", theme: "donnees_personnelles", gravite: 2, titre: "Traceurs détectés sans bandeau de consentement reconnu",
      detail: `La page d'accueil charge ${traceurs?.[1]} mais aucun outil de consentement connu n'apparaît dans son code. Indice seulement : à confirmer dans un navigateur vierge.`,
      base_legale: "Loi Informatique et Libertés art. 82 ; lignes directrices CNIL du 17 septembre 2020 (sanctions fréquentes).", source_url: accueil.url });
  }

  // 3. Registre des entreprises et BODACC.
  let fragilite: number | null = null;
  if (c.siren) {
    const r = await json(`https://recherche-entreprises.api.gouv.fr/search?q=${c.siren}&page=1&per_page=1`);
    const e = r?.results?.find((x: { siren: string }) => x.siren === c.siren);
    if (e) {
      // Fiche d'identité publique (registre), gardée comme une page « registre » : dirigeants, création, effectif, comptes par année.
      const fin = e.finances || {};
      const fiche = { nom: e.nom_complet, cree_le: e.date_creation, ferme_le: e.date_fermeture || null, etat: e.etat_administratif, forme: e.nature_juridique,
        activite: e.activite_principale, effectif: e.tranche_effectif_salarie, annee_effectif: e.annee_tranche_effectif_salarie, categorie: e.categorie_entreprise,
        siege: [e.siege?.adresse, e.siege?.libelle_commune].filter(Boolean).join(", "), etablissements: e.nombre_etablissements_ouverts,
        dirigeants: (e.dirigeants || []).slice(0, 12).map((d: Record<string, string>) => ({ nom: d.denomination || [d.prenoms, d.nom].filter(Boolean).join(" "), qualite: d.qualite || "" })),
        comptes: Object.keys(fin).sort().map(a => ({ annee: +a, ca: fin[a]?.ca ?? null, resultat: fin[a]?.resultat_net ?? null })) };
      const txt = JSON.stringify(fiche), em = await empreinte(txt), lien = `https://annuaire-entreprises.data.gouv.fr/entreprise/${c.siren}`;
      const { data: avantR } = await admin.from("concurrent_pages").select("empreinte").eq("concurrent_id", c.id).eq("url", lien).maybeSingle();
      await admin.from("concurrent_pages").upsert({ concurrent_id: c.id, url: lien, nature: "registre", empreinte: em, texte: txt, lisible: true, vu_le: new Date().toISOString(),
        ...(avantR && avantR.empreinte !== em ? { change_le: new Date().toISOString() } : {}) }, { onConflict: "concurrent_id,url" });
      // Indice de fragilité calculé (0 à 100) sur des faits publics : pertes, chute du chiffre d'affaires, comptes cachés, procédures, cessation.
      const cs = fiche.comptes.filter(x => x.ca != null || x.resultat != null), der = cs.at(-1), avd = cs.at(-2);
      let f = 10;
      if (der?.resultat != null && der.resultat < 0) f += 25 + (der.ca && Math.abs(der.resultat) > der.ca * 0.1 ? 10 : 0);
      if (der?.ca && avd?.ca && der.ca < avd.ca * 0.8) f += 20;
      if (!der || der.annee < new Date().getFullYear() - 2) f += 15;
      if (e.etat_administratif === "C") f += 50;
      fragilite = f;
      ajoute(e.etat_administratif === "C", { code: "societe_cessee", theme: "statut", gravite: 4, titre: "Entreprise indiquée cessée au registre",
        detail: `${e.nom_complet} (SIREN ${c.siren}) est cessée${e.date_fermeture ? " depuis le " + e.date_fermeture : ""} alors que le site est toujours en ligne. Qui l'exploite vraiment ?`,
        base_legale: "LCEN art. 1-1 (identité exacte de l'éditeur) ; Code de commerce L123-1 (immatriculation).", source_url: `https://annuaire-entreprises.data.gouv.fr/entreprise/${c.siren}` });
      const annees = Object.keys(e.finances || {}).map(Number).filter(Boolean);
      const derniere = annees.length ? Math.max(...annees) : null, limite = new Date().getFullYear() - 2;
      ajoute(e.etat_administratif !== "C" && (derniere === null || derniere < limite), { code: "comptes_non_publies", theme: "statut", gravite: 1,
        titre: derniere ? `Pas de comptes publiés depuis ${derniere}` : "Aucun compte publié", detail: "Les comptes ne sont pas publics : dépôt en retard ou option de confidentialité (permise aux petites sociétés). Signal faible.",
        base_legale: "Code de commerce L232-21 à L232-23 (dépôt des comptes) ; injonction possible du président du tribunal de commerce (L123-5-1).", source_url: `https://annuaire-entreprises.data.gouv.fr/entreprise/${c.siren}` });
    }
    const b = await json(`https://bodacc-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/annonces-commerciales/records?where=${encodeURIComponent(`registre like "${c.siren}"`)}&order_by=dateparution%20desc&limit=10`);
    for (const a of b?.results || []) {
      if (fragilite != null && /collective/i.test(String(a.familleavis_lib || "")) && new Date(a.dateparution) > new Date(Date.now() - 2 * 365 * 864e5)) fragilite += 40;
      const fam = String(a.familleavis_lib || a.familleavis || "");
      if (!/collective|radiation|vente|cession/i.test(fam)) continue;
      indices.push({ code: "bodacc", cle: `${c.id}|bodacc|${a.id || a.numeroannonce}|${a.dateparution}`, theme: "statut", gravite: /collective/i.test(fam) ? 2 : 1,
        titre: `BODACC : ${fam} (${a.dateparution})`, detail: String(a.jugement || a.acte || a.typeavis_lib || "").replace(/[{}"\\]/g, " ").slice(0, 400),
        base_legale: "Information publique : une procédure collective ou une cession change le rapport de forces (opportunité, pas une action en justice).",
        source_url: a.url_complete || `https://www.bodacc.fr/` });
    }
  }
  if (fragilite != null) await admin.from("concurrents").update({ fragilite: Math.min(100, fragilite) }).eq("id", c.id);
  return enregistrer(c.id, indices, verifies, { fragilite, pages: pages.length, lisibles: pages.filter(p => p.lisible).length });
}

async function enregistrer(id: string | null, indices: Indice[], verifies: Set<string>, extra: Record<string, unknown>) {
  const maintenant = new Date().toISOString(), cles: string[] = [];
  for (const i of indices) {
    const cle = i.cle || `${id}|${i.code}`; cles.push(cle);
    const { data: avant } = await admin.from("concurrent_alertes").select("id, statut").eq("cle", cle).maybeSingle();
    const { cle: _c, ...champs } = i;
    if (avant) await admin.from("concurrent_alertes").update({ ...champs, vu_le: maintenant, ...(avant.statut === "corrigee" ? { statut: "nouvelle" } : {}) }).eq("id", avant.id);
    else await admin.from("concurrent_alertes").insert({ ...champs, cle, concurrent_id: id });
  }
  // Indices contrôlés ce passage et plus trouvés : corrigés par le concurrent.
  let corriges = 0;
  if (id && verifies.size) {
    const { data: ouverts } = await admin.from("concurrent_alertes").select("id, cle, code").eq("concurrent_id", id).in("statut", ["nouvelle", "vue"]).in("code", [...verifies]);
    for (const o of ouverts || []) if (!cles.includes(o.cle)) { await admin.from("concurrent_alertes").update({ statut: "corrigee", vu_le: maintenant }).eq("id", o.id); corriges++; }
  }
  const bilan = { indices: indices.length, corriges, ...extra };
  await admin.from("veille_passages").insert({ concurrent_id: id, bilan });
  return bilan;
}

/** Passe générale : nouveaux entrants (créés depuis moins de 120 jours) et domaines proches de cleaneroo. */
async function general() {
  const indices: Indice[] = [];
  const { data: connus } = await admin.from("concurrents").select("siren, nom");
  const sirens = new Set((connus || []).map(x => x.siren).filter(Boolean));
  const depuis = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10);
  for (const q of ["menage airbnb", "conciergerie airbnb", "menage location saisonniere", "nettoyage location courte duree", "plateforme menage", "cleaning airbnb", "aide menagere application"]) {
    const r = await json(`https://recherche-entreprises.api.gouv.fr/search?q=${encodeURIComponent(q)}&etat_administratif=A&per_page=25`);
    for (const e of r?.results || []) {
      if (sirens.has(e.siren) || !e.date_creation || e.date_creation < depuis) continue;
      sirens.add(e.siren);
      indices.push({ code: "nouvel_entrant", cle: `entrant|${e.siren}`, theme: "autre", gravite: 1, titre: `Nouvel entrant possible : ${e.nom_complet}`,
        detail: `Créée le ${e.date_creation} à ${e.siege?.libelle_commune || "?"} (activité ${e.activite_principale || "?"}). Trouvée avec « ${q} ».`,
        base_legale: "Registre public des entreprises.", source_url: `https://annuaire-entreprises.data.gouv.fr/entreprise/${e.siren}` });
    }
  }
  // Domaines proches : enregistrés par quelqu'un d'autre, ils peuvent servir à tromper nos clients (atteinte à la marque, parasitisme).
  const racines = ["cleaneroo", "cleanero", "cleanerro", "cleaneeroo", "kleaneroo", "clean-eroo", "cleaneroo-fr", "cleaneroos", "cleaneroo-app", "mycleaneroo"];
  const nos = ["cleaneroo.fr"];
  for (const r of racines) for (const tld of ["fr", "com", "net", "eu", "app", "io", "co"]) {
    const d = `${r}.${tld}`; if (nos.includes(d)) continue;
    let ips: string[] = [];
    try { ips = await Deno.resolveDns(d, "A"); } catch { try { ips = await Deno.resolveDns(d, "NS"); } catch { ips = []; } }
    if (ips.length) indices.push({ code: "domaine_proche", cle: `domaine|${d}`, theme: "confusion", gravite: 2, titre: `Nom de domaine proche enregistré : ${d}`,
      detail: `Ce domaine répond (${ips.slice(0, 2).join(", ")}). Vérifier qui le détient et ce qu'il affiche ; si confusion avec Cleaneroo, procédure SYRELI (.fr, environ 250 €) ou UDRP.`,
      base_legale: "Code des postes et communications électroniques L45-2 ; Code civil 1240 (concurrence déloyale, parasitisme) ; droit des marques une fois « Cleaneroo » déposée (CPI L713-2).",
      source_url: `https://${d}` });
  }
  return enregistrer(null, indices, new Set(), { general: true });
}

Deno.serve(async (req) => {
  const { data: cle } = await admin.from("config_privee").select("valeur").eq("cle", "alertes").maybeSingle();
  if (!cle?.valeur || req.headers.get("x-cle-alertes") !== cle.valeur) return new Response("refusé", { status: 403 });
  const corps = await req.json().catch(() => ({}));
  const bilan = corps.general ? await general() : corps.concurrent ? await concurrent(String(corps.concurrent)) : { erreur: "rien à faire" };
  return new Response(JSON.stringify(bilan), { headers: { "Content-Type": "application/json" } });
});
