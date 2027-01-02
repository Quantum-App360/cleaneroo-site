# Cleaneroo – site (cleaneroo.fr) : consignes pour Claude

Les consignes complètes sont dans le dépôt de l'application (`Quantum-App360/Cleanova`, fichier `CLAUDE.md`, et `REPRISE.md`).
Rappels essentiels pour ce dépôt :

- **Toujours récupérer avant de travailler** (décision de Michael, 10/12/2026) : plusieurs personnes et un robot de nuit
  (contrôle des écrans, 3 h 17) envoient sur GitHub. Au début de chaque séance et juste avant chaque envoi : `git pull --rebase`.
  En cas de conflit sur des fichiers générés (pages HTML, `tests.html`, `VERSION` de `outils/generer_pages.py`) : garder la version
  distante, prendre une `VERSION` plus grande que la distante, puis relancer `python3 outils/generer_pages.py`.
  Ne jamais écraser le travail des autres (pas de `push --force`).
- **Décideurs** (Michael, 25/12/2026) : Michael et Vincent décident à égalité, chacun peut décider seul. Une décision demandée « à Michael » peut aussi être prise par Vincent, et inversement ; ne jamais écrire que seul l'un des deux décide.
- Répondre en français, simplement. Messages d'enregistrement (commits) en français.
- Site et application toujours ensemble ; prix et règles dans `assets/js/regles.js`, `catalogue.js`, `estimation.js` (et leurs copies Kotlin).
- 4 langues (français, anglais, italien, espagnol), jamais de mélange sur un écran. Pas d'emoji sur le site.
- Après une modification : `VERSION` dans `outils/generer_pages.py`, `python3 outils/generer_pages.py`, tous les tests de `tests.html` réussis, puis envoyer sur `main`.
- **Apprendre des failles** (demande de Michael, 26/12/2026) : lire `assets/data/controle/apprentissage.json` avant de travailler et appliquer
  ses règles ; après chaque panne ou défaut corrigé, y ajouter la leçon (cause, règle, prévention) et, si possible, un test dans `tests.html`.
- **Textes juridiques toujours à jour** (demande de Michael, 02/01/2027) : toute nouveauté qui touche des données, un prix, une option, un
  prestataire ou une durée met à jour, dans le même enregistrement, `assets/js/legal.js` (4 langues, date `MAJ_TEXTES`) et le document
  « Registre des activités de traitement de Cleaneroo ». Vérifier que chaque durée annoncée est vraiment appliquée en base.
