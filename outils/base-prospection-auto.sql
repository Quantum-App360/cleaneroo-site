-- Prospection, suite (25/12/2026, Michael : « Ceux par mail : géré automatiquement et gratuitement depuis l'espace Cleaneroo ;
-- WhatsApp prêt, je l'envoie moi-même depuis l'espace »). Appliquée avec base-prospection-sheet.sql (migration prospection_v2_2512).
-- 1. Lien personnel : chaque contact a un jeton ; https://cleaneroo.fr/#/invitation/<jeton> note le clic et ouvre la bonne
--    inscription déjà remplie ; https://cleaneroo.fr/#/desinscription/<jeton> le passe en « Ne plus contacter ».
-- 2. E-mails automatiques : chaque matin, au plus 25 professionnels avec une adresse (premier e-mail), puis une seule relance
--    7 jours après s'ils n'ont ni cliqué ni répondu. Lien de désinscription dans chaque e-mail (Resend, offre gratuite).
-- 3. Contacts du jour : la liste priorisée pour l'envoi WhatsApp à un clic (premier message, relance à 3 jours, dernière à 10 jours).
-- 4. Vrais chiffres de demande : clients inscrits dans le département, ajoutés au message seulement s'ils sont au moins 3.

-- Types (25/12/2026, Michael : onglets Conciergeries, Hôtels et campings, Clients) : hôtel et client professionnel en plus ; taille = logements, chambres ou salariés.
alter table public.prospects drop constraint if exists prospects_type_check;
alter table public.prospects add constraint prospects_type_check check (type in ('cleaner', 'sans_siret', 'conciergerie', 'entreprise', 'hotel', 'client_pro'));
alter table public.prospects add column if not exists taille integer check (taille is null or taille between 0 and 100000);
alter table public.prospects add column if not exists jeton uuid not null default gen_random_uuid();
create unique index if not exists prospects_jeton on public.prospects (jeton);
alter table public.prospects add column if not exists email_envoye_le timestamptz;
alter table public.prospects add column if not exists email_relance_le timestamptz;
alter table public.prospects add column if not exists clique_le timestamptz;
alter table public.prospects add column if not exists relances_wa smallint not null default 0;
alter table public.prospects add column if not exists ignore_jusqu date;

create table if not exists public.prospection_reglages (id smallint primary key default 1 check (id = 1), zones text[] not null default '{}',
  emails_par_jour smallint not null default 25 check (emails_par_jour between 0 and 60), emails_actifs boolean not null default true, maj_le timestamptz not null default now());
alter table public.prospection_reglages enable row level security;
drop policy if exists "reglages prospection : admins" on public.prospection_reglages;
create policy "reglages prospection : admins" on public.prospection_reglages for all to authenticated using ((select public.est_admin())) with check ((select public.est_admin()));
insert into public.prospection_reglages (id) values (1) on conflict do nothing;

-- Clients inscrits dans un département (code à 2 ou 3 chiffres), pour un message honnête : nul en dessous de 3.
create or replace function public.demande_departement(p_dep text)
returns integer language sql stable security definer set search_path = '' as $$
  with c as (select case when upper(coalesce(p_dep, '')) ~ '^2[AB]' then '20' else regexp_replace(coalesce(p_dep, ''), '\D', '', 'g') end as code)
  select case when n >= 3 then n else 0 end from (
    select count(*)::int n from public.profils p, c
    where c.code <> '' and p.role = 'client' and not coalesce(p.compte_test, false) and coalesce(p.code_postal, '') <> ''
      and left(p.code_postal, length(c.code)) = c.code) t;
$$;
revoke all on function public.demande_departement(text) from public, anon;
grant execute on function public.demande_departement(text) to authenticated;

