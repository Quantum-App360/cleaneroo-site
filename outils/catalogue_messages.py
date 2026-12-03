# Catalogue des messages automatiques (démo, partie 2, 3 décembre 2026).
# Lu par le pilote de démo (/demo.html) : notifications, rappels et e-mails que reçoit chaque espace, tirés des VRAIS modèles :
#   - notifications : chaque appel à public.notifier(…) des fichiers outils/*.sql (titre et texte tels qu'écrits, les parties
#     variables remplacées par un exemple fictif : prénom, ville, heure, montant) ;
#   - e-mails : modèles Supabase de outils/emails/*.html, et e-mail de la liste d'attente (supabase/functions/attente), en 4 langues.
# Aucun texte n'est inventé ici. Appelé par outils/generer_pages.py ; utilisable seul : python3 outils/catalogue_messages.py
import glob, json, os, re, shutil, subprocess

EXEMPLES = [("hh24", "10 h 00"), ("dd/mm/yyyy", "04/12/2026"), ("mm/yyyy", "11/2026"), ("dd/mm", "04/12"), ("fm9", "65,00"),
            ("prenom", "Inès"), ("ville", "Gap"), ("code_postal", "05000"), ("reference", "DEMO-101"), ("libelle", "Ménage du logement"),
            ("retard", "15"), ("minutes", "15"), ("km", "12"), ("note", "5"), ("filleul", "3"), ("montant", "65,00 €"), ("_c", "65,00 €"),
            ("heure", "10 h 00"), ("nom", "Démo"), ("jours", "7"), ("km", "12"), ("nb", "3")]

def chaines(expr):
    """Morceaux d'une expression SQL : ('lit', texte) pour une chaîne '…' de premier niveau, ('var', code) pour le reste (séparé par ||)."""
    morceaux, i, courant, prof = [], 0, "", 0
    while i < len(expr):
        c = expr[i]
        if c == "'":
            j, s = i + 1, ""
            while j < len(expr):
                if expr[j] == "'" and j + 1 < len(expr) and expr[j + 1] == "'": s += "'"; j += 2; continue
                if expr[j] == "'": break
                s += expr[j]; j += 1
            if prof > 0: courant += expr[i:j + 1]; i = j + 1; continue
            if courant.strip(): morceaux.append(("var", courant.strip())); courant = ""
            morceaux.append(("lit", s)); i = j + 1; continue
        if c == "(": prof += 1
        if c == ")": prof -= 1
        if prof == 0 and expr.startswith("||", i):
            if courant.strip(): morceaux.append(("var", courant.strip()))
            courant = ""; i += 2; continue
        courant += c; i += 1
    if courant.strip(): morceaux.append(("var", courant.strip()))
    return morceaux

def exemple(code):
    c = code.lower() + " "
    f = re.match(r"(?is)^format\(\s*'((?:[^']|'')*)'\s*,(.*)\)$", code.strip())
    if f:   # format('… %s …', a, b) : le texte fixe, chaque %s remplacé par l'exemple de son argument
        args = arguments("(" + f.group(2) + ")", 0) or []
        t = f.group(1).replace("''", "'")
        for a in args: t = t.replace("%s", exemple(a), 1)
        return t.replace("%s", "…")
    if code.strip() == "h": return "10 h 00"
    for cle, v in EXEMPLES:
        if cle in c: return v
    return "…"

def rendre(expr):
    """Texte tel que reçu, avec un exemple à la place de chaque partie variable. None si rien de fixe (texte entièrement variable)."""
    expr = expr.strip()
    if re.match(r"(?is)^case\b", expr):   # niveau ou texte choisi par un CASE : on garde la première branche
        m = re.search(r"(?is)then\s+('(?:[^']|'')*')", expr)
        return rendre(m.group(1)) if m else None
    if re.match(r"(?is)^format\(", expr): return re.sub(r"\s+", " ", exemple(expr)).strip()
    m = chaines(expr)
    if not any(k == "lit" for k, _ in m): return None
    out = "".join(v if k == "lit" else exemple(v) for k, v in m)
    return re.sub(r"\s+", " ", out).strip()

def arguments(s, debut):
    """Arguments de premier niveau de l'appel dont la parenthèse ouvrante est en s[debut]."""
    prof, i, courant, args = 0, debut, "", []
    while i < len(s):
        c = s[i]
        if c == "'":
            j = i + 1
            while j < len(s):
                if s[j] == "'" and j + 1 < len(s) and s[j + 1] == "'": j += 2; continue
                if s[j] == "'": break
                j += 1
            courant += s[i:j + 1]; i = j + 1; continue
        if c == "(":
            prof += 1
            if prof > 1: courant += c
        elif c == ")":
            prof -= 1
            if prof == 0: args.append(courant.strip()); return args
            courant += c
        elif c == "," and prof == 1: args.append(courant.strip()); courant = ""
        else: courant += c
        i += 1
    return None

