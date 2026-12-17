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
