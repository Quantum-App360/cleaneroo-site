-- Accès au toit (22/12/2026, règle de Michael) : toitures et panneaux solaires sur toiture réservés aux Cleaners qui ont
-- 1) l'attestation « Travail en hauteur » acceptée par Cleaneroo ET 2) une RC Pro dont l'activité « toiture » est cochée par la gestion.
-- PRÉPARÉ, NON APPLIQUÉ (à valider par Michael). Une fois appliqué : REGLES.ACCES_TOIT_OUVERT = true (regles.js), nouvelle VERSION, tests, envoi.
-- Tous les autres types de lieu gardent exactement le même comportement. Même règle sur le site : regles.js (LIEUX_SUR_TOIT).
create or replace function public.acces_toit(p_rubrique text, p_type_lieu text) returns boolean language sql immutable set search_path to '' as $$
  select coalesce(p_rubrique, '') = 'outdoor' and coalesce(p_type_lieu, '') in ('toiture', 'panneaux_toit');
$$;

create or replace function public.activite_rc_pro(p_rubrique text, p_type_lieu text) returns text language sql immutable set search_path to '' as $$
  select case when public.acces_toit(p_rubrique, p_type_lieu) then 'toiture' else case p_rubrique
    when 'home' then 'domicile' when 'rental' then 'domicile' when 'moving' then 'domicile' when 'hospitality' then 'domicile'
    when 'kitchen' then case when coalesce(p_type_lieu, 'particulier') in ('', 'particulier') then 'domicile' else 'cuisines_pro' end
    when 'office' then case when p_type_lieu = 'medical' then 'medical' else 'locaux' end
    when 'commerce' then 'locaux' when 'communal' then 'locaux' when 'windows' then 'vitres' when 'construction' then 'chantier'
    when 'car' then 'vehicules' when 'leisure' then 'vehicules' when 'boat' then 'nautique'
    when 'textiles' then 'textiles' when 'outdoor' then 'exterieurs' when 'pool' then 'exterieurs' when 'event' then 'evenementiel'
    when 'special' then 'specialise' else 'domicile' end end;
$$;

create or replace function public.formations_exigees(d public.demandes) returns text[] language sql stable security definer set search_path to '' as $$
  select array(select distinct x from unnest(
      coalesce(array(select y from unnest(public.qualifs_requises(d.rubrique_id, d.details->>'typeLieuId', d.details->'taches')) y where y = any (public.modules_exiges_loi())), '{}')
      || case when d.rubrique_id = 'special' and coalesce(d.details->>'typeLieuId', '') not in ('cafards', 'punaises', 'rats', 'guepes') then array['biocides'] else array[]::text[] end
      || case when public.acces_toit(d.rubrique_id, d.details->>'typeLieuId') then array['hauteur'] else array[]::text[] end) x);
$$;

-- RC Pro sans activité cochée : missions non restreintes, SAUF l'accès au toit (couverture toujours exigée noir sur blanc).
create or replace function public.rc_pro_couvre(d public.demandes) returns boolean language sql stable security definer set search_path to '' as $$
  select public.est_admin() or coalesce((select (p.rc_pro_activites is null and not public.acces_toit(d.rubrique_id, d.details->>'typeLieuId'))
      or coalesce(public.activite_rc_pro(d.rubrique_id, d.details->>'typeLieuId') = any (p.rc_pro_activites), false)
    from public.profils p where p.id = auth.uid()), false);
$$;
