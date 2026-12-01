import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../auth/auth_scaffold.dart';

/// Entrées de navigation : seuls les modules livrés et testés y figurent (Audits, Clients, Conseils et
/// Outils arriveront avec leurs modules, docs/specifications/05-ux-design.md).
const navDestinations = [
  (path: '/', label: 'Accueil', icon: LucideIcons.house),
  (path: '/profil', label: 'Profil', icon: LucideIcons.userRound),
];

/// Coque de l'application connectée : en-tête (symbole à gauche, profil à droite) et barre inférieure.
class AppShell extends StatelessWidget {
  const AppShell({super.key, required this.location, required this.child});

  final String location;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final index = navDestinations.indexWhere((d) => d.path == location);
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 20,
        title: Semantics(label: 'Stratéo', excludeSemantics: true, child: const BrandRow(compact: true)),
        actions: [
          IconButton(
            tooltip: 'Profil et paramètres',
            constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
            icon: const Icon(LucideIcons.circleUserRound, semanticLabel: 'Profil et paramètres'),
            onPressed: () => context.go('/profil'),
          ),
          const SizedBox(width: 8),
        ],
      ),
      body: SafeArea(child: child),
      bottomNavigationBar: NavigationBar(
        selectedIndex: index < 0 ? 0 : index,
        onDestinationSelected: (i) => context.go(navDestinations[i].path),
        destinations: [for (final d in navDestinations) NavigationDestination(icon: Icon(d.icon), label: d.label)],
      ),
    );
  }
}
