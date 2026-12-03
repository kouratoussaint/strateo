import 'package:material_ui/material_ui.dart';

import '../../design/components.dart';

import '../../design/tokens.g.dart';

/// Gabarit des écrans d'accès : symbole validé, titre, contenu et actions secondaires.
class AuthScaffold extends StatelessWidget {
  const AuthScaffold({super.key, required this.title, this.intro, required this.children, this.footer = const []});

  final String title;
  final String? intro;
  final List<Widget> children;
  final List<Widget> footer;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(StSpace.screenMargin),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 480),
              child: AutofillGroup(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const BrandRow(),
                    const SizedBox(height: 16),
                    // Illustration originale (ADR-0055), seulement si l'écran a la hauteur nécessaire.
                    if (MediaQuery.sizeOf(context).height >= 700) ...[
                      const Center(child: StIllustration(StIllustrationKind.growth, width: 240)),
                      const SizedBox(height: 16),
                    ],
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(StSpace.cardPadding),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Semantics(header: true, child: Text(title, style: theme.textTheme.headlineMedium)),
                            if (intro != null) ...[
                              const SizedBox(height: 8),
                              Text(intro!, style: theme.textTheme.bodyMedium),
                            ],
                            const SizedBox(height: 20),
                            ...children,
                          ],
                        ),
                      ),
                    ),
                    if (footer.isNotEmpty) ...[const SizedBox(height: 16), ...footer],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Symbole validé (PNG généré depuis le SVG) suivi du nom du produit.
class BrandRow extends StatelessWidget {
  const BrandRow({super.key, this.compact = false});

  final bool compact;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Image.asset('assets/brand/symbole.png', height: compact ? 32 : 40, excludeFromSemantics: true),
        const SizedBox(width: 12),
        Text('Stratéo', style: Theme.of(context).textTheme.titleLarge),
      ],
    );
  }
}

/// Espacement standard entre les éléments d'un formulaire.
const formGap = SizedBox(height: 16);
