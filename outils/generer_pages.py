# Génère les pages statiques du site (référencement Google) et le numéro de version des fichiers.
# Lancer depuis le dossier du site :  python outils/generer_pages.py
#
# À chaque mise en ligne : augmenter VERSION ci-dessous, puis relancer ce script. Il met à jour :
#   - le bloc de chargement (feuille de style, carte des modules avec ?v=VERSION, script) de index.html, gestion.html, tests.html ;
#   - les 10 pages ville /menage/<slug>/ (liste VILLES de assets/js/villes.js), /calculateur/, /comparatif/<concurrent>/ ;
#   - sitemap.xml et robots.txt ;
#   - les traductions des textes locaux des villes dans assets/js/traductions.js (bloc <villes-textes>).
import io, json, os, re, html

VERSION = "2026122743"
DATE_PLAN = "2026-11-06"        # date des pages dans sitemap.xml
SITE = "https://cleaneroo.fr"

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(RACINE)
def lire(p): return io.open(p, encoding="utf-8").read()
def ecrire(p, s):
    os.makedirs(os.path.dirname(p) or ".", exist_ok=True)
    io.open(p, "w", encoding="utf-8", newline="").write(s)
e = lambda s: html.escape(s, quote=True)

VILLES = json.loads(re.search(r"/\* <villes> \*/(.*?)/\* </villes> \*/", lire("assets/js/villes.js"), re.S).group(1))

# ------------------------------------------------------------------ Zones ouvertes (plan de démarchage, 22/11/2026)
# Chaque zone « Ouverte » ou « Prioritaire » de la gestion (fonction zones_ouvertes de la base) reçoit sa page ville. Une zone qui
# n'est pas encore dans villes.js y est ajoutée avec un texte général (sans chiffre local) : à personnaliser ensuite dans villes.js.
import unicodedata, urllib.request
def slug(t):
    t = unicodedata.normalize("NFD", t).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")
def texte_general(n):
    return [f"Cleaneroo intervient à {n} et alentours avec des Cleaners vérifiés : ménage du logement, location saisonnière, bureaux et commerces. Le prix s'affiche tout de suite, vous suivez l'intervention en direct et vous recevez un compte rendu photo.",
            f"Cleaneroo works in {n} and the surrounding area with verified Cleaners: home cleaning, holiday rentals, offices and shops. The price is shown straight away, you follow the job live and receive a photo report.",
            f"Cleaneroo interviene a {n} e dintorni con Cleaner verificati: pulizia della casa, affitti brevi, uffici e negozi. Il prezzo appare subito, segui l'intervento in diretta e ricevi un report fotografico.",
            f"Cleaneroo trabaja en {n} y alrededores con Cleaners verificados: limpieza del hogar, alquiler vacacional, oficinas y comercios. El precio aparece al instante, sigues el servicio en directo y recibes un informe con fotos."]
try:
    m = re.search(r'supabaseUrl: "([^"]+)",\s*supabaseCle: "([^"]+)"', lire("assets/js/donnees.js"))
    req = urllib.request.Request(m.group(1) + "/rest/v1/rpc/zones_ouvertes", data=b"{}", method="POST",
        headers={"apikey": m.group(2), "Authorization": "Bearer " + m.group(2), "Content-Type": "application/json"})
    zones = json.load(urllib.request.urlopen(req, timeout=15))
    noms = {slug(v["nom"]) for v in VILLES}
    nouvelles = [{"nom": z["ville"], "slug": slug(z["ville"]), "codePostal": z.get("code_postal") or "", "departement": z.get("departement") or "",
                  "voisines": [], "texte": texte_general(z["ville"])} for z in zones if slug(z["ville"]) not in noms]
    if nouvelles:
        VILLES += nouvelles
        src = lire("assets/js/villes.js")
        bloc = json.dumps(VILLES, ensure_ascii=False, indent=2)
        ecrire("assets/js/villes.js", re.sub(r"/\* <villes> \*/.*?/\* </villes> \*/", lambda _: "/* <villes> */ " + bloc + " /* </villes> */", src, flags=re.S))
        print("Zones ouvertes ajoutées :", ", ".join(v["nom"] for v in nouvelles))
except Exception as x:
    print("Zones ouvertes non lues (pages ville inchangées) :", x)

# Comparatifs : remplir source (adresse de la page publique du concurrent) et date de vérification après contrôle,
# puis passer verifie à True (la page est alors indexée et ajoutée au plan du site).
CONCURRENTS = [
    {"slug": "bnb-cleaning", "nom": "BnB Cleaning", "source": "", "date": "", "verifie": False},
    {"slug": "turno", "nom": "Turno", "source": "", "date": "", "verifie": False},
    {"slug": "wecasa", "nom": "Wecasa", "source": "", "date": "", "verifie": False},
]
A_VERIFIER = "à vérifier"
# Critères factuels : [critère, valeur Cleaneroo (description du service à son lancement)]. Les cases concurrent restent « à vérifier ».
CRITERES = [
    ["Prestations proposées", None],  # liste des prestations remplie par le catalogue (page.js)
    ["Public", "Particuliers, professionnels et conciergeries"],
    ["Paiement", "Paiement sécurisé à la réservation, versé au Cleaner après votre validation"],
    ["Crédit d'impôt", "Selon éligibilité : possible pour les prestations à domicile réalisées par un Cleaner déclaré « services à la personne »"],
    ["Preuves photo avant / après", "Oui, dans le compte rendu de chaque intervention"],
    ["Suivi en direct", "Oui : en route, arrivée confirmée par géolocalisation"],
    ["Vérification des intervenants", "Identité, SIRET, attestation URSSAF et assurance RC Pro, puis une première mission accompagnée"],
    ["Application mobile", "Android et iOS, à l'ouverture des réservations"],
    ["Synchronisation de calendriers", "Oui : calendriers iCal (Airbnb, Booking…) pour les conciergeries et les hôtels et campings"],
]

