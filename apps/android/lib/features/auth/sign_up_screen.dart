import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/services.dart';
import '../../auth/auth_types.dart';
import '../../auth/messages.dart';
import '../../auth/password.dart';
import '../../data/profiles.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';
import 'auth_scaffold.dart';
import 'password_checklist.dart';

class SignUpScreen extends ConsumerStatefulWidget {
  const SignUpScreen({super.key});

  @override
  ConsumerState<SignUpScreen> createState() => _SignUpScreenState();
}

class _SignUpScreenState extends ConsumerState<SignUpScreen> {
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _confirm = TextEditingController();
  bool _terms = false;
  Map<String, String> _errors = const {};
  AuthErrorKind? _error;
  bool _busy = false;
  String? _sentTo;

  @override
  void dispose() {
    for (final c in [_name, _email, _password, _confirm]) {
      c.dispose();
    }
    super.dispose();
  }

  Map<String, String> _validate() {
    final e = <String, String>{};
    final name = _name.text.trim();
    if (name.isEmpty) {
      e['name'] = 'Indiquez votre nom ou celui de votre activité.';
    } else if (name.runes.length > displayNameMax) {
      e['name'] = '$displayNameMax caractères au maximum.';
    }
    if (!isPlausibleEmail(_email.text)) {
      e['email'] = 'Saisissez une adresse e-mail valide, par exemple nom@domaine.com.';
    }
    if (!isPasswordAcceptable(_password.text)) {
      e['password'] = 'Le mot de passe ne respecte pas encore toutes les règles ci-dessous.';
    }
    if (_confirm.text != _password.text) e['confirm'] = 'Les deux mots de passe ne sont pas identiques.';
    if (!_terms) e['terms'] = 'Vous devez accepter les conditions pour créer un compte.';
    return e;
  }

  Future<void> _submit() async {
    final errors = _validate();
    setState(() {
      _error = null;
      _errors = errors;
    });
    if (errors.isNotEmpty) return;
    setState(() => _busy = true);
    final result = await ref
        .read(servicesProvider)
        .auth
        .signUp(email: _email.text, password: _password.text, displayName: _name.text);
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (result.ok) {
        _sentTo = _email.text.trim();
      } else {
        _error = result.error;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    if (_sentTo != null) {
      return AuthScaffold(
        title: 'Vérifiez votre boîte de réception',
        footer: [TextButton(onPressed: () => context.go('/connexion'), child: const Text('Retour à la connexion'))],
        children: [
          StAlert(
            tone: StTone.success,
            title: 'Demande enregistrée',
            message:
                'Si l’adresse $_sentTo peut être utilisée, un e-mail de confirmation vient d’y être envoyé. Ouvrez le '
                'lien qu’il contient sur cet appareil pour activer votre compte. Pensez à regarder dans les courriers '
                'indésirables.',
          ),
        ],
      );
    }
    final theme = Theme.of(context);
    return AuthScaffold(
      title: 'Créer un compte',
      intro: 'Gratuit pendant la phase de test. Aucun mot de passe de réseau social ne vous sera demandé.',
      footer: [
        TextButton(onPressed: () => context.go('/connexion'), child: const Text('Déjà un compte ? Se connecter')),
      ],
      children: [
        if (_error != null) ...[
          StAlert(tone: StTone.danger, title: 'Inscription impossible', message: authErrorMessages[_error]),
          formGap,
        ],
        StTextField(
          label: 'Nom affiché',
          controller: _name,
          required: true,
          maxLength: displayNameMax,
          autofillHints: const [AutofillHints.name],
          textInputAction: TextInputAction.next,
          help: 'Votre nom ou celui de votre activité.',
          error: _errors['name'],
        ),
        formGap,
        StTextField(
          label: 'Adresse e-mail',
          controller: _email,
          required: true,
          keyboardType: TextInputType.emailAddress,
          autofillHints: const [AutofillHints.email],
          textInputAction: TextInputAction.next,
          error: _errors['email'],
        ),
        formGap,
        StTextField(
          label: 'Mot de passe',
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
          label: 'Confirmer le mot de passe',
          controller: _confirm,
          required: true,
          obscureText: true,
          autofillHints: const [AutofillHints.newPassword],
          textInputAction: TextInputAction.done,
          error: _errors['confirm'],
        ),
        formGap,
        CheckboxListTile(
          value: _terms,
          onChanged: (v) => setState(() => _terms = v ?? false),
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          title: const Text('J’accepte les règles de confidentialité et d’utilisation.'),
          subtitle: _errors['terms'] == null
              ? null
              : Text(
                  _errors['terms']!,
                  style: TextStyle(color: theme.brightness == Brightness.dark ? StDark.errorText : StLight.errorText),
                ),
        ),
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton(
            onPressed: () => context.push('/confidentialite'),
            child: const Text('Lire les règles de confidentialité'),
          ),
        ),
        const SizedBox(height: 16),
        StButton(label: 'Créer mon compte', expand: true, loading: _busy, onPressed: _submit),
      ],
    );
  }
}
