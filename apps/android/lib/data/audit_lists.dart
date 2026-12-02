import 'audits.dart';

/// Audits dont les résultats sont enregistrés (les autres états ne produisent pas de conseils).
const _finished = {'completed', 'partial'};

int _finishedAt(AuditListItem a) =>
    DateTime.parse(a.summary.completedAt ?? '${a.summary.periodEnd}T00:00:00Z').millisecondsSinceEpoch;

const _accents = {
  'à': 'a', 'â': 'a', 'ä': 'a', 'á': 'a', 'ç': 'c', 'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e', 'î': 'i', 'ï': 'i', //
  'í': 'i', 'ô': 'o', 'ö': 'o', 'ó': 'o', 'ù': 'u', 'û': 'u', 'ü': 'u', 'ú': 'u', 'ÿ': 'y', 'œ': 'oe', 'æ': 'ae',
};

/// Clé de tri des noms : sans casse ni accents (ordre proche de `localeCompare('fr')` du Web).
String _sortKey(String name) => name.toLowerCase().split('').map((c) => _accents[c] ?? c).join();

int compareNames(String a, String b) {
  final byKey = _sortKey(a).compareTo(_sortKey(b));
  return byKey != 0 ? byKey : a.compareTo(b);
}

/// Dernier audit terminé de chaque espace actif : base de l'écran Conseils (ADR-0041). Trié par nom d'espace.
List<AuditListItem> latestAuditPerWorkspace(List<AuditListItem> list) {
  final latest = <String, AuditListItem>{};
  for (final a in list) {
    if (a.workspaceArchived || !_finished.contains(a.summary.status)) continue;
    final previous = latest[a.summary.workspaceId];
    if (previous == null || _finishedAt(a) > _finishedAt(previous)) latest[a.summary.workspaceId] = a;
  }
  return latest.values.toList()..sort((a, b) => compareNames(a.workspaceName, b.workspaceName));
}

/// Option d'une liste de choix : valeur vide = « tous ».
typedef FilterOption = ({String value, String label});

/// Espaces présents dans une liste d'audits, pour le filtre « Espace » (« Tous les espaces » en premier).
List<FilterOption> workspaceFilterOptions(List<AuditListItem> list) {
  final names = <String, String>{for (final a in list) a.summary.workspaceId: a.workspaceName};
  final sorted = names.entries.toList()..sort((a, b) => compareNames(a.value, b.value));
  return [(value: '', label: 'Tous les espaces'), for (final e in sorted) (value: e.key, label: e.value)];
}

/// Filtres de l'écran Audits ; une valeur vide signifie « tous ».
class AuditFilters {
  const AuditFilters({this.workspaceId = '', this.type = ''});

  final String workspaceId;
  final String type;

  bool get active => workspaceId.isNotEmpty || type.isNotEmpty;

  AuditFilters copyWith({String? workspaceId, String? type}) =>
      AuditFilters(workspaceId: workspaceId ?? this.workspaceId, type: type ?? this.type);
}

List<AuditListItem> filterAudits(List<AuditListItem> list, AuditFilters f) => [
  for (final a in list)
    if ((f.workspaceId.isEmpty || a.summary.workspaceId == f.workspaceId) &&
        (f.type.isEmpty || a.summary.type == f.type))
      a,
];

/// Filtres de l'écran Conseils ; une valeur vide signifie « tous ».
class AdviceFilters {
  const AdviceFilters({this.workspaceId = '', this.priority = '', this.effort = '', this.status = ''});

  final String workspaceId;
  final String priority;
  final String effort;
  final String status;

  bool get active => workspaceId.isNotEmpty || priority.isNotEmpty || effort.isNotEmpty || status.isNotEmpty;

  AdviceFilters copyWith({String? workspaceId, String? priority, String? effort, String? status}) => AdviceFilters(
    workspaceId: workspaceId ?? this.workspaceId,
    priority: priority ?? this.priority,
    effort: effort ?? this.effort,
    status: status ?? this.status,
  );
}

List<AdviceItem> filterAdvice(List<AdviceItem> items, AdviceFilters f) => [
  for (final r in items)
    if ((f.workspaceId.isEmpty || r.workspaceId == f.workspaceId) &&
        (f.priority.isEmpty || r.recommendation.priorityLevel == f.priority) &&
        (f.effort.isEmpty || r.recommendation.effort == f.effort) &&
        (f.status.isEmpty || r.recommendation.status == f.status))
      r,
];
