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
import '../design/tokens.g.dart';
import 'auth_controller.dart';

/// Onglet de la barre de navigation (ADR-0051) : fondu de 180 ms (token « tab »).
Page<void> stTabPage(GoRouterState state, Widget child) => CustomTransitionPage<void>(
  key: state.pageKey,
  child: child,
  transitionDuration: StMotion.tab,
  reverseTransitionDuration: StMotion.tab,
  transitionsBuilder: (context, animation, _, child) => MediaQuery.disableAnimationsOf(context)
      ? child
      : FadeTransition(
          opacity: CurvedAnimation(parent: animation, curve: Curves.easeOut),
          child: child,
        ),
);

/// Sous-écran (ADR-0051) : fondu et montée de 8 dp en 250 ms (token « navigation »). Mouvement réduit (système ou
/// réglage) : aucun effet visible.
Page<void> stScreenPage(GoRouterState state, Widget child) => CustomTransitionPage<void>(
  key: state.pageKey,
  child: child,
  transitionDuration: StMotion.navigation,
  reverseTransitionDuration: StMotion.navigation,
  transitionsBuilder: (context, animation, _, child) {
    if (MediaQuery.disableAnimationsOf(context)) return child;
    final curved = CurvedAnimation(parent: animation, curve: Curves.easeOut);
    return FadeTransition(
      opacity: curved,
      child: AnimatedBuilder(
        animation: curved,
        builder: (context, child) =>
            Transform.translate(offset: Offset(0, (1 - curved.value) * StMotion.offset), child: child),
        child: child,
      ),
    );
  },
);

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
        pageBuilder: (_, state) =>
            stScreenPage(state, SignInScreen(passwordChanged: state.uri.queryParameters['motdepasse'] == 'modifie')),
      ),
      GoRoute(path: '/inscription', pageBuilder: (_, state) => stScreenPage(state, const SignUpScreen())),
      GoRoute(
        path: '/mot-de-passe-oublie',
        pageBuilder: (_, state) => stScreenPage(state, const ForgotPasswordScreen()),
      ),
      GoRoute(path: '/nouveau-mot-de-passe', pageBuilder: (_, state) => stScreenPage(state, const NewPasswordScreen())),
      GoRoute(path: '/confidentialite', pageBuilder: (_, state) => stScreenPage(state, const PrivacyScreen())),
      GoRoute(path: '/design-system', pageBuilder: (_, state) => stScreenPage(state, const DesignSystemScreen())),
      ShellRoute(
        builder: (_, state, child) => OnboardingGate(
          child: AppShell(location: state.matchedLocation, child: child),
        ),
        routes: [
          GoRoute(path: '/', pageBuilder: (_, state) => stTabPage(state, const HomeScreen())),
          GoRoute(path: '/profil', pageBuilder: (_, state) => stTabPage(state, const ProfileScreen())),
          GoRoute(path: '/clients', pageBuilder: (_, state) => stTabPage(state, const ClientsScreen())),
          GoRoute(path: '/outils', pageBuilder: (_, state) => stTabPage(state, const ToolsScreen())),
          GoRoute(path: '/audits', pageBuilder: (_, state) => stTabPage(state, const AuditsScreen())),
          GoRoute(path: '/conseils', pageBuilder: (_, state) => stTabPage(state, const AdviceScreen())),
          GoRoute(
            path: '/espaces/:id',
            pageBuilder: (_, state) => stScreenPage(state, WorkspaceScreen(workspaceId: state.pathParameters['id']!)),
          ),
          GoRoute(
            path: '/espaces/:id/audits/nouveau',
            pageBuilder: (_, state) => stScreenPage(state, NewAuditScreen(workspaceId: state.pathParameters['id']!)),
          ),
          GoRoute(path: '/notifications', pageBuilder: (_, state) => stScreenPage(state, const NotificationsScreen())),
          GoRoute(path: '/aide', pageBuilder: (_, state) => stScreenPage(state, const HelpScreen())),
          GoRoute(
            path: '/audits/:id',
            pageBuilder: (_, state) => stScreenPage(state, AuditScreen(auditId: state.pathParameters['id']!)),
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
