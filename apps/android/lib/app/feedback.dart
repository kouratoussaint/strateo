import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'services.dart';
import 'theme_store.dart';

/// Sons fournis par le kit (design/audio), embarqués dans l'application.
enum Sound { startup, success, auditComplete, reportReady, notification, warning, offline, tap }

const _soundFiles = {
  Sound.startup: 'startup',
  Sound.success: 'success',
  Sound.auditComplete: 'audit_complete',
  Sound.reportReady: 'report_ready',
  Sound.notification: 'notification',
  Sound.warning: 'warning',
  Sound.offline: 'offline',
  Sound.tap: 'tap',
};

/// Lecture des sons et vibrations : remplaçable en test (aucune lecture réelle).
abstract interface class FeedbackDevice {
  Future<void> play(Sound sound, double volume);
  Future<void> vibrate({bool twice = false});
}

class SystemFeedbackDevice implements FeedbackDevice {
  SystemFeedbackDevice();

  AudioPlayer? _player;

  @override
  Future<void> play(Sound sound, double volume) async {
    try {
      final player = _player ??= AudioPlayer()
        // Sonorisation : suit le mode silencieux du téléphone, sans prendre le focus audio.
        ..setAudioContext(
          AudioContext(
            android: const AudioContextAndroid(
              usageType: AndroidUsageType.assistanceSonification,
              contentType: AndroidContentType.sonification,
              audioFocus: AndroidAudioFocus.none,
            ),
          ),
        );
      await player.play(AssetSource('sounds/${_soundFiles[sound]}.wav'), volume: volume, mode: PlayerMode.lowLatency);
    } on Object {
      // Un son qui ne peut pas être joué n'interrompt jamais l'action de l'utilisateur.
    }
  }

  @override
  Future<void> vibrate({bool twice = false}) async {
    await HapticFeedback.lightImpact();
    if (twice) {
      await Future<void>.delayed(const Duration(milliseconds: 120));
      await HapticFeedback.lightImpact();
    }
  }
}

/// Préférences de confort mémorisées (parité Web, ADR-0028).
class ComfortController extends Notifier<ComfortPreferences> {
  @override
  ComfortPreferences build() => ref.watch(servicesProvider).themeStore.readComfort();

  void update(ComfortPreferences prefs) {
    state = prefs;
    ref.read(servicesProvider).themeStore.writeComfort(prefs);
  }
}

final comfortProvider = NotifierProvider<ComfortController, ComfortPreferences>(ComfortController.new);

/// Retours de confirmation déclenchés par une action de l'utilisateur : son si activé, vibration légère si activée.
class ConfirmationFeedback {
  ConfirmationFeedback(this._ref);

  final Ref _ref;

  Future<void> _emit(Sound sound, {bool twice = false}) async {
    final prefs = _ref.read(comfortProvider);
    final device = _ref.read(servicesProvider).feedbackDevice;
    if (prefs.haptics) await device.vibrate(twice: twice);
    if (prefs.sounds) await device.play(sound, prefs.volume);
  }

  /// Fin d'audit : double confirmation légère.
  Future<void> auditComplete() => _emit(Sound.auditComplete, twice: true);
  Future<void> reportReady() => _emit(Sound.reportReady);
  Future<void> success() => _emit(Sound.success);

  /// Échec : son seulement (pas de vibration d'erreur répétée).
  Future<void> warning() async {
    final prefs = _ref.read(comfortProvider);
    if (prefs.sounds) await _ref.read(servicesProvider).feedbackDevice.play(Sound.warning, prefs.volume);
  }

  /// Son seul, sans vibration, si les sons sont activés (ADR-0051).
  Future<void> _sound(Sound sound) async {
    final prefs = _ref.read(comfortProvider);
    if (prefs.sounds) await _ref.read(servicesProvider).feedbackDevice.play(sound, prefs.volume);
  }

  /// Ouverture de l'application.
  Future<void> startup() => _sound(Sound.startup);

  /// Nouvelle notification non lue pendant l'utilisation.
  Future<void> notification() => _sound(Sound.notification);

  /// Perte du réseau (une fois par coupure).
  Future<void> offline() => _sound(Sound.offline);

  /// Appui sur un bouton : seulement si l'option des appuis est aussi activée.
  Future<void> tap() async {
    if (_ref.read(comfortProvider).tapSounds) await _sound(Sound.tap);
  }

  /// Essai du son depuis les réglages, même désactivé.
  Future<void> preview() =>
      _ref.read(servicesProvider).feedbackDevice.play(Sound.success, _ref.read(comfortProvider).volume);
}

final feedbackProvider = Provider<ConfirmationFeedback>(ConfirmationFeedback.new);
