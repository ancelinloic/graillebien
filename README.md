# Graillebien

Planificateur de menus et liste de courses, en appli web installable (PWA), hors ligne.

- **Recettes** : nom, nombre de personnes de référence, ingrédients (quantité, unité, rayon), notes.
- **Planning** : midi et soir sur 7 jours, avec le nombre de convives de chaque repas.
- **Courses** : ingrédients de la semaine additionnés, adaptés aux convives, classés par rayon, cochables, partageables.
- **Réglages** : convives par défaut, export/import d'un fichier de sauvegarde.

Les données restent dans le navigateur de l'appareil (localStorage) : rien n'est envoyé sur Internet.
Pensez à exporter une sauvegarde de temps en temps.

## Installer sur Android
Ouvrir l'adresse de l'appli dans Chrome, menu ⋮ puis « Installer l'application » (ou « Ajouter à l'écran d'accueil »).

## Développement
- Aucune dépendance, aucun build : `index.html`, `style.css`, `logique.js`, `app.js`, `sw.js`.
- Tests logique : `node --test tests/logique.test.js`
- Test de parcours complet (navigateur) : `python3 tests/e2e.py` (Playwright + Chrome)
- Après une modification des fichiers, changer `VERSION` dans `sw.js` pour que les appareils se mettent à jour.
