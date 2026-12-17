-- Embauche TESE (17/12/2026, décisions de Michael) : un professionnel (hôtel, camping, conciergerie, entreprise) recrute un
-- Cleaner sans SIRET et l'emploie avec le TESE de l'Urssaf. Même moteur que l'emploi CESU (offres, candidatures, entretien,
-- contrat, passages, relevés), avec ce qui change :
--  - deux contrats seulement : CDD saisonnier ou CDI à temps partiel (pas d'extras) ;
--  - la convention collective est indiquée par le pro (HCR, hôtellerie de plein air, immobilier, ou autre) ; Cleaneroo
--    n'affiche que le SMIC comme minimum, et rappelle que la grille de la convention peut être plus haute ;
--  - le salaire est exprimé en BRUT horaire (colonnes salaire_* : brut pour le TESE, net pour le CESU) ;
--  - frais : 79 € HT par Cleaner recruté, payés à la signature du contrat, puis 3 € HT par heure confirmée, prélevés chaque mois ;
--  - réservé aux 18 ans et plus ; le Cleaner doit avoir accepté les employeurs professionnels ;
--  - fermé à tous sauf gestion et testeurs tant que le TESE n'est pas ouvert (bouton du back-office).
-- Cleaneroo met en relation, n'est jamais employeur. À exécuter après base-cesu-parcours.sql, base-tese.sql, base-emploi-paiement.sql.

-- 1. Colonnes
alter table public.cesu_offres
  add column if not exists dispositif text not null default 'CESU',
  add column if not exists type_contrat text,
  add column if not exists fin_souhaitee date,
  add column if not exists convention text,
  add column if not exists convention_autre text,
  add column if not exists entreprise_nom text,
  add column if not exists entreprise_siret text;
alter table public.cesu_contrats
  add column if not exists dispositif text not null default 'CESU',
  add column if not exists type_contrat text,
  add column if not exists convention text,
  add column if not exists convention_autre text,
  add column if not exists entreprise_nom text,
  add column if not exists entreprise_siret text,
  add column if not exists essai_jours smallint,
  add column if not exists frais_mer_payes_le timestamptz;
alter table public.cesu_reglages
  add column if not exists tese_frais_mer_ht_c integer not null default 7900,
  add column if not exists tese_frais_heure_ht_c integer not null default 300,
  add column if not exists tese_semaine_min_minutes smallint not null default 60,
  add column if not exists tese_semaine_max_minutes smallint not null default 2100;
-- Une offre TESE est pour un établissement : usage « professionnel » (en plus de résidence principale ou secondaire).
alter table public.cesu_offres drop constraint if exists cesu_offres_usage_logement_check;
alter table public.cesu_offres add constraint cesu_offres_usage_logement_check
  check (usage_logement in ('principale', 'secondaire') or (dispositif = 'TESE' and usage_logement = 'professionnel'));
do $$ begin
  alter table public.cesu_offres add constraint cesu_offres_dispositif_ck check (dispositif in ('CESU', 'TESE'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.cesu_contrats add constraint cesu_contrats_dispositif_ck check (dispositif in ('CESU', 'TESE'));
exception when duplicate_object then null; end $$;

-- 2. Petits outils
create or replace function public.emploi_ttc_c(p_ht integer) returns integer language sql stable security definer set search_path = '' as $$
  select round(p_ht * (1 + coalesce(nullif((select valeur from public.infos_cleaneroo where cle = 'tva_frais_pct'), ''), '20')::numeric / 100))::integer;
$$;
revoke all on function public.emploi_ttc_c(integer) from public, anon;

-- Embauche TESE possible pour moi ? Tout le monde une fois le TESE ouvert ; avant, la gestion et les testeurs (aperçu).
create or replace function public.tese_embauche_ok() returns boolean language plpgsql stable security definer set search_path = '' as $$
declare courriel text;
begin
  if auth.uid() is null then return false; end if;
  if public.tese_ouvert() or public.est_admin() then return true; end if;
  select lower(email) into courriel from auth.users where id = auth.uid();
  return courriel is not null and courriel = any (select lower(x) from unnest((select testeurs from public.cesu_reglages where id = 1)) x);
end $$;
grant execute on function public.tese_embauche_ok() to authenticated;

-- Montant des frais de mise en relation d'un contrat (TTC), selon le dispositif. Pour la fonction de paiement.
create or replace function public.emploi_frais_contrat(p_contrat uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('dispositif', c.dispositif,
    'montant_c', case when c.dispositif = 'TESE' then public.emploi_ttc_c(r.tese_frais_mer_ht_c) else r.frais_mer_c end)
  from public.cesu_contrats c, public.cesu_reglages r where c.id = p_contrat and r.id = 1;
$$;
revoke all on function public.emploi_frais_contrat(uuid) from public, anon, authenticated;

-- 3. Contrôle du salaire et des heures : SMIC brut et 1 h à 35 h pour le TESE ; inchangé pour le CESU.
create or replace function public.cesu_controle_salaire() returns trigger language plpgsql set search_path = '' as $$
declare montant integer; niv integer := 1; disp text := 'CESU'; r public.cesu_reglages;
begin
  select * into r from public.cesu_reglages where id = 1;
  if tg_table_name = 'cesu_offres' then montant := new.salaire_propose_c; niv := new.niveau; disp := new.dispositif;
  elsif tg_table_name = 'cesu_candidatures' then montant := new.salaire_demande_c;
    select o.niveau, o.dispositif into niv, disp from public.cesu_offres o where o.id = new.offre_id;
  elsif tg_table_name = 'cesu_contrats' then montant := new.salaire_net_c; niv := new.niveau; disp := new.dispositif;
  elsif tg_table_name = 'cesu_avenants' then montant := new.salaire_net_c;
    select c.niveau, c.dispositif into niv, disp from public.cesu_contrats c where c.id = new.contrat_id;
  elsif tg_table_name = 'cesu_profils' then montant := new.salaire_souhaite_c;
  end if;
  if coalesce(disp, 'CESU') = 'TESE' then
    if montant is not null and montant < r.smic_brut_c then
      raise exception 'sous_plancher' using hint = 'Le salaire brut est inférieur au SMIC.';
    end if;
    if tg_table_name in ('cesu_offres', 'cesu_contrats') then
      if new.minutes_semaine < r.tese_semaine_min_minutes or new.minutes_semaine > r.tese_semaine_max_minutes then
        raise exception 'heures' using hint = 'Entre 1 h et 35 h par semaine.';
      end if;
    end if;
    return new;
  end if;
  if montant is not null and montant < public.cesu_plancher_net_c(coalesce(niv, 1)) then
    raise exception 'sous_plancher' using hint = 'Le salaire est inférieur au minimum légal.';
  end if;
  if tg_table_name in ('cesu_offres', 'cesu_contrats') then
    if new.minutes_semaine < r.semaine_min_minutes or new.minutes_semaine > r.semaine_max_minutes then
      raise exception 'heures' using hint = 'Entre 2 h et 7 h par semaine.';
    end if;
  end if;
  return new;
end $$;

-- 4. Le pro publie une offre TESE.
create or replace function public.tese_publier_offre(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); cp text := coalesce(p->>'code_postal', ''); nouvel uuid; minutes int := (p->>'minutes_semaine')::int;
  tc text := p->>'type_contrat'; conv text := p->>'convention'; siret text := regexp_replace(coalesce(p->>'entreprise_siret', ''), '\s', '', 'g');
  deb date := nullif(p->>'debut_souhaite', '')::date; fin date := nullif(p->>'fin_souhaitee', '')::date;
begin
  if moi is null or not public.tese_embauche_ok() then return jsonb_build_object('erreur', 'ferme'); end if;
  if not public.cesu_territoire_ok(cp, 'tese') then return jsonb_build_object('erreur', 'territoire'); end if;
  if char_length(trim(coalesce(p->>'entreprise_nom', ''))) < 2 or siret !~ '^[0-9]{14}$' then return jsonb_build_object('erreur', 'entreprise'); end if;
  if tc not in ('CDI_PARTIEL', 'CDD_SAISONNIER') then return jsonb_build_object('erreur', 'type_contrat'); end if;
  if tc = 'CDI_PARTIEL' and minutes >= 2100 then return jsonb_build_object('erreur', 'temps_partiel'); end if;
  if tc = 'CDD_SAISONNIER' and (deb is null or fin is null or fin <= deb or fin > (deb + interval '12 months')::date) then
    return jsonb_build_object('erreur', 'dates'); end if;
  if conv not in ('HCR', 'HPA', 'IMMOBILIER', 'AUTRE') or (conv = 'AUTRE' and char_length(trim(coalesce(p->>'convention_autre', ''))) < 3) then
    return jsonb_build_object('erreur', 'convention'); end if;
  if (select count(*) from public.cesu_offres where employeur_id = moi and statut in ('PUBLIEE', 'SUSPENDUE')) >= 10 then
    return jsonb_build_object('erreur', 'trop_offres'); end if;
  if public.cesu_contient_secu(p->>'remarques') then return jsonb_build_object('erreur', 'numero_secu'); end if;
  insert into public.cesu_offres (employeur_id, dispositif, type_contrat, fin_souhaitee, convention, convention_autre, entreprise_nom, entreprise_siret,
    usage_logement, code_postal, ville, lat, lon, minutes_semaine, rythme, creneaux, taches, debut_souhaite, animaux, remarques, niveau, salaire_propose_c)
  values (moi, 'TESE', tc, case when tc = 'CDD_SAISONNIER' then fin end, conv, case when conv = 'AUTRE' then left(trim(p->>'convention_autre'), 120) end,
    left(trim(p->>'entreprise_nom'), 120), siret, 'professionnel', cp, left(coalesce(p->>'ville', ''), 100),
    round((p->>'lat')::numeric, 2), round((p->>'lon')::numeric, 2), minutes, 'semaine',
    coalesce(p->'creneaux', '{}'), coalesce(array(select jsonb_array_elements_text(p->'taches')), '{}'), deb,
    false, left(coalesce(p->>'remarques', ''), 300), 1, (p->>'salaire_propose_c')::int)
  returning id into nouvel;
  return jsonb_build_object('ok', true, 'id', nouvel);
exception when others then
  if sqlerrm in ('sous_plancher', 'heures') then return jsonb_build_object('erreur', sqlerrm); end if;
  raise;
end $$;
revoke all on function public.tese_publier_offre(jsonb) from public, anon;
grant execute on function public.tese_publier_offre(jsonb) to authenticated;

-- 5. Offres : la liste CESU ne montre plus les offres TESE ; une liste TESE pour les Cleaners qui l'acceptent (18 ans et plus).
create or replace function public.cesu_offres_proches() returns table (id uuid, ville text, code_postal text, km numeric, minutes_semaine smallint,
  rythme text, creneaux jsonb, taches text[], debut_souhaite date, animaux boolean, salaire_propose_c integer, deja_candidat boolean)
language sql stable security definer set search_path = '' as $$
  select o.id, o.ville, o.code_postal,
    case when c.lat is not null and o.lat is not null then round(public.km_entre(c.lat, c.lon, round(o.lat::numeric, 2)::float8, round(o.lon::numeric, 2)::float8)::numeric, 0) end,
    o.minutes_semaine, o.rythme, o.creneaux, o.taches, o.debut_souhaite, o.animaux, o.salaire_propose_c,
    exists (select 1 from public.cesu_candidatures k where k.offre_id = o.id and k.salarie_id = c.id)
  from public.cesu_offres o join public.cesu_profils c on c.id = auth.uid() and c.statut = 'VALIDE'
  where o.statut = 'PUBLIEE' and o.dispositif = 'CESU' and public.cesu_ouvert() and o.employeur_id <> c.id
    and (c.lat is null or o.lat is null or public.km_entre(c.lat, c.lon, o.lat, o.lon) <= c.rayon_km or o.code_postal = c.code_postal)
  order by o.cree_le desc limit 50;
$$;

create or replace function public.tese_offres_proches() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'ville', o.ville, 'code_postal', o.code_postal, 'entreprise_nom', o.entreprise_nom,
      'type_contrat', o.type_contrat, 'convention', o.convention, 'convention_autre', o.convention_autre, 'fin_souhaitee', o.fin_souhaitee,
      'km', case when c.lat is not null and o.lat is not null then round(public.km_entre(c.lat, c.lon, o.lat, o.lon)::numeric, 0) end,
      'minutes_semaine', o.minutes_semaine, 'creneaux', o.creneaux, 'taches', o.taches, 'debut_souhaite', o.debut_souhaite,
      'salaire_propose_c', o.salaire_propose_c, 'remarques', o.remarques,
      'deja_candidat', exists (select 1 from public.cesu_candidatures k where k.offre_id = o.id and k.salarie_id = c.id)) order by o.cree_le desc), '[]')
  from public.cesu_offres o join public.cesu_profils c on c.id = auth.uid() and c.statut = 'VALIDE' and c.accepte_tese and not c.mineur
  where o.statut = 'PUBLIEE' and o.dispositif = 'TESE' and public.tese_embauche_ok() and o.employeur_id <> c.id
    and (c.lat is null or o.lat is null or public.km_entre(c.lat, c.lon, o.lat, o.lon) <= c.rayon_km or o.code_postal = c.code_postal);
$$;
revoke all on function public.tese_offres_proches() from public, anon;
grant execute on function public.tese_offres_proches() to authenticated;

-- 6. Candidature : pour une offre TESE, il faut avoir accepté le TESE et avoir 18 ans.
create or replace function public.cesu_candidater(p_offre uuid, p_salaire_c integer, p_message text default '') returns text
language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); o public.cesu_offres; s public.cesu_profils;
begin
  if moi is null then return 'ferme'; end if;
  select * into o from public.cesu_offres where id = p_offre and statut = 'PUBLIEE';
  if not found or o.employeur_id = moi then return 'introuvable'; end if;
  if o.dispositif = 'TESE' then
    if not public.tese_embauche_ok() then return 'ferme'; end if;
  elsif not public.cesu_ouvert() then return 'ferme';
  end if;
  select * into s from public.cesu_profils where id = moi and statut = 'VALIDE';
  if s.id is null then return 'profil'; end if;
  if o.dispositif = 'TESE' and s.mineur then return 'age'; end if;
  if o.dispositif = 'TESE' and not s.accepte_tese then return 'tese'; end if;
  if public.cesu_contient_secu(p_message) then return 'numero_secu'; end if;
  insert into public.cesu_candidatures (offre_id, salarie_id, salaire_demande_c, message)
  values (p_offre, moi, coalesce(p_salaire_c, o.salaire_propose_c), left(coalesce(p_message, ''), 300))
  on conflict (offre_id, salarie_id) do update set statut = 'ENVOYEE', salaire_demande_c = excluded.salaire_demande_c,
    message = excluded.message, maj_le = now() where public.cesu_candidatures.statut = 'RETIREE';
  perform public.notifier(o.employeur_id, 'client', 'info', 'standard',
    case when o.dispositif = 'TESE' then 'Emploi TESE : nouvelle candidature' else 'Emploi CESU : nouvelle candidature' end,
    'Une personne a répondu à votre offre. Ouvrez votre espace employeur pour voir son profil.', 'emploi-cesu/employeur');
  return 'ok';
