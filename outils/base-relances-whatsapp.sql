-- Relances des dossiers incomplets par WhatsApp, un clic par message (25/12/2026, Michael : « un clic par message, gratuit »).
-- Rien n'est envoyé par la base : elle donne la liste et note les envois faits à la main. Bloqué tant que relances_ouvertes est faux.
-- Rythme : 3 jours après l'inscription, puis 14 jours, puis 21 jours ; 3 au plus. La tâche « relances-dossiers » (e-mail) est coupée.
alter table public.prospection_reglages add column if not exists relances_ouvertes boolean not null default false;

create or replace function public.dossiers_a_relancer() returns jsonb
language sql stable security definer set search_path to '' as $$
  select case when public.est_admin() then coalesce((select jsonb_agg(to_jsonb(t) order by t.due_le) from (
    select p.id, p.prenom, p.telephone, p.ville, m.manques, m.cesu, coalesce(z.nb, 0) nb, z.derniere_le, p.cree_le,
      case coalesce(z.nb, 0) when 0 then p.cree_le + interval '3 days' when 1 then z.derniere_le + interval '14 days' else z.derniere_le + interval '21 days' end due_le
    from public.profils p left join public.relances_dossier z on z.profil_id = p.id
    cross join lateral (select public.manques_dossier(p.id) manques, exists (select 1 from public.cesu_profils c where c.id = p.id) cesu) m
    where not coalesce(p.compte_test, false) and p.role <> 'admin' and p.banni_le is null
      and coalesce(z.nb, 0) < 3 and cardinality(coalesce(m.manques, '{}')) > 0) t), '[]'::jsonb) end;
$$;
revoke all on function public.dossiers_a_relancer() from public, anon;
grant execute on function public.dossiers_a_relancer() to authenticated;

create or replace function public.relance_whatsapp_envoyee(p_id uuid) returns text
language plpgsql security definer set search_path to '' as $$
begin
  if not public.est_admin() then return 'interdit'; end if;
  if not coalesce((select r.relances_ouvertes from public.prospection_reglages r where r.id = 1), false) then return 'ferme'; end if;
  insert into public.relances_dossier (profil_id, nb, derniere_le, manques) values (p_id, 1, now(), public.manques_dossier(p_id))
  on conflict (profil_id) do update set nb = public.relances_dossier.nb + 1, derniere_le = now(), manques = excluded.manques;
  return 'ok';
end $$;
revoke all on function public.relance_whatsapp_envoyee(uuid) from public, anon;
grant execute on function public.relance_whatsapp_envoyee(uuid) to authenticated;
