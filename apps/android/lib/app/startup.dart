import 'package:flutter/services.dart';

/// Première image utilisable signalée au système, une fois par lancement (ADR-0052) : `reportFullyDrawn()` d'Android,
/// qui écrit « Fully drawn » dans le journal (mesure du démarrage, objectif < 3 s). Sans effet hors d'Android.
abstract final class StartupReport {
  static const _channel = MethodChannel('com.strateo.app/startup');
  static bool _sent = false;

  static Future<void> fullyDrawn() async {
    if (_sent) return;
    _sent = true;
    try {
      await _channel.invokeMethod<void>('fullyDrawn');
    } on MissingPluginException {
      // Tests et plateformes sans ce canal.
    } on PlatformException {
      // Mesure seulement : jamais d'effet sur l'application.
    }
  }
}
