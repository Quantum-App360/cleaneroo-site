-- Prospection synchronisée avec le Google Sheet de Vincent (25/12/2026, Michael : « crée l'espace prospection avec le dossier Sheet
-- régulièrement mis à jour »). Le Sheet « Cleaneroo - Prospection Cleaners France 2 » envoie ses lignes toutes les heures
-- (script Apps Script du Sheet → fonction serveur sync-prospects, clé privée « prospection »). Chaque ligne est retrouvée par
-- son numéro (ref_externe « V2-<N°> ») : coordonnées mises à jour ; statut pris du Sheet s'il est plus avancé ; « Ne plus contacter »
-- l'emporte toujours. En retour, le Sheet reçoit l'étape vue par Cleaneroo (inscrit, vérifié) dans sa colonne « Cleaneroo ».
-- Migration : prospection_sheet_2512.

create unique index if not exists prospects_ref_externe on public.prospects (ref_externe) where ref_externe is not null;

create table if not exists public.prospects_synchro (
  id bigint generated always as identity primary key,
  le timestamptz not null default now(),
  lues integer not null default 0, creees integer not null default 0, mises_a_jour integer not null default 0, erreurs integer not null default 0);
alter table public.prospects_synchro enable row level security;
drop policy if exists "synchro : admins" on public.prospects_synchro;
create policy "synchro : admins" on public.prospects_synchro for select to authenticated using ((select public.est_admin()));

insert into public.config_privee (cle, valeur)
select 'prospection', encode(extensions.gen_random_bytes(24), 'hex')
where not exists (select 1 from public.config_privee where cle = 'prospection');

-- Rang d'avancement d'un statut (pour ne jamais reculer).
create or replace function public.rang_statut_prospect(s text) returns integer language sql immutable set search_path = '' as $$
  select case s when 'a_contacter' then 0 when 'contacte' then 1 when 'repondu' then 2 when 'refus' then 3 when 'stop' then 9 else 0 end;
$$;

-- Appelée par la fonction serveur (service) avec un paquet de lignes du Sheet ; renvoie l'étape Cleaneroo de chaque ligne.
create or replace function public.synchroniser_prospects(p_lignes jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare l jsonb; n_c integer := 0; n_m integer := 0; n_e integer := 0; ref text; tel text; mail text; existant public.prospects; st text;
begin
  for l in select * from jsonb_array_elements(coalesce(p_lignes, '[]'::jsonb)) loop
    begin
      ref := left(l->>'ref', 40);
      continue when coalesce(ref, '') = '';
      tel := nullif(right(regexp_replace(coalesce(l->>'telephone', ''), '\D', '', 'g'), 10), '');
      if tel is not null and tel !~ '^0[1-9][0-9]{8}$' then tel := null; end if;
      mail := nullif(lower(btrim(coalesce(l->>'email', ''))), '');
      if mail is not null and mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then mail := null; end if;
      st := coalesce(nullif(l->>'statut', ''), 'a_contacter');
      if st not in ('a_contacter', 'contacte', 'repondu', 'refus', 'stop') then st := 'a_contacter'; end if;
      select * into existant from public.prospects where ref_externe = ref;
      if found then
        update public.prospects set
          nom = coalesce(nullif(left(btrim(l->>'nom'), 120), ''), nom),
          telephone = coalesce(tel, telephone), email = coalesce(mail, email),
          telephone2 = coalesce(nullif(left(l->>'telephone2', 20), ''), telephone2),
          ville = coalesce(nullif(left(l->>'ville', 100), ''), ville),
          departement = coalesce(nullif(left(l->>'departement', 60), ''), departement), zone = coalesce(nullif(left(l->>'departement', 60), ''), zone),
          region = coalesce(nullif(left(l->>'region', 60), ''), region),
          note = coalesce(nullif(left(l->>'note', 800), ''), note),
          statut = case when existant.statut = 'stop' or st = 'stop' then 'stop'
                        when public.rang_statut_prospect(st) > public.rang_statut_prospect(existant.statut) then st else existant.statut end,
          contacte_le = coalesce(existant.contacte_le, nullif(l->>'contacte_le', '')::timestamptz),
          maj_le = now()
        where id = existant.id;
        n_m := n_m + 1;
      else
        continue when tel is null and mail is null;
        insert into public.prospects (type, nom, telephone, telephone2, email, ville, zone, departement, region, source, statut, note, contacte_le, ref_externe)
        values (case when l->>'type' in ('cleaner', 'sans_siret', 'conciergerie', 'entreprise') then l->>'type' else 'cleaner' end,
          coalesce(nullif(left(btrim(l->>'nom'), 120), ''), 'Sans nom'), tel, nullif(left(l->>'telephone2', 20), ''), mail,
          nullif(left(l->>'ville', 100), ''), coalesce(nullif(left(l->>'departement', 60), ''), ''), nullif(left(l->>'departement', 60), ''),
          nullif(left(l->>'region', 60), ''), left(coalesce(l->>'source', 'Sheet de prospection'), 120), st, nullif(left(l->>'note', 800), ''),
          nullif(l->>'contacte_le', '')::timestamptz, ref)
        on conflict do nothing;
        if found then n_c := n_c + 1; end if;
      end if;
    exception when others then n_e := n_e + 1;
    end;
  end loop;
  insert into public.prospects_synchro (lues, creees, mises_a_jour, erreurs) values (jsonb_array_length(coalesce(p_lignes, '[]'::jsonb)), n_c, n_m, n_e);
  delete from public.prospects_synchro where le < now() - interval '30 days';
  return jsonb_build_object('creees', n_c, 'mises_a_jour', n_m, 'erreurs', n_e);
end $$;
revoke all on function public.synchroniser_prospects(jsonb) from public, anon, authenticated;

-- Étape Cleaneroo des lignes du Sheet (retour vers la colonne « Cleaneroo ») : seulement celles qui ont avancé.
create or replace function public.etapes_prospects_sheet()
returns jsonb language sql stable security definer set search_path = '' as $$
  with comptes as (
    select right(regexp_replace(coalesce(p.telephone, ''), '\D', '', 'g'), 9) as tel9, lower(u.email) as email,
      (p.dossier = 'VALIDE' or exists (select 1 from public.cesu_profils c where c.id = p.id and c.statut = 'VALIDE')) as valide
    from public.profils p left join auth.users u on u.id = p.id)
  select coalesce(jsonb_object_agg(ref_externe, etape), '{}') from (
    select x.ref_externe,
      case when x.statut = 'stop' then 'Ne plus contacter'
        when exists (select 1 from comptes c where c.valide and ((x.telephone is not null and c.tel9 <> '' and c.tel9 = right(x.telephone, 9)) or (x.email is not null and c.email = lower(x.email)))) then 'Vérifié'
        when exists (select 1 from comptes c where (x.telephone is not null and c.tel9 <> '' and c.tel9 = right(x.telephone, 9)) or (x.email is not null and c.email = lower(x.email))) then 'Inscrit'
        when x.statut = 'repondu' then 'A répondu' when x.statut = 'contacte' then 'Contacté' when x.statut = 'refus' then 'Pas intéressé' else null end as etape
    from public.prospects x where x.ref_externe is not null) t where etape is not null;
$$;
revoke all on function public.etapes_prospects_sheet() from public, anon, authenticated;
