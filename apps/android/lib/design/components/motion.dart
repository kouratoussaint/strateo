import 'package:material_ui/material_ui.dart';

import '../tokens.g.dart';

/// Durée effective : nulle si le système demande de réduire les animations.
Duration stDuration(BuildContext context, Duration duration) =>
    MediaQuery.disableAnimationsOf(context) ? Duration.zero : duration;

/// Apparition d'un élément (ADR-0051) : fondu et montée de 8 dp, courbe ease-out, sur la durée du token donné
/// (confirmation 250 ms, fin d'audit 400 ms) ; immédiate si le mouvement est réduit (système ou réglage).
class StEnter extends StatelessWidget {
  const StEnter({super.key, required this.duration, required this.child});

  final Duration duration;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final effective = stDuration(context, duration);
    if (effective == Duration.zero) return child;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: effective,
      curve: Curves.easeOut,
      builder: (context, value, child) => Opacity(
        opacity: value,
        child: Transform.translate(offset: Offset(0, (1 - value) * StMotion.offset), child: child),
      ),
      child: child,
    );
  }
}
