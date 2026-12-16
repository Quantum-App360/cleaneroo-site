# PROMPT MAÎTRE CLEANEROO : refonte Luxury Tech 3D (version corrigée du 16/12/2026)

À lancer par Vincent dans Claude Code, depuis le dossier du site `cleaneroo-site`. Ce prompt réunit le prompt design de Michael et les règles du projet. Il complète `outils/PROMPT_VINCENT_2026-12-12.md` (missions métier), qu'il faut aussi exécuter.

---

## 0. AVANT TOUT

Réponds et écris toujours en français, simplement, sans jargon. Michael et Vincent ne sont pas développeurs : ils décident, tu t'occupes de toute la technique.

1. Fais `git pull --rebase` dans les deux dépôts : le site `Quantum-App360/cleaneroo-site` et l'application Android `Quantum-App360/Cleanova`. Le projet iOS est sur le PC de Vincent : demande-lui le dossier.
2. Lis entièrement `CLAUDE.md`, `REPRISE.md`, `ARCHITECTURE.md`, `outils/PROMPTS_EN_COURS.md`, `outils/TACHE_CONTROLE.md` et `outils/PROMPT_VINCENT_2026-12-12.md`. Leurs règles s'appliquent ici.
3. Regarde l'aperçu visuel validé par Michael, le canevas « Cleaneroo Luxury Tech, aperçu » : espace client, cockpit Cleaner, centre de commandement, page Saint-Barth et yachts. C'est la direction à suivre.
4. Fais un court point à Vincent, ton plan en phases, puis démarre.

## 1. RÈGLES ABSOLUES DU PROJET

- **0 € de dépense pour Cleaneroo.** Aucun service payant, aucune IA payante, aucun fond de carte payant, aucun partenaire obligatoire. Rentabilité maximale, toujours honnête.
- **Cleaneroo est un service de mise en relation, jamais employeur ni prestataire de ménage.** N'écris jamais « plateforme de conciergerie » ni « nos agents » ou « nos équipes de ménage » pour Cleaneroo. Dis plutôt : « service de mise en relation haut de gamme », « des Cleaners indépendants vérifiés ».
- **Chaque promesse doit être vraie** : pas de chiffre inventé, pas de faux avis, pas de date d'ouverture (« Les réservations ouvrent très bientôt »). Données absentes : état vide propre.
- **Site, back-office, démo, application Android et application iOS toujours au même niveau** : fonctions, prix, textes, style.
- **4 langues** : français de référence, anglais, italien, espagnol. Jamais de mélange sur un même écran. L'anglais doit être impeccable pour Saint-Barth.
- **Pas d'emoji dans l'interface** : icônes de `icones.js` uniquement. Police Plus Jakarta Sans, logo 2026 sans le redessiner.
- **Garder et réutiliser les illustrations de Vincent** (`assets/img/espaces/`, `assets/img/rubriques/`, `assets/img/outre-mer/`). Ne jamais en supprimer une.
- **Fondateurs anonymes** : les messages sont signés « L'équipe Cleaneroo ».
- **Prix existants** : ne les modifie pas toi-même. Propose les changements dans le rapport, Michael décide.
- **Améliorer, ne pas recréer.** Ces modules existent déjà et marchent :
  - CESU et TESE ;
  - support (fils de messages) ;
  - suivi outre-mer et compteurs ;
  - zones d'intervention et carte des secteurs ;
  - tarifs et versions ;
  - robot de contrôle ;
  - page lancement ;
  - parrainage.

  Refais leur apparence et enrichis-les, sans réécrire ce qui fonctionne ni perdre de données.
- **Pas de nouveau rôle de compte** (super administrateur, partenaire, support…) sans l'accord de Michael. Garde les rôles actuels : administrateur, clients (particulier, pro, conciergerie, hôtel, entreprise), Cleaner, salarié CESU ou TESE.
- **Jamais sur GitHub** : `.aab`, `.apk`, `build/`, `cleaneroo-upload.jks`, `keystore.properties`. Ne jamais afficher un mot de passe ou une clé secrète, ne jamais en demander. Git : `git pull --rebase` avant chaque envoi, jamais de `push --force`.

## 2. AUTORISATION DE MICHAEL

