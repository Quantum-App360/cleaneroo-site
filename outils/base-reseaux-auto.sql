-- Publication automatique sur la page Facebook et le compte Instagram de Cleaneroo (26/12/2026, Michael : « Insta et TikTok doivent
-- aussi nous générer de la pub automatique sans payer »). Gratuit : API officielle de Meta (Graph API), compte Instagram professionnel
-- relié à la page Facebook. Éteint tant que la page n'est pas reliée (secrets META_PAGE_ID, META_PAGE_TOKEN, META_IG_USER_ID
-- de la fonction publier-reseaux) et tant que l'interrupteur « reseaux_auto » n'est pas sur « oui ».
-- Chaque dimanche soir, 3 publications par plateforme sont programmées pour la semaine (lundi, mercredi, vendredi à 18 h, heure de Paris),
-- en faisant tourner les visuels et les accroches. TikTok : son API exige une validation de l'application (voir REPRISE).
-- Migration : reseaux_auto_2612.

create table if not exists public.reseaux_modeles (
  id serial primary key,
  plateforme text not null check (plateforme in ('facebook_page', 'instagram')),
  visuel text not null, image_url text not null check (image_url ~ '^https://cleaneroo\.fr/'),
  texte text not null check (length(texte) <= 2000), actif boolean not null default true);
alter table public.reseaux_modeles enable row level security;
drop policy if exists "reseaux : admins" on public.reseaux_modeles;
create policy "reseaux : admins" on public.reseaux_modeles for all to authenticated using ((select public.est_admin())) with check ((select public.est_admin()));

create table if not exists public.reseaux_programmes (
  id uuid primary key default gen_random_uuid(),
  plateforme text not null check (plateforme in ('facebook_page', 'instagram')),
  visuel text, image_url text not null, texte text not null check (length(texte) <= 2200),
  prevu_le timestamptz not null, statut text not null default 'prevu' check (statut in ('prevu', 'publie', 'erreur', 'annule')),
  resultat text check (resultat is null or length(resultat) <= 500), publie_le timestamptz, cree_le timestamptz not null default now());
alter table public.reseaux_programmes enable row level security;
drop policy if exists "reseaux : admins" on public.reseaux_programmes;
create policy "reseaux : admins" on public.reseaux_programmes for all to authenticated using ((select public.est_admin())) with check ((select public.est_admin()));
create index if not exists reseaux_programmes_prevu on public.reseaux_programmes (statut, prevu_le);

insert into public.infos_cleaneroo (cle, valeur) values ('reseaux_auto', 'non') on conflict (cle) do nothing;
insert into public.config_privee (cle, valeur) values ('reseaux', encode(extensions.gen_random_bytes(24), 'hex')) on conflict (cle) do nothing;

