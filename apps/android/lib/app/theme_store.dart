import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Préférence de thème mémorisée (clair par défaut). Non sensible : préférences partagées.
abstract interface class ThemeStore {
  ThemeMode read();
  Future<void> write(ThemeMode mode);
}

class MemoryThemeStore implements ThemeStore {
  MemoryThemeStore([this._mode = ThemeMode.light]);

  ThemeMode _mode;

  @override
  ThemeMode read() => _mode;

  @override
  Future<void> write(ThemeMode mode) async => _mode = mode;
}

class PreferencesThemeStore implements ThemeStore {
  PreferencesThemeStore(this._prefs);

  final SharedPreferences _prefs;
  static const _key = 'strateo.theme';

  static Future<PreferencesThemeStore> open() async => PreferencesThemeStore(await SharedPreferences.getInstance());

  @override
  ThemeMode read() => ThemeMode.values.where((m) => m.name == _prefs.getString(_key)).firstOrNull ?? ThemeMode.light;

  @override
  Future<void> write(ThemeMode mode) => _prefs.setString(_key, mode.name);
}