Mise en ligne autorisée, partie par partie, une fois les tests au vert :
- commits en français et envoi sur `main` des deux dépôts ;
- nouvelle version Android ;
- mise à jour iOS ;
- migrations Supabase nécessaires, enregistrées dans `outils/base-*.sql`, sans jamais supprimer de données ;
- redéploiement de la fonction de paiement après mise à jour de la version épinglée de `prix-serveur.js`.

## 3. MISSION : LUXURY TECH 3D, AUTOUR DE L'IDENTITÉ CLEANEROO

Fais de Cleaneroo un service de mise en relation haut de gamme, futuriste, spectaculaire, intuitif et réellement fonctionnel. Ce n'est pas un changement de couleurs : repense les interfaces, tableaux de bord, navigations, cartes, interactions, transitions et animations de chaque espace.

**Identité à préserver**
- Logo 2026 intact.
- Couleurs de `assets/style.css` :
  - espace client : bleu `#0596C4` → `#04BEE5` → vert `#0DC88D` ;
  - espace Cleaner : vert `#1AD934` sur fond sombre ;
  - accents corail `#FA8C66` et or `#F5C451` (premium, Saint-Barth).
- Police Plus Jakarta Sans, illustrations de Vincent.
- Le futurisme vient de la profondeur, des matières, de la lumière, des animations et de la 3D, jamais d'une nouvelle identité.

**Direction artistique**
- Fonds nuit profonds avec halos de la marque.
- Cartes et panneaux flottants, verre dépoli maîtrisé, reliefs.
- Micro-interactions au survol et au toucher, transitions entre les pages.
- Graphiques animés, typographie hiérarchisée.

**À éviter**
- Interfaces plates, tableaux administratifs austères, modèles génériques.
- Animations qui gênent la lecture.
- 3D décorative sans utilité.

**Design system commun** (à partir des jetons existants de `style.css`, sans les casser)
- Boutons, cartes interactives, menus, panneaux flottants, tableaux, graphiques.
- Notifications, fenêtres, calendriers, cartes géographiques, composants de paiement.
- Indicateurs de progression, chargements, transitions.
- Le même système doit exister côté Android (Compose) et iOS (SwiftUI), avec les mêmes couleurs, rayons, ombres et animations, adaptés à chaque plateforme.

## 4. LES CARTES 3D (le cœur du projet)

Objectif visuel : vue satellite ou ville en relief, lumineuse, avec marqueurs animés, lignes de liaison et panneaux flottants, comme les images d'inspiration de Michael. Mais en vrai, avec de vraies données et sans rien payer.

**Technologies gratuites imposées**
- MapLibre GL (libre).
- **Photos aériennes IGN** (Géoplateforme `data.geopf.fr`, licence ouverte, sans clé) : la France entière et l'outre-mer.
- **Fond vectoriel « Plan IGN »** avec bâtiments en relief (hauteurs BD TOPO) pour la vue « ville 3D ».
- **Relief** : tuiles d'altitude ouvertes (Terrarium, ou altimétrie IGN si disponible gratuitement).
- Contours des territoires en GeoJSON publics.
- Vérifie et note dans `design/CREDITS.md` la licence et la mention obligatoire de chaque source, et affiche-la sur la carte.
- Aucune clé payante, aucun quota payant.

**Centre de commandement** (Michael)
- Carte de la métropole et des territoires d'outre-mer (Guadeloupe, Martinique, Guyane, La Réunion, Mayotte, Saint-Barthélemy, Saint-Martin), chacun sélectionnable, avec un vol de caméra fluide vers l'île.
- Contours lumineux, marqueurs, densité, lignes de liaison animées vers la métropole.
- Panneau flottant aux chiffres réels de la base (`outre_mer_compteurs` et les autres) : inscrits, Cleaners, demandes, et à l'ouverture réservations, revenus, annulations, réclamations. Aucune donnée : « — » et une explication.
- L'outre-mer est intégré au pilotage, pas une liste à part.

**Cockpit Cleaner**
- Sa zone en relief, les secteurs de forte demande, les opportunités, ses missions et les distances.
- Filtres par date, prestation et distance, et un bouton « retour à ma zone ».
- **Jamais l'adresse d'un client** avant que la mission soit confirmée pour ce Cleaner : une mission non attribuée est montrée comme un secteur d'environ 1 km, sans nom ni numéro.

**Saint-Barthélemy et yachts**
- Vue aérienne de Gustavia et des baies, avec les zones villas et le port.

