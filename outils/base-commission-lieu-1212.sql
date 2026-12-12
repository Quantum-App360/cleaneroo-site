-- APPLIQUÉ en production le 12 décembre 2026 (3 contrôles à true).
-- Commission selon le lieu de la mission (12/12/2026, grand chantier, partie 4.3 ; autorisé par Michael dans
-- outils/PROMPT_VINCENT_2026-12-12.md). Jusqu'ici, la facture de commission figeait 20 % (Gratuit) et 12 % (Pro) partout.
-- Saint-Barthélemy (97133) a ses propres commissions (regles.js, REGLES.SAINT_BARTH) : 25 % (Gratuit) et 15 % (Pro).
--  · public.commission_base_pb(payeur, code_postal) : la commission de base, en points de base (2000 = 20 %), d'après la formule du
--    Cleaner (ou de la société) et le code postal de la mission ; sans code postal, celui du Cleaner.
--  · Client fidèle (dès le 3e ménage avec le même client) : même baisse qu'avant, en points : −3 (Pro) et −5 (Gratuit).
--    Hors Saint-Barth : 9 % et 15 %, inchangé. À Saint-Barth : 12 % et 20 % (choix à confirmer par Michael, voir le rapport).
--  · emettre_factures et taux_fidelite utilisent cette fonction. Rien d'autre ne change (client apporté, renfort, parrainage).
-- Ne supprime ni ne modifie aucune donnée ; les factures déjà émises restent telles quelles. Rejouable. Tout ou rien.

create or replace function public.commission_base_pb(p_payeur uuid, p_code_postal text default null)
returns integer language plpgsql stable security definer set search_path to '' as $$
declare cp text := btrim(coalesce(p_code_postal, '')); pro boolean := public.formule_effective(p_payeur) = 'pro'; sb boolean;
begin
  if cp = '' then select btrim(coalesce(code_postal, '')) into cp from public.profils where id = p_payeur; end if;
  sb := cp = '97133';   -- même liste que REGLES.ZONE_SAINT_BARTH_CP
  return case when pro then case when sb then 1500 else 1200 end else case when sb then 2500 else 2000 end end;
end $$;
revoke all on function public.commission_base_pb(uuid, text) from public, anon, authenticated;

do $$
declare f text; m text;
begin
  -- emettre_factures : version connue (12/12/2026) ou déjà mise à jour ; sinon arrêt, rien n'est modifié.
  select md5(p.prosrc) into m from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'emettre_factures';
  f := pg_get_functiondef('public.emettre_factures(text)'::regprocedure);
  if position('commission_base_pb' in f) = 0 then
    if m is distinct from '83ff2771a0534be5fcc7637c2edee46a' then raise exception 'emettre_factures a changé en base : script arrêté, rien n''a été modifié'; end if;
    f := replace(f, 'com_pb := case when public.formule_effective(payeur) = ''pro'' then 1200 else 2000 end;',
                    'com_pb := public.commission_base_pb(payeur, d.code_postal);');
    f := replace(f, 'then case when com_pb = 1200 then 900 else 1500 end else com_pb end;',
                    'then com_pb - case when public.formule_effective(payeur) = ''pro'' then 300 else 500 end else com_pb end;');
    if position('commission_base_pb' in f) = 0 or position('then 300 else 500 end' in f) = 0 then
      raise exception 'emettre_factures : lignes de la commission introuvables, rien n''a été modifié';
    end if;
    execute f;
  end if;

  -- taux_fidelite : même contrôle.
  select md5(p.prosrc) into m from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'taux_fidelite';
  if m is distinct from '03c9563da3f1e9ba99c24383840212d5' and position('commission_base_pb' in pg_get_functiondef('public.taux_fidelite(uuid)'::regprocedure)) = 0 then
    raise exception 'taux_fidelite a changé en base : script arrêté, rien n''a été modifié';
  end if;
end $$;

-- Taux appliqué par le Cleaner connecté à un client (affiché dans son espace) : son code postal décide du lieu.
create or replace function public.taux_fidelite(p_client uuid)
 returns integer language sql stable security definer set search_path to '' as $function$
 select case when (select count(*) from public.demandes x where x.client_id = p_client and x.statut = 'TERMINEE'
     and coalesce(x.societe_id, x.cleaneur_id) = auth.uid()) >= 2
   then public.commission_base_pb(auth.uid(), null) - case when public.formule_effective(auth.uid()) = 'pro' then 300 else 500 end
   else public.commission_base_pb(auth.uid(), null) end;
$function$;

-- Contrôles (lecture seule) : tout doit être à true.
select position('commission_base_pb' in pg_get_functiondef('public.emettre_factures(text)'::regprocedure)) > 0 as factures_selon_lieu,
       position('commission_base_pb' in pg_get_functiondef('public.taux_fidelite(uuid)'::regprocedure)) > 0 as fidelite_selon_lieu,
       position('1200 else 2000' in pg_get_functiondef('public.emettre_factures(text)'::regprocedure)) = 0 as plus_de_taux_fige;
