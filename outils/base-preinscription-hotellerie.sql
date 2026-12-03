-- Pré-inscription des hôtels et campings (03/12/2026, demande de Michael) : type d'établissement et nombre de
-- chambres ou d'hébergements, donnés à l'inscription, pour voir les futurs clients dans « Préparation du lancement ».
-- Appliqué sur Supabase (migrations preinscription_hotellerie et prelancement_hotellerie).
alter table public.profils
  add column if not exists hotellerie_type text check (hotellerie_type in ('hotel','camping')),
  add column if not exists hotellerie_unites integer check (hotellerie_unites between 1 and 5000);

create or replace function public.inscription_hotellerie()
 returns trigger language plpgsql security definer set search_path to ''
as $f$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_type text := m->>'hotellerie_type'; v_n integer;
begin
  if v_type not in ('hotel','camping') then return new; end if;
  begin v_n := nullif(m->>'hotellerie_unites','')::integer; exception when others then v_n := null; end;
  if v_n is not null and (v_n < 1 or v_n > 5000) then v_n := null; end if;
  update public.profils set hotellerie_type = v_type, hotellerie_unites = v_n where id = new.id;
  return new;
exception when others then return new;   -- ne jamais empêcher une inscription
end $f$;

drop trigger if exists apres_inscription_zhotellerie on auth.users;
create trigger apres_inscription_zhotellerie after insert on auth.users
  for each row execute function public.inscription_hotellerie();

-- tableau_prelancement() renvoie en plus « hotellerie » : { hotel, hotel_unites, camping, camping_unites, liste[] }.
