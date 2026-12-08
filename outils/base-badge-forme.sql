-- Badge « Formé » sur la fiche publique d'un Cleaner (8 décembre 2026, décision de Vincent) : vrai si le Socle Cleaneroo est validé
-- (quiz réussi, table qualifications) et le dossier validé. Ne renvoie qu'un oui/non, comme le badge Renfort. Rejouable.
create or replace function public.cleaneur_forme(p_cleaneur uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.qualifications q join public.profils p on p.id = q.cleaneur_id
                  where q.cleaneur_id = p_cleaneur and q.module = 'socle' and q.valide_le is not null and p.dossier = 'VALIDE');
$$;
revoke execute on function public.cleaneur_forme(uuid) from public;
grant execute on function public.cleaneur_forme(uuid) to anon, authenticated;

-- Contrôle (lecture seule) : doit répondre false pour un identifiant inconnu, sans erreur.
select public.cleaneur_forme('00000000-0000-0000-0000-000000000000'::uuid) as ok_sans_erreur;
