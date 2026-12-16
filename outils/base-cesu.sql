-- Emploi CESU (1er décembre 2026, prompt-site-espace-cesu.md, parties A et B). Le particulier est l'employeur ; Cleaneroo met en
-- relation et prépare les chiffres. Le salaire ne passe jamais par Cleaneroo. Gratuit pour le salarié.
-- Données jamais demandées ni enregistrées : numéro de sécurité sociale, coordonnées bancaires du salarié, nationalité.
-- Interrupteur général : infos_cleaneroo « cesu_etat » (off / apercu / public), départ « apercu » : visible seulement des comptes
-- de gestion (est_admin) et des comptes testeurs (cesu_reglages.testeurs, adresses e-mail). « public » est refusé tant que la liste
-- « Avant d'activer » (8 points, cesu_reglages.avant_activer) n'est pas complète.
-- Toute écriture passe par des fonctions qui contrôlent l'auteur, l'état et les règles : aucune écriture directe depuis la page.
-- Parties C et D (offre, candidatures, contrat, passages, récapitulatifs, frais) : tables créées ici, fonctions dans un script suivant.
-- Script rejouable.

-- 0. Interrupteur et réglages ------------------------------------------------------------------------------------------------------
insert into public.infos_cleaneroo (cle, valeur) values ('cesu_etat', 'apercu') on conflict (cle) do nothing;

create table if not exists public.cesu_reglages (
  id smallint primary key default 1 check (id = 1),
  minima_brut_c jsonb not null default '{"1": 1268, "2": 1282, "3": 1297, "4": 1316}',
  smic_brut_c integer not null default 1251 check (smic_brut_c > 0),
  niveau_defaut smallint not null default 1 check (niveau_defaut between 1 and 4),
  cp_pct smallint not null default 10,
  cp_inclus_max_h_mois smallint not null default 32,
  taux_salarial_pm smallint not null default 219 check (taux_salarial_pm between 0 and 999),
  taux_patronal_pm smallint not null default 474 check (taux_patronal_pm between 0 and 999),
  deduction_patronale_c integer not null default 200 check (deduction_patronale_c >= 0),
  deduction_patronale_drom_c integer not null default 370 check (deduction_patronale_drom_c >= 0),  -- DROM (17/12/2026, base-cesu-parcours.sql)
  semaine_min_minutes smallint not null default 120,
  semaine_max_minutes smallint not null default 420,
  semaine_pas_minutes smallint not null default 30,
  net_pas_c smallint not null default 10,
  declaration_jour_limite smallint not null default 5,
  cesuplus_debit_jo smallint not null default 2,
  cesuplus_versement_jo smallint not null default 4,
  essai_max_mois smallint not null default 1,
  titre_sejour_jo smallint not null default 2,
  confirmation_h smallint not null default 72,
  saisie_tardive_j smallint not null default 7,
  semaines_planifiees smallint not null default 8,
  frais_mer_c integer not null default 4900 check (frais_mer_c >= 0),
  frais_mer_moment text not null default 'entretien' check (frais_mer_moment in ('entretien', 'contrat')),
  frais_service_heure_c integer not null default 200 check (frais_service_heure_c >= 0),
  frais_eligibles_credit boolean not null default false,
  ponctuel boolean not null default false,
  vitres boolean not null default false,
  cumul_meme_client boolean not null default false,
  ferie_chome_paye boolean not null default true,
  contrat_valide boolean not null default false,                  -- modèle de contrat validé par l'avocate (point 1)
  testeurs text[] not null default '{}' check (cardinality(testeurs) <= 50),
  avant_activer jsonb not null default '{}',                      -- {"1": {"par": "...", "le": "..."}, …}
  maj_le timestamptz not null default now(),
  maj_par uuid
);
insert into public.cesu_reglages (id) values (1) on conflict (id) do nothing;
alter table public.cesu_reglages enable row level security;
drop policy if exists cesu_reglages_admin on public.cesu_reglages;
create policy cesu_reglages_admin on public.cesu_reglages for select to authenticated using ((select public.est_admin()));

create or replace function public.cesu_etat_actuel() returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select valeur from public.infos_cleaneroo where cle = 'cesu_etat'), 'off');
$$;
revoke all on function public.cesu_etat_actuel() from public, anon;
grant execute on function public.cesu_etat_actuel() to authenticated;

-- Le CESU existe-t-il pour ce visiteur ? off : pour personne ; apercu : gestion et testeurs ; public : tout le monde.
create or replace function public.cesu_visible() returns boolean language plpgsql stable security definer set search_path = '' as $$
declare e text := public.cesu_etat_actuel(); courriel text;
begin
  if e = 'public' then return true; end if;
  if e <> 'apercu' or auth.uid() is null then return false; end if;
  if public.est_admin() then return true; end if;
  select lower(email) into courriel from auth.users where id = auth.uid();
  return courriel is not null and courriel = any (select lower(x) from unnest((select testeurs from public.cesu_reglages where id = 1)) x);
