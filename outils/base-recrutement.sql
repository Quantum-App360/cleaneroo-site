-- Recrutement des Cleaners (26/12/2026, validé par Michael) : Ambassadeurs fondateurs, suivi des publicités par territoire, tableau de bord.
-- Aucune dépense : missions sans commission et formule Pro offerte (un revenu en moins sur une vraie mission, jamais une sortie d'argent).
-- Règles : un seul niveau de parrainage ; rien pour une simple inscription ; aucune obligation ni exclusivité pour l'ambassadeur.
--  · dossier du filleul validé : 1 mission sans commission pour le parrain et 1 pour le filleul ;
--  · filleul à 3 missions terminées : 3 missions sans commission pour le parrain (règle du 26/11, inchangée) ;
--  · 3 filleuls au dossier validé, et son propre dossier validé : Ambassadeur fondateur (3 places par territoire) ;
--  · 3 filleuls actifs (3 missions chacun) : formule Pro offerte 3 mois ; 10 filleuls actifs : 12 mois.

-- ------------------------------------------------------------------ Territoires : 7 d'outre-mer et 13 régions de métropole
create or replace function public.territoire_recrutement(cp text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(public.territoire_om(trim(cp)), case
    when coalesce(trim(cp), '') !~ '^[0-9]{5}$' then null
    when left(trim(cp), 2) in ('01','03','07','15','26','38','42','43','63','69','73','74') then 'auvergne-rhone-alpes'
    when left(trim(cp), 2) in ('21','25','39','58','70','71','89','90') then 'bourgogne-franche-comte'
    when left(trim(cp), 2) in ('22','29','35','56') then 'bretagne'
    when left(trim(cp), 2) in ('18','28','36','37','41','45') then 'centre-val-de-loire'
    when left(trim(cp), 2) = '20' then 'corse'
    when left(trim(cp), 2) in ('08','10','51','52','54','55','57','67','68','88') then 'grand-est'
    when left(trim(cp), 2) in ('02','59','60','62','80') then 'hauts-de-france'
    when left(trim(cp), 2) in ('75','77','78','91','92','93','94','95') then 'ile-de-france'
    when left(trim(cp), 2) in ('14','27','50','61','76') then 'normandie'
    when left(trim(cp), 2) in ('16','17','19','23','24','33','40','47','64','79','86','87') then 'nouvelle-aquitaine'
    when left(trim(cp), 2) in ('09','11','12','30','31','32','34','46','48','65','66','81','82') then 'occitanie'
    when left(trim(cp), 2) in ('44','49','53','72','85') then 'pays-de-la-loire'
    when left(trim(cp), 2) in ('04','05','06','13','83','84') then 'provence-alpes-cote-d-azur'
  end);
$$;

-- ------------------------------------------------------------------ Tables
create table if not exists public.ambassadeurs (
  profil_id uuid primary key references public.profils (id) on delete cascade,
  territoire text not null,
  cree_le timestamptz not null default now());
create index if not exists ambassadeurs_territoire on public.ambassadeurs (territoire);
alter table public.ambassadeurs enable row level security;
drop policy if exists ambassadeurs_lecture on public.ambassadeurs;
create policy ambassadeurs_lecture on public.ambassadeurs for select to authenticated using (profil_id = (select auth.uid()) or (select public.est_admin()));
revoke all on public.ambassadeurs from anon;
revoke insert, update, delete, truncate on public.ambassadeurs from authenticated;

create table if not exists public.publications_recrutement (
  id uuid primary key default gen_random_uuid(),
  territoire text not null check (territoire ~ '^[a-z-]{3,40}$'),
  reseau text not null check (reseau in ('facebook', 'instagram', 'tiktok', 'whatsapp', 'groupe')),
  lieu text not null default '' check (char_length(lieu) <= 120),
  par uuid default auth.uid() references public.profils (id) on delete set null,
  cree_le timestamptz not null default now());
create index if not exists publications_recrutement_territoire on public.publications_recrutement (territoire, cree_le desc);
create index if not exists publications_recrutement_par on public.publications_recrutement (par);
alter table public.publications_recrutement enable row level security;
drop policy if exists publications_recrutement_admin on public.publications_recrutement;
create policy publications_recrutement_admin on public.publications_recrutement for all to authenticated
  using ((select public.est_admin())) with check ((select public.est_admin()));
revoke all on public.publications_recrutement from anon;

alter table public.parrainages add column if not exists dossier_le timestamptz;
alter table public.profils add column if not exists ambassadeur_pro_jusqu timestamptz;
-- Visites : nom de la publicité (réseau.territoire), jamais une personne.
alter table public.visites add column if not exists campagne text check (campagne is null or campagne ~ '^[a-z0-9_.-]{2,40}$');

-- ------------------------------------------------------------------ Formule Pro offerte aux ambassadeurs
create or replace function public.formule_effective(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when p.role = 'admin' or p.formule_cleaneur = 'pro' or p.ambassadeur_pro_jusqu > now()
    or (public.offre_lancement(p) and (p.pro_offert_jusqu is null or p.pro_offert_jusqu > now())) then 'pro' else 'gratuit' end
  from public.profils p where p.id = p_id;
$$;

-- S'ajoute à la fin de l'offre de lancement (3 mois à partir de la 1re mission) : jamais perdue parce qu'une autre offre court déjà.
create or replace function public.offrir_pro_ambassadeur(p_id uuid, p_mois int) returns void
language sql security definer set search_path = '' as $$
  update public.profils p set ambassadeur_pro_jusqu = greatest(now(), coalesce(p.ambassadeur_pro_jusqu, now()),
      coalesce(p.pro_offert_jusqu, case when public.offre_lancement(p) then now() + interval '3 months' else now() end)) + make_interval(months => p_mois)
   where p.id = p_id;
$$;
revoke all on function public.offrir_pro_ambassadeur(uuid, int) from public, anon, authenticated;

-- ------------------------------------------------------------------ Ambassadeur fondateur : 3 places par territoire
create or replace function public.verifier_ambassadeur(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.profils; t text; n int;
begin
  select * into p from public.profils where id = p_id;
  if p.id is null or p.dossier <> 'VALIDE' or p.banni_le is not null or p.compte_test or not ('cleaneur' = any (coalesce(p.statuts, '{}'))) then return; end if;
  if exists (select 1 from public.ambassadeurs where profil_id = p_id) then return; end if;
  if (select count(*) from public.parrainages where parrain_id = p_id and type = 'cleaneur' and dossier_le is not null) < 3 then return; end if;
  t := public.territoire_recrutement(p.code_postal);
  if t is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('ambassadeurs:' || t));
  select count(*) into n from public.ambassadeurs where territoire = t;
  if n >= 3 then return; end if;
  insert into public.ambassadeurs (profil_id, territoire) values (p_id, t) on conflict do nothing;
  perform public.notifier(p_id, 'cleaneur', 'info', 'important', 'Vous êtes Ambassadeur fondateur',
    'Merci ! 3 Cleaners au dossier validé grâce à vous. Votre badge est visible dans votre espace, rubrique Ambassadeur.', null);
  perform public.alerter_admins('Nouvel Ambassadeur fondateur', left(coalesce(p.prenom, '') || ' · ' || t || ' · place ' || (n + 1) || ' sur 3', 400));
end $$;
revoke all on function public.verifier_ambassadeur(uuid) from public, anon, authenticated;

-- Dossier d'un filleul Cleaner validé : une mission sans commission pour chacun, une seule fois.
create or replace function public.recompenser_dossier(p_filleul uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pa public.parrainages; p public.profils; f public.profils;
begin
  select * into pa from public.parrainages where filleul_id = p_filleul and type = 'cleaneur' and dossier_le is null
     and statut in ('en_attente', 'recompense') for update;
  if pa.filleul_id is null then return; end if;
  select * into p from public.profils where id = pa.parrain_id;
  select * into f from public.profils where id = pa.filleul_id;
  if p.compte_test or f.compte_test or p.banni_le is not null then return; end if;
  -- Même téléphone ou même SIRET : une seule personne, pas un parrainage.
  if (length(regexp_replace(coalesce(p.telephone, ''), '\D', '', 'g')) >= 9
        and right(regexp_replace(p.telephone, '\D', '', 'g'), 9) = right(regexp_replace(coalesce(f.telephone, ''), '\D', '', 'g'), 9))
     or (coalesce(p.siret, '') <> '' and p.siret = f.siret) then
    update public.parrainages set statut = 'refuse' where filleul_id = p_filleul; return;
  end if;
  if (select count(*) from public.parrainages where parrain_id = p.id and dossier_le > now() - interval '365 days') >= 10 then return; end if;
  update public.parrainages set dossier_le = now() where filleul_id = p_filleul;
  perform public.accorder_avantage(p.id, 'commission', 1, 'dossier_filleul');
  perform public.accorder_avantage(f.id, 'commission', 1, 'bienvenue_cleaner');
  perform public.notifier(p.id, 'cleaneur', 'info', 'important', 'Une mission sans commission gagnée',
    'Le dossier de ' || coalesce(nullif(f.prenom, ''), 'votre filleul') || ' est validé : une mission sans commission vous attend, utilisable dès l''ouverture des réservations.', null);
  perform public.notifier(f.id, 'cleaneur', 'info', 'important', 'Une mission sans commission offerte',
    'Vous avez rejoint Cleaneroo grâce à un parrain : une mission sans commission vous attend, en plus de votre première mission accompagnée.', null);
  perform public.verifier_ambassadeur(p.id);
end $$;
revoke all on function public.recompenser_dossier(uuid) from public, anon, authenticated;

create or replace function public.dossier_valide_recrutement() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.dossier = 'VALIDE' and old.dossier is distinct from 'VALIDE' then
    begin
      perform public.recompenser_dossier(new.id);
      perform public.verifier_ambassadeur(new.id);
    exception when others then null;   -- une récompense ne doit jamais empêcher de valider un dossier
    end;
  end if;
  return new;
end $$;
revoke all on function public.dossier_valide_recrutement() from public, anon, authenticated;
drop trigger if exists zz_dossier_valide_recrutement on public.profils;
create trigger zz_dossier_valide_recrutement after update of dossier on public.profils for each row execute function public.dossier_valide_recrutement();

-- 3 puis 10 filleuls actifs : formule Pro offerte. Un Cleaner ne reçoit plus le message prévu pour les clients.
create or replace function public.palier_filleuls_actifs(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n int; m int;
begin
  select count(*) into n from public.parrainages where parrain_id = p_id and type = 'cleaneur' and statut = 'recompense';
  m := case n when 3 then 3 when 10 then 12 end;
  if m is null then return; end if;
  perform public.offrir_pro_ambassadeur(p_id, m);
  perform public.notifier(p_id, 'cleaneur', 'info', 'important', 'Formule Pro offerte ' || m || ' mois',
    n || ' de vos filleuls travaillent avec Cleaneroo : la formule Pro vous est offerte ' || m || ' mois, à la suite de vos offres en cours.', null);
end $$;
revoke all on function public.palier_filleuls_actifs(uuid) from public, anon, authenticated;
do $$
declare f text := pg_get_functiondef('public.recompenser_parrainage(uuid)'::regprocedure); a text; b text;
begin
  if position('palier_filleuls_actifs' in f) > 0 then return; end if;
  a := 'select count(*) into actifs from public.parrainages where parrain_id = p.id and statut = ''recompense'';';
  b := 'if actifs in (3, 10) then';
  if position(a in f) = 0 or position(b in f) = 0 then raise exception 'recompenser_parrainage : lignes introuvables'; end if;
  f := replace(f, a, 'if pa.type = ''cleaneur'' then perform public.palier_filleuls_actifs(p.id); end if;' || E'\n  ' || a);
  f := replace(f, b, 'if actifs in (3, 10) and pa.type <> ''cleaneur'' then');
  execute f;
end $$;

-- ------------------------------------------------------------------ Lecture par le site
-- Places d'Ambassadeur restantes par territoire (public : seulement des nombres).
create or replace function public.places_ambassadeurs() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(territoire, greatest(0, 3 - n)), '{}'::jsonb) from (select territoire, count(*)::int n from public.ambassadeurs group by 1) x;
$$;
revoke all on function public.places_ambassadeurs() from public;
grant execute on function public.places_ambassadeurs() to anon, authenticated;

-- Le programme du Cleaner connecté.
create or replace function public.mon_programme_ambassadeur() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('code', p.code_parrainage, 'prenom', p.prenom, 'territoire', public.territoire_recrutement(p.code_postal), 'mon_dossier', p.dossier,
    'filleuls', (select count(*) from public.parrainages x where x.parrain_id = p.id and x.type = 'cleaneur' and x.statut <> 'refuse'),
    'valides', (select count(*) from public.parrainages x where x.parrain_id = p.id and x.type = 'cleaneur' and x.dossier_le is not null),
    'actifs', (select count(*) from public.parrainages x where x.parrain_id = p.id and x.type = 'cleaneur' and x.statut = 'recompense'),
    'missions_offertes', public.avantage_dispo(p.id, 'commission'),
    'ambassadeur_le', (select a.cree_le from public.ambassadeurs a where a.profil_id = p.id),
    'pro_jusqu', case when p.ambassadeur_pro_jusqu > now() then p.ambassadeur_pro_jusqu end,
    'places', greatest(0, 3 - (select count(*) from public.ambassadeurs a where a.territoire = public.territoire_recrutement(p.code_postal))))
  from public.profils p where p.id = auth.uid() and 'cleaneur' = any (coalesce(p.statuts, '{}'));
$$;
revoke all on function public.mon_programme_ambassadeur() from public, anon;
grant execute on function public.mon_programme_ambassadeur() to authenticated;

-- Tableau de bord « Recrutement » (gestion) : du clic au Cleaner validé, par territoire et par publicité.
create or replace function public.tableau_recrutement() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  with c as (select pr.id, public.territoire_recrutement(pr.code_postal) t, pr.dossier, pr.cree_le, lower(coalesce(pr.canal, '')) canal
      from public.profils pr where 'cleaneur' = any (coalesce(pr.statuts, '{}')) and pr.role <> 'admin' and not pr.compte_test and pr.employeur_id is null),
  v as (select case when page like '/recrutement/%' then split_part(page, '/', 3) else split_part(campagne, '.', 2) end t, page, campagne, jour, coalesce(jour || visiteur, id::text) qui
      from public.visites where jour > current_date - 90 and (page like '/recrutement/%' or campagne is not null)),
  terr as (select t from c where t is not null union select nullif(t, '') from v union select territoire from public.publications_recrutement union select territoire from public.ambassadeurs)
  select jsonb_build_object(
    'territoires', coalesce((select jsonb_object_agg(x.t, jsonb_build_object(
      'visites', (select count(distinct qui) from v where v.t = x.t and page like '/recrutement/%'),
      'commences', (select count(distinct qui) from v where v.t = x.t and page = '/inscription-cleaner/1'),
      'compte', (select count(distinct qui) from v where v.t = x.t and page = '/inscription-cleaner/2'),
      'inscrits', (select count(*) from c where c.t = x.t), 'inscrits_7j', (select count(*) from c where c.t = x.t and c.cree_le > now() - interval '7 days'),
      'complets', (select count(*) from c where c.t = x.t and c.dossier in ('A_VERIFIER', 'VALIDE')),
      'a_verifier', (select count(*) from c where c.t = x.t and c.dossier = 'A_VERIFIER'),
      'valides', (select count(*) from c where c.t = x.t and c.dossier = 'VALIDE'),
      'ambassadeurs', (select count(*) from public.ambassadeurs a where a.territoire = x.t),
      'publications', (select count(*) from public.publications_recrutement q where q.territoire = x.t),
      'derniere', (select max(q.cree_le) from public.publications_recrutement q where q.territoire = x.t)))
      from terr x where x.t is not null and x.t ~ '^[a-z-]{3,40}$'), '{}'::jsonb),
    'pubs', coalesce((select jsonb_agg(jsonb_build_object('campagne', z.k, 'visites', z.n, 'inscrits', z.i, 'valides', z.w) order by z.i desc, z.n desc) from (
      select k, (select count(distinct qui) from v where campagne = k) n, (select count(*) from c where canal = k) i, (select count(*) from c where canal = k and dossier = 'VALIDE') w
      from (select campagne k from v where campagne is not null union select canal from c where canal <> '') kk order by 3 desc, 2 desc limit 40) z), '[]'::jsonb),
    'historique', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'territoire', q.territoire, 'reseau', q.reseau, 'lieu', q.lieu, 'le', q.cree_le) order by q.cree_le desc)
      from (select * from public.publications_recrutement order by cree_le desc limit 60) q), '[]'::jsonb),
    'ambassadeurs', coalesce((select jsonb_agg(jsonb_build_object('prenom', p.prenom, 'initiale', left(coalesce(p.nom, ''), 1), 'ville', p.ville, 'territoire', a.territoire, 'le', a.cree_le,
        'valides', (select count(*) from public.parrainages y where y.parrain_id = p.id and y.dossier_le is not null)) order by a.cree_le)
      from public.ambassadeurs a join public.profils p on p.id = a.profil_id), '[]'::jsonb),
    'manques', coalesce((select jsonb_object_agg(m, n) from (select m, count(*) n from c, unnest(public.manques_dossier(c.id)) m where c.dossier in ('BROUILLON', 'REFUSE') group by 1) y), '{}'::jsonb)
  ) into r;
  return r;
