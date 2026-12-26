"""Génère recettes-depart.json (pack de recettes de départ de Graillebien).

Usage : python3 tools/generer_pack.py   (depuis la racine du dépôt)

Conventions : quantités pour 4 personnes ; temps en minutes (prep = préparation active, cuisson, attente = repos/frigo,
non compté dans les filtres de temps) ; difficulté 1 facile / 2 moyen / 3 difficile ; budget par personne, indicatif :
1 = moins de 2,50 €, 2 = 2,50 à 5 €, 3 = plus de 5 €. Un même ingrédient garde le même nom, la même unité et le même
rayon dans toutes les recettes, pour que la liste de courses les additionne.
"""
import json, os, re, sys, unicodedata

FL, BO, CR, EP, BL, SU, BS = ("Fruits et légumes", "Boucherie / poisson", "Crèmerie", "Épicerie", "Boulangerie", "Surgelés", "Boissons")
VEG, FOUR, UNE, CONG, ENF, REC, LEG = ("végétarien", "au four", "une seule casserole", "se congèle", "enfants", "pour recevoir", "léger")

# nom -> (unité, rayon) : le catalogue sert aussi de contrôle de cohérence
CATALOGUE = {
 # fruits et légumes
 "Oignon": ("", FL), "Ail": ("", FL), "Carottes": ("", FL), "Pommes de terre": ("g", FL), "Tomates": ("", FL),
 "Courgettes": ("", FL), "Aubergine": ("", FL), "Poivrons": ("", FL), "Champignons de Paris": ("g", FL), "Poireaux": ("", FL),
 "Potiron": ("g", FL), "Épinards": ("g", FL), "Salade verte": ("", FL), "Citron": ("", FL), "Pommes": ("", FL),
 "Haricots verts": ("g", FL), "Concombre": ("", FL), "Endives": ("", FL), "Navets": ("", FL), "Persil": ("bouquet", FL),
 # boucherie / poisson
 "Poulet entier": ("", BO), "Blancs de poulet": ("", BO), "Cuisses de poulet": ("", BO), "Lardons": ("g", BO),
 "Jambon blanc": ("tranche", BO), "Steak haché": ("", BO), "Viande hachée de bœuf": ("g", BO), "Saucisses": ("", BO),
 "Merguez": ("", BO), "Pavés de saumon": ("", BO), "Filets de cabillaud": ("", BO), "Thon en boîte": ("boîte", EP),
 "Rôti de porc": ("g", BO), "Bœuf à braiser": ("g", BO), "Veau à blanquette": ("g", BO), "Crevettes": ("g", BO),
 # crèmerie
 "Œufs": ("", CR), "Lait": ("ml", CR), "Crème fraîche": ("ml", CR), "Crème liquide": ("ml", CR), "Beurre": ("g", CR),
 "Gruyère râpé": ("g", CR), "Parmesan": ("g", CR), "Mozzarella": ("", CR), "Yaourt nature": ("", CR), "Feta": ("g", CR),
 "Chèvre en bûche": ("", CR), "Reblochon": ("", CR), "Pâte brisée": ("", CR), "Pâte à pizza": ("", CR),
 # épicerie
 "Pâtes": ("g", EP), "Riz": ("g", EP), "Riz à risotto": ("g", EP), "Semoule": ("g", EP), "Lentilles vertes": ("g", EP),
 "Lentilles corail": ("g", EP), "Pois chiches": ("boîte", EP), "Haricots rouges": ("boîte", EP), "Maïs": ("boîte", EP),
 "Tomates concassées": ("boîte", EP), "Farine": ("g", EP), "Sucre": ("g", EP), "Sucre vanillé": ("sachet", EP),
 "Levure chimique": ("sachet", EP), "Chocolat noir": ("g", EP), "Huile d'olive": ("c. à s.", EP), "Huile": ("c. à s.", EP),
 "Vinaigre": ("c. à s.", EP), "Moutarde": ("c. à s.", EP), "Concentré de tomates": ("c. à s.", EP), "Miel": ("c. à s.", EP),
 "Mayonnaise": ("c. à s.", EP), "Bouillon de légumes": ("", EP), "Bouillon de volaille": ("", EP), "Lait de coco": ("ml", EP),
 "Curry en poudre": ("c. à s.", EP), "Paprika": ("c. à c.", EP), "Cumin": ("c. à c.", EP), "Ras-el-hanout": ("c. à s.", EP),
 "Herbes de Provence": ("c. à c.", EP), "Thym": ("c. à c.", EP), "Chapelure": ("g", EP), "Olives": ("g", EP),
 "Feuilles de lasagne": ("g", EP), "Wraps": ("", EP), "Compote de pommes": ("g", EP),
 # boulangerie
 "Pain de mie": ("tranche", BL), "Baguette": ("", BL),
 # boissons
 "Vin rouge": ("ml", BS), "Vin blanc": ("ml", BS),
}

def I(nom, qte):
    unite, rayon = CATALOGUE[nom]
    return {"nom": nom, "qte": qte, "unite": unite, "rayon": rayon}

def R(slug, nom, cat, diff, budget, prep, cuisson, tags, ings, notes, attente=0):
    return {"id": "d-" + slug, "nom": nom, "categorie": cat, "difficulte": diff, "budget": budget, "prep": prep,
            "cuisson": cuisson, "attente": attente, "emoji": EMOJI.get(slug, ""), "portions": 4, "tags": tags,
            "ingredients": [I(n, q) for n, q in ings], "notes": notes}


