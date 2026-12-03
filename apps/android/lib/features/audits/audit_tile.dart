import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../audit/draft.dart';
import '../../data/audits.dart';
import '../../design/components.dart';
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
        contentPadding: const EdgeInsets.symmetric(vertical: 4),
        leading: a.platform == null ? null : StSocialIcon(platform: a.platform!, size: 36),
        title: Text(
          '${auditTypeLabels[a.type] ?? a.type} · ${a.platform == null ? 'réseau non précisé' : canonicalPlatform(a.platform!)}',
        ),
        subtitle: Text(
          [
            if (workspaceName != null) '$workspaceName${workspaceArchived ? ' (espace archivé)' : ''}',
            'Période du ${formatIsoDate(a.periodStart)} au ${formatIsoDate(a.periodEnd)}',
            if (a.scoreStatus == 'partial') 'Score partiel',
          ].join('\n'),
        ),
        isThreeLine: workspaceName != null || a.scoreStatus == 'partial',
        trailing: Semantics(
          label: a.globalScore == null ? 'Score non publié' : formatScore(a.globalScore),
          child: StScoreRing(score: a.globalScore, size: 52, decorative: true),
        ),
        onTap: () => context.push('/audits/${a.id}'),
      ),
    );
  }
}
