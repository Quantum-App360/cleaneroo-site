-- Guide « Créer ma micro-entreprise » (01/12/2026, prompt-site-onglet-micro-entreprise.md, partie 4.5).
-- Un Cleaner connecté sans SIRET peut cocher « J'ai déposé ma demande sur le site officiel » : la date du jour est gardée dans son profil.
-- L'administration voit « Micro-entreprise en cours de création depuis le … » dans la liste des dossiers. Aucun email automatique.
-- Sans risque de rejouer.

alter table public.profils add column if not exists micro_demande_le date;
grant update (micro_demande_le) on public.profils to authenticated;

-- Lecture pour l'administration : dossiers Cleaner sans SIRET dont la demande a été déposée.
create or replace function public.micro_en_cours() returns table (id uuid, micro_demande_le date)
language sql stable security definer set search_path = '' as $$
  select p.id, p.micro_demande_le from public.profils p
  where public.est_admin() and p.micro_demande_le is not null and coalesce(p.siret, '') = '';
$$;
revoke all on function public.micro_en_cours() from public, anon;
grant execute on function public.micro_en_cours() to authenticated;

-- Contrôle (à lire dans les résultats)
select 'colonne micro_demande_le' as controle, exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profils' and column_name = 'micro_demande_le') as ok
union all
select 'fonction micro_en_cours', exists (select 1 from pg_proc where proname = 'micro_en_cours');
