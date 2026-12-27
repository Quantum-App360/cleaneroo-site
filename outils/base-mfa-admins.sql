-- Double authentification des administrateurs, étape 1 (27/12/2026, Vincent : « Go MFA »).
-- Le back-office demande déjà le code à 6 chiffres (gestion.js, DOUBLE_AUTH = true). Ce script ajoute :
--  1. admins_double_auth()        : la liste des administrateurs et l'état de leur double authentification (pour Sentinel X).
--  2. reinitialiser_double_auth() : téléphone perdu → un AUTRE administrateur, lui-même connecté avec son code, efface le second facteur
--     du compte ; la personne refait la mise en place (QR code) à sa prochaine connexion. Chaque réinitialisation est notée au journal
--     de Sentinel (qu'on ne peut ni modifier ni effacer). On ne peut pas réinitialiser son propre compte.
-- Ne modifie aucune donnée existante. L'étape 2 (outils/base-mfa-obligatoire.sql) fera exiger le code par la base elle-même.
-- Rejouable sans risque.

create or replace function public.admins_double_auth() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  return jsonb_build_object(
    'admins', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nom', trim(coalesce(p.prenom, '') || ' ' || coalesce(p.nom, '')), 'moi', p.id = auth.uid(),
                 'double_auth', exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')) order by p.prenom), '[]')
               from public.profils p where p.role = 'admin'),
    'ma_session_aal2', coalesce(auth.jwt() ->> 'aal', '') = 'aal2',
    -- étape 2 appliquée ? (est_admin() exige alors une session avec code)
    'exigee_par_la_base', position('aal2' in pg_get_functiondef('public.est_admin()'::regprocedure)) > 0);
end $$;
revoke all on function public.admins_double_auth() from public, anon;
grant execute on function public.admins_double_auth() to authenticated;

create or replace function public.reinitialiser_double_auth(p_admin uuid) returns text
language plpgsql security definer set search_path to '' as $$
declare cible text;
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then raise exception 'Connectez-vous avec votre propre code avant de réinitialiser un autre compte.'; end if;
  if p_admin = auth.uid() then raise exception 'On ne peut pas réinitialiser son propre compte : demandez à l''autre administrateur.'; end if;
  select trim(coalesce(prenom, '') || ' ' || coalesce(nom, '')) into cible from public.profils where id = p_admin and role = 'admin';
  if cible is null then raise exception 'Ce compte n''est pas administrateur.'; end if;
  delete from auth.mfa_factors where user_id = p_admin;
  insert into public.sentinel_journal (agent, niveau, titre, detail)
  values ('titan', 'attention', 'Double authentification réinitialisée : ' || cible, 'La personne refera la mise en place (QR code) à sa prochaine connexion.');
  return 'ok';
end $$;
revoke all on function public.reinitialiser_double_auth(uuid) from public, anon;
grant execute on function public.reinitialiser_double_auth(uuid) to authenticated;

-- Contrôle : la liste des administrateurs et leur état (ne montre rien d'autre).
select p.prenom, exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified') as double_auth
  from public.profils p where p.role = 'admin' order by p.prenom;
