"""Deux « téléphones » (deux contextes de navigateur) synchronisés via un faux Firebase. Lancer : python3 tests/e2e_sync.py"""
import http.server, json, os, re, socketserver, sys, threading
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SORTIE = os.environ.get("SORTIE", "/tmp/e2e")
os.makedirs(SORTIE, exist_ok=True)

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=RACINE, **k)
    def log_message(s, *a): pass
srv = socketserver.TCPServer(("127.0.0.1", 0), H)
URL = f"http://127.0.0.1:{srv.server_address[1]}/"
threading.Thread(target=srv.serve_forever, daemon=True).start()

docs, compteur = {}, {"n": 0, "refuser": False}
CORS = {"access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST,OPTIONS"}

def faux(route):
    r = route.request
    if r.method == "OPTIONS":
        return route.fulfill(status=204, headers=CORS)
    u = urlparse(r.url)
    def rep(statut, corps): route.fulfill(status=statut, headers={**CORS, "content-type": "application/json"}, body=json.dumps(corps))
    if u.path == "/v1/accounts:signUp":
        compteur["n"] += 1; return rep(200, {"idToken": f"t{compteur['n']}", "refreshToken": "r", "expiresIn": "3600"})
    if u.path == "/v1/token":
        compteur["n"] += 1; return rep(200, {"id_token": f"t{compteur['n']}", "refresh_token": "r", "expires_in": "3600"})
    if compteur["refuser"]: return rep(403, {})
    m = re.search(r"/documents/familles/([^/]+)/items$", u.path)
    if r.method == "GET" and m:
        liste = [{"name": "x/" + p, "fields": d} for p, d in docs.items() if p.startswith(f"familles/{m.group(1)}/items/")]
        return rep(200, {"documents": liste})
    if u.path.endswith("documents:commit"):
        for w in json.loads(r.post_data)["writes"]:
            docs[w["update"]["name"].split("/documents/")[1]] = w["update"]["fields"]
        return rep(200, {})
    rep(404, {})

erreurs = []
def ok(c, msg):
    print(("OK   " if c else "ECHEC"), msg)
    if not c: erreurs.append(msg)