-- Lien personnel : clic noté, coordonnées pour pré-remplir l'inscription (jamais rien d'autre).
create or replace function public.prospect_invitation(p_jeton uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare x public.prospects;
begin
  select * into x from public.prospects where jeton = p_jeton and statut <> 'stop';
  if not found then return null; end if;
  update public.prospects set clique_le = coalesce(clique_le, now()), maj_le = now() where id = x.id;
  return jsonb_build_object('type', x.type, 'nom', x.nom, 'telephone', x.telephone, 'email', x.email, 'ville', x.ville);
end $$;
revoke all on function public.prospect_invitation(uuid) from public;
grant execute on function public.prospect_invitation(uuid) to anon, authenticated;

create or replace function public.prospect_desinscrire(p_jeton uuid)
returns text language plpgsql security definer set search_path = '' as $$
begin
  update public.prospects set statut = 'stop', maj_le = now() where jeton = p_jeton;
  return case when found then 'ok' else 'introuvable' end;
end $$;
revoke all on function public.prospect_desinscrire(uuid) from public;
grant execute on function public.prospect_desinscrire(uuid) to anon, authenticated;

-- Contacts du jour pour WhatsApp (administrateurs) : à contacter, ou relance due (3 jours puis 10 jours, 2 relances au plus).
create or replace function public.prospects_du_jour(p_zone text default null, p_limite integer default 50)
returns table(id uuid, type text, nom text, telephone text, ville text, departement text, statut text, relances_wa smallint, contacte_le timestamptz,
              jeton uuid, motif text, note text)
language sql stable security definer set search_path = '' as $$
  select x.id, x.type, x.nom, x.telephone, x.ville, x.departement, x.statut, x.relances_wa, x.contacte_le, x.jeton,
    case when x.statut = 'a_contacter' then 'premier' when x.relances_wa = 0 then 'relance' else 'derniere' end, x.note
  from public.prospects x
  where public.est_admin() and x.telephone ~ '^0[67]' and x.statut in ('a_contacter', 'contacte')
    and (x.ignore_jusqu is null or x.ignore_jusqu <= current_date)
    and (x.statut = 'a_contacter'
         or (x.relances_wa = 0 and x.contacte_le < now() - interval '3 days')
         or (x.relances_wa = 1 and x.contacte_le < now() - interval '10 days'))
    and (p_zone is null or p_zone = '' or x.departement = p_zone or x.zone = p_zone
         or (p_zone = 'zones' and exists (select 1 from public.prospection_reglages r where r.id = 1 and x.departement = any (r.zones))))
    and not exists (select 1 from public.profils p where right(regexp_replace(coalesce(p.telephone, ''), '\D', '', 'g'), 9) = right(x.telephone, 9))
  order by exists (select 1 from public.prospection_reglages r where r.id = 1 and x.departement = any (r.zones)) desc,
    (x.statut = 'contacte') desc,                                   -- relances d'abord : elles sont dues
    (coalesce(x.note, '') ilike '%franchise%' or coalesce(x.note, '') ilike '%Métier à confirmer%') asc,
    (x.type = 'cleaner') desc, x.cree_le
  limit least(greatest(coalesce(p_limite, 50), 1), 200);
$$;
revoke all on function public.prospects_du_jour(text, integer) from public, anon;
grant execute on function public.prospects_du_jour(text, integer) to authenticated;

-- Après un envoi WhatsApp depuis l'espace : contacté, ou relance comptée.
create or replace function public.prospect_whatsapp_envoye(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin() then return 'interdit'; end if;
  update public.prospects set
    relances_wa = case when statut = 'contacte' then least(relances_wa + 1, 2) else relances_wa end,
    statut = case when statut = 'a_contacter' then 'contacte' else statut end,
    contacte_le = now(), maj_le = now()
  where id = p_id and statut in ('a_contacter', 'contacte');
  return case when found then 'ok' else 'introuvable' end;
end $$;
revoke all on function public.prospect_whatsapp_envoye(uuid) from public, anon;
grant execute on function public.prospect_whatsapp_envoye(uuid) to authenticated;

-- E-mails automatiques aux professionnels (premier envoi et une relance), chaque matin, dans la limite du réglage.
create or replace function public.envoyer_emails_prospection()
returns integer language plpgsql security definer set search_path = '' as $$
declare x record; cle text; n integer := 0; lim integer; actif boolean; relance boolean; sujet text; corps text; e text; html text; lien text; stop text; dem integer; dep text;
begin
  select r.emails_par_jour, r.emails_actifs into lim, actif from public.prospection_reglages r where r.id = 1;
  if not coalesce(actif, false) or coalesce(lim, 0) = 0 then return 0; end if;
  select decrypted_secret into cle from vault.decrypted_secrets where name = 'resend_cle' limit 1;
  if cle is null or cle = '' then return 0; end if;
  for x in select p.* from public.prospects p
           where p.email is not null and p.statut in ('a_contacter', 'contacte') and p.clique_le is null
             and p.type <> 'sans_siret'
             and ((p.email_envoye_le is null and p.statut = 'a_contacter')
                  or (p.email_envoye_le < now() - interval '7 days' and p.email_relance_le is null))
             and not exists (select 1 from public.profils q join auth.users u on u.id = q.id where lower(u.email) = lower(p.email))
           order by (p.email_envoye_le is not null) desc, p.cree_le limit lim loop
    relance := x.email_envoye_le is not null;
    lien := 'https://cleaneroo.fr/#/invitation/' || x.jeton;
    stop := 'https://cleaneroo.fr/#/desinscription/' || x.jeton;
    dep := substring(coalesce(x.departement, '') from '^(\d+[AB]?)');
    dem := public.demande_departement(dep);
    sujet := case when relance then 'Votre accès Cleaneroo vous attend'
                  when x.type = 'conciergerie' then 'Vos ménages entre deux voyageurs, programmés tout seuls'
                  when x.type = 'entreprise' then 'Des missions de ménage pour votre équipe, près de chez vous'
                  when x.type = 'hotel' then 'Vos rotations et vos renforts de ménage, sans recruter'
                  when x.type = 'client_pro' then 'L''entretien de vos locaux, simplement'
                  else 'Des missions de ménage près de chez vous' end;
    corps := case when relance then 'Je me permets de revenir vers vous : votre accès à Cleaneroo est prêt, l''inscription prend une minute et reste gratuite et sans engagement.'
      when x.type = 'conciergerie' then 'Cleaneroo met en relation les conciergeries avec des Cleaners vérifiés' || coalesce(' autour de ' || nullif(x.ville, ''), '') || '. Vos calendriers Airbnb ou Booking sont lus automatiquement, les ménages se programment à chaque départ, avec photos avant et après et factures au même endroit.'
      when x.type = 'hotel' then 'Cleaneroo met en relation les hôtels et campings avec des Cleaners vérifiés' || coalesce(' autour de ' || nullif(x.ville, ''), '') || ' : rotations des chambres et des mobil-homes, renforts de saison et parties communes, réservés en quelques clics, avec photos et factures au même endroit.'
      when x.type = 'client_pro' then 'Cleaneroo met en relation les entreprises avec des Cleaners vérifiés' || coalesce(' autour de ' || nullif(x.ville, ''), '') || ' : bureaux, commerces et parties communes, au rythme que vous choisissez, avec le prix connu à l''avance, des photos à chaque passage et les factures au même endroit.'
      else 'Cleaneroo met en relation des professionnels du ménage avec des particuliers, des conciergeries et des entreprises' || coalesce(' autour de ' || nullif(x.ville, ''), '') || '. L''inscription est gratuite et sans engagement : vous choisissez vos missions, vos horaires et votre zone, et le paiement est sécurisé.' end
      || case when dem > 0 and x.type in ('cleaner', 'entreprise') then E'\n\n' || dem || ' clients sont déjà inscrits dans votre département.' else '' end
      || E'\n\n' || 'Nous préparons l''ouverture des réservations et nous vous préviendrons dès qu''elle aura lieu. Votre accès personnel est prêt, vos coordonnées sont déjà remplies.';
    e := replace(replace(replace(corps, '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
    e := replace(replace(e, E'\n\n', '</p><p style="margin:0 0 14px;font-size:17px;line-height:1.5;color:#3A4E55">'), E'\n', '<br>');
    html := '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>'
      || '<body style="margin:0;padding:0;background:#F2F5F7;font-family:Arial,Helvetica,sans-serif;color:#04202A">'
      || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F2F5F7;padding:24px 12px"><tr><td align="center">'
      || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden">'
      || '<tr><td style="background:#04202A;padding:22px 28px" align="center"><img src="https://cleaneroo.fr/assets/img/logo-complet-nuit.png" alt="Cleaneroo" width="150" style="display:block;border:0"></td></tr>'
      || '<tr><td style="padding:28px 28px 8px"><p style="margin:0 0 10px;font-size:17px;color:#3A4E55">Bonjour,</p>'
      || '<h1 style="margin:0 0 14px;font-size:22px;line-height:1.3">' || sujet || '</h1>'
      || '<p style="margin:0 0 14px;font-size:17px;line-height:1.5;color:#3A4E55">' || e || '</p>'
      || '<p style="margin:10px 0 24px"><a href="' || lien || '" style="display:inline-block;background:#0DC88D;color:#04261A;font-weight:bold;font-size:17px;text-decoration:none;border-radius:14px;padding:15px 26px">Ouvrir mon accès</a></p>'
      || '<p style="margin:0 0 18px;font-size:15px;color:#3A4E55">L''équipe Cleaneroo</p></td></tr>'
      || '<tr><td style="padding:16px 28px 24px;border-top:1px solid #E3EAED;font-size:12px;line-height:1.5;color:#5E7178">'
      || 'Vous recevez ce message en tant que professionnel, à partir de coordonnées professionnelles publiques. '
      || '<a href="' || stop || '" style="color:#0A7FA8">Ne plus recevoir de message de Cleaneroo</a> · <a href="https://cleaneroo.fr" style="color:#0A7FA8">cleaneroo.fr</a></td></tr>'
      || '</table></td></tr></table></body></html>';
    perform net.http_post(timeout_milliseconds := 20000, url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || cle, 'Content-Type', 'application/json'),
      body := jsonb_build_object('from', 'Cleaneroo <contact@cleaneroo.fr>', 'to', jsonb_build_array(x.email), 'reply_to', 'contact@cleaneroo.fr',
        'subject', sujet, 'html', html, 'text', 'Bonjour,' || E'\n\n' || corps || E'\n\n' || 'Mon accès : ' || lien || E'\n\n' || 'L''équipe Cleaneroo' || E'\n\n' || 'Ne plus recevoir de message : ' || stop,
        'headers', jsonb_build_object('List-Unsubscribe', '<' || stop || '>')));
    if relance then update public.prospects set email_relance_le = now(), maj_le = now() where id = x.id;
    else update public.prospects set email_envoye_le = now(), statut = 'contacte', contacte_le = coalesce(contacte_le, now()), maj_le = now() where id = x.id; end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.envoyer_emails_prospection() from public, anon, authenticated;
select cron.unschedule('emails-prospection') where exists (select 1 from cron.job where jobname = 'emails-prospection');
select cron.schedule('emails-prospection', '47 9 * * 1-5', 'select public.envoyer_emails_prospection()');
