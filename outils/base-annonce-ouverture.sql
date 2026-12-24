-- Annonce de l'ouverture (24/12/2026) : quand les réservations sont ouvertes, un administrateur peut prévenir en une fois tous
-- les inscrits (notification + e-mail) depuis le back-office (Ouverture des réservations). Jamais automatique : c'est Michael ou
-- Vincent qui clique, après avoir relu le texte. Une seule fois (infos_cleaneroo « ouverture_annoncee »).
-- Clients : réservez maintenant. Cleaners : vérifiez dossier et disponibilités. Comptes de test, bannis et administrateurs exclus.

insert into public.infos_cleaneroo (cle, valeur) values ('ouverture_annoncee', '') on conflict (cle) do nothing;

create or replace function public.textes_annonce_ouverture() returns jsonb language sql immutable set search_path to '' as $$
  select jsonb_build_object(
    'client_titre', 'Les réservations sont ouvertes sur Cleaneroo',
    'client_texte', 'Bonne nouvelle : vous pouvez maintenant réserver vos interventions de ménage sur Cleaneroo. Le prix s''affiche tout de suite, le paiement est sécurisé et n''est versé au Cleaner qu''après votre validation. Vos logements enregistrés dans « Mes biens » vous font gagner du temps.',
    'cleaner_titre', 'Les réservations sont ouvertes : les premières missions arrivent',
    'cleaner_texte', 'Les clients de votre secteur peuvent maintenant réserver. Vérifiez que votre dossier est complet et validé et que vos disponibilités sont à jour : c''est ce qui vous permet de recevoir des missions.') $$;

create or replace function public.annonce_ouverture_etat() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.est_admin() then return null; end if;
  return jsonb_build_object('annoncee_le', nullif((select valeur from public.infos_cleaneroo where cle = 'ouverture_annoncee'), ''),
    'clients', (select count(*) from public.profils p where p.role = 'client' and not coalesce(p.compte_test, false) and p.banni_le is null),
    'cleaners', (select count(*) from public.profils p where 'cleaneur' = any (coalesce(p.statuts, '{}')) and p.role <> 'admin' and not coalesce(p.compte_test, false) and p.banni_le is null),
    'textes', public.textes_annonce_ouverture());
end $$;

create or replace function public.annoncer_ouverture() returns text
language plpgsql security definer set search_path to '' as $$
declare t jsonb := public.textes_annonce_ouverture(); p record; n int := 0;
begin
  if not public.est_admin() then return 'interdit'; end if;
  if coalesce((select valeur from public.infos_cleaneroo where cle = 'reservations_ouvertes'), '') <> 'oui' then return 'fermees'; end if;
  update public.infos_cleaneroo set valeur = now()::text where cle = 'ouverture_annoncee' and valeur = '';
  if not found then return 'deja'; end if;
  for p in select pr.id, 'cleaneur' = any (coalesce(pr.statuts, '{}')) as cleaner from public.profils pr
            where pr.role <> 'admin' and not coalesce(pr.compte_test, false) and pr.banni_le is null loop
    perform public.notifier(p.id, case when p.cleaner then 'cleaneur' else 'client' end, 'info', 'important',
      t ->> case when p.cleaner then 'cleaner_titre' else 'client_titre' end, t ->> case when p.cleaner then 'cleaner_texte' else 'client_texte' end, null);
    n := n + 1;
  end loop;
  return 'ok:' || n;
end $$;
revoke all on function public.textes_annonce_ouverture() from public, anon;
revoke all on function public.annonce_ouverture_etat() from public, anon;
revoke all on function public.annoncer_ouverture() from public, anon;
grant execute on function public.annonce_ouverture_etat() to authenticated;
grant execute on function public.annoncer_ouverture() to authenticated;
