-- Mode Voyage des Cleaners Pro, étape 1 (19/12/2026, demande de Michael : « un Cleaner Pro doit pouvoir travailler n'importe où,
-- même s'il part en vacances »).
-- Le Cleaner déclare les étapes de son voyage (lieu, dates, distance, nombre de missions par semaine, moments de la journée).
-- Pendant les dates d'une étape :
--   - il ne voit et ne peut prendre que des missions ponctuelles autour de ce lieu. Les contrats réguliers restent aux Cleaners
--     du coin ;
--   - il peut confier à un remplaçant vérifié ses missions de chez lui (au moins 72 h avant), sans pénalité. Le client est
--     prévenu et peut refuser le remplaçant (remboursement intégral, règle existante) ;
--   - un plafond de missions par semaine protège ses vacances.
-- Réservé à la formule Pro, en France (métropole et outre-mer). Une case est cochée pour l'assurance : « mon assurance RC Pro
-- couvre ce territoire », sous la responsabilité du Cleaner. Pas de suivi de position : le lieu est saisi, ou pris une seule
-- fois sur le téléphone.

create table if not exists public.voyages_cleaneur (
  id uuid primary key default gen_random_uuid(),
  cleaneur_id uuid not null references public.profils(id) on delete cascade,
  ville text not null,
  code_postal text not null,
  lat double precision,
  lon double precision,
  debut date not null,
  fin date not null,
  rayon_km smallint not null default 10 check (rayon_km between 1 and 50),
  max_par_semaine smallint not null default 3 check (max_par_semaine between 1 and 20),
  moments text not null default 'tous' check (moments in ('tous', 'matin', 'apres_midi')),
  assurance_ok boolean not null default false check (assurance_ok),
  cree_le timestamptz not null default now(),
  check (fin >= debut),
  check (fin - debut <= 120)
);
create index if not exists voyages_cleaneur_dates on public.voyages_cleaneur (cleaneur_id, debut, fin);
alter table public.voyages_cleaneur enable row level security;

drop policy if exists voyages_lire on public.voyages_cleaneur;
create policy voyages_lire on public.voyages_cleaneur for select using (cleaneur_id = auth.uid() or public.est_admin());
drop policy if exists voyages_creer on public.voyages_cleaneur;
create policy voyages_creer on public.voyages_cleaneur for insert
  with check (cleaneur_id = auth.uid() and public.formule_effective(auth.uid()) = 'pro' and debut >= current_date - 1);
drop policy if exists voyages_modifier on public.voyages_cleaneur;
create policy voyages_modifier on public.voyages_cleaneur for update using (cleaneur_id = auth.uid())
  with check (cleaneur_id = auth.uid() and public.formule_effective(auth.uid()) = 'pro');
drop policy if exists voyages_supprimer on public.voyages_cleaneur;
create policy voyages_supprimer on public.voyages_cleaneur for delete using (cleaneur_id = auth.uid());

-- Deux étapes d'un même voyage ne se chevauchent pas.
create or replace function public.voyage_sans_chevauchement() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if exists (select 1 from public.voyages_cleaneur v where v.cleaneur_id = new.cleaneur_id and v.id <> new.id
             and daterange(v.debut, v.fin, '[]') && daterange(new.debut, new.fin, '[]')) then
    raise exception 'voyage_chevauchement';
  end if;
  return new;
end $$;
drop trigger if exists voyage_sans_chevauchement on public.voyages_cleaneur;
create trigger voyage_sans_chevauchement before insert or update on public.voyages_cleaneur
  for each row execute function public.voyage_sans_chevauchement();

-- Distance à vol d'oiseau en km.
create or replace function public.km_entre(lat1 double precision, lon1 double precision, lat2 double precision, lon2 double precision)
returns double precision language sql immutable set search_path to '' as $$
  select 12742 * asin(sqrt(power(sin(radians(lat2 - lat1) / 2), 2) + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2), 2)));
$$;

-- Formules régulières : jamais proposées pendant un voyage.
create or replace function public.formule_reguliere(d public.demandes) returns boolean language sql immutable set search_path to '' as $$
  select coalesce(d.details->>'formuleId', '') in ('regulier', 'saisonnier', 'saison', 'apres_service', 'entretien');
$$;

-- Étape de voyage du Cleaner à la date de la mission (dates en heure de Paris).
create or replace function public.etape_voyage(d public.demandes, p_cleaneur uuid) returns public.voyages_cleaneur
language sql stable security definer set search_path to '' as $$
  select v.* from public.voyages_cleaneur v
  where v.cleaneur_id = p_cleaneur and d.creneau is not null
    and (d.creneau at time zone 'Europe/Paris')::date between v.debut and v.fin
  limit 1;
$$;

-- Une mission convient au Cleaner pour son voyage : pas d'étape à cette date, ou mission ponctuelle dans la distance choisie.
create or replace function public.voyage_compatible(d public.demandes, p_cleaneur uuid) returns boolean
language plpgsql stable security definer set search_path to '' as $$
declare v public.voyages_cleaneur;
begin
  v := public.etape_voyage(d, p_cleaneur);
  if v.id is null then return true; end if;
  if public.formule_reguliere(d) then return false; end if;
  if d.lat is null or d.lon is null or v.lat is null or v.lon is null then return false; end if;
  return public.km_entre(v.lat, v.lon, d.lat, d.lon) <= v.rayon_km;
