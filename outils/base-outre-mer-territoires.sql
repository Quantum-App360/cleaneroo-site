-- Outre-mer : informations propres à chaque territoire dans les messages envoyés par la base (26 décembre 2026, Vincent).
-- Le site lit la fiche du territoire (REGLES.OUTRE_MER, regles.js). Ici, la même règle pour les textes écrits par la base :
-- un Cleaner d'outre-mer ne lit jamais « attestation de vigilance URSSAF » ni « votre espace URSSAF », mais
-- « attestation de régularité sociale », délivrée par l'organisme qui recouvre ses cotisations (caisse de son territoire).
-- Le territoire d'un Cleaner est celui du code postal de son adresse professionnelle (profils.code_postal).
-- Rien ne change pour la métropole ; le type de pièce en base (urssaf) et les pièces déposées ne changent pas.
-- À appliquer par Vincent dans l'éditeur SQL de Supabase. Tout ou rien ; rejouable.
begin;

-- 1. Caisse du territoire d'un code postal ('' en métropole). COPIE de REGLES.OUTRE_MER (champ caisse) : à changer aux deux endroits.
create or replace function public.caisse_territoire(p_cp text) returns text language sql immutable set search_path = '' as $$
  select case
    when coalesce(p_cp, '') !~ '^\d{5}$' then ''
    when p_cp = '97133' then 'Caisse de prévoyance sociale de Saint-Barthélemy (CPS)'
    when p_cp = '97150' then 'CGSS de Guadeloupe et de Saint-Martin'
    when p_cp like '971%' then 'CGSS de Guadeloupe'
    when p_cp like '972%' then 'CGSS de Martinique'
    when p_cp like '973%' then 'CGSS de Guyane'
    when p_cp like '974%' then 'CGSS de La Réunion'
    when p_cp like '976%' then 'Caisse de sécurité sociale de Mayotte (CSSM)'
    else '' end
$$;

-- 2. Message de bienvenue des Cleaners : la fonction en place devient « _commun » (une seule fois), et une enveloppe
--    du même nom adapte le texte pour l'outre-mer. Les appels existants ne changent pas.
do $$
begin
  if to_regprocedure('public.texte_bienvenue_cleaneur_commun(uuid)') is null then
    alter function public.texte_bienvenue_cleaneur(uuid) rename to texte_bienvenue_cleaneur_commun;
  end if;
end $$;
revoke all on function public.texte_bienvenue_cleaneur_commun(uuid) from public, anon, authenticated;
create or replace function public.texte_bienvenue_cleaneur(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t jsonb := public.texte_bienvenue_cleaneur_commun(p_id); caisse text; s text;
begin
  if t is null then return null; end if;
  caisse := public.caisse_territoire((select p.code_postal from public.profils p where p.id = p_id));
  if caisse = '' then return t; end if;
  s := t::text;
  s := replace(s, 'de moins de 6 mois, à télécharger sur votre espace URSSAF.',
    'document de moins de 6 mois prouvant que vous êtes à jour de vos cotisations sociales, délivré par l''organisme qui les recouvre : ' || caisse || '.');
  s := replace(s, 'Attestation de vigilance URSSAF', 'Attestation de régularité sociale');
  s := replace(s, 'attestation de vigilance URSSAF', 'attestation de régularité sociale');
  s := replace(s, 'votre espace URSSAF', 'l''organisme qui recouvre vos cotisations : ' || caisse);
  return s::jsonb;
end $$;
revoke all on function public.texte_bienvenue_cleaneur(uuid) from public, anon, authenticated;

-- 3. Relances des dossiers incomplets : même principe pour la liste de ce qui manque.
do $$
begin
  if to_regprocedure('public.manques_dossier_commun(uuid)') is null then
    alter function public.manques_dossier(uuid) rename to manques_dossier_commun;
  end if;
end $$;
revoke all on function public.manques_dossier_commun(uuid) from public, anon, authenticated;
create or replace function public.manques_dossier(p_id uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare m text[] := public.manques_dossier_commun(p_id); caisse text;
begin
  caisse := public.caisse_territoire((select p.code_postal from public.profils p where p.id = p_id));
  if caisse = '' or m is null then return m; end if;
  return array(select replace(x, 'Votre attestation de vigilance URSSAF (moins de 6 mois)',
    'Votre attestation de régularité sociale (moins de 6 mois, délivrée par ' || caisse || ')') from unnest(m) as x);
end $$;
revoke all on function public.manques_dossier(uuid) from public, anon, authenticated;

-- 4. Rappel des pièces à renouveler (sociétés) : la fonction en place est relue et modifiée sur place.
do $$
declare d text; n int;
begin
  if to_regprocedure('public.rappeler_pieces_societes()') is null then return; end if;
  d := pg_get_functiondef('public.rappeler_pieces_societes()'::regprocedure);
  if position('caisse_territoire' in d) > 0 then return; end if;   -- déjà fait
  n := regexp_count(d, 'when\s+''urssaf''\s+then\s+''attestation de vigilance URSSAF''');
  if n <> 1 then raise exception 'rappeler_pieces_societes a changé en base : script arrêté, rien n''a été modifié'; end if;
  execute regexp_replace(d, 'when\s+''urssaf''\s+then\s+''attestation de vigilance URSSAF''',
    'when ''urssaf'' then case when public.caisse_territoire((select pp.code_postal from public.profils pp where pp.id = r.cleaneur_id)) <> '''' then ''attestation de régularité sociale'' else ''attestation de vigilance URSSAF'' end');
end $$;

commit;

-- Contrôles (lecture seule) : tout doit être à true.
select public.caisse_territoire('97133') like '%(CPS)' and public.caisse_territoire('97100') = 'CGSS de Guadeloupe' and public.caisse_territoire('75011') = '' as caisses_ok,
       to_regprocedure('public.texte_bienvenue_cleaneur_commun(uuid)') is not null as bienvenue_adaptee,
       to_regprocedure('public.manques_dossier_commun(uuid)') is not null as relances_adaptees,
       to_regprocedure('public.rappeler_pieces_societes()') is null
         or position('caisse_territoire' in pg_get_functiondef('public.rappeler_pieces_societes()'::regprocedure)) > 0 as rappels_adaptes;

-- Lecture seule, demandée par Vincent : comptes Emploi CESU déjà créés à Mayotte, Saint-Martin et Saint-Barthélemy (sans nom).
-- Ils ne sont ni supprimés ni modifiés ; le site n'y propose plus l'emploi direct.
select case when p.code_postal = '97133' then 'Saint-Barthélemy' when p.code_postal = '97150' then 'Saint-Martin' else 'Mayotte' end as territoire,
       count(*) filter (where exists (select 1 from public.cesu_profils s where s.id = p.id)) as salaries_cesu,
       count(*) filter (where exists (select 1 from public.cesu_offres o where o.employeur_id = p.id)) as employeurs_avec_offre_cesu
from public.profils p
where (p.code_postal like '976%' or p.code_postal in ('97133', '97150')) and not coalesce(p.compte_test, false)
group by 1 order by 1;
