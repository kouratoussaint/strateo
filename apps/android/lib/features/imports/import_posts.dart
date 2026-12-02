import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/services.dart';
import '../../audit/draft.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';
import '../../imports/posts.dart';
import '../../imports/read_file.dart';
import '../../imports/table.dart';

const _formatLabels = {
  'image': 'Image',
  'carousel': 'Carrousel',
  'video': 'Vidéo',
  'reel': 'Reel',
  'story': 'Story',
  'text': 'Texte',
  'link': 'Lien',
  'other': 'Autre',
};

/// Import de publications depuis un export CSV ou XLSX (parité Web, ADR-0026) : correspondance des colonnes,
/// aperçu, valeurs illisibles laissées vides (N/D), confirmation explicite avant d'alimenter la saisie.
class ImportPosts extends ConsumerStatefulWidget {
  const ImportPosts({
    super.key,
    required this.periodStart,
    required this.periodEnd,
    required this.existing,
    required this.onImport,
  });

  final String periodStart;
  final String periodEnd;
  final int existing;
  final void Function(List<PostDraft> posts, String label, bool complete) onImport;

  @override
  ConsumerState<ImportPosts> createState() => _ImportPostsState();
}

class _ImportPostsState extends ConsumerState<ImportPosts> with AutomaticKeepAliveClientMixin {
  /// Formulaire en liste paresseuse : la carte garde le fichier lu et la correspondance quand elle sort de l'écran.
  @override
  bool get wantKeepAlive => true;

  LoadedFile? _loaded;
  Mapping? _mapping;
  DateOrder _order = DateOrder.dmy;
  bool _complete = false;
  bool _checked = false;
  bool _busy = false;
  String? _error;

