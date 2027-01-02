import { icone } from "./icones.js";
import { langue, LOCALE } from "./langue.js";

// Valeurs métier : copie EXACTE de app/.../Regles.kt (application Android). Toute modification se fait des deux côtés.
// Montants en centimes, durées en minutes.
export const REGLES = {
  // WhatsApp « Support Cleaneroo » (22/11/2026) : numéro de Michael, lié au téléphone de Vincent (appareil connecté).
  WHATSAPP_SUPPORT: "33698751338",   // numéro de Cleaneroo (Michael, 16/12/2026)
  // Conciergerie : seuil d'alerte par défaut d'un article du stock d'un bien (13 novembre 2026).
  STOCK_SEUIL_DEFAUT: 2,
  // Dommages voyageurs (24/11/2026) : demande à déposer au plus tard 14 jours après le départ (règle Airbnb), alerte à 5 jours, urgente à 2 jours.
  DOMMAGES_DELAI_JOURS: 14, DOMMAGES_ALERTE_JOURS: 5, DOMMAGES_URGENT_JOURS: 2,
  COMMISSION_BASE_PB: 1500,
  DELAI_MIN_RESERVATION_H: 24,
  PLANNING_HEURE_DEBUT: 5,
  PLANNING_HEURE_FIN: 23,
  ARRONDI_DUREE_MIN: 15,
  DUREE_PAR_NIVEAU_SUPP_MIN: 15,
  SEUIL_DEUX_CLEANEURS_MIN: 6 * 60,
  SEUIL_DEVIS_SURFACE_M2: 300,
  MINIMUM_COMMANDE_VEHICULE_C: 4000,
  MINIMUM_COMMANDE_TEXTILES_C: 5900,
  MINIMUM_COMMANDE_HEBERGEMENT_C: 5900,
  MINIMUM_COMMANDE_BATEAU_C: 4900,        // Bateaux : minimum par intervention (16 novembre 2026)
  // Toitures et panneaux sur toiture : ouverts le 22/12/2026, la règle est en base (outils/base-toitures-2212.sql) : habilitation + RC Pro.
  ACCES_TOIT_OUVERT: true,
  MINIMUM_COMMANDE_EXTERIEURS_C: 4000,    // Espaces extérieurs et piscine : minimum par intervention (22 décembre 2026), comme les véhicules
  MINIMUM_COMMANDE_LOISIRS_C: 7900,       // Vans, camping-cars et caravanes : minimum par intervention   // Hôtels et campings (16 novembre 2026) : minimum par intervention
  JOURS_MAX_MEME_SITE: 4,
  FENETRE_ROTATION_MIN: 360,              // rotation d'un camping ou d'un hôtel : à finir en 6 h (10 h – 16 h) → nombre de Cleaneurs                 // un même Cleaneur au plus 4 jours sur 7 chez un même hôtel ou camping (pas d'emploi déguisé)
  // Hôtel nouvelle génération (03/12/2026) : valeurs par défaut que chaque hôtel modifie dans « Mes logements ».
  // Linge : [identifiant, nom, pièces par départ (chambre à blanc), pièces par recouche].
  LINGE_HOTEL: [["drap", "Draps", 2, 0], ["housse", "Housses de couette", 1, 0], ["taie", "Taies d'oreiller", 2, 0],
    ["serviette_bain", "Serviettes de bain", 2, 2], ["serviette_main", "Serviettes de toilette", 2, 2], ["tapis_bain", "Tapis de bain", 1, 1]],
  MINIBAR_HOTEL: ["Eau minérale", "Soda", "Jus de fruits", "Bière", "Vin", "Chips", "Chocolat"],
  GRAND_MENAGE_JOURS: 90,        // grand ménage conseillé de chaque chambre (jours)
  RECOUCHE_TOUS_LES: 1,          // recouche chaque jour, ou tous les 2 ou 3 jours (option écologique de l'hôtel)
  PREVISION_JOURS: 7,
  // Camping nouvelle génération (03/12/2026) : valeurs par défaut, modifiables par chaque camping.
  PASSAGE_COMMUNS_HEURES: 3,      // passage conseillé dans chaque bloc sanitaire ou espace commun (heures)
  PIECES_ETAT_DES_LIEUX: ["Séjour et cuisine", "Chambres", "Salle d'eau et WC", "Terrasse et extérieur", "Électroménager"],
  INVENTAIRE_LOGEMENT: [["Assiettes", 6], ["Verres", 6], ["Couverts (lots)", 6], ["Casseroles", 3], ["Poêle", 1], ["Cafetière", 1],
    ["Couettes", 4], ["Oreillers", 4], ["Chaises de jardin", 4], ["Parasol", 1]],
  // Alertes météo (MET Norway) : pluie du jour (mm), rafales (km/h), chaleur et gel (°C).
  METEO_PLUIE_MM: 5, METEO_VENT_KMH: 50, METEO_CHALEUR_C: 32, METEO_GEL_C: 0,
  // Alerte météo des missions extérieures (22/12/2026) : mêmes seuils en base (outils/base-alerte-meteo-2212.sql). Accès au toit : plus strict.
  METEO_EXT_FROID_C: 2, METEO_TOIT_PLUIE_MM: 1, METEO_TOIT_VENT_KMH: 35,
  // Outils avancés (03/12/2026) : seuils modifiables, jamais de prix.
  PANNE_RECURRENTE_FOIS: 3,       // même problème signalé 3 fois…
  PANNE_RECURRENTE_JOURS: 60,     // … dans le même logement en 60 jours → maintenance à prévoir
  LINGE_MARGE_PCT: 10,            // commande de linge : marge pour les imprévus (%)
  EAU_NUIT_ALERTE_M3: 0.6,        // compteurs : plus de 0,6 m³ d'eau par nuit de séjour → fuite possible
  EAU_VIDE_ALERTE_M3: 0.05,       // eau consommée entre un départ et l'arrivée suivante (logement vide) → fuite possible
  VEHICULES_MIN: 1,
  VEHICULES_MAX: 20,
  DUREE_MIN_VEHICULE_MIN: 30,
  // Outils avancés conciergeries et SCI (03/12/2026) : prévision, jours chargés, score qualité par logement.
  PREVISION_PRO_JOURS: 30,
  JOUR_CHARGE_DEPARTS: 3,                // à partir de 3 départs le même jour : jour chargé
  MINUTES_MENAGE_LOCATION_DEFAUT: 90,    // durée d'un ménage entre deux voyageurs quand le logement n'en a pas encore
  SCORE_QUALITE_JOURS: 90,
  SCORE_QUALITE_POIDS: { ecartIA: 8, retard: 10, avisBas: 15, incident: 10, signalement: 5 },   // points retirés à 100
  SCORE_QUALITE_SEUILS: [85, 65],        // excellent ≥ 85, à surveiller ≥ 65, à revoir en dessous
  MINIMUM_MENAGE_LOCATION_C: 3750,     // refonte du 20/11/2026 : plus petit ménage réel (studio Standard, 1 h 15)
  DUREE_MIN_TEXTILES_MIN: 60,
  PRIX_APPEL_TEXTILES_C: 4300,         // matelas bébé, élément le moins cher après la hausse de 10 % (20/11/2026)
  // Location courte durée (refonte du 20/11/2026) : Standard = 45 min + 30 min par pièce (chambres + séjour), + 20 min par salle de bain
  // au-delà de la première, + 0,35 min par m² au-delà de 25 m² par pièce. Studio 1 h 15, T2 1 h 45, T3 2 h 15, T4 2 h 45, T5 3 h 15.
  ROTATION_BASE_MIN: 45,
  ROTATION_PAR_PIECE_MIN: 30,
  ROTATION_PAR_SDB_SUPP_MIN: 20,
  ROTATION_M2_PAR_PIECE: 25,
  ROTATION_PAR_M2_MIN: 0.35,
  // Durée du séjour qui précède : temps ajouté au Standard (5 à 9 nuits +20 %, 10 nuits et plus +35 %).
  SEJOUR_PCT: { court: 0, semaine: 20, long: 35 },
  // Taux horaire de chaque niveau de location (le dernier est le plancher) : modifiables dans l'écran Tarifs.
  TAUX_LOCATION_C: { standard: 3000, confort: 2850, premium: 2700 },
  PASSAGES_MIN: 2,
  PASSAGES_MAX: 12,
  PASSAGES_DEFAUT: 4,
  JOURS_MIN_PLUSIEURS_PAR_SEMAINE: 2,
  TACHE_PERSO_MIN: 15,
  OPTION_GENERIQUE_C: 1200,
  OPTION_GENERIQUE_MIN: 15,
  LINGE_PAR_PARURE_C: 400,
  CONSOMMABLES_MIN: 0,              // 20/11/2026 : contrôle des consommables compris dans le temps Standard de la location
  CHANTIER_MIN_PAR_FENETRE: 15,
  CONVIVES_PAR_TRANCHE: 50,
  PALIERS_MAX: 40,
  SURFACE_PALIER_DEFAUT_M2: 20,
  // Immeubles : hall et entrée + chaque palier compte au moins un quart d'heure (le prix suit toujours le nombre d'étages)
  IMMEUBLE_HALL_MIN: 30,
  IMMEUBLE_MIN_PAR_PALIER: 15,
  // Formules des Cleaneurs (modèle économique du 7 novembre 2026) : Gratuit (0 €, commission 20 %, toutes les missions depuis le 21/12/2026,
  // visibles 30 min après les Pro) ou Pro (19,99 €/mois, commission 12 %, 30 min d'avance, badge Pro, Mode Voyage).
  // Offre de lancement (décision du 7 novembre 2026, pour attirer un maximum de Cleaneurs) : 3 mois de formule Pro offerts à TOUS les
  // Cleaneurs inscrits jusqu'au 28 février 2027 inclus (décision du 22/11/2026, appliquée le 21/12), sans limite de places ; les 3 mois partent de la première mission prise
  // (avant : Pro sans limite de durée) (base : pro_offert_jusqu, posé par prendre_mission).
  // Impayé (abonnement Pro) : blocage et redistribution des missions réservées 3 jours après la date de facturation prévue.
  COMMISSION_GRATUIT_PB: 2000, COMMISSION_PRO_PB: 1200, PRIORITE_PRO_MIN: 30,
  // Client fidèle (23/11/2026, repris dans le contrat le 21/12) : à partir de la 3e mission réalisée pour un même client, commission
  // de 15 % (Gratuit) ou 9 % (Pro). Même règle en base : emettre_factures et taux_fidelite (commission de base − 5 points en Gratuit,
  // − 3 points en Pro, d'où 15 % et 9 % hors Saint-Barthélemy ; à Saint-Barthélemy, 20 % et 12 %).
  FIDELITE_A_PARTIR_DE: 3, COMMISSION_FIDELITE_GRATUIT_PB: 1500, COMMISSION_FIDELITE_PRO_PB: 900,
  // Frais de service côté client (modèle économique) : particulier 5 % ; conciergerie ou entreprise sans abonnement 8 % ; abonnée 0 %.
  // Affichés à part dès le devis, hors crédit d'impôt.
  FRAIS_SERVICE_PARTICULIER_PCT: 5, FRAIS_SERVICE_PRO_PCT: 8,
  // Abonnement des conciergeries par tranche de logements (prix HT par mois) ; au-delà de 100 logements : sur devis.
  // Offre « Conciergerie fondatrice » (24/11/2026, remplace « 1er mois offert ») : voir OFFRE_CONCIERGERIE_* et etatOffreConciergerie.
  // Refonte du 20/11/2026 : grille continue (le prix ne baisse jamais quand on ajoute un logement), grands comptes au-delà de 100 logements.
  // Prix = forfait de la tranche + parLogementC × (logements − debut). Plafond : jamais plus que les frais de service (8 %) du mois.
  ABONNEMENTS_PRO: [
    { id: "t1", max: 5, prixC: 2900, inclus: ["0 % de frais de service"] },
    { id: "t2", max: 15, prixC: 6900, inclus: ["0 % de frais de service", "Vue par logement", "Cleaneur attitré"] },
    { id: "t3", max: 40, prixC: 14900, inclus: ["0 % de frais de service", "Vue par logement", "Cleaneur attitré", "Facturation mensuelle groupée"] },
    { id: "t4", max: 100, prixC: 14900, debut: 40, parLogementC: 250, inclus: ["0 % de frais de service", "Vue par logement", "Cleaneur attitré", "Facturation mensuelle groupée", "Import de tous vos logements"] },
    { id: "t5", max: 300, prixC: 29900, debut: 100, parLogementC: 150, grandCompte: true, inclus: ["0 % de frais de service", "Vue par logement", "Cleaneur attitré", "Facturation mensuelle groupée", "Import de tous vos logements", "Connexion à votre logiciel de gestion", "Interlocuteur dédié", "Garantie rotation"] },
    { id: "t6", max: 100000, prixC: 59900, debut: 300, parLogementC: 100, grandCompte: true, inclus: ["0 % de frais de service", "Vue par logement", "Cleaneur attitré", "Facturation mensuelle groupée", "Import de tous vos logements", "Connexion à votre logiciel de gestion", "Interlocuteur dédié", "Garantie rotation"] },
  ],
  ABONNEMENT_PRO_SUR_DEVIS_LOGEMENTS: 100000,
  // Option « Carnet du logement » (02/01/2027, Michael) : prix HT par logement et par mois, moins cher au-delà du seuil (carnet.js).
  OPTION_CARNET: { parLogementC: 300, seuil: 40, auDelaC: 150 },
  // Offre « Conciergerie fondatrice » (24/11/2026), seule source de vérité (copie dans outils/base-offre-conciergerie.sql) :
  // inscription jusqu'au 31 janvier 2027 23 h 59 (Paris), sans limite de nombre ; 3 mois de la tranche gratuits et 0 % de frais de service
  // à partir de la PREMIÈRE INTERVENTION TERMINÉE ET VALIDÉE ; +1 mois (une seule fois, ajouté à la fin) si 3 Cleaneurs invités ont leur
  // dossier validé et au moins une intervention ; prix garanti 12 mois après ; rappels 30 et 7 jours avant la fin ; aucun prélèvement
  // sans accord explicite : sans réponse, la conciergerie passe sans abonnement (8 % de frais de service).
  OFFRE_CONCIERGERIE_FIN_INSCRIPTION: "2027-01-31T23:59:59+01:00",
  OFFRE_CONCIERGERIE_MOIS: 3,
  OFFRE_CONCIERGERIE_BONUS_MOIS: 1,
  OFFRE_CONCIERGERIE_BONUS_CLEANEURS: 3,
  OFFRE_CONCIERGERIE_PRIX_GARANTI_MOIS: 12,
  OFFRE_CONCIERGERIE_RAPPELS_JOURS: [30, 7],
  ABONNEMENT_ANNUEL_MOIS_OFFERTS: 2,      // engagement annuel : 2 mois offerts
  ESSAI_GRAND_COMPTE_JOURS: 30, ESSAI_GRAND_COMPTE_LOGEMENTS: 20,   // essai gratuit sur 20 logements avant de tout transférer
  OFFRE_LANCEMENT_MOIS: 3,
  OFFRE_LANCEMENT_FIN_INSCRIPTION: "2027-02-28",   // Cleaners inscrits jusqu'au 28 février 2027 (copie en base : offre_lancement, outils/base-conditions-21-decembre.sql)
  // Parrainage et cagnottes (7 novembre 2026, copie dans outils/base-parrainage.sql)
  PARRAINAGE_FILLEUL_C: 1000,          // remise du filleul sur sa 1re prestation
  PARRAINAGE_MIN_COMMANDE_C: 4000,     // … à partir de 40 €
  PARRAINAGE_PARRAIN_C: 1000,          // cagnotte du parrain (client, ou client qui fait venir un Cleaneur)
  PARRAINAGE_PRIME_CLEANEUR_C: 2000,   // prime d'un Cleaneur qui parraine un Cleaneur
  PARRAINAGE_MISSIONS_CLEANEUR: 3,     // missions terminées du Cleaneur filleul avant la récompense
  PARRAINAGE_MOIS_CONCIERGERIE: 1,     // mois d'abonnement offert à chaque conciergerie
  PARRAINAGE_MAX_PAR_AN: 10,
  PARRAINAGE_DELAI_CODE_JOURS: 30,
  CAGNOTTE_VALIDITE_MOIS: 12,
  ABONNEMENT_CLEANEUR_C: 1999,
  PREAVIS_BLOCAGE_JOURS: 3,
  // Périmètre d'intervention d'un Cleaneur (menu déroulant du profil), en km ; défaut 15 km.
  ZONES_KM: [5, 10, 15, 20, 25, 30, 40, 50, 75, 100],
  ZONE_KM_DEFAUT: 15,
  // Plus grande zone proposée au curseur (zone-km.js). 200 km depuis outils/base-zone-200km.sql (appliqué le 14/12/2026 à 19 h 58)
  // ; la base accepte 1 à 200 km et les fonctions de rapprochement plafonnent à 200 km.
  ZONE_KM_MAX: 200,
  // Espace Pro : agenda relié aux calendriers iCal (Airbnb, Booking…).
  AGENDA_HORIZON_JOURS: 14,      // départs proposés « à programmer »
  AGENDA_CACHE_MIN: 15,          // calendrier relu au plus toutes les 15 min
  SEUIL_ESPACE_PRO_BIENS: 3,     // à partir de 3 biens, le compte s'ouvre sur l'espace Pro
  BIENS_MAX: 1000,   // 20/11/2026 : grandes conciergeries (import en masse)
  // Option « Lavage des draps » (location saisonnière) : prix fixe par lit, le même dans toutes les zones.
  LAVAGE_DRAPS_PAR_LIT_C: 1200,   // ancien prix unique = lit 2 places sur place (brouillons enregistrés avant le 18/11/2026)
  // Lavage des draps (18 novembre 2026, décision de l'utilisateur, prix du marché : laverie 3-5 € le lavage 8 kg + 1,20-2,50 € le séchage,
  // conciergeries ~10 € par lit 2 places) : machine ET sèche-linge dans le logement → forfait unique ; sinon laverie obligatoire, prix par lit.
  DRAPS_SUR_PLACE_FORFAIT_C: 500,    // ancien forfait (brouillons avant le 20/11/2026)
  DRAPS_SUR_PLACE_PAR_LIT_C: 500,    // refonte du 20/11/2026 : 5 € par lit (10 min de travail par lit)
  LAVERIE_TRAJET_C: 1200,            // refonte du 20/11/2026 : aller-retour à la laverie, une fois par ménage
  DRAPS_LAVERIE_C: { un: 800, deux: 1000, king: 1200 },
  // Linge de toilette et de cuisine (serviettes, tapis de bain et de WC, torchons) : une machine de plus sur place ; en laverie, par salle de bain + torchons.
  LINGE_SUR_PLACE_FORFAIT_C: 300,
  LINGE_LAVERIE_PAR_SDB_C: 400,
  TORCHONS_LAVERIE_C: 200,
  LINGE_MIN: 10,                  // planning : une machine de plus (sur place) ou un sac de plus (laverie)
  LAVERIE_TRAJET_MIN: 30,
  // Niveau de risque d'une rotation (conciergerie, 18 novembre 2026, repris de l'app iPhone) — marges entre la fin du ménage et l'arrivée suivante.
  RISQUE_MARGE_URGENTE_MIN: 30, RISQUE_MARGE_SURVEILLER_MIN: 90,
  RISQUE_SANS_MENAGE_URGENT_H: 48, RISQUE_SANS_CLEANEUR_URGENT_H: 24, RISQUE_SANS_CLEANEUR_SURVEILLER_H: 72, RISQUE_RETARD_DEPART_MIN: 30,         // aller et retour à la laverie, une fois par ménage
  // Options en plus (7 novembre 2026, décision de l'utilisateur) : petits forfaits selon la taille de l'option, plus de prix au temps.
  // Petite (≤ 5 min) 2 €, moyenne (≤ 15 min) 4 €, grande 6 € ; le temps reste compté pour le planning du Cleaneur.
  OPTION_PETITE_C: 200, OPTION_MOYENNE_C: 400, OPTION_GRANDE_C: 600,   // anciens forfaits (brouillons avant le 20/11/2026)
  // Refonte du 20/11/2026 : une étape en plus est payée au temps réel, 30 €/h arrondi à l'euro, 3 € au moins (5 min 3 €, 10 min 5 €, 15 min 8 €, 20 min 10 €).
  OPTION_TAUX_HORAIRE_C: 3000, OPTION_MIN_C: 300,
  // Formules (7 novembre 2026, décision de l'utilisateur) : les tâches de Confort coûtent au plus 40 % du prix Standard,
  // celles de Premium au plus 90 % ; le prix des formules suit ainsi la taille du lieu (62 m² : ≈ 67 €, 94 €, 128 €).
  FORMULE_CONFORT_PLUS_PCT: 40, FORMULE_PREMIUM_PLUS_PCT: 90,
  // Plancher horaire (refonte du 20/11/2026, audit) : une formule ne descend jamais sous temps planifié × plancher, pour que le Cleaneur
  // garde au moins ~15,80 € net de l'heure. Le plancher l'emporte sur les plafonds ci-dessus.
  PLANCHER_HORAIRE_C: { home: 2690, rental: 2700, moving: 3000, car: 3800, textiles: 3000, kitchen: 3400, office: 2800, commerce: 2800,
    communal: 2660, windows: 2850, outdoor: 3000, pool: 3400, event: 3000, leisure: 3400, boat: 3400, hospitality: 2800, construction: 3600 },
  OPTION_PETITE_MAX_MIN: 5, OPTION_MOYENNE_MAX_MIN: 15,
  // Option « Suivi par SMS » : 0,49 € par prestation, SMS au nom de Cleaneroo dans la langue de la réservation ; hors crédit d'impôt.
  OPTION_SMS_C: 49,
  LAVAGE_DRAPS_MIN_PAR_LIT: 10,   // planning : retirer, lancer, étendre et plier, par lit
  LITS_MAX: 20,
  // Prix selon la ville (pouvoir d'achat) : 3 zones, d'après le code postal de l'adresse du bien (géolocalisée).
  // Prestige +20 % (Monaco, Cannes, Saint-Tropez…), Standard (prix de base), Économique −10 % (Istres, Draguignan…).
  // S'applique à la main-d'œuvre, aux forfaits et aux tâches ; les minimums de commande et l'option draps ne changent pas.
  ZONE_PRESTIGE_PCT: 20,
  ZONE_ECONOMIQUE_PCT: -10,
  // Grille Saint-Barthélemy (12/12/2026, décision de Michael) : clientèle à très fort pouvoir d'achat et coût de la vie élevé.
  // Les femmes de ménage des villas y sont payées 17 à 20 € de l'heure, soit environ 1,5 fois le Smic : main-d'œuvre, forfaits et tâches +50 %.
  // La part du Cleaner étant un pourcentage du prix, sa rémunération suit la même hausse.
  // Zones libres et saisons (12/12/2026, grand chantier, partie 4.2), réglées dans le back-office (écran Tarifs) et publiées
  // dans la table tarifs. Vides dans le code : sans réglage, les prix ne changent pas.
  //  · ZONES_LIBRES : [{ id, nom, pct, couleur, cps: ["73550", …] }] ; une zone libre passe avant Prestige et Économique
  //    (Saint-Barthélemy garde ses règles propres).
  //  · SAISONS : [{ id, nom, zones: ["*" | "PRESTIGE" | "STANDARD" | "ECONOMIQUE" | "SAINT_BARTH" | "LIBRE:<id>"], debut: "MM-JJ", fin: "MM-JJ", pct }] ;
  //    une période peut passer le Nouvel An (12-01 → 04-30) ; si plusieurs s'appliquent, la plus forte compte (pas de cumul).
  //  · Zone + saison : bornées entre MAJORATION_LIEU_MIN_PCT et MAJORATION_LIEU_MAX_PCT. Le prix dépend du lieu et de la date, jamais de la personne.
  ZONES_LIBRES: [],
  SAISONS: [],
  MAJORATION_LIEU_MAX_PCT: 80,
  MAJORATION_LIEU_MIN_PCT: -20,
  // Pages des lieux d'exception (12/12/2026) : nombre de demandes en attente à partir duquel Cleaneroo ouvre un lieu.
  // null tant que Michael ne l'a pas fixé : la page montre alors seulement le vrai nombre de demandes, sans promesse.
  SEUIL_OUVERTURE_LIEU: null,
  ZONE_SAINT_BARTH_PCT: 50,
  ZONE_SAINT_BARTH_CP: ["97133"],
  // Prix par territoire d'outre-mer (26/12/2026, Michael : « les prix doivent varier selon les territoires, les SMIC, le pouvoir d'achat »).
  // Règle : (SMIC du territoire ÷ SMIC national) × (1 + la moitié de l'écart de prix Insee 2022 avec l'Hexagone), arrondi.
  // Insee 2022 (indice de Fisher) : Guadeloupe +15,8 %, Martinique +13,8 %, Guyane +13,7 %, Réunion +8,9 %, Mayotte +10,3 % (hors loyers),
  // Saint-Martin +12 %. SMIC de Mayotte : 9,71 € au lieu de 12,51 € (1er décembre 2026). Saint-Barthélemy garde sa grille (+50 %).
  ZONES_TERRITOIRES: [
    { prefixe: "97150", id: "saint-martin", nom: "Saint-Martin", pct: 6 },
    { prefixe: "971", id: "guadeloupe", nom: "Guadeloupe", pct: 8 },
    { prefixe: "972", id: "martinique", nom: "Martinique", pct: 7 },
    { prefixe: "973", id: "guyane", nom: "Guyane", pct: 7 },
    { prefixe: "974", id: "reunion", nom: "La Réunion", pct: 4 },
    { prefixe: "976", id: "mayotte", nom: "Mayotte", pct: -18 }],
  // Territoires où Cleaneroo n'est pas prévu : Saint-Pierre-et-Miquelon, Wallis-et-Futuna, Polynésie, Nouvelle-Calédonie.
  CP_NON_COUVERTS: ["975", "986", "987", "988"],
  // Refonte Luxury Tech, phase 3 (16/12/2026) : interrupteur du nouveau design du site, ÉTEINT par défaut. Allumé par une publication
  // depuis le back-office (Réglages > Nouveau design), qui passe par la table tarifs (versions, retour en arrière). Éteint : ancien style partout.
  NOUVEAU_DESIGN: true,   // allumé pour tous le 16/12/2026 (Michael : « Ouvre à tous, on valide »)
  // Niche premium Saint-Barthélemy (12/12/2026, décision de Michael : « secteur très riche, il faut créer une niche là-bas ») :
  // en plus des prix +50 %, frais de service, commissions et abonnements propres à l'île. Vaut pour une adresse ou un Cleaner en 97133.
  SAINT_BARTH: {
    FRAIS_SERVICE_PARTICULIER_PCT: 10, FRAIS_SERVICE_PRO_PCT: 12,
    COMMISSION_GRATUIT_PB: 2500, COMMISSION_PRO_PB: 1500,
    ABONNEMENT_CLEANEUR_C: 3999,
    ABONNEMENTS_PRO_PRIX: { t1: [4900, 0], t2: [9900, 0], t3: [22900, 0], t4: [22900, 400], t5: [44900, 250], t6: [89900, 150] },
  },
  // Lieux d'exception ajoutés le 12/12/2026 (grand chantier, partie 4.2.8), codes vérifiés sur geo.api.gouv.fr : stations (Méribel 73550,
  // Val Thorens 73440, Tignes 73320, Les Arcs 73700, Chamonix 74400, Morzine-Avoriaz 74110, Les Gets 74260, La Clusaz 74220, L'Alpe d'Huez 38750),
  // île de Ré (toutes ses communes), Arcachon 33120 et Pyla 33115, Saint-Jean-de-Luz 64500, Guéthary 64210, La Baule 44500, Belle-Île 56360,
  // Trouville 14360, Saint-Rémy-de-Provence 13210, Les Baux 13520, Bonnieux 84480, Talloires 74290, Paris 4e, 5e et 17e, Boulogne 92100,
  // Saint-Cloud 92210, Versailles 78000, Saint-Germain-en-Laye 78100 et 78112, Le Vésinet 78110.
  // En attente d'une décision de Michael (code partagé avec des communes moins chères) : Honfleur 14600, Évian 74500, Lourmarin 84160,
  // Moûtiers 73600 (autre code des Belleville), Faverges 74210 (autre code de Talloires-Montmin), reste de La Teste-de-Buch 33260.
  ZONE_PRESTIGE_CP: ["98000", "06400", "06150", "06250", "06160", "06230", "06310", "06320", "06360", "06190", "06570", "06590", "83990", "83350", "83580", "83310", "13260", "84220", "20137", "20169", "20260", "75001", "75006", "75007", "75008", "75016", "92200", "74120", "73120", "73150", "64200", "14800", "33970", "62520", "73550", "73440", "73320", "73700", "74400", "74110", "74260", "74220", "38750", "17940", "17740", "17630", "17410", "17580", "17670", "17111", "17590", "17880", "33120", "33115", "64500", "64210", "44500", "56360", "14360", "13210", "13520", "84480", "74290", "75004", "75005", "75017", "92100", "92210", "78000", "78100", "78112", "78110"],
  ZONE_ECONOMIQUE_CP: ["13800", "13500", "13140", "13110", "13270", "13700", "13127", "13200", "13150", "83300", "83170", "83340", "83490", "83550", "83500", "06130", "06510", "04100", "04000", "84300", "84200", "84100", "84000"],
  // Agenda sans calendrier iCal : séjours saisis à la main dans l'espace Pro.
  SEJOURS_MAX_PAR_BIEN: 300,     // séjours saisis gardés par bien
  SEJOURS_GARDES_JOURS: 90,      // séjours finis depuis plus de 90 jours oubliés
  SEJOUR_DUREE_MAX_JOURS: 365,
  AGENDA_VOIES_MAX: 3,           // barres de séjour visibles par jour (au-delà : « +N »)
  AGENDA_LISTE_JOURS: 60,        // vue « Liste » : les 60 prochains jours
  PALIERS_DEFAUT: 5,
  CHANTIER_MINIMUM_MIN: 120,
  CHANTIER_PIECES_MAX: 8,
  ETAPE_PERSO_LOCATION_MIN: 10,
  DEPART_VOYAGEURS_MIN_H: 6,
  DEPART_VOYAGEURS_MAX_H: 14,
  DEPART_VOYAGEURS_DEFAUT_H: 10,
  ARRIVEE_SUIVANTE_MIN_H: 12,
  ARRIVEE_SUIVANTE_MAX_H: 22,
  ARRIVEE_SUIVANTE_DEFAUT_H: 16,
  MAJORATION_DIMANCHE_PCT: 25,
  CRENEAU_MALIN_PCT: 10,
  MAJORATION_URGENCE_SPECIALE_PCT: 30,  // prestations spécialisées : intervention urgente (sous 24 à 48 h)
  // Prestations spécialisées en fourchette (30/12/2026, Vincent) : le Cleaner confirme son prix dans la fourchette, le client l'accepte avant de payer.
  MAJORATION_NUIT_WE_SPECIALE_PCT: 30,   // à valider : entre 20 h et 7 h, le dimanche ou un jour férié ; jamais cumulée avec l'urgence (la plus forte)
  EVACUATION_M3_BAS_C: 4000,             // provisoire, à confirmer : évacuation des déchets, par m³ (borne basse)
  EVACUATION_M3_HAUT_C: 7000,            // provisoire, à confirmer : borne haute
  EVACUATION_M3_MAX: 60,
  VISITE_CONSEILLEE_M2: 50,              // visite d'évaluation proposée d'office au-delà (et pour l'encombrement lourd)
  VISITE_CONSEILLEE_M3: 15,
  CHIFFRAGE_REPONSE_H: 72,               // le client répond au prix proposé sous 72 h, sinon la demande repart aux autres Cleaners
  HORS_FOURCHETTE_MAX_PCT: 50,           // après une visite seulement : au-dessus de la borne haute, avec l'accord exprès du client, au plus +50 %
  ENGAGEMENT_PCT: { 0: 0, 3: 5, 6: 10, 12: 15 },
  // Pass Entretien véhicule (26/11/2026, décision de Michael) : mêmes valeurs que outils/base-pass-entretien.sql (à changer ensemble).
  // apres : nombre de passages précédents (non annulés) ; −5 % dès le 3e passage, −10 % dès le 6e, jamais plus.
  PASS_ENTRETIEN: { ENTRETIEN_PCT: 15, PALIERS: [{ apres: 2, pct: 5 }, { apres: 5, pct: 10 }], BONUS_PARRAINAGE: 3, REPORTS_PAR_AN: 1 },
  CREDIT_IMPOT_PCT: 50,
  CREDIT_IMPOT_PLAFOND_C: 1200000,
  MAX_PROPOSITIONS: 5,
  REMISE_CLEANEUR_MAX_PCT: 10,
  HAUSSE_CLEANEUR_MAX_PCT: 50,
  ANNULATION_GRATUITE_H: 48,
  ANNULATION_TARDIVE_PCT: 25,
  VALIDATION_AUTO_H: 48,
  POURBOIRE_CHOIX_C: [200, 500, 1000],   // pourboires proposés au client (100 % pour le Cleaneur)
  // Accès impossible / client absent (copie de Regles.kt) : après 15 min d'attente, 30 % du prix entre 20 et 60 €.
  INDEMNITE_PCT: 30,
  INDEMNITE_MIN_C: 2000,
  INDEMNITE_MAX_C: 6000,
  ATTENTE_ACCES_IMPOSSIBLE_MIN: 15,
  // Photos avant ET après obligatoires dans toutes les rubriques, sauf celles-ci (prompt 2, partie 6, 24/11/2026).
  // À reporter dans Regles.kt (appli Android) et dans l'écran de contrôle du Cleaneur de l'appli.
  PHOTOS_AVANT_SAUF: ["special"],
  // « Mon activité » du Cleaneur micro-entrepreneur (taux 2026, prestations de services BIC dont le nettoyage) — à revoir chaque année.
  URSSAF_SERVICES_PCT: 21.2,
  // ACRE (décret n° 2026-69 du 6 février 2026) : exonération ramenée de 50 % à 25 % pour les micro-entreprises créées depuis le
  // 1er juillet 2026, soit 75 % du taux normal (15,9 %) ; celles créées avant gardent 10,6 % jusqu'à la fin de leur période d'ACRE.
  URSSAF_ACRE_PCT: 15.9,
  URSSAF_ACRE_AVANT_JUILLET_2026_PCT: 10.6,
  // Frais de paiement Stripe (cartes standard de l'EEE), à la charge du Cleaneur : tarif à vérifier chaque année sur stripe.com/fr/pricing.
  FRAIS_STRIPE_PCT: 1.5,
  FRAIS_STRIPE_FIXE_C: 25,
  // Pénalités retenues sur les versements suivants du Cleaneur, au plus ce pourcentage de chaque versement (contrat 2026-12-c ;
  // même valeur dans la fonction serveur « paiement » : RETENUE_MAX_PCT). Plus de réserve de garantie.
  RETENUE_MAX_PCT: 50,
  VERSEMENT_LIBERATOIRE_PCT: 1.7,
  PLAFOND_MICRO_SERVICES_C: 8360000,   // 83 600 € de chiffre d'affaires par an (prestations de services, 2026-2028)
  // Guide « Créer ma micro-entreprise » (01/12/2026, micro-entreprise.js). Adresses vérifiées le 01/12/2026.
  MICRO: {
    URL_CREATION: "https://formalites.entreprises.gouv.fr",
    URL_URSSAF: "https://www.autoentrepreneur.urssaf.fr",
    URL_NOVA: "https://nova.entreprises.gouv.fr",
    ACRE_DELAI_J: 60,                  // décret du 6 février 2026
    VERSEMENT_LIBERATOIRE_MOIS: 3,
    PLAFOND_CA_SERVICES_C: 8360000,    // 83 600 €, période 2026-2028
    FRANCHISE_TVA_SERVICES_C: 3750000, // 37 500 €
    COMPTE_DEDIE_SEUIL_C: 1000000,     // 10 000 € deux années de suite
    MAJ: "2026-11-30",
    PARTENAIRE_ACTIF: false,           // aucun partenaire vérifié : laisser à false
    PARTENAIRE_NOM: "",
    PARTENAIRE_URL: "",
  },
  DEVIS_VALIDITE_JOURS: 30,
  // Programme Cleaneur (12 novembre 2026, repris de Vincent ; calcul en base : niveau_de dans base-niveaux.sql, copie dans Regles.kt).
  // avance : minutes d'avance sur les nouvelles missions, toutes origines (21/12/2026 : toutes les missions ouvertes à tous les Cleaners). Un niveau de moins si annulations > 5 % ou avertissement en cours.
  NIVEAUX: [
    { id: "base", nom: "Cleaneur", icone: icone("termine"), missions: 0, note: 0, avance: 0, avantages: ["Toutes les missions de vos prestations"] },
    { id: "confirme", nom: "Confirmé", icone: icone("avis"), missions: 10, note: 4.6, avance: 5, avantages: ["Badge « Confirmé » visible des clients", "Nouvelles missions 5 min avant les autres"] },
    { id: "expert", nom: "Expert", icone: icone("avis"), missions: 30, note: 4.8, avance: 10, avantages: ["Badge « Expert » visible des clients", "Nouvelles missions 10 min avant les autres"] },
    { id: "elite", nom: "Élite", icone: icone("avis"), missions: 60, note: 4.9, avance: 15, avantages: ["Badge « Élite » visible des clients", "Nouvelles missions 15 min avant les autres", "Assistance prioritaire"] },
  ],
  ANNULATION_MAX_NIVEAU_PCT: 5,
  // Versements des Cleaneurs (repris de l'appli iPhone) : chaque vendredi, pour les missions validées jusqu'au mercredi minuit.
  VERSEMENT_JOUR_ISO: 5,          // vendredi (lundi = 1)
  VERSEMENT_LIMITE_JOUR_ISO: 3,   // mercredi
  GARANTIE_REMPLACEMENT_OFFERT_C: 0,   // 20/11/2026 : plus d'avoir offert (rien à la charge de Cleaneroo)
  GARANTIE_DECLARATION_H: 48,
  AVIS_DELAI_JOURS: 14,
  TOLERANCE_RETARD_MIN: 30,
  RAYON_ARRIVEE_KM: 1.0,
  // Société éditrice (mentions légales, documents) : à compléter dès l'immatriculation ; vide = « publiées avant l'ouverture ».
  SOCIETE: { nom: "", forme: "", capital: "", adresse: "", rcs: "", siret: "", tva: "", telephone: "", directeur: "" },   // mentions légales complètes (23/12/2026)
  // Médiateur de la consommation choisi (12 novembre 2026) : CM2C, 48 € pour 3 ans puis 36 € par médiation à distance (gratuit pour le
  // client). Passer actif à true une fois l'adhésion faite (après la création de la SAS, avant l'ouverture).
  MEDIATEUR: { actif: false, nom: "CM2C (Centre de la Médiation de la Consommation de Conciliateurs de Justice)", adresse: "49 rue de Ponthieu, 75008 Paris", site: "www.cm2c.net" },
  CONNEXION_GOOGLE: true,    // fournisseur Google activé dans Supabase le 12 novembre 2026 (comme Regles.CONNEXION_GOOGLE)
  CONNEXION_APPLE: false,    // « Continuer avec Apple » : passer à true une fois le fournisseur Apple activé dans Supabase
  // 10/12/2026 (Michael) : le Cleaneur ne touche plus au prix (accepter ou laisser) ; remise et hausse ne servent plus (base-accepter-mission.sql).
  // Restent : 5 acceptations avec frais de trajet en attente au plus par demande.
  PROPOSITION_REMISE_MAX_PCT: 10,
  PROPOSITION_HAUSSE_MAX_PCT: 50,
  PROPOSITION_NOTE_MIN: 20,
  PROPOSITIONS_MAX: 5,
  // Frais de trajet demandés par le Cleaneur (repère indicatif ; toujours soumis à l'accord du client, sinon la mission reste ouverte) : inclus jusqu'à 15 km,
  // 8 € jusqu'à 30 km, 15 € jusqu'à 50 km, au-delà 0,30 €/km aller-retour, 60 € au plus.
  FRAIS_DEPLACEMENT: { inclusKm: 15, palier1Km: 30, palier1C: 800, palier2Km: 50, palier2C: 1500, parKmC: 30, maxC: 6000 },
  // Lancement des missions (page « Devenir Cleaneur ») : à remplir par Vincent, ex. LANCEMENT_ZONE: "Fréjus et Saint-Raphaël",
  // LANCEMENT_DATE: "5 janvier 2027". Vides : la page invite seulement à s'inscrire pour être prévenu.
  LANCEMENT_ZONE: "",
  LANCEMENT_DATE: "",
  // Supplément pour imprévu (après un signalement à l'arrivée) : curseur de 15 à 60 min, au tarif de la prestation, au plus 25 % du prix,
  // réponse du client sous 15 min (sinon refus). Copie de Regles.kt ; la base fait foi (proposer_supplement).
  SUPPLEMENT_PAS_MIN: 15, SUPPLEMENT_MAX_MIN: 60, SUPPLEMENT_MAX_PCT: 25, SUPPLEMENT_REPONSE_MIN: 15,
  // Créneaux disponibles du Cleaneur (grille) et score de recommandation des missions (repris de Vincent).
  CRENEAUX_DEBUT_H: 6, CRENEAUX_FIN_H: 22,
  // Créneaux proposés au client (26/11/2026, Michael et Vincent) : toutes les 30 minutes, selon la prestation.
  // plages : heures de début possibles [de, à[ ; finMax : le travail doit être fini avant cette heure (sinon le créneau n'est pas proposé).
  // Location saisonnière : entre le départ des voyageurs et l'arrivée suivante (voir heuresProposees, estimation.js).
  CRENEAU_PAS_MIN: 30,
  FENETRE_ARRIVEE_MIN: 60, FENETRE_ARRIVEE_LOCATION_MIN: 30,   // marge d'arrivée du Cleaneur ; location : même une arrivée en fin de fenêtre finit avant les voyageurs
  CRENEAUX_PRESTA: {
    defaut: { plages: [[7, 12], [13, 19]], finMax: 20 },
    office: { plages: [[6, 21]], finMax: 22 }, commerce: { plages: [[6, 21]], finMax: 22 }, communal: { plages: [[6, 21]], finMax: 22 },
    outdoor: { plages: [[8, 18]], finMax: 19 }, pool: { plages: [[8, 18]], finMax: 19 },
  },
  RETARD_TOLERE_MIN: 30,   // retard annoncé toléré ; au-delà, le client peut annuler sans frais (base-retards.sql)
  VITESSE_MOYENNE_KMH: 35,
  MARGE_TRAJET_MIN: 10,
  SUIVI_INTERVALLE_S: 10,        // suivi en direct : position envoyée et relue toutes les 10 s
  SELFIE_MAX_PX: 600,            // photo de vérification du jour : plus grand côté de la photo envoyée
  // « Comment avez-vous connu Cleaneroo ? » (inscription Cleaner, 22/12/2026, Vincent). Même liste en base : outils/base-connu-par.sql.
  // « autre » demande une précision (CONNU_PAR_PRECISION_MAX caractères).
  CONNU_PAR: [["chatgpt", "ChatGPT ou une autre IA"], ["reseaux", "Réseaux sociaux (Facebook, Instagram, TikTok…)"], ["google", "Recherche Google"],
    ["proche", "Un proche ou un autre Cleaner"], ["annonce", "Une annonce (Leboncoin, Indeed…)"], ["sms", "Un SMS ou un appel de Cleaneroo"], ["autre", "Autre"]],
  CONNU_PAR_PRECISION_MAX: 80,
  // Libellés propres aux clients (24/12/2026) ; mêmes valeurs en base.
  CONNU_PAR_CLIENT: { proche: "Un proche ou un Cleaner", annonce: "Une annonce ou une affiche" },
  AVERTISSEMENTS_MAX: 3,         // avertissements autorisés sur 12 mois (décision du 21/12/2026) ; au suivant, le compte est désactivé
                                 // (procédure de l'article « Suspension et fin du contrat »). Même valeur en base : outils/base-conditions-21-decembre.sql
  // Plan d'urgence (copie des valeurs de la base : remettre_en_urgence, verifier_missions_urgence)
  URGENCE_CONTROLE_AVANT_MIN: 120,   // confirmation demandée 2 h avant le début
  URGENCE_APPEL_APRES_MIN: 15,       // appel automatique 15 min après le rappel sans réponse
  URGENCE_ABSENCE_APRES_MIN: 15,     // absence constatée 15 min après l'appel
  PENALITE_24H_C: 1500,              // annulation à moins de 24 h
  PENALITE_2H_C: 3000,               // annulation à moins de 2 h ou absence (minimum)
  PENALITE_2H_PCT: 25,               // … ou 25 % du prix si c'est plus
  // Mission de renfort (26/11/2026) : plus de prime d'urgence ; 0 % de commission sur une mission remise en urgence, et 10 min
  // d'avance pendant 24 h après un renfort (emettre_factures, avance_niveau : base-mission-renfort.sql).
  RENFORT_COMMISSION_PCT: 0, RENFORT_AVANCE_MIN: 10,
  URGENCE_FRAIS_C: 200,              // frais d'appels et de SMS gardés par Cleaneroo
  URGENCE_DISPO_H: 3,                // « Disponible pour une urgence » : prioritaire pendant 3 h
  // Niveaux des Cleaneurs (missions terminées) : copie de NiveauCleaneur (ReglesMetier.kt)
  NIVEAUX_CLEANEUR: [["Cleaneur", 0], ["Confirmé", 10], ["Expert", 30], ["Élite", 60]],
  SURVEILLANCE_S: 30,            // nouvelles missions (Cleaneur) et prises en charge (client) : vérifiées toutes les 30 s, avec un son
  // Choix du Cleaneur et secteur (16 novembre 2026) : copie de Regles.kt
  FAVORI_EXCLUSIVITE_H: 12,      // « Mon Cleaneur favori » : exclusivité maximale (prestation dans plus de 7 jours)
  // Exclusivité du Cleaneur demandé (25/11/2026, validé par Michael) : 2 h si la prestation a lieu dans moins de 48 h, 6 h dans
  // moins de 7 jours, 12 h au-delà ; libérée aussitôt s'il n'est pas disponible. Même règle que delai_favori (base-cleaneur-choisi.sql).
  FAVORI_PALIERS_H: [[48, 2], [168, 6]],
  // Prochain passage proposé par le Cleaneur (25/11/2026, validé par Michael) : seulement les prestations qui reviennent au rythme
  // choisi par le client. Pas la location saisonnière ni l'hôtellerie (calendrier des réservations). Même liste que proposer_prochain_passage.
  RUBRIQUES_PASSAGE: ["home", "windows", "office", "commerce", "communal", "car", "outdoor", "pool", "textiles"],
  MISSIONS_SECTEUR_MIN: 3,       // moins de 3 missions disponibles dans le périmètre : conseil d'agrandir le secteur
  // Emploi CESU (1er décembre 2026, prompt-site-espace-cesu.md) : valeurs par défaut ; le serveur fait foi (table cesu_reglages,
  // mêmes valeurs, outils/base-cesu.sql). Interrupteur cesu_etat (off / apercu / public) côté serveur, départ « apercu ».
  CESU_TIERCE_DECLARATION: false,        // déclaration par Cleaneroo (API Urssaf) : plus tard
  CESU_PONCTUEL: false,                  // ménage ponctuel : fermé au lancement
  CESU_VITRES: false,                    // vitres du logement : fermé au lancement
  CESU_CUMUL_MEME_CLIENT: false,
  CESU_FERIE_CHOME_PAYE: true,           // jour férié chômé compté comme dû : À VALIDER par l'avocate
  CESU_DATE_MAJ: "2026-12-01",
  // Salaire minimum : centimes BRUTS par heure, hors congés payés. Convention collective des particuliers employeurs (IDCC 3239),
  // avenant n° 11, en vigueur le 1er novembre 2026.
  CESU_MINIMA_BRUT_C: { 1: 1268, 2: 1282, 3: 1297, 4: 1316 },
  CESU_SMIC_BRUT_C: 1251,                // 1er décembre 2026, décret n° 2026-1082
  CESU_NIVEAU_DEFAUT: 1,                 // employé(e) familial(e), ménage courant
  CESU_CP_PCT: 10,                       // congés payés compris dans le salaire horaire
  CESU_CP_INCLUS_MAX_H_MOIS: 32,         // art. D. 1271-5-1 du Code du travail
  // Cotisations : ESTIMATIONS, pour mille du brut (cas général). À vérifier sur le site officiel.
  CESU_TAUX_SALARIAL_PM: 219,
  CESU_TAUX_PATRONAL_PM: 474,
  CESU_DEDUCTION_PATRONALE_C: 200,       // par heure
  CESU_DEDUCTION_PATRONALE_DROM_C: 370,  // par heure en Guadeloupe, Martinique, Guyane, La Réunion (17/12/2026, à confirmer par l'expert-comptable)
  CESU_SEMAINE_MIN_MINUTES: 120,         // 2 h
  CESU_SEMAINE_MAX_MINUTES: 420,         // 7 h : 7 × 52 / 12 = 30 h 20, sous les 32 h par mois
  CESU_SEMAINE_PAS_MINUTES: 30,
  CESU_NET_PAS_C: 10,
  CESU_DECLARATION_JOUR_LIMITE: 5,       // déclaration au plus tard le 5 du mois suivant
  CESU_CESUPLUS_DEBIT_JO: 2,
  CESU_CESUPLUS_VERSEMENT_JO: 4,
  CESU_ESSAI_MAX_MOIS: 1,                // CDI
  CESU_TITRE_SEJOUR_JO: 2,               // vérification du titre de séjour en préfecture
  CESU_CONFIRMATION_H: 72,               // délai de l'employeur pour corriger un pointage
  CESU_SAISIE_TARDIVE_J: 7,
  CESU_SEMAINES_PLANIFIEES: 8,
  // Frais Cleaneroo, payés par le particulier, TTC. HYPOTHÈSES à confirmer par Vincent.
  CESU_FRAIS_MER_C: 4900,                // mise en relation, une fois par offre
  CESU_FRAIS_MER_MOMENT: "contrat",      // payés à la signature du contrat (décision de Michael, 17/12/2026)
  CESU_FRAIS_SERVICE_HEURE_C: 200,       // par heure confirmée
  CESU_FRAIS_ELIGIBLES_CREDIT: false,
  // TESE (Titre emploi service entreprise, Urssaf) : un professionnel (hôtel, camping, conciergerie) emploie le Cleaner
  // sans SIRET. Frais payés par l'entreprise, hors taxes (décision de Michael, 11/12/2026). Le Cleaner ne paie jamais.
  TESE_OUVERT: false,                    // 22/12/2026 : embauche par les pros fermée jusqu'à l'ouverture de Cleaneroo (Michael) ; côté salarié, le choix TESE reste ouvert
  TESE_FRAIS_MER_HT_C: 7900,             // mise en relation, une fois par Cleaner recruté
  TESE_FRAIS_SERVICE_HEURE_HT_C: 300,    // par heure confirmée
  TESE_URL: "https://www.letese.urssaf.fr",
  // Outre-mer (12/12/2026, décision de Michael) : les 7 territoires où le droit français s'applique. Par territoire :
  // fuseau horaire (les heures de mission sont celles du lieu), Smic horaire brut (décret n° 2026-1082 : 12,51 € partout,
  // 9,71 € à Mayotte), TVA sur les frais Cleaneroo en ‰ (8,5 % Guadeloupe, Martinique, Réunion ; non applicable en Guyane
  // et à Mayotte ; pas de TVA à Saint-Barthélemy ni à Saint-Martin, taxes locales à confirmer par l'expert-comptable),
  // ccn : convention collective des particuliers employeurs étendue au territoire (minima CESU de niveau).
  // x, y : position sur la carte de la page #/outre-mer.
  // Fiche du territoire (26/12/2026, Vincent) : caisse qui recouvre les cotisations sociales, parcours sans SIRET (CESU) proposé
  // ou non, crédit d'impôt mentionné ou non. Tous les écrans lisent ficheTerritoire() (territoires.js) : aucun texte propre
  // à un territoire n'est écrit ailleurs. Une information non confirmée n'est pas affichée.
  SMIC_BRUT_METROPOLE_C: 1251,
  // Signature îles (17/12/2026) : réglages modifiables. Villa « fermée » depuis N jours + humidité moyenne prévue ≥ X % → aération conseillée.
  // Ce sont des conseils, jamais une garantie : la décision reste au propriétaire.
  SIGNATURE: { VILLA_FERMEE_JOURS: 7, HUMIDITE_ALERTE_PCT: 80, HORIZON_JOURS: 14, SEMAINES_SAISON: 10 },
  OUTRE_MER: [
    { id: "guadeloupe", nom: "Guadeloupe", cp: "971", fuseau: "America/Guadeloupe", smic_brut_c: 1251, tva_pm: 85, ccn: true, x: 24, y: 50, caisse: "CGSS de Guadeloupe", sans_siret: true, credit_impot: true },
    { id: "saint-martin", nom: "Saint-Martin", cp: "97150", fuseau: "America/Marigot", smic_brut_c: 1251, tva_pm: 0, ccn: true, taxe_locale: true, premium: true, x: 21, y: 40, caisse: "CGSS de Guadeloupe et de Saint-Martin", sans_siret: false, credit_impot: false },
    { id: "saint-barthelemy", nom: "Saint-Barthélemy", cp: "97133", fuseau: "America/St_Barthelemy", smic_brut_c: 1251, tva_pm: 0, ccn: true, taxe_locale: true, premium: true, x: 29, y: 44, caisse: "Caisse de prévoyance sociale de Saint-Barthélemy (CPS)", sans_siret: false, credit_impot: false },
    { id: "martinique", nom: "Martinique", cp: "972", fuseau: "America/Martinique", smic_brut_c: 1251, tva_pm: 85, ccn: true, x: 27, y: 57, caisse: "CGSS de Martinique", sans_siret: true, credit_impot: true },
    { id: "guyane", nom: "Guyane", cp: "973", fuseau: "America/Cayenne", smic_brut_c: 1251, tva_pm: 0, ccn: true, x: 33, y: 67, caisse: "CGSS de Guyane", sans_siret: true, credit_impot: true },
    { id: "reunion", nom: "La Réunion", cp: "974", fuseau: "Indian/Reunion", smic_brut_c: 1251, tva_pm: 85, ccn: true, x: 76, y: 66, caisse: "CGSS de La Réunion", sans_siret: true, credit_impot: true },
    { id: "mayotte", nom: "Mayotte", cp: "976", fuseau: "Indian/Mayotte", smic_brut_c: 971, tva_pm: 0, ccn: false, x: 68, y: 56, caisse: "Caisse de sécurité sociale de Mayotte (CSSM)", sans_siret: false, credit_impot: true },
  ],
  TVA_METROPOLE_PM: 200,
    // vrai seulement si la société est déclarée « services à la personne »
  CESU_VERSION_CONDITIONS: "cesu-employeur-2026-12-a",
  CESU_VERSION_CHARTE: "cesu-salarie-2026-12-a",
  CESU_VERSION_CONTRAT: "cesu-cdi-2026-12-a",
  // Liens officiels (adresses à vérifier avant l'ouverture au public)
  CESU_URL: {
    cesu: "https://www.cesu.urssaf.fr",
    contrat: "https://www.service-public.gouv.fr/particuliers/vosdroits/F12202",
    creditImpot: "https://www.service-public.gouv.fr/particuliers/vosdroits/F12",
    salarieEtranger: "https://www.justice.fr/fiche/particulier-employeur-embaucher-salarie-etranger",
    essai: "https://www.justice.fr/fiche/particulier-employeurperiode-essai-salarie-employe-domicile",
    tempsTravail: "https://www.justice.fr/fiche/particulier-employeur-temps-travail-salarie-employe-domicile",
    absenceEmployeur: "https://www.justice.fr/fiche/absence-particulier-employeur-met-fin-contrat-salarie",
    droitTravail: "https://code.travail.gouv.fr/themes/particulier-employeur",
  },
};

