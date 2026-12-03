// QR code (norme ISO/IEC 18004), mode octets, correction M, versions 1 à 10 : écrit pour Cleaneroo (03/12/2026),
// sans bibliothèque ni service extérieur. Sert à la carte de chambre des hôtels (le client scanne, sans compte).

const EC_M = [ // [octets de correction par bloc, blocs groupe 1, octets de données par bloc g1, blocs g2, octets g2]
  null, [10, 1, 16, 0, 0], [16, 1, 28, 0, 0], [26, 1, 44, 0, 0], [18, 2, 32, 0, 0], [24, 2, 43, 0, 0],
  [16, 4, 27, 0, 0], [18, 4, 31, 0, 0], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44]];
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

// Corps de Galois GF(256), polynôme 0x11D
const EXP = new Array(512), LOG = new Array(256);
{ let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; }
const mul = (a, b) => (a && b) ? EXP[LOG[a] + LOG[b]] : 0;
function generateur(n) { let g = [1]; for (let i = 0; i < n; i++) { const r = new Array(g.length + 1).fill(0); g.forEach((c, j) => { r[j] ^= c; r[j + 1] ^= mul(c, EXP[i]); }); g = r; } return g; }
function reedSolomon(donnees, n) {
  const g = generateur(n), r = [...donnees, ...new Array(n).fill(0)];
  for (let i = 0; i < donnees.length; i++) { const c = r[i]; if (c) g.forEach((x, j) => { r[i + j] ^= mul(x, c); }); }
  return r.slice(donnees.length);
}

