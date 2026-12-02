import 'package:material_ui/material_ui.dart';

import 'app/app.dart';
import 'app/services.dart';
import 'app/theme_store.dart';
import 'config/supabase_config.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  switch (configFromEnvironment()) {
    case ConfigOk(:final config):
      final services = await AppServices.supabase(config, await PreferencesThemeStore.open());
      runApp(StrateoApp(services: services));
    case ConfigError(:final problem):
      runApp(UnconfiguredApp(problem: problem));
  }
}
