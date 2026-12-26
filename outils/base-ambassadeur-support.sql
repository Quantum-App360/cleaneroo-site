-- Programme Ambassadeur par la messagerie du support (26/12/2026, Michael : « le message pour les ambassadeurs devait être envoyé depuis le
-- support Cleaneroo », « écris une version pour les clients : ils sont concernés comme les autres », « aussi aux nouveaux inscrits 2 jours
-- après leur inscription, directement dans la messagerie support »).
-- 1. texte_invitation_ambassadeur_client() : version pour les clients (particuliers, entreprises). Avantages réels de recompenser_parrainage :
--    Cleaner venu par le lien et 3 missions terminées = 3 réservations sans frais de service ; proche venu par le lien et 1er ménage terminé =
--    1 réservation sans frais de service, puis 2 de plus après son 3e ménage ; 3 personnes récompensées = plus de frais de service 3 mois,
--    10 = 12 mois ; 10 récompenses par an au plus ; jamais d'argent.
-- 2. poster_support() : message de l'équipe dans le fil « Support » de la personne + notification « Nouveau message ».
-- 3. envoyer_invitations_ambassadeur() (cron invitations-ambassadeur) : Cleaners ET clients, 2 jours après la confirmation de leur adresse,
--    par la messagerie du support (au plus 8 par passage : la notification part aussi par e-mail, limité par Resend).

create table if not exists public.invitations_ambassadeur_client (
  profil_id uuid primary key references public.profils(id) on delete cascade,
  envoye_le timestamptz not null default now());
alter table public.invitations_ambassadeur_client enable row level security;
drop policy if exists "invitations client : admin" on public.invitations_ambassadeur_client;
create policy "invitations client : admin" on public.invitations_ambassadeur_client for select using ((select public.est_admin()));

