-- APPLIQUÉ en production le 8 décembre 2026 (10 h 25), à la demande de Vincent : contrôle « true » sur les deux fonctions.
-- Couverture d'un client par un Cleaner : mesurer depuis la ZONE D'INTERVENTION du Cleaner, pas depuis l'adresse de son entreprise
-- (8 décembre 2026, décision de Vincent : « c'est l'adresse renseignée par le Cleaner qui prime pour sa zone d'intervention, pas son
-- adresse de SIRET, car souvent elle n'est plus à jour ». Constaté : adresse du SIRET à Marseille, ville saisie Briançon, 5 km).
-- Avant : coalesce(adresse_lat, zone_lat) → le Cleaner « couvrait » Marseille 13011 (où il ne reçoit aucune mission) et pas Briançon.
-- Les missions, elles, utilisent déjà zone_lat / zone_lon : ce correctif aligne les alertes « Client sans Cleaner à proximité »
-- sur ce que les Cleaners reçoivent vraiment. L'adresse de l'entreprise ne sert plus que si aucune zone n'est enregistrée.
-- À APPLIQUER SEULEMENT AVEC L'ACCORD DE MICHAEL. Rejouable : ne change rien si c'est déjà fait. Aucune donnée n'est modifiée.
do $$
declare
  fn regprocedure;
  f text;
begin
  foreach fn in array array['public.inscription_client()'::regprocedure, 'public.verifier_secteur_client(double precision, double precision)'::regprocedure] loop
    f := pg_get_functiondef(fn);
    if position('coalesce(c.adresse_lat, c.zone_lat)' in f) = 0 then raise notice '% : déjà à jour', fn; continue; end if;
    f := replace(replace(f, 'coalesce(c.adresse_lat, c.zone_lat)', 'coalesce(c.zone_lat, c.adresse_lat)'),
                 'coalesce(c.adresse_lon, c.zone_lon)', 'coalesce(c.zone_lon, c.adresse_lon)');
    execute f;
    raise notice '% : mesure depuis la zone d''intervention', fn;
  end loop;
end $$;

-- Contrôle (lecture seule) : les deux lignes doivent répondre « true ».
select 'inscription_client' as fonction, position('coalesce(c.zone_lat, c.adresse_lat)' in pg_get_functiondef('public.inscription_client()'::regprocedure)) > 0 as ok
union all select 'verifier_secteur_client', position('coalesce(c.zone_lat, c.adresse_lat)' in pg_get_functiondef('public.verifier_secteur_client(double precision, double precision)'::regprocedure)) > 0;
