-- Prestations spécialisées en prix estimé (fourchette), confirmé par le professionnel (30 décembre 2026, décision de Vincent).
-- NE PAS EXÉCUTER avant le « publie » de Vincent ou de Michael. À appliquer AVANT de redéployer la fonction « paiement »
-- (supabase/functions/paiement/index.ts lit les colonnes chiffrage, fourchette_bas_c, fourchette_haut_c, chiffre_le).
--
-- Principe :
--   1. Le client choisit le type, répond aux questions, ajoute ses photos : le site affiche « Prix estimé entre X € et Y € ».
--      La demande est enregistrée avec details.fourchette = { basC, hautC } (prestation TTC, zone comprise, avant frais de service).
--      La base la recopie dans fourchette_bas_c / fourchette_haut_c et passe la demande en chiffrage = 'A_CHIFFRER' :
--      ni empreinte ni débit (la fonction « paiement » refuse de créer un paiement tant que le prix n'est pas accepté).
--   2. La demande part aux Cleaners compatibles (Certibiocide pour les nuisibles : formations_exigees / qualifie, comme avant).
--   3. Le Cleaner propose son prix, obligatoirement entre la borne basse et la borne haute (contrôlé ici, par la base), ou demande
--      une visite d'évaluation (2 créneaux). Après la visite, il propose son prix : dans la fourchette, ou au-dessus (au plus
--      +50 %, REGLES.HORS_FOURCHETTE_MAX_PCT) avec une explication d'au moins 20 caractères ; le client doit alors accepter
--      expressément l'écart.
--   4. Le client reçoit une notification et un e-mail « Prix proposé : Z € » ; il accepte (paiement tout de suite, au prix
--      confirmé) ou refuse sans frais. Sans réponse sous 72 h, la proposition expire (tâche « propositions-expirees ») et la
--      demande reste ouverte aux autres Cleaners.
--   5. Le prix accepté devient le prix de la prestation (estimation_c ET estimation_initiale_c) : la commission, règle client
--      fidèle comprise, est calculée sur ce prix confirmé.
--
-- Choix techniques (dits à Vincent) :
--   · Pas de nouveau statut de demande (la règle demandes_statut_check est inchangée) : une colonne « chiffrage »
--     (A_CHIFFRER → VISITE → ACCEPTE). Une demande A_CHIFFRER reste PUBLIEE pour apparaître dans les missions.
--   · proposer() (bornes −10 % / +50 % écrites en dur, plus appelée par le site) n'est pas modifiée : elle refuse désormais une
--     demande à chiffrer grâce au contrôle des propositions (déclencheur). Les prix spécialisés passent par proposer_prix_special(),
--     qui reprend la table « propositions » (type CHIFFRAGE ou VISITE), propositions_de() et refuser_proposition().
--   · accepter_mission() et prendre_mission() ne sont pas réécrites : un déclencheur refuse d'attribuer une demande à chiffrer
--     autrement que par accepter_prix_special().
--   · Une demande spécialisée envoyée sans fourchette (ancienne version de l'appli) garde l'ancien fonctionnement à prix fixe.

-- 1. Colonnes ------------------------------------------------------------------------------------------------------------
alter table public.demandes
  add column if not exists chiffrage text,
  add column if not exists fourchette_bas_c integer,
  add column if not exists fourchette_haut_c integer,
  add column if not exists visite_le timestamptz,
  add column if not exists visite_cleaneur uuid references auth.users(id) on delete set null,
  add column if not exists chiffre_le timestamptz;
alter table public.demandes drop constraint if exists demandes_chiffrage_check;
alter table public.demandes add constraint demandes_chiffrage_check check (chiffrage is null or chiffrage in ('A_CHIFFRER', 'VISITE', 'ACCEPTE'));
alter table public.demandes drop constraint if exists demandes_fourchette_check;
alter table public.demandes add constraint demandes_fourchette_check check (
  (fourchette_bas_c is null and fourchette_haut_c is null) or (fourchette_bas_c > 0 and fourchette_haut_c >= fourchette_bas_c));
create index if not exists demandes_chiffrage_idx on public.demandes (chiffrage) where chiffrage is not null;

alter table public.propositions
  add column if not exists type text not null default 'PRIX',
  add column if not exists visite_creneaux timestamptz[],
  add column if not exists hors_fourchette boolean not null default false;
alter table public.propositions drop constraint if exists propositions_type_check;
alter table public.propositions add constraint propositions_type_check check (type in ('PRIX', 'CHIFFRAGE', 'VISITE'));

-- 2. À l'enregistrement : fourchette recopiée et vérifiée, chiffrage A_CHIFFRER ; jamais modifiables depuis le navigateur.
create or replace function public.demande_chiffrage_initial() returns trigger
  language plpgsql set search_path to '' as $$
declare bas integer; haut integer;
begin
  if coalesce(auth.role(), '') = 'service_role' then return new; end if;
  new.chiffrage := null; new.fourchette_bas_c := null; new.fourchette_haut_c := null;
  new.visite_le := null; new.visite_cleaneur := null; new.chiffre_le := null;
  if new.rubrique_id = 'special' and coalesce(new.details, '{}'::jsonb) ? 'fourchette' and not coalesce(new.sur_devis, false) then
    bas := nullif(new.details->'fourchette'->>'basC', '')::integer;
    haut := nullif(new.details->'fourchette'->>'hautC', '')::integer;
    -- Garde-fous : une fourchette plausible (le prix payé est de toute façon revérifié par la fonction « paiement »).
    if bas is null or haut is null or bas < 5000 or haut < bas or haut > bas * 4 or haut > 3000000 then
      raise exception 'fourchette_invalide';
    end if;
    new.fourchette_bas_c := bas; new.fourchette_haut_c := haut; new.chiffrage := 'A_CHIFFRER';
    new.estimation_c := bas;
  end if;
  return new;
end $$;
drop trigger if exists demandes_chiffrage_initial on public.demandes;
create trigger demandes_chiffrage_initial before insert on public.demandes
  for each row execute function public.demande_chiffrage_initial();

-- Mises à jour : chiffrage, fourchette et visite ne changent que par les fonctions ci-dessous (drapeau cleaneroo.chiffrage)
-- ou par le serveur. Une demande à chiffrer n'est jamais attribuée autrement (accepter_mission, prendre_mission…).
create or replace function public.demande_chiffrage_garde() returns trigger
  language plpgsql set search_path to '' as $$
begin
  if coalesce(auth.role(), '') = 'service_role' or coalesce(current_setting('cleaneroo.chiffrage', true), '') = 'oui' then return new; end if;
  new.chiffrage := old.chiffrage; new.fourchette_bas_c := old.fourchette_bas_c; new.fourchette_haut_c := old.fourchette_haut_c;
  new.visite_le := old.visite_le; new.visite_cleaneur := old.visite_cleaneur; new.chiffre_le := old.chiffre_le;
  if old.chiffrage in ('A_CHIFFRER', 'VISITE') and new.cleaneur_id is distinct from old.cleaneur_id and new.cleaneur_id is not null then
    raise exception 'a_chiffrer';
  end if;
  return new;
end $$;
drop trigger if exists demandes_chiffrage_garde on public.demandes;
create trigger demandes_chiffrage_garde before update on public.demandes
  for each row execute function public.demande_chiffrage_garde();

-- Propositions : sur une demande à chiffrer, seules les propositions de proposer_prix_special() sont admises
-- (proposer() et accepter_mission() avec frais de trajet sont refusées, même appelées directement).
create or replace function public.proposition_chiffrage_garde() returns trigger
  language plpgsql set search_path to '' as $$
begin
  if coalesce(current_setting('cleaneroo.chiffrage', true), '') = 'oui' then return new; end if;
  -- Simple changement de statut (expirée, refusée, close, retirée) : toujours admis.
  if tg_op = 'UPDATE' and new.prix_c = old.prix_c and new.type = old.type and new.frais_c = old.frais_c
     and not (new.statut = 'EN_ATTENTE' and old.statut <> 'EN_ATTENTE') then return new; end if;
  if exists (select 1 from public.demandes d where d.reference = new.reference and d.chiffrage in ('A_CHIFFRER', 'VISITE'))
     or new.type <> 'PRIX' then
    raise exception 'a_chiffrer';
  end if;
  return new;
end $$;
drop trigger if exists propositions_chiffrage_garde on public.propositions;
create trigger propositions_chiffrage_garde before insert or update on public.propositions
  for each row execute function public.proposition_chiffrage_garde();

-- 3. Visibilité : une demande à chiffrer est montrée aux Cleaners sans paiement ; pendant la visite, seulement à celui qui la fait.
create or replace function public.paiement_garanti(d public.demandes) returns boolean
  language sql stable set search_path to '' as $$
  select coalesce(d.sur_devis, false)
      or coalesce(d.paiement_statut, '') in ('PAYE', 'A_PRELEVER', 'LIBERE', 'AUTORISE', 'ENCAISSE')
      or coalesce(d.chiffrage, '') = 'A_CHIFFRER'
      or (coalesce(d.chiffrage, '') = 'VISITE' and d.visite_cleaneur = (select auth.uid()));
$$;

-- Suivi du paiement : rien à payer tant que le prix n'est pas confirmé (pas de bouton « Payer ma réservation »).
create or replace function public.paiement_de(p_reference text, p_jeton uuid default null)
 returns json
 language sql
 stable security definer
 set search_path to ''
as $function$
  select json_build_object('statut', d.paiement_statut, 'montant_c', d.paiement_c, 'test', coalesce(d.paiement_test, true),
    'a_payer', not coalesce(d.sur_devis, false) and d.statut not in ('ANNULEE', 'TERMINEE')
               and coalesce(d.chiffrage, '') not in ('A_CHIFFRER', 'VISITE')
               and coalesce(d.paiement_statut, '') in ('', 'EN_ATTENTE', 'ECHEC'),
    'prelancement', coalesce(d.prelancement, false), 'a_chiffrer', coalesce(d.chiffrage, '') in ('A_CHIFFRER', 'VISITE'))
  from public.demandes d
  where d.reference = p_reference and (d.jeton = p_jeton or (d.client_id is not null and d.client_id = (select auth.uid())));
$function$;

-- 4. Le Cleaner propose son prix (p_visite vide) ou demande une visite (p_visite = 2 créneaux). Réponses : ok, connexion, dossier,
--    ouverture, indisponible, assurance, hors_fourchette, justification, visite, creneaux, complet.
create or replace function public.proposer_prix_special(p_reference text, p_prix_c integer default null, p_message text default '',
  p_visite timestamptz[] default null) returns text
language plpgsql security definer set search_path to '' as $$
declare d public.demandes; n integer; hors boolean := false; msg text := left(trim(coalesce(p_message, '')), 500); expire timestamptz;
begin
  if auth.uid() is null then return 'connexion'; end if;
  if not public.cleaneur_actif() then return 'dossier'; end if;
  if now() < timestamptz '2027-01-01 00:00 Europe/Paris' and not public.est_admin() then return 'ouverture'; end if;
  select * into d from public.demandes where reference = p_reference;
  if d.id is null or d.statut <> 'PUBLIEE' or d.cleaneur_id is not null or d.chiffrage not in ('A_CHIFFRER', 'VISITE') then return 'indisponible'; end if;
  if d.chiffrage = 'VISITE' and d.visite_cleaneur is distinct from auth.uid() then return 'indisponible'; end if;
  if not (public.mission_visible(d) and public.qualifie(d) and not public.periode_fermee(d)) then return 'indisponible'; end if;
  if not public.rc_pro_couvre(d) then return 'assurance'; end if;
  select count(*) into n from public.propositions where reference = p_reference and statut = 'EN_ATTENTE' and expire_le > now() and cleaneur_id <> auth.uid();
  if n >= 5 then return 'complet'; end if;
  perform set_config('cleaneroo.chiffrage', 'oui', true);
  if p_visite is not null then   -- demande de visite d'évaluation : 2 créneaux à venir
    if d.chiffrage = 'VISITE' then return 'visite'; end if;
    if coalesce(array_length(p_visite, 1), 0) <> 2 or exists (select 1 from unnest(p_visite) c where c < now() + interval '2 hours' or c > now() + interval '30 days') then
      return 'creneaux'; end if;
    expire := least(now() + interval '72 hours', (select min(c) from unnest(p_visite) c) - interval '1 hour');
    insert into public.propositions (reference, cleaneur_id, prix_c, note, type, visite_creneaux, expire_le)
    values (p_reference, auth.uid(), d.fourchette_bas_c, msg, 'VISITE', p_visite, expire)
    on conflict (reference, cleaneur_id) do update set prix_c = excluded.prix_c, note = excluded.note, type = 'VISITE', raison = '',
      visite_creneaux = excluded.visite_creneaux, hors_fourchette = false, frais_c = 0, statut = 'EN_ATTENTE', expire_le = excluded.expire_le, cree_le = now();
    perform public.notifier(d.client_id, 'client', 'mission', 'important', 'Visite d''évaluation proposée',
      coalesce((select prenom from public.profils where id = auth.uid()), 'Un Cleaner') || ' propose de passer voir avant de confirmer son prix. Choisissez un créneau depuis votre suivi.', p_reference);
    return 'ok';
  end if;
  if p_prix_c is null or p_prix_c < d.fourchette_bas_c then return 'hors_fourchette'; end if;
  if p_prix_c > d.fourchette_haut_c then
    -- Au-dessus de la fourchette : seulement après la visite faite par ce Cleaner, au plus +50 %, toujours expliqué.
    if not (d.chiffrage = 'VISITE' and d.visite_cleaneur = auth.uid() and d.visite_le <= now())
       or p_prix_c > round(d.fourchette_haut_c * 1.5) then return 'hors_fourchette'; end if;
    if char_length(msg) < 20 then return 'justification'; end if;
    hors := true;
  end if;
  expire := now() + interval '72 hours';
  if d.creneau is not null and d.creneau - interval '1 hour' > now() then expire := least(expire, d.creneau - interval '1 hour'); end if;
  insert into public.propositions (reference, cleaneur_id, prix_c, note, type, hors_fourchette, expire_le)
  values (p_reference, auth.uid(), p_prix_c, msg, 'CHIFFRAGE', hors, expire)
  on conflict (reference, cleaneur_id) do update set prix_c = excluded.prix_c, note = excluded.note, type = 'CHIFFRAGE', raison = '',
    visite_creneaux = null, hors_fourchette = excluded.hors_fourchette, frais_c = 0, temps_sup_min = 0, autre_horaire = null,
    statut = 'EN_ATTENTE', expire_le = excluded.expire_le, cree_le = now();
  -- Notification et e-mail (file d'attente des e-mails, niveau important).
  perform public.notifier(d.client_id, 'client', 'mission', 'important', 'Prix proposé : ' || to_char(p_prix_c / 100.0, 'FM999990D00') || ' €',
    coalesce((select prenom from public.profils where id = auth.uid()), 'Un Cleaner') || ' propose ' || to_char(p_prix_c / 100.0, 'FM999990D00')
    || ' € (frais de service en plus). Accepter et payer, ou refuser sans frais, depuis votre suivi. Sans réponse sous 72 h, la proposition expire.', p_reference);
  return 'ok';
end $$;
revoke execute on function public.proposer_prix_special(text, integer, text, timestamptz[]) from public, anon;
grant execute on function public.proposer_prix_special(text, integer, text, timestamptz[]) to authenticated;

-- 5. Le client choisit un créneau de visite : la demande est réservée à ce Cleaner jusqu'à son prix.
create or replace function public.choisir_visite_speciale(p_id uuid, p_creneau timestamptz, p_jeton uuid default null) returns text
language plpgsql security definer set search_path to '' as $$
declare p public.propositions; d public.demandes;
begin
  select * into p from public.propositions where id = p_id and type = 'VISITE';
  if p.id is null then return 'introuvable'; end if;
  select * into d from public.demandes where reference = p.reference
    and ((p_jeton is not null and jeton = p_jeton) or (auth.uid() is not null and client_id = auth.uid()));
  if d.id is null then return 'introuvable'; end if;
  if d.statut <> 'PUBLIEE' or d.chiffrage <> 'A_CHIFFRER' then return 'deja_prise'; end if;
  if p.statut <> 'EN_ATTENTE' or p.expire_le < now() then return 'expiree'; end if;
  if not (p_creneau = any (p.visite_creneaux)) or p_creneau < now() then return 'creneau'; end if;
  perform set_config('cleaneroo.chiffrage', 'oui', true);
  update public.demandes set chiffrage = 'VISITE', visite_le = p_creneau, visite_cleaneur = p.cleaneur_id where id = d.id;
  update public.propositions set statut = 'ACCEPTEE' where id = p.id;
  update public.propositions set statut = 'CLOTUREE' where reference = p.reference and id <> p.id and statut = 'EN_ATTENTE';
  perform public.notifier(p.cleaneur_id, 'cleaneur', 'mission', 'important', 'Visite d''évaluation confirmée',
    'Le client vous attend le ' || to_char(p_creneau at time zone 'Europe/Paris', 'DD/MM à HH24"h"MI') || '. Après la visite, proposez votre prix depuis la mission.', p.reference);
  return 'ok';
end $$;
grant execute on function public.choisir_visite_speciale(uuid, timestamptz, uuid) to anon, authenticated;

-- 6. Le client accepte le prix proposé : le Cleaner est retenu, le prix devient celui de la prestation, le paiement suit
--    tout de suite (fonction « paiement », action creer). Hors fourchette : seulement avec p_accord_ecart = true.
create or replace function public.accepter_prix_special(p_id uuid, p_jeton uuid default null, p_accord_ecart boolean default false) returns text
language plpgsql security definer set search_path to '' as $$
declare p public.propositions; d public.demandes;
begin
  select * into p from public.propositions where id = p_id and type = 'CHIFFRAGE';
  if p.id is null then return 'introuvable'; end if;
  select * into d from public.demandes where reference = p.reference
    and ((p_jeton is not null and jeton = p_jeton) or (auth.uid() is not null and client_id = auth.uid()));
  if d.id is null then return 'introuvable'; end if;
  if d.statut <> 'PUBLIEE' or d.cleaneur_id is not null or d.chiffrage not in ('A_CHIFFRER', 'VISITE') then return 'deja_prise'; end if;
  if p.statut <> 'EN_ATTENTE' or p.expire_le < now() then return 'expiree'; end if;
  if p.prix_c < d.fourchette_bas_c or (p.prix_c > d.fourchette_haut_c and not (p.hors_fourchette and coalesce(p_accord_ecart, false))) then return 'ecart'; end if;
  perform set_config('cleaneroo.chiffrage', 'oui', true);
  update public.demandes set cleaneur_id = p.cleaneur_id, statut = 'CONFIRMEE', chiffrage = 'ACCEPTE', chiffre_le = now(),
    estimation_initiale_c = p.prix_c, estimation_c = p.prix_c,
    details = details || jsonb_build_object('prixConfirmeC', p.prix_c, 'horsFourchette', p.hors_fourchette),
    etapes = etapes || jsonb_build_object('proposition', p.id)
   where id = d.id;
  update public.propositions set statut = 'ACCEPTEE' where id = p.id;
  update public.propositions set statut = 'CLOTUREE' where reference = p.reference and id <> p.id and statut = 'EN_ATTENTE';
  perform public.notifier(p.cleaneur_id, 'cleaneur', 'mission', 'important', 'Prix accepté',
    'Le client accepte votre prix de ' || to_char(p.prix_c / 100.0, 'FM999990D00') || ' €. La mission est confirmée dès son paiement : vous êtes prévenu.', p.reference);
  return 'ok';
end $$;
grant execute on function public.accepter_prix_special(uuid, uuid, boolean) to anon, authenticated;

-- 7. Le client refuse : sans frais, la demande repart aux autres Cleaners (fin de la visite réservée s'il y en avait une).
create or replace function public.refuser_prix_special(p_id uuid, p_jeton uuid default null) returns text
language plpgsql security definer set search_path to '' as $$
declare p public.propositions; d public.demandes;
begin
  select pp.* into p from public.propositions pp join public.demandes x on x.reference = pp.reference
   where pp.id = p_id and pp.type in ('CHIFFRAGE', 'VISITE')
     and ((p_jeton is not null and x.jeton = p_jeton) or (auth.uid() is not null and x.client_id = auth.uid()));
  if p.id is null then return 'introuvable'; end if;
  select * into d from public.demandes where reference = p.reference;
  perform set_config('cleaneroo.chiffrage', 'oui', true);
  update public.propositions set statut = 'REFUSEE' where id = p_id and statut = 'EN_ATTENTE';
  if d.chiffrage = 'VISITE' and d.visite_cleaneur = p.cleaneur_id then
    update public.demandes set chiffrage = 'A_CHIFFRER', visite_le = null, visite_cleaneur = null where id = d.id;
  end if;
  perform public.notifier(p.cleaneur_id, 'cleaneur', 'info', 'standard', 'Proposition non retenue', 'Le client n''a pas retenu votre proposition.', p.reference);
  return 'ok';
end $$;
grant execute on function public.refuser_prix_special(uuid, uuid) to anon, authenticated;

-- 8. Pour le client : propositions en attente d'une demande spécialisée (prix et visites), avec la fourchette.
create or replace function public.propositions_speciales_de(p_reference text, p_jeton uuid default null) returns table(
  id uuid, prenom text, niveau integer, note numeric, nb_avis integer, type text, prix_c integer, message text, hors_fourchette boolean,
  visite_creneaux timestamptz[], expire_le timestamptz, fourchette_bas_c integer, fourchette_haut_c integer, chiffrage text, visite_le timestamptz)
language sql stable security definer set search_path to '' as $$
  select p.id, pr.prenom, coalesce((public.niveau_de(p.cleaneur_id)->>'niveau')::int, 0),
    (select round(avg(a.note)::numeric, 1) from public.avis a where a.cleaneur_id = p.cleaneur_id and a.note is not null and public.avis_revele(a)),
    (select count(*)::int from public.avis a where a.cleaneur_id = p.cleaneur_id and a.note is not null and public.avis_revele(a)),
    p.type, p.prix_c, p.note, p.hors_fourchette, p.visite_creneaux, p.expire_le, d.fourchette_bas_c, d.fourchette_haut_c, d.chiffrage, d.visite_le
  from public.propositions p join public.demandes d on d.reference = p.reference left join public.profils pr on pr.id = p.cleaneur_id
  where p.reference = p_reference and p.type in ('CHIFFRAGE', 'VISITE') and p.statut = 'EN_ATTENTE' and p.expire_le > now()
    and d.statut = 'PUBLIEE' and d.chiffrage in ('A_CHIFFRER', 'VISITE')
    and ((p_jeton is not null and d.jeton = p_jeton) or (auth.uid() is not null and d.client_id = auth.uid()))
  order by p.type desc, p.prix_c, p.cree_le;
$$;
grant execute on function public.propositions_speciales_de(text, uuid) to anon, authenticated;

-- 8 bis. Pour le Cleaner : demandes à chiffrer qu'il peut voir (fourchette, réponses du client, visite, sa proposition).
--        Lu à côté de missions_disponibles() (non modifiée), par référence.
create or replace function public.chiffrages_disponibles() returns table(
  reference text, chiffrage text, fourchette_bas_c integer, fourchette_haut_c integer, reponses jsonb, visite_le timestamptz,
  ma_proposition text, mon_prix_c integer, mes_creneaux timestamptz[])
language sql stable security definer set search_path to '' as $$
  select d.reference, d.chiffrage, d.fourchette_bas_c, d.fourchette_haut_c,
    jsonb_strip_nulls(jsonb_build_object('type', d.details->>'typeLieuId', 'surface', d.details->'surface', 'pieces', d.details->'pieces',
      'logement', d.details->>'logementSpecial', 'niveau', d.details->>'niveauEncombrement', 'hauteur', d.details->'hauteurNid',
      'evacuation_m3', case when (d.details->>'evacuation')::boolean then d.details->'evacuationM3' end,
      'visite_souhaitee', d.details->'visiteEvaluation', 'urgente', d.details->>'formuleId' = 'urgente')),
    case when d.visite_cleaneur = auth.uid() then d.visite_le end,
    p.type, p.prix_c, p.visite_creneaux
  from public.demandes d
  left join public.propositions p on p.reference = d.reference and p.cleaneur_id = auth.uid() and p.statut = 'EN_ATTENTE' and p.expire_le > now()
  where d.chiffrage in ('A_CHIFFRER', 'VISITE') and d.statut = 'PUBLIEE' and d.cleaneur_id is null and auth.uid() is not null
    and public.mission_visible(d);
$$;
revoke execute on function public.chiffrages_disponibles() from public, anon;
grant execute on function public.chiffrages_disponibles() to authenticated;

-- 9. Paiement reçu d'un prix confirmé : le Cleaner est prévenu que la mission est ferme.
create or replace function public.chiffrage_paye() returns trigger
  language plpgsql security definer set search_path to '' as $$
begin
  if new.chiffrage = 'ACCEPTE' and new.paiement_statut = 'PAYE' and old.paiement_statut is distinct from 'PAYE' and new.cleaneur_id is not null then
    perform public.notifier(new.cleaneur_id, 'cleaneur', 'mission', 'important', 'Mission confirmée', 'Le client a payé le prix confirmé : la mission est ferme.', new.reference);
  end if;
  return new;
end $$;
drop trigger if exists demandes_chiffrage_paye on public.demandes;
create trigger demandes_chiffrage_paye after update of paiement_statut on public.demandes
  for each row execute function public.chiffrage_paye();

-- 10. Visite faite sans prix proposé sous 72 h : la demande repart aux autres Cleaners (tâche toutes les heures).
create or replace function public.chiffrages_tick() returns void
  language plpgsql security definer set search_path to '' as $$
declare d record;
begin
  perform set_config('cleaneroo.chiffrage', 'oui', true);
  for d in update public.demandes x set chiffrage = 'A_CHIFFRER', visite_le = null, visite_cleaneur = null
     where x.chiffrage = 'VISITE' and x.statut = 'PUBLIEE' and x.visite_le < now() - interval '72 hours'
       and not exists (select 1 from public.propositions p where p.reference = x.reference and p.cleaneur_id = x.visite_cleaneur
                       and p.type = 'CHIFFRAGE' and p.statut = 'EN_ATTENTE' and p.expire_le > now())
     returning x.reference, x.client_id loop
    perform public.notifier(d.client_id, 'client', 'mission', 'standard', 'Demande toujours ouverte',
      'Aucun prix n''a été proposé après la visite : votre demande est de nouveau ouverte aux autres Cleaners.', d.reference);
  end loop;
end $$;
revoke execute on function public.chiffrages_tick() from public, anon, authenticated;
select cron.unschedule('chiffrages') where exists (select 1 from cron.job where jobname = 'chiffrages');
select cron.schedule('chiffrages', '7 * * * *', 'select public.chiffrages_tick()');

-- 11. Contrat de prestataire : nouvelle version (dossier.js, CONTRAT_VERSION 2026-12-h).
create or replace function public.contrat_version_actuelle() returns text language sql immutable set search_path to '' as $$ select '2026-12-h'::text $$;

-- Vérification (lecture seule) : doit renvoyer true | true | true | 2026-12-h.
select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'demandes' and column_name = 'chiffrage') as colonnes,
       position('A_CHIFFRER' in pg_get_functiondef('public.paiement_garanti(public.demandes)'::regprocedure)) > 0 as visibilite,
       exists (select 1 from pg_trigger where tgname = 'propositions_chiffrage_garde') as garde,
       public.contrat_version_actuelle() as contrat;
