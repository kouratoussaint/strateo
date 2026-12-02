import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

import '../audit/draft.dart';
import '../audit/framework.dart';
import '../audit/time.dart';
import '../data/audits.dart';
import '../data/plans.dart';
import '../audit/readable.dart';
import '../features/audits/audit_labels.dart';

/// Niveau de mise en avant d'une étiquette (couleur dans le PDF, jamais seule porteuse de sens).
enum ReportTone { danger, warning, info, neutral, success }

sealed class ReportBlock {
  const ReportBlock();
}

class ReportParagraph extends ReportBlock {
  const ReportParagraph(this.text, {this.tone = 'body'});
  final String text;

  /// body, muted ou strong.
  final String tone;
}

class ReportFacts extends ReportBlock {
  const ReportFacts(this.rows);
  final List<(String, String)> rows;
}

class ReportSubheading extends ReportBlock {
  const ReportSubheading(this.text);
  final String text;
}

class ReportTable extends ReportBlock {
  const ReportTable({required this.columns, required this.widths, required this.rows});
  final List<String> columns;

  /// Parts de la largeur utile (somme = 1).
  final List<double> widths;
  final List<List<String>> rows;
}

class ReportItem extends ReportBlock {
  const ReportItem({required this.title, required this.lines, this.tag, this.tone = ReportTone.neutral});
  final String? tag;
  final ReportTone tone;
  final String title;
  final List<String> lines;
}

class ReportSection {
  const ReportSection(this.heading, this.blocks);
  final String heading;
  final List<ReportBlock> blocks;
}

class ReportModel {
  const ReportModel({
    required this.fileName,
    required this.title,
    required this.subtitle,
    required this.meta,
    required this.sections,
    required this.footer,
  });

  final String fileName;
  final String title;
  final String subtitle;
  final List<(String, String)> meta;
  final List<ReportSection> sections;
  final String footer;
}

const _priorityTone = {
  'very_high': ReportTone.danger,
  'high': ReportTone.warning,
  'medium': ReportTone.info,
  'low': ReportTone.neutral,
};
const taskStatusReportLabels = {
  'todo': 'À faire',
  'in_progress': 'En cours',
  'done': 'Terminée',
  'cancelled': 'Abandonnée',
};
const _taskTone = {
  'todo': ReportTone.neutral,
  'in_progress': ReportTone.info,
  'done': ReportTone.success,
  'cancelled': ReportTone.neutral,
};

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

/// Date et heure de génération dans le fuseau de l'espace (« 2 décembre 2026 à 15:30 »), comme le Web.
String formatGeneratedAt(DateTime at, String timezone) {
  final known = isKnownZone(timezone);
  final utc = at.toUtc();
  final local = utc.add(Duration(minutes: known ? offsetMinutesAt(timezone, utc.millisecondsSinceEpoch) : 0));
  String two(int n) => n.toString().padLeft(2, '0');
  return '${local.day} ${_months[local.month - 1]} ${local.year} à ${two(local.hour)}:${two(local.minute)}'
      '${known ? '' : ' (UTC)'}';
}

/// Nom de fichier sûr : lettres ASCII, chiffres et tirets (mêmes règles que le Web).
String reportFileName(String workspaceName, String periodEnd) {
  const from = 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝŸŒÆ';
  const to = 'aaaaaaceeeeiiiinooooouuuuyyoeaaaaaaceeeeiiiinooooouuuuyyoa';
  final buf = StringBuffer();
  for (final ch in workspaceName.split('')) {
    final i = from.indexOf(ch);
    buf.write(i >= 0 ? to[i] : ch);
  }
  var slug = buf.toString().toLowerCase().replaceAll(RegExp('[^a-z0-9]+'), '-').replaceAll(RegExp(r'^-+|-+$'), '');
  if (slug.length > 40) slug = slug.substring(0, 40);
  return 'strateo-rapport-${slug.isEmpty ? 'espace' : slug}-${periodEnd.substring(0, 10)}.pdf';
}

String _plural(int n, String word) => '$n $word${n > 1 ? 's' : ''}';

