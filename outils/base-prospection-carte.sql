-- Carte des manques de l'espace Prospection (25/12/2026, Michael). À lancer après base-prospection-couverture.sql.
-- prospection_carte() : pour chaque secteur, Cleaners inscrits (SIRET et CESU), dossiers validés, clients et contacts. Administrateurs seulement.
-- prospection_secteurs : relevé des contacts du Sheet par secteur, utilisé seulement tant que la table prospects est vide
-- (les chiffres du relevé ne sont pas écrits ici : ce dépôt est public).
create table if not exists public.prospection_secteurs (
  code text primary key, contacts integer not null default 0, mobiles integer not null default 0,
  contactes integer not null default 0, inscrits integer not null default 0, releve_le timestamptz not null default now());
alter table public.prospection_secteurs enable row level security;
revoke all on public.prospection_secteurs from public, anon, authenticated;

create or replace function public.secteur_code_postal(p_cp text) returns text
language sql immutable set search_path to '' as $$
  select case when c in ('97133', '97098') then '977' when c in ('97150', '97052', '97080') then '978' when c ~ '^97' then left(c, 3)
    when c ~ '^20[01]' then '2A' when c ~ '^20' then '2B' when c ~ '^\d{5}$' then left(c, 2) end
  from (select btrim(coalesce(p_cp, '')) c) t;
$$;
revoke all on function public.secteur_code_postal(text) from public, anon, authenticated;

create or replace function public.prospection_carte() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare en_direct boolean; r jsonb;
begin
  if not public.est_admin() then return null; end if;
  en_direct := exists (select 1 from public.prospects p where public.famille_prospect(p.type) = 'cleaners');
  with comptes as (
    select public.secteur_code_postal(p.code_postal) code, right(regexp_replace(coalesce(p.telephone, ''), '\D', '', 'g'), 9) tel9,
      ('cleaneur' = any (coalesce(p.statuts, '{}')) or p.role = 'cleaneur' or c.id is not null) cleaner,
      (p.dossier = 'VALIDE' or coalesce(c.statut = 'VALIDE', false)) valide
    from public.profils p left join public.cesu_profils c on c.id = p.id
    where not coalesce(p.compte_test, false) and p.role <> 'admin' and p.banni_le is null),
  inscrits as (
    select code, count(*) filter (where cleaner) c, count(*) filter (where cleaner and valide) v, count(*) filter (where not cleaner) cl
    from comptes where code is not null group by code),
  lignes as (
    select case when coalesce(x.departement, x.zone) ~ '^971' and x.ville ~* 'barth|gustavia' then '977'
        when coalesce(x.departement, x.zone) ~ '^971' and x.ville ~* 'saint.martin|st.martin|marigot' then '978'
        else (select case when d ~ '^\d$' then '0' || d else d end from (select substring(coalesce(x.departement, x.zone) from '^(\d+[AB]?)') d) t) end code,
      x.statut, x.telephone, x.telephone is not null and exists (select 1 from comptes k where k.tel9 <> '' and k.tel9 = right(x.telephone, 9)) inscrit
    from public.prospects x where en_direct and public.famille_prospect(x.type) = 'cleaners' and x.statut <> 'stop'),
  contacts as (
    select code, count(*) n, count(*) filter (where statut = 'a_contacter' and not inscrit and telephone ~ '^0[67]') m,
      count(*) filter (where statut <> 'a_contacter' or inscrit) faits, count(*) filter (where inscrit) ins, null::timestamptz le
    from lignes group by code
    union all
    select s.code, s.contacts, s.mobiles, s.contactes, s.inscrits, s.releve_le from public.prospection_secteurs s where not en_direct),
  tout as (
    select coalesce(i.code, k.code) code, coalesce(i.c, 0) c, coalesce(i.v, 0) v, coalesce(i.cl, 0) cl, coalesce(k.n, 0) n, coalesce(k.m, 0) m
    from inscrits i full join contacts k on k.code = i.code)
  select jsonb_build_object(
    'secteurs', (select coalesce(jsonb_object_agg(code, jsonb_build_object('c', c, 'v', v, 'cl', cl, 'n', n, 'm', m)), '{}') from tout where code is not null),
    'origine', case when en_direct then 'direct' else 'sheet' end,
    'releve_le', (select max(le) from contacts),
    'contactes', (select coalesce(sum(faits), 0) from contacts), 'inscrits', (select coalesce(sum(ins), 0) from contacts),
    'sans_secteur', (select count(*) from comptes where cleaner and code is null)) into r;
  return r;
end $$;
revoke all on function public.prospection_carte() from public, anon;
grant execute on function public.prospection_carte() to authenticated;
