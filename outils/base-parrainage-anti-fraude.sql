-- Parrainage, anti-fraude renforcée (30/12/2026, Michael : « appliquons ceci »).
-- En plus du même téléphone et de la même adresse : refus si le parrain et le filleul ont payé avec la même carte bancaire
-- (empreinte Stripe de la carte, jamais le numéro), ou si leurs adresses e-mail sont la même boîte (points et « +suite » retirés).
alter table public.demandes add column if not exists carte_empreinte text;
comment on column public.demandes.carte_empreinte is 'Empreinte Stripe de la carte (card.fingerprint) : repère une même carte sur deux comptes, sans le numéro.';

/** Adresse e-mail ramenée à sa boîte : « Jean.Dupont+test@gmail.com » → « jeandupont@gmail.com ». */
create or replace function public.email_normalise(p text) returns text language sql immutable as $$
  select case when split_part(lower(trim(p)), '@', 2) in ('gmail.com', 'googlemail.com')
    then replace(split_part(split_part(lower(trim(p)), '@', 1), '+', 1), '.', '') || '@gmail.com'
    else split_part(split_part(lower(trim(p)), '@', 1), '+', 1) || '@' || split_part(lower(trim(p)), '@', 2) end;
$$;

create or replace function public.parrainage_suspect(p_parrain uuid, p_filleul uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profils p, public.profils f where p.id = p_parrain and f.id = p_filleul
           and coalesce(regexp_replace(p.telephone, '\D', '', 'g'), '') <> '' and regexp_replace(p.telephone, '\D', '', 'g') = regexp_replace(coalesce(f.telephone, ''), '\D', '', 'g'))
      or exists (select 1 from public.demandes a join public.demandes b on lower(trim(a.rue)) = lower(trim(b.rue)) and a.code_postal = b.code_postal
                 where a.client_id = p_parrain and b.client_id = p_filleul)
      or exists (select 1 from public.demandes a join public.demandes b on a.carte_empreinte = b.carte_empreinte
                 where a.client_id = p_parrain and b.client_id = p_filleul and a.carte_empreinte is not null)
      or exists (select 1 from auth.users a, auth.users b where a.id = p_parrain and b.id = p_filleul and public.email_normalise(a.email) = public.email_normalise(b.email));
$$;
revoke all on function public.parrainage_suspect(uuid, uuid) from public, anon, authenticated;

-- Récompense d'un parrainage : identique à la version du 26/11/2026, le contrôle de fraude passe par parrainage_suspect.
create or replace function public.recompenser_parrainage(p_filleul uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pa public.parrainages; p public.profils; f public.profils; n int; actifs int;
begin
  select * into pa from public.parrainages where filleul_id = p_filleul
     and (statut = 'en_attente' or (statut = 'recompense' and type = 'client' and etape < 3)) for update;
  if pa.filleul_id is null then return; end if;
  select * into p from public.profils where id = pa.parrain_id;
  select * into f from public.profils where id = pa.filleul_id;
  if pa.statut = 'recompense' then
    select count(*) into n from public.demandes where client_id = p_filleul and statut = 'TERMINEE';
    if n >= 3 then
      perform public.accorder_avantage(p.id, 'frais', 2, 'parrainage_fidele');
      update public.parrainages set etape = 3 where filleul_id = p_filleul;
    end if;
    return;
  end if;
  if pa.type in ('cleaneur', 'client_cleaneur') then
    select count(*) into n from public.demandes where cleaneur_id = p_filleul and statut = 'TERMINEE';
    if n < 3 then return; end if;
  elsif not exists (select 1 from public.demandes where client_id = p_filleul and statut = 'TERMINEE') then return;
  end if;
  if public.parrainage_suspect(p.id, f.id) then
    update public.parrainages set statut = 'refuse' where filleul_id = p_filleul; return;
  end if;
  if (select count(*) from public.parrainages where parrain_id = p.id and statut = 'recompense' and recompense_le > now() - interval '365 days') >= 10 then
    update public.parrainages set statut = 'plafond' where filleul_id = p_filleul; return;
  end if;
  if pa.type = 'conciergerie' then
    update public.profils set mois_abonnement_offerts = mois_abonnement_offerts + 1 where id in (p.id, f.id);
  elsif pa.type = 'cleaneur' then
    perform public.accorder_avantage(p.id, 'commission', 3, 'parrainage');
    update public.profils set avance_parrain_jusqu = greatest(coalesce(avance_parrain_jusqu, now()), now()) + interval '1 month' where id = p.id;
  elsif pa.type = 'client_cleaneur' then
    perform public.accorder_avantage(p.id, 'frais', 3, 'parrainage');
  else
    perform public.accorder_avantage(p.id, 'frais', 1, 'parrainage');
  end if;
  update public.parrainages set statut = 'recompense', recompense_le = now(), etape = 1 where filleul_id = p_filleul;
  if pa.type = 'cleaneur' then perform public.palier_filleuls_actifs(p.id); end if;
  select count(*) into actifs from public.parrainages where parrain_id = p.id and statut = 'recompense';
  if actifs >= 10 and p.ambassadeur_niveau < 2 then
    update public.profils set ambassadeur_niveau = 2, ambassadeur_jusqu = greatest(coalesce(ambassadeur_jusqu, now()), now()) + interval '12 months' where id = p.id;
  elsif actifs >= 3 and p.ambassadeur_niveau < 1 then
    update public.profils set ambassadeur_niveau = 1, ambassadeur_jusqu = greatest(coalesce(ambassadeur_jusqu, now()), now()) + interval '3 months' where id = p.id;
  end if;
  if actifs in (3, 10) and pa.type <> 'cleaneur' then
    perform public.notifier(p.id, 'client', 'info', 'important', 'Vous êtes Ambassadeur Cleaneroo',
      'Merci ! ' || actifs || ' filleuls : plus aucuns frais de service sur vos réservations pendant ' || case when actifs = 10 then '12' else '3' end || ' mois.', null);
  end if;
end $$;
