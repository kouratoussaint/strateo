import 'package:strateo_audit_engine/strateo_audit_engine.dart';

/// Textes enregistrés rendus lisibles à la lecture (ADR-0054, parité Web : readable.ts). Les audits enregistrés avant
/// les règles 1.1 portent des codes internes, la grille de notation en guise de justification et des dates ISO : on
/// les présente sans rien inventer (une justification qui n'était que la grille devient absente).

const _months = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

String _frDate(String iso) {
  final p = iso.split('-');
  final m = int.parse(p[1]);
  if (m < 1 || m > 12) return iso;
  return '${int.parse(p[2])} ${_months[m - 1]} ${p[0]}';
}

const _iso = r'(\d{4}-\d{2}-\d{2})';

/// Indicateur de suivi : « Critère X ≥ N » et « Critère X évalué… » réécrits avec le libellé du critère.
String? readableKpi(String? kpi, String Function(String id) label) {
  if (kpi == null) return null;
  return kpi
      .replaceAllMapped(
        RegExp(r'Critère ([A-Z]+_\d{3}) ≥ (\d+)'),
        (m) => '« ${label(m[1]!)} » noté ${m[2]}/100 ou plus au prochain audit',
      )
      .replaceAllMapped(RegExp(r'Critère ([A-Z]+_\d{3})'), (m) => '« ${label(m[1]!)} »');
}

final Set<String> _gridNotes = {
  for (final s in coreScoring.specs)
    if (s.note != null) s.note!,
};

/// Justification d'un critère : la grille de notation recopiée par d'anciens audits n'est pas une observation.
String? readableJustification(String? text) => text == null || _gridNotes.contains(text) ? null : text;

/// Provenance d'une source : période et dates en français, pluriel accordé.
String readableProvenance(String text) => text
    .replaceAllMapped(RegExp('$_iso → $_iso'), (m) => 'du ${_frDate(m[1]!)} au ${_frDate(m[2]!)}')
    .replaceAllMapped(RegExp('\\b$_iso\\b'), (m) => _frDate(m[1]!))
    .replaceAllMapped(
      RegExp(r'\b(\d+) publication\(s\)'),
      (m) => '${m[1]} publication${int.parse(m[1]!) > 1 ? 's' : ''}',
    );

/// Recommandations déjà triées : un même constat n'apparaît qu'une fois (la plus prioritaire est gardée).
List<T> withoutDuplicates<T>(List<T> sorted, String Function(T) observation) {
  final seen = <String>{};
  return [
    for (final r in sorted)
      if (seen.add(observation(r).trim().toLowerCase())) r,
  ];
}
