# À reporter dans l'appli : prestations extérieures (22 décembre 2026)

Le site fait référence : reprendre les valeurs exactes de `catalogue.js`, `regles.js`, `estimation.js`, `controle.js`, `traductions.js`.

- **Regles.kt** : `MINIMUM_COMMANDE_EXTERIEURS_C = 4000` (rubriques `outdoor` et `pool`) ; `ACCES_TOIT_OUVERT` ; `LIEUX_SUR_TOIT`, `accesToit` ;
  `formationsExigees` ajoute `hauteur` pour l'accès au toit.
- **Catalogue.kt** : types `facade` et `panneaux` (12 m²/h, 2 h min.) avec leur propre cadence ; tâches `portail`, `graffiti`, `fientes`,
  `etat_panneaux`, `cheneaux` ; démoussage « par brossage et lavage (sans biocide) » ; formule « Remise en état » ; vues photo suggérées.
- **Reservation.kt / Estimation** : la cadence et le minimum du type de lieu remplacent ceux de la formule ; `surDevis` du type de lieu.
- **ControlePieces.kt** : zones `outdoor` (selon le type de lieu) et `pool` (bassin, avant de partir).
- **Dossier.kt / PrestationsCleaneur.kt** : activité RC Pro `toiture`.
- **formations.json** : copier `assets/data/formations.json` du site.

## Serveur
- `outils/base-toitures-2212.sql` : appliqué.
- Fonction `paiement` : à redéployer sur le nouveau commit avant l'ouverture des réservations (sinon le serveur calcule les anciens prix).

## Suite du 22 décembre au soir (23 h 45)
- `ACCES_TOIT_OUVERT = true` : types `toiture` et `panneaux_toit` affichés, sur devis ; règle en base appliquée (`outils/base-toitures-2212.sql`).
- `facade` : 45 €/h, 9 m²/h ; `panneaux` : 45 €/h, 12 m²/h (`tauxC` propre au type de lieu, dans l'estimation).
- ControlePieces.kt : zones `leisure` et `boat` selon la formule (`zonesMobiles` dans `controle.js`).
- Occasion « Avant l'hiver » (`tachesEnPlus`), forfaits de saison et pack Villa : `assets/js/forfaits-exterieurs.js`, étape `piscine_nettoyage`, `packVilla`.
- Météo : `assets/js/meteo-exterieur.js` ; notifications envoyées par la base (`outils/base-alerte-meteo-2212.sql`, chaque heure).
