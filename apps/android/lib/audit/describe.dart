import 'package:strateo_recommendation_engine/strateo_recommendation_engine.dart' as rec;

const _ops = {
  'lt': 'inférieur à',
  'lte': 'au plus',
  'gt': 'supérieur à',
  'gte': 'au moins',
  'eq': 'égal à',
  'neq': 'différent de',
};

String formatDecimal(double v, {int maxFractionDigits = 1}) {
  var s = v.toStringAsFixed(maxFractionDigits);
  if (s.contains('.')) s = s.replaceFirst(RegExp(r'\.?0+$'), '');
  final parts = s.split('.');
  final grouped = parts[0].replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ' ');
  return parts.length > 1 ? '$grouped,${parts[1]}' : grouped;
}

String _value(Object? v, String unit) {
  if (v == null) return 'N/D';
  if (v is bool) return v ? 'oui' : 'non';
  if (v is num) return '${formatDecimal(v.toDouble())}${unit == 'percent' ? ' %' : ''}';
  return '$v';
}

/// Justification lisible (parité avec apps/web/src/audit/describe.ts) ; N/D reste N/D.
String describeReason(rec.Reason r) {
  switch (r.op) {
    case 'is_true':
      return '${r.label} : oui';
    case 'is_false':
      return '${r.label} : non';
    case 'present':
      return '${r.label} : relevé';
    case 'absent':
      return '${r.label} : non relevé';
  }
  if (r.kind == 'criterion_status') {
    return '${r.label} : ${r.actual == 'unavailable' ? 'non disponible' : '${r.actual}'}';
  }
  final op = _ops[r.op];
  final actual = _value(r.actual, r.unit);
  return op != null && r.threshold != null
      ? '${r.label} : $actual ($op ${_value(r.threshold, r.unit)})'
      : '${r.label} : $actual';
}

String describeReasons(List<rec.Reason> reasons) => reasons.map(describeReason).join(' ; ');

/// Libellé d'un fait du catalogue (sa description), ou sa clé s'il est inconnu.
String factLabel(String key) => rec.factCatalog[key]?.description ?? key;

/// Justification enregistrée d'un critère (ADR-0054) : ce qui a été observé, jamais la grille de notation.
/// Noté par la grille Core → conditions remplies ; évalué par une personne → sa note ; non disponible → ce qui manque.
String? justificationOf({
  required String status,
  required String origin,
  required List<rec.Reason> reasons,
  required String? note,
  required List<String> missing,
  required String method,
}) {
  if (status == 'not_applicable') return null;
  if (origin == 'core') {
    final text = describeReasons(reasons);
    return text.isEmpty ? null : text;
  }
  if (origin == 'assessment') return note;
  if (missing.isNotEmpty) {
    return 'Données manquantes pour le noter : ${missing.map((k) => '« ${factLabel(k)} »').join(', ')}.';
  }
  if (method != 'algorithmic') {
    return 'Évaluation humaine nécessaire : aucune donnée importée ne permet de noter ce critère.';
  }
  return 'Les données fournies ne suffisent pas à noter ce critère.';
}
