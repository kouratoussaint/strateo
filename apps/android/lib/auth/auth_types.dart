/// Utilisateur connecté, réduit à ce dont l'interface a besoin (aucun jeton exposé).
class AuthUser {
  const AuthUser({required this.id, this.email});

  final String id;
  final String? email;

  @override
  bool operator ==(Object other) => other is AuthUser && other.id == id && other.email == email;

  @override
  int get hashCode => Object.hash(id, email);
}

/// Erreurs d'authentification en catégories stables (ADR-0017) ; jamais de code technique affiché.
enum AuthErrorKind {
  invalidCredentials,
  emailNotConfirmed,
  weakPassword,
  samePassword,
  invalidEmail,
  emailNotAuthorized,
  rateLimited,
  linkInvalid,
  linkOtherDevice,
  reauthentication,
  signupDisabled,
  network,
  unknown,
}

/// Résultat d'une opération : succès ou catégorie d'erreur.
class AuthOutcome {
  const AuthOutcome.success() : error = null;
  const AuthOutcome.failure(AuthErrorKind this.error);

  final AuthErrorKind? error;
  bool get ok => error == null;
}

/// Changement de session : utilisateur courant, arrivée par un lien de réinitialisation, erreur de lien.
class AuthEvent {
  const AuthEvent({this.user, this.passwordRecovery = false, this.linkError});

  final AuthUser? user;
  final bool passwordRecovery;
  final AuthErrorKind? linkError;
}

/// Accès à l'authentification, indépendant du fournisseur (implémentation Supabase et double de test).
abstract interface class AuthGateway {
  AuthUser? get currentUser;
  Stream<AuthEvent> get events;
  Future<AuthOutcome> signIn(String email, String password);
  Future<AuthOutcome> signUp({required String email, required String password, required String displayName});
  Future<AuthOutcome> resendConfirmation(String email);
  Future<AuthOutcome> requestPasswordReset(String email);
  Future<AuthOutcome> updatePassword(String password);
  Future<void> signOut();
}
