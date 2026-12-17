-- Pilote automatique de l'emploi CESU et TESE (17/12/2026, choix de Michael : rappels automatiques, documents automatiques,
-- remplaçant automatique, agenda synchronisé, et un écran qui montre tout ce que Cleaneroo fait seul).
-- 1. emploi_journal : chaque action automatique, une seule fois (clé unique). Il sert à ne jamais envoyer un rappel en double
--    et à afficher le fil « pilote automatique » dans les espaces. Chaque rappel est aussi une notification, donc un e-mail
--    (base-emails-notifications.sql), sauf si la personne a coupé les e-mails.
-- 2. emploi_pilote_tick() tourne toutes les heures : met à jour les mois et les plannings, puis envoie les rappels dus.
-- Cleaneroo rappelle et prépare ; il ne déclare rien et ne paie rien à la place de l'employeur. Rejouable.

create table if not exists public.emploi_journal (
  id uuid primary key default gen_random_uuid(),
  cle text not null unique,
  compte_id uuid not null,
  role text not null check (role in ('employeur', 'salarie')),
  contrat_id uuid,
  type text not null,
  titre text not null,
  texte text not null,
  cree_le timestamptz not null default now());
create index if not exists emploi_journal_compte_idx on public.emploi_journal (compte_id, cree_le desc);
alter table public.emploi_journal enable row level security;
do $$ begin
  create policy emploi_journal_lire on public.emploi_journal for select to authenticated using (compte_id = (select auth.uid()));
exception when duplicate_object then null; end $$;

-- Petits formats en français.
create or replace function public.emploi_euros(p_c integer) returns text language sql immutable set search_path = '' as $$
  select replace(to_char(coalesce(p_c, 0) / 100.0, 'FM999990.00'), '.', ',') || ' €';
$$;
create or replace function public.emploi_heures(p_min integer) returns text language sql immutable set search_path = '' as $$
  select (coalesce(p_min, 0) / 60) || ' h' || case when coalesce(p_min, 0) % 60 > 0 then ' ' || lpad((p_min % 60)::text, 2, '0') else '' end;
$$;
create or replace function public.emploi_mois_nom(p_d date) returns text language sql immutable set search_path = '' as $$
  select (array['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'])[extract(month from p_d)::int]
    || ' ' || extract(year from p_d)::int;
$$;
create or replace function public.emploi_jour_nom(p_d date) returns text language sql immutable set search_path = '' as $$
  select (array['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'])[extract(isodow from p_d)::int] || ' ' || to_char(p_d, 'DD/MM');
$$;

-- Écrit une action dans le journal (une seule fois) et prévient la personne (cloche + e-mail). Renvoie vrai si c'est nouveau.
create or replace function public.emploi_journaliser(p_cle text, p_compte uuid, p_role text, p_contrat uuid, p_type text, p_titre text, p_texte text,
  p_niveau text default 'standard') returns boolean language plpgsql security definer set search_path = '' as $$
declare nouveau uuid;
begin
  if p_compte is null then return false; end if;
  insert into public.emploi_journal (cle, compte_id, role, contrat_id, type, titre, texte)
  values (p_cle, p_compte, p_role, p_contrat, p_type, left(p_titre, 160), left(p_texte, 400))
  on conflict (cle) do nothing returning id into nouveau;
  if nouveau is null then return false; end if;
  perform public.notifier(p_compte, case when p_role = 'employeur' then 'client' else 'cleaneur' end,
    case when p_type in ('declarer', 'retard', 'payer', 'dpae') then 'alerte' else 'info' end,
    p_niveau, left(p_titre, 160), left(p_texte, 400), case when p_role = 'employeur' then 'emploi-cesu/employeur' else 'emploi-cesu' end);
  return true;
end $$;
revoke all on function public.emploi_journaliser(text, uuid, text, uuid, text, text, text, text) from public, anon, authenticated;

-- Le passage de l'heure : mois et plannings à jour, puis rappels.
create or replace function public.emploi_pilote_tick() returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.cesu_reglages; auj date := public.cesu_aujourdhui(); heure int := extract(hour from now() at time zone 'Europe/Paris')::int;
  c record; v record; m record; n int := 0; qui text; fin_mois date; limite date;
