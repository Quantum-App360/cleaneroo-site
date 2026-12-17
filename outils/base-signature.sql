-- Signature îles (17/12/2026) : espace premium Saint-Barth / outre-mer, en APERÇU (gestion + testeurs du CESU).
-- Contient : interrupteur d'ouverture, mode cyclone par territoire, suivi des vols, serrures déclarées, cache de traduction.
-- Cleaneroo reste une plateforme de mise en relation : les alertes et suggestions sont des aides, jamais une garantie.

-- 1. Réglages et visibilité -------------------------------------------------------------------------------------------
create table if not exists public.signature_reglages (
  id smallint primary key default 1 check (id = 1),
  etat text not null default 'apercu' check (etat in ('off', 'apercu', 'public')),
  maj_le timestamptz not null default now()
);
insert into public.signature_reglages (id) values (1) on conflict do nothing;
alter table public.signature_reglages enable row level security;

create or replace function public.signature_visible() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare e text; courriel text;
begin
  select etat into e from public.signature_reglages where id = 1;
  if e = 'public' then return true; end if;
  if e <> 'apercu' or auth.uid() is null then return false; end if;
  if public.est_admin() then return true; end if;
  select lower(email) into courriel from auth.users where id = auth.uid();
  return courriel is not null and courriel = any (select lower(x) from unnest((select testeurs from public.cesu_reglages where id = 1)) x);
end $$;
grant execute on function public.signature_visible() to authenticated, anon;

create or replace function public.signature_etat() returns text language sql stable security definer set search_path = public as
$$ select case when public.est_admin() then etat else null end from public.signature_reglages where id = 1 $$;
grant execute on function public.signature_etat() to authenticated;

create or replace function public.signature_definir_etat(p_etat text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  if p_etat not in ('off', 'apercu', 'public') then raise exception 'etat'; end if;
  update public.signature_reglages set etat = p_etat, maj_le = now() where id = 1;
  return p_etat;
end $$;
grant execute on function public.signature_definir_etat(text) to authenticated;

-- 2. Mode cyclone ------------------------------------------------------------------------------------------------------
-- Déclenché par la gestion (source officielle : Météo-France, vigilance cyclonique). Aucune mission n'est annulée
-- automatiquement : les frais d'une annulation pour cyclone restent une décision de prix à prendre.
create table if not exists public.territoire_alertes (
  territoire text primary key,
  cp text not null,
  niveau text not null check (niveau in ('jaune', 'orange', 'rouge', 'violet', 'gris', 'fin')),
  message text check (char_length(message) <= 300),
  depuis timestamptz not null default now()
);
alter table public.territoire_alertes enable row level security;
drop policy if exists "alertes lisibles" on public.territoire_alertes;
create policy "alertes lisibles" on public.territoire_alertes for select using (true);

create or replace function public.cyclone_definir(p_territoire text, p_cp text, p_niveau text, p_message text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0; r record; titre text; texte text;
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  insert into public.territoire_alertes (territoire, cp, niveau, message, depuis)
  values (p_territoire, p_cp, p_niveau, nullif(trim(p_message), ''), now())
  on conflict (territoire) do update set cp = excluded.cp, niveau = excluded.niveau, message = excluded.message, depuis = now();
  if p_niveau in ('rouge', 'violet') then
    titre := 'Alerte cyclone : missions à reprogrammer';
    texte := 'Vigilance ' || p_niveau || ' en cours sur votre territoire. Pour votre sécurité, ne vous déplacez pas : reprogrammez les missions prévues dans les 72 heures. Suivez les consignes officielles de la préfecture.';
  elsif p_niveau = 'fin' then
    titre := 'Fin de l''alerte cyclone';
    texte := 'L''alerte est levée. Vous pouvez reprogrammer vos missions et, si besoin, demander une remise en état de vos logements.';
  else
    return 0;
  end if;
  for r in select distinct u from (
      select client_id u from public.demandes where code_postal like p_cp || '%' and statut in ('PUBLIEE','CONFIRMEE','EN_ROUTE')
        and creneau between now() - interval '1 day' and now() + interval '72 hours' and client_id is not null
      union select cleaneur_id from public.demandes where code_postal like p_cp || '%' and statut in ('CONFIRMEE','EN_ROUTE')
        and creneau between now() - interval '1 day' and now() + interval '72 hours' and cleaneur_id is not null
      union select client_id from public.biens where donnees->>'codePostal' like p_cp || '%') x
  loop
    perform public.notifier(r.u, case when exists (select 1 from public.demandes where cleaneur_id = r.u and code_postal like p_cp || '%') then 'cleaneur' else 'client' end,
      'alerte', case when p_niveau = 'fin' then 'standard' else 'urgent' end, titre, texte, null);
    n := n + 1;
  end loop;
  return n;
end $$;
grant execute on function public.cyclone_definir(text, text, text, text) to authenticated;

-- Missions concernées (gestion) : pour reprogrammer à la main.
create or replace function public.cyclone_missions(p_cp text) returns table (reference text, creneau timestamptz, ville text, statut text)
language sql stable security definer set search_path = public as $$
  select d.reference, d.creneau, d.ville, d.statut from public.demandes d
  where public.est_admin() and d.code_postal like p_cp || '%' and d.statut in ('PUBLIEE','CONFIRMEE','EN_ROUTE')
    and d.creneau between now() - interval '1 day' and now() + interval '72 hours' order by d.creneau $$;
grant execute on function public.cyclone_missions(text) to authenticated;

-- 3. Vols des voyageurs ------------------------------------------------------------------------------------------------
create table if not exists public.signature_vols (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  bien_id text not null,
  jour date not null,
  numero text not null check (numero ~ '^[A-Z0-9]{2,3}[0-9]{1,4}[A-Z]?$'),
  suivi jsonb,
  maj_le timestamptz not null default now(),
  unique (client_id, bien_id, jour, numero)
);
alter table public.signature_vols enable row level security;
drop policy if exists "mes vols" on public.signature_vols;
create policy "mes vols" on public.signature_vols for all using (client_id = auth.uid() and public.signature_visible())
  with check (client_id = auth.uid() and public.signature_visible());

-- 4. Cache des traductions automatiques (messagerie) ---------------------------------------------------------------------
create table if not exists public.traductions_cache (
  cle text primary key,             -- empreinte du texte + langue
  texte text not null,
  cree_le timestamptz not null default now()
);
alter table public.traductions_cache enable row level security;  -- lu et écrit seulement par la fonction serveur

-- 5. Annulation pour force majeure (décision de Michael, 17/12/2026) ------------------------------------------------------
-- Vigilance cyclonique rouge ou violette officielle : client remboursé intégralement sans frais, Cleaner sans pénalité.
-- (fonction public.cyclone_annuler(p_reference) : voir la migration « cyclone_annulation_force_majeure »)
