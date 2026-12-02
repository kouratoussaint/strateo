import 'dart:convert';

/// Politique de mot de passe identique au serveur (`supabase/config.jsonc`) et au Web (parité).
const passwordMinLength = 10;
const passwordMaxBytes = 72;

class PasswordRule {
  const PasswordRule(this.id, this.label, {required this.ok});

  final String id;
  final String label;
  final bool ok;
}

List<PasswordRule> passwordRules(String password) => [
  PasswordRule('length', 'Au moins $passwordMinLength caractères', ok: password.runes.length >= passwordMinLength),
  PasswordRule('lower', 'Une lettre minuscule', ok: RegExp('[a-z]').hasMatch(password)),
  PasswordRule('upper', 'Une lettre majuscule', ok: RegExp('[A-Z]').hasMatch(password)),
  PasswordRule('digit', 'Un chiffre', ok: RegExp('[0-9]').hasMatch(password)),
  PasswordRule('max', '$passwordMaxBytes octets au maximum', ok: utf8.encode(password).length <= passwordMaxBytes),
];

bool isPasswordAcceptable(String password) => passwordRules(password).every((r) => r.ok);

bool isPlausibleEmail(String email) {
  final e = email.trim();
  return e.length <= 254 && RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(e);
}
