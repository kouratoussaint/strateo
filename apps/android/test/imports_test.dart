import 'dart:convert';
import 'dart:io' as io;
import 'dart:typed_data';

import 'package:archive/archive.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_analytics_engine/strateo_analytics_engine.dart' as an;
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/design/components.dart';
import 'package:strateo_app/imports/csv.dart';
import 'package:strateo_app/imports/file_source.dart';
import 'package:strateo_app/imports/posts.dart';
import 'package:strateo_app/imports/table.dart';
import 'package:strateo_app/imports/xlsx.dart';

import 'support/fakes.dart';

ImportErrorKind? kind(void Function() fn) {
  try {
    fn();
  } on ImportError catch (e) {
    return e.kind;
  }
  return null;
}

Uint8List zip(Map<String, List<int>> files) {
  final archive = Archive();
  files.forEach((name, data) => archive.addFile(ArchiveFile.bytes(name, data)));
  return ZipEncoder().encodeBytes(archive);
}

/// Classeur XLSX minimal construit pour le test (mêmes parties qu'un fichier Excel), identique au test Web.
Uint8List xlsx(String sheet) => zip({
  '[Content_Types].xml': utf8.encode('<Types/>'),
  'xl/workbook.xml': utf8.encode(
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Publications" sheetId="1" r:id="rId1"/></sheets></workbook>',
  ),
  'xl/_rels/workbook.xml.rels': utf8.encode(
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml" Type="worksheet"/></Relationships>',
  ),
  'xl/sharedStrings.xml': utf8.encode(
    '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Date</t></si><si><t>Légende</t></si><si><r><t>Bon</t></r><r><t>jour</t></r></si><si><t>Réactions</t></si></sst>',
  ),
  'xl/styles.xml': utf8.encode(
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts><numFmt numFmtId="164" formatCode="dd/mm/yyyy hh:mm"/><numFmt numFmtId="165" formatCode="0.00&quot; d&quot;"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="165"/></cellXfs></styleSheet>',
  ),
  'xl/worksheets/sheet1.xml': utf8.encode(
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>$sheet</sheetData></worksheet>',
  ),
});

const csvExport =
    'Date;Type de publication;Description;Mentions J’aime;Commentaires;Partages;Couverture\r\n'
    '03/11/2026 14:05;Photo;Nouveau pagne disponible;120;8;3;5 000\r\n'
    '20/11/2026 09:30;Carrousel;Promo de fin de mois;1,234;2;;800\r\n'
    '15/10/2026;Photo;Hors période;1;1;1;1';

