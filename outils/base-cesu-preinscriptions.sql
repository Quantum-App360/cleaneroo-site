-- Emploi CESU : état « inscriptions » (1er décembre 2026, décision de Vincent).
-- Le côté salarié est ouvert à tous : la page de présentation et l'espace Emploi CESU se voient, chacun peut se pré-inscrire
-- (profil d'emploi, pièce d'identité, charte). La mise en relation est gratuite pour le salarié et lui est expliquée.
-- Le côté employeur reste fermé : ni éligibilité dans la réservation, ni offres, ni candidatures, ni contrats, ni frais.
-- Il ne s'ouvre qu'en « public », toujours refusé par le serveur tant que les 8 points « Avant d'activer » ne sont pas cochés.
-- À exécuter après outils/base-cesu.sql. Rejouable.

-- 1. Côté employeur et offres : ancien sens de cesu_visible (public, ou aperçu pour la gestion et les testeurs).
create or replace function public.cesu_ouvert() returns boolean language plpgsql stable security definer set search_path = '' as $$
declare e text := public.cesu_etat_actuel(); courriel text;
begin
  if e = 'public' then return true; end if;
  if e not in ('apercu', 'inscriptions') or auth.uid() is null then return false; end if;
  if public.est_admin() then return true; end if;
  select lower(email) into courriel from auth.users where id = auth.uid();
  return courriel is not null and courriel = any (select lower(x) from unnest((select testeurs from public.cesu_reglages where id = 1)) x);
end $$;
grant execute on function public.cesu_ouvert() to anon, authenticated;

-- 2. Côté salarié : visible de tous en « inscriptions ».
create or replace function public.cesu_visible() returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  return public.cesu_etat_actuel() = 'inscriptions' or public.cesu_ouvert();
end $$;
grant execute on function public.cesu_visible() to anon, authenticated;

-- 3. Éligibilité d'une demande (réservation, offre d'emploi) : seulement si le côté employeur est ouvert.
create or replace function public.cesu_eligible(p_rubrique text, p_formule text, p_espace_personnel boolean, p_usage text, p_minutes integer)
returns text language plpgsql stable security definer set search_path = '' as $$
declare r public.cesu_reglages;
begin
  select * into r from public.cesu_reglages where id = 1;
  if not public.cesu_ouvert() then return 'coupe'; end if;
  if not coalesce(p_espace_personnel, false) then return 'pas_particulier'; end if;
  if p_rubrique is distinct from 'home' and not (p_rubrique = 'windows' and r.vitres) then return 'rubrique'; end if;
  if p_formule is distinct from 'regulier' and not (p_formule = 'ponctuel' and r.ponctuel) then return 'formule'; end if;
  if coalesce(p_usage, '') not in ('principale', 'secondaire') then return 'usage_logement'; end if;
  if p_minutes is null or p_minutes < r.semaine_min_minutes or p_minutes > r.semaine_max_minutes or p_minutes % r.semaine_pas_minutes <> 0 then return 'heures'; end if;
  return 'ok';
end $$;
grant execute on function public.cesu_eligible(text, text, boolean, text, integer) to authenticated;

-- 4. Offres près du salarié validé : seulement si le côté employeur est ouvert.
create or replace function public.cesu_offres_proches() returns table (id uuid, ville text, code_postal text, km numeric, minutes_semaine smallint,
  rythme text, creneaux jsonb, taches text[], debut_souhaite date, animaux boolean, salaire_propose_c integer, deja_candidat boolean)
language sql stable security definer set search_path = '' as $$
  select o.id, o.ville, o.code_postal,
    case when c.lat is not null and o.lat is not null then round(public.km_entre(c.lat, c.lon, round(o.lat::numeric, 2)::float8, round(o.lon::numeric, 2)::float8)::numeric, 0) end,
    o.minutes_semaine, o.rythme, o.creneaux, o.taches, o.debut_souhaite, o.animaux, o.salaire_propose_c,
    exists (select 1 from public.cesu_candidatures k where k.offre_id = o.id and k.salarie_id = c.id)
  from public.cesu_offres o join public.cesu_profils c on c.id = auth.uid() and c.statut = 'VALIDE'
  where o.statut = 'PUBLIEE' and public.cesu_ouvert() and o.employeur_id <> c.id
    and (c.lat is null or o.lat is null or public.km_entre(c.lat, c.lon, o.lat, o.lon) <= c.rayon_km or o.code_postal = c.code_postal)
  order by o.cree_le desc limit 50;
$$;
revoke all on function public.cesu_offres_proches() from public, anon;
grant execute on function public.cesu_offres_proches() to authenticated;

-- 5. La gestion peut choisir « inscriptions » (sans la liste « Avant d'activer », qui ne concerne que « public »).
create or replace function public.cesu_changer_etat(p_etat text) returns text language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin() then return 'interdit'; end if;
  if p_etat not in ('off', 'apercu', 'inscriptions', 'public') then return 'etat'; end if;
  if p_etat = 'public' and (cardinality(public.cesu_manques_activation()) > 0
     or not (select contrat_valide from public.cesu_reglages where id = 1)) then
    return 'manque:' || array_to_string(public.cesu_manques_activation(), ',');
  end if;
  update public.infos_cleaneroo set valeur = p_etat where cle = 'cesu_etat';
  return 'ok';
end $$;
revoke all on function public.cesu_changer_etat(text) from public, anon;
grant execute on function public.cesu_changer_etat(text) to authenticated;

-- 6. Ouverture des pré-inscriptions (demande de Vincent du 1er décembre, 23 h).
update public.infos_cleaneroo set valeur = 'inscriptions' where cle = 'cesu_etat' and valeur in ('apercu', 'off');

-- Contrôle :
-- select public.cesu_etat_actuel() etat,
--   exists (select 1 from pg_proc where proname = 'cesu_ouvert') ouvert,
--   pg_get_functiondef('public.cesu_eligible(text,text,boolean,text,integer)'::regprocedure) like '%cesu_ouvert()%' eligible_ferme,
--   pg_get_functiondef('public.cesu_changer_etat(text)'::regprocedure) like '%inscriptions%' gestion;
