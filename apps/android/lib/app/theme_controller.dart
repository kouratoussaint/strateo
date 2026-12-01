import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'services.dart';

/// Thème choisi (clair par défaut, sombre, système), mémorisé sur l'appareil.
class ThemeModeController extends Notifier<ThemeMode> {
  @override
  ThemeMode build() => ref.watch(servicesProvider).themeStore.read();

  void set(ThemeMode mode) {
    state = mode;
    ref.read(servicesProvider).themeStore.write(mode);
  }
}

final themeModeProvider = NotifierProvider<ThemeModeController, ThemeMode>(ThemeModeController.new);
