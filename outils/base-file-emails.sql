-- File d'attente des e-mails de notification (27/12/2026, alerte « Santé du site : 25 appels ont échoué » après l'envoi des messages
-- Ambassadeur à 48 Cleaners d'un coup : Resend refuse plus de 10 e-mails par seconde, 25 e-mails sont partis en erreur 429).
-- Cause : chaque notification déclenchait son e-mail tout de suite (déclencheur email_notification) ; un envoi en masse les lançait
-- tous dans la même seconde. La leçon « emails-par-paquets » existait, mais elle dépendait de chaque envoi : elle est maintenant dans la base.
-- 1. email_notification ne poste plus l'e-mail : il le met dans emails_file.
-- 2. envoyer_file_emails() (cron « file-emails », chaque minute) : 8 e-mails au plus par passage, jamais plus de 10 par seconde,
--    et relance les e-mails refusés (429, panne, délai dépassé) jusqu'à 5 fois ; quota du jour atteint : nouvel essai le lendemain.
-- 3. veille_sante : une tâche qui ne tourne qu'à certaines heures (ex. 9 h-11 h) n'est plus signalée « arrêtée » la nuit.

create table if not exists public.emails_file (
  id bigserial primary key,
  corps jsonb not null,
  cree_le timestamptz not null default now(),
  prochain_essai timestamptz not null default now(),
  essais int not null default 0,
  requete bigint,
  statut text not null default 'en_attente' check (statut in ('en_attente', 'parti', 'envoye', 'abandon')),
  erreur text);
create index if not exists emails_file_attente on public.emails_file (statut, prochain_essai);
alter table public.emails_file enable row level security;
drop policy if exists "emails file : admin lit" on public.emails_file;
create policy "emails file : admin lit" on public.emails_file for select using ((select public.est_admin()));

create or replace function public.mettre_email_en_file(p_corps jsonb) returns void
language sql security definer set search_path = public as $$
  insert into public.emails_file (corps) values (p_corps);
$$;
revoke all on function public.mettre_email_en_file(jsonb) from public, anon, authenticated;

-- Le déclencheur garde tout son contenu (texte, mise en page, lien) : seul l'envoi immédiat devient une mise en file.
do $$
declare d text := pg_get_functiondef('public.email_notification'::regproc);
  ancien text := 'perform net.http_post(
    timeout_milliseconds := 20000, url := ''https://api.resend.com/emails'',
    headers := jsonb_build_object(''Authorization'', ''Bearer '' || cle, ''Content-Type'', ''application/json''),
    body := ';
begin
  if position(ancien in d) = 0 then
    if position('mettre_email_en_file' in d) > 0 then return; end if;
    raise exception 'email_notification a changé : mise en file non appliquée';
  end if;
  execute replace(d, ancien, 'perform public.mettre_email_en_file(');
end $$;

create or replace function public.envoyer_file_emails() returns int
language plpgsql security definer set search_path = public as $$
declare cle text; e record; r record; n int := 0;
begin
  -- Résultat des envois du passage précédent.
  for e in select f.id, f.requete, f.essais from public.emails_file f where f.statut = 'parti' and f.requete is not null loop
    select status_code, coalesce(content, error_msg) txt, timed_out into r from net._http_response where id = e.requete;
    if not found then
      if (select cree_le from public.emails_file where id = e.id) < now() - interval '1 day' then update public.emails_file set statut = 'envoye' where id = e.id; end if;
      continue;
    end if;
    if r.status_code between 200 and 299 then
      update public.emails_file set statut = 'envoye', erreur = null where id = e.id;
    elsif r.status_code in (400, 401, 403, 422) then
      update public.emails_file set statut = 'abandon', erreur = left(r.txt, 300) where id = e.id;
    elsif e.essais >= 5 then
      update public.emails_file set statut = 'abandon', erreur = left(r.txt, 300) where id = e.id;
    else
      update public.emails_file set statut = 'en_attente', requete = null, erreur = left(r.txt, 300),
        prochain_essai = case when coalesce(r.txt, '') ilike '%daily%' or coalesce(r.txt, '') ilike '%quota%'
                              then date_trunc('day', now()) + interval '1 day 6 hours' else now() + interval '2 minutes' end
       where id = e.id;
    end if;
  end loop;
  select decrypted_secret into cle from vault.decrypted_secrets where name = 'resend_cle' limit 1;
  if cle is null or cle = '' then return 0; end if;
  -- 8 au plus : Resend accepte 10 envois par seconde.
  for e in select id, corps from public.emails_file where statut = 'en_attente' and prochain_essai <= now() order by id limit 8 for update skip locked loop
    update public.emails_file set statut = 'parti', essais = essais + 1,
      requete = net.http_post(timeout_milliseconds := 20000, url := 'https://api.resend.com/emails',
        headers := jsonb_build_object('Authorization', 'Bearer ' || cle, 'Content-Type', 'application/json'), body := e.corps)
     where id = e.id;
    n := n + 1;
  end loop;
  delete from public.emails_file where statut in ('envoye', 'abandon') and cree_le < now() - interval '30 days';
  return n;
end $$;
revoke all on function public.envoyer_file_emails() from public, anon, authenticated;

select cron.unschedule('file-emails') where exists (select 1 from cron.job where jobname = 'file-emails');
select cron.schedule('file-emails', '* * * * *', $$select public.envoyer_file_emails()$$);

-- Santé : « arrêtée » seulement pour une tâche censée tourner toute la journée (champ heure = *).
do $$
declare d text := pg_get_functiondef('public.veille_sante'::regproc);
  ancien text := 'where j.active and j.schedule like ''*/%'' and';
begin
  if position(ancien in d) = 0 then
    if position('split_part(j.schedule, '' '', 2) = ''*''' in d) > 0 then return; end if;
    raise exception 'veille_sante a changé : correctif non appliqué';
  end if;
  execute replace(d, ancien, 'where j.active and j.schedule like ''*/%'' and split_part(j.schedule, '' '', 2) = ''*'' and');
end $$;
