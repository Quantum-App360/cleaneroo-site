-- APPLIQUÉ en production le 8 décembre 2026 (10 h 24), à la demande de Vincent : colonnes créées (boolean).
-- Dossier Cleaner (8 décembre 2026, décision de Vincent) : les justificatifs liés à une activité sont demandés seulement si le Cleaner
-- répond « oui » : « Traitez-vous les nuisibles ? » (Certibiocide) et « Êtes-vous déclaré services à la personne ? » (récépissé SAP).
-- Ces deux colonnes gardent sa réponse en base (sinon elle reste sur son appareil). Le Cleaner ne peut modifier que ces deux colonnes-là.
-- Rejouable. Aucune donnée existante n'est modifiée (les colonnes sont vides au départ).
alter table public.profils add column if not exists traite_nuisibles boolean;
alter table public.profils add column if not exists declare_sap boolean;
grant update (traite_nuisibles, declare_sap) on public.profils to authenticated;

-- Contrôle (lecture seule) : doit afficher les deux colonnes.
select column_name, data_type from information_schema.columns
 where table_schema = 'public' and table_name = 'profils' and column_name in ('traite_nuisibles', 'declare_sap');
