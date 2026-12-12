#!/usr/bin/env python3
"""Lance tous les tests du site (tests.html) dans un navigateur sans écran et rend un code d'erreur s'il y a un échec.

Utilisé par le robot GitHub « Tests du site » (.github/workflows/tests.yml) à chaque envoi, et utilisable à la main :
    python3 outils/lancer_tests.py
Sans réseau, la bibliothèque Supabase (cdn.jsdelivr.net) est remplacée par outils/controle_stub_supabase.js, comme pour le
contrôle des écrans ; les autres adresses extérieures sont refusées (les tests n'en ont pas besoin).
"""
import asyncio, functools, http.server, os, socketserver, sys, threading

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STUB = os.path.join(RACINE, "outils", "controle_stub_supabase.js")


def serveur():
    class Silencieux(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    gestion = functools.partial(Silencieux, directory=RACINE)
    socketserver.TCPServer.allow_reuse_address = True
    s = socketserver.ThreadingTCPServer(("127.0.0.1", 0), gestion)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s, s.server_address[1]


async def main():
    from playwright.async_api import async_playwright
    s, port = serveur()
    chrome = os.environ.get("CHROME")
    async with async_playwright() as p:
        b = await p.chromium.launch(**({"executable_path": chrome} if chrome else {}))
        ctx = await b.new_context()

        async def routeur(r):
            u = r.request.url
            if u.startswith(f"http://127.0.0.1:{port}/"):
                return await r.continue_()
            if "cdn.jsdelivr.net" in u:
                return await r.fulfill(path=STUB, content_type="text/javascript")
            return await r.abort()

        await ctx.route("**/*", routeur)
        pg = await ctx.new_page()
        erreurs = []
        pg.on("pageerror", lambda e: erreurs.append(str(e)[:300]))
        await pg.goto(f"http://127.0.0.1:{port}/tests.html")
        bilan = ""
        for _ in range(120):   # jusqu'à 60 s
            bilan = (await pg.inner_text("#bilan")).strip()
            if "sur" in bilan and "réussis" in bilan:
                break
            await pg.wait_for_timeout(500)
        echecs = [x for x in (await pg.inner_text("#liste")).split("\n") if x.startswith("✗")]
        await b.close()
    s.shutdown()
    print(bilan or "Les tests ne se sont pas terminés.")
    for e in echecs[:50]:
        print(e)
    for e in erreurs[:10]:
        print("Erreur de la page :", e)
    import re
    m = re.match(r"(\d+) tests sur (\d+)", bilan)
    ok = bool(m) and m.group(1) == m.group(2) and not echecs
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    asyncio.run(main())
