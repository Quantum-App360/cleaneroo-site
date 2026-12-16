# Refonte Luxury Tech : phase 1, audit de l'existant (16/12/2026)

## Ce qui existe (à garder et améliorer, ne pas recréer)

- **Site** en JavaScript sans framework (modules ES), une seule page (`index.html`) et des routes `#/…` :
  - **36 routes publiques** : réserver, estimer, devenir Cleaner, sans SIRET, CESU, TESE, outre-mer, lancement, messages, notifications, tableau, carte, formation…
  - **7 espaces de compte** : particulier, pro (conciergerie), entreprise, hôtellerie, Cleaner, salarié CESU ou TESE, création de compte.
  - **Back-office** `gestion.html` : 78 onglets et sous-onglets, regroupés par groupes.
  - **Démo** `demo.html`, pages `carte.html` et `tests.html` (857 tests).
- **Données et règles** :
  - Supabase : comptes, demandes, paiement Stripe, factures, CESU et TESE, compteurs outre-mer.
  - `regles.js` : la seule source des prix et des règles, copiée dans l'application Android (`Regles.kt`, `ReglesSite.kt`).
- **Style** :
  - `assets/style.css` (489 Ko, 97 Ko compressé), avec 49 jetons de couleur dans `:root` : bleu `#0596C4` → `#04BEE5` → `#0DC88D`, corail `#FA8C66`, or `#F5C451`, encre `#0B2F33`.
  - Mode Cleaner sombre (`body.mode-cleaneur`, 58 règles).
  - 98 animations, déjà 25 blocs « réduire les animations » et 26 effets de verre.
- **Illustrations de Vincent** : `assets/img/espaces`, `rubriques` (client et Cleaner pour chaque prestation), `outre-mer`. Images en webp avec variantes 640 et 780.
- **Robots** : contrôle des écrans 2 fois par jour (à 3 h 17 et 15 h 17), avec apprentissage.

## Mesures

| Mesure | Téléphone (390 px) | Ordinateur (1440 px) |
|---|---|---|
| Fichiers chargés à l'accueil | 120 | 121 |
| Poids compressé à l'accueil | environ 1,34 Mo | environ 1,44 Mo |
| Chargement en local | 0,9 s | 0,6 s |

- Les traductions (1,4 Mo) ne sont pas chargées en français, seulement à l'usage : c'est bien.
- `reserver.js` (51 Ko compressé) et `hotellerie.js` (42 Ko) sont chargés dès l'accueil alors qu'ils pourraient attendre le clic.

## Risques pour la refonte

1. **388 couleurs différentes écrites en dur** dans `style.css`, en plus des jetons. Changer les jetons ne suffira pas à changer tout le style, et réécrire la feuille entière casserait des écrans. Le nouveau design doit donc être une **couche à part**, activée par une classe sur `body`, qui n'agit que lorsqu'elle est allumée.
2. **Budget de 1,5 Mo déjà presque atteint à l'accueil** sur ordinateur. Toute 3D doit se charger à la demande, et on peut gagner environ 90 Ko en retardant `reserver.js` et `hotellerie.js`.
3. **Plusieurs écrivains en même temps** : le robot de nuit, Vincent et les autres séances envoient sur GitHub. Il faut toujours récupérer avant d'envoyer, et ne jamais réécrire un fichier généré.
4. **Les applications** (Android en Compose, iOS en SwiftUI) ont leur propre thème. Le design system doit y être reporté à la main, avec les mêmes valeurs.
5. **Effets de verre** sur les téléphones modestes : déjà 26 utilisés, à alléger en mode léger.
6. **Textes** : chaque nouveau texte doit exister dans les 4 langues, sinon le test « pas de mélange » échoue.

## Décisions pour la suite

- Phase 2 : feuille séparée `assets/luxury-tech.css`, chargée seulement par la page de démonstration `#/design-system`. Elle ne change rien ailleurs tant que Michael n'a pas validé.
- Phase 3 : interrupteur `NOUVEAU_DESIGN` (éteint par défaut), qui ajoute la classe `lt` sur `body` et charge la feuille. Éteint, rien ne change.
