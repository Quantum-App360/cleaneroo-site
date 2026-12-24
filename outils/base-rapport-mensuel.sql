-- Rapport mensuel des conciergeries et des hôtels (25/12/2026, Michael : « c'est ce qui la fait rester »).
-- Le 1er de chaque mois, chaque conciergerie ou hôtel qui a eu des ménages le mois passé reçoit dans sa messagerie et par e-mail :
-- ménages faits, logements concernés, heures de ménage confiées, photos avant/après, factures, montant, prochains ménages prévus.
-- Les chiffres viennent des missions et des factures déjà enregistrées : aucune nouvelle donnée collectée.
-- Migration : rapport_mensuel_2512 (APPLIQUÉE le 25/12/2026).

create table if not exists public.rapports_mensuels (
  client_id uuid not null references public.profils(id) on delete cascade,
  mois date not null,
  chiffres jsonb not null default '{}'::jsonb,
  envoye_le timestamptz not null default now(),
  primary key (client_id, mois));
alter table public.rapports_mensuels enable row level security;
drop policy if exists "rapport : le client" on public.rapports_mensuels;
create policy "rapport : le client" on public.rapports_mensuels for select to authenticated using (client_id = (select auth.uid()));

create or replace function public.chiffres_rapport(p_client uuid, p_mois date)
returns jsonb language sql stable security definer set search_path = '' as $$
  with m as (
    select d.* from public.demandes d
    where d.client_id = p_client and d.statut in ('A_VALIDER', 'TERMINEE')
      and d.creneau >= date_trunc('month', p_mois) and d.creneau < date_trunc('month', p_mois) + interval '1 month')
  select jsonb_build_object(
    'menages', (select count(*) from m),
    'logements', (select count(distinct coalesce(m.details->>'bienId', m.rue || m.code_postal)) from m),
    'minutes', (select coalesce(sum(coalesce(m.duree_min, 120) * greatest(coalesce(m.nombre_cleaneurs, 1), 1)), 0) from m),
    'montant_c', (select coalesce(sum(coalesce(m.paiement_c, m.estimation_c, 0)), 0) from m),
    'photos', (select count(*) from public.controles_pieces cp join m on m.reference = cp.reference where cp.photo_avant is not null)
              + (select count(*) from public.controles_pieces cp join m on m.reference = cp.reference where cp.photo_apres is not null),
    'factures', (select count(*) from public.factures f where f.client_id = p_client
                 and f.date_emission >= date_trunc('month', p_mois)::date and f.date_emission < (date_trunc('month', p_mois) + interval '1 month')::date),
    'reclamations', (select count(*) from public.controles_internes ci join m on m.reference = ci.reference where ci.resultat = 'a_reprendre'),
    'a_venir', (select count(*) from public.demandes d where d.client_id = p_client and d.statut in ('CONFIRMEE', 'PUBLIEE', 'EN_ATTENTE')
                and d.creneau >= now() and d.creneau < now() + interval '31 days'));
$$;
revoke all on function public.chiffres_rapport(uuid, date) from public, anon, authenticated;

create or replace function public.envoyer_rapports_mensuels()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; c jsonb; v_mois date := (date_trunc('month', now() at time zone 'Europe/Paris') - interval '1 month')::date; n integer := 0;
  nom_mois text; h numeric; texte text;
begin
  nom_mois := (array['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'])[extract(month from v_mois)::int] || ' ' || extract(year from v_mois)::int;
  for r in select p.id, p.prenom, p.societe from public.profils p
           where coalesce(p.statuts, '{}') && array['pro', 'hotellerie']
             and not exists (select 1 from public.rapports_mensuels z where z.client_id = p.id and z.mois = v_mois) loop
    c := public.chiffres_rapport(r.id, v_mois);
    continue when (c->>'menages')::int = 0;
    h := round((c->>'minutes')::numeric / 60, 1);
    texte := 'Bonjour ' || coalesce(nullif(btrim(r.prenom), ''), '') || ',' || E'\n\n'
      || 'Voici le bilan de ' || nom_mois || coalesce(' pour ' || nullif(btrim(r.societe), ''), '') || ' :' || E'\n'
      || '• ' || (c->>'menages') || ' ménage' || case when (c->>'menages')::int > 1 then 's faits' else ' fait' end
      || ' dans ' || (c->>'logements') || ' logement' || case when (c->>'logements')::int > 1 then 's' else '' end || E'\n'
      || '• ' || replace(h::text, '.', ',') || ' h de ménage réalisées par vos Cleaners' || E'\n'
      || '• ' || (c->>'photos') || ' photos avant et après, à retrouver sur chaque ménage' || E'\n'
      || '• ' || (c->>'factures') || ' facture' || case when (c->>'factures')::int > 1 then 's' else '' end || ' du mois, à télécharger dans votre espace (Factures)' || E'\n'
      || '• ' || replace(to_char((c->>'montant_c')::numeric / 100, 'FM9999990D00'), '.', ',') || ' € de prestations' || E'\n'
      || case when (c->>'reclamations')::int > 0 then '• ' || (c->>'reclamations') || ' point' || case when (c->>'reclamations')::int > 1 then 's' else '' end || ' repris après contrôle' || E'\n' else '' end
      || case when (c->>'a_venir')::int > 0 then E'\n' || (c->>'a_venir') || ' ménage' || case when (c->>'a_venir')::int > 1 then 's sont déjà prévus' else ' est déjà prévu' end || ' dans les 30 prochains jours.' else '' end
      || E'\n\nUne remarque ou un logement à ajouter ? Répondez simplement à ce message.' || E'\n\n' || 'L''équipe Cleaneroo';
    perform public.notifier(r.id, 'client', 'info', 'info', 'Votre bilan Cleaneroo de ' || nom_mois, texte, null);
    insert into public.rapports_mensuels (client_id, mois, chiffres) values (r.id, v_mois, c) on conflict do nothing;
    n := n + 1;
  end loop;
  delete from public.rapports_mensuels where rapports_mensuels.mois < now() - interval '3 years';
  return n;
end $$;
revoke all on function public.envoyer_rapports_mensuels() from public, anon, authenticated;
select cron.unschedule('rapports-mensuels') where exists (select 1 from cron.job where jobname = 'rapports-mensuels');
select cron.schedule('rapports-mensuels', '43 7 1 * *', 'select public.envoyer_rapports_mensuels()');

-- Le dernier rapport, pour la carte de l'espace conciergerie.
create or replace function public.mes_rapports()
returns table(mois date, chiffres jsonb) language sql stable security definer set search_path = '' as $$
  select z.mois, z.chiffres from public.rapports_mensuels z where z.client_id = auth.uid() order by z.mois desc limit 12;
$$;
revoke all on function public.mes_rapports() from public, anon;
grant execute on function public.mes_rapports() to authenticated;
