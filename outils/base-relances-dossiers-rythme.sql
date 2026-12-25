-- Relances des dossiers incomplets : rythme plus léger (décision du 25/12/2026).
-- 3 relances au plus : 7 jours après l'inscription, puis 2 semaines plus tard (3 semaines), puis 3 semaines plus tard (6 semaines).
-- La 3e est un dernier message : « nous gardons votre dossier », puis plus aucune relance.
create or replace function public.relancer_dossiers_incomplets()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; m text[]; n integer := 0; cesu boolean; titre text; texte text; derniere boolean;
begin
  for r in select p.id, p.prenom, p.cree_le, coalesce(z.nb, 0) as nb, z.derniere_le from public.profils p left join public.relances_dossier z on z.profil_id = p.id
           where (p.role = 'cleaneur' or 'cleaneur' = any (coalesce(p.statuts, '{}')) or exists (select 1 from public.cesu_profils c where c.id = p.id and c.statut = 'INCOMPLET'))
             and p.cree_le < now() - interval '7 days'
             and coalesce(z.nb, 0) < 3
             and (z.derniere_le is null
                  or (coalesce(z.nb, 0) = 1 and z.derniere_le < now() - interval '14 days')
                  or (coalesce(z.nb, 0) = 2 and z.derniere_le < now() - interval '21 days')) loop
    m := public.manques_dossier(r.id);
    continue when coalesce(cardinality(m), 0) = 0;
    cesu := exists (select 1 from public.cesu_profils c where c.id = r.id);
    derniere := r.nb = 2;
    titre := case when derniere then 'Votre dossier Cleaneroo reste ouvert'
                  when cardinality(m) = 1 then 'Votre dossier Cleaneroo : plus qu''une étape'
                  else 'Votre dossier Cleaneroo : ' || cardinality(m) || ' étapes pour le terminer' end;
    texte := 'Bonjour ' || coalesce(nullif(btrim(r.prenom), ''), '') || ',' || E'\n\n'
      || case when derniere then 'C''est notre dernier rappel : nous gardons votre dossier, vous pourrez le compléter quand vous le souhaitez. Il manque encore :'
              else 'Votre dossier est presque prêt. Il manque encore :' end
      || E'\n• ' || array_to_string(m, E'\n• ') || E'\n\n'
      || case when cesu then 'Tout se fait depuis votre espace Emploi CESU, en quelques minutes. '
              else 'Tout se fait depuis votre espace Cleaner, rubrique « Mon dossier », en plusieurs fois si besoin. ' end
      || case when derniere then 'Nous ne vous enverrons plus de rappel à ce sujet.'
              else 'Nous préparons l''ouverture aux clients et nous vous préviendrons dès qu''elle aura lieu : un dossier complet et vérifié vous permet de recevoir '
                   || case when cesu then 'les premières offres d''emploi' else 'les premières missions' end || ' de votre secteur.' end || E'\n\n'
      || 'L''inscription reste gratuite et sans engagement. Une question, ou vous ne souhaitez plus recevoir ces rappels ? Répondez simplement à ce message.' || E'\n\n'
      || 'L''équipe Cleaneroo';
    perform public.notifier(r.id, 'cleaneur', 'alerte', 'info', titre, texte, null);
    insert into public.relances_dossier (profil_id, nb, derniere_le, manques) values (r.id, 1, now(), m)
    on conflict (profil_id) do update set nb = public.relances_dossier.nb + 1, derniere_le = now(), manques = excluded.manques;
    n := n + 1;
  end loop;
  return n;
end $$;