void main() {
  group('CSV (parité Web)', () {
    test('séparateur détecté, guillemets, retours à la ligne dans un champ, CRLF, BOM', () {
      final t = parseCsv(
        '﻿Date;Légende;Mentions J’aime\r\n03/11/2026;"Nouveau ""pagne"";\ndisponible";1 234\r\n\r\n04/11/2026;Promo;12\r\n',
      );
      expect(t.headers, ['Date', 'Légende', 'Mentions J’aime']);
      expect(t.rows, [
        ['03/11/2026', 'Nouveau "pagne";\ndisponible', '1 234'],
        ['04/11/2026', 'Promo', '12'],
      ]);
      expect(t.detail, 'CSV, séparateur point-virgule');
      expect(detectDelimiter('a,b,"c;d"\n'), ',');
      expect(detectDelimiter('a\tb\tc'), '\t');
    });

    test('refus : vide, en-tête seul, guillemet non fermé, trop de lignes ou de colonnes', () {
      expect(kind(() => parseCsv('  ')), ImportErrorKind.empty);
      expect(kind(() => parseCsv('a,b,c\n')), ImportErrorKind.empty);
      expect(kind(() => parseCsv('a,b\n"1,2\n')), ImportErrorKind.malformed);
      expect(kind(() => parseCsv('a\n${'1\n' * (ImportLimits.maxRows + 1)}')), ImportErrorKind.tooManyRows);
      expect(kind(() => parseCsv('${List.generate(201, (i) => 'c$i').join(',')}\n1')), ImportErrorKind.tooManyColumns);
    });

    test('encodage : UTF-8, sinon Windows-1252', () {
      expect(decodeText(Uint8List.fromList(utf8.encode('Légende'))), 'Légende');
      expect(decodeText(Uint8List.fromList([0x4c, 0xe9, 0x67, 0x65, 0x6e, 0x64, 0x65, 0x80])), 'Légende€');
    });
  });

  group('XLSX (parité Web)', () {
    test('chaînes partagées et enrichies, dates, nombres, cellules manquantes', () {
      final t = readXlsx(
        xlsx(
          '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="s"><v>3</v></c></row>'
          '<row r="2"><c r="A2" s="1"><v>46329</v></c><c r="B2" t="s"><v>2</v></c><c r="D2"><v>1234</v></c></row>'
          '<row r="3"><c r="A3" s="2"><v>46330.5</v></c><c r="B3" t="inlineStr"><is><t>Promo</t></is></c><c r="C3" t="b"><v>1</v></c><c r="D3" s="3"><v>12</v></c></row>',
        ),
      );
      expect(t.detail, 'Excel, feuille « Publications »');
      expect(t.headers, ['Date', 'Légende', 'Colonne 3', 'Réactions']);
      expect(t.rows, [
        ['2026-11-03', 'Bonjour', '', '1234'],
        ['2026-11-04 12:00', 'Promo', 'VRAI', '12'],
      ]);
    });

    test('archive non Excel, endommagée ou trop volumineuse une fois décompressée : refusée', () {
      expect(kind(() => readXlsx(zip({'a.txt': utf8.encode('x')}))), ImportErrorKind.unsupported);
      expect(kind(() => readXlsx(Uint8List.fromList([0x50, 0x4b, 3, 4, 1, 2, 3]))), ImportErrorKind.malformed);
      final bomb = zip({'xl/workbook.xml': Uint8List(ImportLimits.maxUncompressedBytes + 1)});
      // Petit fichier (sous la limite de 10 Mo) qui se décompresserait au-delà de 50 Mo.
      expect(bomb.length, lessThan(ImportLimits.maxBytes));
      expect(kind(() => readXlsx(bomb)), ImportErrorKind.tooLarge);
    });

    test('archives hostiles (ADR-0052) : taille annoncée mensongère, chiffrement, ZIP64, méthode inconnue', () {
      // 200 Mo de zéros compressés, annoncés comme 1 Ko : refusés dès 50 Mo décompressés, sans tout décompresser.
      final zeros = deflateZeros(200);
      expect(zeros.length, lessThan(2000000));
      final watch = Stopwatch()..start();
      expect(
        kind(() => readXlsx(hostileZip([(name: 'xl/workbook.xml', data: zeros, method: 8, declared: 1024)]))),
        ImportErrorKind.tooLarge,
      );
      expect(watch.elapsedMilliseconds, lessThan(5000));
      // Deux entrées sous la limite chacune, au-delà ensemble : budget partagé.
      final thirty = deflateZeros(30);
      expect(
        kind(
          () => readXlsx(
            hostileZip([
              (name: 'xl/workbook.xml', data: thirty, method: 8, declared: 10),
              (name: 'xl/worksheets/sheet1.xml', data: thirty, method: 8, declared: 10),
            ]),
          ),
        ),
        ImportErrorKind.tooLarge,
      );
      final tiny = deflateZeros(0);
      expect(
        kind(() => readXlsx(hostileZip([(name: 'xl/workbook.xml', data: tiny, method: 8, declared: 1)], flags: 1))),
        ImportErrorKind.unsupported,
      );
      expect(
        kind(() => readXlsx(hostileZip([(name: 'xl/workbook.xml', data: tiny, method: 12, declared: 1)]))),
        ImportErrorKind.unsupported,
      );
      expect(
        kind(
          () => readXlsx(
            hostileZip([
              (name: 'xl/workbook.xml', data: tiny, method: 8, declared: 0xffffffff),
            ], compressed: 0xffffffff),
          ),
        ),
        ImportErrorKind.malformed,
      );
      final ok = hostileZip([(name: 'xl/workbook.xml', data: tiny, method: 8, declared: 0)]);
      expect(kind(() => readXlsx(Uint8List.sublistView(ok, 0, ok.length - 5))), ImportErrorKind.malformed);
      expect(kind(() => readXlsx(Uint8List(4096))), ImportErrorKind.malformed);
    });

    test('références de colonnes et numéros de série Excel', () {
      expect([columnIndex('A1'), columnIndex('Z9'), columnIndex('AA10'), columnIndex('x')], [0, 25, 26, null]);
      expect(serialToIso(45658), '2025-01-01');
      expect(serialToIso(45658.75), '2025-01-01 18:00');
      expect(serialToIso(0, date1904: true), '1904-01-01');
    });
  });

  group('publications importées (parité Web)', () {
    test('correspondance proposée pour les exports français et anglais', () {
      expect(
        guessMapping([
          'Identifiant',
          'Heure de publication',
          'Type de publication',
          'Description',
          'Mentions J’aime',
          'Commentaires',
          'Partages',
          'Enregistrements',
          'Couverture',
        ]),
        {
          'date': 1,
          'time': null,
          'format': 2,
          'caption': 3,
          'reactions': 4,
          'comments': 5,
          'shares': 6,
          'saves': 7,
          'reach': 8,
        },
      );
      expect(guessMapping(['Publish time', 'Post type', 'Title', 'Likes', 'Comments', 'Shares', 'Reach']), {
        'date': 0,
        'time': null,
        'format': 1,
        'caption': 2,
        'reactions': 3,
        'comments': 4,
        'shares': 5,
        'saves': null,
        'reach': 6,
      });
    });

    test('dates, heures et formats', () {
      expect(parseDateTime('2026-11-03T14:05:00', DateOrder.dmy), (date: '2026-11-03', time: '14:05'));
      expect(parseDateTime('03/11/2026 14:05', DateOrder.dmy), (date: '2026-11-03', time: '14:05'));
      expect(parseDateTime('11/03/2026 2:05 PM', DateOrder.mdy), (date: '2026-11-03', time: '14:05'));
      expect(parseDateTime('03.11.2026', DateOrder.dmy), (date: '2026-11-03', time: ''));
      expect(parseDateTime('31/02/2026', DateOrder.dmy), isNull);
      expect(parseDateTime('hier', DateOrder.dmy), isNull);
      expect(parseDateTime('03/11/2026 25:00', DateOrder.dmy), isNull);
      expect(guessDateOrder(['03/11/2026', '25/11/2026']), DateOrder.dmy);
      expect(guessDateOrder(['11/25/2026']), DateOrder.mdy);
      expect(parseTime('14h05'), '14:05');
      expect(parseTime('12:30 am'), '00:30');
      expect(['Photo', 'Carrousel', 'Reels', 'Vidéo', 'Story', 'Lien', 'IGTV mystère'].map(parseFormat), [
        an.PostFormat.image,
        an.PostFormat.carousel,
        an.PostFormat.reel,
        an.PostFormat.video,
        an.PostFormat.story,
        an.PostFormat.link,
        an.PostFormat.other,
      ]);
    });

    test('hors période et sans date écartées ; valeurs illisibles laissées vides (N/D), jamais 0', () {
      final table = parseCsv(
        [
          'Date;Type;Légende;J’aime;Commentaires;Portée',
          '03/11/2026 14:05;Photo;Nouveau pagne;1 234;;5000',
          '15/10/2026;Photo;Trop tôt;5;1;10',
          ';Photo;Sans date;5;1;10',
          'demain;Photo;Date illisible;5;1;10',
          '20/11/2026;Carrousel;Promo;1,234;-2;12,5',
        ].join('\n'),
      );
      final r = rowsToPosts(
        table,
        guessMapping(table.headers),
        order: DateOrder.dmy,
        periodStart: '2026-11-01',
        periodEnd: '2026-11-30',
        keyPrefix: 'i',
      );
      expect(
        [for (final p in r.posts) (p.key, p.date, p.time, p.format, p.reactions, p.comments, p.reach)],
        [
          ('i-2', '2026-11-03', '14:05', an.PostFormat.image, '1234', '', '5000'),
          ('i-6', '2026-11-20', '', an.PostFormat.carousel, '', '', ''),
        ],
      );
      expect(r.outsidePeriod, 1);
      expect(r.withoutDate, 2);
      expect(
        [for (final i in r.issues) (i.row, i.field, i.value)],
        [(5, 'date', 'demain'), (6, 'reactions', '1,234'), (6, 'comments', '-2'), (6, 'reach', '12,5')],
      );
      expect(
        sha256Hex(Uint8List.fromList(utf8.encode('abc'))),
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      );
    });
  });

  group('parcours', () {
    Future<Fakes> start(WidgetTester tester) async {
      tester.view.physicalSize = const Size(412 * 3, 915 * 3);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final f = Fakes();
      final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
      f.onboard(account, name: 'Maison Lysa');
      f.auth.restore(account);
      await tester.pumpWidget(StrateoApp(services: f.services));
      await tester.pumpAndSettle();
      GoRouter.of(tester.element(find.byType(Scaffold).first))
          .go('/espaces/${f.workspaces.rows.single.summary.id}/audits/nouveau');
      await tester.pumpAndSettle();
      return f;
    }

    Finder field(String label) => find.byWidgetPredicate(
      (w) => w is TextField && (w.decoration?.labelText == label || w.decoration?.labelText == '$label *'),
    );

    Future<void> reveal(WidgetTester tester, Finder finder) async {
      if (finder.evaluate().isEmpty) {
        await tester.scrollUntilVisible(finder, 300, scrollable: find.byType(Scrollable).first);
      }
      await tester.ensureVisible(finder.last);
      await tester.pumpAndSettle();
    }

    Future<void> tapText(WidgetTester tester, String text) async {
      await reveal(tester, find.text(text));
      await tester.tap(find.text(text).last);
      await tester.pumpAndSettle();
    }

    Future<void> enter(WidgetTester tester, String label, String value) async {
      await reveal(tester, field(label));
      await tester.enterText(field(label), value);
      await tester.pump();
    }

    Future<void> toPosts(WidgetTester tester) async {
      await enter(tester, 'Début de la période (AAAA-MM-JJ)', '2026-11-01');
      await enter(tester, 'Fin de la période (AAAA-MM-JJ)', '2026-11-30');
      await tapText(tester, 'Continuer');
    }

    testWidgets('import, aperçu, N/D, confirmation, puis audit enregistré avec la source', (tester) async {
      final f = await start(tester);
      await toPosts(tester);
      f.fileSource.next = PickedFile('publications-novembre.csv', Uint8List.fromList(utf8.encode(csvExport)));
      await tapText(tester, 'Choisir un fichier');
      expect(f.fileSource.requested.single, ['csv', 'xlsx']);
      await reveal(tester, find.text('publications-novembre.csv · CSV, séparateur point-virgule · 3 lignes'));
      await reveal(tester, find.text('2 publications dans la période de l’audit'));
      expect(find.text('1 ligne(s) hors de la période, écartée(s)'), findsOneWidget);
      expect(find.text('Ligne 3, réactions : « 1,234 »'), findsOneWidget);
      expect(find.textContaining('réactions N/D'), findsOneWidget);
      await reveal(tester, find.text('Utiliser 2 publications'));
      final use = tester.widget<StButton>(
        find.ancestor(of: find.text('Utiliser 2 publications'), matching: find.byType(StButton)),
      );
      expect(use.onPressed, isNull);
      await tapText(tester, 'Ce fichier contient toutes les publications de la période');
      await tapText(tester, 'J’ai vérifié les valeurs extraites');
      await tapText(tester, 'Utiliser 2 publications');
      await reveal(tester, find.text('Publication 2'));
      expect(field('Date (publication 1, AAAA-MM-JJ)').evaluate().isNotEmpty, isTrue);
      expect(tester.widget<TextField>(field('Date (publication 1, AAAA-MM-JJ)')).controller?.text, '2026-11-03');
      expect(tester.widget<TextField>(field('Portée (publication 1)')).controller?.text, '5000');
      expect(tester.widget<TextField>(field('Réactions (publication 2)')).controller?.text, '');

      await tapText(tester, 'Vérifier');
      await tapText(tester, 'Ces données proviennent de sources que j’ai le droit d’utiliser');
      await tapText(tester, 'Analyser');
      await tapText(tester, 'Enregistrer l’audit');
      final payload = f.audits.saveCalls.single;
      final sources = (payload['sources']! as List).cast<Map<String, Object?>>();
      final src = sources.firstWhere((s) => (s['provenance']! as String).startsWith('2 publication(s)'));
      expect(
        src['provenance'],
        matches(
          RegExp(
            r'liste complète de la période \(export « publications-novembre\.csv », empreinte SHA-256 [0-9a-f]{12}\)$',
          ),
        ),
      );
      expect(src['kind'], 'import');
    });

    testWidgets('publications importées puis modifiées : source « saisie », trace du fichier conservée', (
      tester,
    ) async {
      final f = await start(tester);
      await toPosts(tester);
      f.fileSource.next = PickedFile('export.csv', Uint8List.fromList(utf8.encode(csvExport)));
      await tapText(tester, 'Choisir un fichier');
      await tapText(tester, 'J’ai vérifié les valeurs extraites');
      await tapText(tester, 'Utiliser 2 publications');
      await enter(tester, 'Réactions (publication 2)', '1234');
      await tapText(tester, 'Vérifier');
      await tapText(tester, 'Ces données proviennent de sources que j’ai le droit d’utiliser');
      await tapText(tester, 'Analyser');
      await tapText(tester, 'Enregistrer l’audit');
      final sources = (f.audits.saveCalls.single['sources']! as List).cast<Map<String, Object?>>();
      final src = sources.firstWhere((s) => (s['provenance']! as String).startsWith('2 publication(s)'));
      expect(src['provenance'], endsWith(', puis modifié à la saisie)'));
      expect(src['kind'], 'manual_entry');
    });

    testWidgets('fichiers refusés et colonne de date requise', (tester) async {
      final f = await start(tester);
      await toPosts(tester);
      f.fileSource.next = PickedFile('rapport.pdf', Uint8List.fromList(utf8.encode('%PDF-1.7')));
      await tapText(tester, 'Choisir un fichier');
      await reveal(tester, find.text('Format non pris en charge : utilisez un fichier CSV ou XLSX (Excel).'));
      f.fileSource.next = PickedFile('classeur.xlsx', Uint8List.fromList([0x50, 0x4b, 3, 4, 9, 9]));
      await tapText(tester, 'Choisir un fichier');
      await reveal(tester, find.text('Le fichier est illisible ou endommagé.'));
      f.fileSource.next = PickedFile('sans-date.csv', Uint8List.fromList(utf8.encode('Identifiant;J’aime\n1;5')));
      await tapText(tester, 'Choisir un fichier');
      await reveal(tester, find.text('Colonne de date requise'));
    });
  });
}

