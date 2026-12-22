"""Sélecteur de recette du batch (recherche, lettres, filtres, récentes). python3 tests/e2e_selecteur.py"""
import http.server, os, re, socketserver, threading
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
    page.click("nav [data-vue=batch]")
    ouvrir = lambda: page.click("text=+ Ajouter une recette")
    ouvrir()
    ok(page.locator(".liste .carte").count() > 1000, "le sélecteur montre toute la bibliothèque")
    ok(page.locator(".recents").is_hidden(), "pas de récentes au départ")
    # index alphabétique
    ok(page.locator(".index-lettres button").count() >= 20, "lettres à droite")
    def premiere():
        return page.evaluate("""() => { const h = document.querySelector('main').getBoundingClientRect().top;
          return [...document.querySelectorAll('h4.lettre')].find((x) => x.getBoundingClientRect().top >= h - 2).textContent; }""")
    for l in ("P", "C", "T"):
        page.locator(f".index-lettres [data-lettre={l}]").tap()
        ok(premiere() == l, f"lettre {l} : la liste s'y place ({premiere()})")
    a, b = [page.locator(f".index-lettres [data-lettre={l}]").bounding_box() for l in ("B", "M")]
    page.mouse.move(a["x"] + 10, a["y"] + 5); page.mouse.down(); page.mouse.move(b["x"] + 10, b["y"] + b["height"] / 2, steps=8)
    ok(premiere() == "M" and page.locator(".bulle").is_visible(), "glissement du doigt jusqu'à M")
    page.screenshot(path=f"{SORTIE}/index.png")
    page.mouse.up()
    ok(page.locator(".bulle").is_hidden(), "bulle masquée au relâchement")
    r = page.locator(".index-lettres").bounding_box(); bt = page.locator(".liste .choisir").first.bounding_box()
    ok(bt["x"] + bt["width"] <= r["x"] + 1, "les lettres ne recouvrent pas « Choisir »")
    page.fill("input[type=search]", "pot-au-feu")
    ok(page.locator(".index-lettres").is_hidden(), "pas de lettres sur une liste courte")
    page.locator(".liste .item-choix", has_text=re.compile(r"^(?![\s\S]*Hachis)[\s\S]*Pot-au-feu")).first.locator(".choisir").click()
    ok("Pot-au-feu" in page.locator(".lot").first.inner_text(), "recette choisie dans le batch")
    ouvrir(); page.click("text=Filtres")
    page.select_option(".filtres label:has-text('Temps') select", "30")
    page.click(".puce:has-text('enfants')")
    n = page.locator(".liste .carte").count()
    ok(0 < n < 300, f"filtres dans le sélecteur ({n} résultats)")
    page.locator(".liste .carte").first.click()
    ok(page.locator(".liste .detail:visible").count() == 1 and page.locator(".liste .detail:visible li").count() > 2, "clic sur la recette : détails dépliés")
    page.locator(".liste .choisir").first.click()
    ouvrir()
    ok(page.locator(".recents").is_visible() and page.locator(".recents .choisir").count() == 2, "2 récentes proposées")
    page.fill("input[type=search]", "x")
    ok(page.locator(".recents").is_hidden(), "récentes masquées pendant une recherche")
    page.click("text=‹ Annuler")
    ok(page.locator(".lot").count() == 2, "annulation : retour au batch")
    page.click("nav [data-vue=recettes]")
    ok(page.locator(".index-lettres").is_visible(), "lettres aussi dans l'onglet Recettes")
    page.screenshot(path=f"{SORTIE}/recettes.png")
    ok(not logs, f"aucune erreur JS {logs}")
    nav.close()
print("\nTOUT BON" if not erreurs else f"\n{len(erreurs)} échec(s)")
raise SystemExit(1 if erreurs else 0)
