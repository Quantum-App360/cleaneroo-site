-- « Pour un proche » (24/12/2026, Michael) : réserver une prestation pour un parent, un enfant ou un autre proche.
-- Celui qui réserve reste le client (il paie, reçoit la facture, valide la fin). Le proche a une page sans compte
-- (#/proche/<référence>/<jeton>) : date, Cleaner (prénom, photo), mot de passe du jour, « Tout s'est bien passé »,
-- « Signaler un souci ». Le Cleaner voit le mot de passe dans sa mission et le donne en arrivant (contre les faux intervenants).
-- Aucun frais pour Cleaneroo : e-mails par Resend (déjà utilisé) si le proche a une adresse ; sinon le client lui transmet
-- le lien depuis son propre téléphone (WhatsApp, SMS). Aucune donnée de santé. Effacé 6 mois après la prestation.

create table if not exists public.proches_demande (
  demande_id uuid primary key references public.demandes(id) on delete cascade,
  reference text not null unique,
  prenom text not null,
  lien text not null default 'autre',
  email text,
  telephone text,
  jeton uuid not null default gen_random_uuid(),
  mot text not null,
  retours jsonb not null default '[]',
  emails_envoyes text[] not null default '{}',
  sans_email boolean not null default false,
  cree_le timestamptz not null default now()
);
alter table public.proches_demande enable row level security;   -- aucune règle : lu et écrit seulement par les fonctions ci-dessous
revoke all on public.proches_demande from anon, authenticated;

create or replace function public.mot_du_jour() returns text language sql volatile set search_path to '' as $$
  select (array['SOLEIL','JARDIN','ORANGE','PIANO','ETOILE','CERISE','NUAGE','VOILIER','LAVANDE','MONTAGNE','OLIVIER',
                'PAPILLON','CITRON','FORET','RIVIERE','TULIPE','CANNELLE','MIMOSA','FALAISE','COQUELICOT'])[1 + floor(random() * 20)::int]
         || ' ' || (10 + floor(random() * 90)::int)::text $$;

-- E-mail au proche (gratuit, Resend) : une seule fois par type (confirmee, en_route, annulee).
create or replace function public.proche_envoyer(p_demande uuid, p_type text) returns void
language plpgsql security definer set search_path to '' as $$
declare p public.proches_demande; d public.demandes; cle text; cleaner text; client text; quand text; lien text;
  sujet text; corps text; html text; e text;
begin
  select * into p from public.proches_demande where demande_id = p_demande;
  if not found or coalesce(p.email, '') = '' or p.sans_email or p_type = any (p.emails_envoyes) then return; end if;
  select * into d from public.demandes where id = p_demande;
  select decrypted_secret into cle from vault.decrypted_secrets where name = 'resend_cle' limit 1;
  if cle is null or cle = '' then return; end if;
  cleaner := coalesce((select nullif(btrim(pr.prenom), '') from public.profils pr where pr.id = d.cleaneur_id), 'Votre Cleaner');
  client := coalesce(nullif(btrim(d.prenom), ''), 'Un proche');
  quand := coalesce(to_char(d.creneau at time zone 'Europe/Paris', 'DD/MM/YYYY "à" HH24"h"MI'), 'la date prévue');
  lien := 'https://cleaneroo.fr/#/proche/' || d.reference || '/' || p.jeton;
  if p_type = 'confirmee' then
    sujet := 'Ménage prévu chez vous le ' || quand;
    corps := client || ' a réservé un ménage pour vous avec Cleaneroo.' || E'\n\n' || 'Le ' || quand || ', ' || cleaner || ' viendra chez vous.'
      || E'\n\n' || 'Mot de passe du jour : ' || p.mot || E'\n' || 'À son arrivée, ' || cleaner || ' vous donnera ce mot de passe. S''il ne le connaît pas, n''ouvrez pas et appelez-nous au 06 98 75 13 38.'
      || E'\n\n' || 'Sur votre page, vous verrez sa photo et vous pourrez nous dire si tout s''est bien passé.';
  elsif p_type = 'en_route' then
    sujet := cleaner || ' est en route';
    corps := cleaner || ' arrive bientôt chez vous pour le ménage réservé par ' || client || '.' || E'\n\n' || 'Mot de passe du jour : ' || p.mot
      || E'\n' || 'S''il ne le connaît pas, n''ouvrez pas et appelez-nous au 06 98 75 13 38.';
  elsif p_type = 'annulee' then
    sujet := 'Ménage du ' || quand || ' annulé';
    corps := 'Le ménage prévu chez vous le ' || quand || ' est annulé. La personne qui l''avait réservé est prévenue.';
  else return; end if;
  e := replace(replace(replace(corps, '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
  e := replace(replace(e, E'\n\n', '</p><p style="margin:0 0 14px;font-size:18px;line-height:1.5;color:#3A4E55">'), E'\n', '<br>');
  html := '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>'
    || '<body style="margin:0;padding:0;background:#F2F5F7;font-family:Arial,Helvetica,sans-serif;color:#04202A">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F2F5F7;padding:24px 12px"><tr><td align="center">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden">'
    || '<tr><td style="background:#04202A;padding:22px 28px" align="center"><img src="https://cleaneroo.fr/assets/img/logo-complet-nuit.png" alt="Cleaneroo" width="150" style="display:block;border:0"></td></tr>'
    || '<tr><td style="padding:28px 28px 8px"><p style="margin:0 0 10px;font-size:17px;color:#3A4E55">Bonjour ' || replace(replace(p.prenom, '<', ''), '>', '') || ',</p>'
    || '<h1 style="margin:0 0 14px;font-size:24px;line-height:1.3">' || replace(replace(sujet, '<', ''), '>', '') || '</h1>'
    || '<p style="margin:0 0 14px;font-size:18px;line-height:1.5;color:#3A4E55">' || e || '</p>'
    || '<p style="margin:10px 0 24px"><a href="' || lien || '" style="display:inline-block;background:#0DC88D;color:#04261A;font-weight:bold;font-size:18px;text-decoration:none;border-radius:14px;padding:16px 28px">Ouvrir ma page</a></p>'
    || '</td></tr><tr><td style="padding:16px 28px 24px;border-top:1px solid #E3EAED;font-size:12px;line-height:1.5;color:#5E7178">'
    || 'Vous recevez cet e-mail parce que ' || replace(replace(client, '<', ''), '>', '') || ' a réservé un ménage pour vous sur Cleaneroo. Pour ne plus recevoir ces e-mails : bouton en bas de votre page.<br>'
    || 'Cleaneroo ne vous demandera jamais d''argent, de mot de passe ni de coordonnées bancaires · <a href="https://cleaneroo.fr" style="color:#0A7FA8">cleaneroo.fr</a>'
    || '</td></tr></table></td></tr></table></body></html>';
  perform net.http_post(timeout_milliseconds := 20000, url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || cle, 'Content-Type', 'application/json'),
    body := jsonb_build_object('from', 'Cleaneroo <noreply@cleaneroo.fr>', 'to', jsonb_build_array(p.email), 'reply_to', 'contact@cleaneroo.fr',
      'subject', left(sujet, 150) || ' · Cleaneroo', 'html', html, 'text', sujet || E'\n\n' || corps || E'\n\n' || lien));
  update public.proches_demande set emails_envoyes = array_append(emails_envoyes, p_type) where demande_id = p_demande;
exception when others then null;   -- un e-mail qui ne part pas ne bloque rien
end $$;

create or replace function public.proche_suivre_statut() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.statut is distinct from old.statut and exists (select 1 from public.proches_demande p where p.demande_id = new.id) then
    if new.statut = 'CONFIRMEE' then perform public.proche_envoyer(new.id, 'confirmee');
    elsif new.statut = 'EN_ROUTE' then perform public.proche_envoyer(new.id, 'en_route');
    elsif new.statut = 'ANNULEE' and old.statut not in ('VERIFICATION') then perform public.proche_envoyer(new.id, 'annulee');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists proche_suivre_statut on public.demandes;
create trigger proche_suivre_statut after update of statut on public.demandes for each row execute function public.proche_suivre_statut();

-- Client (lien de suivi : référence + jeton) : indiquer, modifier ou retirer le proche.
create or replace function public.definir_proche(p_reference text, p_jeton uuid, p_prenom text, p_lien text, p_email text, p_tel text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare d public.demandes; pr text := left(btrim(coalesce(p_prenom, '')), 60); em text := lower(btrim(coalesce(p_email, '')));
  tl text := left(btrim(coalesce(p_tel, '')), 20); li text := coalesce(nullif(p_lien, ''), 'autre'); r public.proches_demande;
begin
  select * into d from public.demandes where reference = p_reference and jeton = p_jeton;
  if not found then return jsonb_build_object('erreur', 'introuvable'); end if;
  if d.statut in ('A_VALIDER', 'TERMINEE', 'ANNULEE') then return jsonb_build_object('erreur', 'statut'); end if;
  if pr = '' then return jsonb_build_object('erreur', 'prenom'); end if;
  if li not in ('parent', 'enfant', 'grand_parent', 'autre') then li := 'autre'; end if;
  if em <> '' and em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('erreur', 'email'); end if;
  if tl <> '' and length(regexp_replace(tl, '\D', '', 'g')) < 10 then return jsonb_build_object('erreur', 'telephone'); end if;
  insert into public.proches_demande (demande_id, reference, prenom, lien, email, telephone, mot)
  values (d.id, d.reference, pr, li, nullif(em, ''), nullif(tl, ''), public.mot_du_jour())
  on conflict (demande_id) do update set prenom = excluded.prenom, lien = excluded.lien, email = excluded.email, telephone = excluded.telephone,
    sans_email = case when excluded.email is distinct from public.proches_demande.email then false else public.proches_demande.sans_email end
  returning * into r;
  -- Proche indiqué après la confirmation : il reçoit tout de suite l'e-mail de confirmation.
  if d.statut in ('CONFIRMEE', 'EN_ROUTE', 'SUR_PLACE', 'EN_COURS') then perform public.proche_envoyer(d.id, 'confirmee'); end if;
  return jsonb_build_object('ok', true, 'jeton', r.jeton, 'mot', r.mot);
end $$;

create or replace function public.retirer_proche(p_reference text, p_jeton uuid) returns boolean
language plpgsql security definer set search_path to '' as $$
begin
  delete from public.proches_demande p using public.demandes d
   where d.id = p.demande_id and d.reference = p_reference and d.jeton = p_jeton;
  return found;
end $$;

create or replace function public.proche_de_demande(p_reference text, p_jeton uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('prenom', p.prenom, 'lien', p.lien, 'email', p.email, 'telephone', p.telephone, 'jeton', p.jeton,
    'mot', p.mot, 'retours', p.retours, 'sans_email', p.sans_email, 'emails', p.emails_envoyes)
    from public.proches_demande p join public.demandes d on d.id = p.demande_id
   where d.reference = p_reference and d.jeton = p_jeton $$;

-- Cleaner de la mission (ou équipier) : prénom du proche et mot de passe, une fois la mission confirmée.
create or replace function public.mot_passage_mission(p_reference text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('prenom', p.prenom, 'mot', p.mot)
    from public.proches_demande p join public.demandes d on d.id = p.demande_id
   where d.reference = p_reference and auth.uid() is not null
     and (d.cleaneur_id = auth.uid() or auth.uid() = any (coalesce(d.equipiers, '{}')))
     and d.statut in ('CONFIRMEE', 'EN_ROUTE', 'SUR_PLACE', 'EN_COURS') $$;

-- Page du proche (sans compte) : seulement ce qui lui sert ; jamais le prix, le paiement ni les coordonnées du client.
create or replace function public.page_proche(p_reference text, p_jeton uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare p public.proches_demande; d public.demandes; actif boolean;
begin
  select * into p from public.proches_demande where reference = p_reference and jeton = p_jeton;
  if not found then return null; end if;
  select * into d from public.demandes where id = p.demande_id;
  actif := d.cleaneur_id is not null and d.statut in ('CONFIRMEE', 'EN_ROUTE', 'SUR_PLACE', 'EN_COURS');
  return jsonb_build_object('prenom', p.prenom, 'client', coalesce(nullif(btrim(d.prenom), ''), ''), 'statut', d.statut,
    'creneau', d.creneau, 'plage_fin', d.plage_fin, 'rubrique_id', d.rubrique_id, 'ville', d.ville,
    'cleaner', case when d.cleaneur_id is not null and d.statut not in ('ANNULEE') then (select pr.prenom from public.profils pr where pr.id = d.cleaneur_id) end,
    'mot', case when actif then p.mot end, 'retours', p.retours, 'sans_email', p.sans_email, 'a_email', p.email is not null);
end $$;

create or replace function public.retour_proche(p_reference text, p_jeton uuid, p_type text, p_texte text) returns text
language plpgsql security definer set search_path to '' as $$
declare p public.proches_demande; d public.demandes; t text := left(btrim(coalesce(p_texte, '')), 500);
begin
  if p_type not in ('ok', 'souci') then return 'type'; end if;
  select * into p from public.proches_demande where reference = p_reference and jeton = p_jeton;
  if not found then return 'introuvable'; end if;
  if jsonb_array_length(p.retours) >= 10 then return 'trop'; end if;
  select * into d from public.demandes where id = p.demande_id;
  if d.statut in ('VERIFICATION', 'PUBLIEE', 'ANNULEE') then return 'statut'; end if;
  update public.proches_demande set retours = retours || jsonb_build_array(jsonb_build_object('type', p_type, 'texte', t, 'le', now()))
   where demande_id = p.demande_id;
  if d.client_id is not null then
    perform public.notifier(d.client_id, 'client', case when p_type = 'ok' then 'info' else 'alerte' end,
      case when p_type = 'ok' then 'standard' else 'urgent' end,
      case when p_type = 'ok' then p.prenom || ' : tout s''est bien passé' else p.prenom || ' signale un souci' end,
      coalesce(nullif(t, ''), case when p_type = 'ok' then 'Votre proche confirme que le ménage s''est bien passé.' else 'Votre proche a signalé un souci. Ouvrez votre suivi.' end),
      d.reference);
  end if;
  if p_type = 'souci' then
    perform public.alerter_admins('Souci signalé par un proche : ' || d.reference, left(p.prenom || ' : ' || coalesce(nullif(t, ''), '(sans précision)'), 400));
  end if;
  return 'ok';
end $$;

create or replace function public.proche_sans_email(p_reference text, p_jeton uuid) returns boolean
language plpgsql security definer set search_path to '' as $$
begin
  update public.proches_demande set sans_email = true where reference = p_reference and jeton = p_jeton;
  return found;
end $$;

-- Effacement 6 mois après la prestation (registre des traitements).
create or replace function public.purge_proches() returns integer
language plpgsql security definer set search_path to '' as $$
declare n integer;
begin
  delete from public.proches_demande p using public.demandes d
   where d.id = p.demande_id and coalesce(d.creneau, d.cree_le) < now() - interval '6 months';
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.mot_du_jour() from public, anon, authenticated;
revoke all on function public.proche_envoyer(uuid, text) from public, anon, authenticated;
revoke all on function public.proche_suivre_statut() from public, anon, authenticated;
revoke all on function public.purge_proches() from public, anon, authenticated;
revoke all on function public.definir_proche(text, uuid, text, text, text, text) from public;
revoke all on function public.retirer_proche(text, uuid) from public;
revoke all on function public.proche_de_demande(text, uuid) from public;
revoke all on function public.mot_passage_mission(text) from public, anon;
revoke all on function public.page_proche(text, uuid) from public;
revoke all on function public.retour_proche(text, uuid, text, text) from public;
revoke all on function public.proche_sans_email(text, uuid) from public;
grant execute on function public.definir_proche(text, uuid, text, text, text, text) to anon, authenticated;
grant execute on function public.retirer_proche(text, uuid) to anon, authenticated;
grant execute on function public.proche_de_demande(text, uuid) to anon, authenticated;
grant execute on function public.mot_passage_mission(text) to authenticated;
grant execute on function public.page_proche(text, uuid) to anon, authenticated;
grant execute on function public.retour_proche(text, uuid, text, text) to anon, authenticated;
grant execute on function public.proche_sans_email(text, uuid) to anon, authenticated;

select cron.schedule('purge-proches', '29 2 * * *', 'select public.purge_proches()');
