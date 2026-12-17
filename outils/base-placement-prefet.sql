-- Déclaration annuelle de l'activité de placement au préfet (17/12/2026, demande de Michael : « la déclaration doit être complète,
-- Cleaneroo doit accompagner dans la déclaration automatique »). Code du travail, R5323-8 : chaque année avant le 31 mars,
-- l'organisme privé de placement fournit au préfet de département le chiffre d'affaires du placement de l'année écoulée et le nombre
-- de personnes à la recherche d'un emploi, par âge et par sexe : reçues et placées dans l'année, inscrites au 31 décembre.
-- Cleaneroo prépare ces chiffres tout seuls (back-office) et prévient la gestion le 1er mars. L'envoi au préfet reste fait par Cleaneroo
-- (aucun service en ligne de la préfecture ne permet un envoi automatique). Rejouable.

-- 1. Deux informations demandées au salarié, uniquement pour cette déclaration (jamais montrées aux employeurs).
alter table public.cesu_profils
  add column if not exists sexe text,
  add column if not exists annee_naissance smallint;
do $$ begin
  alter table public.cesu_profils add constraint cesu_profils_sexe_ck check (sexe is null or sexe in ('F', 'H'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.cesu_profils add constraint cesu_profils_annee_ck check (annee_naissance is null or annee_naissance between 1920 and 2015);
exception when duplicate_object then null; end $$;

-- 2. Le profil les enregistre ; un profil neuf n'est complet qu'avec elles. Cohérence avec l'âge déclaré (16-17 ans ou 18 ans et plus).
do $$
declare d text;
begin
  select pg_get_functiondef('public.cesu_creer_profil(jsonb)'::regprocedure) into d;
  if position('annee_naissance' in d) = 0 then
    d := replace(d, '  charte := exists (select 1 from public.cesu_acceptations where compte_id = moi and objet = ''charte'');',
      '  if p ? ''sexe'' and coalesce(p ->> ''sexe'', '''') not in (''F'', ''H'') then return ''sexe''; end if;
  if p ? ''annee_naissance'' and ((p ->> ''annee_naissance'')::int > extract(year from current_date)::int - 16
       or (p ->> ''annee_naissance'')::int < 1920) then return ''annee''; end if;
  charte := exists (select 1 from public.cesu_acceptations where compte_id = moi and objet = ''charte'');');
    d := replace(d, '    representant_legal = left(', '    sexe = coalesce(nullif(p ->> ''sexe'', ''''), sexe),
    annee_naissance = coalesce((p ->> ''annee_naissance'')::smallint, annee_naissance),
    representant_legal = left(');
    d := replace(d, 'and (majeur_certifie or (mineur and representant_legal <> '''')) and charte)',
                    'and (majeur_certifie or (mineur and representant_legal <> '''')) and charte and sexe is not null and annee_naissance is not null)');
    if position('annee_naissance is not null' in d) = 0 then raise exception 'cesu_creer_profil : remplacement raté'; end if;
    execute d;
  end if;
end $$;

-- 3. Les chiffres de la déclaration pour une année (gestion seulement).
--    Reçues : salariés sans SIRET inscrits dans l'année. Placées : salariés dont un contrat a été signé par les deux dans l'année.
--    Inscrites au 31 décembre : profils existant à cette date et non retirés. Âge au 31 décembre de l'année.
--    Chiffre d'affaires : frais Cleaneroo d'emploi (CESU et TESE) facturés dans l'année, hors taxes, paiements de test exclus.
create or replace function public.placement_declaration(p_annee integer) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare debut date := make_date(p_annee, 1, 1); fin date := make_date(p_annee, 12, 31); res jsonb;
begin
  if not public.est_admin() then return null; end if;
  with base as (
    select c.id, c.sexe, c.annee_naissance,
      case when c.annee_naissance is null then 'inconnu'
           when p_annee - c.annee_naissance < 26 then 'moins_26' when p_annee - c.annee_naissance < 50 then 'de_26_a_49' else '50_et_plus' end as tranche,
      (c.cree_le::date between debut and fin) as recue,
      exists (select 1 from public.cesu_contrats k where k.salarie_id = c.id and k.signe_salarie_le is not null and k.signe_employeur_le is not null
              and k.signe_salarie_le::date between debut and fin) as placee,
      (c.cree_le::date <= fin and c.statut <> 'RETIRE') as inscrite
    from public.cesu_profils c),
  grille as (
    select t.tranche, s.sexe,
      count(b.id) filter (where b.recue) as recues, count(b.id) filter (where b.placee) as placees, count(b.id) filter (where b.inscrite) as inscrites
    from (values ('moins_26'), ('de_26_a_49'), ('50_et_plus'), ('inconnu')) t(tranche)
    cross join (values ('F'), ('H'), ('?')) s(sexe)
    left join base b on b.tranche = t.tranche and coalesce(b.sexe, '?') = s.sexe
    group by t.tranche, s.sexe)
  select jsonb_build_object(
    'annee', p_annee, 'echeance', make_date(p_annee + 1, 3, 31),
    'ca_ht_c', coalesce((select sum(f.total_ht_c) from public.factures f join public.emploi_paiements pa on pa.facture_id = f.id
        where not pa.test and pa.statut = 'PAYE' and (f.cree_le at time zone 'Europe/Paris')::date between debut and fin), 0),
    'ca_test_ht_c', coalesce((select sum(f.total_ht_c) from public.factures f join public.emploi_paiements pa on pa.facture_id = f.id
        where pa.test and (f.cree_le at time zone 'Europe/Paris')::date between debut and fin), 0),
    'grille', (select jsonb_agg(to_jsonb(g) order by array_position(array['moins_26', 'de_26_a_49', '50_et_plus', 'inconnu'], g.tranche), g.sexe) from grille g),
    'totaux', (select jsonb_build_object('recues', count(*) filter (where recue), 'placees', count(*) filter (where placee), 'inscrites', count(*) filter (where inscrite)) from base),
    'incomplets', (select count(*) from base where inscrite and (sexe is null or annee_naissance is null)))
  into res;
  return res;
end $$;
revoke all on function public.placement_declaration(integer) from public, anon;
grant execute on function public.placement_declaration(integer) to authenticated;

-- 4. Rappel automatique à la gestion le 1er mars : « déclaration au préfet avant le 31 mars », avec les chiffres prêts dans le back-office.
create or replace function public.placement_rappel() returns void language plpgsql security definer set search_path = '' as $$
declare a record; an int := extract(year from public.cesu_aujourdhui())::int - 1;
begin
  for a in select id from public.profils where role = 'admin' loop
    perform public.notifier(a.id, 'client', 'alerte', 'important', 'Déclaration de placement ' || an || ' à envoyer au préfet',
      'Avant le 31 mars : chiffre d''affaires du placement et personnes reçues, placées et inscrites, par âge et par sexe. Les chiffres sont prêts dans le back-office, onglet Emploi sans SIRET.', 'gestion');
  end loop;
end $$;
revoke all on function public.placement_rappel() from public, anon, authenticated;
do $$ begin
  perform cron.unschedule('placement-prefet');
exception when others then null; end $$;
select cron.schedule('placement-prefet', '7 8 1 3 *', $$select public.placement_rappel()$$);
