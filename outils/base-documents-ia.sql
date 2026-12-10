-- Contrôle automatique des pièces du dossier Cleaner par IA (10 décembre 2026).
-- Fonction serveur : supabase/functions/controle-document. Elle écrit l'avis de l'IA ; elle ne change jamais le statut de la pièce.
-- Rejouable sans risque.

alter table public.documents_cleaneur add column if not exists ia_avis text
  check (ia_avis is null or ia_avis in ('conforme', 'a_verifier', 'non_conforme', 'erreur'));
alter table public.documents_cleaneur add column if not exists ia_resultat jsonb;
alter table public.documents_cleaneur add column if not exists ia_le timestamptz;

-- Un Cleaner ne peut pas écrire lui-même un avis : à l'insertion, les colonnes de l'IA sont vidées, sauf pour la fonction serveur.
create or replace function public.documents_ia_vides() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') <> 'service_role' then
    new.ia_avis := null; new.ia_resultat := null; new.ia_le := null;
  end if;
  return new;
end $$;
drop trigger if exists documents_ia_vides on public.documents_cleaneur;
create trigger documents_ia_vides before insert on public.documents_cleaneur
  for each row execute function public.documents_ia_vides();

-- Vérification
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'documents_cleaneur' and column_name like 'ia_%' order by 1;
