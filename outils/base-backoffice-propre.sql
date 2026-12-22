-- Back-office remis d'aplomb (22/12/2026, demande de Michael « corrige la base du back-office »).
-- Mêmes règles partout que tableau_prelancement() : administrateurs et comptes de test exclus ; un salarié CESU sans demande
-- n'est pas un client. Rejouable sans risque. Appliqué avec base-connu-par.sql et base-objectifs-lancement.sql.

-- 1. Villes où recruter : plus d'attentes des administrateurs ni des comptes de test, plus d'attentes déjà reprises.
create or replace function public.secteurs_a_recruter()
returns table(ville text, rubrique_id text, en_attente integer, pre_reservations integer, a_prevenir integer)
language sql stable security definer set search_path to '' as $$
  with equipe as (select p.id from public.profils p where p.role = 'admin' or p.compte_test),
  a as (
    select initcap(trim(x.ville)) v, x.rubrique_id r, count(*) filter (where x.prevenu_le is null) n, count(*) filter (where x.prevenu_le is not null) p
      from public.attente_secteur x
     where x.reprise_le is null and (x.client_id is null or x.client_id not in (select id from equipe))
     group by 1, 2),
  d as (
    select initcap(trim(y.ville)) v, y.rubrique_id r, count(*) n from public.demandes y
     where y.prelancement and coalesce(y.statut::text, '') <> 'ANNULEE'
       and (y.client_id is null or y.client_id not in (select id from equipe)) group by 1, 2)
  select coalesce(a.v, d.v), coalesce(a.r, d.r), coalesce(a.n, 0)::int, coalesce(d.n, 0)::int, coalesce(a.p, 0)::int
    from a full join d on a.v = d.v and a.r = d.r
   where public.est_admin()
   order by coalesce(a.n, 0) + coalesce(d.n, 0) desc, 1, 2;
$$;

-- 2. Carte d'ouverture : un salarié CESU sans demande n'est pas compté comme client ; attentes de l'équipe exclues.
create or replace function public.carte_ouverture() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  return (with p as (select pr.*, case when 'cleaneur' = any (pr.statuts) then 'cleaneur'
                                       when exists (select 1 from public.cesu_profils cp where cp.id = pr.id)
                                        and not exists (select 1 from public.demandes dd where dd.client_id = pr.id) then 'salarie_cesu'
                                       else pr.espace end cat
                       from public.profils pr where pr.role <> 'admin' and not coalesce(pr.compte_test, false)),
  equipe as (select x.id from public.profils x where x.role = 'admin' or x.compte_test),
  brut as (
    select lower(trim(a.ville)) cle, a.ville v, a.code_postal cp, a.lat, a.lon, 'attente' k from public.attente_secteur a
     where a.reprise_le is null and coalesce(a.ville, '') <> '' and (a.client_id is null or a.client_id not in (select id from equipe))
    union all select lower(trim(x.ville)), x.ville, x.code_postal, coalesce(x.adresse_lat, x.zone_lat), coalesce(x.adresse_lon, x.zone_lon), 'client'
      from p x where x.cat not in ('cleaneur', 'salarie_cesu') and coalesce(x.ville, '') <> ''
    union all select lower(trim(i.ville)), i.ville, i.code_postal, null, null, 'formulaire' from public.inscriptions i where i.type <> 'cleaneur' and coalesce(i.ville, '') <> ''
    union all select lower(trim(c.ville)), c.ville, c.code_postal, c.lat, c.lon, 'cesu' from public.cesu_profils c
      where coalesce(c.ville, '') <> '' and c.id not in (select id from equipe)),
  v as (select cle, min(v) ville, min(cp) code_postal, avg(lat) lat, avg(lon) lon,
          count(*) filter (where k = 'attente') attente, count(*) filter (where k = 'client') clients,
          count(*) filter (where k = 'formulaire') formulaires, count(*) filter (where k = 'cesu') cesu
          from brut group by cle)
  select coalesce(jsonb_agg(jsonb_build_object('ville', v.ville, 'code_postal', v.code_postal, 'lat', v.lat, 'lon', v.lon,
      'attente', v.attente, 'clients', v.clients, 'formulaires', v.formulaires, 'cesu', v.cesu,
      'valides', case when v.lat is null then null else (select count(*) from p c where c.cat = 'cleaneur' and c.dossier = 'VALIDE' and c.banni_le is null
                   and c.zone_lat is not null and public.km_entre(c.zone_lat, c.zone_lon, v.lat, v.lon) <= least(coalesce(c.zone_km, 20), 200)) end,
      'en_cours', case when v.lat is null then null else (select count(*) from p c where c.cat = 'cleaneur' and coalesce(c.dossier, 'BROUILLON') <> 'VALIDE'
                   and c.zone_lat is not null and public.km_entre(c.zone_lat, c.zone_lon, v.lat, v.lon) <= least(coalesce(c.zone_km, 20), 200)) end,
      'prevenue_le', (select max(o.le) from public.ouvertures_villes o where lower(o.ville) = v.cle))
      order by v.attente + v.clients + v.formulaires desc), '[]'::jsonb) from v);
end $$;

