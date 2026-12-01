import 'dart:convert';

/// Configuration publique du client Supabase (ADR-0002, ADR-0008, ADR-0017) : URL du projet et clé
/// « publishable ». Toute clé secrète est refusée avant la création du client (parité avec le Web).
class SupabasePublicConfig {
  const SupabasePublicConfig({required this.url, required this.publishableKey});

  final String url;
  final String publishableKey;
}

enum ConfigProblem { missing, invalidUrl, secretKey, invalidKey }

sealed class ConfigCheck {
  const ConfigCheck();
}

class ConfigOk extends ConfigCheck {
  const ConfigOk(this.config);
  final SupabasePublicConfig config;
}

class ConfigError extends ConfigCheck {
  const ConfigError(this.problem);
  final ConfigProblem problem;
}

const _localHosts = {'127.0.0.1', 'localhost', '::1', '10.0.2.2'};

String? _jwtRole(String token) {
  final parts = token.split('.');
  if (parts.length != 3) return null;
  try {
    final payload = jsonDecode(utf8.decode(base64Url.decode(base64Url.normalize(parts[1]))));
    if (payload is Map<String, Object?> && payload['role'] is String) return payload['role']! as String;
  } on FormatException {
    return null;
  }
  return null;
}

ConfigCheck checkSupabaseConfig(String? url, String? key) {
  if (url == null || key == null || url.trim().isEmpty || key.trim().isEmpty) {
    return const ConfigError(ConfigProblem.missing);
  }
  final k = key.trim();
  if (k.startsWith('sb_secret_')) return const ConfigError(ConfigProblem.secretKey);
  final uri = Uri.tryParse(url.trim());
  if (uri == null || !uri.hasScheme || uri.host.isEmpty) return const ConfigError(ConfigProblem.invalidUrl);
  final local = _localHosts.contains(uri.host);
  final schemeOk = uri.scheme == 'https' || (uri.scheme == 'http' && local);
  if (!schemeOk || uri.userInfo.isNotEmpty || uri.hasQuery || uri.hasFragment) {
    return const ConfigError(ConfigProblem.invalidUrl);
  }
  if (uri.path.isNotEmpty && uri.path != '/') return const ConfigError(ConfigProblem.invalidUrl);

  if (k.startsWith('sb_publishable_')) {
    if (!RegExp(r'^sb_publishable_[A-Za-z0-9_-]{8,}$').hasMatch(k)) return const ConfigError(ConfigProblem.invalidKey);
  } else {
    final role = _jwtRole(k);
    if (role == 'service_role') return const ConfigError(ConfigProblem.secretKey);
    if (role != 'anon') return const ConfigError(ConfigProblem.invalidKey);
  }
  return ConfigOk(SupabasePublicConfig(url: uri.origin, publishableKey: k));
}

const configProblemMessages = {
  ConfigProblem.missing: "L'adresse du projet Supabase et la clé publique ne sont pas configurées pour ce build.",
  ConfigProblem.invalidUrl: "L'adresse du projet Supabase est invalide (HTTPS obligatoire, sans chemin ni paramètre).",
  ConfigProblem.secretKey:
      'Une clé secrète a été fournie au client : elle est refusée. Seule la clé « publishable » est autorisée.',
  ConfigProblem.invalidKey: 'La clé publique Supabase est invalide.',
};

/// Valeurs fournies au build : `--dart-define=SUPABASE_URL=…` ou
/// `--dart-define-from-file=../../config/supabase.public.json` (clés `url` et `publishableKey`).
ConfigCheck configFromEnvironment() {
  const url = String.fromEnvironment('SUPABASE_URL', defaultValue: String.fromEnvironment('url'));
  const key = String.fromEnvironment(
    'SUPABASE_PUBLISHABLE_KEY',
    defaultValue: String.fromEnvironment('publishableKey'),
  );
  return checkSupabaseConfig(url, key);
}
