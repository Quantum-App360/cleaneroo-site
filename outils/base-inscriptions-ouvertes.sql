-- Inscriptions définitives (3 décembre 2026, décision de Vincent) : les Cleaners finalisent leur inscription dès maintenant et
-- attendent les clients dans leur espace ; seules les réservations des clients restent fermées (interrupteur reservations_ouvertes).
-- Le contrat de prestataire ne peut pas être signé tant que la société Cleaneroo n'est pas immatriculée (SIRET vide dans
-- infos_cleaneroo) : il ne bloque donc plus l'envoi du dossier. Dès que le SIRET est renseigné, le contrat devient signable et
-- obligatoire avant toute mission (cleaneur_actif). Rejouable.

-- Le contrat est-il signable ? (société immatriculée : SIRET renseigné dans infos_cleaneroo)
create or replace function public.contrat_signable() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select btrim(valeur) <> '' from public.infos_cleaneroo where cle = 'siret'), false);
$$;
grant execute on function public.contrat_signable() to anon, authenticated;

create or replace function public.soumettre_dossier() returns text language plpgsql security definer set search_path to '' as $$
declare p public.profils;
begin
  select * into p from public.profils where id = auth.uid();
  if p.id is null or p.role not in ('cleaneur', 'admin') then return 'role'; end if;
  if p.prenom = '' or p.nom = '' or p.telephone = '' or p.code_postal = '' or p.siret = '' or cardinality(p.prestations) = 0 then return 'profil'; end if;
  if (select count(distinct type) from public.documents_cleaneur
      where cleaneur_id = p.id and statut <> 'REFUSE' and type in ('identite', 'siret', 'rc_pro', 'urssaf')) < 4 then return 'documents'; end if;
  if not exists (select 1 from public.documents_cleaneur where cleaneur_id = p.id and type = 'photo_identite' and statut <> 'REFUSE') then return 'photo'; end if;
  -- Contrat exigé seulement quand il peut être signé (société immatriculée).
  if public.contrat_signable() and (p.contrat_signe_le is null or p.contrat_version is distinct from public.contrat_version_actuelle()) then return 'contrat'; end if;
  update public.profils set dossier = 'A_VERIFIER', dossier_motif = '', dossier_soumis_le = now() where id = p.id and dossier <> 'VALIDE';
  return 'ok';
end $$;

-- Aucune mission sans contrat signé, dès qu'il est signable.
create or replace function public.cleaneur_actif() returns boolean language sql stable security definer set search_path to '' as $$
  select public.est_admin() or exists (select 1 from public.profils p where p.id = auth.uid() and p.role = 'cleaneur' and p.dossier = 'VALIDE'
    and p.banni_le is null and p.employeur_id is null
    and (not public.contrat_signable() or (p.contrat_signe_le is not null and p.contrat_version = public.contrat_version_actuelle()))
    and (p.mission_test = 'REUSSIE' or not exists (select 1 from public.demandes x where x.cleaneur_id = p.id and x.mission_accompagnee
      and (x.statut in ('CONFIRMEE', 'EN_ROUTE', 'SUR_PLACE', 'EN_COURS', 'A_VALIDER')
        or (x.statut = 'TERMINEE' and coalesce(x.creneau, x.cree_le) > coalesce(p.mission_test_le, '-infinity'::timestamptz))))));
$$;

-- La signature n'est acceptée que lorsque la société existe.
create or replace function public.signer_contrat(p_version text, p_signature text) returns text language plpgsql security definer set search_path to '' as $$
begin
  if auth.uid() is null then return 'connexion'; end if;
  if not public.contrat_signable() then return 'pas_encore'; end if;
  if coalesce(p_version, '') = '' or p_signature not like 'data:image/png;base64,%' or char_length(p_signature) > 300000 then return 'invalide'; end if;
  if p_version is distinct from public.contrat_version_actuelle() then return 'version'; end if;
  update public.profils set contrat_version = left(p_version, 40), contrat_signe_le = now(), contrat_signature = p_signature where id = auth.uid();
  return 'ok';
end $$;
grant execute on function public.signer_contrat(text, text) to authenticated;
