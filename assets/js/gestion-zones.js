// Back-office « Zones et partenaires » (plan de démarchage, 22 novembre 2026).
// Règle d'or : on ne démarche que là où des Cleaneurs validés peuvent servir. Une zone = un rayon d'environ 20 km autour d'une ville.
// En attente (< 5 Cleaneurs actifs) · Ouverte (≥ 5 actifs couvrant logement et location saisonnière) · Prioritaire (≥ 15 actifs,
// ≥ 30 « Être prévenu » ou un partenaire signé) · En pause (à la main, ou plus de 15 % de demandes sans Cleaneur sur 14 jours).
// Calculs dans la base : calcul_zones, etat_zones, prevenir_zone, stats_partenaires, stats_canaux (outils/base-demarchage.sql).
import { supabase } from "./donnees.js";
import { coordonnees } from "./cartes.js";
import { rubrique } from "./catalogue.js";
import { dateLongue } from "./regles.js";
import { confirmer, annoncer } from "./gestion-dialogue.js";
import { departementDuCp, territoireDu, libelleDepartement, memeDepartement } from "./departements.js";   // fenêtres maison du back-office (07/12/2026)

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// 27/12/2026 : rien n'est lancé tout seul, ce sont les actions à faire (Michael : « où cela démarche ? »).
const ETATS = { en_attente: ["En attente", "", "À faire : recruter des Cleaners (bouton Recruter). Pas de publicité pour les clients ; ils s'inscrivent sur « Être prévenu »."],
  ouverte: ["Ouverte", " vert", "À faire : prévenir les inscrits « Être prévenu », publier pour les clients de la ville, démarcher les professionnels dans la Prospection."],
  prioritaire: ["Prioritaire", " vert", "À faire : tout ce qui précède, plus le démarchage direct des professionnels (téléphone, visites, partenaires locaux)."],
  en_pause: ["En pause", " rouge", "À faire : arrêter la publicité pour les clients, relancer le recrutement de Cleaners, servir d'abord les clients existants."] };
/** Ce qui manque pour qu'une zone s'ouvre (fonction pure, testée) : Cleaners actifs (5 au moins), logement, location saisonnière. */
export function manqueZone(x = {}) {
  const m = [], n = Math.max(0, 5 - (x.cleaneurs_actifs || 0));
  if (n) m.push(`${n} Cleaner${n > 1 ? "s" : ""} actif${n > 1 ? "s" : ""} de plus`);
  if (!x.logement) m.push("un Cleaner actif qui fait le logement");
  if (!x.location) m.push("un Cleaner actif qui fait la location saisonnière");
  return m;
}
const CANAUX = { direct: "Direct (sans code)", cleaneur: "Invité par un Cleaneur", partenaire: "Code partenaire" };
/** Message d'ouverture, prêt à envoyer par WhatsApp ou e-mail (accord donné en s'inscrivant sur « Être prévenu »). */
const messageOuverture = (prenom, ville) => `Bonjour ${prenom || ""}, vous nous aviez demandé d'être prévenu : Cleaneroo intervient maintenant à ${ville} et alentours. `
  + `Des Cleaneurs vérifiés, le prix affiché tout de suite et un paiement protégé jusqu'à votre validation. Réservez sur https://cleaneroo.fr`;
const telInternational = t => { const n = String(t || "").replace(/\D/g, ""); return n.startsWith("0") && n.length === 10 ? "33" + n.slice(1) : n; };

