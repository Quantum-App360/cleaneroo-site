-- Coffre-fort des documents confidentiels de Cleaneroo (23/12/2026, demande de Michael). Administrateurs seulement.
-- Chaque ouverture passe par coffre_ouvrir() : elle est notée dans un journal que personne ne peut modifier ni effacer,
-- et au-delà de 30 documents du coffre ouverts en 10 minutes par la même personne, les ouvertures sont bloquées 10 minutes et une alerte est notée.
-- Le même journal couvre les pièces des Cleaners (documents-cleaneurs) quand un administrateur les ouvre.

create table if not exists public.coffre_documents (
  id uuid primary key default gen_random_uuid(),
  titre text not null check (char_length(titre) between 1 and 160),
  categorie text not null default 'autre' check (categorie in ('societe','juridique','contrats','banque','fiscal','assurance','propriete','partenaires','autre')),
  description text check (char_length(description) <= 1000),
  chemin text not null unique,
  nom_fichier text not null,
  type_mime text,
  taille bigint,
  empreinte text check (empreinte ~ '^[0-9a-f]{64}$'),
  niveau text not null default 'confidentiel' check (niveau in ('confidentiel','secret')),
  conserver_jusqu_au date,
  archive boolean not null default false,
  ajoute_par uuid default auth.uid(),
  ajoute_le timestamptz not null default now()
);
alter table public.coffre_documents enable row level security;
drop policy if exists "coffre : admins" on public.coffre_documents;
create policy "coffre : admins" on public.coffre_documents for all to authenticated using ((select public.est_admin())) with check ((select public.est_admin()));
revoke all on public.coffre_documents from anon;
-- Pas de suppression : un document se range dans les archives (une suppression éventuelle se fait à la main, après décision).
revoke delete on public.coffre_documents from authenticated;

create table if not exists public.coffre_journal (
  id bigint generated always as identity primary key,
  le timestamptz not null default now(),
  par uuid default auth.uid(),
  action text not null check (action in ('ouverture','ajout','archivage','restauration','alerte','refus')),
  bucket text not null,
  chemin text,
  document uuid,
  detail text check (char_length(detail) <= 300)
);
alter table public.coffre_journal enable row level security;
drop policy if exists "journal coffre : admins lisent" on public.coffre_journal;
create policy "journal coffre : admins lisent" on public.coffre_journal for select to authenticated using ((select public.est_admin()));
revoke all on public.coffre_journal from anon, authenticated;
grant select on public.coffre_journal to authenticated;
create index if not exists coffre_journal_par_le on public.coffre_journal (par, le desc);

/** Note l'ouverture d'un document et dit si elle est permise. Un Cleaner qui ouvre ses propres pièces n'est pas concerné. */
create or replace function public.coffre_ouvrir(p_bucket text, p_chemin text, p_action text default 'ouverture') returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int; doc uuid;
begin
  if p_action not in ('ouverture','ajout','archivage','restauration') then raise exception 'action inconnue'; end if;
  if not public.est_admin() then
    if p_bucket = 'documents-cleaneurs' then return true; end if;   -- le Cleaner et ses propres pièces : rien à noter
    raise exception 'coffre_interdit';
  end if;
  if p_bucket not in ('coffre','documents-cleaneurs','selfies-cleaneurs','preuves-concurrents','profils-contrats','cesu-contrats') then raise exception 'coffre_interdit'; end if;
  if p_bucket = 'coffre' and exists (select 1 from public.coffre_journal j where j.par = auth.uid() and j.action = 'alerte' and j.le > now() - interval '10 minutes') then
    insert into public.coffre_journal (action, bucket, chemin, detail) values ('refus', p_bucket, p_chemin, 'Ouvertures bloquées après une alerte');
    raise exception 'coffre_bloque';
  end if;
  select count(*) into n from public.coffre_journal j where j.par = auth.uid() and j.action = 'ouverture' and j.bucket = 'coffre' and j.le > now() - interval '10 minutes';
  if p_bucket = 'coffre' and p_action = 'ouverture' and n >= 30 then
    insert into public.coffre_journal (action, bucket, chemin, detail) values ('alerte', p_bucket, p_chemin, 'Plus de 30 ouvertures en 10 minutes : ouvertures bloquées 10 minutes');
    return false;
  end if;
  if p_bucket = 'coffre' then select d.id into doc from public.coffre_documents d where d.chemin = p_chemin; end if;
  insert into public.coffre_journal (action, bucket, chemin, document) values (p_action, p_bucket, p_chemin, doc);
  return true;
end $$;
revoke all on function public.coffre_ouvrir(text, text, text) from public, anon;
grant execute on function public.coffre_ouvrir(text, text, text) to authenticated;

-- Le fichier lui-même : réservoir privé « coffre », 25 Mo au plus par fichier, administrateurs seulement, pas de suppression.
insert into storage.buckets (id, name, public, file_size_limit) values ('coffre', 'coffre', false, 26214400)
  on conflict (id) do update set public = false, file_size_limit = 26214400;
drop policy if exists "coffre : admin lit" on storage.objects;
create policy "coffre : admin lit" on storage.objects for select to authenticated using (bucket_id = 'coffre' and (select public.est_admin()));
drop policy if exists "coffre : admin dépose" on storage.objects;
create policy "coffre : admin dépose" on storage.objects for insert to authenticated with check (bucket_id = 'coffre' and (select public.est_admin()));
