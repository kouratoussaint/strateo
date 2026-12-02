import 'package:flutter/foundation.dart' show Uint8List;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/services.dart';
import '../../audit/draft.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';
import '../../imports/ocr.dart';
import '../../imports/page_image.dart';
import '../../imports/pdf.dart';
import '../../imports/posts.dart' show sha256Hex;
import '../../imports/table.dart';

/// Paragraphes affichés à la fois (les suivants sur demande).
const pdfBlocksPage = 50;

enum _Use {
  ignore('Ne pas utiliser'),
  bio('Bio du profil'),
  caption('Légende d’une publication');

  const _Use(this.label);
  final String label;
}

final _isoDate = RegExp(r'^\d{4}-\d{2}-\d{2}$');

/// Captures lues par reconnaissance de texte (OCR, ADR-0044).
const _imageExtensions = ['png', 'jpg', 'jpeg', 'webp'];

String _percent(double v) => '${v.round()} %';

/// Paragraphe proposé : texte, page, et confiance de lecture pour une capture.
typedef _Block = ({String text, int page, double? confidence});

/// Fichier lu : PDF textuel, capture ou PDF scanné (« pdf », « ocr », « pdf_ocr »).
class _Loaded {
  const _Loaded({
    required this.origin,
    required this.blocks,
    required this.pages,
    this.incomplete = false,
    this.truncated = false,
    this.confidence,
    this.missing = const [],
    this.skipped = 0,
  });

  final String origin;
  final List<_Block> blocks;
  final int pages;
  final bool incomplete;
  final bool truncated;
  final double? confidence;

  /// PDF scanné : pages sans image lisible, pages au-delà de la limite (ADR-0047).
  final List<int> missing;
  final int skipped;
}

/// Échec propre à un PDF scanné, avec son message.
class _ScanFailure implements Exception {
  const _ScanFailure(this.message);
  final String message;
}

String _pageList(List<int> pages) => pages.length > 1
    ? 'Pages ${pages.sublist(0, pages.length - 1).join(', ')} et ${pages.last}'
    : 'Page ${pages.first}';

/// Textes d'un PDF textuel (ADR-0036), d'une capture lue par reconnaissance de texte (ADR-0044) ou d'un PDF scanné dont
/// les pages sont lues de même (ADR-0047), parité Web : lus sur
/// l'appareil hors du fil d'interface, choisis paragraphe par paragraphe (bio ou légendes datées), vérifiés et corrigés
/// avant d'alimenter la saisie, qui reste modifiable ensuite.
class PdfTexts extends ConsumerStatefulWidget {
  const PdfTexts({super.key, required this.periodStart, required this.periodEnd, required this.onUse});

  final String periodStart;
  final String periodEnd;
  final void Function(PdfTextsChoice choice) onUse;

  @override
  ConsumerState<PdfTexts> createState() => _PdfTextsState();
}

class _PdfTextsState extends ConsumerState<PdfTexts> with AutomaticKeepAliveClientMixin {
  /// Formulaire en liste paresseuse : la carte garde le PDF lu et les choix quand elle sort de l'écran.
  @override
  bool get wantKeepAlive => true;

  String? _name;
  String? _sha256;
  _Loaded? _text;
  String? _error;
  String? _done;
  bool _busy = false;
  bool _ocrBusy = false;
  String _ocrLabel = 'Lecture du texte de l’image sur cet appareil…';
  bool _checked = false;
  int _shown = pdfBlocksPage;
  final _uses = <int, _Use>{};
  final _edits = <int, TextEditingController>{};
  final _dates = <int, TextEditingController>{};

  @override
  void dispose() {
    _clearControllers();
    super.dispose();
  }

  void _clearControllers() {
    for (final c in [..._edits.values, ..._dates.values]) {
      c.dispose();
    }
    _edits.clear();
    _dates.clear();
  }

