import 'package:material_ui/material_ui.dart';

import '../design/theme.dart';
import '../design/tokens.g.dart';
import '../features/boot/boot_screen.dart';

/// Préférence de thème : clair par défaut (docs/05-ux-design.md).
/// Persistance prévue avec les paramètres (phase 9) ; en mémoire pour l'instant.
class ThemeController extends ValueNotifier<ThemeMode> {
  ThemeController([super.value = ThemeMode.light]);
}

class StrateoApp extends StatelessWidget {
  const StrateoApp({super.key, this.themeController});

  final ThemeController? themeController;

  @override
  Widget build(BuildContext context) {
    final controller = themeController ?? ThemeController();
    return ValueListenableBuilder<ThemeMode>(
      valueListenable: controller,
      builder: (context, mode, _) => MaterialApp(
        title: 'Stratéo',
        debugShowCheckedModeBanner: false,
        theme: StTheme.light(),
        darkTheme: StTheme.dark(),
        themeMode: mode,
        themeAnimationDuration: StMotion.theme,
        themeAnimationCurve: Curves.easeOut,
        locale: const Locale('fr'),
        home: BootScreen(themeController: controller),
      ),
    );
  }
}
