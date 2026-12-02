import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../auth/password.dart';
import '../../design/tokens.g.dart';

/// Règles du mot de passe, mises à jour pendant la saisie (le symbole et le texte portent l'information).
class PasswordChecklist extends StatelessWidget {
  const PasswordChecklist({super.key, required this.password});

  final String password;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final okColor = dark ? StDark.successText : StLight.successText;
    final mutedColor = dark ? StDark.secondaryText : StLight.secondaryText;
    return Semantics(
      container: true,
      label: 'Règles du mot de passe',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final rule in passwordRules(password))
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 2),
              child: MergeSemantics(
                child: Row(
                  children: [
                    Icon(rule.ok ? LucideIcons.check : LucideIcons.x, size: 16, color: rule.ok ? okColor : mutedColor),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        rule.label,
                        semanticsLabel: '${rule.label} : ${rule.ok ? 'respectée' : 'non respectée'}',
                        style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: rule.ok ? okColor : mutedColor),
                      ),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}
