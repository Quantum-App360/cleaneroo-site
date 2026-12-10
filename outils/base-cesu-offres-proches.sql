-- 10/12/2026, page « Un complément de revenu, sans SIRET » (accord de Michael) : nombre d'offres CESU ouvertes près d'un code postal.
-- Uniquement des comptes (aucune adresse, aucun nom) : offres publiées dans la même commune (code postal) et dans le département.
create or replace function public.cesu_offres_proches(p_code_postal text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select case when coalesce(p_code_postal, '') !~ '^[0-9]{5}$' then null else jsonb_build_object(
    'commune', (select count(*) from public.cesu_offres o where o.statut = 'PUBLIEE' and o.code_postal = p_code_postal),
    'departement', (select count(*) from public.cesu_offres o where o.statut = 'PUBLIEE' and left(o.code_postal, 2) = left(p_code_postal, 2))) end;
$$;
grant execute on function public.cesu_offres_proches(text) to anon, authenticated;
