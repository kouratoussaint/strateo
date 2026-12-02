import { Inflate, Unzlib } from 'fflate';
import { glyphToUnicode, namedTable, standardTable, winAnsiTable, type EncodingTable } from './pdf-encodings';

/**
 * Lecture du texte d'un PDF textuel sur l'appareil (ADR-0036) : aucun envoi, aucune exécution (JavaScript, formulaires,
 * liens et pièces jointes ignorés). Lecteur minimal : objets (y compris flux d'objets), arbre des pages, flux de contenu
 * (Flate, ASCIIHex, ASCII85), polices simples et composites (tables ToUnicode, encodages standard, Differences).
 * Le texte extrait est une donnée à vérifier par l'utilisateur, jamais une instruction.
 * Parité stricte avec apps/android/lib/imports/pdf.dart (mêmes jeux d'essai dans tests/fixtures/imports/pdf).
 */

export const PDF_LIMITS = {
  maxBytes: 10 * 1024 * 1024,
  maxPages: 200,
  maxObjects: 100_000,
  /** Taille décompressée d'un flux, puis de l'ensemble des flux (« bombes » de compression refusées). */
  maxStreamBytes: 20 * 1024 * 1024,
  maxInflatedBytes: 60 * 1024 * 1024,
  maxChars: 200_000,
  maxFormDepth: 4,
  maxNesting: 64,
} as const;

export type PdfErrorKind = 'too_large' | 'not_pdf' | 'encrypted' | 'no_text' | 'no_image' | 'unreadable' | 'too_many_pages' | 'malformed';

export class PdfError extends Error {
  constructor(readonly kind: PdfErrorKind) {
    super(kind);
  }
}

export const PDF_ERROR_MESSAGES: Readonly<Record<PdfErrorKind, string>> = {
  too_large: 'PDF trop volumineux : 10 Mo au maximum (contenu décompressé limité).',
  not_pdf: 'Ce fichier n’est pas un PDF.',
  encrypted: 'Ce PDF est protégé : enregistrez-en une copie sans protection ou saisissez le texte.',
  no_text: 'Aucun texte dans ce PDF (document scanné ou composé d’images) : utilisez des captures ou saisissez le texte.',
  no_image:
    'Aucun texte dans ce PDF, et ses pages n’ont pas pu être lues comme images (compression non prise en charge) : utilisez des captures ou saisissez le texte.',
  unreadable: 'Le texte de ce PDF n’a pas pu être décodé (polices sans correspondance de caractères) : saisissez le texte.',
  too_many_pages: 'Trop de pages : 200 au maximum.',
  malformed: 'Le PDF est illisible ou endommagé.',
};

/** Paragraphe extrait, dans l'ordre du fichier. */
export type PdfBlock = { readonly page: number; readonly text: string };

export type PdfText = {
  readonly pages: number;
  readonly blocks: readonly PdfBlock[];
  /** Une partie du texte n'a pas pu être décodée (police, filtre ou contenu non pris en charge). */
  readonly incomplete: boolean;
  /** Texte tronqué à PDF_LIMITS.maxChars caractères. */
  readonly truncated: boolean;
};

// ---------------------------------------------------------------------------------------------------------------------
// Objets PDF

type PName = { readonly k: 'name'; readonly v: string };
type PStr = { readonly k: 'str'; readonly v: Uint8Array };
type PRef = { readonly k: 'ref'; readonly n: number };
type PDict = { readonly k: 'dict'; readonly v: Map<string, PObj> };
type PStream = {
  readonly k: 'stream';
  readonly dict: PDict;
  readonly raw: Uint8Array;
};
type PObj = null | boolean | number | PName | PStr | PRef | PDict | PStream | PObj[];
type POp = { readonly k: 'op'; readonly v: string };
type PMark = { readonly k: 'open' | 'close' | 'dopen' | 'dclose' };
type Tok = PObj | POp | PMark;

const OPEN: PMark = { k: 'open' };
const CLOSE: PMark = { k: 'close' };
const DOPEN: PMark = { k: 'dopen' };
const DCLOSE: PMark = { k: 'dclose' };

const isObject = (o: unknown): o is { k: string } => typeof o === 'object' && o !== null && !Array.isArray(o);
const isOp = (t: Tok | undefined, v?: string): t is POp => isObject(t) && t.k === 'op' && (v === undefined || (t as POp).v === v);
const isName = (t: unknown): t is PName => isObject(t) && t.k === 'name';
const isStr = (t: unknown): t is PStr => isObject(t) && t.k === 'str';
const isRef = (t: unknown): t is PRef => isObject(t) && t.k === 'ref';
const isDict = (t: unknown): t is PDict => isObject(t) && t.k === 'dict';
const isStream = (t: unknown): t is PStream => isObject(t) && t.k === 'stream';

const malformed = () => new PdfError('malformed');

function latin1(b: Uint8Array, start = 0, end = b.length): string {
  let out = '';
  for (let i = start; i < end; i += 8192) out += String.fromCharCode(...b.subarray(i, Math.min(end, i + 8192)));
  return out;
}

const isWs = (c: number) => c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09 || c === 0x0c || c === 0x00;
const isDelim = (c: number) =>
  c === 0x28 || c === 0x29 || c === 0x3c || c === 0x3e || c === 0x5b || c === 0x5d || c === 0x7b || c === 0x7d || c === 0x2f || c === 0x25;
const isRegular = (c: number) => !isWs(c) && !isDelim(c);

function hexVal(c: number): number {
  if (c >= 0x30 && c <= 0x39) return c - 0x30;
  if (c >= 0x41 && c <= 0x46) return c - 0x37;
  if (c >= 0x61 && c <= 0x66) return c - 0x57;
  return -1;
}

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;
const NUMERIC_GARBAGE = /^[+\-.\d]+$/;

class Lexer {
  p: number;

  constructor(
    readonly b: Uint8Array,
    start = 0,
    readonly end = b.length,
  ) {
    this.p = start;
  }

  skipWs(): void {
    const { b, end } = this;
    while (this.p < end) {
      const c = b[this.p] as number;
      if (isWs(c)) this.p++;
      else if (c === 0x25) {
        while (this.p < end && b[this.p] !== 0x0a && b[this.p] !== 0x0d) this.p++;
      } else break;
    }
  }

  token(): Tok | undefined {
    const b = this.b;
    for (;;) {
      this.skipWs();
      if (this.p >= this.end) return undefined;
      const c = b[this.p] as number;
      if (c === 0x5b) {
        this.p++;
        return OPEN;
      }
      if (c === 0x5d) {
        this.p++;
        return CLOSE;
      }
      if (c === 0x3c) {
        if (this.p + 1 < this.end && b[this.p + 1] === 0x3c) {
          this.p += 2;
          return DOPEN;
        }
        return this.hexString();
      }
      if (c === 0x3e) {
        if (this.p + 1 < this.end && b[this.p + 1] === 0x3e) {
          this.p += 2;
          return DCLOSE;
        }
        this.p++;
        continue;
      }
      if (c === 0x28) return this.literal();
      if (c === 0x2f) return this.name();
      if (c === 0x29 || c === 0x7b || c === 0x7d) {
        this.p++;
        continue;
      }
      const s = this.p;
      while (this.p < this.end && isRegular(b[this.p] as number)) this.p++;
      const word = latin1(b, s, this.p);
      if (NUMBER.test(word)) return Number(word.endsWith('.') ? word.slice(0, -1) : word);
      if (NUMERIC_GARBAGE.test(word)) return 0;
      if (word === 'true') return true;
      if (word === 'false') return false;
      if (word === 'null') return null;
      return { k: 'op', v: word };
    }
  }