# ------------------------------------------------------------------ Bloc de chargement (version des fichiers)
MODULES = sorted(f for f in os.listdir("assets/js") if f.endswith(".js"))
def chargement(entree=None):
    carte = {"imports": {f"/assets/js/{m}": f"/assets/js/{m}?v={VERSION}" for m in MODULES}}
    texte = json.dumps(carte, separators=(",", ":"))
    # 23/12/2026 (audit de sécurité) : politique de sécurité du contenu sur les pages de l'application : seuls nos propres fichiers
    # de script tournent ; la table de chargement (script en ligne) est autorisée par son empreinte, recalculée à chaque version.
    import base64, hashlib
    empreinte = base64.b64encode(hashlib.sha256(texte.encode()).digest()).decode()
    csp = (f'  <meta http-equiv="Content-Security-Policy" content="script-src \'self\' \'sha256-{empreinte}\'; worker-src \'self\' blob:; '
           "object-src 'none'; base-uri 'self'\">\n") if entree else ""
    return ("<!-- chargement : généré par outils/generer_pages.py, ne pas modifier à la main -->\n" + csp +
            f'  <script type="importmap">{texte}</script>\n'
            f'  <link rel="stylesheet" href="/assets/style.css?v={VERSION}">\n'
            + (f'  <script type="module" src="/assets/js/{entree}?v={VERSION}"></script>\n' if entree else "")
            + "".join(f'  <link rel="modulepreload" href="/assets/js/{m}?v={VERSION}">\n' for m in graphe_statique(entree))
            + "  <!-- /chargement -->")
# Vitesse sur téléphone (24/12/2026) : les modules importés d'office au démarrage sont annoncés tous ensemble (modulepreload),
# au lieu d'être découverts l'un après l'autre (une attente réseau par niveau d'import).
IMPORT_STATIQUE = re.compile(r"""^\s*import\s+(?:[^"';]*?\s+from\s+)?["']\./([\w-]+\.js)["']""", re.M)
def graphe_statique(entree):
    if not entree: return []
    vus, a_voir = [], [entree]
    while a_voir:
        m = a_voir.pop(0)
        if m in vus or not os.path.exists(f"assets/js/{m}"): continue
        vus.append(m)
        a_voir += IMPORT_STATIQUE.findall(lire(f"assets/js/{m}"))
    return [m for m in vus if m != entree]
BLOC = re.compile(r"<!-- chargement .*?<!-- /chargement -->", re.S)
def poser_chargement(p, entree, ancien=None):
    s = lire(p)
    if BLOC.search(s): s = BLOC.sub(lambda m: chargement(entree), s)
    else:
        for a in ancien or []:
            assert a in s, (p, a); s = s.replace(a, "", 1)
        s = s.replace("</head>", "  " + chargement(entree) + "\n</head>", 1)
    ecrire(p, s)

poser_chargement("index.html", "app.js", ['  <link rel="stylesheet" href="assets/style.css">\n', '  <script type="module" src="assets/js/app.js"></script>\n'])
poser_chargement("gestion.html", "gestion.js", ['  <link rel="stylesheet" href="assets/style.css">\n', '  <script type="module" src="assets/js/gestion.js"></script>\n'])
poser_chargement("tests.html", None)
poser_chargement("carte.html", None)   # carte affichée par l'application (vue web)
poser_chargement("demo.html", "demo-pilote.js")   # pilote de démo (administrateurs), 3 décembre 2026
import catalogue_messages; catalogue_messages.generer()   # messages automatiques de la démo (partie 2), tirés des vrais modèles

# ------------------------------------------------------------------ Gabarit commun des pages statiques
MENU = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'

