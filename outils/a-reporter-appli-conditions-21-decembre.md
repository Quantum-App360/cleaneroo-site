# À reporter dans l'appli : conditions et contrat (21 décembre 2026, lot 1)

Le dépôt de l'appli n'est pas accessible depuis l'outil du site : ces changements sont à faire dans l'appli, à l'identique.

## Regles.kt
- `OFFRE_LANCEMENT_FIN_INSCRIPTION` : `"2027-01-31"` → `"2027-02-28"` (commentaire : « Cleaners inscrits jusqu'au 28 février 2027 »).
  Ne pas toucher à l'offre « Conciergerie fondatrice » (31 janvier 2027).
- `AVERTISSEMENTS_MAX` : `2` → `3` (avertissements autorisés sur 12 mois ; au suivant, le compte est désactivé).
- Nouvelles constantes : `FIDELITE_A_PARTIR_DE = 3`, `COMMISSION_FIDELITE_GRATUIT_PB = 1500`, `COMMISSION_FIDELITE_PRO_PB = 900`.
- Nouvelles fonctions : `avertissementsComptes(dates, maintenant)` (avertissements des 12 derniers mois) et `compteDesactive(dates, maintenant)`
  (vrai au-delà de `AVERTISSEMENTS_MAX`), même calcul que `regles.js`.
- `REMISE_CLEANEUR_MAX_PCT` et `HAUSSE_CLEANEUR_MAX_PCT` : vérifier s'ils servent encore dans l'appli (ils ne servent plus sur le site) et le signaler.

## Legal.kt (conditions générales)
- « Cleaner(s) » au lieu de « Cleaneur(s) » dans tous les textes.
- Article « Cleaners » : « {moisOffre} mois de formule Pro offerts aux Cleaners inscrits jusqu'au {finOffre}, à compter de leur première mission ;
  à la fin, retour automatique en formule Gratuite, sans prélèvement. » (`finOffre` = date longue avec l'année, dans la langue affichée).
- Article « Échanges et coordonnées », dernière phrase : « À partir de la {fideliteN}e mission réalisée pour un même client, la commission du Cleaner
  passe à {commissionFideliteGratuit} % en formule Gratuite et {commissionFidelitePro} % en formule Pro. »
- Article « Paiement et factures » : texte entièrement remplacé (même circuit et mêmes mots que le contrat) — voir `assets/js/legal.js`.

## Dossier.kt (contrat)
- `CONTRAT_VERSION = "2026-12-f"` (garder la ligne de la version 2026-12-e en commentaire).
- « Cleaner(s) » au lieu de « Cleaneur(s) ».
- Article « Prix, commission et formules » : phrase client fidèle ajoutée avant « Sur une mission de renfort… » (mêmes valeurs que ci-dessus).
- Article « Paiement par le client et commission » : « validation de la mission » → « validation de la prestation ».

## FormulesCleaneur.kt
- Commentaires : 31 janvier → 28 février 2027 (l'affichage suit `OFFRE_LANCEMENT_FIN_INSCRIPTION`).

## Écran « Fiabilité et engagements » (avertissements)
- « banni » → « désactivé » ; « Vous avez droit à {max} avertissements sur 12 mois : au suivant, votre compte est désactivé. »
- Le compteur affiche `n / 3` (valeur renvoyée par la base, sinon `AVERTISSEMENTS_MAX`).
