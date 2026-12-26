// Atelier d'affiches (26/12/2026) : visuels de recrutement dessinés sur l'appareil (canvas), gratuits et sans service extérieur.
// Utilisé par le back-office (Recrutement) et par la page Ambassadeur (affiche personnelle avec QR code).
// Photos : en-têtes des territoires (assets/img/outre-mer) et logo officiel, inchangés.
import { matriceQR } from "./qr.js";

export const FORMATS = { post: [1080, 1350, "Publication (4:5)"], story: [1080, 1920, "Story (9:16)"], carre: [1080, 1080, "Carré (1:1)"] };
const IMG = "/assets/img/";
/** Photo et couleurs : or pour Saint-Barthélemy (offre premium), couleurs de la charte ailleurs. */
export const styleAffiche = id => id === "saint-barthelemy" ? { fond: "#0B1014", a: "#F5C451", b: "#F8E3A8" } : { fond: "#071A17", a: "#04BEE5", b: "#1AD934" };
export const photoTerritoire = id => ["guadeloupe", "martinique", "guyane", "reunion", "mayotte", "saint-martin", "saint-barthelemy"].includes(id)
  ? `${IMG}outre-mer/en-tete-${id}.webp` : `${IMG}rubriques/cleaner-home.webp`;

const images = new Map();
function image(src) {
  if (!images.has(src)) images.set(src, new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { images.delete(src); ko(new Error("image")); }; i.src = src; }));
  return images.get(src);
}
/** Découpe un texte en lignes qui tiennent dans `largeur` (mesure fournie). */
export function lignes(texte, largeur, mesurer) {
  const r = []; let l = "";
  for (const mot of String(texte).split(/\s+/).filter(Boolean)) { const essai = l ? `${l} ${mot}` : mot; if (l && mesurer(essai) > largeur) { r.push(l); l = mot; } else l = essai; }
  if (l) r.push(l); return r;
}