end $$;
grant execute on function public.cesu_visible() to anon, authenticated;

-- Valeurs utiles aux calculs (sans les testeurs ni la liste « Avant d'activer ») : lues par la page.
create or replace function public.cesu_parametres() returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(r) - 'testeurs' - 'avant_activer' - 'maj_par' || jsonb_build_object('etat', public.cesu_etat_actuel())
    from public.cesu_reglages r where r.id = 1 and public.cesu_visible();
$$;
grant execute on function public.cesu_parametres() to anon, authenticated;

-- Plancher net par heure (congés payés compris), arrondi au centime supérieur : même calcul que cesuPlancherNetC (cesu.js).
create or replace function public.cesu_plancher_net_c(p_niveau integer default null) returns integer language sql stable security definer set search_path = '' as $$
  select ceil(greatest(coalesce((r.minima_brut_c ->> coalesce(p_niveau, r.niveau_defaut)::text)::integer, (r.minima_brut_c ->> r.niveau_defaut::text)::integer),
                       r.smic_brut_c)::numeric * (100 + r.cp_pct) * (1000 - r.taux_salarial_pm) / 100000)::integer
    from public.cesu_reglages r where r.id = 1;
$$;
grant execute on function public.cesu_plancher_net_c(integer) to anon, authenticated;

-- Éligibilité d'une demande (même règle que cesuEligible, cesu.js) : 'ok' ou le motif.
create or replace function public.cesu_eligible(p_rubrique text, p_formule text, p_espace_personnel boolean, p_usage text, p_minutes integer)
returns text language plpgsql stable security definer set search_path = '' as $$
declare r public.cesu_reglages;
begin
  select * into r from public.cesu_reglages where id = 1;
  if not public.cesu_visible() then return 'coupe'; end if;
  if not coalesce(p_espace_personnel, false) then return 'pas_particulier'; end if;
  if p_rubrique is distinct from 'home' and not (p_rubrique = 'windows' and r.vitres) then return 'rubrique'; end if;
  if p_formule is distinct from 'regulier' and not (p_formule = 'ponctuel' and r.ponctuel) then return 'formule'; end if;
  if coalesce(p_usage, '') not in ('principale', 'secondaire') then return 'usage_logement'; end if;
  if p_minutes is null or p_minutes < r.semaine_min_minutes or p_minutes > r.semaine_max_minutes or p_minutes % r.semaine_pas_minutes <> 0 then return 'heures'; end if;
  return 'ok';
end $$;
grant execute on function public.cesu_eligible(text, text, boolean, text, integer) to authenticated;

-- Usage du logement (demandé seulement dans le parcours CESU) : l'employeur n'emploie que pour son domicile.
alter table public.biens add column if not exists usage_logement text not null default ''
  check (usage_logement in ('', 'principale', 'secondaire', 'louee', 'autre'));

-- 1. Tables ----------------------------------------------------------------------------------------------------------------------
create table if not exists public.cesu_profils (
  id uuid primary key references auth.users (id) on delete cascade,
  statut text not null default 'INCOMPLET' check (statut in ('INCOMPLET', 'EN_VERIFICATION', 'VALIDE', 'RETIRE')),
  code_postal text not null default '' check (code_postal = '' or code_postal ~ '^[0-9]{5}$'),
  ville text not null default '' check (char_length(ville) <= 100),
  lat double precision, lon double precision,                       -- position arrondie (environ 1 km)
  rayon_km smallint not null default 10 check (rayon_km between 1 and 50),
  creneaux jsonb not null default '{}',                             -- {"lun": ["matin", "soir"], …}
  taches text[] not null default '{}' check (cardinality(taches) <= 12),
  experience_ans smallint not null default 0 check (experience_ans between 0 and 60),
  a_references boolean not null default false,
  salaire_souhaite_c integer check (salaire_souhaite_c is null or salaire_souhaite_c between 0 and 100000),
  minutes_souhaitees smallint check (minutes_souhaitees is null or minutes_souhaitees between 0 and 3000),
  transport text not null default '' check (char_length(transport) <= 60),
  presentation text not null default '' check (char_length(presentation) <= 500),
  majeur_certifie boolean not null default false,
  identite_verifiee_le date,
  motif text not null default '' check (char_length(motif) <= 500),
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now()
);

create table if not exists public.cesu_offres (
  id uuid primary key default gen_random_uuid(),
  employeur_id uuid not null references auth.users (id) on delete cascade,
  bien_id uuid,
  usage_logement text not null check (usage_logement in ('principale', 'secondaire')),
  code_postal text not null default '' check (code_postal = '' or code_postal ~ '^[0-9]{5}$'),
  ville text not null default '' check (char_length(ville) <= 100),
  lat double precision, lon double precision,
  minutes_semaine smallint not null,
  rythme text not null default 'semaine' check (rythme in ('semaine', 'quinzaine')),
  creneaux jsonb not null default '{}',
  taches text[] not null default '{}' check (cardinality(taches) <= 12),
  debut_souhaite date,
  animaux boolean not null default false,
  remarques text not null default '' check (char_length(remarques) <= 300),
  niveau smallint not null default 1 check (niveau between 1 and 4),
  salaire_propose_c integer not null,
  frais_mer_payes_le timestamptz,
  frais_mer_offerts boolean not null default false,                -- nouvelle recherche après une fin pendant l'essai
  statut text not null default 'PUBLIEE' check (statut in ('PUBLIEE', 'POURVUE', 'SUSPENDUE', 'FERMEE')),
  cree_le timestamptz not null default now()
);
create index if not exists cesu_offres_employeur_idx on public.cesu_offres (employeur_id);

create table if not exists public.cesu_candidatures (
  id uuid primary key default gen_random_uuid(),
  offre_id uuid not null references public.cesu_offres (id) on delete cascade,
  salarie_id uuid not null references auth.users (id) on delete cascade,
  salaire_demande_c integer not null,
  message text not null default '' check (char_length(message) <= 300),
  entretien_creneaux timestamptz[] not null default '{}' check (cardinality(entretien_creneaux) <= 3),
  entretien_mode text not null default '' check (entretien_mode in ('', 'domicile', 'telephone')),
  entretien_retenu timestamptz,
  statut text not null default 'ENVOYEE' check (statut in ('ENVOYEE', 'ENTRETIEN_PROPOSE', 'ENTRETIEN_CONFIRME', 'CONTRAT_PROPOSE', 'ACCEPTEE', 'REFUSEE', 'RETIREE')),
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  unique (offre_id, salarie_id)
);

create table if not exists public.cesu_contrats (
  id uuid primary key default gen_random_uuid(),
  offre_id uuid references public.cesu_offres (id) on delete set null,
  candidature_id uuid references public.cesu_candidatures (id) on delete set null,
  employeur_id uuid references auth.users (id) on delete set null,  -- un contrat signé reste consultable par l'autre partie
  salarie_id uuid references auth.users (id) on delete set null,
  adresse_travail text not null default '' check (char_length(adresse_travail) <= 300),
  adresse_salarie text not null default '' check (char_length(adresse_salarie) <= 300),
  niveau smallint not null default 1 check (niveau between 1 and 4),
  minutes_semaine smallint not null,
  rythme text not null default 'semaine' check (rythme in ('semaine', 'quinzaine')),
  jours jsonb not null default '[]',                                -- [{"jour": "mar", "debut": "09:00", "minutes": 180}]
  salaire_net_c integer not null,
  date_debut date,
  essai_mois smallint not null default 1 check (essai_mois between 0 and 1),
  fin_essai date,
  absences_prevues text not null default '' check (char_length(absences_prevues) <= 300),
  feries_travailles text[] not null default '{}',
  version_modele text not null default '',
  texte_fige text not null default '',
  signe_employeur_le timestamptz,
  signe_salarie_le timestamptz,
  date_fin date,
  statut text not null default 'A_SIGNER' check (statut in ('A_SIGNER', 'EN_COURS', 'SUIVI_ARRETE', 'TERMINE')),
  cree_le timestamptz not null default now()
);

create table if not exists public.cesu_avenants (
  id uuid primary key default gen_random_uuid(),
  contrat_id uuid not null references public.cesu_contrats (id) on delete cascade,
  salaire_net_c integer,
  minutes_semaine smallint,
  jours jsonb,
  motif text not null default '' check (char_length(motif) <= 300),
  signe_employeur_le timestamptz,
  signe_salarie_le timestamptz,
  cree_le timestamptz not null default now()
);

create table if not exists public.cesu_passages (
  id uuid primary key default gen_random_uuid(),
  contrat_id uuid not null references public.cesu_contrats (id) on delete cascade,
  date_prevue date not null,
  debut_prevu time,
  minutes_prevues smallint not null default 0,
  debut_le timestamptz,
  fin_le timestamptz,
  minutes_retenues smallint,
  origine text not null default '' check (origine in ('', 'pointage', 'saisie_salarie', 'saisie_employeur')),
  motif text not null default '' check (char_length(motif) <= 300),
  statut text not null default 'PREVU' check (statut in ('PREVU', 'EN_COURS', 'A_CONFIRMER', 'CONFIRME', 'CORRIGE', 'DESACCORD',
    'ANNULE_DU', 'ABSENCE_PREVUE', 'ABSENCE_SALARIE', 'FERIE')),
  maj_le timestamptz not null default now(),
  unique (contrat_id, date_prevue)
);

create table if not exists public.cesu_mois (
  id uuid primary key default gen_random_uuid(),
  contrat_id uuid not null references public.cesu_contrats (id) on delete cascade,
  mois date not null check (extract(day from mois) = 1),
  minutes_effectuees integer not null default 0,
  minutes_dues integer not null default 0,
  net_total_c integer not null default 0,
  cout_estime_c integer not null default 0,
  frais_c integer not null default 0,
  declare_le date,
  facture_id uuid,
  statut text not null default 'EN_COURS' check (statut in ('EN_COURS', 'A_DECLARER', 'DECLARE', 'EN_RETARD')),
  unique (contrat_id, mois)
);

create table if not exists public.cesu_acceptations (
  id uuid primary key default gen_random_uuid(),
  compte_id uuid not null references auth.users (id) on delete cascade,
  objet text not null check (objet in ('conditions', 'charte', 'rappel_employeur', 'rappel_annuel')),
  version text not null default '' check (char_length(version) <= 60),
  contrat_id uuid references public.cesu_contrats (id) on delete set null,
  accepte_le timestamptz not null default now()
);
create index if not exists cesu_acceptations_compte_idx on public.cesu_acceptations (compte_id, objet);

create table if not exists public.cesu_signalements (
  id uuid primary key default gen_random_uuid(),
  auteur_id uuid references auth.users (id) on delete set null,
  contrat_id uuid references public.cesu_contrats (id) on delete set null,
  type text not null check (type in ('salaire_non_recu', 'desaccord_heures', 'declaration_retard', 'autre')),
  texte text not null default '' check (char_length(texte) <= 1000),
  statut text not null default 'OUVERT' check (statut in ('OUVERT', 'TRAITE')),
  cree_le timestamptz not null default now()
);

create table if not exists public.cesu_recommandations (
  id uuid primary key default gen_random_uuid(),
  contrat_id uuid references public.cesu_contrats (id) on delete set null,
  employeur_id uuid references auth.users (id) on delete set null,
  salarie_id uuid not null references auth.users (id) on delete cascade,
  texte text not null check (char_length(texte) between 1 and 300),
  visible boolean not null default false,                          -- le salarié choisit de l'afficher
  cree_le timestamptz not null default now()
);

-- 2. Salaire jamais sous le plancher : contrôlé à chaque écriture, même hors des fonctions ---------------------------------------
create or replace function public.cesu_controle_salaire() returns trigger language plpgsql set search_path = '' as $$
declare montant integer; niv integer := 1;
begin
  if tg_table_name = 'cesu_offres' then montant := new.salaire_propose_c; niv := new.niveau;
  elsif tg_table_name = 'cesu_candidatures' then montant := new.salaire_demande_c;
    select o.niveau into niv from public.cesu_offres o where o.id = new.offre_id;
  elsif tg_table_name = 'cesu_contrats' then montant := new.salaire_net_c; niv := new.niveau;
  elsif tg_table_name = 'cesu_avenants' then montant := new.salaire_net_c;
    select c.niveau into niv from public.cesu_contrats c where c.id = new.contrat_id;
  elsif tg_table_name = 'cesu_profils' then montant := new.salaire_souhaite_c;
  end if;
  if montant is not null and montant < public.cesu_plancher_net_c(coalesce(niv, 1)) then
    raise exception 'sous_plancher' using hint = 'Le salaire est inférieur au minimum légal.';
  end if;
  if tg_table_name in ('cesu_offres', 'cesu_contrats') then
    if new.minutes_semaine < (select semaine_min_minutes from public.cesu_reglages where id = 1)
       or new.minutes_semaine > (select semaine_max_minutes from public.cesu_reglages where id = 1) then
      raise exception 'heures' using hint = 'Entre 2 h et 7 h par semaine.';
    end if;
  end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['cesu_offres', 'cesu_candidatures', 'cesu_contrats', 'cesu_avenants', 'cesu_profils'] loop
    execute format('drop trigger if exists cesu_salaire on public.%I', t);
    execute format('create trigger cesu_salaire before insert or update on public.%I for each row execute function public.cesu_controle_salaire()', t);
  end loop;
end $$;

-- Aucun passage sans contrat signé par les deux.
create or replace function public.cesu_controle_passage() returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.cesu_contrats c where c.id = new.contrat_id
                 and c.signe_employeur_le is not null and c.signe_salarie_le is not null) then
    raise exception 'contrat_non_signe' using hint = 'Aucun passage sans contrat signé par les deux.';
  end if;
  return new;
