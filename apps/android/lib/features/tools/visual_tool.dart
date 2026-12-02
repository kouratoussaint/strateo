import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart' hide Orientation;
import 'package:strateo_visual_engine/strateo_visual_engine.dart';

import '../../app/services.dart';
import '../../design/components.dart';
import '../../imports/table.dart';
import '../../tools/decode_image.dart';
import 'common.dart';

const orientationLabels = {
  Orientation.square: 'Carré',
  Orientation.portrait: 'Portrait',
  Orientation.landscape: 'Paysage',
};

/// Outil visuel (parité Web, ADR-0034) : mesures du moteur visuel sur une image lue sur l'appareil, sans jugement.
class VisualTool extends ConsumerStatefulWidget {
  const VisualTool({super.key});

  @override
  ConsumerState<VisualTool> createState() => _VisualToolState();
}

class _VisualToolState extends ConsumerState<VisualTool> {
  String? _workspaceId;
  String? _name;
  Uint8List? _bytes;
  ImageAnalysis? _result;
  String? _error;
  bool _busy = false;

  Future<void> _choose() async {
    try {
      final file = await ref.read(servicesProvider).fileSource.pick(const ['png', 'jpg', 'jpeg', 'webp']);
      if (file == null) return;
      setState(() {
        _name = file.name;
        _bytes = file.bytes;
        _result = null;
        _error = null;
      });
    } on ImportError {
      setState(() => _error = 'Image trop lourde (10 Mo au plus).');
    }
  }

  Future<void> _run(List<String> brand) async {
    final bytes = _bytes;
    if (bytes == null) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final image = await ref.read(servicesProvider).decodeImage(bytes);
      final analysis = analyzeImage(image, ImageAnalysisOptions(brandColors: brand.isEmpty ? null : brand));
      if (mounted) setState(() => _result = analysis);
    } on ImageDecodeError catch (e) {
      if (mounted) setState(() => _error = e.message);
    } on Object {
      if (mounted) setState(() => _error = 'Analyse impossible.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final brand = brandPalette(ref, _workspaceId);
    final a = _result;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          spacing: 12,
          runSpacing: 8,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            StButton(
              label: 'Choisir une image',
              icon: LucideIcons.imageUp,
              variant: StButtonVariant.secondary,
              onPressed: _busy ? null : _choose,
            ),
            if (_name != null) Text(_name!),
          ],
        ),
        const SizedBox(height: 4),
        Text(
          'L’image est lue sur cet appareil ; elle n’est ni envoyée ni enregistrée.',
          style: theme.textTheme.bodyMedium,
        ),
        const SizedBox(height: 12),
        BrandColorsPicker(selected: _workspaceId, onSelected: (v) => setState(() => _workspaceId = v)),
        const SizedBox(height: 12),
        Align(
          alignment: Alignment.centerLeft,
          child: StButton(
            label: 'Analyser l’image',
            icon: LucideIcons.scanEye,
            loading: _busy,
            onPressed: _bytes == null || _busy ? null : () => _run(brand),
          ),
        ),
        if (_error != null) ...[
          const SizedBox(height: 12),
          StAlert(title: 'Image non analysée', message: _error, tone: StTone.danger),
        ],
        if (a != null) ...[
          const SizedBox(height: 16),
          if (_bytes != null)
            SizedBox(
              height: 112,
              child: Image.memory(
                _bytes!,
                semanticLabel: 'Aperçu de $_name',
                fit: BoxFit.contain,
                alignment: Alignment.centerLeft,
              ),
            ),
          const SizedBox(height: 8),
          Text(
            '${a.width} × ${a.height} px · ${orientationLabels[a.orientation]} · rapport ${formatValue(a.aspectRatio)}',
            style: theme.textTheme.bodyLarge,
          ),
          Text('Mesures objectives, sans jugement esthétique.', style: theme.textTheme.bodyMedium),
          const SizedBox(height: 12),
          StatList(
            items: [
              ('Luminance moyenne', formatValue(a.meanLuminance), 'Sur 100 (0 : noir, 100 : blanc).'),
              ('Contraste global', formatValue(a.rmsContrast), 'Écart type de la luminance.'),
              ('Zones noires écrêtées', formatValue(a.darkClipping, unit: 'percent'), null),
              ('Zones blanches écrêtées', formatValue(a.lightClipping, unit: 'percent'), null),
              (
                'Netteté',
                formatValue(a.sharpness),
                a.sharpness == null ? 'Image trop petite pour cette mesure.' : 'Variance du laplacien.',
              ),
              ('Transparence', formatValue(a.transparentShare, unit: 'percent'), null),
              (
                'Proche des couleurs de marque',
                formatValue(a.brandCoverage, unit: 'percent'),
                a.brandCoverage == null
                    ? 'Aucune couleur de marque choisie.'
                    : 'Part de la palette à ΔE2000 ≤ ${formatValue(defaultBrandDeltaE.toDouble())}.',
              ),
            ],
          ),
          const SizedBox(height: 16),
          Text('Palette dominante', style: theme.textTheme.titleSmall),
          const SizedBox(height: 4),
          Wrap(
            spacing: 12,
            runSpacing: 4,
            children: [
              for (final c in a.palette)
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    ExcludeSemantics(child: CircleAvatar(radius: 10, backgroundColor: hexColor(c.hex))),
                    const SizedBox(width: 6),
                    Text('${c.hex} · ${formatValue(c.share, unit: 'percent')}'),
                  ],
                ),
            ],
          ),
          const SizedBox(height: 16),
          Text('Formats recommandés correspondants', style: theme.textTheme.titleSmall),
          const SizedBox(height: 4),
          if (a.formats.isEmpty) const Text('Aucun format recommandé n’a ces proportions.'),
          for (final f in a.formats)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Wrap(
                spacing: 8,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  StBadge(
                    label: f.meetsRecommendedSize ? 'Taille atteinte' : 'Plus petite que recommandé',
                    tone: f.meetsRecommendedSize ? StTone.success : StTone.warning,
                  ),
                  Text('${f.platform} · ${f.usage}'),
                ],
              ),
            ),
        ],
      ],
    );
  }
}
