import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../app/services.dart';
import '../../data/geo.dart';
import '../../data/ids.dart';
import '../../data/profiles.dart';
import '../../data/workspaces.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';
import '../auth/auth_scaffold.dart';

const _modeDescriptions = {
  AccountMode.business: 'Vous auditez et améliorez la présence en ligne de votre propre activité.',
  AccountMode.creator: 'Vous développez votre audience et vos contenus en tant que créateur.',
  AccountMode.smm: 'Vous gérez les réseaux sociaux de plusieurs clients, chacun dans un espace isolé.',
  AccountMode.agency: 'Version simplifiée : portefeuille de clients, comme un Social Media Manager.',
};

const _modeIcons = {
  AccountMode.business: LucideIcons.building2,
  AccountMode.creator: LucideIcons.clapperboard,
  AccountMode.smm: LucideIcons.users,
  AccountMode.agency: LucideIcons.briefcase,
};

bool _forClients(AccountMode mode) => mode == AccountMode.smm || mode == AccountMode.agency;

WorkspaceType _firstSpaceType(AccountMode mode, {required bool prospect}) => switch (mode) {
  AccountMode.business => WorkspaceType.business,
  AccountMode.creator => WorkspaceType.creator,
  _ => prospect ? WorkspaceType.prospect : WorkspaceType.client,
};

/// Premier accueil : choix du mode puis création du premier espace (parité avec le Web, ADR-0019).
class OnboardingScreen extends ConsumerStatefulWidget {
  const OnboardingScreen({super.key, required this.profile});

  final Profile profile;

  @override
  ConsumerState<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends ConsumerState<OnboardingScreen> {
  AccountMode? _mode;
  bool _spaceStep = false;

  // Identifiant fixé une fois pour toutes : une nouvelle tentative ne crée pas de second espace.
  final _workspaceId = uuidV4();
  final _name = TextEditingController();
  final _city = TextEditingController();
  bool _prospect = false;
  String _sectorId = 'general';
  String _country = defaultCountry;
  String _timezone = countryByCode(defaultCountry)!.timezone;
  Map<String, String> _errors = const {};
  Object? _error;
  bool _busy = false;

  @override
  void dispose() {
    _name.dispose();
    _city.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final mode = _mode;
    if (mode == null) return;
    final clients = _forClients(mode);
    final name = _name.text.trim();
    final errors = <String, String>{
      if (name.isEmpty) 'name': clients ? 'Indiquez le nom du client.' : 'Indiquez le nom de votre activité.',
      if (name.runes.length > workspaceNameMax) 'name': '$workspaceNameMax caractères au maximum.',
      if (_city.text.trim().runes.length > cityMax) 'city': '$cityMax caractères au maximum.',
    };
    setState(() {
      _errors = errors;
      _error = null;
    });
    if (errors.isNotEmpty) return;
    setState(() => _busy = true);
    final services = ref.read(servicesProvider);
    try {
      // L'espace d'abord : en cas d'échec, la nouvelle tentative réutilise le même identifiant.
      await services.workspaces.setup(
        SetupWorkspaceInput(
          id: _workspaceId,
          name: name,
          type: _firstSpaceType(mode, prospect: _prospect),
          sectorId: _sectorId,
          country: _country,
          city: _city.text.trim().isEmpty ? null : _city.text.trim(),
          timezone: _timezone,
        ),
      );
      await services.profiles.setAccountMode(widget.profile.id, mode);
      ref.invalidate(workspacesProvider);
      ref.invalidate(profileProvider);
    } on Object catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  List<Widget> _modeStep(ThemeData theme) => [
    Text('Comment allez-vous utiliser Stratéo ?', style: theme.textTheme.bodyMedium),
    const SizedBox(height: 12),
    RadioGroup<AccountMode>(
      groupValue: _mode,
      onChanged: (m) => setState(() => _mode = m),
      child: Column(
        children: [
          for (final mode in AccountMode.values)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: RadioListTile<AccountMode>(
                value: mode,
                secondary: Icon(_modeIcons[mode]),
                title: Text(accountModeLabels[mode]!),
                subtitle: Text(_modeDescriptions[mode]!),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(StRadius.card),
                  side: BorderSide(color: _mode == mode ? StSemantic.primary : theme.colorScheme.outlineVariant),
                ),
              ),
            ),
        ],
      ),
    ),
    const SizedBox(height: 12),
    StButton(
      label: 'Continuer',
      expand: true,
      onPressed: _mode == null ? null : () => setState(() => _spaceStep = true),
    ),
  ];

