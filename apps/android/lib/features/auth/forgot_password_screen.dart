import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/services.dart';
import '../../auth/auth_types.dart';
import '../../auth/messages.dart';
import '../../auth/password.dart';
import '../../design/components.dart';
import 'auth_scaffold.dart';

class ForgotPasswordScreen extends ConsumerStatefulWidget {
  const ForgotPasswordScreen({super.key});

  @override
  ConsumerState<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends ConsumerState<ForgotPasswordScreen> {
  final _email = TextEditingController();
  String? _emailError;
  AuthErrorKind? _error;
  bool _busy = false;
  bool _sent = false;

  @override
  void dispose() {
    _email.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() => _error = null);
    if (!isPlausibleEmail(_email.text)) {
      setState(() => _emailError = 'Saisissez une adresse e-mail valide, par exemple nom@domaine.com.');
      return;
    }
    setState(() {
      _emailError = null;
      _busy = true;
    });
    final result = await ref.read(servicesProvider).auth.requestPasswordReset(_email.text);
    if (!mounted) return;
    setState(() {
      _busy = false;
      _sent = result.ok;
      _error = result.error;
    });
  }

  @override
  Widget build(BuildContext context) {
    return AuthScaffold(
      title: 'Mot de passe oublié',
      intro: 'Indiquez l’adresse de votre compte : vous recevrez un lien pour choisir un nouveau mot de passe.',
      footer: [TextButton(onPressed: () => context.go('/connexion'), child: const Text('Retour à la connexion'))],
      children: _sent
          ? const [
              StAlert(
                tone: StTone.success,
                title: 'Demande enregistrée',
                message:
                    'Si un compte existe pour cette adresse, un e-mail vient d’être envoyé. Ouvrez le lien sur cet '
                    'appareil ; il n’est valable qu’une fois.',
              ),
            ]
          : [
              if (_error != null) ...[
                StAlert(tone: StTone.danger, title: 'Envoi impossible', message: authErrorMessages[_error]),
                formGap,
              ],
              StTextField(
                label: 'Adresse e-mail',
                controller: _email,
                required: true,
                keyboardType: TextInputType.emailAddress,
                autofillHints: const [AutofillHints.email],
                textInputAction: TextInputAction.done,
                onSubmitted: (_) => _submit(),
                error: _emailError,
              ),
              const SizedBox(height: 24),
              StButton(label: 'Envoyer le lien', expand: true, loading: _busy, onPressed: _submit),
            ],
    );
  }
}
