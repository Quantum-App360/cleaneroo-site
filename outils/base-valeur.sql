-- Valeur estimée de Cleaneroo en temps réel (26/12/2026, Michael : « intégrer la valeur en temps réel avec des calculs réguliers
-- au centre des affaires »). Repère interne, jamais une évaluation officielle (expert-comptable ou investisseur).
-- Méthode : avant revenu, produit + traction × élan des inscriptions ; avec revenu, revenu annuel × 5 si c'est plus haut.
-- Fourchette : basse = 60 % de la valeur centrale, haute = 150 %. Recalcul à chaque ouverture et chaque jour à 6 h 23 (historique).
-- Migration : valeur_2612.

create table if not exists public.valeur_historique (
  jour date primary key,
  basse_c bigint not null, centrale_c bigint not null, haute_c bigint not null,
  details jsonb not null default '{}'::jsonb,
  calcule_le timestamptz not null default now());
alter table public.valeur_historique enable row level security;
drop policy if exists "valeur : admins" on public.valeur_historique;
create policy "valeur : admins" on public.valeur_historique for select to authenticated using ((select public.est_admin()));

create or replace function public.calcul_valeur()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  produit bigint := 200000;               -- produit déjà construit (site, applis, back-office) : coût pour le refaire, prudent
  cl int; cv int; cli int; co int; ho int; ce int; pre int; n28 int; p28 int; rev90 bigint; miss int;
  traction bigint; facteur numeric; avant bigint; annuel bigint; sur_revenu bigint; centrale bigint;
begin
  with p as (select * from public.profils where role <> 'admin' and not coalesce(compte_test, false))
  select count(*) filter (where role = 'cleaneur' or 'cleaneur' = any(coalesce(statuts, '{}'))),
         count(*) filter (where (role = 'cleaneur' or 'cleaneur' = any(coalesce(statuts, '{}'))) and dossier = 'VALIDE'),
         count(*) filter (where role = 'client' and coalesce(espace, 'particulier') in ('particulier', 'entreprise')
                           and not exists (select 1 from public.cesu_profils c where c.id = p.id)),   -- 27/12 : salariés CESU comptés à part
         count(*) filter (where role = 'client' and espace in ('pro', 'conciergerie')),
         count(*) filter (where role = 'client' and espace = 'hotellerie'),
         count(*) filter (where cree_le > now() - interval '28 days'),
         count(*) filter (where cree_le <= now() - interval '28 days' and cree_le > now() - interval '56 days')
    into cl, cv, cli, co, ho, n28, p28 from p;
  select count(*) into ce from public.cesu_profils c join public.profils q on q.id = c.id where q.role <> 'admin' and not coalesce(q.compte_test, false);
  select count(*) into pre from public.inscriptions;
  select count(*), coalesce(sum(case when d.versement_c is not null then d.paiement_c - d.versement_c else round(d.paiement_c / 1.05 * 0.25) end), 0)
    into miss, rev90 from public.demandes d
   where d.paiement_c is not null and not coalesce(d.paiement_test, false) and d.statut <> 'ANNULEE'
     and d.paiement_statut in ('AUTORISE', 'PAYEE', 'PAYE', 'RETENU', 'VERSE', 'CAPTURE') and d.creneau > now() - interval '90 days';
  traction := 3000 * cv + 500 * greatest(cl - cv, 0) + 1000 * cli + 8000 * co + 8000 * ho + 300 * ce + 50 * pre;
  facteur := least(1.5, greatest(0.8, 1 + (n28 - p28)::numeric / greatest(p28, 10) * 0.25));
  avant := round((produit + traction) * facteur);
  annuel := round(rev90 / 100.0 / 3 * 12);
  sur_revenu := annuel * 5;
  centrale := greatest(avant, sur_revenu);
  return jsonb_build_object(
    'basse_c', centrale * 60, 'centrale_c', centrale * 100, 'haute_c', centrale * 150,
    'methode', case when sur_revenu > avant then 'revenu' else 'traction' end,
    'produit', produit, 'traction', traction, 'facteur', round(facteur, 2), 'avant_revenu', avant, 'revenu_annuel', annuel, 'sur_revenu', sur_revenu,
    'cleaners', cl, 'cleaners_verifies', cv, 'clients', cli, 'conciergeries', co, 'hotels', ho, 'cesu', ce, 'preinscrits', pre,
    'inscrits_28j', n28, 'inscrits_28j_avant', p28, 'missions_90j', miss);
end $$;
revoke all on function public.calcul_valeur() from public, anon, authenticated;

-- Pour le centre des affaires (administrateurs seulement).
create or replace function public.valeur_estimee()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when public.est_admin() then public.calcul_valeur() end;
$$;
revoke all on function public.valeur_estimee() from public, anon;
grant execute on function public.valeur_estimee() to authenticated;

-- Chaque jour : une ligne d'historique (la dernière du jour remplace la précédente).
create or replace function public.enregistrer_valeur()
returns void language plpgsql security definer set search_path = '' as $$
declare v jsonb := public.calcul_valeur();
begin
  insert into public.valeur_historique (jour, basse_c, centrale_c, haute_c, details)
  values ((now() at time zone 'Europe/Paris')::date, (v->>'basse_c')::bigint, (v->>'centrale_c')::bigint, (v->>'haute_c')::bigint, v)
  on conflict (jour) do update set basse_c = excluded.basse_c, centrale_c = excluded.centrale_c, haute_c = excluded.haute_c, details = excluded.details, calcule_le = now();
end $$;
revoke all on function public.enregistrer_valeur() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'valeur-cleaneroo';
select cron.schedule('valeur-cleaneroo', '23 6 * * *', 'select public.enregistrer_valeur()');
select public.enregistrer_valeur();
