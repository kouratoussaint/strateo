import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/services.dart';
import '../../audit/draft.dart';
import '../../audit/images.dart';
import '../../audit/text_regions.dart';
import '../../design/components.dart';
import '../../imports/table.dart';
import '../../tools/decode_image.dart';
import '../tools/common.dart';
import 'text_region_editor.dart';

/// Fichiers des visuels gardés en mémoire le temps de la saisie, pour mesurer les zones de texte (ADR-0043) ; jamais
/// envoyés ni enregistrés.
final auditImageFiles = <String, Uint8List>{};

/// Visuels publiés analysés sur l'appareil pour l'audit (parité Web, ADR-0035) ; fichiers jamais envoyés ni conservés.
class AuditImages extends ConsumerStatefulWidget {
  const AuditImages({
    super.key,
    required this.items,
    required this.brandColors,
    required this.platform,
    required this.onChanged,
  });

  final List<ImageDraft> items;
  final List<String> brandColors;

  /// Réseau choisi (libellé) ; null si non précisé.
  final String? platform;
  final VoidCallback onChanged;

  @override
  ConsumerState<AuditImages> createState() => _AuditImagesState();
}

class _AuditImagesState extends ConsumerState<AuditImages> {
  static var _seq = 0;
  bool _busy = false;
  List<String> _problems = const [];
  String? _editing;

  void _setRegions(ImageDraft image, List<TextRegionDraft> regions) {
    final index = widget.items.indexWhere((i) => i.key == image.key);
    if (index < 0) return;
    setState(() => widget.items[index] = image.withTextRegions(regions));
    widget.onChanged();
  }

  Future<void> _add() async {
    final services = ref.read(servicesProvider);
    final errors = <String>[];
    setState(() => _busy = true);
    try {
      final file = await services.fileSource.pick(const ['png', 'jpg', 'jpeg', 'webp']);
      if (file == null) return;
      if (widget.items.length >= maxAuditImages) {
        errors.add('$maxAuditImages visuels au plus : « ${file.name} » n’a pas été ajouté.');
        return;
      }
      try {
        final image = await analyzeAuditImage(
          key: 'visuel-${++_seq}',
          name: file.name,
          bytes: file.bytes,
          decode: services.decodeImage,
          brandColors: widget.brandColors,
        );
        if (widget.items.any((i) => i.sha256 == image.sha256)) {
          errors.add('« ${file.name} » est déjà dans la liste.');
        } else {
          widget.items.add(image);
          auditImageFiles[image.key] = file.bytes;
          widget.onChanged();
        }
      } on ImageDecodeError catch (e) {
        errors.add('« ${file.name} » : ${e.message}');
      } on Object {
        errors.add('« ${file.name} » : image non analysée.');
      }
    } on ImportError {
      errors.add('Image trop lourde (10 Mo au plus).');
    } finally {
      if (mounted) {
        setState(() {
          _busy = false;
          _problems = errors;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final items = widget.items;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('${items.length} sur $maxAuditImages au plus', style: theme.textTheme.bodyMedium),
        const SizedBox(height: 8),
        Align(
          alignment: Alignment.centerLeft,
          child: StButton(
            label: 'Ajouter un visuel',
            icon: LucideIcons.imagePlus,
            variant: StButtonVariant.secondary,
            loading: _busy,
            onPressed: _busy || items.length >= maxAuditImages ? null : _add,
          ),
        ),
        const SizedBox(height: 8),
        Text(
          'De préférence les fichiers d’origine : les formats et tailles mesurés sur une capture d’écran ne sont pas '
          'fiables. Les images sont analysées sur cet appareil ; seuls leur nom, leur empreinte et les mesures sont '
          'enregistrés.${widget.brandColors.isNotEmpty ? ' Comparaison aux couleurs du kit de marque de l’espace.' : ' Sans couleurs dans le kit de marque, la cohérence avec la marque reste N/D.'}',
          style: theme.textTheme.bodyMedium,
        ),
        if (_problems.isNotEmpty) ...[
          const SizedBox(height: 8),
          StAlert(tone: StTone.warning, title: 'Certains visuels n’ont pas été ajoutés', message: _problems.join('\n')),
        ],
        for (final i in items) ...[
          const SizedBox(height: 8),
          _ImageTile(
            image: i,
            platform: widget.platform,
            onRemove: () {
              auditImageFiles.remove(i.key);
              setState(() {
                items.remove(i);
                if (_editing == i.key) _editing = null;
              });
              widget.onChanged();
            },
            regions: _Regions(
              image: i,
              bytes: auditImageFiles[i.key],
              editing: _editing == i.key,
              onEdit: () => setState(() => _editing = i.key),
              onCancel: () => setState(() => _editing = null),
              onMeasured: (r) {
                _editing = null;
                _setRegions(i, [...i.textRegions, r]);
              },
              onRemove: (r) => _setRegions(i, [
                for (final x in i.textRegions)
                  if (x.key != r.key) x,
              ]),
            ),
          ),
        ],
      ],
    );
  }
}

class _ImageTile extends StatelessWidget {
  const _ImageTile({required this.image, required this.platform, required this.onRemove, required this.regions});

  final ImageDraft image;
  final String? platform;
  final VoidCallback onRemove;
  final Widget regions;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final formats = [
      for (final f in image.formats)
        if (platform == null || f.platform == platform) f,
    ];
    final (label, tone) = formats.isEmpty
        ? ('Format non recommandé${platform == null ? '' : ' sur $platform'}', StTone.warning)
        : formats.any((f) => f.meetsRecommendedSize)
        ? ('Format et taille recommandés', StTone.success)
        : ('Format recommandé, taille insuffisante', StTone.warning);
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        border: Border.all(color: theme.colorScheme.outlineVariant),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(image.name, style: theme.textTheme.bodyLarge),
          Text(
            '${image.width} × ${image.height} px · couleurs de marque : ${formatValue(image.brandCoverage, unit: 'percent')}',
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: 4),
          StBadge(label: label, tone: tone),
          Align(
            alignment: Alignment.centerRight,
            child: TextButton.icon(
              onPressed: onRemove,
              icon: const Icon(LucideIcons.trash2),
              label: Text('Retirer', semanticsLabel: 'Retirer ${image.name}'),
            ),
          ),
          regions,
        ],
      ),
    );
  }
}

