-- Secrétariat, lot 2 (27/12/2026, Michael : « très bien, applique tout »). Une seule base pour : rapprochement bancaire, devis et factures
-- hors plateforme, contrats et abonnements, notes de frais des fondateurs, réglages (solde de départ de la trésorerie).
-- Tout est réservé aux administrateurs. Les fichiers (contrats, justificatifs de frais) vont dans le réservoir privé « pieces-comptables ».

-- 1. Factures hors plateforme : type « vente », même série continue que les autres factures de Cleaneroo (CLN-année-000001).
alter table public.factures drop constraint if exists factures_type_check;
alter table public.factures add constraint factures_type_check check (type = any (array['prestation', 'frais', 'commission', 'frais_cleaneroo', 'vente']));

create table if not exists public.devis (
  id uuid primary key default gen_random_uuid(),
  numero text unique not null,
  date_devis date not null default current_date,
  validite date,
  client jsonb not null default '{}'::jsonb,
  lignes jsonb not null default '[]'::jsonb,
  total_ht_c bigint not null default 0, tva_c bigint not null default 0, total_ttc_c bigint not null default 0,
  statut text not null default 'brouillon' check (statut in ('brouillon', 'envoye', 'accepte', 'refuse', 'facture')),
  facture_id uuid references public.factures(id) on delete set null,
  note text,
  cree_le timestamptz not null default now());
alter table public.devis enable row level security;
drop policy if exists "devis : admin" on public.devis;
create policy "devis : admin" on public.devis for all using ((select public.est_admin())) with check ((select public.est_admin()));

/** Totaux d'une liste de lignes [{libelle, quantite, prix_ht_c, tva_pct}] : calculés par la base, jamais repris de l'écran. */
create or replace function public.totaux_lignes(p_lignes jsonb) returns jsonb language sql immutable as $$
  select jsonb_build_object('ht', coalesce(sum(round((l->>'quantite')::numeric * (l->>'prix_ht_c')::numeric)), 0)::bigint,
    'tva', coalesce(sum(round(round((l->>'quantite')::numeric * (l->>'prix_ht_c')::numeric) * coalesce((l->>'tva_pct')::numeric, 0) / 100)), 0)::bigint)
  from jsonb_array_elements(coalesce(p_lignes, '[]'::jsonb)) l;
$$;

