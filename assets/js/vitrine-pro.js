// Page publique « Conciergeries et SCI » (03/12/2026, demande de Michael) : comme Hôtels et campings, deux sous-onglets
// (Conciergerie, SCI) avec chacun ses textes, ses photos, ses prix, ses outils, un exemple d'écran et ses questions.
// Une SCI s'inscrit dans le même espace (« pro ») qu'une conciergerie : le type et le nombre de biens sont gardés à
// l'inscription (profils.pro_type / pro_biens, outils/base-inscription-conciergerie-sci.sql) pour voir les futurs clients.
// Tout ce qui est promis ici existe dans l'espace Conciergerie (conciergerie.js, equipe.js, guides.js, catalogue.js).
import { icone } from "./icones.js";
import { tr, traduire } from "./langue.js";
import { REGLES, euros, reservationsFermees, MESSAGE_LANCEMENT, offreConciergerieOuverte } from "./regles.js";
import { texteOffreConciergerie, texteBonusOffreConciergerie } from "./abonnement-pro.js";

const PHOTOS = {
  loft: ["/assets/img/conciergerie-loft-nuit.webp", "Grand appartement aux baies vitrées, la ville éclairée la nuit"],
  salon: ["/assets/img/conciergerie-salon-nuit.webp", "Salon élégant aux lumières douces"],
  acces: ["/assets/img/conciergerie-acces-nuit.webp", "Boîte à clés à code fixée près d'une porte"],
  lit: ["/assets/img/conciergerie-lit-nuit.webp", "Lit fait avec du linge blanc, lampe allumée"],
  immeuble: ["/assets/img/sci-immeuble-nuit.webp", "Immeubles résidentiels éclairés la nuit"],
  hall: ["/assets/img/sci-hall-nuit.webp", "Hall d'immeuble en bois et marbre"],
  residence: ["/assets/img/sci-residence-nuit.webp", "Petite résidence éclairée le soir"],
  logement: ["/assets/img/sci-logement-nuit.webp", "Appartement vide et lumineux, prêt pour un nouveau locataire"],
};

const COMMUNS_FAQ = {
  cleaneurs: ["Qui sont les Cleaneurs ?", "Des indépendants et des sociétés de nettoyage dont Cleaneroo vérifie le dossier : pièce d'identité, SIRET, assurance RC Pro et attestation URSSAF."],
  casse: ["Et en cas de casse ?", "Cleaneroo n'est pas assureur : l'assurance RC Pro du Cleaneur ou la vôtre prend en charge. Cleaneroo réunit les photos et prépare le dossier."],
};

