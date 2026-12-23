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
import argparse, asyncio, json, os, socket, struct, subprocess, sys, time, urllib.parse, urllib.request, zlib
from datetime import datetime, timezone

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOSSIER = os.path.join(RACINE, "assets", "data", "controle")


# ------------------------------------------------------------------ Cartes sans réseau (11/12/2026, Michael : « régler le problème des fonds de cartes »)
# Le robot de nuit n'a pas accès aux fonds de carte (OpenFreeMap, OpenStreetMap), à Leaflet (cdnjs) ni aux adresses de l'IGN (data.geopf.fr).
# Si un de ces services ne répond pas, il est remplacé pendant le contrôle : Leaflet récupéré par npm (autorisé), fond de carte uni,
# adresses fictives (Fréjus). Les cartes s'affichent alors avec leurs boutons, épingles et bulles : mise en page et traductions contrôlées.
# Si le réseau les autorise un jour, les vrais services sont utilisés automatiquement.
CACHE = os.path.join(os.path.expanduser("~"), ".cache", "cleaneroo-controle")
SERVICES_CARTE = {"tuiles": "https://tiles.openfreemap.org/planet", "osm": "https://tile.openstreetmap.org/5/16/11.png",
                  "leaflet": "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js",
                  "adresses": "https://data.geopf.fr/geocodage/search?q=Frejus&limit=1"}


def joignable(url):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "cleaneroo-controle"}), timeout=8) as r:
            return r.status < 400
    except Exception:
        return False


def leaflet_local():
    d = os.path.join(CACHE, "node_modules", "leaflet", "dist")
    if not os.path.exists(os.path.join(d, "leaflet.js")):
        try:
            subprocess.run(["npm", "install", "leaflet@1.9.4", "--no-save", "--silent", "--prefix", CACHE], check=True, timeout=240,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except Exception:
            return None
    return d if os.path.exists(os.path.join(d, "leaflet.js")) else None


def tuile_png(couleur=(0xEE, 0xF4, 0xF3)):
    """Tuile 256 × 256 unie (couleur du fond de carte client)."""
    ligne = b"\x00" + bytes(couleur) * 256
    bloc = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n" + bloc(b"IHDR", struct.pack(">IIBBBBB", 256, 256, 8, 2, 0, 0, 0))
            + bloc(b"IDAT", zlib.compress(ligne * 256, 9)) + bloc(b"IEND", b""))


# Centres approximatifs des communes des données fictives de la démo (demo.js), pour le géocodage fictif.
COMMUNES_FICTIVES = {"05000": ("Gap", 44.5594, 6.0786), "05170": ("Orcières", 44.6857, 6.3264), "05160": ("Savines-le-Lac", 44.5265, 6.4041),
                     "05200": ("Embrun", 44.5640, 6.4950), "05100": ("Briançon", 44.8986, 6.6436), "83600": ("Fréjus", 43.4331, 6.7370)}


def adresse_fictive(url):
    q = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
    cp = (q.get("postcode") or ["83600"])[0]
    municipalite = (q.get("type") or [""])[0] == "municipality"
    # Adresse placée dans la bonne commune quand son code postal est connu (23/12/2026 : les chambres de Gap posées à Fréjus élargissaient
    # la carte des biens et faisaient se chevaucher les épingles des Alpes ; fausse alerte propre au robot). Sinon Fréjus.
    ville, lat, lon = COMMUNES_FICTIVES.get(cp, ("Fréjus", 43.4331, 6.7370))
    try:
        lat, lon = float(q["lat"][0]), float(q["lon"][0])
    except (KeyError, ValueError):
        pass
    prop = {"label": f"12 rue Jean Jaurès {cp} {ville}", "name": ville if municipalite else "12 rue Jean Jaurès", "postcode": cp,
            "city": ville, "citycode": "83061", "type": "municipality" if municipalite else "housenumber", "score": 0.9,
            "context": "83, Var, Provence-Alpes-Côte d'Azur"}
    return json.dumps({"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
                                                                  "properties": prop}]})


