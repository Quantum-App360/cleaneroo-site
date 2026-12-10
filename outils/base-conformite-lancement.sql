-- Conformité et lancement (10/12/2026, accord de Michael : « applique moi tout de 1 à 7 »).
-- 1. Seuil social L7342 (13 % du plafond annuel de la sécurité sociale) : mon_seuil_social() pour le Cleaneur, admin_seuil_social() pour la gestion.
--    Chiffre d'affaires retenu = prix des prestations terminées dans l'année civile (estimation_c, frais de trajet acceptés compris),
--    mesure prudente : elle ne sous-estime pas ce que le Cleaneur réalise sur la plateforme. Salariés CESU non concernés (employés du particulier).
-- 2. admin_conformite() : les éléments du dossier « niveau 4 » (contrats, prix, refus sans sanction, seuil, assurances, CESU).
-- 3. carte_ouverture() et prevenir_ville() : où ouvrir, et prévenir les inscrits d'une ville (seulement réservations ouvertes).
-- 4. admin_anomalies() : ce qui cloche, pour les agents du back-office (aucune action automatique).
-- 5. admin_parrainage() : suivi des parrainages (les récompenses restent celles de base-parrainage-sans-tresorerie.sql).

create table if not exists public.plafonds_secu (annee smallint primary key, pass_c integer not null);
insert into public.plafonds_secu values (2025, 4710000), (2026, 4806000), (2027, 4890000)
  on conflict (annee) do update set pass_c = excluded.pass_c;
alter table public.plafonds_secu enable row level security;
drop policy if exists plafonds_lecture on public.plafonds_secu;
create policy plafonds_lecture on public.plafonds_secu for select using (true);

create or replace function public.seuil_social_c(p_annee int) returns integer language sql stable set search_path to '' as $$
  select round(13 * coalesce((select pass_c from public.plafonds_secu where annee = p_annee),
                             (select pass_c from public.plafonds_secu order by annee desc limit 1)) / 100.0)::int;
$$;

create or replace function public.ca_plateforme_c(p_cleaneur uuid, p_annee int) returns integer language sql stable security definer set search_path to '' as $$
  select coalesce(sum(d.estimation_c + coalesce((select pr.frais_c from public.propositions pr
                    where pr.reference = d.reference and pr.cleaneur_id = p_cleaneur and pr.statut = 'ACCEPTEE' limit 1), 0)), 0)::int
    from public.demandes d
   where d.cleaneur_id = p_cleaneur and d.statut = 'TERMINEE'
     and extract(year from (coalesce(d.creneau, d.maj_le) at time zone 'Europe/Paris')) = p_annee;
$$;
revoke all on function public.ca_plateforme_c(uuid, int) from public, anon, authenticated;

create or replace function public.mon_seuil_social() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a int := extract(year from now() at time zone 'Europe/Paris'); ca int; s int;
begin
  if auth.uid() is null then return null; end if;
  ca := public.ca_plateforme_c(auth.uid(), a); s := public.seuil_social_c(a);
  return jsonb_build_object('annee', a, 'ca_c', ca, 'seuil_c', s, 'pass_c', (select pass_c from public.plafonds_secu where annee = a),
    'pct', case when s > 0 then least(100, round(100.0 * ca / s)) else 0 end, 'atteint', ca >= s);
end $$;
grant execute on function public.mon_seuil_social() to authenticated;

create or replace function public.admin_seuil_social() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a int := extract(year from now() at time zone 'Europe/Paris'); s int := public.seuil_social_c(a);
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  return jsonb_build_object('annee', a, 'seuil_c', s, 'liste', coalesce((select jsonb_agg(x order by (x->>'pct')::numeric desc) from (
    select jsonb_build_object('id', p.id, 'prenom', p.prenom, 'nom', p.nom, 'ville', p.ville, 'ca_c', c.ca,
           'pct', round(100.0 * c.ca / greatest(s, 1)), 'atteint', c.ca >= s) x
      from public.profils p cross join lateral (select public.ca_plateforme_c(p.id, a) ca) c
     where 'cleaneur' = any (p.statuts) and p.role <> 'admin' and c.ca > 0) y), '[]'::jsonb));