-- 3. « À faire » : pièces CESU envoyées comptées ; administrateurs exclus des Cleaners validés sans secteur.
create or replace function public.a_faire_admin() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare r jsonb := '{}'::jsonb; x jsonb;
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  begin   -- salariés CESU : dossier envoyé, ou pièce d'identité / autorisation parentale envoyée et pas encore décidée
    select jsonb_build_object('n', count(*), 'plus_ancien', min(c.maj_le)) into x
      from public.cesu_profils c join public.profils p on p.id = c.id
     where not p.compte_test and c.statut <> 'RETIRE'
       and (c.statut = 'EN_VERIFICATION' or (c.statut <> 'VALIDE' and exists (select 1 from public.documents_cleaneur d
             where d.cleaneur_id = c.id and d.type in ('identite', 'autorisation_parentale') and d.statut = 'A_VERIFIER')));
    r := r || jsonb_build_object('cesu_a_valider', x);
  exception when others then r := r || jsonb_build_object('cesu_a_valider', null); end;
  begin
    select jsonb_build_object('n', count(*), 'echeance', min(s.echeance), 'en_retard', count(*) filter (where s.echeance < now())) into x
      from public.demandes_support s where s.statut in ('A_VALIDER', 'EN_COURS');
    r := r || jsonb_build_object('support_a_valider', x);
  exception when others then r := r || jsonb_build_object('support_a_valider', null); end;
  begin
    select jsonb_build_object('n', count(*), 'plus_ancienne', min(a.cree_le)) into x
      from public.analyses_ia a where a.etat = 'validation_humaine' and a.traite_le is null and a.cree_le > now() - interval '30 days';
    r := r || jsonb_build_object('ia_a_reprendre', x);
  exception when others then r := r || jsonb_build_object('ia_a_reprendre', null); end;
  begin
    select jsonb_build_object('n', count(*), 'noms', coalesce(jsonb_agg(btrim(coalesce(p.prenom, '') || ' ' || left(coalesce(p.nom, ''), 1)) order by p.valide_le), '[]'::jsonb)) into x
      from public.profils p where 'cleaneur' = any (p.statuts) and p.dossier = 'VALIDE' and p.banni_le is null and not p.compte_test
       and p.role <> 'admin' and (p.zone_lat is null or p.zone_lon is null);
    r := r || jsonb_build_object('valides_sans_secteur', x);
  exception when others then r := r || jsonb_build_object('valides_sans_secteur', null); end;
  r := r || jsonb_build_object('comptes_test', (select coalesce(jsonb_agg(p.id), '[]'::jsonb) from public.profils p where p.compte_test));
  return r;
end $$;

-- 4. Carte des Cleaners : administrateurs et comptes de test retirés.
create or replace function public.carte_cleaneurs()
returns table(id uuid, prenom text, nom text, type text, raison_sociale text, telephone text, adresse text, code_postal text, ville text,
  lat double precision, lon double precision, precision_position text, zone_lat double precision, zone_lon double precision, zone_km smallint,
  dossier text, entreprise_etat text, siret text, alertes text[], inscrit_le timestamp with time zone)
language sql stable security definer set search_path to '' as $$
  select p.id, p.prenom, p.nom,
    case when p.employeur_id is not null then 'salarie' when coalesce(p.societe, '') <> '' and coalesce(p.siret_societe, '') <> '' then 'societe' else 'independant' end,
    coalesce(nullif(p.raison_sociale, ''), p.societe, ''), coalesce(p.telephone, ''), coalesce(p.adresse, ''), coalesce(p.code_postal, ''), coalesce(p.ville, ''),
    coalesce(p.adresse_lat, p.zone_lat), coalesce(p.adresse_lon, p.zone_lon),
    case when p.adresse_lat is not null then 'adresse' when p.zone_lat is not null then 'commune' else 'aucune' end,
    p.zone_lat, p.zone_lon, p.zone_km, coalesce(p.dossier, ''), coalesce(p.entreprise_etat, ''), coalesce(p.siret, ''),
    coalesce(p.inscription_alertes, '{}'), p.cree_le
  from public.profils p
  where public.est_admin() and 'cleaneur' = any (coalesce(p.statuts, '{}')) and p.banni_le is null
    and p.role <> 'admin' and not coalesce(p.compte_test, false)
  order by p.cree_le desc;
$$;

-- 5. Informations de la société, saisies depuis « Ouverture des réservations » (administrateurs seulement).
create or replace function public.enregistrer_infos_societe(p_raison_sociale text, p_siret text, p_adresse text) returns text
language plpgsql security definer set search_path to '' as $$
declare s text := regexp_replace(coalesce(p_siret, ''), '\s', '', 'g');
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  if s <> '' and s !~ '^[0-9]{14}$' then return 'siret'; end if;
  if nullif(btrim(coalesce(p_raison_sociale, '')), '') is not null then
    insert into public.infos_cleaneroo (cle, valeur) values ('raison_sociale', left(btrim(p_raison_sociale), 120))
      on conflict (cle) do update set valeur = excluded.valeur; end if;
  if s <> '' then
    insert into public.infos_cleaneroo (cle, valeur) values ('siret', s) on conflict (cle) do update set valeur = excluded.valeur; end if;
  if nullif(btrim(coalesce(p_adresse, '')), '') is not null then
    insert into public.infos_cleaneroo (cle, valeur) values ('adresse', left(btrim(p_adresse), 200))
      on conflict (cle) do update set valeur = excluded.valeur; end if;
  return 'ok';
end $$;
revoke all on function public.enregistrer_infos_societe(text, text, text) from public, anon;
grant execute on function public.enregistrer_infos_societe(text, text, text) to authenticated;

-- 6. Demandes de rappel : date à laquelle l'équipe a rappelé.
alter table public.inscriptions add column if not exists rappele_le timestamptz;
create or replace function public.marquer_rappele(p_id uuid, p_rappele boolean default true) returns boolean
language plpgsql security definer set search_path to '' as $$
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  update public.inscriptions set rappele_le = case when p_rappele then now() end where id = p_id;
  return found;
end $$;
revoke all on function public.marquer_rappele(uuid, boolean) from public, anon;
grant execute on function public.marquer_rappele(uuid, boolean) to authenticated;
