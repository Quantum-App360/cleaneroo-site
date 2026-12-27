-- Valeur de Cleaneroo (Pilote) : les salariés sans SIRET (CESU) ne sont plus comptés aussi comme clients (27/12/2026, Vincent :
-- « je crois que les CESU sont en client ici »). Constat en base : 14 des 18 « clients particuliers ou entreprises » ont un profil
-- CESU de salarié ; ils étaient comptés deux fois (1 000 € comme client + 300 € comme salarié). Les comptes de test sortent aussi du
-- décompte CESU. Ne touche qu'au calcul de la valeur (lecture seule des tables). Rejouable : sans effet si déjà appliqué.
do $do$
declare d text := pg_get_functiondef('public.calcul_valeur()'::regprocedure); n text;
begin
  if position('not exists (select 1 from public.cesu_profils c where c.id = p.id)' in d) > 0 then return; end if;   -- déjà appliqué
  n := replace(d, $a$count(*) filter (where role = 'client' and coalesce(espace, 'particulier') in ('particulier', 'entreprise'))$a$,
                  $a$count(*) filter (where role = 'client' and coalesce(espace, 'particulier') in ('particulier', 'entreprise') and not exists (select 1 from public.cesu_profils c where c.id = p.id))$a$);
  n := replace(n, $a$select count(*) into ce from public.cesu_profils;$a$,
                  $a$select count(*) into ce from public.cesu_profils c join public.profils q on q.id = c.id where q.role <> 'admin' and not coalesce(q.compte_test, false);$a$);
  if n = d or position('join public.profils q on q.id = c.id' in n) = 0 then raise exception 'motif introuvable : rien modifié'; end if;
  execute n;
end $do$;

-- Contrôle : clients et salariés CESU, chacun une seule fois, et la nouvelle valeur centrale.
select v ->> 'clients' as clients, v ->> 'cesu' as salaries_cesu, (v ->> 'centrale_c')::bigint / 100 as valeur_centrale_euros
  from (select public.calcul_valeur() v) x;
