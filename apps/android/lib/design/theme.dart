import 'package:material_ui/material_ui.dart';

import 'tokens.g.dart';

/// Construit les thèmes Material 3 à partir des tokens (design/tokens.json, ADR-0004).
abstract final class StTheme {
  static ThemeData light() => _build(
    brightness: Brightness.light,
    background: StLight.background,
    surface: StLight.surface,
    text: StLight.text,
    secondaryText: StLight.secondaryText,
    border: StLight.border,
    inputBorder: StLight.inputBorder,
    primaryText: StLight.primaryText,
    errorText: StLight.errorText,
  );

  static ThemeData dark() => _build(
    brightness: Brightness.dark,
    background: StDark.background,
    surface: StDark.surface,
    text: StDark.text,
    secondaryText: StDark.secondaryText,
    border: StDark.border,
    inputBorder: StDark.inputBorder,
    primaryText: StDark.primaryText,
    errorText: StDark.errorText,
  );

  /// Inter est une police variable : l'axe `wght` est fixé explicitement pour chaque graisse.
  static TextStyle _style(double size, double height, int weight, Color color) => TextStyle(
    fontFamily: StType.family,
    fontSize: size,
    height: height / size,
    fontWeight: FontWeight.values.firstWhere((w) => w.value == weight, orElse: () => FontWeight.w400),
    fontVariations: [FontVariation.weight(weight.toDouble())],
    color: color,
  );

  static ThemeData _build({
    required Brightness brightness,
    required Color background,
    required Color surface,
    required Color text,
    required Color secondaryText,
    required Color border,
    required Color inputBorder,
    required Color primaryText,
    required Color errorText,
  }) {
    final scheme = ColorScheme(
      brightness: brightness,
      primary: StSemantic.primary,
      onPrimary: StSemantic.onPrimary,
      secondary: StBrand.blue,
      onSecondary: StSemantic.onInfo,
      tertiary: StBrand.mint,
      onTertiary: StSemantic.onSuccessFill,
      error: StSemantic.errorFill,
      onError: StSemantic.onErrorFill,
      surface: surface,
      onSurface: text,
      onSurfaceVariant: secondaryText,
      outline: inputBorder,
      outlineVariant: border,
    );
    final textTheme = TextTheme(
      headlineLarge: _style(StType.h1Size, StType.h1Height, StType.h1Weight, text),
      headlineMedium: _style(StType.h2Size, StType.h2Height, StType.h2Weight, text),
      titleLarge: _style(StType.h3Size, StType.h3Height, StType.h3Weight, text),
      bodyLarge: _style(StType.bodySize, StType.bodyHeight, StType.bodyWeight, text),
      bodyMedium: _style(StType.secondarySize, StType.secondaryHeight, StType.secondaryWeight, secondaryText),
      labelLarge: _style(StType.bodySize, StType.bodyHeight, 600, text),
    );
    final buttonShape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(StRadius.button));
    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: scheme,
      scaffoldBackgroundColor: background,
      fontFamily: StType.family,
      textTheme: textTheme,
      materialTapTargetSize: MaterialTapTargetSize.padded,
      cardTheme: CardThemeData(
        color: surface,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(StRadius.card),
          side: BorderSide(color: border),
        ),
      ),
      // Direction artistique (ADR-0055) : barres translucides, élément actif sur la couleur de marque.
      appBarTheme: AppBarTheme(
        backgroundColor: surface.withValues(alpha: 0.85),
        surfaceTintColor: Colors.transparent,
        scrolledUnderElevation: 0,
        foregroundColor: text,
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: surface.withValues(alpha: 0.92),
        surfaceTintColor: Colors.transparent,
        indicatorColor: StSemantic.primary,
        iconTheme: WidgetStateProperty.resolveWith(
          (states) =>
              IconThemeData(color: states.contains(WidgetState.selected) ? StSemantic.onPrimary : secondaryText),
        ),
        labelTextStyle: WidgetStateProperty.resolveWith(
          (states) => _style(
            StType.secondarySize,
            StType.secondaryHeight,
            states.contains(WidgetState.selected) ? 600 : 500,
            states.contains(WidgetState.selected) ? primaryText : secondaryText,
          ),
        ),
      ),
      // Liens et boutons texte : violet accessible du thème (≥ 4,5:1 sur le fond, clair ou sombre).
      textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: primaryText)),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          minimumSize: const Size(StSize.touchMin, StSize.button),
          shape: buttonShape,
          backgroundColor: StSemantic.primary,
          foregroundColor: StSemantic.onPrimary,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(StSize.touchMin, StSize.button),
          shape: buttonShape,
          foregroundColor: primaryText,
          side: BorderSide(color: inputBorder),
        ),
      ),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: SegmentedButton.styleFrom(
          minimumSize: const Size(StSize.touchMin, StSize.touchMin),
          selectedBackgroundColor: StSemantic.primary,
          selectedForegroundColor: StSemantic.onPrimary,
          foregroundColor: text,
          side: BorderSide(color: inputBorder),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        constraints: const BoxConstraints(minHeight: StSize.field),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(StRadius.button),
          borderSide: BorderSide(color: inputBorder),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(StRadius.button),
          borderSide: BorderSide(color: inputBorder),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(StRadius.button),
          borderSide: BorderSide(color: errorText),
        ),
        // Aide et erreur en taille secondaire (14) avec les couleurs de texte accessibles.
        labelStyle: _style(StType.bodySize, StType.bodyHeight, StType.bodyWeight, secondaryText),
        hintStyle: _style(StType.bodySize, StType.bodyHeight, StType.bodyWeight, secondaryText),
        helperStyle: _style(StType.secondarySize, StType.secondaryHeight, StType.secondaryWeight, secondaryText),
        errorStyle: _style(StType.secondarySize, StType.secondaryHeight, StType.secondaryWeight, errorText),
      ),
      pageTransitionsTheme: const PageTransitionsTheme(
        builders: {TargetPlatform.android: FadeForwardsPageTransitionsBuilder()},
      ),
    );
  }
}
