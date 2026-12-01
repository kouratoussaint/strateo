import 'package:material_ui/material_ui.dart';

import '../../config/supabase_config.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';

/// Build sans configuration Supabase valide : l'application ne contacte aucun serveur.
class ConfigMissingScreen extends StatelessWidget {
  const ConfigMissingScreen({super.key, required this.problem});

  final ConfigProblem problem;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(StSpace.screenMargin),
          children: [
            Semantics(header: true, child: Text('Configuration requise', style: theme.textTheme.headlineMedium)),
            const SizedBox(height: 16),
            StAlert(
              tone: StTone.warning,
              title: 'Connexion au serveur désactivée',
              message: configProblemMessages[problem],
            ),
            const SizedBox(height: 16),
            Text(
              'Compilez avec --dart-define-from-file=../../config/supabase.public.json (ou SUPABASE_URL et '
              'SUPABASE_PUBLISHABLE_KEY). Seule la clé publique est acceptée.',
              style: theme.textTheme.bodyMedium,
            ),
          ],
        ),
      ),
    );
  }
}
