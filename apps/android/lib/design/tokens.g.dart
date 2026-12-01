// GÉNÉRÉ par scripts/generate-tokens.mjs depuis design/tokens.json — ne pas modifier à la main.
// ignore_for_file: constant_identifier_names

import 'package:flutter/painting.dart';

/// Couleurs officielles (palette inchangée, ADR-0004).
abstract final class StBrand {
  static const navy = Color(0xFF041B3D);
  static const blue = Color(0xFF4699F5);
  static const violet = Color(0xFF6540F5);
  static const mint = Color(0xFF59DFBE);
}

/// Rôles sémantiques.
abstract final class StSemantic {
  static const primary = Color(0xFF6540F5);
  static const onPrimary = Color(0xFFFFFFFF);
  static const brandText = Color(0xFF041B3D);
  static const info = Color(0xFF4699F5);
  static const onInfo = Color(0xFF041B3D);
  static const successFill = Color(0xFF59DFBE);
  static const onSuccessFill = Color(0xFF041B3D);
  static const warningFill = Color(0xFFFFC857);
  static const onWarningFill = Color(0xFF041B3D);
  static const errorFill = Color(0xFFD5283B);
  static const onErrorFill = Color(0xFFFFFFFF);
}

/// Thème clair (texte : variantes accessibles AA).
abstract final class StLight {
  static const background = Color(0xFFF4F6FA);
  static const surface = Color(0xFFFFFFFF);
  static const text = Color(0xFF041B3D);
  static const secondary = Color(0xFF64748B);
  static const border = Color(0xFFE2E8F0);
  static const success = Color(0xFF117A5B);
  static const secondaryText = Color(0xFF617087);
  static const primaryText = Color(0xFF6540F5);
  static const infoText = Color(0xFF0C6DDA);
  static const successText = Color(0xFF117A5B);
  static const warningText = Color(0xFF976500);
  static const errorText = Color(0xFFD5283B);
  static const inputBorder = Color(0xFF7E90A9);
}

/// Thème sombre (texte : variantes accessibles AA).
abstract final class StDark {
  static const background = Color(0xFF081224);
  static const surface = Color(0xFF141B36);
  static const text = Color(0xFFFFFFFF);
  static const secondary = Color(0xFFB6C7E0);
  static const border = Color(0xFF293654);
  static const success = Color(0xFF59DFBE);
  static const secondaryText = Color(0xFFB6C7E0);
  static const primaryText = Color(0xFF8B6FF7);
  static const infoText = Color(0xFF4699F5);
  static const successText = Color(0xFF59DFBE);
  static const warningText = Color(0xFFFFC857);
  static const errorText = Color(0xFFE05767);
  static const inputBorder = Color(0xFF4E669F);
}

abstract final class StColors {
  static const warning = Color(0xFFFFC857);
  static const error = Color(0xFFDC4455);
}

abstract final class StType {
  static const family = 'Inter';
  static const h1Size = 32.0;
  static const h1Height = 40.0;
  static const h1Weight = 700;
  static const h2Size = 24.0;
  static const h2Height = 32.0;
  static const h2Weight = 600;
  static const h3Size = 20.0;
  static const h3Height = 28.0;
  static const h3Weight = 500;
  static const bodySize = 16.0;
  static const bodyHeight = 24.0;
  static const bodyWeight = 400;
  static const secondarySize = 14.0;
  static const secondaryHeight = 20.0;
  static const secondaryWeight = 400;
}

abstract final class StSpace {
  static const scale = <double>[4, 8, 12, 16, 20, 24, 32, 40, 48, 64];
  static const screenMargin = 20.0;
  static const cardPadding = 16.0;
}

abstract final class StRadius {
  static const card = 16.0;
  static const button = 12.0;
}

abstract final class StSize {
  static const button = 52.0;
  static const field = 56.0;
  static const touchMin = 48.0;
  static const icon = 24.0;
}

/// Durées (ms). Courbe : ease-out ; déplacement 8 dp ; échelle au toucher 0,97.
abstract final class StMotion {
  static const tap = Duration(milliseconds: 100);
  static const tab = Duration(milliseconds: 180);
  static const modal = Duration(milliseconds: 220);
  static const theme = Duration(milliseconds: 220);
  static const shared = Duration(milliseconds: 250);
  static const navigation = Duration(milliseconds: 250);
  static const success = Duration(milliseconds: 250);
  static const auditComplete = Duration(milliseconds: 400);
  static const chart = Duration(milliseconds: 500);
  static const splash = Duration(milliseconds: 700);
  static const score = Duration(milliseconds: 800);
  static const offset = 8.0;
  static const tapScale = 0.97;
}

abstract final class StSounds {
  static const defaultEnabled = false;
  static const files = <String>[
    'startup',
    'success',
    'audit_complete',
    'report_ready',
    'notification',
    'warning',
    'offline',
    'tap',
  ];
}
