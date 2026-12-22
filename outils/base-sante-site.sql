-- « Santé du site » (22/12/2026, demande de Michael) : l'état technique du backend, lisible depuis le back-office, sans rien
-- pouvoir modifier. Et une veille qui prévient les administrateurs dès qu'une tâche automatique ou un programme serveur échoue.
-- Rejouable sans risque.

-- 1. Lecture (administrateurs seulement) : tâches automatiques, appels aux programmes serveur, stockage, paiements.
create or replace function public.sante_site() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare r jsonb;
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  select jsonb_build_object(
    'le', now(),
    'taches', (select coalesce(jsonb_agg(t order by t->>'nom'), '[]'::jsonb) from (
      select jsonb_build_object('nom', j.jobname, 'frequence', j.schedule, 'active', j.active,
        'dernier', (select max(d.start_time) from cron.job_run_details d where d.jobid = j.jobid),
        'statut', (select d.status from cron.job_run_details d where d.jobid = j.jobid order by d.start_time desc limit 1),
        'echecs_24h', (select count(*) from cron.job_run_details d where d.jobid = j.jobid and d.status = 'failed' and d.start_time > now() - interval '24 hours'),
        'passages_24h', (select count(*) from cron.job_run_details d where d.jobid = j.jobid and d.start_time > now() - interval '24 hours'),
        'erreur', (select left(d.return_message, 200) from cron.job_run_details d where d.jobid = j.jobid and d.status = 'failed' order by d.start_time desc limit 1)) t
      from cron.job j) x),
    'appels_24h', (select coalesce(jsonb_object_agg(coalesce(h.status_code::text, 'sans_reponse'), h.n), '{}'::jsonb)
                     from (select status_code, count(*) n from net._http_response where created > now() - interval '24 hours' group by 1) h),
    'appels_erreurs', (select coalesce(jsonb_agg(jsonb_build_object('le', e.created, 'code', e.status_code, 'detail', left(coalesce(e.error_msg, e.content::text, ''), 160)) order by e.created desc), '[]'::jsonb)
                     from (select * from net._http_response where created > now() - interval '24 hours' and (status_code is null or status_code >= 400) order by created desc limit 10) e),
    'base_octets', pg_database_size(current_database()),
    'stockage', (select coalesce(jsonb_agg(jsonb_build_object('dossier', s.bucket_id, 'fichiers', s.n, 'octets', s.o) order by s.o desc), '[]'::jsonb)
                   from (select bucket_id, count(*) n, sum(coalesce((metadata ->> 'size')::bigint, 0)) o from storage.objects group by 1) s),
    'paiements_reels', coalesce((select valeur from public.infos_cleaneroo where cle = 'stripe_reel'), '') = 'oui',
    'reservations_ouvertes', public.reservations_ouvertes(),
    'alertes_7j', (select count(*) from public.notifications n where n.titre like 'Santé du site :%' and n.cree_le > now() - interval '7 days')
  ) into r;
  return r;
end $$;
revoke all on function public.sante_site() from public, anon;
grant execute on function public.sante_site() to authenticated;

-- 2. Veille (toutes les heures, à la 52e minute) : une alerte aux administrateurs si une tâche a échoué dans l'heure, si une tâche
--    fréquente ne passe plus, ou si au moins 3 appels aux programmes serveur ont échoué. Pas deux fois la même alerte en 6 h.
create or replace function public.veille_sante() returns integer
language plpgsql security definer set search_path to '' as $$
declare probleme text := ''; n int; a record; envoyees int := 0;
begin
  select string_agg(j.jobname, ', ') into probleme from cron.job j
   where exists (select 1 from cron.job_run_details d where d.jobid = j.jobid and d.status = 'failed' and d.start_time > now() - interval '1 hour');
  probleme := coalesce(probleme, '');
  select count(*) into n from net._http_response where created > now() - interval '1 hour' and (status_code is null or status_code >= 400);
  -- tâches qui tournent au moins toutes les 15 min et n'ont rien fait depuis 2 h
  select probleme || coalesce(case when probleme <> '' then ', ' else '' end || string_agg(j.jobname || ' (arrêtée)', ', '), '') into probleme
    from cron.job j where j.active and j.schedule like '*/%' and split_part(split_part(j.schedule, ' ', 1), '/', 2)::int <= 15
     and coalesce((select max(d.start_time) from cron.job_run_details d where d.jobid = j.jobid), '-infinity') < now() - interval '2 hours';
  if probleme = '' and n < 3 then return 0; end if;
  if exists (select 1 from public.notifications x where x.titre like 'Santé du site :%' and x.cree_le > now() - interval '6 hours') then return 0; end if;
  for a in select p.id from public.profils p where p.role = 'admin' loop
    perform public.notifier(a.id, 'client', 'alerte', 'urgent', 'Santé du site : un problème technique à regarder',
      left(trim(both ' ' from concat_ws(' ', case when probleme <> '' then 'Tâches automatiques : ' || probleme || '.' end,
        case when n >= 3 then n || ' appels aux programmes serveur ont échoué dans l''heure.' end,
        'Détails dans le back-office, Pilote › Santé du site.')), 400), 'sante');
    envoyees := envoyees + 1;
  end loop;
  return envoyees;
end $$;
revoke all on function public.veille_sante() from public, anon, authenticated;

select cron.unschedule('veille-sante') where exists (select 1 from cron.job where jobname = 'veille-sante');
select cron.schedule('veille-sante', '52 * * * *', 'select public.veille_sante()');