begin
  select * into r from public.cesu_reglages where id = 1;
  -- Contrats arrivés à leur terme, plannings et mois à jour.
  update public.cesu_contrats set statut = 'TERMINE' where statut = 'EN_COURS' and date_fin < auj;
  for c in select id, statut from public.cesu_contrats where statut in ('EN_COURS', 'TERMINE') loop
    if c.statut = 'EN_COURS' then perform public.cesu_planifier(c.id); end if;
    perform public.cesu_calculer_mois(c.id, auj);
    perform public.cesu_calculer_mois(c.id, (auj - interval '1 month')::date);
  end loop;

  -- a) Cleaner : passage du lendemain (envoyé en fin de journée).
  if heure >= 17 then
    for v in select pv.id, pv.date_prevue, pv.debut_prevu, pv.minutes_prevues, k.id contrat, k.salarie_id, k.dispositif,
        coalesce(case when k.dispositif = 'TESE' then k.entreprise_nom end, p.prenom, 'votre employeur') qui
      from public.cesu_passages pv join public.cesu_contrats k on k.id = pv.contrat_id left join public.profils p on p.id = k.employeur_id
      where pv.date_prevue = auj + 1 and pv.statut = 'PREVU' and k.statut = 'EN_COURS' loop
      if public.emploi_journaliser('veille:' || v.id, v.salarie_id, 'salarie', v.contrat, 'veille',
        'Demain : ' || v.qui || coalesce(' à ' || to_char(date '2000-01-01' + v.debut_prevu, 'HH24"h"MI'), ''),
        'Rappel : vous travaillez demain ' || public.emploi_jour_nom(v.date_prevue) || ' chez ' || v.qui || coalesce(' à ' || to_char(date '2000-01-01' + v.debut_prevu, 'HH24"h"MI'), '')
          || ', pendant ' || public.emploi_heures(v.minutes_prevues) || '. Pensez à pointer votre arrivée et votre départ dans Cleaneroo. Empêché(e) ? Prévenez dès maintenant dans votre espace.') then n := n + 1; end if;
    end loop;
  end if;

  -- b) Employeur : heures à confirmer, 24 h avant la confirmation automatique.
  for v in select pv.id, pv.date_prevue, pv.minutes_retenues, pv.maj_le, k.id contrat, k.employeur_id, p.prenom
      from public.cesu_passages pv join public.cesu_contrats k on k.id = pv.contrat_id left join public.profils p on p.id = k.salarie_id
      where pv.statut = 'A_CONFIRMER' and pv.maj_le < now() - make_interval(hours => greatest(r.confirmation_h - 24, 1)) loop
    if public.emploi_journaliser('confirmer:' || v.id, v.employeur_id, 'employeur', v.contrat, 'confirmer',
      'Heures à confirmer : ' || coalesce(v.prenom, 'votre salarié(e)') || ', ' || public.emploi_jour_nom(v.date_prevue),
      coalesce(v.prenom, 'Votre salarié(e)') || ' indique ' || public.emploi_heures(v.minutes_retenues) || ' de travail le ' || public.emploi_jour_nom(v.date_prevue)
        || '. Sans réponse d''ici le ' || to_char((v.maj_le + make_interval(hours => r.confirmation_h)) at time zone 'Europe/Paris', 'DD/MM à HH24"h"MI')
        || ', ces heures seront comptées comme confirmées.') then n := n + 1; end if;
  end loop;

  -- c) Employeur : mois à déclarer, veille de la date limite, retard. d) Salaire à verser. e) Cleaner : salaire reçu ?
  for m in select mm.*, k.employeur_id, k.salarie_id, k.dispositif, k.salaire_net_c,
      coalesce(ps.prenom, 'votre salarié(e)') salarie, coalesce(case when k.dispositif = 'TESE' then k.entreprise_nom end, pe.prenom, 'votre employeur') employeur
    from public.cesu_mois mm join public.cesu_contrats k on k.id = mm.contrat_id
    left join public.profils ps on ps.id = k.salarie_id left join public.profils pe on pe.id = k.employeur_id
    where mm.mois >= (auj - interval '3 months')::date and mm.minutes_effectuees + mm.minutes_dues > 0 loop
    fin_mois := (m.mois + interval '1 month')::date;
    limite := fin_mois + (r.declaration_jour_limite - 1);
    qui := case when m.dispositif = 'TESE' then 'au TESE (letese.urssaf.fr)' else 'au Cesu (cesu.urssaf.fr)' end;
    if m.statut = 'A_DECLARER' then
      if public.emploi_journaliser('declarer:' || m.id, m.employeur_id, 'employeur', m.contrat_id, 'declarer',
        public.emploi_mois_nom(m.mois) || ' est prêt à déclarer',
        'Mois de ' || public.emploi_mois_nom(m.mois) || ' avec ' || m.salarie || ' : ' || public.emploi_heures(m.minutes_effectuees + m.minutes_dues) || ', '
          || public.emploi_euros(m.net_total_c) || case when m.dispositif = 'TESE' then ' brut' else ' net' end || '. À déclarer ' || qui || ' avant le '
          || to_char(limite, 'DD/MM') || '. Les chiffres à recopier sont prêts dans votre espace.', 'important') then n := n + 1; end if;
    end if;
    if m.statut = 'A_DECLARER' and auj = limite - 1 then
      if public.emploi_journaliser('declarer-veille:' || m.id, m.employeur_id, 'employeur', m.contrat_id, 'declarer',
        'Dernier jour demain pour déclarer ' || public.emploi_mois_nom(m.mois),
        'La déclaration de ' || public.emploi_mois_nom(m.mois) || ' pour ' || m.salarie || ' est attendue au plus tard demain, ' || to_char(limite, 'DD/MM') || ', ' || qui
          || '. Une fois faite, indiquez-le dans votre espace.', 'important') then n := n + 1; end if;
    end if;
    if m.statut = 'EN_RETARD' then
      if public.emploi_journaliser('retard:' || m.id, m.employeur_id, 'employeur', m.contrat_id, 'retard',
        'Déclaration en retard : ' || public.emploi_mois_nom(m.mois),
        'La date limite pour déclarer ' || public.emploi_mois_nom(m.mois) || ' est passée. Déclarez dès que possible ' || qui
          || ' : votre salarié(e) a besoin de cette déclaration pour être payé(e) et garder ses droits.', 'urgent') then n := n + 1; end if;
    end if;
    if m.statut = 'DECLARE' and m.paye_le is null and m.declare_le <= auj - 3 then
      if public.emploi_journaliser('payer:' || m.id, m.employeur_id, 'employeur', m.contrat_id, 'payer',
        'Salaire de ' || public.emploi_mois_nom(m.mois) || ' à verser',
        'Avez-vous versé le salaire de ' || public.emploi_mois_nom(m.mois) || ' à ' || m.salarie || ' ? Avec Cesu+, l''Urssaf s''en charge. Sinon, faites le virement puis indiquez-le dans votre espace.') then n := n + 1; end if;
    end if;
    if m.statut = 'DECLARE' and m.paye_le is null and m.declare_le <= auj - 7 then
      if public.emploi_journaliser('recu:' || m.id, m.salarie_id, 'salarie', m.contrat_id, 'recu',
        'Avez-vous reçu votre salaire de ' || public.emploi_mois_nom(m.mois) || ' ?',
        'Votre employeur a déclaré ' || public.emploi_mois_nom(m.mois) || '. Dès que le salaire est sur votre compte, indiquez-le dans votre espace : votre relevé sera complet.') then n := n + 1; end if;
    end if;
    -- g) Documents : relevé du mois prêt (mois déclaré), pour les deux.
    if m.statut = 'DECLARE' then
      if public.emploi_journaliser('releve-e:' || m.id, m.employeur_id, 'employeur', m.contrat_id, 'releve',
        'Relevé de ' || public.emploi_mois_nom(m.mois) || ' prêt',
        'Le relevé de ' || public.emploi_mois_nom(m.mois) || ' avec ' || m.salarie || ' est prêt dans votre espace, onglet Impôts, rubrique Mes documents (téléchargeable en PDF).') then n := n + 1; end if;
      if public.emploi_journaliser('releve-s:' || m.id, m.salarie_id, 'salarie', m.contrat_id, 'releve',
        'Relevé de ' || public.emploi_mois_nom(m.mois) || ' prêt',
        'Le relevé de vos heures de ' || public.emploi_mois_nom(m.mois) || ' chez ' || m.employeur || ' est prêt dans votre espace, onglet Salaires et droits (téléchargeable en PDF).') then n := n + 1; end if;
    end if;
  end loop;

  -- h) Documents : récapitulatif de l'année écoulée, en janvier (à partir du 5).
  if extract(month from auj) = 1 and extract(day from auj) >= 5 then
    for c in select distinct k.employeur_id cpt, 'employeur' rl from public.cesu_mois mm join public.cesu_contrats k on k.id = mm.contrat_id
        where extract(year from mm.mois) = extract(year from auj) - 1
      union select distinct k.salarie_id, 'salarie' from public.cesu_mois mm join public.cesu_contrats k on k.id = mm.contrat_id
        where extract(year from mm.mois) = extract(year from auj) - 1 loop
      if public.emploi_journaliser('recap:' || c.rl || ':' || c.cpt || ':' || (extract(year from auj)::int - 1), c.cpt, c.rl, null, 'recap',
        'Votre récapitulatif ' || (extract(year from auj)::int - 1) || ' est prêt',
        case when c.rl = 'employeur' then 'Heures, salaires, coût et crédit d''impôt estimé de l''année : de quoi vérifier l''attestation fiscale de l''Urssaf. Dans votre espace, onglet Impôts.'
          else 'Heures et salaires de l''année, par employeur : de quoi vérifier votre déclaration de revenus. Dans votre espace, onglet Salaires et droits.' end) then n := n + 1; end if;
    end loop;
  end if;

  -- f) TESE : déclaration préalable à l'embauche avant le premier jour.
  for c in select k.id, k.employeur_id, k.date_debut, k.entreprise_nom, p.prenom from public.cesu_contrats k left join public.profils p on p.id = k.salarie_id
      where k.dispositif = 'TESE' and k.statut = 'EN_COURS' and k.signe_salarie_le is not null and k.date_debut between auj and auj + 3 loop
    if public.emploi_journaliser('dpae:' || c.id, c.employeur_id, 'employeur', c.id, 'dpae',
      'Avant le ' || to_char(c.date_debut, 'DD/MM') || ' : déclaration d''embauche de ' || coalesce(c.prenom, 'votre salarié(e)'),
      'Le contrat commence le ' || public.emploi_jour_nom(c.date_debut) || '. La déclaration préalable à l''embauche se fait avant le premier jour, dans votre espace TESE (letese.urssaf.fr). Cleaneroo ne peut pas la faire à votre place.', 'important') then n := n + 1; end if;
  end loop;

  return jsonb_build_object('envoyes', n);
