-- APPLIQUÉ en production le 9 décembre 2026 (13 h 25), sur « publie » de Vincent : les 6 contrôles à true.
-- Back-office : des chiffres justes et un accueil qui dit tout ce qui attend (9 décembre 2026, demande de Vincent,
-- points 1, 2 et 5 de claude/revue-espace-admin-en-direct-9-decembre.md). Aucun prix n'est touché.
--
-- 1. Salariés CESU ≠ clients. Un compte qui a un profil Emploi CESU (table cesu_profils) et aucune demande en tant que client
--    est compté comme « salarié CESU » : plus dans les clients, ni dans les secteurs, ni dans la courbe des clients.
--    Les alertes « Adresse client à vérifier » et « Client sans Cleaner à proximité » ne partent plus pour eux.
--    « Tous les comptes » reçoit les colonnes salarie_cesu, cesu_statut et compte_test.
-- 2. Compte de test. Nouvelle case profils.compte_test (réservée aux administrateurs, fonction admin_marquer_test) : un compte
--    de test sort des chiffres du pré-lancement, des secteurs et de la liste « À faire ». Ses données restent intactes.
-- 3. « À faire » complet. Nouvelle fonction a_faire_admin() : salariés CESU à valider, demandes de support à valider (avec la
--    prochaine échéance et les retards), analyses de Cleaneroo AI à reprendre, Cleaners validés sans secteur, comptes de test.
--    Chaque morceau est calculé à part : s'il échoue, il vaut null et le reste s'affiche.
-- 4. risques_contournement réparée (« subquery uses ungrouped column x.societe_id ») : l'identifiant du professionnel est calculé
--    une fois (pro_id) dans une sous-requête, regroupé et réutilisé partout. Comptes de test exclus.
--
-- Écrit à partir des définitions EN BASE le 9/12 à 13 h 20 (tableau_prelancement en base contient les blocs hôtellerie et
-- conciergeries, absents du dépôt : repris à l'identique). inscription_client et verifier_secteur_client sont modifiées en
-- place (ajout d'une condition), sans réécrire le reste. Rejouable. Tout ou rien : si une étape échoue, rien n'est changé.

-- Sécurité : les fonctions réécrites doivent être celles relues le 9/12 à 13 h 20 (ou déjà mises à jour par ce script).
do $$
declare v record;
begin
  for v in select * from (values ('tableau_prelancement', '1fd67158df52efbb70d1271bc1290209', 'salarie_cesu'),
                                 ('risques_contournement', '4cca4c6f56f68e0fc7ad8060288a9e1d', 'pro_id'),
                                 ('admin_liste_comptes', '5bc772272e569645a64f430a62c344d9', 'salarie_cesu')) t(nom, empreinte, marque) loop
    if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = v.nom and md5(p.prosrc) <> v.empreinte and position(v.marque in p.prosrc) = 0) then
      raise exception '% a changé en base depuis sa relecture : script arrêté, rien n''a été modifié', v.nom;
    end if;
  end loop;
end $$;

-- 0. Compte de test ---------------------------------------------------------------------------------------------------------
alter table public.profils add column if not exists compte_test boolean not null default false;

create or replace function public.admin_marquer_test(p_id uuid, p_test boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin() then raise exception 'Réservé aux administrateurs'; end if;
  update public.profils set compte_test = coalesce(p_test, false) where id = p_id;
  return found;
end $$;
revoke all on function public.admin_marquer_test(uuid, boolean) from public, anon;
grant execute on function public.admin_marquer_test(uuid, boolean) to authenticated;

-- 1. Tableau du pré-lancement : salariés CESU à part, comptes de test exclus ---------------------------------------------------
create or replace function public.tableau_prelancement() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare r jsonb;
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  with p as (select pr.*, case when 'cleaneur' = any (pr.statuts) then 'cleaneur'
                               when exists (select 1 from public.cesu_profils cp where cp.id = pr.id)
                                and not exists (select 1 from public.demandes d where d.client_id = pr.id) then 'salarie_cesu'
                               else pr.espace end as cat
               from public.profils pr where pr.role <> 'admin' and not pr.compte_test),
  jours as (select d::date j from generate_series((now() at time zone 'Europe/Paris')::date - 29, (now() at time zone 'Europe/Paris')::date, interval '1 day') d),
  zones as (
    select lower(coalesce(nullif(a.ville, ''), '?')) cle, min(a.ville) ville, avg(a.lat) lat, avg(a.lon) lon, count(*) attente
      from public.attente_secteur a where a.reprise_le is null
       and (a.client_id is null or not exists (select 1 from public.profils x where x.id = a.client_id and (x.role = 'admin' or x.compte_test)))
     group by 1
    union all
    select lower(pr.ville), min(pr.ville), null, null, 0 from p pr where pr.cat not in ('cleaneur', 'salarie_cesu') and coalesce(pr.ville, '') <> '' group by 1),
  secteurs as (
    select z.cle, min(z.ville) ville, sum(z.attente) attente, avg(z.lat) lat, avg(z.lon) lon,
      (select count(*) from p pr where pr.cat not in ('cleaneur', 'salarie_cesu') and lower(pr.ville) = z.cle) clients
      from zones z group by z.cle)
  select jsonb_build_object(
    'totaux', (select jsonb_object_agg(cat, n) from (select cat, count(*) n from p group by cat) x),
    'jours', (select jsonb_agg(jsonb_build_object('jour', j.j,
               'clients', (select count(*) from p where p.cat not in ('cleaneur', 'salarie_cesu') and (p.cree_le at time zone 'Europe/Paris')::date = j.j),
               'cleaneurs', (select count(*) from p where p.cat = 'cleaneur' and (p.cree_le at time zone 'Europe/Paris')::date = j.j),
               'salaries_cesu', (select count(*) from p where p.cat = 'salarie_cesu' and (p.cree_le at time zone 'Europe/Paris')::date = j.j)) order by j.j) from jours j),
    'dossiers', (select jsonb_object_agg(coalesce(dossier, 'BROUILLON'), n) from (select dossier, count(*) n from p where p.cat = 'cleaneur' group by dossier) x),
    'secteurs', (select coalesce(jsonb_agg(jsonb_build_object('ville', s.ville, 'clients', s.clients, 'attente', s.attente,
                   'valides', case when s.lat is null then null else (select count(*) from p c where c.cat = 'cleaneur' and c.dossier = 'VALIDE' and c.banni_le is null and c.zone_lat is not null
                                and public.km_entre(c.zone_lat, c.zone_lon, s.lat, s.lon) <= least(coalesce(c.zone_km, 20), 50)) end,
                   'en_cours', case when s.lat is null then null else (select count(*) from p c where c.cat = 'cleaneur' and coalesce(c.dossier, 'BROUILLON') <> 'VALIDE' and c.zone_lat is not null
                                and public.km_entre(c.zone_lat, c.zone_lon, s.lat, s.lon) <= least(coalesce(c.zone_km, 20), 50)) end)
                 order by s.attente desc, s.clients desc), '[]'::jsonb) from (select * from secteurs order by attente desc, clients desc limit 40) s),
    'incidents', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'erreur', i.erreur, 'le', i.cree_le) order by i.cree_le desc), '[]'::jsonb)
                    from (select * from public.incidents_inscription where resolu_le is null order by cree_le desc limit 20) i),
    'sentinelle', (select jsonb_build_object('le', s.le, 'ok', s.ok, 'detail', s.detail) from public.sentinelle_inscriptions s order by s.le desc limit 1),
    -- Pré-inscriptions hôtels et campings (03/12/2026) : nombre d'établissements et de chambres / hébergements annoncés.
    'hotellerie', (select jsonb_build_object(
        'hotel', count(*) filter (where hotellerie_type = 'hotel'), 'hotel_unites', coalesce(sum(hotellerie_unites) filter (where hotellerie_type = 'hotel'), 0),
        'camping', count(*) filter (where hotellerie_type = 'camping'), 'camping_unites', coalesce(sum(hotellerie_unites) filter (where hotellerie_type = 'camping'), 0),
        'liste', coalesce(jsonb_agg(jsonb_build_object('societe', societe, 'ville', ville, 'type', hotellerie_type, 'unites', hotellerie_unites, 'le', cree_le) order by cree_le desc)
                   filter (where hotellerie_type is not null), '[]'::jsonb))
      from p where 'hotellerie' = any (statuts)),
    -- Inscriptions conciergeries et SCI (03/12/2026) : nombre de comptes et de biens annoncés.
    'conciergeries', (select jsonb_build_object(
        'conciergerie', count(*) filter (where pro_type = 'conciergerie'), 'conciergerie_biens', coalesce(sum(pro_biens) filter (where pro_type = 'conciergerie'), 0),
        'sci', count(*) filter (where pro_type = 'sci'), 'sci_biens', coalesce(sum(pro_biens) filter (where pro_type = 'sci'), 0),
        'liste', coalesce(jsonb_agg(jsonb_build_object('societe', societe, 'ville', ville, 'type', pro_type, 'biens', pro_biens, 'le', cree_le) order by cree_le desc)
                   filter (where pro_type is not null), '[]'::jsonb))
      from p where 'pro' = any (statuts) or espace = 'pro'),
    -- 09/12/2026 : comptes de test (exclus ci-dessus), pour que le site les retire aussi des listes qu'il compte lui-même.
    'comptes_test', (select coalesce(jsonb_agg(x.id), '[]'::jsonb) from public.profils x where x.compte_test)
  ) into r;
  return r;