def gabarit(chemin, titre, description, corps, attrs="", indexer=True, og_type="website", image="partage-client.jpg", ld=None):
    url = SITE + chemin
    # Données structurées pour les moteurs de recherche (24/12/2026) : seulement ce que la page montre vraiment.
    donnees = "".join(f'\n  <script type="application/ld+json">{json.dumps(x, ensure_ascii=False)}</script>' for x in (ld or []))
    autres = "".join(f'<a href="/menage/{v["slug"]}/">{e(v["nom"])}</a>' for v in VILLES)
    return f"""<!doctype html>
<html lang="fr" data-theme="light">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{e(titre)}</title>
  <meta name="description" content="{e(description)}">
  {'' if indexer else '<meta name="robots" content="noindex">'}
  <meta name="theme-color" content="#FFFFFF">
  <link rel="canonical" href="{url}">
  <meta property="og:title" content="{e(titre)}">
  <meta property="og:description" content="{e(description)}">
  <meta property="og:image" content="{SITE}/assets/img/{image}">
  <meta property="og:url" content="{url}">
  <meta property="og:type" content="{og_type}">
  <meta property="og:locale" content="fr_FR">
  <meta name="twitter:card" content="summary_large_image">{donnees}
  <!-- 27/12/2026 : icône de l'onglet lue par tous les navigateurs (Safari affichait une lettre « C » à la place) -->
  <link rel="icon" href="/favicon.ico?v=6" sizes="any">
  <link rel="icon" type="image/svg+xml" href="/assets/img/favicon-onglet.svg?v=6">
  <link rel="icon" type="image/png" sizes="64x64" href="/favicon.png?v=6">
  <link rel="apple-touch-icon" href="/assets/img/icone-apple-180.png?v=3">
  <link rel="preload" href="/assets/polices/plus-jakarta-sans.woff2" as="font" type="font/woff2" crossorigin>
  {chargement("page.js")}
</head>
<body>
  <header class="entete">
    <div class="conteneur">
      <a class="marque" href="/" aria-label="Cleaneroo, accueil">
        <img class="marque-tuile" src="/assets/img/logo-marque.svg?v=3" alt="" width="34" height="34">
        <span class="marque-nom"><span class="marque-mot" role="img" aria-label="Cleaneroo"></span></span>
      </a>
      <nav class="nav" aria-label="Navigation principale">
        <a href="/#/prestations">Prestations</a>
        <a href="/#/estimer">Estimer mon prix</a>
        <a href="/#/carte">Près de chez vous</a>
        <a href="/#/comment-ca-marche">Comment ça marche</a>
        <a href="/#/qui-sommes-nous">Qui sommes-nous ?</a>
        <a href="/#/devenir-cleaneur">Devenir Cleaner</a>
        <a href="/#/creer-micro-entreprise">Créer sa micro-entreprise</a>
        <a href="/#/sans-siret">Travailler sans SIRET</a>
        <a href="/#/outre-mer">Cleaneroo en outre-mer</a>
      </nav>
      <div class="actions-entete">
        <div id="choix-langue"></div>
        <div class="actions-compte"><a class="lien-connexion" href="/#/compte">Se connecter</a><a class="bouton bouton-entete" href="/#/compte/creer">Créer mon espace</a></div>
      </div>
      <button class="burger" aria-label="Menu" aria-expanded="false"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
    </div>
  </header>
  <div id="lancement"></div>

  <main id="page"{attrs}>
{corps}
  </main>

  <footer class="fond-cleaneroo pied">
    <div class="conteneur">
      <span class="marque marque-pied"><img class="marque-tuile" src="/assets/img/logo-marque.svg?v=3" alt="" width="34" height="34"><span class="marque-nom"><span class="marque-mot" role="img" aria-label="Cleaneroo"></span></span></span>
      <div class="trait-corail"></div>
      <p style="margin:0 0 6px">Vos interventions de ménage, 100 % digitalisées.</p>
      <div data-logos-paiement></div>
      <div class="reseaux-pied"><span>Suivez-nous</span>
        <a href="https://www.instagram.com/cleaneroo_/" target="_blank" rel="noopener" aria-label="Cleaneroo sur Instagram"><img src="/assets/img/logos/instagram.png" alt="" width="28" height="28">Instagram</a>
        <a href="https://www.facebook.com/profile.php?id=61597027553648" target="_blank" rel="noopener" aria-label="Cleaneroo sur Facebook"><img src="/assets/img/logos/facebook.png" alt="" width="28" height="28">Facebook</a></div>
      <p class="titre-villes">Cleaneroo dans d'autres villes</p>
      <div class="liens autres-villes">{autres}</div>
      <div class="liens">
        <a href="/calculateur/">Calculateur de prix</a>
        <a href="/#/comment-ca-marche">Comment ça marche</a>
        <a href="/#/qui-sommes-nous">Qui sommes-nous ?</a>
        <a href="/#/carte">Cleaneroo près de chez vous</a>
        <a href="/#/devenir-cleaneur">Devenir Cleaner</a>
        <a href="/#/creer-micro-entreprise">Créer sa micro-entreprise</a>
        <a href="/#/sans-siret">Travailler sans SIRET</a>
        <a href="/#/outre-mer">Cleaneroo en outre-mer</a>
        <a href="/#/confidentialite">Confidentialité</a>
        <a href="/#/conditions">Conditions d'utilisation</a>
        <a href="/#/conditions-cleaneurs">Contrat de prestataire</a>
        <a href="/#/mentions-legales">Mentions légales</a>
        <a href="/#/gestion-des-avis">Comment nous gérons les avis</a>
        <a href="mailto:contact@cleaneroo.fr">contact@cleaneroo.fr</a>
      </div>
      <p class="petit" style="color:rgba(255,255,255,.75);margin-top:16px">© Cleaneroo</p>
    </div>
  </footer>
</body>
</html>
"""

TELEPHONE = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path class="a" d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4.5 5.5a2 2 0 0 1 2-2Z"/><path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4.5 5.5a2 2 0 0 1 2-2Z"/></svg>'
def boutons(v):
    return (f'<div class="boutons"><a class="bouton corail" href="/#/reserver" data-reserver-ville>Réserver un nettoyage</a>'
            f'<button type="button" class="bouton clair" data-rappel data-ville="{e(v["nom"])}">{TELEPHONE}<span>Être rappelé</span></button></div>')

