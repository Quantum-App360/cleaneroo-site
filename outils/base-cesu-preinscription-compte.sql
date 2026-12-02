-- Emploi CESU : pré-inscription d'un visiteur en un seul formulaire (2 décembre 2026, demande de Vincent).
-- Le formulaire #/emploi-cesu/preinscription crée le compte (prénom, nom, téléphone, e-mail, mot de passe) et envoie, dans les
-- métadonnées, « cesu_preinscription » : code postal, ville, position, rayon de travail, majorité certifiée, version de la charte.
-- Ce déclencheur crée aussitôt le profil d'emploi (statut INCOMPLET : il reste la pièce d'identité, les tâches et les créneaux, que le
-- salarié complète dans son espace après avoir confirmé son e-mail), enregistre l'acceptation de la charte et prévient la gestion.
-- Il refait les contrôles et ne bloque jamais une inscription (erreurs ignorées). À exécuter après outils/base-cesu-preinscriptions.sql.
-- Rejouable.

create or replace function public.inscription_cesu() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  c jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb) -> 'cesu_preinscription';
  cp text; vil text; la float8; lo float8; ray smallint;
begin
  if c is null or jsonb_typeof(c) <> 'object' then return new; end if;
  begin
    if public.cesu_etat_actuel() not in ('inscriptions', 'public', 'apercu') then return new; end if;
    cp := case when coalesce(c ->> 'code_postal', '') ~ '^[0-9]{5}$' then c ->> 'code_postal' else '' end;
    vil := left(btrim(coalesce(c ->> 'ville', '')), 100);
    la := case when jsonb_typeof(c -> 'lat') = 'number' and (c ->> 'lat')::float8 between -90 and 90 then round((c ->> 'lat')::numeric, 2)::float8 end;
    lo := case when jsonb_typeof(c -> 'lon') = 'number' and (c ->> 'lon')::float8 between -180 and 180 then round((c ->> 'lon')::numeric, 2)::float8 end;
    ray := case when jsonb_typeof(c -> 'rayon_km') = 'number' then least(50, greatest(1, (c ->> 'rayon_km')::numeric::int))::smallint else 15 end;
    insert into public.cesu_profils (id, code_postal, ville, lat, lon, rayon_km, majeur_certifie)
      values (new.id, cp, vil, la, lo, ray, coalesce((c ->> 'majeur')::boolean, false))
      on conflict (id) do nothing;
    if coalesce(c ->> 'charte', '') = 'cesu-salarie-2026-12-a' then
      insert into public.cesu_acceptations (compte_id, objet, version) values (new.id, 'charte', c ->> 'charte');
    end if;
    perform public.alerter_admins('Nouvelle pré-inscription Emploi CESU',
      left(btrim(coalesce(new.raw_user_meta_data ->> 'prenom', '') || ' ' || coalesce(new.raw_user_meta_data ->> 'nom', '')) ||
        coalesce(' · ' || nullif(vil, ''), '') || ' · ' || ray || ' km', 200));
  exception when others then null;
  end;
  return new;
end $$;
revoke all on function public.inscription_cesu() from public, anon, authenticated;

drop trigger if exists apres_inscription_zcesu on auth.users;
create trigger apres_inscription_zcesu after insert on auth.users for each row execute function public.inscription_cesu();

-- Contrôle :
-- select exists (select 1 from pg_trigger where tgname = 'apres_inscription_zcesu') declencheur,
--   exists (select 1 from pg_proc where proname = 'inscription_cesu') fonction;
