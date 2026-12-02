import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../data/profiles.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';

/// Accueil connecté. N'annonce que ce qui est disponible ; aucune donnée fictive.
class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final profile = ref.watch(profileProvider);
    final name = profile.value?.displayName;
    return ListView(
      padding: const EdgeInsets.all(StSpace.screenMargin),
      children: [
        if (profile.isLoading)
          const Align(alignment: Alignment.centerLeft, child: StSkeleton(width: 220, height: 36))
        else
          Semantics(
            header: true,
            child: Text(
              name == null || name.isEmpty ? 'Bonjour' : 'Bonjour $name',
              style: theme.textTheme.headlineLarge,
            ),
          ),
        const SizedBox(height: 4),
        Text('Votre stratégie digitale, intelligemment.', style: theme.textTheme.bodyMedium),
        const SizedBox(height: 24),
        if (profile.hasError) ...[
          StErrorState(
            title: 'Profil indisponible',
            message: dataErrorMessage(profile.error),
            onRetry: () => ref.invalidate(profileProvider),
          ),
          const SizedBox(height: 16),
        ],
        const Card(
          child: StEmptyState(
            icon: LucideIcons.sparkles,
            title: 'Votre compte est actif',
            message:
                'La création de votre espace, l’import de vos données et les premiers audits seront ouverts dans les '
                'prochaines versions de test.',
          ),
        ),
      ],
    );
  }
}