export const VITRINE_PRO = {
  conciergerie: {
    photo: "loft", titre: "Chaque logement prêt avant le prochain voyageur.",
    sous: "Vos calendriers Airbnb et Booking créent les ménages : un Cleaneur vérifié passe entre deux voyageurs, photos à l'appui.",
    creer: "Inscrire ma conciergerie",
    prixTitre: "Un prix par ménage, affiché tout de suite",
    prix: [["Location saisonnière", "Standard, Confort ou Premium", REGLES.MINIMUM_MENAGE_LOCATION_C],
      ["Lits faits", "Avec le linge fourni sur place", null], ["Consommables contrôlés", "Objets oubliés et dégradations signalés", null]],
    outilsTitre: "Des outils pensés pour les conciergeries",
    photos: [["salon", "Agenda Airbnb et Booking", "Vos calendriers créent les ménages à programmer, logement par logement."],
      ["acces", "Accès et boîte à clés", "Guide d'accès étape par étape et photo de la boîte à clés, transmis au Cleaneur seulement une fois la mission confirmée."],
      ["lit", "Compte rendu photo", "Chaque pièce photographiée à la fin du ménage, pour vous et vos propriétaires."]],
    outils: [["instantane", "Programmer tout en un clic", "Tous les ménages des prochains jours, avec le Cleaneur habituel de chaque logement."],
      ["horloge", "Rotations serrées signalées", "Départ tardif, arrivée avancée : l'écran du jour vous prévient avant qu'il soit trop tard."],
      ["stock", "Stock et liste de courses", "Consommables suivis par logement, liste de courses prête."],
      ["alerte", "Dossier dégâts à temps", "Photos et signalements réunis, avec la date limite pour déclarer à la plateforme."],
      ["photo", "Contrôle photo par l'IA", "Chaque pièce vérifiée par l'IA à la fin du ménage, avec vos photos témoins : ce qui manque est signalé avant l'arrivée du voyageur."],
      ["calendrier", "Prévision 30 jours", "Départs, ménages et Cleaneurs nécessaires jour par jour, jours chargés repérés à l'avance."],
      ["avis", "Score qualité par logement", "Contrôles IA, retards, avis et incidents réunis en une note : les logements à revoir sautent aux yeux."],
      ["document", "Relevés propriétaires automatiques", "Chaque mois, le relevé de chaque propriétaire part tout seul dans son espace, avec une notification."],
      ["cleaneurs", "Équipe et propriétaires", "Un propriétaire ne voit que ses biens et leurs ménages, jamais les codes d'accès."]],
    exemple: { titre: "Votre journée, chaque matin", texte: "Données inventées, pour vous montrer l'écran du jour : départs, arrivées et ménages de vos logements.",
      lignes: [["Studio Vieux-Port", "11:00", "15:00", "controle"], ["T2 Cours Julien", "10:00", "16:00", "en_cours"], ["Loft Les Docks", "12:00", "14:00", "depart", true],
        ["T3 Corniche", "10:00", null, "a_controler"]] },
    faq: [["Le linge est-il fourni ?", "Le Cleaneur fait les lits avec le linge fourni sur place. Cleaneroo ne fournit pas le linge."],
      ["Comment le Cleaneur entre-t-il ?", "Grâce à votre guide d'accès et à la photo de la boîte à clés, transmis seulement une fois la mission confirmée."],
      COMMUNS_FAQ.cleaneurs,
      ["Que voient mes propriétaires ?", "Seulement leurs biens, leurs ménages et le relevé du mois : jamais les codes d'accès ni les autres propriétaires."],
      COMMUNS_FAQ.casse],
  },
  sci: {
    photo: "immeuble", titre: "Tous les biens de votre SCI, toujours entretenus.",
    sous: "Location saisonnière, entrée et sortie de locataire, parties communes : un seul compte et une facture au nom de votre SCI.",
    creer: "Inscrire ma SCI",
    prixTitre: "Trois besoins, un seul compte",
    prix: [["Location saisonnière", "Ménage entre deux voyageurs", REGLES.MINIMUM_MENAGE_LOCATION_C],
      ["Entrée ou sortie de locataire", "Prix selon la surface, affiché tout de suite", null],
      ["Parties communes", "Prix selon le nombre d'étages, régulier ou ponctuel", null]],
    outilsTitre: "Des outils pensés pour les SCI",
    photos: [["residence", "Tous vos biens au même endroit", "Appartements, maisons et immeubles : chaque bien avec ses accès, ses passages et ses photos."],
      ["logement", "Prêt pour l'état des lieux", "Logement vidé remis au propre, photos prises sur les mêmes vues qu'un état des lieux."],
      ["hall", "Parties communes suivies", "Hall, escaliers et annexes (local poubelles, caves, parking) : chaque passage est daté et photographié."]],
    outils: [["calendrier", "Agenda Airbnb et Booking", "Pour vos biens en location saisonnière, les ménages se créent seuls."],
      ["repeter", "Entretien régulier", "Chaque semaine, toutes les deux semaines ou chaque mois : le même Cleaneur quand c'est possible."],
      ["cle", "Accès sans vous déplacer", "Boîte à clés, badge ou code : transmis au Cleaneur seulement une fois la mission confirmée."],
      ["photo", "Compte rendu photo", "Chaque passage photographié, pièce par pièce ou étage par étage."],
      ["instantane", "Entrée et sortie comparées par l'IA", "Photos du ménage d'entrée et de sortie du locataire comparées pièce par pièce. Jamais de montant : la décision vous revient."],
      ["qr", "QR code dans le hall", "Les résidents signalent un problème avec une photo, sans compte : vous êtes prévenu tout de suite."],
      ["document", "Carnet d'entretien", "Chaque passage daté et photographié, bien par bien, en PDF pour une assemblée ou un locataire."],
      ["paiement", "Coût par bien sur l'année", "Les dépenses de ménage de chaque bien, mois par mois, en tableau pour la comptabilité."],
      ["cle", "Factures au nom de la SCI", "Et chaque mois un relevé comptable, en PDF et en tableau."]],
    exemple: { titre: "Vos biens, en un coup d'œil", texte: "Données inventées, pour vous montrer la liste de vos biens et leur prochain passage.",
      biens: [["T2 rue Paradis", "Location saisonnière", "Ménage aujourd'hui, 11 h"], ["Maison Les Pins", "Sortie de locataire", "Ménage de départ jeudi"],
        ["Immeuble du Port", "Parties communes", "Chaque lundi, 4 étages"], ["Studio Préfecture", "Location saisonnière", "Prochain départ samedi"]] },
    faq: [["Peut-on mélanger saisonnier, longue durée et immeuble ?", "Oui : chaque prestation se réserve depuis le même compte, avec une facture au nom de votre SCI."],
      ["Que comprend le ménage de sortie de locataire ?", "Logement vide, toutes les pièces, intérieur du four, du réfrigérateur et des placards, sanitaires détartrés, photos pour l'état des lieux."],
      ["Et les parties communes ?", "Hall, escaliers et annexes, en entretien régulier, ponctuel ou en remise en état. Le prix dépend du nombre d'étages."],
      COMMUNS_FAQ.cleaneurs, COMMUNS_FAQ.casse],
  },
};

