-- Emploi CESU, parties C et D (17/12/2026, accord de Michael) : offre de l'employeur, candidature, entretien, contrat signé
-- par les deux, passages pointés ou saisis puis confirmés, récapitulatif mensuel et déclaration. Plus les règles d'outre-mer.
-- Le particulier est l'employeur ; Cleaneroo met en relation et prépare les chiffres ; le salaire ne passe jamais par Cleaneroo.
-- Côté employeur, tout passe par cesu_ouvert() : gestion et testeurs en « apercu » / « inscriptions », tout le monde en « public »
-- (« public » exige la liste « Avant d'activer » complète, dont le modèle de contrat validé par l'avocate).
-- Aucune écriture directe : chaque fonction contrôle l'auteur, l'état et les règles. Script rejouable.

-- 0. Outre-mer -------------------------------------------------------------------------------------------------------------------
-- CESU : métropole, Guadeloupe, Martinique, Guyane, La Réunion (convention collective nationale depuis 2021).
-- TESE (Urssaf) : métropole, Guadeloupe, Martinique, Guyane, La Réunion et Saint-Martin.
-- Pas encore : Mayotte (976), Saint-Barthélemy (97133), Saint-Pierre-et-Miquelon (975) ; Saint-Martin (97150) pour le CESU,
-- à vérifier auprès de l'Urssaf (point ajouté à la liste « Avant d'activer »).
alter table public.cesu_reglages add column if not exists deduction_patronale_drom_c integer not null default 370 check (deduction_patronale_drom_c >= 0);
alter table public.cesu_candidatures add column if not exists entretien_lieu text not null default '' check (char_length(entretien_lieu) <= 300);

create or replace function public.cesu_territoire(p_cp text) returns text language sql immutable set search_path = '' as $$
  select case when coalesce(p_cp, '') !~ '^[0-9]{5}$' then null
    when p_cp = '97133' then 'saint-barthelemy' when p_cp = '97150' then 'saint-martin'
    when left(p_cp, 3) = '971' then 'guadeloupe' when left(p_cp, 3) = '972' then 'martinique' when left(p_cp, 3) = '973' then 'guyane'
    when left(p_cp, 3) = '974' then 'reunion' when left(p_cp, 3) = '975' then 'saint-pierre-et-miquelon' when left(p_cp, 3) = '976' then 'mayotte'
    when left(p_cp, 2) in ('97', '98') then 'autre' else 'metropole' end;
$$;
create or replace function public.cesu_territoire_ok(p_cp text, p_dispositif text default 'cesu') returns boolean language sql immutable set search_path = '' as $$
  select public.cesu_territoire(p_cp) = any (case when p_dispositif = 'tese'
    then array['metropole', 'guadeloupe', 'martinique', 'guyane', 'reunion', 'saint-martin']
    else array['metropole', 'guadeloupe', 'martinique', 'guyane', 'reunion'] end);
$$;
grant execute on function public.cesu_territoire(text), public.cesu_territoire_ok(text, text) to anon, authenticated;

