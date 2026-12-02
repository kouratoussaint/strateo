import 'dart:convert';
import 'dart:io' show ZLibDecoder;
import 'dart:math' as math;
import 'dart:typed_data';

import 'pdf_encodings.dart';

/// Lecture du texte d'un PDF textuel sur l'appareil (ADR-0036) : aucun envoi, aucune exécution (JavaScript, formulaires,
/// liens et pièces jointes ignorés). Lecteur minimal : objets (y compris flux d'objets), arbre des pages, flux de contenu
/// (Flate, ASCIIHex, ASCII85), polices simples et composites (tables ToUnicode, encodages standard, Differences).
/// Le texte extrait est une donnée à vérifier par l'utilisateur, jamais une instruction.
/// Parité stricte avec apps/web/src/imports/pdf.ts (mêmes jeux d'essai dans tests/fixtures/imports/pdf).
abstract final class PdfLimits {
  static const maxBytes = 10 * 1024 * 1024;
  static const maxPages = 200;
  static const maxObjects = 100000;

  /// Taille décompressée d'un flux, puis de l'ensemble des flux (« bombes » de compression refusées).
  static const maxStreamBytes = 20 * 1024 * 1024;
  static const maxInflatedBytes = 60 * 1024 * 1024;
  static const maxChars = 200000;
  static const maxFormDepth = 4;
  static const maxNesting = 64;
}

enum PdfErrorKind {
  tooLarge('PDF trop volumineux : 10 Mo au maximum (contenu décompressé limité).'),
  notPdf('Ce fichier n’est pas un PDF.'),
  encrypted('Ce PDF est protégé : enregistrez-en une copie sans protection ou saisissez le texte.'),
  noText(
    'Aucun texte dans ce PDF (document scanné ou composé d’images) : utilisez des captures ou saisissez le texte.',
  ),
  noImage(
    'Aucun texte dans ce PDF, et ses pages n’ont pas pu être lues comme images (compression non prise en charge) : '
    'utilisez des captures ou saisissez le texte.',
  ),
  unreadable(
    'Le texte de ce PDF n’a pas pu être décodé (polices sans correspondance de caractères) : saisissez le texte.',
  ),
  tooManyPages('Trop de pages : 200 au maximum.'),
  malformed('Le PDF est illisible ou endommagé.');

  const PdfErrorKind(this.message);
  final String message;
}

class PdfError implements Exception {
  const PdfError(this.kind);
  final PdfErrorKind kind;

  @override
  String toString() => 'PdfError(${kind.name})';
}

/// Paragraphe extrait, dans l'ordre du fichier.
class PdfBlock {
  const PdfBlock(this.page, this.text);
  final int page;
  final String text;
}

class PdfText {
  const PdfText({required this.pages, required this.blocks, required this.incomplete, required this.truncated});

  final int pages;
  final List<PdfBlock> blocks;

  /// Une partie du texte n'a pas pu être décodée (police, filtre ou contenu non pris en charge).
  final bool incomplete;

  /// Texte tronqué à PdfLimits.maxChars caractères.
  final bool truncated;
}

// ---------------------------------------------------------------------------------------------------------------------
// Objets PDF : null, bool, num, _Name, _Str, _Ref, _Dict, _Stream, List<Object?> ; _Op et _Mark au niveau lexical.

final class _Name {
  const _Name(this.v);
  final String v;
}

final class _Str {
  const _Str(this.v);
  final Uint8List v;
}

final class _Ref {
  const _Ref(this.n);
  final int n;
}

final class _Dict {
  _Dict(this.v);
  final Map<String, Object?> v;
}

final class _Stream {
  _Stream(this.dict, this.raw);
  final _Dict dict;
  final Uint8List raw;
}

final class _Op {
  const _Op(this.v);
  final String v;
}

enum _Mark { open, close, dopen, dclose }

bool _isOp(Object? t, [String? v]) => t is _Op && (v == null || t.v == v);

PdfError _malformed() => const PdfError(PdfErrorKind.malformed);

bool _isInt(Object? n) => n is int || (n is double && n.isFinite && n == n.truncateToDouble());

String _latin1(Uint8List b, [int start = 0, int? end]) =>
    latin1.decode(Uint8List.sublistView(b, start, end ?? b.length));

bool _isWs(int c) => c == 0x20 || c == 0x0a || c == 0x0d || c == 0x09 || c == 0x0c || c == 0x00;
bool _isDelim(int c) =>
    c == 0x28 ||
    c == 0x29 ||
    c == 0x3c ||
    c == 0x3e ||
    c == 0x5b ||
    c == 0x5d ||
    c == 0x7b ||
    c == 0x7d ||
    c == 0x2f ||
    c == 0x25;
bool _isRegular(int c) => !_isWs(c) && !_isDelim(c);

int _hexVal(int c) {
  if (c >= 0x30 && c <= 0x39) return c - 0x30;
  if (c >= 0x41 && c <= 0x46) return c - 0x37;
  if (c >= 0x61 && c <= 0x66) return c - 0x57;
  return -1;
}

final _number = RegExp(r'^[+-]?(?:\d+\.?\d*|\.\d+)$');
final _numericGarbage = RegExp(r'^[+\-.\d]+$');

num _parseNumber(String word) {
  final w = word.endsWith('.') ? word.substring(0, word.length - 1) : word;
  return int.tryParse(w) ?? double.parse(w);
}

class _Lexer {
  _Lexer(this.b, [this.p = 0, int? end]) : end = end ?? b.length;

  final Uint8List b;
  final int end;
  int p;

  void skipWs() {
    while (p < end) {
      final c = b[p];
      if (_isWs(c)) {
        p++;
      } else if (c == 0x25) {
        while (p < end && b[p] != 0x0a && b[p] != 0x0d) {
          p++;
        }
      } else {
        break;
      }
    }
  }

  /// Jeton suivant ; null en fin de données (les valeurs PDF « null » sont rendues par [_nullToken]).
  Object? token() {
    for (;;) {
      skipWs();
      if (p >= end) return _eof;
      final c = b[p];
      if (c == 0x5b) {
        p++;
        return _Mark.open;
      }
      if (c == 0x5d) {
        p++;
        return _Mark.close;
      }
      if (c == 0x3c) {
        if (p + 1 < end && b[p + 1] == 0x3c) {
          p += 2;
          return _Mark.dopen;
        }
        return _hexString();
      }
      if (c == 0x3e) {
        if (p + 1 < end && b[p + 1] == 0x3e) {
          p += 2;
          return _Mark.dclose;
        }
        p++;
        continue;
      }
      if (c == 0x28) return _literal();
      if (c == 0x2f) return _name();
      if (c == 0x29 || c == 0x7b || c == 0x7d) {
        p++;
        continue;
      }
      final s = p;
      while (p < end && _isRegular(b[p])) {
        p++;
      }
      final word = _latin1(b, s, p);
      if (_number.hasMatch(word)) return _parseNumber(word);
      if (_numericGarbage.hasMatch(word)) return 0;
      if (word == 'true') return true;
      if (word == 'false') return false;
      if (word == 'null') return _nullToken;
      return _Op(word);
    }
  }

