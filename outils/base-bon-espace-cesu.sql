-- Salariés CESU pris pour des « comptes client à réorienter » (28/12/2026, Vincent : « pourquoi c'est affiché en client ? »).
-- Un salarié CESU garde un compte de rôle « client » (c'est voulu : il n'est pas Cleaner indépendant) et envoie sa pièce d'identité.
-- signaux_mauvais_espace() voyait donc « a envoyé des pièces » et le classait parmi les comptes client qui veulent travailler :
-- liste « Comptes à réorienter » de l'accueil de la gestion, et e-mail automatique « Votre compte est aujourd'hui un compte client… »
-- (une fois, chaque jour à 10 h 37). Correction : un compte qui a un profil Emploi CESU (ou TESE) n'est jamais à réorienter, et
-- ceux qui sont déjà dans la liste en sortent. Rejouable.

do $$ declare def text := pg_get_functiondef('public.signaux_mauvais_espace(uuid)'::regprocedure); begin
  if position('cesu_profils' in def) = 0 then
    def := replace(def, 'or exists (select 1 from public.societe_salaries s where s.membre_id = p.id and s.statut = ''ACTIF'')',
      'or exists (select 1 from public.societe_salaries s where s.membre_id = p.id and s.statut = ''ACTIF'')
              or exists (select 1 from public.cesu_profils c where c.id = p.id)');
    if position('cesu_profils' in def) = 0 then raise exception 'signaux_mauvais_espace : point d''insertion introuvable'; end if;
    execute def;
  end if;
end $$;

do $$ declare def text := pg_get_functiondef('public.reorienter_comptes()'::regprocedure); begin
  if position('cesu_profils' in def) = 0 then
    def := replace(def, 'and (p.role = ''cleaneur'' or ''cleaneur'' = any (coalesce(p.statuts, ''{}'')));',
      'and (p.role = ''cleaneur'' or ''cleaneur'' = any (coalesce(p.statuts, ''{}'')) or exists (select 1 from public.cesu_profils c where c.id = p.id));');
    if position('cesu_profils' in def) = 0 then raise exception 'reorienter_comptes : point d''insertion introuvable'; end if;
    execute def;
  end if;
end $$;

-- Ceux déjà dans la liste sortent tout de suite (sans attendre le passage de 10 h 37).
update public.reorientations z set reoriente_le = now()
 where z.reoriente_le is null and exists (select 1 from public.cesu_profils c where c.id = z.profil_id);

-- Vérifications (lecture seule).
select position('cesu_profils' in pg_get_functiondef('public.signaux_mauvais_espace(uuid)'::regprocedure)) > 0 as signaux_ok,
       position('cesu_profils' in pg_get_functiondef('public.reorienter_comptes()'::regprocedure)) > 0 as tache_ok,
       (select count(*) from public.profils p join public.cesu_profils c on c.id = p.id where coalesce(array_length(public.signaux_mauvais_espace(p.id), 1), 0) > 0) as salaries_cesu_encore_signales,
       (select count(*) from public.reorientations z join public.cesu_profils c on c.id = z.profil_id) as salaries_cesu_deja_prevenus;
