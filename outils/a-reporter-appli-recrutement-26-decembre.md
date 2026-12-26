# À reporter dans les applis (26 décembre 2026) : recrutement des Cleaners

Demandé et validé par Michael. Déjà sur le site ; à reprendre dans Android et iOS.

- **Inscription d'un indépendant en 2 étapes** (`inscription-cleaner.js`) : prénom, nom, mobile, commune, SIRET (tout de suite, plus tard ou en création), puis le compte. Raison sociale et adresse viennent du registre. Cela change l'ordre décidé par Vincent le 01/12 ; rien n'est retiré des contrôles : sans SIRET vérifié et dossier validé, aucune mission. Sociétés : 3 étapes, inchangé.
- **Dossier, une étape à la fois** (`dossier-guide.js`) : la prochaine pièce à envoyer, où l'obtenir, « Plus tard ». Les pièces exigées sont les mêmes.
- **Programme Ambassadeur** (`recrutement-iles.js`, `#/ambassadeur`) : fonctions `places_ambassadeurs()` et `mon_programme_ambassadeur()`. Ne rien afficher si `places_ambassadeurs()` renvoie une erreur (base pas encore installée).
- **Liens** : `cleaneroo.fr/recrutement-<île>/?via=facebook` (publicité) et `?parrain=CODE` (parrain).
- **Base** : `outils/base-recrutement.sql`. Contient aussi un correctif : la position des adresses et des zones d'outre-mer était effacée à l'inscription, donc un Cleaner d'outre-mer n'aurait reçu aucune mission.