-- Déduction patronale par heure : 2 € en métropole, 3,70 € dans les DROM (à faire confirmer par l'expert-comptable).
create or replace function public.cesu_deduction_c(p_cp text) returns integer language sql stable security definer set search_path = '' as $$
  select case when public.cesu_territoire(p_cp) in ('guadeloupe', 'martinique', 'guyane', 'reunion') then r.deduction_patronale_drom_c
    else r.deduction_patronale_c end from public.cesu_reglages r where r.id = 1;
$$;

-- Les paramètres lus par la page incluent la déduction outre-mer.
create or replace function public.cesu_parametres() returns jsonb language sql stable security definer set search_path = '' as $$
  select (to_jsonb(r) - 'testeurs' - 'avant_activer' - 'maj_par') || jsonb_build_object('etat', public.cesu_etat_actuel())
  from public.cesu_reglages r where r.id = 1 and public.cesu_visible();
$$;

-- Liste « Avant d'activer » : 9e point, le CESU à Saint-Barthélemy, Saint-Martin et Mayotte vérifié auprès de l'Urssaf
-- (en attendant, ces territoires restent fermés par cesu_territoire_ok).
create or replace function public.cesu_manques_activation() returns integer[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(n order by n), '{}') from generate_series(1, 9) n
   where not ((select avant_activer from public.cesu_reglages where id = 1) ? n::text);
$$;
do $$ begin
  execute replace(pg_get_functiondef('public.cesu_cocher_avant_activer(integer, boolean)'::regprocedure), 'between 1 and 8', 'between 1 and 9');
end $$;

-- Jours fériés (métropole ; les jours propres à chaque territoire d'outre-mer sont saisis par l'employeur comme absences prévues).
create or replace function public.cesu_paques(p_an integer) returns date language plpgsql immutable set search_path = '' as $$
declare a int := p_an % 19; b int := p_an / 100; c int := p_an % 100; d int; e int; f int; g int; h int; i int; k int; l int; m int; mois int; jour int;
begin
  d := b / 4; e := b % 4; f := (b + 8) / 25; g := (b - f + 1) / 3; h := (19 * a + b - d - g + 15) % 30;
  i := c / 4; k := c % 4; l := (32 + 2 * e + 2 * i - h - k) % 7; m := (a + 11 * h + 22 * l) / 451;
  mois := (h + l - 7 * m + 114) / 31; jour := ((h + l - 7 * m + 114) % 31) + 1;
  return make_date(p_an, mois, jour);
end $$;
create or replace function public.cesu_est_ferie(p_jour date) returns boolean language sql immutable set search_path = '' as $$
  select to_char(p_jour, 'MM-DD') in ('01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25')
    or p_jour in (public.cesu_paques(extract(year from p_jour)::int) + 1, public.cesu_paques(extract(year from p_jour)::int) + 39,
                  public.cesu_paques(extract(year from p_jour)::int) + 50);
$$;

-- Utilitaires internes.
create or replace function public.cesu_aujourdhui() returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Europe/Paris')::date;
$$;
create or replace function public.cesu_contient_secu(p_texte text) returns boolean language sql immutable set search_path = '' as $$
  select regexp_replace(coalesce(p_texte, ''), '[\s.-]', '', 'g') ~ '[12][0-9]{12}([0-9]{2})?';
$$;

-- 1. Employeur : publier et gérer une offre ------------------------------------------------------------------------------------
create or replace function public.cesu_publier_offre(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); cp text := coalesce(p->>'code_postal', ''); motif text; nouvel uuid; minutes int := (p->>'minutes_semaine')::int;
begin
  if moi is null or not public.cesu_ouvert() then return jsonb_build_object('erreur', 'ferme'); end if;
  if not public.cesu_territoire_ok(cp, 'cesu') then return jsonb_build_object('erreur', 'territoire'); end if;
  motif := public.cesu_eligible('home', 'regulier', true, p->>'usage_logement', minutes);
  if motif <> 'ok' then return jsonb_build_object('erreur', motif); end if;
  if (select count(*) from public.cesu_offres where employeur_id = moi and statut in ('PUBLIEE', 'SUSPENDUE')) >= 3 then
    return jsonb_build_object('erreur', 'trop_offres'); end if;
  if public.cesu_contient_secu(p->>'remarques') then return jsonb_build_object('erreur', 'numero_secu'); end if;
  insert into public.cesu_offres (employeur_id, bien_id, usage_logement, code_postal, ville, lat, lon, minutes_semaine, rythme, creneaux,
    taches, debut_souhaite, animaux, remarques, niveau, salaire_propose_c)
  values (moi, nullif(p->>'bien_id', '')::uuid, p->>'usage_logement', cp, left(coalesce(p->>'ville', ''), 100),
    round((p->>'lat')::numeric, 2), round((p->>'lon')::numeric, 2), minutes, coalesce(nullif(p->>'rythme', ''), 'semaine'),
    coalesce(p->'creneaux', '{}'), coalesce(array(select jsonb_array_elements_text(p->'taches')), '{}'), nullif(p->>'debut_souhaite', '')::date,
    coalesce((p->>'animaux')::boolean, false), left(coalesce(p->>'remarques', ''), 300), coalesce((p->>'niveau')::smallint, 1),
    (p->>'salaire_propose_c')::int)
  returning id into nouvel;
  return jsonb_build_object('ok', true, 'id', nouvel);
exception when others then
  if sqlerrm in ('sous_plancher', 'heures') then return jsonb_build_object('erreur', sqlerrm); end if;
  raise;
end $$;

create or replace function public.cesu_statut_offre(p_id uuid, p_statut text) returns text language plpgsql security definer set search_path = '' as $$
begin
  if p_statut not in ('PUBLIEE', 'SUSPENDUE', 'FERMEE') then return 'statut'; end if;
  update public.cesu_offres set statut = p_statut where id = p_id and employeur_id = auth.uid() and statut <> 'POURVUE';
  if not found then return 'introuvable'; end if;
  if p_statut = 'FERMEE' then
    update public.cesu_candidatures set statut = 'REFUSEE', maj_le = now() where offre_id = p_id and statut in ('ENVOYEE', 'ENTRETIEN_PROPOSE');
  end if;
  return 'ok';
end $$;

-- 2. Salarié : candidater ---------------------------------------------------------------------------------------------------------
create or replace function public.cesu_candidater(p_offre uuid, p_salaire_c integer, p_message text default '') returns text
language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); o public.cesu_offres;
begin
  if moi is null or not public.cesu_ouvert() then return 'ferme'; end if;
  if not exists (select 1 from public.cesu_profils where id = moi and statut = 'VALIDE') then return 'profil'; end if;
  select * into o from public.cesu_offres where id = p_offre and statut = 'PUBLIEE';
  if not found or o.employeur_id = moi then return 'introuvable'; end if;
  if public.cesu_contient_secu(p_message) then return 'numero_secu'; end if;
  insert into public.cesu_candidatures (offre_id, salarie_id, salaire_demande_c, message)
  values (p_offre, moi, coalesce(p_salaire_c, o.salaire_propose_c), left(coalesce(p_message, ''), 300))
  on conflict (offre_id, salarie_id) do update set statut = 'ENVOYEE', salaire_demande_c = excluded.salaire_demande_c,
    message = excluded.message, maj_le = now() where public.cesu_candidatures.statut = 'RETIREE';
  perform public.notifier(o.employeur_id, 'client', 'info', 'standard', 'Emploi CESU : nouvelle candidature',
    'Une personne a répondu à votre offre. Ouvrez votre espace employeur pour voir son profil.', 'emploi-cesu/employeur');
  return 'ok';
exception when others then
  if sqlerrm = 'sous_plancher' then return 'sous_plancher'; end if;
  raise;
end $$;

create or replace function public.cesu_retirer_candidature(p_id uuid) returns text language plpgsql security definer set search_path = '' as $$
begin
  update public.cesu_candidatures set statut = 'RETIREE', maj_le = now()
  where id = p_id and salarie_id = auth.uid() and statut in ('ENVOYEE', 'ENTRETIEN_PROPOSE', 'ENTRETIEN_CONFIRME');
  return case when found then 'ok' else 'introuvable' end;
end $$;