  _Str _literal() {
    var q = p + 1;
    var depth = 1;
    final out = BytesBuilder(copy: false);
    while (q < end) {
      final c = b[q++];
      if (c == 0x5c) {
        if (q >= end) break;
        final e = b[q++];
        if (e == 0x6e) {
          out.addByte(0x0a);
        } else if (e == 0x72) {
          out.addByte(0x0d);
        } else if (e == 0x74) {
          out.addByte(0x09);
        } else if (e == 0x62) {
          out.addByte(0x08);
        } else if (e == 0x66) {
          out.addByte(0x0c);
        } else if (e == 0x0d) {
          if (q < end && b[q] == 0x0a) q++;
        } else if (e == 0x0a) {
          // continuation de ligne
        } else if (e >= 0x30 && e <= 0x37) {
          var v = e - 0x30;
          for (var k = 0; k < 2 && q < end && b[q] >= 0x30 && b[q] <= 0x37; k++) {
            v = v * 8 + (b[q++] - 0x30);
          }
          out.addByte(v & 0xff);
        } else {
          out.addByte(e);
        }
      } else if (c == 0x28) {
        depth++;
        out.addByte(c);
      } else if (c == 0x29) {
        depth--;
        if (depth == 0) break;
        out.addByte(c);
      } else if (c == 0x0d) {
        if (q < end && b[q] == 0x0a) q++;
        out.addByte(0x0a);
      } else {
        out.addByte(c);
      }
    }
    p = q;
    return _Str(out.takeBytes());
  }

  _Str _hexString() {
    var q = p + 1;
    final out = BytesBuilder(copy: false);
    var hi = -1;
    while (q < end) {
      final c = b[q++];
      if (c == 0x3e) break;
      final v = _hexVal(c);
      if (v < 0) continue;
      if (hi < 0) {
        hi = v;
      } else {
        out.addByte(hi * 16 + v);
        hi = -1;
      }
    }
    if (hi >= 0) out.addByte(hi * 16);
    p = q;
    return _Str(out.takeBytes());
  }

  _Name _name() {
    var q = p + 1;
    final out = BytesBuilder(copy: false);
    while (q < end && _isRegular(b[q])) {
      final c = b[q++];
      if (c == 0x23 && q + 1 < end && _hexVal(b[q]) >= 0 && _hexVal(b[q + 1]) >= 0) {
        out.addByte(_hexVal(b[q]) * 16 + _hexVal(b[q + 1]));
        q += 2;
      } else {
        out.addByte(c);
      }
    }
    p = q;
    return _Name(latin1.decode(out.takeBytes()));
  }

  /// Objet complet à partir d'un jeton déjà lu ; un opérateur isolé est renvoyé tel quel.
  Object? value(Object? t, [int depth = 0]) {
    if (depth > PdfLimits.maxNesting) throw _malformed();
    if (identical(t, _eof)) throw _malformed();
    if (identical(t, _nullToken)) return null;
    if (t is num) {
      if (_isInt(t) && t >= 0) {
        final save = p;
        final t2 = token();
        if (t2 is num && _isInt(t2) && t2 >= 0 && _isOp(token(), 'R')) return _Ref(t.toInt());
        p = save;
      }
      return t;
    }
    if (t == _Mark.open) {
      final arr = <Object?>[];
      for (;;) {
        final n = token();
        if (identical(n, _eof)) throw _malformed();
        if (n == _Mark.close) return arr;
        if (n == _Mark.dclose) continue;
        final v = value(n, depth + 1);
        if (v is! _Op) arr.add(v);
      }
    }
    if (t == _Mark.dopen) {
      final m = <String, Object?>{};
      for (;;) {
        final kt = token();
        if (identical(kt, _eof)) throw _malformed();
        if (kt == _Mark.dclose) return _Dict(m);
        if (kt is! _Name) continue;
        final vt = token();
        if (identical(vt, _eof)) throw _malformed();
        if (vt == _Mark.dclose) {
          m[kt.v] = null;
          return _Dict(m);
        }
        final v = value(vt, depth + 1);
        m[kt.v] = v is _Op ? null : v;
      }
    }
    if (t == _Mark.close || t == _Mark.dclose) return null;
    return t;
  }
}

/// Fin des données et valeur PDF « null » (distinctes de l'absence de jeton).
const _eof = _Op('\u0000eof');
const _nullToken = _Op('\u0000null');

// ---------------------------------------------------------------------------------------------------------------------
// Décompression contrôlée

class _Budget {
  int total = 0;

  void add(int n) {
    total += n;
    if (total > PdfLimits.maxInflatedBytes) throw const PdfError(PdfErrorKind.tooLarge);
  }
}

class _Collect implements Sink<List<int>> {
  _Collect(this.budget);

  final _Budget budget;
  final out = BytesBuilder();
  int size = 0;

  @override
  void add(List<int> chunk) {
    size += chunk.length;
    if (size > PdfLimits.maxStreamBytes) throw const PdfError(PdfErrorKind.tooLarge);
    budget.add(chunk.length);
    out.add(chunk);
  }

  @override
  void close() {}
}

Uint8List _inflate(Uint8List data, _Budget budget) {
  final sink = _Collect(budget);
  final zlib = data.length >= 2 && (data[0] & 0x0f) == 8 && ((data[0] << 8) | data[1]) % 31 == 0;
  try {
    final conv = ZLibDecoder(raw: !zlib).startChunkedConversion(sink);
    // Entrée découpée : la sortie de chaque appel reste bornée et la limite est vérifiée au fil de l'eau.
    for (var i = 0; i < data.length; i += 4096) {
      conv.add(Uint8List.sublistView(data, i, math.min(data.length, i + 4096)));
    }
    conv.close();
  } on PdfError {
    rethrow;
  } on Object {
    // Flux tronqué ou endommagé : la partie décodée est conservée.
  }
  return sink.out.takeBytes();
}

Uint8List _asciiHex(Uint8List data) {
  final out = BytesBuilder(copy: false);
  var hi = -1;
  for (final c in data) {
    if (c == 0x3e) break;
    final v = _hexVal(c);
    if (v < 0) continue;
    if (hi < 0) {
      hi = v;
    } else {
      out.addByte(hi * 16 + v);
      hi = -1;
    }
  }
  if (hi >= 0) out.addByte(hi * 16);
  return out.takeBytes();
}

Uint8List _ascii85(Uint8List data) {
  final out = BytesBuilder(copy: false);
  final group = <int>[];
  void flush(int n) {
    while (group.length < 5) {
      group.add(84);
    }
    var v = 0;
    for (final g in group) {
      v = (v * 85 + g) & 0xffffffff;
    }
    final bytes = [(v >> 24) & 0xff, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff];
    for (var i = 0; i < n; i++) {
      out.addByte(bytes[i]);
    }
    group.clear();
  }

  for (var i = 0; i < data.length; i++) {
    final c = data[i];
    if (c == 0x7e) break;
    if (_isWs(c)) continue;
    if (c == 0x7a && group.isEmpty) {
      out.add(const [0, 0, 0, 0]);
      continue;
    }
    if (c < 0x21 || c > 0x75) continue;
    group.add(c - 0x21);
    if (group.length == 5) flush(4);
  }
  if (group.length > 1) flush(group.length - 1);
  return out.takeBytes();
}

// ---------------------------------------------------------------------------------------------------------------------
// Document

final _objHeader = RegExp(r'(?<![0-9])(\d{1,10})[ \t\r\n\f\x00]+(\d{1,5})[ \t\r\n\f\x00]+obj\b');
final _trailer = RegExp(r'trailer[ \t\r\n\f\x00]*<<');

String? _nameOf(Object? o) => o is _Name ? o.v : null;

class _Page {
  const _Page(this.dict, this.resources);
  final _Dict dict;
  final _Dict? resources;
}

