-- Inscription des conciergeries et SCI (03/12/2026, demande de Michael) : type d'activité et nombre de biens, donnés à
-- l'inscription, pour voir les futurs clients dans « Préparation du lancement ». Appliqué sur Supabase
-- (migrations inscription_conciergerie_sci et prelancement_conciergeries).
alter table public.profils
  add column if not exists pro_type text check (pro_type in ('conciergerie','sci')),
  add column if not exists pro_biens integer check (pro_biens between 1 and 5000);

create or replace function public.inscription_pro_type()
 returns trigger language plpgsql security definer set search_path to ''
as $f$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_type text := m->>'pro_type'; v_n integer;
begin
  if v_type not in ('conciergerie','sci') then return new; end if;
  begin v_n := nullif(m->>'pro_biens','')::integer; exception when others then v_n := null; end;
  if v_n is not null and (v_n < 1 or v_n > 5000) then v_n := null; end if;
  update public.profils set pro_type = v_type, pro_biens = v_n where id = new.id;
  return new;
exception when others then return new;   -- ne jamais empêcher une inscription
end $f$;

drop trigger if exists apres_inscription_zpro on auth.users;
create trigger apres_inscription_zpro after insert on auth.users
  for each row execute function public.inscription_pro_type();

-- tableau_prelancement() renvoie en plus « conciergeries » : { conciergerie, conciergerie_biens, sci, sci_biens, liste[] }.
