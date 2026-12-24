-- Pièces en attente (25/12/2026, Michael) : une pièce de Safia attendait depuis le 9 décembre sans que personne la voie,
-- car elle venait d'un compte client (hors de la liste des dossiers Cleaners). File de toutes les pièces à vérifier,
-- triée par ancienneté, et alerte aux administrateurs chaque matin quand une pièce attend plus de 48 heures.
-- Migration : pieces_attente_2512 (APPLIQUÉE le 25/12/2026).

create or replace function public.pieces_en_attente()
returns table(document_id uuid, profil_id uuid, prenom text, nom text, type text, envoye_le timestamptz, heures integer,
              compte_client boolean, avis_ia text)
language sql stable security definer set search_path = '' as $$
  select d.id, p.id, p.prenom, p.nom, d.type, d.cree_le, (extract(epoch from now() - d.cree_le) / 3600)::int,
    not (p.role = 'cleaneur' or 'cleaneur' = any (coalesce(p.statuts, '{}'))),
    d.ia_avis
  from public.documents_cleaneur d join public.profils p on p.id = d.cleaneur_id
  where public.est_admin() and d.statut = 'A_VERIFIER'
  order by d.cree_le limit 300;
$$;
revoke all on function public.pieces_en_attente() from public, anon;
grant execute on function public.pieces_en_attente() to authenticated;

create or replace function public.alerter_pieces_en_attente()
returns void language plpgsql security definer set search_path = '' as $$
declare n integer; plus_ancienne timestamptz; clients integer;
begin
  select count(*), min(d.cree_le), count(*) filter (where not (p.role = 'cleaneur' or 'cleaneur' = any (coalesce(p.statuts, '{}'))))
    into n, plus_ancienne, clients
  from public.documents_cleaneur d join public.profils p on p.id = d.cleaneur_id
  where d.statut = 'A_VERIFIER' and d.cree_le < now() - interval '48 hours';
  if n = 0 then return; end if;
  perform public.alerter_admins('Pièces en attente depuis plus de 48 h',
    n || ' pièce' || case when n > 1 then 's attendent' else ' attend' end || ' une vérification, la plus ancienne depuis le '
    || to_char(plus_ancienne at time zone 'Europe/Paris', 'DD/MM/YYYY')
    || case when clients > 0 then ' (dont ' || clients || ' envoyée' || case when clients > 1 then 's' else '' end || ' depuis un compte client : à réorienter)' else '' end
    || '. Voir Aujourd''hui, « Pièces en attente ».');
end $$;
revoke all on function public.alerter_pieces_en_attente() from public, anon, authenticated;
select cron.unschedule('pieces-en-attente') where exists (select 1 from cron.job where jobname = 'pieces-en-attente');
select cron.schedule('pieces-en-attente', '3 8 * * *', 'select public.alerter_pieces_en_attente()');
