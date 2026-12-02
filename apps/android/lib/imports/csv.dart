import 'dart:convert';
import 'dart:typed_data';

import 'table.dart';

const _delimiters = [';', ',', '\t'];
const _delimiterLabels = {';': 'point-virgule', ',': 'virgule', '\t': 'tabulation'};

/// Séparateur le plus fréquent dans la première ligne, hors guillemets (Excel en français : « ; »), parité Web.
String detectDelimiter(String text) {
  final counts = {for (final d in _delimiters) d: 0};
  var quoted = false;
  for (final ch in text.split('')) {
    if (ch == '"') {
      quoted = !quoted;
    } else if (!quoted && (ch == '\n' || ch == '\r')) {
      break;
    } else if (!quoted && counts.containsKey(ch)) {
      counts[ch] = counts[ch]! + 1;
    }
  }
  var best = ',';
  var max = 0;
  for (final d in _delimiters) {
    if (counts[d]! > max) {
      best = d;
      max = counts[d]!;
    }
  }
  return best;
}

/// Lecture CSV (RFC 4180) : guillemets, guillemets doublés, retours à la ligne dans les champs, CRLF, BOM.
ImportedTable parseCsv(String input) {
  final text = input.startsWith('﻿') ? input.substring(1) : input;
  if (text.trim().isEmpty) throw const ImportError(ImportErrorKind.empty);
  final delimiter = detectDelimiter(text);
  final rows = <List<String>>[];
  var row = <String>[];
  final field = StringBuffer();
  var quoted = false;
  for (var i = 0; i < text.length; i++) {
    final ch = text[i];
    if (quoted) {
      if (ch == '"') {
        if (i + 1 < text.length && text[i + 1] == '"') {
          field.write('"');
          i++;
        } else {
          quoted = false;
        }
      } else {
        field.write(ch);
      }
    } else if (ch == '"' && field.isEmpty) {
      quoted = true;
    } else if (ch == delimiter) {
      row.add(field.toString());
      field.clear();
    } else if (ch == '\n' || ch == '\r') {
      if (ch == '\r' && i + 1 < text.length && text[i + 1] == '\n') i++;
      row.add(field.toString());
      rows.add(row);
      row = [];
      field.clear();
      if (rows.length > ImportLimits.maxRows + 2) throw const ImportError(ImportErrorKind.tooManyRows);
    } else {
      field.write(ch);
    }
  }
  if (quoted) throw const ImportError(ImportErrorKind.malformed, 'guillemet non fermé');
  if (field.isNotEmpty || row.isNotEmpty) {
    row.add(field.toString());
    rows.add(row);
  }
  return finishTable(rows, 'CSV, séparateur ${_delimiterLabels[delimiter]}');
}

/// Décodage : UTF-8 strict, sinon Windows-1252 (anciens exports Excel).
String decodeText(Uint8List bytes) {
  try {
    return utf8.decode(bytes);
  } on FormatException {
    return String.fromCharCodes(bytes.map(_cp1252));
  }
}

const _cp1252High = [
  0x20AC,
  0x81,
  0x201A,
  0x0192,
  0x201E,
  0x2026,
  0x2020,
  0x2021,
  0x02C6,
  0x2030,
  0x0160,
  0x2039,
  0x0152,
  0x8D,
  0x017D,
  0x8F, //
  0x90,
  0x2018,
  0x2019,
  0x201C,
  0x201D,
  0x2022,
  0x2013,
  0x2014,
  0x02DC,
  0x2122,
  0x0161,
  0x203A,
  0x0153,
  0x9D,
  0x017E,
  0x0178,
];

int _cp1252(int b) => b >= 0x80 && b < 0xA0 ? _cp1252High[b - 0x80] : b;
