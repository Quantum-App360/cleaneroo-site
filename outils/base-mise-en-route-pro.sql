-- Mise en route des conciergeries par l'équipe (26/12/2026, plan ambitieux, action de janvier 2027 : « Importer les logements et régler
-- le pilote automatique de chaque conciergerie »). L'équipe importe le tableau des logements que la conciergerie lui envoie, au nom de son
-- compte, puis règle le pilote sur « Proposé » (aucune dépense : la conciergerie est prévenue à chaque départ et programme en un geste).
-- Le mode « Automatique » reste un accord explicite de la conciergerie, logement par logement, avec son plafond : l'équipe ne l'active jamais.

create or replace function public.admin_comptes_pro() returns table (id uuid, nom text, espace text, ville text, cree_le timestamptz,
  logements int, avec_calendrier int, manuel int, propose int, auto int)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(p.raison_sociale, ''), trim(coalesce(p.prenom, '') || ' ' || coalesce(p.nom, ''))), p.espace, p.ville, p.cree_le,
    count(b.id)::int,
    count(b.id) filter (where jsonb_array_length(coalesce(b.donnees->'calendriers', '[]'::jsonb)) > 0)::int,
    count(b.id) filter (where coalesce(b.donnees->'pilote'->>'mode', 'manuel') = 'manuel')::int,
    count(b.id) filter (where b.donnees->'pilote'->>'mode' = 'propose')::int,
    count(b.id) filter (where b.donnees->'pilote'->>'mode' = 'auto')::int
  from public.profils p left join public.biens b on b.client_id = p.id
  where public.est_admin() and p.espace in ('pro', 'hotellerie') and not coalesce(p.compte_test, false)
  group by p.id order by p.cree_le desc;
$$;
revoke all on function public.admin_comptes_pro() from public, anon;
grant execute on function public.admin_comptes_pro() to authenticated;

/** Import au nom d'un compte de conciergerie ou d'hôtel : ajout ou mise à jour (même id), sans toucher au pilote ni aux codes d'accès. */
create or replace function public.admin_importer_biens(p_client uuid, p_biens jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare b jsonb; n int := 0;
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  if not exists (select 1 from public.profils where id = p_client and espace in ('pro', 'hotellerie')) then raise exception 'compte_non_pro'; end if;
  if jsonb_typeof(p_biens) <> 'array' or jsonb_array_length(p_biens) > 500 then raise exception 'format'; end if;
  for b in select * from jsonb_array_elements(p_biens) loop
    if coalesce(b->>'id', '') !~ '^[A-Za-z0-9_-]{3,60}$' then continue; end if;
    insert into public.biens (id, client_id, donnees, maj_le)
      values (b->>'id', p_client, (b - 'id' - 'code' - 'pilote') || jsonb_build_object('importePar', 'equipe'), now())
    on conflict (id) do update set donnees = (public.biens.donnees || (excluded.donnees - 'pilote')), maj_le = now()
      where public.biens.client_id = p_client;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.admin_importer_biens(uuid, jsonb) from public, anon;
grant execute on function public.admin_importer_biens(uuid, jsonb) to authenticated;

/** Pilote « Proposé » pour les logements reliés à un vrai calendrier et encore en manuel. Jamais « Automatique ». */
create or replace function public.admin_pilote_propose(p_client uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  update public.biens b set donnees = jsonb_set(b.donnees, '{pilote}', coalesce(b.donnees->'pilote', '{}'::jsonb) || jsonb_build_object('mode', 'propose', 'reglePar', 'equipe')), maj_le = now()
   where b.client_id = p_client and coalesce(b.donnees->'pilote'->>'mode', 'manuel') = 'manuel'
     and exists (select 1 from jsonb_array_elements(coalesce(b.donnees->'calendriers', '[]'::jsonb)) c where c->>'url' ~ '^https://' and c->>'url' !~ 'demo');
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.admin_pilote_propose(uuid) from public, anon;
grant execute on function public.admin_pilote_propose(uuid) to authenticated;
