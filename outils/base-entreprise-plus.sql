-- Espace « Entreprise de nettoyage », suite (24/12/2026, Michael : « Applique tout »).
-- Secteurs et heures habituelles des intervenants, rappels des pièces J-30 / J-7, export du mois pour le comptable,
-- « Ma journée » des intervenants, contrôle des missions par le chef d'équipe, formation proposée, stock de produits.
-- Cleaneroo n'est jamais l'employeur : ces outils servent l'organisation interne de l'entreprise, qui décide de tout.
-- Migration : entreprise_plus_2412 (APPLIQUÉE le 24/12/2026 à 19 h).

-- 1. Secteur et heures habituelles de chaque intervenant (choisis par le gérant).
alter table public.societe_salaries add column if not exists secteur text;
alter table public.societe_salaries add column if not exists heures_semaine numeric(4,1);
alter table public.societe_salaries drop constraint if exists societe_salaries_heures_check;
alter table public.societe_salaries add constraint societe_salaries_heures_check check (heures_semaine is null or heures_semaine between 0 and 60);
alter table public.societe_salaries drop constraint if exists societe_salaries_secteur_check;
alter table public.societe_salaries add constraint societe_salaries_secteur_check check (secteur is null or length(secteur) <= 300);

create or replace function public.definir_profil_salarie(p_id uuid, p_secteur text, p_heures numeric)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if p_heures is not null and (p_heures < 0 or p_heures > 60) then return 'heures'; end if;
  update public.societe_salaries set secteur = nullif(left(trim(coalesce(p_secteur, '')), 300), ''), heures_semaine = p_heures
   where id = p_id and societe_id = auth.uid() and statut = 'ACTIF';
  return case when found then 'ok' else 'introuvable' end;
end $$;
revoke all on function public.definir_profil_salarie(uuid, text, numeric) from public, anon;
grant execute on function public.definir_profil_salarie(uuid, text, numeric) to authenticated;

-- Le profil du gérant lui-même (il peut aussi intervenir) : dans la table des profils.
alter table public.profils add column if not exists secteur_societe text;
alter table public.profils add column if not exists heures_societe numeric(4,1);

create or replace function public.definir_profil_gerant(p_secteur text, p_heures numeric)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if p_heures is not null and (p_heures < 0 or p_heures > 60) then return 'heures'; end if;
  update public.profils set secteur_societe = nullif(left(trim(coalesce(p_secteur, '')), 300), ''), heures_societe = p_heures
   where id = auth.uid() and societe_equipe;
  return case when found then 'ok' else 'introuvable' end;
end $$;
revoke all on function public.definir_profil_gerant(text, numeric) from public, anon;
grant execute on function public.definir_profil_gerant(text, numeric) to authenticated;

create or replace function public.profils_equipe()
returns table(membre_id uuid, secteur text, heures_semaine numeric)
language sql stable security definer set search_path = '' as $$
  select s.membre_id, s.secteur, s.heures_semaine from public.societe_salaries s where s.societe_id = auth.uid() and s.statut = 'ACTIF'
  union all
  select p.id, p.secteur_societe, p.heures_societe from public.profils p where p.id = auth.uid() and p.societe_equipe;
$$;
revoke all on function public.profils_equipe() from public, anon;
grant execute on function public.profils_equipe() to authenticated;

-- 2. Rappels des pièces de l'entreprise : e-mail et notification 30 jours puis 7 jours avant la fin (une fois chacun).
create table if not exists public.rappels_pieces (
  cleaneur_id uuid not null references public.profils(id) on delete cascade,
  type text not null, fin date not null, palier smallint not null,
  envoye_le timestamptz not null default now(),
  primary key (cleaneur_id, type, fin, palier));
alter table public.rappels_pieces enable row level security;

create or replace function public.rappeler_pieces_societes()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0; nom text;
begin
  for r in
    with pieces as (
      select distinct on (d.cleaneur_id, d.type) d.cleaneur_id, d.type,
        coalesce(d.expire_le, (d.cree_le + make_interval(days => case d.type when 'siret' then 90 when 'urssaf' then 180 else 365 end))::date) as fin
      from public.documents_cleaneur d join public.profils p on p.id = d.cleaneur_id and p.societe_equipe
      where d.type in ('siret', 'urssaf', 'rc_pro') and d.statut <> 'REFUSE'
      order by d.cleaneur_id, d.type, d.cree_le desc)
    select x.*, case when x.fin - current_date <= 7 then 7 else 30 end as palier from pieces x
    where x.fin - current_date between 0 and 30
  loop
    if exists (select 1 from public.rappels_pieces z where z.cleaneur_id = r.cleaneur_id and z.type = r.type and z.fin = r.fin and z.palier = r.palier) then continue; end if;
    nom := case r.type when 'siret' then 'Kbis ou avis de situation INSEE' when 'urssaf' then 'attestation de vigilance URSSAF' else 'assurance responsabilité civile professionnelle' end;
    perform public.notifier(r.cleaneur_id, 'cleaneur', 'alerte', case when r.palier = 7 then 'important' else 'info' end,
      'Pièce de votre entreprise à renouveler',
      'Votre ' || nom || ' arrive à échéance le ' || to_char(r.fin, 'DD/MM/YYYY') || ' : déposez la nouvelle version dans votre espace (Mon entreprise, Documents) pour continuer à recevoir des missions.', null);
    insert into public.rappels_pieces (cleaneur_id, type, fin, palier) values (r.cleaneur_id, r.type, r.fin, r.palier) on conflict do nothing;
    n := n + 1;
  end loop;
  delete from public.rappels_pieces where envoye_le < now() - interval '2 years';
  return n;
