#!/usr/bin/env python3
"""Relire une copie chiffrée de sauvegarde Cleaneroo (Google Drive « Cleaneroo – Sauvegardes »).

Usage :
  python3 outils/restaurer_sauvegarde.py CLE_PRIVEE.pem fichier.clnr [dossier_de_sortie]

- Déchiffre le fichier avec la clé PRIVÉE (gardée hors ligne par les fondateurs, jamais sur Supabase, GitHub ni Google).
- Une copie de la base (base-AAAA-MM-JJ.clnr) est décompressée en JSON : tables (lignes), comptes (connexion),
  structure (plan de la base), puis un bilan est affiché (nombre de tables, de lignes, de comptes, de fonctions).
- Une copie de fichier (pièce, photo) est écrite telle quelle dans le dossier de sortie.
Toute altération du fichier est détectée (le déchiffrement échoue).
Besoin : pip install cryptography
"""
import gzip
import json
import os
import sys

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def dechiffrer(cle_privee, donnees: bytes) -> bytes:
    if donnees[:5] != b"CLNR1":
        raise ValueError("ce fichier n'est pas une copie chiffrée Cleaneroo")
    n = (donnees[5] << 8) | donnees[6]
    enveloppe, nonce, chiffre = donnees[7:7 + n], donnees[7 + n:19 + n], donnees[19 + n:]
    aes = cle_privee.decrypt(enveloppe, padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None))
    return AESGCM(aes).decrypt(nonce, chiffre, None)


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    with open(sys.argv[1], "rb") as f:
        cle = serialization.load_pem_private_key(f.read(), password=None)
    with open(sys.argv[2], "rb") as f:
        clair = dechiffrer(cle, f.read())
    sortie = sys.argv[3] if len(sys.argv) > 3 else "restauration"
    os.makedirs(sortie, exist_ok=True)
    nom = os.path.basename(sys.argv[2]).removesuffix(".clnr")
    if clair[:2] == b"\x1f\x8b":
        clair = gzip.decompress(clair)
    if nom.startswith("base-"):
        base = json.loads(clair)
        for partie in ("tables", "comptes", "structure"):
            with open(os.path.join(sortie, f"{partie}.json"), "w", encoding="utf-8") as f:
                json.dump(base.get(partie), f, ensure_ascii=False)
        tables = base.get("tables") or {}
        comptes = base.get("comptes") or {}
        structure = base.get("structure") or {}
        bilan = {
            "le": base.get("le"),
            "tables": len(tables),
            "lignes": sum(len(v) for v in tables.values()),
            "comptes": len(comptes.get("users") or []),
            "tables_dans_le_plan": len(structure.get("tables") or []),
            "fonctions": len(structure.get("fonctions") or []),
            "taches": len(structure.get("taches") or []),
            "echecs": base.get("echecs"),
        }
        with open(os.path.join(sortie, "bilan.json"), "w", encoding="utf-8") as f:
            json.dump(bilan, f, ensure_ascii=False, indent=1)
        print(json.dumps(bilan, ensure_ascii=False))
    else:
        with open(os.path.join(sortie, nom), "wb") as f:
            f.write(clair)
        print(json.dumps({"fichier": nom, "octets": len(clair)}))


if __name__ == "__main__":
    main()
