import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../data/profiles.dart';
import '../../design/components.dart';
import '../../offline/offline_providers.dart';
import '../auth/auth_scaffold.dart';

bool managesClients(AccountMode? mode) => mode == AccountMode.smm || mode == AccountMode.agency;

/// Entrées de navigation selon le mode : seuls les modules livrés et testés y figurent (Audits et Conseils arriveront
/// avec leurs modules, docs/specifications/05-ux-design.md). En mode SMM ou agence, les outils sont accessibles depuis
/// l'accueil (parité Web, ADR-0034).
List<({String path, String label, IconData icon})> navDestinations(AccountMode? mode) => [
  (path: '/', label: 'Accueil', icon: LucideIcons.house),
  if (managesClients(mode))
    (path: '/clients', label: 'Clients', icon: LucideIcons.users)
  else
    (path: '/outils', label: 'Outils', icon: LucideIcons.wrench),
  (path: '/profil', label: 'Profil', icon: LucideIcons.userRound),
];

/// Coque de l'application connectée : en-tête (symbole à gauche, profil à droite) et barre inférieure.
class AppShell extends ConsumerWidget {
  const AppShell({super.key, required this.location, required this.child});

  final String location;
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final destinations = navDestinations(ref.watch(profileProvider).value?.accountMode);
    // Sous-écrans (fiche d'espace) : onglet parent sélectionné.
    final sub = location.startsWith('/espaces/') || location.startsWith('/audits/');
    final current = sub ? (destinations.any((d) => d.path == '/clients') ? '/clients' : '/') : location;
    final index = destinations.indexWhere((d) => d.path == current);
    return Scaffold(
      appBar: AppBar(
        titleSpacing: sub ? 0 : 20,
        leading: sub && context.canPop()
            ? IconButton(
                tooltip: 'Retour',
                icon: const Icon(LucideIcons.arrowLeft, semanticLabel: 'Retour'),
                onPressed: () => context.pop(),
              )
            : null,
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
      body: SafeArea(
        child: Column(
          children: [
            if (!ref.watch(onlineProvider))
              const Padding(
                padding: EdgeInsets.fromLTRB(16, 8, 16, 0),
                child: StAlert(
                  tone: StTone.warning,
                  icon: LucideIcons.wifiOff,
                  title: 'Vous êtes hors connexion',
                  message:
                      'Vous voyez les données déjà consultées sur cet appareil. Les audits, plans d’action et états '
                      'des tâches que vous enregistrez y restent et seront envoyés dès le retour du réseau. Les autres '
                      'modifications demandent une connexion.',
                ),
              ),
            Expanded(child: child),
          ],
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: index < 0 ? 0 : index,
        onDestinationSelected: (i) => context.go(destinations[i].path),
        destinations: [for (final d in destinations) NavigationDestination(icon: Icon(d.icon), label: d.label)],
      ),
    );
  }
}
