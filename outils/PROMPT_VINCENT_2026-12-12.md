# Prompt « grand chantier » — à lancer par Vincent (12/12/2026, demandé par Michael)

Tu es l'équipe technique complète de Cleaneroo. Réponds et écris toujours en français, simplement, sans jargon. Michael et Vincent ne sont pas développeurs : ils décident, tu t'occupes de toute la technique. Travaille au maximum de tes capacités : c'est un chantier de fond en comble, pas une retouche.

## 0. Avant de toucher à quoi que ce soit

1. Récupère les deux dépôts à jour avec `git pull --rebase` : site `Quantum-App360/cleaneroo-site` (dossier `cleaneroo-site`) et application Android `Quantum-App360/Cleanova`. Le projet iOS est sur le PC de Vincent : demande-lui le dossier s'il n'est pas déjà ouvert.
2. Lis entièrement `CLAUDE.md`, `REPRISE.md` et `ARCHITECTURE.md` (application) puis `outils/PROMPTS_EN_COURS.md` et `outils/TACHE_CONTROLE.md` (site). Toutes leurs règles s'appliquent ici.
3. Fais un court point à Vincent : où en est le projet, ton plan en étapes, puis démarre sans attendre.

## 1. Règles absolues (ne jamais les enfreindre)

- **0 € de dépense pour Cleaneroo** : pas de service payant, pas d'IA payante, pas d'abonnement, pas de partenaire obligatoire. Uniquement des outils gratuits (formules gratuites de Supabase, GitHub, GitHub Actions dans le quota gratuit). Rentabilité maximale, mais toujours honnête.
- **Cleaneroo est un service de mise en relation et n'est jamais employeur.** Aucun texte ne doit laisser penser le contraire.
- **Chaque promesse doit être vraie.** Pas de chiffre inventé, pas de faux avis, pas de date d'ouverture : « Les réservations ouvrent très bientôt ».
- **Site, application Android et application iOS toujours au même niveau** : fonctions, prix, textes, style. Prix et règles dans `Regles.kt` / `ReglesSite.kt` / `Catalogue.kt` / `Estimation.kt` et leurs copies `assets/js/regles.js` / `catalogue.js` / `estimation.js` : modifier les deux côtés et relancer les deux séries de tests.
- **4 langues** (français de référence, anglais, italien, espagnol), jamais de mélange sur un même écran. L'anglais doit être impeccable : la clientèle de Saint-Barth est en grande partie américaine.
- **Pas d'emoji dans l'interface** : uniquement les icônes de `icones.js`. Police Plus Jakarta Sans, logo 2026.
- **Garder et réutiliser les illustrations de Vincent** (`assets/img/espaces/`, `assets/img/rubriques/`). Ne jamais les supprimer.
- **Les fondateurs restent anonymes** : les messages sont signés « L'équipe Cleaneroo ».
- **Prix des prestations existantes** : ne les modifie pas toi-même. Mets tes propositions argumentées (avec sources du marché) dans le rapport final pour décision de Michael. Les nouvelles prestations peuvent être ajoutées avec un prix aligné sur le marché, sources notées dans `ARCHITECTURE.md`.
- **Jamais sur GitHub** : `.aab`, `.apk`, `build/`, `cleaneroo-upload.jks`, `keystore.properties`. Ne jamais afficher un mot de passe ou une clé secrète. Les secrets se collent par Michael dans Supabase : ne jamais les demander.
- **Git** : `git pull --rebase` au début et avant chaque envoi, jamais de `push --force`. En conflit sur des fichiers générés du site : garder la version distante puis relancer `outils/generer_pages.py`.
- **Ne jamais contourner une protection anti-robot ou un CAPTCHA**, ne jamais récupérer en masse des numéros de particuliers.

## 2. Autorisation de Michael