-- 3. Entretien -------------------------------------------------------------------------------------------------------------------
-- L'employeur propose jusqu'à 3 créneaux, à domicile ou par téléphone ; le lieu (adresse ou numéro) n'est montré au salarié
-- qu'une fois l'entretien confirmé. Les frais de mise en relation sont dus à ce moment (paiement branché plus tard).
create or replace function public.cesu_proposer_entretien(p_id uuid, p_creneaux timestamptz[], p_mode text, p_lieu text) returns text
language plpgsql security definer set search_path = '' as $$
declare k public.cesu_candidatures; o public.cesu_offres;
begin
  select * into k from public.cesu_candidatures where id = p_id;
  select * into o from public.cesu_offres where id = k.offre_id;
  if k.id is null or o.employeur_id is distinct from auth.uid() then return 'introuvable'; end if;
  if k.statut not in ('ENVOYEE', 'ENTRETIEN_PROPOSE') then return 'etat'; end if;
  if p_mode not in ('domicile', 'telephone') or coalesce(cardinality(p_creneaux), 0) not between 1 and 3
     or exists (select 1 from unnest(p_creneaux) x where x < now()) or char_length(coalesce(p_lieu, '')) < 5 then return 'champs'; end if;
  update public.cesu_candidatures set entretien_creneaux = p_creneaux, entretien_mode = p_mode, entretien_lieu = left(p_lieu, 300),
    entretien_retenu = null, statut = 'ENTRETIEN_PROPOSE', maj_le = now() where id = p_id;
  perform public.notifier(k.salarie_id, 'cleaneur', 'info', 'important', 'Emploi CESU : entretien proposé',
    'Un employeur vous propose un entretien. Choisissez un créneau dans votre espace Emploi CESU.', 'emploi-cesu');
  return 'ok';
end $$;

create or replace function public.cesu_confirmer_entretien(p_id uuid, p_creneau timestamptz) returns text
language plpgsql security definer set search_path = '' as $$
declare k public.cesu_candidatures;
begin
  select * into k from public.cesu_candidatures where id = p_id and salarie_id = auth.uid();
  if k.id is null or k.statut <> 'ENTRETIEN_PROPOSE' then return 'introuvable'; end if;
  if not (p_creneau = any (k.entretien_creneaux)) or p_creneau < now() then return 'creneau'; end if;
  update public.cesu_candidatures set entretien_retenu = p_creneau, statut = 'ENTRETIEN_CONFIRME', maj_le = now() where id = p_id;
  perform public.notifier((select employeur_id from public.cesu_offres where id = k.offre_id), 'client', 'info', 'important',
    'Emploi CESU : entretien confirmé', 'Le créneau de l''entretien est confirmé. Retrouvez-le dans votre espace employeur.', 'emploi-cesu/employeur');
  return 'ok';
end $$;

create or replace function public.cesu_refuser_candidature(p_id uuid) returns text language plpgsql security definer set search_path = '' as $$
declare k public.cesu_candidatures;
begin
  select k2.* into k from public.cesu_candidatures k2 join public.cesu_offres o on o.id = k2.offre_id
  where k2.id = p_id and o.employeur_id = auth.uid();
  if k.id is null or k.statut in ('ACCEPTEE', 'REFUSEE', 'RETIREE') then return 'introuvable'; end if;
  update public.cesu_candidatures set statut = 'REFUSEE', maj_le = now() where id = p_id;
  perform public.notifier(k.salarie_id, 'cleaneur', 'info', 'standard', 'Emploi CESU : candidature non retenue',
    'Cet employeur n''a pas retenu votre candidature. D''autres offres vous attendent dans votre espace.', 'emploi-cesu');
  return 'ok';
end $$;

-- 4. Contrat ---------------------------------------------------------------------------------------------------------------------
-- Texte figé au moment de la proposition (modèle à faire valider par l'avocate : point 1 de « Avant d'activer »).
create or replace function public.cesu_texte_contrat(c public.cesu_contrats, p_employeur text, p_salarie text) returns text
language sql stable set search_path = '' as $$
  select concat_ws(E'\n',
    'CONTRAT DE TRAVAIL À DURÉE INDÉTERMINÉE À TEMPS PARTIEL — SALARIÉ DU PARTICULIER EMPLOYEUR',
    'Convention collective nationale de la branche du secteur des particuliers employeurs et de l''emploi à domicile (IDCC 3239).',
    'Modèle ' || c.version_modele || '.', '',
    'Employeur : ' || p_employeur || ', particulier employeur, qui déclare le salarié avec le Cesu (Urssaf).',
    'Salarié(e) : ' || p_salarie || ', demeurant ' || coalesce(nullif(c.adresse_salarie, ''), '(adresse indiquée à la signature)') || '.',
    'Lieu de travail : ' || c.adresse_travail || ' (domicile de l''employeur).', '',
    'Emploi : employé(e) familial(e), niveau ' || c.niveau || ' de la classification — entretien courant du domicile.',
    'Début : ' || to_char(c.date_debut, 'DD/MM/YYYY') || '. Période d''essai : ' ||
      case when c.essai_mois > 0 then c.essai_mois || ' mois (fin le ' || to_char(c.fin_essai, 'DD/MM/YYYY') || ').' else 'aucune.' end,
    'Durée : ' || (c.minutes_semaine / 60) || ' h ' || lpad((c.minutes_semaine % 60)::text, 2, '0') ||
      case when c.rythme = 'quinzaine' then ' une semaine sur deux.' else ' par semaine.' end,
    'Horaires : ' || coalesce((select string_agg(j->>'jour' || ' ' || (j->>'debut') || ' (' || ((j->>'minutes')::int / 60) || ' h ' ||
      lpad(((j->>'minutes')::int % 60)::text, 2, '0') || ')', ', ') from jsonb_array_elements(c.jours) j), '') || '.',
    'Salaire : ' || to_char(c.salaire_net_c / 100.0, 'FM999990.00') || ' € net par heure, congés payés de 10 % compris, au moins égal au minimum conventionnel.',
    'Le salaire est versé par l''employeur (virement, Cesu ou Cesu+). Cleaneroo ne verse ni ne reçoit aucun salaire et n''est pas l''employeur.',
    'Déclaration : chaque mois par l''employeur sur cesu.urssaf.fr, au plus tard le 5 du mois suivant.',
    case when c.absences_prevues <> '' then 'Absences prévues : ' || c.absences_prevues || '.' end,
    'Une heure prévue et annulée par l''employeur reste due au salarié.', '',
    'Signature électronique de chaque partie dans Cleaneroo (date et heure enregistrées).');