EMOJI = {
 "gratin-dauphinois":"🥔","pates-carbonara":"🍝","poulet-roti":"🍗","ratatouille":"🍆","saumon-four":"🐟","quiche-lorraine":"🥧",
 "lasagnes":"🧀","hachis-parmentier":"🥘","blanquette-veau":"🍲","boeuf-bourguignon":"🍷","chili-con-carne":"🌶️","poulet-curry-coco":"🍛",
 "risotto-champignons":"🍄","tartiflette":"🧀","pizza-maison":"🍕","omelette-champignons":"🍳","croque-monsieur":"🥪","steak-puree":"🥩",
 "gratin-pates-jambon":"🍝","poulet-moutarde":"🍗","saucisses-lentilles":"🌭","curry-pois-chiches":"🍛","pates-sauce-tomate":"🍅",
 "tarte-poireaux-chevre":"🥧","wraps-poulet":"🌯","boulettes-tomate":"🍝","roti-porc-carottes":"🥕","cabillaud-haricots":"🐟",
 "crevettes-ail-riz":"🍤","dahl-lentilles-corail":"🍲","pates-epinards-feta":"🥬","salade-nicoise":"🥗","couscous":"🍲",
 "gratin-endives-jambon":"🧀","spaghetti-bolognaise":"🍝","poulet-basquaise":"🫑","soupe-potiron":"🎃","veloute-poireaux":"🥣",
 "salade-chevre-chaud":"🥗","oeufs-mimosa":"🥚","taboule":"🥗","salade-lentilles-lardons":"🥗","crepes":"🥞","gateau-yaourt":"🍰",
 "mousse-chocolat":"🍫","riz-au-lait":"🍚","tarte-pommes":"🍎","fondant-chocolat":"🍫","crumble-pommes":"🍏","pain-perdu":"🍞",
}