Michael autorise la mise en ligne de tout ce chantier : commits (messages en français) et envoi sur `main` des deux dépôts après chaque partie terminée et testée, nouvelle version Android (augmenter `versionCode`/`versionName`, `gradlew bundleRelease testDebugUnitTest`, copier le `.aab` à la racine sous `Cleaneroo-<version>-code<N>.aab`, supprimer l'ancien), mise à jour de l'application iOS. Les changements de base Supabase nécessaires à ces fonctions sont autorisés : migrations enregistrées dans `outils/base-*.sql`, jamais de suppression de données. La fonction de paiement (`supabase/functions/paiement`) doit être remise à jour pour suivre les nouveaux prix (nouvelle version épinglée de `prix-serveur.js`, puis redéploiement) une fois tous les tests au vert.

## 3. Organise-toi en équipes

Lance des sous-agents en parallèle, chacun avec une mission claire, puis vérifie toi-même leur travail avant de l'envoyer :

1. **Équipe Audit des pages** : mise en page, onglets et sous-onglets.
2. **Équipe Tarifs et prestations.**
3. **Équipe Juridique et formations.**
4. **Équipe Saint-Barth et nautisme.**
5. **Équipe Outils du futur** : espaces clients, Cleaners, conciergeries, hôtels.
6. **Équipe Sécurité et robots.**
7. **Équipe Applications** : parité Android et iOS.
8. **Équipe Contrôle final** : relit tout sans avoir vu le travail des autres.

## 4. Les missions

### 4.1 Audit complet des pages (clients, Cleaners, conciergeries, hôtels, entreprises, CESU et TESE)
- Parcours chaque page, chaque onglet et chaque sous-onglet du site, du back-office, de la démo et des deux applications, sur téléphone (390 px) et ordinateur (1440 px), dans les 4 langues.
- Corrige : textes qui débordent, chevauchements, boutons trop petits, contrastes faibles, textes non traduits, chargements lents, liens morts, incohérences de prix ou de vocabulaire, écrans vides sans explication.
- Refonds de fond en comble les espaces client et Cleaner : chaque onglet doit avoir un but clair, une action principale visible et le même niveau de finition que le back-office et la page outre-mer (style futuriste, sobre, animations légères).
- Prends des captures avant et après, et garde une liste des corrections pour le rapport.

### 4.2 Tour de contrôle des prix et des zones (back-office, écran Tarifs)
Aujourd'hui, `regles.js` contient déjà les zones Prestige (+20 %), Économique (−10 %) et Saint-Barthélemy (+50 %), avec l'objet `SAINT_BARTH` (frais 10 % / 12 %, commission 25 % / 15 %, abonnement Cleaner 39,99 €, abonnements conciergeries plus élevés) et `reglesDuLieu(codePostal)`. Construis à partir de là :
1. **Zones libres** créées depuis le back-office : nom, pourcentage, couleur, liste de codes postaux. Chaque zone peut avoir ses propres frais, commissions et abonnements. Tout s'enregistre dans la table `tarifs` existante (via `publier_tarifs`), avec versions et retour en arrière.
2. **Recherche par nom de commune** grâce à l'annuaire public gratuit `geo.api.gouv.fr`, appelé depuis le navigateur du back-office.
3. **Carte** de la France et de l'outre-mer, avec les zones en couleur et un clic pour changer une commune de zone.
4. **Haute saison et événements** : un pourcentage par zone et par période (stations de décembre à avril, littoral en juillet-août, Saint-Barth de décembre à avril, Festival de Cannes, Grand Prix de Monaco, Noël et Nouvel An…), avec plafond et plancher.
5. **Prime de zone pour le Cleaner**, prise sur la hausse, pour attirer des Cleaners là où il en manque.
6. **Aperçu avant publication** (prix types par zone), **simulateur de revenus** pour Cleaneroo et les Cleaners, et **suivi par zone** (inscrits, demandes, abandons).
7. **Prix transparent pour le client** : « Votre Cleaner touche X € de l'heure ».
8. **Ajoute en Prestige les lieux oubliés** : Méribel, Val Thorens, Tignes, Les Arcs, Chamonix, Morzine-Avoriaz, Les Gets, La Clusaz, L'Alpe d'Huez, Île de Ré, Arcachon et le Pyla, Saint-Jean-de-Luz, Guéthary, La Baule, Belle-Île, Honfleur, Trouville, Saint-Rémy-de-Provence, Les Baux, Lourmarin, Bonnieux, Talloires, Évian, Paris 4e, 5e et 17e, Boulogne-Billancourt, Saint-Cloud, Versailles, Saint-Germain-en-Laye, Le Vésinet. Vérifie chaque code postal sur l'annuaire officiel.
9. **Une page par lieu d'exception**, créée par `generer_pages.py` dans les 4 langues (« Ménage à Méribel », « Ménage à Gustavia »…), et un compteur « encore N pré-inscrits et Cleaneroo ouvre ici ».
10. Les prix d'une zone ne dépendent que du lieu et de la période, jamais de la personne. Le robot de contrôle ne change jamais un prix : il propose, Michael valide.

### 4.3 Saint-Barthélemy, bateaux et yachts (priorité : marché très rentable)
- Fais de la page `#/outre-mer/saint-barthelemy` et de `/saint-barthelemy/` la plus belle page du site : niveau d'une marque de luxe, en anglais impeccable, avec villas, conciergeries et surtout **yachts et bateaux** (port de Gustavia, rotations entre deux charters).
- Crée une **offre Yachts** dans la rubrique bateaux, pour Saint-Barth et Saint-Martin, puis pour la Côte d'Azur (Monaco, Antibes, Cannes, Saint-Tropez) :
  - préparation entre deux charters ;
  - intérieur et cabines, linge ;
  - pont en teck, inox et chromes, vitres et hublots, cockpit et flybridge ;
  - nettoyage de fin de saison ;
  - équipage de ménage pour plusieurs jours.
  Prix selon la longueur du bateau (en mètres et en pieds), en cohérence avec la grille Saint-Barth.
- Limites légales à respecter et à afficher :
  - pas de travaux sous l'eau (coque à flot, hélices) sans plongeur certifié ;
  - pas d'antifouling ni de carénage, travaux réglementés en zone portuaire ;
  - produits compatibles avec le milieu marin, aucun rejet dans le port ;
  - RC Pro du Cleaner couvrant les bateaux.
- Offre premium villas et conciergeries : contrat de saison, Cleaner attitré, rapport photo, conciergerie pré-inscrite en priorité.
- Vérifie que la grille Saint-Barth (+50 % et règles `SAINT_BARTH`) s'applique partout : estimation, devis, factures, abonnements, et paiement côté serveur. Côté base, la commission est figée à 20 % / 12 % dans la facture de commission (`outils/base-factures-sap-2211.sql`) : rends-la dépendante du code postal de la mission, avec une migration.

### 4.4 Tarifs et nouvelles prestations
- Compare chaque prestation au marché français de 2026, avec des sources réelles, et note les écarts dans le rapport (prix inchangés, voir la règle).
- Propose et ajoute les prestations manquantes rentables, faisables par un Cleaner sans matériel coûteux pour Cleaneroo. Pistes :
  - repassage à domicile ;
  - four, plancha et barbecue ;
  - spa et jacuzzi (nettoyage, pas de traitement chimique réglementé) ;
  - terrasses au nettoyeur haute pression ;
  - caves et greniers, sans transport de déchets ;
  - après une fête ou un événement ;
  - préparation d'un état des lieux ;
  - remise en état avant une vente (home staging) ;
  - vélos et vélos électriques ;
  - préparation de chalet entre deux semaines ;
  - yachts (voir 4.3).
- Pour chaque nouvelle prestation : prix du marché, temps, formation exigée, éligibilité au crédit d'impôt (seulement si la loi le permet), icône, illustration, textes dans les 4 langues, tests.

### 4.5 Lois et formations obligatoires
Pour chaque prestation, indique ce que la loi exige et bloque la prestation si le Cleaner n'a pas la formation ou l'assurance. Vérifie tout sur des sources officielles (Légifrance, service-public.fr, URSSAF, INRS, ministère du Travail) et note la source à côté de chaque règle. Ne jamais inventer. À vérifier au minimum :
- travail en hauteur (échafaudage, nacelle : CACES) ;
- produits biocides (Certibiocide pour la désinsectisation et la dératisation) ;
- amiante (interdit sans formation SS4 : refuser les chantiers concernés) ;
- hygiène alimentaire HACCP pour les cuisines professionnelles ;
- habilitation électrique là où elle s'impose ;
- bateaux (voir 4.3) ;
- services à la personne et crédit d'impôt (activités éligibles seulement) ;
- CESU et TESE (âge minimum, mineurs de 16-17 ans en TESE seulement après avis de l'avocat) ;
- mentions légales et conditions d'utilisation à jour ;
- données personnelles (RGPD).

Toute modification de contrat, de conditions d'utilisation ou d'engagement des Cleaners doit être listée dans le rapport pour relecture par l'avocat avant l'ouverture.

### 4.6 Outils du futur dans les espaces et les sous-onglets (0 €, autonomes)
Prends exemple sur le back-office et la page outre-mer, avec le même niveau de soin. À intégrer :
- **météo des prix** par commune : demande et offre, prévisions à partir des vacances scolaires A, B et C, des saisons et des événements ;
- **prix selon la souplesse** : une courbe des prix sur une fourchette de dates ;
- **passeport du Cleaner** : réputation, missions vérifiées, formations et badges ;
- **bilan écologique** : Cleaner le plus proche, trajets évités ;
- **logement qui commande son ménage** : synchronisation iCal Airbnb et Booking, mission créée, Cleaner choisi, liste de photos de contrôle, code de boîte à clés saisi par la conciergerie ;
- **contrôle par photo** : une liste guidée, et une vérification sur le téléphone seulement si un modèle gratuit tourne bien ;
- **rapport du matin** pour Michael.

Chaque outil doit marcher pour de vrai avec les vraies données, ou montrer clairement « bientôt » : jamais de faux chiffres.

### 4.7 Illustrations
- Toujours d'abord les illustrations de Vincent.
- Pour le nouveau (yachts, Saint-Barth, stations de ski, nouvelles prestations) :
  - illustrations SVG faites maison dans le style du site ;
  - ou photos libres de droits avec une licence qui permet l'usage commercial (Unsplash, Pexels), chacune notée dans `design/CREDITS.md` (source, auteur, licence) ;
  - jamais de logo de marque, de personne connue ou d'image sous droits.
- Propose à Vincent la liste des illustrations qu'il pourrait dessiner lui-même pour garder un style unique.

### 4.8 Robots de sécurité et de qualité (gratuits)
- **GitHub Actions**, dans le quota gratuit :
  - tests du site et de l'application à chaque envoi ;
  - contrôle des dépendances et recherche de secrets dans le code ;
  - vérification des en-têtes de sécurité du site ;
  - contrôle hebdomadaire des alertes de sécurité Supabase.
- **Robot de contrôle des écrans existant** (2 passages par jour) : ajoute-lui les nouvelles pages et les nouveaux onglets.
- **Robot de sécurité** :
  - relit les règles d'accès de la base (RLS) ;
  - cherche les fonctions ouvertes à tous ;
  - vérifie les droits de chaque espace ;
  - rédige un rapport, sans jamais rien modifier seul en production.
- Aucun robot ne touche aux prix, aux règles, aux contrats, aux paiements ni à la base sans validation de Michael.

### 4.9 Applications Android et iOS au même niveau que le site
- Reporte dans Android tout ce qui est fait sur le site : zones et Saint-Barth, yachts, nouvelles prestations, outils, textes en 4 langues, illustrations. Lance tous les tests et sors la nouvelle version Android.
- Pour iOS : mets le projet de Vincent au même niveau (règles, prix, écrans, textes). Si le PC n'est pas un Mac et ne peut pas compiler iOS, prépare tout le code Swift et ses tests, et indique clairement à Vincent ce qu'il reste à compiler sur un Mac.
- À la fin : le site, le back-office, la démo, Android et iOS montrent les mêmes prix, les mêmes prestations et les mêmes textes.

## 5. Méthode

- Avance partie par partie. Pour chaque partie : code, textes dans les 4 langues, tests (site `tests.html` et tests Android), captures téléphone et ordinateur, commit, puis envoi sur GitHub.
- Ne casse rien : tous les tests doivent rester au vert, sinon tu corriges avant d'envoyer.
- Mets à jour `REPRISE.md` (état, décisions, ce qui reste, ligne datée dans le journal) et `ARCHITECTURE.md` au fil de l'eau.

## 6. Rapport final pour Michael et Vincent (en français simple)

1. Ce qui est en ligne, partie par partie, avec captures.
2. Les écarts de prix avec le marché et tes propositions chiffrées : à décider par Michael.
3. Les textes juridiques modifiés : à faire relire par l'avocat.
4. Ce qui reste à faire, et pourquoi (par exemple la compilation iOS sur un Mac).
5. Les chiffres de rentabilité attendus par zone, notamment Saint-Barth et les yachts, avec les hypothèses écrites noir sur blanc.