# ------------------------------------------------------------------ Pages ville
plan = ["/", "/calculateur/"]
for v in VILLES:
    n = e(v["nom"])
    corps = f"""  <section class="fond-cleaneroo heros-page">
    <div class="aurore" aria-hidden="true"><i></i><i></i></div>
    <div class="conteneur">
      <span class="surtitre-heros"><i></i>{e(v["departement"]) + " · " if v["departement"] else ""}{n} et alentours</span>
      <h1>Ménage et location saisonnière à {n}</h1>
      <p class="sous">Réservez un Cleaner vérifié en 2 minutes : le prix s'affiche tout de suite. Paiement sécurisé à la réservation, versé au Cleaner après votre validation.</p>
      {boutons(v)}
    </div>
  </section>
  <section class="bloc"><div class="conteneur">
    <div class="titre-section"><span class="surtitre">Prix</span><h2>Exemples de prix à {n}</h2><p class="muet">Calculés en direct avec le même moteur que la réservation.</p></div>
    <div data-exemples></div>
    <p class="centre" style="margin-top:22px"><a class="bouton secondaire" href="/calculateur/">Calculer mon prix ›</a></p>
  </div></section>
  <section class="bloc bloc-doux"><div class="conteneur etroit">
    <h2>Cleaneroo à {n}</h2>
    <p class="texte-local">{e(v["texte"][0])}</p>
    {f'<p class="voisines"><b>Communes voisines :</b> {e(", ".join(v["voisines"]))}</p>' if v["voisines"] else ""}
  </div></section>
  <section class="bloc"><div class="conteneur">
    <div class="titre-section"><span class="surtitre">En 3 étapes</span><h2>Comment ça marche ?</h2></div>
    <div data-etapes></div>
  </div></section>
  <section class="bloc bloc-doux"><div class="conteneur">
    <div class="titre-section"><span class="surtitre">Garanties</span><h2>Vos garanties</h2></div>
    <div data-reassurance></div>
    <div class="centre" style="margin-top:26px">{boutons(v)}</div>
  </div></section>"""
    chemin = f"/menage/{v['slug']}/"
    titre = f"Ménage à {v['nom']} · Cleaner vérifié · Cleaneroo"
    desc = (f"Ménage à domicile et location saisonnière à {v['nom']}{' (' + v['departement'] + ')' if v['departement'] else ''} et alentours : prix affiché tout de suite, "
            f"Cleaners vérifiés, compte rendu photo, paiement sécurisé à la réservation.")
    service = {"@context": "https://schema.org", "@type": "Service", "name": f"Ménage à {v['nom']}", "serviceType": "Ménage à domicile et location saisonnière",
               "description": desc, "url": SITE + chemin, "areaServed": {"@type": "City", "name": v["nom"]},
               "provider": {"@type": "Organization", "name": "Cleaneroo", "url": SITE + "/"}}
    ecrire(chemin.strip("/") + "/index.html", gabarit(chemin, titre, desc, corps, f' data-ville="{v["slug"]}"', ld=[service]))
    plan.append(chemin)

# ------------------------------------------------------------------ Pages « Devenir Cleaner à … » (26/12/2026, étape 6 : croissance sans pub)
# Une page de recrutement par ville, pour être trouvé sur Google par les professionnels du ménage du coin. Rien n'est promis :
# inscriptions ouvertes, réservations secteur par secteur (phrase validée le 25/12/2026), jauge réelle du secteur (jauge_secteur).
for v in VILLES:
    n = e(v["nom"])
    corps = f"""  <section class="fond-cleaneroo heros-page">
    <div class="aurore" aria-hidden="true"><i></i><i></i></div>
    <div class="conteneur">
      <span class="surtitre-heros"><i></i>{e(v["departement"]) + " · " if v["departement"] else ""}{n} et alentours</span>
      <h1>Devenir Cleaner à {n}</h1>
      <p class="sous">Professionnel du ménage à {n} ? Inscrivez-vous gratuitement sur Cleaneroo : vous restez indépendant, vous choisissez vos missions et votre secteur.</p>
      <div class="boutons"><a class="bouton corail" href="/#/devenir-cleaneur/inscription/independant">Je m'inscris (avec SIRET)</a><a class="bouton clair" href="/#/sans-siret">Je n'ai pas de SIRET</a></div>
    </div>
  </section>
  <section class="bloc"><div class="conteneur etroit">
    <h2>Où en est {n} ?</h2>
    <div data-jauge-secteur data-cp="{e(v.get("codePostal") or "")}"></div>
    <p class="muet">Les inscriptions des Cleaners sont ouvertes. Les réservations ouvriront secteur par secteur, quand il y aura assez de Cleaners vérifiés. Nous vous préviendrons.</p>
  </div></section>
  <section class="bloc bloc-doux"><div class="conteneur etroit">
    <h2>Comment ça se passe ?</h2>
    <ol class="etapes-simples"><li><b>Inscription en quelques minutes</b> : votre activité, votre secteur, vos disponibilités.</li>
      <li><b>Vérification de votre dossier</b> : pièce d'identité, SIRET, attestation URSSAF et assurance RC Pro pour les indépendants.</li>
      <li><b>Missions dans votre secteur</b> dès l'ouverture : vous acceptez celles qui vous conviennent, le paiement est sécurisé.</li></ol>
    <p class="petit muet">Cleaneroo met en relation des clients et des Cleaners indépendants : Cleaneroo n'est pas votre employeur.</p>
    <div class="boutons" style="margin-top:18px"><a class="bouton corail" href="/#/devenir-cleaneur/inscription/independant">Je m'inscris</a><a class="bouton secondaire" href="/#/creer-micro-entreprise">Créer ma micro-entreprise</a></div>
  </div></section>"""
    chemin = f"/devenir-cleaner/{v['slug']}/"
    titre = f"Devenir Cleaner à {v['nom']} · Missions de ménage · Cleaneroo"
    desc = (f"Professionnel du ménage à {v['nom']}{' (' + v['departement'] + ')' if v['departement'] else ''} : inscription gratuite sur Cleaneroo, "
            "missions de ménage dans votre secteur, vous restez indépendant.")
    ecrire(chemin.strip("/") + "/index.html", gabarit(chemin, titre, desc, corps, f' data-ville="{v["slug"]}"'))
    plan.append(chemin)

# ------------------------------------------------------------------ Calculateur
corps = """  <section class="fond-cleaneroo heros-page">
    <div class="aurore" aria-hidden="true"><i></i><i></i></div>
    <div class="conteneur">
      <span class="surtitre-heros"><i></i>Calculateur de prix</span>
      <h1>Combien coûte votre ménage ?</h1>
      <p class="sous">Décrivez votre besoin : le prix s'affiche tout de suite, calculé comme lors de la réservation.</p>
    </div>
  </section>
  <section class="bloc"><div class="conteneur"><div data-calculateur></div></div></section>
  <section class="bloc bloc-doux"><div class="conteneur">
    <div class="titre-section"><span class="surtitre">Garanties</span><h2>Vos garanties</h2></div>
    <div data-reassurance></div>
  </div></section>"""