/// Zones de texte d'un visuel : mesures, retrait, indication d'une nouvelle zone (ADR-0043).
class _Regions extends ConsumerWidget {
  const _Regions({
    required this.image,
    required this.bytes,
    required this.editing,
    required this.onEdit,
    required this.onCancel,
    required this.onMeasured,
    required this.onRemove,
  });

  final ImageDraft image;
  final Uint8List? bytes;
  final bool editing;
  final VoidCallback onEdit;
  final VoidCallback onCancel;
  final ValueChanged<TextRegionDraft> onMeasured;
  final ValueChanged<TextRegionDraft> onRemove;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final regions = image.textRegions;
    final file = bytes;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        Text('Zones de texte (${regions.length} sur $maxTextRegions au plus)', style: theme.textTheme.titleSmall),
        if (regions.isEmpty)
          Text('Sans zone indiquée, le contraste du texte (VISUAL_007) reste N/D.', style: theme.textTheme.bodyMedium),
        for (final (n, r) in regions.indexed)
          Row(
            children: [
              Expanded(
                child: Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text('Zone ${n + 1} :'),
                    StBadge(
                      label: regionVerdict(r),
                      tone: !r.separable
                          ? StTone.neutral
                          : (r.ratio >= wcagTextContrast ? StTone.success : StTone.warning),
                    ),
                  ],
                ),
              ),
              IconButton(
                tooltip: 'Retirer la zone ${n + 1} de ${image.name}',
                icon: const Icon(LucideIcons.trash2),
                onPressed: () => onRemove(r),
              ),
            ],
          ),
        if (editing && file != null)
          TextRegionEditor(
            bytes: file,
            name: image.name,
            imageWidth: image.width,
            imageHeight: image.height,
            decode: ref.read(servicesProvider).decodeImage,
            onMeasured: onMeasured,
            onCancel: onCancel,
          )
        else if (regions.length < maxTextRegions)
          file == null
              ? Text(
                  'Pour indiquer une zone de texte, ajoutez de nouveau ce visuel (fichier plus disponible).',
                  style: theme.textTheme.bodyMedium,
                )
              : Align(
                  alignment: Alignment.centerLeft,
                  child: StButton(
                    label: 'Indiquer une zone de texte',
                    icon: LucideIcons.crop,
                    variant: StButtonVariant.secondary,
                    onPressed: onEdit,
                  ),
                ),
      ],
    );
  }
}
