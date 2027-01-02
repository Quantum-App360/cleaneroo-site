-- Effacement automatique des données (23/12/2026), selon les durées du registre des traitements et de la politique de confidentialité.
-- Chaque nuit à 3 h 23 (Paris) : pg_cron appelle purge_appeler(), qui appelle la fonction serveur « purge-donnees » ;
-- celle-ci lance purge_donnees() (lignes de la base) puis efface par l'API de stockage les fichiers que la fonction lui rend
-- (la base interdit d'effacer les fichiers directement). Rien ne touche une mission qui a une réclamation (litige) : son dossier est gardé.
-- Durées : position 24 h · selfies 30 jours · photos des missions et signalements 6 mois · notifications 12 mois ·
-- repérage des coordonnées et alertes de sécurité 1 an · statistiques 13 mois · support et pré-inscriptions 3 ans.

create or replace function public.purge_donnees() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare fichiers jsonb := '[]'::jsonb; n jsonb := '{}'::jsonb; c int;
  vieilles text[];   -- références des missions de plus de 6 mois, sans litige
begin
  delete from public.positions_cleaneur where maj_le < now() - interval '24 hours'; get diagnostics c = row_count; n := n || jsonb_build_object('positions', c);

  select coalesce(jsonb_agg(jsonb_build_object('b', 'selfies-cleaneurs', 'c', chemin)), '[]') into fichiers
    from public.selfies_cleaneur where cree_le < now() - interval '30 days' and chemin is not null;
  delete from public.selfies_cleaneur where cree_le < now() - interval '30 days'; get diagnostics c = row_count; n := n || jsonb_build_object('selfies', c);

  select coalesce(array_agg(d.reference), '{}') into vieilles from public.demandes d
    where coalesce(d.creneau, d.cree_le) < now() - interval '6 months' and d.statut in ('TERMINEE', 'ANNULEE', 'A_VALIDER')
      and not exists (select 1 from public.litiges l where l.reference = d.reference or l.demande_id = d.id);
  fichiers := fichiers || coalesce((select jsonb_agg(jsonb_build_object('b', o.bucket_id, 'c', o.name)) from storage.objects o
    where o.bucket_id in ('photos-demandes', 'photos-controles', 'photos-temoins') and (storage.foldername(o.name))[1] = any (vieilles)), '[]');
  update public.demandes set photos = '{}' where reference = any (vieilles) and coalesce(array_length(photos, 1), 0) > 0;
  update public.controles_pieces set photo_avant = null, photo_apres = null where reference = any (vieilles) and (photo_avant is not null or photo_apres is not null);
  n := n || jsonb_build_object('missions_sans_photos', coalesce(array_length(vieilles, 1), 0));

  fichiers := fichiers || coalesce((select jsonb_agg(jsonb_build_object('b', 'photos-residents', 'c', photo)) from public.signalements_residents
    where cree_le < now() - interval '6 months' and photo is not null), '[]');
  delete from public.signalements_residents where cree_le < now() - interval '6 months'; get diagnostics c = row_count; n := n || jsonb_build_object('signalements_residents', c);
  fichiers := fichiers || coalesce((select jsonb_agg(jsonb_build_object('b', 'alertes-voyageurs', 'c', photo)) from public.alertes_voyageurs
    where cree_le < now() - interval '6 months' and photo is not null), '[]');
  delete from public.alertes_voyageurs where cree_le < now() - interval '6 months'; get diagnostics c = row_count; n := n || jsonb_build_object('alertes_voyageurs', c);

  delete from public.notifications where cree_le < now() - interval '12 months'; get diagnostics c = row_count; n := n || jsonb_build_object('notifications', c);
  delete from public.tentatives_contact where cree_le < now() - interval '1 year'; get diagnostics c = row_count; n := n || jsonb_build_object('tentatives_contact', c);
  delete from public.alertes_securite where cree_le < now() - interval '1 year'; get diagnostics c = row_count; n := n || jsonb_build_object('alertes_securite', c);
  delete from public.visites where cree_le < now() - interval '13 months'; get diagnostics c = row_count; n := n || jsonb_build_object('visites', c);
  delete from public.demandes_support where cree_le < now() - interval '3 years'; get diagnostics c = row_count; n := n || jsonb_build_object('support', c);
  delete from public.inscriptions where cree_le < now() - interval '3 years'; get diagnostics c = row_count; n := n || jsonb_build_object('inscriptions', c);

  -- Carnet du logement (02/01/2027) : pièces qui ne sont plus liées à aucune ligne (ligne retirée, compte supprimé).
  fichiers := fichiers || coalesce((select jsonb_agg(jsonb_build_object('b', o.bucket_id, 'c', o.name)) from storage.objects o
    where o.bucket_id = 'carnet-justificatifs' and o.created_at < now() - interval '1 day'
      and not exists (select 1 from public.carnet_lignes l where l.justificatif = o.name)), '[]');
  return jsonb_build_object('lignes', n, 'fichiers', fichiers);
end $$;
revoke all on function public.purge_donnees() from public, anon, authenticated;

create or replace function public.purge_appeler() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(url := 'https://wmxrmnujuqkdgvdtlnai.supabase.co/functions/v1/purge-donnees',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cle-alertes', (select valeur from public.config_privee where cle = 'alertes')),
    body := '{}'::jsonb, timeout_milliseconds := 120000);
end $$;
revoke all on function public.purge_appeler() from public, anon, authenticated;

select cron.unschedule('purge-donnees') where exists (select 1 from cron.job where jobname = 'purge-donnees');
select cron.schedule('purge-donnees', '23 2 * * *', 'select public.purge_appeler()');
