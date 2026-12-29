-- La « Photo d'identité » des Cleaners ne s'enregistrait jamais (29/12/2026, signalement d'une Cleaner : « plusieurs fois envoyé
-- ma photo d'identité mais cela ne fonctionne pas »). Le fichier partait bien dans le stockage, puis la ligne de documents_cleaneur
-- était refusée : la règle documents_cleaneur_type_check (refaite par base-cesu-mineurs.sql) ne connaissait pas « photo_identite ».
-- Constat le 29/12 : 0 photo enregistrée, 45 envois de 7 personnes depuis le 8 décembre, et soumettre_dossier exige cette photo.
-- 1. La règle accepte de nouveau tous les types utilisés par le site. 2. Pour chaque personne concernée, sa dernière photo envoyée
--    devient une pièce « à vérifier » (le fichier est déjà le sien, dans son dossier) ; rien n'est validé automatiquement. Rejouable.

alter table public.documents_cleaneur drop constraint if exists documents_cleaneur_type_check;
alter table public.documents_cleaneur add constraint documents_cleaneur_type_check check (type = any (array['identite', 'photo_identite', 'siret',
  'rc_pro', 'urssaf', 'certibiocide', 'sap', 'formation_hauteur', 'formation_haccp', 'formation_biocides', 'formation_electrique',
  'formation_specialise', 'autorisation_parentale']));

insert into public.documents_cleaneur (cleaneur_id, type, chemin, statut, motif)
select distinct on (split_part(o.name, '/', 1)) split_part(o.name, '/', 1)::uuid, 'photo_identite', o.name, 'A_VERIFIER', ''
  from storage.objects o
 where o.bucket_id = 'documents-cleaneurs' and o.name like '%/photo_identite-%'
   and exists (select 1 from public.profils p where p.id::text = split_part(o.name, '/', 1))
   and not exists (select 1 from public.documents_cleaneur d where d.cleaneur_id::text = split_part(o.name, '/', 1) and d.type = 'photo_identite')
 order by split_part(o.name, '/', 1), o.created_at desc;

-- Vérification (lecture seule).
select position('photo_identite' in pg_get_constraintdef(oid)) > 0 as type_accepte,
       (select count(*) from public.documents_cleaneur where type = 'photo_identite') as photos_a_verifier
  from pg_constraint where conname = 'documents_cleaneur_type_check';
