-- Réseaux sociaux dans Prospection (26/12/2026, Michael : « Vincent gère les réseaux : tout gérer depuis notre prospection back-office »).
-- Les canaux de Cleaneroo (groupes Facebook, page Facebook, Instagram, TikTok) et le journal des publications.
-- Rien n'est publié tout seul : Facebook n'autorise plus la publication automatique dans les groupes. Le lien de chaque canal
-- porte son code (?via=grxxxxxx) pour compter les inscriptions qu'il apporte (tableau_recrutement, aucune donnée personnelle).
-- Migration : reseaux_2612.

create table if not exists public.reseaux_canaux (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^gr[a-z]{6}$'),
  plateforme text not null check (plateforme in ('facebook_groupe', 'facebook_page', 'instagram', 'tiktok', 'autre')),
  nom text not null check (length(nom) between 1 and 120),
  url text check (url is null or (length(url) <= 300 and url ~ '^https://')),
  territoire text not null check (length(territoire) between 2 and 40),
  liens_ok boolean not null default true,
  note text check (note is null or length(note) <= 300),
  actif boolean not null default true,
  cree_le timestamptz not null default now());
alter table public.reseaux_canaux enable row level security;
drop policy if exists "reseaux : admins" on public.reseaux_canaux;
create policy "reseaux : admins" on public.reseaux_canaux for all to authenticated using ((select public.est_admin())) with check ((select public.est_admin()));

create table if not exists public.reseaux_publications (
  id uuid primary key default gen_random_uuid(),
  canal_id uuid not null references public.reseaux_canaux(id) on delete cascade,
  visuel text check (visuel is null or length(visuel) <= 40),
  le timestamptz not null default now(),
  par uuid default auth.uid());
alter table public.reseaux_publications enable row level security;
drop policy if exists "reseaux : admins" on public.reseaux_publications;
create policy "reseaux : admins" on public.reseaux_publications for all to authenticated using ((select public.est_admin())) with check ((select public.est_admin()));
create index if not exists reseaux_publications_canal on public.reseaux_publications (canal_id, le desc);
