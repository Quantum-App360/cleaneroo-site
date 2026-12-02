-- Secteur client contrôlé après coup (2 décembre 2026, demande de Vincent).
-- Un compte créé sans adresse (inscription avec Google) la donne ensuite dans son espace (demarrage.js). Le site appelle alors
-- verifier_secteur_client(lat, lon) : même contrôle qu'à l'inscription (déclencheur apres_inscription_zclient), même cloche.
--   · position rangée dans le profil (adresse_lat, adresse_lon) ;
--   · aucun Cleaner qui couvre l'adresse → cloche « Client sans Cleaner à proximité » ;
--   · adresse non localisée → cloche « Adresse client à vérifier ».
-- Une seule fois par compte : la fonction ne fait rien si la position du profil est déjà connue. Jamais pour un Cleaner.
-- Ne renvoie rien d'autre que vrai / faux (le client ne voit pas les autres comptes).

create or replace function public.verifier_secteur_client(p_lat double precision, p_lon double precision)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  p public.profils;
  v_lat double precision := p_lat; v_lon double precision := p_lon;
  v_couvert boolean; v_plus_proche double precision; v_espace text;
begin
  if auth.uid() is null then return false; end if;
  select * into p from public.profils where id = auth.uid();
  if not found or 'cleaneur' = any (coalesce(p.statuts, '{}')) then return false; end if;
  if p.adresse_lat is not null or coalesce(p.code_postal, '') = '' then return false; end if;   -- déjà contrôlé, ou pas d'adresse
  if v_lat is null or v_lon is null or v_lat not between 40 and 52 or v_lon not between -6 and 10 then v_lat := null; v_lon := null; end if;
  v_espace := case p.espace when 'pro' then 'Conciergerie' when 'entreprise' then 'Professionnel' when 'hotellerie' then 'Hôtel ou camping' else 'Particulier' end;
  if v_lat is null then
    perform public.alerter_admins('Adresse client à vérifier',
      left(btrim(coalesce(p.prenom, '') || ' ' || left(coalesce(p.nom, ''), 1)) || ' · ' || v_espace || ' · ' || coalesce(nullif(p.ville, ''), '?') ||
        coalesce(' (' || nullif(p.code_postal, '') || ')', '') || ' · adresse non localisée : couverture par un Cleaner à vérifier à la main', 300));
    return false;
  end if;
  update public.profils set adresse_lat = v_lat, adresse_lon = v_lon where id = p.id;
  select bool_or(public.km_entre(v_lat, v_lon, coalesce(c.adresse_lat, c.zone_lat), coalesce(c.adresse_lon, c.zone_lon)) <= coalesce(c.zone_km, 20)),
         min(public.km_entre(v_lat, v_lon, coalesce(c.adresse_lat, c.zone_lat), coalesce(c.adresse_lon, c.zone_lon)))
    into v_couvert, v_plus_proche
    from public.profils c
   where 'cleaneur' = any (coalesce(c.statuts, '{}')) and c.banni_le is null and c.id <> p.id
     and coalesce(c.adresse_lat, c.zone_lat) is not null and coalesce(c.adresse_lon, c.zone_lon) is not null;
  if not coalesce(v_couvert, false) then
    perform public.alerter_admins('Client sans Cleaner à proximité',
      left(btrim(coalesce(p.prenom, '') || ' ' || left(coalesce(p.nom, ''), 1)) || ' · ' || coalesce(nullif(p.ville, ''), '?') ||
        coalesce(' (' || nullif(p.code_postal, '') || ')', '') || ' · ' || v_espace || ' · ' ||
        case when v_plus_proche is null then 'aucun Cleaner localisé' else 'Cleaner le plus proche à ' || round(v_plus_proche::numeric) || ' km' end ||
        ' : Cleaner à référencer dans ce secteur (adresse donnée après l''inscription)', 300));
  end if;
  return coalesce(v_couvert, false);
end $$;
revoke all on function public.verifier_secteur_client(double precision, double precision) from public, anon;
grant execute on function public.verifier_secteur_client(double precision, double precision) to authenticated;

-- Contrôle :
-- select exists (select 1 from pg_proc where proname = 'verifier_secteur_client') fonction;
