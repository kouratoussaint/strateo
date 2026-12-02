import 'dart:math' as math;
import 'dart:typed_data';

/// Lecture du texte d'une image (OCR, ADR-0044, parité Web) : types communs et regroupement des lignes de Tesseract.

/// Paragraphe lu : texte normalisé, confiance de Tesseract (0–100), position dans l'image (pixels).
class OcrBlock {
  const OcrBlock({
    required this.text,
    required this.page,
    required this.confidence,
    required this.x0,
    required this.y0,
    required this.x1,
    required this.y1,
  });

  final String text;
  final int page;
  final double confidence;
  final int x0;
  final int y0;
  final int x1;
  final int y1;
}

/// Ligne lue par Tesseract, avec le numéro de son paragraphe (tel que Tesseract le découpe).
class OcrLine {
  const OcrLine({
    required this.text,
    required this.confidence,
    required this.paragraph,
    required this.x0,
    required this.y0,
    required this.x1,
    required this.y1,
  });

  factory OcrLine.fromMap(Map<Object?, Object?> m) => OcrLine(
    text: m['text']! as String,
    confidence: (m['confidence']! as num).toDouble(),
    paragraph: (m['paragraph']! as num).toInt(),
    x0: (m['x0']! as num).toInt(),
    y0: (m['y0']! as num).toInt(),
    x1: (m['x1']! as num).toInt(),
    y1: (m['y1']! as num).toInt(),
  );

  final String text;
  final double confidence;
  final int paragraph;
  final int x0;
  final int y0;
  final int x1;
  final int y1;
}

abstract interface class OcrEngine {
  /// Paragraphes lus dans l'image, dans l'ordre de lecture ; l'image ne quitte pas l'appareil. [rotation] : rotation
  /// horaire (0, 90, 180, 270) à appliquer d'abord, pour le JPEG d'une page de PDF scanné (ADR-0047).
  Future<List<OcrBlock>> recognize(Uint8List image, int page, {int rotation = 0});
}

/// En dessous : paragraphe signalé « à vérifier attentivement ».
const ocrLowConfidence = 70;

/// Paragraphes proposés au plus.
const ocrMaxBlocks = 200;

enum OcrErrorKind {
  tooLarge('Image trop lourde : 10 Mo au maximum.'),
  unreadable('Cette image n’a pas pu être lue (formats acceptés : PNG, JPEG, WebP).'),
  unavailable('Le module de lecture n’a pas pu être démarré sur cet appareil. Réessayez.'),
  noText('Aucun texte n’a été reconnu dans cette image.');

  const OcrErrorKind(this.message);
  final String message;
}

class OcrError implements Exception {
  const OcrError(this.kind);
  final OcrErrorKind kind;

  @override
  String toString() => 'OcrError(${kind.name})';
}

/// Texte d'un paragraphe : lignes conservées, espaces superflus retirés, lignes vides supprimées.
String normalizeOcrText(String text) => text
    .split('\n')
    .map((line) => line.replaceAll(RegExp(r'[ \t\u00a0]+'), ' ').trim())
    .where((line) => line.isNotEmpty)
    .join('\n');

/// Écart vertical (rapporté à la hauteur des lignes) au-delà duquel deux lignes d'un même paragraphe sont séparées.
const ocrParagraphGap = 0.75;

final _letterOrDigit = RegExp(r'[\p{L}\p{N}]', unicode: true);

/// Confiance moyenne pondérée par la longueur du texte (0–100), null sans texte.
double? meanConfidence(Iterable<({String text, double confidence})> items) {
  var weight = 0;
  var sum = 0.0;
  for (final b in items) {
    weight += b.text.length;
    sum += b.confidence * b.text.length;
  }
  return weight == 0 ? null : sum / weight;
}

List<List<OcrLine>> _splitLines(List<OcrLine> lines) {
  final groups = <List<OcrLine>>[];
  var current = <OcrLine>[];
  OcrLine? previous;
  for (final line in lines) {
    if (previous != null) {
      final gap = line.y0 - previous.y1;
      final height = (line.y1 - line.y0 + previous.y1 - previous.y0) / 2;
      if (height > 0 && gap > ocrParagraphGap * height) {
        groups.add(current);
        current = [];
      }
    }
    current.add(line);
    previous = line;
  }
  if (current.isNotEmpty) groups.add(current);
  return groups;
}

/// Paragraphes non vides, dans l'ordre de lecture, au plus [ocrMaxBlocks] (mêmes règles que le Web).
List<OcrBlock> ocrBlocksFromLines(List<OcrLine> lines, int page) {
  final byParagraph = <int, List<OcrLine>>{};
  for (final l in lines) {
    byParagraph.putIfAbsent(l.paragraph, () => []).add(l);
  }
  final out = <OcrBlock>[];
  for (final paragraph in byParagraph.values) {
    for (final group in _splitLines(paragraph)) {
      final text = normalizeOcrText(group.map((l) => l.text).join('\n'));
      if (!_letterOrDigit.hasMatch(text)) continue;
      final confidence = meanConfidence([for (final l in group) (text: l.text.trim(), confidence: l.confidence)]) ?? 0;
      out.add(
        OcrBlock(
          text: text,
          page: page,
          confidence: confidence.clamp(0, 100).toDouble(),
          x0: group.map((l) => l.x0).reduce(math.min),
          y0: group.map((l) => l.y0).reduce(math.min),
          x1: group.map((l) => l.x1).reduce(math.max),
          y1: group.map((l) => l.y1).reduce(math.max),
        ),
      );
      if (out.length >= ocrMaxBlocks) return out;
    }
  }
  return out;
}