end $$;
grant execute on function public.admin_seuil_social() to authenticated;

create or replace function public.admin_conformite() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a int := extract(year from now() at time zone 'Europe/Paris'); s int := public.seuil_social_c(a);
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  return jsonb_build_object(
    'le', now(), 'annee', a, 'seuil_c', s, 'contrat_actuel', public.contrat_version_actuelle(),
    'cleaneurs', (select jsonb_build_object(
        'inscrits', count(*), 'valides', count(*) filter (where p.dossier = 'VALIDE'),
        'contrat_actuel', count(*) filter (where p.contrat_version = public.contrat_version_actuelle() and p.contrat_signe_le is not null),
        'contrat_ancien', count(*) filter (where p.contrat_signe_le is not null and p.contrat_version is distinct from public.contrat_version_actuelle()),
        'sans_contrat_valides', count(*) filter (where p.dossier = 'VALIDE' and p.contrat_signe_le is null),
        'bannis', count(*) filter (where p.banni_le is not null))
      from public.profils p where 'cleaneur' = any (p.statuts) and p.role <> 'admin'),
    'versions', coalesce((select jsonb_agg(jsonb_build_object('version', v, 'n', n) order by v desc) from (
        select coalesce(p.contrat_version, '—') v, count(*) n from public.profils p
         where 'cleaneur' = any (p.statuts) and p.role <> 'admin' and p.contrat_signe_le is not null group by 1) z), '[]'::jsonb),
    'assurances', (select jsonb_build_object(
        'rc_pro_valides', count(distinct d.cleaneur_id) filter (where d.statut = 'ACCEPTE' and (d.expire_le is null or d.expire_le >= current_date)),
        'rc_pro_expirees', count(distinct d.cleaneur_id) filter (where d.statut = 'ACCEPTE' and d.expire_le < current_date))
      from public.documents_cleaneur d where d.type = 'rc_pro'),
    'missions', (select jsonb_build_object(
        'propositions', count(*), 'acceptees', count(*) filter (where pr.statut = 'ACCEPTEE'),
        'retirees_par_cleaneur', count(*) filter (where pr.statut = 'RETIREE'),
        'refusees_par_client', count(*) filter (where pr.statut = 'REFUSEE'),
        'avec_frais', count(*) filter (where coalesce(pr.frais_c, 0) > 0),
        'prix_different', count(*) filter (where pr.prix_c is distinct from (select d.estimation_c from public.demandes d where d.reference = pr.reference)))
      from public.propositions pr where extract(year from pr.cree_le) = a),
    'avertissements', coalesce((select jsonb_agg(jsonb_build_object('motif', m, 'n', n)) from (
        select left(av.motif, 80) m, count(*) n from public.avertissements_cleaneur av group by 1 order by 2 desc limit 10) z), '[]'::jsonb),
    'seuil', (select jsonb_build_object('atteint', count(*) filter (where (x->>'atteint')::boolean), 'proches', count(*) filter (where (x->>'pct')::int >= 70 and not (x->>'atteint')::boolean))
      from jsonb_array_elements(public.admin_seuil_social()->'liste') x),
    'cesu', (select jsonb_build_object('contrats', count(*), 'signes_deux', count(*) filter (where c.signe_employeur_le is not null and c.signe_salarie_le is not null),
        'employeurs', count(distinct c.employeur_id), 'heures_max_semaine', max(c.minutes_semaine) / 60.0)
      from public.cesu_contrats c),
    'cesu_passages_sans_contrat', (select count(*) from public.cesu_passages cp join public.cesu_contrats c on c.id = cp.contrat_id
        where c.signe_employeur_le is null or c.signe_salarie_le is null));
end $$;
grant execute on function public.admin_conformite() to authenticated;

-- Ouverture ville par ville ------------------------------------------------------------------------------------------------
create table if not exists public.ouvertures_villes (
  id uuid primary key default gen_random_uuid(), ville text not null, par uuid, le timestamptz not null default now(),
  comptes int not null default 0, attentes int not null default 0);
alter table public.ouvertures_villes enable row level security;
drop policy if exists ouvertures_admin on public.ouvertures_villes;
create policy ouvertures_admin on public.ouvertures_villes for select using (public.est_admin());

