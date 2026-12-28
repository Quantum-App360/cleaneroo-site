-- Sécurité du salaire CESU et TESE, lot 1 (28/12/2026, consignes « espace salarié CESU », validées par Vincent le 28/12).
-- Cleaneroo ne verse, n'avance ni ne garantit aucun salaire : ces règles servent à ce que le salarié ne reste jamais sans réponse.
-- 1. « J'ai payé » de l'employeur : enregistre « versement indiqué par l'employeur » (verse_indique_le) sans fermer le mois ;
--    seul le oui du salarié renseigne paye_le. Le salarié garde ses deux réponses (oui, non).
-- 2. Mois en retard : le salarié est prévenu aussi, une seule fois, avec un texte calme.
-- 3. « Avez-vous reçu… ? » : 7 jours après la déclaration, ou 7 jours après la date limite si rien n'est déclaré.
-- 4. Un « non » (ou un signalement « salaire non reçu ») prévient l'employeur le jour même et bloque cesu_publier_offre
--    (motif retard_salaire) jusqu'au oui du salarié ou à une levée par l'équipe (cesu_traiter_signalement).
-- 5. Cesu+ : une date de confirmation par partie et par contrat (affichage « à confirmer » tant qu'il en manque une).
-- 6. Rappel de la veille : noter ses heures devient facultatif ; remplaçant : plus de recherche automatique, l'employeur la lance.
-- Rejouable. Aucune donnée existante n'est modifiée (colonnes ajoutées vides).

alter table public.cesu_mois add column if not exists verse_indique_le date;
alter table public.cesu_mois add column if not exists non_recu_le date;
alter table public.cesu_mois add column if not exists blocage_leve_le timestamptz;
alter table public.cesu_contrats add column if not exists cesu_plus_employeur_le timestamptz;
alter table public.cesu_contrats add column if not exists cesu_plus_salarie_le timestamptz;

-- Message du jour même quand un salaire n'est pas reçu : l'employeur (urgent) et un accusé calme pour le salarié.
create or replace function public.cesu_prevenir_non_recu(c public.cesu_contrats, m date) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.notifier(c.employeur_id, 'client', 'alerte', 'urgent', 'Salaire non reçu par votre salarié(e)',
    'Votre salarié(e) indique ne pas avoir reçu son salaire' || coalesce(' de ' || public.emploi_mois_nom(m), '') || '. Vérifiez votre déclaration et votre versement dès aujourd''hui. Vos nouvelles offres d''emploi sont suspendues jusqu''à sa confirmation.', 'emploi-cesu/employeur');
  perform public.notifier(c.salarie_id, 'cleaneur', 'info', 'important', 'Nous avons bien noté votre réponse',
    'Votre employeur est prévenu aujourd''hui et l''équipe Cleaneroo suit votre dossier. Retrouvez le suivi et vos recours dans Mes salaires.', 'emploi-cesu');
end $$;
revoke all on function public.cesu_prevenir_non_recu(public.cesu_contrats, date) from public, anon, authenticated;

-- Réponse du salarié : oui ferme le mois ; non prévient l'employeur le jour même et bloque ses nouvelles offres.
create or replace function public.cesu_salaire_recu(p_contrat uuid, p_mois date, p_recu boolean) returns text language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats; moi uuid := auth.uid(); m date := date_trunc('month', p_mois)::date; mm public.cesu_mois;
begin
  select * into c from public.cesu_contrats where id = p_contrat and salarie_id = moi;
  if c.id is null then return 'introuvable'; end if;
  select * into mm from public.cesu_mois where contrat_id = c.id and mois = m and statut in ('DECLARE', 'A_DECLARER', 'EN_RETARD') and paye_le is null;
  if mm.id is null then return 'etat'; end if;
  if p_recu then
    update public.cesu_mois set paye_le = public.cesu_aujourdhui(), paye_indique_par = 'salarie' where id = mm.id;
    update public.cesu_signalements set statut = 'TRAITE' where contrat_id = c.id and auteur_id = moi and type = 'salaire_non_recu' and statut = 'OUVERT';
    perform public.notifier(c.employeur_id, 'client', 'paiement', 'standard', 'Salaire de ' || public.emploi_mois_nom(m) || ' reçu',
      'Votre salarié(e) confirme avoir reçu le salaire de ' || public.emploi_mois_nom(m) || '. Le mois est complet.', 'emploi-cesu/employeur');
    return 'ok';
  end if;
  if mm.non_recu_le is not null then return 'deja'; end if;
  update public.cesu_mois set non_recu_le = public.cesu_aujourdhui() where id = mm.id;
  insert into public.cesu_signalements (auteur_id, contrat_id, type, texte)
  values (moi, c.id, 'salaire_non_recu', 'Salaire de ' || public.emploi_mois_nom(m) || ' non reçu (réponse du salarié).');
  perform public.cesu_prevenir_non_recu(c, m);
  return 'ok';
end $$;
revoke all on function public.cesu_salaire_recu(uuid, date, boolean) from public, anon;
grant execute on function public.cesu_salaire_recu(uuid, date, boolean) to authenticated;

-- 1. L'employeur indique le versement ; le salarié seul confirme (son clic passe par cesu_salaire_recu).
create or replace function public.cesu_marquer_paye(p_contrat uuid, p_mois date) returns text language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats; moi uuid := auth.uid(); m date := date_trunc('month', p_mois)::date;
begin
  select * into c from public.cesu_contrats where id = p_contrat and moi in (employeur_id, salarie_id);
  if c.id is null then return 'introuvable'; end if;
  if moi = c.salarie_id then return public.cesu_salaire_recu(p_contrat, p_mois, true); end if;
  update public.cesu_mois set verse_indique_le = public.cesu_aujourdhui()
   where contrat_id = c.id and mois = m and statut = 'DECLARE' and paye_le is null and verse_indique_le is null;
  if not found then return 'etat'; end if;
  perform public.notifier(c.salarie_id, 'cleaneur', 'paiement', 'important', 'Salaire de ' || public.emploi_mois_nom(m) || ' : l''avez-vous reçu ?',
    'Votre employeur indique avoir versé votre salaire de ' || public.emploi_mois_nom(m) || '. Répondez oui ou non dans Mes salaires : seule votre réponse ferme le mois.', 'emploi-cesu');
  return 'ok';
end $$;
revoke all on function public.cesu_marquer_paye(uuid, date) from public, anon;
grant execute on function public.cesu_marquer_paye(uuid, date) to authenticated;

-- Signalement « salaire non reçu » du salarié : même effet qu'un non (mois le plus récent non payé du contrat).
create or replace function public.cesu_signaler(p_type text, p_contrat uuid default null, p_texte text default '') returns text language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats; mm public.cesu_mois;
begin
  if auth.uid() is null then return 'connexion'; end if;
  if p_type not in ('salaire_non_recu', 'desaccord_heures', 'declaration_retard', 'autre') then return 'type'; end if;
  if p_contrat is not null and not exists (select 1 from public.cesu_contrats k where k.id = p_contrat and (k.salarie_id = auth.uid() or k.employeur_id = auth.uid())) then return 'interdit'; end if;
  insert into public.cesu_signalements (auteur_id, contrat_id, type, texte) values (auth.uid(), p_contrat, p_type, left(coalesce(p_texte, ''), 1000));
  if p_type = 'salaire_non_recu' and p_contrat is not null then
    select * into c from public.cesu_contrats where id = p_contrat;
    if c.salarie_id = auth.uid() then
      select * into mm from public.cesu_mois where contrat_id = c.id and paye_le is null and statut in ('DECLARE', 'A_DECLARER', 'EN_RETARD') order by mois desc limit 1;
      if mm.id is not null and mm.non_recu_le is null then update public.cesu_mois set non_recu_le = public.cesu_aujourdhui() where id = mm.id; end if;
      perform public.cesu_prevenir_non_recu(c, mm.mois);
    end if;
  end if;
  return 'ok';
end $$;

-- 4. Employeur bloqué tant qu'un salaire est signalé non reçu par son salarié (ni confirmé ensuite, ni levé par l'équipe).
create or replace function public.cesu_employeur_bloque(p_employeur uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.cesu_mois mm join public.cesu_contrats k on k.id = mm.contrat_id
                  where k.employeur_id = p_employeur and mm.non_recu_le is not null and mm.paye_le is null and mm.blocage_leve_le is null)
      or exists (select 1 from public.cesu_signalements s join public.cesu_contrats k on k.id = s.contrat_id
                  where k.employeur_id = p_employeur and s.type = 'salaire_non_recu' and s.statut = 'OUVERT' and s.auteur_id = k.salarie_id);
