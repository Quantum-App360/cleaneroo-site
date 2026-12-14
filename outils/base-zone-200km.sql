-- APPLIQUÉ en production le 14/12/2026 à 19 h 58 (6 fonctions : secteur_couvert, secteurs_publics, cibler_cleaneurs, cleaneurs_publics, tableau_prelancement, carte_ouverture ; contrôles à true).
-- Zone d'intervention des Cleaners jusqu'à 200 km (14/12/2026, Vincent : curseur de 5 à 200 km à l'inscription et dans « Mon compte »).
-- À appliquer AVANT de publier le site : sans elle, enregistrer plus de 100 km est refusé par la base.
--
-- 1. La colonne profils.zone_km acceptait 1 à 100 km : elle accepte maintenant 1 à 200 km.
-- 2. Les fonctions qui rapprochent missions et Cleaners plafonnaient la zone à 50 km (least(coalesce(zone_km, 20), 50)) :
--    le plafond passe à 200 km, pour qu'un Cleaner qui choisit 120 km voie vraiment les missions jusqu'à 120 km.
--    Seul ce motif exact est remplacé, dans les fonctions du schéma public qui le contiennent ; rien d'autre ne change.
-- Relançable sans risque : une seconde exécution ne trouve plus rien à remplacer.

begin;

do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.profils'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%zone_km%'
  loop
    execute format('alter table public.profils drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.profils add constraint profils_zone_km_check check (zone_km between 1 and 200);

do $$
declare r record; n int := 0;
begin
  for r in select p.oid, p.proname, pg_get_functiondef(p.oid) as def
           from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
           where ns.nspname = 'public' and p.prokind = 'f'
             and pg_get_functiondef(p.oid) ~ 'zone_km, *20\), *50\)'
  loop
    execute regexp_replace(r.def, '(zone_km, *20\), *)50\)', '\1200)', 'g');
    n := n + 1;
    raise notice 'Plafond 200 km : %', r.proname;
  end loop;
  raise notice '% fonction(s) mise(s) à jour', n;
end $$;

commit;

-- Vérification (3 lignes attendues à true)
select 'contrainte 1 à 200 km' as controle,
       exists (select 1 from pg_constraint where conrelid = 'public.profils'::regclass and pg_get_constraintdef(oid) ilike '%zone_km%200%') as ok
union all
select 'plus aucun plafond à 50 km',
       not exists (select 1 from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
                   where ns.nspname = 'public' and p.prokind = 'f' and pg_get_functiondef(p.oid) ~ 'zone_km, *20\), *50\)')
union all
select 'fonctions au plafond de 200 km',
       exists (select 1 from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
               where ns.nspname = 'public' and p.prokind = 'f' and pg_get_functiondef(p.oid) ~ 'zone_km, *20\), *200\)');
