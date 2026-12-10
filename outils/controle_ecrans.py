#!/usr/bin/env python3
"""Contrôle automatique des écrans (10/12/2026, Michael : « que le robot lance une analyse régulière »).

Lance le robot de la démo (assets/js/demo-controle.js) sur une copie locale du site, en mode démo (données fictives),
dans un Chromium sans écran : 7 espaces × tous leurs écrans × 4 langues × 3 appareils.
Écrit :
  assets/data/controle/dernier.json     le dernier rapport complet (seulement les écrans avec un problème)
  assets/data/controle/historique.json  un résumé par contrôle (les 90 derniers), lu par le back-office « Contrôle automatique »
Option --corrections "texte" (plusieurs fois) : ce que la tâche planifiée a corrigé, ajouté au résumé du contrôle.
Usage : python3 outils/controle_ecrans.py [--langues fr,en] [--appareils telephone] [--corrections "…"]
Ne modifie aucun écran : il relève seulement. Les corrections sont faites par la tâche planifiée (voir outils/TACHE_CONTROLE.md).
"""
import argparse, asyncio, json, os, socket, subprocess, sys, time
from datetime import datetime, timezone

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOSSIER = os.path.join(RACINE, "assets", "data", "controle")


def port_libre():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p


async def lancer(port, langues, appareils):
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        ctx = await b.new_context(viewport={"width": 1400, "height": 900})
        # Supabase n'est pas utilisé en démo : la bibliothèque est remplacée par un module vide si le réseau la refuse.
        stub = os.path.join(os.path.dirname(os.path.abspath(__file__)), "controle_stub_supabase.js")
        await ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(path=stub, content_type="text/javascript"))
        pg = await ctx.new_page(); pg.set_default_timeout(0)
        await pg.goto(f"http://127.0.0.1:{port}/demo.html?visite=1"); await pg.wait_for_timeout(1500)
        rep = await pg.evaluate("""async ([langues, appareils]) => {
          sessionStorage.removeItem('cleaneroo-demo-resa');
          const m = await import('/assets/js/demo-controle.js'), e = await import('/assets/js/demo-ecrans.js');
          const r = await m.lancerControle({ espaces: e.ESPACES_DEMO.map(x => x.type), langues: langues || m.LANGUES_CONTROLE,
            appareils: appareils || Object.keys(e.APPAREILS), situation: 'actif', paralleles: 4 });
          const res = m.resumeRapport(r); r.resultats = r.resultats.filter(x => x.problemes.length); r.resume = res; return r; }""", [langues, appareils])
        await b.close()
        return rep


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--langues"); a.add_argument("--appareils"); a.add_argument("--corrections", action="append", default=[])
    o = a.parse_args()
    port = port_libre()
    serveur = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"], cwd=RACINE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        time.sleep(1.2)
        rep = asyncio.run(lancer(port, o.langues.split(",") if o.langues else None, o.appareils.split(",") if o.appareils else None))
    finally:
        serveur.terminate()
    os.makedirs(DOSSIER, exist_ok=True)
    rep["date"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    with open(os.path.join(DOSSIER, "dernier.json"), "w", encoding="utf-8") as f:
        json.dump(rep, f, ensure_ascii=False, separators=(",", ":"))
    chemin = os.path.join(DOSSIER, "historique.json")
    try:
        hist = json.load(open(chemin, encoding="utf-8"))
    except (OSError, ValueError):
        hist = []
    r = rep["resume"]
    par_espace = {}
    for x in rep["resultats"]:
        par_espace[x["espace"]] = par_espace.get(x["espace"], 0) + len(x["problemes"])
    hist.append({"date": rep["date"], "controles": r["controles"], "problemes": r["problemes"], "sains": r["sains"], "parType": r["parType"],
                 "parEspace": par_espace, "duree": rep.get("duree"), "complet": rep.get("complet"), "corrections": o.corrections})
    hist = hist[-90:]
    with open(chemin, "w", encoding="utf-8") as f:
        json.dump(hist, f, ensure_ascii=False, indent=1)
    print(f"{r['controles']} écrans contrôlés, {r['problemes']} problème(s), {r['sains']} sans problème.")
    for x in rep["resultats"]:
        for p in x["problemes"]:
            print(f"- {x['espace']} · {x['ecran']} · {x['langue']} · {x['appareil']} · {p['type']} · {p['detail']} · {p['selecteur']}")


if __name__ == "__main__":
    main()