/// Contenu du rapport PDF d'un audit (parité Web, ADR-0024) : uniquement des données enregistrées
/// (aucune statistique inventée, N/D jamais remplacé par 0), avec la méthode et les limites.
ReportModel buildReport({
  required AuditDetail audit,
  required ActionPlan? plan,
  required String workspaceName,
  required String? preparedBy,
  required DateTime generatedAt,
  required String timezone,
  required sc.Framework? framework,
}) {
  final s = audit.summary;
  String label(String id) => framework == null ? id : criterionLabel(framework, id);
  String? dimensionOf(String id) => framework == null ? null : criterionDimension(framework, id);
  final generated = formatGeneratedAt(generatedAt, timezone);

  final meta = <(String, String)>[
    ('Espace', workspaceName),
    ('Réseau', s.platform ?? 'Non précisé'),
    ('Période analysée', 'du ${formatIsoDate(s.periodStart)} au ${formatIsoDate(s.periodEnd)}'),
    if (s.completedAt != null) ('Audit réalisé le', formatIsoDate(s.completedAt!)),
    if (preparedBy != null) ('Préparé par', preparedBy),
    ('Rapport généré le', generated),
  ];

  final inScope = audit.criteria.where((c) => c.status != 'not_applicable').toList();
  final evaluated = inScope.where((c) => c.status == 'evaluated').length;
  final summary = <ReportBlock>[];
  final score = s.globalScore;
  if (score != null && (s.scoreStatus == 'published' || s.scoreStatus == 'partial')) {
    summary.add(
      ReportParagraph(
        'Stratéo Score : ${sc.formatScoreFr(score)} / 100 — ${sc.scoreLevelLabelsFr[sc.scoreLevel(score)]}',
        tone: 'strong',
      ),
    );
    if (s.scoreStatus == 'partial') {
      summary.add(
        const ReportParagraph(
          'Score partiel : moins de 80 % des critères du périmètre ont pu être évalués.',
          tone: 'muted',
        ),
      );
    }
  } else {
    summary
      ..add(const ReportParagraph('Stratéo Score : N/D', tone: 'strong'))
      ..add(
        ReportParagraph(
          s.scoreStatus == 'unavailable'
              ? 'Aucun critère applicable n’a pu être évalué pour cet audit.'
              : 'Données insuffisantes pour publier un score : moins de 40 % des critères ont pu être évalués.',
          tone: 'muted',
        ),
      );
  }
  final coverage = s.coverage;
  summary.add(
    ReportFacts([
      (
        'Couverture',
        coverage == null
            ? 'N/D'
            : '${sc.formatScoreFr(coverage, kind: 'coverage')} % · ${sc.coverageLevelLabelsFr[sc.coverageLevel(coverage)]}',
      ),
      ('Fiabilité indicative', sc.formatReliabilityFr(audit.reliability)),
      ('Critères évalués', '$evaluated sur ${inScope.length} dans le périmètre de l’audit'),
      ('Recommandations', '${audit.recommendations.length}'),
    ]),
  );
  final dims = audit.dimensions.where((d) => !d.excluded).toList();
  if (dims.isNotEmpty) {
    summary.add(
      ReportTable(
        columns: const ['Dimension', 'Score', 'Couverture'],
        widths: const [0.56, 0.22, 0.22],
        rows: [
          for (final d in dims)
            [
              dimensionLabels[d.dimensionId] ?? d.dimensionId,
              d.score == null ? 'N/D' : '${sc.formatScoreFr(d.score)} / 100',
              d.coverage == null ? 'N/D' : '${sc.formatScoreFr(d.coverage, kind: 'coverage')} %',
            ],
        ],
      ),
    );
  }

  final recommendations = audit.recommendations.isEmpty
      ? <ReportBlock>[
          const ReportParagraph(
            'Aucune recommandation ne peut être justifiée par les données de cet audit.',
            tone: 'muted',
          ),
        ]
      : <ReportBlock>[
          for (final r in audit.recommendations)
            ReportItem(
              tag: r.priorityLevel == null ? null : priorityLabels[r.priorityLevel],
              tone: _priorityTone[r.priorityLevel] ?? ReportTone.neutral,
              title: r.observation,
              lines: [
                'Action : ${r.action}',
                [
                  if (r.effort != null) effortLabels[r.effort] ?? r.effort!,
                  formatFcfa(r.costFcfa),
                  if (r.kpi != null) 'Indicateur de suivi : ${readableKpi(r.kpi, label)}',
                  if (r.basis != null) 'Fondé sur : ${basisLabels[r.basis] ?? r.basis}',
                  if (r.criterionId != null) 'Critère : ${label(r.criterionId!)}',
                ].join(' · '),
                if (r.status == 'accepted') 'Retenue dans le plan d’action',
              ],
            ),
        ];

  final List<ReportBlock> planBlocks;
  if (plan == null || plan.tasks.isEmpty) {
    planBlocks = const [ReportParagraph('Aucun plan d’action n’a encore été créé pour cet audit.', tone: 'muted')];
  } else {
    final (:done, :total) = planProgress(plan.tasks);
    planBlocks = [
      ReportParagraph(
        '${plan.title} : ${_plural(done, 'tâche')} ${done > 1 ? 'terminées' : 'terminée'} sur $total',
        tone: 'strong',
      ),
      for (final t in plan.tasks)
        ReportItem(
          tag: taskStatusReportLabels[t.status] ?? t.status,
          tone: _taskTone[t.status] ?? ReportTone.neutral,
          title: t.title,
          lines: [
            if (t.description != null) t.description!,
            [
              if (t.dueAt != null) 'Échéance : ${formatIsoDate(t.dueAt!)}',
              if (t.priorityLevel != null) priorityLabels[t.priorityLevel] ?? t.priorityLevel!,
            ].join(' · '),
          ].where((l) => l.isNotEmpty).toList(),
        ),
    ];
  }

  final groups = <String, List<StoredCriterion>>{};
  for (final c in inScope) {
    groups.putIfAbsent(dimensionOf(c.criterionId) ?? 'autre', () => []).add(c);
  }
  final criteria = <ReportBlock>[
    const ReportParagraph(
      'N/D : donnée non disponible, jamais comptée comme 0. Les critères hors du périmètre de cet audit ne sont pas listés.',
      tone: 'muted',
    ),
    for (final MapEntry(key: dim, value: list) in groups.entries) ...[
      ReportSubheading(dimensionLabels[dim] ?? 'Autres critères'),
      ReportTable(
        columns: const ['Critère', 'Résultat', 'Justification'],
        widths: const [0.38, 0.17, 0.45],
        rows: [
          for (final c in list)
            [
              label(c.criterionId),
              c.status == 'evaluated'
                  ? (c.score == null ? 'N/D' : '${sc.formatScoreFr(c.score)} / 100')
                  : (c.status == 'unavailable' ? 'N/D' : 'Non applicable'),
              c.justification ?? '—',
            ],
        ],
      ),
    ],
  ];

  final seen = <String>{};
  final sources = <ReportBlock>[
    for (final e in audit.evidence)
      if (seen.add('${e.provenance} (${evidenceSourceLabels[e.source] ?? e.source})'))
        ReportParagraph('• ${e.provenance} (${evidenceSourceLabels[e.source] ?? e.source})'),
  ];
  if (sources.isEmpty) sources.add(const ReportParagraph('Aucune source enregistrée.', tone: 'muted'));
  sources
    ..add(
      ReportParagraph(
        'Méthode : analyse déterministe Stratéo Core (référentiel ${audit.frameworkVersion}, '
        'moteur ${audit.engineVersion ?? 'non précisé'}), sans intelligence artificielle. '
        'Les résultats dépendent uniquement des données fournies pour cet audit.',
      ),
    )
    ..add(
      const ReportParagraph(
        'Limites : le score ne mesure que les critères observables avec ces données ; il ne juge ni l’apparence '
        'ni la personnalité des personnes. Les recommandations sont des pistes d’amélioration : elles ne garantissent '
        'ni ventes ni résultats.',
      ),
    );

  return ReportModel(
    fileName: reportFileName(workspaceName, s.periodEnd),
    title: 'Rapport d’audit — ${auditTypeLabels[s.type] ?? s.type}',
    subtitle: workspaceName,
    meta: meta,
    sections: [
      ReportSection('Synthèse', summary),
      ReportSection('Recommandations (${audit.recommendations.length})', recommendations),
      ReportSection('Plan d’action', planBlocks),
      ReportSection('Critères analysés', criteria),
      ReportSection('Sources, méthode et limites', sources),
    ],
    footer: 'Stratéo · $workspaceName · généré le $generated',
  );
}
