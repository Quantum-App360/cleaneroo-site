-- Message de bienvenue du client, adapté à sa demande (24 décembre 2026, demande de Vincent : « fais-moi un message adapté à la demande »).
-- Sur le modèle de outils/base-bienvenue-cleaner.sql (9/12) :
-- · Deux heures après la confirmation de l'e-mail, une seule fois par client, jamais aux comptes de test, aux administrateurs,
--   aux Cleaners, aux salariés CESU ni aux salariés d'une entreprise cliente : tâche planifiée toutes les heures (cron
--   « bienvenue-clients », à la 27e minute).
-- · Quatre ouvertures selon où en est le client : une demande enregistrée, la liste d'attente d'une ville, un logement enregistré
--   sans demande, ou seulement le compte. La suite change selon que les réservations sont ouvertes (reservations_ouvertes()) ou non.
--   Aucune zone pilote nommée, aucun prix.
-- · Une notification dans l'espace client (texte court pour la cloche), envoyée par e-mail par le déclencheur email_notification
--   avec un bouton « Ouvrir mon espace » ; le même texte en premier message du fil de support (pas de second e-mail).
-- · Rien pour les clients déjà inscrits : seuls les comptes créés après l'installation de ce script sont concernés
--   (bienvenue_clients_reglage.depuis). Pour les autres, requête commentée en bas, SEULEMENT avec l'accord de Vincent.
-- · Compteur « Comment les clients nous ont connus » pour le back-office (stats_connu_par_clients).
-- Rejouable. Tout ou rien. À appliquer après outils/base-bienvenue-cleaner.sql et outils/base-connu-par.sql.
begin;

-- 0. Réglage : date à partir de laquelle les nouveaux comptes reçoivent la bienvenue ---------------------------------------------
create table if not exists public.bienvenue_clients_reglage (id boolean primary key default true check (id), depuis timestamptz not null default now());
alter table public.bienvenue_clients_reglage enable row level security;   -- aucune lecture depuis le site
insert into public.bienvenue_clients_reglage (id) values (true) on conflict (id) do nothing;

