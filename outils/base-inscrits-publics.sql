-- APPLIQUÉ en production le 14/12/2026 à 23 h 05 (11 Cleaners dans 8 secteurs au contrôle).
-- Carte publique « En route vers le lancement » : Cleaners INSCRITS (dossier validé ou non), regroupés par secteur
-- d'environ 20 km (14/12/2026, Vincent : « publie-les tous, on ne pousse pas les dossiers à jour pour le moment »).
-- Lecture seule. Aucune donnée personnelle : seulement le centre arrondi du secteur (grille de 0,2 degré) et un nombre.
-- Exclus : comptes de test, comptes bannis, salariés d'une société (ils suivent leur employeur), Cleaners sans ville.
create or replace function public.cleaners_inscrits_publics()
returns table(lat double precision, lon double precision, cleaners integer)
language sql
stable
security definer
set search_path to ''
as $$
  select (round(p.zone_lat::numeric * 5) / 5)::double precision,
         (round(p.zone_lon::numeric * 5) / 5)::double precision,
         count(*)::int
  from public.profils p
  where p.banni_le is null
    and not coalesce(p.compte_test, false)
    and p.employeur_id is null
    and 'cleaneur' = any (coalesce(p.statuts, '{}'))
    and p.zone_lat is not null and p.zone_lon is not null
  group by 1, 2
  order by 1, 2;
$$;
revoke all on function public.cleaners_inscrits_publics() from public;
grant execute on function public.cleaners_inscrits_publics() to anon, authenticated;

-- Contrôle (lecture seule)
select 'fonction créée' as controle, exists (select 1 from pg_proc where proname = 'cleaners_inscrits_publics') as ok,
       (select count(*) from public.cleaners_inscrits_publics()) as secteurs,
       (select coalesce(sum(cleaners), 0) from public.cleaners_inscrits_publics()) as cleaners;
