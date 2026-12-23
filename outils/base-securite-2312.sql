-- Sécurité, suite de l'audit du 23/12/2026 (points 3 à 5). Aucun changement pour un usage normal du site.

-- 3. Support : n'importe qui peut écrire au support (assistant), et un e-mail d'accusé de réception part à l'adresse donnée.
--    Limites contre l'envoi en masse : 3 demandes par adresse e-mail sur 24 h, 20 demandes de visiteurs non connectés par heure.
create or replace function public.limiter_support() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.demandes_support s
      where lower(s.email) = lower(new.email) and s.cree_le > now() - interval '24 hours') >= 3 then
    raise exception 'support_limite' using hint = 'Trois demandes au plus par adresse e-mail sur 24 heures.';
  end if;
  if auth.uid() is null and (select count(*) from public.demandes_support s
      where s.auteur is null and s.cree_le > now() - interval '1 hour') >= 20 then
    raise exception 'support_limite' using hint = 'Trop de demandes en ce moment, réessayez plus tard.';
  end if;
  return new;
end $$;
drop trigger if exists limiter_support on public.demandes_support;
create trigger limiter_support before insert on public.demandes_support for each row execute function public.limiter_support();

-- 4. Photos des demandes : le dépôt sans compte reste possible (les photos partent avant la création de la demande), mais seulement
--    sous les noms utilisés par le site et dans la limite de 13 fichiers par demande (12 photos + la boîte à clés), 40 une fois la demande créée.
-- Le comptage passe par une fonction à droits élevés : un visiteur ne voit pas les fichiers existants (le comptage serait toujours 0).
create or replace function public.depot_photo_autorise(p_nom text) returns boolean language sql stable security definer set search_path = '' as $$
  select (storage.foldername(p_nom))[1] ~ '^CLN-[A-Z0-9]{4}-[A-Z0-9]{4}$'
     and storage.filename(p_nom) ~ '^(boite-a-cles|photo-[0-9]{1,2}|litige-[0-9]{10,14}-[0-9]{1,2})\.jpg$'
     and (select count(*) from storage.objects o where o.bucket_id = 'photos-demandes'
          and (storage.foldername(o.name))[1] = (storage.foldername(p_nom))[1])
         < case when exists (select 1 from public.demandes d where d.reference = (storage.foldername(p_nom))[1]) then 40 else 13 end;
$$;
revoke all on function public.depot_photo_autorise(text) from public;
grant execute on function public.depot_photo_autorise(text) to anon, authenticated;
drop policy if exists "photos : déposer" on storage.objects;
create policy "photos : déposer" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'photos-demandes' and public.depot_photo_autorise(name));

-- 5. Fonctions de la base : les fonctions de déclencheur et les fonctions d'administration n'ont pas à être appelées par un visiteur.
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prorettype = 'trigger'::regtype loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'admin\_%' loop
    execute format('revoke execute on function %s from public, anon', f.sig);
  end loop;
end $$;
