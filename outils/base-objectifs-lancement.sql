-- À APPLIQUER par Vincent (préparé le 22/12/2026, PAS encore appliqué).
-- Carte « Objectifs de lancement » de l'accueil du back-office.
-- Les zones, les libellés, les cibles et les échéances sont rangés ICI, en base, et non dans le code du site : les fichiers du
-- site sont publics (GitHub Pages), la zone pilote ne doit pas s'y lire (décision de Vincent du 22/12/2026).
-- Lecture et écriture réservées aux administrateurs. Mêmes règles de comptage que tableau_prelancement() :
-- administrateurs et comptes de test exclus ; un salarié CESU n'est pas un client.
-- Tout ou rien, rejouable : les valeurs déjà réglées (cibles, échéances, cases cochées) ne sont pas écrasées.
begin;

-- 1. Les objectifs (une ligne par objectif) ----------------------------------------------------------------------------------
create table if not exists public.objectifs_lancement (
  cle text primary key,
  ordre smallint not null,
  libelle text not null,                      -- affiché tel quel : rester neutre (« zone pilote »), jamais un département
  mode text not null check (mode in ('cleaners_valides', 'clients', 'pros_hebergement', 'cases')),
  zone text[] not null default '{}',          -- débuts de code postal comptés (modes automatiques)
  cible integer not null check (cible > 0),
  echeance date not null,
  maj_le timestamptz not null default now()
);
alter table public.objectifs_lancement enable row level security;
drop policy if exists objectifs_admin on public.objectifs_lancement;
create policy objectifs_admin on public.objectifs_lancement for all to authenticated using (public.est_admin()) with check (public.est_admin());
revoke all on public.objectifs_lancement from anon;

-- 2. Les cases à cocher des objectifs manuels ---------------------------------------------------------------------------------
create table if not exists public.objectifs_cases (
  cle text primary key,
  objectif text not null references public.objectifs_lancement (cle) on delete cascade,
  ordre smallint not null,
  libelle text not null,
  coche boolean not null default false,
  coche_le timestamptz,
  coche_par uuid references auth.users (id) on delete set null
);
alter table public.objectifs_cases enable row level security;
drop policy if exists objectifs_cases_admin on public.objectifs_cases;
create policy objectifs_cases_admin on public.objectifs_cases for all to authenticated using (public.est_admin()) with check (public.est_admin());
revoke all on public.objectifs_cases from anon;

-- 3. Valeurs de départ (22/12/2026) : à modifier ici ou directement dans la table -------------------------------------------
insert into public.objectifs_lancement (cle, ordre, libelle, mode, zone, cible, echeance) values
  ('cleaners_valides', 1, 'Cleaners au dossier validé · zone pilote', 'cleaners_valides', '{04,05}', 10, '2027-03-15'),
  ('clients', 2, 'Clients inscrits · zone pilote', 'clients', '{04,05}', 30, '2027-03-31'),
  ('pros_hebergement', 3, 'Conciergeries et hébergeurs inscrits · zone pilote', 'pros_hebergement', '{05}', 3, '2027-03-31'),
  ('juridique', 4, 'Société, marque et statut des Cleaners', 'cases', '{}', 3, '2027-01-31'),
  ('essais', 5, 'Paiement réel et sauvegarde', 'cases', '{}', 2, '2027-03-15')
on conflict (cle) do nothing;
insert into public.objectifs_cases (cle, objectif, ordre, libelle) values
  ('societe', 'juridique', 1, 'Société immatriculée'),
  ('marque', 'juridique', 2, 'Marque sécurisée'),
  ('statut_avocate', 'juridique', 3, 'Statut des Cleaners validé par l''avocate'),
  ('paiement_reel', 'essais', 1, 'Paiement réel testé de bout en bout'),
  ('sauvegarde', 'essais', 2, 'Sauvegarde restaurée une fois')
on conflict (cle) do nothing;

-- 4. Lecture pour la carte : uniquement des nombres (aucun nom, e-mail ni téléphone) -----------------------------------------
--    pros_hebergement : conciergeries (pro_type = 'conciergerie') et hôtels ou campings (pré-inscription hôtellerie) ; les SCI
--    ne comptent pas. Un compte sans code postal n'est compté nulle part : il est signalé à part (sans_cp).
create or replace function public.objectifs_lancement() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  with p as (
    select pr.*, left(btrim(coalesce(pr.code_postal, '')), 2) cp2, btrim(coalesce(pr.code_postal, '')) = '' sans_cp,
           case when 'cleaneur' = any (coalesce(pr.statuts, '{}')) or pr.role = 'cleaneur' then 'cleaneur'
                when exists (select 1 from public.cesu_profils cp where cp.id = pr.id)
                 and not exists (select 1 from public.demandes d where d.client_id = pr.id) then 'salarie_cesu'
                else 'client' end cat
      from public.profils pr where coalesce(pr.role, '') <> 'admin' and not coalesce(pr.compte_test, false)),
  vise as (   -- comptes concernés par chaque mode, avant le filtre de zone
    select o.cle, x.cp2, x.sans_cp from public.objectifs_lancement o join p x on
      (o.mode = 'cleaners_valides' and x.cat = 'cleaneur' and x.dossier = 'VALIDE' and x.banni_le is null)
      or (o.mode = 'clients' and x.cat = 'client')
      or (o.mode = 'pros_hebergement' and x.cat = 'client' and (x.pro_type = 'conciergerie' or 'hotellerie' = any (coalesce(x.statuts, '{}')))))
  select coalesce(jsonb_agg(jsonb_build_object(
      'cle', o.cle, 'ordre', o.ordre, 'libelle', o.libelle, 'mode', o.mode, 'cible', o.cible, 'echeance', o.echeance,
      'valeur', case when o.mode = 'cases' then (select count(*) from public.objectifs_cases c where c.objectif = o.cle and c.coche)
                     else (select count(*) from vise v where v.cle = o.cle and v.cp2 = any (o.zone)) end,
      'sans_cp', case when o.mode = 'cases' then null else (select count(*) from vise v where v.cle = o.cle and v.sans_cp) end,
      'cases', case when o.mode = 'cases' then (select coalesce(jsonb_agg(jsonb_build_object('cle', c.cle, 'libelle', c.libelle, 'coche', c.coche, 'coche_le', c.coche_le)
                     order by c.ordre), '[]'::jsonb) from public.objectifs_cases c where c.objectif = o.cle) end)
    order by o.ordre), '[]'::jsonb) into r
  from public.objectifs_lancement o;
  return r;
end $$;

-- 5. Cocher ou décocher une case (date et compte qui a coché enregistrés) ----------------------------------------------------
create or replace function public.cocher_objectif(p_cle text, p_coche boolean) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  update public.objectifs_cases set coche = p_coche, coche_le = case when p_coche then now() end, coche_par = case when p_coche then auth.uid() end
   where cle = p_cle;
  return found;
end $$;

revoke all on function public.objectifs_lancement() from public, anon;
revoke all on function public.cocher_objectif(text, boolean) from public, anon;
grant execute on function public.objectifs_lancement() to authenticated;
grant execute on function public.cocher_objectif(text, boolean) to authenticated;
commit;

-- Contrôle (lecture seule) : 5 objectifs, 5 cases.
select (select count(*) from public.objectifs_lancement) as objectifs, (select count(*) from public.objectifs_cases) as cases;
