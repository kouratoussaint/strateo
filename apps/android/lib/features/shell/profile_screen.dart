import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../app/services.dart';
import '../../app/theme_controller.dart';
import '../../data/profiles.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';
import '../account/comfort_settings.dart';
import '../account/data_section.dart';
import '../brand/logo_picker.dart';

/// Profil et paramètres du compte.
class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final user = ref.watch(authProvider.select((s) => s.user));
    final profile = ref.watch(profileProvider);
    final mode = ref.watch(themeModeProvider);

    Widget section(String title, List<Widget> children) => Card(
      child: Padding(
        padding: const EdgeInsets.all(StSpace.cardPadding),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(header: true, child: Text(title, style: theme.textTheme.titleLarge)),
            const SizedBox(height: 12),
            ...children,
          ],
        ),
      ),
    );

    return ListView(
      padding: const EdgeInsets.all(StSpace.screenMargin),
      children: [
        Row(
          children: [
            const StIconTile(icon: LucideIcons.userRound, tone: StHue.violet, size: StTileSize.lg),
            const SizedBox(width: 12),
            Expanded(
              child: Semantics(header: true, child: Text('Profil', style: theme.textTheme.headlineLarge)),
            ),
          ],
        ),
        const SizedBox(height: 16),
        section('Informations', [
          Text('Adresse e-mail', style: theme.textTheme.bodyMedium),
          Text(user?.email ?? 'Non renseignée', style: theme.textTheme.bodyLarge),
          if (profile.value?.accountMode case final AccountMode mode) ...[
            const SizedBox(height: 12),
            Text('Mode d’utilisation', style: theme.textTheme.bodyMedium),
            Text(accountModeLabels[mode]!, style: theme.textTheme.bodyLarge),
          ],
          const SizedBox(height: 16),
          if (profile.isLoading) const StSkeleton(height: 56),
          if (profile.hasError)
            StErrorState(
              title: 'Profil indisponible',
              message: dataErrorMessage(profile.error),
              onRetry: () => ref.invalidate(profileProvider),
            ),
          if (profile.value case final Profile p) _DisplayNameForm(key: ValueKey(p.id), initial: p.displayName ?? ''),
        ]),
        const SizedBox(height: 16),
        section('Logo de vos rapports', [
          Text(
            'Votre logo (agence, activité de SMM ou de conseil) figure en haut des rapports PDF que vous préparez. Il '
            'n’est visible que de vous et des destinataires de vos rapports.',
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: 12),
          switch (ref.watch(myLogoProvider)) {
            AsyncValue(:final value, hasValue: true) => LogoPicker(
              chooseLabel: 'Choisir votre logo',
              semanticLabel: 'Votre logo',
              logo: value,
              editable: true,
              onChange: (logo) async {
                final userId = user?.id;
                if (userId == null) return;
                await ref.read(servicesProvider).brand.setMyLogo(userId, logo);
                ref.invalidate(myLogoProvider);
                await ref.read(myLogoProvider.future);
              },
            ),
            final AsyncValue<Object?> v when v.hasError => StErrorState(
              title: 'Logo indisponible',
              message: dataErrorMessage(v.error),
              onRetry: () => ref.invalidate(myLogoProvider),
            ),
            _ => const StSkeleton(height: 56),
          },
        ]),
        const SizedBox(height: 16),
        section('Affichage et sons', [
          Text("Thème d'affichage", style: theme.textTheme.bodyMedium),
          const SizedBox(height: 8),
          SegmentedButton<ThemeMode>(
            showSelectedIcon: false,
            segments: const [
              ButtonSegment(value: ThemeMode.light, label: Text('Clair'), icon: Icon(LucideIcons.sun)),
              ButtonSegment(value: ThemeMode.dark, label: Text('Sombre'), icon: Icon(LucideIcons.moon)),
              ButtonSegment(value: ThemeMode.system, label: Text('Système'), icon: Icon(LucideIcons.monitor)),
            ],
            selected: {mode},
            onSelectionChanged: (s) => ref.read(themeModeProvider.notifier).set(s.first),
          ),
          const SizedBox(height: 16),
          const ComfortSettings(),
        ]),
        const SizedBox(height: 16),
        section('Aide', [
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
              onPressed: () => context.push('/aide'),
              child: const Text('Fonctionnement de Stratéo : audit, score, conseils'),
            ),
          ),
        ]),
        const SizedBox(height: 16),
        section('Confidentialité', [
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
              onPressed: () => context.push('/confidentialite'),
              child: const Text('Règles de confidentialité et d’utilisation'),
            ),
          ),
        ]),
        const SizedBox(height: 16),
        section('Vos données', [const ExportData()]),
        const SizedBox(height: 16),
        section('Supprimer mon compte', [const DeleteAccount()]),
        const SizedBox(height: 16),
        section('Session', [
          Align(
            alignment: Alignment.centerLeft,
            child: StButton(
              label: 'Se déconnecter',
              icon: LucideIcons.logOut,
              variant: StButtonVariant.secondary,
              onPressed: () => ref.read(servicesProvider).auth.signOut(),
            ),
          ),
        ]),
      ],
    );
  }
}

class _DisplayNameForm extends ConsumerStatefulWidget {
  const _DisplayNameForm({super.key, required this.initial});

  final String initial;

  @override
  ConsumerState<_DisplayNameForm> createState() => _DisplayNameFormState();
}

class _DisplayNameFormState extends ConsumerState<_DisplayNameForm> {
  late final _controller = TextEditingController(text: widget.initial);
  late String _saved = widget.initial;
  String? _fieldError;
  Object? _error;
  bool _busy = false;
  bool _success = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final value = _controller.text.trim();
    if (value.isEmpty) return setState(() => _fieldError = 'Le nom affiché ne peut pas être vide.');
    if (value.runes.length > displayNameMax) {
      return setState(() => _fieldError = '$displayNameMax caractères au maximum.');
    }
    final userId = ref.read(authProvider).user?.id;
    if (userId == null) return;
    setState(() {
      _fieldError = null;
      _error = null;
      _success = false;
      _busy = true;
    });
    try {
      await ref.read(servicesProvider).profiles.updateDisplayName(userId, value);
      ref.invalidate(profileProvider);
      if (!mounted) return;
      setState(() {
        _saved = value;
        _success = true;
      });
    } on Object catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        StTextField(
          label: 'Nom affiché',
          controller: _controller,
          maxLength: displayNameMax,
          autofillHints: const [AutofillHints.name],
          error: _fieldError,
          onChanged: (_) => setState(() {
            _success = false;
            _error = null;
          }),
        ),
        if (_success) ...[const SizedBox(height: 12), const StAlert(tone: StTone.success, title: 'Nom enregistré')],
        if (_error != null) ...[
          const SizedBox(height: 12),
          StAlert(tone: StTone.danger, title: 'Enregistrement impossible', message: dataErrorMessage(_error)),
        ],
        const SizedBox(height: 12),
        Align(
          alignment: Alignment.centerLeft,
          child: StButton(
            label: 'Enregistrer',
            variant: StButtonVariant.secondary,
            loading: _busy,
            onPressed: _controller.text.trim() == _saved.trim() ? null : _submit,
          ),
        ),
      ],
    );
  }
}
