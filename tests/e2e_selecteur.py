"""Sélecteur de recette du planning (recherche, filtres, récentes, retrait, défilement). python3 tests/e2e_selecteur.py"""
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
    page.click("nav [data-vue=planning]")
    ok(page.locator("select").count() == 0 or page.locator(".repas select").count() == 0, "plus de menu déroulant dans le planning")
    # 1) choix par recherche
    page.locator(".choix-recette").first.click()
    ok(page.locator(".liste .carte").count() > 400, "le sélecteur montre toute la bibliothèque")
    ok(page.locator(".recents").is_hidden(), "pas de récentes au départ")
    page.fill("input[type=search]", "pot-au-feu")
    page.locator(".liste .item-choix", has_text=re.compile(r"^(?![\s\S]*Hachis)[\s\S]*Pot-au-feu")).first.locator(".choisir").click()
    ok("Pot-au-feu" in page.locator(".choix-recette").first.inner_text(), "recette choisie affichée dans le repas")
    # 2) défilement conservé : repas du jeudi soir
    page.locator(".choix-recette").nth(7).scroll_into_view_if_needed()
    page.locator(".choix-recette").nth(7).click()
    page.click("text=Filtres")
    page.select_option(".filtres label:has-text('Temps') select", "30")
    page.click(".puce:has-text('enfants')")
    n = page.locator(".liste .carte").count()
    ok(0 < n < 300, f"filtres dans le sélecteur ({n} résultats)")
    page.locator(".liste .carte").first.click()
    ok(page.locator(".liste .detail:visible").count() == 1 and page.locator(".liste .detail:visible li").count() > 2, "clic sur la recette : détails dépliés")
    page.locator(".liste .choisir").first.click()
    haut = page.locator(".choix-recette").nth(7).bounding_box()["y"]
    ok("Choisir" not in page.locator(".choix-recette").nth(7).inner_text() and 60 < haut < 760, f"on reste sur le repas modifié, sans remonter en haut (y={haut:.0f})")
    # 3) récentes
    page.locator(".choix-recette").nth(2).click()
    ok(page.locator(".recents").is_visible() and page.locator(".recents .choisir").count() == 2, "2 récentes proposées")
    page.screenshot(path=f"{SORTIE}/selecteur.png")
    page.fill("input[type=search]", "x")
    ok(page.locator(".recents").is_hidden(), "récentes masquées pendant une recherche")
    page.fill("input[type=search]", "")
    page.locator(".recents .choisir").first.click()
    # 4) retrait et annulation
    page.locator(".choix-recette").first.click()
    page.click("text=Retirer cette recette")
    ok("Choisir une recette" in page.locator(".choix-recette").first.inner_text(), "retrait du repas")
    page.locator(".choix-recette").first.click()
    page.click("text=‹ Annuler")
    ok(page.locator(".jour").count() == 7, "annulation : retour au planning")
    ok(not logs, f"aucune erreur JS {logs}")
    nav.close()
print("\nTOUT BON" if not erreurs else f"\n{len(erreurs)} échec(s)")
raise SystemExit(1 if erreurs else 0)
