# Grand chantier du 12/12/2026 (outils/PROMPT_VINCENT_2026-12-12.md) : état

Mise à jour : 12 décembre 2026, 21 h. Rapport complet : document du projet claude.ai « claude/grand-chantier-rapport-12-decembre.md ».

## Fait et en ligne
- Robots gratuits : `.github/workflows/tests.yml` (lecture des JS + tests.html via `outils/lancer_tests.py`), `.github/workflows/securite.yml`
  (TruffleHog, fichiers interdits, en-têtes de cleaneroo.fr, alertes Supabase chaque lundi si le secret SUPABASE_ACCESS_TOKEN existe).
  Robot de sécurité de la base en lecture seule : `outils/robot-securite.sql` (lancé le 12/12 : rien de grave, `creneaux_tournee` à décider).
- Zone Prestige : 38 codes postaux vérifiés sur geo.api.gouv.fr (regles.js). En attente de Michael : 14600, 74500, 84160, 73600, 74210, 33260.
- Commission selon le lieu dans la base (`outils/base-commission-lieu-1212.sql`, appliqué) : Saint-Barth 25 % / 15 %, fidèle −5 / −3 points.
- Offre Yachts : formule `boat/charter` (28 €/m Standard), options linge des cabines, flybridge, annexe ; limites légales ; section Yachts
  des pages Saint-Barthélemy et Saint-Martin (prix réels calculés) ; longueur en mètres et en pieds.
