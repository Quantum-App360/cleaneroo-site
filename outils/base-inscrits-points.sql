-- APPLIQUÉ en production le 14/12/2026 à 23 h 10 (11 Cleaners et 5 CESU au contrôle).
-- Carte publique « En route vers le lancement » : UN POINT PAR PROFIL INSCRIT (14/12/2026, Vincent : « pas de légende, que des
-- points par profil inscrit ; ajoute aussi les CESU »). Remplace l'affichage par secteur (cleaners_inscrits_publics, gardée).
-- Lecture seule. Aucune donnée personnelle : ni identifiant, ni nom ; position arrondie à une grille de 0,05 degré (environ 5 km).
-- Cleaners : profils « cleaneur » avec une zone ; CESU : profils Emploi CESU non retirés, avec une position.
-- Exclus : comptes de test, comptes bannis.
create or replace function public.inscrits_points_publics()
returns table(lat double precision, lon double precision, genre text)
language sql
stable
security definer
set search_path to ''
as $$
  select (round(p.zone_lat::numeric * 20) / 20)::double precision, (round(p.zone_lon::numeric * 20) / 20)::double precision, 'cleaner'
  from public.profils p
  where p.banni_le is null and not coalesce(p.compte_test, false)
    and 'cleaneur' = any (coalesce(p.statuts, '{}'))
    and p.zone_lat is not null and p.zone_lon is not null
  union all
  select (round(c.lat::numeric * 20) / 20)::double precision, (round(c.lon::numeric * 20) / 20)::double precision, 'cesu'
  from public.cesu_profils c join public.profils p on p.id = c.id
  where c.statut <> 'RETIRE' and p.banni_le is null and not coalesce(p.compte_test, false)
    and c.lat is not null and c.lon is not null
  order by 1, 2;
$$;
revoke all on function public.inscrits_points_publics() from public;
grant execute on function public.inscrits_points_publics() to anon, authenticated;

-- Contrôle (lecture seule)
select 'fonction créée' as controle, exists (select 1 from pg_proc where proname = 'inscrits_points_publics') as ok,
       (select count(*) filter (where genre = 'cleaner') from public.inscrits_points_publics()) as cleaners,
       (select count(*) filter (where genre = 'cesu') from public.inscrits_points_publics()) as cesu;
