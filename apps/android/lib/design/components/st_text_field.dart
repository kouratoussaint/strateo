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
  });

  final String label;
  final String? help;
  final String? error;
  final String? hint;
  final TextEditingController? controller;
  final TextInputType? keyboardType;
  final bool required;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    return TextField(
      controller: controller,
      keyboardType: keyboardType,
      onChanged: onChanged,
      decoration: InputDecoration(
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