/** Dessine l'affiche dans `toile`. o : { id, format, surtitre, titre, nom, atouts: [], adresse, compte, mention, lien (QR), recommande } */
export async function dessinerAffiche(toile, o) {
  const [L, H] = FORMATS[o.format] || FORMATS.post, S = styleAffiche(o.id);
  try { await Promise.all([400, 600, 800].map(g => document.fonts.load(`${g} 40px "Plus Jakarta Sans"`))); } catch { /* police de secours */ }
  const [photo, logo] = await Promise.all([image(photoTerritoire(o.id)), image(`${IMG}logo-allonge.png`)]);
  toile.width = L; toile.height = H;
  const c = toile.getContext("2d"), police = (g, t) => `${g} ${t}px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif`, M = 56;
  c.fillStyle = S.fond; c.fillRect(0, 0, L, H);
  // Tout le bloc du bas est mesuré d'abord : la photo prend la place qui reste, rien ne se chevauche.
  const lq = o.lien ? 230 : 0, largeur = L - 2 * M, haut = o.format === "story" ? 1.12 : o.format === "carre" ? .82 : 1;
  const tTitre = Math.round(88 * haut), tPuce = 28, tSur = 30;
  c.font = police(800, tTitre);
  const lt = lignes(o.titre, largeur, t => c.measureText(t).width);
  let tNom = tTitre; c.font = police(800, tNom);
  while (c.measureText(o.nom).width > largeur && tNom > 44) { tNom -= 4; c.font = police(800, tNom); }
  c.font = police(600, tPuce);
  const rangs = [[]]; let x = 0;
  for (const a of o.atouts || []) { const w = c.measureText(a).width + 48; if (x + w > largeur && rangs.at(-1).length) { rangs.push([]); x = 0; } rangs.at(-1).push([a, w]); x += w + 12; }
  const hPied = Math.max(lq, 96), marge = o.format === "story" ? 210 : 52;   // story : zone sûre au-dessus des boutons des applis
  const hBloc = tSur + 22 + (lt.length * tTitre + tNom) * 1.1 + 22 + rangs.length * 66 + 22 + hPied, y0 = H - marge - hBloc;
  const hPhoto = Math.min(H, y0 + 150), e = Math.max(L / photo.width, hPhoto / photo.height), pl = photo.width * e, ph = photo.height * e;
  c.save(); c.beginPath(); c.rect(0, 0, L, hPhoto); c.clip(); c.drawImage(photo, (L - pl) / 2, -Math.min(ph - hPhoto, ph * .06), pl, ph); c.restore();
  const v = c.createLinearGradient(0, 0, 0, hPhoto); const nuit = a => S.fond + Math.round(a * 255).toString(16).padStart(2, "0");
  v.addColorStop(0, nuit(.9)); v.addColorStop(Math.min(.3, 230 / hPhoto), nuit(0)); v.addColorStop(Math.max(.35, (y0 - 170) / hPhoto), nuit(0)); v.addColorStop(Math.min(.99, y0 / hPhoto), nuit(.88)); v.addColorStop(1, nuit(1));
  c.fillStyle = v; c.fillRect(0, 0, L, hPhoto + 1);
  const hl = 84, wl = logo.width * hl / logo.height, yl = o.format === "story" ? 150 : 44;
  c.drawImage(logo, L - M - wl, yl, wl, hl);
  const deg = (x1, x2) => { const g = c.createLinearGradient(x1, 0, x2, 0); g.addColorStop(0, S.a); g.addColorStop(1, S.b); return g; };
  c.textBaseline = "top"; c.textAlign = "left"; let y = y0;
  c.font = police(700, tSur); c.fillStyle = o.id === "saint-barthelemy" ? S.b : "#5BE59A"; c.fillText(o.surtitre || "", M, y); y += tSur + 22;
  c.fillStyle = "#fff"; c.font = police(800, tTitre); for (const l of lt) { c.fillText(l, M, y); y += tTitre * 1.1; }
  c.font = police(800, tNom); c.fillStyle = deg(M, M + c.measureText(o.nom).width); c.fillText(o.nom, M, y); y += tNom * 1.1 + 22;
  c.font = police(600, tPuce); c.lineWidth = 2;
  for (const r of rangs) { let px = M; for (const [a, w] of r) { c.strokeStyle = S.b + "99"; c.beginPath(); c.roundRect(px, y, w, 54, 27); c.stroke(); c.fillStyle = "#fff"; c.fillText(a, px + 24, y + 12); px += w + 12; } y += 66; }
  y += 22;
  if (o.lien) {
    const q = matriceQR(o.lien);
    if (q) { const n = q.length + 4, pas = Math.floor(lq / n), t = pas * n, qx = L - M - t; c.fillStyle = "#fff"; c.beginPath(); c.roundRect(qx, y, t, t, 14); c.fill();
      c.fillStyle = "#000"; q.forEach((l, i) => l.forEach((p, j) => { if (p) c.fillRect(qx + (j + 2) * pas, y + (i + 2) * pas, pas, pas); })); }
  }
  c.font = police(800, 38); const wa = c.measureText(o.adresse).width + 76, yb = y + (o.lien ? 14 : 8);
  c.fillStyle = deg(M, M + wa); c.beginPath(); c.roundRect(M, yb, wa, 82, 41); c.fill(); c.fillStyle = "#06201B"; c.fillText(o.adresse, M + 38, yb + 20);
  c.fillStyle = "#fff";
  if (o.lien) { c.font = police(700, 30); c.fillText(o.recommande || o.compte || "", M, yb + 104); c.font = police(500, 26); c.globalAlpha = .85; c.fillText(o.mention || "", M, yb + 146); c.globalAlpha = 1; }
  else { c.textAlign = "right"; c.font = police(800, 36); c.fillText(o.compte || "", L - M, yb); c.font = police(500, 26); c.globalAlpha = .85; c.fillText(o.mention || "", L - M, yb + 48); c.globalAlpha = 1; }
  return toile;
}

export const enFichier = (toile, nom) => new Promise((ok, ko) => toile.toBlob(b => b ? ok(new File([b], nom, { type: "image/jpeg" })) : ko(new Error("image")), "image/jpeg", .92));
export function telecharger(fichier) { const a = document.createElement("a"), u = URL.createObjectURL(fichier); a.href = u; a.download = fichier.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
/** Partage natif du téléphone (image + texte). Renvoie "partage", "annule" ou "indisponible". */
export async function partager(fichier, texte) {
  if (!navigator.canShare?.({ files: [fichier] })) return "indisponible";
  try { await navigator.share({ files: [fichier], text: texte }); return "partage"; } catch (e) { return e?.name === "AbortError" ? "annule" : "indisponible"; }
}