create or replace function public.texte_invitation_ambassadeur_client(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('titre', 'Aidez-nous à ouvrir Cleaneroo près de chez vous', 'texte',
    'Vous faites partie des tout premiers inscrits sur Cleaneroo : merci, c''est avec vous que le réseau commence.' || E'\n\n'
    || 'Avant d''ouvrir les réservations, il nous faut assez de Cleaners vérifiés dans chaque secteur. Vous connaissez sûrement des personnes sérieuses qui font du ménage autour de vous : '
    || case when z.cesu then 'avec ou sans SIRET, elles ont leur place.' else 'invitez-les.' end || E'\n\n'
    || 'Un indépendant, avec SIRET' || E'\n'
    || 'Il est à son compte et choisit ses missions. Envoyez-lui votre lien personnel :' || E'\n' || z.lien_cleaner || E'\n\n'
    || case when z.cesu then 'Une personne sans SIRET, en CESU' || E'\n'
       || 'Elle est salariée d''un particulier, qui la déclare et la paie. C''est gratuit pour elle, sans entreprise à créer. Envoyez-lui cette page :' || E'\n' || 'https://cleaneroo.fr/sans-siret/' || E'\n\n' else '' end
    || 'Vos proches aussi' || E'\n'
    || 'Un ami, un voisin ou un parent a besoin d''aide pour son ménage ? Envoyez-lui votre lien :' || E'\n' || z.lien_client || E'\n\n'
    || 'Ce que vous y gagnez' || E'\n'
    || '• Un Cleaner venu par votre lien a terminé 3 missions : 3 réservations sans frais de service pour vous.' || E'\n'
    || '• Un proche venu par votre lien a terminé son premier ménage : 1 réservation sans frais de service, puis 2 de plus après son 3e ménage.' || E'\n'
    || '• 3 personnes récompensées : plus aucuns frais de service pendant 3 mois ; 10 personnes : pendant 12 mois.' || E'\n'
    || 'Jusqu''à 10 récompenses par an. Rien n''est versé en argent.' || E'\n\n'
    || 'Rien n''est obligatoire. Les avantages s''utilisent une fois les réservations ouvertes. Nous vous préviendrons dès l''ouverture.' || E'\n\n'
    || 'Merci de faire partie de l''aventure,' || E'\n' || 'L''équipe Cleaneroo')
  from public.profils p
  cross join lateral (select public.territoire_recrutement(p.code_postal) t) a
  cross join lateral (select coalesce(public.cesu_visible() and (coalesce(p.code_postal, '') = '' or public.cesu_territoire_ok(p.code_postal)), false) cesu,
    case when public.territoire_om(trim(p.code_postal)) is not null then 'https://cleaneroo.fr/recrutement-' || a.t || '/?parrain=' else 'https://cleaneroo.fr/cleaneur/?parrain=' end || p.code_parrainage lien_cleaner,
    'https://cleaneroo.fr/?parrain=' || p.code_parrainage lien_client) z
  where p.id = p_id and p.code_parrainage is not null;
$$;
revoke all on function public.texte_invitation_ambassadeur_client(uuid) from public, anon, authenticated;

create or replace function public.poster_support(p_dest uuid, p_espace text, p_titre text, p_texte text) returns void
language plpgsql security definer set search_path = public as $$
declare f text := 'support:' || p_dest; auteur uuid := (select id from public.profils where role = 'admin' order by cree_le limit 1);
begin
  insert into public.messages (fil, auteur, role, texte, photo)
    values (f, auteur, 'support', left(p_titre || E'\n\n' || regexp_replace(p_texte, '(^|\n)## ', '\1', 'g'), 2000), '');
  if not exists (select 1 from public.notifications n where n.destinataire = p_dest and n.reference = f and n.titre = 'Nouveau message' and not n.lu) then
    perform public.notifier(p_dest, p_espace, 'info', 'important', 'Nouveau message', left(p_titre, 120), f);
  end if;
end $$;
revoke all on function public.poster_support(uuid, text, text, text) from public, anon, authenticated;

create or replace function public.envoyer_invitations_ambassadeur() returns integer
language plpgsql security definer set search_path = public as $$
declare c uuid; t jsonb; n integer := 0; reste integer;
begin
  if coalesce((select valeur from public.infos_cleaneroo where cle = 'ambassadeur_emails'), 'non') <> 'oui' then return 0; end if;
  reste := least(8, 40 - (select count(*) from public.invitations_ambassadeur where envoye_le > now() - interval '20 hours')
                       - (select count(*) from public.invitations_ambassadeur_client where envoye_le > now() - interval '20 hours'));
  if reste <= 0 then return 0; end if;
  -- Cleaners (liste a_inviter_ambassadeur : adresse confirmée depuis 2 jours, pas encore invité).
  for c in select x from public.a_inviter_ambassadeur() x limit reste loop
    begin
      t := public.texte_invitation_ambassadeur(c);
      if t is null then continue; end if;
      insert into public.invitations_ambassadeur (profil_id) values (c) on conflict do nothing;
      if not found then continue; end if;
      perform public.poster_support(c, 'cleaneur', t ->> 'titre', t ->> 'texte');
      n := n + 1;
    exception when others then null;
    end;
  end loop;
  if n >= reste then return n; end if;
  -- Clients (particuliers, entreprises), mêmes délais.
  for c in select p.id from public.profils p join auth.users u on u.id = p.id
            where not ('cleaneur' = any (coalesce(p.statuts, '{}'))) and coalesce(p.espace, '') <> 'cleaneur' and p.role <> 'admin'
              and p.code_parrainage is not null and not coalesce(p.compte_test, false) and p.banni_le is null
              and u.email_confirmed_at <= now() - interval '2 days'
              and not exists (select 1 from public.invitations_ambassadeur_client i where i.profil_id = p.id)
            order by u.email_confirmed_at limit reste - n loop
    begin
      t := public.texte_invitation_ambassadeur_client(c);
      if t is null then continue; end if;
      insert into public.invitations_ambassadeur_client (profil_id) values (c) on conflict do nothing;
      if not found then continue; end if;
      perform public.poster_support(c, 'client', t ->> 'titre', t ->> 'texte');
      n := n + 1;
    exception when others then null;
    end;
  end loop;
  return n;
end $$;
revoke all on function public.envoyer_invitations_ambassadeur() from public, anon, authenticated;

-- Déjà invités le 26/12 au soir par la messagerie : les 48 Cleaners ne sont pas réinvités.
insert into public.invitations_ambassadeur (profil_id)
  select substr(m.fil, 9)::uuid from public.messages m
   where m.fil like 'support:%' and m.texte like 'Créons ensemble le réseau Cleaneroo%'
     and exists (select 1 from public.profils p where p.id = substr(m.fil, 9)::uuid)
on conflict do nothing;