ecrire("calculateur/index.html", gabarit("/calculateur/", "Combien coûte votre ménage ? Calculateur de prix · Cleaneroo",
    "Calculez le prix de votre ménage, de votre location saisonnière, de vos vitres ou de votre canapé : prix immédiat, crédit d'impôt selon éligibilité, paiement sécurisé à la réservation.", corps))

# ------------------------------------------------------------------ Page Cleaner /cleaneur/ (recrutement, 26/11/2026)
# Le lien partagé sur WhatsApp ou par SMS doit montrer l'aperçu des Cleaners, pas celui des clients. La page est une copie de index.html
# avec ses propres balises (title, description, og:*) ; à l'ouverture, elle devient « /#/devenir-cleaneur » : même module, aucun texte en double.
# Les chiffres de l'aperçu viennent de regles.js et du moteur de prix (node outils/chiffres_cleaneur.mjs), jamais écrits à la main.
import subprocess as _sp
try:
    ch = json.loads(_sp.run(["node", "outils/chiffres_cleaneur.mjs"], check=True, capture_output=True, text=True).stdout)
except Exception as x:
    raise SystemExit(f"Chiffres de la page Cleaner non calculés : {x}")
titre_c = "Cleaneroo recrute · Des missions de ménage près de chez vous"   # 14/12/2026 (Vincent) : plus de « jusqu'à … de l'heure » dans l'aperçu du lien
# 14/12/2026 (Vincent) : aucune mention d'abonnement ni d'offre Pro dans l'aperçu des liens de prospection.
desc_c = ("Des missions de ménage près de chez vous, en auto-entrepreneur ou avec votre société. Libre d'accepter, "
          "sans minimum ni exclusivité. Payé chaque vendredi. Inscription gratuite, sans engagement.")
