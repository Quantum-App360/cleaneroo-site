# Contrôle automatique des écrans : consignes de la tâche planifiée de nuit

Décision de Michael (10/12/2026) : « que le robot lance une analyse régulière et corrige automatiquement les problèmes relevés »,
avec un tableau de bord de suivi (back-office › Pilote › Contrôle automatique).

## Chaque nuit
1. Récupérer le dépôt `Quantum-App360/cleaneroo-site` (branche `main`).
2. Installer Playwright si besoin (`pip install playwright --break-system-packages && python3 -m playwright install chromium`).
3. Lancer `python3 outils/controle_ecrans.py` (environ 6 minutes). Il écrit `assets/data/controle/dernier.json`.
4. Lire la liste des problèmes. Corriger **seulement** ce qui est sans risque :
   - texte non traduit ou dans une autre langue : ajouter ou corriger la traduction dans `assets/js/traductions.js`
     (4 langues : français, anglais, italien, espagnol ; jamais de mélange de langues sur un écran) ;
   - mise en page : bouton coupé, élément qui déborde, éléments qui se chevauchent (CSS, sans changer le sens de l'écran) ;
   - bouton sans nom (ajouter un `aria-label` traduit), lien ou image cassés quand la bonne adresse est évidente.
5. Ne **jamais** toucher seul : les prix et les règles (`regles.js`, `catalogue.js`, `estimation.js`), les contrats et textes légaux,
   la base Supabase, les paiements, les promesses faites aux clients ou aux Cleaners. Ces problèmes restent signalés, sans correction.
6. Relancer les tests (`tests.html` : tous doivent passer) et le contrôle. Si un test échoue, annuler la correction en cause.
7. Relancer `python3 outils/controle_ecrans.py --corrections "<ce qui a été corrigé, en une phrase simple>"` (une option par correction),
   pour que le tableau de bord montre ce qui a été corrigé et ce qui reste.
8. Augmenter `VERSION` dans `outils/generer_pages.py` si des fichiers du site ont changé, lancer `python3 outils/generer_pages.py`,
   enregistrer (message en français) et envoyer sur `main`.

## Limites connues
- Le robot de nuit tourne dans un environnement qui n'a pas accès aux fonds de carte : il voit moins de choses sur les cartes que le
  contrôle lancé depuis la démo (« Contrôle des écrans »), qui reste utile de temps en temps.
- Il ne corrige pas l'application Android (elle sera mise au niveau du site plus tard).