$$;

create or replace function public.cesu_proposer_contrat(p_candidature uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); k public.cesu_candidatures; o public.cesu_offres; c public.cesu_contrats; minutes int; debut date;
  nom_e text; nom_s text;
begin
  select * into k from public.cesu_candidatures where id = p_candidature;
  select * into o from public.cesu_offres where id = k.offre_id;
  if k.id is null or o.employeur_id is distinct from moi then return jsonb_build_object('erreur', 'introuvable'); end if;
  if k.statut <> 'ENTRETIEN_CONFIRME' then return jsonb_build_object('erreur', 'etat'); end if;
  if jsonb_typeof(p->'jours') <> 'array' or jsonb_array_length(p->'jours') = 0 then return jsonb_build_object('erreur', 'jours'); end if;
  select sum((j->>'minutes')::int) into minutes from jsonb_array_elements(p->'jours') j;
  debut := (p->>'date_debut')::date;
  if debut is null or debut < public.cesu_aujourdhui() then return jsonb_build_object('erreur', 'date'); end if;
  if char_length(coalesce(p->>'adresse_travail', '')) < 8 then return jsonb_build_object('erreur', 'adresse'); end if;
  select trim(coalesce(prenom, '') || ' ' || coalesce(nom, '')) into nom_e from public.profils where id = moi;
  select trim(coalesce(prenom, '') || ' ' || coalesce(nom, '')) into nom_s from public.profils where id = k.salarie_id;
  insert into public.cesu_contrats (offre_id, candidature_id, employeur_id, salarie_id, adresse_travail, niveau, minutes_semaine, rythme, jours,
    salaire_net_c, date_debut, essai_mois, fin_essai, absences_prevues, version_modele, signe_employeur_le)
  values (o.id, k.id, moi, k.salarie_id, left(p->>'adresse_travail', 300), o.niveau, minutes, o.rythme, p->'jours',
    coalesce((p->>'salaire_net_c')::int, k.salaire_demande_c), debut, least(coalesce((p->>'essai_mois')::int, 1), 1),
    case when coalesce((p->>'essai_mois')::int, 1) > 0 then (debut + interval '1 month' - interval '1 day')::date end,
    left(coalesce(p->>'absences_prevues', ''), 300), 'brouillon du 17/12/2026, à valider par l''avocate', now())
  returning * into c;
  update public.cesu_contrats set texte_fige = public.cesu_texte_contrat(c, nom_e, nom_s) where id = c.id;
  insert into public.cesu_acceptations (compte_id, objet, version, contrat_id) values (moi, 'conditions', c.version_modele, c.id);
  update public.cesu_candidatures set statut = 'CONTRAT_PROPOSE', maj_le = now() where id = k.id;
  perform public.notifier(k.salarie_id, 'cleaneur', 'info', 'important', 'Emploi CESU : contrat à signer',
    'Un employeur vous propose un contrat de travail. Lisez-le et signez-le dans votre espace Emploi CESU.', 'emploi-cesu');
  return jsonb_build_object('ok', true, 'id', c.id);
exception when others then
  if sqlerrm in ('sous_plancher', 'heures') then return jsonb_build_object('erreur', sqlerrm); end if;
  raise;
end $$;