export async function ecranZones(vue, titre, ouvrirRubrique = null) {
  const [z, p, c, rg] = await Promise.all([supabase.rpc("etat_zones"), supabase.rpc("stats_partenaires"), supabase.rpc("stats_canaux"),
    supabase.from("prospection_reglages").select("zones").eq("id", 1).maybeSingle().then(r => r, () => ({ data: null }))]);
  if (z.error) { vue.innerHTML = `${titre}<p class="erreur">${esc(/etat_zones/.test(z.error.message) ? "La base n'est pas encore à jour : appliquez outils/base-demarchage.sql." : z.error.message)}</p>`; return; }
  const zones = z.data || [], partenaires = p.data || [], canaux = c.data || [], departs = rg.data?.zones || [];
  // Liens avec la Prospection, le Recrutement et la jauge des secteurs (27/12/2026) : chiffres de chaque zone.
  const lien = {};
  await Promise.all(zones.map(async x => {
    const dep = departementDuCp(x.code_postal), lib = libelleDepartement(dep);
    const [pr, j] = await Promise.all([
      dep ? supabase.from("prospects").select("id", { count: "exact", head: true }).ilike("departement", `${dep} %`).in("statut", ["a_contacter", "contacte"]).then(r => r.count || 0, () => 0) : 0,
      x.code_postal ? supabase.rpc("jauge_secteur", { p_cp: x.code_postal }).then(r => r.data, () => null) : null]);
    lien[x.id] = { dep, lib, territoire: territoireDu(dep), prospects: pr, depart: departs.some(d => memeDepartement(d, dep)), jauge: j };
  }));
  const sansZone = departs.filter(d => !zones.some(x => memeDepartement(d, departementDuCp(x.code_postal))));
  vue.innerHTML = `${titre}
    <p class="note">On ne vend que là où on peut servir : une zone n'est démarchée que lorsque des Cleaneurs validés y sont présents. L'état est calculé tout seul ; la pause peut être forcée.</p>
    <h2 class="titre-section">Zones</h2>
    ${sansZone.length ? `<p class="note">La Prospection démarche aussi ${esc(sansZone.join(", "))}, sans zone suivie ici. Ajoutez la ville principale de chacun pour savoir quand y ouvrir.</p>` : ""}
    ${zones.length ? zones.map(x => {
      const [nom, cl, aide] = ETATS[x.etat] || [x.etat, "", ""];
      const pct = x.demandes_14j ? Math.round(x.sans_cleaneur_14j * 100 / x.demandes_14j) : 0;
      return `<div class="carte zone-bo" data-zone="${esc(x.id)}">
        <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><b>${esc(x.ville)}${x.code_postal ? ` (${esc(x.code_postal)})` : ""} · ${x.rayon_km} km</b><span class="tampon${cl}">${nom}</span></div>
        <p class="petit" style="margin:6px 0">${x.cleaneurs_actifs} Cleaneur(s) actif(s) sur ${x.cleaneurs_valides} validé(s) · logement ${x.logement ? "✓" : "✗"} · location saisonnière ${x.location ? "✓" : "✗"}
          · ${x.attentes} « Être prévenu » · ${x.partenaires} partenaire(s) signé(s) · ${x.demandes_14j} demande(s) sur 14 j, ${pct} % sans Cleaneur</p>
        <p class="petit muet" style="margin:0 0 8px">${aide}${x.prevenus_le ? ` · Inscrits prévenus le ${esc(dateLongue(new Date(x.prevenus_le)))}` : ""}</p>
        ${(() => { const l = lien[x.id] || {}, m = manqueZone(x);
          return `<div class="petit zone-liens" style="margin:0 0 10px">
            ${m.length && x.etat !== "en_pause" ? `<p style="margin:2px 0"><b>Pour ouvrir :</b> ${esc(m.join(", "))}.</p>` : ""}
            ${l.jauge ? `<p style="margin:2px 0">Jauge du secteur ${esc(l.jauge.secteur)} (page Devenir Cleaner) : ${l.jauge.verifies} Cleaner(s) vérifié(s), ${l.jauge.inscrits} inscrit(s).</p>` : ""}
            <p style="margin:2px 0">Prospection : ${l.prospects} professionnel(s) à contacter dans le ${esc(l.lib || "département")}${l.depart ? " (zone de départ)" : ", département absent des zones de départ"}.</p></div>`; })()}
        <div class="boutons-ligne">
          <button type="button" class="bouton secondaire" data-pause="${x.en_pause ? "0" : "1"}">${x.en_pause ? "Reprendre" : "Mettre en pause"}</button>
          ${x.a_prevenir ? `<button type="button" class="bouton" data-prevenir>Prévenir les ${x.attentes} inscrit(s)</button>` : ""}
          ${lien[x.id]?.territoire ? `<button type="button" class="bouton secondaire" data-recruter>Recruter</button>` : ""}
          <button type="button" class="bouton secondaire" data-prospecter>Prospecter</button>
          ${lien[x.id]?.dep && !lien[x.id].depart ? `<button type="button" class="lien-bouton" data-ajouter-depart>Ajouter le ${esc(lien[x.id].dep)} aux zones de départ</button>` : ""}
          <button type="button" class="lien-bouton" data-supprimer-zone>Supprimer</button></div>
        <div data-liste-prevenus></div></div>`;
    }).join("") : `<p class="muet">Aucune zone. Commencez par Gap (zone pilote).</p>`}
    <form class="carte" id="form-zone" novalidate style="margin-top:12px"><b>Ajouter une zone</b>
      <div class="grille-2" style="margin-top:8px"><label class="champ">Ville<input name="ville" required maxlength="80" placeholder="Gap"></label>
        <label class="champ">Code postal<input name="cp" inputmode="numeric" maxlength="5" placeholder="05000"></label></div>
      <div class="grille-2"><label class="champ">Département<input name="dep" maxlength="60" placeholder="Hautes-Alpes"></label>
        <label class="champ">Rayon (km)<input name="rayon" type="number" min="5" max="60" value="20"></label></div>
      <p class="erreur" id="erreur-zone"></p><button class="bouton" type="submit">Ajouter la zone</button></form>

    <h2 class="titre-section">Partenaires</h2>
    <p class="petit">Le code se donne au partenaire : ses clients le saisissent à l'inscription (champ « Code de parrainage ») ou arrivent par le lien <code>cleaneroo.fr/?code=CODE</code>.</p>
    ${partenaires.length ? `<div class="carte"><table class="tableau-bo"><thead><tr><th>Code</th><th>Partenaire</th><th>Zone</th><th>Signé</th><th>Comptes</th><th>Clients actifs</th><th></th></tr></thead><tbody>
      ${partenaires.map(x => `<tr><td><b>${esc(x.code)}</b></td><td>${esc(x.nom)} <span class="petit muet">${esc(x.type)}</span></td><td>${esc(x.zone || "—")}</td>
        <td>${x.signe_le ? esc(dateLongue(new Date(x.signe_le))) : "—"}</td><td>${x.comptes}</td><td>${x.clients_actifs}</td>
        <td><button type="button" class="lien-bouton" data-actif="${esc(x.code)}" data-valeur="${x.actif ? "0" : "1"}">${x.actif ? "Désactiver" : "Réactiver"}</button></td></tr>`).join("")}</tbody></table></div>`
      : `<p class="muet">Aucun partenaire pour l'instant.</p>`}
    <form class="carte" id="form-partenaire" novalidate style="margin-top:12px"><b>Ajouter un partenaire</b>
      <div class="grille-2" style="margin-top:8px"><label class="champ">Code (lettres, chiffres, tiret)<input name="code" required maxlength="20" placeholder="ORCIERES-CONC"></label>
        <label class="champ">Nom<input name="nom" required maxlength="120"></label></div>
      <div class="grille-2"><label class="champ">Type<select name="type"><option value="local">Local</option><option value="national">National</option><option value="media">Média, contenu</option><option value="autre">Autre</option></select></label>
        <label class="champ">Zone<select name="zone"><option value="">—</option>${zones.map(x => `<option value="${esc(x.id)}">${esc(x.ville)}</option>`).join("")}</select></label></div>
      <label class="champ">Signé le (laisser vide si pas encore signé)<input name="signe" type="date"></label>
      <p class="erreur" id="erreur-partenaire"></p><button class="bouton" type="submit">Ajouter le partenaire</button></form>

    <h2 class="titre-section">Origine des clients</h2>
    <div class="carte">${canaux.length ? canaux.map(x => `<p style="margin:4px 0">${esc(CANAUX[x.canal] || x.canal)} : <b>${x.comptes}</b> compte(s) · ${x.clients_actifs} ayant commandé</p>`).join("") : `<p class="muet">Aucun compte client pour l'instant.</p>`}</div>`;

  const recharger = () => ecranZones(vue, titre, ouvrirRubrique);
  vue.querySelectorAll("[data-zone]").forEach(carte => {
    const id = carte.dataset.zone, x = zones.find(y => y.id === id);
    carte.querySelector("[data-pause]").onclick = async e => { e.target.disabled = true; await supabase.from("zones").update({ en_pause: e.target.dataset.pause === "1" }).eq("id", id); recharger(); };
    carte.querySelector("[data-supprimer-zone]").onclick = async () => { if (!await confirmer({ titre: `Supprimer la zone ${x.ville} ?`, bouton: "Supprimer la zone", danger: true })) return; await supabase.from("zones").delete().eq("id", id); recharger(); };
    const l = lien[id] || {};
    const aller = (rubrique, cle, valeur) => { try { sessionStorage.setItem(cle, valeur); } catch { /* rien */ } if (ouvrirRubrique) ouvrirRubrique(rubrique); else annoncer("Ouvrez la rubrique dans le menu."); };
    carte.querySelector("[data-recruter]")?.addEventListener("click", () => aller("recrutement", "bo-recrutement-territoire", l.territoire));
    // Zone en attente : chercher des Cleaners ; zone ouverte : des clients professionnels.
    carte.querySelector("[data-prospecter]")?.addEventListener("click", () => aller("prospection", "bo-prospection-zone", JSON.stringify({ zone: l.lib, famille: x.etat === "en_attente" || x.etat === "en_pause" ? "cleaners" : "client_pro" })));
    carte.querySelector("[data-ajouter-depart]")?.addEventListener("click", async e => {
      e.target.disabled = true;
      const { error } = await supabase.from("prospection_reglages").update({ zones: [...departs, l.lib], maj_le: new Date().toISOString() }).eq("id", 1);
      if (error) { e.target.disabled = false; return annoncer("Pas enregistré. Réessayez dans un instant."); }
      annoncer(`${l.lib} ajouté aux zones de départ de la Prospection.`); recharger();
    });
    carte.querySelector("[data-prevenir]")?.addEventListener("click", async e => {
      if (!await confirmer({ titre: `Prévenir les ${x.attentes} inscrit(s) de ${x.ville} ?`, texte: "Ceux qui ont un compte reçoivent une notification ; pour les autres, la liste s'affiche pour leur écrire.", bouton: "Prévenir" })) return;
      e.target.disabled = true;
      const { data, error } = await supabase.rpc("prevenir_zone", { p_zone: id });
      const zone = carte.querySelector("[data-liste-prevenus]");
      if (error || data?.erreur) { zone.innerHTML = `<p class="erreur">${esc(error?.message || "La zone n'est pas ouverte.")}</p>`; e.target.disabled = false; return; }
      const l = data.liste || [];
      zone.innerHTML = `<p class="petit" style="margin-top:10px"><b>${l.length} inscrit(s) à prévenir.</b> Ceux qui ont un compte ont reçu une notification. Écrivez aux autres :</p>
        ${l.map(y => { const t = messageOuverture(y.prenom, x.ville); return `<p class="petit" style="margin:4px 0">${esc(y.prenom || "—")} · ${esc(rubrique(y.rubrique_id)?.nom || "")}
          ${y.telephone ? ` · <a href="https://wa.me/${telInternational(y.telephone)}?text=${encodeURIComponent(t)}" target="_blank" rel="noopener">WhatsApp</a>` : ""}
          ${y.email ? ` · <a href="mailto:${esc(y.email)}?subject=${encodeURIComponent("Cleaneroo arrive à " + x.ville)}&body=${encodeURIComponent(t)}">E-mail</a>` : ""}</p>`; }).join("")}`;
    });
  });
  vue.querySelectorAll("[data-actif]").forEach(b => b.onclick = async () => { await supabase.from("partenaires").update({ actif: b.dataset.valeur === "1" }).eq("code", b.dataset.actif); recharger(); });
  const fz = vue.querySelector("#form-zone");
  fz.onsubmit = async e => {
    e.preventDefault();
    const err = fz.querySelector("#erreur-zone");
    if (!fz.ville.value.trim()) { err.textContent = "Indiquez la ville."; return; }
    err.textContent = "Recherche de la ville…";
    const g = await coordonnees("", fz.cp.value.trim(), fz.ville.value.trim()).catch(() => null);
    if (!g) { err.textContent = "Ville introuvable : vérifiez le nom et le code postal."; return; }
    const { error } = await supabase.from("zones").insert({ ville: fz.ville.value.trim(), code_postal: fz.cp.value.trim(), departement: fz.dep.value.trim(),
      lat: g.lat, lon: g.lon, rayon_km: Math.min(60, Math.max(5, Number(fz.rayon.value) || 20)) });
    if (error) { err.textContent = error.message; return; }
    recharger();
  };
  const fp = vue.querySelector("#form-partenaire");
  fp.onsubmit = async e => {
    e.preventDefault();
    const err = fp.querySelector("#erreur-partenaire"), code = fp.code.value.trim().toUpperCase();
    if (!/^[A-Z0-9-]{3,20}$/.test(code) || !fp.nom.value.trim()) { err.textContent = "Code de 3 à 20 lettres, chiffres ou tirets, et nom du partenaire."; return; }
    const { error } = await supabase.from("partenaires").insert({ code, nom: fp.nom.value.trim(), type: fp.type.value, zone_id: fp.zone.value || null, signe_le: fp.signe.value || null });
    if (error) { err.textContent = /duplicate/.test(error.message) ? "Ce code existe déjà." : error.message; return; }
    recharger();
  };
}
