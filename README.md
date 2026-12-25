# Graillebien

Batch cooking, recettes et liste de courses, en appli web installable (PWA), hors ligne.

- **Recettes** : nom, nombre de personnes de référence, ingrédients (quantité, unité, rayon), notes.
- **Batch** (accueil) : on choisit les recettes à cuisiner et le nombre de personnes, puis on suit les étapes, dont les étapes communes.
- **Courses** : une seule liste, avec les ingrédients des recettes du batch additionnés et les articles ajoutés à la main (produits ménagers, hygiène, bébé…), par rayon, cochable, partageable, synchronisée.
- **Réglages** : convives par défaut, export/import d'un fichier de sauvegarde.

Les données restent dans le navigateur de l'appareil (localStorage). Sans synchronisation activée, rien n'est envoyé sur Internet.
Pensez à exporter une sauvegarde de temps en temps.

## Synchronisation entre téléphones (Firebase)
Le code est déjà dans l'appli (`sync.js`) mais reste inactif tant que `firebase-config.js` est vide.
Principe : chaque recette, repas planifié et article coché est synchronisé séparément ; en cas de modification
simultanée, la plus récente gagne ; les suppressions sont propagées ; l'appli reste utilisable hors ligne et se
synchronise au retour du réseau (au démarrage, toutes les 30 s si l'appli est ouverte, après chaque modification).
Les téléphones sont reliés par un « code famille » (20 caractères) à saisir une fois sur chacun.

Pour l'activer :
1. Console Firebase → créer un projet (gratuit, offre Spark).
2. *Authentication* → *Sign-in method* → activer **Anonyme**.
3. *Firestore Database* → créer la base (mode production), puis onglet *Règles* : coller `firestore.rules`.
4. *Paramètres du projet* → ajouter une appli Web → recopier `apiKey` et `projectId` dans `firebase-config.js`.
5. *Authentication* → *Paramètres* → *Domaines autorisés* : ajouter `ancelinloic.github.io`.
6. Pousser le changement : la section « Synchronisation famille » des Réglages devient active.

La clé `apiKey` d'une appli web Firebase n'est pas un secret ; la protection repose sur les règles Firestore et sur le code famille.
Les horloges des téléphones servent à départager les conflits : elles doivent être à l'heure (réglage automatique).

## Installer sur Android
Ouvrir l'adresse de l'appli dans Chrome, menu ⋮ puis « Installer l'application » (ou « Ajouter à l'écran d'accueil »).

## Développement
- Aucune dépendance, aucun build : `index.html`, `style.css`, `logique.js`, `app.js`, `sw.js`.
- Tests logique et synchro : `node --test tests/logique.test.js tests/sync.test.js`
- Parcours complet (navigateur) : `python3 tests/e2e.py`, et deux téléphones synchronisés : `python3 tests/e2e_sync.py` (Playwright + Chrome)
- Après une modification des fichiers, changer `VERSION` dans `sw.js` pour que les appareils se mettent à jour.

## Recettes de départ et filtres

`recettes-depart.json` contient plus de 500 recettes (générées par `tools/generer_pack.py`, qui vérifie la cohérence des ingrédients). Réglages → « Ajouter les recettes de départ » les ajoute sans toucher aux vôtres. Dans l'onglet Recettes, le bouton « Filtres » permet de filtrer par type, difficulté, budget, temps et étiquettes (végétarien, enfants, au four…), et la recherche couvre aussi les ingrédients. `python3 tests/e2e_pack.py` teste ce parcours.

## Batch cooking

Onglet « Batch ». On choisit les recettes avec un nombre de personnes réglable (×2 pour congeler le surplus). Trois onglets : recettes, liste de courses fusionnée, et « Cuisiner » avec l'ordre de préparation et les horaires. `python3 tests/e2e_batch.py` teste ce parcours.

## Choisir une recette dans le batch

Chaque repas ouvre un sélecteur plein écran : la même liste que l'onglet Recettes (recherche par nom ou ingrédient, filtres), avec en haut les recettes récemment choisies. Le même sélecteur sert à ajouter une recette à une session de batch cooking. `python3 tests/e2e_selecteur.py` le teste.

## Étapes communes (batch cooking)

Dans l'onglet « Cuisiner », l'appli repère les préparations partagées par plusieurs recettes (oignon, ail, carottes, pommes de terre, herbes, viandes à dorer, fromage à râper…) : un total à émincer/couper une seule fois, la répartition par recette, et les étapes « faire revenir » déjà faites sont barrées. Le décryptage lit le texte des étapes avec la liste d'ingrédients de la recette (verbes : faire revenir, suer, blondir, dorer), donc il fonctionne aussi pour les recettes écrites à la main ; l'éditeur indique ce qui est reconnu. Un bouton « Ne pas regrouper » permet d'écarter un regroupement. Vérifiez la liste avant de vous lancer : tout regroupement peut être écarté. Les durées ne sont pas recalculées.

La session de batch cooking est enregistrée et synchronisée comme le reste : recettes choisies, portions, heure de départ, cases cochées (courses, étapes, étapes communes). Elle vit dans son propre onglet : changer d'onglet ne l'efface pas. Seul « Recommencer » la vide (sur tous les téléphones). En cas de modification simultanée de la liste des recettes, la plus récente l'emporte.

## Collections de recettes

Au-dessus de la liste (onglet Recettes et sélecteurs), une rangée d'onglets à faire défiler : Express, Fêtes & invités, Terroir français, Cuisine du monde (Italie, Asie, Orient & Méditerranée, Amériques, Europe), Sucré, Petits prix, Végétarien, Léger, Pour les enfants, À congeler. Une recette peut figurer dans plusieurs collections ; les onglets vides sont masqués et le nombre de recettes est affiché. Ils se combinent avec la recherche et les filtres. Le bouton « 🎲 Surprends-moi » tire une recette au hasard dans la sélection affichée. L'origine d'une recette est devinée d'après son nom ; le champ « Cuisine » de l'éditeur permet de la corriger. Les collections sont calculées : rien à étiqueter à la main.

## Catégories maîtresses

Quatre grands onglets en haut de la liste (plus « Tout ») : 🥗 Entrées, 🥂 Apéritifs, 🍽️ Plats (accompagnements inclus) et 🍰 Desserts (goûters inclus). Dans chacun, la rangée de sous-catégories (Express, Fêtes, Terroir français, Cuisine du monde, Petits prix, Végétarien… ) ne montre que ce qui existe dans ce genre, avec ses propres comptes. La catégorie « Apéritif » est choisissable dans l'éditeur. Le pack compte 536 recettes (27 nouveaux apéritifs, tools/lots/10-aperitifs.txt) ; les téléphones qui avaient déjà le pack reçoivent automatiquement les nouveaux apéritifs et le reclassement, une seule fois, sans ressusciter les recettes supprimées.

Fêtes de fin d'année : 50 recettes « d-fe-… » (tools/lots/11-noel-fetes.txt : huîtres, foie gras, chapon, dinde, bûches, vin chaud…), toutes dans la collection « Fêtes & invités », réparties dans les quatre genres. Le pack compte 1 210 recettes.

Catalogue élargi : environ 480 recettes « d-x-… » (lots 13 à 21 de tools/lots : régions de France, Asie, Méditerranée et Amériques, végétarien, express, batch et congélation, enfants, pâtisserie, plats variés). Les téléphones déjà installés les reçoivent une seule fois au prochain lancement (migration `graillebien.pack.maj3`), sans toucher à vos recettes ni ressusciter celles que vous avez supprimées. Temps et quantités sont indicatifs : à relire en cuisinant.

## Synchro : coût en lectures Firebase

Le forfait gratuit de Firestore autorise environ 50 000 lectures par jour. Avant, chaque synchro (toutes les 30 s écran allumé, à chaque retour dans l'appli et après chaque modification) relisait tous les éléments (plus de 700 avec le pack) : quelques dizaines de minutes d'usage suffisaient à épuiser le quota, et la synchro s'arrêtait jusqu'à la remise à zéro (minuit heure du Pacifique, soit 9 h en France). Désormais chaque élément écrit porte une date serveur (`srv`) et la synchro ne relit que ce qui a changé depuis la dernière fois (une lecture si rien de neuf). Une lecture complète a lieu au premier passage, avec le bouton « Synchroniser maintenant » et au moins toutes les 12 h. En cas de quota dépassé, l'appli l'indique clairement.

## Décembre 2026 : planning retiré, courses unifiées, recettes corrigées
- L'onglet Planning n'existe plus ; les anciens repas restent dans les données (et la synchro), sans être affichés.
- Articles manuels : `donnees.articles`, synchronisés sous la clé `m:<id>`. « Recommencer » un batch ne les efface pas.
- Lettres à droite des listes de recettes (appui ou glissement du doigt).
- 258 recettes du pack corrigées (unités, ingrédients manquants ou faux, étapes, étiquette végétarien). `tools/corrections.json` contient l'empreinte de leur ancienne version : un téléphone ne remplace une recette que si elle n'y a pas été modifiée. Le générateur refuse maintenant les quantités invraisemblables et les viandes étiquetées « végétarien ».

## Airfryer
144 recettes « à l'airfryer » (tools/lots/23-airfryer.txt et 24-airfryer-2.txt) pour un double panier de 8,5 L (Cosori CAF-R901), étiquette `airfryer` et collection dédiée. Temps tirés des tableaux du livret Cosori, avec 2 à 3 minutes de plus quand les deux paniers tournent. Le mode Broil ne fonctionne que sur un panier. Migration `graillebien.pack.maj7`.