  Future<void> _choose() async {
    setState(() {
      _busy = true;
      _error = null;
      _done = null;
    });
    var image = false;
    try {
      final services = ref.read(servicesProvider);
      final file = await services.fileSource.pick(const ['pdf', ..._imageExtensions]);
      if (file == null) return;
      image = _imageExtensions.contains(file.name.split('.').last.toLowerCase());
      final _Loaded loaded;
      if (image) {
        setState(() {
          _ocrBusy = true;
          _ocrLabel = 'Lecture du texte de l’image sur cet appareil…';
        });
        final read = await services.ocr.recognize(file.bytes, 1);
        if (read.isEmpty) throw const OcrError(OcrErrorKind.noText);
        loaded = _Loaded(
          origin: 'ocr',
          blocks: [for (final b in read) (text: b.text, page: b.page, confidence: b.confidence)],
          pages: 1,
          truncated: read.length >= ocrMaxBlocks,
          confidence: meanConfidence([for (final b in read) (text: b.text, confidence: b.confidence)]),
        );
      } else {
        _Loaded? read;
        try {
          final text = await services.readPdf(file.bytes);
          read = _Loaded(
            origin: 'pdf',
            blocks: [for (final b in text.blocks) (text: b.text, page: b.page, confidence: null)],
            pages: text.pages,
            incomplete: text.incomplete,
            truncated: text.truncated,
          );
        } on PdfError catch (e) {
          // Aucun texte lisible : document scanné (parfois avec une couche de texte sans correspondance de
          // caractères), ses pages sont lues comme des images (ADR-0047).
          if (e.kind != PdfErrorKind.noText && e.kind != PdfErrorKind.unreadable) rethrow;
          read = await _readScanned(services, file.bytes, e.kind);
        }
        loaded = read;
      }
      if (!mounted) return;
      setState(() {
        _clearControllers();
        _uses.clear();
        _checked = false;
        _shown = pdfBlocksPage;
        _name = file.name;
        _sha256 = sha256Hex(file.bytes);
        _text = loaded;
      });
    } on PdfError catch (e) {
      _fail(e.kind.message);
    } on _ScanFailure catch (e) {
      _fail(e.message);
    } on OcrError catch (e) {
      _fail(e.kind.message);
    } on ImportError {
      _fail(PdfErrorKind.tooLarge.message);
    } on Object {
      _fail(image ? OcrErrorKind.unreadable.message : PdfErrorKind.malformed.message);
    } finally {
      if (mounted) {
        setState(() {
          _busy = false;
          _ocrBusy = false;
        });
      }
    }
  }

  Future<_Loaded> _readScanned(AppServices services, Uint8List bytes, PdfErrorKind reason) async {
    setState(() {
      _ocrBusy = true;
      _ocrLabel = 'PDF scanné : préparation des pages sur cet appareil…';
    });
    final PdfScanFiles scan;
    try {
      scan = await services.scanPdf(bytes);
    } on PdfError catch (e) {
      // Sans image lisible, un texte non décodable garde son propre message.
      throw PdfError(
        e.kind == PdfErrorKind.noImage && reason == PdfErrorKind.unreadable ? PdfErrorKind.unreadable : e.kind,
      );
    }
    final blocks = <OcrBlock>[];
    final missing = [...scan.missing];
    for (var i = 0; i < scan.files.length; i++) {
      final page = scan.files[i];
      if (mounted) {
        setState(() => _ocrLabel = 'PDF scanné : lecture du texte de la page ${i + 1} sur ${scan.files.length}…');
      }
      try {
        blocks.addAll(await services.ocr.recognize(page.bytes, page.page, rotation: page.rotation));
      } on OcrError catch (e) {
        // Une page illisible n'empêche pas de lire les autres ; un module indisponible arrête tout.
        if (e.kind != OcrErrorKind.unreadable) rethrow;
        missing.add(page.page);
      }
      if (blocks.length >= ocrMaxBlocks) break;
    }
    if (blocks.isEmpty) {
      throw _ScanFailure(
        missing.length == scan.pages - scan.skipped
            ? 'Les pages de ce PDF scanné n’ont pas pu être lues : utilisez des captures ou saisissez le texte.'
            : 'Aucun texte n’a été reconnu dans les pages de ce PDF scanné.',
      );
    }
    final kept = blocks.take(ocrMaxBlocks).toList();
    return _Loaded(
      origin: 'pdf_ocr',
      blocks: [for (final b in kept) (text: b.text, page: b.page, confidence: b.confidence)],
      pages: scan.pages,
      truncated: blocks.length >= ocrMaxBlocks,
      confidence: meanConfidence([for (final b in kept) (text: b.text, confidence: b.confidence)]),
      missing: missing..sort(),
      skipped: scan.skipped,
    );
  }

  void _fail(String message) {
    if (!mounted) return;
    setState(() {
      _text = null;
      _error = message;
    });
  }

  String _textOf(int i) => _edits[i]?.text ?? _text!.blocks[i].text;

  List<int> _indexes(_Use use) => (_uses.entries.where((e) => e.value == use).map((e) => e.key).toList()..sort());