end $$;
revoke all on function public.rappeler_pieces_societes() from public, anon, authenticated;
select cron.unschedule('rappels-pieces-societes') where exists (select 1 from cron.job where jobname = 'rappels-pieces-societes');
select cron.schedule('rappels-pieces-societes', '13 8 * * *', 'select public.rappeler_pieces_societes()');

-- 3. Export du mois pour le comptable (gérant seul) : missions terminées du mois, montants et versements. Pas de paie.
create or replace function public.export_societe(p_mois date)
returns table(reference text, date_mission date, prestation text, ville text, intervenant text, montant_client_c integer,
              verse_c integer, statut_versement text, numero_facture text)
language sql stable security definer set search_path = '' as $$
  select d.reference, (d.creneau at time zone 'Europe/Paris')::date, d.rubrique_id, d.ville,
    (select p.prenom || coalesce(' ' || left(p.nom, 1) || '.', '') from public.profils p where p.id = d.cleaneur_id),
    coalesce(d.paiement_c, d.estimation_c), d.versement_c, d.versement_statut,
    (select string_agg(f.numero, ' ' order by f.numero) from public.factures f where f.reference = d.reference and f.cleaneur_id = auth.uid())
  from public.demandes d
  where d.societe_id = auth.uid()
    and exists (select 1 from public.profils me where me.id = auth.uid() and me.societe_equipe)
    and d.statut in ('A_VALIDER', 'TERMINEE')
    and d.creneau >= date_trunc('month', p_mois) and d.creneau < date_trunc('month', p_mois) + interval '1 month'
  order by d.creneau;
$$;
revoke all on function public.export_societe(date) from public, anon;
grant execute on function public.export_societe(date) to authenticated;

-- 4. « Ma journée » d'un intervenant salarié : ses missions du jour (chef ou équipier), dans l'ordre, avec l'adresse et l'accès. Jamais de prix.
create or replace function public.ma_journee_salarie()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('reference', d.reference, 'statut', d.statut, 'rubrique_id', d.rubrique_id, 'creneau', d.creneau,
      'duree_min', d.duree_min, 'rue', d.rue, 'code_postal', d.code_postal, 'ville', d.ville, 'lat', d.lat, 'lon', d.lon,
      'accueil', d.accueil, 'acces', coalesce(d.acces, '{}'::jsonb), 'remarque', d.remarque,
      'role', case when d.cleaneur_id = auth.uid() then 'chef' else 'equipier' end,
      'chef_prenom', (select p.prenom from public.profils p where p.id = d.cleaneur_id),
      'equipiers_prenoms', array(select p.prenom from public.profils p where p.id = any (d.equipiers) and p.id <> auth.uid() order by p.prenom))
    order by d.creneau), '[]'::jsonb)
  from public.demandes d
  where exists (select 1 from public.societe_salaries s where s.membre_id = auth.uid() and s.statut = 'ACTIF' and s.societe_id = d.societe_id)
    and (d.cleaneur_id = auth.uid() or auth.uid() = any (coalesce(d.equipiers, '{}')))
    and d.statut in ('CONFIRMEE', 'EN_ROUTE', 'SUR_PLACE', 'EN_COURS', 'A_VALIDER', 'TERMINEE')
    and (d.creneau at time zone 'Europe/Paris')::date = (now() at time zone 'Europe/Paris')::date;
$$;
revoke all on function public.ma_journee_salarie() from public, anon;
grant execute on function public.ma_journee_salarie() to authenticated;

