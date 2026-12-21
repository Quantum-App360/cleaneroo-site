-- À APPLIQUER avec l'accord de Vincent (préparé le 21/12/2026, PAS encore appliqué).
-- Messagerie : savoir si un message est distribué, puis lu (Vincent : « un système de lu sur la messagerie interne,
-- que l'on puisse voir si nos messages sont distribués »).
--   Envoyé     : le message est enregistré (une coche).
--   Distribué  : l'application ou le site du destinataire l'a reçu, c'est-à-dire qu'il a été connecté depuis (deux coches grises).
--   Lu         : le destinataire a ouvert la conversation (deux coches turquoise, avec l'heure).
-- Ne touche à aucune fonction existante : la lecture est déjà notée par messages_du_fil (colonne « lu ») ; un déclencheur
-- ajoute l'heure. Correction au passage : un administrateur qui consulte la conversation d'une prestation (client et Cleaner)
-- ne marque plus leurs messages comme lus à leur place.
-- Tout ou rien, rejouable.
begin;

alter table public.messages add column if not exists distribue_le timestamptz;
alter table public.messages add column if not exists lu_le timestamptz;
-- Messages déjà lus : forcément distribués (heure inconnue : on garde l'heure d'envoi, sans inventer d'heure de lecture)
update public.messages set distribue_le = cree_le where lu and distribue_le is null;
create index if not exists messages_a_distribuer_idx on public.messages (fil) where distribue_le is null;

-- Heure de lecture, et lecture refusée quand c'est un administrateur qui regarde la conversation client / Cleaner
create or replace function public.messages_heure_lecture() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.lu and not old.lu then
    if new.fil not like 'support:%' and auth.uid() is not null and public.role_dans_fil(new.fil) = 'support' then
      new.lu := false; return new;
    end if;
    new.lu_le := coalesce(new.lu_le, now());
    new.distribue_le := coalesce(new.distribue_le, new.lu_le);
  end if;
  return new;
end $$;
drop trigger if exists messages_heure_lecture on public.messages;
create trigger messages_heure_lecture before update of lu on public.messages for each row execute function public.messages_heure_lecture();

-- Appelée par le site et les applications à chaque vérification des notifications (toutes les quelques secondes quand on est
-- connecté) : tout message en attente pour moi devient « distribué ». Renvoie le nombre de messages concernés.
create or replace function public.marquer_messages_distribues() returns integer language plpgsql security definer set search_path to '' as $$
declare moi uuid := auth.uid(); n integer;
begin
  if moi is null then return 0; end if;
  update public.messages m set distribue_le = now()
  where m.distribue_le is null and m.auteur is distinct from moi and (
        (m.fil = 'support:' || moi::text and m.role = 'support')
     or (m.fil like 'support:%' and m.role = 'client' and public.est_admin())
     or exists (select 1 from public.demandes d where d.reference = m.fil and (
          (d.client_id = moi and m.role in ('cleaneur', 'support')) or (d.cleaneur_id = moi and m.role in ('client', 'support')))));
  get diagnostics n = row_count;
  return n;
end $$;

-- États de mes messages dans un fil (pour les coches). Seulement ceux que j'ai envoyés, ou, pour l'équipe, ceux du Support.
create or replace function public.etats_messages(p_fil text) returns table(id uuid, distribue_le timestamptz, lu_le timestamptz, lu boolean)
language sql stable security definer set search_path to '' as $$
  select m.id, m.distribue_le, m.lu_le, m.lu from public.messages m
  where m.fil = p_fil and public.role_dans_fil(p_fil) is not null
    and (m.auteur = auth.uid() or (m.role = 'support' and public.role_dans_fil(p_fil) = 'support'))
  order by m.cree_le desc limit 200;
$$;

revoke all on function public.messages_heure_lecture() from public, anon, authenticated;
revoke all on function public.marquer_messages_distribues() from public, anon;
revoke all on function public.etats_messages(text) from public, anon;
grant execute on function public.marquer_messages_distribues() to authenticated;
grant execute on function public.etats_messages(text) to authenticated;
commit;

-- Contrôle (lecture seule)
select count(*) as messages, count(*) filter (where distribue_le is not null) as distribues, count(*) filter (where lu) as lus,
       count(*) filter (where lu_le is not null) as lus_avec_heure from public.messages;
