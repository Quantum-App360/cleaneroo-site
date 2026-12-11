#!/usr/bin/env python3
"""Vérification préventive des traductions (apprentissage du robot, 11/12/2026, Michael).

Leçon tirée des contrôles : le défaut le plus fréquent est un texte affiché sans traduction. Ce script relit tous les
tr("…") écrits en clair dans assets/js et signale ceux qui n'ont pas leur ligne dans assets/js/traductions.js (4 langues),
même sur des écrans que le contrôle visuel n'ouvre pas. Sortie : liste de textes à vérifier (indice, pas verdict).
Usage : python3 outils/verifier_traductions.py [--json]
"""
import json, re, sys, pathlib

RACINE = pathlib.Path(__file__).resolve().parent.parent
JS = RACINE / "assets" / "js"
trad = (JS / "traductions.js").read_text(encoding="utf-8")
connus = set()
for m in re.finditer(r'^\s*\[("(?:[^"\\]|\\.)*")\s*,', trad, re.M):
    try: connus.add(json.loads(m.group(1)))
    except Exception: pass

# Fichiers en français seulement (back-office, outils internes) : pas de tr() attendu.
IGNORES = {"traductions.js"}
manquants = {}
for f in sorted(JS.glob("*.js")):
    if f.name in IGNORES: continue
    src = f.read_text(encoding="utf-8")
    for m in re.finditer(r'\btr\("((?:[^"\\]|\\.)*)"\)', src):
        try: t = json.loads('"' + m.group(1) + '"')
        except Exception: continue
        t = t.strip()
        if t and t not in connus and not any(len(k) >= 8 and k in t for k in ()):
            manquants.setdefault(t, set()).add(f.name)

if "--json" in sys.argv:
    print(json.dumps([{"texte": t, "fichiers": sorted(v)} for t, v in sorted(manquants.items())], ensure_ascii=False, indent=1))
else:
    for t, v in sorted(manquants.items()):
        print(f"- {t}  ({', '.join(sorted(v))})")
    print(f"{len(manquants)} texte(s) à vérifier (peut-être traduits par morceaux de phrase).")
# Indice, pas verdict : langue.js traduit aussi par motifs et par morceaux de phrase. Le robot vérifie chaque texte à l'écran
# (contrôle visuel ou démo) avant d'ajouter une traduction ; il n'en ajoute jamais une qui existe déjà sous une autre forme.
sys.exit(0)