P, E, D = "Plat", "Entrée", "Dessert"
RECETTES = [
 # ---------------- plats ----------------
 R("gratin-dauphinois", "Gratin dauphinois", P, 1, 1, 20, 60, [VEG, FOUR, ENF],
   [("Pommes de terre", 1000), ("Crème liquide", 400), ("Lait", 200), ("Ail", 1), ("Beurre", 20)],
   "Éplucher les pommes de terre et les couper en rondelles fines (3 mm), sans les rincer.\nFrotter un plat à l'ail, le beurrer.\nRanger les rondelles en couches en salant et poivrant.\nChauffer lait et crème, verser sur les pommes de terre.\nCuire 1 h à 160 °C, jusqu'à ce que le dessus soit doré et que la lame d'un couteau entre sans résistance."),
 R("pates-carbonara", "Pâtes carbonara", P, 1, 1, 10, 12, [ENF],
   [("Pâtes", 400), ("Lardons", 200), ("Œufs", 3), ("Parmesan", 80)],
   "Cuire les pâtes dans l'eau salée.\nFaire dorer les lardons à sec, sans matière grasse.\nBattre les œufs avec le parmesan et du poivre.\nÉgoutter les pâtes en gardant un peu d'eau de cuisson. Hors du feu, mélanger pâtes, lardons et œufs, en ajoutant un peu d'eau pour une sauce onctueuse. Servir tout de suite."),
 R("poulet-roti", "Poulet rôti et pommes de terre", P, 1, 2, 15, 75, [FOUR, ENF, REC],
   [("Poulet entier", 1), ("Pommes de terre", 1000), ("Ail", 4), ("Beurre", 30), ("Thym", 2), ("Citron", 1)],
   "Préchauffer le four à 200 °C.\nSaler et poivrer le poulet, le beurrer, glisser dans la cavité un demi-citron et du thym.\nDisposer autour les pommes de terre en morceaux et les gousses d'ail non épluchées.\nCuire environ 1 h 15 en arrosant de temps en temps de jus.\nLaisser reposer 10 minutes avant de découper."),
 R("ratatouille", "Ratatouille", P, 1, 1, 25, 45, [VEG, CONG, UNE],
   [("Courgettes", 2), ("Aubergine", 2), ("Poivrons", 2), ("Tomates", 6), ("Oignon", 2), ("Ail", 3), ("Huile d'olive", 4), ("Herbes de Provence", 2)],
   "Couper tous les légumes en dés.\nFaire revenir l'oignon dans l'huile, puis ajouter l'aubergine, les poivrons, les courgettes, enfin les tomates et l'ail.\nAssaisonner d'herbes, saler, poivrer.\nMijoter 45 minutes à feu doux, couvert puis découvert pour réduire le jus.\nSe mange chaude ou froide, avec du riz."),
 R("saumon-four", "Saumon au four, riz et haricots verts", P, 1, 2, 10, 20, [FOUR, LEG],
   [("Pavés de saumon", 4), ("Riz", 300), ("Haricots verts", 400), ("Citron", 1), ("Huile d'olive", 2)],
   "Préchauffer le four à 200 °C.\nPoser les pavés sur du papier cuisson, huile, jus de citron, sel, poivre. Cuire 12 à 15 minutes.\nPendant ce temps, cuire le riz et les haricots verts (10 minutes à l'eau bouillante salée)."),
 R("quiche-lorraine", "Quiche lorraine", P, 1, 1, 15, 35, [FOUR, ENF],
   [("Pâte brisée", 1), ("Lardons", 200), ("Œufs", 3), ("Crème fraîche", 200), ("Lait", 200), ("Gruyère râpé", 100)],
   "Foncer un moule avec la pâte et la piquer à la fourchette.\nFaire dorer les lardons, les répartir sur la pâte.\nBattre œufs, crème et lait, saler peu, poivrer, verser sur les lardons, parsemer de gruyère.\nCuire 35 minutes à 180 °C."),
 R("lasagnes", "Lasagnes à la bolognaise", P, 2, 2, 40, 45, [FOUR, ENF, CONG, REC],
   [("Viande hachée de bœuf", 500), ("Feuilles de lasagne", 250), ("Tomates concassées", 2), ("Oignon", 1), ("Carottes", 1), ("Ail", 2),
    ("Concentré de tomates", 2), ("Huile d'olive", 1), ("Lait", 600), ("Beurre", 50), ("Farine", 50), ("Gruyère râpé", 150)],
   "Sauce : faire revenir oignon, carotte râpée et ail, ajouter la viande, puis tomates et concentré. Mijoter 30 minutes.\nBéchamel : fondre le beurre, ajouter la farine, verser le lait peu à peu en fouettant jusqu'à épaississement.\nMonter le plat en alternant pâtes, sauce, béchamel. Finir par la béchamel et le gruyère.\nCuire 45 minutes à 180 °C."),
 R("hachis-parmentier", "Hachis parmentier", P, 2, 1, 35, 35, [FOUR, ENF, CONG],
   [("Viande hachée de bœuf", 500), ("Pommes de terre", 1000), ("Oignon", 1), ("Concentré de tomates", 1), ("Lait", 150), ("Beurre", 40), ("Gruyère râpé", 60)],
   "Cuire les pommes de terre à l'eau, les écraser avec le lait et le beurre.\nFaire revenir l'oignon, ajouter la viande, le concentré, saler, poivrer.\nÉtaler la viande au fond d'un plat, couvrir de purée, parsemer de gruyère.\nGratiner 35 minutes à 200 °C."),
 R("blanquette-veau", "Blanquette de veau", P, 2, 3, 30, 90, [REC],
   [("Veau à blanquette", 1000), ("Carottes", 3), ("Oignon", 2), ("Champignons de Paris", 250), ("Bouillon de volaille", 1), ("Beurre", 40),
    ("Farine", 40), ("Crème fraîche", 200), ("Œufs", 1), ("Citron", 1), ("Riz", 300)],
   "Mettre la viande, les carottes et l'oignon dans une cocotte, couvrir d'eau avec le bouillon, cuire 1 h 15 à petits bouillons.\nCuire les champignons à part. Faire un roux (beurre + farine), le délayer avec du bouillon de cuisson filtré.\nRemettre la viande et les légumes dans la sauce. Hors du feu, ajouter crème, jaune d'œuf et jus de citron.\nServir avec du riz."),
 R("boeuf-bourguignon", "Bœuf bourguignon", P, 2, 3, 30, 180, [CONG, REC, UNE],
   [("Bœuf à braiser", 1000), ("Lardons", 150), ("Carottes", 3), ("Oignon", 2), ("Champignons de Paris", 250), ("Ail", 2), ("Farine", 20),
    ("Vin rouge", 750), ("Concentré de tomates", 1), ("Thym", 2), ("Pommes de terre", 800)],
   "Faire dorer la viande en morceaux avec les lardons, saupoudrer de farine.\nAjouter oignons, ail, carottes, concentré, thym, puis le vin.\nMijoter 3 heures à feu très doux, couvert. Ajouter les champignons en fin de cuisson.\nServir avec des pommes de terre vapeur. Encore meilleur réchauffé le lendemain."),
 R("chili-con-carne", "Chili con carne", P, 1, 1, 20, 40, [CONG, UNE],
   [("Viande hachée de bœuf", 500), ("Haricots rouges", 2), ("Tomates concassées", 1), ("Maïs", 1), ("Oignon", 2), ("Ail", 2), ("Poivrons", 1),
    ("Cumin", 2), ("Paprika", 2), ("Riz", 300)],
   "Faire revenir oignons, ail et poivron, ajouter la viande et les épices.\nAjouter tomates, haricots rouges égouttés et maïs. Mijoter 40 minutes.\nServir avec du riz. Ajuster le piquant selon les enfants."),
 R("poulet-curry-coco", "Poulet au curry et lait de coco", P, 1, 2, 15, 25, [UNE],
   [("Blancs de poulet", 4), ("Lait de coco", 400), ("Oignon", 2), ("Ail", 2), ("Curry en poudre", 2), ("Huile", 1), ("Riz", 300)],
   "Couper le poulet en morceaux et le faire dorer dans l'huile, réserver.\nFaire revenir oignons et ail, ajouter le curry.\nRemettre le poulet, verser le lait de coco, mijoter 15 minutes.\nServir avec du riz."),
 R("risotto-champignons", "Risotto aux champignons", P, 2, 2, 10, 30, [VEG, UNE],
   [("Riz à risotto", 320), ("Champignons de Paris", 400), ("Oignon", 1), ("Bouillon de légumes", 2), ("Vin blanc", 150), ("Parmesan", 60), ("Beurre", 30), ("Huile d'olive", 1)],
   "Faire revenir les champignons émincés, réserver.\nFaire suer l'oignon, ajouter le riz et le nacrer 2 minutes, verser le vin.\nAjouter le bouillon chaud louche par louche en remuant, environ 20 minutes.\nIncorporer champignons, beurre et parmesan, laisser reposer 2 minutes."),
 R("tartiflette", "Tartiflette", P, 1, 2, 20, 30, [FOUR, ENF, REC],
   [("Pommes de terre", 1000), ("Reblochon", 1), ("Lardons", 200), ("Oignon", 2), ("Crème fraîche", 200), ("Vin blanc", 100)],
   "Cuire les pommes de terre à l'eau 15 minutes, les couper en rondelles.\nFaire revenir lardons et oignons, déglacer au vin blanc.\nMélanger avec les pommes de terre et la crème dans un plat, poser le reblochon coupé en deux dans l'épaisseur, croûte vers le haut.\nCuire 30 minutes à 200 °C."),
 R("pizza-maison", "Pizza maison sur pâte toute prête", P, 1, 1, 15, 12, [ENF],
   [("Pâte à pizza", 2), ("Tomates concassées", 1), ("Mozzarella", 2), ("Jambon blanc", 4), ("Champignons de Paris", 150), ("Olives", 100), ("Herbes de Provence", 1), ("Huile d'olive", 1)],
   "Préchauffer le four à 220 °C.\nÉtaler la pâte, étaler la tomate assaisonnée d'herbes et d'un filet d'huile.\nGarnir de jambon, champignons, olives et mozzarella.\nCuire 10 à 12 minutes."),
 R("omelette-champignons", "Omelette aux champignons et salade", P, 1, 1, 10, 10, [VEG],
   [("Œufs", 8), ("Champignons de Paris", 300), ("Beurre", 20), ("Persil", 1), ("Salade verte", 1), ("Huile d'olive", 2), ("Vinaigre", 1)],
   "Faire sauter les champignons émincés au beurre, saler, poivrer.\nBattre les œufs avec le persil haché, les verser sur les champignons et cuire à feu moyen en ramenant les bords vers le centre.\nServir avec la salade assaisonnée d'huile et de vinaigre."),
 R("croque-monsieur", "Croque-monsieur", P, 1, 1, 10, 10, [ENF],
   [("Pain de mie", 8), ("Jambon blanc", 4), ("Gruyère râpé", 120), ("Crème fraîche", 80), ("Beurre", 30), ("Salade verte", 1)],
   "Tartiner 4 tranches de crème, ajouter jambon et gruyère, refermer avec les autres tranches.\nBeurrer l'extérieur, dorer à la poêle des deux côtés, ou gratiner au four à 200 °C avec du gruyère par-dessus.\nServir avec de la salade."),
 R("steak-puree", "Steak haché, purée maison et haricots verts", P, 1, 1, 20, 25, [ENF],
   [("Steak haché", 4), ("Pommes de terre", 1000), ("Lait", 150), ("Beurre", 50), ("Haricots verts", 400)],
   "Cuire les pommes de terre à l'eau salée 20 minutes, les écraser avec le lait chaud et le beurre.\nCuire les haricots verts 10 minutes.\nPoêler les steaks à la demande."),
 R("gratin-pates-jambon", "Gratin de pâtes au jambon", P, 1, 1, 15, 25, [FOUR, ENF],
   [("Pâtes", 300), ("Jambon blanc", 4), ("Lait", 400), ("Farine", 30), ("Beurre", 30), ("Gruyère râpé", 150)],
   "Cuire les pâtes 2 minutes de moins que sur le paquet.\nBéchamel : beurre, farine, lait peu à peu, en fouettant. Saler, poivrer.\nMélanger pâtes, jambon en morceaux et béchamel dans un plat, couvrir de gruyère.\nGratiner 20 minutes à 200 °C."),
 R("poulet-moutarde", "Poulet à la moutarde", P, 1, 1, 10, 40, [UNE],
   [("Cuisses de poulet", 4), ("Moutarde", 3), ("Crème fraîche", 200), ("Oignon", 2), ("Vin blanc", 100), ("Pommes de terre", 800)],
   "Dorer les cuisses de poulet à la cocotte, ajouter les oignons émincés.\nDéglacer au vin blanc, ajouter moutarde et crème, couvrir et cuire 35 minutes à feu doux.\nServir avec des pommes de terre vapeur."),
 R("saucisses-lentilles", "Saucisses aux lentilles", P, 1, 1, 10, 35, [CONG, UNE],
   [("Saucisses", 6), ("Lentilles vertes", 300), ("Carottes", 2), ("Oignon", 1), ("Ail", 1), ("Thym", 1)],
   "Dorer les saucisses piquées, réserver.\nFaire revenir oignon, carottes en dés et ail, ajouter les lentilles rincées, le thym et 3 fois leur volume d'eau.\nRemettre les saucisses, cuire 30 minutes à frémissement. Saler en fin de cuisson."),
 R("curry-pois-chiches", "Curry de pois chiches et épinards", P, 1, 1, 10, 25, [VEG, LEG, UNE],
   [("Pois chiches", 2), ("Épinards", 300), ("Lait de coco", 400), ("Tomates concassées", 1), ("Oignon", 1), ("Ail", 2), ("Curry en poudre", 2), ("Riz", 300)],
   "Faire revenir oignon et ail, ajouter le curry.\nAjouter tomates, lait de coco et pois chiches égouttés, mijoter 15 minutes.\nAjouter les épinards en fin de cuisson, laisser tomber 3 minutes.\nServir avec du riz."),
 R("pates-sauce-tomate", "Pâtes à la sauce tomate maison", P, 1, 1, 10, 25, [VEG, ENF],
   [("Pâtes", 400), ("Tomates concassées", 2), ("Oignon", 1), ("Ail", 2), ("Huile d'olive", 2), ("Parmesan", 40)],
   "Faire suer l'oignon et l'ail dans l'huile, ajouter les tomates, saler, poivrer. Mijoter 20 minutes.\nCuire les pâtes, les mélanger à la sauce, parsemer de parmesan."),
 R("tarte-poireaux-chevre", "Tarte aux poireaux et au chèvre", P, 1, 1, 20, 35, [VEG, FOUR],
   [("Pâte brisée", 1), ("Poireaux", 4), ("Chèvre en bûche", 1), ("Œufs", 2), ("Crème fraîche", 150), ("Beurre", 20)],
   "Faire fondre les poireaux émincés au beurre 10 minutes.\nÉtaler la pâte dans un moule, garnir de poireaux.\nBattre œufs et crème, verser, poser les rondelles de chèvre.\nCuire 35 minutes à 180 °C."),
 R("wraps-poulet", "Wraps au poulet et crudités", P, 1, 2, 15, 10, [ENF],
   [("Wraps", 8), ("Blancs de poulet", 3), ("Salade verte", 1), ("Tomates", 3), ("Concombre", 1), ("Yaourt nature", 2), ("Ail", 1), ("Citron", 1)],
   "Couper le poulet en lanières et le poêler 8 à 10 minutes.\nSauce : yaourt, ail écrasé, jus de citron, sel.\nGarnir les wraps de salade, tomates, concombre, poulet et sauce, puis rouler."),
 R("boulettes-tomate", "Boulettes de bœuf à la sauce tomate", P, 2, 1, 25, 25, [ENF, CONG],
   [("Viande hachée de bœuf", 500), ("Œufs", 1), ("Chapelure", 50), ("Oignon", 1), ("Ail", 2), ("Persil", 1), ("Tomates concassées", 2), ("Pâtes", 400)],
   "Mélanger viande, œuf, chapelure, oignon et persil hachés, ail, sel, poivre. Former des boulettes.\nLes dorer à la poêle, ajouter les tomates et mijoter 20 minutes.\nServir avec les pâtes."),
 R("roti-porc-carottes", "Rôti de porc à la moutarde et carottes", P, 1, 2, 15, 75, [FOUR],
   [("Rôti de porc", 1000), ("Moutarde", 3), ("Carottes", 6), ("Oignon", 2), ("Huile", 1), ("Thym", 1), ("Pommes de terre", 800)],
   "Préchauffer le four à 190 °C.\nBadigeonner le rôti de moutarde, le saler, le poivrer, parsemer de thym.\nEntourer de carottes, oignons et pommes de terre en morceaux, filet d'huile.\nCuire environ 1 h 15, en arrosant. Vérifier que le centre n'est plus rosé."),
 R("cabillaud-haricots", "Cabillaud, haricots verts et pommes de terre", P, 1, 3, 10, 25, [LEG],
   [("Filets de cabillaud", 4), ("Haricots verts", 500), ("Pommes de terre", 800), ("Citron", 1), ("Beurre", 40), ("Persil", 1)],
   "Cuire les pommes de terre 20 minutes à l'eau, les haricots verts 10 minutes.\nPoêler ou pocher le cabillaud 6 à 8 minutes.\nFondre le beurre avec le jus de citron et le persil haché, napper le poisson."),
 R("crevettes-ail-riz", "Crevettes à l'ail et au citron, riz", P, 1, 3, 10, 15, [],
   [("Crevettes", 500), ("Riz", 300), ("Ail", 3), ("Persil", 1), ("Beurre", 30), ("Citron", 1)],
   "Cuire le riz.\nFaire sauter les crevettes au beurre 3 à 4 minutes avec l'ail haché.\nAjouter le jus de citron et le persil, servir sur le riz."),
 R("dahl-lentilles-corail", "Dahl de lentilles corail", P, 1, 1, 10, 25, [VEG, LEG, UNE],
   [("Lentilles corail", 300), ("Oignon", 1), ("Ail", 2), ("Tomates concassées", 1), ("Lait de coco", 200), ("Curry en poudre", 1), ("Cumin", 1), ("Riz", 300)],
   "Faire revenir oignon et ail avec le curry et le cumin.\nAjouter lentilles rincées, tomates, lait de coco et 500 ml d'eau.\nCuire 20 minutes en remuant, jusqu'à obtenir une purée épaisse. Servir avec du riz."),
 R("pates-epinards-feta", "Pâtes aux épinards et à la feta", P, 1, 1, 10, 15, [VEG],
   [("Pâtes", 400), ("Épinards", 300), ("Feta", 200), ("Ail", 2), ("Crème fraîche", 100), ("Huile d'olive", 1)],
   "Cuire les pâtes.\nFaire revenir l'ail, ajouter les épinards, laisser tomber puis ajouter la crème.\nMélanger aux pâtes avec la feta émiettée."),
 R("salade-nicoise", "Salade niçoise", P, 1, 2, 25, 15, [LEG],
   [("Thon en boîte", 2), ("Œufs", 4), ("Tomates", 4), ("Haricots verts", 300), ("Pommes de terre", 500), ("Olives", 100), ("Salade verte", 1), ("Huile d'olive", 4), ("Vinaigre", 1), ("Moutarde", 1)],
   "Cuire les œufs 10 minutes, les pommes de terre 20 minutes et les haricots verts 8 minutes. Laisser refroidir.\nDresser la salade, les légumes, les œufs en quartiers, le thon et les olives.\nVinaigrette : moutarde, vinaigre, huile, sel, poivre."),
 R("couscous", "Couscous poulet et merguez", P, 2, 2, 40, 50, [REC],
   [("Cuisses de poulet", 4), ("Merguez", 4), ("Semoule", 400), ("Carottes", 4), ("Courgettes", 3), ("Navets", 2), ("Pois chiches", 1), ("Oignon", 2),
    ("Tomates concassées", 1), ("Ras-el-hanout", 2), ("Huile", 2)],
   "Dorer le poulet avec les oignons dans l'huile, ajouter ras-el-hanout, tomates et 1 litre d'eau.\nAjouter carottes et navets, cuire 25 minutes, puis courgettes et pois chiches 20 minutes.\nGriller les merguez à part.\nHydrater la semoule avec de l'eau bouillante salée, l'égrainer à la fourchette avec un peu d'huile. Servir avec le bouillon."),
 R("gratin-endives-jambon", "Gratin d'endives au jambon", P, 1, 1, 20, 40, [FOUR],
   [("Endives", 8), ("Jambon blanc", 8), ("Lait", 500), ("Farine", 40), ("Beurre", 40), ("Gruyère râpé", 120)],
   "Cuire les endives 15 minutes à l'eau salée, bien les égoutter et les presser.\nLes enrouler dans le jambon, les ranger dans un plat.\nBéchamel : beurre, farine, lait. La verser sur les endives, parsemer de gruyère.\nGratiner 25 minutes à 200 °C."),
 R("spaghetti-bolognaise", "Spaghetti bolognaise", P, 1, 1, 15, 45, [ENF, CONG],
   [("Pâtes", 400), ("Viande hachée de bœuf", 500), ("Tomates concassées", 2), ("Oignon", 1), ("Carottes", 1), ("Ail", 2), ("Concentré de tomates", 2), ("Parmesan", 50), ("Huile d'olive", 1)],
   "Faire revenir oignon, carotte râpée et ail, ajouter la viande et la faire dorer.\nAjouter concentré et tomates, saler, poivrer. Mijoter 40 minutes à feu doux.\nServir sur les pâtes avec du parmesan."),
 R("poulet-basquaise", "Poulet basquaise", P, 2, 2, 25, 50, [UNE],
   [("Cuisses de poulet", 4), ("Poivrons", 3), ("Tomates concassées", 1), ("Oignon", 2), ("Ail", 2), ("Paprika", 2), ("Huile d'olive", 2), ("Riz", 300)],
   "Dorer les cuisses de poulet dans l'huile, réserver.\nFaire revenir oignons et poivrons en lanières, ajouter ail, paprika et tomates.\nRemettre le poulet, mijoter 40 minutes à couvert. Servir avec du riz."),
 # ---------------- entrées ----------------
 R("soupe-potiron", "Soupe de potiron", E, 1, 1, 15, 25, [VEG, CONG],
   [("Potiron", 800), ("Oignon", 1), ("Bouillon de légumes", 1), ("Crème fraîche", 100), ("Beurre", 20)],
   "Faire suer l'oignon au beurre, ajouter le potiron en morceaux, le bouillon et de l'eau à hauteur.\nCuire 25 minutes, mixer, ajouter la crème, rectifier l'assaisonnement."),
 R("veloute-poireaux", "Velouté de poireaux et pommes de terre", E, 1, 1, 15, 30, [VEG, CONG],
   [("Poireaux", 4), ("Pommes de terre", 500), ("Oignon", 1), ("Bouillon de légumes", 1), ("Crème fraîche", 100), ("Beurre", 20)],
   "Faire suer l'oignon et les poireaux émincés au beurre.\nAjouter pommes de terre en dés, bouillon et eau à hauteur. Cuire 25 minutes.\nMixer avec la crème, saler, poivrer."),
 R("salade-chevre-chaud", "Salade de chèvre chaud", E, 1, 2, 10, 8, [VEG],
   [("Chèvre en bûche", 1), ("Baguette", 0.5), ("Salade verte", 1), ("Tomates", 2), ("Miel", 2), ("Huile d'olive", 3), ("Vinaigre", 1)],
   "Couper la baguette en tranches, poser une rondelle de chèvre sur chacune, filet de miel.\nGrill du four 6 à 8 minutes.\nServir sur la salade et les tomates assaisonnées d'huile et de vinaigre."),
 R("oeufs-mimosa", "Œufs mimosa", E, 1, 1, 15, 10, [VEG],
   [("Œufs", 6), ("Mayonnaise", 4), ("Moutarde", 1), ("Persil", 1)],
   "Cuire les œufs 10 minutes, les refroidir, les écaler et les couper en deux.\nÉcraser les jaunes avec mayonnaise et moutarde, regarnir les blancs, parsemer de persil haché."),
 R("taboule", "Taboulé", E, 1, 1, 20, 0, [VEG, LEG],
   [("Semoule", 250), ("Tomates", 4), ("Concombre", 1), ("Oignon", 1), ("Citron", 2), ("Huile d'olive", 4), ("Persil", 2)],
   "Hydrater la semoule avec la même quantité d'eau chaude salée, couvrir 5 minutes, égrainer.\nAjouter légumes en petits dés, persil haché, jus de citron et huile.\nLaisser reposer au frais avant de servir.", attente=30),
 R("salade-lentilles-lardons", "Salade de lentilles aux lardons", E, 1, 1, 10, 30, [],
   [("Lentilles vertes", 250), ("Lardons", 150), ("Oignon", 1), ("Carottes", 1), ("Vinaigre", 2), ("Moutarde", 1), ("Huile d'olive", 3), ("Persil", 1)],
   "Cuire les lentilles 25 minutes à l'eau avec la carotte coupée.\nDorer les lardons.\nMélanger lentilles tièdes, lardons, oignon haché, vinaigrette (moutarde, vinaigre, huile) et persil."),
 # ---------------- desserts ----------------
 R("crepes", "Crêpes", D, 1, 1, 10, 20, [VEG, ENF],
   [("Farine", 250), ("Œufs", 3), ("Lait", 500), ("Beurre", 30), ("Sucre", 30)],
   "Fouetter farine, œufs, sucre, puis ajouter le lait peu à peu et le beurre fondu.\nLaisser reposer la pâte 30 minutes.\nCuire de fines couches dans une poêle chaude légèrement huilée.", attente=30),
 R("gateau-yaourt", "Gâteau au yaourt", D, 1, 1, 10, 35, [VEG, ENF, FOUR],
   [("Yaourt nature", 1), ("Sucre", 150), ("Farine", 225), ("Huile", 4), ("Œufs", 3), ("Levure chimique", 1)],
   "Préchauffer le four à 180 °C.\nMélanger le yaourt, le sucre, les œufs, l'huile, puis la farine et la levure.\nVerser dans un moule beurré, cuire 35 minutes."),
 R("mousse-chocolat", "Mousse au chocolat", D, 2, 1, 25, 0, [VEG, ENF],
   [("Chocolat noir", 200), ("Œufs", 6), ("Sucre", 20)],
   "Faire fondre le chocolat avec 3 cuillères à soupe d'eau, laisser tiédir.\nIncorporer les jaunes. Monter les blancs en neige avec le sucre.\nIncorporer délicatement les blancs au chocolat. Réfrigérer au moins 3 heures.\nAttention : œufs crus, à éviter pour les très jeunes enfants et les femmes enceintes.", attente=180),
 R("riz-au-lait", "Riz au lait", D, 1, 1, 5, 40, [VEG, ENF, UNE],
   [("Riz", 150), ("Lait", 1000), ("Sucre", 80), ("Sucre vanillé", 1)],
   "Rincer le riz, le porter à ébullition 2 minutes dans l'eau, l'égoutter.\nLe cuire dans le lait avec les sucres, 35 à 40 minutes à feu doux, en remuant souvent.\nSe mange tiède ou froid."),
 R("tarte-pommes", "Tarte aux pommes", D, 1, 1, 20, 35, [VEG, ENF, FOUR],
   [("Pâte brisée", 1), ("Pommes", 5), ("Compote de pommes", 200), ("Sucre", 40), ("Beurre", 20)],
   "Préchauffer le four à 180 °C.\nÉtaler la pâte, la piquer, la couvrir de compote.\nDisposer les pommes en lamelles, saupoudrer de sucre, ajouter des noisettes de beurre.\nCuire 35 minutes."),
 R("fondant-chocolat", "Fondant au chocolat", D, 1, 1, 15, 20, [VEG, ENF, FOUR],
   [("Chocolat noir", 200), ("Beurre", 150), ("Œufs", 4), ("Sucre", 100), ("Farine", 50)],
   "Préchauffer le four à 180 °C.\nFaire fondre chocolat et beurre. Fouetter œufs et sucre, ajouter le chocolat, puis la farine.\nVerser dans un moule beurré, cuire 18 à 20 minutes : le centre doit rester un peu mou."),
 R("crumble-pommes", "Crumble aux pommes", D, 1, 1, 20, 35, [VEG, ENF, FOUR],
   [("Pommes", 6), ("Farine", 150), ("Beurre", 100), ("Sucre", 100)],
   "Préchauffer le four à 180 °C.\nCouper les pommes en dés, les mettre dans un plat avec un peu de sucre.\nDu bout des doigts, mélanger farine, beurre froid en dés et sucre pour obtenir des miettes. Les répartir sur les pommes.\nCuire 35 minutes, jusqu'à ce que le dessus soit doré."),
 R("pain-perdu", "Pain perdu", D, 1, 1, 10, 10, [VEG, ENF],
   [("Baguette", 1), ("Lait", 400), ("Œufs", 3), ("Sucre", 50), ("Beurre", 30)],
   "Couper le pain rassis en tranches épaisses.\nBattre œufs, lait et sucre, y tremper les tranches.\nDorer dans le beurre à la poêle, 3 à 4 minutes de chaque côté."),
]

