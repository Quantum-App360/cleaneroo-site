// Back-office, espace Prospection : « Carte des manques » (25/12/2026, Michael : « visualiser tous les secteurs en manque, outre-mer compris »).
// Carte à plat (tous les secteurs d'un coup d'œil, touchables au téléphone), habillée comme le globe du site : fond nuit, contours lumineux.
// Chiffres : fonction prospection_carte() de la base (administrateurs seulement). Contours : assets/geo/departements.json.
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const SEUIL_PRIORITE = 300;   // contacts à partir desquels un secteur sans Cleaner passe en priorité
export const NIVEAUX = {
  priorite: ["Aucun Cleaner, beaucoup de contacts", "#FF5A5F"], vide: ["Aucun Cleaner", "#F2B45A"],
  inscrit: ["Inscrits, aucun dossier validé", "#5AA9F5"], valide: ["Au moins un dossier validé", "#2ED3B7"] };
/** Niveau d'un secteur : { c: Cleaners inscrits, v: dossiers validés, n: contacts }. */
export function niveauSecteur({ c = 0, v = 0, n = 0 } = {}) { return v > 0 ? "valide" : c > 0 ? "inscrit" : n >= SEUIL_PRIORITE ? "priorite" : "vide"; }
/** Secteurs sans Cleaner, ceux qui ont le plus de contacts d'abord. */
export function secteursEnManque(geo, secteurs) {
  return Object.entries({ ...geo.departements, ...geo.outremer }).map(([code, g]) => ({ code, nom: g.n, outremer: code in geo.outremer, c: 0, v: 0, cl: 0, n: 0, m: 0, ...(secteurs[code] || {}) }))
    .filter(s => !s.c).sort((a, b) => b.n - a.n || b.cl - a.cl);
}
/** Inscriptions attendues si tous les mobiles restants d'un secteur sont contactés, au taux réel déjà constaté (null : trop peu de recul). */
export function inscriptionsPossibles(mobiles, { contactes = 0, inscrits = 0 } = {}) { return contactes < 100 ? null : mobiles * inscrits / contactes; }
/** « environ 6 » ou « moins d'une ». */
export const texteEstimation = x => x === null ? "" : x < 1 ? "moins d'une inscription attendue" : `environ ${Math.round(x)} inscription${Math.round(x) > 1 ? "s" : ""} attendue${Math.round(x) > 1 ? "s" : ""}`;
const nb = x => Number(x || 0).toLocaleString("fr-FR"), pl = (x, mot) => `${nb(x)} ${mot}${x > 1 ? "s" : ""}`;

const STYLE = `<style>.cm h2{margin:0 0 4px}.cm-chiffres{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:12px 0}.cm-chiffres div{padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.05);font-size:12px}.cm-chiffres b{display:block;font-size:24px}
  .cm-legende{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:12px;margin:0 0 10px}.cm-legende i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px}
  .cm-corps{display:grid;gap:14px;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);align-items:start}@media(max-width:820px){.cm-corps{grid-template-columns:minmax(0,1fr)}.cm-corps>div{display:contents}.cm-carte{order:1}.cm-fiche{order:2;margin:0}.cm-om{order:3;margin:0}.cm-suite{order:4}}
  .cm-carte{position:relative;border-radius:16px;background:radial-gradient(circle at 48% 45%,#0B3A40 0,#052025 48%,#020C0E 78%);border:1px solid rgba(46,211,183,.18);padding:10px}.cm-carte svg{display:block;width:100%;height:auto;overflow:visible}
  .cm [data-code]{cursor:pointer}.cm path[data-code]{fill-opacity:.82;stroke:#04161A;stroke-width:1.1;transition:fill-opacity .15s}.cm path[data-code]:hover{fill-opacity:1}.cm path.choisi{fill-opacity:1;stroke:#fff;stroke-width:2.4}.cm .cm-halo{fill:none;stroke:#2ED3B7;stroke-opacity:.35;stroke-width:5;filter:blur(4px)}
  .cm-paris{position:absolute;left:8px;bottom:8px;width:17%;padding:5px;border-radius:12px;background:rgba(2,12,14,.85);border:1px solid rgba(255,255,255,.16);font-size:11px;text-align:center}.cm-paris path[data-code]{stroke-width:.35}.cm-paris path.choisi{stroke-width:.7}
  .cm-om{display:grid;grid-template-columns:repeat(auto-fit,minmax(76px,1fr));gap:8px;margin-top:10px}.cm-om button{all:unset;box-sizing:border-box;cursor:pointer;text-align:center;font-size:11px;line-height:1.3;padding:8px 4px;border-radius:14px;background:radial-gradient(circle at 50% 38%,#0B3A40 0,#041A1E 72%);border:1px solid rgba(46,211,183,.18)}
  .cm-om button.choisi{border-color:#fff}.cm-om button:focus-visible,.cm path:focus-visible{outline:2px solid #2ED3B7}.cm-om svg{width:52px;height:52px;display:block;margin:0 auto 4px}.cm-om small{display:block;opacity:.7}
  .cm-fiche{padding:14px;border-radius:14px;background:rgba(255,255,255,.05);margin-bottom:12px}.cm-fiche h3{margin:0 0 6px;font-size:19px}.cm-fiche p{margin:0 0 10px;font-size:14px;line-height:1.5}.cm-liste{margin:8px 0 0;padding:0;list-style:none;display:grid;gap:6px}
  .cm-liste button{all:unset;box-sizing:border-box;width:100%;cursor:pointer;display:flex;justify-content:space-between;gap:10px;padding:9px 12px;border-radius:10px;background:rgba(255,255,255,.04);font-size:14px}.cm-liste button:hover{background:rgba(255,255,255,.09)}.cm-barre{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}.cm-barre button{all:unset;cursor:pointer;padding:7px 13px;border-radius:999px;background:rgba(255,255,255,.07);font-size:13px;font-weight:600}.cm-barre button[aria-pressed=true]{background:#2ED3B7;color:#04202A}.cm-barre button:focus-visible{outline:2px solid #fff}
  .cm .cm-plan{transition:transform .6s ease}.cm-relief .cm-plan{transform:translateY(120px) scaleY(.78)}.cm-col{opacity:0;transition:opacity .5s;pointer-events:none}.cm-relief .cm-col{opacity:1}.cm-relief .cm-paris{display:none}.cm-lieux{display:none;pointer-events:none}.cm-avec-lieux .cm-lieux{display:inline}@media(prefers-reduced-motion:reduce){.cm .cm-plan,.cm-col{transition:none}}.cm-liste span{opacity:.7;white-space:nowrap}</style>`;

