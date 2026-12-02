import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../features/notifications/notifications_screen.dart';
import '../features/advice/advice_screen.dart';
import '../features/audits/audit_screen.dart';
import '../features/audits/audits_screen.dart';
import '../features/audits/new_audit_screen.dart';
import '../features/auth/forgot_password_screen.dart';
import '../features/clients/clients_screen.dart';
import '../features/auth/new_password_screen.dart';
import '../features/auth/sign_in_screen.dart';
import '../features/auth/sign_up_screen.dart';
import '../features/design_system/design_system_screen.dart';
import '../features/help/help_screen.dart';
import '../features/legal/privacy_screen.dart';
import '../features/onboarding/onboarding_screen.dart';
import '../features/tools/tools_screen.dart';
import '../features/shell/app_shell.dart';
import '../features/shell/home_screen.dart';
import '../features/shell/profile_screen.dart';
import '../features/workspaces/workspace_screen.dart';
import 'auth_controller.dart';

/// Pages réservées aux visiteurs non connectés.
const _publicOnly = {'/connexion', '/inscription', '/mot-de-passe-oublie'};

/// Pages accessibles avec ou sans session.
const _open = {'/confidentialite', '/design-system'};

/// Règle de navigation selon la session (fonction pure, testée séparément).
String? authRedirect(AuthState auth, String location) {
  if (auth.signedIn && auth.passwordRecovery) {
    return location == '/nouveau-mot-de-passe' ? null : '/nouveau-mot-de-passe';
  }
  if (_open.contains(location)) return null;
  if (!auth.signedIn) return _publicOnly.contains(location) ? null : '/connexion';
  if (_publicOnly.contains(location) || location == '/nouveau-mot-de-passe') return '/';
  return null;
}

/// Prévient le routeur à chaque changement de session.
class _AuthRefresh extends ChangeNotifier {
  void ping() => notifyListeners();
}

final routerProvider = Provider<GoRouter>((ref) {
  final refresh = _AuthRefresh();
  ref.listen(authProvider, (_, _) => refresh.ping());
  final router = GoRouter(
    initialLocation: '/',
    refreshListenable: refresh,
    redirect: (context, state) => authRedirect(ref.read(authProvider), state.matchedLocation),
    routes: [
      GoRoute(
        path: '/connexion',
        builder: (_, state) => SignInScreen(passwordChanged: state.uri.queryParameters['motdepasse'] == 'modifie'),
      ),
      GoRoute(path: '/inscription', builder: (_, _) => const SignUpScreen()),
      GoRoute(path: '/mot-de-passe-oublie', builder: (_, _) => const ForgotPasswordScreen()),
      GoRoute(path: '/nouveau-mot-de-passe', builder: (_, _) => const NewPasswordScreen()),
      GoRoute(path: '/confidentialite', builder: (_, _) => const PrivacyScreen()),
      GoRoute(path: '/design-system', builder: (_, _) => const DesignSystemScreen()),
      ShellRoute(
        builder: (_, state, child) => OnboardingGate(
          child: AppShell(location: state.matchedLocation, child: child),
        ),
        routes: [
          GoRoute(
            path: '/',
            pageBuilder: (_, _) => const NoTransitionPage(child: HomeScreen()),
          ),
          GoRoute(
            path: '/profil',
            pageBuilder: (_, _) => const NoTransitionPage(child: ProfileScreen()),
          ),
          GoRoute(
            path: '/clients',
            pageBuilder: (_, _) => const NoTransitionPage(child: ClientsScreen()),
          ),
          GoRoute(
            path: '/outils',
            pageBuilder: (_, _) => const NoTransitionPage(child: ToolsScreen()),
          ),
          GoRoute(
            path: '/audits',
            pageBuilder: (_, _) => const NoTransitionPage(child: AuditsScreen()),
          ),
          GoRoute(
            path: '/conseils',
            pageBuilder: (_, _) => const NoTransitionPage(child: AdviceScreen()),
          ),
          GoRoute(
            path: '/espaces/:id',
            builder: (_, state) => WorkspaceScreen(workspaceId: state.pathParameters['id']!),
          ),
          GoRoute(
            path: '/espaces/:id/audits/nouveau',
            builder: (_, state) => NewAuditScreen(workspaceId: state.pathParameters['id']!),
          ),
          GoRoute(path: '/notifications', builder: (_, _) => const NotificationsScreen()),
          GoRoute(path: '/aide', builder: (_, _) => const HelpScreen()),
          GoRoute(
            path: '/audits/:id',
            builder: (_, state) => AuditScreen(auditId: state.pathParameters['id']!),
          ),
        ],
      ),
    ],
  );
  ref.onDispose(() {
    router.dispose();
    refresh.dispose();
  });
  return router;
});