import glob, unicodedata
RAYON_ABR = {"F": FL, "B": BO, "C": CR, "E": EP, "P": BL, "S": SU, "D": BS}
CAT_ABR = {"P": "Plat", "E": "Entrée", "A": "Accompagnement", "D": "Dessert", "G": "Goûter", "O": "Apéritif"}
TAG_ABR = {"v": VEG, "l": LEG, "e": ENF, "r": REC, "f": FOUR, "u": UNE, "c": CONG, "a": "airfryer"}

def sans_accents(t):
    return "".join(c for c in unicodedata.normalize("NFD", t.lower()) if unicodedata.category(c) != "Mn")

def charger_lots():
    """Lit tools/lots/*.txt. Lignes '@Nom|unité|R' = nouvel ingrédient du catalogue ; lignes
    'slug|Nom|cat|diff|budget|prép|cuisson|attente|tags|emoji|Ing:qté, Ing:qté|étape / étape' = recette."""
    sortie = []
    for chemin in sorted(glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), "lots", "*.txt"))):
        for n, ligne in enumerate(open(chemin, encoding="utf-8"), 1):
            ligne = ligne.strip()
            if not ligne or ligne.startswith("#"): continue
            ou = f"{os.path.basename(chemin)}:{n}"
            if ligne.startswith("@"):
                nom, unite, ray = ligne[1:].split("|")
                if nom in CATALOGUE: sys.exit(f"{ou}: ingrédient déjà au catalogue : {nom}")
                CATALOGUE[nom] = (unite, RAYON_ABR[ray])
                continue
            c = [x.strip() for x in ligne.split("|")]
            if len(c) != 12: sys.exit(f"{ou}: {len(c)} champs au lieu de 12 : {ligne[:60]}")
            slug, nom, cat, diff, bud, prep, cuis, att, tags, emoji, ings, etapes = c
            try:
                ing = []
                for x in ings.split(","):
                    k, q = x.strip().rsplit(":", 1)
                    if k.strip() not in CATALOGUE: sys.exit(f"{ou}: ingrédient inconnu « {k.strip()} »")
                    ing.append((k.strip(), float(q) if "." in q else int(q)))
                r = R(slug, nom, CAT_ABR[cat], int(diff), int(bud), int(prep), int(cuis), [TAG_ABR[t] for t in tags], ing,
                      "\n".join(e.strip() for e in etapes.split(" / ")), attente=int(att))
            except (KeyError, ValueError) as e:
                sys.exit(f"{ou}: erreur {e!r} dans {ligne[:60]}")
            r["emoji"] = emoji
            sortie.append(r)
    return sortie

