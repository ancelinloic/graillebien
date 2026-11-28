"""Recettes de départ + filtres, en navigateur. Lancer : python3 tests/e2e_pack.py"""
import http.server, os, socketserver, threading
from playwright.sync_api import sync_playwright

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SORTIE = os.environ.get("SORTIE", "/tmp/e2e"); os.makedirs(SORTIE, exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=RACINE, **k)
    def log_message(s, *a): pass
srv = socketserver.TCPServer(("127.0.0.1", 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{srv.server_address[1]}/"
erreurs = []
def ok(c, m):
    print(("OK   " if c else "ECHEC"), m)
    if not c: erreurs.append(m)

with sync_playwright() as p:
    nav = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = nav.new_context(viewport={"width": 390, "height": 800}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="fr-FR")
    page = ctx.new_page(); logs = []
    page.on("pageerror", lambda e: logs.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.goto(URL)
    page.click("nav [data-vue=reglages]")
    page.click("text=Ajouter les recettes de départ")
    page.wait_for_selector("text=50 recettes ajoutées")
    page.click("text=Ajouter les recettes de départ")
    page.wait_for_selector("text=déjà toutes là")
    ok(True, "pack ajouté une fois, pas de doublon au 2e clic")
    page.click("nav [data-vue=recettes]")
    ok(page.locator(".carte").count() == 50, "50 cartes")
    page.click("text=Filtres")
    page.select_option(".filtres label:has-text('Type') select", "Dessert")
    n = page.locator(".carte").count()
    ok(n == 8, f"8 desserts ({n})")
    page.select_option(".filtres label:has-text('Type') select", "")
    page.select_option(".filtres label:has-text('Temps') select", "30")
    page.click(".puce:has-text('végétarien')")
    page.select_option(".filtres label:has-text('Budget') select", "1")
    n = page.locator(".carte").count()
    ok(0 < n < 20, f"filtres combinés ({n} résultats)")
    ok("Filtres (3)" in page.inner_text(".barre-recherche"), "compteur de filtres")
    page.screenshot(path=f"{SORTIE}/pack-filtres.png")
    page.click("text=Tout réinitialiser")
    page.fill("input[type=search]", "lardons")
    ok(page.locator(".carte").count() > 3, "recherche par ingrédient")
    page.locator(".carte").first.click()
    ok(page.locator(".editeur select").count() >= 3, "champs difficulté/budget dans l'éditeur")
    page.screenshot(path=f"{SORTIE}/pack-editeur.png")
    ok(not logs, f"aucune erreur JS {logs}")
    nav.close()
print("\nTOUT BON" if not erreurs else f"\n{len(erreurs)} échec(s)")
raise SystemExit(1 if erreurs else 0)