end $$;
drop trigger if exists cesu_passage_contrat on public.cesu_passages;
create trigger cesu_passage_contrat before insert on public.cesu_passages for each row execute function public.cesu_controle_passage();

-- 3. Accès : chacun lit ses lignes ; la gestion lit tout ; aucune écriture directe (pas de règle insert, update ni delete) ---------
alter table public.cesu_profils enable row level security;
alter table public.cesu_offres enable row level security;
alter table public.cesu_candidatures enable row level security;
alter table public.cesu_contrats enable row level security;
alter table public.cesu_avenants enable row level security;
alter table public.cesu_passages enable row level security;
alter table public.cesu_mois enable row level security;
alter table public.cesu_acceptations enable row level security;
alter table public.cesu_signalements enable row level security;
alter table public.cesu_recommandations enable row level security;

drop policy if exists cesu_profils_lire on public.cesu_profils;
create policy cesu_profils_lire on public.cesu_profils for select to authenticated
  using (id = (select auth.uid()) or (select public.est_admin()));
drop policy if exists cesu_offres_lire on public.cesu_offres;
create policy cesu_offres_lire on public.cesu_offres for select to authenticated
  using (employeur_id = (select auth.uid()) or (select public.est_admin()));
drop policy if exists cesu_candidatures_lire on public.cesu_candidatures;
create policy cesu_candidatures_lire on public.cesu_candidatures for select to authenticated
  using (salarie_id = (select auth.uid()) or (select public.est_admin())
    or exists (select 1 from public.cesu_offres o where o.id = offre_id and o.employeur_id = (select auth.uid())));
