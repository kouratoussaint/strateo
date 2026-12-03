import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../app/services.dart';
import '../../data/brand.dart';
import '../../data/profiles.dart';
import '../../data/workspace_detail.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';
import 'logo_picker.dart';

final _hex = RegExp(r'^#?[0-9A-Fa-f]{6}$');

Color _color(String hex) => Color(int.parse('FF${hex.substring(1)}', radix: 16));

/// Kit de marque d'un espace (parité Web, ADR-0033) : modifiable par le propriétaire et le manager, visible des membres.
class BrandKitSection extends ConsumerWidget {
  const BrandKitSection({super.key, required this.w});

  final WorkspaceDetail w;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final kit = ref.watch(brandKitProvider(w.id));
    final editable = w.canManage;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(StSpace.cardPadding),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const StIconTile(icon: LucideIcons.palette, tone: StHue.pink),
                const SizedBox(width: 12),
                Expanded(
                  child: Semantics(header: true, child: Text('Kit de marque', style: theme.textTheme.titleLarge)),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              'Logo, couleurs, polices et règles d’usage ; le logo figure sur les rapports PDF de cet espace.',
              style: theme.textTheme.bodyMedium,
            ),
            const SizedBox(height: 12),
            switch (kit) {
              AsyncValue(:final value, hasValue: true) => Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  LogoPicker(
                    chooseLabel: 'Choisir le logo du client',
                    semanticLabel: 'Logo de ${w.name}',
                    logo: value?.logo,
                    editable: editable,
                    onChange: (logo) async {
                      await ref.read(servicesProvider).brand.setKitLogo(w.id, logo);
                      ref.invalidate(brandKitProvider(w.id));
                      await ref.read(brandKitProvider(w.id).future);
                    },
                  ),
                  const SizedBox(height: 16),
                  if (editable)
                    _KitForm(workspaceId: w.id, kit: value ?? const BrandKit())
                  else
                    _ReadOnlyKit(kit: value ?? const BrandKit()),
                ],
              ),
              AsyncValue(hasError: true) => StErrorState(
                title: 'Kit de marque indisponible',
                message: dataErrorMessage(kit.error),
                onRetry: () => ref.invalidate(brandKitProvider(w.id)),
              ),
              _ => const StLoadingState(label: 'Chargement du kit de marque…'),
            },
          ],
        ),
      ),
    );
  }
}

class _KitForm extends ConsumerStatefulWidget {
  const _KitForm({required this.workspaceId, required this.kit});

  final String workspaceId;
  final BrandKit kit;

  @override
  ConsumerState<_KitForm> createState() => _KitFormState();
}

class _KitFormState extends ConsumerState<_KitForm> {
  late final List<String> _palette = [...widget.kit.palette];
  final _candidate = TextEditingController();
  late final _fonts = TextEditingController(text: widget.kit.fonts.join(', '));
  late final _notes = TextEditingController(text: widget.kit.notes ?? '');
  late final _brandName = TextEditingController(text: widget.kit.brandName ?? '');
  String? _colorError;
  bool _busy = false;
  bool _saved = false;
  Object? _error;

  @override
  void dispose() {
    _candidate.dispose();
    _fonts.dispose();
    _notes.dispose();
    _brandName.dispose();
    super.dispose();
  }

  void _add() {
    final raw = _candidate.text.trim();
    if (!_hex.hasMatch(raw)) {
      setState(() => _colorError = 'Code couleur attendu : # suivi de 6 caractères (ex. #041B3D).');
      return;
    }
    final color = '#${raw.replaceFirst('#', '').toUpperCase()}';
    setState(() {
      _colorError = null;
      if (_palette.length < paletteMax && !_palette.contains(color)) _palette.add(color);
      _candidate.clear();
    });
  }

