-- 10/12/2026, décision de Michael : le Cleaneur ne touche plus au prix. Il accepte ou il refuse, c'est tout.
--   * Trajet compris (sans frais) : acceptation automatique quand le client a choisi « Cleaneur attribué automatiquement »
--     (ou urgence, ou favori demandé) ; si le client a choisi « Je valide mon Cleaneur », il choisit parmi les acceptations.
--   * Avec frais de trajet : le client doit accepter ces frais. En attendant, l'annonce reste en ligne pour les autres Cleaneurs ;
--     un Cleaneur qui accepte sans frais passe en priorité : la mission lui est confirmée et les propositions avec frais sont closes.
-- Remplace dans l'usage le formulaire « proposer mes conditions » (prix, remise, hausse, temps en plus, exclusions).
-- La fonction proposer() refuse désormais tout prix différent de l'estimation (réponse « prix »). À exécuter une fois (ré-exécutable).

-- 1) prendre_mission : contrôle du planning ajouté ; une fois prise, les acceptations avec frais en attente sont closes (priorité sans frais).
create or replace function public.prendre_mission(p_reference text, p_heure timestamptz default null) returns text
language plpgsql security definer set search_path to '' as $$
declare n integer; pl public.demandes; debut timestamptz; fin timestamptz; x record;
begin
  if auth.uid() is null then return 'connexion'; end if;
  if not public.cleaneur_actif() then return 'dossier'; end if;
  if not public.reservations_ouvertes() and not public.est_admin() then return 'ouverture'; end if;
  if not exists (select 1 from public.demandes d where d.reference = p_reference and public.mission_visible(d)) then return 'formule'; end if;
  if not exists (select 1 from public.demandes d where d.reference = p_reference and public.qualifie(d)) then return 'qualification'; end if;
  if exists (select 1 from public.demandes d where d.reference = p_reference and public.periode_fermee(d)) then return 'fermee'; end if;
  if not exists (select 1 from public.demandes d where d.reference = p_reference and public.rc_pro_couvre(d)) then return 'assurance'; end if;
  if not exists (select 1 from public.demandes d where d.reference = p_reference and public.test_autorise(d)) then return 'mission_test'; end if;
  if not exists (select 1 from public.demandes d where d.reference = p_reference and public.equipe_pour(d, auth.uid())) then return 'equipement'; end if;
  if exists (select 1 from public.demandes d where d.reference = p_reference and not d.urgence
      and not (public.favori_exclusif(d) and d.cleaneur_favori = auth.uid())
      and (coalesce(d.choix_cleaneur, 'candidatures') = 'candidatures' or d.choix_cleaneur = 'favori')) then return 'candidature'; end if;
  select * into pl from public.demandes where reference = p_reference;
  if p_heure is not null and (pl.plage_fin is null or p_heure < pl.creneau or p_heure > pl.plage_fin) then return 'heure'; end if;
  debut := coalesce(p_heure, pl.creneau);
  if debut is not null then
    fin := debut + make_interval(mins => coalesce(pl.duree_min, 0));
    if exists (select 1 from public.demandes y where y.cleaneur_id = auth.uid() and y.statut in ('CONFIRMEE', 'EN_ROUTE', 'SUR_PLACE', 'EN_COURS')
        and y.creneau is not null and y.creneau - interval '30 minutes' < fin and y.creneau + make_interval(mins => coalesce(y.duree_min, 0) + 30) > debut
        and not (y.creneau + make_interval(mins => coalesce(y.duree_min, 0)) <= debut and y.creneau + make_interval(mins => coalesce(y.duree_min, 0)) >= debut - interval '60 minutes'
                 and y.ville = pl.ville)) then return 'planning'; end if;
  end if;
  update public.demandes set cleaneur_id = auth.uid(), statut = 'CONFIRMEE', creneau = coalesce(p_heure, creneau)
   where reference = p_reference and statut = 'PUBLIEE' and cleaneur_id is null;
  get diagnostics n = row_count;
  if n = 1 and pl.plage_fin is not null then
    perform public.notifier(pl.client_id, 'client', 'confirmee', 'important', 'Heure d''arrivée fixée',
      'Votre Cleaneur arrivera le ' || to_char(coalesce(p_heure, pl.creneau) at time zone 'Europe/Paris', 'DD/MM à HH24"h"MI') || '.', p_reference);
  end if;
  if n = 1 then
    update public.profils p set pro_offert_jusqu = now() + interval '3 months'
     where p.id = auth.uid() and p.pro_offert_jusqu is null and public.offre_lancement(p);
    -- Priorité au Cleaneur sans frais : les propositions avec frais encore en attente sont closes.
    for x in update public.propositions set statut = 'CLOTUREE' where reference = p_reference and statut = 'EN_ATTENTE' and cleaneur_id <> auth.uid()
        returning cleaneur_id loop
      perform public.notifier(x.cleaneur_id, 'cleaneur', 'info', 'standard', 'Mission attribuée',
        'Un Cleaneur a accepté la mission sans frais de trajet : votre acceptation avec frais est close.', p_reference);
    end loop;
    update public.propositions set statut = 'ACCEPTEE' where reference = p_reference and cleaneur_id = auth.uid() and statut = 'EN_ATTENTE';
  end if;
  return case when n = 1 then 'ok' else 'deja_prise' end;
