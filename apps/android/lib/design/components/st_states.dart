import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../tokens.g.dart';
import '../visual.dart';
import 'motion.dart';
import 'st_button.dart';

Color _primaryText(BuildContext c) =>
    Theme.of(c).brightness == Brightness.dark ? StDark.primaryText : StLight.primaryText;
Color _errorText(BuildContext c) => Theme.of(c).brightness == Brightness.dark ? StDark.errorText : StLight.errorText;

/// État vide : pourquoi c'est vide et quoi faire. Jamais de chiffres fictifs.
class StEmptyState extends StatelessWidget {
  const StEmptyState({
    super.key,
    required this.title,
    this.message,
    this.icon = LucideIcons.inbox,
    this.action,
    this.illustration,
  });

  /// Illustration à la place de l'icône mise en scène (ADR-0055).
  final Widget? illustration;
  final String title;
  final String? message;
  final IconData icon;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 32, horizontal: 16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          illustration ?? StIllustratedIcon(icon: icon),
          const SizedBox(height: 12),
          Text(title, style: theme.textTheme.titleLarge, textAlign: TextAlign.center),
          if (message != null) ...[
            const SizedBox(height: 8),
            Text(message!, style: theme.textTheme.bodyMedium, textAlign: TextAlign.center),
          ],
          if (action != null) ...[const SizedBox(height: 16), action!],
        ],
      ),
    );
  }
}

/// Erreur récupérable : message humain, action de reprise, aucun détail technique.
class StErrorState extends StatelessWidget {
  const StErrorState({
    super.key,
    this.title = 'Cette action n’a pas abouti',
    this.message = 'Vos données sont intactes. Vérifiez votre connexion puis réessayez.',
    this.onRetry,
    this.retryLabel = 'Réessayer',
  });

  final String title;
  final String message;
  final VoidCallback? onRetry;
  final String retryLabel;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      liveRegion: true,
      container: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 32, horizontal: 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ExcludeSemantics(child: Icon(LucideIcons.triangleAlert, size: 32, color: _errorText(context))),
            const SizedBox(height: 12),
            Text(title, style: theme.textTheme.titleLarge, textAlign: TextAlign.center),
            const SizedBox(height: 8),
            Text(message, style: theme.textTheme.bodyMedium, textAlign: TextAlign.center),
            if (onRetry != null) ...[
              const SizedBox(height: 16),
              StButton(
                label: retryLabel,
                icon: LucideIcons.refreshCw,
                variant: StButtonVariant.secondary,
                onPressed: onRetry,
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// Chargement annoncé ; le libellé décrit l'étape réelle.
class StLoadingState extends StatelessWidget {
  const StLoadingState({super.key, this.label = 'Chargement…'});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      liveRegion: true,
      label: label,
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 24),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            SizedBox.square(
              dimension: 24,
              child: MediaQuery.disableAnimationsOf(context)
                  ? Icon(LucideIcons.loaderCircle, color: _primaryText(context))
                  : CircularProgressIndicator(strokeWidth: 3, color: _primaryText(context)),
            ),
            const SizedBox(width: 12),
            // Texte agrandi : le libellé passe à la ligne au lieu de déborder.
            Flexible(child: Text(label, style: Theme.of(context).textTheme.bodyMedium)),
          ],
        ),
      ),
    );
  }
}

/// Bloc de chargement : pulsation douce, figé si le mouvement est réduit.
class StSkeleton extends StatefulWidget {
  const StSkeleton({super.key, this.width = double.infinity, this.height = 20});

  final double width;
  final double height;

  @override
  State<StSkeleton> createState() => _StSkeletonState();
}

class _StSkeletonState extends State<StSkeleton> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1200));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (stDuration(context, StMotion.tap) == Duration.zero) {
      _c.stop();
      _c.value = 1;
    } else if (!_c.isAnimating) {
      _c.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final color = Theme.of(context).colorScheme.outlineVariant;
    return ExcludeSemantics(
      child: FadeTransition(
        opacity: Tween(begin: 0.5, end: 1.0).animate(_c),
        child: Container(
          width: widget.width,
          height: widget.height,
          decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(StRadius.button)),
        ),
      ),
    );
  }
}
