import 'package:flutter_test/flutter_test.dart';
import 'package:strateo_app/imports/ocr.dart';

OcrLine line(String text, int y0, {double confidence = 90, int paragraph = 0}) =>
    OcrLine(text: '$text\n', confidence: confidence, paragraph: paragraph, x0: 10, y0: y0, x1: 400, y1: y0 + 40);

/// Mêmes cas que src/imports/ocr.test.ts (Web) : regroupement identique des lignes de Tesseract (ADR-0044).
void main() {
  test('texte normalisé : lignes gardées, espaces superflus et lignes vides retirés', () {
    expect(
      normalizeOcrText('  Pagnes   tissés\u00a0à  Ouaga \n\n Commandez\tsur WhatsApp \n'),
      'Pagnes tissés à Ouaga\nCommandez sur WhatsApp',
    );
  });

  test('paragraphes découpés aux grands écarts ; bruit écarté ; confiance pondérée et bornée', () {
    final blocks = ocrBlocksFromLines([
      line('Pagnes tissés à Ouagadougou.', 40, confidence: 96),
      line('Commandez sur WhatsApp.', 92, confidence: 90),
      line('Livraison offerte.', 204, confidence: 60),
      line('— — |', 320, confidence: 30, paragraph: 1),
      line('Sans lignes détaillées', 360, confidence: 140, paragraph: 2),
    ], 2);
    expect(blocks.map((b) => b.text), [
      'Pagnes tissés à Ouagadougou.\nCommandez sur WhatsApp.',
      'Livraison offerte.',
      'Sans lignes détaillées',
    ]);
    expect((blocks[0].page, blocks[0].x0, blocks[0].y0, blocks[0].x1, blocks[0].y1), (2, 10, 40, 400, 132));
    expect(blocks[0].confidence, closeTo((28 * 96 + 23 * 90) / 51, 1e-9));
    expect(blocks[1].confidence, 60);
    expect(blocks[2].confidence, 100);
    expect(ocrBlocksFromLines(const [], 1), isEmpty);
  });

  test('au plus 200 paragraphes ; confiance moyenne pondérée, nulle sans texte', () {
    final many = [for (var i = 0; i < 250; i++) line('Ligne $i', i * 50, paragraph: i)];
    expect(ocrBlocksFromLines(many, 1), hasLength(ocrMaxBlocks));
    expect(meanConfidence([(text: 'abcd', confidence: 90), (text: 'ab', confidence: 60)]), 80);
    expect(meanConfidence(const []), isNull);
  });

  test('lignes reçues du canal natif', () {
    final l = OcrLine.fromMap({
      'text': 'Bonjour',
      'confidence': 91,
      'paragraph': 0,
      'x0': 1,
      'y0': 2,
      'x1': 3,
      'y1': 4,
    });
    expect((l.text, l.confidence, l.paragraph, l.x0, l.y1), ('Bonjour', 91.0, 0, 1, 4));
  });
}
