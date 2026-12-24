-- Plan ambitieux (24/12/2026, Michael : « Il faut quelque chose de structuré, qui bouge avec les mises à jour »).
-- Objectifs mois par mois et actions de la feuille de route, dans la base ; le réel est recalculé à chaque ouverture
-- du centre des affaires (missions payées, revenu, conciergeries, Cleaners actifs, Pro, inscrits vérifiés).
-- Document lié : « Cleaneroo – Feuille de route du plan ambitieux » (https://claude.ai/artifact/CujWX9zQHGbtBdr8h1RSoJ).
-- Migration : plan_ambitieux_2412 (APPLIQUÉE le 24/12/2026).

create table if not exists public.affaires_plan (
  mois text primary key check (mois ~ '^\d{4}-\d{2}$'),
  menages integer not null default 0 check (menages >= 0),
  conciergeries integer not null default 0 check (conciergeries >= 0),
  cleaners_actifs integer not null default 0 check (cleaners_actifs >= 0),
  cleaners_inscrits integer not null default 0 check (cleaners_inscrits >= 0),
  cleaners_pro integer not null default 0 check (cleaners_pro >= 0),
  revenu_c integer not null default 0 check (revenu_c >= 0),
  note text check (note is null or length(note) <= 300),
  maj_le timestamptz not null default now());
alter table public.affaires_plan enable row level security;
drop policy if exists "affaires : admins" on public.affaires_plan;
create policy "affaires : admins" on public.affaires_plan for all to authenticated using ((select public.est_admin())) with check ((select public.est_admin()));

create table if not exists public.affaires_jalons (
  id uuid primary key default gen_random_uuid(),
  phase text not null check (phase in ('2027-01', '2027-03', '2027-04', '2027-06')),
  ordre smallint not null default 0,
  action text not null check (length(action) between 1 and 300),
  qui text not null default 'Michael' check (qui in ('Michael', 'Vincent', 'Claude', 'Michael et Vincent', 'Tous')),
  echeance date,
  statut text not null default 'a_faire' check (statut in ('a_faire', 'en_cours', 'fait', 'abandonne')),
  bloquant boolean not null default false,
  maj_le timestamptz not null default now());
alter table public.affaires_jalons enable row level security;
drop policy if exists "affaires : admins" on public.affaires_jalons;
create policy "affaires : admins" on public.affaires_jalons for all to authenticated using ((select public.est_admin())) with check ((select public.est_admin()));

-- Le réel, mois par mois, calculé à la demande (administrateurs seulement). Missions d'essai et annulées exclues.
create or replace function public.plan_reel()
returns table(mois text, menages integer, conciergeries integer, cleaners_actifs integer, revenu_c integer)
language sql stable security definer set search_path = '' as $$
  select to_char(d.creneau at time zone 'Europe/Paris', 'YYYY-MM'),
    count(*)::int,
    count(distinct d.client_id) filter (where d.espace = 'conciergerie')::int,
    count(distinct d.cleaneur_id)::int,
    coalesce(sum(case when d.versement_c is not null then d.paiement_c - d.versement_c
                      else round(d.paiement_c / 1.05 * 0.25) end), 0)::int
  from public.demandes d
  where public.est_admin()
    and d.paiement_c is not null and not coalesce(d.paiement_test, false) and d.statut <> 'ANNULEE'
    and d.paiement_statut in ('AUTORISE', 'PAYEE', 'PAYE', 'RETENU', 'VERSE', 'CAPTURE')
    and d.creneau is not null
  group by 1 order by 1;
$$;
revoke all on function public.plan_reel() from public, anon;
grant execute on function public.plan_reel() to authenticated;

-- Compteurs du jour : Cleaners inscrits vérifiés et Cleaners Pro (pour janvier-février, avant les premières missions).
create or replace function public.plan_compteurs()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when public.est_admin() then jsonb_build_object(
    'cleaners_verifies', (select count(*) from public.profils where role = 'cleaneur' and dossier = 'VALIDE'),
    'cleaners_pro', (select count(*) from public.profils where role = 'cleaneur' and formule_cleaneur = 'pro'),
    'conciergeries_inscrites', (select count(*) from public.profils where role = 'client' and espace = 'conciergerie')) end;
$$;
revoke all on function public.plan_compteurs() from public, anon;
grant execute on function public.plan_compteurs() to authenticated;

-- Objectifs du plan ambitieux (feuille de route du 24/12/2026).
insert into public.affaires_plan (mois, menages, conciergeries, cleaners_actifs, cleaners_inscrits, cleaners_pro, revenu_c, note) values
  ('2027-01', 0, 3, 0, 60, 0, 0, 'Préparation : 3 conciergeries signées, 60 Cleaners vérifiés'),
  ('2027-02', 0, 5, 0, 100, 0, 0, 'Préparation : 5 conciergeries signées, 100 Cleaners vérifiés'),
  ('2027-03', 150, 3, 25, 100, 10, 245000, 'Ouverture des réservations'),
  ('2027-04', 220, 4, 35, 120, 15, 360000, null),
  ('2027-05', 300, 5, 45, 135, 22, 494000, null),
  ('2027-06', 400, 6, 60, 150, 30, 660000, 'Dossier investisseurs')
on conflict (mois) do nothing;

insert into public.affaires_jalons (phase, ordre, action, qui, bloquant)
select * from (values
  ('2027-01', 1, 'Immatriculer la SAS Cleaneroo (siège à Gap)', 'Michael', true),
  ('2027-01', 2, 'Faire entrer le site, les applis et la marque dans la société ; déposer la marque à l''INPI', 'Michael et Vincent', true),
  ('2027-01', 3, 'Envoyer le dossier à l''avocate et obtenir son avis écrit', 'Michael', true),
  ('2027-01', 4, 'Mentions légales, médiateur CM2C, accord de traitement des données Supabase', 'Michael', true),
  ('2027-01', 5, 'Stripe en mode réel au nom de la société, paiement test de 1 €', 'Michael', true),
  ('2027-01', 6, 'Choisir 2 zones de départ (par exemple Var et Hautes-Alpes)', 'Michael et Vincent', false),
  ('2027-01', 7, 'Recruter 100 Cleaners vérifiés dans les 2 zones (WhatsApp, e-mail, entreprises de nettoyage)', 'Vincent', false),
  ('2027-01', 8, 'Signer 5 conciergeries (offre Conciergerie fondatrice ; décider de la prolonger après le 31/01)', 'Michael', false),
  ('2027-01', 9, 'Importer les logements et régler le pilote automatique de chaque conciergerie', 'Claude', false),
  ('2027-01', 10, 'Applis Android et iPhone au niveau du site', 'Claude', false),
  ('2027-03', 1, 'Ouvrir les réservations et envoyer l''e-mail d''ouverture', 'Michael', true),
  ('2027-03', 2, 'Suivre de près les missions des conciergeries la première semaine', 'Tous', false),
  ('2027-03', 3, 'Appeler chaque conciergerie à la fin de la première semaine', 'Michael', false),
  ('2027-03', 4, 'Demander un avis à chaque client satisfait', 'Vincent', false),
  ('2027-03', 5, 'Proposer l''abonnement Pro aux Cleaners les plus actifs', 'Claude', false),
  ('2027-04', 1, 'Demander plus de logements et un contact à chaque conciergerie satisfaite', 'Michael', false),
  ('2027-04', 2, 'Signer 2 nouvelles conciergeries par mois', 'Michael', false),
  ('2027-04', 3, 'Ouvrir une 3e zone seulement si les 2 premières ont assez de Cleaners', 'Michael et Vincent', false),
  ('2027-04', 4, 'Lancer entreprises, hôtels et campings avant l''été', 'Vincent', false),
  ('2027-04', 5, 'Recruter 10 à 15 Cleaners de plus par mois', 'Vincent', false),
  ('2027-04', 6, 'Revoir chaque semaine le tableau qualité et les réclamations', 'Tous', false),
  ('2027-06', 1, 'Préparer la saison d''été (renforts, Mode Voyage)', 'Claude', false),
  ('2027-06', 2, 'Sortir les vrais chiffres du centre des affaires', 'Claude', false),
  ('2027-06', 3, 'Décider si un fondateur passe à plein temps', 'Michael et Vincent', false),
  ('2027-06', 4, 'Faire faire une valorisation par l''expert-comptable', 'Michael', false),
  ('2027-06', 5, 'Préparer la présentation pour des investisseurs', 'Tous', false)
) as v(phase, ordre, action, qui, bloquant)
where not exists (select 1 from public.affaires_jalons);