/** Durée d'exclusivité du Cleaneur demandé (heures) pour une prestation à cette date (null : date flexible → 12 h). */
export function delaiFavoriH(creneau, depuis = new Date()) {
  if (!creneau) return REGLES.FAVORI_EXCLUSIVITE_H;
  const h = (new Date(creneau) - depuis) / 3600e3;
  const p = REGLES.FAVORI_PALIERS_H.find(([max]) => h < max);
  return p ? p[1] : REGLES.FAVORI_EXCLUSIVITE_H;
}

/**
 * Conseil de secteur (16 novembre 2026, copie de ReglesMetier.conseilSecteur) : distances (km) des missions disponibles et périmètre actuel.
 * null si le périmètre suffit (au moins MISSIONS_SECTEUR_MIN missions) ou s'il est déjà au plus grand ; sinon le plus petit périmètre proposé
 * qui en donne assez (à défaut, le palier suivant) et le nombre de missions en plus.
 */
/** Cleaneurs nécessaires pour finir une rotation dans la fenêtre (16 novembre 2026, copie de ReglesMetier.cleaneursRotation). */
export const cleaneursRotation = minutes => Math.max(1, Math.ceil(minutes / REGLES.FENETRE_ROTATION_MIN));

export function conseilSecteur(distancesKm, zoneKm) {
  const dans = km => distancesKm.filter(d => d <= km).length;
  const n = dans(zoneKm);
  if (n >= REGLES.MISSIONS_SECTEUR_MIN) return null;
  const plus = REGLES.ZONES_KM.filter(z => z > zoneKm);
  if (!plus.length) return null;
  const conseil = plus.find(z => dans(z) >= REGLES.MISSIONS_SECTEUR_MIN) ?? plus[0];
  return { dansZone: n, zoneKm, conseilKm: conseil, enPlus: dans(conseil) - n };
}

