-- Centre Concurrents, étape 2 (23/12/2026) : veille automatique chaque semaine (lundi 6 h 37) et à la demande.
-- La fonction serveur « veille-concurrents » lit, pour chaque concurrent suivi, son site public (accueil + pages légales trouvées
-- depuis l'accueil), le registre des entreprises et le BODACC, et passe un contrôle de conformité (mentions légales, médiateur,
-- rétractation, classement des offres, avis, données personnelles, cookies, crédit d'impôt, DSA, clauses) : chaque manque devient
-- un INDICE à vérifier à la main, jamais une accusation. Un indice qui disparaît est marqué « corrigé ».
-- Une passe générale cherche aussi les nouveaux entrants (registre) et les noms de domaine proches de cleaneroo.
-- Sources publiques uniquement. Administrateurs seulement.

create table if not exists public.concurrent_pages (
  id uuid primary key default gen_random_uuid(),
  concurrent_id uuid not null references public.concurrents(id) on delete cascade,
  url text not null,
  nature text not null default 'autre',
  empreinte text,
  texte text,
  lisible boolean not null default false,
  vu_le timestamptz not null default now(),
  change_le timestamptz,
  unique (concurrent_id, url)
);
create table if not exists public.concurrent_alertes (
  id uuid primary key default gen_random_uuid(),
  concurrent_id uuid references public.concurrents(id) on delete cascade,
  cle text not null unique,
  code text not null,
  theme text not null default 'autre',
  gravite smallint not null default 2 check (gravite between 1 and 5),
  titre text not null,
  detail text,
  base_legale text,
  source_url text,
  extrait text,
  statut text not null default 'nouvelle' check (statut in ('nouvelle','vue','ecart','ecartee','corrigee')),
  cree_le timestamptz not null default now(),
  vu_le timestamptz not null default now()
);
create table if not exists public.veille_passages (
  id bigint generated always as identity primary key,
  le timestamptz not null default now(),
  concurrent_id uuid,
  bilan jsonb
);
do $$ declare t text; begin
  foreach t in array array['concurrent_pages','concurrent_alertes','veille_passages'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "veille : admins" on public.%I', t);
    execute format('create policy "veille : admins" on public.%I for all to authenticated using ((select public.est_admin())) with check ((select public.est_admin()))', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

/** Lance la veille : une demande par concurrent suivi (ou un seul), plus la passe générale. Administrateurs ou tâche planifiée. */
create or replace function public.veille_lancer(p_concurrent uuid default null) returns int
language plpgsql security definer set search_path = '' as $$
declare c record; n int := 0; cle text := (select valeur from public.config_privee where cle = 'alertes');
begin
  if auth.uid() is not null and not public.est_admin() then raise exception 'interdit'; end if;
  for c in select id from public.concurrents where suivi and (p_concurrent is null or id = p_concurrent) loop
    perform net.http_post(url := 'https://wmxrmnujuqkdgvdtlnai.supabase.co/functions/v1/veille-concurrents',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cle-alertes', cle),
      body := jsonb_build_object('concurrent', c.id), timeout_milliseconds := 60000);
    n := n + 1;
  end loop;
  if p_concurrent is null then
    perform net.http_post(url := 'https://wmxrmnujuqkdgvdtlnai.supabase.co/functions/v1/veille-concurrents',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cle-alertes', cle),
      body := jsonb_build_object('general', true), timeout_milliseconds := 60000);
  end if;
  return n;
end $$;
revoke all on function public.veille_lancer(uuid) from public, anon;
grant execute on function public.veille_lancer(uuid) to authenticated;

select cron.unschedule('veille-concurrents') where exists (select 1 from cron.job where jobname = 'veille-concurrents');
select cron.schedule('veille-concurrents', '37 5 * * 1', 'select public.veille_lancer()');
