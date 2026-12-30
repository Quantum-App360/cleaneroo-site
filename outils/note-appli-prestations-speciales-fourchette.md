# Appli : prestations spécialisées en fourchette (30/12/2026)

À reporter dans l'appli (Android et iOS), comme sur le site. Fait côté site ; pas d'accès au dépôt de l'appli depuis cette session.

## Règles et calcul
- `Catalogue.kt` : `TARIFS_SPECIAUX` remplacé (modes LOGEMENT, PIECES, FORFAIT, M2, M2_NIVEAU), `LOGEMENTS_SPECIAUX`, `NIVEAUX_ENCOMBREMENT`,
  `fourchetteSpecialeC(b, nuitWe)`, `nuitWeSpecial(date)`, `majorationSpecialePct`, `specialeSurDevis`, `visiteConseillee`,
  `minutesSpeciales(type, b)` (planning seulement), `prixAppelSpecialC` (« dès 100 € »). Copie exacte de `assets/js/catalogue.js`.
- `Regles.kt` : `MAJORATION_NUIT_WE_SPECIALE_PCT` 30 (à valider), `EVACUATION_M3_BAS_C` 4000 et `EVACUATION_M3_HAUT_C` 7000 (provisoires),
  `EVACUATION_M3_MAX` 60, `VISITE_CONSEILLEE_M2` 50, `VISITE_CONSEILLEE_M3` 15, `CHIFFRAGE_REPONSE_H` 72, `HORS_FOURCHETTE_MAX_PCT` 50.
- `Estimation.kt` : pour `special`, prix de base = borne basse, `fourchette` (bas, haut, à payer bas, à payer haut) calculée de la même
  façon pour la borne haute ; pas de majoration dimanche (elle est dans la fourchette, non cumulée avec l'urgence).
- `ReglesTest.kt` : mêmes cas que `tests.html` (cafards T2 150/220, punaises 3 pièces 490/710, désinfection 10 m² 150/150 et 62 m² 310/496,
  encombré lourd 62 m² 1 240/1 860, léger 20 m² 400/400, décès 15 m² 450/675 et + 10 m³ 850/1 375, sinistre 20 m² 350/700, rats 180/280,
  urgence et nuit / week-end +30 % non cumulés).

## Écrans
- Réservation : question propre au type (logement, pièces touchées, hauteur du nid, niveau d'encombrement avec aide et exemple,
  « Surface touchée » pour décès et sinistre), évacuation des déchets (m³, repères), case « visite d'évaluation » cochée d'office quand
  elle est conseillée. Récapitulatif : « Prix estimé : entre X € et Y € » et « Aucun paiement maintenant… » ; pas de paiement à l'envoi.
  La demande envoie `details.fourchette = { basC, hautC }` et `details.visiteEvaluation`.
- Mission (Cleaner) : `chiffrages_disponibles()` ; « Proposer mon prix » / « Demander une visite » (`proposer_prix_special`).
- Suivi (client) : `propositions_speciales_de`, `accepter_prix_special` puis paiement, `choisir_visite_speciale`, `refuser_prix_special`.
- Tant que l'appli n'envoie pas `details.fourchette`, ses demandes spécialisées gardent l'ancien prix fixe (la base l'accepte).