  String? _dateError(int i) {
    final v = _dates[i]?.text.trim() ?? '';
    if (v.isEmpty) return null;
    if (!_isoDate.hasMatch(v)) return 'Date attendue au format AAAA-MM-JJ.';
    if (v.compareTo(widget.periodStart) < 0 || v.compareTo(widget.periodEnd) > 0) return 'Date hors de la période.';
    return null;
  }

  void _apply() {
    final bio = _indexes(_Use.bio);
    final captions = _indexes(_Use.caption);
    widget.onUse(
      PdfTextsChoice(
        bio: bio.isEmpty ? null : bio.map(_textOf).join('\n'),
        captions: [for (final i in captions) (text: _textOf(i), date: _dates[i]?.text.trim() ?? '')],
        fileName: _name!,
        sha256: _sha256!,
        origin: _text!.origin,
        confidence: _text!.confidence,
      ),
    );
    final parts = [
      if (bio.isNotEmpty) 'la bio du profil',
      if (captions.isNotEmpty) '${captions.length} légende${captions.length > 1 ? 's' : ''}',
    ];
    setState(() {
      _done = 'Textes ajoutés à la saisie : ${parts.join(' et ')}. Ils restent modifiables ci-dessous.';
      _uses.clear();
      _clearControllers();
      _checked = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final theme = Theme.of(context);
    final text = _text;
    final blocks = text?.blocks ?? const <_Block>[];
    final bio = _indexes(_Use.bio);
    final captions = _indexes(_Use.caption);
    final datesOk = captions.every((i) => _dateError(i) == null);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'PDF (document, plaquette, liste de légendes, y compris scanné) ou capture d’écran (PNG, JPEG, WebP), 10 Mo au '
          'maximum. Le fichier est lu sur cet appareil et n’est pas envoyé ; le texte d’une capture ou d’un PDF scanné '
          '(${PdfScanLimits.maxPages} premières pages) est reconnu automatiquement et peut comporter des erreurs. Choisissez les paragraphes à utiliser comme bio ou comme légendes, puis '
          'vérifiez-les et corrigez-les si besoin. Les chiffres (abonnés, interactions) restent à saisir.',
          style: theme.textTheme.bodyMedium,
        ),
        const SizedBox(height: 8),
        Align(
          alignment: Alignment.centerLeft,
          child: StButton(
            label: 'Choisir un PDF ou une capture',
            icon: LucideIcons.fileText,
            variant: StButtonVariant.secondary,
            loading: _busy,
            onPressed: _busy ? null : _choose,
          ),
        ),
        if (_ocrBusy) ...[const SizedBox(height: 8), StLoadingState(label: _ocrLabel)],
        if (_error != null) ...[
          const SizedBox(height: 8),
          StAlert(tone: StTone.danger, title: 'Lecture impossible', message: _error),
        ],
        if (_done != null) ...[
          const SizedBox(height: 8),
          StAlert(tone: StTone.success, title: 'Textes utilisés', message: _done),
        ],
        if (text != null) ...[
          const SizedBox(height: 8),
          Text(
            '$_name · '
            '${_summary(text)} · '
            '${blocks.length} paragraphe${blocks.length > 1 ? 's' : ''}',
            style: theme.textTheme.bodyLarge,
          ),
          if (text.origin != 'pdf') ...[
            const SizedBox(height: 8),
            StAlert(
              tone: StTone.warning,
              title: 'Texte reconnu automatiquement',
              message:
                  'Comparez chaque paragraphe retenu avec ${text.origin == 'ocr' ? 'la capture' : 'le document'} : '
                  'lettres, accents et ponctuation peuvent être mal lus.',
            ),
          ],
          if (text.missing.isNotEmpty) ...[
            const SizedBox(height: 8),
            StAlert(
              tone: StTone.warning,
              title: 'Pages non lues',
              message:
                  '${_pageList(text.missing)} : pas d’image lisible (compression non prise en charge ou image '
                  'illisible). Saisissez leur texte si besoin.',
            ),
          ],
          if (text.skipped > 0) ...[
            const SizedBox(height: 8),
            StAlert(
              tone: StTone.warning,
              title: 'Pages limitées',
              message:
                  'Seules les ${PdfScanLimits.maxPages} premières pages sont lues (${text.skipped} page'
                  '${text.skipped > 1 ? 's' : ''} non lue${text.skipped > 1 ? 's' : ''}) : importez la suite dans un '
                  'autre fichier si besoin.',
            ),
          ],
          if (text.incomplete) ...[
            const SizedBox(height: 8),
            const StAlert(
              tone: StTone.warning,
              title: 'Lecture partielle',
              message: 'Une partie du texte n’a pas pu être lue (police ou contenu non pris en charge) : comparez avec le document.',
            ),
          ],
          if (text.truncated) ...[
            const SizedBox(height: 8),
            StAlert(
              tone: StTone.warning,
              title: 'Texte limité',
              message: text.origin != 'pdf'
                  ? 'Seuls les $ocrMaxBlocks premiers paragraphes sont proposés.'
                  : 'Seuls les 200 000 premiers caractères sont proposés.',
            ),
          ],
          for (var i = 0; i < blocks.length && i < _shown; i++) _block(context, i, blocks[i]),
          if (blocks.length > _shown)
            Align(
              alignment: Alignment.centerLeft,
              child: StButton(
                label: 'Afficher les paragraphes suivants (${blocks.length - _shown})',
                variant: StButtonVariant.secondary,
                onPressed: () => setState(() => _shown += pdfBlocksPage),
              ),
            ),
          const SizedBox(height: 8),
          Semantics(
            liveRegion: true,
            child: Text(
              'Retenus : ${bio.isEmpty ? 'aucune bio' : 'bio (${bio.length} paragraphe${bio.length > 1 ? 's' : ''})'} · '
              '${captions.length} légende${captions.length > 1 ? 's' : ''}',
            ),
          ),
          CheckboxListTile(
            value: _checked,
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            title: const Text('J’ai vérifié les textes retenus'),
            onChanged: (v) => setState(() => _checked = v ?? false),
          ),
          Align(
            alignment: Alignment.centerLeft,
            child: StButton(
              label: 'Utiliser les textes retenus',
              onPressed: _checked && datesOk && bio.length + captions.length > 0 ? _apply : null,
            ),
          ),
        ],
      ],
    );
  }

  String _summary(_Loaded text) {
    final confidence = text.confidence == null ? '' : ', confiance moyenne ${_percent(text.confidence!)}';
    final pages = '${text.pages} page${text.pages > 1 ? 's' : ''}';
    return switch (text.origin) {
      'ocr' => 'capture lue par reconnaissance de texte$confidence',
      'pdf_ocr' => 'PDF scanné de $pages, lu par reconnaissance de texte$confidence',
      _ => pages,
    };
  }

  Widget _block(BuildContext context, int i, _Block block) {
    final theme = Theme.of(context);
    final use = _uses[i] ?? _Use.ignore;
    return Container(
      margin: const EdgeInsets.only(top: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        border: Border.all(color: theme.colorScheme.outlineVariant),
        borderRadius: BorderRadius.circular(StRadius.button),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 4,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                block.confidence == null
                    ? 'Paragraphe ${i + 1} · page ${block.page}'
                    : _text?.origin == 'pdf_ocr'
                    ? 'Paragraphe ${i + 1} · page ${block.page} · confiance de lecture ${_percent(block.confidence!)}'
                    : 'Paragraphe ${i + 1} · confiance de lecture ${_percent(block.confidence!)}',
                style: theme.textTheme.bodySmall,
              ),
              if (block.confidence != null && block.confidence! < ocrLowConfidence)
                const StBadge(label: 'À vérifier attentivement', tone: StTone.warning),
            ],
          ),
          const SizedBox(height: 4),
          if (use == _Use.ignore)
            Text(block.text, maxLines: 6, overflow: TextOverflow.ellipsis)
          else
            StTextField(
              key: ValueKey('pdf-texte-$i'),
              label: 'Texte du paragraphe ${i + 1}',
              controller: _edits.putIfAbsent(i, () => TextEditingController(text: block.text)),
              maxLines: 6,
              onChanged: (_) => setState(() => _checked = false),
            ),
          if (use == _Use.caption) ...[
            const SizedBox(height: 8),
            StTextField(
              key: ValueKey('pdf-date-$i'),
              label: 'Date de publication (paragraphe ${i + 1}, AAAA-MM-JJ)',
              controller: _dates.putIfAbsent(i, TextEditingController.new),
              help: 'Sans date, la publication n’est pas analysée.',
              error: _dateError(i),
              onChanged: (_) => setState(() => _checked = false),
            ),
          ],
          const SizedBox(height: 8),
          DropdownButtonFormField<_Use>(
            key: ValueKey('pdf-usage-$i-${use.name}'),
            initialValue: use,
            isExpanded: true,
            decoration: InputDecoration(labelText: 'Utilisation du paragraphe ${i + 1}'),
            items: [for (final u in _Use.values) DropdownMenuItem(value: u, child: Text(u.label))],
            onChanged: (v) => setState(() {
              _checked = false;
              _done = null;
              _uses[i] = v ?? _Use.ignore;
            }),
          ),
        ],
      ),
    );
  }
}
