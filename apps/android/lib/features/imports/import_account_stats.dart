import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/services.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';
import '../../imports/account.dart';
import '../../imports/posts.dart';
import '../../imports/read_file.dart';
import '../../imports/table.dart';

String _fr(int n) => n.toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ' ');

/// Import des statistiques du compte depuis un export quotidien (parité Web) : abonnés au début et à la fin, interactions
/// de la période. Rien n'est estimé (valeur impossible à établir : N/D avec sa raison) ; la portée n'est jamais importée.
class ImportAccountStats extends ConsumerStatefulWidget {
  const ImportAccountStats({super.key, required this.periodStart, required this.periodEnd, required this.onImport});

  final String periodStart;
  final String periodEnd;
  final void Function({int? followersStart, int? followersEnd, int? interactions, required String label}) onImport;

  @override
  ConsumerState<ImportAccountStats> createState() => _ImportAccountStatsState();
}

class _ImportAccountStatsState extends ConsumerState<ImportAccountStats> with AutomaticKeepAliveClientMixin {
  /// Formulaire en liste paresseuse : la carte garde le fichier lu quand elle sort de l'écran.
  @override
  bool get wantKeepAlive => true;

  LoadedFile? _loaded;
  Mapping? _mapping;
  DateOrder _order = DateOrder.dmy;
  bool _checked = false;
  bool _busy = false;
  bool _done = false;
  String? _error;

  Future<void> _choose() async {
    setState(() {
      _busy = true;
      _error = null;
      _done = false;
    });
    try {
      final file = await ref.read(servicesProvider).fileSource.pick(const ['csv', 'xlsx']);
      if (file == null) return;
      final loaded = readImportFile(file);
      final mapping = guessAccountMapping(loaded.table.headers);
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
    final result = loaded == null || mapping == null || mapping['date'] == null
        ? null
        : rowsToAccountStats(
            loaded.table,
            mapping,
            order: _order,
            periodStart: widget.periodStart,
            periodEnd: widget.periodEnd,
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
            child: Text('Importer un export quotidien du compte', style: theme.textTheme.titleMedium),
          ),
          const SizedBox(height: 4),
          Text(
            'CSV ou Excel (XLSX), une ligne par jour. Le fichier est lu sur cet appareil et n’est pas envoyé. Les abonnés '
            'sont lus au début et à la fin de la période, les interactions additionnées jour par jour ; la portée n’est '
            'jamais additionnée (comptes uniques) : saisissez celle de la période indiquée par la plateforme.',
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: 8),
          Align(
            alignment: Alignment.centerLeft,
            child: StButton(
              label: 'Choisir un export quotidien',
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
          if (_done) ...[
            const SizedBox(height: 8),
            const StAlert(
              tone: StTone.success,
              title: 'Statistiques utilisées',
              message: 'Les valeurs établies ont été reportées ci-dessous ; elles restent modifiables.',
            ),
          ],
          if (loaded != null && mapping != null) ...[
            const SizedBox(height: 8),
            Text('${loaded.name} · ${loaded.table.detail} · ${loaded.table.rows.length} ligne(s)'),
            const SizedBox(height: 8),
            for (final f in accountFields)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: DropdownButtonFormField<int>(
                  key: ValueKey('map-compte-$f-${loaded.sha256}'),
                  initialValue: mapping[f] ?? -1,
                  isExpanded: true,
                  decoration: InputDecoration(labelText: accountFieldLabels[f]),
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
              key: ValueKey('ordre-compte-${loaded.sha256}'),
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
            if (result == null)
              const StAlert(
                tone: StTone.warning,
                title: 'Colonne de date requise',
                message: 'Choisissez la colonne qui contient la date de chaque ligne.',
              )
            else
              ..._result(result, loaded),
          ],
        ],
      ),
    );
  }

  List<Widget> _result(AccountImport r, LoadedFile loaded) {
    Widget line(String label, Derived d) => Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: Text(d.value == null ? '$label : N/D (${d.reason})' : '$label : ${_fr(d.value!)} (${d.basis})'),
    );
    final usable = [r.followersStart, r.followersEnd, r.interactions].any((d) => d.value != null);
    return [
      Text(
        '${r.daysCovered} jour${r.daysCovered > 1 ? 's' : ''} de la période sur ${r.periodDays} dans le fichier'
        '${r.duplicates > 0 ? ' · ${r.duplicates} date(s) en double, écartée(s)' : ''}'
        '${r.withoutDate > 0 ? ' · ${r.withoutDate} ligne(s) sans date lisible' : ''}',
      ),
      const SizedBox(height: 4),
      line('Abonnés au début', r.followersStart),
      line('Abonnés à la fin', r.followersEnd),
      line('Interactions de la période', r.interactions),
      const Text('Portée : non importée (à saisir depuis le tableau de bord du réseau)'),
      for (final i in r.issues.take(10))
        Text(
          'Ligne ${i.row}, ${accountFieldLabels[i.field]!.toLowerCase()} : « ${i.value.length > 40 ? i.value.substring(0, 40) : i.value} » illisible',
          style: Theme.of(context).textTheme.bodySmall,
        ),
      CheckboxListTile(
        value: _checked,
        contentPadding: EdgeInsets.zero,
        controlAffinity: ListTileControlAffinity.leading,
        title: const Text('J’ai vérifié les valeurs extraites'),
        onChanged: (v) => setState(() => _checked = v ?? false),
      ),
      Align(
        alignment: Alignment.centerLeft,
        child: StButton(
          label: 'Utiliser ces valeurs',
          onPressed: _checked && usable
              ? () {
                  widget.onImport(
                    followersStart: r.followersStart.value,
                    followersEnd: r.followersEnd.value,
                    interactions: r.interactions.value,
                    label: 'export « ${loaded.name} », empreinte SHA-256 ${loaded.sha256.substring(0, 12)}',
                  );
                  setState(() {
                    _done = true;
                    _checked = false;
                  });
                }
              : null,
        ),
      ),
    ];
  }
}
