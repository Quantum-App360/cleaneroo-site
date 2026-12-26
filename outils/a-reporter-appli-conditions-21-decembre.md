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

# Suite du 21 décembre : toutes les missions ouvertes à tous les Cleaners

## Règle de visibilité des missions (copie de `mission_visible`)
- Plus de limite « particuliers seulement » en formule Gratuite, plus d'accès aux missions des entreprises et conciergeries réservé au niveau Expert.
- Un Cleaner voit une mission compatible : tout de suite en Pro, en urgence, pour un client qui l'a en favori ou qui l'a invité ;
  sinon `PRIORITE_PRO_MIN` (30) min après sa publication, moins l'avance de son niveau (Confirmé 5, Expert 10, Élite 15).
- Inchangé : compatibilité (prestations, qualifications, RC Pro, zone, planning, périodes fermées), première mission accompagnée
  (particulier non urgent), exclusivité du favori. Même calcul que `missionVisible()` de `regles.js`.

## FormulesCleaneur.kt
- Gratuite, avantages : + « Toutes les missions : particuliers, conciergeries et entreprises ».
- Gratuite, inconvénients : − « Missions des particuliers seulement ».
- Pro, avantages : « Toutes les missions… » remplacé par « Mode Voyage : des missions là où vous partez ».
- Confirmation « Passer à la formule Gratuit ? » : « … et nouvelles missions visibles {PRIORITE_PRO_MIN} min après les Cleaners Pro. »

## Regles.kt (niveaux)
- Confirmé, Expert, Élite : « Nouvelles missions X min avant les autres » ; « Missions des entreprises et conciergeries » supprimé.

## Dossier.kt
- `CONTRAT_VERSION = "2026-12-g"`. Article « Avis, niveaux et classement » : la phrase sur les missions réservées est remplacée par
  « Toutes les missions compatibles sont ouvertes à tous les Cleaners, quelles que soient leur formule et leur niveau ; seul le moment où une
  nouvelle mission apparaît varie, comme décrit ci-dessus. »

## 22/12/2026 — « Comment avez-vous connu Cleaneroo ? » (inscription Cleaner)
- Étape « Votre compte » : liste obligatoire avec les valeurs de REGLES.CONNU_PAR (chatgpt, reseaux, google, proche, annonce, sms, autre) ;
  « autre » ouvre un champ « Précisez » (80 caractères). Envoyer `connu_par` et `connu_par_precision` dans les données de l'inscription (signUp).
- Base : outils/base-connu-par.sql (colonnes profils.connu_par, connu_par_precision ; déclencheur apres_inscription_zconnu).
- Même question dans l'inscription Emploi CESU (salariés) ; le compteur du back-office compte Cleaners et salariés CESU, hors comptes de test.

## 24/12/2026 — clients
- Inscription client (Particulier, Conciergerie, Entreprise, Hôtel ou camping) : même question « Comment avez-vous connu Cleaneroo ? »,
  libellés clients REGLES.CONNU_PAR_CLIENT (proche → « Un proche ou un Cleaner », annonce → « Une annonce ou une affiche »).
- Message de bienvenue client : envoyé par la base (outils/base-bienvenue-client.sql), rien à faire dans l'appli.

## 26/12/2026 — outre-mer : fiche du territoire
- REGLES.OUTRE_MER (copie Kotlin) : chaque territoire reçoit `caisse`, `sans_siret`, `credit_impot` (mêmes valeurs que regles.js).
  Guadeloupe, Martinique, Guyane, La Réunion : CGSS du territoire, sans SIRET oui, crédit d'impôt oui. Mayotte : CSSM, sans SIRET non,
  crédit d'impôt oui. Saint-Martin : CGSS de Guadeloupe et de Saint-Martin, non, non. Saint-Barthélemy : CPS, non, non.
- Territoire du Cleaner = code postal de son adresse ; du client = code postal du logement.
- Pièce `urssaf` (type inchangé) : en outre-mer, nom « Attestation de régularité sociale » et aide « Document de moins de 6 mois prouvant
  que vous êtes à jour de vos cotisations sociales, délivré par l'organisme qui les recouvre : [caisse]. » ; jamais de lien vers l'URSSAF.
- Aide RC Pro (tout le monde) : ajouter « Elle doit couvrir le territoire où vous intervenez. »
- Mayotte, Saint-Martin, Saint-Barthélemy : pas de « Sans SIRET », pas d'Emploi CESU (salarié et employeur) ; à la place
  « L'emploi direct (CESU) n'est pas encore proposé dans ce territoire. »
- Saint-Martin, Saint-Barthélemy : pas de crédit d'impôt, pas de reste à charge, pas de pièce SAP.
- Code postal 97 tant que les réservations sont fermées : aucun prix calculé → « Prix communiqués à l'ouverture dans votre territoire ».
- Pages territoires : plus de cartes Smic et TVA (garder « Heure locale »), plus de « Cleaner attitré ».
