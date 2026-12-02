/// Tableau lu dans un fichier importé : en-têtes et lignes de texte brut (parité Web, ADR-0026).
class ImportedTable {
  const ImportedTable({required this.headers, required this.rows, required this.detail});
  final List<String> headers;
  final List<List<String>> rows;

  /// Feuille lue (XLSX) ou séparateur détecté (CSV), pour l'affichage.
  final String detail;
}

/// Limites appliquées avant toute lecture (fichiers volumineux ou piégés refusés), identiques au Web.
abstract final class ImportLimits {
  static const maxBytes = 10 * 1024 * 1024;
  static const maxRows = 5000;
  static const maxColumns = 200;
  static const maxCellLength = 10000;
  static const maxUncompressedBytes = 50 * 1024 * 1024;
  static const maxZipEntries = 2000;
}

enum ImportErrorKind { tooLarge, empty, unsupported, malformed, tooManyRows, tooManyColumns }

class ImportError implements Exception {
  const ImportError(this.kind, [this.detail]);
  final ImportErrorKind kind;
  final String? detail;

  @override
  String toString() => 'ImportError($kind${detail == null ? '' : ', $detail'})';
}

const importErrorMessages = {
  ImportErrorKind.tooLarge: 'Fichier trop volumineux : 10 Mo au maximum.',
  ImportErrorKind.empty: 'Le fichier ne contient aucune ligne de données.',
  ImportErrorKind.unsupported: 'Format non pris en charge : utilisez un fichier CSV ou XLSX (Excel).',
  ImportErrorKind.malformed: 'Le fichier est illisible ou endommagé.',
  ImportErrorKind.tooManyRows: 'Trop de lignes : 5 000 au maximum par import.',
  ImportErrorKind.tooManyColumns: 'Trop de colonnes : 200 au maximum.',
};

/// Normalise un tableau : cellules tronquées, lignes vides retirées, colonnes complétées, limites vérifiées.
ImportedTable finishTable(List<List<String>> raw, String detail) {
  final clean = [
    for (final r in raw)
      [
        for (final c in r)
          (c.length > ImportLimits.maxCellLength ? c.substring(0, ImportLimits.maxCellLength) : c).trim(),
      ],
  ].where((r) => r.any((c) => c.isNotEmpty)).toList();
  if (clean.length < 2) throw const ImportError(ImportErrorKind.empty);
  final width = clean.map((r) => r.length).reduce((a, b) => a > b ? a : b);
  if (width > ImportLimits.maxColumns) throw const ImportError(ImportErrorKind.tooManyColumns);
  if (clean.length - 1 > ImportLimits.maxRows) throw const ImportError(ImportErrorKind.tooManyRows);
  List<String> pad(List<String> r) => [...r, ...List.filled(width - r.length, '')];
  final padded = clean.map(pad).toList();
  final head = padded.first;
  return ImportedTable(
    headers: [for (var i = 0; i < head.length; i++) head[i].isEmpty ? 'Colonne ${i + 1}' : head[i]],
    rows: padded.sublist(1),
    detail: detail,
  );
}
