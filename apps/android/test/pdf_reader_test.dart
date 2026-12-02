import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:strateo_app/imports/pdf.dart';
import 'package:strateo_app/imports/pdf_encodings.dart';

const _fixtures = '../../tests/fixtures/imports/pdf';

/// Noms des erreurs dans expected.json (forme TypeScript) → genres Dart.
const _kinds = {
  'too_large': PdfErrorKind.tooLarge,
  'not_pdf': PdfErrorKind.notPdf,
  'encrypted': PdfErrorKind.encrypted,
  'no_text': PdfErrorKind.noText,
  'unreadable': PdfErrorKind.unreadable,
  'too_many_pages': PdfErrorKind.tooManyPages,
  'malformed': PdfErrorKind.malformed,
};

PdfErrorKind? errorOf(void Function() fn) {
  try {
    fn();
    return null;
  } on PdfError catch (e) {
    return e.kind;
  }
}

List<List<Object>> blocksOf(PdfText t) => [
  for (final b in t.blocks) [b.page, b.text],
];

void main() {
  final expected = jsonDecode(File('$_fixtures/expected.json').readAsStringSync()) as Map<String, Object?>;

  group('lecteur de PDF textuel : jeux d’essai communs avec le Web (ADR-0036)', () {
    test('chaque fichier du dossier a un résultat attendu', () {
      final files = Directory(
        _fixtures,
      ).listSync().map((f) => f.uri.pathSegments.last).where((f) => f.endsWith('.pdf')).toList()..sort();
      expect(files, expected.keys.toList()..sort());
    });

    for (final MapEntry(key: name, value: raw) in expected.entries) {
      test(name, () {
        final want = raw! as Map<String, Object?>;
        final bytes = File('$_fixtures/$name').readAsBytesSync();
        if (want['error'] case final String kind) {
          expect(errorOf(() => readPdfText(bytes)), _kinds[kind]);
          return;
        }
        final got = readPdfText(bytes);
        if (want['summary'] case final Map<String, Object?> summary) {
          expect(got.pages, summary['pages']);
          expect(got.blocks.length, summary['blocks']);
          expect(got.blocks.fold<int>(0, (n, b) => n + b.text.length), summary['chars']);
          expect(got.truncated, summary['truncated']);
          final last = got.blocks.last.text;
          expect(last.substring(last.length - 30), summary['lastEnd']);
          return;
        }
        expect(got.pages, want['pages']);
        expect(blocksOf(got), want['blocks']);
        expect(got.incomplete, want['incomplete']);
        expect(got.truncated, want['truncated']);
      });
    }
  });

  group('PDF produits par des outils courants', () {
    test('package pdf : police standard et police intégrée (accents, ponctuation française)', () async {
      final inter = pw.Font.ttf(File('assets/pdf/Inter-Regular.ttf').readAsBytesSync().buffer.asByteData());
      final doc = pw.Document()
        ..addPage(
          pw.Page(
            pageFormat: PdfPageFormat.a4,
            build: (_) => pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.start,
              children: [
                pw.Text('Nouvelle collection', style: pw.TextStyle(font: pw.Font.helvetica(), fontSize: 12)),
                pw.SizedBox(height: 40),
                pw.Text(
                  'Pagnes tissés à Ouagadougou — « qualité » garantie',
                  style: pw.TextStyle(font: inter, fontSize: 11),
                ),
              ],
            ),
          ),
        );
      final got = readPdfText(Uint8List.fromList(await doc.save()));
      expect(blocksOf(got), [
        [1, 'Nouvelle collection'],
        [1, 'Pagnes tissés à Ouagadougou — « qualité » garantie'],
      ]);
      expect(got.incomplete, isFalse);
    });
  });

  group('limites et erreurs', () {
    test('fichier trop lourd refusé avant lecture ; en-tête PDF exigé ; arbre de pages vide', () {
      expect(errorOf(() => readPdfText(Uint8List(PdfLimits.maxBytes + 1))), PdfErrorKind.tooLarge);
      expect(errorOf(() => readPdfText(Uint8List.fromList(utf8.encode('bonjour')))), PdfErrorKind.notPdf);
      expect(
        errorOf(() => readPdfText(Uint8List.fromList(utf8.encode('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n')))),
        PdfErrorKind.malformed,
      );
    });

    test('messages en français pour chaque erreur', () {
      for (final k in PdfErrorKind.values) {
        expect(k.message, matches(RegExp(r'^[A-ZÀ-Ý].+\.$')));
      }
    });

    test('tables d’encodage et noms de glyphes', () {
      expect(winAnsiTable()[0x80], '€');
      expect(winAnsiTable()[0x81], isNull);
      expect(macRomanTable()[0x8d], 'ç');
      expect(standardTable()[0x27], '’');
      expect(standardTable()[0xae], 'fi');
      expect(glyphToUnicode('Ccedilla'), 'Ç');
      expect(glyphToUnicode('uni20AC'), '€');
      expect(glyphToUnicode('u1F60A'), '😊');
      expect(glyphToUnicode('f_f_i'), 'ffi');
      expect(glyphToUnicode('e.sc'), 'e');
      expect(glyphToUnicode('glyph42'), isNull);
      expect(glyphToUnicode('uniD800'), isNull);
    });
  });
}
