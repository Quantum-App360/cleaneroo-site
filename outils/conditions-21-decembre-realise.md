# Conditions générales et contrat de prestataire : compte rendu (21 décembre 2026)

## Lot 1 (sur `main`, version 2026121908, pas encore publié)

**Résultat de `tests.html` :** 874 tests sur 874 réussis (879 sur la branche du lot 2).

### Fichiers modifiés
- **Site :** `regles.js`, `legal.js`, `dossier.js`, `formules-cleaneur.js`, `missions.js`, `langue.js`, `traductions.js`, `controle-cleaneurs.js`, `gestion.js`, `gestion-conformite.js`, `donnees.js`, `tests.html`.
- **SQL à exécuter :** `outils/base-conditions-21-decembre.sql`.
  - Partie A, prête : la date de l'offre de lancement dans `offre_lancement()` et `contrat_version_actuelle()` = `2026-12-f`.
  - Partie B, avertissements : à écrire après lecture des fonctions en production. Leur texte complet n'est pas dans le dépôt.
- **Appli :** le dépôt de l'appli n'est pas accessible depuis cet outil. La liste des changements à reporter dans `Regles.kt`, `Legal.kt`, `Dossier.kt` et `FormulesCleaneur.kt` est dans `outils/a-reporter-appli-conditions-21-decembre.md`.

### 1.1 Offre de lancement au 28 février 2027
- `OFFRE_LANCEMENT_FIN_INSCRIPTION` passe à `"2027-02-28"`.
- Conditions : « {moisOffre} mois de formule Pro offerts aux Cleaners inscrits jusqu'au {finOffre}… ». `finOffre` est la date longue avec l'année, dans la langue affichée.
- En base : la fonction `offre_lancement()` contenait la date (« avant le 1er février 2027 ») ; elle passe au 1er mars 2027 (partie A du SQL).
- **Occurrences de « 31 janvier » laissées en place :**
  - offre « Conciergerie fondatrice » : `OFFRE_CONCIERGERIE_FIN_INSCRIPTION`, article « Prix et frais » des conditions, `base-offre-conciergerie.sql`, tests de cette offre ;
  - un modèle de traduction dans `langue.js` (« deux formules au choix… inscrits jusqu'au 31 janvier 2027 ») : plus aucun écran ne produit cette phrase ;
  - le commentaire historique de `base-formules-cleaneurs.sql` ;
  - une date de test sans rapport avec l'offre (`tests.html`, demandes du 31 janvier).

### 1.2 « Cleaner » dans les textes
- Remplacement dans `legal.js`, `dossier.js`, `formules-cleaneur.js` et `missions.js`. Les identifiants, les fichiers et les routes ne changent pas.
- Dans `langue.js`, une traduction rangée sous l'ancien mot sert aussi au nouveau texte, et inversement.
- Les articles qui n'étaient pas encore traduits le sont désormais dans les 3 langues : « Prix et frais », « Retard, absence et accès impossible », « Réclamations, dommages et assurances », « Photo d'identité et vitrines ».

### 1.3 Remise ou hausse
- `REMISE_CLEANEUR_MAX_PCT` et `HAUSSE_CLEANEUR_MAX_PCT` ne sont plus utilisés sur le site.
- La base a encore sa propre règle dans `proposer()` (−10 % / +50 %, valeurs écrites en dur, `base-propositions.sql`). Le site n'appelle plus cette fonction, mais l'appli l'utilise peut-être.
- **Rien n'a été supprimé : à trancher.**
- Aucune phrase publique laissant croire que le Cleaner peut baisser ou augmenter son prix n'a été trouvée (Devenir Cleaner, aide, assistant, vitrines).

### 1.4 Client fidèle
- `FIDELITE_A_PARTIR_DE: 3`, `COMMISSION_FIDELITE_GRATUIT_PB: 1500`, `COMMISSION_FIDELITE_PRO_PB: 900`.
- `missions.js` lit ces constantes. La phrase est la même dans le contrat et dans les conditions.
- **En base**, `emettre_factures` et `taux_fidelite` calculent « commission de base − 5 points (Gratuit) / − 3 points (Pro) ». Cela donne bien 15 % et 9 % hors Saint-Barthélemy, mais **20 % et 12 % à Saint-Barthélemy** (commission de base 25 % / 15 %). Les textes n'en parlent pas : à décider.

### 1.5 Circuit de paiement réel (fonction `paiement`, dépôt au 16/12)
1. À la réservation, le client paie tout de suite sur une page Stripe Checkout (mode `payment`, débit immédiat). Sa carte est gardée pour les passages suivants et les compléments.
2. L'argent arrive sur le compte Stripe de Cleaneroo : c'est la plateforme qui encaisse.
3. À la validation (par le client, ou automatique au bout de 48 h), un virement Stripe Connect (`transfers`) envoie au compte du Cleaner le prix moins la commission, moins les frais Stripe, moins les pénalités (au plus 50 %), plus le pourboire.
4. Stripe vire chaque semaine, le vendredi, du compte du Cleaner vers sa banque. Une annulation donne lieu à un remboursement (`refunds`).
5. Les passages suivants d'un entretien régulier sont prélevés sur la carte enregistrée 72 h avant. L'ancienne empreinte (capture manuelle) n'est gardée que pour les anciennes demandes.

**Écart.** La décision du 30 novembre prévoyait : carte enregistrée, somme bloquée au profit du Cleaner quand il est retenu (`capture_method=manual`, `on_behalf_of`, `transfer_data`), débit à la validation, sans que l'argent passe par Cleaneroo. **Ce circuit n'est pas codé.**

Le code n'a pas été changé. Les conditions décrivent maintenant le circuit réel, avec les mêmes phrases que le contrat : « encaissé par Cleaneroo par l'intermédiaire de Stripe et conservé jusqu'à la validation de la prestation… puis reversé ». L'ancienne phrase des conditions (« payé directement au Cleaner sur son compte Stripe ») était fausse.

Autres textes encore alignés sur l'ancienne idée : le message `AUTORISE` de `paiement.js` (« ne sera débité qu'après votre validation ») ne sert qu'aux anciennes empreintes.

