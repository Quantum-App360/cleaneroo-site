-- Support : distinguer les vraies discussions des messages automatiques (30/12/2026, Vincent : « filtre moi les messages automatiques,
-- envoyés après inscription, et les discussions où on a échangé, car après elles se fondent dans la masse »).
-- Message automatique : écrit par le support sans auteur (bienvenue, relances du dossier, réseaux…). Discussion : la personne a écrit,
-- ou un administrateur a répondu lui-même. Lecture seule, réservée aux administrateurs ; fils_support() n'est pas modifiée.
create or replace function public.fils_support_echanges() returns table(fil text, messages_personne integer, messages_equipe integer, messages_auto integer)
language sql stable security definer set search_path to '' as $$
  select m.fil,
    count(*) filter (where m.role <> 'support')::int,
    count(*) filter (where m.role = 'support' and m.auteur is not null)::int,
    count(*) filter (where m.role = 'support' and m.auteur is null)::int
  from public.messages m
  where public.est_admin() and m.fil like 'support:%'
  group by m.fil;
$$;
revoke execute on function public.fils_support_echanges() from anon, public;
grant execute on function public.fils_support_echanges() to authenticated;

-- Vérification (lecture seule) : nombre de fils avec un vrai échange, nombre de fils automatiques seulement.
select count(*) filter (where messages_personne + messages_equipe > 0) as discussions,
       count(*) filter (where messages_personne + messages_equipe = 0) as automatiques
from (select m.fil, count(*) filter (where m.role <> 'support') as messages_personne,
             count(*) filter (where m.role = 'support' and m.auteur is not null) as messages_equipe
      from public.messages m where m.fil like 'support:%' group by m.fil) x;
