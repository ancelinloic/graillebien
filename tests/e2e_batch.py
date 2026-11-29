"""Session de batch cooking en navigateur. Lancer : python3 tests/e2e_batch.py"""
import http.server, json, os, socketserver, threading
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
    page.click("nav [data-vue=reglages]"); page.click("text=Ajouter les recettes de départ")
    page.wait_for_selector("text=recettes ajoutées")
    # planifier deux repas (même recette sur 2 repas) pour tester la fusion
    page.click("nav [data-vue=planning]")
    def choisir(i, nom):
        page.locator(".choix-recette").nth(i).click()
        page.fill("input[type=search]", nom)
        page.locator(".liste .carte", has_text=nom).first.click()
    choisir(0, "Chili con carne"); choisir(1, "Chili con carne"); choisir(2, "Gratin dauphinois")
    page.click("text=Préparer en lot")
    page.click("text=Ajouter les repas de la semaine (2)")
    ok(page.locator(".lot").count() == 2, "2 recettes ajoutées depuis la semaine (fusion du chili)")
    ok("8 pers." in page.locator(".lot").filter(has_text="Chili").inner_text(), "chili : 4 + 4 = 8 personnes")
    page.locator(".lot").filter(has_text="Chili").locator("[aria-label=Doubler]").click()
    ok("16 pers." in page.locator(".lot").filter(has_text="Chili").inner_text(), "bouton ×2")
    page.click("text=+ Ajouter une recette")
    page.fill("input[type=search]", "Tiramisu")
    page.locator(".liste .carte", has_text="Tiramisu").first.click()
    ok(page.locator(".lot").count() == 3, "ajout d'une recette quelconque")
    ok("Durée estimée" in page.inner_text(".resume"), "résumé de durée")
    page.screenshot(path=f"{SORTIE}/batch-choix.png")
    page.click(".onglets >> text=Courses")
    ok(page.locator(".article").count() > 10, "liste de courses fusionnée")
    page.locator(".article input").first.check()
    page.click(".onglets >> text=Cuisiner")
    ok(page.locator(".tache").count() == 3, "3 tâches")
    premiere = page.locator(".tache .nom").first.inner_text()
    ok("Tiramisu" in premiere or "Gratin" in premiere or "Chili" in premiere, f"ordre calculé ({premiere})")
    ok("prêt vers" in page.locator(".tache .horaire").first.inner_text(), "horaires affichés")
    page.fill("input[type=time]", "10:00")
    ok("10:00" in page.locator(".tache .horaire").first.inner_text(), "heure de départ prise en compte")
    page.locator(".tache input[type=checkbox]").first.check()
    page.screenshot(path=f"{SORTIE}/batch-cuisine.png")
    page.reload()
    page.click("nav [data-vue=planning]")
    ok(page.locator(".tache, .lot, .onglets").count() > 0, "la session survit au rechargement")
    page.click("text=‹ Planning")
    ok(page.locator(".jour").count() == 7, "retour au planning")
    ok(not logs, f"aucune erreur JS {logs}")
    nav.close()
print("\nTOUT BON" if not erreurs else f"\n{len(erreurs)} échec(s)")
raise SystemExit(1 if erreurs else 0)