def verifier():
    erreurs = []
    ids = [r["id"] for r in RECETTES]
    for i in {x for x in ids if ids.count(x) > 1}: erreurs.append(f"identifiant en double : {i}")
    noms = [sans_accents(r["nom"]) for r in RECETTES]
    for i in {x for x in noms if noms.count(x) > 1}: erreurs.append(f"nom en double : {i}")
    for r in RECETTES:
        if r["categorie"] not in CAT_ABR.values(): erreurs.append(f"{r['nom']}: catégorie")
        if r["difficulte"] not in (1, 2, 3) or r["budget"] not in (1, 2, 3): erreurs.append(f"{r['nom']}: niveau")
        if not r["ingredients"] or not r["notes"]: erreurs.append(f"{r['nom']}: vide")
        for t in r["tags"]:
            if t not in (VEG, FOUR, UNE, CONG, ENF, REC, LEG, "airfryer"): erreurs.append(f"{r['nom']}: étiquette {t}")
        for i in r["ingredients"]:
            lo, hi = 0.25, PLAFONDS.get(i["unite"], 100)
            if i["unite"] in ("g", "ml"): lo = 10
            if i["nom"] in GROS: hi = 60
            if not lo <= i["qte"] <= hi: erreurs.append(f"{r['nom']}: quantité douteuse, {i['nom']} = {i['qte']} {i['unite'] or 'pièce(s)'}")
        if VEG in r["tags"]:
            for i in r["ingredients"]:
                if VIANDE.search(i["nom"]): erreurs.append(f"{r['nom']}: étiquette végétarien avec {i['nom']}")
    return erreurs

