import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../config/supabase_config.dart';
import '../design/components.dart';
import '../design/theme.dart';
import '../design/tokens.g.dart';
import '../features/config/config_missing_screen.dart';
import '../offline/offline_providers.dart';
import 'feedback.dart';
import 'router.dart';
import 'services.dart';
import 'startup.dart';
import 'theme_controller.dart';

/// Racine de l'application : services fournis (Supabase en production, doubles dans les tests).
class StrateoApp extends StatelessWidget {
  const StrateoApp({super.key, required this.services});

  final AppServices services;

  @override
  Widget build(BuildContext context) {
    return ProviderScope(
      overrides: [servicesProvider.overrideWithValue(services)],
      // Pas de nouvelle tentative automatique : les erreurs sont présentées avec une action « Réessayer ».
      retry: (_, _) => null,
      child: const _RouterApp(),
    );
  }
}

class _RouterApp extends ConsumerStatefulWidget {
  const _RouterApp();

  @override
  ConsumerState<_RouterApp> createState() => _RouterAppState();
}

class _RouterAppState extends ConsumerState<_RouterApp> {
  @override
  void initState() {
    super.initState();
    // Première image affichée : démarrage signalé au système (ADR-0052), son d'ouverture si activé (ADR-0051).
    WidgetsBinding.instance.addPostFrameCallback((_) {
      StartupReport.fullyDrawn();
      if (mounted) ref.read(feedbackProvider).startup();
    });
  }

  @override
  Widget build(BuildContext context) {
    final reduce = ref.watch(comfortProvider.select((p) => p.reduceMotion));
    return MaterialApp.router(
      title: 'Stratéo',
      debugShowCheckedModeBanner: false,
      theme: StTheme.light(),
      darkTheme: StTheme.dark(),
      themeMode: ref.watch(themeModeProvider),
      // Changement de thème en 220 ms ; immédiat si le mouvement est réduit (système ou réglage).
      themeAnimationDuration: reduce || (MediaQuery.maybeDisableAnimationsOf(context) ?? false)
          ? Duration.zero
          : StMotion.theme,
      themeAnimationCurve: Curves.easeOut,
      locale: const Locale('fr'),
      routerConfig: ref.watch(routerProvider),
      // Animations réduites choisies dans l'application, en plus du réglage système (ADR-0028).
      builder: (context, child) {
        final app = StTapFeedback(
          onTap: () => ref.read(feedbackProvider).tap(),
          child: OutboxSync(child: child ?? const SizedBox.shrink()),
        );
        if (!reduce) return app;
        return MediaQuery(data: MediaQuery.of(context).copyWith(disableAnimations: true), child: app);
      },
    );
  }
}

/// Build sans configuration valide : un seul écran explicatif, aucun appel réseau.
class UnconfiguredApp extends StatelessWidget {
  const UnconfiguredApp({super.key, required this.problem});

  final ConfigProblem problem;

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Stratéo',
    debugShowCheckedModeBanner: false,
    theme: StTheme.light(),
    darkTheme: StTheme.dark(),
    locale: const Locale('fr'),
    home: ConfigMissingScreen(problem: problem),
  );
}
