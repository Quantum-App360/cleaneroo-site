-- Alerte météo avant une mission extérieure (22/12/2026, demande de Michael). Mêmes seuils et mêmes prestations que
-- assets/js/meteo-exterieur.js et REGLES.METEO_*. Prévisions : fonction « meteo » (MET Norway, gratuite), gardées 1 h dans meteo_cache.
-- Toutes les heures, de 12 h à 60 h avant la mission : une seule alerte par mission et par date, au client et au Cleaner.
-- Rien n'est annulé ni décalé automatiquement : les deux décident ensemble par la messagerie.
create or replace function public.risque_meteo(p_rubrique text, p_details jsonb, p_jour jsonb) returns text language sql immutable set search_path to '' as $$
  select case
    when p_jour is null or not (p_rubrique in ('boat', 'pool') or (p_rubrique = 'outdoor' and coalesce(p_details->>'typeLieuId', '') <> 'garage')
      or (p_rubrique = 'leisure' and coalesce(p_details->>'formuleId', '') <> 'interieur')) then ''
    when (p_jour->>'vent')::numeric >= case when public.acces_toit(p_rubrique, p_details->>'typeLieuId') then 35 else 50 end then 'vent fort'
    when p_rubrique <> 'pool' and (p_jour->>'pluie')::numeric >= case when public.acces_toit(p_rubrique, p_details->>'typeLieuId') then 1 else 5 end then 'pluie'
    when (p_jour->>'max')::numeric <= 2 then 'grand froid' else '' end;
$$;

create or replace function public.alerter_meteo() returns void language plpgsql security definer set search_path to '' as $$
declare d record; v_cle text; v_jour text; c public.meteo_cache; r text; demandees text[] := '{}'; debut text;
begin
  for d in select x.* from public.demandes x
     where x.statut = 'CONFIRMEE' and x.cleaneur_id is not null and x.lat is not null and x.lon is not null
       and x.rubrique_id in ('outdoor', 'pool', 'boat', 'leisure') and x.creneau between now() + interval '12 hours' and now() + interval '60 hours'
     order by x.creneau limit 500 loop
    v_cle := trim_scale(round(d.lat::numeric, 2))::text || ',' || trim_scale(round(d.lon::numeric, 2))::text;
    v_jour := to_char(d.creneau at time zone 'Europe/Paris', 'YYYY-MM-DD');
    select * into c from public.meteo_cache where cle = v_cle;
    if c.cle is null or c.expire_le < now() then
      -- Prévision absente ou périmée : demandée maintenant (clé publique du site), lue au passage suivant ; une ancienne de moins de 3 h sert encore.
      if not v_cle = any (demandees) and coalesce(array_length(demandees, 1), 0) < 40 then
        demandees := demandees || v_cle;
        perform net.http_post(timeout_milliseconds := 20000, url := 'https://wmxrmnujuqkdgvdtlnai.supabase.co/functions/v1/meteo',
          headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndteHJtbnVqdXFrZGd2ZHRsbmFpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM3Mzk1MTUsImV4cCI6MjEwOTMxNTUxNX0.jZrS3hgXb6DQ5i8Xfi4rwFKJbQbqqD9_nqQbQN5X0Xk'),
          body := jsonb_build_object('lat', d.lat, 'lon', d.lon));
      end if;
      if c.cle is null or c.expire_le < now() - interval '3 hours' then continue; end if;
    end if;
    r := public.risque_meteo(d.rubrique_id, d.details, (select j from jsonb_array_elements(c.donnees->'jours') j where j->>'jour' = v_jour limit 1));
    if coalesce(r, '') = '' then continue; end if;
    debut := coalesce(nullif(d.ville, ''), 'Mission') || ' le ' || to_char(d.creneau at time zone 'Europe/Paris', 'DD/MM') || ' : ';
    if exists (select 1 from public.notifications n where n.reference = d.reference and n.titre = 'Météo défavorable' and left(n.texte, length(debut)) = debut) then continue; end if;
    if d.client_id is not null then
      perform public.notifier(d.client_id, 'client', 'alerte', 'important', 'Météo défavorable', debut || r || '. Écrivez au Cleaner pour décider ensemble de maintenir ou de décaler.', d.reference);
    end if;
    perform public.notifier(d.cleaneur_id, 'cleaneur', 'alerte', 'important', 'Météo défavorable', debut || r || '. Écrivez au client pour décider ensemble de maintenir ou de décaler.', d.reference);
  end loop;
end $$;
revoke all on function public.alerter_meteo() from public, anon, authenticated;
select cron.schedule('alerte-meteo', '41 * * * *', 'select public.alerter_meteo()');
