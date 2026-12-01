import 'package:material_ui/material_ui.dart';

import '../tokens.g.dart';

enum StTone { neutral, primary, info, success, warning, danger }

class StBadge extends StatelessWidget {
  const StBadge({super.key, required this.label, this.tone = StTone.neutral});

  final String label;
  final StTone tone;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final (Color bg, Color fg) = switch (tone) {
      StTone.neutral => (scheme.surface, scheme.onSurface),
      StTone.primary => (StSemantic.primary, StSemantic.onPrimary),
      StTone.info => (StSemantic.info, StSemantic.onInfo),
      StTone.success => (StSemantic.successFill, StSemantic.onSuccessFill),
      StTone.warning => (StSemantic.warningFill, StSemantic.onWarningFill),
      StTone.danger => (StSemantic.errorFill, StSemantic.onErrorFill),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(999),
        border: tone == StTone.neutral ? Border.all(color: scheme.outlineVariant) : null,
      ),
      child: Text(
        label,
        style: Theme.of(context).textTheme.bodyMedium
            ?.copyWith(color: fg, fontWeight: FontWeight.w600, fontVariations: const [FontVariation.weight(600)]),
      ),
    );
  }
}