drop policy if exists cesu_contrats_lire on public.cesu_contrats;
create policy cesu_contrats_lire on public.cesu_contrats for select to authenticated
  using (employeur_id = (select auth.uid()) or salarie_id = (select auth.uid()) or (select public.est_admin()));
drop policy if exists cesu_avenants_lire on public.cesu_avenants;
create policy cesu_avenants_lire on public.cesu_avenants for select to authenticated
  using (exists (select 1 from public.cesu_contrats c where c.id = contrat_id
    and (c.employeur_id = (select auth.uid()) or c.salarie_id = (select auth.uid()))) or (select public.est_admin()));
drop policy if exists cesu_passages_lire on public.cesu_passages;
create policy cesu_passages_lire on public.cesu_passages for select to authenticated
  using (exists (select 1 from public.cesu_contrats c where c.id = contrat_id
    and (c.employeur_id = (select auth.uid()) or c.salarie_id = (select auth.uid()))) or (select public.est_admin()));
drop policy if exists cesu_mois_lire on public.cesu_mois;
create policy cesu_mois_lire on public.cesu_mois for select to authenticated
  using (exists (select 1 from public.cesu_contrats c where c.id = contrat_id
    and (c.employeur_id = (select auth.uid()) or c.salarie_id = (select auth.uid()))) or (select public.est_admin()));
