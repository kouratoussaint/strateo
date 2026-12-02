import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../audit/draft.dart';
import '../../data/audits.dart';
import 'audit_labels.dart';

/// Lien vers un audit enregistré : type, réseau, espace, période et score (« Score non publié », jamais 0).
class AuditTile extends StatelessWidget {
  const AuditTile({super.key, required this.audit, this.workspaceName, this.workspaceArchived = false});

  final AuditSummary audit;
  final String? workspaceName;
  final bool workspaceArchived;

  @override
  Widget build(BuildContext context) {
    final a = audit;
    // Surface propre : l'effet du toucher reste visible même sous un fond coloré (transition de page).
    return Material(
      type: MaterialType.transparency,
      child: ListTile(
        contentPadding: EdgeInsets.zero,
        title: Text('${auditTypeLabels[a.type] ?? a.type} · ${a.platform ?? 'réseau non précisé'}'),
        subtitle: Text(
          [
            if (workspaceName != null) '$workspaceName${workspaceArchived ? ' (espace archivé)' : ''}',
            'Période du ${formatIsoDate(a.periodStart)} au ${formatIsoDate(a.periodEnd)}',
            if (a.scoreStatus == 'partial') 'Score partiel',
          ].join('\n'),
        ),
        isThreeLine: workspaceName != null || a.scoreStatus == 'partial',
        trailing: Text(a.globalScore == null ? 'Score non publié' : formatScore(a.globalScore)),
        onTap: () => context.push('/audits/${a.id}'),
      ),
    );
  }
}