end $$;
revoke all on function public.tableau_recrutement() from public, anon;
grant execute on function public.tableau_recrutement() to authenticated;

-- ------------------------------------------------------------------ Correctif : la position d'une adresse d'outre-mer était effacée à l'inscription
create or replace function public.position_francaise(lat double precision, lon double precision) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce((lat between 40 and 52 and lon between -6 and 10)          -- métropole et Corse
    or (lat between 14 and 18.6 and lon between -63.5 and -60.5)             -- Antilles, Saint-Martin, Saint-Barthélemy
    or (lat between 2 and 6 and lon between -55 and -51)                     -- Guyane
    or (lat between -21.6 and -20.7 and lon between 55 and 56)               -- La Réunion
    or (lat between -13.2 and -12.5 and lon between 44.8 and 45.5), false);  -- Mayotte
$$;
do $$
declare f text; r record;
begin
  for r in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('inscription_entreprise', 'inscription_client', 'verifier_secteur_client', 'secteur_inscription') loop
    f := pg_get_functiondef(r.oid);
    if position('position_francaise' in f) > 0 then continue; end if;
    f := replace(f, 'v_alat not between 40 and 52 or v_alon not between -6 and 10', 'not public.position_francaise(v_alat, v_alon)');
    f := replace(f, 'v_lat not between 40 and 52 or v_lon not between -6 and 10', 'not public.position_francaise(v_lat, v_lon)');
    f := replace(f, 'if v_lat is not null and (v_lat < 40 or v_lat > 52) then', 'if v_lat is not null and not public.position_francaise(v_lat, v_lon) then');
    f := replace(f, 'if v_lon is not null and (v_lon < -6 or v_lon > 10) then', 'if v_lon is not null and v_lat is null then');
    f := replace(f, 'v_km not between 1 and 100', 'v_km not between 1 and 200');
    if position('position_francaise' in f) = 0 then raise exception '% : ligne introuvable', r.proname; end if;
    execute f;
  end loop;
end $$;
