-- Alertes de l'équipe (3 décembre 2026, demande de Vincent après la pré-inscription CESU de Lanto, passée inaperçue).
-- 1. Chaque alerte de l'équipe (public.alerter_admins : nouvelle pré-inscription CESU, nouveau Cleaner, adresse client hors secteur,
--    inscriptions en panne…) part aussi par e-mail aux administrateurs, par Resend (noreply@cleaneroo.fr), en plus de la cloche.
--    La clé Resend est rangée dans le coffre de Supabase (Vault) sous le nom « resend_cle » : elle n'est écrite nulle part ailleurs.
--    Sans clé, rien ne part et rien ne casse : la cloche continue de fonctionner.
-- 2. Fiche d'un salarié CESU pour la gestion : coordonnées et ce qui manque au dossier (public.cesu_fiche_salarie).
-- Rejouable. À exécuter dans l'éditeur SQL de Supabase.

-- 1. E-mail à l'équipe -------------------------------------------------------------------------------------------------------
create or replace function public.email_equipe(p_titre text, p_texte text) returns void
language plpgsql security definer set search_path = '' as $$
declare cle text; dest jsonb; html text;
begin
  select decrypted_secret into cle from vault.decrypted_secrets where name = 'resend_cle' limit 1;
  if cle is null or cle = '' then return; end if;
  select jsonb_agg(u.email) into dest from public.profils p join auth.users u on u.id = p.id where p.role = 'admin' and u.email is not null;
  if dest is null then return; end if;
  html := '<div style="font-family:Arial,Helvetica,sans-serif;color:#04202A;max-width:520px">'
       || '<p style="font-size:13px;color:#5E7178;margin:0 0 6px">Alerte Cleaneroo</p>'
       || '<h2 style="margin:0 0 10px;font-size:20px">' || replace(replace(coalesce(p_titre, ''), '<', '&lt;'), '>', '&gt;') || '</h2>'
       || '<p style="font-size:15px;line-height:1.5;margin:0 0 18px">' || replace(replace(coalesce(p_texte, ''), '<', '&lt;'), '>', '&gt;') || '</p>'
       || '<p><a href="https://cleaneroo.fr/gestion.html" style="display:inline-block;background:#0DC88D;color:#04261A;font-weight:bold;text-decoration:none;border-radius:12px;padding:12px 22px">Ouvrir le back-office</a></p>'
       || '<p style="font-size:12px;color:#5E7178">E-mail envoyé aux administrateurs de Cleaneroo.</p></div>';
  perform net.http_post(
    timeout_milliseconds := 20000, url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || cle, 'Content-Type', 'application/json'),
    body := jsonb_build_object('from', 'Cleaneroo <noreply@cleaneroo.fr>', 'to', dest,
                               'subject', 'Cleaneroo · ' || left(coalesce(p_titre, 'Alerte'), 120), 'html', html));
exception when others then null;   -- un e-mail qui ne part pas ne bloque jamais une inscription
end $$;
revoke all on function public.email_equipe(text, text) from public, anon, authenticated;

create or replace function public.alerter_admins(p_titre text, p_texte text) returns void language plpgsql security definer set search_path to '' as $$
declare a record;
begin
  for a in select p.id from public.profils p where p.role = 'admin' loop
    perform public.notifier(a.id, 'client', 'alerte', 'urgent', p_titre, p_texte, null);
  end loop;
  perform public.email_equipe(p_titre, p_texte);
end $$;
revoke all on function public.alerter_admins(text, text) from public, anon, authenticated;

-- Essai d'envoi depuis le back-office (bouton « M'envoyer un e-mail d'essai »).
create or replace function public.essai_email_equipe() returns text language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin() then raise exception 'Réservé aux administrateurs'; end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'resend_cle') then return 'sans_cle'; end if;
  perform public.email_equipe('E-mail d''essai', 'Les alertes de l''équipe arrivent bien par e-mail.');
  return 'envoye';
end $$;
revoke all on function public.essai_email_equipe() from public, anon;
grant execute on function public.essai_email_equipe() to authenticated;

-- 2. Fiche d'un salarié CESU ---------------------------------------------------------------------------------------------------
create or replace function public.cesu_fiche_salarie(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not public.est_admin() then raise exception 'Réservé aux administrateurs'; end if;
  select jsonb_build_object(
    'id', c.id, 'prenom', p.prenom, 'nom', p.nom, 'telephone', p.telephone, 'email', u.email,
    'email_confirme', u.email_confirmed_at is not null, 'derniere_connexion', u.last_sign_in_at,
    'statut', c.statut, 'code_postal', c.code_postal, 'ville', c.ville, 'rayon_km', c.rayon_km, 'cree_le', c.cree_le,
    'experience_ans', c.experience_ans, 'presentation', c.presentation, 'taches', to_jsonb(c.taches), 'creneaux', c.creneaux,
    'salaire_souhaite_c', c.salaire_souhaite_c,
    'identite', (select d.statut from public.documents_cleaneur d where d.cleaneur_id = c.id and d.type = 'identite' order by d.cree_le desc limit 1),
    'manques', to_jsonb(array_remove(array[
      case when not exists (select 1 from public.documents_cleaneur d where d.cleaneur_id = c.id and d.type = 'identite') then 'Pièce d''identité' end,
      case when cardinality(c.taches) = 0 then 'Tâches qu''elle ou il sait faire' end,
      case when c.creneaux = '{}'::jsonb then 'Créneaux de disponibilité' end,
      case when btrim(c.presentation) = '' then 'Présentation' end,
      case when u.email_confirmed_at is null then 'Confirmation de l''adresse e-mail' end], null)))
  into r
  from public.cesu_profils c join auth.users u on u.id = c.id left join public.profils p on p.id = c.id
  where c.id = p_id;
  if r is null then raise exception 'Profil introuvable'; end if;
  return r;
end $$;
revoke all on function public.cesu_fiche_salarie(uuid) from public, anon;
grant execute on function public.cesu_fiche_salarie(uuid) to authenticated;

-- Clé Resend (à faire par Vincent, une seule fois, dans SON navigateur ; ne jamais l'écrire dans un fichier) :
--   select vault.create_secret('re_…', 'resend_cle', 'Clé Resend des alertes de l''équipe');
-- Pour la remplacer : select vault.update_secret((select id from vault.secrets where name = 'resend_cle'), 're_…');
