import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Préférences de confort (ADR-0028, ADR-0051) : sons désactivés par défaut, vibrations légères facultatives, son des
/// appuis désactivé par défaut.
class ComfortPreferences {
  const ComfortPreferences({
    this.sounds = false,
    this.volume = 0.6,
    this.reduceMotion = false,
    this.haptics = true,
    this.tapSounds = false,
  });

  final bool sounds;

  /// Volume 0–1.
  final double volume;

  /// Animations réduites imposées (le réglage système reste toujours respecté).
  final bool reduceMotion;
  final bool haptics;

  /// Son « tap » à chaque appui sur un bouton, si les sons sont activés.
  final bool tapSounds;

  ComfortPreferences copyWith({bool? sounds, double? volume, bool? reduceMotion, bool? haptics, bool? tapSounds}) =>
      ComfortPreferences(
        sounds: sounds ?? this.sounds,
        volume: volume ?? this.volume,
        reduceMotion: reduceMotion ?? this.reduceMotion,
        haptics: haptics ?? this.haptics,
        tapSounds: tapSounds ?? this.tapSounds,
      );

  Map<String, Object?> toJson() => {
    'sounds': sounds,
    'volume': volume,
    'reduceMotion': reduceMotion,
    'haptics': haptics,
    'tapSounds': tapSounds,
  };

  /// Lecture tolérante : valeur absente, illisible ou hors bornes → valeur par défaut (parité Web).
  static ComfortPreferences parse(String? raw) {
    const d = ComfortPreferences();
    if (raw == null) return d;
    try {
      final m = jsonDecode(raw);
      if (m is! Map) return d;
      final v = m['volume'];
      return ComfortPreferences(
        sounds: m['sounds'] is bool ? m['sounds'] as bool : d.sounds,
        volume: v is num && v >= 0 && v <= 1 ? v.toDouble() : d.volume,
        reduceMotion: m['reduceMotion'] is bool ? m['reduceMotion'] as bool : d.reduceMotion,
        haptics: m['haptics'] is bool ? m['haptics'] as bool : d.haptics,
        tapSounds: m['tapSounds'] is bool ? m['tapSounds'] as bool : d.tapSounds,
      );
    } on FormatException {
      return d;
    }
  }

  @override
  bool operator ==(Object other) =>
      other is ComfortPreferences &&
      other.sounds == sounds &&
      other.volume == volume &&
      other.reduceMotion == reduceMotion &&
      other.haptics == haptics &&
      other.tapSounds == tapSounds;

  @override
  int get hashCode => Object.hash(sounds, volume, reduceMotion, haptics, tapSounds);
}

/// Préférences d'affichage mémorisées sur l'appareil (thème clair par défaut, confort). Non sensibles.
abstract interface class ThemeStore {
  ThemeMode read();
  Future<void> write(ThemeMode mode);
  ComfortPreferences readComfort();
  Future<void> writeComfort(ComfortPreferences prefs);
}

class MemoryThemeStore implements ThemeStore {
  MemoryThemeStore([this._mode = ThemeMode.light, this._comfort = const ComfortPreferences()]);

  ThemeMode _mode;
  ComfortPreferences _comfort;

  @override
  ThemeMode read() => _mode;

  @override
  Future<void> write(ThemeMode mode) async => _mode = mode;

  @override
  ComfortPreferences readComfort() => _comfort;

  @override
  Future<void> writeComfort(ComfortPreferences prefs) async => _comfort = prefs;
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

  static const _comfortKey = 'strateo.preferences';

  @override
  ComfortPreferences readComfort() => ComfortPreferences.parse(_prefs.getString(_comfortKey));

  @override
  Future<void> writeComfort(ComfortPreferences prefs) => _prefs.setString(_comfortKey, jsonEncode(prefs.toJson()));
}
