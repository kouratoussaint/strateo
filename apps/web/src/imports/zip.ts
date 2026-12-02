import { Inflate } from 'fflate';
import { ImportError, LIMITS } from './table';

/**
 * Lecture contrôlée d'une archive ZIP (classeurs XLSX, ADR-0052) : répertoire central lu et vérifié, entrées stockées
 * ou compressées (deflate) seulement, sans chiffrement ni ZIP64. La décompression avance par morceaux de 4 Ko et
 * s'arrête dès que le budget est dépassé : les tailles annoncées par l'archive ne sont jamais crues (« bombes zip »
 * qui annoncent 1 Ko et produisent des gigaoctets). Parité Android (lib/imports/zip.dart).
 */
export type ZipEntry = {
  readonly name: string;
  readonly method: number;
  readonly compressedSize: number;
  readonly dataOffset: number;
};

const u16 = (b: Uint8Array, o: number) => (b[o] as number) | ((b[o + 1] as number) << 8);
const u32 = (b: Uint8Array, o: number) => (u16(b, o) | (u16(b, o + 2) << 16)) >>> 0;

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

/** Entrées de l'archive, dans l'ordre du répertoire central. */
export function listZip(bytes: Uint8Array): ZipEntry[] {
  // Fin du répertoire central : 22 octets, suivis d'un commentaire de 65 535 octets au plus.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (u32(bytes, i) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ImportError('malformed');
  const count = u16(bytes, eocd + 10);
  const size = u32(bytes, eocd + 12);
  const start = u32(bytes, eocd + 16);
  if (count === 0xffff || size === 0xffffffff || start === 0xffffffff) throw new ImportError('malformed', 'ZIP64 non pris en charge');
  if (count > LIMITS.maxZipEntries) throw new ImportError('malformed', 'archive trop fragmentée');
  if (start + size > eocd) throw new ImportError('malformed');
  const entries: ZipEntry[] = [];
  let p = start;
  for (let n = 0; n < count; n++) {
    if (p + 46 > eocd || u32(bytes, p) !== CENTRAL) throw new ImportError('malformed');
    const flags = u16(bytes, p + 8);
    const method = u16(bytes, p + 10);
    const compressedSize = u32(bytes, p + 20);
    const nameLength = u16(bytes, p + 28);
    const extraLength = u16(bytes, p + 30);
    const commentLength = u16(bytes, p + 32);
    const local = u32(bytes, p + 42);
    if (p + 46 + nameLength > eocd) throw new ImportError('malformed');
    const name = new TextDecoder('utf-8').decode(bytes.subarray(p + 46, p + 46 + nameLength));
    p += 46 + nameLength + extraLength + commentLength;
    if ((flags & 1) !== 0) throw new ImportError('unsupported', 'archive chiffrée');
    if (compressedSize === 0xffffffff || local === 0xffffffff) throw new ImportError('malformed', 'ZIP64 non pris en charge');
    if (local + 30 > bytes.length || u32(bytes, local) !== LOCAL) throw new ImportError('malformed');
    const dataOffset = local + 30 + u16(bytes, local + 26) + u16(bytes, local + 28);
    if (dataOffset + compressedSize > bytes.length) throw new ImportError('malformed');
    entries.push({ name, method, compressedSize, dataOffset });
  }
  return entries;
}

/** Budget de décompression partagé par les entrées lues (octets restants). */
export type InflateBudget = { left: number };

/** Contenu d'une entrée ; `too_large` dès que la sortie dépasse le budget restant. */
export function inflateEntry(bytes: Uint8Array, entry: ZipEntry, budget: InflateBudget): Uint8Array {
  const data = bytes.subarray(entry.dataOffset, entry.dataOffset + entry.compressedSize);
  if (entry.method === 0) {
    if (data.length > budget.left) throw new ImportError('too_large', 'contenu décompressé trop volumineux');
    budget.left -= data.length;
    return data.slice();
  }
  if (entry.method !== 8) throw new ImportError('unsupported', 'méthode de compression non prise en charge');
  const chunks: Uint8Array[] = [];
  let size = 0;
  const inflate = new Inflate((chunk) => {
    size += chunk.length;
    if (size > budget.left) throw new ImportError('too_large', 'contenu décompressé trop volumineux');
    chunks.push(chunk.slice());
  });
  try {
    if (data.length === 0) inflate.push(new Uint8Array(0), true);
    for (let i = 0; i < data.length; i += 4096) inflate.push(data.subarray(i, Math.min(data.length, i + 4096)), i + 4096 >= data.length);
  } catch (e) {
    if (e instanceof ImportError) throw e;
    throw new ImportError('malformed');
  }
  budget.left -= size;
  const out = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}