// ---- Ouverture des réservations (24/11/2026, décision de Michael) : plus de date de lancement fixe. Un interrupteur en base
// (infos_cleaneroo « reservations_ouvertes », outils/base-ouverture-reservations.sql), ouvert depuis l'espace de gestion une fois
// la SAS renseignée et Stripe en mode réel. Fermé : comptes, espaces, logements et dossiers fonctionnent ; réservation, paiement,
// prise de mission et propositions sont bloqués. Lu au démarrage (chargerOuverture dans donnees.js) ; fermé par défaut.
export const MESSAGE_LANCEMENT = "Soyez prêts pour une nouvelle dimension du nettoyage, 100 % digitalisé.";
let ouvertes = false;
export const reservationsOuvertes = () => ouvertes;
export const reservationsFermees = () => !ouvertes;
export const fixerOuverture = v => { ouvertes = v === true; };

// ---- Formats français (copie de Formats.kt)
export function euros(c) {
  const neg = c < 0, a = Math.abs(Math.round(c));
  const entier = Math.floor(a / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return (neg ? "−" : "") + entier + "," + String(a % 100).padStart(2, "0") + " €";
}
export function duree(min) {
  const h = Math.floor(min / 60), m = min % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${String(m).padStart(2, "0")}`;
}
export function heure(h, m = 0) {
  if (langue !== "fr") return `${h}:${String(m).padStart(2, "0")}`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export function dateLongue(d) {
  if (langue !== "fr") return d.toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" });
  return `${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[d.getMonth()]}`;
}
// Mois abrégés comme l'appli (format Java « MMM » en français)
const MOIS_COURTS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
export function dateCourte(d) {
  if (langue !== "fr") return d.toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short" });
  return `${JOURS[d.getDay()].slice(0, 3)}. ${d.getDate()} ${MOIS_COURTS[d.getMonth()]}`;
}
/** « mardi 10 novembre à 14 h » dans la langue choisie. */
export function dateHeure(d) {
  const a = { fr: "à", en: "at", it: "alle", es: "a las" }[langue];
  return `${dateLongue(d)} ${a} ${heure(d.getHours(), d.getMinutes())}`;
}

/** Zone de prix d'une adresse d'après son code postal : "SAINT_BARTH", "PRESTIGE", "ECONOMIQUE" ou "STANDARD" (zonePrix de Regles.kt). */
export function zonePrix(codePostal) {
  const cp = String(codePostal || "").trim();
  if ((REGLES.ZONE_SAINT_BARTH_CP || []).includes(cp)) return "SAINT_BARTH";
  const terr = territoirePrix(cp);
  if (terr) return `TERR:${terr.id}`;
  const libre = (REGLES.ZONES_LIBRES || []).find(z => (z.cps || []).includes(cp));
  if (libre) return `LIBRE:${libre.id}`;
  if (REGLES.ZONE_PRESTIGE_CP.includes(cp)) return "PRESTIGE";
  if (REGLES.ZONE_ECONOMIQUE_CP.includes(cp)) return "ECONOMIQUE";
  return "STANDARD";
}
/** Territoire d'outre-mer et son ajustement de prix (préfixe le plus long d'abord : Saint-Martin avant la Guadeloupe), ou null. */
export function territoirePrix(codePostal) {
  const cp = String(codePostal || "").trim();
  return [...(REGLES.ZONES_TERRITOIRES || [])].sort((a, b) => b.prefixe.length - a.prefixe.length).find(t => cp.startsWith(t.prefixe)) || null;
}
/** Crédit d'impôt « services à la personne » affiché : métropole et les 5 départements d'outre-mer, toujours « selon éligibilité ».
 *  Pas à Saint-Barthélemy ni à Saint-Martin (fiscalité propre), en attendant l'avis de l'expert-comptable (26/12/2026). */
export const creditImpotPossible = codePostal => !["97133", "97150"].includes(String(codePostal || "").trim()) && !cpNonCouvert(codePostal);
/** Code postal d'un territoire où Cleaneroo n'est pas prévu (975, 986, 987, 988). */
export const cpNonCouvert = codePostal => (REGLES.CP_NON_COUVERTS || []).some(p => String(codePostal || "").trim().startsWith(p));
/** Ajustement de prix de la zone, en % (+20, 0 ou −10 ; outre-mer : selon le territoire). */
export const pctZone = codePostal => { const z = zonePrix(codePostal);
  if (z.startsWith("TERR:")) return Number((REGLES.ZONES_TERRITOIRES || []).find(x => `TERR:${x.id}` === z)?.pct) || 0;
  if (z.startsWith("LIBRE:")) return Number((REGLES.ZONES_LIBRES || []).find(x => `LIBRE:${x.id}` === z)?.pct) || 0;
  return ({ SAINT_BARTH: REGLES.ZONE_SAINT_BARTH_PCT ?? 0, PRESTIGE: REGLES.ZONE_PRESTIGE_PCT, ECONOMIQUE: REGLES.ZONE_ECONOMIQUE_PCT })[z] ?? 0; };
/** Zone libre d'un code postal ({ id, nom, pct, couleur, cps }) ou null. */
export const zoneLibre = codePostal => { const z = zonePrix(codePostal); return z.startsWith("LIBRE:") ? (REGLES.ZONES_LIBRES || []).find(x => `LIBRE:${x.id}` === z) || null : null; };
const mmjj = d => `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** La date (« MM-JJ ») est-elle dans la période ? Une période peut passer le Nouvel An (12-01 → 04-30). */
export const dansPeriode = (j, debut, fin) => !!debut && !!fin && (debut <= fin ? j >= debut && j <= fin : j >= debut || j <= fin);
/** Saison qui s'applique à ce lieu et à cette date (la plus forte), ou null. */
export function saisonDe(codePostal, date) {
  const d = date ? new Date(date) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  const z = zonePrix(codePostal), j = mmjj(d);
  const ok = (REGLES.SAISONS || []).filter(s => Number(s.pct) && (s.zones || ["*"]).some(x => x === "*" || x === z) && dansPeriode(j, s.debut, s.fin));
  return ok.sort((a, b) => Number(b.pct) - Number(a.pct))[0] || null;
}
/** Ajustement total du lieu et de la date (zone + saison), borné : c'est lui qu'applique l'estimation. */
export function pctLieu(codePostal, date = null) {
  const s = saisonDe(codePostal, date), base = pctZone(codePostal);
  if (!s && !zoneLibre(codePostal)) return base;
  return Math.max(REGLES.MAJORATION_LIEU_MIN_PCT ?? -100, Math.min(REGLES.MAJORATION_LIEU_MAX_PCT ?? 1000, base + (Number(s?.pct) || 0)));
}
/** Libellé de la ligne d'estimation pour une zone libre ou une saison (vide sinon : libelleZone s'applique). */
export function libelleLieu(codePostal, date = null) {
  const z = zoneLibre(codePostal), s = saisonDe(codePostal, date), pct = pctLieu(codePostal, date), t = territoirePrix(codePostal);
  if (!z && !s && !t) return "";
  if (!pct) return "";
  const nom = [z ? `zone ${z.nom}` : t ? t.nom : "", s ? s.nom : ""].filter(Boolean).join(", ");
  return `Tarif ${nom} (${pct > 0 ? "+" : pct < 0 ? "−" : ""}${Math.abs(pct)} %)`;
}
/** Libellé de la ligne d'estimation (« Tarif zone Prestige (+20 %) »), vide en zone Standard. */
export const libelleZone = pct => (pct > 0 && pct === REGLES.ZONE_SAINT_BARTH_PCT && pct !== REGLES.ZONE_PRESTIGE_PCT ? `Tarif zone Saint-Barthélemy (+${pct} %)` : pct > 0 ? `Tarif zone Prestige (+${pct} %)` : pct < 0 ? `Tarif zone Économique (−${-pct} %)` : "");

/** SIREN (9 chiffres) ou SIRET (14 chiffres) avec clé de contrôle valable (algorithme de Luhn), comme la base. */
export function sirenSiretValide(n) {
  const c = String(n || "").replace(/\D/g, "");
  if (c.length !== 9 && c.length !== 14) return false;
  let somme = 0;
  for (let i = 0; i < c.length; i++) {
    let d = Number(c[c.length - 1 - i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    somme += d;
  }
  return somme % 10 === 0;
}

/** Ce que le Cleaneur touche (centimes) pour un chiffre d'affaires mensuel donné, abonnement Pro déduit (offert : pas d'abonnement). */
export function revenuCleaneurC(caC, formule, offert = false, codePostal = "") {
  const R = reglesDuLieu(codePostal);
  if (formule === "pro") return Math.round(caC * (10000 - R.COMMISSION_PRO_PB) / 10000) - (offert ? 0 : R.ABONNEMENT_CLEANEUR_C);
  return Math.round(caC * (10000 - R.COMMISSION_GRATUIT_PB) / 10000);
}
/** Saint-Barthélemy (niche premium) : les règles commerciales du lieu (frais, commissions, abonnements), REGLES ailleurs. */
export const estSaintBarth = codePostal => zonePrix(codePostal) === "SAINT_BARTH";
export function reglesDuLieu(codePostal = "") {
  if (!estSaintBarth(codePostal) || !REGLES.SAINT_BARTH) return REGLES;
  const SB = REGLES.SAINT_BARTH, P = SB.ABONNEMENTS_PRO_PRIX || {};
  return { ...REGLES, ...SB, ABONNEMENTS_PRO: REGLES.ABONNEMENTS_PRO.map(t => P[t.id] ? { ...t, prixC: P[t.id][0], parLogementC: P[t.id][1] || t.parLogementC } : t) };
}
/** Chiffre d'affaires mensuel à partir duquel Pro rapporte plus que Gratuit (centimes, arrondi à l'euro supérieur) : 250 €. */
export const seuilRentabiliteProC = (codePostal = "") => { const R = reglesDuLieu(codePostal); return Math.ceil(R.ABONNEMENT_CLEANEUR_C * 10000 / (R.COMMISSION_GRATUIT_PB - R.COMMISSION_PRO_PB) / 100) * 100; };

/** Frais de service (%) : particulier 5 % ; conciergerie ou entreprise : 8 % sans abonnement, 0 % abonnée ou en période offerte. */
export const fraisServicePct = (particulier, abonne = false, codePostal = "") => { const R = reglesDuLieu(codePostal); return particulier ? R.FRAIS_SERVICE_PARTICULIER_PCT : abonne ? 0 : R.FRAIS_SERVICE_PRO_PCT; };

/* ---- Offre « Conciergerie fondatrice » (24/11/2026) */
/** Date limite d'inscription (31 janvier 2027 23 h 59, heure de Paris). */
export const finInscriptionOffreConciergerie = () => new Date(REGLES.OFFRE_CONCIERGERIE_FIN_INSCRIPTION);
/** L'offre est-elle encore proposée aux nouvelles inscriptions ? */
export const offreConciergerieOuverte = (maintenant = new Date()) => maintenant <= finInscriptionOffreConciergerie();
const ajouterMois = (d, n) => { const x = new Date(d); const j = x.getDate(); x.setMonth(x.getMonth() + n); if (x.getDate() < j) x.setDate(0); return x; };
/**
 * État de l'offre d'une conciergerie. inscritLe : création du compte ; debut : première intervention terminée et validée (null avant) ;
 * cleaneursBonus : Cleaneurs invités, dossier validé et au moins une intervention ; choix : "continuer", "arreter" ou "" (pas de réponse).
 * statut : "non_eligible" | "avant" (inscrite, pas encore d'intervention) | "en_cours" | "terminee".
 */
export function etatOffreConciergerie({ inscritLe, debut = null, cleaneursBonus = 0, choix = "", maintenant = new Date() } = {}) {
  const eligible = !!inscritLe && new Date(inscritLe) <= finInscriptionOffreConciergerie();
  const base = { eligible, bonusCompte: Math.min(cleaneursBonus, REGLES.OFFRE_CONCIERGERIE_BONUS_CLEANEURS), bonusObjectif: REGLES.OFFRE_CONCIERGERIE_BONUS_CLEANEURS };
  if (!eligible) return { ...base, statut: "non_eligible", gratuit: false };
  if (!debut) return { ...base, statut: "avant", gratuit: false };
  const bonus = cleaneursBonus >= REGLES.OFFRE_CONCIERGERIE_BONUS_CLEANEURS;
  const fin = ajouterMois(debut, REGLES.OFFRE_CONCIERGERIE_MOIS + (bonus ? REGLES.OFFRE_CONCIERGERIE_BONUS_MOIS : 0));
  const joursRestants = Math.max(0, Math.ceil((fin - maintenant) / 864e5));
  const enCours = maintenant < fin;
  return { ...base, statut: enCours ? "en_cours" : "terminee", gratuit: enCours, debut: new Date(debut), fin, bonus, joursRestants,
    prixGarantiJusqu: ajouterMois(fin, REGLES.OFFRE_CONCIERGERIE_PRIX_GARANTI_MOIS),
    rappel: enCours && REGLES.OFFRE_CONCIERGERIE_RAPPELS_JOURS.some(j => joursRestants <= j),
    // Fin de période sans réponse : sans abonnement (8 %), jamais de prélèvement sans accord explicite.
    apres: enCours ? null : choix === "continuer" ? "abonnement" : "sans_abonnement" };
}
/** Tranche d'abonnement conseillée pour un nombre de logements (null au-delà de 100 : sur devis). */
export const tranchePour = (n, codePostal = "") => reglesDuLieu(codePostal).ABONNEMENTS_PRO.find(t => Math.max(1, n) <= t.max) || null;
/** Prix mensuel HT d'une tranche pour n logements (centimes) : forfait de la tranche + prix par logement au-delà de son début. */
export const prixAbonnementProC = (t, n) => t.prixC + (t.parLogementC ? t.parLogementC * Math.max(0, n - (t.debut || 0)) : 0);
/** Option Carnet : prix mensuel HT (centimes) pour n logements. */
export const prixOptionCarnetC = n => { const O = REGLES.OPTION_CARNET; return O.parLogementC * Math.min(n, O.seuil) + O.auDelaC * Math.max(0, n - O.seuil); };
/** Abonnement réellement facturé pour un mois : jamais plus que les frais de service (8 %) qu'aurait coûté ce volume de ménages. */
export const abonnementFactureC = (t, n, volumeMoisC, codePostal = "") => Math.min(prixAbonnementProC(t, n), Math.round((volumeMoisC || 0) * reglesDuLieu(codePostal).FRAIS_SERVICE_PRO_PCT / 100));
/** Volume de ménages mensuel (centimes) à partir duquel l'abonnement coûte moins que les 8 % de frais (arrondi à l'euro supérieur). */
export const seuilAbonnementProC = (t, n, codePostal = "") => Math.ceil(prixAbonnementProC(t, n) * 100 / reglesDuLieu(codePostal).FRAIS_SERVICE_PRO_PCT / 100) * 100;

/** Visibilité d'une mission pour un Cleaner (21/12/2026 : toutes les missions ouvertes à tous). Même règle que la base
 *  (mission_visible et missions_disponibles, outils/base-missions-ouvertes.sql) et que l'appli.
 *  d : { espace, urgence, cree_le, rubrique_id, client_id, favoriExclusif, cleaneur_favori } ;
 *  c : { id, formule, avanceMin, prestations, rcCouvre, missionTestReussie, favoriDe: [client_id], invitePar: [client_id] }. */
export function missionVisible(d, c, maintenant = new Date()) {
  if (!(c.prestations || []).includes(d.rubrique_id) || c.rcCouvre === false) return false;          // compatibilité
  if (!c.missionTestReussie && ((d.espace || "personnel") !== "personnel" || d.urgence)) return false; // première mission accompagnée
  if (d.favoriExclusif) return d.cleaneur_favori === c.id;
  if (c.formule === "pro" || d.urgence) return true;
  if ((c.favoriDe || []).includes(d.client_id) || (c.invitePar || []).includes(d.client_id)) return true;
  return new Date(d.cree_le) <= new Date(maintenant.getTime() - (REGLES.PRIORITE_PRO_MIN - (c.avanceMin || 0)) * 60000);
}

/** Avertissements (21/12/2026) : seuls ceux des 12 derniers mois comptent ; le compte est désactivé au-delà de
 *  REGLES.AVERTISSEMENTS_MAX. Même règle que la base (outils/base-conditions-21-decembre.sql). `dates` : dates des avertissements. */
export const avertissementsComptes = (dates, maintenant = new Date()) => {
  const debut = new Date(maintenant); debut.setFullYear(debut.getFullYear() - 1);
  return (dates || []).filter(d => { const x = new Date(d); return x > debut && x <= maintenant; }).length;
};
export const compteDesactive = (dates, maintenant = new Date()) => avertissementsComptes(dates, maintenant) > REGLES.AVERTISSEMENTS_MAX;

/** Dernier jour d'inscription pour l'offre de lancement (28 février 2027 inclus). */
export const finOffreLancement = () => { const [a, m, j] = REGLES.OFFRE_LANCEMENT_FIN_INSCRIPTION.split("-").map(Number); return new Date(a, m - 1, j, 23, 59, 59); };
/** Jours restants pour s'inscrire et profiter de l'offre (0 = terminée). */
export const joursOffreLancement = (maintenant = new Date()) => Math.max(0, Math.ceil((finOffreLancement() - maintenant) / 86400000));

/** Indemnité due au Cleaneur quand l'accès est impossible (même calcul que ReglesMetier.indemniteC et la base). */
export const indemniteAccesC = prixC => Math.min(REGLES.INDEMNITE_MAX_C, Math.max(REGLES.INDEMNITE_MIN_C, Math.round((prixC || 0) * REGLES.INDEMNITE_PCT / 100)));

/** Jour du versement d'une mission validée à la date d : le vendredi de la même semaine si elle est validée au plus tard
 *  le mercredi (minuit), sinon le vendredi suivant. Même calcul que ReglesMetier.dateVersement. */
/**
 * Formations exigées pour une prestation (12 novembre 2026, reprises de l'appli de Vincent). Copie de qualifs_requises
 * (outils/base-formations.sql) et de Regles.qualificationsRequises (appli). typeLieuId : type de lieu de la demande.
 */
/**
 * Formations exigées par la loi pour exercer (16 novembre 2026) : seules elles bloquent une prestation ou une mission.
 * Les autres formations (Socle Cleaneroo, quiz, techniques) sont conseillées, jamais imposées à un indépendant.
 * Même liste en base (modules_exiges_loi) et dans l'appli (Regles.MODULES_EXIGES_PAR_LA_LOI).
 */
export const MODULES_EXIGES_PAR_LA_LOI = ["nuisibles"];
/** Interventions spécialisées hors nuisibles (désinfection, après décès, sinistre, insalubrité) : produits biocides professionnels,
 *  Certibiocide « désinfectants » obligatoire depuis le 1er janvier 2026 (20/11/2026, audit). Même règle en base (formations_exigees). */
export const SPECIAUX_NUISIBLES = ["cafards", "punaises", "rats", "guepes"];
/** Accès au toit (22/12/2026, règle de Michael) : réservé aux Cleaners dont l'attestation « Travail en hauteur » est vérifiée ET dont
 *  la RC Pro couvre l'activité « toiture ». Même règle en base : outils/base-toitures-2212.sql (acces_toit). */
export const LIEUX_SUR_TOIT = ["toiture", "panneaux_toit"];
export const accesToit = (rubriqueId, typeLieuId = "") => rubriqueId === "outdoor" && LIEUX_SUR_TOIT.includes(typeLieuId || "");
export const formationsExigees = (rubriqueId, typeLieuId = "", taches = []) => [...new Set([...qualificationsRequises(rubriqueId, typeLieuId, taches).filter(m => MODULES_EXIGES_PAR_LA_LOI.includes(m)),
  ...(rubriqueId === "special" && !SPECIAUX_NUISIBLES.includes(typeLieuId || "") ? ["biocides"] : []),
  ...(accesToit(rubriqueId, typeLieuId) ? ["hauteur"] : [])])];
export const formationsConseillees = (rubriqueId, typeLieuId = "", taches = []) => qualificationsRequises(rubriqueId, typeLieuId, taches).filter(m => !formationsExigees(rubriqueId, typeLieuId, taches).includes(m));

export function qualificationsRequises(rubriqueId, typeLieuId = "", taches = []) {
  const t = typeLieuId || "";
  const selon = {
    home: ["domicile"], rental: ["domicile", "location"], moving: ["domicile"], car: ["auto"], textiles: ["textiles"],
    construction: ["remise-etat"], kitchen: !t || t === "particulier" ? ["domicile"] : ["cuisine-pro", "haccp"],
    office: t === "medical" ? ["locaux-pro", "bionettoyage"] : ["locaux-pro"], commerce: ["locaux-pro"], communal: ["locaux-pro"],
    windows: ["vitres"], outdoor: ["exterieurs"], pool: ["exterieurs"], event: ["evenementiel"], hospitality: ["domicile", "location"], leisure: ["auto"], boat: [],
    special: ["cafards", "punaises", "rats", "guepes"].includes(t) ? ["nuisibles"] : ["specialise"],
  }[rubriqueId] || [];
  // Selon les tâches cochées (comme l'appli de Vincent) : hauteur, machines, polissage, désinfection professionnelle.
  const t2 = taches || [], a = l => l.some(x => t2.includes(x));
  const plus = [...(a(["hauteur", "toiture"]) ? ["hauteur"] : []), ...(a(["autolaveuse", "decapage", "balayage"]) ? ["machines"] : []),
    ...(a(["polissage", "optiques"]) ? ["polissage"] : []),
    ...(a(["surfaces", "cabinets"]) || (rubriqueId === "office" && t === "medical") || (rubriqueId === "special" && !["cafards", "punaises", "rats", "guepes"].includes(t)) ? ["biocides"] : [])];
  return [...new Set(["socle", ...selon, ...plus])];
}

/**
 * « Mon activité » (copie de ReglesMetier.calculActivite) : factures du Cleaneur (prestation +, commission −) et pourboires,
 * sur le mois ou l'année en cours. Montants en centimes.
 */
export function calculActivite({ factures = [], pourboires = [], periode = "mois", acre = false, liberatoire = false, maintenant = new Date() }) {
  const an = maintenant.getFullYear(), mois = maintenant.getMonth();
  const date = s => { const [a, m] = String(s).slice(0, 10).split("-").map(Number); return { a, m: m - 1 }; };
  const dans = (s, p) => { const d = date(s); return d.a === an && (p === "annee" || d.m === mois); };
  const somme = (p, type) => factures.filter(f => f.type === type && dans(f.date_emission, p)).reduce((s, f) => s + f.total_ttc_c, 0);
  const ca = p => somme(p, "prestation") + pourboires.filter(x => dans(x.cree_le, p)).reduce((s, x) => s + (x.pourboire_c || 0), 0);
  const caC = ca(periode), commissionC = somme(periode, "commission");
  const tauxPct = tauxCotisationsPct(acre, liberatoire);
  const cotisationsC = Math.round(caC * tauxPct / 100);
  const caAnneeC = ca("annee");
  return { caC, commissionC, tauxPct, cotisationsC, resteC: Math.max(0, caC - commissionC - cotisationsC), caAnneeC,
    plafondPct: Math.min(100, Math.round(100 * caAnneeC / REGLES.PLAFOND_MICRO_SERVICES_C)) };
}

/** Taux de cotisations URSSAF (%) du Cleaneur micro-entrepreneur. acre : "" (sans ACRE), "depuis" (créée depuis le 1er juillet 2026),
 *  "avant" (créée avant ; true, l'ancienne case cochée, vaut "avant" pour ne rien changer aux réglages déjà enregistrés). */
export function tauxCotisationsPct(acre = "", liberatoire = false) {
  const base = acre === "depuis" ? REGLES.URSSAF_ACRE_PCT : acre === "avant" || acre === true ? REGLES.URSSAF_ACRE_AVANT_JUILLET_2026_PCT : REGLES.URSSAF_SERVICES_PCT;
  return Math.round((base + (liberatoire ? REGLES.VERSEMENT_LIBERATOIRE_PCT : 0)) * 10) / 10;
}

/** Frais Stripe d'un paiement (centimes) : pourcentage + part fixe, cartes standard de l'EEE. */
/** Pass Entretien : remise du palier pour un passage précédé de n passages comptés, et ce qu'il reste pour le palier suivant. */
export function palierPass(n = 0) {
  const paliers = REGLES.PASS_ENTRETIEN.PALIERS;
  const atteint = [...paliers].reverse().find(p => n >= p.apres);
  const suivant = paliers.find(p => n < p.apres);
  return { pct: atteint ? atteint.pct : 0, suivant: suivant ? { pct: suivant.pct, reste: suivant.apres - n } : null };
}
export const fraisStripeC = prixC => Math.round(prixC * REGLES.FRAIS_STRIPE_PCT / 100) + REGLES.FRAIS_STRIPE_FIXE_C;

/**
 * Vrai gain du Cleaneur sur une mission (26/11/2026, recrutement) : le Cleaneur déclare à l'URSSAF le prix TOTAL payé par le client,
 * pas le montant après commission. formule : "gratuit" ou "pro". Fonction pure, sans arrondi caché ; toutes les valeurs en centimes.
 */
export function gainCleaneur(prixC, dureeMin, formule = "gratuit") {
  const commissionPb = formule === "pro" ? REGLES.COMMISSION_PRO_PB : REGLES.COMMISSION_GRATUIT_PB;
  const verseC = Math.round(prixC * (10000 - commissionPb) / 10000);
  const stripeC = fraisStripeC(prixC);
  const cotisationsC = Math.round(prixC * REGLES.URSSAF_SERVICES_PCT / 100);
  const resteC = verseC - stripeC - cotisationsC;
  const heures = Math.max(1, dureeMin || 0) / 60;
  return { prixC, verseC, stripeC, cotisationsC, resteC, horaireAvantC: Math.round(verseC / heures), horaireNetC: Math.round(resteC / heures) };
}

/** Niveau du Cleaneur (copie de niveau_de en base) : 0 Cleaneur, 1 Confirmé, 2 Expert, 3 Élite. */
export function niveauCleaneur({ missions = 0, note = 0, annulationPct = 0, avertissements = 0 }) {
  let n = 0;
  REGLES.NIVEAUX.forEach((x, i) => { if (missions >= x.missions && (note || 0) >= x.note) n = i; });
  if (annulationPct > REGLES.ANNULATION_MAX_NIVEAU_PCT) n--;
  if (avertissements > 0) n--;
  return Math.max(0, n);
}

/** Acceptation d'un Cleaneur (10/12/2026, Michael) : le prix est toujours l'estimation, sinon "prix" (comme proposer en base). */
export function verifierProposition(estimationC, prixC) {
  return prixC === estimationC ? "ok" : "prix";
}

/** Portefeuille : net de l'année = prestations − commissions + pourboires + primes − moins-values (centimes). */
export const netPortefeuille = p => (p.prestations_c || 0) - (p.commissions_c || 0) + (p.pourboires_c || 0) + (p.primes_c || 0) - (p.moins_values_c || 0);

/**
 * Score de recommandation d'une mission (copie de MissionsRegles.score dans l'appli, repris de Vincent) :
 * distance (40 − 1,2 × km), enchaînement ≤ 60 min (25) sinon créneau ouvert (12), proximité dans le temps (15 − 2 × jours),
 * gain net par heure (÷ 150, 20 au plus), + 100 si mission d'urgence. Compatibilité affichée sur 100.
 */
export function scoreMission({ km = 15, enchainementMin = null, dansCreneaux = false, jours = 7, netParHeureC = 0, urgence = false }) {
  const distance = Math.max(0, 40 - 1.2 * km);
  const planning = enchainementMin != null && enchainementMin <= 60 ? 25 : dansCreneaux ? 12 : 0;
  const temps = Math.max(0, 15 - 2 * jours);
  const gain = Math.min(20, netParHeureC / 150);
  return Math.round(distance + planning + temps + gain + (urgence ? 100 : 0));
}

/** Frais de déplacement indicatifs pour une distance (km) — copie de MissionsRegles.fraisDeplacement (appli). */
export function fraisDeplacementC(km) {
  const f = REGLES.FRAIS_DEPLACEMENT;
  if (km <= f.inclusKm) return 0;
  if (km <= f.palier1Km) return f.palier1C;
  if (km <= f.palier2Km) return f.palier2C;
  return Math.min(f.maxC, Math.round(km * 2 * f.parKmC));
}

export function dateVersement(d = new Date()) {
  const iso = ((d.getDay() + 6) % 7) + 1;   // lundi = 1 … dimanche = 7
  const jours = iso <= REGLES.VERSEMENT_LIMITE_JOUR_ISO ? REGLES.VERSEMENT_JOUR_ISO - iso : REGLES.VERSEMENT_JOUR_ISO - iso + 7;
  const v = new Date(d.getFullYear(), d.getMonth(), d.getDate() + jours);
  return v;
}

/** Lien WhatsApp vers le support Cleaneroo, avec un message déjà écrit. */
export const lienWhatsAppSupport = (texte = "Bonjour Cleaneroo, ") => `https://wa.me/${REGLES.WHATSAPP_SUPPORT}?text=${encodeURIComponent(texte)}`;

// Moyens de paiement affichés (prompt 2, partie 3). Apple Pay et Google Pay ne s'affichent que lorsqu'ils sont activés
// dans le tableau de bord Stripe (Réglages → Moyens de paiement) : passer alors cette constante à true.
export const PORTEFEUILLES_ACTIFS = false;
// Logos officiels (fichiers fournis par chaque marque, jamais redessinés) : à déposer dans assets/img/paiement/
// (visa.svg, mastercard.svg, cb.svg, stripe.svg, apple-pay.svg, google-pay.svg), puis passer cette constante à true.
// Tant qu'elle vaut false, les noms des moyens de paiement s'affichent en texte.
/** Nouveau design Luxury Tech : allumé pour tous (REGLES.NOUVEAU_DESIGN), ou seulement sur ce navigateur pour l'aperçu de l'administrateur. */
export function designActif() {
  if (REGLES.NOUVEAU_DESIGN === true) return true;
  try { return localStorage.getItem("cleaneroo-apercu-lt") === "1"; } catch { return false; }
}
export const LOGOS_PAIEMENT_OFFICIELS = true;   // 02/12/2026 : logos fournis par Vincent (assets/img/logos)

/** Photos avant obligatoires pour cette rubrique (au moins une photo avant et une photo après par pièce ou par zone contrôlée). */
export const photosAvantObligatoires = rubriqueId => !!rubriqueId && !REGLES.PHOTOS_AVANT_SAUF.includes(rubriqueId);

/** Libellé d'une réponse « Comment avez-vous connu Cleaneroo ? » (back-office). */
export const libelleConnuPar = v => REGLES.CONNU_PAR.find(([k]) => k === v)?.[1] || (v === "sans_reponse" ? "Sans réponse (inscrits avant le 22/12)" : v || "");
