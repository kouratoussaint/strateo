import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../tokens.g.dart';
import 'motion.dart';

enum StButtonVariant { primary, secondary, ghost, danger }

/// Retour d'un appui sur un bouton (son « tap », ADR-0051), fourni par l'application ; sans fournisseur, rien.
class StTapFeedback extends InheritedWidget {
  const StTapFeedback({super.key, required this.onTap, required super.child});

  final VoidCallback onTap;

  static VoidCallback? maybeOf(BuildContext context) => context.getInheritedWidgetOfExactType<StTapFeedback>()?.onTap;

  @override
  bool updateShouldNotify(StTapFeedback oldWidget) => false;
}

/// Bouton Stratéo : 52 dp de haut, échelle 0,97 au toucher (100 ms), chargement annoncé.
class StButton extends StatefulWidget {
  const StButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.variant = StButtonVariant.primary,
    this.icon,
    this.loading = false,
    this.expand = false,
  });

  final String label;
  final VoidCallback? onPressed;
  final StButtonVariant variant;
  final IconData? icon;
  final bool loading;
  final bool expand;

  @override
  State<StButton> createState() => _StButtonState();
}

class _StButtonState extends State<StButton> {
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final enabled = widget.onPressed != null && !widget.loading;
    final (Color bg, Color fg, BorderSide side) = switch (widget.variant) {
      StButtonVariant.primary => (StSemantic.primary, StSemantic.onPrimary, BorderSide.none),
      StButtonVariant.danger => (StSemantic.errorFill, StSemantic.onErrorFill, BorderSide.none),
      StButtonVariant.secondary => (scheme.surface, _primaryText(context), BorderSide(color: scheme.outline)),
      StButtonVariant.ghost => (Colors.transparent, _primaryText(context), BorderSide.none),
    };
    final child = Row(
      mainAxisSize: widget.expand ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (widget.loading)
          SizedBox.square(
            dimension: 20,
            // Mouvement réduit : indicateur fixe au lieu de la rotation continue.
            child: MediaQuery.disableAnimationsOf(context)
                ? Icon(LucideIcons.loaderCircle, size: 20, color: fg)
                : CircularProgressIndicator(strokeWidth: 2.5, color: fg),
          )
        else if (widget.icon != null)
          Icon(widget.icon, size: 20, color: fg),
        if (widget.loading || widget.icon != null) const SizedBox(width: 8),
        Flexible(
          child: Text(
            widget.label,
            style: Theme.of(context).textTheme.labelLarge?.copyWith(color: fg),
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    );
    return Semantics(
      button: true,
      enabled: enabled,
      label: widget.loading ? '${widget.label}, en cours' : null,
      excludeSemantics: widget.loading,
      child: AnimatedScale(
        scale: _pressed ? StMotion.tapScale : 1,
        duration: stDuration(context, StMotion.tap),
        curve: Curves.easeOut,
        child: Opacity(
          opacity: enabled || widget.loading ? 1 : 0.5,
          child: Material(
            color: bg,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(StRadius.button), side: side),
            child: InkWell(
              borderRadius: BorderRadius.circular(StRadius.button),
              onTap: enabled
                  ? () {
                      StTapFeedback.maybeOf(context)?.call();
                      widget.onPressed!();
                    }
                  : null,
              onHighlightChanged: (v) => setState(() => _pressed = v && enabled),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: StSize.button, minWidth: StSize.touchMin),
                child: Padding(padding: const EdgeInsets.symmetric(horizontal: 20), child: child),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

Color _primaryText(BuildContext context) =>
    Theme.of(context).brightness == Brightness.dark ? StDark.primaryText : StLight.primaryText;

/// Bouton icône : libellé accessible obligatoire, cible ≥ 48 dp.
class StIconButton extends StatelessWidget {
  const StIconButton({super.key, required this.icon, required this.label, required this.onPressed});

  final IconData icon;
  final String label;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      onPressed: onPressed,
      tooltip: label,
      icon: Icon(icon, semanticLabel: label),
      constraints: const BoxConstraints(minWidth: StSize.touchMin, minHeight: StSize.touchMin),
    );
  }
}