  List<Widget> _spaceStepWidgets(ThemeData theme, AccountMode mode) {
    final sectors = ref.watch(sectorsProvider);
    final clients = _forClients(mode);
    if (sectors.isLoading) return const [StLoadingState(label: 'Chargement des secteurs…')];
    if (sectors.hasError) {
      return [
        StErrorState(
          title: 'Secteurs indisponibles',
          message: dataErrorMessage(sectors.error),
          onRetry: () => ref.invalidate(sectorsProvider),
        ),
      ];
    }
    return [
      Text(
        clients
            ? 'Ajoutez votre premier client. Chaque client dispose d’un espace isolé ; vous pourrez en ajouter d’autres ensuite.'
            : 'Créez l’espace de votre activité. Ces informations servent à adapter les audits et les recommandations.',
        style: theme.textTheme.bodyMedium,
      ),
      formGap,
      if (_error != null) ...[
        StAlert(
          tone: StTone.danger,
          title: 'Création impossible',
          message: '${dataErrorMessage(_error)} Vous pouvez réessayer sans risque de doublon.',
        ),
        formGap,
      ],
      StTextField(
        label: clients
            ? 'Nom du client'
            : mode == AccountMode.creator
            ? 'Nom de créateur ou de la chaîne'
            : 'Nom de l’activité',
        controller: _name,
        required: true,
        maxLength: workspaceNameMax,
        textInputAction: TextInputAction.next,
        error: _errors['name'],
      ),
      if (clients) ...[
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
      StButton(
        label: clients ? 'Ajouter le client' : 'Créer mon espace',
        expand: true,
        loading: _busy,
        onPressed: _submit,
      ),
      const SizedBox(height: 8),
      StButton(
        label: 'Retour',
        variant: StButtonVariant.ghost,
        expand: true,
        onPressed: _busy ? null : () => setState(() => _spaceStep = false),
      ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final mode = _mode;
    final name = widget.profile.displayName;
    final title = !_spaceStep || mode == null
        ? (name == null || name.isEmpty ? 'Bienvenue' : 'Bienvenue $name')
        : _forClients(mode)
        ? 'Votre premier client'
        : 'Votre espace';
    return AuthScaffold(
      title: title,
      intro: 'Étape ${_spaceStep ? 2 : 1} sur 2',
      footer: [
        TextButton(onPressed: () => ref.read(servicesProvider).auth.signOut(), child: const Text('Se déconnecter')),
      ],
      children: !_spaceStep || mode == null ? _modeStep(theme) : _spaceStepWidgets(theme, mode),
    );
  }
}

/// L'application n'est accessible qu'une fois le mode choisi et le premier espace créé.
class OnboardingGate extends ConsumerWidget {
  const OnboardingGate({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(profileProvider);
    return switch (profile) {
      AsyncValue(:final value?) when value.accountMode == null => OnboardingScreen(profile: value),
      AsyncValue(hasValue: true) => child,
      AsyncValue(hasError: true) => Scaffold(
        body: SafeArea(
          child: StErrorState(
            title: 'Compte indisponible',
            message: dataErrorMessage(profile.error),
            onRetry: () => ref.invalidate(profileProvider),
          ),
        ),
      ),
      _ => const Scaffold(body: StLoadingState(label: 'Ouverture de votre compte…')),
    };
  }
}