-- Planning : passages des prochaines semaines, d'après les jours du contrat (une semaine sur deux si « quinzaine »).
create or replace function public.cesu_planifier(p_contrat uuid) returns void language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats; n int; jour date; fin date; j jsonb; idx int;
  noms text[] := array['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];
begin
  select * into c from public.cesu_contrats where id = p_contrat and statut = 'EN_COURS';
  if c.id is null then return; end if;
  select semaines_planifiees into n from public.cesu_reglages where id = 1;
  jour := greatest(c.date_debut, public.cesu_aujourdhui());
  fin := least(public.cesu_aujourdhui() + n * 7, coalesce(c.date_fin, '9999-12-31'::date));
  while jour <= fin loop
    idx := extract(isodow from jour)::int;
    if c.rythme = 'semaine' or ((jour - c.date_debut) / 7) % 2 = 0 then
      for j in select * from jsonb_array_elements(c.jours) loop
        if j->>'jour' = noms[idx] then
          insert into public.cesu_passages (contrat_id, date_prevue, debut_prevu, minutes_prevues, statut)
          values (c.id, jour, (j->>'debut')::time, (j->>'minutes')::int, case when public.cesu_est_ferie(jour) then 'FERIE' else 'PREVU' end)
          on conflict (contrat_id, date_prevue) do nothing;
        end if;
      end loop;
    end if;
    jour := jour + 1;
  end loop;
end $$;
revoke all on function public.cesu_planifier(uuid) from public, anon, authenticated;

create or replace function public.cesu_signer_contrat(p_contrat uuid, p_adresse_salarie text) returns text
language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats; nom_e text; nom_s text;
begin
  select * into c from public.cesu_contrats where id = p_contrat and salarie_id = auth.uid() and statut = 'A_SIGNER';
  if c.id is null then return 'introuvable'; end if;
  if char_length(coalesce(p_adresse_salarie, '')) < 8 then return 'adresse'; end if;
  if public.cesu_contient_secu(p_adresse_salarie) then return 'numero_secu'; end if;
  select trim(coalesce(prenom, '') || ' ' || coalesce(nom, '')) into nom_e from public.profils where id = c.employeur_id;
  select trim(coalesce(prenom, '') || ' ' || coalesce(nom, '')) into nom_s from public.profils where id = c.salarie_id;
  c.adresse_salarie := left(p_adresse_salarie, 300);
  update public.cesu_contrats set adresse_salarie = c.adresse_salarie, texte_fige = public.cesu_texte_contrat(c, nom_e, nom_s),
    signe_salarie_le = now(), statut = 'EN_COURS' where id = c.id;
  insert into public.cesu_acceptations (compte_id, objet, version, contrat_id) values (auth.uid(), 'conditions', c.version_modele, c.id);
  update public.cesu_candidatures set statut = 'ACCEPTEE', maj_le = now() where id = c.candidature_id;
  update public.cesu_offres set statut = 'POURVUE' where id = c.offre_id;
  update public.cesu_candidatures set statut = 'REFUSEE', maj_le = now()
    where offre_id = c.offre_id and id <> c.candidature_id and statut in ('ENVOYEE', 'ENTRETIEN_PROPOSE', 'ENTRETIEN_CONFIRME');
  perform public.cesu_planifier(c.id);
  perform public.notifier(c.employeur_id, 'client', 'confirmee', 'important', 'Emploi CESU : contrat signé',
    'Le contrat est signé par les deux. Pensez à déclarer l''embauche sur cesu.urssaf.fr avant le premier passage.', 'emploi-cesu/employeur');
  return 'ok';
end $$;

create or replace function public.cesu_refuser_contrat(p_contrat uuid) returns text language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats;
begin
  select * into c from public.cesu_contrats where id = p_contrat and salarie_id = auth.uid() and statut = 'A_SIGNER';
  if c.id is null then return 'introuvable'; end if;
  delete from public.cesu_acceptations where contrat_id = c.id;
  delete from public.cesu_contrats where id = c.id;
  update public.cesu_candidatures set statut = 'ENTRETIEN_CONFIRME', maj_le = now() where id = c.candidature_id;
  perform public.notifier(c.employeur_id, 'client', 'info', 'standard', 'Emploi CESU : contrat non signé',
    'La personne n''a pas signé ce contrat. Vous pouvez en proposer un autre ou chercher quelqu''un d''autre.', 'emploi-cesu/employeur');
  return 'ok';
end $$;

-- Fin du contrat, par l'une ou l'autre partie ; les passages prévus après la date de fin sont retirés.
-- Fin pendant la période d'essai à l'initiative de l'employeur : l'offre est republiée sans nouveaux frais de mise en relation.
create or replace function public.cesu_finir_contrat(p_contrat uuid, p_date_fin date, p_motif text default '') returns text
language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats; moi uuid := auth.uid();
begin
  select * into c from public.cesu_contrats where id = p_contrat and moi in (employeur_id, salarie_id) and statut = 'EN_COURS';
  if c.id is null then return 'introuvable'; end if;
  if p_date_fin is null or p_date_fin < public.cesu_aujourdhui() then return 'date'; end if;
  update public.cesu_contrats set date_fin = p_date_fin, statut = case when p_date_fin <= public.cesu_aujourdhui() then 'TERMINE' else statut end where id = c.id;
  delete from public.cesu_passages where contrat_id = c.id and date_prevue > p_date_fin and statut in ('PREVU', 'FERIE');
  if moi = c.employeur_id and c.fin_essai is not null and p_date_fin <= c.fin_essai then
    update public.cesu_offres set statut = 'PUBLIEE', frais_mer_offerts = true where id = c.offre_id;
  end if;
  perform public.notifier(case when moi = c.employeur_id then c.salarie_id else c.employeur_id end,
    case when moi = c.employeur_id then 'cleaneur' else 'client' end, 'alerte', 'important', 'Emploi CESU : fin du contrat',
    'Le contrat se termine le ' || to_char(p_date_fin, 'DD/MM/YYYY') || '. ' || left(coalesce(p_motif, ''), 200), 'emploi-cesu');
  return 'ok';
end $$;

-- 5. Passages ---------------------------------------------------------------------------------------------------------------------
-- Pointage du salarié (début puis fin), ou saisie après coup (7 jours maximum) ; l'employeur confirme ou corrige sous 72 h,
-- sans réponse le passage compte comme confirmé.
create or replace function public.cesu_pointer(p_passage uuid, p_moment text) returns text language plpgsql security definer set search_path = '' as $$
declare v public.cesu_passages; c public.cesu_contrats; m int;
begin
  select v2.* into v from public.cesu_passages v2 join public.cesu_contrats c2 on c2.id = v2.contrat_id
  where v2.id = p_passage and c2.salarie_id = auth.uid() and c2.statut = 'EN_COURS';
  if v.id is null then return 'introuvable'; end if;
  if v.date_prevue <> public.cesu_aujourdhui() then return 'jour'; end if;
  select * into c from public.cesu_contrats where id = v.contrat_id;
  if p_moment = 'debut' and v.statut in ('PREVU', 'FERIE') then
    update public.cesu_passages set debut_le = now(), statut = 'EN_COURS', origine = 'pointage', maj_le = now() where id = v.id;
  elsif p_moment = 'fin' and v.statut = 'EN_COURS' then
    m := greatest(0, round(extract(epoch from now() - v.debut_le) / 60))::int;
    update public.cesu_passages set fin_le = now(), minutes_retenues = m, statut = 'A_CONFIRMER', maj_le = now() where id = v.id;
    perform public.notifier(c.employeur_id, 'client', 'progression', 'standard', 'Emploi CESU : passage à confirmer',
      'Le passage d''aujourd''hui est terminé. Confirmez les heures sous 72 h dans votre espace employeur.', 'emploi-cesu/employeur');
  else return 'etat'; end if;
  return 'ok';
end $$;

create or replace function public.cesu_saisir_passage(p_passage uuid, p_minutes integer, p_motif text default '') returns text
language plpgsql security definer set search_path = '' as $$
declare v public.cesu_passages; c public.cesu_contrats; lim int;
begin
  select v2.* into v from public.cesu_passages v2 join public.cesu_contrats c2 on c2.id = v2.contrat_id
  where v2.id = p_passage and c2.salarie_id = auth.uid() and c2.statut in ('EN_COURS', 'TERMINE');
  if v.id is null then return 'introuvable'; end if;
  select saisie_tardive_j into lim from public.cesu_reglages where id = 1;
  if v.date_prevue > public.cesu_aujourdhui() or v.date_prevue < public.cesu_aujourdhui() - lim then return 'jour'; end if;
  if v.statut not in ('PREVU', 'EN_COURS', 'FERIE') then return 'etat'; end if;
  if p_minutes is null or p_minutes not between 15 and 720 then return 'minutes'; end if;
  select * into c from public.cesu_contrats where id = v.contrat_id;
  update public.cesu_passages set minutes_retenues = p_minutes, origine = 'saisie_salarie', motif = left(coalesce(p_motif, ''), 300),
    statut = 'A_CONFIRMER', maj_le = now() where id = v.id;
  perform public.notifier(c.employeur_id, 'client', 'progression', 'standard', 'Emploi CESU : passage à confirmer',
    'Un passage a été saisi. Confirmez les heures sous 72 h dans votre espace employeur.', 'emploi-cesu/employeur');
  return 'ok';
end $$;

create or replace function public.cesu_confirmer_passage(p_passage uuid, p_accord boolean, p_minutes integer default null, p_motif text default '')
returns text language plpgsql security definer set search_path = '' as $$
declare v public.cesu_passages; c public.cesu_contrats;
begin
  select v2.* into v from public.cesu_passages v2 join public.cesu_contrats c2 on c2.id = v2.contrat_id
  where v2.id = p_passage and c2.employeur_id = auth.uid();
  if v.id is null or v.statut <> 'A_CONFIRMER' then return 'introuvable'; end if;
  select * into c from public.cesu_contrats where id = v.contrat_id;
  if p_accord then
    update public.cesu_passages set statut = 'CONFIRME', maj_le = now() where id = v.id;
  elsif p_minutes is not null and p_minutes between 0 and 720 and char_length(coalesce(p_motif, '')) >= 3 then
    update public.cesu_passages set statut = 'CORRIGE', minutes_retenues = p_minutes, motif = left(p_motif, 300), maj_le = now() where id = v.id;
    perform public.notifier(c.salarie_id, 'cleaneur', 'alerte', 'important', 'Emploi CESU : heures corrigées',
      'Votre employeur a corrigé un passage. Si vous n''êtes pas d''accord, signalez-le dans votre espace.', 'emploi-cesu');
  else return 'motif'; end if;
  return 'ok';
end $$;

-- Annulation d'un passage à venir : par l'employeur, l'heure reste due (sauf absence prévue au contrat) ; par le salarié, absence.
create or replace function public.cesu_annuler_passage(p_passage uuid, p_type text, p_motif text default '') returns text
language plpgsql security definer set search_path = '' as $$
declare v public.cesu_passages; c public.cesu_contrats; moi uuid := auth.uid();
begin
  select * into v from public.cesu_passages where id = p_passage;
  select * into c from public.cesu_contrats where id = v.contrat_id;
  if v.id is null or moi not in (c.employeur_id, c.salarie_id) then return 'introuvable'; end if;
  if v.statut <> 'PREVU' or v.date_prevue < public.cesu_aujourdhui() then return 'etat'; end if;
  if moi = c.employeur_id and p_type in ('employeur', 'absence_prevue') then
    update public.cesu_passages set statut = case when p_type = 'employeur' then 'ANNULE_DU' else 'ABSENCE_PREVUE' end,
      motif = left(coalesce(p_motif, ''), 300), origine = 'saisie_employeur', maj_le = now() where id = v.id;
    perform public.notifier(c.salarie_id, 'cleaneur', 'alerte', 'important', 'Emploi CESU : passage annulé',
      'Le passage du ' || to_char(v.date_prevue, 'DD/MM/YYYY') || ' est annulé par votre employeur' ||
      case when p_type = 'employeur' then ' ; il vous reste payé.' else ' (absence prévue au contrat).' end, 'emploi-cesu');
  elsif moi = c.salarie_id and p_type = 'salarie' then
    update public.cesu_passages set statut = 'ABSENCE_SALARIE', motif = left(coalesce(p_motif, ''), 300), origine = 'saisie_salarie', maj_le = now() where id = v.id;
    perform public.notifier(c.employeur_id, 'client', 'alerte', 'important', 'Emploi CESU : absence',
      'Votre salarié(e) ne pourra pas venir le ' || to_char(v.date_prevue, 'DD/MM/YYYY') || '.', 'emploi-cesu/employeur');
  else return 'type'; end if;
  return 'ok';
end $$;

-- 6. Récapitulatif du mois --------------------------------------------------------------------------------------------------------
create or replace function public.cesu_calculer_mois(p_contrat uuid, p_mois date) returns void language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats; r public.cesu_reglages; eff int; dues int; total int; brut int; patronal int; cp text; debut date := date_trunc('month', p_mois)::date;
  st text; deja public.cesu_mois;
begin
  select * into c from public.cesu_contrats where id = p_contrat;
  select * into r from public.cesu_reglages where id = 1;
  if c.id is null then return; end if;
  -- Aucun mois avant le début ni après la fin du contrat.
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
  values (c.id, debut, eff, dues, round(c.salaire_net_c * total / 60.0), round((brut + patronal) * total / 60.0),
    round(r.frais_service_heure_c * eff / 60.0), st)
  on conflict (contrat_id, mois) do update set minutes_effectuees = excluded.minutes_effectuees, minutes_dues = excluded.minutes_dues,
    net_total_c = excluded.net_total_c, cout_estime_c = excluded.cout_estime_c, frais_c = excluded.frais_c, statut = excluded.statut
    where public.cesu_mois.statut <> 'DECLARE';
end $$;
revoke all on function public.cesu_calculer_mois(uuid, date) from public, anon, authenticated;

-- Appelée à l'ouverture de chaque espace : planning à jour, contrats arrivés à leur date de fin, mois en cours et précédent.
create or replace function public.cesu_rafraichir() returns void language plpgsql security definer set search_path = '' as $$
declare c record; moi uuid := auth.uid();
begin
  if moi is null then return; end if;
  update public.cesu_contrats set statut = 'TERMINE' where moi in (employeur_id, salarie_id) and statut = 'EN_COURS' and date_fin < public.cesu_aujourdhui();
  for c in select id from public.cesu_contrats where moi in (employeur_id, salarie_id) and statut in ('EN_COURS', 'TERMINE') loop
    perform public.cesu_planifier(c.id);
    perform public.cesu_calculer_mois(c.id, public.cesu_aujourdhui());
    perform public.cesu_calculer_mois(c.id, (public.cesu_aujourdhui() - interval '1 month')::date);
  end loop;
end $$;

create or replace function public.cesu_declarer_mois(p_contrat uuid, p_mois date) returns text language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats;
begin
  select * into c from public.cesu_contrats where id = p_contrat and employeur_id = auth.uid();
  if c.id is null then return 'introuvable'; end if;
  perform public.cesu_calculer_mois(c.id, p_mois);
  update public.cesu_mois set statut = 'DECLARE', declare_le = public.cesu_aujourdhui()
  where contrat_id = c.id and mois = date_trunc('month', p_mois)::date and statut in ('A_DECLARER', 'EN_RETARD');
  if not found then return 'etat'; end if;
  perform public.notifier(c.salarie_id, 'cleaneur', 'paiement', 'standard', 'Emploi CESU : mois déclaré',
    'Votre employeur indique avoir déclaré le mois de ' || to_char(p_mois, 'MM/YYYY') || ' au Cesu. Votre bulletin arrive de l''Urssaf.', 'emploi-cesu');
  return 'ok';
end $$;

create or replace function public.cesu_recommander(p_contrat uuid, p_texte text) returns text language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats;
begin
  select * into c from public.cesu_contrats where id = p_contrat and employeur_id = auth.uid() and statut in ('EN_COURS', 'TERMINE')
    and date_debut <= public.cesu_aujourdhui() - 28;
  if c.id is null then return 'introuvable'; end if;
  if char_length(coalesce(trim(p_texte), '')) not between 10 and 300 then return 'texte'; end if;
  insert into public.cesu_recommandations (contrat_id, employeur_id, salarie_id, texte) values (c.id, c.employeur_id, c.salarie_id, trim(p_texte));
  return 'ok';
end $$;

-- 7. Lecture des deux espaces ----------------------------------------------------------------------------------------------------
-- Une passe sur un passage, vue par l'une ou l'autre partie.
create or replace function public.cesu_passage_json(v public.cesu_passages) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', v.id, 'contrat_id', v.contrat_id, 'date', v.date_prevue, 'debut', to_char(v.debut_prevu, 'HH24:MI'),
    'minutes_prevues', v.minutes_prevues, 'minutes_retenues', v.minutes_retenues, 'statut', v.statut, 'origine', v.origine, 'motif', v.motif,
    'debut_le', v.debut_le, 'fin_le', v.fin_le, 'maj_le', v.maj_le);
