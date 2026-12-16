-- Emploi CESU dès 16 ans, TESE dès 18 ans (17/12/2026, décision de Michael). Script rejouable.
-- Un salarié de 16 ou 17 ans : autorisation écrite de son représentant légal déposée et vérifiée avant la validation du profil,
-- jamais de travail entre 22 h et 6 h, 8 h par jour au plus (contrôlé dans le contrat). TESE refusé avant 18 ans.
-- Cleaneroo, service de mise en relation, vérifie seulement la présence des pièces ; l'employeur reste seul responsable du respect
-- du droit du travail (le contrat le dit). Point ajouté à la liste « Avant d'activer » : conditions des 16-17 ans validées par l'avocate.

alter table public.cesu_profils add column if not exists mineur boolean not null default false;
alter table public.cesu_profils add column if not exists representant_legal text not null default '' check (char_length(representant_legal) <= 160);

do $$ begin
  alter table public.documents_cleaneur drop constraint if exists documents_cleaneur_type_check;
  alter table public.documents_cleaneur add constraint documents_cleaneur_type_check check (type = any (array['identite', 'siret', 'rc_pro', 'urssaf',
    'certibiocide', 'sap', 'formation_hauteur', 'formation_haccp', 'formation_biocides', 'formation_electrique', 'formation_specialise',
    'autorisation_parentale']));
end $$;

-- « Avant d'activer » : 10e point.
create or replace function public.cesu_manques_activation() returns integer[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(n order by n), '{}') from generate_series(1, 10) n
   where not ((select avant_activer from public.cesu_reglages where id = 1) ? n::text);
$$;
do $$ begin
  execute replace(pg_get_functiondef('public.cesu_cocher_avant_activer(integer, boolean)'::regprocedure), 'between 1 and 9', 'between 1 and 10');
end $$;

