-- Jauge d'ouverture du secteur et alerte « secteur prêt » (26/12/2026, Michael : « Ok allons-y », idées n°1 et n°8).
-- Secteur = département, ou territoire d'outre-mer (secteur_code_postal : 971, 972, 973, 974, 976, 977 Saint-Barth, 978 Saint-Martin).
-- 1. jauge_secteur(cp) : uniquement des nombres (aucun nom), lisible par tout le monde : Cleaners inscrits, en vérification, vérifiés,
--    et personnes qui attendent un Cleaner (clients, demandes en attente, pré-inscriptions). Affichée dans l'espace Cleaner et client.
-- 2. alerter_secteurs_prets() : chaque matin, e-mail à l'équipe quand un secteur remplit la règle de la carte d'ouverture
--    (au moins 1 Cleaner vérifié, et 1 Cleaner vérifié pour 5 personnes qui attendent). Une fois par secteur et par 30 jours.
--    L'ouverture des réservations reste une décision de Michael ou de Vincent : l'e-mail ne déclenche rien.

create or replace function public.jauge_secteur(p_cp text) returns jsonb
language sql stable security definer set search_path = public as $$
  with s as (select public.secteur_code_postal(p_cp) sec),
  equipe as (select p.id from public.profils p where p.role = 'admin' or coalesce(p.compte_test, false)),
  c as (select p.dossier, exists (select 1 from public.documents_cleaneur d where d.cleaneur_id = p.id and d.statut = 'A_VERIFIER') piece
          from public.profils p, s
         where s.sec is not null and public.secteur_code_postal(p.code_postal) = s.sec
           and (p.role = 'cleaneur' or 'cleaneur' = any (p.statuts)) and p.banni_le is null
           and p.id not in (select id from equipe)),
  a as (select count(*) n from (
          select coalesce(lower(a.email), a.client_id::text, a.id::text) k from public.attente_secteur a, s
           where s.sec is not null and a.reprise_le is null and public.secteur_code_postal(a.code_postal) = s.sec
             and (a.client_id is null or a.client_id not in (select id from equipe))
          union
          select p.id::text from public.profils p, s
           where s.sec is not null and public.secteur_code_postal(p.code_postal) = s.sec and p.role <> 'admin'
             and not coalesce(p.compte_test, false) and not ('cleaneur' = any (p.statuts)) and p.role <> 'cleaneur'
             and coalesce(p.espace, '') <> 'salarie_cesu'
          union
          select coalesce(lower(i.email), i.id::text) from public.inscriptions i, s
           where s.sec is not null and i.type <> 'cleaneur' and public.secteur_code_postal(i.code_postal) = s.sec) x)
  select case when (select sec from s) is null then null else jsonb_build_object(
    'secteur', (select sec from s),
    'inscrits', (select count(*) from c),
    'en_verification', (select count(*) from c where dossier is distinct from 'VALIDE' and (dossier = 'A_VERIFIER' or piece)),
    'verifies', (select count(*) from c where dossier = 'VALIDE'),
    'attente', (select n from a)) end;
$$;
grant execute on function public.jauge_secteur(text) to anon, authenticated;

create table if not exists public.alertes_secteur_pret (
  secteur text primary key,
  prevenu_le timestamptz not null default now(),
  verifies int, attente int);
alter table public.alertes_secteur_pret enable row level security;
drop policy if exists "alertes secteur : admin" on public.alertes_secteur_pret;
create policy "alertes secteur : admin" on public.alertes_secteur_pret for select using ((select public.est_admin()));

/** Règle de la carte d'ouverture (gestion-ouverture-villes.js, PAR_CLEANER = 5). */
create or replace function public.secteur_pret(j jsonb) returns boolean language sql immutable as $$
  select coalesce((j->>'verifies')::int, 0) >= 1 and coalesce((j->>'attente')::int, 0) >= 1
     and (j->>'verifies')::int * 5 >= (j->>'attente')::int;
$$;

create or replace function public.alerter_secteurs_prets() returns int
language plpgsql security definer set search_path = public as $$
declare r record; j jsonb; n int := 0; liste text := '';
begin
  for r in select distinct public.secteur_code_postal(cp) sec, min(cp) cp from (
             select code_postal cp from public.profils where code_postal is not null
             union all select code_postal from public.attente_secteur where reprise_le is null and code_postal is not null) t
           where public.secteur_code_postal(cp) is not null group by 1 loop
    j := public.jauge_secteur(r.cp);
    if public.secteur_pret(j) and not exists (select 1 from public.alertes_secteur_pret a where a.secteur = r.sec and a.prevenu_le > now() - interval '30 days') then
      insert into public.alertes_secteur_pret (secteur, prevenu_le, verifies, attente) values (r.sec, now(), (j->>'verifies')::int, (j->>'attente')::int)
        on conflict (secteur) do update set prevenu_le = now(), verifies = excluded.verifies, attente = excluded.attente;
      liste := liste || case when n > 0 then ' ; ' else '' end || 'secteur ' || r.sec || ' : ' || (j->>'verifies') || ' Cleaner(s) vérifié(s) pour ' || (j->>'attente') || ' personne(s) qui attendent';
      n := n + 1;
    end if;
  end loop;
  if n > 0 then
    perform public.email_equipe(case when n = 1 then 'Un secteur est prêt à ouvrir' else n || ' secteurs sont prêts à ouvrir' end,
      liste || '. Règle de la carte d''ouverture : au moins 1 Cleaner vérifié pour 5 personnes qui attendent. Rien ne s''ouvre tout seul : '
            || 'à vous (Michael ou Vincent) de décider d''ouvrir les réservations dans « Ouverture des réservations ».');
  end if;
  return n;
end $$;
revoke all on function public.alerter_secteurs_prets() from public, anon, authenticated;

select cron.unschedule('secteurs-prets') where exists (select 1 from cron.job where jobname = 'secteurs-prets');
select cron.schedule('secteurs-prets', '41 7 * * *', $$select public.alerter_secteurs_prets()$$);