-- 1. Bouton de l'e-mail : « Ouvrir mon espace » pour la bienvenue client (la bienvenue Cleaner garde « Ouvrir mon dossier »).
--    La fonction en production est relue et modifiée sur place ; arrêt si la ligne attendue n'y est pas.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.email_notification()'::regprocedure);
  if position('Bienvenue sur Cleaneroo%' in d) > 0 then return; end if;   -- déjà fait
  if regexp_count(d, 'if\s+new\.titre\s+like\s+''Bienvenue chez Cleaneroo%''\s+then') <> 1 then
    raise exception 'email_notification a changé en base : script arrêté, rien n''a été modifié';
  end if;
  execute regexp_replace(d, 'if\s+new\.titre\s+like\s+''Bienvenue chez Cleaneroo%''\s+then',
    'if new.titre like ''Bienvenue sur Cleaneroo%'' then
    lien := ''https://cleaneroo.fr/#/compte''; bouton := ''Ouvrir mon espace'';
  elsif new.titre like ''Bienvenue chez Cleaneroo%'' then');
end $$;

-- 2. Le texte, calculé sur la situation du client ------------------------------------------------------------------------------
create or replace function public.texte_bienvenue_client(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.profils; prenom text; ouvertes boolean := public.reservations_ouvertes();
  nb_dem int; dem record; nb_biens int; bien jsonb; att record; cas text; espace_pro text;
  fait text[] := '{}'; titre text; ouverture text; suite text; corps text;
  statuts_noms constant jsonb := '{"VERIFICATION":"en cours de vérification","PUBLIEE":"en ligne","EN_ATTENTE":"en attente",
    "BROUILLON":"en brouillon","CONFIRMEE":"confirmée","EN_ROUTE":"en cours","SUR_PLACE":"en cours","EN_COURS":"en cours","A_VALIDER":"à valider"}';
begin
  select * into p from public.profils where id = p_id;
  if not found then return null; end if;
  prenom := nullif(btrim(p.prenom), '');
  select count(*) into nb_dem from public.demandes d where d.client_id = p_id and d.statut not in ('ANNULEE', 'TERMINEE');
  select d.reference, d.statut into dem from public.demandes d
   where d.client_id = p_id and d.statut not in ('ANNULEE', 'TERMINEE') order by d.cree_le desc limit 1;
  select count(*), (array_agg(b.donnees order by b.maj_le))[1] into nb_biens, bien from public.biens b where b.client_id = p_id;
  select a.ville into att from public.attente_secteur a where a.client_id = p_id order by a.cree_le desc limit 1;
  espace_pro := case when 'hotellerie' = any (coalesce(p.statuts, '{}')) then 'Hôtel ou camping'
                     when 'pro' = any (coalesce(p.statuts, '{}')) then 'Conciergerie'
                     when 'entreprise' = any (coalesce(p.statuts, '{}')) then 'Entreprise' end;
  cas := case when nb_dem > 0 then 'demande' when att.ville is not null then 'attente' when nb_biens > 0 then 'logement' else 'cree' end;

  -- Déjà enregistré
  if coalesce(p.ville, '') <> '' then fait := array_append(fait, 'Votre adresse : ' || p.ville || coalesce(' (' || nullif(p.code_postal, '') || ')', '')); end if;
  if nb_biens = 1 then
    fait := array_append(fait, 'Votre ' || case when espace_pro is null then 'logement' else 'bien' end
      || coalesce(' « ' || nullif(btrim(bien ->> 'nom'), '') || ' »', '')
      || coalesce(' : ' || nullif(concat_ws(', ', nullif(bien ->> 'surface', '') || ' m²',
           case when coalesce(bien ->> 'chambres', '') ~ '^\d+$' then (bien ->> 'chambres') || ' chambre' || case when (bien ->> 'chambres')::int > 1 then 's' else '' end end), ''), ''));
  elsif nb_biens > 1 then
    fait := array_append(fait, 'Vos ' || nb_biens || ' ' || case when espace_pro is null then 'logements' else 'biens' end);
  end if;
  if nb_dem = 1 then
    fait := array_append(fait, 'Votre demande ' || dem.reference || coalesce(', ' || (statuts_noms ->> dem.statut), ''));
  elsif nb_dem > 1 then
    fait := array_append(fait, 'Vos ' || nb_dem || ' demandes, dont la plus récente : ' || dem.reference);
  end if;
  if att.ville is not null then fait := array_append(fait, 'Votre place sur la liste d''attente de ' || att.ville); end if;

  titre := 'Bienvenue sur Cleaneroo' || coalesce(', ' || prenom, '') || ' : ' || case cas
    when 'demande' then 'votre demande est bien enregistrée'
    when 'attente' then 'vous êtes sur la liste d''attente'
    when 'logement' then 'votre compte est prêt'
    else 'votre compte est créé' end;
  ouverture := case cas
    when 'demande' then 'Merci pour votre confiance. Votre demande est bien enregistrée : voici où vous en êtes.'
    when 'attente' then 'Merci pour votre inscription. Vous êtes sur la liste d''attente de ' || att.ville || ' : voici la suite.'
    else 'Merci d''avoir créé votre compte Cleaneroo. Voici comment la suite va se passer.' end;

  suite := case
    when not ouvertes and cas = 'demande' then
      'Les réservations ouvrent au printemps 2027. Votre demande est gardée telle que vous l''avez remplie : nous vous écrirons dès que vous pourrez choisir votre créneau et la confirmer. Rien n''a été débité.'
    when not ouvertes and cas = 'attente' then
      'Dès qu''un Cleaner vérifié intervient à ' || att.ville || ', vous recevrez un e-mail et vous aurez la priorité pendant 24 heures pour réserver. Rien n''a été débité.'
    when not ouvertes then
      'Les réservations ouvrent au printemps 2027. D''ici là, vous n''avez rien à faire et rien n''est débité.'
      || E'\n\nPour être parmi les premiers servis, vous pouvez déjà décrire votre besoin depuis votre espace : le type de ménage, la fréquence, les moments qui vous arrangent. Votre demande sera gardée et nous vous préviendrons dès que vous pourrez réserver.'
    when cas = 'demande' and dem.statut in ('CONFIRMEE', 'EN_ROUTE', 'SUR_PLACE', 'EN_COURS') then
      'Votre Cleaner est confirmé. Vous recevrez un rappel la veille de l''intervention, et vous pouvez lui écrire depuis votre espace.'
    when cas = 'demande' then
      'Votre demande est proposée aux Cleaners vérifiés de votre secteur. Nous vous préviendrons dès que l''un d''eux la prend en charge.'
    when cas = 'attente' then
      'Dès qu''un Cleaner vérifié intervient à ' || att.ville || ', vous recevrez un e-mail et vous aurez la priorité pendant 24 heures pour réserver.'
    else 'Vous pouvez réserver dès maintenant depuis votre espace : le prix s''affiche avant toute confirmation.' end;

  corps := ouverture
    || case when cardinality(fait) > 0 then E'\n\n## Déjà enregistré\n• ' || array_to_string(fait, E'\n• ') else '' end
    || E'\n\n## La suite\n' || suite
    || case when espace_pro is not null then E'\n\nVotre espace ' || espace_pro || ' rassemble tous vos biens et toutes vos interventions au même endroit.' else '' end
    || E'\n\n## Comment ça marche\n• Vous décrivez votre besoin : le prix s''affiche avant toute confirmation.\n• Un Cleaner dont le dossier a été vérifié par notre équipe prend la mission.\n• Vous suivez l''intervention et échangez avec lui depuis votre espace.'
    || E'\n\nUne question ? Écrivez-nous depuis la messagerie de votre espace, ou à contact@cleaneroo.fr.'
    || E'\n\nVincent et Michael, Cleaneroo';
  return jsonb_build_object('cas', cas, 'titre', left(titre, 160),
    'cloche', left(ouverture, 300) || ' Le détail est dans votre messagerie.',
    'corps', corps, 'message', left(replace(corps, '## ', ''), 2000));
end $$;
revoke all on function public.texte_bienvenue_client(uuid) from public, anon, authenticated;

-- 3. Envoi : une fois par client, deux heures après la confirmation de l'e-mail -------------------------------------------------
create or replace function public.envoyer_bienvenues_clients() returns integer
language plpgsql security definer set search_path = '' as $$
declare c record; t jsonb; n integer := 0; depuis timestamptz;
begin
  select r.depuis into depuis from public.bienvenue_clients_reglage r;
  if depuis is null then return 0; end if;
  for c in
    select p.id from public.profils p join auth.users u on u.id = p.id
     where coalesce(p.statuts, '{}') && array['particulier', 'pro', 'entreprise', 'hotellerie']
       and not ('cleaneur' = any (coalesce(p.statuts, '{}'))) and coalesce(p.role, '') not in ('admin', 'cleaneur')
       and p.bienvenue_le is null and not coalesce(p.compte_test, false) and p.employeur_id is null
       and not exists (select 1 from public.cesu_profils s where s.id = p.id)
       and u.created_at >= depuis and u.email_confirmed_at is not null and u.email_confirmed_at <= now() - interval '2 hours'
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
    exception when others then null;   -- un client en erreur n'empêche pas les autres ; il sera repris à l'heure suivante
    end;
  end loop;
  return n;
end $$;
revoke all on function public.envoyer_bienvenues_clients() from public, anon, authenticated;

select cron.unschedule('bienvenue-clients') where exists (select 1 from cron.job where jobname = 'bienvenue-clients');
select cron.schedule('bienvenue-clients', '27 * * * *', 'select public.envoyer_bienvenues_clients()');

-- 4. « Comment les clients nous ont connus » (back-office, administrateurs seulement) --------------------------------------------
create or replace function public.stats_connu_par_clients() returns table (connu_par text, clients integer)
language sql stable security definer set search_path = '' as $$
  select coalesce(p.connu_par, 'sans_reponse'), count(*)::int
  from public.profils p where public.est_admin() and not coalesce(p.compte_test, false) and coalesce(p.role, '') <> 'admin'
    and coalesce(p.statuts, '{}') && array['particulier', 'pro', 'entreprise', 'hotellerie'] and not ('cleaneur' = any (coalesce(p.statuts, '{}')))
    and p.employeur_id is null and not exists (select 1 from public.cesu_profils s where s.id = p.id)
  group by 1 order by 2 desc;
$$;
revoke all on function public.stats_connu_par_clients() from public, anon;
grant execute on function public.stats_connu_par_clients() to authenticated;

commit;

-- Contrôles (lecture seule) : tout doit être à true.
select position('Bienvenue sur Cleaneroo%' in pg_get_functiondef('public.email_notification()'::regprocedure)) > 0 as bouton_client,
       exists (select 1 from cron.job where jobname = 'bienvenue-clients') as tache_horaire,
       (select depuis from public.bienvenue_clients_reglage) is not null as depuis_fixe,
       to_regprocedure('public.stats_connu_par_clients()') is not null as compteur_clients;

-- Aperçu sans rien envoyer, pour un client donné (remplacer l'adresse) :
--   select public.texte_bienvenue_client(id) from auth.users where email = 'adresse@exemple.fr';

-- Plus tard, SEULEMENT avec l'accord de Vincent : envoyer aussi la bienvenue aux clients déjà inscrits (à la 27e minute suivante).
--   update public.bienvenue_clients_reglage set depuis = '2026-11-01';
