-- Relevés mensuels du salarié (17/12/2026, demande de Michael) : les heures effectuées arrivent dans son espace, mois par mois,
-- avec l'état : en cours, à déclarer par l'employeur, déclaré à l'Urssaf (en attente de paiement), payé.
-- Cleaneroo ne verse aucun salaire : « payé » est indiqué par l'employeur (« J'ai payé ») ou par le salarié (« J'ai reçu mon salaire »).
alter table public.cesu_mois add column if not exists paye_le date;
alter table public.cesu_mois add column if not exists paye_indique_par text check (paye_indique_par in ('employeur', 'salarie'));

create or replace function public.cesu_marquer_paye(p_contrat uuid, p_mois date) returns text language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats; moi uuid := auth.uid(); qui text;
begin
  select * into c from public.cesu_contrats where id = p_contrat and moi in (employeur_id, salarie_id);
  if c.id is null then return 'introuvable'; end if;
  qui := case when moi = c.employeur_id then 'employeur' else 'salarie' end;
  update public.cesu_mois set paye_le = public.cesu_aujourdhui(), paye_indique_par = qui
   where contrat_id = c.id and mois = date_trunc('month', p_mois)::date and statut = 'DECLARE' and paye_le is null;
  if not found then return 'etat'; end if;
  if qui = 'employeur' then
    perform public.notifier(c.salarie_id, 'cleaneur', 'paiement', 'important', 'Emploi CESU : salaire versé',
      'Votre employeur indique avoir versé votre salaire de ' || to_char(p_mois, 'MM/YYYY') || '. Confirmez sa réception dans vos relevés.', 'emploi-cesu');
  else
    perform public.notifier(c.employeur_id, 'client', 'paiement', 'standard', 'Emploi CESU : salaire reçu',
      'Votre salarié(e) confirme avoir reçu le salaire de ' || to_char(p_mois, 'MM/YYYY') || '.', 'emploi-cesu/employeur');
  end if;
  return 'ok';
end $$;
revoke all on function public.cesu_marquer_paye(uuid, date) from public, anon;
grant execute on function public.cesu_marquer_paye(uuid, date) to authenticated;

-- Espace salarié : chaque mois porte ses heures (passages comptés) et la date de paiement.
do $$ declare def text := pg_get_functiondef('public.cesu_mon_espace()'::regprocedure); begin
  if position('paye_le' in def) = 0 then
    def := replace(def, '''net_total_c'', m.net_total_c, ''statut'', m.statut, ''declare_le'', m.declare_le, ''employeur'', p.prenom)',
      '''net_total_c'', m.net_total_c, ''statut'', m.statut, ''declare_le'', m.declare_le, ''employeur'', p.prenom,
        ''paye_le'', m.paye_le, ''paye_indique_par'', m.paye_indique_par, ''salaire_net_c'', c.salaire_net_c,
        ''passages'', coalesce((select jsonb_agg(jsonb_build_object(''date'', v.date_prevue, ''minutes'', case when v.statut in (''ANNULE_DU'', ''FERIE'') then v.minutes_prevues else v.minutes_retenues end,
            ''statut'', v.statut) order by v.date_prevue) from public.cesu_passages v where v.contrat_id = m.contrat_id
            and v.date_prevue >= m.mois and v.date_prevue < (m.mois + interval ''1 month'')::date
            and v.statut in (''CONFIRME'', ''CORRIGE'', ''A_CONFIRMER'', ''ANNULE_DU'', ''FERIE'')), ''[]''))');
    execute def;
  end if;
end $$;
