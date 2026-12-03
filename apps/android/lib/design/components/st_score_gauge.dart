import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';
import 'package:strateo_score_engine/strateo_score_engine.dart';

import '../tokens.g.dart';
import 'motion.dart';
import 'st_badge.dart';
import '../visual.dart';

const Map<ScoreLevel, Color> _ringColors = {
  ScoreLevel.excellent: StSemantic.successFill,
  ScoreLevel.veryGood: StSemantic.successFill,
  ScoreLevel.good: StSemantic.info,
  ScoreLevel.needsImprovement: StSemantic.warningFill,
  ScoreLevel.insufficient: StSemantic.errorFill,
};

const Map<ScoreStatus, String> _unpublishedReason = {
  ScoreStatus.insufficientCoverage:
      'Données insuffisantes pour publier un score : moins de 40 % des critères ont pu être évalués.',
  ScoreStatus.unavailable: 'Aucun critère applicable n’a pu être évalué pour cet audit.',
};

/// Jauge du Stratéo Score (miroir de ScoreGauge Web). Valeur, niveau, couverture et
/// fiabilité sont écrits ; N/D n'est jamais affiché comme 0 ; animation 800 ms coupée
/// si le système réduit les animations.
class StScoreGauge extends StatelessWidget {
  const StScoreGauge({
    super.key,
    required this.score,
    required this.coverage,
    required this.status,
    this.reliability,
    this.label = 'Stratéo Score',
  });

  final double? score;
  final double? coverage;
  final ScoreStatus status;
  final double? reliability;
  final String label;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final s = score;
    final level = s != null ? scoreLevel(s) : null;
    final c = coverage;
    final coverageText = c == null
        ? 'N/D'
        : '${formatScoreFr(c, kind: 'coverage')} % · ${coverageLevelLabelsFr[coverageLevel(c)]}';
    return Semantics(
      container: true,
      label: label,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          SizedBox.square(
            dimension: 168,
            child: Stack(
              alignment: Alignment.center,
              children: [
                ExcludeSemantics(
                  child: TweenAnimationBuilder<double>(
                    tween: Tween(begin: 0, end: s ?? 0),
                    duration: stDuration(context, StMotion.score),
                    curve: Curves.easeOut,
                    builder: (context, value, _) => DecoratedBox(
                      // Halo de la couleur du niveau (ADR-0055), sans effet sur la valeur écrite.
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        boxShadow: level == null
                            ? null
                            : [
                                BoxShadow(
                                  color: stHues[levelHues[level]]!.start.withValues(alpha: 0.35),
                                  blurRadius: 36,
                                ),
                              ],
                      ),
                      child: CustomPaint(
                        size: const Size.square(168),
                        painter: StRingPainter(
                          progress: value / 100,
                          color: level != null ? _ringColors[level]! : Colors.transparent,
                          track: theme.colorScheme.outlineVariant,
                          hue: level != null ? levelHues[level] : null,
                          fill: theme.colorScheme.surface,
                        ),
                      ),
                    ),
                  ),
                ),
                Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      formatScoreFr(s),
                      key: const Key('score-value'),
                      style: theme.textTheme.headlineLarge?.copyWith(fontSize: 44, height: 1),
                    ),
                    if (s != null) Text('sur 100', style: theme.textTheme.bodyMedium),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          if (level != null)
            Text(scoreLevelLabelsFr[level]!, style: theme.textTheme.titleLarge)
          else
            Text(
              _unpublishedReason[status] ?? 'Score non disponible.',
              style: theme.textTheme.bodyMedium,
              textAlign: TextAlign.center,
            ),
          if (status == ScoreStatus.partial) ...[
            const SizedBox(height: 8),
            const StBadge(label: 'Score partiel', tone: StTone.warning),
          ],
          const SizedBox(height: 12),
          _Row(label: 'Couverture', value: coverageText),
          _Row(label: 'Fiabilité indicative', value: formatReliabilityFr(reliability)),
        ],
      ),
    );
  }
}

class _Row extends StatelessWidget {
  const _Row({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      // Wrap : passe à la ligne sur écran étroit au lieu de déborder.
      child: Wrap(
        alignment: WrapAlignment.center,
        spacing: 12,
        children: [
          Text(label, style: t.bodyMedium),
          Text(value, style: t.bodyMedium?.copyWith(color: Theme.of(context).colorScheme.onSurface)),
        ],
      ),
    );
  }
}

/// Anneau de progression (0–1), départ en haut, extrémités arrondies.
class StRingPainter extends CustomPainter {
  StRingPainter({required this.progress, required this.color, required this.track, this.hue, this.fill});

  final double progress;
  final Color color;
  final Color track;

  /// Dégradé du niveau (ADR-0055) ; à défaut, la couleur unie.
  final StHue? hue;

  /// Disque intérieur (masque le halo au centre).
  final Color? fill;

  static const double stroke = 14;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final arcRect = rect.deflate(stroke / 2);
    if (fill != null) canvas.drawCircle(rect.center, arcRect.width / 2 - stroke / 2, Paint()..color = fill!);
    final base = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..color = track;
    canvas.drawArc(arcRect, 0, 2 * math.pi, false, base);
    if (progress <= 0) return;
    final arc = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round
      ..color = color;
    final h = hue;
    if (h != null) {
      arc.shader = LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [stHues[h]!.start, stHues[h]!.end],
      ).createShader(arcRect);
    }
    canvas.drawArc(arcRect, -math.pi / 2, 2 * math.pi * progress.clamp(0, 1), false, arc);
  }

  @override
  bool shouldRepaint(StRingPainter old) =>
      old.progress != progress || old.color != color || old.track != track || old.hue != hue || old.fill != fill;
}
