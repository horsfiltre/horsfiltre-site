// Une archive ZIP rangée sans compression. Le moteur pèse 37 Mo ainsi, 23 Mo compressé : Lambda en accepte 50 en envoi direct.
// Pourquoi pas scripts/zip.mjs : le résultat d'une compression change avec la version de zlib fournie par Node. Ici, le même contenu
// donne la même empreinte sur toutes les machines, et Terraform ne redéploie jamais pour rien.
import { crc32 } from 'node:zlib';

const DATE = (0 << 9) | (1 << 5) | 1, MODE = (0o100644 << 16) >>> 0; // 1er janvier 1980 ; lisible par Lambda
export const ranger = (entrees) => {
  const corps = [], table = []; let n = 0, t = 0;
  for (const { nom, contenu } of entrees) {
    const nomO = Buffer.from(nom, 'utf8'), commun = Buffer.alloc(26);
    commun.writeUInt16LE(20, 0); commun.writeUInt16LE(0x0800, 2); commun.writeUInt16LE(DATE, 8);
    commun.writeUInt32LE(crc32(contenu), 10); commun.writeUInt32LE(contenu.length, 14); commun.writeUInt32LE(contenu.length, 18); commun.writeUInt16LE(nomO.length, 22);
    const tete = Buffer.concat([Buffer.from('504b0304', 'hex'), commun]), fiche = Buffer.concat([Buffer.from('504b01021403', 'hex'), commun, Buffer.alloc(14)]);
    fiche.writeUInt32LE(MODE, 38); fiche.writeUInt32LE(n, 42);
    corps.push(tete, nomO, contenu); table.push(fiche, nomO); n += tete.length + nomO.length + contenu.length; t += fiche.length + nomO.length;
  }
  const fin = Buffer.alloc(22); fin.write('504b0506', 'hex'); fin.writeUInt16LE(entrees.length, 8); fin.writeUInt16LE(entrees.length, 10); fin.writeUInt32LE(t, 12); fin.writeUInt32LE(n, 16);
  return Buffer.concat([...corps, ...table, fin]);
};
