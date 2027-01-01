// Chiffrement des copies de sauvegarde envoyées hors de Supabase (01/01/2027).
// Chiffrement « hybride » : une clé AES-256 neuve par fichier chiffre le contenu (AES-GCM, qui détecte aussi toute altération),
// et cette clé est elle-même chiffrée avec la clé PUBLIQUE de Cleaneroo (RSA-OAEP 4096, SHA-256).
// Seule la clé PRIVÉE, gardée hors ligne par les fondateurs (jamais sur Supabase, GitHub ni Google), permet de relire une copie :
// une fuite du Google Drive ne révèle donc aucune donnée. Outil de relecture : outils/restaurer_sauvegarde.py.
// Format : "CLNR1" | longueur de la clé chiffrée (2 octets) | clé chiffrée | nonce (12 octets) | contenu chiffré.

/** Clé publique (SPKI, base64). Publique par nature : elle ne permet que de chiffrer. */
export const CLE_PUBLIQUE = "MIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEA8wjiPJhkQKbNrrf8w7mhlTy4Wj19904285QhaoF4WcJX7mfRT2Pn2pr/2MwE2YGD9qi3qN4bPq+xAUKYvcCA5u1Uvf0xVhgAqMzm5OrpiaZn/g7FDRxWHqWikBkQpbSdrZ7L3TwCcV8OHRyV/CGvLUbqRKa34jUAUw+W/DsOjCo+suQObAHqdm24QodVDrss4FpPiLmTbVKiUDTE9oPJMVTsl/WhJSidLs6hwcHW401AtgC2qIWNgPKddN+vcPHcz1JUPq9kLl1i0VQ+S1FlcZjLzGQNOX/2SYVnfCehj8Z8P8Y5prfH+bFBJGjTgWcL8Ek4qxxZG4176q+IgQXmHhhOFRSabXz1YGWZgVWxO4zGca+xiRDLf7WrDBardbVhy/WMaU6nodblHLyLwVMMYvmaLylDucD9cBUS+O16yvmFsRMROx5XtlB9n3cSe3CfPtgQgsbnXfGQVo+ovhWOYVmhRV4xUMA5imFbS6eqcMkPUFXMS6zJsIvDfqHEsVwThpwr2CgkBB4BBnWfVst58NinwrrZinp2YBSJvQiXeCDrz0LJZUgRkAWjNvpp2U4xoB/P09xWyNHsn+8Lfv8NJ/YKGk91W0PStQ6Blbp4BQiClnWXJ7uMXT1crilwo4n3i7Ie6GJd8tjt5zKs3G971zhVCLGKXrFirNPA47sdD6UCAwEAAQ==";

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