drop policy if exists cesu_acceptations_lire on public.cesu_acceptations;
create policy cesu_acceptations_lire on public.cesu_acceptations for select to authenticated
  using (compte_id = (select auth.uid()) or (select public.est_admin()));
drop policy if exists cesu_signalements_lire on public.cesu_signalements;
create policy cesu_signalements_lire on public.cesu_signalements for select to authenticated
  using (auteur_id = (select auth.uid()) or (select public.est_admin()));
drop policy if exists cesu_recommandations_lire on public.cesu_recommandations;
create policy cesu_recommandations_lire on public.cesu_recommandations for select to authenticated
  using (salarie_id = (select auth.uid()) or employeur_id = (select auth.uid()) or (select public.est_admin()));

-- 4. Gestion : état, liste « Avant d'activer », testeurs, validation des profils ---------------------------------------------------
create or replace function public.cesu_manques_activation() returns integer[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(n order by n), '{}') from generate_series(1, 8) n
   where not ((select avant_activer from public.cesu_reglages where id = 1) ? n::text);
$$;
revoke all on function public.cesu_manques_activation() from public, anon;
grant execute on function public.cesu_manques_activation() to authenticated;

create or replace function public.cesu_changer_etat(p_etat text) returns text language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin() then return 'interdit'; end if;
  if p_etat not in ('off', 'apercu', 'public') then return 'etat'; end if;
  if p_etat = 'public' and (cardinality(public.cesu_manques_activation()) > 0
     or not (select contrat_valide from public.cesu_reglages where id = 1)) then
    return 'manque:' || array_to_string(public.cesu_manques_activation(), ',');
  end if;
  update public.infos_cleaneroo set valeur = p_etat where cle = 'cesu_etat';
  return 'ok';
end $$;
revoke all on function public.cesu_changer_etat(text) from public, anon;
grant execute on function public.cesu_changer_etat(text) to authenticated;

