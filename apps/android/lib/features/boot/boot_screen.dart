import 'package:material_ui/material_ui.dart';

import '../../app/app.dart';
import '../../design/tokens.g.dart';
import '../design_system/design_system_screen.dart';

/// Écran d'amorçage de la phase d'initialisation. Aucune donnée, statistique ni
/// fonctionnalité n'est simulée : les modules arrivent selon PLAN.md.
class BootScreen extends StatefulWidget {
  const BootScreen({super.key, required this.themeController});

  final ThemeController themeController;

  @override
  State<BootScreen> createState() => _BootScreenState();
}

class _BootScreenState extends State<BootScreen> with SingleTickerProviderStateMixin {
  late final AnimationController _entry = AnimationController(vsync: this, duration: StMotion.navigation);

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Réduction du mouvement respectée : pas d'animation si le système la désactive.
    if (MediaQuery.disableAnimationsOf(context)) {
      _entry.value = 1;
    } else if (_entry.status == AnimationStatus.dismissed) {
      _entry.forward();
    }
  }

  @override
  void dispose() {
    _entry.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final curved = CurvedAnimation(parent: _entry, curve: Curves.easeOut);
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(StSpace.screenMargin),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 560),
              child: FadeTransition(
                opacity: curved,
                child: SlideTransition(
                  position: Tween(begin: const Offset(0, 0.02), end: Offset.zero).animate(curved),
                  child: Card(
                    child: Padding(
                      padding: const EdgeInsets.all(StSpace.cardPadding),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(StRadius.button),
                            child: Image.asset(
                              'assets/brand/logo_horizontal_fond_sombre.png',
                              semanticLabel: 'Stratéo — Votre stratégie digitale, intelligemment.',
                              fit: BoxFit.contain,
                            ),
                          ),
                          const SizedBox(height: 24),
                          Text('Stratéo est en cours de construction', style: theme.textTheme.headlineMedium),
                          const SizedBox(height: 8),
                          Text(
                            "Audit digital, Stratéo Score explicable, recommandations et plans d'action pour les "
                            'entreprises, créateurs et Social Media Managers. Les fonctionnalités seront ouvertes '
                            "au fur et à mesure qu'elles seront testées.",
                            style: theme.textTheme.bodyMedium,
                          ),
                          const SizedBox(height: 24),
                          Text("Thème d'affichage", style: theme.textTheme.bodyMedium),
                          const SizedBox(height: 8),
                          ValueListenableBuilder<ThemeMode>(
                            valueListenable: widget.themeController,
                            builder: (context, mode, _) => SegmentedButton<ThemeMode>(
                              showSelectedIcon: false,
                              segments: const [
                                ButtonSegment(value: ThemeMode.light, label: Text('Clair')),
                                ButtonSegment(value: ThemeMode.dark, label: Text('Sombre')),
                                ButtonSegment(value: ThemeMode.system, label: Text('Système')),
                              ],
                              selected: {mode},
                              onSelectionChanged: (s) => widget.themeController.value = s.first,
                            ),
                          ),
                          const SizedBox(height: 16),
                          Align(
                            alignment: Alignment.centerLeft,
                            child: TextButton(
                              onPressed: () =>
                                  Navigator.of(context)
                                      .push(MaterialPageRoute<void>(builder: (_) => const DesignSystemScreen())),
                              child: const Text('Voir le Design System'),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
