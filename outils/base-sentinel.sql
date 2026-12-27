-- Cleaneroo Sentinel X, lot 1 (27/12/2026, Vincent : « Go lot 1 »). Plan : doc « Cleaneroo Sentinel X — phase 1 : audit et plan technique ».
-- Ce script ne modifie AUCUNE donnée existante. Il ajoute :
--  1. sentinel_audit()       : audit de sécurité de la base, en lecture seule (règles d'accès, fonctions ouvertes, stockage, comptes admin).
--  2. sentinel_connexions()  : résumé des connexions et des échecs (journal d'audit de Supabase Auth), en lecture seule.
--  3. sentinel_sauvegardes() : les sauvegardes de la nuit présentes dans le stockage privé « sauvegardes », en lecture seule.
--  4. sentinel_mesures + sentinel_mesurer() : toutes les 15 minutes, la base vérifie que cleaneroo.fr répond et relève ses en-têtes de
--     sécurité (disponibilité réelle, gardée 30 jours).
--  5. sentinel_journal : le journal des incidents de Sentinel, où l'on peut seulement AJOUTER (modifier ou effacer une ligne est refusé).
-- Tout est réservé aux administrateurs (est_admin()). Rejouable sans risque.

-- 1. Audit de la base ------------------------------------------------------------------------------------------------------------------
create or replace function public.sentinel_audit() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  return jsonb_build_object(
    'le', now(),
    -- tables publiques sans protection par ligne : lisibles par quiconque a la clé publique du site si des droits existent
    'tables_sans_rls', (select coalesce(jsonb_agg(c.relname order by c.relname), '[]') from pg_class c join pg_namespace n on n.oid = c.relnamespace
                         where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
    'tables_total', (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'),
    -- règles d'accès ouvertes à tous (visiteurs sans compte) avec une condition toujours vraie
    'regles_ouvertes', (select coalesce(jsonb_agg(jsonb_build_object('table', p.tablename, 'regle', p.policyname, 'action', p.cmd) order by p.tablename), '[]')
                         from pg_policies p where p.schemaname = 'public' and ('anon' = any(p.roles) or 'public' = any(p.roles))
                           and coalesce(p.qual, p.with_check, 'true') in ('true', '(true)') and p.cmd <> 'SELECT'),
    -- fonctions « security definer » appelables sans compte : à relire une par une (certaines sont voulues, ex. pages publiques)
    'fonctions_anon', (select coalesce(jsonb_agg(p.proname order by p.proname), '[]') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                        where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE')),
    'fonctions_definer', (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef),
    -- fonctions « security definer » sans chemin de recherche fixé (risque d'usurpation d'objets)
    'fonctions_sans_chemin', (select coalesce(jsonb_agg(p.proname order by p.proname), '[]') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                               where n.nspname = 'public' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
    'stockage_public', (select coalesce(jsonb_agg(b.id order by b.id), '[]') from storage.buckets b where b.public),
    'admins', (select count(*) from public.profils where role = 'admin'),
    'admins_double_auth', (select count(distinct f.user_id) from auth.mfa_factors f join public.profils p on p.id = f.user_id
                            where p.role = 'admin' and f.status = 'verified'),
    'secrets_coffre', (select count(*) from vault.secrets),
    'extensions', (select coalesce(jsonb_object_agg(e.extname, e.extversion), '{}') from pg_extension e where e.extname in ('pg_net', 'pg_cron', 'pgcrypto', 'supabase_vault'))
  );
end $$;
revoke all on function public.sentinel_audit() from public, anon;
grant execute on function public.sentinel_audit() to authenticated;

-- 2. Connexions (journal d'audit de Supabase Auth, gardé par Supabase) -----------------------------------------------------------------
create or replace function public.sentinel_connexions() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  return jsonb_build_object(
    'le', now(),
    'par_action_24h', (select coalesce(jsonb_object_agg(a, n), '{}') from (select e.payload ->> 'action' a, count(*) n from auth.audit_log_entries e
                         where e.created_at > now() - interval '24 hours' group by 1) x),
    'par_action_7j', (select coalesce(jsonb_object_agg(a, n), '{}') from (select e.payload ->> 'action' a, count(*) n from auth.audit_log_entries e
                         where e.created_at > now() - interval '7 days' group by 1) x),
    'par_jour', (select coalesce(jsonb_agg(jsonb_build_object('jour', j, 'connexions', c, 'echecs', f) order by j), '[]') from (
                   select (e.created_at at time zone 'Europe/Paris')::date j, count(*) filter (where e.payload ->> 'action' = 'login') c,
                          count(*) filter (where e.payload ->> 'action' in ('user_repeated_signup', 'user_recovery_requested') or e.payload ->> 'action' like '%fail%') f
                     from auth.audit_log_entries e where e.created_at > now() - interval '14 days' group by 1) x),
    'derniers', (select coalesce(jsonb_agg(jsonb_build_object('le', e.created_at, 'action', e.payload ->> 'action', 'compte', e.payload ->> 'actor_username',
                   'adresse', e.ip_address) order by e.created_at desc), '[]')
                   from (select * from auth.audit_log_entries order by created_at desc limit 25) e),
    'conservation', (select min(created_at) from auth.audit_log_entries)
  );
end $$;
revoke all on function public.sentinel_connexions() from public, anon;
grant execute on function public.sentinel_connexions() to authenticated;

-- 3. Sauvegardes présentes (stockage privé « sauvegardes », rangé par date) ------------------------------------------------------------
create or replace function public.sentinel_sauvegardes() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('date', d, 'fichiers', n, 'octets', o, 'sommaire', s) order by d desc), '[]') from (
    select split_part(name, '/', 1) d, count(*) n, sum(coalesce((metadata ->> 'size')::bigint, 0)) o, bool_or(name like '%sommaire%') s
      from storage.objects where bucket_id = 'sauvegardes' group by 1) x);
end $$;
revoke all on function public.sentinel_sauvegardes() from public, anon;
grant execute on function public.sentinel_sauvegardes() to authenticated;

-- 4. Disponibilité et en-têtes du site, mesurés par la base toutes les 15 minutes -------------------------------------------------------
create table if not exists public.sentinel_mesures (
  id bigint generated always as identity primary key,
  le timestamptz not null default now(),
  requete bigint,                 -- numéro de l'appel (pg_net), le temps que la réponse arrive
  code int, entetes jsonb, erreur text, recu_le timestamptz
);
alter table public.sentinel_mesures enable row level security;
drop policy if exists sentinel_mesures_admin on public.sentinel_mesures;
create policy sentinel_mesures_admin on public.sentinel_mesures for select using (public.est_admin());

create or replace function public.sentinel_mesurer() returns void
language plpgsql security definer set search_path to '' as $$
begin
  -- relever les réponses des mesures précédentes
  update public.sentinel_mesures m set code = r.status_code, entetes = r.headers, erreur = r.error_msg, recu_le = r.created
    from net._http_response r where m.requete = r.id and m.recu_le is null;
  -- une mesure sans réponse après 10 minutes = site injoignable
  update public.sentinel_mesures set erreur = coalesce(erreur, 'pas de réponse'), recu_le = now()
   where recu_le is null and le < now() - interval '10 minutes';
  insert into public.sentinel_mesures (requete)
  values (net.http_get(url := 'https://cleaneroo.fr/?sentinel=' || extract(epoch from now())::bigint, timeout_milliseconds := 15000));
  delete from public.sentinel_mesures where le < now() - interval '30 days';
end $$;
revoke all on function public.sentinel_mesurer() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'sentinel-mesures';
select cron.schedule('sentinel-mesures', '*/15 * * * *', 'select public.sentinel_mesurer()');

create or replace function public.sentinel_disponibilite() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  return jsonb_build_object(
    'derniere', (select jsonb_build_object('le', le, 'code', code, 'erreur', erreur, 'entetes', entetes) from public.sentinel_mesures
                  where recu_le is not null order by le desc limit 1),
    'mesures_24h', (select count(*) from public.sentinel_mesures where recu_le is not null and le > now() - interval '24 hours'),
    'ok_24h', (select count(*) from public.sentinel_mesures where code between 200 and 399 and le > now() - interval '24 hours'),
    'mesures_30j', (select count(*) from public.sentinel_mesures where recu_le is not null),
    'ok_30j', (select count(*) from public.sentinel_mesures where code between 200 and 399),
    'pannes', (select coalesce(jsonb_agg(jsonb_build_object('le', le, 'code', code, 'erreur', erreur) order by le desc), '[]') from (
                select * from public.sentinel_mesures where recu_le is not null and not coalesce(code between 200 and 399, false) order by le desc limit 10) x),
    'par_heure', (select coalesce(jsonb_agg(jsonb_build_object('h', h, 'ok', o, 'n', n) order by h), '[]') from (
                   select date_trunc('hour', le) h, count(*) filter (where code between 200 and 399) o, count(*) n from public.sentinel_mesures
                    where recu_le is not null and le > now() - interval '48 hours' group by 1) x)
  );
end $$;
revoke all on function public.sentinel_disponibilite() from public, anon;
grant execute on function public.sentinel_disponibilite() to authenticated;

-- 5. Journal des incidents : ajout seul -------------------------------------------------------------------------------------------------
create table if not exists public.sentinel_journal (
  id bigint generated always as identity primary key,
  le timestamptz not null default now(),
  agent text not null, niveau text not null check (niveau in ('info', 'attention', 'critique')),
  titre text not null check (length(titre) <= 200), detail text check (length(detail) <= 4000),
  par uuid default auth.uid()
);
alter table public.sentinel_journal enable row level security;
drop policy if exists sentinel_journal_lire on public.sentinel_journal;
create policy sentinel_journal_lire on public.sentinel_journal for select using (public.est_admin());
-- aucune règle d'ajout, de modification ni d'effacement : on n'ajoute que par sentinel_noter(), et jamais on ne change le passé
create or replace function public.sentinel_journal_fige() returns trigger language plpgsql as $$
begin raise exception 'Le journal de Sentinel ne se modifie pas et ne s''efface pas.'; end $$;
drop trigger if exists sentinel_journal_fige on public.sentinel_journal;
create trigger sentinel_journal_fige before update or delete on public.sentinel_journal for each row execute function public.sentinel_journal_fige();

create or replace function public.sentinel_noter(p_agent text, p_niveau text, p_titre text, p_detail text default null) returns bigint
language plpgsql security definer set search_path to '' as $$
declare n bigint;
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  insert into public.sentinel_journal (agent, niveau, titre, detail) values (left(p_agent, 40), p_niveau, left(p_titre, 200), left(p_detail, 4000)) returning id into n;
  return n;
end $$;
revoke all on function public.sentinel_noter(text, text, text, text) from public, anon;
grant execute on function public.sentinel_noter(text, text, text, text) to authenticated;

-- Contrôle : tout doit être « true ».
select to_regprocedure('public.sentinel_audit()') is not null as audit,
       to_regprocedure('public.sentinel_connexions()') is not null as connexions,
       to_regprocedure('public.sentinel_sauvegardes()') is not null as sauvegardes,
       exists (select 1 from cron.job where jobname = 'sentinel-mesures') as mesures,
       exists (select 1 from pg_trigger where tgname = 'sentinel_journal_fige') as journal_fige;