  Future<void> _save() async {
    final fonts = parseFonts(_fonts.text);
    if (fonts.length > fontsMax) return;
    setState(() {
      _busy = true;
      _saved = false;
      _error = null;
    });
    try {
      final notes = _notes.text.trim();
      final name = _brandName.text.trim().replaceAll(RegExp(r'\s+'), ' ');
      await ref
          .read(servicesProvider)
          .brand
          .saveKit(
            widget.workspaceId,
            brandName: name.isEmpty ? null : name,
            palette: _palette,
            fonts: fonts,
            notes: notes.isEmpty ? null : notes,
          );
      ref.invalidate(brandKitProvider(widget.workspaceId));
      if (mounted) setState(() => _saved = true);
    } on Object catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tooManyFonts = parseFonts(_fonts.text).length > fontsMax;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        StTextField(
          label: 'Nom de la marque',
          help: 'Tel qu’il doit apparaître sur les réseaux. L’audit vérifie que le nom du profil est identique.',
          controller: _brandName,
          maxLength: brandNameMax,
        ),
        const SizedBox(height: 16),
        Text('Couleurs (${_palette.length} sur $paletteMax au plus)', style: theme.textTheme.titleMedium),
        const SizedBox(height: 8),
        if (_palette.isEmpty) const Text('Aucune couleur.'),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final c in _palette)
              InputChip(
                avatar: CircleAvatar(backgroundColor: _color(c)),
                label: Text(c),
                deleteButtonTooltipMessage: 'Retirer la couleur $c',
                onDeleted: () => setState(() => _palette.remove(c)),
              ),
          ],
        ),
        const SizedBox(height: 8),
        StTextField(
          label: 'Code couleur (#RRGGBB)',
          controller: _candidate,
          maxLength: 7,
          error: _colorError,
          onSubmitted: (_) => _add(),
        ),
        const SizedBox(height: 8),
        Align(
          alignment: Alignment.centerLeft,
          child: StButton(
            label: 'Ajouter la couleur',
            icon: LucideIcons.plus,
            variant: StButtonVariant.secondary,
            onPressed: _palette.length >= paletteMax ? null : _add,
          ),
        ),
        const SizedBox(height: 16),
        StTextField(
          label: 'Polices',
          help: 'Noms séparés par des virgules, $fontsMax au plus (ex. : Inter, Playfair Display).',
          controller: _fonts,
          maxLength: 600,
          error: tooManyFonts ? '$fontsMax polices au plus.' : null,
          onChanged: (_) => setState(() {}),
        ),
        const SizedBox(height: 12),
        StTextField(
          label: 'Notes',
          help: 'Ton, règles d’usage du logo, éléments à éviter.',
          controller: _notes,
          maxLength: brandNotesMax,
          maxLines: 3,
        ),
        if (_error != null) ...[
          const SizedBox(height: 8),
          StAlert(title: 'Enregistrement impossible', message: dataErrorMessage(_error), tone: StTone.danger),
        ],
        if (_saved) ...[
          const SizedBox(height: 8),
          const StAlert(title: 'Kit de marque enregistré', tone: StTone.success),
        ],
        const SizedBox(height: 12),
        Align(
          alignment: Alignment.centerLeft,
          child: StButton(
            label: 'Enregistrer le kit de marque',
            loading: _busy,
            onPressed: tooManyFonts || _busy ? null : _save,
          ),
        ),
      ],
    );
  }
}

class _ReadOnlyKit extends StatelessWidget {
  const _ReadOnlyKit({required this.kit});

  final BrandKit kit;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Nom de la marque', style: theme.textTheme.bodyMedium),
        Text(kit.brandName ?? 'Non renseigné'),
        const SizedBox(height: 8),
        Text('Couleurs', style: theme.textTheme.bodyMedium),
        if (kit.palette.isEmpty) const Text('Non renseignées'),
        Wrap(
          spacing: 12,
          runSpacing: 4,
          children: [
            for (final c in kit.palette)
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  ExcludeSemantics(child: CircleAvatar(radius: 10, backgroundColor: _color(c))),
                  const SizedBox(width: 6),
                  Text(c),
                ],
              ),
          ],
        ),
        const SizedBox(height: 8),
        Text('Polices', style: theme.textTheme.bodyMedium),
        Text(kit.fonts.isEmpty ? 'Non renseignées' : kit.fonts.join(', ')),
        const SizedBox(height: 8),
        Text('Notes', style: theme.textTheme.bodyMedium),
        Text(kit.notes ?? 'Non renseignées'),
      ],
    );
  }
}
