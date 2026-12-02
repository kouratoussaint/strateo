import 'dart:convert';
import 'dart:typed_data';

import 'package:archive/archive.dart';
import 'package:xml/xml.dart';

import 'table.dart';

const _relNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/// Lecture minimale d'un classeur XLSX (parité Web, ADR-0026) : première feuille, valeurs affichables,
/// aucune formule recalculée ni macro ; archive contrôlée (entrées, taille décompressée déclarée) avant lecture.
ImportedTable readXlsx(Uint8List bytes) {
  final Archive archive;
  try {
    archive = ZipDecoder().decodeBytes(bytes);
  } on Object {
    throw const ImportError(ImportErrorKind.malformed);
  }
  if (archive.files.isEmpty) throw const ImportError(ImportErrorKind.malformed);
  if (archive.files.length > ImportLimits.maxZipEntries) {
    throw const ImportError(ImportErrorKind.malformed, 'archive trop fragmentée');
  }
  bool wanted(String name) =>
      name == 'xl/workbook.xml' ||
      name == 'xl/_rels/workbook.xml.rels' ||
      name == 'xl/sharedStrings.xml' ||
      name == 'xl/styles.xml' ||
      RegExp(r'^xl/worksheets/sheet\d+\.xml$').hasMatch(name);
  final entries = {
    for (final f in archive.files)
      if (f.isFile && wanted(f.name)) f.name: f,
  };
  final declared = entries.values.fold<int>(0, (sum, f) => sum + f.size);
  if (declared > ImportLimits.maxUncompressedBytes) {
    throw const ImportError(ImportErrorKind.tooLarge, 'contenu décompressé trop volumineux');
  }

  XmlDocument? xml(String name) {
    final f = entries[name];
    if (f == null) return null;
    try {
      // Le décodeur ne produit jamais plus que la taille déclarée (vérifiée ci-dessus).
      return XmlDocument.parse(utf8.decode(f.readBytes() ?? Uint8List(0), allowMalformed: true));
    } on Object {
      throw const ImportError(ImportErrorKind.malformed);
    }
  }

  final workbook = xml('xl/workbook.xml');
  if (workbook == null) throw const ImportError(ImportErrorKind.unsupported);
  final sheetEl = workbook.findAllElements('sheet').firstOrNull;
  if (sheetEl == null) throw const ImportError(ImportErrorKind.empty);
  final sheetName = sheetEl.getAttribute('name') ?? 'Feuille 1';
  final relId = sheetEl.getAttribute('id', namespaceUri: _relNs) ?? sheetEl.getAttribute('r:id');
  var sheetPath = 'xl/worksheets/sheet1.xml';
  final rels = xml('xl/_rels/workbook.xml.rels');
  if (rels != null && relId != null) {
    for (final r in rels.findAllElements('Relationship')) {
      if (r.getAttribute('Id') == relId) {
        final target = (r.getAttribute('Target') ?? '')
            .replaceFirst(RegExp(r'^/?xl/'), '')
            .replaceFirst(RegExp('^/'), '');
        sheetPath = 'xl/$target';
      }
    }
  }
  final sheet = xml(sheetPath);
  if (sheet == null) throw const ImportError(ImportErrorKind.malformed);
  final date1904 = workbook.findAllElements('workbookPr').firstOrNull?.getAttribute('date1904') == '1';

  final shared = <String>[
    for (final si in xml('xl/sharedStrings.xml')?.findAllElements('si') ?? const <XmlElement>[])
      si.findAllElements('t').map((t) => t.innerText).join(),
  ];
  final dateStyles = readDateStyles(xml('xl/styles.xml'));

  final rows = <List<String>>[];
  for (final rowEl in sheet.findAllElements('row')) {
    if (rows.length > ImportLimits.maxRows + 1) throw const ImportError(ImportErrorKind.tooManyRows);
    final row = <String>[];
    for (final c in rowEl.findElements('c')) {
      final col = columnIndex(c.getAttribute('r'));
      if (col == null) continue;
      if (col >= ImportLimits.maxColumns) throw const ImportError(ImportErrorKind.tooManyColumns);
      final type = c.getAttribute('t');
      final v = c.findElements('v').firstOrNull?.innerText ?? '';
      final String value;
      if (type == 's') {
        final i = int.tryParse(v);
        value = i != null && i >= 0 && i < shared.length ? shared[i] : '';
      } else if (type == 'inlineStr') {
        value = c.findAllElements('t').map((t) => t.innerText).join();
      } else if (type == 'b') {
        value = v == '1' ? 'VRAI' : 'FAUX';
      } else if (type == 'e') {
        value = '';
      } else if (type == 'str') {
        value = v;
      } else if (v.isNotEmpty && dateStyles.contains(int.tryParse(c.getAttribute('s') ?? '0') ?? 0)) {
        value = serialToIso(double.tryParse(v) ?? double.nan, date1904: date1904);
      } else {
        value = v;
      }
      while (row.length < col) {
        row.add('');
      }
      if (row.length == col) {
        row.add(value);
      } else {
        row[col] = value;
      }
    }
    rows.add(row);
  }
  return finishTable(rows, 'Excel, feuille « $sheetName »');
}

/// Index de colonne à partir d'une référence « AB12 » (A = 0).
int? columnIndex(String? ref) {
  final m = RegExp(r'^([A-Z]{1,3})\d+$').firstMatch(ref ?? '');
  if (m == null) return null;
  var n = 0;
  for (final ch in m.group(1)!.codeUnits) {
    n = n * 26 + (ch - 64);
  }
  return n - 1;
}

const _builtinDateFormats = {14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47};

/// Styles de cellule dont le format est une date ou une heure (formats intégrés ou personnalisés).
Set<int> readDateStyles(XmlDocument? styles) {
  final result = <int>{};
  if (styles == null) return result;
  final custom = {
    for (final f in styles.findAllElements('numFmt'))
      int.tryParse(f.getAttribute('numFmtId') ?? '') ?? -1: f.getAttribute('formatCode') ?? '',
  };
  final xfs = styles.findAllElements('cellXfs').firstOrNull;
  if (xfs == null) return result;
  var i = 0;
  for (final xf in xfs.findElements('xf')) {
    final id = int.tryParse(xf.getAttribute('numFmtId') ?? '0') ?? 0;
    final code = custom[id];
    final stripped = code?.replaceAll(RegExp(r'"[^"]*"|\[[^\]]*\]|\\.'), '');
    if (_builtinDateFormats.contains(id) ||
        (stripped != null && RegExp('[dmyhs]', caseSensitive: false).hasMatch(stripped))) {
      result.add(i);
    }
    i++;
  }
  return result;
}

/// Numéro de série Excel → « AAAA-MM-JJ » ou « AAAA-MM-JJ HH:MM » (heure du classeur, sans fuseau).
String serialToIso(double serial, {bool date1904 = false}) {
  if (!serial.isFinite) return '';
  final epoch = date1904 ? DateTime.utc(1904) : DateTime.utc(1899, 12, 30);
  final minutes = (serial * 1440).round();
  final d = epoch.add(Duration(minutes: minutes));
  String two(int n) => n.toString().padLeft(2, '0');
  final date = '${d.year.toString().padLeft(4, '0')}-${two(d.month)}-${two(d.day)}';
  final time = '${two(d.hour)}:${two(d.minute)}';
  return time == '00:00' && serial == serial.truncateToDouble() ? date : '$date $time';
}
