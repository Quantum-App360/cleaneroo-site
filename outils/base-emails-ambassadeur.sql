-- E-mail automatique « programme Ambassadeur » (26/12/2026, demandé par Michael).
-- Un seul envoi par Cleaner, jamais deux. Éteint par défaut : infos_cleaneroo.ambassadeur_emails = 'non'.
-- Allumé : tous les Cleaners joignables (40 par jour au plus), puis chaque nouveau Cleaner 2 jours après la confirmation de son e-mail.
-- Jamais : comptes d'essai, bannis, salariés d'une société, administrateurs, e-mail non confirmé, e-mails coupés dans Notifications.
create table if not exists public.invitations_ambassadeur (
  profil_id uuid primary key references public.profils(id) on delete cascade,
  envoye_le timestamptz not null default now());
alter table public.invitations_ambassadeur enable row level security;
drop policy if exists invitations_ambassadeur_lecture on public.invitations_ambassadeur;
create policy invitations_ambassadeur_lecture on public.invitations_ambassadeur for select to authenticated using ((select public.est_admin()));
insert into public.infos_cleaneroo (cle, valeur) select 'ambassadeur_emails', 'non'
 where not exists (select 1 from public.infos_cleaneroo where cle = 'ambassadeur_emails');

-- 26/12/2026 (Michael) : deux publics, l'indépendant avec SIRET et le salarié CESU sans SIRET. Le CESU n'est cité que là où il existe
-- (pas à Mayotte, Saint-Martin ni Saint-Barthélemy) ; les récompenses ne concernent que les indépendants (pas de commission en CESU).
create or replace function public.texte_invitation_ambassadeur(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('titre', 'Créons ensemble le réseau Cleaneroo près de chez vous', 'texte',
    'Vous faites partie des tout premiers Cleaners inscrits, et c''est avec vous que le réseau commence.' || E'\n\n'
    || 'Avant d''ouvrir les réservations, il nous faut assez de monde dans chaque secteur pour répondre aux demandes des clients. Vous connaissez sûrement des personnes sérieuses qui font du ménage autour de vous : '
    || case when z.cesu then 'avec ou sans SIRET, elles ont leur place.' else 'invitez-les.' end || E'\n\n'
    || '## Un indépendant, avec SIRET' || E'\n'
    || 'Il est à son compte et choisit ses missions. Envoyez-lui votre lien personnel :' || E'\n' || z.lien || E'\n\n'
    || case when z.cesu then '## Une personne sans SIRET, en CESU' || E'\n'
       || 'Elle est salariée d''un particulier, qui la déclare et la paie. C''est gratuit pour elle, sans entreprise à créer. Envoyez-lui cette page :' || E'\n' || 'https://cleaneroo.fr/sans-siret/' || E'\n\n' else '' end
    || '## Ce que vous y gagnez' || E'\n'
    || '• Le dossier d''un indépendant venu par votre lien est validé : 1 mission sans commission pour vous, et 1 pour lui.' || E'\n'
    || '• Il a terminé 3 missions : 3 missions sans commission pour vous.' || E'\n'
    || '• 3 dossiers validés, et le vôtre aussi : le badge Ambassadeur fondateur.'
    || case when z.t is not null then ' Places restantes dans votre territoire : ' || z.places || ' sur 3.' else '' end || E'\n'
    || case when z.cesu then 'Ces avantages concernent les indépendants : en CESU, il n''y a pas de commission.' || E'\n' else '' end || E'\n'
    || 'Votre affiche personnelle, avec votre QR code, est prête dans votre espace Ambassadeur.' || E'\n\n'
    || case when p.dossier is distinct from 'VALIDE' then '## Pensez aussi à votre dossier' || E'\n'
       || 'Il n''est pas encore validé. Terminez-le depuis votre espace Cleaner : il est nécessaire pour recevoir des missions et pour devenir Ambassadeur.' || E'\n\n' else '' end
    || 'Rien n''est obligatoire. Les missions sans commission sont valables 12 mois et s''utilisent une fois les réservations ouvertes. Nous vous préviendrons dès l''ouverture.' || E'\n\n'
    || 'Merci de faire partie de l''aventure,' || E'\n' || 'L''équipe Cleaneroo')
  from public.profils p
  cross join lateral (select public.territoire_recrutement(p.code_postal) t) a
  cross join lateral (select a.t, greatest(0, 3 - (select count(*) from public.ambassadeurs x where x.territoire = a.t)) places,
    coalesce(public.cesu_visible() and (coalesce(p.code_postal, '') = '' or public.cesu_territoire_ok(p.code_postal)), false) cesu,
    case when public.territoire_om(trim(p.code_postal)) is not null then 'https://cleaneroo.fr/recrutement-' || a.t || '/?parrain=' else 'https://cleaneroo.fr/cleaneur/?parrain=' end || p.code_parrainage lien) z
  where p.id = p_id and p.code_parrainage is not null;
$$;

create or replace function public.a_inviter_ambassadeur() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.profils p join auth.users u on u.id = p.id
   where 'cleaneur' = any (coalesce(p.statuts, '{}')) and p.role <> 'admin' and p.code_parrainage is not null
     and not coalesce(p.compte_test, false) and p.banni_le is null and p.employeur_id is null and coalesce(p.notif_email, true)
     and u.email is not null and u.email_confirmed_at <= now() - interval '2 days'
     and not exists (select 1 from public.invitations_ambassadeur i where i.profil_id = p.id)
   order by u.email_confirmed_at;
$$;

create or replace function public.envoyer_invitations_ambassadeur() returns integer
language plpgsql security definer set search_path = '' as $$
declare c uuid; t jsonb; n integer := 0; reste integer;
begin
  if coalesce((select valeur from public.infos_cleaneroo where cle = 'ambassadeur_emails'), 'non') <> 'oui' then return 0; end if;
  reste := 40 - (select count(*) from public.invitations_ambassadeur where envoye_le > now() - interval '20 hours');
  if reste <= 0 then return 0; end if;
  for c in select x from public.a_inviter_ambassadeur() x limit reste loop
    begin
      t := public.texte_invitation_ambassadeur(c);
      if t is null then continue; end if;
      insert into public.invitations_ambassadeur (profil_id) values (c) on conflict do nothing;
      if not found then continue; end if;
      perform public.notifier(c, 'cleaneur', 'info', 'info', t ->> 'titre', t ->> 'texte', null);
      n := n + 1;
    exception when others then null;   -- un Cleaner en erreur n'empêche pas les autres
    end;
  end loop;
  return n;
end $$;

-- Back-office : état, réglage (allumer envoie tout de suite), essai envoyé à soi-même seulement.
create or replace function public.emails_ambassadeur(p_action text default 'etat') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t jsonb; n integer := 0;
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  if p_action = 'allumer' then
    update public.infos_cleaneroo set valeur = 'oui' where cle = 'ambassadeur_emails'; n := public.envoyer_invitations_ambassadeur();
  elsif p_action = 'eteindre' then
    update public.infos_cleaneroo set valeur = 'non' where cle = 'ambassadeur_emails';
  end if;
  t := public.texte_invitation_ambassadeur(auth.uid());
  if p_action = 'essai' then
    if t is null then raise exception 'pas de code de parrainage sur ce compte'; end if;
    perform public.notifier(auth.uid(), 'cleaneur', 'info', 'info', t ->> 'titre', t ->> 'texte', null); n := 1;
  end if;
  return jsonb_build_object('actif', (select valeur = 'oui' from public.infos_cleaneroo where cle = 'ambassadeur_emails'), 'partis', n,
    'envoyes', (select count(*) from public.invitations_ambassadeur), 'a_envoyer', (select count(*) from public.a_inviter_ambassadeur()),
    'titre', t ->> 'titre', 'texte', t ->> 'texte');
end $$;

revoke all on function public.texte_invitation_ambassadeur(uuid), public.a_inviter_ambassadeur(), public.envoyer_invitations_ambassadeur(), public.emails_ambassadeur(text) from public, anon, authenticated;
grant execute on function public.emails_ambassadeur(text) to authenticated;

-- Pas de référence sur la notification : les applications déjà installées y verraient une mission. Reconnue par son titre, comme la bienvenue.
-- Bouton de l'e-mail : l'espace Ambassadeur. Seul ajout à email_notification(), le reste est inchangé.
do $do$
declare d text := pg_get_functiondef('public.email_notification()'::regprocedure); a text := '  elsif admin and (new.reference is null'; 
begin
  if position('Ouvrir mon espace Ambassadeur' in d) > 0 then return; end if;
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'email_notification a changé : ajout à refaire'; end if;
  execute replace(d, a, E'  elsif new.titre like ''Créons ensemble le réseau Cleaneroo%'' then\n    lien := ''https://cleaneroo.fr/#/ambassadeur''; bouton := ''Ouvrir mon espace Ambassadeur'';\n' || a);
end $do$;

select cron.schedule('invitations-ambassadeur', '37 9 * * *', 'select public.envoyer_invitations_ambassadeur()');
