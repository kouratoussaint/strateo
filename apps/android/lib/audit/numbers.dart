/// Lecture d'un nombre saisi en français (ex. 1 500 ; 12,5). Vide = non relevé (null), jamais 0 ;
/// invalide = NaN (erreur à afficher). Parité avec apps/web/src/audit/numbers.ts.
double? parseFrenchNumber(String raw) {
  final s = raw.trim();
  if (s.isEmpty) return null;
  final normalized = s.replaceAll(RegExp('[\\s  ]'), '').replaceFirst(',', '.');
  if (!RegExp(r'^\d+(\.\d+)?$').hasMatch(normalized)) return double.nan;
  return double.parse(normalized);
}

bool isInvalidNumber(String raw) => parseFrenchNumber(raw)?.isNaN ?? false;
