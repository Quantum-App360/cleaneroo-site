-- Robot de sécurité de la base (12/12/2026, grand chantier, partie robots).
-- LECTURE SEULE : ce script ne modifie rien. À lancer dans l'éditeur SQL de Supabase ; il rend une seule ligne JSON, à lire
-- ou à coller à Claude. Il cherche :
--  1. les tables du schéma public SANS règles d'accès (RLS désactivée) ;
--  2. les tables avec RLS mais sans aucune règle (inaccessibles depuis le site, souvent voulu, à vérifier) ;
--  3. les règles ouvertes à tous (rôle anon ou public, condition « true ») ;
--  4. les fonctions « security definer » qu'un visiteur (anon) peut appeler sans contrôle visible dans leur code ;
--  5. les fonctions « security definer » sans search_path fixé (risque de détournement) ;
--  6. les compartiments de stockage publics.
-- Aucun robot ne corrige seul : chaque point se décide avec Michael.
select jsonb_build_object(
  'date', to_char(now() at time zone 'Europe/Paris', 'DD/MM/YYYY HH24:MI'),
  'tables_sans_rls', (select coalesce(jsonb_agg(c.relname order by c.relname), '[]') from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  'tables_rls_sans_regle', (select coalesce(jsonb_agg(c.relname order by c.relname), '[]') from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname)),
  'regles_ouvertes_a_tous', (select coalesce(jsonb_agg(jsonb_build_object('table', tablename, 'regle', policyname, 'action', cmd, 'roles', roles) order by tablename), '[]') from pg_policies
     where schemaname in ('public', 'storage') and ('anon' = any (roles) or 'public' = any (roles))
       and (coalesce(qual, '') in ('true', '') and coalesce(with_check, '') in ('true', '')) and cmd <> 'SELECT'),
  'lecture_ouverte_a_tous', (select coalesce(jsonb_agg(jsonb_build_object('table', tablename, 'regle', policyname) order by tablename), '[]') from pg_policies
     where schemaname = 'public' and ('anon' = any (roles) or 'public' = any (roles)) and cmd = 'SELECT' and coalesce(qual, '') = 'true'),
  -- Fonctions appelables par un visiteur sans compte, et dont le code ne vérifie ni le compte (auth.uid), ni l'administration
  -- (est_admin), ni un jeton secret (p_jeton) : à relire une par une. Les déclencheurs (trigger) ne s'appellent pas depuis le site.
  'fonctions_a_relire', (select coalesce(jsonb_agg(p.proname order by p.proname), '[]') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute') and p.prorettype <> 'trigger'::regtype
       and position('auth.uid()' in p.prosrc) = 0 and position('est_admin' in p.prosrc) = 0 and position('p_jeton' in p.prosrc) = 0),
  'nb_fonctions_ouvertes_anon', (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute') and p.prorettype <> 'trigger'::regtype),
  'fonctions_definer_sans_search_path', (select coalesce(jsonb_agg(p.proname order by p.proname), '[]') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  'stockage_public', (select coalesce(jsonb_agg(id order by id), '[]') from storage.buckets where public)
)::text as rapport;