$$;

create or replace function public.cesu_espace_employeur() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare moi uuid := auth.uid();
begin
  if moi is null or not public.cesu_ouvert() then return null; end if;
  return jsonb_build_object(
    'offres', coalesce((select jsonb_agg(to_jsonb(o) || jsonb_build_object('candidatures', coalesce((
        select jsonb_agg(jsonb_build_object('id', k.id, 'statut', k.statut, 'salaire_demande_c', k.salaire_demande_c, 'message', k.message,
          'entretien_creneaux', k.entretien_creneaux, 'entretien_mode', k.entretien_mode, 'entretien_lieu', k.entretien_lieu,
          'entretien_retenu', k.entretien_retenu, 'cree_le', k.cree_le, 'prenom', p.prenom,
          'telephone', case when k.statut in ('ENTRETIEN_CONFIRME', 'CONTRAT_PROPOSE', 'ACCEPTEE') then p.telephone end,
          'experience_ans', s.experience_ans, 'a_references', s.a_references, 'taches', s.taches, 'presentation', s.presentation,
          'transport', s.transport, 'ville', s.ville, 'creneaux', s.creneaux, 'rayon_km', s.rayon_km,
          'km', case when s.lat is not null and o.lat is not null then round(public.km_entre(s.lat, s.lon, o.lat, o.lon)::numeric, 0) end,
          'recommandations', coalesce((select jsonb_agg(r.texte) from public.cesu_recommandations r where r.salarie_id = k.salarie_id and r.visible), '[]'))
          order by k.cree_le)
        from public.cesu_candidatures k join public.cesu_profils s on s.id = k.salarie_id left join public.profils p on p.id = k.salarie_id
        where k.offre_id = o.id and k.statut <> 'RETIREE'), '[]')) order by o.cree_le desc)
      from public.cesu_offres o where o.employeur_id = moi), '[]'),
    'contrats', coalesce((select jsonb_agg(to_jsonb(c) - 'adresse_salarie' || jsonb_build_object('salarie', p.prenom, 'telephone', p.telephone) order by c.cree_le desc)
      from public.cesu_contrats c left join public.profils p on p.id = c.salarie_id where c.employeur_id = moi), '[]'),
    'passages', coalesce((select jsonb_agg(public.cesu_passage_json(v) || jsonb_build_object('salarie', p.prenom) order by v.date_prevue)
      from public.cesu_passages v join public.cesu_contrats c on c.id = v.contrat_id left join public.profils p on p.id = c.salarie_id
      where c.employeur_id = moi and v.date_prevue between public.cesu_aujourdhui() - 14 and public.cesu_aujourdhui() + 21), '[]'),
    'mois', coalesce((select jsonb_agg(to_jsonb(m) || jsonb_build_object('salarie', p.prenom, 'salaire_net_c', c.salaire_net_c) order by m.mois desc)
      from public.cesu_mois m join public.cesu_contrats c on c.id = m.contrat_id left join public.profils p on p.id = c.salarie_id
      where c.employeur_id = moi), '[]'),
    'deduction_c', public.cesu_deduction_c((select o.code_postal from public.cesu_offres o where o.employeur_id = moi order by o.cree_le desc limit 1)),
    'plancher_net_c', public.cesu_plancher_net_c(null));