/** Dessine la carte. options : prospecter(code, nom), ajouterZone(code, nom), zones (codes déjà choisis). */
export function dessinerCarteManques(boite, geo, donnees, { prospecter, ajouterZone, zones = [] } = {}) {
  const S = donnees?.secteurs || {}, lire = code => ({ c: 0, v: 0, cl: 0, n: 0, m: 0, ...(S[code] || {}) });
  const couleur = code => NIVEAUX[niveauSecteur(lire(code))][1], nom = code => (geo.departements[code] || geo.outremer[code]).n;
  const phrase = code => { const s = lire(code); return `${s.c ? pl(s.c, "Cleaner") + (s.c > 1 ? " inscrits" : " inscrit") : "Aucun Cleaner"}${s.v ? `, ${pl(s.v, "dossier")} validé${s.v > 1 ? "s" : ""}` : ""}, ${pl(s.n, "contact")}`; };
  const codes = Object.keys(geo.departements), manque = secteursEnManque(geo, S), metro = manque.filter(s => !s.outremer), om = manque.filter(s => s.outremer);
  const valides = Object.values(S).reduce((t, s) => t + (s.v || 0), 0);
  const maxi = Math.max(1, ...codes.map(c => lire(c).n));
  const chemins = (liste, focus) => liste.map(c => `<path data-code="${c}" d="${geo.departements[c].d}" fill="${couleur(c)}"${focus ? ` tabindex="0" role="button" aria-label="${esc(nom(c))} : ${esc(phrase(c))}"` : ` aria-hidden="true"`}></path>`).join("");
  boite.innerHTML = `<div class="cm">${STYLE}<h2>Carte des manques</h2>
    <p style="margin:0;opacity:.8">Où il faut trouver des Cleaners. Touchez un secteur pour le détail.</p>
    <div class="cm-chiffres"><div><b>${metro.length} sur ${codes.length}</b>départements de métropole sans Cleaner</div><div><b>${om.length} sur ${Object.keys(geo.outremer).length}</b>territoires d'outre-mer sans Cleaner</div><div><b>${nb(valides)}</b>dossiers validés</div></div>
    <div class="cm-legende">${Object.values(NIVEAUX).map(([l, c]) => `<span><i style="background:${c}"></i>${l}</span>`).join("")}</div>
    <div class="cm-barre"><button type="button" data-relief aria-pressed="false">Relief des contacts</button><button type="button" data-lieux aria-pressed="false">Lieux d'exception</button></div>
    <div class="cm-corps"><div><div class="cm-carte"><svg viewBox="${geo.vue.join(" ")}" role="group" aria-label="Départements de métropole">
        <g class="cm-plan"><path class="cm-halo" d="${codes.map(c => geo.departements[c].d).join("")}" aria-hidden="true"></path>${chemins(codes, true)}<g class="cm-lieux" aria-hidden="true">${(geo.lieux || []).map(([, , , x, y]) => `<circle cx="${x}" cy="${y}" r="5.5" fill="#fff" stroke="#04161A" stroke-width="2"></circle>`).join("")}</g></g>
        <g class="cm-col" aria-hidden="true">${codes.map(c => ({ c, n: lire(c).n, p: geo.departements[c].c })).filter(o => o.n).sort((a, b) => a.p[1] - b.p[1]).map(({ c, n, p: [x, y] }) => { const b = 120 + y * .78, h = n / maxi * 190;
          return `<line x1="${x}" x2="${x}" y1="${b.toFixed(1)}" y2="${(b - h).toFixed(1)}" stroke="${couleur(c)}" stroke-opacity=".28" stroke-width="11" stroke-linecap="round"></line><line x1="${x}" x2="${x}" y1="${b.toFixed(1)}" y2="${(b - h).toFixed(1)}" stroke="#EFFFFB" stroke-width="3" stroke-linecap="round"></line>`; }).join("")}</g></svg>
        <div class="cm-paris"><svg viewBox="${geo.paris.join(" ")}" aria-hidden="true" style="overflow:hidden">${chemins(["75", "77", "78", "91", "92", "93", "94", "95"])}</svg>Paris</div></div>
      <div class="cm-om">${Object.entries(geo.outremer).map(([c, g]) => `<button type="button" data-code="${c}" aria-label="${esc(g.n)} : ${esc(phrase(c))}"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="${g.d}" fill="${couleur(c)}" fill-opacity=".8" stroke="${couleur(c)}"></path></svg>${esc(g.n)}<small>${pl(lire(c).n, "contact")}</small></button>`).join("")}</div></div>
      <div><div class="cm-fiche" data-fiche aria-live="polite"></div><div class="cm-suite"><b>À prospecter en premier</b>
        <ul class="cm-liste">${[...metro.slice(0, 6), ...om.slice(0, 4)].map(s => `<li><button type="button" data-code="${s.code}"><b>${esc(s.nom)}</b><span>${pl(s.n, "contact")}${s.cl ? ` · ${pl(s.cl, "client")}` : ""}</span></button></li>`).join("")}</ul></div></div></div>
    <p class="pr-note">${inscriptionsPossibles(1, donnees || {}) === null ? "" : `Estimation au rythme constaté : ${pl(donnees.inscrits, "inscrit")} pour ${pl(donnees.contactes, "contact")} déjà faits. `}Cleaners et clients : en direct, dossiers incomplets compris. ${donnees?.origine === "sheet" ? `Contacts : relevé du Sheet de Vincent du ${esc(new Date(donnees.releve_le).toLocaleDateString("fr-FR"))}, remplacé tout seul dès la première synchronisation.` : "Contacts : espace Prospection, en direct."}${donnees?.sans_secteur ? ` ${pl(donnees.sans_secteur, "Cleaner")} sans code postal ${donnees.sans_secteur > 1 ? "ne sont pas placés" : "n'est pas placé"}.` : ""}</p></div>`;
  const choisir = code => {
    boite.querySelectorAll("[data-code]").forEach(x => x.classList.toggle("choisi", x.dataset.code === code));
    const ici = (geo.lieux || []).filter(l => l[2] === code).map(l => l[1]), est = texteEstimation(inscriptionsPossibles(lire(code).m, donnees || {}));
    const s = lire(code), f = boite.querySelector("[data-fiche]"), deja = zones.includes(code);
    f.innerHTML = `<h3>${esc(nom(code))} (${esc(code)})</h3><p>${esc(phrase(code))}, dont ${pl(s.m, "mobile")} à contacter${s.cl ? `<br>${pl(s.cl, "client")} déjà inscrit${s.cl > 1 ? "s" : ""}` : ""}${est ? `<br>Si vous contactez tous ces mobiles : <b>${est}</b>` : ""}${ici.length ? `<br>Lieux d'exception : ${esc(ici.join(", "))}` : ""}</p>
      <div class="pr-actions"><button type="button" class="pr-btn" data-aller>Voir ses contacts</button><button type="button" class="pr-btn gris" data-ajouter${deja ? " disabled" : ""}>${deja ? "Zone de départ" : "Ajouter aux zones de départ"}</button></div>`;
    f.querySelector("[data-aller]").onclick = () => prospecter?.(code, nom(code));
    f.querySelector("[data-ajouter]").onclick = () => { if (!deja) ajouterZone?.(code, nom(code)); };
  };
  for (const [attribut, classe] of [["data-relief", "cm-relief"], ["data-lieux", "cm-avec-lieux"]]) {
    const b = boite.querySelector(`[${attribut}]`);
    b.onclick = () => b.setAttribute("aria-pressed", String(boite.querySelector(".cm").classList.toggle(classe)));
  }
  boite.querySelectorAll("[data-code]").forEach(x => { x.addEventListener("click", () => choisir(x.dataset.code));
    if (x.tagName === "path") x.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choisir(x.dataset.code); } }); });
  if (manque[0] || codes[0]) choisir((metro[0] || manque[0] || { code: codes[0] }).code);
}
