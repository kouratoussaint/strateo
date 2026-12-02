/**
 * Tables de caractères des polices PDF simples (ISO 32000-1, annexe D) et noms de glyphes courants.
 * Parité stricte avec apps/android/lib/imports/pdf_encodings.dart (ADR-0036).
 */

/** Noms de glyphes de WinAnsiEncoding, codes 0x20 à 0xFF (vide = code non défini). */
const WIN_ANSI_NAMES = (
  'space exclam quotedbl numbersign dollar percent ampersand quotesingle parenleft parenright asterisk plus comma ' +
  'hyphen period slash zero one two three four five six seven eight nine colon semicolon less equal greater ' +
  'question at A B C D E F G H I J K L M N O P Q R S T U V W X Y Z bracketleft backslash bracketright ' +
  'asciicircum underscore grave a b c d e f g h i j k l m n o p q r s t u v w x y z braceleft bar braceright ' +
  'asciitilde - Euro - quotesinglbase florin quotedblbase ellipsis dagger daggerdbl circumflex perthousand Scaron ' +
  'guilsinglleft OE - Zcaron - - quoteleft quoteright quotedblleft quotedblright bullet endash emdash tilde ' +
  'trademark scaron guilsinglright oe - zcaron Ydieresis nbspace exclamdown cent sterling currency yen brokenbar ' +
  'section dieresis copyright ordfeminine guillemotleft logicalnot sfthyphen registered macron degree plusminus ' +
  'twosuperior threesuperior acute mu paragraph periodcentered cedilla onesuperior ordmasculine guillemotright ' +
  'onequarter onehalf threequarters questiondown Agrave Aacute Acircumflex Atilde Adieresis Aring AE Ccedilla ' +
  'Egrave Eacute Ecircumflex Edieresis Igrave Iacute Icircumflex Idieresis Eth Ntilde Ograve Oacute Ocircumflex ' +
  'Otilde Odieresis multiply Oslash Ugrave Uacute Ucircumflex Udieresis Yacute Thorn germandbls agrave aacute ' +
  'acircumflex atilde adieresis aring ae ccedilla egrave eacute ecircumflex edieresis igrave iacute icircumflex ' +
  'idieresis eth ntilde ograve oacute ocircumflex otilde odieresis divide oslash ugrave uacute ucircumflex ' +
  'udieresis yacute thorn ydieresis'
).split(' ');

/** Caractères 0x80 à 0x9F de WinAnsiEncoding (Windows-1252) ; « \0 » = non défini. */
const WIN_ANSI_80 = '€\0‚ƒ„…†‡ˆ‰Š‹Œ\0Ž\0\0‘’“”•–—˜™š›œ\0žŸ';

/** Caractères 0x80 à 0xFF de MacRomanEncoding. */
const MAC_ROMAN_80 =
  'ÄÅÇÉÑÖÜáàâäãåçéèêëíìîïñóòôöõúùûü†°¢£§•¶ß®©™´¨≠ÆØ∞±≤≥¥µ∂∑∏π∫ªºΩæø¿¡¬√ƒ≈∆«»…\u00a0ÀÃÕŒœ–—“”‘’÷◊ÿŸ⁄¤‹›ﬁﬂ‡·‚„‰ÂÊÁËÈÍÎÏÌÓÔ\uf8ffÒÚÛÙıˆ˜¯˘˙˚¸˝˛ˇ';

/** StandardEncoding au-delà de l'ASCII : code → caractère. */
const STANDARD_HIGH: ReadonlyArray<readonly [number, string]> = [
  [0xa1, '¡'],
  [0xa2, '¢'],
  [0xa3, '£'],
  [0xa4, '⁄'],
  [0xa5, '¥'],
  [0xa6, 'ƒ'],
  [0xa7, '§'],
  [0xa8, '¤'],
  [0xa9, "'"],
  [0xaa, '“'],
  [0xab, '«'],
  [0xac, '‹'],
  [0xad, '›'],
  [0xae, 'fi'],
  [0xaf, 'fl'],
  [0xb1, '–'],
  [0xb2, '†'],
  [0xb3, '‡'],
  [0xb4, '·'],
  [0xb6, '¶'],
  [0xb7, '•'],
  [0xb8, '‚'],
  [0xb9, '„'],
  [0xba, '”'],
  [0xbb, '»'],
  [0xbc, '…'],
  [0xbd, '‰'],
  [0xbf, '¿'],
  [0xc1, '`'],
  [0xc2, '´'],
  [0xc3, 'ˆ'],
  [0xc4, '˜'],
  [0xc5, '¯'],
  [0xc6, '˘'],
  [0xc7, '˙'],
  [0xc8, '¨'],
  [0xca, '˚'],
  [0xcb, '¸'],
  [0xcd, '˝'],
  [0xce, '˛'],
  [0xcf, 'ˇ'],
  [0xd0, '—'],
  [0xe1, 'Æ'],
  [0xe3, 'ª'],
  [0xe8, 'Ł'],
  [0xe9, 'Ø'],
  [0xea, 'Œ'],
  [0xeb, 'º'],
  [0xf1, 'æ'],
  [0xf5, 'ı'],
  [0xf8, 'ł'],
  [0xf9, 'ø'],
  [0xfa, 'œ'],
  [0xfb, 'ß'],
];

