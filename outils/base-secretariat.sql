-- Secrétariat (26/12/2026, Michael : « préparer au maximum pour réduire nos charges et frais ; un espace où on a juste à envoyer
-- pour validation »). Claude prépare, Michael ou Vincent vérifient et envoient ; l'expert-comptable reste le professionnel qui valide.
-- 1. secretariat_pieces : factures de fournisseurs, reçus, courriers, déposés dans le réservoir privé « pieces-comptables »
--    (administrateurs seulement), lus par l'IA (fonction lire-piece : fournisseur, date, montant, TVA, catégorie), puis
--    rattachés à une sortie du centre des affaires (affaires_mouvements).
-- 2. secretariat_envois : dossier du mois envoyé à l'expert-comptable (date, par qui).
-- 3. secretariat_echeances : calendrier (TVA, CFE, assurances, Kbis…), rappel par e-mail à l'équipe 10 jours avant
--    (cron « rappels-echeances »). Dates « à confirmer avec l'expert-comptable » tant que la société n'est pas immatriculée.

insert into storage.buckets (id, name, public) values ('pieces-comptables', 'pieces-comptables', false) on conflict (id) do nothing;
drop policy if exists "pieces comptables : admin dépose" on storage.objects;
create policy "pieces comptables : admin dépose" on storage.objects for insert with check (bucket_id = 'pieces-comptables' and (select public.est_admin()));
drop policy if exists "pieces comptables : admin lit" on storage.objects;
create policy "pieces comptables : admin lit" on storage.objects for select using (bucket_id = 'pieces-comptables' and (select public.est_admin()));

create table if not exists public.secretariat_pieces (
  id uuid primary key default gen_random_uuid(),
  chemin text not null,
  nom_fichier text,
  type text not null default 'facture_fournisseur' check (type in ('facture_fournisseur', 'recu', 'facture_emise', 'releve', 'courrier', 'attestation', 'autre')),
  fournisseur text,
  libelle text,
  date_doc date,
  montant_ttc_c bigint,
  tva_c bigint,
  categorie text,
  mois text generated always as (extract(year from date_doc)::int::text || '-' || lpad(extract(month from date_doc)::int::text, 2, '0')) stored,
  mouvement_id uuid references public.affaires_mouvements(id) on delete set null,
  statut text not null default 'a_verifier' check (statut in ('a_verifier', 'classe', 'archive')),
  ia jsonb, ia_le timestamptz,
  note text,
  cree_par uuid default auth.uid(),
  cree_le timestamptz not null default now());
alter table public.secretariat_pieces enable row level security;
drop policy if exists "secretariat pieces : admin" on public.secretariat_pieces;
create policy "secretariat pieces : admin" on public.secretariat_pieces for all using ((select public.est_admin())) with check ((select public.est_admin()));

create table if not exists public.secretariat_envois (
  mois text primary key check (mois ~ '^\d{4}-\d{2}$'),
  envoye_le timestamptz not null default now(),
  envoye_par uuid default auth.uid(),
  note text);
alter table public.secretariat_envois enable row level security;
drop policy if exists "secretariat envois : admin" on public.secretariat_envois;
create policy "secretariat envois : admin" on public.secretariat_envois for all using ((select public.est_admin())) with check ((select public.est_admin()));

create table if not exists public.secretariat_echeances (
  id uuid primary key default gen_random_uuid(),
  titre text not null,
  detail text,
  famille text not null default 'fiscal' check (famille in ('fiscal', 'social', 'societe', 'assurance', 'banque', 'interne', 'autre')),
  le date,
  recurrence text not null default 'aucune' check (recurrence in ('aucune', 'mensuelle', 'trimestrielle', 'annuelle')),
  a_confirmer boolean not null default false,
  statut text not null default 'a_faire' check (statut in ('a_faire', 'fait')),
  fait_le timestamptz,
  rappel_le timestamptz,
  cree_le timestamptz not null default now());
alter table public.secretariat_echeances enable row level security;
drop policy if exists "secretariat echeances : admin" on public.secretariat_echeances;
create policy "secretariat echeances : admin" on public.secretariat_echeances for all using ((select public.est_admin())) with check ((select public.est_admin()));

insert into public.secretariat_echeances (titre, detail, famille, le, recurrence, a_confirmer)
select * from (values
  ('Envoyer le dossier du mois à l''expert-comptable', 'Secrétariat > Dossier du mois : vérifier puis télécharger et envoyer.', 'interne', date '2027-01-05', 'mensuelle', false),
  ('Déclaration de TVA', 'Rythme (mensuel, trimestriel ou annuel) et date limite selon le régime choisi à l''immatriculation : à confirmer avec l''expert-comptable.', 'fiscal', null::date, 'mensuelle', true),
  ('Cotisation foncière des entreprises (CFE)', 'Exonérée l''année de création ; ensuite paiement mi-décembre en général. À confirmer avec l''expert-comptable.', 'fiscal', null, 'annuelle', true),
  ('Comptes annuels et liasse fiscale', 'Selon la date de clôture de l''exercice choisie dans les statuts : à confirmer avec l''expert-comptable.', 'fiscal', null, 'annuelle', true),
  ('Approbation des comptes par les associés', 'Dans les 6 mois après la clôture ; dépôt au greffe ensuite. À confirmer avec l''expert-comptable.', 'societe', null, 'annuelle', true),
  ('Assurance RC Pro de Cleaneroo : renouvellement', 'Date à reprendre sur le contrat une fois souscrit.', 'assurance', null, 'annuelle', true),
  ('Nom de domaine cleaneroo.fr : renouvellement', 'Date à reprendre chez le registraire.', 'autre', null, 'annuelle', true),
  ('Registre RGPD : revue annuelle', 'Relire le registre des traitements et la politique de confidentialité.', 'interne', date '2027-12-23', 'annuelle', false)
) v(titre, detail, famille, le, recurrence, a_confirmer)
where not exists (select 1 from public.secretariat_echeances);

create or replace function public.rappeler_echeances() returns int
language plpgsql security definer set search_path = public as $$
declare liste text; n int;
begin
  select string_agg(titre || ' : ' || to_char(le, 'DD/MM/YYYY'), ' ; ' order by le), count(*) into liste, n
    from public.secretariat_echeances
   where statut = 'a_faire' and le is not null and le <= current_date + 10 and rappel_le is null;
  if coalesce(n, 0) = 0 then return 0; end if;
  update public.secretariat_echeances set rappel_le = now()
   where statut = 'a_faire' and le is not null and le <= current_date + 10 and rappel_le is null;
  perform public.email_equipe(case when n = 1 then 'Une échéance approche' else n || ' échéances approchent' end,
    liste || '. Tout est dans le back-office, rubrique Secrétariat.');
  return n;
end $$;
revoke all on function public.rappeler_echeances() from public, anon, authenticated;

select cron.unschedule('rappels-echeances') where exists (select 1 from cron.job where jobname = 'rappels-echeances');
select cron.schedule('rappels-echeances', '13 7 * * *', $$select public.rappeler_echeances()$$);
