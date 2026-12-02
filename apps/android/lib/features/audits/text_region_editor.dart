import 'dart:typed_data';

import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_visual_engine/strateo_visual_engine.dart';

import '../../audit/text_regions.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';
import '../../tools/decode_image.dart';

/// Indication d'une zone de texte sur un visuel (parité Web, ADR-0043) : tracé au doigt sur l'aperçu ou saisie de la
/// position et de la taille en pourcentage, puis mesure du contraste sur l'appareil. Le fichier ne quitte pas l'appareil.
class TextRegionEditor extends StatefulWidget {
  const TextRegionEditor({
    super.key,
    required this.bytes,
    required this.name,
    required this.imageWidth,
    required this.imageHeight,
    required this.decode,
    required this.onMeasured,
    required this.onCancel,
  });

  final Uint8List bytes;
  final String name;
  final int imageWidth;
  final int imageHeight;
  final Future<RgbaImage> Function(Uint8List bytes) decode;
  final ValueChanged<TextRegionDraft> onMeasured;
  final VoidCallback onCancel;

  @override
  State<TextRegionEditor> createState() => _TextRegionEditorState();
}

class _TextRegionEditorState extends State<TextRegionEditor> {
  static var _seq = 0;
  final _controllers = {for (final k in rectFields) k: TextEditingController()};
  Offset? _start;
  String? _error;
  bool _busy = false;

  @override
  void dispose() {
    for (final c in _controllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  Map<String, String> get _fields => {for (final e in _controllers.entries) e.key: e.value.text};

  void _drag(Offset to, Size size) {
    final from = _start;
    if (from == null || size.isEmpty) return;
    double pct(double v, double max) => (v / max * 100).clamp(0, 100).toDouble();
    final a = Offset(pct(from.dx, size.width), pct(from.dy, size.height));
    final b = Offset(pct(to.dx, size.width), pct(to.dy, size.height));
    final fields = rectToFields((
      left: a.dx < b.dx ? a.dx : b.dx,
      top: a.dy < b.dy ? a.dy : b.dy,
      width: (b.dx - a.dx).abs(),
      height: (b.dy - a.dy).abs(),
    ));
    setState(() {
      for (final e in fields.entries) {
        _controllers[e.key]!.text = e.value;
      }
    });
  }

  Future<void> _measure() async {
    final parsed = parseRectFields(_fields);
    final rect = parsed.rect;
    if (rect == null) {
      setState(() => _error = parsed.error);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final image = await widget.decode(widget.bytes);
      widget.onMeasured(measureTextRegion(image, rect, 'zone-${++_seq}'));
    } on TextRegionError catch (e) {
      if (mounted) setState(() => _error = e.message);
    } on ImageDecodeError catch (e) {
      if (mounted) setState(() => _error = e.message);
    } on Object {
      if (mounted) setState(() => _error = 'Cette zone n’a pas pu être mesurée.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final shown = parseRectFields(_fields).rect;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerLow,
        border: Border.all(color: theme.colorScheme.outlineVariant),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 12,
        children: [
          Text(
            'Encadrez au plus près un bloc de texte (titre, prix, slogan) : tracez-le sur l’aperçu ou indiquez sa '
            'position et sa taille en pourcentage de l’image. Une zone qui déborde sur un fond varié fausse la mesure.',
            style: theme.textTheme.bodyMedium,
          ),
          ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 320),
            child: Align(
              alignment: Alignment.centerLeft,
              child: AspectRatio(
                aspectRatio: widget.imageWidth / widget.imageHeight,
                child: LayoutBuilder(
                  builder: (context, box) {
                    final size = box.biggest;
                    return GestureDetector(
                      onPanStart: (d) => _start = d.localPosition,
                      onPanUpdate: (d) => _drag(d.localPosition, size),
                      onPanEnd: (_) => _start = null,
                      child: Stack(
                        fit: StackFit.expand,
                        children: [
                          Image.memory(
                            widget.bytes,
                            fit: BoxFit.fill,
                            semanticLabel: 'Aperçu de « ${widget.name} »',
                            errorBuilder: (_, _, _) => ColoredBox(color: theme.colorScheme.surfaceContainerHighest),
                          ),
                          if (shown != null)
                            Positioned(
                              left: size.width * shown.left / 100,
                              top: size.height * shown.top / 100,
                              width: size.width * shown.width / 100,
                              height: size.height * shown.height / 100,
                              child: IgnorePointer(
                                child: DecoratedBox(
                                  decoration: BoxDecoration(
                                    color: StSemantic.primary.withValues(alpha: 0.2),
                                    border: Border.all(color: StSemantic.primary, width: 2),
                                  ),
                                ),
                              ),
                            ),
                        ],
                      ),
                    );
                  },
                ),
              ),
            ),
          ),
          Semantics(
            header: true,
            child: Text('Zone de texte sur « ${widget.name} »', style: theme.textTheme.titleSmall),
          ),
          Wrap(
            spacing: 12,
            runSpacing: 12,
            children: [
              for (final k in rectFields)
                SizedBox(
                  width: 140,
                  child: StTextField(
                    label: rectLabels[k]!,
                    controller: _controllers[k],
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    onChanged: (_) => setState(() {}),
                  ),
                ),
            ],
          ),
          if (_error != null) StAlert(tone: StTone.danger, title: 'Zone non mesurée', message: _error),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              StButton(
                label: 'Mesurer la zone',
                icon: LucideIcons.crop,
                loading: _busy,
                onPressed: _busy ? null : _measure,
              ),
              StButton(label: 'Annuler', variant: StButtonVariant.ghost, onPressed: widget.onCancel),
            ],
          ),
        ],
      ),
    );
  }
}
