-- Prospection : e-mails aux clients partout, avec un message honnête là où aucun Cleaner vérifié n'intervient encore
-- (décision de Michael, 25/12/2026 : « chercher les contacts partout » ; dans une zone pas encore couverte, inviter à
-- s'inscrire et prévenir dès qu'un Cleaner vérifié est disponible). Les zones déjà couvertes passent en premier.
-- Aucune promesse de date ni de résultat : Cleaneroo met en relation et n'est jamais tenu de couvrir une zone.
-- 27/12/2026 : fusionné avec les réglages venus après (familles « Cleaners d'abord » et zones de départ, interrupteur des e-mails),
-- pour ne pas les perdre en remplaçant envoyer_emails_prospection. Appliqué en production le 27/12/2026.

alter table public.prospects add column if not exists attente_couverture boolean not null default false;
alter table public.prospects add column if not exists prevenu_couverture_le timestamptz;

-- Nombre de Cleaners vérifiés (dossier validé, non bannis) dont le code postal est dans le département (2A/2B → 20, outre-mer sur 3 chiffres).
create or replace function public.cleaners_valides_departement(p_dep text)
returns integer language sql stable security definer set search_path = '' as $$
  select case when coalesce(p_dep, '') = '' then 0 else (
    select count(*)::int from public.profils p
     where p.dossier = 'VALIDE' and p.banni_le is null
       and (p.role = 'cleaneur' or 'cleaneur' = any(p.statuts))
       and coalesce(p.code_postal, '') like (case when upper(p_dep) in ('2A', '2B') then '20' else p_dep end) || '%') end;
$$;
revoke all on function public.cleaners_valides_departement(text) from public, anon, authenticated;

-- Mise en page commune des e-mails de prospection.
create or replace function public.email_prospect_html(p_sujet text, p_corps text, p_lien text, p_stop text, p_bouton text)
returns text language plpgsql immutable set search_path = '' as $$
declare e text;
begin
  e := replace(replace(replace(p_corps, '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
  e := replace(replace(e, E'\n\n', '</p><p style="margin:0 0 14px;font-size:17px;line-height:1.5;color:#3A4E55">'), E'\n', '<br>');
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>'
    || '<body style="margin:0;padding:0;background:#F2F5F7;font-family:Arial,Helvetica,sans-serif;color:#04202A">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F2F5F7;padding:24px 12px"><tr><td align="center">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden">'
    || '<tr><td style="background:#04202A;padding:22px 28px" align="center"><img src="https://cleaneroo.fr/assets/img/logo-complet-nuit.png" alt="Cleaneroo" width="150" style="display:block;border:0"></td></tr>'
    || '<tr><td style="padding:28px 28px 8px"><p style="margin:0 0 10px;font-size:17px;color:#3A4E55">Bonjour,</p>'
    || '<h1 style="margin:0 0 14px;font-size:22px;line-height:1.3">' || p_sujet || '</h1>'
    || '<p style="margin:0 0 14px;font-size:17px;line-height:1.5;color:#3A4E55">' || e || '</p>'
    || '<p style="margin:10px 0 24px"><a href="' || p_lien || '" style="display:inline-block;background:#0DC88D;color:#04261A;font-weight:bold;font-size:17px;text-decoration:none;border-radius:14px;padding:15px 26px">' || p_bouton || '</a></p>'
    || '<p style="margin:0 0 18px;font-size:15px;color:#3A4E55">L''équipe Cleaneroo</p></td></tr>'
    || '<tr><td style="padding:16px 28px 24px;border-top:1px solid #E3EAED;font-size:12px;line-height:1.5;color:#5E7178">'
    || 'Vous recevez ce message en tant que professionnel, à partir de coordonnées professionnelles publiques. '
    || '<a href="' || p_stop || '" style="color:#0A7FA8">Ne plus recevoir de message de Cleaneroo</a> · <a href="https://cleaneroo.fr" style="color:#0A7FA8">cleaneroo.fr</a></td></tr>'
    || '</table></td></tr></table></body></html>';
end $$;

create or replace function public.envoyer_emails_prospection()
returns integer language plpgsql security definer set search_path = '' as $$
declare x record; cle text; n integer := 0; lim integer; actif boolean; relance boolean; sujet text; corps text; lien text; stop text;
  dem integer; dep text; client boolean; couvert boolean;
begin
  select r.emails_par_jour, r.emails_actifs into lim, actif from public.prospection_reglages r where r.id = 1;
  if not coalesce(actif, false) or coalesce(lim, 0) = 0 then return 0; end if;
  select decrypted_secret into cle from vault.decrypted_secrets where name = 'resend_cle' limit 1;
  if cle is null or cle = '' then return 0; end if;
  for x in select p.*, public.cleaners_valides_departement(substring(coalesce(p.departement, '') from '^(\d+[AB]?)')) as nb_cleaners
             from public.prospects p
           where p.email is not null and p.statut in ('a_contacter', 'contacte') and p.clique_le is null
             and p.type <> 'sans_siret'
             -- Familles et zones de départ choisies au back-office (base-prospection-cleaners-dabord.sql, repris ici le 27/12/2026).
             and exists (select 1 from public.prospection_reglages r where r.id = 1 and public.famille_prospect(p.type) = any (r.familles)
               and (cardinality(coalesce(r.zones, '{}')) = 0 or p.departement = any (r.zones)))
             and ((p.email_envoye_le is null and p.statut = 'a_contacter')
                  or (p.email_envoye_le < now() - interval '7 days' and p.email_relance_le is null))
             and not exists (select 1 from public.profils q join auth.users u on u.id = q.id where lower(u.email) = lower(p.email))
           -- relances d'abord, puis les zones déjà couvertes (ou le recrutement des Cleaners), puis le reste
           order by (p.email_envoye_le is not null) desc,
                    (p.type in ('cleaner', 'entreprise') or public.cleaners_valides_departement(substring(coalesce(p.departement, '') from '^(\d+[AB]?)')) > 0) desc,
                    p.cree_le limit lim loop
    relance := x.email_envoye_le is not null;
    client := x.type in ('conciergerie', 'hotel', 'client_pro');
    couvert := not client or x.nb_cleaners > 0;
    lien := 'https://cleaneroo.fr/#/invitation/' || x.jeton;
    stop := 'https://cleaneroo.fr/#/desinscription/' || x.jeton;
    dep := substring(coalesce(x.departement, '') from '^(\d+[AB]?)');
    dem := public.demande_departement(dep);
    sujet := case when relance then 'Votre accès Cleaneroo vous attend'
                  when not couvert then 'Cleaneroo arrive dans votre secteur : inscrivez-vous en avant-première'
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
      || case when not couvert then E'\n\n' || 'Aucun Cleaner vérifié n''intervient encore dans votre secteur : nous y recrutons en ce moment. '
              || 'Vous pouvez déjà créer votre accès, gratuitement et sans engagement, et nous vous préviendrons par e-mail dès qu''un Cleaner vérifié pourra intervenir près de chez vous.'
              else E'\n\n' || 'Nous préparons l''ouverture des réservations et nous vous préviendrons dès qu''elle aura lieu. Votre accès personnel est prêt, vos coordonnées sont déjà remplies.' end;
    perform net.http_post(timeout_milliseconds := 20000, url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || cle, 'Content-Type', 'application/json'),
      body := jsonb_build_object('from', 'Cleaneroo <contact@cleaneroo.fr>', 'to', jsonb_build_array(x.email), 'reply_to', 'contact@cleaneroo.fr',
        'subject', sujet, 'html', public.email_prospect_html(sujet, corps, lien, stop, 'Ouvrir mon accès'),
        'text', 'Bonjour,' || E'\n\n' || corps || E'\n\n' || 'Mon accès : ' || lien || E'\n\n' || 'L''équipe Cleaneroo' || E'\n\n' || 'Ne plus recevoir de message : ' || stop,
        'headers', jsonb_build_object('List-Unsubscribe', '<' || stop || '>')));
    if relance then update public.prospects set email_relance_le = now(), maj_le = now(), attente_couverture = attente_couverture or not couvert where id = x.id;
    else update public.prospects set email_envoye_le = now(), statut = 'contacte', contacte_le = coalesce(contacte_le, now()), maj_le = now(),
           attente_couverture = not couvert where id = x.id; end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Tous les jours : ceux à qui l'on a dit « pas encore de Cleaner » sont prévenus dès qu'un Cleaner vérifié est inscrit dans leur département.
create or replace function public.prevenir_couverture_prospects()
returns integer language plpgsql security definer set search_path = '' as $$
declare x record; cle text; n integer := 0; sujet text; corps text; lien text; stop text; actif boolean;
begin
  -- Même interrupteur que les e-mails de prospection (27/12/2026) : éteint au back-office, rien ne part.
  select r.emails_actifs into actif from public.prospection_reglages r where r.id = 1;
  if not coalesce(actif, false) then return 0; end if;
  select decrypted_secret into cle from vault.decrypted_secrets where name = 'resend_cle' limit 1;
  if cle is null or cle = '' then return 0; end if;
  for x in select p.* from public.prospects p
            where p.attente_couverture and p.prevenu_couverture_le is null and p.email is not null and p.statut <> 'stop'
              and public.cleaners_valides_departement(substring(coalesce(p.departement, '') from '^(\d+[AB]?)')) > 0
            order by p.cree_le limit 60 loop
    lien := 'https://cleaneroo.fr/#/invitation/' || x.jeton;
    stop := 'https://cleaneroo.fr/#/desinscription/' || x.jeton;
    sujet := 'Un Cleaner vérifié est disponible dans votre secteur';
    corps := 'Comme promis, nous revenons vers vous : un Cleaner vérifié est désormais inscrit sur Cleaneroo dans votre secteur'
      || coalesce(' (' || nullif(x.ville, '') || ')', '') || '.' || E'\n\n'
      || 'Votre accès est prêt : vous pouvez l''ouvrir et préparer vos demandes, gratuitement et sans engagement. Cleaneroo vous met en relation avec des Cleaners vérifiés, qui restent indépendants.';
    perform net.http_post(timeout_milliseconds := 20000, url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || cle, 'Content-Type', 'application/json'),
      body := jsonb_build_object('from', 'Cleaneroo <contact@cleaneroo.fr>', 'to', jsonb_build_array(x.email), 'reply_to', 'contact@cleaneroo.fr',
        'subject', sujet, 'html', public.email_prospect_html(sujet, corps, lien, stop, 'Ouvrir mon accès'),
        'text', 'Bonjour,' || E'\n\n' || corps || E'\n\n' || 'Mon accès : ' || lien || E'\n\n' || 'L''équipe Cleaneroo' || E'\n\n' || 'Ne plus recevoir de message : ' || stop,
        'headers', jsonb_build_object('List-Unsubscribe', '<' || stop || '>')));
    update public.prospects set prevenu_couverture_le = now(), maj_le = now() where id = x.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.prevenir_couverture_prospects() from public, anon, authenticated;
revoke all on function public.envoyer_emails_prospection() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'couverture-prospects';
select cron.schedule('couverture-prospects', '13 10 * * *', 'select public.prevenir_couverture_prospects()');
