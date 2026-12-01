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

class SignInScreen extends ConsumerStatefulWidget {
  const SignInScreen({super.key, this.passwordChanged = false});

  /// Arrivée après un changement de mot de passe réussi.
  final bool passwordChanged;

  @override
  ConsumerState<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends ConsumerState<SignInScreen> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  String? _emailError;
  AuthErrorKind? _error;
  bool _busy = false;
  bool _resent = false;
  bool _resending = false;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() => _error = null);
    if (!isPlausibleEmail(_email.text)) {
      setState(() => _emailError = 'Saisissez une adresse e-mail valide, par exemple nom@domaine.com.');
      return;
    }
    if (_password.text.isEmpty) return;
    setState(() {
      _emailError = null;
      _busy = true;
    });
    final result = await ref.read(servicesProvider).auth.signIn(_email.text, _password.text);
    if (!mounted) return;
    // En cas de succès, la session change et le routeur redirige de lui-même.
    setState(() {
      _busy = false;
      _error = result.error;
    });
  }

  Future<void> _resend() async {
    setState(() => _resending = true);
    final result = await ref.read(servicesProvider).auth.resendConfirmation(_email.text);
    if (!mounted) return;
    setState(() {
      _resending = false;
      _resent = true;
      if (!result.ok && result.error != AuthErrorKind.unknown) _error = result.error;
    });
  }

  @override
  Widget build(BuildContext context) {
    final linkError = ref.watch(authProvider.select((s) => s.linkError));
    return AuthScaffold(
      title: 'Connexion',
      intro: 'Accédez à vos audits, recommandations et plans d’action.',
      footer: [
        TextButton(onPressed: () => context.push('/mot-de-passe-oublie'), child: const Text('Mot de passe oublié ?')),
        TextButton(onPressed: () => context.push('/inscription'), child: const Text('Créer un compte')),
      ],
      children: [
        if (widget.passwordChanged) ...[
          const StAlert(
            tone: StTone.success,
            title: 'Mot de passe modifié',
            message: 'Connectez-vous avec votre nouveau mot de passe.',
          ),
          formGap,
        ],
        if (linkError != null) ...[
          StAlert(
            tone: StTone.danger,
            title: 'Lien inutilisable',
            message: authErrorMessages[linkError],
            action: TextButton(
              onPressed: () => ref.read(authProvider.notifier).clearLinkError(),
              child: const Text('Fermer'),
            ),
          ),
          formGap,
        ],
        if (_error != null) ...[
          StAlert(
            tone: StTone.danger,
            title: 'Connexion impossible',
            message: authErrorMessages[_error],
            action: _error == AuthErrorKind.emailNotConfirmed
                ? StButton(
                    label: _resent ? 'E-mail renvoyé' : 'Renvoyer l’e-mail de confirmation',
                    variant: StButtonVariant.secondary,
                    loading: _resending,
                    onPressed: _resent ? null : _resend,
                  )
                : null,
          ),
          formGap,
        ],
        StTextField(
          label: 'Adresse e-mail',
          controller: _email,
          required: true,
          keyboardType: TextInputType.emailAddress,
          autofillHints: const [AutofillHints.email],
          textInputAction: TextInputAction.next,
          error: _emailError,
        ),
        formGap,
        StTextField(
          label: 'Mot de passe',
          controller: _password,
          required: true,
          obscureText: true,
          autofillHints: const [AutofillHints.password],
          textInputAction: TextInputAction.done,
          onSubmitted: (_) => _submit(),
        ),
        const SizedBox(height: 24),
        StButton(label: 'Se connecter', expand: true, loading: _busy, onPressed: _submit),
      ],
    );
  }
}
