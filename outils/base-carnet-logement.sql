-- Option « Carnet du logement » (2 janvier 2027, demande de Michael) : hôtes de location saisonnière, conciergeries et SCI.
-- Dépenses classées, justificatifs, entretiens à prévoir, bilan annuel par logement. Option payante, rien n'est débité avant
-- l'ouverture des paiements en ligne. Prix : REGLES.OPTION_CARNET (assets/js/regles.js). Écran : assets/js/carnet.js.
-- Sans l'option (ou après l'arrêt) : lecture, export et suppression toujours possibles, aucun ajout. Rejouable.

create table if not exists public.carnet_options (
  client_id uuid primary key references auth.users(id) on delete cascade,
  actif boolean not null default false,
  active_le timestamptz,
  arrete_le timestamptz
);
alter table public.carnet_options enable row level security;
revoke all on public.carnet_options from anon, authenticated;
grant select on public.carnet_options to authenticated;
drop policy if exists "carnet option : la sienne ou admin" on public.carnet_options;
create policy "carnet option : la sienne ou admin" on public.carnet_options for select to authenticated
  using (client_id = (select auth.uid()) or (select public.est_admin()));

create or replace function public.carnet_actif() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.carnet_options o where o.client_id = auth.uid() and o.actif);
$$;
revoke all on function public.carnet_actif() from public, anon;
grant execute on function public.carnet_actif() to authenticated;

create table if not exists public.carnet_lignes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  bien_id text not null check (char_length(bien_id) between 1 and 40),
  genre text not null check (genre in ('depense', 'entretien')),
  jour date not null check (jour between date '2000-01-01' and date '2100-12-31'),
  libelle text not null check (char_length(libelle) between 1 and 160),
  categorie text not null default '' check (char_length(categorie) <= 40),
  montant_c integer not null default 0 check (montant_c between 0 and 100000000),
  justificatif text not null default '' check (char_length(justificatif) <= 200 and (justificatif = '' or split_part(justificatif, '/', 1) = client_id::text)),
  fait boolean not null default false,
  cree_le timestamptz not null default now()
);
create index if not exists carnet_lignes_client on public.carnet_lignes (client_id, jour desc);
alter table public.carnet_lignes enable row level security;
revoke all on public.carnet_lignes from anon, authenticated;
grant select, insert, update, delete on public.carnet_lignes to authenticated;
drop policy if exists "carnet : lire les siennes" on public.carnet_lignes;
create policy "carnet : lire les siennes" on public.carnet_lignes for select to authenticated using (client_id = (select auth.uid()));
drop policy if exists "carnet : ajouter avec l'option" on public.carnet_lignes;
create policy "carnet : ajouter avec l'option" on public.carnet_lignes for insert to authenticated
  with check (client_id = (select auth.uid()) and (select public.carnet_actif())
    and exists (select 1 from public.biens b where b.client_id = (select auth.uid()) and b.id = bien_id));
drop policy if exists "carnet : modifier avec l'option" on public.carnet_lignes;
create policy "carnet : modifier avec l'option" on public.carnet_lignes for update to authenticated
  using (client_id = (select auth.uid()) and (select public.carnet_actif())) with check (client_id = (select auth.uid()));
drop policy if exists "carnet : retirer les siennes" on public.carnet_lignes;
create policy "carnet : retirer les siennes" on public.carnet_lignes for delete to authenticated using (client_id = (select auth.uid()));

-- Activer ou arrêter l'option. L'équipe est prévenue dans la cloche à la toute première activation d'un compte.
create or replace function public.choisir_option_carnet(p_actif boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); a record; premiere boolean;
begin
  if u is null or p_actif is null then return 'interdit'; end if;
  if not exists (select 1 from public.profils p where p.id = u and p.statuts && array['pro', 'particulier']::text[]) then return 'interdit'; end if;
  premiere := p_actif and not exists (select 1 from public.carnet_options o where o.client_id = u);
  insert into public.carnet_options as o (client_id, actif, active_le, arrete_le)
  values (u, p_actif, case when p_actif then now() end, case when not p_actif then now() end)
  on conflict (client_id) do update set actif = excluded.actif,
    active_le = case when p_actif and not o.actif then now() else o.active_le end,
    arrete_le = case when p_actif then null when o.actif then now() else o.arrete_le end;
  if premiere then
    for a in select p.id from public.profils p where p.role = 'admin' loop
      begin
        perform public.notifier(a.id, 'client', 'alerte', 'standard', 'Option Carnet activée', 'Un client vient d''activer l''option « Carnet du logement » pour la première fois.', null);
      exception when others then null;
      end;
    end loop;
  end if;
  return 'ok';
end $$;
revoke all on function public.choisir_option_carnet(boolean) from public, anon;
grant execute on function public.choisir_option_carnet(boolean) to authenticated;

-- Justificatifs : espace privé, photo ou PDF de 2 Mo au plus, chacun dans son dossier.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('carnet-justificatifs', 'carnet-justificatifs', false, 2097152, array['image/jpeg', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "carnet : déposer avec l'option" on storage.objects;
create policy "carnet : déposer avec l'option" on storage.objects for insert to authenticated
  with check (bucket_id = 'carnet-justificatifs' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.carnet_actif()));
drop policy if exists "carnet : lire ses justificatifs" on storage.objects;
create policy "carnet : lire ses justificatifs" on storage.objects for select to authenticated
  using (bucket_id = 'carnet-justificatifs' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "carnet : retirer ses justificatifs" on storage.objects;
create policy "carnet : retirer ses justificatifs" on storage.objects for delete to authenticated
  using (bucket_id = 'carnet-justificatifs' and (storage.foldername(name))[1] = (select auth.uid())::text);
