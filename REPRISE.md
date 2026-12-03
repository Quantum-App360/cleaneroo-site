# Reprise : refonte de l'espace Démo du back-office

Mise à jour : 3 décembre 2026, partie 2 faite.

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

## Reste à faire

- **Partie 2** : messages automatiques par espace ; réservation suivie partout, étape par étape.
- **Partie 3** : robot de contrôle des écrans (langues, débordements, liens morts, console).
- **Partie 4** : notes sur les écrans. Il faut l'accord de Michael pour la table Supabase.
- **Partie 5** : voir l'espace d'un vrai utilisateur. Il faut le feu vert écrit de Michael et Vincent.
- **Partie 6** : outils IA. Il faut d'abord donner à Michael une estimation du coût par mois.