- Formations : plus d'attestation médicale demandée ; Certibiocide « désinfectants » présenté comme exigé par Cleaneroo.
- Pages des lieux d'exception : `assets/js/lieux.js`, route `#/lieu/<slug>`, adresses `/menage-<slug>/` (generer_pages.py), 27 lieux.
  Seuil « encore N pré-inscrits et Cleaneroo ouvre ici » : `REGLES.SEUIL_OUVERTURE_LIEU` (null tant que Michael ne l'a pas fixé).
- Zones libres et saisons : `REGLES.ZONES_LIBRES`, `REGLES.SAISONS`, `pctLieu`, `saisonDe`, `libelleLieu` (regles.js), réglées dans
  back-office › Réglages › Tarifs (publication dans la table tarifs). Vides par défaut : aucun prix ne change sans réglage.
- Fonction de paiement redéployée le 22/12/2026 (version 16, commit 7060baf). À refaire après chaque changement des règles de prix.

## Reste à faire (voir le rapport)
- Application Android : pas d'accès au dépôt Quantum-App360/Cleanova depuis ce compte, et pas d'outils Android ici. iOS : Mac de Vincent.
- Audit complet des pages (4.1) et refonte des espaces client et Cleaner ; carte des zones ; prime de zone du Cleaner (commission par zone
  dans la base) ; simulateur de revenus et suivi par zone ; outils du futur (4.6) ; nouvelles prestations encore absentes (vélos,
  plancha et barbecue, home staging).

# Reprise : refonte de l'espace Démo du back-office

Mise à jour : 4 décembre 2026, parties 1 à 4 faites (SQL de la partie 4 à exécuter).

## Fait : partie 1 (sommaire, situations, appareil, langue, mur d'écrans)

- **Page `/demo.html`** (pilote de démo), ouverte par l'interrupteur « Admin / Démo » du back-office. Réservée aux administrateurs : elle vérifie `est_admin` avec la vraie session, puis n'affiche le site que dans des cadres en mode démo.
- **Sommaire** : les 7 espaces en grandes cartes (photo, phrase, liste des écrans). Les écrans viennent des vrais menus de l'application (`menu-lateral.js`) via `assets/js/demo-ecrans.js`. Seul l'espace Salarié CESU, sans menu d'espace, a sa liste dans ce fichier.
- **Situations** (`demo.js`, `SITUATIONS`) : tout juste inscrit, en cours de vérification, actif, gros volume (conciergerie de 200 logements, hôtel de 60 chambres, Cleaner très demandé, société de 12 salariés), avec un problème (litige, paiement refusé, Cleaner suspendu, profil CESU retiré).
- **Barre de démo** : espace, situation, appareil (ordinateur, tablette, téléphone), langue des écrans (4 drapeaux), réservations fermées ou ouvertes, Sommaire, Mur d'écrans, Remettre à zéro, Quitter la démo.
- **Mur d'écrans** : 2 à 4 espaces côte à côte, avec un bouton « Agrandir » sur chacun. La base fictive est commune à tous les cadres de l'onglet (`sessionStorage`, clé `demo-base:<situation>`), et chaque cadre garde son propre profil. Une demande publiée par un client apparaît dans les missions proposées du Cleaner, et les autres cadres se redessinent.
- **Le travail de Vincent est conservé** : `?demo=tout` et `?demo=<type>` marchent toujours, avec son bandeau rouge, qui a maintenant un lien « Sommaire de la démo ». Les changements faits dans `demo.js` sont listés en tête du fichier.
- **Tests** : 18 tests ajoutés dans `tests.html` (719 sur 719 réussis). Les 7 espaces × 5 situations s'ouvrent sans erreur.
- **Traductions** : tous les textes de la démo existent en 4 langues.

## Fait : partie 2 (messages automatiques, réservation suivie)

- **Catalogue des messages** : `assets/messages-auto.json` est construit par `outils/catalogue_messages.py`, que `generer_pages.py` appelle. Il reprend les vrais modèles :
  - chaque `notifier(…)` des fichiers `outils/*.sql` (59 notifications), dont les parties variables sont remplacées par un exemple fictif ;
  - les e-mails Supabase de `outils/emails` ;
  - l'e-mail de la liste d'attente en 4 langues (`supabase/functions/attente`).

  Rien n'est écrit à la main. Les alertes envoyées aux administrateurs sont mises à part.
- **Vue « Messages automatiques »** du pilote : les e-mails (aperçu du vrai fichier) et les notifications de l'espace choisi, dans la langue des écrans. Le bouton « Les recevoir dans l'application » les dépose dans la base fictive et ouvre l'écran Notifications.
- **Vue « Réservation suivie »** : une réservation fictive avance de « Réservée » à « Avis », avec un bouton « Étape suivante » et une lecture automatique toutes les 7 s. Sont affichés côte à côte :
  - l'écran du client (page de suivi de la demande) ;
  - celui du Cleaner ;
  - le vrai back-office en démo (`gestion.html?demo=admin`), ouvert sur la fiche de la demande ;
  - les messages envoyés à l'étape.
- **Back-office en démo** : un type `admin` dans `demo.js`. `gestion.js` importe `demo.js` en premier, sans aucun effet hors démo.
- **Bug réel corrigé** : la page de suivi d'une demande (`#/demande/…`) plantait pour tous les clients depuis le 1ᵉʳ décembre, à cause d'une variable `d` non définie à l'appel de `blocProchainPassage` (`app.js`).
- **Tests** : 731 sur 731 réussis.

## Fait : partie 3 (robot de contrôle des écrans)

- Code : `assets/js/demo-controle.js`, et la vue « Contrôle des écrans » du pilote.
- **Contrôle complet du 4 décembre** : 696 écrans (7 espaces × 4 langues × 3 appareils) en situation « actif », plus 116 écrans pour chacune des 4 autres situations (en français, ordinateur et téléphone). Au départ : 50 problèmes. Après correction : **0 problème**.
- **Corrigés sur le vrai site** :
  - « undefined » sur les pièces du Cleaner : un statut fictif de la démo était faux, et le site affiche maintenant le statut brut en dernier recours.
  - Bouton « Envoyer » coupé sur téléphone dans « Aide et assistance ».
  - Prévision 30 jours de la conciergerie qui débordait sur tablette et téléphone (`.outils-pro` en `minmax(0, 1fr)`).
  - Liste « À venir » du Cleaner qui débordait sur téléphone (`.niveau-tdb`).
  - Tableau des créneaux CESU qui débordait en italien sur téléphone.
  - Cartes nommées « Map » en anglais pour les lecteurs d'écran (`Map.Title` traduit).
- **Robot affiné** : les décors (`aria-hidden`) sont ignorés, ainsi que les mots de 3 lettres pour juger la langue (« ago » = août en italien).
- **Aucune décision à demander à Michael** : il ne reste aucun problème.

## Fait : partie 4 (notes sur les écrans), sauf l'exécution du SQL

- `outils/base-notes-demo.sql` : table `notes_demo` (RLS : administrateurs seulement) et stockage privé `notes-demo` pour les captures (lecture, ajout et suppression par les administrateurs seulement). **À exécuter une fois dans Supabase.**
- **Pilote** : bouton « Note sur cet écran » (vue écran et mur d'écrans). La note garde l'espace, la situation, l'appareil, la langue, l'écran (avec l'onglet d'espace) et une capture. La capture est faite par html2canvas-pro, chargé à la demande depuis jsdelivr ; sans capture si cela échoue.
- **Back-office** : rubrique « À corriger (démo) » dans Réglages (`assets/js/gestion-notes.js`). Elle propose des filtres à faire, en cours, corrigé et toutes, le changement d'état, la suppression avec la capture, et « Ouvrir dans la démo » (`/demo.html?note=<id>`, qui remet l'écran, la situation, l'appareil et la langue).
- **Tests** : 748 sur 748 réussis.

## Fait : espace « Visiteur (pas connecté) » (4 décembre)

- 8ᵉ carte du sommaire : le site tel qu'un visiteur le découvre. Type `visiteur` dans `demo.js`, sans session : une inscription s'arrête à « vérifiez vos e-mails », une connexion affiche une erreur claire. Ses écrans : accueil, prestations, prix, comment ça marche, devenir Cleaner, qui sommes-nous, créer mon espace, se connecter.
- Contrôlé par le robot (96 écrans). Deux vrais défauts du site public ont été corrigés :
  - le nom du logo pour les lecteurs d'écran n'était pas traduit ;
  - une phrase de la page Devenir Cleaner restait en français : une clé de traduction commençait par une espace, et le dictionnaire accepte maintenant aussi la clé rognée.

## Reste à faire

- **Exécuter `outils/base-notes-demo.sql`** dans Supabase (SQL Editor), puis essayer une vraie note avec sa capture.
- **Partie 5** : voir l'espace d'un vrai utilisateur. Seulement avec l'accord de l'utilisateur : il active « Autoriser le support à voir mon espace », l'accès se coupe au bout de 24 h, en lecture seule stricte, chaque consultation est enregistrée, et il faut une mention dans les CGU et la politique de confidentialité. Il faut le feu vert de Michael et de Vincent.
- **Partie 6** : outils IA. D'abord une estimation du coût par mois pour Michael ; rien n'est activé avant son accord.
- **Plus tard** : reporter le mode démo dans les applications Android et iOS.

# Option « Carnet du logement » (2 janvier 2027)

- Onglet « Carnet » (`assets/js/carnet.js`) : espace Conciergerie ou SCI, et compte Particulier qui loue. Prix : `REGLES.OPTION_CARNET`.
- Base `outils/base-carnet-logement.sql` installée le 02/01/2027 à la demande de Michael et essayée (droits, dépôt de pièces, arrêt de l'option) : activation ouverte.
- Rien n'est débité : la facturation de l'option reste à construire avec l'ouverture des paiements. À reporter dans les applis.

# Textes juridiques (2 janvier 2027)

- Mis à jour : conditions (option Carnet, données confiées par les professionnels) et confidentialité (Carnet, CESU/TESE, Mode Voyage, sauvegarde chiffrée
  chez Google gardée 30 jours, prestataires, invitations Ambassadeur). Date affichée en haut des pages : `MAJ_TEXTES` (`legal.js`).
- À reporter dans l'appli (`Legal.kt`). À faire relire par l'avocate. Article « Parrainage » : en attente de sa validation, pas encore publié.
- `purge_donnees()` efface aussi les justificatifs du Carnet qui ne sont plus liés à une ligne (ligne retirée, compte supprimé).