-- Cocher ou décocher un point (nom du compte et date). Le point 1 règle aussi cesu_contrat_valide. Décocher repasse en aperçu.
create or replace function public.cesu_cocher_avant_activer(p_point integer, p_oui boolean) returns text language plpgsql security definer set search_path = '' as $$
declare nom text;
begin
  if not public.est_admin() then return 'interdit'; end if;
  if p_point not between 1 and 8 then return 'point'; end if;
  select trim(coalesce(p.prenom, '') || ' ' || coalesce(p.nom, '')) into nom from public.profils p where p.id = auth.uid();
  update public.cesu_reglages set
    avant_activer = case when p_oui then avant_activer || jsonb_build_object(p_point::text, jsonb_build_object('par', coalesce(nullif(nom, ''), 'gestion'), 'le', now()))
                         else avant_activer - p_point::text end,
    contrat_valide = case when p_point = 1 then p_oui else contrat_valide end,
    maj_le = now(), maj_par = auth.uid()
   where id = 1;
  if not p_oui and public.cesu_etat_actuel() = 'public' then update public.infos_cleaneroo set valeur = 'apercu' where cle = 'cesu_etat'; end if;
  return 'ok';
end $$;
revoke all on function public.cesu_cocher_avant_activer(integer, boolean) from public, anon;
grant execute on function public.cesu_cocher_avant_activer(integer, boolean) to authenticated;

create or replace function public.cesu_maj_testeurs(p_emails text[]) returns text language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin() then return 'interdit'; end if;
  update public.cesu_reglages set testeurs = (select coalesce(array_agg(distinct lower(trim(e))), '{}') from unnest(p_emails) e where trim(e) like '%@%'),
    maj_le = now(), maj_par = auth.uid() where id = 1;
  return 'ok';
end $$;
revoke all on function public.cesu_maj_testeurs(text[]) from public, anon;
grant execute on function public.cesu_maj_testeurs(text[]) to authenticated;

-- Tableau de gestion : état, liste, testeurs, profils à vérifier (avec l'état de la pièce d'identité), signalements ouverts.
create or replace function public.cesu_gestion() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_admin() then return null; end if;
  return jsonb_build_object(
    'etat', public.cesu_etat_actuel(),
    'reglages', (select to_jsonb(r) from public.cesu_reglages r where r.id = 1),
    'manques', to_jsonb(public.cesu_manques_activation()),
    'profils', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'statut', c.statut, 'prenom', p.prenom, 'nom', p.nom, 'ville', c.ville,
        'code_postal', c.code_postal, 'experience_ans', c.experience_ans, 'salaire_souhaite_c', c.salaire_souhaite_c, 'cree_le', c.cree_le,
        'majeur', c.majeur_certifie, 'identite_verifiee_le', c.identite_verifiee_le,
        'identite', (select jsonb_build_object('id', d.id, 'statut', d.statut, 'chemin', d.chemin) from public.documents_cleaneur d
          where d.cleaneur_id = c.id and d.type = 'identite' order by d.cree_le desc limit 1))
        order by c.cree_le desc) from public.cesu_profils c join public.profils p on p.id = c.id where c.statut <> 'RETIRE'), '[]'),
    'signalements', coalesce((select jsonb_agg(to_jsonb(s) order by s.cree_le desc) from public.cesu_signalements s where s.statut = 'OUVERT'), '[]'),
    'compteurs', jsonb_build_object('offres', (select count(*) from public.cesu_offres where statut = 'PUBLIEE'),
      'contrats', (select count(*) from public.cesu_contrats where statut = 'EN_COURS'),
      'retards', (select count(*) from public.cesu_mois where statut = 'EN_RETARD')));
end $$;
revoke all on function public.cesu_gestion() from public, anon;
grant execute on function public.cesu_gestion() to authenticated;

-- Validation d'un profil : décision humaine, motivée en cas de refus ou de retrait. L'identité doit avoir été vérifiée.
create or replace function public.cesu_valider_profil(p_id uuid, p_valide boolean, p_motif text default '') returns text language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin() then return 'interdit'; end if;
  if not p_valide and coalesce(trim(p_motif), '') = '' then return 'motif'; end if;
  if p_valide and not exists (select 1 from public.documents_cleaneur d where d.cleaneur_id = p_id and d.type = 'identite' and d.statut = 'ACCEPTE') then
    return 'identite';
  end if;
  update public.cesu_profils set statut = case when p_valide then 'VALIDE' else 'INCOMPLET' end,
    identite_verifiee_le = case when p_valide then coalesce(identite_verifiee_le, current_date) else identite_verifiee_le end,
    motif = case when p_valide then '' else left(p_motif, 500) end, maj_le = now()
   where id = p_id;
  return case when found then 'ok' else 'introuvable' end;