async def remplacer_cartes(ctx):
    """Installe les remplaçants des services de carte injoignables ; renvoie la liste de ce qui a été remplacé."""
    remplaces = []
    if not joignable(SERVICES_CARTE["tuiles"]):
        tilejson = json.dumps({"tilejson": "3.0.0", "tiles": ["https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf"], "minzoom": 0, "maxzoom": 14,
                               "vector_layers": []})
        async def tuiles(r):
            u = r.request.url
            if u.rstrip("/").endswith("/planet"):
                await r.fulfill(body=tilejson, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"})
            else:   # tuile ou police : vide (204), MapLibre affiche le fond uni de Cleaneroo
                await r.fulfill(status=204, headers={"Access-Control-Allow-Origin": "*"})
        await ctx.route("**/tiles.openfreemap.org/**", tuiles); remplaces.append("fonds de carte OpenFreeMap")
    if not joignable(SERVICES_CARTE["osm"]):
        png = tuile_png()
        await ctx.route("**/tile.openstreetmap.org/**", lambda r: r.fulfill(body=png, content_type="image/png")); remplaces.append("fonds OpenStreetMap")
    if not joignable(SERVICES_CARTE["leaflet"]):
        d = leaflet_local()
        if d:
            async def leaflet(r):
                nom = urllib.parse.urlparse(r.request.url).path.split("/leaflet/1.9.4/", 1)[-1].replace(".min.", ".")
                f = os.path.normpath(os.path.join(d, nom))
                if f.startswith(d) and os.path.isfile(f):
                    await r.fulfill(path=f)
                else:
                    await r.fulfill(status=404)
            await ctx.route("**/cdnjs.cloudflare.com/ajax/libs/leaflet/**", leaflet); remplaces.append("Leaflet")
    if not joignable(SERVICES_CARTE["adresses"]):
        await ctx.route("**/data.geopf.fr/geocodage/**", lambda r: r.fulfill(body=adresse_fictive(r.request.url), content_type="application/json",
                                                                          headers={"Access-Control-Allow-Origin": "*"}))
        remplaces.append("adresses IGN")
    return remplaces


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
        cartes = await remplacer_cartes(ctx)
        pg = await ctx.new_page(); pg.set_default_timeout(0)
        await pg.goto(f"http://127.0.0.1:{port}/demo.html?visite=1"); await pg.wait_for_timeout(1500)
        rep = await pg.evaluate("""async ([langues, appareils]) => {
          sessionStorage.removeItem('cleaneroo-demo-resa');
          const m = await import('/assets/js/demo-controle.js'), e = await import('/assets/js/demo-ecrans.js');
          const r = await m.lancerControle({ espaces: e.ESPACES_DEMO.map(x => x.type), langues: langues || m.LANGUES_CONTROLE,
            appareils: appareils || Object.keys(e.APPAREILS), situation: 'actif', paralleles: 4 });
          const res = m.resumeRapport(r); r.resultats = r.resultats.filter(x => x.problemes.length); r.resume = res; return r; }""", [langues, appareils])
        await b.close()
        rep["cartesRemplacees"] = cartes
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
                 "parEspace": par_espace, "duree": rep.get("duree"), "complet": rep.get("complet"), "corrections": o.corrections,
                 "cartesRemplacees": rep.get("cartesRemplacees", [])})
    hist = hist[-90:]
    with open(chemin, "w", encoding="utf-8") as f:
        json.dump(hist, f, ensure_ascii=False, indent=1)
    print(f"{r['controles']} écrans contrôlés, {r['problemes']} problème(s), {r['sains']} sans problème.")
    if rep.get("cartesRemplacees"):
        print("Services de carte injoignables, remplacés pendant le contrôle : " + ", ".join(rep["cartesRemplacees"]) + ".")
    for x in rep["resultats"]:
        for p in x["problemes"]:
            print(f"- {x['espace']} · {x['ecran']} · {x['langue']} · {x['appareil']} · {p['type']} · {p['detail']} · {p['selecteur']}")


if __name__ == "__main__":
    main()