end $$;

-- Le salarié : tout ce qu'avait cesu_mon_espace, plus ses candidatures, ses contrats complets et ses passages.
create or replace function public.cesu_mon_espace() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare moi uuid := auth.uid();
begin
  if moi is null or not public.cesu_visible() then return null; end if;
  return jsonb_build_object(
    'profil', (select to_jsonb(c) from public.cesu_profils c where c.id = moi),
    'charte', (select max(accepte_le) from public.cesu_acceptations where compte_id = moi and objet = 'charte'),
    'identite', (select d.statut from public.documents_cleaneur d where d.cleaneur_id = moi and d.type = 'identite' order by d.cree_le desc limit 1),
    'plancher_net_c', public.cesu_plancher_net_c(null),
    'contrats', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'statut', c.statut, 'employeur', p.prenom, 'salaire_net_c', c.salaire_net_c,
        'minutes_semaine', c.minutes_semaine, 'rythme', c.rythme, 'date_debut', c.date_debut, 'fin_essai', c.fin_essai, 'date_fin', c.date_fin,
        'jours', c.jours, 'adresse_travail', c.adresse_travail, 'texte_fige', c.texte_fige, 'signe_employeur_le', c.signe_employeur_le,
        'signe_salarie_le', c.signe_salarie_le) order by c.cree_le desc)
        from public.cesu_contrats c left join public.profils p on p.id = c.employeur_id where c.salarie_id = moi), '[]'),
    'candidatures', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'statut', k.statut, 'ville', o.ville, 'code_postal', o.code_postal,
        'minutes_semaine', o.minutes_semaine, 'salaire_demande_c', k.salaire_demande_c, 'entretien_creneaux', k.entretien_creneaux,
        'entretien_mode', k.entretien_mode, 'entretien_retenu', k.entretien_retenu,
        'entretien_lieu', case when k.statut in ('ENTRETIEN_CONFIRME', 'CONTRAT_PROPOSE', 'ACCEPTEE') then k.entretien_lieu end,
        'employeur', p.prenom, 'cree_le', k.cree_le) order by k.maj_le desc)
        from public.cesu_candidatures k join public.cesu_offres o on o.id = k.offre_id left join public.profils p on p.id = o.employeur_id
        where k.salarie_id = moi and k.statut <> 'RETIREE'), '[]'),
    'passages', coalesce((select jsonb_agg(public.cesu_passage_json(v) || jsonb_build_object('employeur', p.prenom) order by v.date_prevue)
        from public.cesu_passages v join public.cesu_contrats c on c.id = v.contrat_id left join public.profils p on p.id = c.employeur_id
        where c.salarie_id = moi and v.date_prevue between public.cesu_aujourdhui() - 7 and public.cesu_aujourdhui() + 21), '[]'),
    'mois', coalesce((select jsonb_agg(jsonb_build_object('contrat_id', m.contrat_id, 'mois', m.mois, 'minutes_effectuees', m.minutes_effectuees,
        'minutes_dues', m.minutes_dues, 'net_total_c', m.net_total_c, 'statut', m.statut, 'declare_le', m.declare_le, 'employeur', p.prenom) order by m.mois desc)
        from public.cesu_mois m join public.cesu_contrats c on c.id = m.contrat_id left join public.profils p on p.id = c.employeur_id
        where c.salarie_id = moi), '[]'),
    'recommandations', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'texte', r.texte, 'visible', r.visible, 'employeur', p.prenom, 'cree_le', r.cree_le))
        from public.cesu_recommandations r left join public.profils p on p.id = r.employeur_id where r.salarie_id = moi), '[]'));