class _Doc {
  _Doc(this.bytes) {
    final src = _latin1(bytes);
    final trailers = <(int, _Dict)>[];
    var pos = 0;
    for (;;) {
      final m = _objHeader.allMatches(src, pos).firstOrNull;
      if (m == null) break;
      pos = m.end;
      try {
        final lx = _Lexer(bytes, pos);
        var value = lx.value(lx.token());
        if (value is _Op) value = null;
        lx.skipWs();
        if (value is _Dict && src.startsWith('stream', lx.p)) {
          var start = lx.p + 6;
          if (start + 1 < bytes.length && bytes[start] == 0x0d && bytes[start + 1] == 0x0a) {
            start += 2;
          } else if (start < bytes.length && (bytes[start] == 0x0a || bytes[start] == 0x0d)) {
            start += 1;
          }
          var end = -1;
          final length = value.v['Length'];
          if (length is num && _isInt(length) && length >= 0 && start + length <= bytes.length) {
            var q = start + length.toInt();
            while (q < bytes.length && _isWs(bytes[q])) {
              q++;
            }
            if (src.startsWith('endstream', q)) {
              end = start + length.toInt();
              pos = q + 9;
            }
          }
          if (end < 0) {
            final idx = src.indexOf('endstream', math.min(start, src.length));
            end = idx < 0 ? bytes.length : idx;
            pos = idx < 0 ? bytes.length : idx + 9;
            if (end > start && bytes[end - 1] == 0x0a) end--;
            if (end > start && bytes[end - 1] == 0x0d) end--;
          }
          final stream = _Stream(value, Uint8List.sublistView(bytes, math.min(start, end), end));
          if (_nameOf(value.v['Type']) == 'XRef') trailers.add((m.start, value));
          _set(int.parse(m.group(1)!), stream);
        } else {
          pos = math.max(pos, lx.p);
          _set(int.parse(m.group(1)!), value);
        }
      } on PdfError catch (e) {
        if (e.kind != PdfErrorKind.malformed) rethrow;
      } on Object {
        // objet illisible : ignoré
      }
    }
    for (final t in _trailer.allMatches(src)) {
      try {
        final lx = _Lexer(bytes, t.end - 2);
        final d = lx.value(lx.token());
        if (d is _Dict) trailers.add((t.start, d));
      } on PdfError catch (e) {
        if (e.kind != PdfErrorKind.malformed) rethrow;
      } on Object {
        // dictionnaire de fin illisible : ignoré
      }
    }
    trailers.sort((a, b) => a.$1.compareTo(b.$1));
    for (final (_, d) in trailers) {
      if (d.v.containsKey('Encrypt') && d.v['Encrypt'] != null) encrypted = true;
      if (d.v.containsKey('Root')) root = d.v['Root'];
    }
    _expandObjectStreams();
  }

  final Uint8List bytes;
  final objects = <int, Object?>{};
  final budget = _Budget();
  bool encrypted = false;
  Object? root;

  void _set(int n, Object? v) {
    if (!objects.containsKey(n) && objects.length >= PdfLimits.maxObjects) {
      throw const PdfError(PdfErrorKind.tooLarge);
    }
    objects[n] = v;
  }

  void _expandObjectStreams() {
    for (final o in objects.values.toList()) {
      if (o is! _Stream || _nameOf(o.dict.v['Type']) != 'ObjStm') continue;
      final data = decode(o);
      if (data == null) continue;
      final n = (number(o.dict.v['N']) ?? 0).toInt();
      final first = (number(o.dict.v['First']) ?? 0).toInt();
      if (first <= 0 || first > data.length) continue;
      final header = _Lexer(data, 0, first);
      final entries = <(int, int)>[];
      for (var i = 0; i < n && i < PdfLimits.maxObjects; i++) {
        final numTok = header.token();
        final off = header.token();
        if (numTok is! num || off is! num) break;
        entries.add((numTok.toInt(), off.toInt()));
      }
      for (final (objNum, off) in entries) {
        if (objects.containsKey(objNum) || first + off >= data.length) continue;
        try {
          final lx = _Lexer(data, first + off);
          final v = lx.value(lx.token());
          _set(objNum, v is _Op ? null : v);
        } on PdfError catch (e) {
          if (e.kind != PdfErrorKind.malformed) rethrow;
        } on Object {
          // objet illisible : ignoré
        }
      }
    }
  }

  Object? resolve(Object? o) {
    var cur = o;
    for (var i = 0; i < 16 && cur is _Ref; i++) {
      cur = objects[cur.n];
    }
    return cur is _Ref ? null : cur;
  }

  _Dict? dict(Object? o) {
    final r = resolve(o);
    if (r is _Dict) return r;
    if (r is _Stream) return r.dict;
    return null;
  }

  Object? get(_Dict? d, String key) => d == null ? null : resolve(d.v[key]);

  num? number(Object? o) {
    final r = resolve(o);
    return r is num ? r : null;
  }

  List<Object?>? array(Object? o) {
    final r = resolve(o);
    return r is List<Object?> ? r : null;
  }

  /// Flux décodé ; null si un filtre n'est pas pris en charge (images, LZW, prédicteurs…).
  Uint8List? decode(_Stream s) {
    final f = resolve(s.dict.v['Filter']);
    final filters = f == null ? const <Object?>[] : (f is List<Object?> ? [for (final x in f) resolve(x)] : [f]);
    final parms = resolve(s.dict.v['DecodeParms']);
    final parmList = parms is List<Object?> ? [for (final x in parms) dict(x)] : [dict(parms)];
    var data = s.raw;
    for (var i = 0; i < filters.length; i++) {
      final name = _nameOf(filters[i]);
      if (name == 'FlateDecode' || name == 'Fl') {
        final predictor = number(i < parmList.length ? parmList[i]?.v['Predictor'] : null);
        if (predictor != null && predictor > 1) return null;
        data = _inflate(data, budget);
      } else if (name == 'ASCIIHexDecode' || name == 'AHx') {
        data = _asciiHex(data);
      } else if (name == 'ASCII85Decode' || name == 'A85') {
        data = _ascii85(data);
      } else {
        return null;
      }
    }
    return data;
  }