-- Profil : « majeur » (18 ans ou plus) ou « mineur » (16 ou 17 ans, avec le nom du représentant légal).
do $$ declare def text := pg_get_functiondef('public.cesu_creer_profil(jsonb)'::regprocedure); begin
  if position('representant_legal' in def) = 0 then
    def := replace(def, 'majeur_certifie = majeur_certifie or coalesce((p ->> ''majeur'')::boolean, false),',
      'majeur_certifie = case when coalesce((p ->> ''mineur'')::boolean, false) then false else majeur_certifie or coalesce((p ->> ''majeur'')::boolean, false) end,
    mineur = case when p ? ''mineur'' then coalesce((p ->> ''mineur'')::boolean, false) when coalesce((p ->> ''majeur'')::boolean, false) then false else mineur end,
    representant_legal = left(coalesce(nullif(btrim(p ->> ''representant_legal''), ''''), representant_legal), 160),');
    def := replace(def, 'and majeur_certifie and charte)', 'and (majeur_certifie or (mineur and representant_legal <> '''')) and charte)');
    execute def;
  end if;
end $$;

do $$ declare def text := pg_get_functiondef('public.inscription_cesu()'::regprocedure); begin
  if position('mineur' in def) = 0 then
    def := replace(def, 'insert into public.cesu_profils (id, code_postal, ville, lat, lon, rayon_km, majeur_certifie)
      values (new.id, cp, vil, la, lo, ray, coalesce((c ->> ''majeur'')::boolean, false))',
      'insert into public.cesu_profils (id, code_postal, ville, lat, lon, rayon_km, majeur_certifie, mineur, representant_legal)
      values (new.id, cp, vil, la, lo, ray, coalesce((c ->> ''majeur'')::boolean, false) and not coalesce((c ->> ''mineur'')::boolean, false),
        coalesce((c ->> ''mineur'')::boolean, false), left(btrim(coalesce(c ->> ''representant_legal'', '''')), 160))');
    execute def;
  end if;
end $$;

-- Validation par la gestion : pour un mineur, l'autorisation parentale doit avoir été acceptée en plus de la pièce d'identité.
create or replace function public.cesu_valider_profil(p_id uuid, p_valide boolean, p_motif text default '') returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin() then return 'interdit'; end if;
  if not p_valide and coalesce(trim(p_motif), '') = '' then return 'motif'; end if;
  if p_valide and not exists (select 1 from public.documents_cleaneur d where d.cleaneur_id = p_id and d.type = 'identite' and d.statut = 'ACCEPTE') then
    return 'identite';
  end if;
  if p_valide and (select mineur from public.cesu_profils where id = p_id)
     and not exists (select 1 from public.documents_cleaneur d where d.cleaneur_id = p_id and d.type = 'autorisation_parentale' and d.statut = 'ACCEPTE') then
    return 'autorisation_parentale';
  end if;
  update public.cesu_profils set statut = case when p_valide then 'VALIDE' else 'INCOMPLET' end,
    identite_verifiee_le = case when p_valide then coalesce(identite_verifiee_le, current_date) else identite_verifiee_le end,
    motif = case when p_valide then '' else left(p_motif, 500) end, maj_le = now()
   where id = p_id;
  return case when found then 'ok' else 'introuvable' end;
end $$;

-- TESE : 18 ans minimum.
create or replace function public.tese_choix_salarie(p_accepte boolean) returns text language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return 'connexion'; end if;
  if coalesce(p_accepte, false) and exists (select 1 from public.cesu_profils where id = auth.uid() and mineur) then return 'age'; end if;
  update public.cesu_profils set accepte_tese = coalesce(p_accepte, false), tese_choisi_le = now(), maj_le = now() where id = auth.uid();
  if not found then return 'profil'; end if;
  return 'ok';
end $$;

-- Contrat avec un mineur : horaires entre 6 h et 22 h, 8 h par jour au plus (refusé sinon, motif « horaires_mineur »).
do $$ declare def text := pg_get_functiondef('public.cesu_proposer_contrat(uuid, jsonb)'::regprocedure); begin
  if position('horaires_mineur' in def) = 0 then
    def := replace(def, '  debut := (p->>''date_debut'')::date;',
      '  if (select mineur from public.cesu_profils where id = k.salarie_id) and exists (select 1 from jsonb_array_elements(p->''jours'') j
       where (j->>''debut'')::time < time ''06:00'' or (j->>''debut'')::time + make_interval(mins => (j->>''minutes'')::int) > time ''22:00''
         or (j->>''minutes'')::int > 480 or (j->>''debut'')::time + make_interval(mins => (j->>''minutes'')::int) < (j->>''debut'')::time) then
    return jsonb_build_object(''erreur'', ''horaires_mineur'');
  end if;
  debut := (p->>''date_debut'')::date;');
    execute def;
  end if;
end $$;

-- Texte du contrat : Cleaneroo n'est pas partie au contrat ; clause « mineur » quand c'est le cas.
create or replace function public.cesu_texte_contrat(c public.cesu_contrats, p_employeur text, p_salarie text) returns text
language sql stable set search_path = '' as $$
  select concat_ws(E'\n',
    'CONTRAT DE TRAVAIL À DURÉE INDÉTERMINÉE À TEMPS PARTIEL — SALARIÉ DU PARTICULIER EMPLOYEUR',
    'Convention collective nationale de la branche du secteur des particuliers employeurs et de l''emploi à domicile (IDCC 3239).',
    'Modèle ' || c.version_modele || '.', '',
    'Entre l''employeur : ' || p_employeur || ', particulier employeur, qui déclare le salarié avec le Cesu (Urssaf),',
    'et le/la salarié(e) : ' || p_salarie || ', demeurant ' || coalesce(nullif(c.adresse_salarie, ''), '(adresse indiquée à la signature)') || '.',
    case when (select s.mineur from public.cesu_profils s where s.id = c.salarie_id) then
      'Le/la salarié(e), âgé(e) de 16 ou 17 ans, signe avec l''autorisation écrite de son représentant légal (' ||
      coalesce(nullif((select s.representant_legal from public.cesu_profils s where s.id = c.salarie_id), ''), 'nom indiqué dans l''autorisation') ||
      '). L''employeur s''engage à respecter les règles applicables aux jeunes travailleurs : aucun travail entre 22 h et 6 h, 8 heures par jour au plus, repos quotidien et hebdomadaire.' end,
    'Lieu de travail : ' || c.adresse_travail || ' (domicile de l''employeur).', '',
    'Emploi : employé(e) familial(e), niveau ' || c.niveau || ' de la classification — entretien courant du domicile.',
    'Début : ' || to_char(c.date_debut, 'DD/MM/YYYY') || '. Période d''essai : ' ||
      case when c.essai_mois > 0 then c.essai_mois || ' mois (fin le ' || to_char(c.fin_essai, 'DD/MM/YYYY') || ').' else 'aucune.' end,
    'Durée : ' || (c.minutes_semaine / 60) || ' h ' || lpad((c.minutes_semaine % 60)::text, 2, '0') ||
      case when c.rythme = 'quinzaine' then ' une semaine sur deux.' else ' par semaine.' end,
    'Horaires : ' || coalesce((select string_agg(j->>'jour' || ' ' || (j->>'debut') || ' (' || ((j->>'minutes')::int / 60) || ' h ' ||
      lpad(((j->>'minutes')::int % 60)::text, 2, '0') || ')', ', ') from jsonb_array_elements(c.jours) j), '') || '.',
    'Salaire : ' || to_char(c.salaire_net_c / 100.0, 'FM999990.00') || ' € net par heure, congés payés de 10 % compris, au moins égal au minimum conventionnel.',
    'Le salaire est versé par l''employeur (virement, Cesu ou Cesu+). Déclaration : chaque mois par l''employeur sur cesu.urssaf.fr, au plus tard le 5 du mois suivant.',
    case when c.absences_prevues <> '' then 'Absences prévues : ' || c.absences_prevues || '.' end,
    'Une heure prévue et annulée par l''employeur reste due au salarié.', '',
    'Rôle de Cleaneroo : Cleaneroo est un service de mise en relation. Cleaneroo n''est pas partie au présent contrat, n''est pas l''employeur,',
    'ne verse ni ne reçoit aucun salaire et ne donne aucune instruction de travail. L''employeur est seul responsable de l''embauche, de la déclaration,',
    'du paiement du salaire et des cotisations, et du respect du droit du travail et de la convention collective. Ce modèle est fourni pour',
    'faciliter la rédaction ; les parties le relisent et le complètent si besoin avant de le signer. Les montants affichés par Cleaneroo sont des estimations ;',
    'seuls font foi les calculs de l''Urssaf.', '',
    'Signature électronique de chaque partie dans Cleaneroo (date et heure enregistrées).');
$$;
revoke all on function public.cesu_texte_contrat(public.cesu_contrats, text, text) from public, anon, authenticated;

-- L'employeur voit l'âge (16-17 ans) du candidat ; le salarié voit l'état de son autorisation parentale.
do $$ declare def text := pg_get_functiondef('public.cesu_espace_employeur()'::regprocedure); begin
  if position('''mineur''' in def) = 0 then
    def := replace(def, '''creneaux'', s.creneaux, ''rayon_km'', s.rayon_km,', '''creneaux'', s.creneaux, ''rayon_km'', s.rayon_km, ''mineur'', s.mineur,');
    execute def;
  end if;
end $$;
do $$ declare def text := pg_get_functiondef('public.cesu_mon_espace()'::regprocedure); begin
  if position('autorisation_parentale' in def) = 0 then
    def := replace(def, '''plancher_net_c'', public.cesu_plancher_net_c(null),',
      '''autorisation'', (select d.statut from public.documents_cleaneur d where d.cleaneur_id = moi and d.type = ''autorisation_parentale'' order by d.cree_le desc limit 1),
    ''plancher_net_c'', public.cesu_plancher_net_c(null),');
    execute def;
  end if;
end $$;

-- Back-office : l'âge et l'autorisation parentale dans la liste des salariés CESU.
do $$ declare def text := pg_get_functiondef('public.cesu_gestion()'::regprocedure); begin
  if position('autorisation_parentale' in def) = 0 then
    def := replace(def, '''majeur'', c.majeur_certifie, ''identite_verifiee_le'', c.identite_verifiee_le,',
      '''majeur'', c.majeur_certifie, ''mineur'', c.mineur, ''representant_legal'', c.representant_legal, ''identite_verifiee_le'', c.identite_verifiee_le,
        ''autorisation'', (select jsonb_build_object(''id'', d.id, ''statut'', d.statut, ''chemin'', d.chemin) from public.documents_cleaneur d
          where d.cleaneur_id = c.id and d.type = ''autorisation_parentale'' order by d.cree_le desc limit 1),');
    execute def;
  end if;
end $$;

-- Interrupteurs d'ouverture, en un coup d'œil sur l'accueil du back-office (Michael : « le bouton d'activation doit être visible
-- et nous ne devons jamais l'oublier »).
create or replace function public.interrupteurs_ouverture() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_admin() then return null; end if;
  return jsonb_build_object(
    'cesu_etat', public.cesu_etat_actuel(),
    'cesu_manques', to_jsonb(public.cesu_manques_activation()),
    'cesu_inscrits', (select count(*) from public.cesu_profils where statut <> 'RETIRE'),
    'cesu_a_verifier', (select count(*) from public.cesu_profils where statut = 'EN_VERIFICATION'),
    'tese_ouvert', public.tese_ouvert(),
    'tese_salaries', (select count(*) from public.cesu_profils where accepte_tese and statut <> 'RETIRE'),
    'tese_pros', (select count(*) from public.profils where tese_interesse));
end $$;
revoke all on function public.interrupteurs_ouverture() from public, anon;
grant execute on function public.interrupteurs_ouverture() to authenticated;
