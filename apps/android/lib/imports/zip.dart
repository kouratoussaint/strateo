import 'dart:convert';
import 'dart:io' show ZLibDecoder;
import 'dart:math' as math;
import 'dart:typed_data';

import 'table.dart';

/// Lecture contrôlée d'une archive ZIP (classeurs XLSX, ADR-0052, parité Web `src/imports/zip.ts`) : répertoire
/// central lu et vérifié, entrées stockées ou compressées (deflate) seulement, sans chiffrement ni ZIP64. La
/// décompression avance par morceaux de 4 Ko et s'arrête dès que le budget est dépassé : les tailles annoncées par
/// l'archive ne sont jamais crues (« bombes zip » qui annoncent 1 Ko et produisent des gigaoctets).
class ZipEntry {
  const ZipEntry({required this.name, required this.method, required this.compressedSize, required this.dataOffset});

  final String name;
  final int method;
  final int compressedSize;
  final int dataOffset;
}

int _u16(Uint8List b, int o) => b[o] | (b[o + 1] << 8);
int _u32(Uint8List b, int o) => _u16(b, o) | (_u16(b, o + 2) << 16);

const _eocd = 0x06054b50;
const _central = 0x02014b50;
const _local = 0x04034b50;

/// Entrées de l'archive, dans l'ordre du répertoire central.
List<ZipEntry> listZip(Uint8List bytes) {
  var eocd = -1;
  for (var i = bytes.length - 22; i >= math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (_u32(bytes, i) == _eocd) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw const ImportError(ImportErrorKind.malformed);
  final count = _u16(bytes, eocd + 10);
  final size = _u32(bytes, eocd + 12);
  final start = _u32(bytes, eocd + 16);
  if (count == 0xffff || size == 0xffffffff || start == 0xffffffff) {
    throw const ImportError(ImportErrorKind.malformed, 'ZIP64 non pris en charge');
  }
  if (count > ImportLimits.maxZipEntries) throw const ImportError(ImportErrorKind.malformed, 'archive trop fragmentée');
  if (start + size > eocd) throw const ImportError(ImportErrorKind.malformed);
  final entries = <ZipEntry>[];
  var p = start;
  for (var n = 0; n < count; n++) {
    if (p + 46 > eocd || _u32(bytes, p) != _central) throw const ImportError(ImportErrorKind.malformed);
    final flags = _u16(bytes, p + 8);
    final method = _u16(bytes, p + 10);
    final compressedSize = _u32(bytes, p + 20);
    final nameLength = _u16(bytes, p + 28);
    final extraLength = _u16(bytes, p + 30);
    final commentLength = _u16(bytes, p + 32);
    final local = _u32(bytes, p + 42);
    if (p + 46 + nameLength > eocd) throw const ImportError(ImportErrorKind.malformed);
    final name = utf8.decode(Uint8List.sublistView(bytes, p + 46, p + 46 + nameLength), allowMalformed: true);
    p += 46 + nameLength + extraLength + commentLength;
    if (flags & 1 != 0) throw const ImportError(ImportErrorKind.unsupported, 'archive chiffrée');
    if (compressedSize == 0xffffffff || local == 0xffffffff) {
      throw const ImportError(ImportErrorKind.malformed, 'ZIP64 non pris en charge');
    }
    if (local + 30 > bytes.length || _u32(bytes, local) != _local) throw const ImportError(ImportErrorKind.malformed);
    final dataOffset = local + 30 + _u16(bytes, local + 26) + _u16(bytes, local + 28);
    if (dataOffset + compressedSize > bytes.length) throw const ImportError(ImportErrorKind.malformed);
    entries.add(ZipEntry(name: name, method: method, compressedSize: compressedSize, dataOffset: dataOffset));
  }
  return entries;
}

/// Budget de décompression partagé par les entrées lues (octets restants).
class InflateBudget {
  InflateBudget(this.left);

  int left;
}

class _Bounded implements Sink<List<int>> {
  _Bounded(this.limit);

  final int limit;
  final out = BytesBuilder(copy: false);
  int size = 0;

  @override
  void add(List<int> chunk) {
    size += chunk.length;
    if (size > limit) throw const ImportError(ImportErrorKind.tooLarge, 'contenu décompressé trop volumineux');
    out.add(chunk);
  }

  @override
  void close() {}
}

/// Contenu d'une entrée ; `tooLarge` dès que la sortie dépasse le budget restant.
Uint8List inflateEntry(Uint8List bytes, ZipEntry entry, InflateBudget budget) {
  final data = Uint8List.sublistView(bytes, entry.dataOffset, entry.dataOffset + entry.compressedSize);
  if (entry.method == 0) {
    if (data.length > budget.left) {
      throw const ImportError(ImportErrorKind.tooLarge, 'contenu décompressé trop volumineux');
    }
    budget.left -= data.length;
    return Uint8List.fromList(data);
  }
  if (entry.method != 8) {
    throw const ImportError(ImportErrorKind.unsupported, 'méthode de compression non prise en charge');
  }
  final sink = _Bounded(budget.left);
  try {
    final conv = ZLibDecoder(raw: true).startChunkedConversion(sink);
    for (var i = 0; i < data.length; i += 4096) {
      conv.add(Uint8List.sublistView(data, i, math.min(data.length, i + 4096)));
    }
    conv.close();
  } on ImportError {
    rethrow;
  } on Object {
    throw const ImportError(ImportErrorKind.malformed);
  }
  budget.left -= sink.size;
  return sink.out.takeBytes();
}
