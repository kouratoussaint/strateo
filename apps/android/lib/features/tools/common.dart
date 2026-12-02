import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../design/components.dart';

/// Nombre affiché (2 décimales au plus, virgule décimale, espaces de milliers) ; N/D jamais affiché comme 0.
String formatValue(double? v, {String unit = ''}) {
  if (v == null) return 'N/D';
  var s = v.toStringAsFixed(2);
  if (s.contains('.')) s = s.replaceFirst(RegExp(r'\.?0+$'), '');
  final parts = s.split('.');
  final grouped = parts[0].replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ' ');
  final n = parts.length > 1 ? '$grouped,${parts[1]}' : grouped;
  return unit == 'percent' ? '$n %' : n;
}

/// Grille de mesures : libellé, valeur, précision éventuelle.
class StatList extends StatelessWidget {
  const StatList({super.key, required this.items});

  final List<(String label, String value, String? hint)> items;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Wrap(
      spacing: 12,
      runSpacing: 12,
      children: [
        for (final (label, value, hint) in items)
          Container(
            width: 170,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              border: Border.all(color: theme.colorScheme.outlineVariant),
              borderRadius: BorderRadius.circular(12),
            ),
            child: MergeSemantics(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(label, style: theme.textTheme.bodyMedium),
                  Text(value, style: theme.textTheme.titleLarge),
                  if (hint != null) Text(hint, style: theme.textTheme.bodySmall),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

/// Valeurs repérées (hashtags, liens…) ; « aucun élément » si vide.
class TokenList extends StatelessWidget {
  const TokenList({super.key, required this.label, required this.items});

  final String label;
  final List<String> items;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('$label (${items.length})', style: theme.textTheme.titleSmall),
          const SizedBox(height: 4),
          if (items.isEmpty)
            Text('Aucun élément repéré.', style: theme.textTheme.bodyMedium)
          else
            Wrap(spacing: 8, runSpacing: 8, children: [for (final i in items) StBadge(label: i)]),
        ],
      ),
    );
  }
}

Color hexColor(String hex) => Color(int.parse('FF${hex.substring(1)}', radix: 16));

/// Couleurs du kit de marque d'un espace (vide sans espace choisi ou sans couleur).
List<String> brandPalette(WidgetRef ref, String? workspaceId) =>
    workspaceId == null ? const [] : (ref.watch(brandKitProvider(workspaceId)).value?.palette ?? const []);

/// Choix d'un espace dont les couleurs du kit de marque servent de référence (ADR-0033).
class BrandColorsPicker extends ConsumerWidget {
  const BrandColorsPicker({super.key, required this.selected, required this.onSelected});

  final String? selected;
  final ValueChanged<String?> onSelected;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final workspaces = ref.watch(workspacesProvider).value ?? const [];
    final id = selected;
    final kit = id == null ? null : ref.watch(brandKitProvider(id));
    final colors = kit?.value?.palette ?? const <String>[];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        DropdownButtonFormField<String?>(
          initialValue: selected,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Couleurs de marque de l’espace'),
          items: [
            const DropdownMenuItem<String?>(value: null, child: Text('Aucun')),
            for (final w in workspaces) DropdownMenuItem<String?>(value: w.id, child: Text(w.name)),
          ],
          onChanged: onSelected,
        ),
        if (kit != null) ...[
          const SizedBox(height: 8),
          if (kit.isLoading)
            const Text('Chargement du kit de marque…')
          else if (colors.isEmpty)
            const Text('Aucune couleur dans le kit de marque de cet espace.')
          else
            Wrap(
              spacing: 12,
              runSpacing: 4,
              children: [
                for (final c in colors)
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      ExcludeSemantics(child: CircleAvatar(radius: 10, backgroundColor: hexColor(c))),
                      const SizedBox(width: 6),
                      Text(c),
                    ],
                  ),
              ],
            ),
        ],
      ],
    );
  }
}
