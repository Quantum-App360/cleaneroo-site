-- Ville obligatoire à l'inscription Cleaner et messagerie avec le Cleaner depuis son dossier (01/12/2026, Vincent).
-- À coller en entier dans Supabase (SQL Editor), puis « Run ». Sans risque de rejouer : chaque partie peut être relancée.
--
-- 1. Ville à l'inscription : le formulaire Cleaner envoie code postal, ville et position de la commune (zone_lat, zone_lon)
--    dans les informations du compte. Ce déclencheur les recopie dans le profil, juste après sa création (nouveau_profil).
--    Il ne remplit que des champs vides et ne bloque jamais une inscription.
-- 2. Messagerie : un message de l'équipe dans la conversation « Cleaneroo · Support » d'un Cleaner arrivait dans ses
--    notifications « client ». Il arrive maintenant dans son espace Cleaner.

-- ------------------------------------------------------------------ 1. Ville, code postal et position à l'inscription
create or replace function public.secteur_inscription() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_cp text := coalesce(m->>'code_postal', '');
  v_ville text := left(btrim(coalesce(m->>'ville', '')), 100);
  v_lat double precision; v_lon double precision;
begin
  if v_cp !~ '^[0-9]{5}$' then v_cp := ''; end if;
  begin
    v_lat := nullif(m->>'zone_lat', '')::double precision;
    v_lon := nullif(m->>'zone_lon', '')::double precision;
  exception when others then v_lat := null; v_lon := null; end;
  if v_lat is not null and (v_lat < 40 or v_lat > 52) then v_lat := null; v_lon := null; end if;   -- France métropolitaine et Corse
  if v_lon is not null and (v_lon < -6 or v_lon > 10) then v_lat := null; v_lon := null; end if;
  if v_cp = '' and v_ville = '' then return new; end if;
  update public.profils p set
    code_postal = case when p.code_postal = '' then v_cp else p.code_postal end,
    ville = case when p.ville = '' then v_ville else p.ville end,
    zone_lat = coalesce(p.zone_lat, v_lat),
    zone_lon = coalesce(p.zone_lon, v_lon)
  where p.id = new.id;
  return new;
exception when others then
  return new;   -- la ville ne doit jamais empêcher une inscription
end $$;
revoke all on function public.secteur_inscription() from public, anon, authenticated;
-- Ordre alphabétique des déclencheurs : après « apres_inscription » (nouveau_profil) et « apres_inscription_origine ».
drop trigger if exists apres_inscription_secteur on auth.users;
create trigger apres_inscription_secteur after insert on auth.users for each row execute function public.secteur_inscription();

-- ------------------------------------------------------------------ 2. Notification des messages du support dans l'espace Cleaner
-- On modifie la version en place de envoyer_message (outils/base-lot7.sql) sans réécrire le reste de la fonction.
do $$
declare f text := pg_get_functiondef('public.envoyer_message(text, text, text)'::regprocedure);
  ancien text := 'if r = ''support'' then dest := substr(p_fil, 9)::uuid; espace := ''client''; end if;';
  nouveau text := 'if r = ''support'' then dest := substr(p_fil, 9)::uuid; espace := case when exists (select 1 from public.profils pr where pr.id = dest and (pr.espace = ''cleaneur'' or ''cleaneur'' = any (coalesce(pr.statuts, ''{}'')))) then ''cleaneur'' else ''client'' end; end if;';
begin
  if position(nouveau in f) > 0 then raise notice 'envoyer_message : déjà à jour'; return; end if;
  if position(ancien in f) = 0 then raise exception 'envoyer_message : ligne du support introuvable, rien n''a été modifié. Envoyez ce message à Claude.'; end if;
  execute replace(f, ancien, nouveau);
  raise notice 'envoyer_message : notifications du support envoyées dans l''espace Cleaner';
end $$;

-- ------------------------------------------------------------------ Contrôle (à lire dans les résultats)
select 'déclencheur ville' as controle, exists (select 1 from pg_trigger where tgname = 'apres_inscription_secteur') as ok
union all
select 'messagerie Cleaner', position('''cleaneur'' = any' in pg_get_functiondef('public.envoyer_message(text, text, text)'::regprocedure)) > 0;