/** Glyphes hors WinAnsi rencontrés dans les tables Differences courantes. */
const EXTRA_GLYPHS: ReadonlyArray<readonly [string, string]> = [
  ['fi', 'fi'],
  ['fl', 'fl'],
  ['ff', 'ff'],
  ['ffi', 'ffi'],
  ['ffl', 'ffl'],
  ['dotlessi', 'ı'],
  ['Lslash', 'Ł'],
  ['lslash', 'ł'],
  ['minus', '−'],
  ['fraction', '⁄'],
  ['nonbreakingspace', '\u00a0'],
  ['notequal', '≠'],
  ['infinity', '∞'],
  ['lessequal', '≤'],
  ['greaterequal', '≥'],
  ['partialdiff', '∂'],
  ['summation', '∑'],
  ['product', '∏'],
  ['pi', 'π'],
  ['integral', '∫'],
  ['Omega', 'Ω'],
  ['radical', '√'],
  ['approxequal', '≈'],
  ['Delta', '∆'],
  ['lozenge', '◊'],
  ['ring', '˚'],
  ['caron', 'ˇ'],
  ['ogonek', '˛'],
  ['hungarumlaut', '˝'],
  ['dotaccent', '˙'],
  ['breve', '˘'],
  ['Ccaron', 'Č'],
  ['ccaron', 'č'],
  ['Eogonek', 'Ę'],
  ['eogonek', 'ę'],
  ['Gbreve', 'Ğ'],
  ['gbreve', 'ğ'],
  ['Idotaccent', 'İ'],
  ['Scedilla', 'Ş'],
  ['scedilla', 'ş'],
  ['Ecaron', 'Ě'],
  ['ecaron', 'ě'],
  ['Rcaron', 'Ř'],
  ['rcaron', 'ř'],
  ['Nacute', 'Ń'],
  ['nacute', 'ń'],
  ['Sacute', 'Ś'],
  ['sacute', 'ś'],
  ['Zacute', 'Ź'],
  ['zacute', 'ź'],
  ['Zdotaccent', 'Ż'],
  ['zdotaccent', 'ż'],
  ['Aogonek', 'Ą'],
  ['aogonek', 'ą'],
  ['Cacute', 'Ć'],
  ['cacute', 'ć'],
  ['Eng', 'Ŋ'],
  ['eng', 'ŋ'],
  ['Uring', 'Ů'],
  ['uring', 'ů'],
  ['quotereversed', '‛'],
  ['commaaccent', ','],
  ['afii61289', 'ℓ'],
  ['estimated', '℮'],
  ['numero', '№'],
  ['arrowright', '→'],
  ['arrowleft', '←'],
  ['checkmark', '✓'],
  ['figuredash', '‒'],
  ['onethird', '⅓'],
  ['twothirds', '⅔'],
];

const GLYPHS: ReadonlyMap<string, string> = (() => {
  const m = new Map<string, string>();
  const win = winAnsiTable();
  for (let i = 0; i < WIN_ANSI_NAMES.length; i++) {
    const name = WIN_ANSI_NAMES[i] as string;
    const ch = win[0x20 + i];
    if (name !== '-' && ch !== null && ch !== undefined && !m.has(name)) m.set(name, ch);
  }
  for (const [name, ch] of EXTRA_GLYPHS) m.set(name, ch);
  return m;
})();

/** Caractère d'un nom de glyphe (liste courante, uniXXXX, uXXXX[XX], suffixes et ligatures « a_b »), null si inconnu. */
export function glyphToUnicode(name: string): string | null {
  const known = GLYPHS.get(name);
  if (known !== undefined) return known;
  const uni = /^uni((?:[0-9A-F]{4})+)$/.exec(name);
  if (uni) {
    let out = '';
    for (let i = 0; i < (uni[1] as string).length; i += 4) {
      const v = parseInt((uni[1] as string).slice(i, i + 4), 16);
      if (v >= 0xd800 && v <= 0xdfff) return null;
      out += String.fromCharCode(v);
    }
    return out;
  }
  const u = /^u([0-9A-F]{4,6})$/.exec(name);
  if (u) {
    const v = parseInt(u[1] as string, 16);
    return v <= 0x10ffff && (v < 0xd800 || v > 0xdfff) ? String.fromCodePoint(v) : null;
  }
  const dot = name.indexOf('.');
  if (dot > 0) return glyphToUnicode(name.slice(0, dot));
  if (name.includes('_')) {
    let out = '';
    for (const part of name.split('_')) {
      const ch = glyphToUnicode(part);
      if (ch === null) return null;
      out += ch;
    }
    return out;
  }
  return null;
}

export type EncodingTable = (string | null)[];

function asciiTable(): EncodingTable {
  const t: EncodingTable = new Array<string | null>(256).fill(null);
  for (let c = 0x20; c < 0x7f; c++) t[c] = String.fromCharCode(c);
  t[0x09] = '\t';
  t[0x0a] = '\n';
  t[0x0d] = '\n';
  return t;
}

export function winAnsiTable(): EncodingTable {
  const t = asciiTable();
  for (let c = 0x80; c < 0xa0; c++) {
    const ch = WIN_ANSI_80[c - 0x80] as string;
    t[c] = ch === '\0' ? null : ch;
  }
  for (let c = 0xa0; c <= 0xff; c++) t[c] = String.fromCharCode(c);
  return t;
}

export function macRomanTable(): EncodingTable {
  const t = asciiTable();
  for (let c = 0x80; c <= 0xff; c++) t[c] = MAC_ROMAN_80[c - 0x80] as string;
  return t;
}

export function standardTable(): EncodingTable {
  const t = asciiTable();
  t[0x27] = '’';
  t[0x60] = '‘';
  for (const [c, ch] of STANDARD_HIGH) t[c] = ch;
  return t;
}

/** Table de base nommée dans le dictionnaire /Encoding, null si inconnue. */
export function namedTable(name: string): EncodingTable | null {
  switch (name) {
    case 'WinAnsiEncoding':
      return winAnsiTable();
    case 'MacRomanEncoding':
    case 'MacExpertEncoding':
      return macRomanTable();
    case 'StandardEncoding':
      return standardTable();
    default:
      return null;
  }
}