create or replace function public.admin_enregistrer_devis(p_id uuid, p_client jsonb, p_lignes jsonb, p_validite date, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare t jsonb := public.totaux_lignes(p_lignes); i uuid := p_id;
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  if jsonb_array_length(coalesce(p_lignes, '[]'::jsonb)) = 0 then raise exception 'lignes'; end if;
  if i is null then
    insert into public.devis (numero, client, lignes, validite, note, total_ht_c, tva_c, total_ttc_c)
      values (public.prochain_numero('DEV-' || to_char(now(), 'YYYY')), p_client, p_lignes, p_validite, p_note, (t->>'ht')::bigint, (t->>'tva')::bigint, (t->>'ht')::bigint + (t->>'tva')::bigint)
      returning id into i;
  else
    update public.devis set client = p_client, lignes = p_lignes, validite = p_validite, note = p_note,
      total_ht_c = (t->>'ht')::bigint, tva_c = (t->>'tva')::bigint, total_ttc_c = (t->>'ht')::bigint + (t->>'tva')::bigint
     where id = i and statut in ('brouillon', 'envoye');
  end if;
  return i;
end $$;
revoke all on function public.admin_enregistrer_devis(uuid, jsonb, jsonb, date, text) from public, anon;
grant execute on function public.admin_enregistrer_devis(uuid, jsonb, jsonb, date, text) to authenticated;

/** Facture d'un devis accepté (ou d'une saisie directe si p_devis est nul). Refusée tant que la société n'a pas de SIRET : une facture
 *  sans SIRET ni raison sociale n'est pas valable. Une facture émise ne se modifie plus (en cas d'erreur : un avoir, avec l'expert-comptable). */
create or replace function public.admin_facturer(p_devis uuid, p_client jsonb default null, p_lignes jsonb default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare info jsonb; d public.devis; cl jsonb; li jsonb; t jsonb; f uuid;
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  select jsonb_object_agg(cle, valeur) into info from public.infos_cleaneroo;
  if coalesce(info->>'siret', '') = '' or coalesce(info->>'raison_sociale', '') = '' then raise exception 'societe_non_immatriculee'; end if;
  if p_devis is not null then
    select * into d from public.devis where id = p_devis for update;
    if d.id is null or d.statut = 'facture' then raise exception 'devis'; end if;
    cl := d.client; li := d.lignes;
  else cl := p_client; li := p_lignes; end if;
  if jsonb_array_length(coalesce(li, '[]'::jsonb)) = 0 then raise exception 'lignes'; end if;
  t := public.totaux_lignes(li);
  insert into public.factures (numero, type, reference, emetteur, destinataire, espace, lignes, total_ht_c, tva_c, total_ttc_c, description, details)
    values (public.prochain_numero('CLN-' || to_char(now(), 'YYYY')), 'vente', coalesce(d.numero, 'V-' || to_char(now(), 'YYYYMMDDHH24MISS')),
      jsonb_build_object('nom', info->>'raison_sociale', 'siret', info->>'siret', 'adresse', info->>'adresse', 'tva_intracom', info->>'tva_intracom', 'email', info->>'email'),
      cl, 'pro', li, (t->>'ht')::bigint, (t->>'tva')::bigint, (t->>'ht')::bigint + (t->>'tva')::bigint, coalesce(d.note, ''),
      jsonb_build_object('categorie', 'PS', 'categorie_libelle', 'Prestation de services', 'devis', d.numero))
    returning id into f;
  if d.id is not null then update public.devis set statut = 'facture', facture_id = f where id = d.id; end if;
  return f;
end $$;
revoke all on function public.admin_facturer(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.admin_facturer(uuid, jsonb, jsonb) to authenticated;

-- 2. Relevés bancaires importés (CSV de la banque) et rapprochement.
create table if not exists public.banque_lignes (
  id bigserial primary key,
  le date not null,
  libelle text not null,
  montant_c bigint not null,
  solde_c bigint,
  empreinte text unique not null,
  fichier text,
  statut text not null default 'a_rapprocher' check (statut in ('a_rapprocher', 'rapproche', 'ignore')),
  rapproche_type text check (rapproche_type in ('facture', 'mouvement', 'piece', 'note_frais')),
  rapproche_id text,
  note text,
  importe_le timestamptz not null default now());
alter table public.banque_lignes enable row level security;
drop policy if exists "banque : admin" on public.banque_lignes;
create policy "banque : admin" on public.banque_lignes for all using ((select public.est_admin())) with check ((select public.est_admin()));

-- 3. Contrats et abonnements.
create table if not exists public.contrats (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  prestataire text,
  categorie text not null default 'autre' check (categorie in ('assurance', 'logiciel', 'banque', 'juridique', 'donnees', 'telephonie', 'locaux', 'autre')),
  debut date,
  echeance date,
  reconduction boolean not null default true,
  preavis_jours int not null default 30,
  montant_c bigint,
  periodicite text not null default 'an' check (periodicite in ('mois', 'trimestre', 'an', 'aucune')),
  chemin text,
  note text,
  statut text not null default 'actif' check (statut in ('actif', 'resilie')),
  cree_le timestamptz not null default now());
alter table public.contrats enable row level security;
drop policy if exists "contrats : admin" on public.contrats;
create policy "contrats : admin" on public.contrats for all using ((select public.est_admin())) with check ((select public.est_admin()));

-- 4. Notes de frais des fondateurs.
create table if not exists public.notes_frais (
  id uuid primary key default gen_random_uuid(),
  qui text not null,
  le date not null,
  type text not null default 'autre' check (type in ('km', 'repas', 'transport', 'materiel', 'hebergement', 'autre')),
  objet text not null,
  km numeric, cv int, electrique boolean not null default false,
  montant_c bigint not null,
  tva_c bigint not null default 0,
  chemin text,
  statut text not null default 'a_rembourser' check (statut in ('a_rembourser', 'rembourse')),
  rembourse_le date,
  mouvement_id uuid references public.affaires_mouvements(id) on delete set null,
  cree_le timestamptz not null default now());
alter table public.notes_frais enable row level security;
drop policy if exists "notes frais : admin" on public.notes_frais;
create policy "notes frais : admin" on public.notes_frais for all using ((select public.est_admin())) with check ((select public.est_admin()));

-- 5. Réglages du secrétariat (solde de départ du compte, plateforme de facturation électronique choisie…).
create table if not exists public.secretariat_reglages (cle text primary key, valeur jsonb not null, maj_le timestamptz not null default now());
alter table public.secretariat_reglages enable row level security;
drop policy if exists "reglages secretariat : admin" on public.secretariat_reglages;
create policy "reglages secretariat : admin" on public.secretariat_reglages for all using ((select public.est_admin())) with check ((select public.est_admin()));

-- Les justificatifs (contrats, notes de frais) peuvent être relus par les administrateurs, déjà couverts par « pieces comptables : admin lit ».
-- Échéance de la facture électronique (émission obligatoire pour les PME au 1er septembre 2027 ; réception depuis le 1er septembre 2026).
insert into public.secretariat_echeances (titre, detail, famille, le, recurrence, a_confirmer)
select 'Facture électronique : choisir une plateforme agréée', 'Réception obligatoire depuis le 01/09/2026 pour toute entreprise assujettie à la TVA ; émission obligatoire pour les PME au 01/09/2027. Choisir la plateforme dès l''immatriculation (Secrétariat › Facture électronique).', 'fiscal', date '2027-03-01', 'aucune', false
where not exists (select 1 from public.secretariat_echeances where titre like 'Facture électronique%');

-- 6. Un contrat qui se reconduit tout seul crée (ou met à jour) son échéance « préavis » dans le calendrier : date d'échéance moins le préavis.
alter table public.secretariat_echeances add column if not exists contrat_id uuid references public.contrats(id) on delete cascade;
create unique index if not exists secretariat_echeances_contrat on public.secretariat_echeances (contrat_id) where contrat_id is not null;

create or replace function public.contrat_vers_echeance() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.statut <> 'actif' or new.echeance is null then
    delete from public.secretariat_echeances where contrat_id = new.id and statut = 'a_faire';
    return new;
  end if;
  insert into public.secretariat_echeances (titre, detail, famille, le, recurrence, a_confirmer, contrat_id)
  values ('Préavis : ' || new.nom,
    'Dernier jour pour résilier ou renégocier « ' || new.nom || ' »' || coalesce(' (' || new.prestataire || ')', '') ||
      case when new.reconduction then ', sinon il est reconduit le ' else ', il prend fin le ' end || to_char(new.echeance, 'DD/MM/YYYY') || '.',
    case new.categorie when 'assurance' then 'assurance' when 'banque' then 'banque' else 'autre' end,
    new.echeance - greatest(new.preavis_jours, 0), 'aucune', false, new.id)
  on conflict (contrat_id) where contrat_id is not null do update
    set titre = excluded.titre, detail = excluded.detail, famille = excluded.famille, le = excluded.le, statut = 'a_faire', fait_le = null;
  return new;
end $$;
drop trigger if exists contrat_echeance on public.contrats;
create trigger contrat_echeance after insert or update on public.contrats for each row execute function public.contrat_vers_echeance();