end $$;
revoke all on function public.cesu_valider_profil(uuid, boolean, text) from public, anon;
grant execute on function public.cesu_valider_profil(uuid, boolean, text) to authenticated;

-- 5. Espace du salarié (partie B) ------------------------------------------------------------------------------------------------
-- Création ou mise à jour du profil d'emploi. Sans SIRET, sans assurance, sans compte Stripe : rien de tout cela n'est demandé.
-- Le profil passe EN_VERIFICATION quand il est complet (ville, au moins un créneau et une tâche, majeur certifié, charte acceptée).
create or replace function public.cesu_creer_profil(p jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); charte boolean; complet boolean; ancien text;
begin
  if moi is null then return 'connexion'; end if;
  if not public.cesu_visible() then return 'coupe'; end if;
  if coalesce((p ->> 'salaire_souhaite_c')::integer, 0) > 0 and (p ->> 'salaire_souhaite_c')::integer < public.cesu_plancher_net_c(null) then return 'sous_plancher'; end if;
  if coalesce(p ->> 'charte', '') = (select 'cesu-salarie-2026-12-a') then
    insert into public.cesu_acceptations (compte_id, objet, version) values (moi, 'charte', p ->> 'charte');
  end if;
  charte := exists (select 1 from public.cesu_acceptations where compte_id = moi and objet = 'charte');
  insert into public.cesu_profils (id) values (moi) on conflict (id) do nothing;
  select statut into ancien from public.cesu_profils where id = moi;
  update public.cesu_profils set
    code_postal = coalesce(nullif(p ->> 'code_postal', ''), code_postal),
    ville = left(coalesce(nullif(p ->> 'ville', ''), ville), 100),
    lat = coalesce(round((p ->> 'lat')::numeric, 2)::float8, lat),
    lon = coalesce(round((p ->> 'lon')::numeric, 2)::float8, lon),
    rayon_km = coalesce((p ->> 'rayon_km')::smallint, rayon_km),
    creneaux = coalesce(p -> 'creneaux', creneaux),
    taches = coalesce((select array_agg(x) from jsonb_array_elements_text(p -> 'taches') x
      where x in ('sols', 'poussieres', 'cuisine', 'salle_de_bain', 'lits', 'vaisselle', 'lessive', 'repassage', 'vitres', 'rangement')), case when p ? 'taches' then '{}' else taches end),
    experience_ans = coalesce((p ->> 'experience_ans')::smallint, experience_ans),
    a_references = coalesce((p ->> 'a_references')::boolean, a_references),
    salaire_souhaite_c = coalesce(nullif((p ->> 'salaire_souhaite_c')::integer, 0), salaire_souhaite_c),
    minutes_souhaitees = coalesce((p ->> 'minutes_souhaitees')::smallint, minutes_souhaitees),
    transport = left(coalesce(p ->> 'transport', transport), 60),
    presentation = left(coalesce(p ->> 'presentation', presentation), 500),
    majeur_certifie = majeur_certifie or coalesce((p ->> 'majeur')::boolean, false),
    maj_le = now()
   where id = moi;
  select (ville <> '' and code_postal <> '' and cardinality(taches) > 0 and creneaux <> '{}'::jsonb and majeur_certifie and charte)
    into complet from public.cesu_profils where id = moi;
  if ancien in ('INCOMPLET', 'RETIRE') and complet then update public.cesu_profils set statut = 'EN_VERIFICATION' where id = moi; end if;
  return case when complet then 'ok' else 'incomplet' end;
end $$;
revoke all on function public.cesu_creer_profil(jsonb) from public, anon;
grant execute on function public.cesu_creer_profil(jsonb) to authenticated;

-- Tout l'espace du salarié en un appel : profil, charte acceptée, pièce d'identité, contrats, mois, recommandations.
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
        'minutes_semaine', c.minutes_semaine, 'rythme', c.rythme, 'date_debut', c.date_debut, 'fin_essai', c.fin_essai))
        from public.cesu_contrats c left join public.profils p on p.id = c.employeur_id where c.salarie_id = moi), '[]'),
    'mois', coalesce((select jsonb_agg(jsonb_build_object('contrat_id', m.contrat_id, 'mois', m.mois, 'minutes_effectuees', m.minutes_effectuees,
        'minutes_dues', m.minutes_dues, 'net_total_c', m.net_total_c, 'statut', m.statut, 'declare_le', m.declare_le, 'employeur', p.prenom) order by m.mois desc)
        from public.cesu_mois m join public.cesu_contrats c on c.id = m.contrat_id left join public.profils p on p.id = c.employeur_id
        where c.salarie_id = moi), '[]'),
    'recommandations', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'texte', r.texte, 'visible', r.visible, 'employeur', p.prenom, 'cree_le', r.cree_le))
        from public.cesu_recommandations r left join public.profils p on p.id = r.employeur_id where r.salarie_id = moi), '[]'));
