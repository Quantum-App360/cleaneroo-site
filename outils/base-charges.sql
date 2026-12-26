-- Charges de Cleaneroo (26/12/2026, étape 3 « réduire les charges au maximum »).
-- couts_services : ce que coûte chaque service, avec ses limites gratuites (vérifiées le 26/12/2026 sur les pages de prix officielles).
-- usage_plateforme() : taille de la base, des fichiers et comptes actifs, comparés aux limites de l'offre gratuite de Supabase.
-- a_decider_interne() : ajoute « offre gratuite bientôt dépassée » (plus de 80 % d'une limite).

create table if not exists public.couts_services (
  id text primary key,
  nom text not null,
  offre text,
  prix_mensuel_c bigint not null default 0,
  limites text,
  note text,
  ordre int not null default 0,
  maj_le timestamptz not null default now());
alter table public.couts_services enable row level security;
drop policy if exists "couts : admin" on public.couts_services;
create policy "couts : admin" on public.couts_services for all using ((select public.est_admin())) with check ((select public.est_admin()));

insert into public.couts_services (id, nom, offre, prix_mensuel_c, limites, note, ordre) values
  ('supabase', 'Supabase (base, comptes, fichiers, fonctions)', 'Gratuite', 0, 'Base 500 Mo, fichiers 1 Go, 5 Go de transfert, 50 000 utilisateurs actifs par mois, 500 000 appels de fonctions par mois. Projet mis en pause après 1 semaine sans activité.', 'Offre payante à partir de 25 $ par mois, quand une limite approche.', 1),
  ('resend', 'Resend (e-mails)', 'Gratuite', 0, '100 e-mails par jour, 3 000 par mois.', 'C''est la limite la plus proche : invitations, relances et alertes partagent les 100 e-mails du jour. Offre payante à partir de 20 $ par mois (50 000 e-mails, sans limite par jour).', 2),
  ('stripe', 'Stripe (paiements)', 'Sans abonnement', 0, 'Par paiement : carte européenne standard 1,5 % + 0,25 € ; prélèvement SEPA 0,35 €.', 'Le prélèvement mensuel groupé pour les conciergeries et les hôtels réduit fortement les frais.', 3),
  ('anthropic', 'IA (lecture des pièces, assistant)', 'À l''usage', 0, 'Payé à la lecture : aucun abonnement.', 'Montant réel à reprendre sur la facture mensuelle.', 4),
  ('domaine', 'Nom de domaine cleaneroo.fr', 'Annuel', 0, null, 'Prix à reprendre sur la facture du registraire (divisé par 12).', 5),
  ('github', 'GitHub (code et site)', 'Gratuite', 0, null, null, 6),
  ('google-play', 'Google Play (compte développeur)', 'Payé une fois', 0, null, 'Aucun coût mensuel.', 7),
  ('apple', 'Apple (compte développeur)', 'Annuel', 0, null, 'Prix à reprendre sur la facture (divisé par 12).', 8)
on conflict (id) do nothing;

create or replace function public.usage_plateforme_interne() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'base_octets', pg_database_size(current_database()), 'base_limite', 500 * 1024 * 1024,
    'fichiers_octets', (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects), 'fichiers_limite', 1024 * 1024 * 1024,
    'actifs_30j', (select count(*) from auth.users where last_sign_in_at > now() - interval '30 days'), 'actifs_limite', 50000);
$$;
revoke all on function public.usage_plateforme_interne() from public, anon, authenticated;
create or replace function public.usage_plateforme() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  return public.usage_plateforme_interne();
end $$;
revoke all on function public.usage_plateforme() from public, anon;
grant execute on function public.usage_plateforme() to authenticated;

create or replace function public.a_decider_interne() returns jsonb
language sql stable security definer set search_path = public as $$
  with derniere as (
    select distinct on (cleaneur_id, type) cleaneur_id, type, statut from public.documents_cleaneur
     where type in ('identite', 'photo_identite', 'siret', 'urssaf', 'rc_pro') order by cleaneur_id, type, cree_le desc),
  complets as (
    select d.cleaneur_id from derniere d join public.profils p on p.id = d.cleaneur_id
     where p.dossier is distinct from 'VALIDE' group by d.cleaneur_id having count(*) filter (where d.statut = 'ACCEPTE') = 5),
  u as (select public.usage_plateforme_interne() j)
  select jsonb_build_array(
    jsonb_build_object('cle', 'pieces_48h', 'titre', 'Pièces de Cleaners en attente depuis plus de 48 h', 'nombre',
      (select count(*) from public.documents_cleaneur where statut = 'A_VERIFIER' and cree_le < now() - interval '48 hours'), 'onglet', 'accueil'),
    jsonb_build_object('cle', 'dossiers_complets', 'titre', 'Dossiers complets à valider (5 pièces conformes)', 'nombre', (select count(*) from complets), 'onglet', 'dossiers'),
    jsonb_build_object('cle', 'secteurs_prets', 'titre', 'Secteurs prêts à ouvrir (règle de la carte d''ouverture)', 'nombre',
      (select count(*) from public.alertes_secteur_pret where prevenu_le > now() - interval '30 days'), 'onglet', 'villes-ouverture'),
    jsonb_build_object('cle', 'litiges', 'titre', 'Litiges ouverts', 'nombre', (select count(*) from public.litiges where statut = 'OUVERT'), 'onglet', 'litiges'),
    jsonb_build_object('cle', 'echeances', 'titre', 'Échéances dans les 10 jours ou en retard', 'nombre',
      (select count(*) from public.secretariat_echeances where statut = 'a_faire' and le is not null and le <= current_date + 10), 'onglet', 'secretariat'),
    jsonb_build_object('cle', 'pieces_comptables', 'titre', 'Pièces comptables à vérifier', 'nombre',
      (select count(*) from public.secretariat_pieces where statut = 'a_verifier'), 'onglet', 'secretariat'),
    jsonb_build_object('cle', 'quotas', 'titre', 'Offre gratuite de Supabase utilisée à plus de 80 %', 'nombre',
      (select ((j->>'base_octets')::bigint * 5 > (j->>'base_limite')::bigint * 4)::int + ((j->>'fichiers_octets')::bigint * 5 > (j->>'fichiers_limite')::bigint * 4)::int
            + ((j->>'actifs_30j')::bigint * 5 > (j->>'actifs_limite')::bigint * 4)::int from u), 'onglet', 'secretariat'));
$$;
revoke all on function public.a_decider_interne() from public, anon, authenticated;
