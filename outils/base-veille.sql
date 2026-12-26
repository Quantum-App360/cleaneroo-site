-- Veille réglementaire (26/12/2026, étape 5 « ne jamais être pris de court par la loi »).
-- veille_regles : les valeurs de la loi que Cleaneroo utilise (SMIC, CESU, crédit d'impôt, micro-entreprise…), avec l'endroit du code.
-- Chaque lundi, la fonction veille-regles demande à l'IA (avec recherche sur le web) la valeur en vigueur et la compare.
-- Si une valeur semble avoir changé : e-mail à l'équipe et ligne dans « À décider ». Rien n'est modifié tout seul :
-- le changement se valide (Michael ou Vincent), puis Claude met à jour regles.js et ses copies Kotlin.

create table if not exists public.veille_regles (
  id text primary key,
  sujet text not null,
  valeur text not null,
  ou text,
  source text,
  statut text not null default 'a_verifier' check (statut in ('a_verifier', 'ok', 'changement', 'erreur')),
  trouve text,
  resume text,
  lien text,
  verifie_le timestamptz,
  ordre int not null default 0);
alter table public.veille_regles enable row level security;
drop policy if exists "veille : admin" on public.veille_regles;
create policy "veille : admin" on public.veille_regles for all using ((select public.est_admin())) with check ((select public.est_admin()));

insert into public.veille_regles (id, sujet, valeur, ou, source, ordre) values
  ('smic', 'SMIC horaire brut en France métropolitaine et dans les DROM (hors Mayotte)', '12,51 € depuis le 1er décembre 2026', 'regles.js CESU_SMIC_BRUT_C, prix outre-mer', 'https://www.service-public.gouv.fr/particuliers/vosdroits/F2300', 1),
  ('smic-mayotte', 'SMIC horaire brut à Mayotte', '9,71 € depuis le 1er décembre 2026', 'regles.js ZONES_TERRITOIRES (976)', 'https://www.service-public.gouv.fr/particuliers/vosdroits/F2300', 2),
  ('credit-impot', 'Crédit d''impôt pour l''emploi d''un salarié à domicile (services à la personne) : taux et plafond annuel des dépenses de base', '50 % des dépenses, plafond de base 12 000 € par an', 'regles.js CREDIT_IMPOT_PCT, CREDIT_IMPOT_PLAFOND_C', 'https://www.service-public.gouv.fr/particuliers/vosdroits/F12', 3),
  ('micro-plafond', 'Plafond de chiffre d''affaires de la micro-entreprise pour les prestations de services', '83 600 € par an (2026-2028)', 'regles.js PLAFOND_MICRO_SERVICES_C', 'https://entreprendre.service-public.gouv.fr/vosdroits/F32353', 4),
  ('franchise-tva', 'Seuil de franchise en base de TVA pour les prestations de services', '37 500 €', 'regles.js FRANCHISE_TVA_SERVICES_C', 'https://entreprendre.service-public.gouv.fr/vosdroits/F21746', 5),
  ('cesu-deduction', 'Déduction forfaitaire des cotisations patronales pour l''emploi à domicile (par heure), en métropole et dans les DROM', '2 € par heure (3,70 € en Guadeloupe, Martinique, Guyane, La Réunion)', 'regles.js CESU_DEDUCTION_PATRONALE_C et _DROM_C', 'https://www.cesu.urssaf.fr', 6),
  ('cesu-minima', 'Salaire minimum conventionnel horaire brut des salariés du particulier employeur (niveau 1, employé familial)', '12,68 € (niveau 1)', 'regles.js CESU_MINIMA_BRUT_C', 'https://www.legifrance.gouv.fr', 7),
  ('tva-drom', 'Taux normal de TVA en Guadeloupe, Martinique et La Réunion (TVA non applicable en Guyane et à Mayotte)', '8,5 %', 'à confirmer avec l''expert-comptable (factures de commission)', 'https://www.impots.gouv.fr', 8)
on conflict (id) do nothing;

insert into public.config_privee (cle, valeur) select 'veille', gen_random_uuid()::text where not exists (select 1 from public.config_privee where cle = 'veille');

create or replace function public.appeler_veille() returns void
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  select c.valeur into k from public.config_privee c where c.cle = 'veille';
  if k is null then return; end if;
  perform net.http_post(url := 'https://wmxrmnujuqkdgvdtlnai.supabase.co/functions/v1/veille-regles',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cle-veille', k),
    body := '{"action":"tout"}'::jsonb, timeout_milliseconds := 20000);
end $$;
revoke all on function public.appeler_veille() from public, anon, authenticated;

select cron.unschedule('veille-reglementaire') where exists (select 1 from cron.job where jobname = 'veille-reglementaire');
select cron.schedule('veille-reglementaire', '47 5 * * 1', $$select public.appeler_veille()$$);

create or replace function public.a_decider_interne() returns jsonb
language sql stable security definer set search_path = public as $$
  with derniere as (
    select distinct on (cleaneur_id, type) cleaneur_id, type, statut from public.documents_cleaneur
     where type in ('identite', 'photo_identite', 'siret', 'urssaf', 'rc_pro') order by cleaneur_id, type, cree_le desc),
  complets as (
    select d.cleaneur_id from derniere d join public.profils p on p.id = d.cleaneur_id
     where p.dossier is distinct from 'VALIDE' group by d.cleaneur_id having count(*) filter (where d.statut = 'ACCEPTE') = 5),
  u as (select public.usage_plateforme_interne() j)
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
      (select count(*) from public.secretariat_pieces where statut = 'a_verifier'), 'onglet', 'secretariat'),
    jsonb_build_object('cle', 'quotas', 'titre', 'Offre gratuite de Supabase utilisée à plus de 80 %', 'nombre',
      (select ((j->>'base_octets')::bigint * 5 > (j->>'base_limite')::bigint * 4)::int + ((j->>'fichiers_octets')::bigint * 5 > (j->>'fichiers_limite')::bigint * 4)::int
            + ((j->>'actifs_30j')::bigint * 5 > (j->>'actifs_limite')::bigint * 4)::int from u), 'onglet', 'secretariat'),
    jsonb_build_object('cle', 'veille', 'titre', 'Règle de loi qui semble avoir changé (veille)', 'nombre',
      (select count(*) from public.veille_regles where statut = 'changement'), 'onglet', 'secretariat'));
$$;
revoke all on function public.a_decider_interne() from public, anon, authenticated;
