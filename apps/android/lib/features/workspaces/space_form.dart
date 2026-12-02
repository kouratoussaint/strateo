import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../data/geo.dart';
import '../../data/ids.dart';
import '../../data/profiles.dart';
import '../../data/workspaces.dart';
import '../../design/components.dart';
import '../auth/auth_scaffold.dart';

/// Formulaire de création d'un espace (premier accueil, ajout d'un client). L'identifiant est tiré une seule
/// fois : une nouvelle tentative après un échec ne crée pas de second espace (ADR-0019).
class SpaceForm extends ConsumerStatefulWidget {
  const SpaceForm({
    super.key,
    required this.clients,
    this.ownType = WorkspaceType.business,
    required this.nameLabel,
    required this.submitLabel,
    required this.busy,
    required this.error,
    required this.onSubmit,
    this.secondary,
  });

  final bool clients;
  final WorkspaceType ownType;
  final String nameLabel;
  final String submitLabel;
  final bool busy;
  final Object? error;
  final void Function(SetupWorkspaceInput input) onSubmit;
  final Widget? secondary;

  @override
  ConsumerState<SpaceForm> createState() => _SpaceFormState();
}

class _SpaceFormState extends ConsumerState<SpaceForm> {
  final _workspaceId = uuidV4();
  final _name = TextEditingController();
  final _city = TextEditingController();
  bool _prospect = false;
  String _sectorId = 'general';
  String _country = defaultCountry;
  String _timezone = countryByCode(defaultCountry)!.timezone;
  Map<String, String> _errors = const {};

  @override
  void dispose() {
    _name.dispose();
    _city.dispose();
    super.dispose();
  }

  void _submit() {
    final name = _name.text.trim();
    final errors = <String, String>{
      if (name.isEmpty) 'name': widget.clients ? 'Indiquez le nom du client.' : 'Indiquez le nom de votre activité.',
      if (name.runes.length > workspaceNameMax) 'name': '$workspaceNameMax caractères au maximum.',
      if (_city.text.trim().runes.length > cityMax) 'city': '$cityMax caractères au maximum.',
    };
    setState(() => _errors = errors);
    if (errors.isNotEmpty) return;
    widget.onSubmit(
      SetupWorkspaceInput(
        id: _workspaceId,
        name: name,
        type: widget.clients ? (_prospect ? WorkspaceType.prospect : WorkspaceType.client) : widget.ownType,
        sectorId: _sectorId,
        country: _country,
        city: _city.text.trim().isEmpty ? null : _city.text.trim(),
        timezone: _timezone,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final sectors = ref.watch(sectorsProvider);
    if (sectors.isLoading) return const StLoadingState(label: 'Chargement des secteurs…');
    if (sectors.hasError) {
      return StErrorState(
        title: 'Secteurs indisponibles',
        message: dataErrorMessage(sectors.error),
        onRetry: () => ref.invalidate(sectorsProvider),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (widget.error != null) ...[
          StAlert(
            tone: StTone.danger,
            title: 'Création impossible',
            message: '${dataErrorMessage(widget.error)} Vous pouvez réessayer sans risque de doublon.',
          ),
          formGap,
        ],
        StTextField(
          label: widget.nameLabel,
          controller: _name,
          required: true,
          maxLength: workspaceNameMax,
          textInputAction: TextInputAction.next,
          error: _errors['name'],
        ),
        if (widget.clients) ...[
          formGap,
          Text('Relation', style: theme.textTheme.bodyMedium),
          RadioGroup<bool>(
            groupValue: _prospect,
            onChanged: (v) => setState(() => _prospect = v ?? false),
            child: const Column(
              children: [
                RadioListTile<bool>(
                  value: false,
                  contentPadding: EdgeInsets.zero,
                  title: Text('Client'),
                  subtitle: Text('Vous travaillez déjà pour lui.'),
                ),
                RadioListTile<bool>(
                  value: true,
                  contentPadding: EdgeInsets.zero,
                  title: Text('Prospect'),
                  subtitle: Text('Audit à partir de données professionnelles accessibles et autorisées.'),
                ),
              ],
            ),
          ),
        ],
        formGap,
        DropdownButtonFormField<String>(
          initialValue: _sectorId,
          decoration: const InputDecoration(labelText: 'Secteur d’activité'),
          isExpanded: true,
          items: [for (final s in sectors.value!) DropdownMenuItem(value: s.id, child: Text(s.label))],
          onChanged: (v) => setState(() => _sectorId = v ?? 'general'),
        ),
        formGap,
        DropdownButtonFormField<String>(
          initialValue: _country,
          decoration: const InputDecoration(labelText: 'Pays'),
          isExpanded: true,
          items: [for (final c in countries) DropdownMenuItem(value: c.code, child: Text(c.label))],
          onChanged: (v) => setState(() {
            _country = v ?? defaultCountry;
            _timezone = countryByCode(_country)?.timezone ?? _timezone;
          }),
        ),
        formGap,
        StTextField(label: 'Ville', controller: _city, maxLength: cityMax, help: 'Facultatif.', error: _errors['city']),
        formGap,
        DropdownButtonFormField<String>(
          key: ValueKey(_timezone),
          initialValue: _timezone,
          decoration: const InputDecoration(
            labelText: 'Fuseau horaire',
            helperText: 'Utilisé pour les heures de publication et les périodes d’analyse.',
            helperMaxLines: 2,
          ),
          isExpanded: true,
          items: [for (final t in timezones) DropdownMenuItem(value: t, child: Text(t))],
          onChanged: (v) => setState(() => _timezone = v ?? _timezone),
        ),
        const SizedBox(height: 24),
        StButton(label: widget.submitLabel, expand: true, loading: widget.busy, onPressed: _submit),
        if (widget.secondary != null) ...[const SizedBox(height: 8), widget.secondary!],
      ],
    );
  }
}
