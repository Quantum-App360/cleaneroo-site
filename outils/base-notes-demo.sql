-- 09/12/2026 (23 h 55), accord de Michael : search_path fixé sur public.notes_demo_maj() (alerte de sécurité Supabase) :
--   alter function public.notes_demo_maj() set search_path = public, pg_temp;
-- Démo, partie 4 (4 décembre 2026, validée par Michael) : notes posées par les administrateurs sur les écrans de la démo.
-- Une note garde l'espace, la situation, l'appareil, la langue, l'écran et une capture (stockage privé « notes-demo »).
-- Liste « À corriger » du back-office : à faire, en cours, corrigé. Lecture et écriture réservées aux administrateurs (RLS).
-- À exécuter une fois dans Supabase (SQL Editor). Ré-exécutable sans risque.

create table if not exists public.notes_demo (
  id uuid primary key default gen_random_uuid(),
  auteur uuid default auth.uid() references auth.users (id) on delete set null,
  espace text not null,
  situation text,
  appareil text,
  langue text,
  ecran text not null,
  route text,
  texte text not null check (char_length(texte) between 1 and 2000),
  capture text,                                   -- chemin du fichier dans le stockage privé « notes-demo »
  etat text not null default 'a_faire' check (etat in ('a_faire', 'en_cours', 'corrige')),
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now()
);
create index if not exists notes_demo_etat on public.notes_demo (etat, cree_le desc);

alter table public.notes_demo enable row level security;
drop policy if exists "notes_demo : administrateurs" on public.notes_demo;
create policy "notes_demo : administrateurs" on public.notes_demo
  for all to authenticated using (public.est_admin()) with check (public.est_admin());

create or replace function public.notes_demo_maj() returns trigger language plpgsql as $$
begin new.maj_le := now(); return new; end $$;
drop trigger if exists notes_demo_maj on public.notes_demo;
create trigger notes_demo_maj before update on public.notes_demo for each row execute function public.notes_demo_maj();

-- Captures : stockage privé, administrateurs seulement (lecture par lien signé).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('notes-demo', 'notes-demo', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false;

drop policy if exists "notes-demo : lecture admins" on storage.objects;
create policy "notes-demo : lecture admins" on storage.objects for select to authenticated
  using (bucket_id = 'notes-demo' and public.est_admin());
drop policy if exists "notes-demo : ajout admins" on storage.objects;
create policy "notes-demo : ajout admins" on storage.objects for insert to authenticated
  with check (bucket_id = 'notes-demo' and public.est_admin());
drop policy if exists "notes-demo : suppression admins" on storage.objects;
create policy "notes-demo : suppression admins" on storage.objects for delete to authenticated
  using (bucket_id = 'notes-demo' and public.est_admin());

-- 10/12/2026, arène étape 3 (accord global de Michael) : épingles posées sur l'écran depuis l'arène.
alter table public.notes_demo add column if not exists pin_x numeric check (pin_x between 0 and 100);
alter table public.notes_demo add column if not exists pin_y numeric check (pin_y between 0 and 100);