create or replace function public.carte_ouverture() returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  return (with p as (select pr.*, case when 'cleaneur' = any (pr.statuts) then 'cleaneur' else pr.espace end cat
                       from public.profils pr where pr.role <> 'admin' and not coalesce(pr.compte_test, false)),
  brut as (
    select lower(trim(a.ville)) cle, a.ville v, a.code_postal cp, a.lat, a.lon, 'attente' k from public.attente_secteur a where a.reprise_le is null and coalesce(a.ville, '') <> ''
    union all select lower(trim(x.ville)), x.ville, x.code_postal, coalesce(x.adresse_lat, x.zone_lat), coalesce(x.adresse_lon, x.zone_lon), 'client' from p x where x.cat <> 'cleaneur' and coalesce(x.ville, '') <> ''
    union all select lower(trim(i.ville)), i.ville, i.code_postal, null, null, 'formulaire' from public.inscriptions i where i.type <> 'cleaneur' and coalesce(i.ville, '') <> ''
    union all select lower(trim(c.ville)), c.ville, c.code_postal, c.lat, c.lon, 'cesu' from public.cesu_profils c where coalesce(c.ville, '') <> ''),
  v as (select cle, min(v) ville, min(cp) code_postal, avg(lat) lat, avg(lon) lon,
          count(*) filter (where k = 'attente') attente, count(*) filter (where k = 'client') clients,
          count(*) filter (where k = 'formulaire') formulaires, count(*) filter (where k = 'cesu') cesu
          from brut group by cle)
  select coalesce(jsonb_agg(jsonb_build_object('ville', v.ville, 'code_postal', v.code_postal, 'lat', v.lat, 'lon', v.lon,
      'attente', v.attente, 'clients', v.clients, 'formulaires', v.formulaires, 'cesu', v.cesu,
      'valides', case when v.lat is null then null else (select count(*) from p c where c.cat = 'cleaneur' and c.dossier = 'VALIDE' and c.banni_le is null
                   and c.zone_lat is not null and public.km_entre(c.zone_lat, c.zone_lon, v.lat, v.lon) <= least(coalesce(c.zone_km, 20), 50)) end,
      'en_cours', case when v.lat is null then null else (select count(*) from p c where c.cat = 'cleaneur' and coalesce(c.dossier, 'BROUILLON') <> 'VALIDE'
                   and c.zone_lat is not null and public.km_entre(c.zone_lat, c.zone_lon, v.lat, v.lon) <= least(coalesce(c.zone_km, 20), 50)) end,
      'prevenue_le', (select max(o.le) from public.ouvertures_villes o where lower(o.ville) = v.cle))
      order by v.attente + v.clients + v.formulaires desc), '[]'::jsonb) from v);
end $$;
grant execute on function public.carte_ouverture() to authenticated;

