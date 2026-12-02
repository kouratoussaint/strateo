import 'dart:io' show ZLibEncoder;
import 'dart:typed_data';

import 'pdf.dart';

/// Image d'une page de PDF scanné prête pour la reconnaissance de texte (ADR-0047, parité Web) : niveaux de gris
/// encodés en PNG ; JPEG transmis tel quel, sa rotation étant appliquée par la plateforme (Ocr.kt).

final Uint32List _crcTable = () {
  final t = Uint32List(256);
  for (var n = 0; n < 256; n++) {
    var c = n;
    for (var k = 0; k < 8; k++) {
      c = (c & 1) != 0 ? 0xedb88320 ^ (c >> 1) : c >> 1;
    }
    t[n] = c;
  }
  return t;
}();

int crc32(List<int> bytes) {
  var c = 0xffffffff;
  for (final b in bytes) {
    c = _crcTable[(c ^ b) & 0xff] ^ (c >> 8);
  }
  return (c ^ 0xffffffff) & 0xffffffff;
}

List<int> _u32(int n) => [(n >> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];

List<int> _chunk(String type, List<int> data) {
  final body = [...type.codeUnits, ...data];
  return [..._u32(data.length), ...body, ..._u32(crc32(body))];
}

/// PNG en niveaux de gris 8 bits (sans filtre de ligne), une valeur par pixel.
Uint8List encodeGrayPng(int width, int height, Uint8List gray) {
  if (gray.length != width * height) throw ArgumentError('taille de l’image incohérente');
  final raw = Uint8List((width + 1) * height);
  for (var y = 0; y < height; y++) {
    raw.setRange(y * (width + 1) + 1, (y + 1) * (width + 1), gray, y * width);
  }
  final ihdr = [..._u32(width), ..._u32(height), 8, 0, 0, 0, 0];
  return Uint8List.fromList([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, //
    ..._chunk('IHDR', ihdr),
    ..._chunk('IDAT', ZLibEncoder().convert(raw)),
    ..._chunk('IEND', const []),
  ]);
}

/// Page d'un PDF scanné prête pour la lecture : fichier image et rotation horaire restant à appliquer.
typedef PdfPageFile = ({int page, Uint8List bytes, int rotation});

/// Pages d'un PDF scanné (ADR-0047) : fichiers à lire, pages sans image lisible, pages au-delà de la limite.
class PdfScanFiles {
  const PdfScanFiles({required this.pages, required this.files, required this.missing, required this.skipped});

  final int pages;
  final List<PdfPageFile> files;
  final List<int> missing;
  final int skipped;
}

/// Extraction et encodage des pages (hors du fil d'interface dans l'application).
PdfScanFiles readPdfPageFiles(Uint8List bytes) {
  final scan = readPdfPageImages(bytes);
  return PdfScanFiles(
    pages: scan.pages,
    files: [
      for (final img in scan.images)
        if (pageImageFile(img) case (final file, final rotation)) (page: img.page, bytes: file, rotation: rotation),
    ],
    missing: scan.missing,
    skipped: scan.skipped,
  );
}

/// Fichier image de la page et rotation horaire restant à appliquer (JPEG seulement).
(Uint8List, int) pageImageFile(PdfPageImage img) =>
    img.kind == PdfImageKind.jpeg ? (img.data, img.rotation) : (encodeGrayPng(img.width, img.height, img.data), 0);
