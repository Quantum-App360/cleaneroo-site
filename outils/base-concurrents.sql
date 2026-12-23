-- Centre « Concurrents » du back-office (23/12/2026, demande de Michael) — étape 1.
-- Fiches des concurrents, faits sourcés avec preuves horodatées, écarts à la loi avec degré de priorité, coût et gains estimés.
-- Tout est INTERNE : réservé aux administrateurs (est_admin()), jamais visible des clients ni des Cleaners, jamais publié.
-- Règles : uniquement des sources publiques, des faits datés et sourcés ; c'est l'avocate qui décide d'une action en justice.

create table if not exists public.concurrents (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  site text,
  siren text,
  categorie text,                     -- plateforme particuliers, location courte durée, logiciel, conciergerie, société de propreté…
  positionnement text,
  modele text,                        -- comment il gagne de l'argent
  villes text[] not null default '{}',
  forces text,
  faiblesses text,
  fragilite int check (fragilite between 0 and 100),   -- indice de fragilité (0 solide, 100 très fragile), estimé et sourcé dans les faits
  menace int check (menace between 0 and 100),         -- menace pour Cleaneroo
  suivi boolean not null default true,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now()
);

create table if not exists public.concurrent_faits (
  id uuid primary key default gen_random_uuid(),
  concurrent_id uuid not null references public.concurrents(id) on delete cascade,
  type text not null check (type in ('offre', 'prix', 'juridique', 'finance', 'recrutement', 'marque', 'avis', 'justice', 'presse', 'changement', 'autre')),
  titre text not null,
  detail text,
  source_url text,
  constate_le date not null default current_date,
  preuve_chemin text,                 -- capture dans le dossier privé « preuves-concurrents »
  empreinte text,                     -- empreinte SHA-256 de la capture, calculée à l'envoi : prouve qu'elle n'a pas été modifiée
  cree_par uuid default auth.uid(),
  cree_le timestamptz not null default now()
);
create index if not exists concurrent_faits_concurrent on public.concurrent_faits (concurrent_id, constate_le desc);

create table if not exists public.concurrent_ecarts (
  id uuid primary key default gen_random_uuid(),
  concurrent_id uuid not null references public.concurrents(id) on delete cascade,
  theme text not null check (theme in ('statut', 'mentions_legales', 'cgv', 'mediateur', 'credit_impot', 'prix', 'avis', 'donnees_personnelles',
                                       'prestataires', 'copie', 'denigrement', 'confusion', 'autre')),
  description text not null,
  texte_vise text,                    -- règle qui semble concernée (à confirmer par l'avocate)
  tort text,                          -- en quoi l'écart nous cause un tort réel (clients perdus, prix faussés, confusion…)
  gravite int not null default 3 check (gravite between 1 and 5),
  preuve int not null default 2 check (preuve between 1 and 5),       -- solidité des preuves
  faits uuid[] not null default '{}',                                 -- faits qui servent de preuves
  cout_min_c int, cout_max_c int,     -- coût estimé d'une action, en centimes (prudent / défavorable)
  gain_min_c int, gain_max_c int,     -- gains estimés (dommages et intérêts + frais remboursés), en centimes
  avocate_valide boolean not null default false,   -- montants confirmés par l'avocate (sinon : estimations)
  decision text not null default 'a_analyser' check (decision in ('a_analyser', 'surveiller', 'signaler', 'mise_en_demeure', 'agir', 'classe')),
  avis_avocate text,
  date_limite date,                   -- date limite pour agir (à confirmer avec l'avocate)
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now()
);
create index if not exists concurrent_ecarts_concurrent on public.concurrent_ecarts (concurrent_id);

alter table public.concurrents enable row level security;
alter table public.concurrent_faits enable row level security;
alter table public.concurrent_ecarts enable row level security;
drop policy if exists "concurrents : admins" on public.concurrents;
create policy "concurrents : admins" on public.concurrents for all to authenticated using ((select public.est_admin())) with check ((select public.est_admin()));
drop policy if exists "faits : admins" on public.concurrent_faits;
create policy "faits : admins" on public.concurrent_faits for all to authenticated using ((select public.est_admin())) with check ((select public.est_admin()));
drop policy if exists "ecarts : admins" on public.concurrent_ecarts;
create policy "ecarts : admins" on public.concurrent_ecarts for all to authenticated using ((select public.est_admin())) with check ((select public.est_admin()));
revoke all on public.concurrents, public.concurrent_faits, public.concurrent_ecarts from anon;

-- Dossier privé des preuves (captures), réservé aux administrateurs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('preuves-concurrents', 'preuves-concurrents', false, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
drop policy if exists "preuves concurrents : admins lisent" on storage.objects;
create policy "preuves concurrents : admins lisent" on storage.objects for select to authenticated using (bucket_id = 'preuves-concurrents' and (select public.est_admin()));
drop policy if exists "preuves concurrents : admins déposent" on storage.objects;
create policy "preuves concurrents : admins déposent" on storage.objects for insert to authenticated with check (bucket_id = 'preuves-concurrents' and (select public.est_admin()));

-- Premiers concurrents suivis (docs/ANALYSE_CONCURRENTS.md du 18/11/2026). Informations à vérifier et sourcer dans les faits.
insert into public.concurrents (nom, site, categorie, positionnement, modele, faiblesses)
select * from (values
  ('Yoojo', 'https://yoojo.fr', 'Plateforme particuliers', 'Multi-services (ménage, bricolage, jardinage)', 'Prix libres du prestataire, frais de service client', 'Pas spécialisé ménage ; prix variables ; peu de contrôle qualité (à vérifier)'),
  ('Helpling', 'https://www.helpling.fr', 'Plateforme particuliers', 'Ménage à domicile', 'Prix horaire', 'Surtout particuliers ; peu d''outils pros (à vérifier)'),
  ('Wecasa', 'https://www.wecasa.fr', 'Plateforme particuliers', 'Ménage, beauté et bien-être à domicile', 'Prix horaire, club de fidélité', 'Généraliste ; pas d''outils pros (à vérifier)'),
  ('Turno', 'https://turno.com', 'Location courte durée', 'Planning des ménages de locations', 'Logiciel et place de marché', 'Peu présent en France (à vérifier)'),
  ('Breezeway', 'https://www.breezeway.io', 'Logiciel', 'Opérations de locations : tâches, inspections', 'Abonnement par logement', 'Pas de réseau de ménagers en France (à vérifier)'),
  ('GuestReady', 'https://www.guestready.com', 'Conciergerie', 'Gestion complète de locations', 'Commission sur les loyers', 'Le ménage est un poste parmi d''autres (à vérifier)'),
  ('BnB Cleaning', null, 'Location courte durée', 'Ménage de locations', null, 'À documenter')
) v(nom, site, categorie, positionnement, modele, faiblesses)
where not exists (select 1 from public.concurrents);
