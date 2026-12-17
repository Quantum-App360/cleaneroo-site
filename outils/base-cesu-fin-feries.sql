-- Jours fériés selon le territoire (17/12/2026) : en plus des 11 jours fériés nationaux, commémoration de l'abolition de l'esclavage
-- (Guadeloupe 27 mai, Martinique 22 mai, Guyane 10 juin, La Réunion 20 décembre, Mayotte 27 avril, Saint-Martin 28 mai,
-- Saint-Barthélemy 9 octobre) et Alsace-Moselle (Vendredi saint, 26 décembre). Le planning les marque automatiquement.
create or replace function public.cesu_est_ferie(p_jour date, p_cp text) returns boolean language sql immutable set search_path = '' as $$
  select public.cesu_est_ferie(p_jour)
    or (public.cesu_territoire(p_cp) = 'guadeloupe' and to_char(p_jour, 'MM-DD') = '05-27')
    or (public.cesu_territoire(p_cp) = 'martinique' and to_char(p_jour, 'MM-DD') = '05-22')
    or (public.cesu_territoire(p_cp) = 'guyane' and to_char(p_jour, 'MM-DD') = '06-10')
    or (public.cesu_territoire(p_cp) = 'reunion' and to_char(p_jour, 'MM-DD') = '12-20')
    or (public.cesu_territoire(p_cp) = 'mayotte' and to_char(p_jour, 'MM-DD') = '04-27')
    or (public.cesu_territoire(p_cp) = 'saint-martin' and to_char(p_jour, 'MM-DD') = '05-28')
    or (public.cesu_territoire(p_cp) = 'saint-barthelemy' and to_char(p_jour, 'MM-DD') = '10-09')
    or (left(coalesce(p_cp, ''), 2) in ('57', '67', '68') and (to_char(p_jour, 'MM-DD') = '12-26'
        or p_jour = public.cesu_paques(extract(year from p_jour)::int) - 2));
$$;

do $$ declare def text := pg_get_functiondef('public.cesu_planifier(uuid)'::regprocedure); begin
  if position('cesu_est_ferie(jour, cp)' in def) = 0 then
    def := replace(def, 'declare c public.cesu_contrats; n int;', 'declare c public.cesu_contrats; cp text; n int;');
    def := replace(def, '  select semaines_planifiees into n from public.cesu_reglages where id = 1;',
      '  select semaines_planifiees into n from public.cesu_reglages where id = 1;
  select o.code_postal into cp from public.cesu_offres o where o.id = c.offre_id;');
    def := replace(def, 'public.cesu_est_ferie(jour)', 'public.cesu_est_ferie(jour, cp)');
    execute def;
  end if;
end $$;
-- Passages déjà planifiés : on marque les nouveaux jours fériés.
update public.cesu_passages v set statut = 'FERIE', maj_le = now()
  from public.cesu_contrats c join public.cesu_offres o on o.id = c.offre_id
 where c.id = v.contrat_id and v.statut = 'PREVU' and v.date_prevue >= public.cesu_aujourdhui()
   and public.cesu_est_ferie(v.date_prevue, o.code_postal);

-- Fin de contrat : le type de rupture est enregistré (licenciement, démission, fin pendant l'essai, rupture conventionnelle).
alter table public.cesu_contrats add column if not exists rupture_type text check (rupture_type in ('licenciement', 'demission', 'essai', 'conventionnelle', 'autre'));

drop function if exists public.cesu_finir_contrat(uuid, date, text);
create or replace function public.cesu_finir_contrat(p_contrat uuid, p_date_fin date, p_motif text default '', p_type text default 'autre') returns text
language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats; moi uuid := auth.uid(); typ text := coalesce(nullif(p_type, ''), 'autre');
begin
  select * into c from public.cesu_contrats where id = p_contrat and moi in (employeur_id, salarie_id) and statut = 'EN_COURS';
  if c.id is null then return 'introuvable'; end if;
  if p_date_fin is null or p_date_fin < public.cesu_aujourdhui() then return 'date'; end if;
  if typ not in ('licenciement', 'demission', 'essai', 'conventionnelle', 'autre') then return 'type'; end if;
  if (typ = 'licenciement' and moi <> c.employeur_id) or (typ = 'demission' and moi <> c.salarie_id) then return 'type'; end if;
  if typ = 'essai' and (c.fin_essai is null or public.cesu_aujourdhui() > c.fin_essai) then return 'essai'; end if;
  update public.cesu_contrats set date_fin = p_date_fin, rupture_type = typ,
    statut = case when p_date_fin <= public.cesu_aujourdhui() then 'TERMINE' else statut end where id = c.id;
  delete from public.cesu_passages where contrat_id = c.id and date_prevue > p_date_fin and statut in ('PREVU', 'FERIE');
  if moi = c.employeur_id and c.fin_essai is not null and p_date_fin <= c.fin_essai then
    update public.cesu_offres set statut = 'PUBLIEE', frais_mer_offerts = true where id = c.offre_id;
  end if;
  perform public.notifier(case when moi = c.employeur_id then c.salarie_id else c.employeur_id end,
    case when moi = c.employeur_id then 'cleaneur' else 'client' end, 'alerte', 'important', 'Emploi CESU : fin du contrat',
    'Le contrat se termine le ' || to_char(p_date_fin, 'DD/MM/YYYY') || case typ when 'licenciement' then ' (licenciement)' when 'demission' then ' (démission)'
      when 'essai' then ' (fin pendant la période d''essai)' when 'conventionnelle' then ' (rupture conventionnelle)' else '' end || '. ' || left(coalesce(p_motif, ''), 200), 'emploi-cesu');
  return 'ok';
end $$;
revoke all on function public.cesu_finir_contrat(uuid, date, text, text) from public, anon;
grant execute on function public.cesu_finir_contrat(uuid, date, text, text) to authenticated;