const ETATS = { controle: ["Prêt", "#E3F6EF", "#0B6B4F"], en_cours: ["En cours", "#FFF3DC", "#8A5A00"], depart: ["À faire", "#FDE7E4", "#A23B2C"],
  a_controler: ["À contrôler", "#E8EEFF", "#2D4DB0"] };
const hh = h => h ? `${Number(h.slice(0, 2))} h${h.slice(3) === "00" ? "" : " " + h.slice(3)}` : "";

function exemplePro(type) {
  const ex = VITRINE_PRO[type].exemple;
  const corps = type === "conciergerie"
    ? ex.lignes.map(([nom, dep, arr, st, serre]) => { const [l, bg, c] = ETATS[st];
      return `<div class="pro-ligne"><b>${nom}</b><span class="petit">${tr("Départ")} ${hh(dep)}${arr ? ` · ${tr("Arrivée")} ${hh(arr)}` : ""}${serre ? ` · <b class="pro-serre">${tr("Rotation serrée")}</b>` : ""}</span>
        <span class="pro-etat" style="background:${bg};color:${c}">${tr(l)}</span></div>`; }).join("")
    : ex.biens.map(([nom, genre, suite]) => `<div class="pro-ligne"><b>${nom}</b><span class="petit">${tr(genre)} · ${tr(suite)}</span></div>`).join("");
  return `<div class="carte ht-exemple"><div class="ht-ligne"><h2>${tr(ex.titre)}</h2><span class="ht-etiquette">${tr("Exemple")}</span></div>
    <p class="petit">${tr(ex.texte)}</p><div class="pro-liste">${corps}</div></div>`;
}

function corpsPro(type) {
  const V = VITRINE_PRO[type];
  const offre = offreConciergerieOuverte()
    ? `<div class="offre-pro offre-fondatrice"><span class="badge-formule">${tr("Offre Conciergerie fondatrice")}</span><b>${texteOffreConciergerie()}</b><span class="petit">${texteBonusOffreConciergerie()}</span></div>`
    : `<p class="petit">${tr("0 % de frais de service avec l'abonnement conciergerie.")}</p>`;
  return `<div class="ht-grille-2">
      <div class="carte ht-sombre"><span class="surtitre">${tr("Abonnement")}</span><h2>${tr("Un abonnement selon le nombre de logements")}</h2>
        <p class="petit">${tr("Pas de devis : vous réservez quand vous en avez besoin.")}</p>${offre}</div>
      <div class="carte"><h2>${tr(V.prixTitre)}</h2>
        ${V.prix.map(([t, d, c]) => `<div class="ht-prix"><span>${tr(t)}<br><small class="muet">${tr(d)}</small></span>${c ? `<b>${tr("dès")} ${euros(c)}</b>` : ""}</div>`).join("")}</div>
    </div>
    <h2 class="titre-section">${icone("instantane", { tuile: true })}${tr(V.outilsTitre)}</h2>
    <div class="ht-grille-3">${V.photos.map(([ph, t, d]) => `<div class="carte ht-photo-carte"><img src="${PHOTOS[ph][0]}" alt="${tr(PHOTOS[ph][1])}" loading="lazy"><b>${tr(t)}</b><p class="petit">${tr(d)}</p></div>`).join("")}</div>
    <div class="ht-grille-3">${V.outils.map(([ic, t, d]) => `<div class="carte">${icone(ic, { tuile: true })}<b>${tr(t)}</b><p class="petit">${tr(d)}</p></div>`).join("")}</div>
    ${exemplePro(type)}
    <h2 class="titre-section">${icone("message", { tuile: true })}${tr("Questions fréquentes")}</h2>
    <div class="ht-faq">${V.faq.map(([q, r]) => `<details class="carte"><summary><b>${tr(q)}</b></summary><p class="petit">${tr(r)}</p></details>`).join("")}</div>`;
}

