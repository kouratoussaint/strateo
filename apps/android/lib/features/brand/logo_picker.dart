import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/services.dart';
import '../../brand/logo.dart';
import '../../data/profiles.dart';
import '../../design/components.dart';
import '../../imports/table.dart';

/// Choix d'un logo (parité Web, ADR-0033) : l'image est réduite et nettoyée sur l'appareil avant tout envoi. Aperçu,
/// remplacement et retrait ; en lecture seule, simple aperçu.
class LogoPicker extends ConsumerStatefulWidget {
  const LogoPicker({
    super.key,
    required this.chooseLabel,
    required this.semanticLabel,
    required this.logo,
    required this.editable,
    required this.onChange,
  });

  final String chooseLabel;

  /// Description de l'aperçu (« Logo de Maison Lysa »).
  final String semanticLabel;
  final Logo? logo;
  final bool editable;

  /// Enregistrement (serveur) du logo préparé, ou de son retrait.
  final Future<void> Function(Logo? logo) onChange;

  @override
  ConsumerState<LogoPicker> createState() => _LogoPickerState();
}

class _LogoPickerState extends ConsumerState<LogoPicker> {
  bool _busy = false;
  String? _problem;
  Object? _error;

  Future<void> _apply(Future<Logo?> Function() next) async {
    setState(() {
      _busy = true;
      _problem = null;
      _error = null;
    });
    try {
      final logo = await next();
      await widget.onChange(logo);
    } on LogoError catch (e) {
      if (mounted) setState(() => _problem = logoErrorMessages[e.kind]);
    } on ImportError {
      if (mounted) setState(() => _problem = logoErrorMessages[LogoErrorKind.inputTooBig]);
    } on _Cancelled {
      // Sélection annulée : rien à faire.
    } on Object catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<Logo?> _choose() async {
    final services = ref.read(servicesProvider);
    final file = await services.fileSource.pick(const ['png', 'jpg', 'jpeg', 'webp']);
    if (file == null) throw const _Cancelled();
    return services.prepareLogoBytes(file.bytes);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final logo = widget.logo;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (logo != null)
          Container(
            height: 112,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              border: Border.all(color: theme.colorScheme.outlineVariant),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Image.memory(logo.bytes, semanticLabel: widget.semanticLabel, fit: BoxFit.contain, height: 88),
          )
        else
          const Text('Aucun logo.'),
        if (widget.editable) ...[
          const SizedBox(height: 12),
          Wrap(
            spacing: 12,
            runSpacing: 8,
            children: [
              StButton(
                label: widget.chooseLabel,
                icon: LucideIcons.imageUp,
                variant: StButtonVariant.secondary,
                loading: _busy,
                onPressed: _busy ? null : () => _apply(_choose),
              ),
              if (logo != null)
                StButton(
                  label: 'Retirer le logo',
                  icon: LucideIcons.trash2,
                  variant: StButtonVariant.ghost,
                  onPressed: _busy ? null : () => _apply(() async => null),
                ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            'PNG, JPEG ou WebP. L’image est réduite à 400 pixels et nettoyée (métadonnées supprimées) sur cet appareil '
            'avant l’envoi.',
            style: theme.textTheme.bodyMedium,
          ),
        ],
        if (_problem != null) ...[
          const SizedBox(height: 8),
          StAlert(title: 'Logo refusé', message: _problem, tone: StTone.danger),
        ],
        if (_error != null) ...[
          const SizedBox(height: 8),
          StAlert(title: 'Enregistrement impossible', message: dataErrorMessage(_error), tone: StTone.danger),
        ],
      ],
    );
  }
}

class _Cancelled implements Exception {
  const _Cancelled();
}