  Future<void> _choose() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final file = await ref.read(servicesProvider).fileSource.pick(const ['csv', 'xlsx']);
      if (file == null) return;
      final loaded = readImportFile(file);
      final mapping = guessMapping(loaded.table.headers);
      final dateCol = mapping['date'];
      setState(() {
        _loaded = loaded;
        _mapping = mapping;
        _checked = false;
        _order = guessDateOrder(
          dateCol == null ? const [] : loaded.table.rows.map((r) => dateCol < r.length ? r[dateCol] : ''),
        );
      });
    } on ImportError catch (e) {
      setState(() {
        _loaded = null;
        _error = importErrorMessages[e.kind];
      });
    } on Object {
      setState(() {
        _loaded = null;
        _error = importErrorMessages[ImportErrorKind.malformed];
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final theme = Theme.of(context);
    final loaded = _loaded;
    final mapping = _mapping;
    final result = loaded == null || mapping == null
        ? null
        : rowsToPosts(
            loaded.table,
            mapping,
            order: _order,
            periodStart: widget.periodStart,
            periodEnd: widget.periodEnd,
            keyPrefix: 'import-${loaded.sha256.substring(0, 8)}',
          );
    return Container(
      padding: const EdgeInsets.all(12),
      margin: const EdgeInsets.only(bottom: 12),
      decoration: BoxDecoration(
        border: Border.all(color: theme.colorScheme.outlineVariant),
        borderRadius: BorderRadius.circular(StRadius.button),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            header: true,
            child: Text('Importer un export de publications', style: theme.textTheme.titleMedium),
          ),
          const SizedBox(height: 4),
          Text(
            'CSV ou Excel (XLSX), 10 Mo au maximum. Le fichier est lu sur cet appareil et n’est pas envoyé : seuls les '
            'nombres que vous confirmez sont utilisés, avec le nom et l’empreinte du fichier comme source.',
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: 8),
          Align(
            alignment: Alignment.centerLeft,
            child: StButton(
              label: 'Choisir un fichier',
              icon: LucideIcons.fileUp,
              variant: StButtonVariant.secondary,
              loading: _busy,
              onPressed: _choose,
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: 8),
            StAlert(title: 'Import impossible', message: _error, tone: StTone.danger),
          ],
          if (loaded != null && mapping != null && result != null) ..._details(context, loaded, mapping, result),
        ],
      ),
    );
  }

  List<Widget> _details(BuildContext context, LoadedFile loaded, Mapping mapping, PostsImport result) {
    final theme = Theme.of(context);
    final n = result.posts.length;
    final rows = loaded.table.rows.length;
    return [
      const SizedBox(height: 8),
      Text('${loaded.name} · ${loaded.table.detail} · $rows ligne${rows > 1 ? 's' : ''}'),
      const SizedBox(height: 8),
      for (final f in postFields)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: DropdownButtonFormField<int>(
            key: ValueKey('map-$f-${loaded.sha256}'),
            initialValue: mapping[f] ?? -1,
            isExpanded: true,
            decoration: InputDecoration(labelText: postFieldLabels[f]),
            items: [
              const DropdownMenuItem(value: -1, child: Text('— Non importé —')),
              for (final (i, h) in loaded.table.headers.indexed)
                DropdownMenuItem(
                  value: i,
                  child: Text(h, overflow: TextOverflow.ellipsis),
                ),
            ],
            onChanged: (v) => setState(() {
              _checked = false;
              _mapping = {...mapping, f: v == null || v < 0 ? null : v};
            }),
          ),
        ),
      DropdownButtonFormField<DateOrder>(
        key: ValueKey('order-${loaded.sha256}'),
        initialValue: _order,
        decoration: const InputDecoration(labelText: 'Ordre des dates'),
        items: const [
          DropdownMenuItem(value: DateOrder.dmy, child: Text('Jour/mois/année')),
          DropdownMenuItem(value: DateOrder.mdy, child: Text('Mois/jour/année')),
        ],
        onChanged: (v) => setState(() {
          _checked = false;
          _order = v ?? DateOrder.dmy;
        }),
      ),
      const SizedBox(height: 8),
      if (mapping['date'] == null)
        const StAlert(
          title: 'Colonne de date requise',
          message: 'Choisissez la colonne qui contient la date de publication.',
          tone: StTone.warning,
        )
      else ...[
        Semantics(
          liveRegion: true,
          child: Text('$n publication${n > 1 ? 's' : ''} dans la période de l’audit', style: theme.textTheme.bodyLarge),
        ),
        if (result.outsidePeriod > 0) Text('${result.outsidePeriod} ligne(s) hors de la période, écartée(s)'),
        if (result.withoutDate > 0) Text('${result.withoutDate} ligne(s) sans date lisible, écartée(s)'),
        if (result.issues.isNotEmpty) ...[
          Text('${result.issues.length} valeur(s) illisible(s), laissée(s) vides (N/D, jamais 0)'),
          for (final i in result.issues.take(10))
            Text(
              'Ligne ${i.row}, ${postFieldLabels[i.field]!.toLowerCase()} : « ${i.value.length > 40 ? i.value.substring(0, 40) : i.value} »',
              style: theme.textTheme.bodyMedium,
            ),
          if (result.issues.length > 10)
            Text('… et ${result.issues.length - 10} autre(s)', style: theme.textTheme.bodyMedium),
        ],
        const SizedBox(height: 8),
        for (final p in result.posts.take(10))
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: Text(
              '${p.date}${p.time.isEmpty ? '' : ' ${p.time}'} · ${_formatLabels[p.format.wire]} · '
              'réactions ${p.reactions.isEmpty ? 'N/D' : p.reactions} · commentaires ${p.comments.isEmpty ? 'N/D' : p.comments} · '
              'partages ${p.shares.isEmpty ? 'N/D' : p.shares} · enregistrements ${p.saves.isEmpty ? 'N/D' : p.saves} · '
              'portée ${p.reach.isEmpty ? 'N/D' : p.reach}',
              style: theme.textTheme.bodyMedium,
            ),
          ),
        if (n > 10) Text('Aperçu des 10 premières publications.', style: theme.textTheme.bodyMedium),
        CheckboxListTile(
          value: _complete,
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          title: const Text('Ce fichier contient toutes les publications de la période'),
          onChanged: (v) => setState(() => _complete = v ?? false),
        ),
        CheckboxListTile(
          value: _checked,
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          title: const Text('J’ai vérifié les valeurs extraites'),
          onChanged: (v) => setState(() => _checked = v ?? false),
        ),
        if (widget.existing > 0)
          Text(
            'Les ${widget.existing} publication(s) déjà saisie(s) seront remplacées.',
            style: theme.textTheme.bodyMedium,
          ),
        const SizedBox(height: 8),
        Align(
          alignment: Alignment.centerLeft,
          child: StButton(
            label: 'Utiliser $n publication${n > 1 ? 's' : ''}',
            onPressed: !_checked || n == 0
                ? null
                : () => widget.onImport(
                    result.posts,
                    'export « ${loaded.name} », empreinte SHA-256 ${loaded.sha256.substring(0, 12)}',
                    _complete,
                  ),
          ),
        ),
      ],
    ];
  }
}
