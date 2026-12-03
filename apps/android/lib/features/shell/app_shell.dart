import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../app/feedback.dart';
import '../../app/version.dart';
import '../../data/versions.dart';
import '../../data/profiles.dart';
import '../../design/components.dart';
import '../../offline/offline_providers.dart';
import '../auth/auth_scaffold.dart';

bool managesClients(AccountMode? mode) => mode == AccountMode.smm || mode == AccountMode.agency;

/// Entrées de navigation selon le mode (docs/specifications/05-ux-design.md, parité Web) : Accueil, Audits, Conseils,
/// Outils, Profil pour une entreprise ou un créateur ; Accueil, Clients, Audits, Conseils, Profil en mode SMM ou agence,
/// où les outils restent accessibles depuis l'accueil (ADR-0034, ADR-0041).
List<({String path, String label, IconData icon})> navDestinations(AccountMode? mode) {
  final clients = managesClients(mode);
  return [
    (path: '/', label: 'Accueil', icon: LucideIcons.house),
    if (clients) (path: '/clients', label: 'Clients', icon: LucideIcons.users),
    (path: '/audits', label: 'Audits', icon: LucideIcons.clipboardList),
    (path: '/conseils', label: 'Conseils', icon: LucideIcons.lightbulb),
    if (!clients) (path: '/outils', label: 'Outils', icon: LucideIcons.wrench),
    (path: '/profil', label: 'Profil', icon: LucideIcons.userRound),
  ];
}

/// Écran parent (ADR-0049), atteint par le bouton Retour quand aucun écran ouvert avant ne reste à afficher : création
/// d'audit → fiche de l'espace → Clients (mode SMM ou agence) ou Accueil ; audit → Audits ; aide → Profil ; autres
/// onglets et notifications → Accueil. `null` à l'accueil : le bouton Retour ferme alors l'application, comme ailleurs
/// sur Android.
String? parentLocation(String location, List<({String path, String label, IconData icon})> destinations) {
  final path = Uri.parse(location).path;
  final wizard = RegExp(r'^/espaces/([^/]+)/audits/nouveau/?$').firstMatch(path);
  if (wizard != null) return '/espaces/${wizard.group(1)}';
  if (path.startsWith('/espaces/')) return destinations.any((d) => d.path == '/clients') ? '/clients' : '/';
  if (path.startsWith('/audits/')) return '/audits';
  if (path.startsWith('/aide')) return '/profil';
  if (path.isEmpty || path == '/') return null;
  return '/';
}

/// Coque de l'application connectée : en-tête (symbole à gauche, profil à droite) et barre inférieure.
class AppShell extends ConsumerWidget {
  const AppShell({super.key, required this.location, required this.child});

