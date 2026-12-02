import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../tokens.g.dart';
import 'motion.dart';
import 'st_badge.dart';

/// Message contextuel. Les erreurs sont des régions « live » annoncées immédiatement.
class StAlert extends StatelessWidget {
  const StAlert({super.key, required this.title, this.message, this.tone = StTone.info, this.icon, this.action});

  final String title;
  final String? message;
  final StTone tone;
  final IconData? icon;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final (IconData defaultIcon, Color accent) = switch (tone) {
      StTone.success => (LucideIcons.circleCheck, dark ? StDark.successText : StLight.successText),
      StTone.warning => (LucideIcons.triangleAlert, dark ? StDark.warningText : StLight.warningText),
      StTone.danger => (LucideIcons.circleX, dark ? StDark.errorText : StLight.errorText),
      _ => (LucideIcons.info, dark ? StDark.infoText : StLight.infoText),
    };
    final alert = Semantics(
      liveRegion: tone == StTone.danger,
      container: true,
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: theme.colorScheme.surface,
          borderRadius: BorderRadius.circular(StRadius.card),
          border: Border.all(color: theme.colorScheme.outlineVariant),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ExcludeSemantics(child: Icon(icon ?? defaultIcon, color: accent, size: 24)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: theme.textTheme.bodyLarge?.copyWith(
                      fontWeight: FontWeight.w600,
                      fontVariations: const [FontVariation.weight(600)],
                    ),
                  ),
                  if (message != null) ...[
                    const SizedBox(height: 4),
                    Text(message!, style: theme.textTheme.bodyMedium),
                  ],
                  if (action != null) ...[const SizedBox(height: 8), action!],
                ],
              ),
            ),
          ],
        ),
      ),
    );
    // Confirmation : apparition en 250 ms (token « success », ADR-0051).
    return tone == StTone.success ? StEnter(duration: StMotion.success, child: alert) : alert;
  }
}

class StOfflineBanner extends StatelessWidget {
  const StOfflineBanner({super.key});

  @override
  Widget build(BuildContext context) => const StAlert(
    tone: StTone.warning,
    icon: LucideIcons.wifiOff,
    title: 'Vous êtes hors connexion',
    message: 'Vos modifications sont enregistrées sur cet appareil et seront synchronisées dès le retour du réseau.',
  );
}
