-- Emploi TESE (11/12/2026, décision de Michael) : un professionnel (hôtel, camping, conciergerie, entreprise) emploie un
-- Cleaner sans SIRET avec le Titre emploi service entreprise de l'Urssaf. Cleaneroo met en relation, n'est jamais employeur.
-- Frais payés par l'entreprise (79 € HT une fois par Cleaner recruté + 3 € HT par heure confirmée) ; le salarié ne paie rien.
-- 18 ans minimum. Parcours employeur pas encore ouvert : on recueille les choix (salariés d'accord, pros intéressés).
-- À exécuter après outils/base-cesu.sql et outils/base-preinscription-hotellerie.sql. Rejouable.

alter table public.cesu_profils
  add column if not exists accepte_tese boolean not null default false,
  add column if not exists tese_choisi_le timestamptz;
alter table public.profils
  add column if not exists tese_interesse boolean not null default false,
  add column if not exists tese_interesse_le timestamptz;

-- 1. Le salarié sans SIRET dit s'il accepte aussi des employeurs professionnels.
create or replace function public.tese_choix_salarie(p_accepte boolean) returns text language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return 'connexion'; end if;
  update public.cesu_profils set accepte_tese = coalesce(p_accepte, false), tese_choisi_le = now(), maj_le = now() where id = auth.uid();
  if not found then return 'profil'; end if;
  return 'ok';
end $$;
revoke all on function public.tese_choix_salarie(boolean) from public, anon;
grant execute on function public.tese_choix_salarie(boolean) to authenticated;

-- 2. Le professionnel dit qu'il souhaite employer un Cleaner sans SIRET (TESE).
create or replace function public.tese_choix_pro(p_interesse boolean) returns text language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return 'connexion'; end if;
  update public.profils set tese_interesse = coalesce(p_interesse, false), tese_interesse_le = now() where id = auth.uid();
  if not found then return 'profil'; end if;
  return 'ok';
end $$;
revoke all on function public.tese_choix_pro(boolean) from public, anon;
grant execute on function public.tese_choix_pro(boolean) to authenticated;

-- 3. Mes choix (pour afficher les interrupteurs).
create or replace function public.tese_mes_choix() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'salarie', (select accepte_tese from public.cesu_profils where id = auth.uid()),
    'a_profil_cesu', exists (select 1 from public.cesu_profils where id = auth.uid()),
    'pro', (select tese_interesse from public.profils where id = auth.uid()));
$$;
revoke all on function public.tese_mes_choix() from public, anon;
grant execute on function public.tese_mes_choix() to authenticated;

-- 4. À l'inscription : case « TESE » de la pré-inscription Emploi sans SIRET, ou case « intéressé » d'un pro.
create or replace function public.inscription_tese() returns trigger language plpgsql security definer set search_path to '' as $f$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if coalesce((m->'cesu_preinscription'->>'tese')::boolean, false) then
    update public.cesu_profils set accepte_tese = true, tese_choisi_le = now() where id = new.id;
  end if;
  if coalesce((m->>'tese_interesse')::boolean, false) then
    update public.profils set tese_interesse = true, tese_interesse_le = now() where id = new.id;
  end if;
  return new;
exception when others then return new;   -- ne jamais empêcher une inscription
end $f$;
drop trigger if exists apres_inscription_ztese on auth.users;
create trigger apres_inscription_ztese after insert on auth.users for each row execute function public.inscription_tese();

