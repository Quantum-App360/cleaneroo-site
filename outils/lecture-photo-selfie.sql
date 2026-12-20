-- LECTURE SEULE (20/12/2026, étape 0 « photo de profil et selfie »). Ne modifie rien.
-- Le selfie du jour a été installé directement sur la base (migrations « selfie_du_jour_et_etapes_mission »), sans fichier
-- complet dans le dépôt : cette requête donne ses définitions exactes, pour que le SQL des étapes 1 à 3 parte du vrai état.

-- 1. Colonnes et contraintes de la table des selfies
select 'colonne' as quoi, column_name as nom, data_type || coalesce(' défaut ' || column_default, '') as detail
from information_schema.columns where table_schema = 'public' and table_name = 'selfies_cleaneur'
union all
select 'contrainte', conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.selfies_cleaneur'::regclass
union all
select 'index', indexname, indexdef from pg_indexes where schemaname = 'public' and tablename = 'selfies_cleaneur'
union all
-- 2. Règles d'accès du stockage des selfies et des documents
select 'règle stockage', policyname, coalesce(qual, '') || ' / ' || coalesce(with_check, '') from pg_policies
 where schemaname = 'storage' and tablename = 'objects' and (qual ilike '%selfies-cleaneurs%' or with_check ilike '%selfies-cleaneurs%' or policyname ilike '%photo%')
union all
-- 3. Définitions des fonctions concernées (acceptation, démarrage, selfie, dossier, bienvenue)
select 'fonction', p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')', pg_get_functiondef(p.oid)
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('selfie_du_jour', 'enregistrer_selfie', 'selfies_a_verifier', 'decider_selfie', 'avancer_mission',
  'prendre_mission', 'confirmer_mission', 'accepter_proposition', 'soumettre_dossier', 'cleaneur_actif', 'photo_cleaneur', 'texte_bienvenue_cleaneur', 'equipe_societe')
union all
-- 4. Chiffres utiles
select 'chiffre', 'photos d''identité déposées (non refusées)', count(*)::text from public.documents_cleaneur where type = 'photo_identite' and statut <> 'REFUSE'
union all
select 'chiffre', 'selfies en attente', count(*)::text from public.selfies_cleaneur where statut = 'A_VERIFIER'
union all
select 'chiffre', 'tâches planifiées (pg_cron)', string_agg(jobname, ', ') from cron.job;