**Mode léger obligatoire**
- La 3D se charge seulement à l'ouverture de la carte.
- Si l'appareil n'a pas WebGL, a peu de mémoire, est en mode économie, ou si « réduire les animations » est activé : carte 2D simple et rapide.
- Dans les applications : MapLibre Native (Android et iOS, gratuit) avec les mêmes sources. Sinon, carte 2D et bouton vers la vue 3D web.

## 5. ESPACES À REFONDRE (améliorer l'existant)

**Centre de commandement (back-office)**
- Accueil en cockpit : indicateurs réels, graphiques animés, rapport du robot.
- Onglet « Pilotage outre-mer » : vue globale, par territoire, comparaison avec la métropole, inscriptions, demandes, Cleaners disponibles, CESU et TESE, réclamations, exports.
- « Zones et prix » : voir le prompt du 12/12, point 4.2.
- Gestion des comptes refaite, avec la recherche, le filtre par territoire et le journal des actions administratives.

**Espace client**
- Tableau de bord personnel : prochaine prestation, suivi en étapes, réservation rapide, favoris, factures, attestations fiscales, parrainage.
- Parcours de réservation repensé en étapes visuelles. Le calendrier ne montre que de vraies disponibilités.
- « Prix selon votre souplesse » et « prix transparent » (« votre Cleaner touche X € de l'heure »).

**Cockpit Cleaner**
- Accueil : statut, missions, revenus encaissés (jamais d'estimation présentée comme encaissée), disponibilités, carte 3D.
- Calendrier jour, semaine et mois.
- Missions par statut, revenus et statistiques, documents.
- Passeport Cleaner : avis, formations, badges.

**CESU et TESE**
- Garde le module existant et ajoute un filtre par territoire.
- Vérifie, territoire par territoire, sur des sources officielles (URSSAF, service-public.fr), ce qui s'applique vraiment. Ne suppose jamais que c'est pareil partout. Rappel : Mayotte a son propre Smic, et la convention des particuliers employeurs n'y est pas étendue.

**Support, conciergeries, hôtels et entreprises**
- Même design system.
- Le support garde ses fils de messages existants.
- Les espaces conciergerie, hôtel et entreprise existent déjà : refais-les et complète-les (plusieurs adresses, réservations récurrentes, facturation groupée, rapports).

## 6. MISSIONS MÉTIER À FAIRE EN MÊME TEMPS

Exécute aussi les points 4.2 à 4.9 de `outils/PROMPT_VINCENT_2026-12-12.md` :
- tour de contrôle des zones et des prix ;
- Saint-Barthélemy, bateaux et yachts ;
- audit des tarifs et nouvelles prestations ;
- lois et formations obligatoires ;
- outils du futur ;
- illustrations ;
- robots de sécurité et de qualité gratuits ;
- applications Android et iOS au même niveau.

## 7. SÉCURITÉ, ACCESSIBILITÉ, QUALITÉ

**Sécurité**
- Contrôles d'accès côté serveur (règles RLS de Supabase), pour chaque espace.
- Adresses, documents, paiements et messages protégés.
- Journal des actions sensibles. Aucune clé dans le code.

**Accessibilité et confort**
- Téléphone d'abord : un vrai design tactile, pas une réduction de l'ordinateur. Zones de toucher de 44 px minimum.
- Contrastes suffisants, navigation au clavier, textes alternatifs.
- Respect de « réduire les animations ».

**Budget de vitesse**
- Page d'accueil de moins de 1,5 Mo au premier chargement.
- 3D chargée à la demande.
- Effets de verre remplacés par des fonds semi-opaques sur les téléphones modestes.
- Test avec un processeur ralenti 4 fois.

**Tests à chaque partie**
- `tests.html` et les tests Android au vert.
- Captures téléphone (390 px) et ordinateur (1440 px) dans les 4 langues.
- Parcours réservation, paiement en mode test, notifications, CESU, cartes, territoires.
- Ne jamais supprimer ni écraser comptes, historiques, documents ou transactions. Ne jamais montrer comme opérationnelle une fonction qui n'est pas branchée.

## 8. ORDRE DE TRAVAIL (phases, mise en ligne à la fin de chacune)

**Une phase par séance.** Vincent lance ce prompt en précisant la phase (« exécute la phase 3 »). Prends ton temps : ne passe à la phase suivante que dans une nouvelle séance. À la fin de chaque phase, écris dans `REPRISE.md` (section « Refonte Luxury Tech ») ce qui est fait, ce qui reste et les points d'attention, pour que la séance suivante reparte de là. Au début d'une séance, lis d'abord cette section.

**Validation de Michael après la phase 2.** Une fois le design system prêt, n'applique rien sur les autres espaces. Mets-le sur une page de démonstration (`#/design-system`) et envoie à Vincent les captures téléphone et ordinateur pour Michael. La phase 3 ne démarre qu'avec l'accord écrit de Michael, noté dans `REPRISE.md`.

**Interrupteur de retour en arrière.** Dès la phase 3, le nouveau design s'active par un réglage `NOUVEAU_DESIGN` dans `regles.js`, modifiable depuis le back-office (écran Tarifs ou Réglages), avec son équivalent Android et iOS. Éteint, le site revient à l'ancien style sans rien perdre. Garde l'ancien style tant que Michael n'a pas validé la refonte complète.


1. **Audit** de l'existant, avec une liste des risques.
2. **Design system Luxury Tech** sur les jetons existants : site, puis Android et iOS.
3. **Socle commun** : composants, navigation, transitions, mode léger.
4. **Centre de commandement**, carte 3D et pilotage outre-mer.
5. **Cockpit Cleaner** et sa carte 3D.
6. **Espace client** et réservation.
7. **Saint-Barthélemy et yachts.**
8. **CESU et TESE** par territoire, support, conciergeries, hôtels, entreprises.
9. **Missions métier** du prompt du 12/12.
10. **Contrôle final** par une équipe qui n'a pas vu le travail, captures envoyées à Michael, puis mise en ligne des trois sites et des deux applications au même niveau.
11. **Outils d'avance** (après validation de la refonte par Michael, 0 €, sans partenaire) :
    1. **Mode présentation** : lien privé en lecture seule vers le centre de commandement, chiffres réels, noms et coordonnées masqués, lien révocable depuis le back-office.
    2. **Recrutement par la carte** : le Cleaner voit les secteurs où il manque du monde et invite quelqu'un de son entourage (parrainage existant).
    3. **Devis vidéo** : le client filme son logement ou son bateau (30 secondes au plus, compressée sur le téléphone, stockée dans Supabase dans la limite gratuite, supprimée après la mission). Le Cleaner affine son prix sans se déplacer.
    4. **Carnet d'entretien** par logement ou bateau : historique des passages, photos, produits, remarques, consultable à vie par le propriétaire.
    5. **Traduction des messages** client et Cleaner, avec la traduction intégrée du navigateur et du téléphone (gratuite, sans IA payante, sans envoi à un service tiers). Le message d'origine reste toujours visible. Si l'appareil ne sait pas traduire, rien n'est promis.
    6. **Mode hors connexion du Cleaner** : missions, liste de contrôle et photos utilisables sans réseau (yacht au mouillage, chalet), synchronisation automatique au retour du réseau, sans jamais perdre une photo.
    7. **« Pourquoi ce prix »** sur chaque devis : part du Cleaner, part de Cleaneroo, zone, saison, majorations, calculée depuis `regles.js`.

    Commence par les points 5 et 6, les plus utiles pour Saint-Barth et les stations. Une séance par outil, chacun dans les 4 langues, sur le site, Android et iOS.

Organise des équipes en parallèle (design, cartes 3D, espaces, métier, juridique, sécurité, applications, contrôle) et vérifie toi-même leur travail avant chaque envoi.

Mets à jour `REPRISE.md` et `ARCHITECTURE.md` au fil de l'eau.

## 9. RAPPORT FINAL (en français simple, pour Michael et Vincent)

1. Ce qui est en ligne, avec captures avant et après.
2. Les propositions de prix à décider.
3. Les textes juridiques à faire relire par l'avocat.
4. Ce qui reste, par exemple la compilation iOS sur un Mac.
5. Les sources et licences des cartes et des images.

**Exigence finale** : en ouvrant Cleaneroo, on doit sentir tout de suite une différence avec les sites de réservation classiques. Mais aucune image ne doit masquer une fonction inexistante : un seul Cleaneroo, une seule base, plusieurs expériences adaptées à chaque utilisateur.