# Recettes dont les quantités ne sont pas données pour 4 personnes.
PORTIONS = {"d-x-pulled-beef": 6, "d-x-af-galettes-enfant": 2}

# Quantité maximale plausible par unité (repère les « 500 » saisis en grammes pour un ingrédient compté à la pièce).
PLAFONDS = {"": 16, "g": 3000, "ml": 2000, "cl": 75, "boîte": 6, "tranche": 16, "bouquet": 3, "c. à s.": 12, "c. à c.": 6, "pincée": 5, "sachet": 3}
GROS = {"Biscuits à la cuillère", "Pâte à raviolis", "Gambas", "Huîtres", "Meringues"}
VIANDE = re.compile(r"lardon|jambon|poulet|volaille|bœuf|porc|\bveau|agneau|dinde|canard|saucis|chorizo|merguez|thon|saumon|cabillaud|crevette|anchois|moules|gambas|nuoc|huître|gélatine|morue|haddock|knack|boudin|steak|sardine|viande", re.I)

if __name__ == "__main__":
    RECETTES.extend(charger_lots())
    for r in RECETTES: r["portions"] = PORTIONS.get(r["id"], r["portions"])
    err = verifier()
    # empreinte de l'ancienne version des recettes corrigées : permet de les remplacer sur les téléphones si elles n'y ont pas été modifiées
    marques = os.path.join(os.path.dirname(os.path.abspath(__file__)), "corrections.json")
    if os.path.exists(marques):
        anciennes = json.load(open(marques, encoding="utf-8"))
        for r in RECETTES:
            if r["id"] in anciennes: r["ancienne"] = anciennes[r["id"]]
    if err: print("\n".join(err)); sys.exit(1)
    chemin = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "recettes-depart.json")
    with open(chemin, "w", encoding="utf-8") as f:
        json.dump(RECETTES, f, ensure_ascii=False, indent=1)
    from collections import Counter
    print(len(RECETTES), "recettes", dict(Counter(r["categorie"] for r in RECETTES)))