-- Bibliothèque de départ (textes vrais : pas de date d'ouverture, pas de promesse de revenu ; Cleaneroo met en relation).
insert into public.reseaux_modeles (plateforme, visuel, image_url, texte)
select * from (values
  ('facebook_page', 'outre-mer', 'https://cleaneroo.fr/assets/img/recrutement/visuels/outre-mer.jpg',
   E'Cleaneroo recherche des professionnels du ménage en Guadeloupe, en Martinique, à Saint-Martin, à Saint-Barthélemy et à La Réunion.\n\nVous choisissez vos missions, vos horaires et votre secteur. Vous voyez le montant de chaque mission avant de l''accepter. Inscription gratuite, sans engagement.\n\nLes inscriptions des Cleaners sont ouvertes. Les réservations ouvriront secteur par secteur, quand il y aura assez de Cleaners vérifiés.\n\nInscription : https://cleaneroo.fr/#/devenir-cleaneur/independant\nCleaneroo met en relation les Cleaners indépendants et les clients.'),
  ('facebook_page', 'saint-martin', 'https://cleaneroo.fr/assets/img/recrutement/visuels/saint-martin-saint-barth.jpg',
   E'Saint-Martin et Saint-Barth : Cleaneroo recherche ses premiers Cleaners pour les villas, les locations saisonnières, les appartements et les bureaux.\n\nInscription gratuite, sans engagement. Vous gardez la main sur vos missions et vos horaires.\n\nLes inscriptions des Cleaners sont ouvertes. Les réservations ouvriront secteur par secteur.\n\nhttps://cleaneroo.fr/#/devenir-cleaneur/independant'),
  ('facebook_page', 'sans-siret', 'https://cleaneroo.fr/assets/img/partage-sans-siret.jpg',
   E'Pas de SIRET ? Vous pouvez quand même travailler avec Cleaneroo.\n\nAvec le CESU, vous êtes salarié(e) du particulier chez qui vous intervenez : salaire déclaré, congés payés, bulletin chaque mois, sans entreprise à créer.\n\nTout est expliqué ici : https://cleaneroo.fr/sans-siret/\nCleaneroo met en relation et n''est pas l''employeur.'),
  ('instagram', 'outre-mer', 'https://cleaneroo.fr/assets/img/recrutement/visuels/outre-mer.jpg',
   E'Cleaneroo recherche des Cleaners en Guadeloupe, en Martinique, à Saint-Martin, à Saint-Barth et à La Réunion.\nVous choisissez vos missions, vos horaires et votre secteur. Inscription gratuite, sans engagement.\nLes inscriptions des Cleaners sont ouvertes, les réservations ouvriront secteur par secteur.\nLien dans la bio.\n\n#cleaneroo #menage #emploi #independant #guadeloupe #martinique #saintmartin #saintbarth #reunion'),
  ('instagram', 'saint-martin', 'https://cleaneroo.fr/assets/img/recrutement/visuels/saint-martin-saint-barth.jpg',
   E'Saint-Martin et Saint-Barth : Cleaneroo recherche ses premiers Cleaners.\nVillas, locations saisonnières, appartements, bureaux. Inscription gratuite, sans engagement.\nLien dans la bio.\n\n#cleaneroo #sxm #saintmartin #saintbarth #stbarth #menage #villa'),
  ('instagram', 'sans-siret', 'https://cleaneroo.fr/assets/img/partage-sans-siret.jpg',
   E'Pas de SIRET ? Vous pouvez quand même travailler.\nAvec le CESU : salaire déclaré, congés payés, bulletin chaque mois, sans entreprise à créer.\nTout est expliqué sur cleaneroo.fr/sans-siret (lien dans la bio).\n\n#cleaneroo #cesu #emploi #menage #aideadomicile')
) as v(plateforme, visuel, image_url, texte)
where not exists (select 1 from public.reseaux_modeles);

-- Chaque dimanche à 20 h 13 : 3 publications par plateforme pour la semaine suivante, en faisant tourner les modèles.
create or replace function public.programmer_reseaux_semaine()
returns integer language plpgsql security definer set search_path = '' as $$
declare pl text; j int; m record; n int := 0; lundi date; deja int; rang int;
begin
  if coalesce((select valeur from public.infos_cleaneroo where cle = 'reseaux_auto'), 'non') <> 'oui' then return 0; end if;
  lundi := (date_trunc('week', (now() at time zone 'Europe/Paris')) + interval '7 days')::date;
  foreach pl in array array['facebook_page', 'instagram'] loop
    select count(*) into deja from public.reseaux_programmes where plateforme = pl and statut <> 'annule' and prevu_le >= (lundi::timestamp at time zone 'Europe/Paris');
    if deja > 0 then continue; end if;
    select count(*) into rang from public.reseaux_programmes where plateforme = pl;
    foreach j in array array[0, 2, 4] loop
      select * into m from public.reseaux_modeles where plateforme = pl and actif order by id
        offset (rang % greatest((select count(*) from public.reseaux_modeles where plateforme = pl and actif), 1)) limit 1;
      exit when m.id is null;
      insert into public.reseaux_programmes (plateforme, visuel, image_url, texte, prevu_le)
      values (pl, m.visuel, m.image_url, m.texte, ((lundi + j)::timestamp + time '18:00') at time zone 'Europe/Paris');
      rang := rang + 1; n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function public.programmer_reseaux_semaine() from public, anon, authenticated;

-- Toutes les 15 minutes : la fonction publier-reseaux publie ce qui est dû (si la page est reliée et l'interrupteur allumé).
create or replace function public.appeler_publier_reseaux()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce((select valeur from public.infos_cleaneroo where cle = 'reseaux_auto'), 'non') <> 'oui' then return; end if;
  if not exists (select 1 from public.reseaux_programmes where statut = 'prevu' and prevu_le <= now()) then return; end if;
  perform net.http_post(url := 'https://wmxrmnujuqkdgvdtlnai.supabase.co/functions/v1/publier-reseaux', timeout_milliseconds := 20000,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cle-reseaux', (select valeur from public.config_privee where cle = 'reseaux')),
    body := '{"action":"publier"}'::jsonb);
end $$;
revoke all on function public.appeler_publier_reseaux() from public, anon, authenticated;

-- Interrupteur du back-office (administrateurs) : « allumer » programme aussi la semaine suivante.
create or replace function public.reseaux_auto(p_action text default 'etat')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n integer := 0;
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  if p_action = 'allumer' then update public.infos_cleaneroo set valeur = 'oui' where cle = 'reseaux_auto'; n := public.programmer_reseaux_semaine();
  elsif p_action = 'eteindre' then update public.infos_cleaneroo set valeur = 'non' where cle = 'reseaux_auto'; end if;
  return jsonb_build_object('actif', (select valeur = 'oui' from public.infos_cleaneroo where cle = 'reseaux_auto'), 'programmes', n);
end $$;
revoke all on function public.reseaux_auto(text) from public, anon;
grant execute on function public.reseaux_auto(text) to authenticated;

select cron.unschedule(jobid) from cron.job where jobname in ('reseaux-programmer', 'reseaux-publier');
select cron.schedule('reseaux-programmer', '13 20 * * 0', 'select public.programmer_reseaux_semaine()');
select cron.schedule('reseaux-publier', '*/15 * * * *', 'select public.appeler_publier_reseaux()');
