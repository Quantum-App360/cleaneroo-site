-- Paiement des frais Cleaneroo pour l'emploi CESU (17/12/2026, décision de Michael : « paiement à la signature du contrat »).
-- Frais de mise en relation (49 € TTC, cesu_reglages.frais_mer_c) payés par carte (Stripe) quand l'employeur signe et envoie le contrat :
-- le contrat n'est transmis au salarié qu'une fois payé. Une seule fois par offre ; offerts si l'offre est republiée après un arrêt
-- pendant la période d'essai. La carte est gardée (Stripe) pour les frais à l'heure (2 € TTC par heure confirmée), prélevés chaque mois
-- pour le mois écoulé, avec une facture Cleaneroo. Le salaire ne passe jamais par Cleaneroo. Le salarié ne paie jamais rien.
-- Tout passe par la fonction serveur « paiement-emploi » (clé Stripe dans les secrets Supabase). Script rejouable.

alter table public.cesu_contrats drop constraint if exists cesu_contrats_statut_check;
alter table public.cesu_contrats add constraint cesu_contrats_statut_check check (statut = any (array['A_PAYER', 'A_SIGNER', 'EN_COURS', 'SUIVI_ARRETE', 'TERMINE']));
alter table public.cesu_mois add column if not exists frais_paye_le date;
update public.cesu_reglages set frais_mer_moment = 'contrat' where id = 1;

create table if not exists public.emploi_paiements (
  id uuid primary key default gen_random_uuid(),
  dispositif text not null default 'cesu' check (dispositif in ('cesu', 'tese')),
  objet text not null check (objet in ('mise_en_relation', 'heures')),
  employeur_id uuid not null references public.profils (id) on delete cascade,
  contrat_id uuid,
  mois_id uuid,
  montant_c integer not null check (montant_c > 0),
  statut text not null default 'EN_ATTENTE' check (statut in ('EN_ATTENTE', 'PAYE', 'ECHEC', 'REMBOURSE')),
  stripe_session text, stripe_intent text, erreur text not null default '',
  facture_id uuid references public.factures (id),
  test boolean not null default false,
  cree_le timestamptz not null default now(), maj_le timestamptz not null default now());
create index if not exists emploi_paiements_employeur on public.emploi_paiements (employeur_id, cree_le desc);
alter table public.emploi_paiements enable row level security;
drop policy if exists emploi_paiements_lecture on public.emploi_paiements;
create policy emploi_paiements_lecture on public.emploi_paiements for select to authenticated using (employeur_id = auth.uid() or public.est_admin());

-- Carte enregistrée chez Stripe (jamais chez Cleaneroo : seulement les identifiants Stripe du client et du moyen de paiement).
create table if not exists public.emploi_moyens_paiement (
  employeur_id uuid primary key references public.profils (id) on delete cascade,
  stripe_client text not null, stripe_moyen text not null, maj_le timestamptz not null default now());
alter table public.emploi_moyens_paiement enable row level security;

