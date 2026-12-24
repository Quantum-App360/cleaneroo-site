-- Récapitulatif annuel des Cleaners (24/12/2026) — article 242 bis du CGI (2°) et directive DAC7 : chaque année, avant le
-- 31 janvier, la plateforme adresse à chaque prestataire, par voie électronique, le récapitulatif des sommes perçues l'année
-- précédente. Le détail (total, commissions, trimestres) est dans l'espace Cleaner (activite.js, recapAnnuel) ; ce message
-- (notification + e-mail) en donne les montants et y renvoie. Envoyé le 10 janvier, une seule fois par Cleaner et par année.

create table if not exists public.recaps_annuels (
  cleaneur_id uuid not null references public.profils(id) on delete cascade,
  annee int not null,
  brut_c int not null,
  commissions_c int not null,
  transactions int not null,
  envoye_le timestamptz not null default now(),
  primary key (cleaneur_id, annee)
);
alter table public.recaps_annuels enable row level security;
revoke all on public.recaps_annuels from anon, authenticated;
drop policy if exists "recaps : le Cleaner lit les siens" on public.recaps_annuels;
create policy "recaps : le Cleaner lit les siens" on public.recaps_annuels for select to authenticated using (cleaneur_id = auth.uid() or public.est_admin());
grant select on public.recaps_annuels to authenticated;

create or replace function public.envoyer_recaps_annuels(p_annee int default extract(year from now())::int - 1) returns integer
language plpgsql security definer set search_path to '' as $$
declare c record; n integer := 0; euros text;
begin
  for c in
    select f.cleaneur_id,
           coalesce(sum(f.total_ttc_c) filter (where f.type = 'prestation'), 0)
             + coalesce((select sum(a.pourboire_c) from public.avis a where a.cleaneur_id = f.cleaneur_id and extract(year from a.cree_le) = p_annee), 0) as brut,
           coalesce(sum(f.total_ttc_c) filter (where f.type = 'commission'), 0) as com,
           count(*) filter (where f.type = 'prestation') as nb
      from public.factures f
     where f.cleaneur_id is not null and extract(year from f.date_emission) = p_annee
       and not exists (select 1 from public.recaps_annuels r where r.cleaneur_id = f.cleaneur_id and r.annee = p_annee)
     group by f.cleaneur_id
  loop
    if c.nb = 0 then continue; end if;
    insert into public.recaps_annuels (cleaneur_id, annee, brut_c, commissions_c, transactions) values (c.cleaneur_id, p_annee, c.brut, c.com, c.nb);
    euros := replace(to_char(c.brut / 100.0, 'FM9999990.00'), '.', ',') || ' €';
    perform public.notifier(c.cleaneur_id, 'cleaneur', 'info', 'important', 'Votre récapitulatif ' || p_annee || ' est disponible',
      c.nb || ' prestation' || case when c.nb > 1 then 's' else '' end || ', ' || euros || ' perçus au total (commissions Cleaneroo : '
      || replace(to_char(c.com / 100.0, 'FM9999990.00'), '.', ',') || ' €). Ces sommes sont à déclarer à l''URSSAF et aux impôts ; Cleaneroo les déclare aussi à l''administration fiscale (article 242 bis du Code général des impôts). Le détail par trimestre est dans votre espace, onglet Gains.',
      null);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.envoyer_recaps_annuels(int) from public, anon, authenticated;

select cron.schedule('recaps-annuels', '17 8 10 1 *', 'select public.envoyer_recaps_annuels()');