-- 5. Contrôle des missions par le chef d'équipe (ou le gérant) : points vérifiés sur le compte rendu (photos avant / après, tâches).
-- Contrôle interne à l'entreprise : le client n'en est pas informé, rien n'est bloqué ni facturé par ce contrôle.
create table if not exists public.controles_internes (
  reference text primary key references public.demandes(reference) on delete cascade,
  societe_id uuid not null references public.profils(id) on delete cascade,
  controleur_id uuid not null references public.profils(id) on delete cascade,
  points jsonb not null default '{}'::jsonb,
  resultat text not null check (resultat in ('conforme', 'a_reprendre')),
  commentaire text check (commentaire is null or length(commentaire) <= 1000),
  controle_le timestamptz not null default now());
alter table public.controles_internes enable row level security;
create index if not exists controles_internes_societe on public.controles_internes (societe_id, controle_le desc);

-- Peut-on contrôler cette mission ? Le gérant de l'entreprise, ou le chef d'équipe dont le groupe y a travaillé.
create or replace function public.peut_controler(p_reference text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.demandes d where d.reference = p_reference and d.societe_id is not null and (
    d.societe_id = auth.uid()
    or (exists (select 1 from public.societe_salaries c where c.membre_id = auth.uid() and c.societe_id = d.societe_id and c.role = 'chef' and c.statut = 'ACTIF')
        and (d.cleaneur_id = any (public.groupe_du_chef(auth.uid())) or coalesce(d.equipiers, '{}') && public.groupe_du_chef(auth.uid())))));
$$;
revoke all on function public.peut_controler(text) from public, anon;
grant execute on function public.peut_controler(text) to authenticated;

drop policy if exists "controle interne : lire photo" on storage.objects;
create policy "controle interne : lire photo" on storage.objects for select to authenticated
  using (bucket_id = 'photos-controles' and public.peut_controler((storage.foldername(name))[1]));

create or replace function public.missions_a_controler()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('reference', d.reference, 'statut', d.statut, 'rubrique_id', d.rubrique_id, 'creneau', d.creneau,
      'ville', d.ville, 'chef_prenom', (select p.prenom from public.profils p where p.id = d.cleaneur_id),
      'equipiers_prenoms', array(select p.prenom from public.profils p where p.id = any (d.equipiers) order by p.prenom),
      'pieces', (select coalesce(jsonb_agg(jsonb_build_object('nom', cp.nom, 'taches', cp.taches, 'photo_avant', cp.photo_avant, 'photo_apres', cp.photo_apres,
                   'justification', cp.justification) order by cp.ordre), '[]'::jsonb) from public.controles_pieces cp where cp.reference = d.reference),
      'controle', (select jsonb_build_object('resultat', ci.resultat, 'points', ci.points, 'commentaire', ci.commentaire, 'controle_le', ci.controle_le,
                   'controleur', (select p.prenom from public.profils p where p.id = ci.controleur_id)) from public.controles_internes ci where ci.reference = d.reference))
    order by d.creneau desc), '[]'::jsonb)
  from public.demandes d
  where d.statut in ('A_VALIDER', 'TERMINEE') and d.creneau > now() - interval '14 days' and public.peut_controler(d.reference);
$$;
revoke all on function public.missions_a_controler() from public, anon;
grant execute on function public.missions_a_controler() to authenticated;

create or replace function public.controler_mission(p_reference text, p_points jsonb, p_resultat text, p_commentaire text)
returns text language plpgsql security definer set search_path = '' as $$
declare d public.demandes;
begin
  if not public.peut_controler(p_reference) then return 'interdit'; end if;
  if p_resultat not in ('conforme', 'a_reprendre') then return 'resultat'; end if;
  select * into d from public.demandes where reference = p_reference;
  if d.statut not in ('A_VALIDER', 'TERMINEE') then return 'statut'; end if;
  insert into public.controles_internes (reference, societe_id, controleur_id, points, resultat, commentaire)
  values (p_reference, d.societe_id, auth.uid(), coalesce(p_points, '{}'::jsonb), p_resultat, nullif(left(trim(coalesce(p_commentaire, '')), 1000), ''))
  on conflict (reference) do update set controleur_id = excluded.controleur_id, points = excluded.points, resultat = excluded.resultat,
    commentaire = excluded.commentaire, controle_le = now();
  if p_resultat = 'a_reprendre' and d.societe_id <> auth.uid() then
    perform public.notifier(d.societe_id, 'cleaneur', 'info', 'info', 'Mission à reprendre',
      'Le contrôle interne d''une mission de votre équipe signale un point à reprendre : voir Mon entreprise, Qualité.', p_reference);
  end if;
  return 'ok';
end $$;
revoke all on function public.controler_mission(text, jsonb, text, text) from public, anon;
grant execute on function public.controler_mission(text, jsonb, text, text) to authenticated;

