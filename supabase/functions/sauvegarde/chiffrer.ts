// Chiffrement des copies de sauvegarde envoyées hors de Supabase (01/01/2027).
// Chiffrement « hybride » : une clé AES-256 neuve par fichier chiffre le contenu (AES-GCM, qui détecte aussi toute altération),
// et cette clé est elle-même chiffrée avec la clé PUBLIQUE de Cleaneroo (RSA-OAEP 4096, SHA-256).
// Seule la clé PRIVÉE, gardée hors ligne par les fondateurs (jamais sur Supabase, GitHub ni Google), permet de relire une copie :
// une fuite du Google Drive ne révèle donc aucune donnée. Outil de relecture : outils/restaurer_sauvegarde.py.
// Format : "CLNR1" | longueur de la clé chiffrée (2 octets) | clé chiffrée | nonce (12 octets) | contenu chiffré.

/** Clé publique (SPKI, base64). Publique par nature : elle ne permet que de chiffrer. Changée le 01/01/2027 au soir (l'ancienne clé privée a été exposée avant tout usage). */
export const CLE_PUBLIQUE = "MIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAwQBDZXlp3yG/j/p6PRAdjiPuDCD6r9t6IKMEWpllEX1MOfMqjgMPqyMC5exgukiCfZ7YzM8dGXa5kAchgsN8ce2qX8CaNy9U4dso3BD1WuoYdoBgIO17okGmEFnDDlSVGBsM8Btx1qEaPq0wDuhjVhaRtkHv/CkKqa7hM7/BrRdXRgtECPz535eHBcndsRa2P3ennZq9LvGSEVRgCoRE4YfhkQHzde+YNjZSHVDn66Y6YtsWQoxAKkHI8Sc5XBXal5qtLbNVsU6W4YCCkN6cv2LkzXqRo34V55y2yqSjVaBLK7eXmijNOPc9F0EuUFGiJCTqJ3ygndkwnypx4FBcrsbOyA4DEC9TC+ev8gWJ3n+LDpxXSAnUXgLgWkTtEbaDiHdJm1NjdeL99zjXpwi6xiSysqhARkvmGaeoGcffvzXERP4lbtnnFZjYXcGbLI6gjtlEs6EERlUXC26l3zG8nZgulT9h48hLR4f+kz2smpcZv2zpN1H03x0OHKRvnsUr0pM41H5bp/kp+oRJpDL6lyo8no4d2HV+4H4Ci0gyYXeweGMEni6tnslS6ZXtd3k5z7IQcT68y4SFBGUMjrwErYwntpjiTP5iCfbKVJwlXK1PWHqfcq1MOvbEhV9XIHG5q67nNUxRHDBDi3FekX5m35fYSBlou0yG+OwWVsxyp7cCAwEAAQ==";

const b64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export async function chiffrer(contenu: Uint8Array, clePublique = CLE_PUBLIQUE): Promise<Uint8Array> {
  const rsa = await crypto.subtle.importKey("spki", b64(clePublique), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
  const aes = crypto.getRandomValues(new Uint8Array(32));
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const cleAes = await crypto.subtle.importKey("raw", aes, "AES-GCM", false, ["encrypt"]);
  const chiffre = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, cleAes, contenu));
  const enveloppe = new Uint8Array(await crypto.subtle.encrypt({ name: "RSA-OAEP" }, rsa, aes));
  const sortie = new Uint8Array(5 + 2 + enveloppe.length + 12 + chiffre.length);
  sortie.set(new TextEncoder().encode("CLNR1"), 0);
  sortie[5] = enveloppe.length >> 8; sortie[6] = enveloppe.length & 255;
  sortie.set(enveloppe, 7);
  sortie.set(nonce, 7 + enveloppe.length);
  sortie.set(chiffre, 19 + enveloppe.length);
  return sortie;
}