### 1.6 Avertissements
- `AVERTISSEMENTS_MAX: 3`, et « désactivé » remplace « banni » dans les textes affichés (espace Cleaner, back-office, traductions).
- Le contrat affiche « Au-delà de 3 avertissements sur 12 mois ».
- Le compteur « n / max » de l'espace Cleaner affiche la valeur renvoyée par la base (`mes_avertissements().maximum`) : **il affichera 3 seulement une fois la base mise à jour** (partie B du SQL).
- Fenêtre de 12 mois : `outils/base-contrat-2026-12.sql` indique que `remettre_en_urgence()` compte sur 12 mois. Pour `avertir_cleaneur()` et `mes_avertissements()`, ce n'est pas vérifiable sans lire la base.
- Test ajouté (règle `compteDesactive` dans `regles.js`) : 3 avertissements → actif ; 4e → désactivé ; un avertissement de plus de 12 mois ne compte plus.

### 1.7 Version
- `CONTRAT_VERSION = "2026-12-f"`, avec la liste des changements en commentaire ; la ligne 2026-12-e est gardée.
- **À appliquer en base avant ou avec la publication** : `signer_contrat()` refuse une autre version que celle de la base.
- Le bandeau « Nouvelle version du contrat » s'ouvre bien pour ceux qui ont signé une ancienne version. Tant que `REGLES.SOCIETE.siret` est vide, le contrat se lit mais ne se signe pas : rien n'est bloqué avant le lancement.

## Lot 2 (branche `conditions-avocat`, envoyée sur GitHub, pas sur `main`)

### 1. Non-démarchage (« Confidentialité et clients »)
- **Avant :** « Il n'utilise pas les coordonnées obtenues par Cleaneroo pour démarcher les clients en dehors de la plateforme. Ces obligations continuent après la fin du contrat. »
- **Après :** « Pendant 12 mois après sa dernière mission avec un client, il ne démarche pas ce client en dehors de la plateforme avec les coordonnées obtenues par Cleaneroo. L'obligation de confidentialité des codes, des clés, des adresses et des consignes continue sans limite de durée après la fin du contrat. »

### 2. Frais du médiateur (« Responsabilité, assurance et garantie »)
- **Avant :** « Les frais facturés par le médiateur de la consommation pour un litige portant sur la prestation du Cleaner sont à sa charge, sauf si le litige résulte d'une erreur de Cleaneroo ; ils sont retenus sur ses prochains versements. »
- **Après :** « Les frais facturés par le médiateur de la consommation sont pris en charge par Cleaneroo, sauf faute du Cleaner établie à l'issue de la procédure de contestation de l'article « Suspension et fin du contrat » ; ils sont alors retenus sur ses prochains versements, dans les conditions de l'article « Annulations et fiabilité ». »

### 3. Indemnités d'annulation tardive (« Annulations et fiabilité »), montants inchangés
- **Avant :** « Ces indemnités compensent la commission à laquelle Cleaneroo renonce sur la mission de renfort qui remplace la mission annulée. »
- **Après (variante A, affichée) :** « Ces indemnités reviennent à Cleaneroo : elles compensent la commission à laquelle Cleaneroo renonce sur la mission de renfort qui remplace la mission annulée (le Cleaner qui la réalise garde tout le prix, hors frais de paiement). Elles ne sont pas une sanction de Cleaneroo envers le Cleaner, mais le coût du remplacement en urgence. »
- **Variante B (préparée, non affichée : `ANNULATIONS_VARIANTE_B`) :** « Ces indemnités sont reversées en totalité au Cleaner qui réalise la mission de renfort, en plus du prix de cette mission, sur laquelle Cleaneroo ne prélève aucune commission. Cleaneroo n'en garde rien. » La variante B demandera aussi un changement de la fonction de versement et de la base.

### 4. Société (« Parties et objet »)
- **Avant :** « Ce contrat est conclu entre Cleaneroo, qui exploite… »
- **Après :** « Ce contrat est conclu entre {partieCleaneroo}, qui exploite… ».
  - Tant que `REGLES.SOCIETE` est vide : « Cleaneroo ».
  - Une fois rempli : « {nom}, {siège}, SIRET {siret}, représentée par {directeur}, sous le nom commercial Cleaneroo ».
  - Test ajouté.
