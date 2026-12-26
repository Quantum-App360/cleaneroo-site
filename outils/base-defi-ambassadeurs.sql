-- Défi Ambassadeurs (26/12/2026, Michael : « se servir des inscrits pour accélérer les inscriptions »).
-- 1. Classement de la semaine par territoire, anonyme : chaque Cleaner voit son rang et le nombre d'inscriptions des premiers, jamais de nom.
-- 2. Une seule relance, 10 jours après l'e-mail Ambassadeur, pour ceux qui n'ont encore fait venir personne (Michael : « pas trop harcelant »).
-- 3. Envois par paquets de 8 toutes les 15 minutes : le service d'e-mails refuse plus de 10 envois par seconde (16 e-mails perdus le 26/12).
-- Migration : defi_ambassadeurs_2612.

create table if not exists public.relances_ambassadeur (profil_id uuid primary key references public.profils(id) on delete cascade, envoye_le timestamptz not null default now());
alter table public.relances_ambassadeur enable row level security;

-- Classement de la semaine (7 derniers jours) dans le territoire du Cleaner connecté.
create or replace function public.classement_ambassadeurs()
returns jsonb language sql stable security definer set search_path = '' as $$
  with moi as (select p.id, public.territoire_recrutement(p.code_postal) t from public.profils p where p.id = auth.uid() and 'cleaneur' = any (coalesce(p.statuts, '{}'))),
  c as (select x.parrain_id, count(*)::int n from public.parrainages x join public.profils pp on pp.id = x.parrain_id
         where x.type = 'cleaneur' and x.statut <> 'refuse' and x.cree_le > now() - interval '7 days'
           and public.territoire_recrutement(pp.code_postal) is not distinct from (select t from moi) group by 1),
  r as (select parrain_id, n, rank() over (order by n desc) rang from c)
  select case when (select id from moi) is null then null else jsonb_build_object(
    'territoire', (select t from moi),
    'podium', coalesce((select jsonb_agg(jsonb_build_object('rang', rang, 'n', n, 'moi', parrain_id = (select id from moi)) order by rang, n desc) from (select * from r order by rang limit 5) z), '[]'::jsonb),
    'mon_rang', (select rang from r where parrain_id = (select id from moi)),
    'mes_inscrits', coalesce((select n from r where parrain_id = (select id from moi)), 0),
    'participants', (select count(*) from r)) end;
$$;
revoke all on function public.classement_ambassadeurs() from public, anon;
grant execute on function public.classement_ambassadeurs() to authenticated;

-- Une seule relance, 10 jours après l'invitation, si personne n'est encore venu par le lien. 8 par passage au plus.
create or replace function public.relancer_ambassadeurs()
returns integer language plpgsql security definer set search_path = '' as $$
declare x record; n integer := 0; lien text;
begin
  if coalesce((select valeur from public.infos_cleaneroo where cle = 'ambassadeur_emails'), 'non') <> 'oui' then return 0; end if;
  for x in select p.id, p.code_parrainage, p.code_postal from public.invitations_ambassadeur i join public.profils p on p.id = i.profil_id
            where i.envoye_le < now() - interval '10 days' and p.banni_le is null and p.code_parrainage is not null and coalesce(p.notif_email, true)
              and not exists (select 1 from public.parrainages y where y.parrain_id = p.id and y.type = 'cleaneur')
              and not exists (select 1 from public.relances_ambassadeur r where r.profil_id = p.id)
            order by i.envoye_le limit 8 loop
    begin
      insert into public.relances_ambassadeur (profil_id) values (x.id);
      lien := case when public.territoire_om(trim(x.code_postal)) is not null then 'https://cleaneroo.fr/recrutement-' || public.territoire_recrutement(x.code_postal) || '/?parrain=' else 'https://cleaneroo.fr/cleaneur/?parrain=' end || x.code_parrainage;
      perform public.notifier(x.id, 'cleaneur', 'info', 'info', 'Créons ensemble le réseau Cleaneroo : votre lien vous attend',
        'Il suffit d''une seule personne : quand le dossier d''un indépendant venu par votre lien est validé, vous gagnez chacun une mission sans commission.' || E'\n\n'
        || 'Votre lien personnel : ' || lien || E'\n\n'
        || 'Le classement de la semaine de votre territoire est dans votre espace Ambassadeur. C''est notre seul rappel : rien n''est obligatoire.', null);
      n := n + 1;
    exception when others then null;
    end;
  end loop;
  return n;
end $$;
revoke all on function public.relancer_ambassadeurs() from public, anon, authenticated;

-- E-mail Ambassadeur : 8 par passage au plus (40 par jour inchangé), toutes les 15 minutes de 9 h à 12 h.
create or replace function public.envoyer_invitations_ambassadeur()
returns integer language plpgsql security definer set search_path = '' as $$
declare c uuid; t jsonb; n integer := 0; reste integer;
begin
  if coalesce((select valeur from public.infos_cleaneroo where cle = 'ambassadeur_emails'), 'non') <> 'oui' then return 0; end if;
  reste := least(8, 40 - (select count(*) from public.invitations_ambassadeur where envoye_le > now() - interval '20 hours'));
  if reste <= 0 then return 0; end if;
  for c in select x from public.a_inviter_ambassadeur() x limit reste loop
    begin
      t := public.texte_invitation_ambassadeur(c);
      if t is null then continue; end if;
      insert into public.invitations_ambassadeur (profil_id) values (c) on conflict do nothing;
      if not found then continue; end if;
      perform public.notifier(c, 'cleaneur', 'info', 'info', t ->> 'titre', t ->> 'texte', null);
      n := n + 1;
    exception when others then null;
    end;
  end loop;
  return n;
end $$;

select cron.unschedule(jobid) from cron.job where jobname in ('invitations-ambassadeur', 'relances-ambassadeur');
select cron.schedule('invitations-ambassadeur', '*/15 9-11 * * *', 'select public.envoyer_invitations_ambassadeur()');
select cron.schedule('relances-ambassadeur', '7,22,37,52 10-11 * * *', 'select public.relancer_ambassadeurs()');
