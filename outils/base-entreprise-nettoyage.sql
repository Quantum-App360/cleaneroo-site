-- Espace « Entreprise de nettoyage » (24/12/2026, Michael : « un espace vraiment pro »), en plus de base-societe-equipe.sql.
-- Appliqué le 24/12/2026 à 18 h 30 (migration entreprise_nettoyage_2412).
-- 1. Absences des intervenants (congés, absences) : le gérant les note ; les missions concernées sont signalées et un
--    remplaçant est proposé. Aucun motif de santé n'est demandé ni gardé (seulement « congé » ou « absence »).
-- 2. Intervenant habituel d'un client : le dernier intervenant de la société chez ce client, proposé en premier.
-- 3. Le salarié voit ses propres absences ; il ne voit jamais celles des autres.

create table if not exists public.absences_salaries (
  id uuid primary key default gen_random_uuid(),
  societe_id uuid not null references public.profils(id) on delete cascade,
  membre_id uuid not null references public.profils(id) on delete cascade,
  debut date not null,
  fin date not null,
  type text not null default 'conge' check (type in ('conge', 'absence')),
  cree_le timestamptz not null default now(),
  check (fin >= debut), check (fin - debut <= 366)
);
create index if not exists absences_salaries_societe on public.absences_salaries (societe_id, fin);
alter table public.absences_salaries enable row level security;
revoke all on public.absences_salaries from anon;
drop policy if exists absences_lire on public.absences_salaries;
create policy absences_lire on public.absences_salaries for select to authenticated using (societe_id = auth.uid() or membre_id = auth.uid() or public.est_admin());
grant select on public.absences_salaries to authenticated;

create or replace function public.noter_absence(p_membre uuid, p_debut date, p_fin date, p_type text default 'conge') returns text
language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from public.profils where id = auth.uid() and societe_equipe) then return 'societe'; end if;
  if p_membre is distinct from auth.uid() and not public.membre_actif_de(auth.uid(), p_membre) then return 'membre'; end if;
  if p_debut is null or p_fin is null or p_fin < p_debut or p_fin - p_debut > 366 then return 'dates'; end if;
  if p_fin < current_date then return 'passe'; end if;
  insert into public.absences_salaries (societe_id, membre_id, debut, fin, type)
  values (auth.uid(), p_membre, p_debut, p_fin, case when p_type = 'absence' then 'absence' else 'conge' end);
  return 'ok';
end $$;

create or replace function public.supprimer_absence(p_id uuid) returns text
language plpgsql security definer set search_path to '' as $$
begin
  delete from public.absences_salaries where id = p_id and societe_id = auth.uid();
  return case when found then 'ok' else 'introuvable' end;
end $$;

-- Intervenant habituel : pour chaque mission de la société, le dernier chef d'équipe (de la société) venu chez le même client.
create or replace function public.habitues_societe() returns table(reference text, membre_id uuid, fois integer)
language sql stable security definer set search_path to '' as $$
  select d.reference, h.cleaneur_id, h.fois::int
    from public.demandes d
    cross join lateral (
      select p.cleaneur_id, count(*) over (partition by p.cleaneur_id) as fois
        from public.demandes p
       where p.societe_id = auth.uid() and p.client_id = d.client_id and p.id <> d.id
         and p.statut in ('TERMINEE', 'A_VALIDER') and p.cleaneur_id is not null
       order by p.creneau desc nulls last limit 1) h
   where d.client_id is not null and (d.societe_id = auth.uid() or (d.cleaneur_id = auth.uid() and d.societe_id is null))
     and d.statut in ('CONFIRMEE', 'EN_ROUTE', 'SUR_PLACE', 'EN_COURS')
     and exists (select 1 from public.profils me where me.id = auth.uid() and me.societe_equipe) $$;

revoke all on function public.noter_absence(uuid, date, date, text) from public, anon;
revoke all on function public.supprimer_absence(uuid) from public, anon;
revoke all on function public.habitues_societe() from public, anon;
grant execute on function public.noter_absence(uuid, date, date, text) to authenticated;
grant execute on function public.supprimer_absence(uuid) to authenticated;
grant execute on function public.habitues_societe() to authenticated;

-- Effacement : une absence passée depuis plus d'un an n'est plus utile (planning et remplacements).
create or replace function public.purge_absences() returns integer
language plpgsql security definer set search_path to '' as $$
declare n integer;
begin
  delete from public.absences_salaries where fin < current_date - interval '1 year';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.purge_absences() from public, anon, authenticated;
select cron.schedule('purge-absences', '33 2 * * *', 'select public.purge_absences()');
