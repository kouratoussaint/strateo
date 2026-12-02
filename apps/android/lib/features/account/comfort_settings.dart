import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/feedback.dart';
import '../../design/components.dart';

/// Réglages de confort (parité Web, ADR-0028) : animations, sons (désactivés par défaut), vibrations légères.
class ComfortSettings extends ConsumerWidget {
  const ComfortSettings({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final prefs = ref.watch(comfortProvider);
    final controller = ref.read(comfortProvider.notifier);
    final percent = (prefs.volume * 100).round();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('Animations', style: theme.textTheme.bodyMedium),
        const SizedBox(height: 8),
        SegmentedButton<bool>(
          showSelectedIcon: false,
          segments: const [
            ButtonSegment(value: false, label: Text('Selon l’appareil')),
            ButtonSegment(value: true, label: Text('Réduites')),
          ],
          selected: {prefs.reduceMotion},
          onSelectionChanged: (s) => controller.update(prefs.copyWith(reduceMotion: s.first)),
        ),
        const SizedBox(height: 4),
        Text(
          'Le réglage « supprimer les animations » de l’appareil est toujours respecté.',
          style: theme.textTheme.bodyMedium,
        ),
        const SizedBox(height: 12),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text(
            'Sons (ouverture, fin d’audit, rapport prêt, confirmations, notifications, perte du réseau)',
          ),
          subtitle: const Text('Le mode silencieux du téléphone est respecté.'),
          value: prefs.sounds,
          onChanged: (v) => controller.update(prefs.copyWith(sounds: v)),
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Son à chaque appui sur un bouton'),
          value: prefs.tapSounds,
          onChanged: prefs.sounds ? (v) => controller.update(prefs.copyWith(tapSounds: v)) : null,
        ),
        Row(
          children: [
            Text('Volume', style: theme.textTheme.bodyLarge),
            Expanded(
              child: Slider(
                value: prefs.volume,
                divisions: 10,
                label: '$percent %',
                semanticFormatterCallback: (v) => '${(v * 100).round()} %',
                onChanged: prefs.sounds ? (v) => controller.update(prefs.copyWith(volume: v)) : null,
              ),
            ),
            Text('$percent %'),
          ],
        ),
        Align(
          alignment: Alignment.centerLeft,
          child: StButton(
            label: 'Essayer',
            icon: LucideIcons.volume2,
            variant: StButtonVariant.secondary,
            onPressed: prefs.sounds ? () => ref.read(feedbackProvider).preview() : null,
          ),
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Vibrations légères'),
          subtitle: const Text('Confirmation discrète à la fin d’un audit et des actions importantes.'),
          value: prefs.haptics,
          onChanged: (v) => controller.update(prefs.copyWith(haptics: v)),
        ),
      ],
    );
  }
}
