-- Messagerie du back-office (24/12/2026, Michael) : un administrateur peut modifier ou supprimer SON message tant que la
-- personne ne l'a pas lu. La notification « Nouveau message » non lue suit (texte remplacé, ou retirée s'il ne reste rien).
-- L'e-mail de notification, lui, part dès l'envoi : il ne peut pas être rappelé (dit dans le back-office).

create or replace function public.modifier_message(p_id uuid, p_texte text)
returns text language plpgsql security definer set search_path to '' as $$
declare v public.messages; t text := left(trim(coalesce(p_texte, '')), 2000);
begin
  if not public.est_admin() then return 'interdit'; end if;
  select * into v from public.messages where id = p_id;
  if not found then return 'introuvable'; end if;
  if v.auteur is distinct from auth.uid() or v.role <> 'support' then return 'interdit'; end if;
  if v.lu or v.lu_le is not null then return 'deja_lu'; end if;
  if t = '' then return 'vide'; end if;
  update public.messages set texte = t where id = p_id;
  update public.notifications set texte = left(t, 120)
   where reference = v.fil and titre = 'Nouveau message' and not lu and texte = left(coalesce(nullif(v.texte, ''), 'Photo'), 120);
  return 'ok';
end $$;

create or replace function public.supprimer_message(p_id uuid)
returns text language plpgsql security definer set search_path to '' as $$
declare v public.messages; reste public.messages;
begin
  if not public.est_admin() then return 'interdit'; end if;
  select * into v from public.messages where id = p_id;
  if not found then return 'introuvable'; end if;
  if v.auteur is distinct from auth.uid() or v.role <> 'support' then return 'interdit'; end if;
  if v.lu or v.lu_le is not null then return 'deja_lu'; end if;
  if coalesce(v.photo, '') <> '' then return 'photo'; end if;   -- le back-office n'envoie pas de photo
  delete from public.messages where id = p_id;
  -- Notification non lue : reprend le dernier message de l'équipe encore non lu, sinon retirée.
  select * into reste from public.messages where fil = v.fil and role = 'support' and not lu order by cree_le desc limit 1;
  if found then
    update public.notifications set texte = left(coalesce(nullif(reste.texte, ''), 'Photo'), 120)
     where reference = v.fil and titre = 'Nouveau message' and not lu;
  else
    delete from public.notifications where reference = v.fil and titre = 'Nouveau message' and not lu;
  end if;
  return 'ok';
end $$;

revoke all on function public.modifier_message(uuid, text) from public, anon;
revoke all on function public.supprimer_message(uuid) from public, anon;
grant execute on function public.modifier_message(uuid, text) to authenticated;
grant execute on function public.supprimer_message(uuid) to authenticated;

-- Bienvenue des nouveaux clients (24/12/2026, Michael : « envoi automatique à l'inscription »). Comme celle des Cleaners :
-- un message dans la messagerie (fil support) et une notification avec e-mail, une seule fois (profils.bienvenue_le).
-- Seulement les comptes créés à partir de bienvenue_reglage.depuis_clients (pas d'envoi rétroactif) et e-mail confirmé.
alter table public.bienvenue_reglage add column if not exists depuis_clients timestamptz;
update public.bienvenue_reglage set depuis_clients = coalesce(depuis_clients, now());

create or replace function public.texte_bienvenue_client(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare p public.profils; prenom text; pro boolean; ouvert boolean; message text;
begin
  select * into p from public.profils where id = p_id;
  if not found then return null; end if;
  prenom := nullif(btrim(coalesce(p.prenom, '')), '');
  pro := coalesce(p.espace, 'particulier') <> 'particulier';
  ouvert := exists (select 1 from public.infos_cleaneroo i where i.cle = 'reservations_ouvertes' and i.valeur = 'oui');
  message := 'Bonjour' || coalesce(' ' || prenom, '') || E',\n\nBienvenue sur Cleaneroo, et merci pour votre inscription !\n\n'
    || case when pro
         then 'Votre espace professionnel est prêt. Vous pourrez y enregistrer vos locaux, réserver vos interventions de ménage en quelques minutes, suivre l''arrivée de votre Cleaner, voir les photos avant et après, et retrouver toutes vos factures.'
         else 'Votre espace client est prêt. Vous pourrez y réserver vos interventions de ménage en quelques minutes, suivre l''arrivée de votre Cleaner, voir les photos avant et après, et retrouver vos factures.' end
    || E'\n\n'
    || case when ouvert
         then 'Vous pouvez réserver dès maintenant depuis votre espace. Pensez à enregistrer ' || case when pro then 'vos locaux' else 'votre logement' end || ' dans « Mes biens » : vos prochaines réservations se feront en un clic.'
         else 'Les réservations ouvrent très bientôt : nous vous préviendrons dès l''ouverture. D''ici là, vous pouvez déjà enregistrer ' || case when pro then 'vos locaux' else 'votre logement' end || ' dans « Mes biens » pour gagner du temps le jour venu.' end
    || E'\n\nUne question ? Répondez simplement à ce message, nous sommes là pour vous aider.\n\nÀ très bientôt,\nL''équipe Cleaneroo';
  return jsonb_build_object('titre', left('Bienvenue chez Cleaneroo' || coalesce(', ' || prenom, ''), 160),
    'cloche', 'Votre espace est prêt. Votre message de bienvenue vous attend dans votre messagerie.',
    'corps', message, 'message', left(message, 2000));
end $$;

create or replace function public.envoyer_bienvenues_clients()
returns integer language plpgsql security definer set search_path to '' as $$
declare c record; t jsonb; n integer := 0; depuis timestamptz;
begin
  select r.depuis_clients into depuis from public.bienvenue_reglage r;
  if depuis is null then return 0; end if;
  for c in
    select p.id from public.profils p join auth.users u on u.id = p.id
     where p.role = 'client' and not ('cleaneur' = any (coalesce(p.statuts, '{}'))) and p.bienvenue_le is null
       and not p.compte_test and p.banni_le is null and p.employeur_id is null
       and u.created_at >= depuis and u.email_confirmed_at is not null
     order by u.email_confirmed_at limit 50
  loop
    begin
      t := public.texte_bienvenue_client(c.id);
      if t is null then continue; end if;
      update public.profils set bienvenue_le = now() where id = c.id and bienvenue_le is null;
      if not found then continue; end if;
      insert into public.messages (fil, auteur, role, texte) values ('support:' || c.id, null, 'support', t ->> 'message');
      insert into public.notifications (destinataire, espace, type, niveau, titre, texte, reference, corps_email)
        values (c.id, 'client', 'info', 'important', t ->> 'titre', left(t ->> 'cloche', 400), 'support:' || c.id, t ->> 'corps');
      n := n + 1;
    exception when others then null;   -- repris au passage suivant
    end;
  end loop;
  return n;
end $$;
revoke all on function public.texte_bienvenue_client(uuid) from public, anon, authenticated;
revoke all on function public.envoyer_bienvenues_clients() from public, anon, authenticated;

select cron.schedule('bienvenue-clients', '*/10 * * * *', 'select public.envoyer_bienvenues_clients()');