  private literal(): PStr {
    const { b, end } = this;
    let p = this.p + 1;
    let depth = 1;
    const out: number[] = [];
    while (p < end) {
      const c = b[p++] as number;
      if (c === 0x5c) {
        if (p >= end) break;
        const e = b[p++] as number;
        if (e === 0x6e) out.push(0x0a);
        else if (e === 0x72) out.push(0x0d);
        else if (e === 0x74) out.push(0x09);
        else if (e === 0x62) out.push(0x08);
        else if (e === 0x66) out.push(0x0c);
        else if (e === 0x0d) {
          if (p < end && b[p] === 0x0a) p++;
        } else if (e === 0x0a) {
          // continuation de ligne
        } else if (e >= 0x30 && e <= 0x37) {
          let v = e - 0x30;
          for (let k = 0; k < 2 && p < end && (b[p] as number) >= 0x30 && (b[p] as number) <= 0x37; k++) v = v * 8 + ((b[p++] as number) - 0x30);
          out.push(v & 0xff);
        } else out.push(e);
      } else if (c === 0x28) {
        depth++;
        out.push(c);
      } else if (c === 0x29) {
        depth--;
        if (depth === 0) break;
        out.push(c);
      } else if (c === 0x0d) {
        if (p < end && b[p] === 0x0a) p++;
        out.push(0x0a);
      } else out.push(c);
    }
    this.p = p;
    return { k: 'str', v: Uint8Array.from(out) };
  }

  private hexString(): PStr {
    const { b, end } = this;
    let p = this.p + 1;
    const out: number[] = [];
    let hi = -1;
    while (p < end) {
      const c = b[p++] as number;
      if (c === 0x3e) break;
      const v = hexVal(c);
      if (v < 0) continue;
      if (hi < 0) hi = v;
      else {
        out.push(hi * 16 + v);
        hi = -1;
      }
    }
    if (hi >= 0) out.push(hi * 16);
    this.p = p;
    return { k: 'str', v: Uint8Array.from(out) };
  }

  private name(): PName {
    const { b, end } = this;
    let p = this.p + 1;
    const out: number[] = [];
    while (p < end && isRegular(b[p] as number)) {
      const c = b[p++] as number;
      if (c === 0x23 && p + 1 < end && hexVal(b[p] as number) >= 0 && hexVal(b[p + 1] as number) >= 0) {
        out.push(hexVal(b[p] as number) * 16 + hexVal(b[p + 1] as number));
        p += 2;
      } else out.push(c);
    }
    this.p = p;
    return { k: 'name', v: latin1(Uint8Array.from(out)) };
  }