  final String location;
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Perte du réseau : son « offline » si les sons sont activés, une fois par coupure (ADR-0051).
    ref.listen(onlineProvider, (previous, online) {
      if (previous == true && !online) ref.read(feedbackProvider).offline();
    });
    // Emplacement réel : les écrans poussés (fiche d'espace, audit, notifications) ne changent pas celui de la coque.
    final delegate = GoRouter.of(context).routerDelegate;
    return ListenableBuilder(
      listenable: delegate,
      builder: (context, _) {
        final config = delegate.currentConfiguration;
        return _build(context, ref, config.isEmpty ? '' : config.last.matchedLocation);
      },
    );
  }

  Widget _build(BuildContext context, WidgetRef ref, String path) {
    final location = path.isEmpty ? this.location : path;
    final destinations = navDestinations(ref.watch(profileProvider).value?.accountMode);
    // Sous-écrans (fiche d'espace, audit, notifications, aide) : onglet parent sélectionné.
    final sub =
        location.startsWith('/espaces/') ||
        location.startsWith('/audits/') ||
        location.startsWith('/notifications') ||
        location.startsWith('/aide');
    final current = !sub
        ? location
        : location.startsWith('/audits/')
        ? '/audits'
        : location.startsWith('/aide')
        ? '/profil'
        : (location.startsWith('/espaces/') && destinations.any((d) => d.path == '/clients') ? '/clients' : '/');
    final index = destinations.indexWhere((d) => d.path == current);
    final parent = parentLocation(location, destinations);
    // Bouton Retour du téléphone (ADR-0049) : l'écran ouvert juste avant s'il y en a un (et l'étape précédente d'un
    // assistant), sinon l'écran parent ; à l'accueil seulement, il ferme l'application.
    return PopScope(
      canPop: parent == null,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && parent != null) GoRouter.of(context).go(parent);
      },
      child: Scaffold(
        appBar: AppBar(
          titleSpacing: sub ? 0 : 20,
          // Sous-écran : retour toujours proposé, comme le bouton Retour du téléphone (écran ou étape d'avant, sinon
          // écran parent). La pile est lue au moment du geste (pendant la construction, l'écran poussé n'y figure pas
          // encore).
          leading: sub
              ? IconButton(
                  tooltip: 'Retour',
                  icon: const Icon(LucideIcons.arrowLeft, semanticLabel: 'Retour'),
                  onPressed: () => GoRouter.of(context).routerDelegate.popRoute(),
                )
              : null,
          title: Semantics(label: 'Stratéo', excludeSemantics: true, child: const BrandRow(compact: true)),
          actions: [
            const _NotificationsButton(),
            IconButton(
              tooltip: 'Profil et paramètres',
              constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
              icon: const Icon(LucideIcons.circleUserRound, semanticLabel: 'Profil et paramètres'),
              onPressed: () => context.go('/profil'),
            ),
            const SizedBox(width: 8),
          ],
        ),
        body: StBackdrop(
          child: SafeArea(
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
                const _UpdateBanner(),
                Expanded(child: child),
              ],
            ),
          ),
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: index < 0 ? 0 : index,
          onDestinationSelected: (i) => context.go(destinations[i].path),
          destinations: [for (final d in destinations) NavigationDestination(icon: Icon(d.icon), label: d.label)],
        ),
      ),
    );
  }
}

/// Cloche de l'en-tête : pastille du nombre de notifications non lues (parité Web, ADR-0037). Le compte est actualisé à
/// l'ouverture, au retour au premier plan et à l'affichage du centre de notifications.
class _NotificationsButton extends ConsumerStatefulWidget {
  const _NotificationsButton();

  @override
  ConsumerState<_NotificationsButton> createState() => _NotificationsButtonState();
}

class _NotificationsButtonState extends ConsumerState<_NotificationsButton> {
  late final AppLifecycleListener _lifecycle = AppLifecycleListener(
    onResume: () => ref.invalidate(unreadNotificationsProvider),
  );

  @override
  void initState() {
    super.initState();
    _lifecycle;
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // Nouvelle notification pendant l'utilisation : son « notification » si les sons sont activés (ADR-0051) ; le
    // premier compte connu ne sonne pas.
    ref.listen(unreadNotificationsProvider, (previous, next) {
      final before = previous?.value;
      final now = next.value;
      if (before != null && now != null && now > before) ref.read(feedbackProvider).notification();
    });
    final unread = ref.watch(unreadNotificationsProvider).value ?? 0;
    final label = unread > 0 ? 'Notifications, $unread non lue${unread > 1 ? 's' : ''}' : 'Notifications';
    return IconButton(
      tooltip: label,
      constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
      icon: Badge(
        isLabelVisible: unread > 0,
        label: Text(unread > 99 ? '99+' : '$unread'),
        child: Icon(LucideIcons.bell, semanticLabel: label),
      ),
      onPressed: () => context.push('/notifications'),
    );
  }
}

/// Invitation à mettre à jour (ADR-0038) : version qui n'est plus prise en charge, ou nouvelle version publiée.
class _UpdateBanner extends ConsumerWidget {
  const _UpdateBanner();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final published = ref.watch(publishedVersionsProvider).value;
    final status = published == null ? null : updateStatus(appVersion, published, 'android');
    if (status == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      child: status.kind == UpdateKind.required
          ? StAlert(
              tone: StTone.danger,
              title: 'Mise à jour nécessaire',
              message:
                  'Cette version ($appVersion) n’est plus prise en charge : installez la version ${status.version} ou '
                  'plus récente (fichier APK de la page des versions du projet). Vos données enregistrées sont conservées.',
            )
          : StAlert(
              title: 'Nouvelle version disponible',
              message:
                  'La version ${status.version} est publiée (vous utilisez la $appVersion) : fichier APK sur la page des '
                  'versions du projet.',
            ),
    );
  }
}
