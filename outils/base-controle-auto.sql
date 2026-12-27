-- Contrôle IA lancé automatiquement à l'ajout de chaque pièce du dossier (27/12/2026, Vincent : « directement à l'ajout du
-- document, sans que nous devions le demander »).
-- Avant : l'analyse partait du téléphone du Cleaner juste après l'envoi ; s'il fermait la page trop tôt, la pièce arrivait au
-- back-office « pas encore analysée ». Maintenant c'est la base qui la lance, et un rattrapage passe toutes les 10 minutes.
-- L'IA donne un AVIS : la décision « Conforme » ou « À refaire » reste un clic de l'administrateur (rien n'est validé ici).
-- À appliquer APRÈS le déploiement de la fonction controle-document (version du 27/12/2026, qui accepte l'en-tête x-cle-alertes).
-- Rejouable sans risque.

-- 1. Lancement de l'analyse d'une pièce (appel serveur, clé privée des tâches automatiques) ------------------------------------
create or replace function public.lancer_controle_piece(p_id uuid, p_force boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare cle text := (select valeur from public.config_privee where cle = 'alertes');
begin
  if cle is null then return; end if;
  perform net.http_post(url := 'https://wmxrmnujuqkdgvdtlnai.supabase.co/functions/v1/controle-document',
    -- La passerelle de la fonction exige un jeton : clé publique du site (comme la météo) ; l'accès réel est vérifié par x-cle-alertes.
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cle-alertes', cle,
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndteHJtbnVqdXFrZGd2ZHRsbmFpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM3Mzk1MTUsImV4cCI6MjEwOTMxNTUxNX0.jZrS3hgXb6DQ5i8Xfi4rwFKJbQbqqD9_nqQbQN5X0Xk'),
    body := jsonb_build_object('id', p_id, 'force', p_force), timeout_milliseconds := 90000);
end $$;
revoke all on function public.lancer_controle_piece(uuid, boolean) from public, anon, authenticated;

-- 2. À chaque nouvelle pièce du dossier Cleaner (types que l'IA sait lire) ---------------------------------------------------
create or replace function public.controle_piece_auto() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.type in ('identite', 'photo_identite', 'siret', 'urssaf', 'rc_pro', 'certibiocide', 'sap') then
    begin perform public.lancer_controle_piece(new.id); exception when others then null; end;   -- ne bloque jamais l'envoi
  end if;
  return new;
end $$;
drop trigger if exists controle_piece_auto on public.documents_cleaneur;
create trigger controle_piece_auto after insert on public.documents_cleaneur
  for each row execute function public.controle_piece_auto();

-- 3. Rattrapage toutes les 10 minutes : pièces en attente jamais analysées, ou dont l'analyse a eu une panne passagère ----------
-- (au plus 5 par passage ; une panne est réessayée au plus une fois par heure, pendant 2 jours).
create or replace function public.rattraper_controles_pieces() returns int
language plpgsql security definer set search_path = public as $$
declare d record; n int := 0;
begin
  for d in select id, ia_avis from public.documents_cleaneur
            where statut = 'A_VERIFIER' and cree_le < now() - interval '3 minutes'
              and type in ('identite', 'photo_identite', 'siret', 'urssaf', 'rc_pro', 'certibiocide', 'sap')
              and ((ia_avis is null and (ia_le is null or ia_le < now() - interval '10 minutes'))
                or (ia_avis = 'erreur' and ia_resultat ->> 'raison' = 'panne' and ia_le < now() - interval '1 hour' and cree_le > now() - interval '2 days'))
            order by cree_le limit 5 loop
    perform public.lancer_controle_piece(d.id, coalesce(d.ia_avis = 'erreur', false));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.rattraper_controles_pieces() from public, anon, authenticated;

select cron.unschedule('controle-pieces-ia') where exists (select 1 from cron.job where jobname = 'controle-pieces-ia');
select cron.schedule('controle-pieces-ia', '*/10 * * * *', 'select public.rattraper_controles_pieces()');

-- Vérification : tout doit être « true » ; le dernier nombre = pièces en attente pas encore analysées (le rattrapage s'en charge).
select exists (select 1 from pg_trigger where tgname = 'controle_piece_auto') as declencheur,
       exists (select 1 from cron.job where jobname = 'controle-pieces-ia') as rattrapage,
       exists (select 1 from public.config_privee where cle = 'alertes') as cle_presente,
       (select count(*) from public.documents_cleaneur where statut = 'A_VERIFIER' and ia_avis is null) as en_attente_sans_avis;
