# Photo de profil et selfie de vérification — étape 0 : état des lieux (20 décembre 2026)

Rien n'a été modifié : ni le site, ni la base. Ce document sert de base à votre accord avant l'étape 1.

## 1. Ce qui existe aujourd'hui

| Élément | Où | Fonctionnement actuel |
|---|---|---|
| **Photo d'identité** (`photo_identite`, 23/11) | `donnees.js` (DOCUMENTS_CLEANEUR, pièce obligatoire, appareil photo imposé), `compte.js` (envoi du dossier), base `soumettre_dossier` (refuse avec « photo »), `gestion-verification.js` (contrôle admin à côté de la pièce d'identité), `demo.js` | Pièce du dossier, rangée avec les autres dans l'espace privé `documents-cleaneurs`. Le dossier ne peut pas être envoyé sans elle. |
| **Affichage au client** | Base : `photo_cleaneur()` et `voit_photo_cleaneur()` (client d'une mission, d'une candidature ou d'un favori) | **Point découvert** : la base sait la donner au client, mais **aucun écran du site ne l'affiche**. Les clients voient seulement l'initiale du prénom (`carte-client.js`, `demandes-bureau.js`). Le message de bienvenue dit pourtant « elle est montrée à vos clients ». |
| **Selfie du jour** | `missions.js` (carte « Prendre ma photo de vérification », `capture="user"`), base `selfies_cleaneur` (un par jour), `selfie_du_jour()`, `enregistrer_selfie()`, `avancer_mission` | Un selfie par jour de mission, **avant « Je pars »**. Le départ est bloqué tant qu'il n'est pas envoyé ; un selfie en attente de contrôle suffit pour partir. Espace privé `selfies-cleaneurs`. |
| **Contrôle admin des selfies** | Rubrique « Selfies et avertissements » (`gestion.js` → `controle-cleaneurs.js`), base `selfies_a_verifier()` (7 derniers jours), `decider_selfie(id, valide, motif)` | Selfie à côté de la **pièce d'identité**. Boutons valider / refuser. Les selfies ne sont jamais supprimés automatiquement. |
| **Salariés de société** | `societe.js`, base `equipe_societe` | Font aussi le selfie du jour ; l'employeur voit « Photos de vérification du jour 3/4 ». |
| **Acceptation d'une mission** | Quatre chemins : `prendre_mission` (missions disponibles), `accepter_mission` et `accepter_proposition` (`propositions.js`), `accepter_equipe` (équipier qui rejoint une mission) | Tous exigent `cleaneur_actif()` : dossier validé, pas banni, contrat signé quand il est signable, mission test réussie. |
| **Message de bienvenue** (9/12) | Base `texte_bienvenue_cleaneur()` + e-mail (déclencheur `email_notification`, Resend) | Liste « déjà fait / ce qu'il faudra pour postuler », dont la photo d'identité. Aucune relance ensuite. |
| **Relances** | `outils/base-relances-dossiers.sql`, sur la branche de l'audit du 16/12, **non appliqué** | Prévoit des relances à J+1, J+3 et J+7 après l'inscription : **contraire à votre choix n° 3**. À abandonner et remplacer par l'étape 4. |
| **Barre de progression du profil** | Aucune | À créer (étape 4). |
| **Notifications** | Table `notifications` + e-mail (Resend) ; SMS et appels Twilio seulement pour le plan d'urgence | Les relances utiliseront notification + e-mail, rien de payant en plus. |

## 2. Ce que devient chaque élément

| Élément | Décision proposée |
|---|---|
| Photo d'identité, pièce du dossier | **Retirée** de la liste des pièces, de `soumettre_dossier`, de l'écran du dossier et du message de bienvenue. |
| Photos d'identité déjà déposées | **Reprises comme photo de profil**, modifiables par le Cleaner. Reprise sans déclencher de selfie « changement de photo ». La pièce reste dans le dossier, en archive. |
| `photo_cleaneur()` | **Modifiée** : renvoie la photo de profil (même règle de visibilité : clients concernés et admins). |
| Affichage au client | **Ajouté** : la photo remplace l'initiale sur les écrans où le client voit son Cleaner (mission, candidature, favori). |
| Selfie du jour | **Remplacé** : plus de selfie quotidien ni de blocage de « Je pars ». Selfie seulement à la première mission, après un changement de photo, et au hasard (10 % par défaut). Le démarrage n'attend jamais de validation. |
| Table `selfies_cleaneur` et espace `selfies-cleaneurs` | **Gardés et transformés** (pas de seconde table) : colonnes mission, motif, « sans photo », admin qui a décidé ; fin de la règle « un par jour ». |
| Rubrique « Selfies et avertissements » | **Modifiée** : selfie à côté de la photo de profil, boutons « Correspond » / « Ne correspond pas », réglage du pourcentage, compteur. Avertissements inchangés. |
| `decider_selfie` | **Modifiée** : « Correspond » supprime le selfie et garde la trace ; « Ne correspond pas » suspend les nouvelles acceptations. |
| Message de bienvenue | **Modifié** : la photo sort de « ce qu'il faudra pour postuler » ; une phrase dit qu'elle sera demandée à la première mission acceptée. |
| Relances J+1/J+3/J+7 (audit) | **Abandonnées**, remplacées par l'étape 4 (inactives jusqu'au lancement). |

