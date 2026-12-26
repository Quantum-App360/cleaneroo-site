-- APPLIQUÉ en production le 9 décembre 2026 (5 contrôles à true).
-- Message de bienvenue du Cleaner, adapté à son dossier (9 décembre 2026, claude/message-bienvenue-cleaner-9-decembre.md).
-- · Deux heures après la confirmation de l'e-mail, une seule fois par Cleaner, jamais aux comptes de test ni aux salariés d'une
--   société de nettoyage : tâche planifiée toutes les heures (cron « bienvenue-cleaners », à la 23e minute).
-- · Trois ouvertures (dossier complet, commencé, compte créé) et deux listes calculées comme manquesDossier (gestion-pilotage.js) :
--   « Déjà enregistré » et « Ce qu'il faudra pour postuler », avec la phrase d'aide de chaque pièce.
-- · Une notification dans l'espace Cleaner (texte court pour la cloche), envoyée par e-mail avec le mécanisme du 9 décembre
--   (déclencheur email_notification) : l'e-mail porte le texte complet (colonne notifications.corps_email), un bouton
--   « Ouvrir mon dossier » et l'adresse de réponse contact@cleaneroo.fr.
-- · Le même texte en premier message du fil de support (rôle « support »), inséré directement : pas de second e-mail.
-- · Rien pour les Cleaners déjà inscrits : seuls les comptes créés après l'installation de ce script sont concernés
--   (bienvenue_reglage.depuis). Pour les autres, une requête commentée en bas, à lancer seulement avec l'accord de Vincent.
-- · Aucune relance automatique ensuite. Aucun prix touché.
-- Le modèle d'e-mail change pour toutes les notifications : retours à la ligne et listes conservés, titres de liste en gras,
-- réponse possible à contact@cleaneroo.fr, objet sans « · Cleaneroo » quand le titre contient déjà « Cleaneroo ».
-- Rejouable. Tout ou rien.

-- Sécurité : les deux fonctions réécrites doivent être celles connues (email_notification du 9/12 au matin, dossiers_cleaneurs du dépôt),
-- ou déjà mises à jour par ce script. Sinon : arrêt, rien n'est modifié.
do $$
declare v record;
begin
  for v in select * from (values ('email_notification', '8c4280c4bbd1d81bc42ec8b860b3de75', 'reply_to'),
                                 ('dossiers_cleaneurs', 'a2980aa3b4cf109c8752a8ea735331c4', 'bienvenue_le')) t(nom, empreinte, marque) loop
    if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = v.nom and md5(p.prosrc) <> v.empreinte and position(v.marque in p.prosrc) = 0) then
      raise exception '% a changé en base : script arrêté, rien n''a été modifié', v.nom;
    end if;
  end loop;
end $$;

-- 0. Colonnes et réglage -----------------------------------------------------------------------------------------------------
alter table public.profils add column if not exists bienvenue_le timestamptz;
alter table public.notifications add column if not exists corps_email text;   -- texte long réservé à l'e-mail (la cloche garde « texte »)
create table if not exists public.bienvenue_reglage (id boolean primary key default true check (id), depuis timestamptz not null default now());
alter table public.bienvenue_reglage enable row level security;   -- aucune lecture depuis le site
insert into public.bienvenue_reglage (id) values (true) on conflict (id) do nothing;

-- 1. Modèle d'e-mail : paragraphes, retours à la ligne, listes, titres en gras, adresse de réponse -----------------------------
create or replace function public.email_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cle text; adresse text; prenom text; admin boolean; ouvrir boolean; lien text; bouton text; html text;
  esc_titre text; corps text; sujet text;