def telephone(nav, nom):
    ctx = nav.new_context(viewport={"width": 390, "height": 800}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="fr-FR")
    ctx.add_init_script('window.GRAILLEBIEN_FIREBASE = {apiKey: "CLE", projectId: "demo"};')
    ctx.route(re.compile(r"https://(identitytoolkit|securetoken|firestore)\.googleapis\.com/.*"), faux)
    p = ctx.new_page()
    p.on("dialog", lambda d: d.accept())
    p.errs = []
    p.on("pageerror", lambda e: p.errs.append(str(e)))
    p.goto(URL)
    return p

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    a, b = telephone(nav, "A"), telephone(nav, "B")

    a.click("nav [data-vue=reglages]")
    ok(a.locator("#bloc-sync button:has-text('Créer un code')").count() == 1, "A : propose de créer un code")
    a.screenshot(path=f"{SORTIE}/s1-reglages-sans-code.png")
    a.click("text=Créer un code")
    a.wait_for_selector(".code")
    code = a.locator(".code").inner_text()
    ok(re.fullmatch(r"([a-z0-9]{4}-){4}[a-z0-9]{4}", code) is not None, f"A : code affiché {code}")
    a.wait_for_selector("text=Synchronisé à")
    a.screenshot(path=f"{SORTIE}/s2-reglages-code.png")

    # A crée une recette et la planifie
    a.click("nav [data-vue=recettes]"); a.click("text=+ Nouvelle recette")
    a.fill(".editeur input[type=text]", "Soupe de potiron")
    a.fill(".editeur input[type=number]", "4")
    a.click("text=+ Ajouter"); a.fill("#dlg-ing input[name=nom]", "Potiron"); a.fill("#dlg-ing input[name=qte]", "800")
    a.select_option("#dlg-ing select[name=unite]", "g"); a.select_option("#dlg-ing select[name=rayon]", "Fruits et légumes")
    a.click("#dlg-ing button[value=ok]"); a.click("text=Enregistrer")
    a.click("nav [data-vue=batch]")
    a.click("text=+ Ajouter une recette")
    a.locator(".item-choix", has_text="Soupe de potiron").first.locator(".choisir").click()
    a.click("nav [data-vue=courses]"); a.click("text=+ Ajouter un article")
    a.fill("#dlg-article input[name=nom]", "Éponges"); a.click("#dlg-article button[value=ok]")
    a.click("nav [data-vue=reglages]"); a.click("text=Synchroniser maintenant")
    a.wait_for_selector("text=Synchronisé.", timeout=4000)

    # B rejoint avec le code
    b.click("nav [data-vue=reglages]")
    b.fill("#bloc-sync input[type=text]", code)
    b.click("text=Rejoindre avec ce code")
    b.wait_for_selector("text=Synchronisé à", timeout=4000)
    b.click("nav [data-vue=recettes]")
    ok(b.locator(".carte:has-text('Soupe de potiron')").count() == 1, "B : reçoit la recette de A")
    b.click("nav [data-vue=batch]")
    ok("Soupe de potiron" in b.locator(".lot").first.inner_text(), "B : reçoit le batch")
    b.click("nav [data-vue=courses]")
    ok("800 g" in b.locator(".vue").inner_text(), "B : liste de courses calculée (800 g de potiron)")
    ok("Éponges" in b.locator(".vue").inner_text(), "B : reçoit l'article ajouté par A")
    b.locator(".article", has_text="Éponges").locator("input").check()
    b.screenshot(path=f"{SORTIE}/s3-B-courses.png")

    # B coche, change les convives ; A reçoit
    b.locator(".article input").first.check()
    b.click("nav [data-vue=batch]")
    b.locator(".lot [aria-label=Plus]").click()  # 5 personnes
    b.click("nav [data-vue=reglages]"); b.click("text=Synchroniser maintenant"); b.wait_for_selector("text=Synchronisé.")
    a.click("nav [data-vue=reglages]"); a.click("text=Synchroniser maintenant")
    a.wait_for_selector("text=Synchronisé : des modifications")
    a.click("nav [data-vue=courses]")
    ok(a.locator(".article.fait").count() == 2, "A : reçoit les articles cochés par B (recette et ajout manuel)")
    ok("1000 g".replace("1000 g", "1 kg") in a.locator(".vue").inner_text() or "1 kg" in a.locator(".vue").inner_text(), "A : quantité adaptée aux 5 convives (1 kg)")

    # suppression côté B propagée à A
    b.click("nav [data-vue=recettes]"); b.click(".carte"); b.click("text=Supprimer")
    b.click("nav [data-vue=reglages]"); b.click("text=Synchroniser maintenant"); b.wait_for_selector("text=Synchronisé.")
    a.click("nav [data-vue=reglages]"); a.click("text=Synchroniser maintenant"); a.wait_for_selector("text=Synchronisé")
    a.click("nav [data-vue=recettes]")
    ok(a.locator(".carte").count() == 0, "A : la recette supprimée par B a disparu")

    # accès refusé -> message, appli utilisable
    compteur["refuser"] = True
    a.click("nav [data-vue=reglages]"); a.click("text=Synchroniser maintenant")
    a.wait_for_selector("text=Accès refusé")
    a.screenshot(path=f"{SORTIE}/s4-erreur.png")
    ok(True, "A : accès refusé expliqué clairement")
    compteur["refuser"] = False

    # désactiver
    a.click("text=Désactiver")
    ok(a.locator("#bloc-sync button:has-text('Créer un code')").count() == 1, "A : synchro désactivée, données gardées")
    ok(not a.errs and not b.errs, f"aucune erreur JS {a.errs} {b.errs}")
    nav.close()
srv.shutdown()
print("\nTOUT BON" if not erreurs else f"\n{len(erreurs)} échec(s)")
sys.exit(1 if erreurs else 0)
