import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../app/services.dart';
import '../../auth/auth_types.dart';
import '../../auth/messages.dart';
import '../../auth/password.dart';
import '../../design/components.dart';
import 'auth_scaffold.dart';
import 'password_checklist.dart';

/// Après ouverture du lien de réinitialisation : choix du nouveau mot de passe.
class NewPasswordScreen extends ConsumerStatefulWidget {
  const NewPasswordScreen({super.key});

  @override
  ConsumerState<NewPasswordScreen> createState() => _NewPasswordScreenState();
}

class _NewPasswordScreenState extends ConsumerState<NewPasswordScreen> {
  final _password = TextEditingController();
  final _confirm = TextEditingController();
  Map<String, String> _errors = const {};
  AuthErrorKind? _error;
  bool _busy = false;

  @override
  void dispose() {
    _password.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final errors = <String, String>{
      if (!isPasswordAcceptable(_password.text))
        'password': 'Le mot de passe ne respecte pas encore toutes les règles ci-dessous.',
      if (_confirm.text != _password.text) 'confirm': 'Les deux mots de passe ne sont pas identiques.',
    };
    setState(() {
      _errors = errors;
      _error = null;
    });
    if (errors.isNotEmpty) return;
    setState(() => _busy = true);
    final services = ref.read(servicesProvider);
    final result = await services.auth.updatePassword(_password.text);
    if (!mounted) return;
    if (!result.ok) {
      setState(() {
        _busy = false;
        _error = result.error;
      });
      return;
    }
    ref.read(authProvider.notifier).recoveryDone();
    await services.auth.signOut();
    if (mounted) context.go('/connexion?motdepasse=modifie');
  }

  @override
  Widget build(BuildContext context) {
    return AuthScaffold(
      title: 'Nouveau mot de passe',
      intro: 'Choisissez un mot de passe que vous n’utilisez pas ailleurs.',
      children: [
        if (_error != null) ...[
          StAlert(tone: StTone.danger, title: 'Modification impossible', message: authErrorMessages[_error]),
          formGap,
        ],
        StTextField(
          label: 'Nouveau mot de passe',
          controller: _password,
          required: true,
          obscureText: true,
          autofillHints: const [AutofillHints.newPassword],
          textInputAction: TextInputAction.next,
          error: _errors['password'],
          onChanged: (_) => setState(() {}),
        ),
        const SizedBox(height: 8),
        PasswordChecklist(password: _password.text),
        formGap,
        StTextField(
          label: 'Confirmer le nouveau mot de passe',
          controller: _confirm,
          required: true,
          obscureText: true,
          autofillHints: const [AutofillHints.newPassword],
          textInputAction: TextInputAction.done,
          error: _errors['confirm'],
        ),
        const SizedBox(height: 24),
        StButton(label: 'Enregistrer le mot de passe', expand: true, loading: _busy, onPressed: _submit),
      ],
    );
  }
}
