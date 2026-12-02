import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../app/feedback.dart';
import '../../app/services.dart';
import '../../data/account.dart';
import '../../data/export.dart';
import '../../data/profiles.dart';
import '../../design/components.dart';

/// Export de toutes les données du compte (fichier JSON enregistré où l'utilisateur le choisit), parité Web.
class ExportData extends ConsumerStatefulWidget {
  const ExportData({super.key});

  @override
  ConsumerState<ExportData> createState() => _ExportDataState();
}

class _ExportDataState extends ConsumerState<ExportData> {
  bool _busy = false;
  String? _saved;
  Object? _error;

  Future<void> _export() async {
    final user = ref.read(authProvider).user;
    if (user == null) return;
    setState(() {
      _busy = true;
      _error = null;
      _saved = null;
    });
    try {
      final services = ref.read(servicesProvider);
      final now = DateTime.now();
      final data = await collectExport(services, user, now);
      final name = exportFileName(now);
      final saved = await services.fileSource.save(name, exportBytes(data), 'application/json');
      if (saved) ref.read(feedbackProvider).success();
      if (mounted && saved) setState(() => _saved = name);
    } on Object catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const Text(
        'Téléchargez toutes les données de votre compte (espaces, fiches, audits, preuves, plans d’action) dans un '
        'fichier JSON lisible par d’autres outils.',
      ),
      const SizedBox(height: 12),
      Align(
        alignment: Alignment.centerLeft,
        child: StButton(
          label: 'Exporter mes données',
          icon: LucideIcons.download,
          variant: StButtonVariant.secondary,
          loading: _busy,
          onPressed: _export,
        ),
      ),
      if (_saved != null)
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Semantics(liveRegion: true, child: Text('Fichier enregistré : $_saved')),
        ),
      if (_error != null) ...[
        const SizedBox(height: 8),
        StAlert(title: 'Export impossible', message: dataErrorMessage(_error), tone: StTone.danger),
      ],
    ],
  );
}

/// Suppression définitive du compte (confirmation « SUPPRIMER », vérifiée aussi par le serveur), puis déconnexion.
class DeleteAccount extends ConsumerStatefulWidget {
  const DeleteAccount({super.key});

  @override
  ConsumerState<DeleteAccount> createState() => _DeleteAccountState();
}

class _DeleteAccountState extends ConsumerState<DeleteAccount> {
  final _controller = TextEditingController();
  bool _busy = false;
  Object? _error;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _delete() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    final services = ref.read(servicesProvider);
    try {
      await services.account.deleteAccount(_controller.text.trim());
      // Le compte n'existe plus : fermeture de la session sur cet appareil.
      await services.auth.signOut();
    } on Object catch (e) {
      if (mounted) {
        setState(() {
          _error = e;
          _busy = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const StAlert(
        title: 'Action définitive',
        message:
            'Vos espaces (et ceux de vos clients que vous gérez), leurs audits, plans et fichiers, ainsi que votre profil '
            'seront supprimés. Vos accès aux espaces d’autres personnes seront retirés. Exportez vos données avant si vous '
            'souhaitez les garder.',
        tone: StTone.warning,
      ),
      const SizedBox(height: 12),
      StTextField(
        label: 'Saisissez $deleteAccountConfirmation pour confirmer',
        controller: _controller,
        onChanged: (_) => setState(() {}),
      ),
      if (_error != null) ...[
        const SizedBox(height: 8),
        StAlert(title: 'Suppression impossible', message: dataErrorMessage(_error), tone: StTone.danger),
      ],
      const SizedBox(height: 12),
      Align(
        alignment: Alignment.centerLeft,
        child: StButton(
          label: 'Supprimer définitivement mon compte',
          icon: LucideIcons.trash2,
          variant: StButtonVariant.danger,
          loading: _busy,
          onPressed: _controller.text.trim() == deleteAccountConfirmation ? _delete : null,
        ),
      ),
    ],
  );
}