end $$;

-- 8. Droits ------------------------------------------------------------------------------------------------------------------------
do $$ declare f text; begin
  foreach f in array array['cesu_publier_offre(jsonb)', 'cesu_statut_offre(uuid, text)', 'cesu_candidater(uuid, integer, text)',
    'cesu_retirer_candidature(uuid)', 'cesu_proposer_entretien(uuid, timestamptz[], text, text)', 'cesu_confirmer_entretien(uuid, timestamptz)',
    'cesu_refuser_candidature(uuid)', 'cesu_proposer_contrat(uuid, jsonb)', 'cesu_signer_contrat(uuid, text)', 'cesu_refuser_contrat(uuid)',
    'cesu_finir_contrat(uuid, date, text)', 'cesu_pointer(uuid, text)', 'cesu_saisir_passage(uuid, integer, text)',
    'cesu_confirmer_passage(uuid, boolean, integer, text)', 'cesu_annuler_passage(uuid, text, text)', 'cesu_rafraichir()',
    'cesu_declarer_mois(uuid, date)', 'cesu_recommander(uuid, text)', 'cesu_espace_employeur()', 'cesu_mon_espace()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on function public.cesu_texte_contrat(public.cesu_contrats, text, text), public.cesu_passage_json(public.cesu_passages),
  public.cesu_deduction_c(text) from public, anon, authenticated;