end $$;

-- Contrôle à l'attribution d'une mission (toutes les voies : prise, favori, remplacement).
create or replace function public.controler_voyage_attribution() returns trigger language plpgsql security definer set search_path to '' as $$
declare v public.voyages_cleaneur; n integer;
begin
  if new.cleaneur_id is null or new.cleaneur_id is not distinct from old.cleaneur_id then return new; end if;
  v := public.etape_voyage(new, new.cleaneur_id);
  if v.id is null then return new; end if;
  if not public.voyage_compatible(new, new.cleaneur_id) then raise exception 'voyage_zone'; end if;
  select count(*) into n from public.demandes x
  where x.cleaneur_id = new.cleaneur_id and x.id <> new.id and x.statut not in ('ANNULEE')
    and x.creneau is not null and (x.creneau at time zone 'Europe/Paris')::date between v.debut and v.fin
    and date_trunc('week', x.creneau at time zone 'Europe/Paris') = date_trunc('week', new.creneau at time zone 'Europe/Paris');
  if n >= v.max_par_semaine then raise exception 'voyage_max'; end if;
  return new;
end $$;
drop trigger if exists controler_voyage_attribution on public.demandes;
create trigger controler_voyage_attribution before update of cleaneur_id on public.demandes
  for each row execute function public.controler_voyage_attribution();

-- Étapes en cours et à venir du Cleaner connecté.
create or replace function public.mes_voyages() returns setof public.voyages_cleaneur
language sql stable security definer set search_path to '' as $$
  select * from public.voyages_cleaneur where cleaneur_id = auth.uid() and fin >= current_date - 1 order by debut;
$$;

-- Confier à un remplaçant une mission prise chez soi, pendant les dates du voyage (au moins 72 h avant : aucune pénalité).
create or replace function public.confier_pendant_voyage(p_reference text) returns text
language plpgsql security definer set search_path to '' as $$
declare d public.demandes; v public.voyages_cleaneur; r text;
begin
  select * into d from public.demandes where reference = p_reference and cleaneur_id = auth.uid() and statut = 'CONFIRMEE';
  if d.id is null then return 'etape'; end if;
  v := public.etape_voyage(d, auth.uid());
  if v.id is null then return 'hors_voyage'; end if;
  if d.creneau < now() + interval '72 hours' then return 'delai'; end if;
  r := public.remettre_en_urgence(p_reference, 'voyage');
  if r <> 'ok' then return r; end if;
  perform public.notifier(d.client_id, 'client', 'info', 'standard', 'Un remplaçant pour votre prestation',
    'Votre Cleaner est absent à cette date. Votre prestation est proposée à un autre Cleaner vérifié, aux mêmes conditions et sans frais pour vous. Vous serez prévenu dès qu''il l''aura acceptée.', d.reference);
  return 'ok';
end $$;

-- Missions disponibles : la règle du voyage s'ajoute aux règles existantes (même résultat pour un Cleaner sans voyage).
create or replace function public.missions_disponibles()
 returns table(reference text, rubrique_id text, creneau timestamp with time zone, flexible boolean, duree_min integer, nombre_cleaneurs smallint, estimation_c integer, sur_devis boolean, code_postal text, ville text, cree_le timestamp with time zone, urgence boolean, prime_urgence_c integer, choix_cleaneur text)
 language sql stable security definer set search_path to ''
as $function$
  select d.reference, d.rubrique_id, d.creneau, d.flexible, d.duree_min, d.nombre_cleaneurs, public.net_cleaneur_c(d, auth.uid()), d.sur_devis, d.code_postal, d.ville, d.cree_le,
         d.urgence, d.prime_urgence_c,
         case when d.urgence then 'directe' when public.favori_exclusif(d) then 'directe' when d.choix_cleaneur = 'favori' then 'candidatures' else coalesce(d.choix_cleaneur, 'candidatures') end
  from public.demandes d
  where public.cleaneur_actif() and d.statut = 'PUBLIEE' and d.cleaneur_id is null
    and (public.est_admin() or d.rubrique_id = any (coalesce((select p.prestations from public.profils p where p.id = auth.uid()), '{}')))
    and public.mission_visible(d) and public.qualifie(d) and not public.periode_fermee(d) and public.rc_pro_couvre(d) and public.test_autorise(d)
    and (public.est_admin() or public.equipe_pour(d, auth.uid()))
    and (public.est_admin() or public.voyage_compatible(d, auth.uid()))
  order by public.favori_exclusif(d) desc, d.urgence desc, d.creneau nulls last, d.cree_le
  limit 100;
$function$;

grant execute on function public.mes_voyages() to authenticated;
grant execute on function public.confier_pendant_voyage(text) to authenticated;
revoke execute on function public.voyage_compatible(public.demandes, uuid) from anon;
revoke execute on function public.etape_voyage(public.demandes, uuid) from anon;

-- ====================================================================================================================
-- Étapes 2 et 3 (19/12/2026) : voir base-voyage-2.sql (renforts de saison, Cleaners de passage, demande par zone, voyages passés).