-- Le contrat proposé attend le paiement des frais si l'offre ne les a pas encore payés (et ne les a pas offerts).
do $$ declare def text := pg_get_functiondef('public.cesu_proposer_contrat(uuid, jsonb)'::regprocedure); begin
  if position('A_PAYER' in def) = 0 then
    def := replace(def, '  update public.cesu_candidatures set statut = ''CONTRAT_PROPOSE'', maj_le = now() where id = k.id;
  perform public.notifier(',
      '  update public.cesu_candidatures set statut = ''CONTRAT_PROPOSE'', maj_le = now() where id = k.id;
  if o.frais_mer_payes_le is null and not o.frais_mer_offerts and (select frais_mer_c from public.cesu_reglages where id = 1) > 0 then
    update public.cesu_contrats set statut = ''A_PAYER'' where id = c.id;
    return jsonb_build_object(''ok'', true, ''id'', c.id, ''a_payer'', true);
  end if;
  perform public.notifier(');
    execute def;
  end if;
end $$;

-- Facture Cleaneroo (frais), même numérotation et même émetteur que les autres factures de frais (CLN-année).
create or replace function public.emploi_facturer(p_paiement uuid, p_libelle text) returns uuid language plpgsql security definer set search_path = '' as $$
declare pa public.emploi_paiements; info jsonb; tva numeric; ht integer; e jsonb; dest jsonb; f uuid; p public.profils;
begin
  select * into pa from public.emploi_paiements where id = p_paiement;
  if pa.facture_id is not null then return pa.facture_id; end if;
  select jsonb_object_agg(cle, valeur) into info from public.infos_cleaneroo;
  tva := coalesce(nullif(info->>'tva_frais_pct', ''), '20')::numeric;
  ht := round(pa.montant_c / (1 + tva / 100));
  e := jsonb_build_object('nom', info->>'raison_sociale', 'siret', info->>'siret', 'adresse', info->>'adresse', 'tva_intracom', info->>'tva_intracom', 'email', info->>'email');
  select * into p from public.profils where id = pa.employeur_id;
  dest := jsonb_build_object('nom', trim(coalesce(nullif(p.raison_sociale, ''), coalesce(p.prenom, '') || ' ' || coalesce(p.nom, ''))), 'adresse', coalesce(p.adresse, ''));
  insert into public.factures (numero, type, reference, emetteur, destinataire, client_id, espace, lignes, total_ht_c, tva_c, total_ttc_c, description, details)
  values (public.prochain_numero('CLN-' || to_char(now() at time zone 'Europe/Paris', 'YYYY')), 'frais', 'EMPLOI-' || upper(substr(replace(pa.id::text, '-', ''), 1, 8)),
    e, dest, pa.employeur_id, 'personnel',
    jsonb_build_array(jsonb_build_object('libelle', p_libelle, 'quantite', 1, 'prix_ht_c', ht, 'tva_pct', tva)),
    ht, pa.montant_c - ht, pa.montant_c,
    'Frais de service Cleaneroo (mise en relation pour un emploi). Le salaire est versé directement par l''employeur ; Cleaneroo n''est pas l''employeur.',
    jsonb_build_object('emploi_paiement', pa.id, 'dispositif', pa.dispositif, 'objet', pa.objet))
  returning id into f;
  update public.emploi_paiements set facture_id = f, maj_le = now() where id = pa.id;
  return f;
end $$;

-- Appelée par la fonction serveur quand Stripe confirme le paiement des frais de mise en relation.
create or replace function public.cesu_frais_payes(p_paiement uuid, p_intent text, p_client text, p_moyen text) returns text
language plpgsql security definer set search_path = '' as $$
declare pa public.emploi_paiements; c public.cesu_contrats;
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
  update public.cesu_offres set frais_mer_payes_le = now() where id = c.offre_id;
  perform public.emploi_facturer(pa.id, 'Frais de mise en relation Cleaneroo · emploi CESU');
  if c.statut = 'A_PAYER' then
    update public.cesu_contrats set statut = 'A_SIGNER' where id = c.id;
    perform public.notifier(c.salarie_id, 'cleaneur', 'info', 'important', 'Emploi CESU : contrat à signer',
      'Un employeur vous propose un contrat de travail. Lisez-le et signez-le dans votre espace Emploi CESU.', 'emploi-cesu');
  end if;
  return 'ok';
end $$;

-- Frais à l'heure du mois écoulé, à prélever (une ligne par mois et par contrat ; carte enregistrée de l'employeur).
create or replace function public.cesu_frais_a_prelever() returns table (mois_id uuid, employeur_id uuid, montant_c integer, stripe_client text, stripe_moyen text, libelle text)
language sql stable security definer set search_path = '' as $$
  select m.id, c.employeur_id, m.frais_c, mp.stripe_client, mp.stripe_moyen,
    'Frais de service Cleaneroo · emploi CESU · ' || to_char(m.mois, 'MM/YYYY') || ' · ' || round((m.minutes_effectuees / 60.0)::numeric, 2) || ' h confirmées'
  from public.cesu_mois m join public.cesu_contrats c on c.id = m.contrat_id
  left join public.emploi_moyens_paiement mp on mp.employeur_id = c.employeur_id
  where m.mois < date_trunc('month', public.cesu_aujourdhui())::date and m.frais_c > 0 and m.frais_paye_le is null
    and not exists (select 1 from public.emploi_paiements pa where pa.mois_id = m.id and pa.statut in ('EN_ATTENTE', 'PAYE'));
$$;

create or replace function public.cesu_frais_mois_resultat(p_mois uuid, p_employeur uuid, p_montant integer, p_libelle text, p_intent text, p_ok boolean, p_erreur text, p_test boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare pa uuid;
begin
  insert into public.emploi_paiements (objet, employeur_id, mois_id, montant_c, statut, stripe_intent, erreur, test)
  values ('heures', p_employeur, p_mois, p_montant, case when p_ok then 'PAYE' else 'ECHEC' end, p_intent, left(coalesce(p_erreur, ''), 200), coalesce(p_test, false))
  returning id into pa;
  if p_ok then
    update public.cesu_mois set frais_paye_le = public.cesu_aujourdhui(), facture_id = public.emploi_facturer(pa, p_libelle) where id = p_mois;
  else
    perform public.notifier(p_employeur, 'client', 'paiement', 'important', 'Emploi CESU : frais de service non prélevés',
      'Le prélèvement des frais de service du mois n''a pas pu se faire. Mettez à jour votre carte dans votre espace employeur.', 'emploi-cesu/employeur');
  end if;
  return 'ok';
end $$;

-- Seule la fonction serveur (rôle service) appelle ces fonctions.
revoke all on function public.emploi_facturer(uuid, text), public.cesu_frais_payes(uuid, text, text, text), public.cesu_frais_a_prelever(),
  public.cesu_frais_mois_resultat(uuid, uuid, integer, text, text, boolean, text, boolean) from public, anon, authenticated;

-- Appel de la fonction serveur, protégé par la clé privée des tâches automatiques ; prélèvement mensuel le 2 du mois à 10 h 17 (Paris, hiver).
create or replace function public.paiement_emploi_appeler(p_action text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(timeout_milliseconds := 20000, url := 'https://wmxrmnujuqkdgvdtlnai.supabase.co/functions/v1/paiement-emploi',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cle-alertes', (select valeur from public.config_privee where cle = 'alertes')),
    body := jsonb_build_object('action', p_action));
end $$;
revoke all on function public.paiement_emploi_appeler(text) from public, anon, authenticated;
do $$ begin perform cron.unschedule('frais-emploi'); exception when others then null; end $$;
select cron.schedule('frais-emploi', '17 9 2 * *', $$select public.paiement_emploi_appeler('prelever')$$);
alter table public.cesu_reglages alter column frais_mer_moment set default 'contrat';
