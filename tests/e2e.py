"""Parcours complet dans un vrai navigateur, en format téléphone. Lancer : python3 tests/e2e.py"""
import http.server, json, os, socketserver, subprocess, sys, threading, time
from playwright.sync_api import sync_playwright

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SORTIE = os.environ.get("SORTIE", "/tmp/e2e")
os.makedirs(SORTIE, exist_ok=True)

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=RACINE, **k)
    def log_message(s, *a): pass
srv = socketserver.TCPServer(("127.0.0.1", 0), H)
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{port}/"

erreurs = []
def ok(c, msg):
    print(("OK   " if c else "ECHEC"), msg)
    if not c: erreurs.append(msg)

with sync_playwright() as p:
    nav = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = nav.new_context(viewport={"width": 390, "height": 800}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="fr-FR",
                          accept_downloads=True)
    page = ctx.new_page()
    logs = []
    page.on("console", lambda m: logs.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: logs.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.goto(URL)
    page.wait_for_selector(".vide")
    page.screenshot(path=f"{SORTIE}/1-vide.png")

    # créer une recette
    page.click("text=Créer une recette")
    page.fill(".editeur input[type=text]", "Gratin de pâtes")
    page.fill(".editeur input[type=number]", "2")
    for nom, q, u, r in [("Pâtes", "200", "g", "Épicerie"), ("Tomates", "2", "", "Fruits et légumes")]:
        page.click("text=+ Ajouter")
        page.fill("#dlg-ing input[name=nom]", nom)
        page.fill("#dlg-ing input[name=qte]", q)
        page.select_option("#dlg-ing select[name=unite]", u)
        page.select_option("#dlg-ing select[name=rayon]", r)
        page.click("#dlg-ing button[value=ok]")
    ok(page.locator(".ingredients .ing").count() == 2, "2 ingrédients ajoutés")
    page.screenshot(path=f"{SORTIE}/2-editeur.png")
    page.click("text=Enregistrer")
    ok(page.locator(".carte").count() == 1, "recette dans la liste")

    # batch
    ok(page.locator("nav button").count() == 4 and page.locator("nav [data-vue=planning]").count() == 0, "plus d'onglet Planning")
    page.click("nav [data-vue=batch]")
    page.click("text=+ Ajouter une recette")
    page.locator(".item-choix", has_text="Gratin de pâtes").first.locator(".choisir").click()
    ok("4 pers." in page.locator(".lot").first.inner_text(), "4 personnes par défaut")
    for _ in range(2):
        page.locator(".lot [aria-label=Plus]").click()
    ok("6 pers." in page.locator(".lot").first.inner_text(), "6 personnes après 2 clics")
    page.screenshot(path=f"{SORTIE}/3-batch.png", full_page=False)

    # courses : 200 g pour 2 -> 600 g pour 6
    page.click("nav [data-vue=courses]")
    txt = page.locator(".vue").inner_text()
    ok("600 g" in txt, "600 g de pâtes pour 6")
    ok(txt.index("Fruits et légumes") < txt.index("Épicerie"), "rayons dans l'ordre")
    page.locator(".article input").first.check()
    ok(page.locator(".article.fait").count() == 1, "article coché")
    # articles ajoutés à la main
    page.click("text=+ Ajouter un article")
    page.fill("#dlg-article input[name=nom]", "lessive"); page.fill("#dlg-article input[name=qte]", "1 bidon")
    ok(page.input_value("#dlg-article select[name=rayon]") == "Entretien", "rayon de la lessive deviné")
    page.click("#dlg-article button[value=suite]")
    ok(page.locator("#dlg-article[open]").count() == 1 and page.input_value("#dlg-article input[name=nom]") == "", "« Valider et continuer » enchaîne")
    page.fill("#dlg-article input[name=nom]", "Couches"); page.click("#dlg-article button[value=ok]")
    page.click("text=+ Ajouter un article"); page.fill("#dlg-article input[name=nom]", "Zut"); page.click("#dlg-article button[value=annuler]")
    txt = page.locator(".vue").inner_text()
    ok("Lessive" in txt and "1 bidon" in txt and "Bébé" in txt and "Zut" not in txt, "articles ménagers dans la liste")
    page.click("[aria-label='Modifier Lessive']"); page.fill("#dlg-article input[name=qte]", "2 bidons"); page.click("#dlg-article button[value=ok]")
    ok("2 bidons" in page.locator(".vue").inner_text(), "article modifié")
    page.locator(".article", has_text="Couches").locator("input").check()
    page.screenshot(path=f"{SORTIE}/4-courses.png")
    page.click("text=Vider mes ajouts cochés (1)")
    ok("Couches" not in page.locator(".vue").inner_text() and page.locator(".article.fait").count() == 1, "seuls mes ajouts cochés sont retirés")
    page.click("nav [data-vue=batch]"); page.click("text=Recommencer"); page.click("nav [data-vue=courses]")
    ok(page.locator(".article").count() == 1 and "Lessive" in page.locator(".vue").inner_text(), "ajouts manuels gardés quand on recommence un batch")
    page.click("nav [data-vue=batch]"); page.click("text=+ Ajouter une recette")
    page.locator(".liste .choisir").first.click()
    page.click("nav [data-vue=courses]"); page.locator(".article", has_text="Tomates").locator("input").check()

    # persistance après rechargement
    page.reload()
    page.click("nav [data-vue=courses]")
    ok(page.locator(".article.fait").count() == 1, "coche conservée après rechargement")

    # export / import
    page.click("nav [data-vue=reglages]")
    with page.expect_download() as dl:
        page.click("text=Exporter")
    chemin = f"{SORTIE}/sauvegarde.json"
    dl.value.save_as(chemin)
    sauv = json.load(open(chemin, encoding="utf-8"))
    ok(len(sauv["recettes"]) == 1, "export contient la recette")
    page.evaluate("localStorage.clear()")
    page.reload()
    page.click("nav [data-vue=reglages]")
    page.set_input_files("label:has-text('Importer et remplacer') input", chemin)
    page.wait_for_selector("text=Sauvegarde importée")
    page.set_input_files("label:has-text('Importer et ajouter') input", chemin)
    page.wait_for_selector("text=Rien de nouveau")
    page.click("nav [data-vue=recettes]")
    ok(page.locator(".carte").count() == 1, "recette restaurée par l'import")
    bad = f"{SORTIE}/mauvais.json"
    open(bad, "w").write('{"x":1}')
    page.click("nav [data-vue=reglages]")
    page.set_input_files("label:has-text('Importer et remplacer') input", bad)
    page.wait_for_selector("text=n'est pas une sauvegarde")
    ok(True, "fichier invalide refusé sans casser les données")
    page.screenshot(path=f"{SORTIE}/5-reglages.png")

    # suppression d'une recette -> retirée du batch
    page.click("nav [data-vue=recettes]")
    page.click(".carte")
    page.click("text=Supprimer")
    page.click("nav [data-vue=batch]")
    ok(page.locator(".lot").count() == 0, "recette retirée du batch après suppression")

    # hors ligne
    page.evaluate("navigator.serviceWorker.ready")
    page.reload(); page.wait_for_timeout(500)
    ctx.set_offline(True)
    page.reload()
    ok(page.locator("nav").count() == 1 and page.locator("h1").inner_text() == "Graillebien", "l'appli se charge hors ligne")
    ctx.set_offline(False)

    ok(not logs, f"aucune erreur JS {logs}")
    nav.close()

srv.shutdown()
print("\nTOUT BON" if not erreurs else f"\n{len(erreurs)} échec(s)")
sys.exit(1 if erreurs else 0)