/** Matrice du QR code (true = module noir) pour un texte ; null s'il est trop long (plus de 213 octets). */
export function matriceQR(texte, masqueForce = null) {
  const octets = [...new TextEncoder().encode(texte)];
  let v = 1; for (; v <= 10; v++) { const e = EC_M[v], cap = e[1] * e[2] + e[3] * e[4]; if (octets.length + (v < 10 ? 2 : 3) <= cap) break; }
  if (v > 10) return null;
  const [nec, b1, d1, b2, d2] = EC_M[v], cap = b1 * d1 + b2 * d2;
  // Flux de bits : mode octets (0100), longueur, données, terminaison, remplissage
  const bits = []; const ajouter = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  ajouter(4, 4); ajouter(octets.length, v < 10 ? 8 : 16); octets.forEach(o => ajouter(o, 8));
  ajouter(0, Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const mots = []; for (let i = 0; i < bits.length; i += 8) mots.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  for (let p = 0; mots.length < cap; p++) mots.push(p % 2 ? 0x11 : 0xec);
  // Blocs, correction, entrelacement
  const blocs = []; let k = 0;
  for (let i = 0; i < b1; i++) { blocs.push(mots.slice(k, k + d1)); k += d1; }
  for (let i = 0; i < b2; i++) { blocs.push(mots.slice(k, k + d2)); k += d2; }
  const ecs = blocs.map(b => reedSolomon(b, nec));
  const final = [];
  for (let i = 0; i < Math.max(d1, d2); i++) blocs.forEach(b => { if (i < b.length) final.push(b[i]); });
  for (let i = 0; i < nec; i++) ecs.forEach(e => final.push(e[i]));
  const taille = 17 + 4 * v;
  const m = Array.from({ length: taille }, () => new Array(taille).fill(null));
  const res = Array.from({ length: taille }, () => new Array(taille).fill(false));   // modules de fonction
  const poser = (r, c, noir) => { m[r][c] = noir; res[r][c] = true; };
  const reperes = (r0, c0) => { for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) { const rr = r0 + r, cc = c0 + c; if (rr < 0 || cc < 0 || rr >= taille || cc >= taille) continue;
    poser(rr, cc, r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4))); } };
  reperes(0, 0); reperes(0, taille - 7); reperes(taille - 7, 0);
  for (let i = 8; i < taille - 8; i++) { poser(6, i, i % 2 === 0); poser(i, 6, i % 2 === 0); }
  const al = ALIGN[v];
  const nA = al.length; al.forEach((r, i) => al.forEach((c, j) => { if ((i === 0 && j === 0) || (i === 0 && j === nA - 1) || (i === nA - 1 && j === 0)) return; for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) poser(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1); }));
  poser(taille - 8, 8, true);   // module noir
  for (let i = 0; i < 9; i++) { if (!res[8][i]) res[8][i] = true; if (!res[i][8]) res[i][8] = true; }
  for (let i = 0; i < 8; i++) { res[8][taille - 1 - i] = true; res[taille - 1 - i][8] = true; }
  if (v >= 7) for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { res[i][taille - 11 + j] = true; res[taille - 11 + j][i] = true; }
  // Placement en zigzag
  const flux = []; final.forEach(o => { for (let i = 7; i >= 0; i--) flux.push((o >> i) & 1); });
  let idx = 0, haut = true;
  for (let c = taille - 1; c > 0; c -= 2) {
    if (c === 6) c = 5;
    for (let i = 0; i < taille; i++) { const r = haut ? taille - 1 - i : i;
      for (let d = 0; d < 2; d++) { const cc = c - d; if (res[r][cc]) continue; m[r][cc] = idx < flux.length ? flux[idx] === 1 : false; idx++; } }
    haut = !haut;
  }
  const MASQUES = [(r, c) => (r + c) % 2 === 0, r => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => (r * c) % 2 + (r * c) % 3 === 0,
    (r, c) => ((r * c) % 2 + (r * c) % 3) % 2 === 0, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2 === 0];
  const formatBits = masque => { const d = (0b00 << 3) | masque; let b = d << 10; for (let i = 14; i >= 10; i--) if ((b >> i) & 1) b ^= 0x537 << (i - 10); return ((d << 10) | b) ^ 0x5412; };
  const versionBits = () => { let b = v << 12; for (let i = 17; i >= 12; i--) if ((b >> i) & 1) b ^= 0x1f25 << (i - 12); return (v << 12) | b; };
  const construire = masque => {
    const q = m.map((ligne, r) => ligne.map((x, c) => res[r][c] ? x : (x !== MASQUES[masque](r, c))));
    const f = formatBits(masque);
    const bit = i => ((f >> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) q[i][8] = bit(i);
    q[7][8] = bit(6); q[8][8] = bit(7); q[8][7] = bit(8);
    for (let i = 9; i < 15; i++) q[8][14 - i] = bit(i);
    for (let i = 0; i < 8; i++) q[8][taille - 1 - i] = bit(i);
    for (let i = 8; i < 15; i++) q[taille - 15 + i][8] = bit(i);
    q[taille - 8][8] = true;
    if (v >= 7) { const vb = versionBits(); for (let i = 0; i < 18; i++) { const bit = ((vb >> i) & 1) === 1, a = Math.floor(i / 3), b = i % 3; q[a][taille - 11 + b] = bit; q[taille - 11 + b][a] = bit; } }
    return q;
  };
  const penalite = q => { let p = 0; const n = taille;
    for (let r = 0; r < n; r++) for (const sens of [0, 1]) { let suite = 1; for (let c = 1; c < n; c++) { const a = sens ? q[c][r] : q[r][c], b = sens ? q[c - 1][r] : q[r][c - 1];
      if (a === b) { suite++; if (c === n - 1 && suite >= 5) p += suite - 2; } else { if (suite >= 5) p += suite - 2; suite = 1; } } }
    for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) if (q[r][c] === q[r + 1][c] && q[r][c] === q[r][c + 1] && q[r][c] === q[r + 1][c + 1]) p += 3;
    const motifs = ["10111010000", "00001011101"];
    for (let r = 0; r < n; r++) { const ligne = q[r].map(x => x ? 1 : 0).join(""), col = q.map(l => l[r] ? 1 : 0).join("");
      motifs.forEach(mo => { for (const t of [ligne, col]) { let i = t.indexOf(mo); while (i >= 0) { p += 40; i = t.indexOf(mo, i + 1); } } }); }
    const noirs = q.flat().filter(Boolean).length; p += Math.floor(Math.abs(noirs * 20 - n * n * 10) / (n * n)) * 10; return p; };
  if (masqueForce !== null) return construire(masqueForce);
  let meilleur = null, pmin = Infinity;
  for (let k2 = 0; k2 < 8; k2++) { const q = construire(k2), p = penalite(q); if (p < pmin) { pmin = p; meilleur = q; } }
  return meilleur;
}

/** QR code en SVG (marge de 4 modules). */
export function qrSvg(texte, taille = 160) {
  const q = matriceQR(texte); if (!q) return "";
  const n = q.length, t = n + 8;
  let d = ""; q.forEach((l, r) => l.forEach((x, c) => { if (x) d += `M${c + 4} ${r + 4}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}" width="${taille}" height="${taille}" shape-rendering="crispEdges" role="img" aria-label="QR"><rect width="${t}" height="${t}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