## 3. Plan

1. **Étape 1** : la photo de profil est demandée au premier « Accepter », sur les quatre chemins d'acceptation, puis l'acceptation se termine seule. Affichage au client.
2. **Étape 2** : selfie au démarrage, avec trois motifs (première mission, changement de photo, hasard) et un repli « Je ne peux pas prendre de photo ».
3. **Étape 3** : rubrique du back-office, suppression à 30 jours (tâche planifiée), compteur dans le menu et sur « Aujourd'hui ».
4. **Étape 4** : barre de progression, relances préparées mais inactives.
5. **Étape 5** : confidentialité, mention de contrat, liste pour l'avocate.
6. **Étape 6** : tests, puis le document pour l'iPhone et l'Android.

## 4. Le SQL

Le selfie du jour a été installé directement sur la base, sans fichier complet dans le dépôt. Pour ne rien casser, le SQL des étapes 1 à 3 doit partir des définitions exactes en production. **Première chose à lancer, en lecture seule** : `outils/lecture-photo-selfie.sql`. Elle ne modifie rien et donne les colonnes, les contraintes, les règles d'accès, les fonctions concernées et quelques chiffres. Collez-moi le résultat.

Ensuite, je vous montre un script complet par étape, tout ou rien, rejouable, testé sur une base locale :

- **profils** : `photo_profil` (chemin), `photo_profil_le`, `selfie_requis` (vrai pour la première mission, remis à vrai à chaque nouvelle photo), `acceptation_suspendue_le` ;
- **stockage** : nouvel espace privé `photos-profil` (le Cleaner gère la sienne ; lecture : lui-même, admins, clients concernés) ; les photos d'identité reprises restent où elles sont ;
- **réglages** : pourcentage de contrôles au hasard (10 %), date du lancement pour les relances ;
- **fonctions** : `soumettre_dossier` et `texte_bienvenue_cleaneur` sans la photo ; les quatre fonctions d'acceptation refusent avec « photo » sans photo de profil, et avec « verification » si les acceptations sont suspendues ; `avancer_mission` sans blocage « selfie » ; nouvelle `selfie_demande(reference)` qui dit si un selfie est demandé et pourquoi (tirage au hasard fait une seule fois par mission, dans la base, pas dans le navigateur) ; `selfies_a_verifier` et `decider_selfie` revues ;
- **tâche planifiée** : suppression des selfies non traités après 30 jours (fichier et ligne).

## 5. Questions à trancher avant l'étape 1

1. **Moment du selfie.** Le prompt dit « Démarrer la mission ». Il y a trois boutons : « Je pars », « Je suis arrivé », « Je commence ». Je propose **« Je commence »** : le Cleaner est sur place, c'est la personne qui entre chez le client qui est vérifiée. Aujourd'hui, le selfie est à « Je pars ».
2. **Comparaison admin.** La photo de profil étant choisie librement, je propose d'afficher **trois images** : le selfie, la photo de profil **et la pièce d'identité**. La pièce d'identité reste la référence la plus sûre.
3. **Salariés d'une société et équipiers.** Ils n'acceptent pas de missions eux-mêmes (c'est l'employeur, ou ils rejoignent une équipe). Je propose : **photo de profil demandée à leur première mission**, même règle de selfie que les indépendants. L'employeur ne voit plus « photos de vérification du jour » mais « photo de profil : oui / non ».
4. **Affichage au client.** Faut-il que la photo apparaisse aussi **avant** que le client choisisse (candidatures, Cleaners proposés), ou seulement une fois la mission confirmée ? Je propose : dès qu'il y a une candidature ou une mission, comme le prévoit déjà la base.

## 6. Points d'attention

- **Sur le site, l'import depuis la galerie ne peut pas être empêché à coup sûr** pour le selfie (`capture="user"` est ignoré par certains navigateurs d'ordinateur). Le blocage complet viendra dans les applications.
- **Le contrôle « ni trop sombre ni floue »** se fait dans le navigateur (luminosité et netteté calculées sur l'image), sans détection de visage.
- **Aucune reconnaissance faciale** : la comparaison reste faite par une personne.
- **Mise à jour d'un texte en ligne** : le message de bienvenue promet aujourd'hui que la photo est « montrée à vos clients ». Ce n'était pas vrai à l'écran : l'étape 1 le rendra vrai.
