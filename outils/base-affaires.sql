-- Centre des affaires (23/12/2026, demande de Michael) : comptes de Cleaneroo et business plan en temps réel. Administrateurs seulement.
-- Entrées automatiques : lues dans « demandes » (missions payées, hors paiements d'essai). Le reste se saisit ici : dépenses, apports,
-- autres recettes. Rien n'est envoyé à personne ; l'export est un fichier pour l'expert-comptable.

create table if not exists public.affaires_mouvements (
  id uuid primary key default gen_random_uuid(),
  le date not null default current_date,
  sens text not null check (sens in ('entree','sortie','apport')),
  categorie text not null default 'autre',
  libelle text not null check (char_length(libelle) between 1 and 200),
  montant_c bigint not null check (montant_c > 0),
  tva_c bigint check (tva_c >= 0),
  mensuel boolean not null default false,      -- dépense ou recette qui revient chaque mois (projection)
  justificatif text,                           -- chemin d'un document rangé au coffre, si besoin
  note text check (char_length(note) <= 1000),
  cree_par uuid default auth.uid(),
  cree_le timestamptz not null default now()
);
create table if not exists public.affaires_hypotheses (
  id smallint primary key default 1 check (id = 1),
  valeurs jsonb not null default '{}',
  maj_par uuid default auth.uid(),
  maj_le timestamptz not null default now()
);
do $$ declare t text; begin
  foreach t in array array['affaires_mouvements','affaires_hypotheses'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "affaires : admins" on public.%I', t);
    execute format('create policy "affaires : admins" on public.%I for all to authenticated using ((select public.est_admin())) with check ((select public.est_admin()))', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