$$;
revoke all on function public.cesu_employeur_bloque(uuid) from public, anon, authenticated;

do $$ declare def text := pg_get_functiondef('public.cesu_publier_offre(jsonb)'::regprocedure); begin
  if position('retard_salaire' in def) = 0 then
    def := replace(def, 'if not public.cesu_territoire_ok(cp, ''cesu'') then', 'if public.cesu_employeur_bloque(moi) then return jsonb_build_object(''erreur'', ''retard_salaire''); end if;
  if not public.cesu_territoire_ok(cp, ''cesu'') then');
    if position('retard_salaire' in def) = 0 then raise exception 'cesu_publier_offre : point d''insertion introuvable'; end if;
    execute def;
  end if;
end $$;

do $$ declare def text; begin
  if to_regprocedure('public.tese_publier_offre(jsonb)') is null then return; end if;
  def := pg_get_functiondef('public.tese_publier_offre(jsonb)'::regprocedure);
  if position('retard_salaire' in def) = 0 then
    def := replace(def, 'if not public.cesu_territoire_ok(cp, ''tese'') then', 'if public.cesu_employeur_bloque(moi) then return jsonb_build_object(''erreur'', ''retard_salaire''); end if;
  if not public.cesu_territoire_ok(cp, ''tese'') then');
    if position('retard_salaire' in def) = 0 then raise exception 'tese_publier_offre : point d''insertion introuvable'; end if;
    execute def;
  end if;
end $$;

-- Levée par l'équipe : le signalement est traité et le blocage du contrat levé.
create or replace function public.cesu_traiter_signalement(p_id uuid) returns text language plpgsql security definer set search_path = '' as $$
declare s public.cesu_signalements;
begin
  if not public.est_admin() then return 'interdit'; end if;
  update public.cesu_signalements set statut = 'TRAITE' where id = p_id and statut = 'OUVERT' returning * into s;
  if s.id is null then return 'etat'; end if;
  if s.type = 'salaire_non_recu' and s.contrat_id is not null then
    update public.cesu_mois set blocage_leve_le = now() where contrat_id = s.contrat_id and non_recu_le is not null and paye_le is null and blocage_leve_le is null;
  end if;
  return 'ok';
end $$;
revoke all on function public.cesu_traiter_signalement(uuid) from public, anon;
grant execute on function public.cesu_traiter_signalement(uuid) to authenticated;

-- 5. Cesu+ : chaque partie confirme l'avoir activé pour ce contrat.
create or replace function public.cesu_confirmer_cesu_plus(p_contrat uuid) returns text language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats; moi uuid := auth.uid();
begin
  select * into c from public.cesu_contrats where id = p_contrat and moi in (employeur_id, salarie_id) and dispositif = 'CESU' and statut in ('EN_COURS', 'A_SIGNER');
  if c.id is null then return 'introuvable'; end if;
  if moi = c.employeur_id then
    update public.cesu_contrats set cesu_plus_employeur_le = coalesce(cesu_plus_employeur_le, now()) where id = c.id;
    if c.cesu_plus_employeur_le is null then
      perform public.notifier(c.salarie_id, 'cleaneur', 'info', 'standard', 'Cesu+ : votre employeur a confirmé',
        'Votre employeur indique avoir activé Cesu+ pour votre contrat. Confirmez de votre côté dans Mes employeurs.', 'emploi-cesu');
    end if;
  else
    update public.cesu_contrats set cesu_plus_salarie_le = coalesce(cesu_plus_salarie_le, now()) where id = c.id;
    if c.cesu_plus_salarie_le is null then
      perform public.notifier(c.employeur_id, 'client', 'info', 'standard', 'Cesu+ : votre salarié(e) a confirmé',
        'Votre salarié(e) confirme que Cesu+ est activé pour son contrat.', 'emploi-cesu/employeur');
    end if;
  end if;
  return 'ok';
end $$;
revoke all on function public.cesu_confirmer_cesu_plus(uuid) from public, anon;
grant execute on function public.cesu_confirmer_cesu_plus(uuid) to authenticated;

-- Espace salarié : les nouvelles dates des mois et des contrats.
do $$ declare def text := pg_get_functiondef('public.cesu_mon_espace()'::regprocedure); begin
  if position('verse_indique_le' in def) = 0 then
    def := replace(def, '''paye_indique_par'', m.paye_indique_par', '''paye_indique_par'', m.paye_indique_par, ''verse_indique_le'', m.verse_indique_le, ''non_recu_le'', m.non_recu_le');
    def := replace(def, '''signe_salarie_le'', c.signe_salarie_le', '''signe_salarie_le'', c.signe_salarie_le, ''cesu_plus_employeur_le'', c.cesu_plus_employeur_le, ''cesu_plus_salarie_le'', c.cesu_plus_salarie_le');
    if position('verse_indique_le' in def) = 0 or position('cesu_plus_salarie_le' in def) = 0 then raise exception 'cesu_mon_espace : points d''insertion introuvables'; end if;
    execute def;
  end if;
end $$;

-- 2, 3 et 6. Pilote automatique (rappels).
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
          || ', pendant ' || public.emploi_heures(v.minutes_prevues) || '. Si vous le souhaitez, vous pouvez noter vos heures dans Cleaneroo. Empêché(e) ? Prévenez dès maintenant dans votre espace.') then n := n + 1; end if;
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
      -- 28/12/2026 : le salarié est prévenu aussi, une seule fois, avec un texte calme.
      if public.emploi_journaliser('retard-s:' || m.id, m.salarie_id, 'salarie', m.contrat_id, 'attente',
        'Déclaration de ' || public.emploi_mois_nom(m.mois) || ' en attente',
        'Votre employeur n''a pas encore déclaré ' || public.emploi_mois_nom(m.mois) || '. Nous le relançons. Vous n''avez rien à faire pour l''instant ; si votre salaire n''arrive pas, dites-le nous dans Mes salaires.') then n := n + 1; end if;
    end if;
    if m.statut = 'DECLARE' and m.paye_le is null and m.verse_indique_le is null and m.declare_le <= auj - 3 then
      if public.emploi_journaliser('payer:' || m.id, m.employeur_id, 'employeur', m.contrat_id, 'payer',
        'Salaire de ' || public.emploi_mois_nom(m.mois) || ' à verser',
        'Avez-vous versé le salaire de ' || public.emploi_mois_nom(m.mois) || ' à ' || m.salarie || ' ? Avec Cesu+, l''Urssaf s''en charge. Sinon, faites le virement puis indiquez-le dans votre espace.') then n := n + 1; end if;
    end if;
    if m.paye_le is null and m.non_recu_le is null and ((m.statut = 'DECLARE' and m.declare_le <= auj - 7) or (m.statut in ('A_DECLARER', 'EN_RETARD') and auj >= limite + 7)) then
      if public.emploi_journaliser('recu:' || m.id, m.salarie_id, 'salarie', m.contrat_id, 'recu',
        'Avez-vous reçu votre salaire de ' || public.emploi_mois_nom(m.mois) || ' ?',
        'Répondez oui ou non dans Mes salaires. Seule votre réponse ferme le mois' || case when m.verse_indique_le is not null then ' (votre employeur indique avoir versé le salaire)' else '' end || '.', 'important') then n := n + 1; end if;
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

-- 6. Absence annoncée : l'employeur est prévenu ; c'est lui qui lance la recherche d'un remplaçant s'il le souhaite.
create or replace function public.cesu_absence_remplacants() returns trigger language plpgsql security definer set search_path = '' as $$
declare c public.cesu_contrats; moi text;
begin
  if new.statut <> 'ABSENCE_SALARIE' or old.statut = 'ABSENCE_SALARIE' or new.date_prevue < public.cesu_aujourdhui() then return new; end if;
  select * into c from public.cesu_contrats where id = new.contrat_id;
  if c.dispositif <> 'CESU' then return new; end if;
  select prenom into moi from public.profils where id = c.salarie_id;
  perform public.emploi_journaliser('absence:' || new.id, c.employeur_id, 'employeur', c.id, 'remplacement',
    coalesce(moi, 'Votre salarié(e)') || ' absent(e) ' || public.emploi_jour_nom(new.date_prevue),
    'Le passage n''est pas dû. Si vous le souhaitez, vous pouvez chercher un remplaçant dans votre espace.', 'important');
  return new;
end $$;

-- Vérifications (lecture seule).
select (select count(*) = 5 from information_schema.columns where table_schema = 'public' and ((table_name = 'cesu_mois' and column_name in ('verse_indique_le', 'non_recu_le', 'blocage_leve_le'))
          or (table_name = 'cesu_contrats' and column_name in ('cesu_plus_employeur_le', 'cesu_plus_salarie_le')))) as colonnes,
       position('retard_salaire' in pg_get_functiondef('public.cesu_publier_offre(jsonb)'::regprocedure)) > 0 as blocage_offres,
       position('verse_indique_le' in pg_get_functiondef('public.cesu_mon_espace()'::regprocedure)) > 0 as espace_salarie,
       position('retard-s:' in pg_get_functiondef('public.emploi_pilote_tick()'::regprocedure)) > 0 as retard_salarie,
       position('Pensez à pointer' in pg_get_functiondef('public.emploi_pilote_tick()'::regprocedure)) = 0 as pointage_facultatif;
