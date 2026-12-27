-- Double authentification des administrateurs, étape 2 : la BASE exige le code (27/12/2026, Vincent : « Go MFA »).
-- À APPLIQUER SEULEMENT quand chaque administrateur a activé sa double authentification (Sentinel X › Command Center l'affiche).
-- Effet : est_admin() n'est vrai que pour une session ouverte avec le code à 6 chiffres. Un mot de passe volé ne donne plus accès
-- aux données réservées, même en appelant la base directement (sans passer par le back-office). Les 120 règles d'accès qui
-- utilisent est_admin() en profitent toutes.
-- À vérifier avant : l'appli Android ne doit pas avoir d'écran administrateur qui appelle est_admin() sans demander le code.
-- Retour en arrière : réappliquer l'ancienne définition (deuxième bloc, en commentaire).
do $$
begin
  if exists (select 1 from public.profils p where p.role = 'admin'
              and not exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')) then
    raise exception 'Un administrateur n''a pas encore activé sa double authentification : rien n''est changé.';
  end if;
end $$;

create or replace function public.est_admin() returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.profils p where p.id = auth.uid() and p.role = 'admin')
     and coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

-- Retour en arrière (ancienne définition) :
-- create or replace function public.est_admin() returns boolean language sql stable security definer set search_path to '' as $$
--   select exists (select 1 from public.profils p where p.id = auth.uid() and p.role = 'admin');
-- $$;

select position('aal2' in pg_get_functiondef('public.est_admin()'::regprocedure)) > 0 as code_exige_par_la_base;
