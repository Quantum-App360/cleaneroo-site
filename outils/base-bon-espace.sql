-- Bon espace (25/12/2026, Michael : « Il faut que tu captes la faille automatiquement et que tu les guides pour s'inscrire au bon espace »).
-- Des personnes qui veulent travailler créent un compte client (espace Particulier). On les repère par des signaux,
-- on leur montre un guide dans leur espace, on leur envoie un e-mail une fois, et le back-office les liste.
-- Migration : bon_espace_2512 (APPLIQUÉE le 25/12/2026).

alter table public.profils add column if not exists intention text check (intention is null or intention in ('reserver', 'travailler'));

create table if not exists public.reorientations (
  profil_id uuid primary key references public.profils(id) on delete cascade,
  raisons text[] not null default '{}',
  envoye_le timestamptz not null default now(),
  reoriente_le timestamptz);
alter table public.reorientations enable row level security;

-- Signaux qu'un compte client veut en fait travailler (aucun s'il est déjà Cleaner, ou s'il a déjà réservé ou enregistré un bien).
create or replace function public.signaux_mauvais_espace(p_id uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select case when p.role = 'cleaneur' or 'cleaneur' = any (coalesce(p.statuts, '{}'))
              or exists (select 1 from public.demandes d where d.client_id = p.id)
              or exists (select 1 from public.biens b where b.client_id = p.id)
              or coalesce(p.intention, '') = 'reserver'
              or exists (select 1 from public.societe_salaries s where s.membre_id = p.id and s.statut = 'ACTIF')
         then '{}'::text[]
         else array_remove(array[
           case when p.intention = 'travailler' then 'intention' end,
           case when exists (select 1 from public.documents_cleaneur dc where dc.cleaneur_id = p.id) then 'pieces' end,
           case when exists (select 1 from public.messages m where m.auteur = p.id
                and m.texte ~* '(travail|emploi|cleaner|cleaneur|cesu|postul|embauch|recrut|\mjob|candidat|int[ée]ress[ée]e?\M)') then 'message' end], null) end
  from public.profils p where p.id = p_id;
$$;
revoke all on function public.signaux_mauvais_espace(uuid) from public, anon, authenticated;

-- Pour l'intéressé : faut-il lui montrer le guide ? (et faut-il lui poser la question « Vous êtes ici pour… ? »)
create or replace function public.mon_orientation()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('raisons', to_jsonb(public.signaux_mauvais_espace(p.id)), 'intention', p.intention,
    'demander', p.intention is null and p.role <> 'cleaneur' and not ('cleaneur' = any (coalesce(p.statuts, '{}')))
      and p.cree_le > now() - interval '90 days'
      and not exists (select 1 from public.demandes d where d.client_id = p.id)
      and not exists (select 1 from public.biens b where b.client_id = p.id)
      and not exists (select 1 from public.societe_salaries s where s.membre_id = p.id))
  from public.profils p where p.id = auth.uid();
$$;
revoke all on function public.mon_orientation() from public, anon;
grant execute on function public.mon_orientation() to authenticated;

create or replace function public.definir_intention(p_intention text)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if p_intention not in ('reserver', 'travailler') then return 'intention'; end if;
  update public.profils set intention = p_intention where id = auth.uid();
  return 'ok';
end $$;
revoke all on function public.definir_intention(text) from public, anon;
grant execute on function public.definir_intention(text) to authenticated;

-- Chaque jour : un e-mail (une seule fois) aux comptes client qui veulent travailler, avec les deux chemins.
create or replace function public.reorienter_comptes()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  for r in select p.id, public.signaux_mauvais_espace(p.id) as raisons from public.profils p
           where p.role = 'client' and not ('cleaneur' = any (coalesce(p.statuts, '{}')))
             and p.cree_le < now() - interval '2 hours'
             and not exists (select 1 from public.reorientations z where z.profil_id = p.id) loop
    continue when coalesce(array_length(r.raisons, 1), 0) = 0;
    perform public.notifier(r.id, 'client', 'info', 'important', 'Vous souhaitez travailler avec Cleaneroo ?',
      'Votre compte est aujourd''hui un compte client, fait pour réserver des ménages. Pour recevoir des missions ou des offres d''emploi, ajoutez le bon espace depuis votre compte, en 2 minutes : '
      || '« Cleaner indépendant » si vous avez un SIRET (auto-entrepreneur), ou « Salarié(e) CESU » si vous n''en avez pas. Vos informations et vos pièces déjà envoyées sont conservées. '
      || 'Une question ? Répondez simplement à ce message.', null);
    insert into public.reorientations (profil_id, raisons) values (r.id, r.raisons) on conflict do nothing;
    n := n + 1;
  end loop;
  -- Ceux qui ont rejoint le bon espace depuis
  update public.reorientations z set reoriente_le = now() from public.profils p
   where p.id = z.profil_id and z.reoriente_le is null and (p.role = 'cleaneur' or 'cleaneur' = any (coalesce(p.statuts, '{}')));
  return n;
end $$;
revoke all on function public.reorienter_comptes() from public, anon, authenticated;
select cron.unschedule('reorienter-comptes') where exists (select 1 from cron.job where jobname = 'reorienter-comptes');
select cron.schedule('reorienter-comptes', '37 10 * * *', 'select public.reorienter_comptes()');

-- Back-office : les comptes à réorienter (administrateurs).
create or replace function public.comptes_a_reorienter()
returns table(id uuid, prenom text, nom text, ville text, cree_le timestamptz, raisons text[], guide_envoye_le timestamptz, reoriente_le timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.prenom, p.nom, p.ville, p.cree_le, coalesce(z.raisons, public.signaux_mauvais_espace(p.id)), z.envoye_le, z.reoriente_le
  from public.profils p left join public.reorientations z on z.profil_id = p.id
  where public.est_admin() and (z.profil_id is not null or (p.role = 'client' and coalesce(array_length(public.signaux_mauvais_espace(p.id), 1), 0) > 0))
  order by coalesce(z.envoye_le, p.cree_le) desc limit 200;
$$;
revoke all on function public.comptes_a_reorienter() from public, anon;
grant execute on function public.comptes_a_reorienter() to authenticated;
