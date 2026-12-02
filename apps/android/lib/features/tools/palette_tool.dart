import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_visual_engine/strateo_visual_engine.dart';

import '../../design/components.dart';
import 'common.dart';

final _hex = RegExp(r'^#[0-9A-Fa-f]{6}$');
String _norm(String v) => (v.startsWith('#') ? v : '#$v').toUpperCase();

/// Seuils WCAG 2.x (parité Web).
const wcagLevels = [
  ('Texte courant, niveau AA', 4.5),
  ('Grand texte (24 px, ou 18,66 px gras), niveau AA', 3.0),
  ('Texte courant, niveau AAA', 7.0),
  ('Grand texte, niveau AAA', 4.5),
];

/// Outil palette (parité Web, ADR-0034) : contraste WCAG d'un texte sur un fond et des couleurs d'un kit.
class PaletteTool extends ConsumerStatefulWidget {
  const PaletteTool({super.key});

  @override
  ConsumerState<PaletteTool> createState() => _PaletteToolState();
}

class _PaletteToolState extends ConsumerState<PaletteTool> {
  final _text = TextEditingController(text: '#041B3D');
  final _background = TextEditingController(text: '#FFFFFF');
  String? _workspaceId;

  @override
  void dispose() {
    _text.dispose();
    _background.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final fg = _norm(_text.text.trim());
    final bg = _norm(_background.text.trim());
    final ratio = _hex.hasMatch(fg) && _hex.hasMatch(bg) ? contrastRatioHex(fg, bg) : null;
    final brand = brandPalette(ref, _workspaceId);
    final pairs = [
      for (var i = 0; i < brand.length; i++)
        for (var j = i + 1; j < brand.length; j++) (brand[i], brand[j], contrastRatioHex(brand[i], brand[j])),
    ];
    const invalid = 'Code couleur attendu : # suivi de 6 caractères.';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        StTextField(
          label: 'Couleur du texte',
          controller: _text,
          maxLength: 7,
          error: _hex.hasMatch(fg) ? null : invalid,
          onChanged: (_) => setState(() {}),
        ),
        const SizedBox(height: 8),
        StTextField(
          label: 'Couleur du fond',
          controller: _background,
          maxLength: 7,
          error: _hex.hasMatch(bg) ? null : invalid,
          onChanged: (_) => setState(() {}),
        ),
        if (ratio != null) ...[
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: hexColor(bg), borderRadius: BorderRadius.circular(12)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Exemple de titre', style: theme.textTheme.titleLarge?.copyWith(color: hexColor(fg))),
                Text('Exemple de texte courant sur ce fond.', style: TextStyle(color: hexColor(fg))),
              ],
            ),
          ),
          const SizedBox(height: 12),
          Text('Rapport de contraste : ${formatValue(ratio)} : 1', style: theme.textTheme.titleMedium),
          const SizedBox(height: 8),
          for (final (label, min) in wcagLevels)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Wrap(
                spacing: 8,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  StBadge(
                    label: ratio >= min ? 'Conforme' : 'Insuffisant',
                    tone: ratio >= min ? StTone.success : StTone.danger,
                  ),
                  Text('$label (au moins ${formatValue(min)} : 1)'),
                ],
              ),
            ),
        ],
        const SizedBox(height: 16),
        Semantics(header: true, child: Text('Palette d’un kit de marque', style: theme.textTheme.titleMedium)),
        const SizedBox(height: 8),
        BrandColorsPicker(selected: _workspaceId, onSelected: (v) => setState(() => _workspaceId = v)),
        if (brand.length == 1)
          const Padding(
            padding: EdgeInsets.only(top: 8),
            child: Text('Une seule couleur dans ce kit : ajoutez-en d’autres pour comparer leurs contrastes.'),
          ),
        for (final (a, b, r) in pairs)
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text('$a / $b'),
            subtitle: Text('Contraste ${formatValue(r)} : 1'),
            trailing: StBadge(
              label: r >= 4.5 ? 'Conforme' : 'Insuffisant',
              tone: r >= 4.5 ? StTone.success : StTone.danger,
            ),
          ),
      ],
    );
  }
}
