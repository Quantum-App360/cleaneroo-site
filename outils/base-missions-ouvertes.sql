-- APPLIQUÉ le 23/12/2026 par Claude dans Supabase, avec l'accord de Vincent (après correction : garde-fous de la fonction en production conservés).
-- Toutes les missions compatibles ouvertes à tous les Cleaners, formule Gratuite et tous niveaux compris (décision de Vincent du
-- 21/12/2026 : « toutes les interventions sont ouvertes, même sans abonnement, les pros aussi »).
-- Disparaissent : la limite « missions des particuliers seulement » en formule Gratuite, et l'accès aux missions des entreprises,
-- conciergeries, hôtels et campings réservé au niveau Expert et plus.
-- Restent : compatibilité (missions_disponibles : prestations, qualifie, rc_pro_couvre, periode_fermee), première mission accompagnée
-- (test_autorise, inchangé), exclusivité du favori, invitations pro, avance Pro, avance des niveaux, urgences visibles par tous.
-- Tous les contrôles d'accès passent par mission_visible : prendre_mission, accepter_mission, proposer (candidatures),
-- missions_disponibles. Les alertes « Nouvelle mission pour vous » (cibler_cleaneurs) ne filtraient ni la formule ni le niveau.
-- À appliquer après outils/base-conditions-21-decembre.sql (ou avec) : la version du contrat passe à 2026-12-g.
begin;

-- Le 30 doit rester égal à REGLES.PRIORITE_PRO_MIN (regles.js) : avance de la formule Pro sur les nouvelles missions, en minutes.
-- Reprend la fonction en production (lue le 23/12/2026) : garde-fous prix libre, paiement garanti et limite même site conservés ;
-- seules disparaissent la réserve « particuliers » et la condition de niveau pour les missions des pros.
create or replace function public.mission_visible(d public.demandes) returns boolean language sql stable security definer set search_path = '' as $$
  select public.est_admin()
    or ((not d.prix_libre or d.conseil_c is null or d.estimation_c * 10 >= d.conseil_c * 8 or public.rattache(auth.uid(), d.client_id))
      and public.paiement_garanti(d) and not public.limite_meme_site(d)
      and ((public.favori_exclusif(d) and d.cleaneur_favori = auth.uid())
        or (not public.favori_exclusif(d) and (
          public.formule_effective(auth.uid()) = 'pro'
          or d.urgence
          or d.cree_le <= now() - make_interval(mins => 30 - public.avance_niveau(auth.uid()))
          or exists (select 1 from public.invitations_pro i where i.statut = 'ACTIF' and i.cleaneur_id = auth.uid() and i.pro_id = d.client_id)
          or exists (select 1 from public.favoris f where f.client_id = d.client_id and f.cleaneur_id = auth.uid())))));
$$;

-- Contrat de prestataire 2026-12-g (CONTRAT_VERSION de dossier.js) : article « Avis, niveaux et classement ».
create or replace function public.contrat_version_actuelle() returns text language sql immutable set search_path = '' as $$
  select '2026-12-g'::text
$$;

commit;

-- Contrôle (lecture seule) : tout doit être à true.
select position('paiement_garanti' in pg_get_functiondef('public.mission_visible(public.demandes)'::regprocedure)) > 0 as garde_fous_gardes,
       position('<> ''personnel''' in pg_get_functiondef('public.mission_visible(public.demandes)'::regprocedure)) = 0 as plus_de_reserve_aux_pros,
       position('niveau_de' in pg_get_functiondef('public.mission_visible(public.demandes)'::regprocedure)) = 0 as plus_de_niveau_expert,
       public.contrat_version_actuelle() = '2026-12-g' as contrat_a_jour;
