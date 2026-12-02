-- Back-office : liste de tous les comptes et suppression d'un compte (2 décembre 2026).
-- Usage : comptes de test à supprimer pour pouvoir réutiliser la même adresse e-mail.
-- Réservé aux administrateurs (public.est_admin()). Un compte administrateur ne peut pas être supprimé ici.
-- Suppression : auth.users -> profils et données personnelles supprimés (ON DELETE CASCADE) ;
-- demandes, avis, messages, litiges… conservés, la personne devient « compte supprimé » (ON DELETE SET NULL).

create or replace function public.admin_liste_comptes()
returns table (id uuid, email text, role text, prenom text, nom text, cree_le timestamptz,
               derniere_connexion timestamptz, email_confirme boolean, fournisseur text, nb_demandes bigint)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.est_admin() then raise exception 'Réservé aux administrateurs'; end if;
  return query
  select u.id, u.email::text, p.role::text, p.prenom::text, p.nom::text, u.created_at, u.last_sign_in_at,
         (u.email_confirmed_at is not null), coalesce(u.raw_app_meta_data->>'provider', 'email'),
         (select count(*) from public.demandes d where d.client_id = u.id or d.cleaneur_id = u.id)
  from auth.users u left join public.profils p on p.id = u.id
  order by u.created_at desc;
end $$;

create or replace function public.admin_supprimer_compte(p_id uuid)
returns text
language plpgsql security definer set search_path = public, auth as $$
declare v_email text;
begin
  if not public.est_admin() then raise exception 'Réservé aux administrateurs'; end if;
  if p_id = auth.uid() then raise exception 'Vous ne pouvez pas supprimer votre propre compte'; end if;
  if exists (select 1 from public.profils where id = p_id and role = 'admin') then
    raise exception 'Un compte administrateur ne peut pas être supprimé depuis le back-office';
  end if;
  select email into v_email from auth.users where id = p_id;
  if v_email is null then raise exception 'Compte introuvable'; end if;
  delete from auth.users where id = p_id;
  return v_email;
end $$;

revoke all on function public.admin_liste_comptes() from public, anon;
revoke all on function public.admin_supprimer_compte(uuid) from public, anon;
grant execute on function public.admin_liste_comptes() to authenticated;
grant execute on function public.admin_supprimer_compte(uuid) to authenticated;