end $$;
revoke all on function public.emploi_pilote_tick() from public, anon, authenticated;

do $$ begin perform cron.unschedule('emploi-pilote'); exception when others then null; end $$;
select cron.schedule('emploi-pilote', '23 * * * *', $$select public.emploi_pilote_tick()$$);

-- Le fil « pilote automatique » d'un compte : ses 30 dernières actions automatiques.
create or replace function public.emploi_mon_journal() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('type', j.type, 'titre', j.titre, 'texte', j.texte, 'le', j.cree_le, 'role', j.role) order by j.cree_le desc), '[]')
  from (select * from public.emploi_journal where compte_id = auth.uid() order by cree_le desc limit 30) j;
$$;
revoke all on function public.emploi_mon_journal() from public, anon;
grant execute on function public.emploi_mon_journal() to authenticated;

-- 3. Agenda synchronisé : un lien privé par compte (jeton au hasard), lu par la fonction agenda-emploi (format iCalendar).
--    Les applications d'agenda (Google, Apple, Outlook) relisent le lien d'elles-mêmes : les passages se mettent à jour seuls.
create table if not exists public.emploi_agenda (
  compte_id uuid primary key,
  jeton text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  cree_le timestamptz not null default now());
alter table public.emploi_agenda enable row level security;

-- Donne (ou crée) mon lien ; p_nouveau = vrai pour en changer (l'ancien lien cesse de marcher).
create or replace function public.emploi_lien_agenda(p_nouveau boolean default false) returns text language plpgsql security definer set search_path = '' as $$
declare j text;
begin
  if auth.uid() is null then return null; end if;
  if p_nouveau then delete from public.emploi_agenda where compte_id = auth.uid(); end if;
  insert into public.emploi_agenda (compte_id) values (auth.uid()) on conflict (compte_id) do nothing;
  select jeton into j from public.emploi_agenda where compte_id = auth.uid();
  return j;
end $$;
revoke all on function public.emploi_lien_agenda(boolean) from public, anon;
grant execute on function public.emploi_lien_agenda(boolean) to authenticated;

-- Fuseau horaire du lieu de travail (les heures des passages sont celles du lieu ; même règle que REGLES.OUTRE_MER).
create or replace function public.emploi_fuseau(p_cp text) returns text language sql immutable set search_path = '' as $$
  select case when p_cp = '97150' then 'America/Marigot' when p_cp = '97133' then 'America/St_Barthelemy'
    when left(p_cp, 3) = '971' then 'America/Guadeloupe' when left(p_cp, 3) = '972' then 'America/Martinique'
    when left(p_cp, 3) = '973' then 'America/Cayenne' when left(p_cp, 3) = '974' then 'Indian/Reunion'
    when left(p_cp, 3) = '976' then 'Indian/Mayotte' when left(p_cp, 3) = '975' then 'America/Miquelon' else 'Europe/Paris' end;
$$;

-- Les passages d'un lien (pour la fonction agenda-emploi, clé de service seulement) : 30 jours en arrière, 120 jours devant.
create or replace function public.emploi_agenda_passages(p_jeton text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'date', v.date_prevue, 'debut', v.debut_prevu, 'minutes', coalesce(v.minutes_retenues, v.minutes_prevues),
      'statut', v.statut, 'adresse', k.adresse_travail, 'role', case when k.employeur_id = a.compte_id then 'employeur' else 'salarie' end,
      'avec', case when k.employeur_id = a.compte_id then ps.prenom else coalesce(case when k.dispositif = 'TESE' then k.entreprise_nom end, pe.prenom) end,
      'fuseau', public.emploi_fuseau(o.code_postal)) order by v.date_prevue), '[]')
  from public.emploi_agenda a
  join public.cesu_contrats k on a.compte_id in (k.employeur_id, k.salarie_id) and k.statut in ('EN_COURS', 'TERMINE')
  join public.cesu_offres o on o.id = k.offre_id
  join public.cesu_passages v on v.contrat_id = k.id and v.date_prevue between current_date - 30 and current_date + 120
  left join public.profils ps on ps.id = k.salarie_id left join public.profils pe on pe.id = k.employeur_id
  where a.jeton = p_jeton and length(p_jeton) >= 32;
