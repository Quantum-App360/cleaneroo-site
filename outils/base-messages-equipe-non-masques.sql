-- APPLIQUÉ en production le 9 décembre 2026 (3 contrôles à true).
-- Messages de l'équipe non masqués (9 décembre 2026, Vincent : « [coordonnées masquées] » à la place de contact@cleaneroo.fr
-- dans son message à LSI Nettoyage).
-- Le filtre anti-contournement (base-confiance-2311.sql) masquait aussi les messages envoyés par l'équipe (rôle « support »).
-- Il ne s'applique plus qu'aux clients et aux Cleaners : eux restent masqués et leurs tentatives restent comptées, comme avant.
-- Rattrapage : le message de Vincent à LSI Nettoyage retrouve « contact@cleaneroo.fr » en signature (seul message concerné).
-- Rejouable. Tout ou rien. Aucun prix touché.

do $$
declare f text; avant text := '6ecb85a4db6504d08efa666b927a1cc1';
begin
  select md5(p.prosrc) into f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'envoyer_message';
  if f is distinct from avant and position('when r = ''support'' then left(' in (select pg_get_functiondef('public.envoyer_message(text,text,text)'::regprocedure))) = 0 then
    raise exception 'envoyer_message a changé en base : script arrêté, rien n''a été modifié';
  end if;
  f := pg_get_functiondef('public.envoyer_message(text,text,text)'::regprocedure);
  if position('when r = ''support'' then left(' in f) = 0 then
    f := regexp_replace(f, 'v_texte\s*:=\s*public\.masquer_coordonnees\(left\(trim\(coalesce\(p_texte,\s*''''\)\),\s*2000\)\);',
      'v_texte := case when r = ''support'' then left(trim(coalesce(p_texte, '''')), 2000) else public.masquer_coordonnees(left(trim(coalesce(p_texte, '''')), 2000)) end;');
    if position('when r = ''support'' then left(' in f) = 0 then raise exception 'envoyer_message : ligne du masquage introuvable, rien n''a été modifié'; end if;
    execute f;
  end if;
end $$;

-- Rattrapage du message à LSI Nettoyage : la signature masquée retrouve l'adresse de contact.
update public.messages set texte = regexp_replace(texte, '\[coordonnées masquées\]\s*$', 'contact@cleaneroo.fr')
 where role = 'support' and cree_le >= '2026-12-09' and texte ~ 'cofondateur de Cleaneroo\s*\[coordonnées masquées\]\s*$';

-- Contrôles (lecture seule) : tout doit être à true.
select position('when r = ''support'' then left(' in pg_get_functiondef('public.envoyer_message(text,text,text)'::regprocedure)) > 0 as equipe_non_masquee,
       position('masquer_coordonnees' in pg_get_functiondef('public.envoyer_message(text,text,text)'::regprocedure)) > 0 as clients_cleaners_masques,
       not exists (select 1 from public.messages where role = 'support' and cree_le >= '2026-12-09' and texte ~ 'cofondateur de Cleaneroo\s*\[coordonnées masquées\]\s*$') as lsi_corrige;
