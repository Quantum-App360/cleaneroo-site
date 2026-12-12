-- Outre-mer (12/12/2026) : territoire d'un code postal et compteurs de pré-inscriptions par territoire.
-- Appliqué sur Supabase (migration outre_mer_compteurs). Les compteurs publics ne s'affichent qu'à partir de 5 inscrits.

CREATE OR REPLACE FUNCTION public.territoire_om(cp text)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO ''
AS $function$
  select case
    when cp = '97133' then 'saint-barthelemy'
    when cp = '97150' then 'saint-martin'
    when cp like '971%' then 'guadeloupe'
    when cp like '972%' then 'martinique'
    when cp like '973%' then 'guyane'
    when cp like '974%' then 'reunion'
    when cp like '976%' then 'mayotte'
  end;
$function$;

CREATE OR REPLACE FUNCTION public.outre_mer_compteurs()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  with p as (
    select public.territoire_om(trim(p.code_postal)) as t, p.statuts, p.hotellerie_type
    from public.profils p where coalesce(p.role, '') <> 'admin' and public.territoire_om(trim(p.code_postal)) is not null),
  c as (select public.territoire_om(trim(code_postal)) as t from public.cesu_profils where statut <> 'RETIRE' and public.territoire_om(trim(code_postal)) is not null),
  terr as (select unnest(array['guadeloupe','martinique','guyane','reunion','mayotte','saint-barthelemy','saint-martin']) as t)
  select coalesce(jsonb_object_agg(terr.t, jsonb_build_object(
    'clients', (select count(*) from p where p.t = terr.t and not ('cleaneur' = any (p.statuts)) and p.hotellerie_type is null),
    'cleaners', (select count(*) from p where p.t = terr.t and 'cleaneur' = any (p.statuts)),
    'sans_siret', (select count(*) from c where c.t = terr.t),
    'pros', (select count(*) from p where p.t = terr.t and (p.hotellerie_type is not null or 'pro' = any (p.statuts) or 'entreprise' = any (p.statuts))))), '{}'::jsonb)
  from terr;
$function$;

grant execute on function public.territoire_om(text) to anon, authenticated;
grant execute on function public.outre_mer_compteurs() to anon, authenticated;
