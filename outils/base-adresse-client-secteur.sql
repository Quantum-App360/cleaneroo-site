-- Adresse obligatoire à la création d'un compte client et alerte « secteur sans Cleaner » (2 décembre 2026, demande de Vincent).
-- Le formulaire d'inscription (Particulier, Professionnel, Conciergerie, Hôtel ou camping) envoie dans les métadonnées : adresse,
-- code_postal, ville, adresse_lat, adresse_lon. Ce déclencheur :
--   1. range l'adresse dans le profil (seulement les champs encore vides) ;
--   2. cherche un Cleaner qui couvre cette adresse : position = adresse du Cleaner, sinon sa commune d'intervention ;
--      rayon = sa zone kilométrique, sinon 20 km ; comptes bannis exclus ;
--   3. si aucun ne la couvre, prévient la gestion (cloche) : « Client sans Cleaner à proximité », avec la distance du plus proche.
-- Il ne bloque jamais une inscription (erreurs ignorées). Rejouable. Fonctions utilisées : km_entre, alerter_admins (2 arguments).

create or replace function public.inscription_client() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  p public.profils;
  v_adr text; v_cp text; v_vil text; v_lat double precision; v_lon double precision;
  v_couvert boolean; v_plus_proche double precision; v_espace text;
begin
  begin
    select * into p from public.profils where id = new.id;
    if not found or 'cleaneur' = any (coalesce(p.statuts, '{}')) then return new; end if;
    v_adr := left(btrim(coalesce(m ->> 'adresse', '')), 300);
    v_cp := case when coalesce(m ->> 'code_postal', '') ~ '^[0-9]{5}$' then m ->> 'code_postal' else '' end;
    v_vil := left(btrim(coalesce(m ->> 'ville', '')), 100);
    if v_adr = '' and v_cp = '' then return new; end if;   -- inscription sans adresse (Google, ancien formulaire)
    begin
      v_lat := nullif(m ->> 'adresse_lat', '')::double precision; v_lon := nullif(m ->> 'adresse_lon', '')::double precision;
    exception when others then v_lat := null; v_lon := null; end;
    if v_lat is null or v_lon is null or v_lat not between 40 and 52 or v_lon not between -6 and 10 then v_lat := null; v_lon := null; end if;
    update public.profils set
      adresse = case when coalesce(adresse, '') = '' then nullif(v_adr, '') else adresse end,
      code_postal = case when coalesce(code_postal, '') = '' then nullif(v_cp, '') else code_postal end,
      ville = case when coalesce(ville, '') = '' then nullif(v_vil, '') else ville end,
      adresse_lat = coalesce(adresse_lat, v_lat), adresse_lon = coalesce(adresse_lon, v_lon)
    where id = new.id;
    v_espace := case p.espace when 'pro' then 'Conciergerie' when 'entreprise' then 'Professionnel' when 'hotellerie' then 'Hôtel ou camping' else 'Particulier' end;
    if v_lat is null then
      perform public.alerter_admins('Adresse client à vérifier',
        left(btrim(coalesce(p.prenom, '') || ' ' || left(coalesce(p.nom, ''), 1)) || ' · ' || v_espace || ' · ' || coalesce(nullif(v_vil, ''), '?') ||
          coalesce(' (' || nullif(v_cp, '') || ')', '') || ' · adresse non localisée : couverture par un Cleaner à vérifier à la main', 300));
      return new;
    end if;
    select bool_or(public.km_entre(v_lat, v_lon, coalesce(c.adresse_lat, c.zone_lat), coalesce(c.adresse_lon, c.zone_lon)) <= coalesce(c.zone_km, 20)),
           min(public.km_entre(v_lat, v_lon, coalesce(c.adresse_lat, c.zone_lat), coalesce(c.adresse_lon, c.zone_lon)))
      into v_couvert, v_plus_proche
      from public.profils c
     where 'cleaneur' = any (coalesce(c.statuts, '{}')) and c.banni_le is null and c.id <> new.id
       and coalesce(c.adresse_lat, c.zone_lat) is not null and coalesce(c.adresse_lon, c.zone_lon) is not null;
    if not coalesce(v_couvert, false) then
      perform public.alerter_admins('Client sans Cleaner à proximité',
        left(btrim(coalesce(p.prenom, '') || ' ' || left(coalesce(p.nom, ''), 1)) || ' · ' || coalesce(nullif(v_vil, ''), '?') ||
          coalesce(' (' || nullif(v_cp, '') || ')', '') || ' · ' || v_espace || ' · ' ||
          case when v_plus_proche is null then 'aucun Cleaner localisé' else 'Cleaner le plus proche à ' || round(v_plus_proche::numeric) || ' km' end ||
          ' : Cleaner à référencer dans ce secteur', 300));
    end if;
  exception when others then null;
  end;
  return new;
end $$;
revoke all on function public.inscription_client() from public, anon, authenticated;

drop trigger if exists apres_inscription_zclient on auth.users;
create trigger apres_inscription_zclient after insert on auth.users for each row execute function public.inscription_client();

-- Contrôle :
-- select exists (select 1 from pg_trigger where tgname = 'apres_inscription_zclient') declencheur,
--   exists (select 1 from pg_proc where proname = 'inscription_client') fonction;