  /** Objet complet à partir d'un jeton déjà lu ; un opérateur isolé est renvoyé tel quel. */
  value(t: Tok | undefined, depth = 0): PObj | POp {
    if (depth > PDF_LIMITS.maxNesting) throw malformed();
    if (t === undefined) throw malformed();
    if (typeof t === 'number') {
      if (Number.isInteger(t) && t >= 0) {
        const save = this.p;
        const t2 = this.token();
        if (typeof t2 === 'number' && Number.isInteger(t2) && t2 >= 0 && isOp(this.token(), 'R')) return { k: 'ref', n: t };
        this.p = save;
      }
      return t;
    }
    if (t === OPEN) {
      const arr: PObj[] = [];
      for (;;) {
        const n = this.token();
        if (n === undefined) throw malformed();
        if (n === CLOSE) return arr;
        if (n === DCLOSE) continue;
        const v = this.value(n, depth + 1);
        if (!isOp(v)) arr.push(v);
      }
    }
    if (t === DOPEN) {
      const m = new Map<string, PObj>();
      for (;;) {
        const kt = this.token();
        if (kt === undefined) throw malformed();
        if (kt === DCLOSE) return { k: 'dict', v: m };
        if (!isName(kt)) continue;
        const vt = this.token();
        if (vt === undefined) throw malformed();
        if (vt === DCLOSE) {
          m.set(kt.v, null);
          return { k: 'dict', v: m };
        }
        const v = this.value(vt, depth + 1);
        m.set(kt.v, isOp(v) ? null : v);
      }
    }
    if (t === CLOSE || t === DCLOSE) return null;
    return t as PObj | POp;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Décompression contrôlée

class Budget {
  total = 0;

  add(n: number): void {
    this.total += n;
    if (this.total > PDF_LIMITS.maxInflatedBytes) throw new PdfError('too_large');
  }
}

function concat(chunks: Uint8Array[], size: number): Uint8Array {
  const out = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

function inflate(data: Uint8Array, budget: Budget): Uint8Array {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const onData = (c: Uint8Array) => {
    size += c.length;
    if (size > PDF_LIMITS.maxStreamBytes) throw new PdfError('too_large');
    budget.add(c.length);
    chunks.push(c.slice());
  };
  const zlib = data.length >= 2 && ((data[0] as number) & 0x0f) === 8 && (((data[0] as number) << 8) | (data[1] as number)) % 31 === 0;
  const inf = zlib ? new Unzlib(onData) : new Inflate(onData);
  try {
    if (data.length === 0) inf.push(new Uint8Array(0), true);
    // Entrée découpée : la sortie de chaque appel reste bornée et la limite est vérifiée au fil de l'eau.
    for (let i = 0; i < data.length; i += 4096) inf.push(data.subarray(i, Math.min(data.length, i + 4096)), i + 4096 >= data.length);
  } catch (e) {
    if (e instanceof PdfError) throw e;
    // Flux tronqué ou endommagé : la partie décodée est conservée.
  }
  return concat(chunks, size);
}

function asciiHex(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  let hi = -1;
  for (const c of data) {
    if (c === 0x3e) break;
    const v = hexVal(c);
    if (v < 0) continue;
    if (hi < 0) hi = v;
    else {
      out.push(hi * 16 + v);
      hi = -1;
    }
  }
  if (hi >= 0) out.push(hi * 16);
  return Uint8Array.from(out);
}

function ascii85(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  const group: number[] = [];
  const flush = (n: number) => {
    while (group.length < 5) group.push(84);
    let v = 0;
    for (const g of group) v = v * 85 + g;
    const bytes = [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];
    for (let i = 0; i < n; i++) out.push(bytes[i] as number);
    group.length = 0;
  };
  for (let i = 0; i < data.length; i++) {
    const c = data[i] as number;
    if (c === 0x7e) break;
    if (isWs(c)) continue;
    if (c === 0x7a && group.length === 0) {
      out.push(0, 0, 0, 0);
      continue;
    }
    if (c < 0x21 || c > 0x75) continue;
    group.push(c - 0x21);
    if (group.length === 5) flush(4);
  }
  if (group.length > 1) flush(group.length - 1);
  return Uint8Array.from(out);
}

// ---------------------------------------------------------------------------------------------------------------------
// Document

const OBJ_HEADER = /(?<![0-9])(\d{1,10})[ \t\r\n\f\0]+(\d{1,5})[ \t\r\n\f\0]+obj\b/g;
const TRAILER = /trailer[ \t\r\n\f\0]*<</g;

class Doc {
  readonly objects = new Map<number, PObj>();
  readonly budget = new Budget();
  encrypted = false;
  root: PObj = null;

  constructor(readonly bytes: Uint8Array) {
    const src = latin1(bytes);
    const trailers: [number, PDict][] = [];
    let pos = 0;
    for (;;) {
      OBJ_HEADER.lastIndex = pos;
      const m = OBJ_HEADER.exec(src);
      if (!m) break;
      pos = m.index + m[0].length;
      try {
        const lx = new Lexer(bytes, pos);
        let value = lx.value(lx.token());
        if (isOp(value)) value = null;
        lx.skipWs();
        if (isDict(value) && src.startsWith('stream', lx.p)) {
          let start = lx.p + 6;
          if (bytes[start] === 0x0d && bytes[start + 1] === 0x0a) start += 2;
          else if (bytes[start] === 0x0a || bytes[start] === 0x0d) start += 1;
          let end = -1;
          const length = value.v.get('Length');
          if (typeof length === 'number' && Number.isInteger(length) && length >= 0 && start + length <= bytes.length) {
            let q = start + length;
            while (q < bytes.length && isWs(bytes[q] as number)) q++;
            if (src.startsWith('endstream', q)) {
              end = start + length;
              pos = q + 9;
            }
          }
          if (end < 0) {
            const idx = src.indexOf('endstream', start);
            end = idx < 0 ? bytes.length : idx;
            pos = idx < 0 ? bytes.length : idx + 9;
            if (end > start && bytes[end - 1] === 0x0a) end--;
            if (end > start && bytes[end - 1] === 0x0d) end--;
          }
          const stream: PStream = {
            k: 'stream',
            dict: value,
            raw: bytes.subarray(start, end),
          };
          if (nameOf(value.v.get('Type')) === 'XRef') trailers.push([m.index, value]);
          this.set(Number(m[1]), stream);
        } else {
          pos = Math.max(pos, lx.p);
          this.set(Number(m[1]), value);
        }
      } catch (e) {
        if (e instanceof PdfError && e.kind !== 'malformed') throw e;
      }
    }
    TRAILER.lastIndex = 0;
    for (let t = TRAILER.exec(src); t; t = TRAILER.exec(src)) {
      try {
        const lx = new Lexer(bytes, t.index + t[0].length - 2);
        const d = lx.value(lx.token());
        if (isDict(d)) trailers.push([t.index, d]);
      } catch {
        // dictionnaire de fin illisible : ignoré
      }
    }
    trailers.sort((a, b) => a[0] - b[0]);
    for (const [, d] of trailers) {
      if (d.v.has('Encrypt') && d.v.get('Encrypt') !== null) this.encrypted = true;
      if (d.v.get('Root') !== undefined) this.root = d.v.get('Root') ?? null;
    }
    this.expandObjectStreams();
  }

  private set(n: number, v: PObj): void {
    if (!this.objects.has(n) && this.objects.size >= PDF_LIMITS.maxObjects) throw new PdfError('too_large');
    this.objects.set(n, v);
  }

  private expandObjectStreams(): void {
    for (const [, o] of [...this.objects]) {
      if (!isStream(o) || nameOf(o.dict.v.get('Type')) !== 'ObjStm') continue;
      const data = this.decode(o);
      if (!data) continue;
      const n = this.num(o.dict.v.get('N')) ?? 0;
      const first = this.num(o.dict.v.get('First')) ?? 0;
      if (first <= 0 || first > data.length) continue;
      const header = new Lexer(data, 0, first);
      const entries: [number, number][] = [];
      for (let i = 0; i < n && i < PDF_LIMITS.maxObjects; i++) {
        const num = header.token();
        const off = header.token();
        if (typeof num !== 'number' || typeof off !== 'number') break;
        entries.push([num, off]);
      }
      for (const [num, off] of entries) {
        if (this.objects.has(num) || first + off >= data.length) continue;
        try {
          const lx = new Lexer(data, first + off);
          const v = lx.value(lx.token());
          this.set(num, isOp(v) ? null : v);
        } catch (e) {
          if (e instanceof PdfError && e.kind !== 'malformed') throw e;
        }
      }
    }
  }

  resolve(o: PObj | undefined): PObj {
    let cur: PObj = o ?? null;
    for (let i = 0; i < 16 && isRef(cur); i++) cur = this.objects.get(cur.n) ?? null;
    return isRef(cur) ? null : cur;
  }

  dict(o: PObj | undefined): PDict | null {
    const r = this.resolve(o);
    if (isDict(r)) return r;
    if (isStream(r)) return r.dict;
    return null;
  }

  get(d: PDict | null, key: string): PObj {
    return d ? this.resolve(d.v.get(key)) : null;
  }

  num(o: PObj | undefined): number | null {
    const r = this.resolve(o);
    return typeof r === 'number' ? r : null;
  }

  array(o: PObj | undefined): PObj[] | null {
    const r = this.resolve(o);
    return Array.isArray(r) ? r : null;
  }

  /** Flux décodé ; null si un filtre n'est pas pris en charge (images, LZW, prédicteurs…). */
  decode(s: PStream): Uint8Array | null {
    const f = this.resolve(s.dict.v.get('Filter'));
    const filters = f === null ? [] : Array.isArray(f) ? f.map((x) => this.resolve(x)) : [f];
    const parms = this.resolve(s.dict.v.get('DecodeParms'));
    const parmList = Array.isArray(parms) ? parms.map((x) => this.dict(x)) : [this.dict(parms)];
    let data = s.raw;
    for (let i = 0; i < filters.length; i++) {
      const name = nameOf(filters[i] as PObj);
      if (name === 'FlateDecode' || name === 'Fl') {
        const predictor = this.num(parmList[i]?.v.get('Predictor'));
        if (predictor !== null && predictor > 1) return null;
        data = inflate(data, this.budget);
      } else if (name === 'ASCIIHexDecode' || name === 'AHx') data = asciiHex(data);
      else if (name === 'ASCII85Decode' || name === 'A85') data = ascii85(data);
      else return null;
    }
    return data;
  }

  /** Pages dans l'ordre de l'arbre, avec leurs ressources (héritées au besoin). */
  pages(): { dict: PDict; resources: PDict | null }[] {
    const out: { dict: PDict; resources: PDict | null }[] = [];
    const seen = new Set<PDict>();
    const walk = (node: PObj, inherited: PDict | null, depth: number) => {
      const d = this.dict(node);
      if (!d || seen.has(d) || depth > 32) return;
      seen.add(d);
      const resources = this.dict(d.v.get('Resources')) ?? inherited;
      const kids = this.array(d.v.get('Kids'));
      const type = nameOf(this.get(d, 'Type'));
      if (type === 'Pages' || (type !== 'Page' && kids)) {
        for (const k of kids ?? []) walk(k, resources, depth + 1);
        return;
      }
      out.push({ dict: d, resources });
      if (out.length > PDF_LIMITS.maxPages) throw new PdfError('too_many_pages');
    };
    walk(this.get(this.dict(this.root), 'Pages'), null, 0);
    if (out.length > 0) return out;
    // Arbre absent ou cassé : pages trouvées dans le fichier, par numéro d'objet.
    const numbers = [...this.objects.keys()].sort((a, b) => a - b);
    for (const n of numbers) {
      const d = this.dict(this.objects.get(n));
      if (!d || nameOf(this.get(d, 'Type')) !== 'Page') continue;
      let resources = this.dict(d.v.get('Resources'));
      let parent = this.dict(d.v.get('Parent'));
      for (let i = 0; i < 32 && !resources && parent; i++) {
        resources = this.dict(parent.v.get('Resources'));
        parent = this.dict(parent.v.get('Parent'));
      }
      out.push({ dict: d, resources });
      if (out.length > PDF_LIMITS.maxPages) throw new PdfError('too_many_pages');
    }
    return out;
  }
}

function nameOf(o: PObj | undefined): string | null {
  return isName(o) ? o.v : null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Polices

type Range = {
  readonly len: number;
  readonly lo: Uint8Array;
  readonly hi: Uint8Array;
};

type Font = {
  codes(bytes: Uint8Array): number[];
  unicode(code: number): string | null;
  /** Avance en millièmes de cadratin. */
  width(code: number): number;
  readonly singleByte: boolean;
  /** Largeurs inconnues (police standard non décrite) : estimation moyenne. */
  readonly approx: boolean;
};

const bytesToCode = (b: Uint8Array) => b.reduce((v, x) => v * 256 + x, 0);

function utf16be(b: Uint8Array): string {
  if (b.length === 1) return String.fromCharCode(b[0] as number);
  let out = '';
  for (let i = 0; i + 1 < b.length; i += 2) out += String.fromCharCode(((b[i] as number) << 8) | (b[i + 1] as number));
  if (b.length % 2 === 1) out += String.fromCharCode(b[b.length - 1] as number);
  return out;
}

function splitCodes(bytes: Uint8Array, ranges: readonly Range[], fallbackLen: number): number[] {
  const out: number[] = [];
  let i = 0;
  while (i < bytes.length) {
    let len = 0;
    for (const r of ranges) {
      if (i + r.len > bytes.length) continue;
      let ok = true;
      for (let j = 0; j < r.len; j++) {
        const c = bytes[i + j] as number;
        if (c < (r.lo[j] as number) || c > (r.hi[j] as number)) {
          ok = false;
          break;
        }
      }
      if (ok) {
        len = r.len;
        break;
      }
    }
    if (len === 0) len = Math.min(fallbackLen, bytes.length - i);
    out.push(bytesToCode(bytes.subarray(i, i + len)));
    i += len;
  }
  return out;
}

type CMap = { readonly ranges: Range[]; readonly map: Map<number, string> };

function parseCMap(data: Uint8Array): CMap {
  const lx = new Lexer(data);
  const ranges: Range[] = [];
  const map = new Map<number, string>();
  const dst = (o: PObj | POp): string | null => (isStr(o) ? utf16be(o.v) : isName(o) ? glyphToUnicode(o.v) : null);
  const next = () => {
    const t = lx.token();
    return t === undefined ? undefined : lx.value(t);
  };
  for (let t = lx.token(); t !== undefined; t = lx.token()) {
    if (isOp(t, 'begincodespacerange')) {
      for (;;) {
        const lo = next();
        if (lo === undefined || isOp(lo)) break;
        const hi = next();
        if (isStr(lo) && isStr(hi) && lo.v.length === hi.v.length && lo.v.length > 0 && lo.v.length <= 4)
          ranges.push({ len: lo.v.length, lo: lo.v, hi: hi.v });
      }
    } else if (isOp(t, 'beginbfchar')) {
      for (;;) {
        const src = next();
        if (src === undefined || isOp(src)) break;
        const d = next();
        const u = d === undefined ? null : dst(d);
        if (isStr(src) && u !== null && map.size < 200_000) map.set(bytesToCode(src.v), u);
      }
    } else if (isOp(t, 'beginbfrange')) {
      for (;;) {
        const lo = next();
        if (lo === undefined || isOp(lo)) break;
        const hi = next();
        const d = next();
        if (!isStr(lo) || !isStr(hi) || d === undefined) continue;
        const a = bytesToCode(lo.v);
        const z = bytesToCode(hi.v);
        if (z < a || z - a > 65_535) continue;
        for (let c = a; c <= z && map.size < 200_000; c++) {
          if (Array.isArray(d)) {
            const item = d[c - a];
            const u = item === undefined ? null : dst(item);
            if (u !== null) map.set(c, u);
          } else if (isStr(d)) {
            const base = utf16be(d.v);
            if (base.length === 0) continue;
            const last = base.charCodeAt(base.length - 1) + (c - a);
            if (last > 0xffff) continue;
            map.set(c, base.slice(0, -1) + String.fromCharCode(last));
          }
        }
      }
    }
  }
  ranges.sort((x, y) => x.len - y.len);
  return { ranges, map };
}

class Fonts {
  private readonly cache = new Map<PDict, Font>();

  constructor(private readonly doc: Doc) {}

  get(d: PDict): Font {
    let f = this.cache.get(d);
    if (!f) {
      f = this.build(d);
      this.cache.set(d, f);
    }
    return f;
  }

  private toUnicode(d: PDict): CMap | null {
    const s = this.doc.resolve(d.v.get('ToUnicode'));
    if (!isStream(s)) return null;
    const data = this.doc.decode(s);
    return data ? parseCMap(data) : null;
  }

  private build(d: PDict): Font {
    const doc = this.doc;
    const subtype = nameOf(doc.get(d, 'Subtype'));
    const tu = this.toUnicode(d);
    if (subtype === 'Type0') {
      const enc = doc.resolve(d.v.get('Encoding'));
      const encName = nameOf(enc);
      let ranges: Range[] = [];
      if (isStream(enc)) {
        const data = doc.decode(enc);
        if (data) ranges = parseCMap(data).ranges;
      }
      if (ranges.length === 0 && tu && tu.ranges.length > 0 && !encName?.startsWith('Identity')) ranges = tu.ranges;
      const desc = doc.dict(doc.array(d.v.get('DescendantFonts'))?.[0]);
      const dw = doc.num(desc?.v.get('DW')) ?? 1000;
      const widths = new Map<number, number>();
      const w = doc.array(desc?.v.get('W')) ?? [];
      for (let i = 0; i < w.length && widths.size < 100_000;) {
        const first = doc.resolve(w[i]);
        const second = doc.resolve(w[i + 1]);
        if (typeof first !== 'number') break;
        if (Array.isArray(second)) {
          second.forEach((x, j) => {
            const v = doc.resolve(x);
            if (typeof v === 'number') widths.set(first + j, v);
          });
          i += 2;
        } else {
          const third = doc.resolve(w[i + 2]);
          if (typeof second !== 'number' || typeof third !== 'number') break;
          for (let c = first; c <= second && c - first <= 65_535 && widths.size < 100_000; c++) widths.set(c, third);
          i += 3;
        }
      }
      const ucs2 = encName !== null && /UCS2|UTF16/.test(encName);
      return {
        codes: (b) => splitCodes(b, ranges, 2),
        unicode: (c) => tu?.map.get(c) ?? (ucs2 ? String.fromCharCode(c) : null),
        width: (c) => widths.get(c) ?? dw,
        singleByte: false,
        approx: false,
      };
    }
    // Police simple : table ToUnicode prioritaire, sinon encodage (de base puis Differences).
    let table: EncodingTable = subtype === 'TrueType' ? winAnsiTable() : standardTable();
    const enc = doc.resolve(d.v.get('Encoding'));
    if (isName(enc)) table = namedTable(enc.v) ?? table;
    else if (isDict(enc)) {
      const base = nameOf(doc.get(enc, 'BaseEncoding'));
      if (base) table = namedTable(base) ?? table;
      let code = 0;
      for (const item of doc.array(enc.v.get('Differences')) ?? []) {
        const v = doc.resolve(item);
        if (typeof v === 'number') code = v;
        else if (isName(v)) {
          if (code >= 0 && code < 256) table[code] = glyphToUnicode(v.v);
          code++;
        }
      }
    }
    const firstChar = doc.num(d.v.get('FirstChar')) ?? 0;
    const widths = doc.array(d.v.get('Widths'));
    const missing = doc.num(doc.dict(d.v.get('FontDescriptor'))?.v.get('MissingWidth'));
    const approx = widths === null;
    return {
      codes: (b) => Array.from(b),
      unicode: (c) => tu?.map.get(c) ?? table[c] ?? null,
      width: (c) => {
        if (!widths) return 500;
        const v = doc.resolve(widths[c - firstChar]);
        return typeof v === 'number' ? v : (missing ?? 500);
      },
      singleByte: true,
      approx,
    };
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Contenu des pages

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const mul = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
];

/** Texte d'une page : retours à la ligne et paragraphes déduits des positions. */
class PageText {
  readonly parts: string[] = [];
  private lastX = 0;
  private lastY = 0;
  private lastSize = 0;
  private started = false;
  private endsWithSpace = true;

  write(text: string, x: number, y: number, size: number, endX: number, approx: boolean): void {
    if (this.started && text !== '') {
      const ref = Math.max(size, this.lastSize, 1);
      const dy = y - this.lastY;
      if (Math.abs(dy) > 0.5 * ref) {
        this.push(dy > 0 || -dy > 1.75 * ref ? '\n\n' : '\n');
      } else {
        const dx = x - this.lastX;
        const threshold = (approx ? 0.4 : 0.15) * Math.max(size, 1);
        if ((dx > threshold || dx < -ref) && !this.endsWithSpace && !/^\s/.test(text)) this.push(' ');
      }
    }
    if (text !== '') {
      this.push(text);
      this.started = true;
    }
    if (this.started) {
      this.lastX = endX;
      this.lastY = y;
      this.lastSize = size;
    }
  }

  private push(s: string): void {
    this.parts.push(s);
    this.endsWithSpace = /\s$/.test(s);
  }
}

type GState = {
  ctm: Matrix;
  font: Font | null;
  size: number;
  charSpacing: number;
  wordSpacing: number;
  hScale: number;
  leading: number;
};

const INITIAL_STATE: GState = {
  ctm: IDENTITY,
  font: null,
  size: 0,
  charSpacing: 0,
  wordSpacing: 0,
  hScale: 1,
  leading: 0,
};

class Interpreter {
  /** Codes de caractères lus, et codes sans correspondance Unicode. */
  codes = 0;
  missing = 0;
  private readonly active = new Set<PStream>();

  constructor(
    private readonly doc: Doc,
    private readonly fonts: Fonts,
    private readonly out: PageText,
  ) {}

  run(data: Uint8Array, resources: PDict | null, init: GState, depth: number): void {
    const doc = this.doc;
    const lx = new Lexer(data);
    let gs: GState = { ...init };
    const stack: GState[] = [];
    let tm: Matrix = IDENTITY;
    let tlm: Matrix = IDENTITY;
    let ops: (PObj | POp)[] = [];
    const fontDict = doc.dict(resources?.v.get('Font'));

    const show = (s: PStr) => {
      const f = gs.font;
      if (!f) {
        this.codes += s.v.length;
        this.missing += s.v.length;
        return;
      }
      const m0 = mul(tm, gs.ctm);
      const size = Math.abs(gs.size) * Math.sqrt(m0[2] * m0[2] + m0[3] * m0[3]);
      let text = '';
      for (const code of f.codes(s.v)) {
        this.codes++;
        const u = f.unicode(code);
        if (u === null) this.missing++;
        else text += u;
        const tx = ((f.width(code) / 1000) * gs.size + gs.charSpacing + (f.singleByte && code === 32 ? gs.wordSpacing : 0)) * gs.hScale;
        tm = mul([1, 0, 0, 1, tx, 0], tm);
      }
      this.out.write(text, m0[4], m0[5], size, mul(tm, gs.ctm)[4], f.approx);
    };
    const moveLine = (tx: number, ty: number) => {
      tlm = mul([1, 0, 0, 1, tx, ty], tlm);
      tm = tlm;
    };
    const nums = (n: number): number[] | null => {
      if (ops.length < n) return null;
      const v = ops.slice(ops.length - n);
      return v.every((x) => typeof x === 'number') ? (v as number[]) : null;
    };

    for (let t = lx.token(); t !== undefined; t = lx.token()) {
      if (!isOp(t)) {
        const v = lx.value(t);
        ops.push(v);
        if (ops.length > 1024) ops = ops.slice(-64);
        continue;
      }
      const last = ops[ops.length - 1];
      switch (t.v) {
        case 'q':
          if (stack.length < 64) stack.push({ ...gs });
          break;
        case 'Q':
          gs = stack.pop() ?? gs;
          break;
        case 'cm': {
          const n = nums(6);
          if (n) gs.ctm = mul(n as Matrix, gs.ctm);
          break;
        }
        case 'BT':
          tm = IDENTITY;
          tlm = IDENTITY;
          break;
        case 'Tf': {
          const name = ops[ops.length - 2];
          const size = ops[ops.length - 1];
          if (isName(name) && typeof size === 'number') {
            const fd = this.doc.dict(fontDict?.v.get(name.v));
            gs.font = fd ? this.fonts.get(fd) : null;
            gs.size = size;
          }
          break;
        }
        case 'TL':
          if (typeof last === 'number') gs.leading = last;
          break;
        case 'Tc':
          if (typeof last === 'number') gs.charSpacing = last;
          break;
        case 'Tw':
          if (typeof last === 'number') gs.wordSpacing = last;
          break;
        case 'Tz':
          if (typeof last === 'number') gs.hScale = last / 100;
          break;
        case 'Td': {
          const n = nums(2);
          if (n) moveLine(n[0] as number, n[1] as number);
          break;
        }
        case 'TD': {
          const n = nums(2);
          if (n) {
            gs.leading = -(n[1] as number);
            moveLine(n[0] as number, n[1] as number);
          }
          break;
        }
        case 'Tm': {
          const n = nums(6);
          if (n) {
            tlm = n as Matrix;
            tm = tlm;
          }
          break;
        }
        case 'T*':
          moveLine(0, -gs.leading);
          break;
        case 'Tj':
          if (isStr(last)) show(last);
          break;
        case "'":
          moveLine(0, -gs.leading);
          if (isStr(last)) show(last);
          break;
        case '"': {
          const [aw, ac, s] = ops.slice(-3);
          if (typeof aw === 'number') gs.wordSpacing = aw;
          if (typeof ac === 'number') gs.charSpacing = ac;
          moveLine(0, -gs.leading);
          if (isStr(s)) show(s);
          break;
        }
        case 'TJ':
          if (Array.isArray(last)) {
            for (const item of last) {
              if (isStr(item)) show(item);
              else if (typeof item === 'number') tm = mul([1, 0, 0, 1, (-item / 1000) * gs.size * gs.hScale, 0], tm);
            }
          }
          break;
        case 'Do': {
          const xo = isName(last) ? doc.resolve(doc.dict(resources?.v.get('XObject'))?.v.get(last.v)) : null;
          if (isStream(xo) && nameOf(xo.dict.v.get('Subtype')) === 'Form' && depth < PDF_LIMITS.maxFormDepth && !this.active.has(xo)) {
            const data2 = doc.decode(xo);
            if (data2) {
              const matrix = doc.array(xo.dict.v.get('Matrix'));
              const mm = matrix && matrix.length === 6 && matrix.every((x) => typeof x === 'number') ? (matrix as Matrix) : IDENTITY;
              this.active.add(xo);
              try {
                this.run(data2, doc.dict(xo.dict.v.get('Resources')) ?? resources, { ...gs, ctm: mul(mm, gs.ctm) }, depth + 1);
              } finally {
                this.active.delete(xo);
              }
            } else this.missing++;
          }
          break;
        }
        case 'BI':
          skipInlineImage(lx);
          break;
        default:
          break;
      }
      ops = [];
    }
  }
}

/** Image en ligne (BI … ID données EI) : données binaires sautées sans interprétation. */
function skipInlineImage(lx: Lexer): void {
  for (let t = lx.token(); t !== undefined; t = lx.token()) {
    if (isOp(t, 'ID')) break;
  }
  const b = lx.b;
  let p = lx.p + 1;
  while (p + 1 < lx.end) {
    if (
      b[p] === 0x45 &&
      b[p + 1] === 0x49 &&
      isWs(b[p - 1] as number) &&
      (p + 2 >= lx.end || isWs(b[p + 2] as number) || isDelim(b[p + 2] as number))
    ) {
      lx.p = p + 2;
      return;
    }
    p++;
  }
  lx.p = lx.end;
}

// Caractères de contrôle (C0 hors saut de ligne, C1) et de remplacement retirés du texte extrait.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\ufffd]/g;

/** Texte d'un PDF textuel, en paragraphes par page ; lève PdfError si le fichier ne peut pas être lu. */
export function readPdfText(bytes: Uint8Array): PdfText {
  if (bytes.length > PDF_LIMITS.maxBytes) throw new PdfError('too_large');
  if (!latin1(bytes, 0, Math.min(1024, bytes.length)).includes('%PDF-')) throw new PdfError('not_pdf');
  const doc = new Doc(bytes);
  if (doc.encrypted) throw new PdfError('encrypted');
  const pages = doc.pages();
  if (pages.length === 0) throw malformed();
  const fonts = new Fonts(doc);
  const blocks: PdfBlock[] = [];
  let incomplete = false;
  let truncated = false;
  let chars = 0;
  pages.forEach((page, index) => {
    if (truncated) return;
    const out = new PageText();
    const interpreter = new Interpreter(doc, fonts, out);
    try {
      const contents = doc.resolve(page.dict.v.get('Contents'));
      const streams = Array.isArray(contents) ? contents.map((c) => doc.resolve(c)) : [contents];
      const parts: Uint8Array[] = [];
      for (const s of streams) {
        if (!isStream(s)) continue;
        const data = doc.decode(s);
        if (data) parts.push(data, Uint8Array.of(0x0a));
        else incomplete = true;
      }
      interpreter.run(
        concat(
          parts,
          parts.reduce((n, p) => n + p.length, 0),
        ),
        page.resources,
        INITIAL_STATE,
        0,
      );
    } catch (e) {
      if (e instanceof PdfError && e.kind !== 'malformed') throw e;
      incomplete = true;
    }
    // Quelques glyphes sans correspondance (espaces souvent omis des tables) ne rendent pas la lecture incomplète.
    if (interpreter.missing > Math.max(3, interpreter.codes * 0.02)) incomplete = true;
    for (const chunk of out.parts.join('').split(/\n{2,}/)) {
      const lines = chunk
        .split('\n')
        .map((l) =>
          l
            .replace(CONTROL, '')
            .replace(/[ \t]+/g, ' ')
            .trim(),
        )
        .filter((l) => l !== '');
      if (lines.length === 0) continue;
      let text = lines.join('\n');
      if (chars + text.length > PDF_LIMITS.maxChars) {
        text = text.slice(0, PDF_LIMITS.maxChars - chars).trim();
        truncated = true;
      }
      chars += text.length;
      if (text !== '') blocks.push({ page: index + 1, text });
      if (truncated) break;
    }
  });
  if (blocks.length === 0) throw new PdfError(incomplete ? 'unreadable' : 'no_text');
  return { pages: pages.length, blocks, incomplete, truncated };
}

// ---------------------------------------------------------------------------------------------------------------------
// Images des pages (PDF scannés, ADR-0047)

export const PDF_SCAN_LIMITS = {
  /** Pages lues par reconnaissance de texte (au-delà : signalées, non lues). */
  maxPages: 10,
  /** Images plus petites ignorées (logos, puces) : 32 pixels au moins de côté. */
  minSide: 32,
  /** Au-delà, l'image d'une page n'est pas lue (mémoire de l'appareil). */
  maxPixels: 40_000_000,
  /** Images essayées par page, de la plus grande à la plus petite. */
  maxCandidates: 8,
} as const;

export type PdfRotation = 0 | 90 | 180 | 270;

/**
 * Image d'une page, à lire par reconnaissance de texte : JPEG transmis tel quel (rotation à appliquer par la plateforme,
 * dans le sens horaire) ou niveaux de gris 8 bits, une valeur par pixel, déjà remis à l'endroit (rotation 0).
 */
export type PdfPageImage = {
  readonly page: number;
  readonly kind: 'jpeg' | 'gray';
  readonly width: number;
  readonly height: number;
  readonly rotation: PdfRotation;
  readonly data: Uint8Array;
};

export type PdfScan = {
  readonly pages: number;
  readonly images: readonly PdfPageImage[];
  /** Pages lues sans image exploitable (pas d'image, compression non prise en charge, image trop grande). */
  readonly missing: readonly number[];
  /** Pages au-delà de PDF_SCAN_LIMITS.maxPages, non lues. */
  readonly skipped: number;
};

type Candidate = { readonly stream: PStream; readonly ctm: Matrix; readonly resources: PDict | null; readonly area: number };
type ColorSpace = { readonly n: 1 | 3 | 4; readonly palette?: Uint8Array };

/** Niveau de gris d'une couleur RVB (formule entière, identique sur Android). */
const grayOf = (r: number, g: number, b: number) => Math.floor((299 * r + 587 * g + 114 * b + 500) / 1000);
const cmykGray = (c: number, m: number, y: number, k: number) =>
  grayOf(
    Math.floor(((255 - c) * (255 - k) + 127) / 255),
    Math.floor(((255 - m) * (255 - k) + 127) / 255),
    Math.floor(((255 - y) * (255 - k) + 127) / 255),
  );

const IMAGE_SCALE: Readonly<Record<number, number>> = { 1: 255, 2: 85, 4: 17, 8: 1 };

/** Orientation de l'image dans l'espace de la page (sens horaire), déduite du vecteur « haut » de la matrice. */
function orientation(m: Matrix): PdfRotation {
  const [, , c, d] = m;
  if (Math.abs(d) >= Math.abs(c)) return d >= 0 ? 0 : 180;
  return c > 0 ? 90 : 270;
}

function rotateGray(data: Uint8Array, w: number, h: number, rotation: PdfRotation): { data: Uint8Array; width: number; height: number } {
  if (rotation === 0) return { data, width: w, height: h };
  const out = new Uint8Array(w * h);
  if (rotation === 180) {
    for (let i = 0; i < w * h; i++) out[i] = data[w * h - 1 - i] as number;
    return { data: out, width: w, height: h };
  }
  // 90 : la colonne de gauche (lue de bas en haut) devient la première ligne ; 270 : l'inverse.
  for (let y2 = 0; y2 < w; y2++) {
    for (let x2 = 0; x2 < h; x2++) {
      out[y2 * h + x2] = (rotation === 90 ? data[(h - 1 - x2) * w + y2] : data[x2 * w + (w - 1 - y2)]) as number;
    }
  }
  return { data: out, width: h, height: w };
}

function runLength(data: Uint8Array, budget: Budget): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < data.length;) {
    const n = data[i++] as number;
    if (n === 128) break;
    if (n < 128) {
      for (let j = 0; j <= n && i < data.length; j++) out.push(data[i++] as number);
    } else if (i < data.length) {
      const v = data[i++] as number;
      for (let j = 0; j < 257 - n; j++) out.push(v);
    }
    if (out.length > PDF_LIMITS.maxStreamBytes) throw new PdfError('too_large');
  }
  budget.add(out.length);
  return Uint8Array.from(out);
}

/** Prédicteurs TIFF (2, 8 bits) et PNG (10 à 15) d'un flux Flate ; null si non pris en charge. */
function unpredict(data: Uint8Array, predictor: number, colors: number, bpc: number, columns: number): Uint8Array | null {
  if (!Number.isInteger(colors) || colors < 1 || colors > 4 || ![1, 2, 4, 8, 16].includes(bpc) || !Number.isInteger(columns) || columns < 1) {
    return null;
  }
  if (predictor === 2) {
    if (bpc !== 8) return null;
    const row = columns * colors;
    const out = data.slice();
    for (let r = 0; r + row <= out.length; r += row) {
      for (let i = colors; i < row; i++) out[r + i] = ((out[r + i] as number) + (out[r + i - colors] as number)) & 0xff;
    }
    return out;
  }
  if (predictor < 10) return null;
  const bpp = Math.max(1, Math.ceil((colors * bpc) / 8));
  const row = Math.ceil((columns * colors * bpc) / 8);
  const rows = Math.floor(data.length / (row + 1));
  const out = new Uint8Array(rows * row);
  for (let r = 0; r < rows; r++) {
    const type = data[r * (row + 1)] as number;
    const src = r * (row + 1) + 1;
    const cur = r * row;
    const prev = cur - row;
    for (let i = 0; i < row; i++) {
      const left = i >= bpp ? (out[cur + i - bpp] as number) : 0;
      const up = r > 0 ? (out[prev + i] as number) : 0;
      const upLeft = r > 0 && i >= bpp ? (out[prev + i - bpp] as number) : 0;
      let pred: number;
      switch (type) {
        case 0:
          pred = 0;
          break;
        case 1:
          pred = left;
          break;
        case 2:
          pred = up;
          break;
        case 3:
          pred = (left + up) >> 1;
          break;
        case 4: {
          const p = left + up - upLeft;
          const pa = Math.abs(p - left);
          const pb = Math.abs(p - up);
          const pc = Math.abs(p - upLeft);
          pred = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
          break;
        }
        default:
          return null;
      }
      out[cur + i] = ((data[src + i] as number) + pred) & 0xff;
    }
  }
  return out;
}

/** Données d'une image : JPEG (non décodé) ou échantillons bruts ; null si un filtre n'est pas pris en charge. */
function decodeImage(doc: Doc, s: PStream): { jpeg: Uint8Array } | { raw: Uint8Array } | null {
  const f = doc.resolve(s.dict.v.get('Filter'));
  const filters = f === null ? [] : Array.isArray(f) ? f.map((x) => doc.resolve(x)) : [f];
  const parms = doc.resolve(s.dict.v.get('DecodeParms'));
  const parmList = Array.isArray(parms) ? parms.map((x) => doc.dict(x)) : [doc.dict(parms)];
  let data = s.raw;
  for (let i = 0; i < filters.length; i++) {
    const name = nameOf(filters[i] as PObj);
    const p = parmList[i] ?? null;
    if (name === 'DCTDecode' || name === 'DCT') return i === filters.length - 1 ? { jpeg: data } : null;
    if (name === 'FlateDecode' || name === 'Fl') {
      data = inflate(data, doc.budget);
      const predictor = doc.num(p?.v.get('Predictor')) ?? 1;
      if (predictor > 1) {
        const out = unpredict(
          data,
          predictor,
          doc.num(p?.v.get('Colors')) ?? 1,
          doc.num(p?.v.get('BitsPerComponent')) ?? 8,
          doc.num(p?.v.get('Columns')) ?? 1,
        );
        if (!out) return null;
        data = out;
      }
    } else if (name === 'ASCIIHexDecode' || name === 'AHx') data = asciiHex(data);
    else if (name === 'ASCII85Decode' || name === 'A85') data = ascii85(data);
    else if (name === 'RunLengthDecode' || name === 'RL') data = runLength(data, doc.budget);
    else return null;
  }
  return { raw: data };
}

function colorSpace(doc: Doc, o: PObj | undefined, resources: PDict | null, depth = 0): ColorSpace | null {
  const cs = doc.resolve(o);
  if (depth > 4) return null;
  if (isName(cs)) {
    switch (cs.v) {
      case 'DeviceGray':
      case 'G':
      case 'CalGray':
        return { n: 1 };
      case 'DeviceRGB':
      case 'RGB':
      case 'CalRGB':
        return { n: 3 };
      case 'DeviceCMYK':
      case 'CMYK':
        return { n: 4 };
      default:
        return colorSpace(doc, doc.dict(resources?.v.get('ColorSpace'))?.v.get(cs.v), resources, depth + 1);
    }
  }
  if (!Array.isArray(cs) || cs.length === 0) return null;
  const head = nameOf(doc.resolve(cs[0]));
  if (head === 'ICCBased') {
    const n = doc.num(doc.dict(cs[1])?.v.get('N'));
    return n === 1 || n === 3 || n === 4 ? { n } : null;
  }
  if (head === 'CalGray') return { n: 1 };
  if (head === 'CalRGB') return { n: 3 };
  if (head === 'Indexed' || head === 'I') {
    const base = colorSpace(doc, cs[1], resources, depth + 1);
    const hival = doc.num(cs[2]);
    if (!base || base.palette || hival === null || !Number.isInteger(hival) || hival < 0 || hival > 255) return null;
    const table = doc.resolve(cs[3]);
    const lookup = isStr(table) ? table.v : isStream(table) ? doc.decode(table) : null;
    if (!lookup || lookup.length < (hival + 1) * base.n) return null;
    const palette = new Uint8Array(hival + 1);
    for (let i = 0; i <= hival; i++) {
      const o2 = i * base.n;
      const v = (k: number) => lookup[o2 + k] as number;
      palette[i] = base.n === 1 ? v(0) : base.n === 3 ? grayOf(v(0), v(1), v(2)) : cmykGray(v(0), v(1), v(2), v(3));
    }
    return { n: 1, palette };
  }
  return null;
}

/** Échantillons bruts → niveaux de gris (une valeur par pixel) ; null si la forme n'est pas prise en charge. */
function toGray(raw: Uint8Array, w: number, h: number, bpc: number, cs: ColorSpace, invert: boolean): Uint8Array | null {
  const comps = cs.n;
  if (comps === 1 ? !(bpc in IMAGE_SCALE) : bpc !== 8) return null;
  const rowBytes = Math.ceil((w * comps * bpc) / 8);
  if (raw.length < rowBytes * h) return null;
  const out = new Uint8Array(w * h);
  const mask = (1 << bpc) - 1;
  const scale = IMAGE_SCALE[bpc] as number;
  for (let y = 0; y < h; y++) {
    const row = y * rowBytes;
    for (let x = 0; x < w; x++) {
      let v: number;
      if (comps === 1) {
        const bit = x * bpc;
        const sample = ((raw[row + (bit >> 3)] as number) >> (8 - bpc - (bit & 7))) & mask;
        if (cs.palette) v = cs.palette[Math.min(sample, cs.palette.length - 1)] as number;
        else {
          v = sample * scale;
          if (invert) v = 255 - v;
        }
      } else if (comps === 3) {
        const o = row + x * 3;
        v = grayOf(raw[o] as number, raw[o + 1] as number, raw[o + 2] as number);
      } else {
        const o = row + x * 4;
        v = cmykGray(raw[o] as number, raw[o + 1] as number, raw[o + 2] as number, raw[o + 3] as number);
      }
      out[y * w + x] = v;
    }
  }
  return out;
}

function convertImage(doc: Doc, c: Candidate): { kind: 'jpeg' | 'gray'; width: number; height: number; data: Uint8Array } | null {
  const d = c.stream.dict;
  const w = doc.num(d.v.get('Width'));
  const h = doc.num(d.v.get('Height'));
  if (w === null || h === null || !Number.isInteger(w) || !Number.isInteger(h)) return null;
  if (w < PDF_SCAN_LIMITS.minSide || h < PDF_SCAN_LIMITS.minSide || w * h > PDF_SCAN_LIMITS.maxPixels) return null;
  const decoded = decodeImage(doc, c.stream);
  if (!decoded) return null;
  if ('jpeg' in decoded) return { kind: 'jpeg', width: w, height: h, data: decoded.jpeg };
  const mask = doc.resolve(d.v.get('ImageMask')) === true;
  const bpc = mask ? 1 : (doc.num(d.v.get('BitsPerComponent')) ?? 8);
  const cs = mask ? { n: 1 as const } : colorSpace(doc, d.v.get('ColorSpace'), c.resources);
  if (!cs) return null;
  const decode = doc.array(d.v.get('Decode'));
  const invert = !cs.palette && decode !== null && decode.length >= 2 && (doc.num(decode[0]) ?? 0) > (doc.num(decode[1]) ?? 1);
  const gray = toGray(decoded.raw, w, h, bpc, cs, invert);
  return gray ? { kind: 'gray', width: w, height: h, data: gray } : null;
}

/** Images peintes par le contenu d'une page (formulaires compris), avec leur matrice. */
function collectImages(
  doc: Doc,
  data: Uint8Array,
  resources: PDict | null,
  init: Matrix,
  depth: number,
  out: Candidate[],
  active: Set<PStream>,
): void {
  const lx = new Lexer(data);
  let ctm = init;
  const stack: Matrix[] = [];
  let ops: (PObj | POp)[] = [];
  for (let t = lx.token(); t !== undefined; t = lx.token()) {
    if (!isOp(t)) {
      ops.push(lx.value(t));
      if (ops.length > 1024) ops = ops.slice(-64);
      continue;
    }
    const last = ops[ops.length - 1];
    switch (t.v) {
      case 'q':
        if (stack.length < 64) stack.push(ctm);
        break;
      case 'Q':
        ctm = stack.pop() ?? ctm;
        break;
      case 'cm': {
        const n = ops.slice(-6);
        if (n.length === 6 && n.every((x) => typeof x === 'number')) ctm = mul(n as Matrix, ctm);
        break;
      }
      case 'Do': {
        const xo = isName(last) ? doc.resolve(doc.dict(resources?.v.get('XObject'))?.v.get(last.v)) : null;
        if (!isStream(xo)) break;
        const subtype = nameOf(xo.dict.v.get('Subtype'));
        if (subtype === 'Image' && out.length < 256) {
          out.push({ stream: xo, ctm, resources, area: Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2]) });
        } else if (subtype === 'Form' && depth < PDF_LIMITS.maxFormDepth && !active.has(xo)) {
          const content = doc.decode(xo);
          if (!content) break;
          const matrix = doc.array(xo.dict.v.get('Matrix'));
          const mm = matrix && matrix.length === 6 && matrix.every((x) => typeof x === 'number') ? (matrix as Matrix) : IDENTITY;
          active.add(xo);
          try {
            collectImages(doc, content, doc.dict(xo.dict.v.get('Resources')) ?? resources, mul(mm, ctm), depth + 1, out, active);
          } finally {
            active.delete(xo);
          }
        }
        break;
      }
      case 'BI':
        skipInlineImage(lx);
        break;
      default:
        break;
    }
    ops = [];
  }
}

/** Rotation de la page (/Rotate, héritable), multiple de 90 seulement. */
function pageRotation(doc: Doc, page: PDict): PdfRotation {
  let d: PDict | null = page;
  for (let i = 0; i < 32 && d; i++) {
    const r = doc.num(d.v.get('Rotate'));
    if (r !== null) return Number.isInteger(r) && r % 90 === 0 ? ((((r % 360) + 360) % 360) as PdfRotation) : 0;
    d = doc.dict(d.v.get('Parent'));
  }
  return 0;
}

/**
 * Images des pages d'un PDF scanné, pour la reconnaissance de texte (ADR-0047) : sur chacune des premières pages, la plus
 * grande image peinte et lisible (JPEG transmis tel quel ; gris, RVB, CMJN, ICC ou indexée convertie en niveaux de gris).
 * Aucun envoi ; lève PdfError si le fichier ne peut pas être lu ou si aucune page n'a d'image lisible.
 */
export function readPdfPageImages(bytes: Uint8Array, maxPages: number = PDF_SCAN_LIMITS.maxPages): PdfScan {
  if (bytes.length > PDF_LIMITS.maxBytes) throw new PdfError('too_large');
  if (!latin1(bytes, 0, Math.min(1024, bytes.length)).includes('%PDF-')) throw new PdfError('not_pdf');
  const doc = new Doc(bytes);
  if (doc.encrypted) throw new PdfError('encrypted');
  const pages = doc.pages();
  if (pages.length === 0) throw malformed();
  const images: PdfPageImage[] = [];
  const missing: number[] = [];
  pages.slice(0, maxPages).forEach((page, index) => {
    let found: PdfPageImage | null = null;
    try {
      const contents = doc.resolve(page.dict.v.get('Contents'));
      const streams = Array.isArray(contents) ? contents.map((c) => doc.resolve(c)) : [contents];
      const parts: Uint8Array[] = [];
      for (const s of streams) {
        const data = isStream(s) ? doc.decode(s) : null;
        if (data) parts.push(data, Uint8Array.of(0x0a));
      }
      const candidates: Candidate[] = [];
      collectImages(
        doc,
        concat(
          parts,
          parts.reduce((n, p) => n + p.length, 0),
        ),
        page.resources,
        IDENTITY,
        0,
        candidates,
        new Set(),
      );
      // Tri stable : à aire égale, la première image peinte l'emporte.
      const ordered = candidates.map((c, i) => ({ c, i })).sort((a, b) => b.c.area - a.c.area || a.i - b.i);
      for (const { c } of ordered.slice(0, PDF_SCAN_LIMITS.maxCandidates)) {
        const img = convertImage(doc, c);
        if (!img) continue;
        const rotation = ((orientation(c.ctm) + pageRotation(doc, page.dict)) % 360) as PdfRotation;
        if (img.kind === 'gray') {
          const r = rotateGray(img.data, img.width, img.height, rotation);
          found = { page: index + 1, kind: 'gray', width: r.width, height: r.height, rotation: 0, data: r.data };
        } else found = { page: index + 1, kind: 'jpeg', width: img.width, height: img.height, rotation, data: img.data };
        break;
      }
    } catch (e) {
      if (e instanceof PdfError && e.kind !== 'malformed') throw e;
    }
    if (found) images.push(found);
    else missing.push(index + 1);
  });
  if (images.length === 0) throw new PdfError('no_image');
  return { pages: pages.length, images, missing, skipped: Math.max(0, pages.length - maxPages) };
}
