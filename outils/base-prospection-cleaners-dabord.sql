-- E-mails de prospection : Cleaners d'abord (25/12/2026, Michael). À lancer après base-prospection-couverture.sql.
-- L'envoi ne vise que les familles choisies (Cleaners par défaut) et, si des zones de départ sont réglées, seulement ces zones.
-- À l'ouverture aux clients : update public.prospection_reglages set familles = '{cleaners,conciergerie,hotel,client_pro}' where id = 1;
alter table public.prospection_reglages add column if not exists familles text[] not null default '{cleaners}';
do $do$
declare f text := pg_get_functiondef('public.envoyer_emails_prospection()'::regprocedure); g text;
begin
  if f like '%r.familles%' then return; end if;
  g := replace(f, 'and p.type <> ''sans_siret''', 'and p.type <> ''sans_siret''
             and exists (select 1 from public.prospection_reglages r where r.id = 1 and public.famille_prospect(p.type) = any (r.familles)
               and (cardinality(coalesce(r.zones, ''{}'')) = 0 or p.departement = any (r.zones)))');
  if g = f then raise exception 'envoyer_emails_prospection : passage introuvable'; end if;
  execute g;
end $do$;