const CLE = "cleaneroo-vitrine-pro";
/** Sous-onglet ouvert : adresse (#/compte/pro/sci), sinon dernier choix, sinon Conciergerie. */
export function typeVitrinePro() {
  const m = /compte\/pro\/(conciergerie|sci)\b/.exec(typeof location === "undefined" ? "" : location.hash);
  if (m) return m[1];
  try { const t = localStorage.getItem(CLE); if (VITRINE_PRO[t]) return t; } catch { /* rien */ }
  return "conciergerie";
}

export function vitrinePro(type = typeVitrinePro()) {
  if (!VITRINE_PRO[type]) type = "conciergerie";
  const V = VITRINE_PRO[type];
  return `<div class="ht-vitrine" id="pro-vitrine">
    <div class="ht-heros"><img data-pro-photo src="${PHOTOS[V.photo][0]}" alt="${tr(PHOTOS[V.photo][1])}">
      <div class="ht-heros-texte"><div class="ht-onglets" role="tablist" aria-label="${tr("Votre activité")}">
        <button type="button" role="tab" data-pro-type="conciergerie" aria-selected="${type === "conciergerie"}">${tr("Conciergerie")}</button><button type="button" role="tab" data-pro-type="sci" aria-selected="${type === "sci"}">${tr("SCI")}</button></div>
        <span class="ht-etiquette">${tr("Conciergeries et SCI")}</span>
        <h1 data-pro-titre>${tr(V.titre)}</h1>
        <p data-pro-sous>${tr(V.sous)}</p>
        <div class="ht-boutons"><a class="bouton" href="#/compte/pro" data-pro-creer>${tr(V.creer)}</a></div>
        ${reservationsFermees() ? `<p class="ht-lancement"><b>${tr("Les réservations ouvrent très bientôt.")}</b> ${tr(MESSAGE_LANCEMENT)} ${tr("Inscrivez-vous : vous êtes prévenu en priorité.")}</p>` : ""}
      </div></div>
    <div data-pro-corps>${corpsPro(type)}</div>
  </div>`;
}

export function brancherVitrinePro(racine) {
  const v = racine.querySelector("#pro-vitrine"); if (!v) return;
  const actif = () => v.querySelector('[data-pro-type][aria-selected="true"]')?.dataset.proType || "conciergerie";
  v.querySelectorAll("[data-pro-type]").forEach(b => b.onclick = () => {
    const t = b.dataset.proType, V = VITRINE_PRO[t], img = v.querySelector("[data-pro-photo]");
    img.src = PHOTOS[V.photo][0]; img.alt = tr(PHOTOS[V.photo][1]);
    v.querySelector("[data-pro-titre]").textContent = tr(V.titre);
    v.querySelector("[data-pro-sous]").textContent = tr(V.sous);
    v.querySelector("[data-pro-creer]").textContent = tr(V.creer);
    v.querySelector("[data-pro-corps]").innerHTML = corpsPro(t); traduire(v.querySelector("[data-pro-corps]"));
    v.querySelectorAll("[data-pro-type]").forEach(x => x.setAttribute("aria-selected", String(x === b)));
    try { localStorage.setItem(CLE, t); } catch { /* rien */ }
    const sel = document.querySelector("#form-compte [name=proType]"); if (sel) sel.value = t;
  });
  // « Inscrire » : sur la page d'inscription, on descend au formulaire avec le bon type.
  v.querySelector("[data-pro-creer]").onclick = ev => { const f = document.querySelector("#form-compte"); if (!f) return;
    ev.preventDefault(); const sel = f.querySelector("[name=proType]"); if (sel) sel.value = actif();
    f.scrollIntoView({ behavior: "smooth", block: "start" }); };
}