-- 6. Formation proposée par le gérant à un intervenant (depuis le tableau Qualité).
create table if not exists public.formations_proposees (
  societe_id uuid not null references public.profils(id) on delete cascade,
  membre_id uuid not null references public.profils(id) on delete cascade,
  module text not null check (length(module) <= 80),
  propose_le timestamptz not null default now(),
  primary key (societe_id, membre_id, module));
alter table public.formations_proposees enable row level security;

create or replace function public.proposer_formation(p_membre uuid, p_module text, p_titre text)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.societe_salaries s where s.societe_id = auth.uid() and s.membre_id = p_membre and s.statut = 'ACTIF') then return 'introuvable'; end if;
  if p_module !~ '^[a-z0-9_-]{1,80}$' then return 'module'; end if;
  if exists (select 1 from public.formations_proposees f where f.societe_id = auth.uid() and f.membre_id = p_membre and f.module = p_module and f.propose_le > now() - interval '7 days') then return 'deja'; end if;
  insert into public.formations_proposees (societe_id, membre_id, module) values (auth.uid(), p_membre, p_module)
  on conflict (societe_id, membre_id, module) do update set propose_le = now();
  perform public.notifier(p_membre, 'cleaneur', 'info', 'info', 'Formation proposée par votre employeur',
    'Votre employeur vous propose la formation « ' || left(coalesce(nullif(trim(p_titre), ''), p_module), 120) || ' » : retrouvez-la dans Mes formations.', null);
  return 'ok';
end $$;
revoke all on function public.proposer_formation(uuid, text, text) from public, anon;
grant execute on function public.proposer_formation(uuid, text, text) to authenticated;

create or replace function public.formations_proposees_societe()
returns table(membre_id uuid, module text, propose_le timestamptz)
language sql stable security definer set search_path = '' as $$
  select f.membre_id, f.module, f.propose_le from public.formations_proposees f where f.societe_id = auth.uid();
$$;
revoke all on function public.formations_proposees_societe() from public, anon;
grant execute on function public.formations_proposees_societe() to authenticated;

create or replace function public.mes_formations_proposees()
returns table(module text, propose_le timestamptz)
language sql stable security definer set search_path = '' as $$
  select f.module, f.propose_le from public.formations_proposees f where f.membre_id = auth.uid() order by f.propose_le desc;
$$;
revoke all on function public.mes_formations_proposees() from public, anon;
grant execute on function public.mes_formations_proposees() to authenticated;

-- 7. Stock de produits et de matériel de l'entreprise (gérant ; les chefs d'équipe peuvent signaler un article presque vide).
create table if not exists public.stock_societe (
  id uuid primary key default gen_random_uuid(),
  societe_id uuid not null references public.profils(id) on delete cascade,
  nom text not null check (length(trim(nom)) between 1 and 80),
  quantite numeric(8,1) not null default 0 check (quantite >= 0),
  seuil numeric(8,1) not null default 0 check (seuil >= 0),
  unite text check (unite is null or length(unite) <= 20),
  signale_le timestamptz,
  maj_le timestamptz not null default now());
alter table public.stock_societe enable row level security;
create index if not exists stock_societe_societe on public.stock_societe (societe_id, nom);

drop policy if exists "stock : gérant" on public.stock_societe;
create policy "stock : gérant" on public.stock_societe for all to authenticated
  using (societe_id = (select auth.uid()) and exists (select 1 from public.profils p where p.id = (select auth.uid()) and p.societe_equipe))
  with check (societe_id = (select auth.uid()) and exists (select 1 from public.profils p where p.id = (select auth.uid()) and p.societe_equipe));

create or replace function public.stock_equipe()
returns table(id uuid, nom text, bas boolean, signale_le timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id, s.nom, s.quantite <= s.seuil, s.signale_le from public.stock_societe s
  where s.societe_id = (select c.societe_id from public.societe_salaries c where c.membre_id = auth.uid() and c.statut = 'ACTIF' limit 1)
  order by s.nom;
$$;
revoke all on function public.stock_equipe() from public, anon;
grant execute on function public.stock_equipe() to authenticated;

create or replace function public.signaler_stock(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare s public.stock_societe;
begin
  select st.* into s from public.stock_societe st join public.societe_salaries c on c.societe_id = st.societe_id
   where st.id = p_id and c.membre_id = auth.uid() and c.statut = 'ACTIF';
  if not found then return 'introuvable'; end if;
  if s.signale_le > now() - interval '1 day' then return 'deja'; end if;
  update public.stock_societe set signale_le = now() where id = p_id;
  perform public.notifier(s.societe_id, 'cleaneur', 'info', 'info', 'Stock à réapprovisionner',
    'Un intervenant signale que « ' || s.nom || ' » est presque vide.', null);
  return 'ok';
end $$;
revoke all on function public.signaler_stock(uuid) from public, anon;
grant execute on function public.signaler_stock(uuid) to authenticated;
