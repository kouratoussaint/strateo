import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../app/services.dart';
import '../../data/profiles.dart';
import '../../data/workspaces.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';
import '../auth/auth_scaffold.dart';
import '../workspaces/space_form.dart';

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

  Object? _error;
  bool _busy = false;

  Future<void> _create(AccountMode mode, SetupWorkspaceInput input) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    final services = ref.read(servicesProvider);
    try {
      // L'espace d'abord : en cas d'échec, la nouvelle tentative réutilise le même identifiant.
      await services.workspaces.setup(input);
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
    final clients = _forClients(mode);
    return [
      Text(
        clients
            ? 'Ajoutez votre premier client. Chaque client dispose d’un espace isolé ; vous pourrez en ajouter d’autres ensuite.'
            : 'Créez l’espace de votre activité. Ces informations servent à adapter les audits et les recommandations.',
        style: theme.textTheme.bodyMedium,
      ),
      formGap,
      SpaceForm(
        clients: clients,
        ownType: mode == AccountMode.creator ? WorkspaceType.creator : WorkspaceType.business,
        nameLabel: clients
            ? 'Nom du client'
            : mode == AccountMode.creator
            ? 'Nom de créateur ou de la chaîne'
            : 'Nom de l’activité',
        submitLabel: clients ? 'Ajouter le client' : 'Créer mon espace',
        busy: _busy,
        error: _error,
        onSubmit: (input) => _create(mode, input),
        secondary: StButton(
          label: 'Retour',
          variant: StButtonVariant.ghost,
          expand: true,
          onPressed: _busy ? null : () => setState(() => _spaceStep = false),
        ),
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