end $$;
grant execute on function public.tableau_prelancement() to authenticated;

-- 2. « À faire » : ce qui attend une décision de l'équipe --------------------------------------------------------------------
create or replace function public.a_faire_admin() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := '{}'::jsonb; x jsonb;
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  begin   -- salariés CESU au dossier complet, en attente de validation
    select jsonb_build_object('n', count(*), 'plus_ancien', min(c.maj_le)) into x
      from public.cesu_profils c join public.profils p on p.id = c.id where c.statut = 'EN_VERIFICATION' and not p.compte_test;
    r := r || jsonb_build_object('cesu_a_valider', x);
  exception when others then r := r || jsonb_build_object('cesu_a_valider', null); end;
  begin   -- demandes de support (assistant) à traiter, échéance de réponse 48 h
    select jsonb_build_object('n', count(*), 'echeance', min(s.echeance), 'en_retard', count(*) filter (where s.echeance < now())) into x
      from public.demandes_support s where s.statut in ('A_VALIDER', 'EN_COURS');
    r := r || jsonb_build_object('support_a_valider', x);
  exception when others then r := r || jsonb_build_object('support_a_valider', null); end;
  begin   -- analyses de Cleaneroo AI envoyées en validation humaine, pas encore traitées (30 jours, comme l'écran Cleaneroo AI)
    select jsonb_build_object('n', count(*), 'plus_ancienne', min(a.cree_le)) into x
      from public.analyses_ia a where a.etat = 'validation_humaine' and a.traite_le is null and a.cree_le > now() - interval '30 days';
    r := r || jsonb_build_object('ia_a_reprendre', x);
  exception when others then r := r || jsonb_build_object('ia_a_reprendre', null); end;
  begin   -- Cleaners validés sans secteur : aucune ville ne peut être « prête à ouvrir » grâce à eux
    select jsonb_build_object('n', count(*), 'noms', coalesce(jsonb_agg(btrim(coalesce(p.prenom, '') || ' ' || left(coalesce(p.nom, ''), 1)) order by p.valide_le), '[]'::jsonb)) into x
      from public.profils p where 'cleaneur' = any (p.statuts) and p.dossier = 'VALIDE' and p.banni_le is null and not p.compte_test
       and (p.zone_lat is null or p.zone_lon is null);
    r := r || jsonb_build_object('valides_sans_secteur', x);
  exception when others then r := r || jsonb_build_object('valides_sans_secteur', null); end;
  r := r || jsonb_build_object('comptes_test', (select coalesce(jsonb_agg(p.id), '[]'::jsonb) from public.profils p where p.compte_test));
  return r;
end $$;
revoke all on function public.a_faire_admin() from public, anon;
grant execute on function public.a_faire_admin() to authenticated;

-- 3. « Tous les comptes » : salarié CESU et compte de test visibles (nouvelles colonnes : la fonction est recréée) --------------
drop function if exists public.admin_liste_comptes();
create function public.admin_liste_comptes()
returns table (id uuid, email text, role text, prenom text, nom text, cree_le timestamptz,
               derniere_connexion timestamptz, email_confirme boolean, fournisseur text, nb_demandes bigint,
               salarie_cesu boolean, cesu_statut text, compte_test boolean)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.est_admin() then raise exception 'Réservé aux administrateurs'; end if;
  return query
  select u.id, u.email::text, p.role::text, p.prenom::text, p.nom::text, u.created_at, u.last_sign_in_at,
         (u.email_confirmed_at is not null), coalesce(u.raw_app_meta_data->>'provider', 'email'),
         (select count(*) from public.demandes d where d.client_id = u.id or d.cleaneur_id = u.id),
         (c.id is not null and coalesce(p.role, '') <> 'cleaneur' and not exists (select 1 from public.demandes d where d.client_id = u.id)),
         c.statut::text, coalesce(p.compte_test, false)
  from auth.users u left join public.profils p on p.id = u.id left join public.cesu_profils c on c.id = u.id
  order by u.created_at desc;
end $$;
revoke all on function public.admin_liste_comptes() from public, anon;
grant execute on function public.admin_liste_comptes() to authenticated;

-- 4. Alertes « client » : jamais pour un salarié CESU (ajout d'une condition dans les deux fonctions, le reste ne bouge pas) ----
do $$
declare f text;
begin
  -- 4a. À l'inscription (déclencheur apres_inscription_zclient, qui passe après apres_inscription_zcesu)
  f := pg_get_functiondef('public.inscription_client()'::regprocedure);
  if position('cesu_preinscription' in f) = 0 then
    if position($m$if not found or 'cleaneur' = any (coalesce(p.statuts, '{}')) then return new; end if;$m$ in f) = 0 then
      raise exception 'inscription_client : condition de départ introuvable, rien n''a été modifié';
    end if;
    f := replace(f, $m$if not found or 'cleaneur' = any (coalesce(p.statuts, '{}')) then return new; end if;$m$,
      $m$if not found or 'cleaneur' = any (coalesce(p.statuts, '{}')) then return new; end if;
    -- 09/12/2026 : salarié Emploi CESU (pré-inscription ou profil d'emploi) : ce n'est pas un client, aucune alerte de secteur.
    if m ? 'cesu_preinscription' or exists (select 1 from public.cesu_profils cp where cp.id = new.id) then return new; end if;$m$);
    execute f;
  end if;
  -- 4b. Après coup (adresse donnée dans l'espace, demarrage.js)
  f := pg_get_functiondef('public.verifier_secteur_client(double precision, double precision)'::regprocedure);
  if position('cesu_profils' in f) = 0 then
    if position($m$if not found or 'cleaneur' = any (coalesce(p.statuts, '{}')) then return false; end if;$m$ in f) = 0 then
      raise exception 'verifier_secteur_client : condition de départ introuvable, rien n''a été modifié';
    end if;
    f := replace(f, $m$if not found or 'cleaneur' = any (coalesce(p.statuts, '{}')) then return false; end if;$m$,
      $m$if not found or 'cleaneur' = any (coalesce(p.statuts, '{}')) then return false; end if;
  -- 09/12/2026 : salarié Emploi CESU sans demande de client : pas d'alerte de secteur client.
  if exists (select 1 from public.cesu_profils cp where cp.id = p.id) and not exists (select 1 from public.demandes d where d.client_id = p.id) then return false; end if;$m$);
    execute f;
  end if;
end $$;

-- 5. Risques de contournement : réparée ---------------------------------------------------------------------------------------
create or replace function public.risques_contournement() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_admin() then return null; end if;
  return jsonb_build_object(
    'couples', coalesce((select jsonb_agg(row_to_json(c) order by c.dernier desc) from (
      select x.client_id, x.pro_id cleaneur_id,
        max(cl.prenom) || ' ' || left(max(cl.nom), 1) || '.' client, max(cn.prenom) || ' ' || left(max(cn.nom), 1) || '.' cleaneur,
        count(*) menages, max(x.quand) dernier
      from (select d.client_id, coalesce(d.societe_id, d.cleaneur_id) pro_id, coalesce(d.creneau, d.cree_le) quand
              from public.demandes d where d.statut = 'TERMINEE') x
      join public.profils cl on cl.id = x.client_id join public.profils cn on cn.id = x.pro_id
      where not cl.compte_test and not cn.compte_test
      group by x.client_id, x.pro_id
      having count(*) >= 2 and max(x.quand) between now() - interval '12 months' and now() - interval '30 days'
         and not exists (select 1 from public.demandes y where y.client_id = x.client_id and y.statut not in ('ANNULEE', 'TERMINEE'))
         and exists (select 1 from public.demandes z where coalesce(z.societe_id, z.cleaneur_id) = x.pro_id
                     and coalesce(z.creneau, z.cree_le) > now() - interval '30 days' and z.statut <> 'ANNULEE')) c), '[]'::jsonb),
    'tentatives', coalesce((select jsonb_agg(row_to_json(t) order by t.n desc) from (
      select tc.auteur, max(p.prenom) || ' ' || left(max(p.nom), 1) || '.' nom, max(p.role) role, count(*) n, max(tc.cree_le) derniere,
        (array_agg(tc.extrait order by tc.cree_le desc))[1] extrait
      from public.tentatives_contact tc join public.profils p on p.id = tc.auteur
      where tc.cree_le > now() - interval '90 days' group by tc.auteur) t), '[]'::jsonb));
end $$;
grant execute on function public.risques_contournement() to authenticated;

-- Contrôles (lecture seule) : tout doit être à true.
select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profils' and column_name = 'compte_test') as colonne_test,
       position('salarie_cesu' in pg_get_functiondef('public.tableau_prelancement()'::regprocedure)) > 0 as tableau_cesu,
       exists (select 1 from pg_proc where proname = 'a_faire_admin') as a_faire,
       position('cesu_preinscription' in pg_get_functiondef('public.inscription_client()'::regprocedure)) > 0 as alerte_inscription,
       position('cesu_profils' in pg_get_functiondef('public.verifier_secteur_client(double precision, double precision)'::regprocedure)) > 0 as alerte_apres_coup,
       position('pro_id' in pg_get_functiondef('public.risques_contournement()'::regprocedure)) > 0 as risques_repare;