/// Zéros compressés (deflate brut) sans jamais tout allouer : n Mo poussés par morceaux de 1 Mo.
Uint8List deflateZeros(int megabytes) {
  final out = BytesBuilder(copy: false);
  final sink = ByteConversionSink.withCallback((chunk) => out.add(chunk));
  final conv = io.ZLibEncoder(raw: true, level: 1).startChunkedConversion(sink);
  final mb = Uint8List(1 << 20);
  for (var i = 0; i < megabytes; i++) {
    conv.add(mb);
  }
  conv.close();
  return out.takeBytes();
}

/// Archive ZIP écrite à la main : tailles, méthode et indicateurs choisis par le test (y compris mensongers).
Uint8List hostileZip(
  List<({String name, Uint8List data, int method, int declared})> entries, {
  int flags = 0,
  int? compressed,
}) {
  final out = BytesBuilder();
  void u16(int v) => out.add([v & 0xff, (v >> 8) & 0xff]);
  void u32(int v) => out.add([v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff]);
  final offsets = <int>[];
  for (final e in entries) {
    final name = utf8.encode(e.name);
    offsets.add(out.length);
    u32(0x04034b50);
    u16(20);
    u16(flags);
    u16(e.method);
    u16(0);
    u16(0);
    u32(0);
    u32(compressed ?? e.data.length);
    u32(e.declared);
    u16(name.length);
    u16(0);
    out
      ..add(name)
      ..add(e.data);
  }
  final cd = out.length;
  for (var i = 0; i < entries.length; i++) {
    final e = entries[i];
    final name = utf8.encode(e.name);
    u32(0x02014b50);
    u16(20);
    u16(20);
    u16(flags);
    u16(e.method);
    u16(0);
    u16(0);
    u32(0);
    u32(compressed ?? e.data.length);
    u32(e.declared);
    u16(name.length);
    for (var k = 0; k < 4; k++) {
      u16(0);
    }
    u32(0);
    u32(offsets[i]);
    out.add(name);
  }
  final cdSize = out.length - cd;
  u32(0x06054b50);
  u16(0);
  u16(0);
  u16(entries.length);
  u16(entries.length);
  u32(cdSize);
  u32(cd);
  u16(0);
  return out.takeBytes();
}