  /// Pages dans l'ordre de l'arbre, avec leurs ressources (héritées au besoin).
  List<_Page> pages() {
    final out = <_Page>[];
    final seen = Set<_Dict>.identity();
    void walk(Object? node, _Dict? inherited, int depth) {
      final d = dict(node);
      if (d == null || seen.contains(d) || depth > 32) return;
      seen.add(d);
      final resources = dict(d.v['Resources']) ?? inherited;
      final kids = array(d.v['Kids']);
      final type = _nameOf(get(d, 'Type'));
      if (type == 'Pages' || (type != 'Page' && kids != null)) {
        for (final k in kids ?? const <Object?>[]) {
          walk(k, resources, depth + 1);
        }
        return;
      }
      out.add(_Page(d, resources));
      if (out.length > PdfLimits.maxPages) throw const PdfError(PdfErrorKind.tooManyPages);
    }

    walk(get(dict(root), 'Pages'), null, 0);
    if (out.isNotEmpty) return out;
    // Arbre absent ou cassé : pages trouvées dans le fichier, par numéro d'objet.
    final numbers = objects.keys.toList()..sort();
    for (final n in numbers) {
      final d = dict(objects[n]);
      if (d == null || _nameOf(get(d, 'Type')) != 'Page') continue;
      var resources = dict(d.v['Resources']);
      var parent = dict(d.v['Parent']);
      for (var i = 0; i < 32 && resources == null && parent != null; i++) {
        resources = dict(parent.v['Resources']);
        parent = dict(parent.v['Parent']);
      }
      out.add(_Page(d, resources));
      if (out.length > PdfLimits.maxPages) throw const PdfError(PdfErrorKind.tooManyPages);
    }
    return out;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Polices

class _Range {
  const _Range(this.len, this.lo, this.hi);
  final int len;
  final Uint8List lo;
  final Uint8List hi;
}

class _Font {
  const _Font({
    required this.codes,
    required this.unicode,
    required this.width,
    required this.singleByte,
    required this.approx,
  });

  final List<int> Function(Uint8List bytes) codes;
  final String? Function(int code) unicode;

  /// Avance en millièmes de cadratin.
  final num Function(int code) width;
  final bool singleByte;

  /// Largeurs inconnues (police standard non décrite) : estimation moyenne.
  final bool approx;
}

int _bytesToCode(Uint8List b) => b.fold(0, (v, x) => v * 256 + x);

String _utf16be(Uint8List b) {
  if (b.length == 1) return String.fromCharCode(b[0]);
  final out = StringBuffer();
  for (var i = 0; i + 1 < b.length; i += 2) {
    out.writeCharCode((b[i] << 8) | b[i + 1]);
  }
  if (b.length % 2 == 1) out.writeCharCode(b[b.length - 1]);
  return out.toString();
}

List<int> _splitCodes(Uint8List bytes, List<_Range> ranges, int fallbackLen) {
  final out = <int>[];
  var i = 0;
  while (i < bytes.length) {
    var len = 0;
    for (final r in ranges) {
      if (i + r.len > bytes.length) continue;
      var ok = true;
      for (var j = 0; j < r.len; j++) {
        final c = bytes[i + j];
        if (c < r.lo[j] || c > r.hi[j]) {
          ok = false;
          break;
        }
      }
      if (ok) {
        len = r.len;
        break;
      }
    }
    if (len == 0) len = math.min(fallbackLen, bytes.length - i);
    out.add(_bytesToCode(Uint8List.sublistView(bytes, i, i + len)));
    i += len;
  }
  return out;
}

class _CMap {
  const _CMap(this.ranges, this.map);
  final List<_Range> ranges;
  final Map<int, String> map;
}

_CMap _parseCMap(Uint8List data) {
  final lx = _Lexer(data);
  final ranges = <_Range>[];
  final map = <int, String>{};
  String? dst(Object? o) => o is _Str ? _utf16be(o.v) : (o is _Name ? glyphToUnicode(o.v) : null);
  Object? next() {
    final t = lx.token();
    return identical(t, _eof) ? _eof : lx.value(t);
  }

  for (var t = lx.token(); !identical(t, _eof); t = lx.token()) {
    if (_isOp(t, 'begincodespacerange')) {
      for (;;) {
        final lo = next();
        if (identical(lo, _eof) || lo is _Op) break;
        final hi = next();
        if (lo is _Str && hi is _Str && lo.v.length == hi.v.length && lo.v.isNotEmpty && lo.v.length <= 4) {
          ranges.add(_Range(lo.v.length, lo.v, hi.v));
        }
      }
    } else if (_isOp(t, 'beginbfchar')) {
      for (;;) {
        final src = next();
        if (identical(src, _eof) || src is _Op) break;
        final d = next();
        final u = identical(d, _eof) ? null : dst(d);
        if (src is _Str && u != null && map.length < 200000) map[_bytesToCode(src.v)] = u;
      }
    } else if (_isOp(t, 'beginbfrange')) {
      for (;;) {
        final lo = next();
        if (identical(lo, _eof) || lo is _Op) break;
        final hi = next();
        final d = next();
        if (lo is! _Str || hi is! _Str || identical(d, _eof)) continue;
        final a = _bytesToCode(lo.v);
        final z = _bytesToCode(hi.v);
        if (z < a || z - a > 65535) continue;
        for (var c = a; c <= z && map.length < 200000; c++) {
          if (d is List<Object?>) {
            final item = c - a < d.length ? d[c - a] : null;
            final u = item == null ? null : dst(item);
            if (u != null) map[c] = u;
          } else if (d is _Str) {
            final base = _utf16be(d.v);
            if (base.isEmpty) continue;
            final last = base.codeUnitAt(base.length - 1) + (c - a);
            if (last > 0xffff) continue;
            map[c] = base.substring(0, base.length - 1) + String.fromCharCode(last);
          }
        }
      }
    }
  }
  ranges.sort((x, y) => x.len.compareTo(y.len));
  return _CMap(ranges, map);
}

final _ucs2 = RegExp('UCS2|UTF16');

class _Fonts {
  _Fonts(this.doc);

  final _Doc doc;
  final _cache = Map<_Dict, _Font>.identity();

  _Font get(_Dict d) => _cache.putIfAbsent(d, () => _build(d));

  _CMap? _toUnicode(_Dict d) {
    final s = doc.resolve(d.v['ToUnicode']);
    if (s is! _Stream) return null;
    final data = doc.decode(s);
    return data == null ? null : _parseCMap(data);
  }

  _Font _build(_Dict d) {
    final subtype = _nameOf(doc.get(d, 'Subtype'));
    final tu = _toUnicode(d);
    if (subtype == 'Type0') {
      final enc = doc.resolve(d.v['Encoding']);
      final encName = _nameOf(enc);
      var ranges = <_Range>[];
      if (enc is _Stream) {
        final data = doc.decode(enc);
        if (data != null) ranges = _parseCMap(data).ranges;
      }
      if (ranges.isEmpty && tu != null && tu.ranges.isNotEmpty && !(encName?.startsWith('Identity') ?? false)) {
        ranges = tu.ranges;
      }
      final descendants = doc.array(d.v['DescendantFonts']);
      final desc = doc.dict(descendants == null || descendants.isEmpty ? null : descendants[0]);
      final dw = doc.number(desc?.v['DW']) ?? 1000;
      final widths = <int, num>{};
      final w = doc.array(desc?.v['W']) ?? const <Object?>[];
      for (var i = 0; i < w.length && widths.length < 100000;) {
        final first = doc.resolve(w[i]);
        final second = i + 1 < w.length ? doc.resolve(w[i + 1]) : null;
        if (first is! num) break;
        if (second is List<Object?>) {
          for (var j = 0; j < second.length; j++) {
            final v = doc.resolve(second[j]);
            if (v is num) widths[first.toInt() + j] = v;
          }
          i += 2;
        } else {
          final third = i + 2 < w.length ? doc.resolve(w[i + 2]) : null;
          if (second is! num || third is! num) break;
          for (var c = first.toInt(); c <= second && c - first <= 65535 && widths.length < 100000; c++) {
            widths[c] = third;
          }
          i += 3;
        }
      }
      final ucs2 = encName != null && _ucs2.hasMatch(encName);
      final rangesFinal = ranges;
      return _Font(
        codes: (b) => _splitCodes(b, rangesFinal, 2),
        unicode: (c) => tu?.map[c] ?? (ucs2 ? String.fromCharCode(c) : null),
        width: (c) => widths[c] ?? dw,
        singleByte: false,
        approx: false,
      );
    }
    // Police simple : table ToUnicode prioritaire, sinon encodage (de base puis Differences).
    var table = subtype == 'TrueType' ? winAnsiTable() : standardTable();
    final enc = doc.resolve(d.v['Encoding']);
    if (enc is _Name) {
      table = namedTable(enc.v) ?? table;
    } else if (enc is _Dict) {
      final base = _nameOf(doc.get(enc, 'BaseEncoding'));
      if (base != null) table = namedTable(base) ?? table;
      var code = 0;
      for (final item in doc.array(enc.v['Differences']) ?? const <Object?>[]) {
        final v = doc.resolve(item);
        if (v is num) {
          code = v.toInt();
        } else if (v is _Name) {
          if (code >= 0 && code < 256) table[code] = glyphToUnicode(v.v);
          code++;
        }
      }
    }
    final firstChar = (doc.number(d.v['FirstChar']) ?? 0).toInt();
    final widths = doc.array(d.v['Widths']);
    final missing = doc.number(doc.dict(d.v['FontDescriptor'])?.v['MissingWidth']);
    final tableFinal = table;
    return _Font(
      codes: (b) => List<int>.of(b),
      unicode: (c) => tu?.map[c] ?? (c >= 0 && c < 256 ? tableFinal[c] : null),
      width: (c) {
        if (widths == null) return 500;
        final i = c - firstChar;
        final v = i >= 0 && i < widths.length ? doc.resolve(widths[i]) : null;
        return v is num ? v : (missing ?? 500);
      },
      singleByte: true,
      approx: widths == null,
    );
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Contenu des pages

typedef _Matrix = List<double>;
const _identity = <double>[1, 0, 0, 1, 0, 0];

_Matrix _mul(_Matrix m, _Matrix n) => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
];

final _leadingSpace = RegExp(r'^\s');
final _trailingSpace = RegExp(r'\s$');

/// Texte d'une page : retours à la ligne et paragraphes déduits des positions.
class _PageText {
  final parts = <String>[];
  double _lastX = 0;
  double _lastY = 0;
  double _lastSize = 0;
  bool _started = false;
  bool _endsWithSpace = true;

  void write(String text, double x, double y, double size, double endX, bool approx) {
    if (_started && text.isNotEmpty) {
      final ref = math.max(math.max(size, _lastSize), 1);
      final dy = y - _lastY;
      if (dy.abs() > 0.5 * ref) {
        _push(dy > 0 || -dy > 1.75 * ref ? '\n\n' : '\n');
      } else {
        final dx = x - _lastX;
        final threshold = (approx ? 0.4 : 0.15) * math.max(size, 1);
        if ((dx > threshold || dx < -ref) && !_endsWithSpace && !_leadingSpace.hasMatch(text)) _push(' ');
      }
    }
    if (text.isNotEmpty) {
      _push(text);
      _started = true;
    }
    if (_started) {
      _lastX = endX;
      _lastY = y;
      _lastSize = size;
    }
  }

  void _push(String s) {
    parts.add(s);
    _endsWithSpace = _trailingSpace.hasMatch(s);
  }
}

class _GState {
  _GState({
    required this.ctm,
    this.font,
    this.size = 0,
    this.charSpacing = 0,
    this.wordSpacing = 0,
    this.hScale = 1,
    this.leading = 0,
  });

  _Matrix ctm;
  _Font? font;
  double size;
  double charSpacing;
  double wordSpacing;
  double hScale;
  double leading;

  _GState copy({_Matrix? ctm}) => _GState(
    ctm: ctm ?? this.ctm,
    font: font,
    size: size,
    charSpacing: charSpacing,
    wordSpacing: wordSpacing,
    hScale: hScale,
    leading: leading,
  );
}

class _Interpreter {
  _Interpreter(this.doc, this.fonts, this.out);

  final _Doc doc;
  final _Fonts fonts;
  final _PageText out;

  /// Codes de caractères lus, et codes sans correspondance Unicode.
  int codes = 0;
  int missing = 0;
  final _active = Set<_Stream>.identity();

  void run(Uint8List data, _Dict? resources, _GState init, int depth) {
    final lx = _Lexer(data);
    var gs = init.copy();
    final stack = <_GState>[];
    _Matrix tm = _identity;
    _Matrix tlm = _identity;
    var ops = <Object?>[];
    final fontDict = doc.dict(resources?.v['Font']);

    void show(_Str s) {
      final f = gs.font;
      if (f == null) {
        codes += s.v.length;
        missing += s.v.length;
        return;
      }
      final m0 = _mul(tm, gs.ctm);
      final size = gs.size.abs() * math.sqrt(m0[2] * m0[2] + m0[3] * m0[3]);
      final text = StringBuffer();
      for (final code in f.codes(s.v)) {
        codes++;
        final u = f.unicode(code);
        if (u == null) {
          missing++;
        } else {
          text.write(u);
        }
        final tx =
            ((f.width(code) / 1000) * gs.size + gs.charSpacing + (f.singleByte && code == 32 ? gs.wordSpacing : 0)) *
            gs.hScale;
        tm = _mul([1, 0, 0, 1, tx, 0], tm);
      }
      out.write(text.toString(), m0[4], m0[5], size, _mul(tm, gs.ctm)[4], f.approx);
    }

    void moveLine(double tx, double ty) {
      tlm = _mul([1, 0, 0, 1, tx, ty], tlm);
      tm = tlm;
    }

    List<double>? nums(int n) {
      if (ops.length < n) return null;
      final v = ops.sublist(ops.length - n);
      return v.every((x) => x is num) ? [for (final x in v) (x! as num).toDouble()] : null;
    }

    for (var t = lx.token(); !identical(t, _eof); t = lx.token()) {
      if (t is! _Op || identical(t, _nullToken)) {
        final v = lx.value(t);
        ops.add(v);
        if (ops.length > 1024) ops = ops.sublist(ops.length - 64);
        continue;
      }
      final last = ops.isEmpty ? null : ops.last;
      switch (t.v) {
        case 'q':
          if (stack.length < 64) stack.add(gs.copy());
        case 'Q':
          if (stack.isNotEmpty) gs = stack.removeLast();
        case 'cm':
          final n = nums(6);
          if (n != null) gs.ctm = _mul(n, gs.ctm);
        case 'BT':
          tm = _identity;
          tlm = _identity;
        case 'Tf':
          final name = ops.length >= 2 ? ops[ops.length - 2] : null;
          final size = ops.isNotEmpty ? ops[ops.length - 1] : null;
          if (name is _Name && size is num) {
            final fd = doc.dict(fontDict?.v[name.v]);
            gs.font = fd == null ? null : fonts.get(fd);
            gs.size = size.toDouble();
          }
        case 'TL':
          if (last is num) gs.leading = last.toDouble();
        case 'Tc':
          if (last is num) gs.charSpacing = last.toDouble();
        case 'Tw':
          if (last is num) gs.wordSpacing = last.toDouble();
        case 'Tz':
          if (last is num) gs.hScale = last / 100;
        case 'Td':
          final n = nums(2);
          if (n != null) moveLine(n[0], n[1]);
        case 'TD':
          final n = nums(2);
          if (n != null) {
            gs.leading = -n[1];
            moveLine(n[0], n[1]);
          }
        case 'Tm':
          final n = nums(6);
          if (n != null) {
            tlm = n;
            tm = tlm;
          }
        case 'T*':
          moveLine(0, -gs.leading);
        case 'Tj':
          if (last is _Str) show(last);
        case "'":
          moveLine(0, -gs.leading);
          if (last is _Str) show(last);
        case '"':
          final tail = ops.sublist(math.max(0, ops.length - 3));
          final aw = tail.isNotEmpty ? tail[0] : null;
          final ac = tail.length > 1 ? tail[1] : null;
          final s = tail.length > 2 ? tail[2] : null;
          if (aw is num) gs.wordSpacing = aw.toDouble();
          if (ac is num) gs.charSpacing = ac.toDouble();
          moveLine(0, -gs.leading);
          if (s is _Str) show(s);
        case 'TJ':
          if (last is List<Object?>) {
            for (final item in last) {
              if (item is _Str) {
                show(item);
              } else if (item is num) {
                tm = _mul([1, 0, 0, 1, (-item / 1000) * gs.size * gs.hScale, 0], tm);
              }
            }
          }
        case 'Do':
          final xo = last is _Name ? doc.resolve(doc.dict(resources?.v['XObject'])?.v[last.v]) : null;
          if (xo is _Stream &&
              _nameOf(xo.dict.v['Subtype']) == 'Form' &&
              depth < PdfLimits.maxFormDepth &&
              !_active.contains(xo)) {
            final data2 = doc.decode(xo);
            if (data2 != null) {
              final matrix = doc.array(xo.dict.v['Matrix']);
              final mm = matrix != null && matrix.length == 6 && matrix.every((x) => x is num)
                  ? [for (final x in matrix) (x! as num).toDouble()]
                  : _identity;
              _active.add(xo);
              try {
                run(data2, doc.dict(xo.dict.v['Resources']) ?? resources, gs.copy(ctm: _mul(mm, gs.ctm)), depth + 1);
              } finally {
                _active.remove(xo);
              }
            } else {
              missing++;
            }
          }
        case 'BI':
          _skipInlineImage(lx);
        default:
          break;
      }
      ops = [];
    }
  }
}

/// Image en ligne (BI … ID données EI) : données binaires sautées sans interprétation.
void _skipInlineImage(_Lexer lx) {
  for (var t = lx.token(); !identical(t, _eof); t = lx.token()) {
    if (_isOp(t, 'ID')) break;
  }
  final b = lx.b;
  var p = lx.p + 1;
  while (p + 1 < lx.end) {
    if (b[p] == 0x45 &&
        b[p + 1] == 0x49 &&
        _isWs(b[p - 1]) &&
        (p + 2 >= lx.end || _isWs(b[p + 2]) || _isDelim(b[p + 2]))) {
      lx.p = p + 2;
      return;
    }
    p++;
  }
  lx.p = lx.end;
}

// Caractères de contrôle (C0 hors saut de ligne, C1) et de remplacement retirés du texte extrait.
final _control = RegExp(r'[\u0000-\u0008\u000b-\u001f\u007f-\u009f\ufffd]');
final _paragraphs = RegExp(r'\n{2,}');
final _spaces = RegExp(r'[ \t]+');

/// Texte d'un PDF textuel, en paragraphes par page ; lève [PdfError] si le fichier ne peut pas être lu.
PdfText readPdfText(Uint8List bytes) {
  if (bytes.length > PdfLimits.maxBytes) throw const PdfError(PdfErrorKind.tooLarge);
  if (!_latin1(bytes, 0, math.min(1024, bytes.length)).contains('%PDF-')) {
    throw const PdfError(PdfErrorKind.notPdf);
  }
  final doc = _Doc(bytes);
  if (doc.encrypted) throw const PdfError(PdfErrorKind.encrypted);
  final pages = doc.pages();
  if (pages.isEmpty) throw _malformed();
  final fonts = _Fonts(doc);
  final blocks = <PdfBlock>[];
  var incomplete = false;
  var truncated = false;
  var chars = 0;
  for (var index = 0; index < pages.length && !truncated; index++) {
    final page = pages[index];
    final out = _PageText();
    final interpreter = _Interpreter(doc, fonts, out);
    try {
      final contents = doc.resolve(page.dict.v['Contents']);
      final streams = contents is List<Object?> ? [for (final c in contents) doc.resolve(c)] : [contents];
      final parts = BytesBuilder(copy: false);
      for (final s in streams) {
        if (s is! _Stream) continue;
        final data = doc.decode(s);
        if (data != null) {
          parts
            ..add(data)
            ..addByte(0x0a);
        } else {
          incomplete = true;
        }
      }
      interpreter.run(parts.takeBytes(), page.resources, _GState(ctm: _identity), 0);
    } on PdfError catch (e) {
      if (e.kind != PdfErrorKind.malformed) rethrow;
      incomplete = true;
    } on Object {
      incomplete = true;
    }
    // Quelques glyphes sans correspondance (espaces souvent omis des tables) ne rendent pas la lecture incomplète.
    if (interpreter.missing > math.max(3, interpreter.codes * 0.02)) incomplete = true;
    for (final chunk in out.parts.join().split(_paragraphs)) {
      final lines = [for (final l in chunk.split('\n')) l.replaceAll(_control, '').replaceAll(_spaces, ' ').trim()]
          .where((l) => l.isNotEmpty)
          .toList();
      if (lines.isEmpty) continue;
      var text = lines.join('\n');
      if (chars + text.length > PdfLimits.maxChars) {
        text = text.substring(0, PdfLimits.maxChars - chars).trim();
        truncated = true;
      }
      chars += text.length;
      if (text.isNotEmpty) blocks.add(PdfBlock(index + 1, text));
      if (truncated) break;
    }
  }
  if (blocks.isEmpty) throw PdfError(incomplete ? PdfErrorKind.unreadable : PdfErrorKind.noText);
  return PdfText(pages: pages.length, blocks: blocks, incomplete: incomplete, truncated: truncated);
}

// ---------------------------------------------------------------------------------------------------------------------
// Images des pages (PDF scannés, ADR-0047), à parité avec apps/web/src/imports/pdf.ts

abstract final class PdfScanLimits {
  /// Pages lues par reconnaissance de texte (au-delà : signalées, non lues).
  static const maxPages = 10;

  /// Images plus petites ignorées (logos, puces) : 32 pixels au moins de côté.
  static const minSide = 32;

  /// Au-delà, l'image d'une page n'est pas lue (mémoire de l'appareil).
  static const maxPixels = 40000000;

  /// Images essayées par page, de la plus grande à la plus petite.
  static const maxCandidates = 8;
}

enum PdfImageKind { jpeg, gray }

/// Image d'une page, à lire par reconnaissance de texte : JPEG transmis tel quel (rotation horaire à appliquer par la
/// plateforme) ou niveaux de gris 8 bits, une valeur par pixel, déjà remis à l'endroit (rotation 0).
class PdfPageImage {
  const PdfPageImage({
    required this.page,
    required this.kind,
    required this.width,
    required this.height,
    required this.rotation,
    required this.data,
  });

  final int page;
  final PdfImageKind kind;
  final int width;
  final int height;

  /// 0, 90, 180 ou 270 degrés, dans le sens horaire.
  final int rotation;
  final Uint8List data;
}

class PdfScan {
  const PdfScan({required this.pages, required this.images, required this.missing, required this.skipped});

  final int pages;
  final List<PdfPageImage> images;

  /// Pages lues sans image exploitable (pas d'image, compression non prise en charge, image trop grande).
  final List<int> missing;

  /// Pages au-delà de [PdfScanLimits.maxPages], non lues.
  final int skipped;
}

class _Candidate {
  const _Candidate(this.stream, this.ctm, this.resources, this.area);
  final _Stream stream;
  final _Matrix ctm;
  final _Dict? resources;
  final double area;
}

class _ColorSpace {
  const _ColorSpace(this.n, [this.palette]);
  final int n;
  final Uint8List? palette;
}

/// Niveau de gris d'une couleur RVB (formule entière, identique sur le Web).
int _grayOf(int r, int g, int b) => (299 * r + 587 * g + 114 * b + 500) ~/ 1000;

int _cmykGray(int c, int m, int y, int k) => _grayOf(
  ((255 - c) * (255 - k) + 127) ~/ 255,
  ((255 - m) * (255 - k) + 127) ~/ 255,
  ((255 - y) * (255 - k) + 127) ~/ 255,
);

const _imageScale = {1: 255, 2: 85, 4: 17, 8: 1};

/// Orientation de l'image dans l'espace de la page (sens horaire), déduite du vecteur « haut » de la matrice.
int _orientation(_Matrix m) {
  final c = m[2];
  final d = m[3];
  if (d.abs() >= c.abs()) return d >= 0 ? 0 : 180;
  return c > 0 ? 90 : 270;
}

(Uint8List, int, int) _rotateGray(Uint8List data, int w, int h, int rotation) {
  if (rotation == 0) return (data, w, h);
  final out = Uint8List(w * h);
  if (rotation == 180) {
    for (var i = 0; i < w * h; i++) {
      out[i] = data[w * h - 1 - i];
    }
    return (out, w, h);
  }
  // 90 : la colonne de gauche (lue de bas en haut) devient la première ligne ; 270 : l'inverse.
  for (var y2 = 0; y2 < w; y2++) {
    for (var x2 = 0; x2 < h; x2++) {
      out[y2 * h + x2] = rotation == 90 ? data[(h - 1 - x2) * w + y2] : data[x2 * w + (w - 1 - y2)];
    }
  }
  return (out, h, w);
}

Uint8List _runLength(Uint8List data, _Budget budget) {
  final out = BytesBuilder(copy: false);
  for (var i = 0; i < data.length;) {
    final n = data[i++];
    if (n == 128) break;
    if (n < 128) {
      final end = math.min(data.length, i + n + 1);
      out.add(Uint8List.sublistView(data, i, end));
      i = end;
    } else if (i < data.length) {
      out.add(Uint8List(257 - n)..fillRange(0, 257 - n, data[i++]));
    }
    if (out.length > PdfLimits.maxStreamBytes) throw const PdfError(PdfErrorKind.tooLarge);
  }
  budget.add(out.length);
  return out.takeBytes();
}

/// Prédicteurs TIFF (2, 8 bits) et PNG (10 à 15) d'un flux Flate ; null si non pris en charge.
Uint8List? _unpredict(Uint8List data, num predictor, num colors, num bpc, num columns) {
  if (!_isInt(colors) || colors < 1 || colors > 4 || !const [1, 2, 4, 8, 16].contains(bpc) || !_isInt(columns)) {
    return null;
  }
  if (columns < 1) return null;
  final nColors = colors.toInt();
  final nBpc = bpc.toInt();
  final nColumns = columns.toInt();
  if (predictor == 2) {
    if (nBpc != 8) return null;
    final row = nColumns * nColors;
    final out = Uint8List.fromList(data);
    for (var r = 0; r + row <= out.length; r += row) {
      for (var i = nColors; i < row; i++) {
        out[r + i] = (out[r + i] + out[r + i - nColors]) & 0xff;
      }
    }
    return out;
  }
  if (predictor < 10) return null;
  final bpp = math.max(1, (nColors * nBpc + 7) ~/ 8);
  final row = (nColumns * nColors * nBpc + 7) ~/ 8;
  final rows = data.length ~/ (row + 1);
  final out = Uint8List(rows * row);
  for (var r = 0; r < rows; r++) {
    final type = data[r * (row + 1)];
    final src = r * (row + 1) + 1;
    final cur = r * row;
    final prev = cur - row;
    for (var i = 0; i < row; i++) {
      final left = i >= bpp ? out[cur + i - bpp] : 0;
      final up = r > 0 ? out[prev + i] : 0;
      final upLeft = r > 0 && i >= bpp ? out[prev + i - bpp] : 0;
      final int pred;
      switch (type) {
        case 0:
          pred = 0;
        case 1:
          pred = left;
        case 2:
          pred = up;
        case 3:
          pred = (left + up) >> 1;
        case 4:
          final p = left + up - upLeft;
          final pa = (p - left).abs();
          final pb = (p - up).abs();
          final pc = (p - upLeft).abs();
          pred = pa <= pb && pa <= pc ? left : (pb <= pc ? up : upLeft);
        default:
          return null;
      }
      out[cur + i] = (data[src + i] + pred) & 0xff;
    }
  }
  return out;
}

/// Données d'une image : JPEG (non décodé, premier élément vrai) ou échantillons bruts ; null si un filtre n'est pas
/// pris en charge.
(bool, Uint8List)? _decodeImage(_Doc doc, _Stream s) {
  final f = doc.resolve(s.dict.v['Filter']);
  final filters = f == null ? const <Object?>[] : (f is List<Object?> ? [for (final x in f) doc.resolve(x)] : [f]);
  final parms = doc.resolve(s.dict.v['DecodeParms']);
  final parmList = parms is List<Object?> ? [for (final x in parms) doc.dict(x)] : [doc.dict(parms)];
  var data = s.raw;
  for (var i = 0; i < filters.length; i++) {
    final name = _nameOf(filters[i]);
    final p = i < parmList.length ? parmList[i] : null;
    if (name == 'DCTDecode' || name == 'DCT') return i == filters.length - 1 ? (true, data) : null;
    if (name == 'FlateDecode' || name == 'Fl') {
      data = _inflate(data, doc.budget);
      final predictor = doc.number(p?.v['Predictor']) ?? 1;
      if (predictor > 1) {
        final out = _unpredict(
          data,
          predictor,
          doc.number(p?.v['Colors']) ?? 1,
          doc.number(p?.v['BitsPerComponent']) ?? 8,
          doc.number(p?.v['Columns']) ?? 1,
        );
        if (out == null) return null;
        data = out;
      }
    } else if (name == 'ASCIIHexDecode' || name == 'AHx') {
      data = _asciiHex(data);
    } else if (name == 'ASCII85Decode' || name == 'A85') {
      data = _ascii85(data);
    } else if (name == 'RunLengthDecode' || name == 'RL') {
      data = _runLength(data, doc.budget);
    } else {
      return null;
    }
  }
  return (false, data);
}

_ColorSpace? _colorSpace(_Doc doc, Object? o, _Dict? resources, [int depth = 0]) {
  final cs = doc.resolve(o);
  if (depth > 4) return null;
  if (cs is _Name) {
    switch (cs.v) {
      case 'DeviceGray' || 'G' || 'CalGray':
        return const _ColorSpace(1);
      case 'DeviceRGB' || 'RGB' || 'CalRGB':
        return const _ColorSpace(3);
      case 'DeviceCMYK' || 'CMYK':
        return const _ColorSpace(4);
      default:
        return _colorSpace(doc, doc.dict(resources?.v['ColorSpace'])?.v[cs.v], resources, depth + 1);
    }
  }
  if (cs is! List<Object?> || cs.isEmpty) return null;
  final head = _nameOf(doc.resolve(cs[0]));
  if (head == 'ICCBased') {
    final n = doc.number(doc.dict(cs.length > 1 ? cs[1] : null)?.v['N']);
    return n == 1 || n == 3 || n == 4 ? _ColorSpace(n!.toInt()) : null;
  }
  if (head == 'CalGray') return const _ColorSpace(1);
  if (head == 'CalRGB') return const _ColorSpace(3);
  if ((head == 'Indexed' || head == 'I') && cs.length >= 4) {
    final base = _colorSpace(doc, cs[1], resources, depth + 1);
    final hival = doc.number(cs[2]);
    if (base == null || base.palette != null || hival == null || !_isInt(hival) || hival < 0 || hival > 255) {
      return null;
    }
    final h = hival.toInt();
    final table = doc.resolve(cs[3]);
    final lookup = table is _Str ? table.v : (table is _Stream ? doc.decode(table) : null);
    if (lookup == null || lookup.length < (h + 1) * base.n) return null;
    final palette = Uint8List(h + 1);
    for (var i = 0; i <= h; i++) {
      final o2 = i * base.n;
      palette[i] = switch (base.n) {
        1 => lookup[o2],
        3 => _grayOf(lookup[o2], lookup[o2 + 1], lookup[o2 + 2]),
        _ => _cmykGray(lookup[o2], lookup[o2 + 1], lookup[o2 + 2], lookup[o2 + 3]),
      };
    }
    return _ColorSpace(1, palette);
  }
  return null;
}

/// Échantillons bruts → niveaux de gris (une valeur par pixel) ; null si la forme n'est pas prise en charge.
Uint8List? _toGray(Uint8List raw, int w, int h, int bpc, _ColorSpace cs, bool invert) {
  final comps = cs.n;
  if (comps == 1 ? !_imageScale.containsKey(bpc) : bpc != 8) return null;
  final rowBytes = (w * comps * bpc + 7) ~/ 8;
  if (raw.length < rowBytes * h) return null;
  final out = Uint8List(w * h);
  final mask = (1 << bpc) - 1;
  final scale = _imageScale[bpc] ?? 1;
  final palette = cs.palette;
  for (var y = 0; y < h; y++) {
    final row = y * rowBytes;
    for (var x = 0; x < w; x++) {
      int v;
      if (comps == 1) {
        final bit = x * bpc;
        final sample = (raw[row + (bit >> 3)] >> (8 - bpc - (bit & 7))) & mask;
        if (palette != null) {
          v = palette[math.min(sample, palette.length - 1)];
        } else {
          v = sample * scale;
          if (invert) v = 255 - v;
        }
      } else if (comps == 3) {
        final o = row + x * 3;
        v = _grayOf(raw[o], raw[o + 1], raw[o + 2]);
      } else {
        final o = row + x * 4;
        v = _cmykGray(raw[o], raw[o + 1], raw[o + 2], raw[o + 3]);
      }
      out[y * w + x] = v;
    }
  }
  return out;
}

(PdfImageKind, int, int, Uint8List)? _convertImage(_Doc doc, _Candidate c) {
  final d = c.stream.dict;
  final w = doc.number(d.v['Width']);
  final h = doc.number(d.v['Height']);
  if (w == null || h == null || !_isInt(w) || !_isInt(h)) return null;
  final width = w.toInt();
  final height = h.toInt();
  if (width < PdfScanLimits.minSide || height < PdfScanLimits.minSide || width * height > PdfScanLimits.maxPixels) {
    return null;
  }
  final decoded = _decodeImage(doc, c.stream);
  if (decoded == null) return null;
  if (decoded.$1) return (PdfImageKind.jpeg, width, height, decoded.$2);
  final isMask = doc.resolve(d.v['ImageMask']) == true;
  final bpc = isMask ? 1 : (doc.number(d.v['BitsPerComponent']) ?? 8);
  if (!_isInt(bpc)) return null;
  final cs = isMask ? const _ColorSpace(1) : _colorSpace(doc, d.v['ColorSpace'], c.resources);
  if (cs == null) return null;
  final decode = doc.array(d.v['Decode']);
  final invert =
      cs.palette == null &&
      decode != null &&
      decode.length >= 2 &&
      (doc.number(decode[0]) ?? 0) > (doc.number(decode[1]) ?? 1);
  final gray = _toGray(decoded.$2, width, height, bpc.toInt(), cs, invert);
  return gray == null ? null : (PdfImageKind.gray, width, height, gray);
}

/// Images peintes par le contenu d'une page (formulaires compris), avec leur matrice.
void _collectImages(
  _Doc doc,
  Uint8List data,
  _Dict? resources,
  _Matrix init,
  int depth,
  List<_Candidate> out,
  Set<_Stream> active,
) {
  final lx = _Lexer(data);
  var ctm = init;
  final stack = <_Matrix>[];
  var ops = <Object?>[];
  for (var t = lx.token(); !identical(t, _eof); t = lx.token()) {
    if (t is! _Op) {
      ops.add(lx.value(t));
      if (ops.length > 1024) ops = ops.sublist(ops.length - 64);
      continue;
    }
    final last = ops.isEmpty ? null : ops.last;
    switch (t.v) {
      case 'q':
        if (stack.length < 64) stack.add(ctm);
      case 'Q':
        if (stack.isNotEmpty) ctm = stack.removeLast();
      case 'cm':
        if (ops.length >= 6) {
          final n = ops.sublist(ops.length - 6);
          if (n.every((x) => x is num)) ctm = _mul([for (final x in n) (x! as num).toDouble()], ctm);
        }
      case 'Do':
        final xo = last is _Name ? doc.resolve(doc.dict(resources?.v['XObject'])?.v[last.v]) : null;
        if (xo is! _Stream) break;
        final subtype = _nameOf(xo.dict.v['Subtype']);
        if (subtype == 'Image' && out.length < 256) {
          out.add(_Candidate(xo, ctm, resources, (ctm[0] * ctm[3] - ctm[1] * ctm[2]).abs()));
        } else if (subtype == 'Form' && depth < PdfLimits.maxFormDepth && !active.contains(xo)) {
          final content = doc.decode(xo);
          if (content == null) break;
          final matrix = doc.array(xo.dict.v['Matrix']);
          final mm = matrix != null && matrix.length == 6 && matrix.every((x) => x is num)
              ? [for (final x in matrix) (x! as num).toDouble()]
              : _identity;
          active.add(xo);
          try {
            _collectImages(
              doc,
              content,
              doc.dict(xo.dict.v['Resources']) ?? resources,
              _mul(mm, ctm),
              depth + 1,
              out,
              active,
            );
          } finally {
            active.remove(xo);
          }
        }
      case 'BI':
        _skipInlineImage(lx);
      default:
        break;
    }
    ops = [];
  }
}

/// Rotation de la page (/Rotate, héritable), multiple de 90 seulement.
int _pageRotation(_Doc doc, _Dict page) {
  _Dict? d = page;
  for (var i = 0; i < 32 && d != null; i++) {
    final r = doc.number(d.v['Rotate']);
    if (r != null) return _isInt(r) && r.toInt() % 90 == 0 ? (r.toInt() % 360 + 360) % 360 : 0;
    d = doc.dict(d.v['Parent']);
  }
  return 0;
}

/// Images des pages d'un PDF scanné, pour la reconnaissance de texte (ADR-0047) : sur chacune des premières pages, la
/// plus grande image peinte et lisible (JPEG transmis tel quel ; gris, RVB, CMJN, ICC ou indexée convertie en niveaux
/// de gris). Aucun envoi ; lève [PdfError] si le fichier ne peut pas être lu ou si aucune page n'a d'image lisible.
PdfScan readPdfPageImages(Uint8List bytes, {int maxPages = PdfScanLimits.maxPages}) {
  if (bytes.length > PdfLimits.maxBytes) throw const PdfError(PdfErrorKind.tooLarge);
  if (!_latin1(bytes, 0, math.min(1024, bytes.length)).contains('%PDF-')) {
    throw const PdfError(PdfErrorKind.notPdf);
  }
  final doc = _Doc(bytes);
  if (doc.encrypted) throw const PdfError(PdfErrorKind.encrypted);
  final pages = doc.pages();
  if (pages.isEmpty) throw _malformed();
  final images = <PdfPageImage>[];
  final missing = <int>[];
  for (var index = 0; index < pages.length && index < maxPages; index++) {
    final page = pages[index];
    PdfPageImage? found;
    try {
      final contents = doc.resolve(page.dict.v['Contents']);
      final streams = contents is List<Object?> ? [for (final c in contents) doc.resolve(c)] : [contents];
      final parts = BytesBuilder(copy: false);
      for (final s in streams) {
        final data = s is _Stream ? doc.decode(s) : null;
        if (data != null) {
          parts
            ..add(data)
            ..addByte(0x0a);
        }
      }
      final candidates = <_Candidate>[];
      _collectImages(doc, parts.takeBytes(), page.resources, _identity, 0, candidates, Set<_Stream>.identity());
      // Tri stable : à aire égale, la première image peinte l'emporte.
      final ordered = [for (var i = 0; i < candidates.length; i++) (candidates[i], i)]
        ..sort((a, b) {
          final byArea = b.$1.area.compareTo(a.$1.area);
          return byArea != 0 ? byArea : a.$2.compareTo(b.$2);
        });
      for (final (c, _) in ordered.take(PdfScanLimits.maxCandidates)) {
        final img = _convertImage(doc, c);
        if (img == null) continue;
        final rotation = (_orientation(c.ctm) + _pageRotation(doc, page.dict)) % 360;
        final (kind, width, height, data) = img;
        if (kind == PdfImageKind.gray) {
          final (rotated, w2, h2) = _rotateGray(data, width, height, rotation);
          found = PdfPageImage(page: index + 1, kind: kind, width: w2, height: h2, rotation: 0, data: rotated);
        } else {
          found = PdfPageImage(
            page: index + 1,
            kind: kind,
            width: width,
            height: height,
            rotation: rotation,
            data: data,
          );
        }
        break;
      }
    } on PdfError catch (e) {
      if (e.kind != PdfErrorKind.malformed) rethrow;
    } on Object {
      found = null;
    }
    if (found != null) {
      images.add(found);
    } else {
      missing.add(index + 1);
    }
  }
  if (images.isEmpty) throw const PdfError(PdfErrorKind.noImage);
  return PdfScan(pages: pages.length, images: images, missing: missing, skipped: math.max(0, pages.length - maxPages));
}