# Offre de lancement terminée : la page doit être régénérée (VERSION + ce script) pour que l'aperçu ne la promette plus.
src = lire("index.html")
remplacements = [
    (r"<title>.*?</title>", f"<title>{e(titre_c)}</title>"),
    (r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{e(desc_c)}">'),
    (r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{e(titre_c)}">'),
    (r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{e(desc_c)}">'),
    (r'<meta property="og:image" content="[^"]*">', f'<meta property="og:image" content="{SITE}/assets/img/partage-cleaner.jpg">\n  <meta property="og:image:width" content="1200">\n  <meta property="og:image:height" content="630">'),
    (r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{SITE}/cleaneur/">'),
    (r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{SITE}/cleaneur/">'),
]
for motif, par in remplacements:
    assert re.search(motif, src), motif
    src = re.sub(motif, lambda m, par=par: par, src, count=1)
src = src.replace("<head>\n", '<head>\n  <base href="/">\n  <script>history.replaceState(null, "", "/" + location.search + (location.hash || "#/devenir-cleaneur"));</script>\n', 1)
ecrire("cleaneur/index.html", src)
plan.append("/cleaneur/")

# ------------------------------------------------------------------ Guide /creer-micro-entreprise/ (01/12/2026, prompt-site-onglet-micro-entreprise.md)
# Même principe que /cleaneur/ : copie de index.html avec ses balises, qui devient « /#/creer-micro-entreprise » à l'ouverture (même module).
titre_m = "Créer sa micro-entreprise de ménage · Guide gratuit · Cleaneroo"
desc_m = ("Les pièces à préparer, les 5 étapes sur le site officiel et la suite : URSSAF, assurance, services à la personne. "
          "Démarche gratuite, en ligne.")
src = lire("index.html")
for motif, par in [
    (r"<title>.*?</title>", f"<title>{e(titre_m)}</title>"),
    (r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{e(desc_m)}">'),
    (r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{e(titre_m)}">'),
    (r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{e(desc_m)}">'),
    (r'<meta property="og:image" content="[^"]*">', f'<meta property="og:image" content="{SITE}/assets/img/partage-cleaner.jpg">'),
    (r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{SITE}/creer-micro-entreprise/">'),
    (r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{SITE}/creer-micro-entreprise/">'),
]:
    assert re.search(motif, src), motif
    src = re.sub(motif, lambda m, par=par: par, src, count=1)
src = src.replace("<head>\n", '<head>\n  <base href="/">\n  <script>history.replaceState(null, "", "/" + location.search + (location.hash || "#/creer-micro-entreprise"));</script>\n', 1)
ecrire("creer-micro-entreprise/index.html", src)
plan.append("/creer-micro-entreprise/")

# ------------------------------------------------------------------ Adresse courte /sans-siret/ (10/12/2026, Michael) : flyers et QR codes.
titre_s = "Pas de SIRET ? Travaillez comme salarié d'un particulier (CESU) · Cleaneroo"
desc_s = ("Sans SIRET, un particulier peut vous employer pour l'entretien de son logement, avec le CESU : salaire, congés payés, "
          "bulletin chaque mois. Simulateur et outils gratuits. Cleaneroo met en relation et n'est jamais employeur.")
src = lire("index.html")
for motif, par in [
    (r"<title>.*?</title>", f"<title>{e(titre_s)}</title>"),
    (r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{e(desc_s)}">'),
    (r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{e(titre_s)}">'),
    (r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{e(desc_s)}">'),
    (r'<meta property="og:image" content="[^"]*">', f'<meta property="og:image" content="{SITE}/assets/img/partage-sans-siret-3.jpg">'),
    (r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{SITE}/sans-siret/">'),
    (r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{SITE}/sans-siret/">'),
]:
    assert re.search(motif, src), motif
    src = re.sub(motif, lambda m, par=par: par, src, count=1)
src = src.replace("<head>\n", '<head>\n  <base href="/">\n  <script>history.replaceState(null, "", "/" + location.search + (location.hash || "#/sans-siret"));</script>\n', 1)
ecrire("sans-siret/index.html", src)
plan.append("/sans-siret/")

# ------------------------------------------------------------------ Adresses courtes à partager (14/12/2026, Vincent) : /reserver/ (clients) et /conciergerie/.
# Un lien « cleaneroo.fr/#/… » montre toujours l'aperçu général ; ces adresses ont leur propre image et leur propre texte.
for chemin_c, route_c, titre_x, desc_x, image_x in [
    ("reserver", "#/reserver", "Cleaneroo · Un intérieur propre, sans y penser",
     "Prix affiché avant de réserver, Cleaners vérifiés, compte rendu photo. Paiement sécurisé à la réservation, versé au Cleaner après votre validation.",
     "partage-client.jpg"),
    ("conciergerie", "#/compte/pro", "Cleaneroo pour les conciergeries · Vos logements prêts entre deux voyageurs",
     "Planning relié à Airbnb et Booking, tous vos logements sur un seul écran, accès, linge et consommables notés. Ménages entre deux voyageurs.",
     "partage-conciergerie.jpg"),
    ("lancement", "#/lancement", "Cleaneroo · En route vers le lancement",
     "De l'idée au lancement : les étapes de Cleaneroo. Inscriptions des Cleaners ouvertes, lancement prévu au printemps 2027.",
     "partage-logo.jpg"),
    # 14/12/2026 (Vincent) : liens envoyés par texto après les appels de prospection, un par profil.
    ("independant", "#/devenir-cleaneur/inscription/independant", "Cleaneroo · Les missions de ménage viennent à vous",
     "Auto-entrepreneurs du ménage : vous recevez les missions près de chez vous, vous acceptez ou refusez. Payé chaque vendredi, factures automatiques. Inscription gratuite, sans engagement.",
     "partage-independant.jpg"),
    ("societe", "#/devenir-cleaneur/inscription/societe", "Cleaneroo · Pilotez vos équipes de nettoyage",
     "Sociétés de nettoyage : des missions en plus pour vos équipes, un back-office de pilotage, un espace par salarié et le suivi de votre chiffre d'affaires. Inscription gratuite, sans engagement.",
     "partage-societe.jpg"),
    ("cesu", "#/devenir-cleaneur/cesu", "Cleaneroo · De nouveaux employeurs près de chez vous",
     "Salarié(e) chez des particuliers : la mise en relation est gratuite pour vous, sans SIRET. Votre salaire est versé par votre employeur, jamais par Cleaneroo.",
     "partage-cesu.jpg"),
]:
    src = lire("index.html")
    for motif, par in [
        (r"<title>.*?</title>", f"<title>{e(titre_x)}</title>"),
        (r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{e(desc_x)}">'),
        (r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{e(titre_x)}">'),
        (r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{e(desc_x)}">'),
        (r'<meta property="og:image" content="[^"]*">', f'<meta property="og:image" content="{SITE}/assets/img/{image_x}">\n  <meta property="og:image:width" content="1200">\n  <meta property="og:image:height" content="630">'),
        (r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{SITE}/{chemin_c}/">'),
        (r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{SITE}/{chemin_c}/">'),
    ]:
        assert re.search(motif, src), motif
        src = re.sub(motif, lambda m, par=par: par, src, count=1)
    src = src.replace("<head>\n", f'<head>\n  <base href="/">\n  <script>history.replaceState(null, "", "/" + location.search + (location.hash || "{route_c}"));</script>\n', 1)
    ecrire(f"{chemin_c}/index.html", src)
    plan.append(f"/{chemin_c}/")

# ------------------------------------------------------------------ Adresse courte /outre-mer/ (12/12/2026, Michael) : 7 territoires d'outre-mer.
titre_o = "Cleaneroo en outre-mer : Guadeloupe, Martinique, Guyane, Réunion, Mayotte, Saint-Barth, Saint-Martin"
desc_o = ("Inscriptions ouvertes dans les 7 territoires d'outre-mer : ménage 100 % digitalisé, Cleaners vérifiés, "
          "hôtels et conciergeries. Cleaneroo met en relation et n'est jamais employeur.")
src = lire("index.html")
for motif, par in [
    (r"<title>.*?</title>", f"<title>{e(titre_o)}</title>"),
    (r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{e(desc_o)}">'),
    (r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{e(titre_o)}">'),
    (r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{e(desc_o)}">'),
    (r'<meta property="og:image" content="[^"]*">', f'<meta property="og:image" content="{SITE}/assets/img/partage-outre-mer.jpg">'),   # 14/12/2026 : image outre-mer
    (r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{SITE}/outre-mer/">'),
    (r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{SITE}/outre-mer/">'),
]:
    assert re.search(motif, src), motif
    src = re.sub(motif, lambda m, par=par: par, src, count=1)
src = src.replace("<head>\n", '<head>\n  <base href="/">\n  <script>history.replaceState(null, "", "/" + location.search + (location.hash || "#/outre-mer"));</script>\n', 1)
ecrire("outre-mer/index.html", src)
plan.append("/outre-mer/")

# Une adresse courte par territoire (12/12/2026) : /guadeloupe/, /saint-barthelemy/…
for tid, tnom, tvilles in [
    ("guadeloupe", "Guadeloupe", "Pointe-à-Pitre, Les Abymes, Baie-Mahault, Le Gosier"),
    ("martinique", "Martinique", "Fort-de-France, Le Lamentin, Schœlcher, Les Trois-Îlets"),
    ("guyane", "Guyane", "Cayenne, Kourou, Matoury, Rémire-Montjoly"),
    ("reunion", "La Réunion", "Saint-Denis, Saint-Pierre, Saint-Paul, Saint-Gilles"),
    ("mayotte", "Mayotte", "Mamoudzou, Koungou, Dzaoudzi, Dembéni"),
    ("saint-barthelemy", "Saint-Barthélemy", "Gustavia, Saint-Jean, Flamands, Lorient"),
    ("saint-martin", "Saint-Martin", "Marigot, Grand-Case, Baie Orientale, Sandy Ground"),
]:
    titre_t = f"Ménage {'à' if tid in ('reunion', 'mayotte', 'saint-barthelemy', 'saint-martin') else 'en'} {tnom} : Cleaneroo, inscriptions ouvertes"
    # 26/12/2026 (Vincent) : « avec ou sans SIRET » seulement là où la fiche du territoire le permet (pas Mayotte, Saint-Martin, Saint-Barthélemy).
    siret_t = "" if tid in ("mayotte", "saint-barthelemy", "saint-martin") else " avec ou sans SIRET"
    desc_t = (f"Cleaneroo arrive {'à' if tid in ('reunion', 'mayotte', 'saint-barthelemy', 'saint-martin') else 'en'} {tnom} ({tvilles}) : ménage 100 % digitalisé, Cleaners vérifiés{siret_t}, "
              "heure locale et règles du territoire appliquées. Cleaneroo met en relation et n'est jamais employeur.")
    src = lire("index.html")
    for motif, par in [
        (r"<title>.*?</title>", f"<title>{e(titre_t)}</title>"),
        (r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{e(desc_t)}">'),
        (r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{e(titre_t)}">'),
        (r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{e(desc_t)}">'),
        (r'<meta property="og:image" content="[^"]*">', f'<meta property="og:image" content="{SITE}/assets/img/partage-outre-mer.jpg">'),   # 14/12/2026 : image outre-mer
        (r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{SITE}/{tid}/">'),
        (r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{SITE}/{tid}/">'),
    ]:
        src = re.sub(motif, lambda m, par=par: par, src, count=1)
    src = src.replace("<head>\n", f'<head>\n  <base href="/">\n  <script>history.replaceState(null, "", "/" + location.search + (location.hash || "#/outre-mer/{tid}"));</script>\n', 1)
    ecrire(f"{tid}/index.html", src)
    plan.append(f"/{tid}/")

# Recrutement des Cleaners (26/12/2026) : une adresse par île (/recrutement-guadeloupe/) avec sa propre image d'aperçu, et /ambassadeur/.
# location.search est gardé : ?via=facebook (publicité) et ?parrain=CODE (parrain) sont lus par parrainage.js.
_en = {"guadeloupe": "en Guadeloupe", "martinique": "en Martinique", "guyane": "en Guyane", "reunion": "à La Réunion", "mayotte": "à Mayotte",
       "saint-barthelemy": "à Saint-Barthélemy", "saint-martin": "à Saint-Martin"}
for chemin_r, route_r, titre_r, desc_r, image_r in [(f"recrutement-{k}", f"#/recrutement/{k}", f"Devenez Cleaner {v} · Cleaneroo",
        f"Cleaneroo recherche des Cleaners indépendants {v}. Inscription gratuite et sans engagement, vous acceptez ou refusez chaque mission. Réservations bientôt ouvertes.",
        f"recrutement/partage-{k}.jpg") for k, v in _en.items()] + [("ambassadeur", "#/ambassadeur", "Ambassadeur · Cleaneroo",
        "Vous connaissez de bons professionnels du ménage ? Recommandez-leur Cleaneroo. Aucune obligation, aucune exclusivité.", "partage-cleaner.jpg")]:
    src = lire("index.html")
    for motif, par in [
        (r"<title>.*?</title>", f"<title>{e(titre_r)}</title>"),
        (r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{e(desc_r)}">'),
        (r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{e(titre_r)}">'),
        (r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{e(desc_r)}">'),
        (r'<meta property="og:image" content="[^"]*">', f'<meta property="og:image" content="{SITE}/assets/img/{image_r}">\n  <meta property="og:image:width" content="1200">\n  <meta property="og:image:height" content="630">'),
        (r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{SITE}/{chemin_r}/">'),
        (r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{SITE}/{chemin_r}/">'),
    ]:
        assert re.search(motif, src), motif
        src = re.sub(motif, lambda m, par=par: par, src, count=1)
    src = src.replace("<head>\n", f'<head>\n  <base href="/">\n  <script>history.replaceState(null, "", "/" + location.search + (location.hash || "{route_r}"));</script>\n', 1)
    ecrire(f"{chemin_r}/index.html", src)
    if chemin_r != "ambassadeur": plan.append(f"/{chemin_r}/")   # le programme s'ajoutera au plan du site une fois sa base installée

# Pages des lieux d'exception (12/12/2026, grand chantier, partie 4.2.9) : /menage-meribel/, /menage-cannes/… Même liste que assets/js/lieux.js.
_lieux = re.findall(r'\["([a-z-]+)", "([^"]+)", "(\d{5})", "(station|littoral|ville)"(?:, \["([^"]+)", "([^"]+)"\])?\]', lire("assets/js/lieux.js"))
# Image d'aperçu par famille (14/12/2026) : stations et littoral garderont le logo jusqu'à leurs images (prompts donnés à Vincent).
IMAGE_LIEU = {"station": "partage-station.jpg", "littoral": "partage-littoral.jpg", "ville": "partage-client.jpg"}
assert len(_lieux) >= 20, "liste des lieux d'exception illisible"
for lslug, lnom, lcp, lgenre, lprep, lnomfr in _lieux:
    phrase = f"{lprep} {lnomfr}" if lprep else f"Ménage à {lnom}"
    quoi = {"station": "chalets et appartements entre deux semaines", "littoral": "villas, locations de vacances et bateaux",
            "ville": "maisons, appartements et locations d'exception"}[lgenre]
    titre_l = f"{phrase} : Cleaners vérifiés, prix transparents · Cleaneroo"
    desc_l = (f"{phrase} ({lcp}) : {quoi}. Cleaners vérifiés, réservés et payés en ligne, photos avant et après, le même prix pour tous. "
              "Inscriptions ouvertes. Cleaneroo met en relation et n'est jamais employeur.")
    src = lire("index.html")
    for motif, par in [
        (r"<title>.*?</title>", f"<title>{e(titre_l)}</title>"),
        (r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{e(desc_l)}">'),
        (r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{e(titre_l)}">'),
        (r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{e(desc_l)}">'),
        (r'<meta property="og:image" content="[^"]*">', f'<meta property="og:image" content="{SITE}/assets/img/{IMAGE_LIEU[lgenre]}">'),   # 14/12/2026 : image par famille de lieux
        (r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{SITE}/menage-{lslug}/">'),
        (r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{SITE}/menage-{lslug}/">'),
    ]:
        src = re.sub(motif, lambda m, par=par: par, src, count=1)
    src = src.replace("<head>\n", f'<head>\n  <base href="/">\n  <script>history.replaceState(null, "", "/" + location.search + (location.hash || "#/lieu/{lslug}"));</script>\n', 1)
    ecrire(f"menage-{lslug}/index.html", src)
    plan.append(f"/menage-{lslug}/")

# ------------------------------------------------------------------ Adresse courte /visite/ (10/12/2026) : visite guidée à partager (données fictives, pas indexée).
ecrire("visite/index.html", '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow">'
       '<title>Visite guidée · Cleaneroo</title><meta http-equiv="refresh" content="0; url=/demo.html?visite=1">'
       '<script>location.replace("/demo.html?visite=1")</script></head><body><a href="/demo.html?visite=1">Visite guidée de Cleaneroo</a></body></html>\n')

# ------------------------------------------------------------------ Comparatifs (faits vérifiables uniquement : cases concurrent à remplir après contrôle)
for c in CONCURRENTS:
    # 20/11/2026 (audit) : une page comparative n'est publiée que si les faits du concurrent sont vérifiés et sourcés.
    if not c["verifie"]:
        continue
    date = e(c["date"]) or A_VERIFIER
    source = f'<a href="{e(c["source"])}" rel="nofollow noopener" target="_blank">{e(c["source"])}</a>' if c["source"] else A_VERIFIER
    lignes = "".join(
        f'<tr><th scope="row">{e(k)}</th><td{" data-prestations" if v is None else ""}>{"" if v is None else e(v)}</td><td class="a-verifier">{A_VERIFIER}</td></tr>'
        for k, v in CRITERES)
    corps = f"""  <section class="fond-cleaneroo heros-page">
    <div class="aurore" aria-hidden="true"><i></i><i></i></div>
    <div class="conteneur">
      <span class="surtitre-heros"><i></i>Comparatif</span>
      <h1>Cleaneroo et {e(c["nom"])} : comparatif</h1>
      <p class="sous">Des critères factuels, sur des services comparables.</p>
    </div>
  </section>
  <section class="bloc"><div class="conteneur">
    <p class="note"><span>Comparaison établie à partir des informations publiques au <b>{date}</b>. Signalez-nous toute erreur : nous corrigerons.</span></p>
    <div class="table-comparatif"><table>
      <thead><tr><th scope="col">Critère</th><th scope="col">Cleaneroo</th><th scope="col">{e(c["nom"])}</th></tr></thead>
      <tbody>{lignes}</tbody>
    </table></div>
    <p class="petit">Source {e(c["nom"])} : {source}</p>
    <p class="petit">La colonne Cleaneroo décrit le service à l'ouverture des réservations.</p>
  </div></section>"""
    chemin = f"/comparatif/{c['slug']}/"
    ecrire(chemin.strip("/") + "/index.html", gabarit(chemin, f"Cleaneroo et {c['nom']} : comparatif · Cleaneroo",
        f"Comparatif factuel entre Cleaneroo et {c['nom']} : prestations, public, paiement, crédit d'impôt, preuves photo, suivi, vérification des intervenants.",
        corps, indexer=c["verifie"]))
    if c["verifie"]: plan.append(chemin)

# ------------------------------------------------------------------ Plan du site et robots.txt
ecrire("sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
       + "".join(f"  <url><loc>{SITE}{p}</loc><lastmod>{DATE_PLAN}</lastmod><changefreq>{'weekly' if p == '/' else 'monthly'}</changefreq>"
                 f"<priority>{'1.0' if p == '/' else '0.8'}</priority></url>\n" for p in plan) + "</urlset>\n")
ecrire("robots.txt", f"User-agent: *\nAllow: /\nDisallow: /gestion.html\nDisallow: /tests.html\nDisallow: /demo.html\n\nSitemap: {SITE}/sitemap.xml\n")

# ------------------------------------------------------------------ Traductions des textes locaux (traductions.js depuis le lot 9)
def q(x): return json.dumps(x, ensure_ascii=False)
p = "assets/js/traductions.js"; s = lire(p)
bloc = "  // <villes-textes> (généré par outils/generer_pages.py depuis villes.js)\n" + "".join(
    f"  [{q(v['texte'][0])}, {q(v['texte'][1])}, {q(v['texte'][2])}, {q(v['texte'][3])}],\n" for v in VILLES) + "  // </villes-textes>\n"
if "// <villes-textes>" in s: s = re.sub(r"  // <villes-textes>.*?// </villes-textes>\n", lambda m: bloc, s, flags=re.S)
else: s = s.replace("  // <rubriques-textes> (généré)", bloc + "  // <rubriques-textes> (généré)", 1)
ecrire(p, s)
print(f"Version {VERSION} · {len(VILLES)} villes · {len(CONCURRENTS)} comparatifs · {len(plan)} adresses dans sitemap.xml")

# ------------------------------------------------------------------ Catalogue lu par Cleaneroo AI (assets/catalogue-ia.json, 26/11/2026)
import subprocess
subprocess.run(["node", "outils/generer_catalogue_ia.mjs"], check=True)
