-- Hôtels et campings (3 décembre 2026) — appliqué sur la base le 3/12/2026 (migrations hotellerie_unites_etats_equipements,
-- hotellerie_photos_ia, hotellerie_etablissement_de_mission). Testé : un établissement ne voit que ses logements ; un Cleaner sans
-- mission du jour chez l'établissement ne voit et ne change rien ; données de test annulées.
--  • unites : chambres, suites, mobil-homes, chalets… numérotés (code), étage ou allée (niveau), préférences du client.
--  • unites_jour : état du jour (occupé, départ, libéré, recouche, en cours, à contrôler, contrôlé = prêt, ne pas déranger, hors service),
--    arrivée, départ, priorité, recouche écologique, photo et contrôle de l'IA. Temps réel pour l'écran de la réception.
--  • avancer_unite (Cleaner : en cours / à contrôler), controler_unite (réception : prêt / à refaire), cleaneur_de_etablissement,
--    etablissement_de_mission (tournée du Cleaner).
--  • equipements_etablissement, signalements_unite (traduits par la fonction hotellerie-ia), objets_trouves.
--  • Stockage photos-unites : <établissement>/<logement>/<jour>-<heure>.jpg
-- Le texte complet des trois migrations est dans supabase_migrations.schema_migrations (noms ci-dessus).
select 'voir les migrations hotellerie_* dans la base' as info;

-- 03/12/2026 · Hôtel nouvelle génération (migrations « hotellerie_hotel_nouvelle_generation », « hotellerie_rapport_matin_type_info »,
-- « hotellerie_npd_reprise ») : tables reglages_hotel, sejours, releves_minibar, demandes_chambre ; colonnes unites.jeton et
-- dernier_grand_menage, unites_jour.debut_le, fin_le, controle_ok, refait, repasser_a, vip, personnes ; fonctions preparer_jour_hotel,
-- preparer_ma_journee, cleaneurs_du_jour, chambre_publique, demander_chambre (client de l'hôtel, sans compte), tache_hotels_matin
-- (tâche « hotels-matin » à 5 h 30 UTC : préparation du jour et rapport du matin).

-- 03/12/2026 · Camping nouvelle génération (migrations « camping_tables », « camping_fonctions ») : tables etats_des_lieux,
-- passages_commun, meteo_cache ; colonnes unites.saison_ouvert_le et saison_ferme_le ; recouche 0 (jamais) ; préparation du jour
-- et rapport du matin pour les campings ; cartes QR des blocs sanitaires (« à nettoyer », « papier ou savon manquant »).
-- Fonction « meteo » : prévision MET Norway (licence NLOD 2.0 / CC BY 4.0, usage commercial gratuit, source citée), gardée 1 h.
