-- Kit de prospection (25/12/2026, Michael : « recrutement sans dépense », plan ambitieux, 2 zones de départ).
-- Liste des personnes et entreprises à contacter (Cleaners, salariés sans SIRET, conciergeries, entreprises de nettoyage),
-- messages prêts à envoyer (WhatsApp ou e-mail ouverts sur l'appareil de l'administrateur : aucun envoi payant),
-- et suivi : à contacter, contacté, a répondu, inscrit, vérifié (les deux derniers détectés automatiquement), ne plus contacter.
-- Données : nom, téléphone ou e-mail professionnels ou publics, ville, zone, note. Effacées 12 mois après le dernier contact
-- si la personne ne s'est pas inscrite, et tout de suite marquées « ne plus contacter » sur simple demande (STOP).
-- Migration : prospection_2512 (APPLIQUÉE le 25/12/2026).

create table if not exists public.prospects (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('cleaner', 'sans_siret', 'conciergerie', 'entreprise')),
  nom text not null check (length(trim(nom)) between 1 and 120),
  telephone text check (telephone is null or telephone ~ '^0[67][0-9]{8}$'),
  email text check (email is null or (length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  ville text check (ville is null or length(ville) <= 100),
  zone text not null default '' check (length(zone) <= 60),
  source text check (source is null or length(source) <= 120),
  statut text not null default 'a_contacter' check (statut in ('a_contacter', 'contacte', 'repondu', 'refus', 'stop')),
  note text check (note is null or length(note) <= 500),
  contacte_le timestamptz,
  relance_le timestamptz,
  cree_par uuid references public.profils(id) on delete set null,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  constraint prospects_contact check (telephone is not null or email is not null));
alter table public.prospects enable row level security;
drop policy if exists "prospects : admins" on public.prospects;
create policy "prospects : admins" on public.prospects for all to authenticated using ((select public.est_admin())) with check ((select public.est_admin()));
create unique index if not exists prospects_telephone on public.prospects (telephone) where telephone is not null;
create unique index if not exists prospects_email on public.prospects (lower(email)) where email is not null;
create index if not exists prospects_zone on public.prospects (zone, statut);

-- Suivi : la ligne du prospect, et s'il s'est inscrit (même téléphone ou même e-mail) et si son dossier est vérifié.
create or replace function public.prospects_suivi()
returns table(id uuid, type text, nom text, telephone text, email text, ville text, zone text, source text, statut text, note text,
              contacte_le timestamptz, cree_le timestamptz, inscrit boolean, verifie boolean)
language sql stable security definer set search_path = '' as $$
  select x.id, x.type, x.nom, x.telephone, x.email, x.ville, x.zone, x.source, x.statut, x.note, x.contacte_le, x.cree_le,
    m.id is not null,
    coalesce(m.dossier = 'VALIDE' or exists (select 1 from public.cesu_profils c where c.id = m.id and c.statut = 'VALIDE'), false)
  from public.prospects x
  left join lateral (
    select p.id, p.dossier from public.profils p left join auth.users u on u.id = p.id
    where (x.telephone is not null and right(regexp_replace(coalesce(p.telephone, ''), '\D', '', 'g'), 9) = right(x.telephone, 9))
       or (x.email is not null and lower(u.email) = lower(x.email))
    limit 1) m on true
  where public.est_admin()
  order by x.zone, x.cree_le desc;
$$;
revoke all on function public.prospects_suivi() from public, anon;
grant execute on function public.prospects_suivi() to authenticated;

-- Conservation : 12 mois après le dernier contact (ou l'ajout) pour ceux qui ne se sont pas inscrits.
-- prospects_suivi() vérifie est_admin() : la purge lit donc directement les correspondances.
create or replace function public.purge_prospects()
returns integer language sql security definer set search_path = '' as $$
  with d as (delete from public.prospects x
    where coalesce(x.contacte_le, x.cree_le) < now() - interval '12 months'
      and not exists (select 1 from public.profils p left join auth.users u on u.id = p.id
        where (x.telephone is not null and right(regexp_replace(coalesce(p.telephone, ''), '\D', '', 'g'), 9) = right(x.telephone, 9))
           or (x.email is not null and lower(u.email) = lower(x.email))) returning 1)
  select count(*)::int from d;
$$;
revoke all on function public.purge_prospects() from public, anon, authenticated;
select cron.unschedule('purge-prospects') where exists (select 1 from cron.job where jobname = 'purge-prospects');
select cron.schedule('purge-prospects', '35 2 * * *', 'select public.purge_prospects()');
