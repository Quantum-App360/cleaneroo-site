-- APPLIQUÉ le 23/12/2026 par Claude dans Supabase, avec l'accord de Vincent (partie A ; partie B : outils/base-avertissements-3.sql).
-- Mise en cohérence des conditions générales et du contrat de prestataire (prompt du 21/12/2026, lot 1).
-- Partie A : prête, tout ou rien, rejouable.
-- Partie B (avertissements) : à écrire après lecture des fonctions en production (requête de lecture plus bas) : le seuil
--   « 2 avertissements » est inscrit dans des fonctions installées directement sur la base, dont le texte complet n'est pas dans le dépôt.

-- ------------------------------------------------------------------ Partie A
begin;

-- 1.1 Offre de lancement Cleaner : inscrits jusqu'au 28 février 2027 inclus (REGLES.OFFRE_LANCEMENT_FIN_INSCRIPTION).
--     Même fonction que outils/base-formules-cleaneurs.sql, seule la date change (avant : 1er février 2027 00 h, heure de Paris).
create or replace function public.offre_lancement(p public.profils) returns boolean
language sql stable set search_path = '' as $$
  select p.cree_le < timestamptz '2027-03-01 00:00 Europe/Paris';
$$;

-- 1.7 Contrat de prestataire : version 2026-12-f (CONTRAT_VERSION de dossier.js). signer_contrat() refuse toute autre version :
--     à appliquer AVANT ou EN MÊME TEMPS que la publication du site, sinon une signature serait refusée (« version »).
create or replace function public.contrat_version_actuelle() returns text language sql immutable set search_path = '' as $$
  select '2026-12-f'::text
$$;

commit;

-- Contrôle (lecture seule)
select public.contrat_version_actuelle() = '2026-12-f' as contrat_a_jour,
       position('2027-03-01' in pg_get_functiondef('public.offre_lancement(public.profils)'::regprocedure)) > 0 as offre_au_28_fevrier;

-- ------------------------------------------------------------------ Partie B : lecture (ne modifie rien)
-- Donne le texte des fonctions qui comptent les avertissements et désactivent le compte, pour passer le seuil de 2 à 3
-- et vérifier la fenêtre de 12 mois.
select p.proname as fonction, pg_get_functiondef(p.oid) as definition
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and (p.proname in ('avertir_cleaneur', 'mes_avertissements', 'avertissements_cleaneurs', 'lever_bannissement', 'remettre_en_urgence', 'cleaneur_actif')
   or pg_get_functiondef(p.oid) ilike '%avertissements_cleaneur%');