create or replace function public.prevenir_ville(p_ville text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare n int := 0; m int := 0; r record; cle text := lower(trim(p_ville));
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  if not public.reservations_ouvertes() then return jsonb_build_object('erreur', 'fermees'); end if;
  if cle = '' then return jsonb_build_object('erreur', 'ville'); end if;
  for r in select p.id from public.profils p where p.role <> 'admin' and not ('cleaneur' = any (p.statuts)) and lower(trim(p.ville)) = cle
             and not exists (select 1 from public.notifications x where x.destinataire = p.id and x.titre = 'Cleaneroo est ouvert dans votre ville') loop
    perform public.notifier(r.id, 'client', 'info', 'important', 'Cleaneroo est ouvert dans votre ville',
      'Les réservations sont ouvertes à ' || initcap(p_ville) || '. Vous pouvez réserver votre premier ménage dès maintenant.', null);
    n := n + 1;
  end loop;
  update public.attente_secteur set prevenu_le = now() where prevenu_le is null and reprise_le is null and lower(trim(ville)) = cle;
  get diagnostics m = row_count;
  insert into public.ouvertures_villes (ville, par, comptes, attentes) values (initcap(p_ville), auth.uid(), n, m);
  return jsonb_build_object('comptes', n, 'attentes', m,
    'formulaires', (select coalesce(jsonb_agg(i.email), '[]'::jsonb) from public.inscriptions i where lower(trim(i.ville)) = cle and i.type <> 'cleaneur' and coalesce(i.email, '') <> ''));
end $$;
grant execute on function public.prevenir_ville(text) to authenticated;

-- Ce qui cloche (agents du back-office) ------------------------------------------------------------------------------------
create or replace function public.admin_anomalies() returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  return jsonb_build_object(
    'sans_cleaneur', (select count(*) from public.demandes d where d.statut = 'PUBLIEE' and d.cleaneur_id is null and d.cree_le < now() - interval '24 hours'),
    'frais_en_attente', (select count(*) from public.propositions pr where pr.statut = 'EN_ATTENTE' and coalesce(pr.frais_c, 0) > 0 and pr.cree_le < now() - interval '12 hours'),
    'cesu_a_confirmer', (select count(*) from public.cesu_passages cp where cp.statut = 'A_CONFIRMER' and cp.maj_le < now() - interval '3 days'),
    'cesu_desaccords', (select count(*) from public.cesu_passages cp where cp.statut = 'DESACCORD'),
    'cesu_mois_retard', (select count(*) from public.cesu_mois m where m.statut = 'EN_RETARD'),
    'telephones_doubles', (select coalesce(jsonb_agg(jsonb_build_object('telephone', right(t, 4), 'n', n)), '[]'::jsonb) from (
        select regexp_replace(p.telephone, '\D', '', 'g') t, count(*) n from public.profils p
         where coalesce(p.telephone, '') <> '' and p.role <> 'admin' and not coalesce(p.compte_test, false) group by 1 having count(*) > 1) z),
    'annulations_repetees', (select count(*) from (select d.client_id from public.demandes d where d.statut = 'ANNULEE' and d.maj_le > now() - interval '30 days'
        and d.client_id is not null group by 1 having count(*) >= 3) z),
    'rc_pro_expirees', (select count(distinct d.cleaneur_id) from public.documents_cleaneur d join public.profils p on p.id = d.cleaneur_id and p.dossier = 'VALIDE'
        where d.statut = 'ACCEPTE' and d.expire_le < current_date and d.type = 'rc_pro'),
    'seuil_proches', (select count(*) from jsonb_array_elements(public.admin_seuil_social()->'liste') x where (x->>'pct')::int >= 70));
end $$;
grant execute on function public.admin_anomalies() to authenticated;

-- Parrainage (suivi) -------------------------------------------------------------------------------------------------------
create or replace function public.admin_parrainage() returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  return jsonb_build_object(
    'par_statut', coalesce((select jsonb_object_agg(statut, n) from (select statut, count(*) n from public.parrainages group by 1) z), '{}'::jsonb),
    'par_type', coalesce((select jsonb_object_agg(type, n) from (select type, count(*) n from public.parrainages group by 1) z), '{}'::jsonb),
    'trente_jours', (select count(*) from public.parrainages where cree_le > now() - interval '30 days'),
    'ambassadeurs', (select count(*) from public.profils where ambassadeur_jusqu > now()),
    'avantages_actifs', (select coalesce(sum(restant), 0) from public.avantages where restant > 0 and expire_le > now()),
    'meilleurs', coalesce((select jsonb_agg(jsonb_build_object('prenom', p.prenom, 'nom', left(coalesce(p.nom, ''), 1), 'ville', p.ville, 'code', p.code_parrainage,
        'filleuls', z.n, 'recompenses', z.r) order by z.n desc) from (
        select parrain_id, count(*) n, count(*) filter (where statut = 'recompense') r from public.parrainages group by 1 order by 2 desc limit 10) z
        join public.profils p on p.id = z.parrain_id), '[]'::jsonb),
    'derniers', coalesce((select jsonb_agg(jsonb_build_object('le', x.cree_le, 'type', x.type, 'statut', x.statut, 'parrain', pp.prenom, 'filleul', pf.prenom) order by x.cree_le desc) from (
        select * from public.parrainages order by cree_le desc limit 20) x
        left join public.profils pp on pp.id = x.parrain_id left join public.profils pf on pf.id = x.filleul_id), '[]'::jsonb));
end $$;
grant execute on function public.admin_parrainage() to authenticated;
