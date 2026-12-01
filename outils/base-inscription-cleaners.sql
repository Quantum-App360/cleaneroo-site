-- Inscription des Cleaners (1er décembre 2026, claude/inscription-cleaners-cahier-des-charges.md, lot I-1).
-- 1. Colonnes : raison sociale du Cleaner indépendant, adresse du registre, état de l'entreprise (active / en création / à vérifier),
--    résultat du contrôle du registre fait à l'inscription, alertes, date d'acceptation des conditions.
-- 2. Déclencheur apres_inscription_zentreprise (après nouveau_profil, origine_profil et secteur_inscription, ordre alphabétique) :
--    enregistre le SIRET de l'indépendant (format, clé et unicité contrôlés ici), la raison sociale, l'adresse, l'état ; calcule les
--    alertes (SIRET ou téléphone déjà utilisé, adresse différente du registre, entreprise en création, contrôle non concluant) ;
--    prévient les comptes de gestion (alerter_admins : cloche). Ne bloque jamais une inscription (erreurs ignorées).
-- 3. Un SIRET = un compte Cleaner (index unique, créé seulement si aucun doublon n'existe déjà).
-- 4. siret_deja_inscrit : contrôle en direct pendant l'inscription.
-- 5. Ajout du SIRET plus tard (entreprise en création) : la gestion est prévenue, le dossier repasse « à vérifier ».
-- 6. Validation d'un dossier refusée sans SIRET (sauf salarié d'une société Cleaner) : pas de missions tant que le SIRET n'est pas actif.
-- 7. Domicile des Cleaners sur une carte (gestion) : position de l'adresse de l'entreprise (géocodée à l'inscription), zone kilométrique
--    choisie à l'inscription (profils.zone_km), fonction carte_cleaneurs (administration seulement).
-- Script rejouable. Ne touche ni aux prix, ni aux commissions, ni aux paiements.

-- 1. Colonnes -----------------------------------------------------------------------------------------------------------------------
alter table public.profils add column if not exists raison_sociale text not null default '' check (char_length(raison_sociale) <= 120);
alter table public.profils add column if not exists adresse_registre text not null default '' check (char_length(adresse_registre) <= 300);
alter table public.profils add column if not exists entreprise_etat text not null default ''
  check (entreprise_etat in ('', 'active', 'en_creation', 'a_verifier'));
alter table public.profils add column if not exists siret_controle jsonb;
alter table public.profils add column if not exists inscription_alertes text[] not null default '{}';
alter table public.profils add column if not exists conditions_cleaner_le timestamptz;
alter table public.profils add column if not exists adresse_lat double precision;
alter table public.profils add column if not exists adresse_lon double precision;
grant update (raison_sociale) on public.profils to authenticated;

-- 4. Contrôle en direct : ce SIRET est-il déjà celui d'un compte ? (le SIRET est une donnée publique du registre)
create or replace function public.siret_deja_inscrit(p_siret text) returns boolean language sql stable security definer set search_path = '' as $$
  select length(regexp_replace(coalesce(p_siret, ''), '[^0-9]', '', 'g')) = 14
     and exists (select 1 from public.profils where siret = regexp_replace(p_siret, '[^0-9]', '', 'g'));
$$;
grant execute on function public.siret_deja_inscrit(text) to anon, authenticated;

-- 2. Déclencheur d'inscription ---------------------------------------------------------------------------------------------------
create or replace function public.inscription_entreprise() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_type text := coalesce(m->>'type_cleaneur', '');
  v_sir text := regexp_replace(coalesce(m->>'siret', ''), '[^0-9]', '', 'g');
  v_rs text := left(btrim(coalesce(m->>'raison_sociale', '')), 120);
  v_adr text := left(btrim(coalesce(m->>'adresse', '')), 300);
  v_reg text := left(btrim(coalesce(m->>'adresse_registre', '')), 300);
  v_creation boolean := coalesce(m->>'entreprise_en_creation', '') = 'true';
  v_ctl jsonb := case when jsonb_typeof(m->'siret_controle') = 'object' then m->'siret_controle' end;
  v_tel text := regexp_replace(coalesce(m->>'telephone', ''), '[^0-9]', '', 'g');
  v_alertes text[] := '{}';
  v_alat double precision; v_alon double precision; v_km integer;
  v_etat text;
  p public.profils;
  norm_adr text; norm_reg text;
begin
  if v_type not in ('independant', 'societe') then return new; end if;
  select * into p from public.profils where id = new.id;
  if not found or not ('cleaneur' = any (coalesce(p.statuts, '{}'))) then return new; end if;
  if v_type = 'societe' then v_creation := false; v_sir := coalesce(nullif(p.siret, ''), v_sir); end if;
  -- SIRET : 14 chiffres, clé valable, pas déjà utilisé par un autre compte.
  if v_creation then v_sir := ''; v_alertes := v_alertes || 'en_creation'::text;
  elsif length(v_sir) <> 14 or not public.siren_siret_valide(v_sir) then v_sir := ''; v_alertes := v_alertes || 'siret_absent'::text;
  elsif exists (select 1 from public.profils x where x.siret = v_sir and x.id <> new.id) then v_alertes := v_alertes || 'siret_doublon'::text; v_sir := '';
  end if;
  if length(v_tel) >= 9 and exists (select 1 from public.profils x where x.id <> new.id
       and right(regexp_replace(coalesce(x.telephone, ''), '[^0-9]', '', 'g'), 9) = right(v_tel, 9)) then
    v_alertes := v_alertes || 'telephone_doublon'::text;
  end if;
  -- Adresse saisie différente de celle du registre (comparaison sans accents, ponctuation ni casse).
  norm_adr := upper(regexp_replace(translate(v_adr, 'àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ', 'aaaeeeeiioouuucAAAEEEEIIOOUUUC'), '[^A-Za-z0-9]+', '', 'g'));
  norm_reg := upper(regexp_replace(translate(v_reg, 'àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ', 'aaaeeeeiioouuucAAAEEEEIIOOUUUC'), '[^A-Za-z0-9]+', '', 'g'));
  if v_reg <> '' and norm_adr <> norm_reg then v_alertes := v_alertes || 'adresse_differente'::text; end if;
  if v_ctl is not null and coalesce(v_ctl->>'etat', '') not in ('verifie', 'actif') and not v_creation then
    v_alertes := v_alertes || ('registre_' || coalesce(v_ctl->>'etat', 'inconnu'))::text;
  end if;
  v_etat := case when v_creation then 'en_creation' else 'a_verifier' end;
  -- Position de l'adresse (France métropolitaine et Corse) et zone kilométrique choisie.
  begin
    v_alat := nullif(m->>'adresse_lat', '')::double precision; v_alon := nullif(m->>'adresse_lon', '')::double precision;
    v_km := nullif(m->>'zone_km', '')::integer;
  exception when others then v_alat := null; v_alon := null; v_km := null; end;
  if v_alat is null or v_alon is null or v_alat not between 40 and 52 or v_alon not between -6 and 10 then v_alat := null; v_alon := null; end if;
  if v_km is not null and v_km not between 1 and 100 then v_km := null; end if;
  perform set_config('cleaneroo.inscription', '1', true);   -- le déclencheur « SIRET ajouté » ne prévient pas une 2e fois
  update public.profils set
    siret = case when v_sir <> '' then v_sir else siret end,
    raison_sociale = case when v_rs <> '' then v_rs else raison_sociale end,
    adresse = case when v_adr <> '' then v_adr else adresse end,
    adresse_registre = v_reg,
    adresse_lat = coalesce(v_alat, adresse_lat), adresse_lon = coalesce(v_alon, adresse_lon),
    zone_km = coalesce(v_km, zone_km),
    entreprise_etat = v_etat,
    siret_controle = coalesce(v_ctl, siret_controle),
    inscription_alertes = v_alertes,
    conditions_cleaner_le = case when coalesce(m->>'conditions_cleaner', '') <> '' then now() else conditions_cleaner_le end
  where id = new.id;
  -- Cloche des comptes de gestion (l'e-mail à l'équipe arrive avec le lot I-2).
  begin
    perform public.alerter_admins('Nouvelle inscription Cleaner',
      left(btrim(coalesce(p.prenom, '') || ' ' || coalesce(p.nom, '')) || ' · ' ||
        case when v_type = 'societe' then 'Société' when v_creation then 'Indépendant (entreprise en création)' else 'Indépendant' end ||
        coalesce(' · ' || nullif(v_rs, ''), '') || coalesce(' · ' || nullif(p.ville, ''), '') ||
        case when cardinality(v_alertes) > 0 then ' · à vérifier : ' || (select string_agg(case a when 'siret_doublon' then 'SIRET déjà utilisé'
          when 'telephone_doublon' then 'téléphone déjà utilisé' when 'adresse_differente' then 'adresse différente du registre'
          when 'en_creation' then 'pas encore de SIRET' when 'siret_absent' then 'SIRET manquant ou faux'
          when 'registre_autre_nom' then 'SIRET à un autre nom' else replace(a, '_', ' ') end, ', ') from unnest(v_alertes) a) else '' end, 400));
  exception when others then null; end;
  return new;
exception when others then
  return new;   -- l'inscription ne doit jamais échouer à cause de ce complément
end $$;
revoke all on function public.inscription_entreprise() from public, anon, authenticated;
drop trigger if exists apres_inscription_zentreprise on auth.users;
create trigger apres_inscription_zentreprise after insert on auth.users for each row execute function public.inscription_entreprise();

-- 3. Un SIRET = un compte Cleaner (seulement si aucun doublon n'existe déjà ; sinon un message le signale).
do $$
begin
  if exists (select siret from public.profils where siret <> '' group by siret having count(*) > 1) then
    raise notice 'SIRET en double déjà présents : index unique non créé. Voir : select siret, count(*) from profils where siret <> '''' group by 1 having count(*) > 1;';
  else
    create unique index if not exists profils_siret_unique on public.profils (siret) where siret <> '';
  end if;
end $$;

-- 5. SIRET ajouté plus tard (entreprise en création, ou SIRET corrigé) : la gestion est prévenue, l'entreprise repasse « à vérifier ».
create or replace function public.siret_ajoute() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.siret is distinct from old.siret and coalesce(new.siret, '') <> '' and 'cleaneur' = any (coalesce(new.statuts, '{}'))
     and coalesce(current_setting('cleaneroo.inscription', true), '') <> '1' then
    new.entreprise_etat := 'a_verifier';
    new.inscription_alertes := array_remove(coalesce(new.inscription_alertes, '{}'), 'en_creation');
    begin
      perform public.alerter_admins('SIRET ajouté par un Cleaner',
        left(btrim(coalesce(new.prenom, '') || ' ' || coalesce(new.nom, '')) || ' · SIRET ' || new.siret || ' : à vérifier dans Dossiers Cleaneurs.', 400));
    exception when others then null; end;
  end if;
  return new;
end $$;
revoke all on function public.siret_ajoute() from public, anon, authenticated;
drop trigger if exists profils_siret_ajoute on public.profils;
create trigger profils_siret_ajoute before update of siret on public.profils for each row execute function public.siret_ajoute();

-- 6. Pas de validation sans SIRET (sauf salarié d'une société Cleaner) : sans dossier validé, cleaneur_actif() refuse les missions.
do $$
declare f text := pg_get_functiondef('public.decider_dossier_cleaneur(uuid, boolean, text)'::regprocedure);
  ancien text := 'if not public.est_admin() then raise exception ''réservé à l''''administration''; end if;';
  nouveau text := 'if not public.est_admin() then raise exception ''réservé à l''''administration''; end if;
  if p_valide and exists (select 1 from public.profils x where x.id = p_id and coalesce(x.siret, '''') = '''' and x.employeur_id is null and not coalesce(x.societe_equipe, false)) then
    raise exception ''sans_siret'' using hint = ''Ce Cleaner n''''a pas encore de SIRET actif : il ne peut pas être validé.'';
  end if;';
begin
  if position('sans_siret' in f) > 0 then raise notice 'decider_dossier_cleaneur : déjà à jour'; return; end if;
  if position(ancien in f) = 0 then raise exception 'decider_dossier_cleaneur : ligne attendue introuvable, rien n''a été modifié.'; end if;
  execute replace(f, ancien, nouveau);
end $$;

-- 7. Carte des Cleaners (gestion) : domicile (adresse de l'entreprise, sinon la commune d'intervention), zone, état du dossier.
create or replace function public.carte_cleaneurs() returns table (id uuid, prenom text, nom text, type text, raison_sociale text, telephone text,
  adresse text, code_postal text, ville text, lat double precision, lon double precision, precision_position text,
  zone_lat double precision, zone_lon double precision, zone_km smallint, dossier text, entreprise_etat text, siret text,
  alertes text[], inscrit_le timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.prenom, p.nom,
    case when p.employeur_id is not null then 'salarie' when coalesce(p.societe, '') <> '' and coalesce(p.siret_societe, '') <> '' then 'societe' else 'independant' end,
    coalesce(nullif(p.raison_sociale, ''), p.societe, ''), coalesce(p.telephone, ''), coalesce(p.adresse, ''), coalesce(p.code_postal, ''), coalesce(p.ville, ''),
    coalesce(p.adresse_lat, p.zone_lat), coalesce(p.adresse_lon, p.zone_lon),
    case when p.adresse_lat is not null then 'adresse' when p.zone_lat is not null then 'commune' else 'aucune' end,
    p.zone_lat, p.zone_lon, p.zone_km, coalesce(p.dossier, ''), coalesce(p.entreprise_etat, ''), coalesce(p.siret, ''),
    coalesce(p.inscription_alertes, '{}'), p.cree_le
  from public.profils p
  where public.est_admin() and 'cleaneur' = any (coalesce(p.statuts, '{}')) and p.banni_le is null
  order by p.cree_le desc;
$$;
revoke all on function public.carte_cleaneurs() from public, anon;
grant execute on function public.carte_cleaneurs() to authenticated;

-- Contrôle (lecture seule) : à lire dans les résultats.
select 'colonnes' as controle, (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'profils'
  and column_name in ('raison_sociale', 'adresse_registre', 'entreprise_etat', 'siret_controle', 'inscription_alertes', 'conditions_cleaner_le')) = 6 as ok
union all select 'déclencheur inscription', exists (select 1 from pg_trigger where tgname = 'apres_inscription_zentreprise')
union all select 'déclencheur SIRET ajouté', exists (select 1 from pg_trigger where tgname = 'profils_siret_ajoute')
union all select 'SIRET unique', exists (select 1 from pg_indexes where indexname = 'profils_siret_unique')
union all select 'carte des Cleaners', exists (select 1 from pg_proc where proname = 'carte_cleaneurs')
union all select 'validation sans SIRET refusée', position('sans_siret' in pg_get_functiondef('public.decider_dossier_cleaneur(uuid, boolean, text)'::regprocedure)) > 0;