exception when others then
  if sqlerrm = 'sous_plancher' then return 'sous_plancher'; end if;
  raise;
end $$;

-- 7. Texte du contrat TESE (modèle à valider par l'avocate).
create or replace function public.tese_texte_contrat(c public.cesu_contrats, p_salarie text) returns text language sql stable set search_path = '' as $$
  select concat_ws(E'\n',
    case when c.type_contrat = 'CDD_SAISONNIER' then 'CONTRAT DE TRAVAIL À DURÉE DÉTERMINÉE — EMPLOI À CARACTÈRE SAISONNIER'
         else 'CONTRAT DE TRAVAIL À DURÉE INDÉTERMINÉE À TEMPS PARTIEL' end,
    'Salarié déclaré par l''employeur avec le Titre emploi service entreprise (TESE) de l''Urssaf. Modèle ' || c.version_modele || '.', '',
    'Entre l''employeur : ' || c.entreprise_nom || ', SIRET ' || c.entreprise_siret || ', représenté par la personne qui signe dans Cleaneroo,',
    'et le/la salarié(e) : ' || p_salarie || ', demeurant ' || coalesce(nullif(c.adresse_salarie, ''), '(adresse indiquée à la signature)') || ', âgé(e) de 18 ans ou plus.',
    'Convention collective applicable, indiquée par l''employeur : ' || case c.convention
      when 'HCR' then 'hôtels, cafés, restaurants (IDCC 1979)' when 'HPA' then 'hôtellerie de plein air (IDCC 1631)'
      when 'IMMOBILIER' then 'immobilier (IDCC 1527)' else coalesce(c.convention_autre, 'à préciser par l''employeur') end ||
      '. L''employeur est seul responsable du choix de la convention et de l''application de sa grille de salaires.', '',
    'Lieu de travail : ' || c.adresse_travail || '.',
    'Emploi : agent(e) d''entretien et de nettoyage des locaux. Classification : selon la grille de la convention collective, précisée par l''employeur.',
    case when c.type_contrat = 'CDD_SAISONNIER' then
      'Motif : emploi à caractère saisonnier. Du ' || to_char(c.date_debut, 'DD/MM/YYYY') || ' au ' || to_char(c.date_fin, 'DD/MM/YYYY') || ' inclus.'
    else 'Début : ' || to_char(c.date_debut, 'DD/MM/YYYY') || ', pour une durée indéterminée.' end,
    'Période d''essai : ' || case when coalesce(c.essai_jours, 0) > 0 then c.essai_jours || ' jour(s) (fin le ' || to_char(c.fin_essai, 'DD/MM/YYYY') || ').' else 'aucune.' end,
    'Durée du travail : ' || (c.minutes_semaine / 60) || ' h ' || lpad((c.minutes_semaine % 60)::text, 2, '0') || ' par semaine' ||
      case when c.type_contrat = 'CDI_PARTIEL' then ', soit un temps partiel. Si cette durée est inférieure à 24 heures, elle l''est à la demande écrite du salarié ou dans le cadre prévu par la convention.' else '.' end,
    'Répartition : ' || coalesce((select string_agg(j->>'jour' || ' ' || (j->>'debut') || ' (' || ((j->>'minutes')::int / 60) || ' h ' ||
      lpad(((j->>'minutes')::int % 60)::text, 2, '0') || ')', ', ') from jsonb_array_elements(c.jours) j), '') || '.',
    'Salaire : ' || to_char(c.salaire_net_c / 100.0, 'FM999990.00') || ' € brut par heure, au moins égal au SMIC et au minimum de la convention collective.',
    'Les congés payés sont acquis selon le Code du travail. Le salaire est versé par l''employeur ; l''Urssaf calcule les cotisations et établit le bulletin de salaire (TESE).',
    case when c.absences_prevues <> '' then 'Absences prévues : ' || c.absences_prevues || '.' end, '',
    'Rôle de Cleaneroo : Cleaneroo est un service de mise en relation. Cleaneroo n''est pas partie au présent contrat, n''est pas l''employeur,',
    'ne verse ni ne reçoit aucun salaire et ne donne aucune instruction de travail. L''employeur est seul responsable de l''embauche, de la déclaration',
    'préalable à l''embauche et des déclarations TESE, du paiement du salaire et des cotisations, de la médecine du travail, et du respect du droit du travail',
    'et de la convention collective. Ce modèle est fourni pour faciliter la rédaction ; les parties le relisent et le complètent si besoin avant de le signer.',
    'Les montants affichés par Cleaneroo sont des estimations ; seuls font foi les calculs de l''Urssaf.', '',
    'Signature électronique de chaque partie dans Cleaneroo (date et heure enregistrées).');
$$;

-- 8. Proposer le contrat : branche TESE (type de contrat, date de fin, essai en jours, frais par Cleaner recruté).
create or replace function public.cesu_proposer_contrat(p_candidature uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); k public.cesu_candidatures; o public.cesu_offres; c public.cesu_contrats; minutes int; debut date; fin date;
  nom_e text; nom_s text; essai int; essai_max int; tese boolean; a_payer boolean;
begin
  select * into k from public.cesu_candidatures where id = p_candidature;
  select * into o from public.cesu_offres where id = k.offre_id;
  if k.id is null or o.employeur_id is distinct from moi then return jsonb_build_object('erreur', 'introuvable'); end if;
  tese := o.dispositif = 'TESE';
  if tese and not public.tese_embauche_ok() then return jsonb_build_object('erreur', 'ferme'); end if;
  if k.statut <> 'ENTRETIEN_CONFIRME' then return jsonb_build_object('erreur', 'etat'); end if;
  if jsonb_typeof(p->'jours') <> 'array' or jsonb_array_length(p->'jours') = 0 then return jsonb_build_object('erreur', 'jours'); end if;
  select sum((j->>'minutes')::int) into minutes from jsonb_array_elements(p->'jours') j;
  if tese and (select mineur from public.cesu_profils where id = k.salarie_id) then return jsonb_build_object('erreur', 'age'); end if;
  if (select mineur from public.cesu_profils where id = k.salarie_id) and exists (select 1 from jsonb_array_elements(p->'jours') j
       where (j->>'debut')::time < time '06:00' or (j->>'debut')::time + make_interval(mins => (j->>'minutes')::int) > time '22:00'
         or (j->>'minutes')::int > 480 or (j->>'debut')::time + make_interval(mins => (j->>'minutes')::int) < (j->>'debut')::time) then
    return jsonb_build_object('erreur', 'horaires_mineur');
  end if;
  debut := (p->>'date_debut')::date;
  if debut is null or debut < public.cesu_aujourdhui() then return jsonb_build_object('erreur', 'date'); end if;
  if char_length(coalesce(p->>'adresse_travail', '')) < 8 then return jsonb_build_object('erreur', 'adresse'); end if;
  if tese then
    if o.type_contrat = 'CDI_PARTIEL' and minutes >= 2100 then return jsonb_build_object('erreur', 'temps_partiel'); end if;
    fin := nullif(p->>'date_fin', '')::date;
    if o.type_contrat = 'CDD_SAISONNIER' and (fin is null or fin <= debut or fin > (debut + interval '12 months')::date) then
      return jsonb_build_object('erreur', 'dates'); end if;
    -- Période d'essai, maximum légal (Code du travail) : CDD, 1 jour par semaine, 2 semaines au plus jusqu'à 6 mois, 1 mois au-delà ;
    -- CDI employé, 2 mois. La convention peut prévoir moins : l'employeur reste responsable de la durée choisie.
    essai := greatest(0, coalesce((p->>'essai_jours')::int, 0));
    essai_max := case when o.type_contrat = 'CDD_SAISONNIER' then
      case when fin - debut + 1 <= 183 then least(14, greatest(1, ceil((fin - debut + 1) / 7.0)::int)) else 30 end else 60 end;
    if essai > essai_max then return jsonb_build_object('erreur', 'essai', 'max', essai_max); end if;
  end if;
  select trim(coalesce(prenom, '') || ' ' || coalesce(nom, '')) into nom_e from public.profils where id = moi;
  select trim(coalesce(prenom, '') || ' ' || coalesce(nom, '')) into nom_s from public.profils where id = k.salarie_id;
  insert into public.cesu_contrats (offre_id, candidature_id, employeur_id, salarie_id, adresse_travail, niveau, minutes_semaine, rythme, jours,
    salaire_net_c, date_debut, date_fin, essai_mois, essai_jours, fin_essai, absences_prevues, version_modele, signe_employeur_le,
    dispositif, type_contrat, convention, convention_autre, entreprise_nom, entreprise_siret)
  values (o.id, k.id, moi, k.salarie_id, left(p->>'adresse_travail', 300), o.niveau, minutes, case when tese then 'semaine' else o.rythme end, p->'jours',
    coalesce((p->>'salaire_net_c')::int, k.salaire_demande_c), debut, case when tese then fin end,
    case when tese then 0 else least(coalesce((p->>'essai_mois')::int, 1), 1) end,
    case when tese then essai end,
    case when tese then case when essai > 0 then debut + essai - 1 end
         when coalesce((p->>'essai_mois')::int, 1) > 0 then (debut + interval '1 month' - interval '1 day')::date end,
    left(coalesce(p->>'absences_prevues', ''), 300),
    case when tese then 'TESE, brouillon du 17/12/2026, à valider par l''avocate' else 'brouillon du 17/12/2026, à valider par l''avocate' end, now(),
    o.dispositif, o.type_contrat, o.convention, o.convention_autre, o.entreprise_nom, o.entreprise_siret)
  returning * into c;
  update public.cesu_contrats set texte_fige = case when tese then public.tese_texte_contrat(c, nom_s) else public.cesu_texte_contrat(c, nom_e, nom_s) end
  where id = c.id;
  insert into public.cesu_acceptations (compte_id, objet, version, contrat_id) values (moi, 'conditions', c.version_modele, c.id);
  update public.cesu_candidatures set statut = 'CONTRAT_PROPOSE', maj_le = now() where id = k.id;
  a_payer := case when tese then not o.frais_mer_offerts and (select tese_frais_mer_ht_c from public.cesu_reglages where id = 1) > 0
    else o.frais_mer_payes_le is null and not o.frais_mer_offerts and (select frais_mer_c from public.cesu_reglages where id = 1) > 0 end;
  if a_payer then
    update public.cesu_contrats set statut = 'A_PAYER' where id = c.id;
    return jsonb_build_object('ok', true, 'id', c.id, 'a_payer', true);
  end if;
  perform public.notifier(k.salarie_id, 'cleaneur', 'info', 'important',
    case when tese then 'Emploi TESE : contrat à signer' else 'Emploi CESU : contrat à signer' end,
    'Un employeur vous propose un contrat de travail. Lisez-le et signez-le dans votre espace Emploi CESU.', 'emploi-cesu');
  return jsonb_build_object('ok', true, 'id', c.id);
exception when others then
  if sqlerrm in ('sous_plancher', 'heures') then return jsonb_build_object('erreur', sqlerrm); end if;
  raise;
end $$;

-- 9. Calcul du mois : pour le TESE, salaire BRUT du mois, pas d'estimation du coût (calculé par le TESE), frais 3 € HT par heure.
create or replace function public.cesu_calculer_mois(p_contrat uuid, p_mois date) returns void language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats; r public.cesu_reglages; eff int; dues int; total int; brut int; patronal int; cp text; debut date := date_trunc('month', p_mois)::date;
  st text; deja public.cesu_mois; tese boolean;
begin
  select * into c from public.cesu_contrats where id = p_contrat;
  select * into r from public.cesu_reglages where id = 1;
  if c.id is null then return; end if;
  tese := c.dispositif = 'TESE';
  if (debut + interval '1 month')::date <= c.date_debut or (c.date_fin is not null and c.date_fin < debut) then return; end if;
  select coalesce(sum(minutes_retenues) filter (where statut in ('CONFIRME', 'CORRIGE')
           or (statut = 'A_CONFIRMER' and maj_le < now() - make_interval(hours => r.confirmation_h))), 0),
         coalesce(sum(minutes_prevues) filter (where statut = 'ANNULE_DU' or (statut = 'FERIE' and r.ferie_chome_paye and debut_le is null)), 0)
    into eff, dues
  from public.cesu_passages where contrat_id = c.id and date_prevue >= debut and date_prevue < (debut + interval '1 month')::date
    and date_prevue <= public.cesu_aujourdhui();
  total := eff + dues;
  select o.code_postal into cp from public.cesu_offres o where o.id = c.offre_id;
  brut := round(c.salaire_net_c * 1000.0 / (1000 - r.taux_salarial_pm));
  patronal := greatest(0, round(brut * r.taux_patronal_pm / 1000.0) - public.cesu_deduction_c(cp));
  select * into deja from public.cesu_mois where contrat_id = c.id and mois = debut;
  st := case when deja.statut = 'DECLARE' then 'DECLARE'
    when public.cesu_aujourdhui() < (debut + interval '1 month')::date then 'EN_COURS'
    when public.cesu_aujourdhui() > (debut + interval '1 month')::date + (r.declaration_jour_limite - 1) then 'EN_RETARD'
    else 'A_DECLARER' end;
  insert into public.cesu_mois (contrat_id, mois, minutes_effectuees, minutes_dues, net_total_c, cout_estime_c, frais_c, statut)
  values (c.id, debut, eff, dues, round(c.salaire_net_c * total / 60.0),
    case when tese then 0 else round((brut + patronal) * total / 60.0) end,
    case when tese then round(public.emploi_ttc_c(r.tese_frais_heure_ht_c) * eff / 60.0) else round(r.frais_service_heure_c * eff / 60.0) end, st)
  on conflict (contrat_id, mois) do update set minutes_effectuees = excluded.minutes_effectuees, minutes_dues = excluded.minutes_dues,
    net_total_c = excluded.net_total_c, cout_estime_c = excluded.cout_estime_c, frais_c = excluded.frais_c, statut = excluded.statut
    where public.cesu_mois.statut <> 'DECLARE';
end $$;

-- 10. Déclaration du mois : message adapté au TESE.
create or replace function public.cesu_declarer_mois(p_contrat uuid, p_mois date) returns text language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats;
begin
  select * into c from public.cesu_contrats where id = p_contrat and employeur_id = auth.uid();
  if c.id is null then return 'introuvable'; end if;
  perform public.cesu_calculer_mois(c.id, p_mois);
  update public.cesu_mois set statut = 'DECLARE', declare_le = public.cesu_aujourdhui()
  where contrat_id = c.id and mois = date_trunc('month', p_mois)::date and statut in ('A_DECLARER', 'EN_RETARD');
  if not found then return 'etat'; end if;
  perform public.notifier(c.salarie_id, 'cleaneur', 'paiement', 'standard',
    case when c.dispositif = 'TESE' then 'Emploi TESE : mois déclaré' else 'Emploi CESU : mois déclaré' end,
    'Votre employeur indique avoir déclaré le mois de ' || to_char(p_mois, 'MM/YYYY') ||
    case when c.dispositif = 'TESE' then ' au TESE. Votre bulletin de salaire est établi par l''Urssaf.' else ' au Cesu. Votre bulletin arrive de l''Urssaf.' end, 'emploi-cesu');
  return 'ok';
end $$;

-- 11. Paiement des frais : TESE par contrat (chaque Cleaner recruté), libellés adaptés.
create or replace function public.cesu_frais_payes(p_paiement uuid, p_intent text, p_client text, p_moyen text) returns text
language plpgsql security definer set search_path = '' as $$
declare pa public.emploi_paiements; c public.cesu_contrats; tese boolean;
begin
  select * into pa from public.emploi_paiements where id = p_paiement for update;
  if pa.id is null then return 'introuvable'; end if;
  if pa.statut = 'PAYE' then return 'deja'; end if;
  update public.emploi_paiements set statut = 'PAYE', stripe_intent = p_intent, maj_le = now() where id = pa.id;
  if coalesce(p_client, '') <> '' and coalesce(p_moyen, '') <> '' then
    insert into public.emploi_moyens_paiement (employeur_id, stripe_client, stripe_moyen) values (pa.employeur_id, p_client, p_moyen)
    on conflict (employeur_id) do update set stripe_client = excluded.stripe_client, stripe_moyen = excluded.stripe_moyen, maj_le = now();
  end if;
  select * into c from public.cesu_contrats where id = pa.contrat_id;
  tese := c.dispositif = 'TESE';
  if tese then update public.cesu_contrats set frais_mer_payes_le = now() where id = c.id;
  else update public.cesu_offres set frais_mer_payes_le = now() where id = c.offre_id; end if;
  perform public.emploi_facturer(pa.id, case when tese then 'Frais de mise en relation Cleaneroo · emploi TESE · 1 Cleaner recruté'
    else 'Frais de mise en relation Cleaneroo · emploi CESU' end);
  if c.statut = 'A_PAYER' then
    update public.cesu_contrats set statut = 'A_SIGNER' where id = c.id;
    perform public.notifier(c.salarie_id, 'cleaneur', 'info', 'important',
      case when tese then 'Emploi TESE : contrat à signer' else 'Emploi CESU : contrat à signer' end,
      'Un employeur vous propose un contrat de travail. Lisez-le et signez-le dans votre espace Emploi CESU.', 'emploi-cesu');
  end if;
  return 'ok';
end $$;

create or replace function public.cesu_frais_a_prelever() returns table (mois_id uuid, employeur_id uuid, montant_c integer, stripe_client text, stripe_moyen text, libelle text)
language sql stable security definer set search_path = '' as $$
  select m.id, c.employeur_id, m.frais_c, mp.stripe_client, mp.stripe_moyen,
    'Frais de service Cleaneroo · emploi ' || c.dispositif || ' · ' || to_char(m.mois, 'MM/YYYY') || ' · ' || round((m.minutes_effectuees / 60.0)::numeric, 2) || ' h confirmées'
  from public.cesu_mois m join public.cesu_contrats c on c.id = m.contrat_id
  left join public.emploi_moyens_paiement mp on mp.employeur_id = c.employeur_id
  where m.mois < date_trunc('month', public.cesu_aujourdhui())::date and m.frais_c > 0 and m.frais_paye_le is null
    and not exists (select 1 from public.emploi_paiements pa where pa.mois_id = m.id and pa.statut in ('EN_ATTENTE', 'PAYE'));
$$;
revoke all on function public.cesu_frais_a_prelever() from public, anon, authenticated;

create or replace function public.cesu_frais_mois_resultat(p_mois uuid, p_employeur uuid, p_montant integer, p_libelle text, p_intent text, p_ok boolean, p_erreur text, p_test boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare pa uuid; disp text;
begin
  select c.dispositif into disp from public.cesu_mois m join public.cesu_contrats c on c.id = m.contrat_id where m.id = p_mois;
  insert into public.emploi_paiements (dispositif, objet, employeur_id, mois_id, montant_c, statut, stripe_intent, erreur, test)
  values (lower(coalesce(disp, 'CESU')), 'heures', p_employeur, p_mois, p_montant, case when p_ok then 'PAYE' else 'ECHEC' end, p_intent, left(coalesce(p_erreur, ''), 200), coalesce(p_test, false))
  returning id into pa;
  if p_ok then
    update public.cesu_mois set frais_paye_le = public.cesu_aujourdhui(), facture_id = public.emploi_facturer(pa, p_libelle) where id = p_mois;
  else
    perform public.notifier(p_employeur, 'client', 'paiement', 'important', 'Emploi ' || coalesce(disp, 'CESU') || ' : frais de service non prélevés',
      'Le prélèvement des frais de service du mois n''a pas pu se faire. Mettez à jour votre carte dans votre espace employeur.', 'emploi-cesu/employeur');
  end if;
  return 'ok';
end $$;
revoke all on function public.cesu_frais_mois_resultat(uuid, uuid, integer, text, text, boolean, text, boolean) from public, anon, authenticated;

-- 12. Espace employeur : ouvert aussi quand seul le TESE l'est (aperçu) ; et règles TESE pour l'écran.
do $$
declare d text;
begin
  select pg_get_functiondef('public.cesu_espace_employeur()'::regprocedure) into d;
  if position('tese_embauche_ok' in d) = 0 then
    d := replace(d, 'if moi is null or not public.cesu_ouvert() then return null; end if;',
                    'if moi is null or not (public.cesu_ouvert() or public.tese_embauche_ok()) then return null; end if;');
    d := replace(d, '''plancher_net_c'', public.cesu_plancher_net_c(null));',
      '''plancher_net_c'', public.cesu_plancher_net_c(null), ''tese'', public.tese_embauche_ok(), ''cesu'', public.cesu_ouvert(),
    ''smic_brut_c'', (select smic_brut_c from public.cesu_reglages where id = 1),
    ''tese_frais_mer_ht_c'', (select tese_frais_mer_ht_c from public.cesu_reglages where id = 1),
    ''tese_frais_heure_ht_c'', (select tese_frais_heure_ht_c from public.cesu_reglages where id = 1));');
    execute d;
  end if;
end $$;

-- 13. Espace salarié : le dispositif et l'entreprise sur les contrats, candidatures et mois.
do $$
declare d text;
begin
  select pg_get_functiondef('public.cesu_mon_espace()'::regprocedure) into d;
  if position('''dispositif''' in d) = 0 then
    d := replace(d, '''signe_salarie_le'', c.signe_salarie_le)',
      '''signe_salarie_le'', c.signe_salarie_le, ''dispositif'', c.dispositif, ''type_contrat'', c.type_contrat, ''entreprise_nom'', c.entreprise_nom)');
    d := replace(d, '''employeur'', p.prenom, ''cree_le'', k.cree_le)',
      '''employeur'', p.prenom, ''cree_le'', k.cree_le, ''dispositif'', o.dispositif, ''entreprise_nom'', o.entreprise_nom, ''type_contrat'', o.type_contrat)');
    d := replace(d, '''salaire_net_c'', c.salaire_net_c,
        ''passages''', '''salaire_net_c'', c.salaire_net_c, ''dispositif'', c.dispositif, ''entreprise_nom'', c.entreprise_nom,
        ''passages''');
    execute d;
  end if;
end $$;

-- 14. Signature par le salarié : garder le modèle TESE et rappeler la déclaration d'embauche sur le TESE.
create or replace function public.cesu_signer_contrat(p_contrat uuid, p_adresse_salarie text) returns text
language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats; nom_e text; nom_s text; tese boolean;
begin
  select * into c from public.cesu_contrats where id = p_contrat and salarie_id = auth.uid() and statut = 'A_SIGNER';
  if c.id is null then return 'introuvable'; end if;
  if char_length(coalesce(p_adresse_salarie, '')) < 8 then return 'adresse'; end if;
  if public.cesu_contient_secu(p_adresse_salarie) then return 'numero_secu'; end if;
  tese := c.dispositif = 'TESE';
  select trim(coalesce(prenom, '') || ' ' || coalesce(nom, '')) into nom_e from public.profils where id = c.employeur_id;
  select trim(coalesce(prenom, '') || ' ' || coalesce(nom, '')) into nom_s from public.profils where id = c.salarie_id;
  c.adresse_salarie := left(p_adresse_salarie, 300);
  update public.cesu_contrats set adresse_salarie = c.adresse_salarie,
    texte_fige = case when tese then public.tese_texte_contrat(c, nom_s) else public.cesu_texte_contrat(c, nom_e, nom_s) end,
    signe_salarie_le = now(), statut = 'EN_COURS' where id = c.id;
  insert into public.cesu_acceptations (compte_id, objet, version, contrat_id) values (auth.uid(), 'conditions', c.version_modele, c.id);
  update public.cesu_candidatures set statut = 'ACCEPTEE', maj_le = now() where id = c.candidature_id;
  update public.cesu_offres set statut = 'POURVUE' where id = c.offre_id;
  update public.cesu_candidatures set statut = 'REFUSEE', maj_le = now()
    where offre_id = c.offre_id and id <> c.candidature_id and statut in ('ENVOYEE', 'ENTRETIEN_PROPOSE', 'ENTRETIEN_CONFIRME');
  perform public.cesu_planifier(c.id);
  perform public.notifier(c.employeur_id, 'client', 'confirmee', 'important',
    case when tese then 'Emploi TESE : contrat signé' else 'Emploi CESU : contrat signé' end,
    case when tese then 'Le contrat est signé par les deux. Faites la déclaration préalable à l''embauche sur letese.urssaf.fr avant le premier jour de travail.'
         else 'Le contrat est signé par les deux. Pensez à déclarer l''embauche sur cesu.urssaf.fr avant le premier passage.' end, 'emploi-cesu/employeur');
  return 'ok';
end $$;

-- 15. Fin de contrat : notification « Emploi TESE » pour un contrat TESE.
do $$
declare d text;
begin
  select pg_get_functiondef('public.cesu_finir_contrat(uuid,date,text,text)'::regprocedure) into d;
  if position('c.dispositif' in d) = 0 then
    d := replace(d, '''Emploi CESU : fin du contrat''', '''Emploi '' || c.dispositif || '' : fin du contrat''');
    execute d;
  end if;
end $$;

-- 16. TVA des frais Cleaneroo selon le territoire du lieu de travail (17/12/2026, demande de Michael) : même règle que
-- REGLES.OUTRE_MER du site : 20 % en métropole ; 8,5 % en Guadeloupe, Martinique, La Réunion ; pas de TVA en Guyane, à Mayotte,
-- à Saint-Barthélemy et à Saint-Martin (taxes locales à confirmer par l'expert-comptable). Prix inchangés : CESU fixé TTC
-- (seule la part de TVA change sur la facture), TESE fixé HT (le TTC suit la TVA du territoire).
create or replace function public.emploi_tva_pm(p_cp text) returns integer language sql immutable set search_path = '' as $$
  select case when p_cp in ('97150', '97133') then 0
    when left(coalesce(p_cp, ''), 3) in ('971', '972', '974') then 85
    when left(coalesce(p_cp, ''), 3) in ('973', '976') then 0
    else 200 end;
$$;
grant execute on function public.emploi_tva_pm(text) to anon, authenticated;

create or replace function public.emploi_ttc_cp(p_ht integer, p_cp text) returns integer language sql stable security definer set search_path = '' as $$
  select round(p_ht * (1000 + public.emploi_tva_pm(p_cp)) / 1000.0)::integer;
$$;
revoke all on function public.emploi_ttc_cp(integer, text) from public, anon;

create or replace function public.emploi_frais_contrat(p_contrat uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('dispositif', c.dispositif,
    'montant_c', case when c.dispositif = 'TESE' then public.emploi_ttc_cp(r.tese_frais_mer_ht_c, o.code_postal) else r.frais_mer_c end)
  from public.cesu_contrats c join public.cesu_offres o on o.id = c.offre_id, public.cesu_reglages r where c.id = p_contrat and r.id = 1;
$$;
revoke all on function public.emploi_frais_contrat(uuid) from public, anon, authenticated;

do $$
declare d text;
begin
  select pg_get_functiondef('public.cesu_calculer_mois(uuid,date)'::regprocedure) into d;
  d := replace(d, 'public.emploi_ttc_c(r.tese_frais_heure_ht_c) * eff', 'public.emploi_ttc_cp(r.tese_frais_heure_ht_c, cp) * eff');
  execute d;
end $$;

create or replace function public.emploi_facturer(p_paiement uuid, p_libelle text) returns uuid language plpgsql security definer set search_path = '' as $$
declare pa public.emploi_paiements; info jsonb; pm integer; ht integer; e jsonb; dest jsonb; f uuid; p public.profils; cp text; mention text;
begin
  select * into pa from public.emploi_paiements where id = p_paiement;
  if pa.facture_id is not null then return pa.facture_id; end if;
  select jsonb_object_agg(cle, valeur) into info from public.infos_cleaneroo;
  select o.code_postal into cp from public.cesu_contrats c join public.cesu_offres o on o.id = c.offre_id
    where c.id = coalesce(pa.contrat_id, (select m.contrat_id from public.cesu_mois m where m.id = pa.mois_id));
  pm := public.emploi_tva_pm(cp);
  ht := round(pa.montant_c * 1000.0 / (1000 + pm));
  mention := case when pm = 0 then ' TVA non applicable dans ce territoire (Guyane, Mayotte, Saint-Barthélemy, Saint-Martin).' else '' end;
  e := jsonb_build_object('nom', info->>'raison_sociale', 'siret', info->>'siret', 'adresse', info->>'adresse', 'tva_intracom', info->>'tva_intracom', 'email', info->>'email');
  select * into p from public.profils where id = pa.employeur_id;
  dest := jsonb_build_object('nom', trim(coalesce(nullif(p.raison_sociale, ''), coalesce(p.prenom, '') || ' ' || coalesce(p.nom, ''))), 'adresse', coalesce(p.adresse, ''));
  insert into public.factures (numero, type, reference, emetteur, destinataire, client_id, espace, lignes, total_ht_c, tva_c, total_ttc_c, description, details)
  values (public.prochain_numero('CLN-' || to_char(now() at time zone 'Europe/Paris', 'YYYY')), 'frais', 'EMPLOI-' || upper(substr(replace(pa.id::text, '-', ''), 1, 8)),
    e, dest, pa.employeur_id, 'personnel',
    jsonb_build_array(jsonb_build_object('libelle', p_libelle, 'quantite', 1, 'prix_ht_c', ht, 'tva_pct', pm / 10.0)),
    ht, pa.montant_c - ht, pa.montant_c,
    'Frais de service Cleaneroo (mise en relation pour un emploi). Le salaire est versé directement par l''employeur ; Cleaneroo n''est pas l''employeur.' || mention,
    jsonb_build_object('emploi_paiement', pa.id, 'dispositif', pa.dispositif, 'objet', pa.objet, 'code_postal', cp, 'tva_pm', pm))
  returning id into f;
  update public.emploi_paiements set facture_id = f, maj_le = now() where id = pa.id;
  return f;
end $$;

-- 17. Correction (17/12/2026, après lecture d'impots.gouv.fr, « Je réalise depuis la métropole une prestation de services pour un
-- client situé dans un DOM ») : la TVA par territoire ne vaut que pour un client ENTREPRISE (TESE), taxé au lieu de son établissement
-- (8,5 % Guadeloupe, Martinique, Réunion ; non imposable en Guyane et à Mayotte ; hors du champ de la TVA française à Saint-Martin et
-- Saint-Barthélemy, art. 259-1° du CGI). Pour un PARTICULIER (CESU), règle générale : TVA de métropole (20 %) quel que soit son lieu.
-- Mention légale sur la facture quand il n'y a pas de TVA. À faire confirmer par l'expert-comptable.
create or replace function public.emploi_facturer(p_paiement uuid, p_libelle text) returns uuid language plpgsql security definer set search_path = '' as $$
declare pa public.emploi_paiements; info jsonb; pm integer; ht integer; e jsonb; dest jsonb; f uuid; p public.profils; cp text; mention text := '';
begin
  select * into pa from public.emploi_paiements where id = p_paiement;
  if pa.facture_id is not null then return pa.facture_id; end if;
  select jsonb_object_agg(cle, valeur) into info from public.infos_cleaneroo;
  select o.code_postal into cp from public.cesu_contrats c join public.cesu_offres o on o.id = c.offre_id
    where c.id = coalesce(pa.contrat_id, (select m.contrat_id from public.cesu_mois m where m.id = pa.mois_id));
  pm := case when pa.dispositif = 'tese' then public.emploi_tva_pm(cp) else 200 end;
  if pm = 0 then
    mention := case when cp in ('97150', '97133') then ' TVA non applicable, article 259-1° du CGI (client établi hors du territoire d''application de la TVA).'
      else ' TVA non applicable, article 294, 1 du CGI.' end;
  end if;
  ht := round(pa.montant_c * 1000.0 / (1000 + pm));
  e := jsonb_build_object('nom', info->>'raison_sociale', 'siret', info->>'siret', 'adresse', info->>'adresse', 'tva_intracom', info->>'tva_intracom', 'email', info->>'email');
  select * into p from public.profils where id = pa.employeur_id;
  dest := jsonb_build_object('nom', trim(coalesce(nullif(p.raison_sociale, ''), coalesce(p.prenom, '') || ' ' || coalesce(p.nom, ''))), 'adresse', coalesce(p.adresse, ''));
  insert into public.factures (numero, type, reference, emetteur, destinataire, client_id, espace, lignes, total_ht_c, tva_c, total_ttc_c, description, details)
  values (public.prochain_numero('CLN-' || to_char(now() at time zone 'Europe/Paris', 'YYYY')), 'frais', 'EMPLOI-' || upper(substr(replace(pa.id::text, '-', ''), 1, 8)),
    e, dest, pa.employeur_id, 'personnel',
    jsonb_build_array(jsonb_build_object('libelle', p_libelle, 'quantite', 1, 'prix_ht_c', ht, 'tva_pct', pm / 10.0)),
    ht, pa.montant_c - ht, pa.montant_c,
    'Frais de service Cleaneroo (mise en relation pour un emploi). Le salaire est versé directement par l''employeur ; Cleaneroo n''est pas l''employeur.' || mention,
    jsonb_build_object('emploi_paiement', pa.id, 'dispositif', pa.dispositif, 'objet', pa.objet, 'code_postal', cp, 'tva_pm', pm, 'mention_tva', trim(mention)))
  returning id into f;
  update public.emploi_paiements set facture_id = f, maj_le = now() where id = pa.id;
  return f;
end $$;

-- 18. Salaire écrit à la française dans les modèles de contrat (13,50 € et non 13.50 €).
do $$
declare d text; f text;
begin
  foreach f in array array['public.cesu_texte_contrat(public.cesu_contrats,text,text)', 'public.tese_texte_contrat(public.cesu_contrats,text)'] loop
    select pg_get_functiondef(f::regprocedure) into d;
    if position('replace(to_char(c.salaire_net_c' in d) = 0 then
      d := replace(d, 'to_char(c.salaire_net_c / 100.0, ''FM999990.00'')', 'replace(to_char(c.salaire_net_c / 100.0, ''FM999990.00''), ''.'', '','')');
      execute d;
    end if;
  end loop;
end $$;

-- 19. Jours écrits en entier dans les modèles de contrat (« mardi » et non « mar »).
do $$
declare d text; f text;
begin
  foreach f in array array['public.cesu_texte_contrat(public.cesu_contrats,text,text)', 'public.tese_texte_contrat(public.cesu_contrats,text)'] loop
    select pg_get_functiondef(f::regprocedure) into d;
    if position('''lundi''' in d) = 0 then
      d := replace(d, 'string_agg(j->>''jour'' || '' '' ||', 'string_agg(case j->>''jour'' when ''lun'' then ''lundi'' when ''mar'' then ''mardi'' when ''mer'' then ''mercredi''
        when ''jeu'' then ''jeudi'' when ''ven'' then ''vendredi'' when ''sam'' then ''samedi'' when ''dim'' then ''dimanche'' else j->>''jour'' end || '' '' ||');
      execute d;
    end if;
  end loop;
end $$;

-- 20. Corrections après vérification des textes (17/12/2026) :
--  a) Temps partiel TESE de moins de 24 h par semaine (contrat de plus de 7 jours) : demande écrite et motivée du salarié
--     obligatoire (Code du travail, L3123-7 et L3123-27) ; le salarié la fait dans Cleaneroo juste avant de signer, elle figure au contrat.
--     Les salariés des particuliers employeurs (CESU) ne sont pas concernés.
--  b) Période d'essai d'un CDD de plus de 6 mois : un jour par semaine, dans la limite d'un mois (L1242-10).
--  c) CDD saisonnier : 9 mois au plus (prudence, à confirmer par l'avocate).
alter table public.cesu_contrats
  add column if not exists derogation_24h_motif text,
  add column if not exists derogation_24h_le timestamptz;

create or replace function public.tese_derogation_requise(c public.cesu_contrats) returns boolean language sql immutable set search_path = '' as $$
  select c.dispositif = 'TESE' and c.minutes_semaine < 1440 and (c.date_fin is null or c.date_fin - c.date_debut + 1 > 7);
$$;

create or replace function public.tese_derogation_24h(p_contrat uuid, p_motif text) returns text language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats;
begin
  select * into c from public.cesu_contrats where id = p_contrat and salarie_id = auth.uid() and statut = 'A_SIGNER';
  if c.id is null then return 'introuvable'; end if;
  if not public.tese_derogation_requise(c) then return 'ok'; end if;
  if p_motif not in ('personnel', 'cumul', 'etudes') then return 'motif'; end if;
  update public.cesu_contrats set derogation_24h_motif = p_motif, derogation_24h_le = now() where id = c.id;
  return 'ok';
end $$;
revoke all on function public.tese_derogation_24h(uuid, text) from public, anon;
grant execute on function public.tese_derogation_24h(uuid, text) to authenticated;

do $$
declare d text;
begin
  -- Le contrat cite la demande du salarié.
  select pg_get_functiondef('public.tese_texte_contrat(public.cesu_contrats,text)'::regprocedure) into d;
  if position('derogation_24h_motif' in d) = 0 then
    d := replace(d, 'case when c.type_contrat = ''CDI_PARTIEL'' then '', soit un temps partiel. Si cette durée est inférieure à 24 heures, elle l''''est à la demande écrite du salarié ou dans le cadre prévu par la convention.'' else ''.'' end,',
      'case when c.type_contrat = ''CDI_PARTIEL'' then '', soit un temps partiel.'' else ''.'' end ||
      case when public.tese_derogation_requise(c) then '' Cette durée, inférieure à 24 heures par semaine, est fixée à la demande écrite et motivée du salarié'' ||
        case c.derogation_24h_motif when ''personnel'' then '' (contraintes personnelles)'' when ''cumul'' then '' (cumul de plusieurs emplois)''
          when ''etudes'' then '' (poursuite d''''études, moins de 26 ans)'' else '''' end ||
        coalesce('', faite dans Cleaneroo le '' || to_char(c.derogation_24h_le at time zone ''Europe/Paris'', ''DD/MM/YYYY''), '' (demande faite à la signature)'') || '' (Code du travail, articles L3123-7 et L3123-27).'' else '''' end,');
    execute d;
  end if;
  -- La signature exige la demande quand elle est requise.
  select pg_get_functiondef('public.cesu_signer_contrat(uuid,text)'::regprocedure) into d;
  if position('derogation_24h' in d) = 0 then
    d := replace(d, '  tese := c.dispositif = ''TESE'';', '  tese := c.dispositif = ''TESE'';
  if public.tese_derogation_requise(c) and c.derogation_24h_le is null then return ''derogation''; end if;');
    execute d;
  end if;
  -- Essai CDD > 6 mois : un jour par semaine, un mois au plus ; CDD saisonnier : 9 mois au plus.
  select pg_get_functiondef('public.cesu_proposer_contrat(uuid,jsonb)'::regprocedure) into d;
  d := replace(d, 'case when fin - debut + 1 <= 183 then least(14, greatest(1, ceil((fin - debut + 1) / 7.0)::int)) else 30 end',
                  'least(case when fin - debut + 1 <= 183 then 14 else 30 end, greatest(1, ceil((fin - debut + 1) / 7.0)::int))');
  d := replace(d, 'fin > (debut + interval ''12 months'')::date', 'fin > (debut + interval ''9 months'')::date');
  execute d;
  select pg_get_functiondef('public.tese_publier_offre(jsonb)'::regprocedure) into d;
  d := replace(d, 'fin > (deb + interval ''12 months'')::date', 'fin > (deb + interval ''9 months'')::date');
  execute d;
end $$;