$$;
revoke all on function public.emploi_agenda_passages(text) from public, anon, authenticated;

-- 4. Remplaçant automatique (CESU). Quand le salarié prévient d'une absence, Cleaneroo cherche tout de suite les Cleaners validés
--    disponibles ce jour-là et à ce moment, près du domicile, et les propose à l'employeur. L'employeur en choisit un : c'est un
--    contrat à durée déterminée de remplacement, rédigé par Cleaneroo pour ce seul passage, signé par l'employeur en le proposant
--    et par le Cleaner en l'acceptant (Code du travail L1271-5 : au-delà de 3 h par semaine, le Cesu ne tient plus lieu de contrat).
--    Le premier qui accepte a le remplacement ; les autres propositions se ferment. Heures, relevé, déclaration : comme un contrat.
--    Frais : pas de frais de mise en relation pour un remplacement (réglage remplacement_frais_mer_offerts, à confirmer par Michael),
--    frais de service à l'heure comme d'habitude. Réservé au CESU (le TESE a ses propres règles de CDD de remplacement).
alter table public.cesu_reglages add column if not exists remplacement_frais_mer_offerts boolean not null default true;
alter table public.cesu_contrats add column if not exists remplace_passage uuid;

create table if not exists public.cesu_remplacements (
  id uuid primary key default gen_random_uuid(),
  passage_id uuid not null references public.cesu_passages(id) on delete cascade,
  employeur_id uuid not null,
  salarie_id uuid not null,
  statut text not null default 'PROPOSE' check (statut in ('PROPOSE', 'ACCEPTE', 'REFUSE', 'POURVU', 'EXPIRE')),
  contrat_id uuid,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  unique (passage_id, salarie_id));