end $$;
revoke all on function public.cesu_mon_espace() from public, anon;
grant execute on function public.cesu_mon_espace() to authenticated;

-- Offres publiées près du salarié validé : ville, code postal et position arrondie seulement (jamais le nom ni l'adresse).
create or replace function public.cesu_offres_proches() returns table (id uuid, ville text, code_postal text, km numeric, minutes_semaine smallint,
  rythme text, creneaux jsonb, taches text[], debut_souhaite date, animaux boolean, salaire_propose_c integer, deja_candidat boolean)
language sql stable security definer set search_path = '' as $$
  select o.id, o.ville, o.code_postal,
    case when c.lat is not null and o.lat is not null then round(public.km_entre(c.lat, c.lon, round(o.lat::numeric, 2)::float8, round(o.lon::numeric, 2)::float8)::numeric, 0) end,
    o.minutes_semaine, o.rythme, o.creneaux, o.taches, o.debut_souhaite, o.animaux, o.salaire_propose_c,
    exists (select 1 from public.cesu_candidatures k where k.offre_id = o.id and k.salarie_id = c.id)
  from public.cesu_offres o join public.cesu_profils c on c.id = auth.uid() and c.statut = 'VALIDE'
  where o.statut = 'PUBLIEE' and public.cesu_visible() and o.employeur_id <> c.id
    and (c.lat is null or o.lat is null or public.km_entre(c.lat, c.lon, o.lat, o.lon) <= c.rayon_km or o.code_postal = c.code_postal)
  order by o.cree_le desc limit 50;
$$;
revoke all on function public.cesu_offres_proches() from public, anon;
grant execute on function public.cesu_offres_proches() to authenticated;

-- « Je n'ai pas reçu mon salaire » et autres signalements : la gestion est prévenue ; Cleaneroo ne verse rien.
create or replace function public.cesu_signaler(p_type text, p_contrat uuid default null, p_texte text default '') returns text language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return 'connexion'; end if;
  if p_type not in ('salaire_non_recu', 'desaccord_heures', 'declaration_retard', 'autre') then return 'type'; end if;
  if p_contrat is not null and not exists (select 1 from public.cesu_contrats c where c.id = p_contrat
     and (c.salarie_id = auth.uid() or c.employeur_id = auth.uid())) then return 'interdit'; end if;
  insert into public.cesu_signalements (auteur_id, contrat_id, type, texte) values (auth.uid(), p_contrat, p_type, left(coalesce(p_texte, ''), 1000));
  return 'ok';
end $$;
revoke all on function public.cesu_signaler(text, uuid, text) from public, anon;
grant execute on function public.cesu_signaler(text, uuid, text) to authenticated;

create or replace function public.cesu_recommandation_visible(p_id uuid, p_visible boolean) returns text language plpgsql security definer set search_path = '' as $$
begin
  update public.cesu_recommandations set visible = p_visible where id = p_id and salarie_id = auth.uid();
  return case when found then 'ok' else 'interdit' end;
end $$;
revoke all on function public.cesu_recommandation_visible(uuid, boolean) from public, anon;
grant execute on function public.cesu_recommandation_visible(uuid, boolean) to authenticated;

-- « Supprimer mon espace Emploi CESU » : supprimé s'il n'y a aucun contrat ; sinon retiré (les contrats signés restent consultables
-- par l'autre partie). Aucune conséquence sur le reste du compte.
create or replace function public.cesu_supprimer_profil() returns text language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return 'connexion'; end if;
  if exists (select 1 from public.cesu_contrats where salarie_id = auth.uid()) then
    update public.cesu_profils set statut = 'RETIRE', maj_le = now() where id = auth.uid();
    update public.cesu_candidatures set statut = 'RETIREE', maj_le = now() where salarie_id = auth.uid() and statut in ('ENVOYEE', 'ENTRETIEN_PROPOSE');
  else
    delete from public.cesu_candidatures where salarie_id = auth.uid();
    delete from public.cesu_profils where id = auth.uid();
  end if;
  return 'ok';
end $$;
revoke all on function public.cesu_supprimer_profil() from public, anon;
grant execute on function public.cesu_supprimer_profil() to authenticated;

-- Contrôle (lecture seule) : à lancer après le script.
-- select public.cesu_etat_actuel() etat, (select count(*) from pg_tables where tablename like 'cesu\_%') tables,
--   public.cesu_plancher_net_c(1) plancher_niveau_1, public.cesu_manques_activation() manques;
-- Attendu : apercu, 11, 1090, {1,2,3,4,5,6,7,8}.
