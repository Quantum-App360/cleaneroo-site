-- Gestion par exception et bilan du lundi (26/12/2026, Michael : « applique tout », étape 2 ; objectif : Cleaneroo tourne avec
-- 2 heures de travail par semaine pour Michael et Vincent).
-- a_decider() : uniquement ce qui demande une décision humaine (nombres, aucun nom), affiché en haut de l'accueil du back-office.
-- bilan_du_lundi() : un seul e-mail par semaine à l'équipe (lundi 7 h 31 à Paris en hiver), avec les décisions et les chiffres de la semaine.
-- La liste « ce qu'il me reste à faire » (Sheet) n'est pas lue par la base : elle reste à part.

create or replace function public.a_decider_interne() returns jsonb
language sql stable security definer set search_path = public as $$
  with derniere as (
    select distinct on (cleaneur_id, type) cleaneur_id, type, statut from public.documents_cleaneur
     where type in ('identite', 'photo_identite', 'siret', 'urssaf', 'rc_pro') order by cleaneur_id, type, cree_le desc),
  complets as (
    select d.cleaneur_id from derniere d join public.profils p on p.id = d.cleaneur_id
     where p.dossier is distinct from 'VALIDE' group by d.cleaneur_id having count(*) filter (where d.statut = 'ACCEPTE') = 5)
  select jsonb_build_array(
    jsonb_build_object('cle', 'pieces_48h', 'titre', 'Pièces de Cleaners en attente depuis plus de 48 h', 'nombre',
      (select count(*) from public.documents_cleaneur where statut = 'A_VERIFIER' and cree_le < now() - interval '48 hours'), 'onglet', 'accueil'),
    jsonb_build_object('cle', 'dossiers_complets', 'titre', 'Dossiers complets à valider (5 pièces conformes)', 'nombre', (select count(*) from complets), 'onglet', 'dossiers'),
    jsonb_build_object('cle', 'secteurs_prets', 'titre', 'Secteurs prêts à ouvrir (règle de la carte d''ouverture)', 'nombre',
      (select count(*) from public.alertes_secteur_pret where prevenu_le > now() - interval '30 days'), 'onglet', 'villes-ouverture'),
    jsonb_build_object('cle', 'litiges', 'titre', 'Litiges ouverts', 'nombre', (select count(*) from public.litiges where statut = 'OUVERT'), 'onglet', 'litiges'),
    jsonb_build_object('cle', 'echeances', 'titre', 'Échéances dans les 10 jours ou en retard', 'nombre',
      (select count(*) from public.secretariat_echeances where statut = 'a_faire' and le is not null and le <= current_date + 10), 'onglet', 'secretariat'),
    jsonb_build_object('cle', 'pieces_comptables', 'titre', 'Pièces comptables à vérifier', 'nombre',
      (select count(*) from public.secretariat_pieces where statut = 'a_verifier'), 'onglet', 'secretariat'));
$$;
revoke all on function public.a_decider_interne() from public, anon, authenticated;

create or replace function public.a_decider() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  return public.a_decider_interne();
end $$;
revoke all on function public.a_decider() from public, anon;
grant execute on function public.a_decider() to authenticated;

create or replace function public.bilan_du_lundi() returns void
language plpgsql security definer set search_path = public as $$
declare d jsonb := public.a_decider_interne(); x jsonb; decisions text := ''; n int := 0; texte text; val bigint;
  equipe uuid[] := array(select id from public.profils where role = 'admin' or coalesce(compte_test, false));
  cl int; cli int; ve int;
begin
  for x in select * from jsonb_array_elements(d) loop
    if (x->>'nombre')::int > 0 then decisions := decisions || case when n > 0 then ' ; ' else '' end || (x->>'titre') || ' : ' || (x->>'nombre'); n := n + 1; end if;
  end loop;
  select count(*) into cl from public.profils where cree_le > now() - interval '7 days' and (role = 'cleaneur' or 'cleaneur' = any (statuts)) and not (id = any (equipe));
  select count(*) into cli from public.profils where cree_le > now() - interval '7 days' and role <> 'admin' and role <> 'cleaneur' and not ('cleaneur' = any (statuts)) and not (id = any (equipe));
  select count(*) into ve from public.profils where dossier = 'VALIDE' and (role = 'cleaneur' or 'cleaneur' = any (statuts)) and not (id = any (equipe));
  select centrale_c into val from public.valeur_historique order by jour desc limit 1;
  texte := 'Cette semaine : ' || cl || ' nouveau(x) Cleaner(s), ' || cli || ' nouveau(x) client(s) ; ' || ve || ' Cleaner(s) vérifié(s) au total'
    || coalesce(' ; valeur estimée : ' || replace(to_char(round(val / 100.0), 'FM999G999G999'), ',', ' ') || ' €', '') || '. '
    || case when n = 0 then 'Aucune décision à prendre : tout tourne.' else 'À décider (' || n || ') : ' || decisions || '.' end;
  perform public.email_equipe('Bilan du lundi', texte);
end $$;
revoke all on function public.bilan_du_lundi() from public, anon, authenticated;

select cron.unschedule('bilan-du-lundi') where exists (select 1 from cron.job where jobname = 'bilan-du-lundi');
select cron.schedule('bilan-du-lundi', '31 6 * * 1', $$select public.bilan_du_lundi()$$);