alter table public.cesu_remplacements enable row level security;
do $$ begin
  create policy cesu_remplacements_lire on public.cesu_remplacements for select to authenticated using ((select auth.uid()) in (employeur_id, salarie_id));
exception when duplicate_object then null; end $$;

-- Moment d'une heure de début, comme les créneaux des profils (matin, début d'après-midi, fin d'après-midi).
create or replace function public.cesu_moment(p_t time) returns text language sql immutable set search_path = '' as $$
  select case when p_t < time '12:00' then 'matin' when p_t < time '15:00' then 'debut_aprem' else 'fin_aprem' end;
$$;

-- Candidats pour remplacer un passage d'absence. cesu_remplacants_liste : usage interne ; cesu_remplacants : l'employeur du contrat.
create or replace function public.cesu_remplacants_liste(p_passage uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.cesu_passages; c public.cesu_contrats; o public.cesu_offres; jour text; moment text;
begin
  select * into v from public.cesu_passages where id = p_passage;
  select * into c from public.cesu_contrats where id = v.contrat_id;
  if v.id is null or c.dispositif <> 'CESU' then return '[]'; end if;
  select * into o from public.cesu_offres where id = c.offre_id;
  jour := (array['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'])[extract(isodow from v.date_prevue)::int];
  moment := public.cesu_moment(v.debut_prevu);
  return coalesce((select jsonb_agg(x order by (x->>'km')::numeric nulls last) from (
    select jsonb_build_object('id', s.id, 'prenom', p.prenom, 'ville', s.ville, 'experience_ans', s.experience_ans, 'a_references', s.a_references,
      'taches', s.taches, 'salaire_souhaite_c', s.salaire_souhaite_c, 'mineur', s.mineur,
      'km', case when s.lat is not null and o.lat is not null then round(public.km_entre(s.lat, s.lon, o.lat, o.lon)::numeric, 0) end,
      'propose', (select r.statut from public.cesu_remplacements r where r.passage_id = v.id and r.salarie_id = s.id)) x
    from public.cesu_profils s join public.profils p on p.id = s.id
    where s.statut = 'VALIDE' and s.id not in (c.salarie_id, c.employeur_id)
      and coalesce(s.creneaux -> jour, '[]'::jsonb) ? moment
      and (s.lat is null or o.lat is null or public.km_entre(s.lat, s.lon, o.lat, o.lon) <= s.rayon_km)
      and not exists (select 1 from public.cesu_passages w join public.cesu_contrats k on k.id = w.contrat_id
                      where k.salarie_id = s.id and w.date_prevue = v.date_prevue and w.statut in ('PREVU', 'EN_COURS'))
      and (not s.mineur or (v.debut_prevu >= time '06:00' and v.debut_prevu + make_interval(mins => v.minutes_prevues) <= time '22:00'))
    limit 8) t), '[]');
end $$;
revoke all on function public.cesu_remplacants_liste(uuid) from public, anon, authenticated;
create or replace function public.cesu_remplacants(p_passage uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.cesu_passages v join public.cesu_contrats c on c.id = v.contrat_id
      where v.id = p_passage and c.employeur_id = auth.uid()) then public.cesu_remplacants_liste(p_passage) end;
$$;
revoke all on function public.cesu_remplacants(uuid) from public, anon;
grant execute on function public.cesu_remplacants(uuid) to authenticated;

-- L'employeur propose le remplacement à un Cleaner (3 propositions ouvertes au plus par passage).
create or replace function public.cesu_proposer_remplacement(p_passage uuid, p_salarie uuid) returns text language plpgsql security definer set search_path = '' as $$
declare v public.cesu_passages; c public.cesu_contrats; nom text;
begin
  select * into v from public.cesu_passages where id = p_passage;
  select * into c from public.cesu_contrats where id = v.contrat_id;
  if v.id is null or c.employeur_id is distinct from auth.uid() or c.dispositif <> 'CESU' then return 'introuvable'; end if;
  if v.statut <> 'ABSENCE_SALARIE' or v.date_prevue < public.cesu_aujourdhui() then return 'etat'; end if;
  if exists (select 1 from public.cesu_remplacements where passage_id = v.id and statut = 'ACCEPTE') then return 'pourvu'; end if;
  if not exists (select 1 from jsonb_array_elements(public.cesu_remplacants_liste(v.id)) x where (x->>'id')::uuid = p_salarie) then return 'indisponible'; end if;
  if (select count(*) from public.cesu_remplacements where passage_id = v.id and statut = 'PROPOSE') >= 3 then return 'trop'; end if;
  insert into public.cesu_remplacements (passage_id, employeur_id, salarie_id) values (v.id, c.employeur_id, p_salarie)
  on conflict (passage_id, salarie_id) do update set statut = 'PROPOSE', maj_le = now() where public.cesu_remplacements.statut in ('REFUSE', 'EXPIRE');
  select o.ville into nom from public.cesu_offres o where o.id = c.offre_id;
  perform public.emploi_journaliser('rempl-prop:' || v.id || ':' || p_salarie, p_salarie, 'salarie', null, 'remplacement',
    'Remplacement proposé ' || public.emploi_jour_nom(v.date_prevue) || ' à ' || to_char(date '2000-01-01' + v.debut_prevu, 'HH24"h"MI'),
    'Un employeur de ' || coalesce(nom, 'votre secteur') || ' cherche quelqu''un pour ' || public.emploi_heures(v.minutes_prevues) || ' de ménage le '
      || public.emploi_jour_nom(v.date_prevue) || ', au salaire de ' || public.emploi_euros(c.salaire_net_c) || ' net de l''heure. Répondez vite dans votre espace : le premier qui accepte a le remplacement.', 'important');
  return 'ok';
end $$;
revoke all on function public.cesu_proposer_remplacement(uuid, uuid) from public, anon;
grant execute on function public.cesu_proposer_remplacement(uuid, uuid) to authenticated;

-- Le Cleaner répond. S'il accepte (et que le remplacement est encore libre) : contrat de remplacement signé, passage planifié.
create or replace function public.cesu_repondre_remplacement(p_id uuid, p_accepte boolean) returns text language plpgsql security definer set search_path = '' as $$
declare r public.cesu_remplacements; v public.cesu_passages; c public.cesu_contrats; nv public.cesu_contrats; nom_e text; nom_s text; nom_a text;
  jour text;
begin
  select * into r from public.cesu_remplacements where id = p_id and salarie_id = auth.uid() for update;
  if r.id is null then return 'introuvable'; end if;
  if r.statut <> 'PROPOSE' then return 'etat'; end if;
  select * into v from public.cesu_passages where id = r.passage_id for update;
  select * into c from public.cesu_contrats where id = v.contrat_id;
  if not p_accepte then
    update public.cesu_remplacements set statut = 'REFUSE', maj_le = now() where id = r.id;
    perform public.notifier(r.employeur_id, 'client', 'info', 'standard', 'Remplacement non accepté',
      'Une personne ne peut pas assurer le remplacement du ' || public.emploi_jour_nom(v.date_prevue) || '. Vous pouvez le proposer à un autre Cleaner dans votre espace.', 'emploi-cesu/employeur');
    return 'ok';
  end if;
  if v.date_prevue < public.cesu_aujourdhui() or exists (select 1 from public.cesu_remplacements where passage_id = v.id and statut = 'ACCEPTE') then
    update public.cesu_remplacements set statut = 'POURVU', maj_le = now() where id = r.id;
    return 'pourvu';
  end if;
  jour := (array['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'])[extract(isodow from v.date_prevue)::int];
  insert into public.cesu_contrats (offre_id, employeur_id, salarie_id, adresse_travail, niveau, minutes_semaine, rythme, jours, salaire_net_c,
    date_debut, date_fin, essai_mois, version_modele, signe_employeur_le, signe_salarie_le, statut, dispositif, type_contrat, remplace_passage)
  values (c.offre_id, c.employeur_id, r.salarie_id, c.adresse_travail, c.niveau, greatest(v.minutes_prevues, 120), 'semaine',
    jsonb_build_array(jsonb_build_object('jour', jour, 'debut', to_char(date '2000-01-01' + v.debut_prevu, 'HH24:MI'), 'minutes', v.minutes_prevues)),
    c.salaire_net_c, v.date_prevue, v.date_prevue, 0, 'remplacement, brouillon du 17/12/2026', r.cree_le, now(), 'EN_COURS', 'CESU', 'REMPLACEMENT', v.id)
  returning * into nv;
  select trim(coalesce(prenom, '') || ' ' || coalesce(nom, '')) into nom_e from public.profils where id = c.employeur_id;
  select trim(coalesce(prenom, '') || ' ' || coalesce(nom, '')) into nom_s from public.profils where id = r.salarie_id;
  select prenom into nom_a from public.profils where id = c.salarie_id;
  update public.cesu_contrats set texte_fige = concat_ws(E'\n',
    'CONTRAT DE TRAVAIL À DURÉE DÉTERMINÉE DE REMPLACEMENT — SALARIÉ DU PARTICULIER EMPLOYEUR',
    'Convention collective nationale de la branche du secteur des particuliers employeurs et de l''emploi à domicile (IDCC 3239). Modèle ' || nv.version_modele || '.', '',
    'Entre l''employeur : ' || nom_e || ', particulier employeur, qui déclare le salarié avec le Cesu (Urssaf),',
    'et le/la salarié(e) : ' || nom_s || '.',
    'Motif : remplacement de ' || coalesce(nom_a, 'la personne habituellement employée') || ', absent(e) le ' || to_char(v.date_prevue, 'DD/MM/YYYY') || '.',
    'Lieu de travail : ' || c.adresse_travail || ' (domicile de l''employeur).',
    'Emploi : employé(e) familial(e), entretien courant du domicile, comme indiqué par l''employeur sur place.',
    'Date et horaire : ' || public.emploi_jour_nom(v.date_prevue) || '/' || extract(year from v.date_prevue) || ', à partir de ' || to_char(date '2000-01-01' + v.debut_prevu, 'HH24"h"MI')
      || ', pendant ' || public.emploi_heures(v.minutes_prevues) || '. Le contrat prend fin à l''issue de ce passage. Pas de période d''essai.',
    'Salaire : ' || replace(to_char(c.salaire_net_c / 100.0, 'FM999990.00'), '.', ',') || ' € net par heure, congés payés de 10 % compris, au moins égal au minimum conventionnel. Déclaration au Cesu par l''employeur avec le mois.',
    'Une heure prévue et annulée par l''employeur reste due au salarié.', '',
    'Rôle de Cleaneroo : Cleaneroo est un service de mise en relation. Cleaneroo n''est pas partie au présent contrat, n''est pas l''employeur, ne verse ni ne reçoit aucun salaire',
    'et ne donne aucune instruction de travail. L''employeur est seul responsable de l''embauche, de la déclaration, du paiement du salaire et des cotisations.', '',
    'Signature électronique : par l''employeur en proposant le remplacement, par le salarié en l''acceptant, dans Cleaneroo (dates et heures enregistrées).')
  where id = nv.id;
  update public.cesu_remplacements set statut = 'ACCEPTE', contrat_id = nv.id, maj_le = now() where id = r.id;
  update public.cesu_remplacements set statut = 'POURVU', maj_le = now() where passage_id = v.id and id <> r.id and statut = 'PROPOSE';
  insert into public.cesu_acceptations (compte_id, objet, version, contrat_id) values (auth.uid(), 'conditions', nv.version_modele, nv.id);
  perform public.cesu_planifier(nv.id);
  perform public.emploi_journaliser('rempl-ok:' || v.id, r.employeur_id, 'employeur', nv.id, 'remplacement',
    'Remplacement trouvé pour ' || public.emploi_jour_nom(v.date_prevue),
    coalesce((select prenom from public.profils where id = r.salarie_id), 'Un Cleaner') || ' viendra le ' || public.emploi_jour_nom(v.date_prevue) || ' à '
      || to_char(date '2000-01-01' + v.debut_prevu, 'HH24"h"MI') || '. Le contrat de remplacement est signé ; ses heures arrivent dans votre relevé du mois.', 'important');
  return 'ok';
exception when others then
  if sqlerrm in ('sous_plancher', 'heures') then return sqlerrm; end if;
  raise;
end $$;
revoke all on function public.cesu_repondre_remplacement(uuid, boolean) from public, anon;
grant execute on function public.cesu_repondre_remplacement(uuid, boolean) to authenticated;

-- Dès qu'une absence est annoncée : l'employeur reçoit le nombre de remplaçants disponibles (sans attendre).
create or replace function public.cesu_absence_remplacants() returns trigger language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats; n int; moi text;
begin
  if new.statut <> 'ABSENCE_SALARIE' or old.statut = 'ABSENCE_SALARIE' or new.date_prevue < public.cesu_aujourdhui() then return new; end if;
  select * into c from public.cesu_contrats where id = new.contrat_id;
  if c.dispositif <> 'CESU' then return new; end if;
  n := jsonb_array_length(public.cesu_remplacants_liste(new.id));
  select prenom into moi from public.profils where id = c.salarie_id;
  perform public.emploi_journaliser('absence:' || new.id, c.employeur_id, 'employeur', c.id, 'remplacement',
    coalesce(moi, 'Votre salarié(e)') || ' absent(e) ' || public.emploi_jour_nom(new.date_prevue) || case when n > 0 then ' : ' || n || ' remplaçant(s) disponible(s)' else '' end,
    case when n > 0 then n || ' Cleaner(s) validé(s), libres ce jour-là près de chez vous, peuvent venir à sa place. Choisissez dans votre espace : Cleaneroo prépare le contrat de remplacement.'
      else 'Aucun Cleaner n''est libre ce jour-là près de chez vous pour l''instant. Le passage n''est pas dû.' end, 'important');
  return new;
end $$;
do $$ begin
  create trigger cesu_absence_remplacants after update of statut on public.cesu_passages for each row execute function public.cesu_absence_remplacants();
exception when duplicate_object then null; end $$;

-- Pour les écrans : les remplacements de l'employeur et ceux proposés au Cleaner.
create or replace function public.cesu_mes_remplacements() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'absences', coalesce((select jsonb_agg(jsonb_build_object('passage', v.id, 'date', v.date_prevue, 'debut', v.debut_prevu, 'minutes', v.minutes_prevues,
        'salarie', p.prenom, 'propositions', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'salarie_id', r.salarie_id, 'prenom', q.prenom, 'statut', r.statut))
          from public.cesu_remplacements r left join public.profils q on q.id = r.salarie_id where r.passage_id = v.id), '[]')) order by v.date_prevue)
      from public.cesu_passages v join public.cesu_contrats k on k.id = v.contrat_id left join public.profils p on p.id = k.salarie_id
      where k.employeur_id = auth.uid() and k.dispositif = 'CESU' and v.statut = 'ABSENCE_SALARIE' and v.date_prevue >= public.cesu_aujourdhui()), '[]'),
    'proposes', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'date', v.date_prevue, 'debut', v.debut_prevu, 'minutes', v.minutes_prevues,
        'ville', o.ville, 'salaire_net_c', k.salaire_net_c, 'statut', r.statut) order by v.date_prevue)
      from public.cesu_remplacements r join public.cesu_passages v on v.id = r.passage_id join public.cesu_contrats k on k.id = v.contrat_id
      join public.cesu_offres o on o.id = k.offre_id
      where r.salarie_id = auth.uid() and r.statut = 'PROPOSE' and v.date_prevue >= public.cesu_aujourdhui()), '[]'));
$$;
revoke all on function public.cesu_mes_remplacements() from public, anon;
grant execute on function public.cesu_mes_remplacements() to authenticated;
