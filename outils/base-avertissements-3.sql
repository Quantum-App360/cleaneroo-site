-- APPLIQUÉ le 23/12/2026 par Claude dans Supabase, avec l'accord de Vincent. Contrôle : true, true, true ; aucun compte désactivé.
-- Partie B de outils/base-conditions-21-decembre.sql : seuil des avertissements aligné sur les conditions publiées le 21/12/2026
-- (REGLES.AVERTISSEMENTS_MAX = 3 sur 12 mois ; au 4e, le compte est désactivé). Écrit le 23/12/2026 après lecture des fonctions en production :
--   avertir_cleaneur  : désactivait au 3e avertissement, comptés depuis toujours → au 4e, sur 12 mois ;
--   remettre_en_urgence : désactivait au 3e sur 12 mois → au 4e ;
--   mes_avertissements : affichait « maximum 2 », comptés depuis toujours → maximum 3, sur 12 mois.
-- Rien d'autre ne change dans ces fonctions (elles sont relues et modifiées sur place). Tout ou rien ; rejouable.
do $$
declare d text; n int;
begin
  d := pg_get_functiondef('public.remettre_en_urgence(text,text)'::regprocedure);
  n := regexp_count(d, 'if\s+n\s+>\s+[23]\s+then');
  if n <> 1 then raise exception 'remettre_en_urgence : seuil introuvable (% occurrences)', n; end if;
  execute regexp_replace(d, 'if\s+n\s+>\s+[23]\s+then', 'if n > 3 then');

  d := pg_get_functiondef('public.avertir_cleaneur(uuid,text,text)'::regprocedure);
  n := regexp_count(d, 'where\s+cleaneur_id\s*=\s*p_cleaneur(\s+and\s+cree_le\s*>\s*now\(\)\s*-\s*interval\s+''12 months'')?\s*;\s*if\s+n\s+>\s+[23]\s+then');
  if n <> 1 then raise exception 'avertir_cleaneur : seuil introuvable (% occurrences)', n; end if;
  execute regexp_replace(d, 'where\s+cleaneur_id\s*=\s*p_cleaneur(\s+and\s+cree_le\s*>\s*now\(\)\s*-\s*interval\s+''12 months'')?\s*;\s*if\s+n\s+>\s+[23]\s+then',
    'where cleaneur_id = p_cleaneur and cree_le > now() - interval ''12 months''; if n > 3 then');

  d := pg_get_functiondef('public.mes_avertissements()'::regprocedure);
  n := regexp_count(d, 'where\s+cleaneur_id\s*=\s*auth\.uid\(\)(\s+and\s+cree_le\s*>\s*now\(\)\s*-\s*interval\s+''12 months'')?\s*\)\s*,\s*''maximum''\s*,\s*[23]');
  if n <> 1 then raise exception 'mes_avertissements : maximum introuvable (% occurrences)', n; end if;
  execute regexp_replace(d, 'where\s+cleaneur_id\s*=\s*auth\.uid\(\)(\s+and\s+cree_le\s*>\s*now\(\)\s*-\s*interval\s+''12 months'')?\s*\)\s*,\s*''maximum''\s*,\s*[23]',
    'where cleaneur_id = auth.uid() and cree_le > now() - interval ''12 months''), ''maximum'', 3');
end $$;

-- Contrôle : tout doit être à true.
select regexp_count(pg_get_functiondef('public.remettre_en_urgence(text,text)'::regprocedure), 'if n > 3 then') = 1 as urgence_au_4e,
       regexp_count(pg_get_functiondef('public.avertir_cleaneur(uuid,text,text)'::regprocedure), '12 months''; if n > 3 then') = 1 as avertir_au_4e_sur_12_mois,
       regexp_count(pg_get_functiondef('public.mes_avertissements()'::regprocedure), '''maximum'', 3') = 1 as affichage_maximum_3;
