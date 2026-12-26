-- Stratégie dans le centre des affaires (26/12/2026, Michael : « viser très haut et envoyer Cleaneroo au sommet », à intégrer au back-office).
-- 6 axes stratégiques + les fondations : statut et prochaine action, modifiables par les administrateurs. Les indicateurs sont calculés
-- à l'ouverture à partir des vraies données (calcul_valeur, plan_compteurs) : rien n'est saisi à la main.
-- Migration : strategie_2612.

create table if not exists public.affaires_strategie (
  id text primary key check (id ~ '^[a-z-]{3,30}$'),
  ordre smallint not null default 0,
  statut text not null default 'a_lancer' check (statut in ('a_lancer', 'en_cours', 'acquis')),
  prochaine_action text check (prochaine_action is null or length(prochaine_action) <= 400),
  maj_le timestamptz not null default now());
alter table public.affaires_strategie enable row level security;
drop policy if exists "affaires : admins" on public.affaires_strategie;
create policy "affaires : admins" on public.affaires_strategie for all to authenticated using ((select public.est_admin())) with check ((select public.est_admin()));

insert into public.affaires_strategie (id, ordre, statut, prochaine_action) values
  ('fondations', 0, 'en_cours', 'Immatriculer la société, y faire entrer le site, les applis et la marque ; avis écrit de l''avocate.'),
  ('niche', 1, 'en_cours', 'Signer les 3 premières conciergeries dans les secteurs de départ.'),
  ('saisons', 2, 'a_lancer', 'Présenter le Mode Voyage aux Cleaners des Alpes et des îles avant l''été.'),
  ('outil-cleaners', 3, 'a_lancer', 'Ouvrir aux Cleaners un outil gratuit pour gérer leurs propres clients (planning, factures, CESU).'),
  ('qualite', 4, 'en_cours', 'Passer de 3 à 100 Cleaners vérifiés ; préparer la garantie « ménage refait ».'),
  ('partenaires', 5, 'a_lancer', 'Contacter 3 logiciels de gestion de locations et 2 offices de tourisme.'),
  ('aides', 6, 'a_lancer', 'Prêt d''honneur, Bpifrance, aides régionales d''outre-mer, statut de jeune entreprise innovante (après immatriculation).')
on conflict (id) do nothing;