def notifications():
    vues, liste = set(), []
    for chemin in sorted(glob.glob("outils/*.sql")):
        s = open(chemin, encoding="utf-8").read()
        s_sans_commentaires = re.sub(r"--[^\n]*", lambda m: " " * len(m.group(0)), s)
        for m in re.finditer(r"(?<![\w.])(?:public\.)?notifier\s*\(", s_sans_commentaires):
            avant = s_sans_commentaires[:m.start()]
            if re.search(r"function\s+(public\.)?$", avant.rstrip()[-40:] + " ") or avant.rstrip().lower().endswith("function public.") : continue
            a = arguments(s_sans_commentaires, m.end() - 1)
            if not a or len(a) < 6: continue
            titre, texte = rendre(a[4]), rendre(a[5]) if len(a) > 5 else ""
            fixe = "".join(v for k, v in chaines(a[4]) if k == "lit") if not re.match(r"(?is)^(case|format)\b", a[4].strip()) else titre
            if not titre or len(re.findall(r"[A-Za-zÀ-ÿ]", fixe)) < 5: continue
            espace = rendre(a[1]) or "variable"
            if espace not in ("client", "cleaneur"): espace = "variable"
            if re.match(r"^\s*a\.id\s*$", a[0]): espace = "admin"   # alertes envoyées aux administrateurs (boucle sur les profils admin)
            f = re.findall(r"(?i)create\s+or\s+replace\s+function\s+(?:public\.)?(\w+)", avant)
            fonction = f[-1] if f else ""
            debut_fonction = max(avant.lower().rfind("create or replace function"), 0)
            corps = avant[debut_fonction:]
            w = list(re.finditer(r"(?i)when\s+'([A-Z_]+)'\s+then", corps))
            moments = [w[-1].group(1)] if w and not re.search(r"(?i)end\s+case|\bif\b", corps[w[-1].end():]) else []
            cle = (espace, titre, texte)
            if cle in vues: continue
            vues.add(cle)
            liste.append({"id": f"n{len(liste) + 1}", "source": chemin, "fonction": fonction, "moment": moments[-1] if moments and fonction == "notifier_etape" else "",
                          "espace": espace, "type": rendre(a[2]) or "info", "niveau": rendre(a[3]) or "standard", "titre": titre, "texte": texte or ""})
    return liste

def emails():
    liste = []
    for fichier, sujet in [("confirmer-inscription.html", "Confirmez votre adresse e-mail · Cleaneroo"), ("reinitialiser-mot-de-passe.html", "Votre nouveau mot de passe · Cleaneroo")]:
        if os.path.exists(f"outils/emails/{fichier}"):
            liste.append({"id": fichier.replace(".html", ""), "espace": "tous", "moment": "Inscription" if "inscription" in fichier else "Mot de passe oublié",
                          "source": f"outils/emails/{fichier}", "fichier": f"/outils/emails/{fichier}", "langues": {"fr": {"sujet": sujet}}})
    # Liste d'attente : les 4 langues de supabase/functions/attente/index.ts, évaluées avec un exemple fictif (Node, s'il est installé).
    src = "supabase/functions/attente/index.ts"
    if os.path.exists(src) and shutil.which("node"):
        s = open(src, encoding="utf-8").read()
        m = re.search(r"const TEXTES.*?=\s*(\{\s*\n\s*fr:.*?\n\});", s, re.S)
        if m:
            code = ("const TEXTES = " + m.group(1) + ";\nconst v = { prenom: 'Camille', ville: 'Gap', libelle: 'Ménage du logement', fin: 'vendredi 5 décembre à 10:00' };\n"
                    "console.log(JSON.stringify(Object.fromEntries(Object.entries(TEXTES).map(([k, f]) => [k, f(v)]))));")
            try:
                r = subprocess.run(["node", "-e", code], capture_output=True, text=True, timeout=20, check=True)
                liste.append({"id": "liste-attente", "espace": "client", "moment": "Liste d'attente : un Cleaner arrive dans la ville", "source": src, "langues": json.loads(r.stdout)})
            except Exception as e:
                print("catalogue des messages : e-mail de la liste d'attente non lu", e)
    return liste

def generer(sortie="assets/messages-auto.json"):
    data = {"notifications": notifications(), "emails": emails()}
    if not data["notifications"]: return
    texte = json.dumps(data, ensure_ascii=False, indent=1) + "\n"
    if not os.path.exists(sortie) or open(sortie, encoding="utf-8").read() != texte:
        open(sortie, "w", encoding="utf-8").write(texte)

if __name__ == "__main__":
    generer()
    d = json.load(open("assets/messages-auto.json", encoding="utf-8"))
    print(len(d["notifications"]), "notifications,", len(d["emails"]), "e-mails")
