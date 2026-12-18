-- À APPLIQUER avec l'accord de Vincent (préparé le 18/12/2026, PAS encore appliqué).
-- Accueil et page « En route vers le lancement » : compter TOUS les inscrits, comme la carte de l'espace admin.
-- Vincent : « pourquoi 22 ? alors que l'on en a 26 sur l'admin ».
-- Avant : un Cleaner n'apparaissait en public que s'il avait enregistré sa zone d'intervention (zone_lat, zone_lon).
-- La carte admin, elle, place aussi :
--   1. les Cleaners sans zone mais avec l'adresse de leur entreprise (adresse_lat, adresse_lon) ;
--   2. les Cleaners et salariés CESU sans position mais avec un code postal (placés sur la commune dans le navigateur).
-- Désormais la fonction publique fait pareil : position de la zone, sinon de l'adresse (toujours arrondie à environ 5 km),
-- sinon le seul code postal (la page place le point sur la commune, comme l'admin).
-- Toujours exclus, à raison : comptes de test (que l'admin affiche, lui) et comptes bannis.
-- Aucune donnée personnelle : ni identifiant, ni nom, ni adresse ; position arrondie ou commune.
-- Le type de retour change (colonne code_postal en plus) : la fonction est supprimée puis recréée, dans une transaction.
begin;
drop function if exists public.inscrits_points_publics();
create function public.inscrits_points_publics()
returns table(lat double precision, lon double precision, genre text, code_postal text)
language sql
stable
security definer
set search_path to ''
as $$
  select (round(coalesce(p.zone_lat, p.adresse_lat)::numeric * 20) / 20)::double precision,
         (round(coalesce(p.zone_lon, p.adresse_lon)::numeric * 20) / 20)::double precision, 'cleaner',
         case when coalesce(p.zone_lat, p.adresse_lat) is null then btrim(coalesce(p.code_postal, '')) else '' end
  from public.profils p
  where p.banni_le is null and not coalesce(p.compte_test, false)
    and 'cleaneur' = any (coalesce(p.statuts, '{}'))
    and (coalesce(p.zone_lat, p.adresse_lat) is not null and coalesce(p.zone_lon, p.adresse_lon) is not null or btrim(coalesce(p.code_postal, '')) ~ '^[0-9]{5}$')
  union all
  select (round(c.lat::numeric * 20) / 20)::double precision, (round(c.lon::numeric * 20) / 20)::double precision, 'cesu',
         case when c.lat is null then btrim(coalesce(c.code_postal, '')) else '' end
  from public.cesu_profils c join public.profils p on p.id = c.id
  where c.statut <> 'RETIRE' and p.banni_le is null and not coalesce(p.compte_test, false)
    and (c.lat is not null and c.lon is not null or btrim(coalesce(c.code_postal, '')) ~ '^[0-9]{5}$')
  order by 1, 2;
$$;
revoke all on function public.inscrits_points_publics() from public;
grant execute on function public.inscrits_points_publics() to anon, authenticated;
commit;

-- Contrôle (lecture seule) : à comparer avec « N Cleaners · N sur la carte » de l'espace admin (qui compte aussi les comptes de test).
select count(*) filter (where genre = 'cleaner') as cleaners, count(*) filter (where genre = 'cesu') as cesu,
       count(*) filter (where lat is null) as places_par_code_postal,
       (select count(*) from public.profils p where 'cleaneur' = any (coalesce(p.statuts, '{}')) and p.banni_le is null and coalesce(p.compte_test, false)) as comptes_de_test_exclus
from public.inscrits_points_publics();
