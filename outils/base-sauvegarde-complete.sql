-- Sauvegarde complète hors de Supabase (01/01/2027, état des lieux technique, étape 1).
-- Trois fonctions réservées au service (jamais appelables depuis le site) utilisées par la fonction serveur « sauvegarde »
-- pour l'export chiffré hebdomadaire vers le Google Drive de Cleaneroo :
--   sauvegarde_comptes()   : les comptes de connexion (auth.users, auth.identities), absents de la sauvegarde de nuit ;
--   sauvegarde_structure() : le plan de la base (tables, colonnes, contraintes, index, fonctions, déclencheurs, règles d'accès,
--                            vues, types, tâches automatiques, espaces de stockage) pour pouvoir la reconstruire ;
--   sauvegarde_fichiers()  : la liste des fichiers déposés (pièces, photos), page par page.
-- Plus une clé d'accès « export_sauvegarde » (config_privee), connue seulement du script Google qui récupère l'export.

create or replace function public.sauvegarde_comptes()
returns jsonb language sql security definer set search_path = '' as $$
  select jsonb_build_object(
    'users', coalesce((select jsonb_agg(to_jsonb(u)) from auth.users u), '[]'::jsonb),
    'identities', coalesce((select jsonb_agg(to_jsonb(i)) from auth.identities i), '[]'::jsonb));
$$;

create or replace function public.sauvegarde_structure()
returns jsonb language sql security definer set search_path = '' as $$
  select jsonb_build_object(
    'le', now(),
    'extensions', (select jsonb_agg(jsonb_build_object('nom', extname, 'version', extversion)) from pg_extension),
    'types', (select jsonb_agg(jsonb_build_object('nom', t.typname, 'valeurs',
        (select jsonb_agg(e.enumlabel order by e.enumsortorder) from pg_enum e where e.enumtypid = t.oid)))
      from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typtype = 'e'),
    'sequences', (select jsonb_agg(sequence_name) from information_schema.sequences where sequence_schema = 'public'),
    'tables', (select jsonb_agg(jsonb_build_object('table', c.relname, 'rls', c.relrowsecurity,
        'colonnes', (select jsonb_agg(jsonb_build_object('nom', a.attname, 'type', format_type(a.atttypid, a.atttypmod),
            'non_nul', a.attnotnull, 'defaut', pg_get_expr(d.adbin, d.adrelid)) order by a.attnum)
          from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
          where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped),
        'contraintes', (select jsonb_agg(jsonb_build_object('nom', k.conname, 'def', pg_get_constraintdef(k.oid)))
          from pg_constraint k where k.conrelid = c.oid)) order by c.relname)
      from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p')),
    'index', (select jsonb_agg(indexdef) from pg_indexes where schemaname = 'public'),
    'vues', (select jsonb_agg(jsonb_build_object('nom', viewname, 'def', definition)) from pg_views where schemaname = 'public'),
    'fonctions', (select jsonb_agg(pg_get_functiondef(p.oid)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prokind in ('f', 'p')),
    'declencheurs', (select jsonb_agg(pg_get_triggerdef(t.oid)) from pg_trigger t join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public', 'auth', 'storage') and not t.tgisinternal),
    'regles_acces', (select jsonb_agg(to_jsonb(p)) from pg_policies p where p.schemaname in ('public', 'storage')),
    'taches', (select jsonb_agg(jsonb_build_object('nom', jobname, 'quand', schedule, 'commande', command, 'active', active)) from cron.job),
    'stockage', (select jsonb_agg(jsonb_build_object('id', id, 'public', public, 'taille_max', file_size_limit, 'types', allowed_mime_types))
      from storage.buckets),
    'temps_reel', (select jsonb_agg(jsonb_build_object('publication', pubname, 'table', tablename)) from pg_publication_tables));
$$;

create or replace function public.sauvegarde_fichiers(p_debut int default 0, p_limite int default 200)
returns table (bucket_id text, name text, taille bigint, maj timestamptz)
language sql security definer set search_path = '' as $$
  select o.bucket_id, o.name, coalesce((o.metadata->>'size')::bigint, 0), coalesce(o.updated_at, o.created_at)
    from storage.objects o where o.bucket_id <> 'sauvegardes' and o.name not like '%.emptyFolderPlaceholder'
   order by o.bucket_id, o.name offset greatest(p_debut, 0) limit least(greatest(p_limite, 1), 500);
$$;

revoke all on function public.sauvegarde_comptes() from public, anon, authenticated;
revoke all on function public.sauvegarde_structure() from public, anon, authenticated;
revoke all on function public.sauvegarde_fichiers(int, int) from public, anon, authenticated;
grant execute on function public.sauvegarde_comptes() to service_role;
grant execute on function public.sauvegarde_structure() to service_role;
grant execute on function public.sauvegarde_fichiers(int, int) to service_role;

insert into public.config_privee (cle, valeur)
select 'export_sauvegarde', encode(extensions.gen_random_bytes(24), 'hex')
where not exists (select 1 from public.config_privee where cle = 'export_sauvegarde');
