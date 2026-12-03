import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../design/components.dart';

import '../../design/tokens.g.dart';
import 'calculator_tool.dart';
import 'palette_tool.dart';
import 'text_tool.dart';
import 'visual_tool.dart';

/// Outils (parité Web, ADR-0034) : analyses faites sur l'appareil avec les moteurs des audits ; rien n'est enregistré.
class ToolsScreen extends StatelessWidget {
  const ToolsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    Widget tab(String title, String description, Widget child) => ListView(
      padding: const EdgeInsets.all(StSpace.screenMargin),
      children: [
        Semantics(header: true, child: Text(title, style: theme.textTheme.titleLarge)),
        const SizedBox(height: 4),
        Text(description, style: theme.textTheme.bodyMedium),
        const SizedBox(height: 16),
        child,
      ],
    );
    return DefaultTabController(
      length: 4,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(StSpace.screenMargin, StSpace.screenMargin, StSpace.screenMargin, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const StIconTile(icon: LucideIcons.wrench, tone: StHue.mint, size: StTileSize.lg),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Semantics(header: true, child: Text('Outils', style: theme.textTheme.headlineLarge)),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  'Analyses rapides faites sur cet appareil, avec les mêmes moteurs que les audits. Rien n’est envoyé ni '
                  'enregistré.',
                  style: theme.textTheme.bodyMedium,
                ),
              ],
            ),
          ),
          const TabBar(
            isScrollable: true,
            tabs: [
              Tab(icon: Icon(LucideIcons.scanText), text: 'Texte'),
              Tab(icon: Icon(LucideIcons.image), text: 'Visuel'),
              Tab(icon: Icon(LucideIcons.palette), text: 'Palette'),
              Tab(icon: Icon(LucideIcons.calculator), text: 'Calculateur'),
            ],
          ),
          Expanded(
            child: TabBarView(
              children: [
                tab(
                  'Analyse d’un texte',
                  'Légende, bio ou description : appels à l’action, contacts, hashtags, mots-clés.',
                  const TextTool(),
                ),
                tab(
                  'Analyse d’une image',
                  'Dimensions, formats des plateformes, luminosité, netteté, palette et couleurs de marque.',
                  const VisualTool(),
                ),
                tab(
                  'Contraste des couleurs',
                  'Lisibilité d’un texte sur un fond (WCAG) et contrastes d’une palette de marque.',
                  const PaletteTool(),
                ),
                tab(
                  'Calculateur',
                  'Taux d’engagement et évolutions, avec les formules des audits.',
                  const CalculatorTool(),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