begin
  select decrypted_secret into cle from vault.decrypted_secrets where name = 'resend_cle' limit 1;
  if cle is null or cle = '' then return new; end if;
  select u.email, p.prenom, (p.role = 'admin'), coalesce(p.notif_email, true) into adresse, prenom, admin, ouvrir
    from auth.users u left join public.profils p on p.id = u.id
   where u.id = new.destinataire and u.email is not null and u.email_confirmed_at is not null;
  if adresse is null or not ouvrir then return new; end if;

  if new.titre like 'Bienvenue chez Cleaneroo%' then
    lien := 'https://cleaneroo.fr/#/compte/cleaneur'; bouton := 'Ouvrir mon dossier';
  elsif admin and (new.reference is null or new.reference like 'support:%') then
    lien := 'https://cleaneroo.fr/gestion.html'; bouton := 'Ouvrir le back-office';
  elsif new.titre = 'Nouveau message' and new.reference is not null then
    lien := 'https://cleaneroo.fr/#/messages/' || replace(new.reference, ':', '%3A'); bouton := 'Lire et répondre';
  elsif new.espace = 'cleaneur' then
    lien := 'https://cleaneroo.fr/#/compte/cleaneur'; bouton := 'Ouvrir mon espace Cleaner';
  else
    lien := 'https://cleaneroo.fr/#/notifications/client'; bouton := 'Voir sur Cleaneroo';
  end if;

  esc_titre := replace(replace(replace(coalesce(new.titre, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
  corps := replace(replace(replace(coalesce(nullif(new.corps_email, ''), new.texte, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
  -- « ## Titre » en début de ligne : titre de liste en gras ; ligne vide : nouveau paragraphe ; retour à la ligne : <br>.
  corps := regexp_replace(corps, '(^|\n)## ([^\n]*)', '\1<b style="color:#04202A">\2</b>', 'g');
  corps := replace(replace(corps, E'\n\n', '</p><p style="margin:0 0 14px;font-size:16px;line-height:1.5;color:#3A4E55">'), E'\n', '<br>');
  html := '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>'
    || '<body style="margin:0;padding:0;background:#F2F5F7;font-family:Arial,Helvetica,sans-serif;color:#04202A">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F2F5F7;padding:24px 12px"><tr><td align="center">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden">'
    || '<tr><td style="background:#04202A;padding:22px 28px" align="center"><img src="https://cleaneroo.fr/assets/img/logo-complet-nuit.png" alt="Cleaneroo" width="150" style="display:block;border:0"></td></tr>'
    || '<tr><td style="padding:28px 28px 8px">'
    || case when coalesce(prenom, '') <> '' then '<p style="margin:0 0 10px;font-size:15px;color:#3A4E55">Bonjour ' || replace(replace(prenom, '<', ''), '>', '') || ',</p>' else '' end
    || '<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3">' || esc_titre || '</h1>'
    || case when corps <> '' then '<p style="margin:0 0 14px;font-size:16px;line-height:1.5;color:#3A4E55">' || corps || '</p>' else '' end
    || '<p style="margin:10px 0 24px"><a href="' || lien || '" style="display:inline-block;background:#0DC88D;color:#04261A;font-weight:bold;font-size:16px;text-decoration:none;border-radius:14px;padding:14px 26px">' || bouton || '</a></p>'
    || '</td></tr><tr><td style="padding:16px 28px 24px;border-top:1px solid #E3EAED;font-size:12px;line-height:1.5;color:#5E7178">'
    || 'Vous recevez cet e-mail parce que vous avez un compte Cleaneroo. Pour ne plus recevoir ces e-mails : page Notifications de votre compte. Une question : répondez simplement à cet e-mail.<br>'
    || 'Cleaneroo ne vous demandera jamais votre mot de passe ni vos coordonnées bancaires par e-mail · <a href="https://cleaneroo.fr" style="color:#0A7FA8">cleaneroo.fr</a>'
    || '</td></tr></table></td></tr></table></body></html>';
  sujet := left(coalesce(new.titre, 'Notification'), 150) || case when coalesce(new.titre, '') ilike '%cleaneroo%' then '' else ' · Cleaneroo' end;

  perform net.http_post(
    timeout_milliseconds := 20000, url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || cle, 'Content-Type', 'application/json'),
    body := jsonb_build_object('from', 'Cleaneroo <noreply@cleaneroo.fr>', 'to', jsonb_build_array(adresse), 'reply_to', 'contact@cleaneroo.fr',
      'subject', sujet, 'html', html,
      'text', coalesce(new.titre, '') || E'\n\n' || replace(coalesce(nullif(new.corps_email, ''), new.texte, ''), '## ', '') || E'\n\n' || lien));
  return new;
exception when others then return new;   -- un e-mail qui ne part pas ne bloque jamais la notification
end $$;
revoke all on function public.email_notification() from public, anon, authenticated;

-- 2. Le texte, calculé sur le dossier ----------------------------------------------------------------------------------------
-- Pièces obligatoires : mêmes types et mêmes noms que DOCUMENTS_CLEANEUR (donnees.js) ; une pièce compte si elle est déposée
-- et pas refusée (comme manquesDossier). Informations : téléphone, ville, SIRET à 14 chiffres, prestations.
create or replace function public.texte_bienvenue_cleaneur(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.profils;
  pieces constant text[][] := array[
    ['photo_identite', 'Photo d''identité', 'prise avec l''appareil photo, elle est montrée à vos clients avant chaque ménage.'],
    ['identite', 'Pièce d''identité', 'carte d''identité ou passeport en cours de validité, recto verso.'],
    ['siret', 'Justificatif SIRET', 'avis de situation INSEE ou extrait Kbis de moins de 3 mois.'],
    ['rc_pro', 'Assurance RC Pro', 'attestation en cours de validité.'],
    ['urssaf', 'Attestation de vigilance URSSAF', 'de moins de 6 mois, à télécharger sur votre espace URSSAF.']];
  i int; fait text[] := '{}'; manque text[] := '{}'; deposees int := 0; manque_n int := 0; cas text; prenom text;
  a_siret boolean; titre text; ouverture text; corps text; message text;
begin
  select * into p from public.profils where id = p_id;
  if not found then return null; end if;
  prenom := coalesce(nullif(btrim(p.prenom), ''), 'et bienvenue');
  a_siret := length(regexp_replace(coalesce(p.siret, ''), '\D', '', 'g')) = 14;
  -- Déjà enregistré (informations)
  if coalesce(p.telephone, '') <> '' then fait := array_append(fait, 'Votre téléphone'); end if;
  if a_siret then fait := array_append(fait, 'Votre numéro SIRET'); end if;
  if coalesce(p.ville, '') <> '' or coalesce(p.code_postal, '') <> '' then
    fait := array_append(fait, 'Votre ville et votre zone d''intervention : ' || coalesce(nullif(p.ville, ''), p.code_postal) || coalesce(', ' || p.zone_km || ' km', ''));
  end if;
  if cardinality(coalesce(p.prestations, '{}')) > 0 then
    fait := array_append(fait, 'Vos prestations (' || cardinality(p.prestations) || ')');
  end if;
  -- Pièces
  for i in 1 .. array_length(pieces, 1) loop
    if exists (select 1 from public.documents_cleaneur d where d.cleaneur_id = p_id and d.type = pieces[i][1] and d.statut <> 'REFUSE') then
      fait := array_append(fait, pieces[i][2]); deposees := deposees + 1;
    else
      manque := array_append(manque, pieces[i][2] || ' : ' || pieces[i][3]); manque_n := manque_n + 1;
    end if;
  end loop;
  -- Informations manquantes, regroupées en une ligne comme dans le document de Vincent
  if coalesce(p.telephone, '') = '' or not a_siret or (coalesce(p.ville, '') = '' and coalesce(p.code_postal, '') = '')
     or cardinality(coalesce(p.prestations, '{}')) = 0 then
    manque := array_append(manque, array_to_string(array_remove(array[
      case when cardinality(coalesce(p.prestations, '{}')) = 0 then 'vos prestations' end,
      case when coalesce(p.ville, '') = '' and coalesce(p.code_postal, '') = '' then 'votre ville et votre zone d''intervention' end,
      case when coalesce(p.telephone, '') = '' then 'votre téléphone' end,
      case when not a_siret then 'votre numéro SIRET' end], null), ', '));
    manque[cardinality(manque)] := upper(left(manque[cardinality(manque)], 1)) || substr(manque[cardinality(manque)], 2) || '.';
    manque_n := manque_n + 1;
  end if;

  cas := case when manque_n = 0 then 'complet' when deposees > 0 then 'commence' else 'cree' end;
  titre := 'Bienvenue chez Cleaneroo, ' || prenom || ' : ' ||
    case cas when 'complet' then 'votre dossier est complet' when 'commence' then 'votre dossier est bien commencé' else 'votre compte est créé' end;
  ouverture := case cas
    when 'complet' then 'Bienvenue chez Cleaneroo. Vous avez tout renseigné et déposé toutes vos pièces : merci. Nous vérifions votre dossier et vous prévenons dès qu''il est validé. Vous n''avez rien d''autre à faire pour l''instant.'
    when 'commence' then 'Bienvenue chez Cleaneroo. Votre dossier est bien commencé : voici où vous en êtes.'
    else 'Bienvenue chez Cleaneroo. Votre compte Cleaner est créé, c''est l''essentiel pour aujourd''hui.' end;

  corps := ouverture
    || case when cardinality(fait) > 0 then E'\n\n## Déjà enregistré\n• ' || array_to_string(fait, E'\n• ') else '' end
    || case when cardinality(manque) > 0 then E'\n\n## Ce qu''il faudra pour postuler\n• ' || array_to_string(manque, E'\n• ') else '' end
    || case when not a_siret then E'\n\nVotre entreprise est en cours de création : le SIRET sera demandé pour valider votre dossier. Le guide « Créer ma micro-entreprise » de votre espace vous accompagne.' else '' end
    || E'\n\nRien ne presse. Nous vous préviendrons un mois avant le démarrage officiel de Cleaneroo pour mettre votre dossier en conformité. À ce moment-là, un dossier complet et validé sera obligatoire pour postuler aux premières missions.'
    || case when cas = 'complet'
         then E'\n\nSi l''une de vos pièces arrive à expiration avant le lancement, nous vous préviendrons.'
         else E'\n\nBon à savoir : le justificatif SIRET et l''attestation de vigilance URSSAF doivent être récents. Vous pouvez attendre notre message pour les déposer.'
              || E'\n\nSi vous préférez avancer dès maintenant, tout se fait depuis votre espace Cleaner, en plusieurs fois si besoin. Un dossier complet est vérifié sans attendre.' end
    || E'\n\nL''inscription reste gratuite et sans engagement. Un Cleaner référencé dans sa ville ouvre sa ville aux clients.'
    || E'\n\nUne question ? Écrivez-nous depuis la messagerie de votre espace, ou à contact@cleaneroo.fr.'
    || E'\n\nVincent et Michael, Cleaneroo';
  message := replace(corps, '## ', '');   -- messagerie du site : titres de liste sans marque
  return jsonb_build_object('cas', cas, 'titre', left(titre, 160),
    'cloche', left(ouverture, 300) || ' Le détail, avec ce qu''il faudra pour postuler, est dans votre messagerie.',
    'corps', corps, 'message', left(message, 2000), 'manques', manque_n, 'deposees', deposees);
end $$;
revoke all on function public.texte_bienvenue_cleaneur(uuid) from public, anon, authenticated;

-- 3. Envoi : une fois par Cleaner, deux heures après la confirmation de l'e-mail ------------------------------------------------
create or replace function public.envoyer_bienvenues() returns integer
language plpgsql security definer set search_path = '' as $$
declare c record; t jsonb; n integer := 0; depuis timestamptz;
begin
  select r.depuis into depuis from public.bienvenue_reglage r;
  if depuis is null then return 0; end if;
  for c in
    select p.id from public.profils p join auth.users u on u.id = p.id
     where 'cleaneur' = any (coalesce(p.statuts, '{}')) and p.role <> 'admin' and p.bienvenue_le is null
       and not p.compte_test and p.banni_le is null and p.employeur_id is null
       and u.created_at >= depuis and u.email_confirmed_at is not null and u.email_confirmed_at <= now() - interval '2 hours'
     order by u.email_confirmed_at limit 50
  loop
    begin
      t := public.texte_bienvenue_cleaneur(c.id);
      if t is null then continue; end if;
      update public.profils set bienvenue_le = now() where id = c.id and bienvenue_le is null;
      if not found then continue; end if;
      insert into public.messages (fil, auteur, role, texte) values ('support:' || c.id, null, 'support', t ->> 'message');
      insert into public.notifications (destinataire, espace, type, niveau, titre, texte, reference, corps_email)
        values (c.id, 'cleaneur', 'info', 'important', t ->> 'titre', left(t ->> 'cloche', 400), 'support:' || c.id, t ->> 'corps');
      n := n + 1;
    exception when others then null;   -- un Cleaner en erreur n'empêche pas les autres ; il sera repris à l'heure suivante
    end;
  end loop;
  return n;
end $$;
revoke all on function public.envoyer_bienvenues() from public, anon, authenticated;

select cron.unschedule('bienvenue-cleaners') where exists (select 1 from cron.job where jobname = 'bienvenue-cleaners');
select cron.schedule('bienvenue-cleaners', '23 * * * *', 'select public.envoyer_bienvenues()');

-- 4. Back-office : « Bienvenue envoyée le » dans les dossiers (nouvelle colonne : la fonction est recréée) ----------------------
drop function if exists public.dossiers_cleaneurs();
create function public.dossiers_cleaneurs()
returns table (id uuid, email text, prenom text, nom text, telephone text, code_postal text, ville text, siret text,
  prestations text[], zone_km smallint, dossier text, dossier_motif text, dossier_soumis_le timestamptz, valide_le timestamptz, cree_le timestamptz,
  bienvenue_le timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_admin() then raise exception 'réservé à l''administration'; end if;
  return query select p.id, u.email::text, p.prenom, p.nom, p.telephone, p.code_postal, p.ville, p.siret, p.prestations, p.zone_km,
    p.dossier, p.dossier_motif, p.dossier_soumis_le, p.valide_le, p.cree_le, p.bienvenue_le
    from public.profils p join auth.users u on u.id = p.id where p.role = 'cleaneur'
    order by (p.dossier = 'A_VERIFIER') desc, p.dossier_soumis_le nulls last, p.cree_le desc;
end;
$$;
revoke all on function public.dossiers_cleaneurs() from public;
grant execute on function public.dossiers_cleaneurs() to authenticated;

-- Contrôles (lecture seule) : tout doit être à true.
select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profils' and column_name = 'bienvenue_le') as colonne_bienvenue,
       exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'notifications' and column_name = 'corps_email') as colonne_corps,
       position('reply_to' in pg_get_functiondef('public.email_notification()'::regprocedure)) > 0 as modele_email,
       exists (select 1 from cron.job where jobname = 'bienvenue-cleaners') as tache_horaire,
       (select depuis from public.bienvenue_reglage) is not null as depuis_fixe;

-- Plus tard, SEULEMENT avec l'accord de Vincent : envoyer aussi la bienvenue aux Cleaners déjà inscrits (prochaine heure pile + 23 min).
--   update public.bienvenue_reglage set depuis = '2026-11-01';