-- 5. Back-office (onglet « Emploi sans SIRET ») : qui accepte le TESE, quels pros sont intéressés.
create or replace function public.tese_gestion() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_admin() then return null; end if;
  return jsonb_build_object(
    'salaries', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'prenom', p.prenom, 'nom', p.nom, 'ville', c.ville, 'code_postal', c.code_postal,
        'statut', c.statut, 'le', c.tese_choisi_le) order by c.tese_choisi_le desc nulls last)
      from public.cesu_profils c join public.profils p on p.id = c.id where c.accepte_tese and c.statut <> 'RETIRE'), '[]'),
    'pros', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'prenom', p.prenom, 'nom', p.nom, 'societe', p.societe, 'ville', p.ville,
        'code_postal', p.code_postal, 'type', p.hotellerie_type, 'unites', p.hotellerie_unites, 'le', p.tese_interesse_le) order by p.tese_interesse_le desc nulls last)
      from public.profils p where p.tese_interesse), '[]'),
    'sans_reponse', (select count(*) from public.cesu_profils where tese_choisi_le is null and statut <> 'RETIRE'));
end $$;
revoke all on function public.tese_gestion() from public, anon;
grant execute on function public.tese_gestion() to authenticated;

-- 6. Ouverture du TESE (11/12/2026, demande de Michael) : un bouton du back-office ouvre le TESE et prévient
-- automatiquement chaque salarié sans SIRET (notification dans son espace), une seule fois.
create table if not exists public.tese_reglages (
  id smallint primary key default 1 check (id = 1),
  ouvert boolean not null default false,
  ouvert_le timestamptz, ouvert_par uuid, prevenus integer not null default 0);
insert into public.tese_reglages (id) values (1) on conflict do nothing;
alter table public.tese_reglages enable row level security;

create or replace function public.tese_ouvert() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select ouvert from public.tese_reglages where id = 1), false);
$$;
grant execute on function public.tese_ouvert() to anon, authenticated;

create or replace function public.tese_ouvrir() returns jsonb language plpgsql security definer set search_path = '' as $$
-- Message dans la messagerie Support de chaque salarié (fil support:<id>) + notification qui y renvoie (11/12/2026, Michael).
declare r record; n int := 0; t text; titre text;
begin
  if not public.est_admin() then raise exception 'interdit'; end if;
  if public.tese_ouvert() then return jsonb_build_object('deja', true); end if;
  update public.tese_reglages set ouvert = true, ouvert_le = now(), ouvert_par = auth.uid() where id = 1;
  for r in select c.id, c.accepte_tese from public.cesu_profils c where c.statut <> 'RETIRE'
             and not exists (select 1 from public.notifications x where x.destinataire = c.id
               and x.titre in ('Le TESE est ouvert : des professionnels peuvent vous employer', 'Nouveau : le TESE est ouvert, travaillez aussi pour des professionnels')) loop
    titre := case when r.accepte_tese then 'Le TESE est ouvert : des professionnels peuvent vous employer'
                  else 'Nouveau : le TESE est ouvert, travaillez aussi pour des professionnels' end;
    t := case when r.accepte_tese then 'Hôtels, campings et conciergeries peuvent maintenant vous employer comme salarié avec le TESE de l''Urssaf. Bulletin de salaire, congés payés, et rien à payer pour vous. Les offres arrivent dans votre espace Emploi CESU.'
              else 'Hôtels, campings et conciergeries peuvent maintenant vous employer comme salarié avec le TESE de l''Urssaf. Mêmes avantages, rien à payer pour vous. Pour recevoir leurs offres, ouvrez votre espace Emploi CESU : en haut de la page, activez « Oui, je suis intéressé ».' end;
    insert into public.messages (fil, auteur, role, texte)
      values ('support:' || r.id, null, 'support', 'Bonjour,' || chr(10) || chr(10) || titre || '.' || chr(10) || chr(10) || t || chr(10) || chr(10) || 'Une question ? Répondez simplement à ce message.' || chr(10) || chr(10) || 'L''équipe Cleaneroo');
    perform public.notifier(r.id, 'client', 'info', 'important', titre, t, 'support:' || r.id);
    n := n + 1;
  end loop;
  update public.tese_reglages set prevenus = n where id = 1;
  return jsonb_build_object('prevenus', n);
end $$;
revoke all on function public.tese_ouvrir() from public, anon;
grant execute on function public.tese_ouvrir() to authenticated;
