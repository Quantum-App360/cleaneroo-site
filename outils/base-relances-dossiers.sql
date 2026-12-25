-- Relances des dossiers incomplets (25/12/2026, Michael : « tous les 7 jours automatiquement »).
-- Chaque jour, les Cleaners (indépendants et salariés CESU) dont le dossier est incomplet depuis au moins 2 jours, et qui n'ont
-- pas été relancés depuis 7 jours, reçoivent une notification et un e-mail avec l'étape exacte qui manque. 8 relances au plus
-- (environ 2 mois), puis on s'arrête. Rien n'est envoyé aux dossiers complets, en vérification ou validés.
-- Pas de photo demandée : décision du 20/12/2026, la photo est prise avant la première mission.
-- Migration : relances_dossiers_2512 (APPLIQUÉE le 25/12/2026, photo retirée par relances_dossiers_photo_2512).

create table if not exists public.relances_dossier (
  profil_id uuid primary key references public.profils(id) on delete cascade,
  nb smallint not null default 0,
  derniere_le timestamptz,
  manques text[] not null default '{}');
alter table public.relances_dossier enable row level security;

-- Ce qui manque au dossier, en mots simples (liste vide = rien à relancer).
create or replace function public.manques_dossier(p_id uuid)
returns text[] language plpgsql stable security definer set search_path = '' as $$
declare p public.profils; c public.cesu_profils; m text[] := '{}'; pieces constant text[][] := array[
    ['identite', 'Votre pièce d''identité, recto verso'],
    ['siret', 'Votre justificatif SIRET (avis de situation INSEE ou Kbis de moins de 3 mois)'],
    ['rc_pro', 'Votre attestation d''assurance RC Pro'],
    ['urssaf', 'Votre attestation de vigilance URSSAF (moins de 6 mois)']]; i int;
begin
  select * into p from public.profils where id = p_id;
  if not found then return '{}'; end if;
  select * into c from public.cesu_profils where id = p_id;
  if found then
    if c.statut <> 'INCOMPLET' then return '{}'; end if;
    return array_remove(array[
      case when not exists (select 1 from public.documents_cleaneur d where d.cleaneur_id = p_id and d.type = 'identite' and d.statut <> 'REFUSE') then 'Votre pièce d''identité, recto verso' end,
      case when cardinality(coalesce(c.taches, '{}')) = 0 then 'Les tâches que vous savez faire' end,
      case when coalesce(c.creneaux, '{}'::jsonb) = '{}'::jsonb then 'Vos créneaux de disponibilité' end,
      case when btrim(coalesce(c.presentation, '')) = '' then 'Quelques mots pour vous présenter' end], null);
  end if;
  if not (p.role = 'cleaneur' or 'cleaneur' = any (coalesce(p.statuts, '{}'))) or p.employeur_id is not null or coalesce(p.societe_equipe, false)
     or p.dossier not in ('BROUILLON', 'REFUSE') then return '{}'; end if;
  for i in 1 .. array_length(pieces, 1) loop
    if exists (select 1 from public.documents_cleaneur d where d.cleaneur_id = p_id and d.type = pieces[i][1] and d.statut = 'REFUSE')
       and not exists (select 1 from public.documents_cleaneur d where d.cleaneur_id = p_id and d.type = pieces[i][1] and d.statut <> 'REFUSE') then
      m := array_append(m, pieces[i][2] || ' : à envoyer de nouveau');
    elsif not exists (select 1 from public.documents_cleaneur d where d.cleaneur_id = p_id and d.type = pieces[i][1]) then
      m := array_append(m, pieces[i][2]);
    end if;
  end loop;
  if coalesce(p.telephone, '') = '' then m := array_append(m, 'Votre numéro de téléphone portable'); end if;
  if length(regexp_replace(coalesce(p.siret, ''), '\D', '', 'g')) <> 14 then m := array_append(m, 'Votre numéro SIRET'); end if;
  if coalesce(p.ville, '') = '' and coalesce(p.code_postal, '') = '' then m := array_append(m, 'Votre ville et votre zone d''intervention'); end if;
  if cardinality(coalesce(p.prestations, '{}')) = 0 then m := array_append(m, 'Les prestations que vous proposez'); end if;
  return m;
end $$;
revoke all on function public.manques_dossier(uuid) from public, anon, authenticated;

create or replace function public.relancer_dossiers_incomplets()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; m text[]; n integer := 0; cesu boolean; titre text; texte text;
begin
  for r in select p.id, p.prenom, p.cree_le, z.nb, z.derniere_le from public.profils p left join public.relances_dossier z on z.profil_id = p.id
           where (p.role = 'cleaneur' or 'cleaneur' = any (coalesce(p.statuts, '{}')) or exists (select 1 from public.cesu_profils c where c.id = p.id and c.statut = 'INCOMPLET'))
             and p.cree_le < now() - interval '2 days'
             and coalesce(z.nb, 0) < 8
             and (z.derniere_le is null or z.derniere_le < now() - interval '7 days') loop
    m := public.manques_dossier(r.id);
    continue when coalesce(cardinality(m), 0) = 0;
    cesu := exists (select 1 from public.cesu_profils c where c.id = r.id);
    titre := case when cardinality(m) = 1 then 'Votre dossier Cleaneroo : plus qu''une étape' else 'Votre dossier Cleaneroo : ' || cardinality(m) || ' étapes pour le terminer' end;
    texte := 'Bonjour ' || coalesce(nullif(btrim(r.prenom), ''), '') || ',' || E'\n\n'
      || 'Votre dossier est presque prêt. Il manque encore :' || E'\n• ' || array_to_string(m, E'\n• ') || E'\n\n'
      || case when cesu then 'Tout se fait depuis votre espace Emploi CESU, en quelques minutes. '
              else 'Tout se fait depuis votre espace Cleaner, rubrique « Mon dossier », en plusieurs fois si besoin. ' end
      || 'Nous préparons l''ouverture aux clients et nous vous préviendrons dès qu''elle aura lieu : un dossier complet et vérifié vous permet de recevoir '
      || case when cesu then 'les premières offres d''emploi' else 'les premières missions' end || ' de votre secteur.' || E'\n\n'
      || 'L''inscription reste gratuite et sans engagement. Une question, ou vous ne souhaitez plus recevoir ces rappels ? Répondez simplement à ce message.' || E'\n\n'
      || 'L''équipe Cleaneroo';
    perform public.notifier(r.id, 'cleaneur', 'alerte', 'info', titre, texte, null);
    insert into public.relances_dossier (profil_id, nb, derniere_le, manques) values (r.id, 1, now(), m)
    on conflict (profil_id) do update set nb = public.relances_dossier.nb + 1, derniere_le = now(), manques = excluded.manques;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.relancer_dossiers_incomplets() from public, anon, authenticated;
select cron.unschedule('relances-dossiers') where exists (select 1 from cron.job where jobname = 'relances-dossiers');
select cron.schedule('relances-dossiers', '17 9 * * *', 'select public.relancer_dossiers_incomplets()');

-- Arrêter les relances d'une personne (si elle le demande dans la messagerie) : administrateurs.
create or replace function public.arreter_relances(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin() then return 'interdit'; end if;
  insert into public.relances_dossier (profil_id, nb, derniere_le) values (p_id, 8, now())
  on conflict (profil_id) do update set nb = 8;
  return 'ok';
end $$;
revoke all on function public.arreter_relances(uuid) from public, anon;
grant execute on function public.arreter_relances(uuid) to authenticated;
