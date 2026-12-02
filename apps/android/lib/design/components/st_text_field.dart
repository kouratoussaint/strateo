import 'package:material_ui/material_ui.dart';

/// Champ avec libellé visible, aide et erreur annoncée (jamais de code technique).
class StTextField extends StatelessWidget {
  const StTextField({
    super.key,
    required this.label,
    this.help,
    this.error,
    this.hint,
    this.controller,
    this.keyboardType,
    this.required = false,
    this.onChanged,
    this.obscureText = false,
    this.autofillHints,
    this.textInputAction,
    this.onSubmitted,
    this.maxLength,
    this.enabled = true,
    this.maxLines = 1,
  });

  final String label;
  final String? help;
  final String? error;
  final String? hint;
  final TextEditingController? controller;
  final TextInputType? keyboardType;
  final bool required;
  final ValueChanged<String>? onChanged;
  final bool obscureText;
  final Iterable<String>? autofillHints;
  final TextInputAction? textInputAction;
  final ValueChanged<String>? onSubmitted;

  /// Longueur maximale (compteur masqué : la limite est rappelée par l'aide si besoin).
  final int? maxLength;
  final bool enabled;

  /// Nombre de lignes affichées (zone de texte si supérieur à 1).
  final int maxLines;

  @override
  Widget build(BuildContext context) {
    return TextField(
      controller: controller,
      keyboardType: keyboardType,
      onChanged: onChanged,
      obscureText: obscureText,
      autocorrect: !obscureText,
      enableSuggestions: !obscureText,
      autofillHints: autofillHints,
      textInputAction: textInputAction,
      onSubmitted: onSubmitted,
      maxLength: maxLength,
      enabled: enabled,
      maxLines: obscureText ? 1 : maxLines,
      minLines: maxLines > 1 ? maxLines : null,
      decoration: InputDecoration(
        counterText: '',
        labelText: required ? '$label *' : label,
        hintText: hint,
        helperText: help,
        helperMaxLines: 3,
        errorText: error,
        errorMaxLines: 3,
      ),
    );
  }
}
