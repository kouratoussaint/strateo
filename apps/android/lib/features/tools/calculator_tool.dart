import 'package:material_ui/material_ui.dart';
import 'package:strateo_analytics_engine/strateo_analytics_engine.dart';

import '../../design/components.dart';
import 'common.dart';

/// Saisie d'un nombre entier positif ; vide = donnée manquante (N/D), jamais 0 (parité Web).
({double? value, String? error}) parseCount(String text) {
  final t = text.replaceAll(RegExp(r'\s'), '');
  if (t.isEmpty) return (value: null, error: null);
  if (!RegExp(r'^\d+$').hasMatch(t)) {
    return (value: null, error: 'Nombre entier positif attendu (sans virgule ni signe).');
  }
  final n = int.tryParse(t);
  if (n == null || n > 9007199254740991) return (value: null, error: 'Nombre trop grand.');
  return (value: n.toDouble(), error: null);
}

class _Calc {
  const _Calc(this.key, this.title, this.fields, this.compute);
  final MetricKey key;
  final String title;
  final List<(String label, String? help)> fields;
  final Metric Function(double?, double?) compute;
}

final _calcs = [
  _Calc(MetricKey.engagementRateReach, 'Taux d’engagement (portée)', const [
    ('Interactions de la période', null),
    ('Portée unique du compte', 'Comptes atteints sur la même période.'),
  ], (i, r) => ratePercent(MetricKey.engagementRateReach, i, r)),
  _Calc(MetricKey.engagementRateFollowers, 'Taux d’engagement (abonnés)', const [
    ('Interactions de la période', null),
    ('Abonnés en fin de période', null),
  ], (i, f) => ratePercent(MetricKey.engagementRateFollowers, i, f)),
  _Calc(MetricKey.audienceGrowth, 'Croissance de l’audience', const [
    ('Abonnés au début', null),
    ('Abonnés à la fin', null),
  ], (s, e) => growthPercent(MetricKey.audienceGrowth, s, e)),
  _Calc(MetricKey.interactionsGrowth, 'Évolution des interactions', const [
    ('Interactions de la période précédente', 'Période de même durée.'),
    ('Interactions de la période', null),
  ], (p, c) => growthPercent(MetricKey.interactionsGrowth, p, c)),
];

class _CalcCard extends StatefulWidget {
  const _CalcCard(this.calc);
  final _Calc calc;

  @override
  State<_CalcCard> createState() => _CalcCardState();
}

class _CalcCardState extends State<_CalcCard> {
  final _a = TextEditingController();
  final _b = TextEditingController();

  @override
  void dispose() {
    _a.dispose();
    _b.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final c = widget.calc;
    final pa = parseCount(_a.text);
    final pb = parseCount(_b.text);
    final metric = pa.error != null || pb.error != null ? null : c.compute(pa.value, pb.value);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(header: true, child: Text(c.title, style: theme.textTheme.titleMedium)),
            const SizedBox(height: 12),
            for (final (i, (label, help)) in c.fields.indexed) ...[
              StTextField(
                label: label,
                help: help,
                controller: i == 0 ? _a : _b,
                keyboardType: TextInputType.number,
                error: (i == 0 ? pa : pb).error,
                onChanged: (_) => setState(() {}),
              ),
              const SizedBox(height: 8),
            ],
            Semantics(
              liveRegion: true,
              child: MergeSemantics(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Résultat', style: theme.textTheme.bodyMedium),
                    Text(
                      metric == null
                          ? 'N/D'
                          : formatValue(metric.value, unit: metric.unit == MetricUnit.percent ? 'percent' : ''),
                      style: theme.textTheme.headlineSmall,
                    ),
                    if (metric?.reason case final reason?) Text(unavailableReasonLabelsFr[reason] ?? ''),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 8),
            Text('Calcul : ${metricDefinitions[c.key]!.$2}', style: theme.textTheme.bodySmall),
          ],
        ),
      ),
    );
  }
}

/// Calculateur (parité Web, ADR-0034) : formules du moteur de statistiques ; donnée manquante = N/D, jamais 0.
class CalculatorTool extends StatelessWidget {
  const CalculatorTool({super.key});

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Text(
        'Saisissez les chiffres relevés dans les statistiques de la plateforme. Valeur affichée arrondie à 2 décimales ; '
        'un champ vide ou un dénominateur nul donne N/D.',
        style: Theme.of(context).textTheme.bodyMedium,
      ),
      const SizedBox(height: 12),
      for (final c in _calcs) ...[_CalcCard(c), const SizedBox(height: 12)],
    ],
  );
}
