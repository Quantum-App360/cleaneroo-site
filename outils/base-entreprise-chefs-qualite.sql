-- Espace « Entreprise de nettoyage », suite (24/12/2026) : chef d'équipe et tableau qualité.
-- Appliqué le 24/12/2026 (migration entreprise_chefs_qualite_2412).
-- Chef d'équipe : un salarié que le gérant nomme. Il voit le planning de son groupe (lui + les intervenants rattachés) sur 14 jours
-- et peut réaffecter une mission confirmée entre les membres de son groupe. Jamais de prix, de chiffre d'affaires ni de gestion.
-- Qualité : pour le gérant, par intervenant sur 90 jours : missions, note moyenne, avis de 3 ou moins, réclamations, ponctualité.

alter table public.societe_salaries add column if not exists role text not null default 'intervenant';
alter table public.societe_salaries add column if not exists chef_groupe uuid references public.profils(id) on delete set null;
do $$ begin
  alter table public.societe_salaries add constraint societe_salaries_role check (role in ('intervenant', 'chef'));
exception when duplicate_object then null; end $$;

-- Gérant : rôle d'un salarié et son chef d'équipe (un chef n'a pas de chef).
create or replace function public.definir_role_salarie(p_id uuid, p_role text, p_chef uuid default null) returns text
language plpgsql security definer set search_path to '' as $$
declare s public.societe_salaries;
begin
  select * into s from public.societe_salaries where id = p_id and societe_id = auth.uid() and statut = 'ACTIF';
  if not found then return 'introuvable'; end if;
  if p_role not in ('intervenant', 'chef') then return 'role'; end if;
  if p_role = 'intervenant' and p_chef is not null and not exists (select 1 from public.societe_salaries c
      where c.societe_id = auth.uid() and c.membre_id = p_chef and c.role = 'chef' and c.statut = 'ACTIF' and c.membre_id <> s.membre_id) then return 'chef'; end if;
  update public.societe_salaries set role = p_role, chef_groupe = case when p_role = 'chef' then null else p_chef end where id = p_id;
  if p_role = 'intervenant' then
    update public.societe_salaries set chef_groupe = null where societe_id = auth.uid() and chef_groupe = s.membre_id;   -- ancien groupe libéré
  end if;
  return 'ok';
end $$;

create or replace function public.roles_equipe() returns table(id uuid, membre_id uuid, role text, chef_groupe uuid)
language sql stable security definer set search_path to '' as $$
  select s.id, s.membre_id, s.role, s.chef_groupe from public.societe_salaries s where s.societe_id = auth.uid() $$;

-- Groupe d'un chef : lui-même et les intervenants actifs qui lui sont rattachés.
create or replace function public.groupe_du_chef(p_chef uuid) returns uuid[]
language sql stable security definer set search_path to '' as $$
  select array_append(coalesce(array_agg(s.membre_id) filter (where s.membre_id is not null), '{}'), p_chef)
    from public.societe_salaries s
   where s.chef_groupe = p_chef and s.statut = 'ACTIF'
     and s.societe_id = (select c.societe_id from public.societe_salaries c where c.membre_id = p_chef and c.role = 'chef' and c.statut = 'ACTIF' limit 1) $$;

-- Chef d'équipe : son groupe, ses missions sur 14 jours (sans prix), les absences du groupe. null s'il n'est pas chef.
create or replace function public.mon_groupe() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare c public.societe_salaries; g uuid[];
begin
  select * into c from public.societe_salaries where membre_id = auth.uid() and role = 'chef' and statut = 'ACTIF' limit 1;
  if not found then return null; end if;
  g := public.groupe_du_chef(auth.uid());
  return jsonb_build_object(
    'membres', (select coalesce(jsonb_agg(jsonb_build_object('membre_id', s.membre_id, 'prenom', s.prenom, 'nom', s.nom) order by s.prenom), '[]')
                  from public.societe_salaries s where s.societe_id = c.societe_id and s.statut = 'ACTIF' and s.membre_id = any (g)),
    'missions', (select coalesce(jsonb_agg(jsonb_build_object('reference', d.reference, 'statut', d.statut, 'rubrique_id', d.rubrique_id, 'creneau', d.creneau,
                    'duree_min', d.duree_min, 'ville', d.ville, 'chef_id', d.cleaneur_id, 'equipiers', coalesce(d.equipiers, '{}'),
                    'formations_exigees', public.formations_exigees(d)) order by d.creneau), '[]')
                  from public.demandes d
                 where d.societe_id = c.societe_id and d.statut in ('CONFIRMEE', 'EN_ROUTE', 'SUR_PLACE', 'EN_COURS')
                   and d.creneau < now() + interval '14 days'
                   and (d.cleaneur_id = any (g) or coalesce(d.equipiers, '{}') && g)),
    'absences', (select coalesce(jsonb_agg(jsonb_build_object('membre_id', a.membre_id, 'debut', a.debut, 'fin', a.fin, 'type', a.type)), '[]')
                  from public.absences_salaries a where a.societe_id = c.societe_id and a.membre_id = any (g) and a.fin >= current_date),
    'formations', (select coalesce(jsonb_object_agg(x::text, public.modules_valides(x)), '{}') from unnest(g) x));
end $$;

-- Chef d'équipe : réaffecter une mission confirmée de son groupe à des membres de son groupe (formation exigée respectée).
create or replace function public.reaffecter_groupe(p_reference text, p_chef uuid, p_equipiers uuid[]) returns text
language plpgsql security definer set search_path to '' as $$
declare c public.societe_salaries; d public.demandes; g uuid[]; eq uuid[] := array(select distinct x from unnest(coalesce(p_equipiers, '{}')) x where x <> p_chef);
begin
  select * into c from public.societe_salaries where membre_id = auth.uid() and role = 'chef' and statut = 'ACTIF' limit 1;
  if not found then return 'chef'; end if;
  g := public.groupe_du_chef(auth.uid());
  select * into d from public.demandes where reference = p_reference and societe_id = c.societe_id;
  if d.id is null then return 'introuvable'; end if;
  if d.statut <> 'CONFIRMEE' then return 'statut'; end if;
  if not (d.cleaneur_id = any (g) or coalesce(d.equipiers, '{}') && g) then return 'groupe'; end if;
  if not (p_chef = any (g)) or exists (select 1 from unnest(eq) x where not (x = any (g))) then return 'membre'; end if;
  if not public.formations_exigees(d) <@ public.modules_valides(p_chef)
     or exists (select 1 from unnest(eq) x where not public.formations_exigees(d) <@ public.modules_valides(x)) then return 'formation'; end if;
  update public.demandes set cleaneur_id = p_chef, equipiers = eq where id = d.id;
  if p_chef <> auth.uid() then
    perform public.notifier(p_chef, 'cleaneur', 'confirmee', 'important', 'Nouvelle mission pour vous', coalesce(d.ville, '') || ' · vous êtes chef d''équipe', d.reference);
  end if;
  perform public.notifier(x, 'cleaneur', 'confirmee', 'important', 'Nouvelle mission pour vous', coalesce(d.ville, '') || ' · en équipe', d.reference) from unnest(eq) x where x <> auth.uid();
  perform public.notifier(c.societe_id, 'cleaneur', 'info', 'standard', 'Mission réaffectée par ' || coalesce(c.prenom, 'votre chef d''équipe'),
    coalesce(d.ville, '') || ' · ' || coalesce(to_char(d.creneau at time zone 'Europe/Paris', 'DD/MM à HH24"h"MI'), ''), d.reference);
  return 'ok';
end $$;

-- Gérant : qualité par intervenant (lui compris) sur p_jours jours. Avis et réclamations comptent pour le chef et ses équipiers.
create or replace function public.qualite_societe(p_jours int default 90) returns table(membre_id uuid, missions int, note numeric, nb_avis int, avis_bas int, reclamations int, a_l_heure int, avec_arrivee int)
language sql stable security definer set search_path to '' as $$
  with m as (
    select d.id, d.reference, d.creneau, d.etapes, x as membre_id, x = d.cleaneur_id as chef
      from public.demandes d cross join lateral unnest(array_prepend(d.cleaneur_id, coalesce(d.equipiers, '{}'))) x
     where d.societe_id = auth.uid() and d.statut in ('TERMINEE', 'A_VALIDER') and d.creneau >= now() - make_interval(days => least(greatest(p_jours, 7), 365))
       and exists (select 1 from public.profils me where me.id = auth.uid() and me.societe_equipe))
  select m.membre_id, count(*)::int,
         round(avg(a.note)::numeric, 1), count(a.note)::int, count(*) filter (where a.note <= 3)::int,
         (select count(*)::int from public.litiges l where l.demande_id in (select m2.id from m m2 where m2.membre_id = m.membre_id)),
         count(*) filter (where m.chef and m.etapes ? 'sur_place' and (m.etapes ->> 'sur_place')::timestamptz <= m.creneau + interval '15 minutes')::int,
         count(*) filter (where m.chef and m.etapes ? 'sur_place')::int
    from m left join public.avis a on a.reference = m.reference
   group by m.membre_id $$;

revoke all on function public.definir_role_salarie(uuid, text, uuid) from public, anon;
revoke all on function public.roles_equipe() from public, anon;
revoke all on function public.groupe_du_chef(uuid) from public, anon, authenticated;
revoke all on function public.mon_groupe() from public, anon;
revoke all on function public.reaffecter_groupe(text, uuid, uuid[]) from public, anon;
revoke all on function public.qualite_societe(int) from public, anon;
grant execute on function public.definir_role_salarie(uuid, text, uuid) to authenticated;
grant execute on function public.roles_equipe() to authenticated;
grant execute on function public.mon_groupe() to authenticated;
grant execute on function public.reaffecter_groupe(text, uuid, uuid[]) to authenticated;
grant execute on function public.qualite_societe(int) to authenticated;
