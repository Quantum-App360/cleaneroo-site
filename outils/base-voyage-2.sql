-- Mode Voyage, étapes 2 et 3 (19/12/2026) : renforts de saison, Cleaners de passage, demande par zone, voyages passés.
-- Appliqué le 24/12/2026 (migration voyage_partie_2).
-- Tant qu'il n'est pas appliqué, le site cache simplement ces parties (appels en erreur = rien d'affiché).
create table if not exists public.renforts_saison (
  id uuid primary key default gen_random_uuid(),
  demandeur_id uuid not null references public.profils(id) on delete cascade,
  titre text not null check (char_length(titre) between 3 and 120),
  ville text not null, code_postal text not null, lat double precision, lon double precision,
  debut date not null, fin date not null, nb_cleaners smallint not null default 1 check (nb_cleaners between 1 and 30),
  details text check (char_length(details) <= 800),
  statut text not null default 'OUVERT' check (statut in ('OUVERT', 'COMPLET', 'CLOS')),
  cree_le timestamptz not null default now(),
  check (fin >= debut), check (fin - debut <= 200));
alter table public.renforts_saison enable row level security;
drop policy if exists renforts_lire on public.renforts_saison;
create policy renforts_lire on public.renforts_saison for select using (demandeur_id = auth.uid() or public.est_admin() or (statut = 'OUVERT' and fin >= current_date and public.cleaneur_actif()));
drop policy if exists renforts_creer on public.renforts_saison;
create policy renforts_creer on public.renforts_saison for insert with check (demandeur_id = auth.uid() and debut >= current_date);
drop policy if exists renforts_modifier on public.renforts_saison;
create policy renforts_modifier on public.renforts_saison for update using (demandeur_id = auth.uid()) with check (demandeur_id = auth.uid());
drop policy if exists renforts_supprimer on public.renforts_saison;
create policy renforts_supprimer on public.renforts_saison for delete using (demandeur_id = auth.uid());

create table if not exists public.reponses_renfort (
  id uuid primary key default gen_random_uuid(),
  renfort_id uuid not null references public.renforts_saison(id) on delete cascade,
  cleaneur_id uuid not null references public.profils(id) on delete cascade,
  message text check (char_length(message) <= 500),
  statut text not null default 'PROPOSE' check (statut in ('PROPOSE', 'RETENU', 'DECLINE')),
  cree_le timestamptz not null default now(),
  unique (renfort_id, cleaneur_id));
alter table public.reponses_renfort enable row level security;
drop policy if exists reponses_lire on public.reponses_renfort;
create policy reponses_lire on public.reponses_renfort for select using (cleaneur_id = auth.uid() or public.est_admin()
  or exists (select 1 from public.renforts_saison r where r.id = renfort_id and r.demandeur_id = auth.uid()));

create or replace function public.proposer_renfort(p_renfort uuid, p_message text default null) returns text
language plpgsql security definer set search_path to '' as $$
declare r public.renforts_saison;
begin
  if auth.uid() is null then return 'connexion'; end if;
  if not public.cleaneur_actif() then return 'dossier'; end if;
  select * into r from public.renforts_saison where id = p_renfort and statut = 'OUVERT' and fin >= current_date;
  if r.id is null then return 'clos'; end if;
  insert into public.reponses_renfort (renfort_id, cleaneur_id, message) values (p_renfort, auth.uid(), left(nullif(trim(p_message), ''), 500))
    on conflict (renfort_id, cleaneur_id) do update set message = excluded.message, statut = 'PROPOSE';
  perform public.notifier(r.demandeur_id, 'client', 'info', 'standard', 'Un Cleaner répond à votre renfort de saison',
    'Un Cleaner vérifié propose ses services pour « ' || left(r.titre, 80) || ' ». Retrouvez sa réponse dans votre espace.', null);
  return 'ok';
end $$;

create or replace function public.decider_renfort(p_reponse uuid, p_retenu boolean) returns text
language plpgsql security definer set search_path to '' as $$
declare x public.reponses_renfort; r public.renforts_saison;
begin
  select * into x from public.reponses_renfort where id = p_reponse;
  select * into r from public.renforts_saison where id = x.renfort_id and demandeur_id = auth.uid();
  if r.id is null then return 'introuvable'; end if;
  update public.reponses_renfort set statut = case when p_retenu then 'RETENU' else 'DECLINE' end where id = p_reponse;
  if p_retenu then
    perform public.notifier(x.cleaneur_id, 'cleaneur', 'info', 'important', 'Vous êtes retenu pour un renfort de saison',
      left('« ' || r.titre || ' » à ' || r.ville || ', du ' || to_char(r.debut, 'DD/MM') || ' au ' || to_char(r.fin, 'DD/MM') || '. Les missions vous seront proposées sur Cleaneroo.', 400), null);
    if (select count(*) from public.reponses_renfort where renfort_id = r.id and statut = 'RETENU') >= r.nb_cleaners then
      update public.renforts_saison set statut = 'COMPLET' where id = r.id; end if;
  end if;
  return 'ok';
end $$;

create or replace function public.reponses_mes_renforts() returns table(id uuid, renfort_id uuid, prenom text, initiale text, message text, statut text, cree_le timestamptz, missions_faites bigint)
language sql stable security definer set search_path to '' as $$
  select x.id, x.renfort_id, p.prenom, left(coalesce(p.nom, ''), 1), x.message, x.statut, x.cree_le,
    (select count(*) from public.demandes d where d.cleaneur_id = x.cleaneur_id and d.statut = 'TERMINEE')
  from public.reponses_renfort x join public.renforts_saison r on r.id = x.renfort_id join public.profils p on p.id = x.cleaneur_id
  where r.demandeur_id = auth.uid() order by x.cree_le desc;
$$;

create or replace function public.cleaneurs_de_passage(p_lat double precision, p_lon double precision, p_km integer default 30)
returns table(prenom text, initiale text, ville text, debut date, fin date, missions_faites bigint)
language sql stable security definer set search_path to '' as $$
  select p.prenom, left(coalesce(p.nom, ''), 1), v.ville, v.debut, v.fin,
    (select count(*) from public.demandes d where d.cleaneur_id = v.cleaneur_id and d.statut = 'TERMINEE')
  from public.voyages_cleaneur v join public.profils p on p.id = v.cleaneur_id
  where v.fin >= current_date and v.debut <= current_date + 60 and p.banni_le is null and p.dossier = 'VALIDE'
    and v.lat is not null and public.km_entre(v.lat, v.lon, p_lat, p_lon) <= least(greatest(p_km, 5), 80)
  order by v.debut limit 12;
$$;

create or replace function public.demande_par_zone() returns table(zone text, missions bigint, cleaners bigint)
language sql stable security definer set search_path to '' as $$
  with m as (select case when left(code_postal, 2) = '97' then left(code_postal, 3) else left(code_postal, 2) end z, count(*) n
             from public.demandes where statut = 'PUBLIEE' and cleaneur_id is null and (creneau is null or creneau >= now()) and code_postal ~ '^\d{5}$' group by 1),
       c as (select case when left(code_postal, 2) = '97' then left(code_postal, 3) else left(code_postal, 2) end z, count(*) n
             from public.profils where dossier = 'VALIDE' and banni_le is null and 'cleaneur' = any (statuts) and code_postal ~ '^\d{5}$' group by 1)
  select m.z, m.n, coalesce(c.n, 0) from m left join c on c.z = m.z
  where public.cleaneur_actif() or public.est_admin()
  order by (m.n::numeric / (coalesce(c.n, 0) + 1)) desc limit 15;
$$;

create or replace function public.mes_voyages_tous() returns setof public.voyages_cleaneur
language sql stable security definer set search_path to '' as $$
  select * from public.voyages_cleaneur where cleaneur_id = auth.uid() order by debut desc limit 100;
$$;

grant execute on function public.proposer_renfort(uuid, text), public.decider_renfort(uuid, boolean), public.reponses_mes_renforts(),
  public.cleaneurs_de_passage(double precision, double precision, integer), public.demande_par_zone(), public.mes_voyages_tous() to authenticated;
grant execute on function public.cleaneurs_de_passage(double precision, double precision, integer) to anon;

-- Conservation (24/12/2026, décision de Michael) : renforts effacés 1 an après leur fin, avec les réponses (appliqué : purge_renforts_2412).
create or replace function public.purge_renforts() returns integer
language plpgsql security definer set search_path to '' as $$
declare n integer;
begin
  delete from public.renforts_saison where fin < current_date - interval '1 year';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.purge_renforts() from public, anon, authenticated;
select cron.schedule('purge-renforts', '31 2 * * *', 'select public.purge_renforts()');
