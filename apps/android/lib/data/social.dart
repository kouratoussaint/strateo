/// Réseaux pris en charge (table social_accounts) et domaines officiels (miroir de apps/web/src/data/social.ts).
enum Platform {
  facebook('Facebook', ['facebook.com', 'fb.com']),
  instagram('Instagram', ['instagram.com']),
  tiktok('TikTok', ['tiktok.com']),
  linkedin('LinkedIn', ['linkedin.com']),
  youtube('YouTube', ['youtube.com', 'youtu.be']);

  const Platform(this.label, this.domains);

  /// Valeur enregistrée en base (contrainte social_accounts.platform).
  final String label;
  final List<String> domains;

  static Platform? fromLabel(String? label) => Platform.values.where((p) => p.label == label).firstOrNull;
}

const profileUrlMax = 500;
const handleMax = 100;

enum ProfileUrlProblem { invalid, https, domain, tooLong, noPath }

const profileUrlMessages = {
  ProfileUrlProblem.invalid:
      'Adresse invalide. Copiez l’adresse complète du profil, par exemple https://www.instagram.com/votre.compte.',
  ProfileUrlProblem.https: 'L’adresse doit commencer par https://.',
  ProfileUrlProblem.domain: 'Cette adresse n’appartient pas au réseau choisi.',
  ProfileUrlProblem.tooLong: 'Adresse trop longue ($profileUrlMax caractères au maximum).',
  ProfileUrlProblem.noPath: 'Indiquez l’adresse du profil lui-même, pas seulement celle du réseau.',
};

/// Adresse nettoyée, ou problème. Elle est seulement enregistrée, jamais consultée par le serveur (ADR-0020).
({String? url, ProfileUrlProblem? problem}) checkProfileUrl(Platform platform, String raw) {
  final uri = Uri.tryParse(raw.trim());
  if (uri == null || !uri.hasScheme || uri.host.isEmpty) return (url: null, problem: ProfileUrlProblem.invalid);
  if (uri.scheme != 'https') return (url: null, problem: ProfileUrlProblem.https);
  if (uri.userInfo.isNotEmpty || uri.hasPort) return (url: null, problem: ProfileUrlProblem.invalid);
  final host = uri.host.toLowerCase();
  if (!platform.domains.any((d) => host == d || host.endsWith('.$d'))) {
    return (url: null, problem: ProfileUrlProblem.domain);
  }
  final path = uri.path.replaceAll(RegExp(r'/+$'), '');
  if (path.isEmpty) return (url: null, problem: ProfileUrlProblem.noPath);
  final clean = 'https://$host$path';
  if (clean.length > profileUrlMax) return (url: null, problem: ProfileUrlProblem.tooLong);
  return (url: clean, problem: null);
}

/// Nom du compte déduit de l'adresse seulement quand c'est sans ambiguïté.
String? handleFromUrl(Platform platform, String url) {
  final segments = Uri.parse(url).pathSegments.where((s) => s.isNotEmpty).toList();
  if (segments.isEmpty) return null;
  final first = segments.first;
  String cut(String s) => s.length > handleMax ? s.substring(0, handleMax) : s;
  return switch (platform) {
    Platform.tiktok || Platform.youtube => first.startsWith('@') ? cut(first) : null,
    Platform.instagram => cut('@$first'),
    _ => null,
  };
}
