-- APPLIQUÉ en production le 9 décembre 2026 (10 h 25), à la demande de Vincent : déclencheur en place, 2 admins. Clé Resend (Vault « resend_cle ») à ranger par Vincent.
-- Toutes les notifications partent aussi par e-mail (9 décembre 2026, demande de Vincent : « notif par mail pour tout le monde »).
-- 1. Chaque ligne ajoutée dans public.notifications (missions, messages, paiements, avis, alertes de l'équipe…) envoie un e-mail
--    à son destinataire, par Resend (noreply@cleaneroo.fr), avec un bouton qui ouvre le bon écran du site.
--    - Messages : un seul e-mail tant que le message précédent n'est pas lu (la notification n'est créée qu'à ce moment-là).
--    - Administrateurs : les alertes de l'équipe (nouvelle inscription Cleaner, pré-inscription CESU, client hors secteur…)
--      arrivent par e-mail avec un bouton vers le back-office (une seule fois : alerter_admins n'envoie plus son propre e-mail).
--    - Chacun peut couper ces e-mails depuis la page Notifications (colonne profils.notif_email, oui par défaut).
-- 2. Message écrit au support par un client ou un Cleaner : les administrateurs sont prévenus (cloche et e-mail). Avant, personne.
--    (La réponse du support à un Cleaner arrivait déjà dans son espace Cleaneur : règle reprise telle quelle.)
-- La clé Resend est lue dans le coffre de Supabase (Vault, nom « resend_cle »). Sans clé, rien ne part et rien ne casse.
-- Rejouable. À exécuter dans l'éditeur SQL de Supabase.

-- 0. Préférence « recevoir les notifications par e-mail » (oui par défaut) ----------------------------------------------------
alter table public.profils add column if not exists notif_email boolean not null default true;
grant update (notif_email) on public.profils to authenticated;

-- 1. E-mail de chaque notification ------------------------------------------------------------------------------------------
create or replace function public.email_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cle text; adresse text; prenom text; admin boolean; ouvrir boolean; lien text; bouton text; html text;
  esc_titre text; esc_texte text;
begin
  select decrypted_secret into cle from vault.decrypted_secrets where name = 'resend_cle' limit 1;
  if cle is null or cle = '' then return new; end if;
  select u.email, p.prenom, (p.role = 'admin'), coalesce(p.notif_email, true) into adresse, prenom, admin, ouvrir
    from auth.users u left join public.profils p on p.id = u.id
   where u.id = new.destinataire and u.email is not null and u.email_confirmed_at is not null;
  if adresse is null or not ouvrir then return new; end if;

  if admin and (new.reference is null or new.reference like 'support:%') then
    lien := 'https://cleaneroo.fr/gestion.html'; bouton := 'Ouvrir le back-office';
  elsif new.titre = 'Nouveau message' and new.reference is not null then
    lien := 'https://cleaneroo.fr/#/messages/' || replace(new.reference, ':', '%3A'); bouton := 'Lire et répondre';
  elsif new.espace = 'cleaneur' then
    lien := 'https://cleaneroo.fr/#/compte/cleaneur'; bouton := 'Ouvrir mon espace Cleaner';
  else
    lien := 'https://cleaneroo.fr/#/notifications/client'; bouton := 'Voir sur Cleaneroo';
  end if;

  esc_titre := replace(replace(replace(coalesce(new.titre, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
  esc_texte := replace(replace(replace(coalesce(new.texte, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
  html := '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>'
    || '<body style="margin:0;padding:0;background:#F2F5F7;font-family:Arial,Helvetica,sans-serif;color:#04202A">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F2F5F7;padding:24px 12px"><tr><td align="center">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden">'
    || '<tr><td style="background:#04202A;padding:22px 28px" align="center"><img src="https://cleaneroo.fr/assets/img/logo-complet-nuit.png" alt="Cleaneroo" width="150" style="display:block;border:0"></td></tr>'
    || '<tr><td style="padding:28px 28px 8px">'
    || case when coalesce(prenom, '') <> '' then '<p style="margin:0 0 10px;font-size:15px;color:#3A4E55">Bonjour ' || replace(replace(prenom, '<', ''), '>', '') || ',</p>' else '' end
    || '<h1 style="margin:0 0 10px;font-size:22px;line-height:1.3">' || esc_titre || '</h1>'
    || case when esc_texte <> '' then '<p style="margin:0 0 20px;font-size:16px;line-height:1.5;color:#3A4E55">' || esc_texte || '</p>' else '' end
    || '<p style="margin:0 0 24px"><a href="' || lien || '" style="display:inline-block;background:#0DC88D;color:#04261A;font-weight:bold;font-size:16px;text-decoration:none;border-radius:14px;padding:14px 26px">' || bouton || '</a></p>'
    || '</td></tr><tr><td style="padding:16px 28px 24px;border-top:1px solid #E3EAED;font-size:12px;line-height:1.5;color:#5E7178">'
    || 'Vous recevez cet e-mail parce que vous avez un compte Cleaneroo. Pour ne plus recevoir ces e-mails : page Notifications de votre compte.<br>'
    || 'Cleaneroo ne vous demandera jamais votre mot de passe ni vos coordonnées bancaires par e-mail · <a href="https://cleaneroo.fr" style="color:#0A7FA8">cleaneroo.fr</a>'
    || '</td></tr></table></td></tr></table></body></html>';

  perform net.http_post(
    timeout_milliseconds := 20000, url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || cle, 'Content-Type', 'application/json'),
    body := jsonb_build_object('from', 'Cleaneroo <noreply@cleaneroo.fr>', 'to', jsonb_build_array(adresse),
      'subject', left(coalesce(new.titre, 'Notification'), 120) || ' · Cleaneroo', 'html', html,
      'text', coalesce(new.titre, '') || E'\n\n' || coalesce(new.texte, '') || E'\n\n' || lien));
  return new;
exception when others then return new;   -- un e-mail qui ne part pas ne bloque jamais la notification
end $$;
revoke all on function public.email_notification() from public, anon, authenticated;
drop trigger if exists email_notification on public.notifications;
create trigger email_notification after insert on public.notifications for each row execute function public.email_notification();

-- Alertes de l'équipe : la notification de chaque admin envoie maintenant son e-mail (plus de double envoi).
create or replace function public.alerter_admins(p_titre text, p_texte text) returns void language plpgsql security definer set search_path to '' as $$
declare a record;
begin
  for a in select p.id from public.profils p where p.role = 'admin' loop
    perform public.notifier(a.id, 'client', 'alerte', 'urgent', p_titre, p_texte, null);
  end loop;
end $$;
revoke all on function public.alerter_admins(text, text) from public, anon, authenticated;

-- 2. Messagerie : le support est prévenu, la réponse du support arrive dans le bon espace ----------------------------------------
create or replace function public.envoyer_message(p_fil text, p_texte text, p_photo text DEFAULT ''::text)
 returns text language plpgsql security definer set search_path = '' as $$
declare v_texte text; r text := public.role_dans_fil(p_fil); d public.demandes; dest uuid; espace text; a record; qui text;
begin
  if r is null then return 'interdit'; end if;
  if coalesce(trim(p_texte), '') = '' and coalesce(p_photo, '') = '' then return 'vide'; end if;
  if coalesce(p_photo, '') <> '' and p_photo not like replace(p_fil, ':', '-') || '/%' then return 'invalide'; end if;
  -- Coordonnées masquées (23/11/2026) : plus de passage en direct par la messagerie.
  v_texte := public.masquer_coordonnees(left(trim(coalesce(p_texte, '')), 2000));
  if v_texte <> left(trim(coalesce(p_texte, '')), 2000) and r <> 'support' then
    perform public.noter_tentative(auth.uid(), p_fil, p_texte, case when r = 'cleaneur' then 'cleaneur' else 'client' end);
  end if;
  insert into public.messages (fil, auteur, role, texte, photo) values (p_fil, auth.uid(), r, v_texte, coalesce(p_photo, ''));
  if p_fil like 'support:%' then
    if r = 'support' then
      dest := substr(p_fil, 9)::uuid;
      espace := case when exists (select 1 from public.profils pr where pr.id = dest and (pr.espace = 'cleaneur' or 'cleaneur' = any (coalesce(pr.statuts, '{}'))))
                     then 'cleaneur' else 'client' end;
    else
      -- Message d'un client ou d'un Cleaner au support : chaque admin est prévenu (une fois tant que ce n'est pas lu).
      select coalesce(nullif(trim(coalesce(p.prenom, '') || ' ' || coalesce(p.nom, '')), ''), 'Un utilisateur') into qui from public.profils p where p.id = auth.uid();
      for a in select p.id from public.profils p where p.role = 'admin' and p.id <> auth.uid() loop
        if not exists (select 1 from public.notifications n where n.destinataire = a.id and n.reference = p_fil and not n.lu) then
          perform public.notifier(a.id, 'client', 'info', 'important', 'Message au support : ' || coalesce(qui, 'Un utilisateur'),
            left(coalesce(nullif(v_texte, ''), 'Photo'), 300), p_fil);
        end if;
      end loop;
    end if;
  else
    select * into d from public.demandes where reference = p_fil;
    if r = 'client' then dest := d.cleaneur_id; espace := 'cleaneur';
    elsif r = 'cleaneur' then dest := d.client_id; espace := 'client';
    else dest := d.client_id; espace := 'client'; end if;
  end if;
  if dest is not null and not exists (select 1 from public.notifications n where n.destinataire = dest and n.reference = p_fil
      and n.titre = 'Nouveau message' and not n.lu) then
    perform public.notifier(dest, espace, 'info', 'important', 'Nouveau message', left(coalesce(nullif(v_texte, ''), 'Photo'), 120), p_fil);
  end if;
  return 'ok';
end $$;

-- Contrôles (lecture seule) --------------------------------------------------------------------------------------------------
-- cle_resend doit être true : sinon aucun e-mail ne part (ranger la clé : voir la note en bas du fichier).
select exists (select 1 from vault.decrypted_secrets where name = 'resend_cle') as cle_resend,
       exists (select 1 from pg_extension where extname = 'pg_net') as pg_net,
       exists (select 1 from pg_trigger where tgname = 'email_notification') as declencheur,
       (select count(*) from public.profils where role = 'admin') as nb_admins;

-- Note : ranger la clé Resend (à faire par Vincent ou Michael, une seule fois, la clé n'est écrite nulle part ailleurs) :
--   select vault.create_secret('re_…la_clé…', 'resend_cle');
-- Si elle existe déjà sous ce nom et doit être changée : Supabase → Project Settings → Vault → resend_cle → modifier.