end $$;

-- 2) proposer : le prix est toujours l'estimation ; seuls les frais de trajet (0 à 60 €) et l'heure d'arrivée dans la plage.
do $$
declare src text;
begin
  select pg_get_functiondef('public.proposer(text,integer,text,text,integer,timestamptz,text,integer)'::regprocedure) into src;
  if position('then return ''prix''' in src) = 0 then
    src := replace(src, '  base := coalesce(d.estimation_initiale_c, d.estimation_c);',
      '  base := coalesce(d.estimation_initiale_c, d.estimation_c);' || chr(10) ||
      '  if p_prix_c <> base or coalesce(p_temps_sup_min, 0) <> 0 or char_length(trim(coalesce(p_exclusions, ''''))) > 0 then return ''prix''; end if;   -- 10/12/2026 : le Cleaneur ne touche pas au prix');
    execute src;
  end if;
end $$;

-- 3) accepter_mission : le bouton unique du Cleaneur.
--    Sans frais et attribution automatique (ou urgence, ou favori demandé) : confirmée tout de suite.
--    Sinon (frais de trajet, ou client qui valide lui-même) : acceptation en attente du choix du client, au prix estimé.
create or replace function public.accepter_mission(p_reference text, p_heure timestamptz default null, p_frais_c integer default 0) returns text
language plpgsql security definer set search_path to '' as $$
declare d public.demandes;
begin
  if auth.uid() is null then return 'connexion'; end if;
  select * into d from public.demandes where reference = p_reference;
  if d.id is null or d.statut <> 'PUBLIEE' or d.cleaneur_id is not null then return 'indisponible'; end if;
  if coalesce(p_frais_c, 0) = 0 and (d.urgence or d.choix_cleaneur = 'directe' or (public.favori_exclusif(d) and d.cleaneur_favori = auth.uid())) then
    return public.prendre_mission(p_reference, p_heure);
  end if;
  if public.favori_exclusif(d) then return 'favori'; end if;
  if coalesce(p_frais_c, 0) not between 0 and 6000 then return 'frais'; end if;
  return public.proposer(p_reference, coalesce(d.estimation_initiale_c, d.estimation_c), '', '', 0, p_heure, '', coalesce(p_frais_c, 0));
end $$;
grant execute on function public.accepter_mission(text, timestamptz, integer) to authenticated;

-- 4) mes_propositions : les frais de trajet en plus (pour « en attente : X € de frais »).
drop function if exists public.mes_propositions();
create function public.mes_propositions() returns table(reference text, prix_c integer, statut text, expire_le timestamptz, frais_c integer)
language sql stable security definer set search_path to '' as $$
  select p.reference, p.prix_c, case when p.statut = 'EN_ATTENTE' and p.expire_le < now() then 'EXPIREE' else p.statut end, p.expire_le, p.frais_c
  from public.propositions p where p.cleaneur_id = auth.uid() and p.cree_le > now() - interval '30 days' order by p.cree_le desc;
$$;
grant execute on function public.mes_propositions() to authenticated;

-- 5) Contrat des Cleaneurs, version 2026-12-e (même date) : prix fixé par Cleaneroo, accepter ou laisser, frais de trajet soumis au client,
--    article « Responsabilité sociale de Cleaneroo » (articles L7342-1 et suivants du Code du travail). Les Cleaneurs re-signent dans leur espace.
create or replace function public.contrat_version_actuelle() returns text language sql immutable set search_path to '' as $$ select '2026-12-e'::text $$;
