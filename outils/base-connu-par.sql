-- « Comment avez-vous connu Cleaneroo ? » à l'inscription des Cleaners et des salariés CESU (22 décembre 2026, demande de Vincent).
-- Le site envoie connu_par (une des valeurs ci-dessous) et connu_par_precision (si « autre ») avec l'inscription ;
-- ce déclencheur les recopie dans le profil. Même liste sur le site : REGLES.CONNU_PAR (assets/js/regles.js).
-- Lisible seulement par les administrateurs (fiche du Cleaner et compteur des réponses). Rejouable sans risque.
-- À appliquer par Vincent dans l'éditeur SQL de Supabase. Tant qu'il n'est pas appliqué, l'inscription fonctionne :
-- la réponse est seulement gardée dans les données du compte, et recopiée par la partie 3 ci-dessous une fois appliqué.

-- 1. Deux colonnes dans le profil.
alter table public.profils add column if not exists connu_par text
  check (connu_par in ('chatgpt', 'reseaux', 'google', 'proche', 'annonce', 'sms', 'autre'));
alter table public.profils add column if not exists connu_par_precision text check (char_length(connu_par_precision) <= 80);

-- 2. Recopie à l'inscription, après la création du profil (déclencheur « apres_inscription », ordre alphabétique).
create or replace function public.connu_par_profil() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v text := m ->> 'connu_par';
begin
  if v in ('chatgpt', 'reseaux', 'google', 'proche', 'annonce', 'sms', 'autre') then
    update public.profils p set connu_par = v,
      connu_par_precision = case when v = 'autre' then nullif(left(btrim(coalesce(m ->> 'connu_par_precision', '')), 80), '') end
    where p.id = new.id;
  end if;
  return new;
exception when others then
  return new;   -- la réponse ne doit jamais empêcher une inscription
end $$;
revoke all on function public.connu_par_profil() from public, anon, authenticated;
drop trigger if exists apres_inscription_zconnu on auth.users;
create trigger apres_inscription_zconnu after insert on auth.users for each row execute function public.connu_par_profil();

-- 3. Comptes créés avant l'application de ce script : réponse reprise depuis les données de l'inscription.
update public.profils p set connu_par = u.raw_user_meta_data ->> 'connu_par',
  connu_par_precision = case when u.raw_user_meta_data ->> 'connu_par' = 'autre'
    then nullif(left(btrim(coalesce(u.raw_user_meta_data ->> 'connu_par_precision', '')), 80), '') end
from auth.users u
where u.id = p.id and p.connu_par is null
  and u.raw_user_meta_data ->> 'connu_par' in ('chatgpt', 'reseaux', 'google', 'proche', 'annonce', 'sms', 'autre');

-- 4. Compteur pour le back-office (administrateurs seulement) : nombre de Cleaners et de salariés CESU par réponse.
create or replace function public.stats_connu_par() returns table (connu_par text, cleaners integer)
language sql stable security definer set search_path = '' as $$
  select coalesce(p.connu_par, 'sans_reponse'), count(*)::int
  from public.profils p where public.est_admin()
    and not p.compte_test and ('cleaneur' = any (coalesce(p.statuts, '{}')) or exists (select 1 from public.cesu_profils s where s.id = p.id)) group by 1 order by 2 desc;
$$;
revoke all on function public.stats_connu_par() from public, anon;
grant execute on function public.stats_connu_par() to authenticated;

-- Contrôle : select * from public.stats_connu_par();   (en étant connecté comme administrateur, sinon aucune ligne)
