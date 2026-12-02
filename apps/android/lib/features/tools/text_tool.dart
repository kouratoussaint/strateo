import 'package:material_ui/material_ui.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:strateo_editorial_engine/strateo_editorial_engine.dart';

import '../../design/components.dart';
import 'common.dart';

const ctaLabels = {
  CtaCategory.contact: 'Contact',
  CtaCategory.order: 'Commande',
  CtaCategory.booking: 'Réservation',
  CtaCategory.signup: 'Inscription',
  CtaCategory.visit: 'Visite',
  CtaCategory.engagement: 'Engagement',
  CtaCategory.follow: 'Abonnement',
  CtaCategory.quote: 'Devis',
  CtaCategory.download: 'Téléchargement',
};

List<String> _phrases(List<PhraseCount> items) => [
  for (final p in items) p.occurrences > 1 ? '${p.phrase} ×${p.occurrences}' : p.phrase,
];

List<String> _list(String text) => [
  for (final s in text.split(RegExp(r'[,;\n]')))
    if (s.trim().isNotEmpty) s.trim(),
];

/// Outil texte (parité Web, ADR-0034) : signaux repérés par le moteur éditorial, sans note.
class TextTool extends StatefulWidget {
  const TextTool({super.key});

  @override
  State<TextTool> createState() => _TextToolState();
}

class _TextToolState extends State<TextTool> {
  final _text = TextEditingController();
  final _keywords = TextEditingController();
  TextAnalysis? _result;
  String? _error;

  @override
  void dispose() {
    _text.dispose();
    _keywords.dispose();
    super.dispose();
  }

  void _run() {
    final keywords = _list(_keywords.text);
    setState(() {
      _error = null;
      if (keywords.length > maxKeywords) {
        _error = '$maxKeywords mots-clés au plus.';
        _result = null;
        return;
      }
      try {
        _result = analyzeText(_text.text, keywords: keywords);
      } on EditorialInputError {
        _result = null;
        _error = 'Texte refusé : vérifiez sa longueur et ses mots-clés.';
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final a = _result;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        StTextField(
          label: 'Texte à analyser',
          help: 'Légende, bio ou description, telle que publiée.',
          controller: _text,
          maxLength: maxTextLength,
          maxLines: 6,
          onChanged: (_) => setState(() {}),
        ),
        const SizedBox(height: 12),
        StTextField(
          label: 'Mots-clés de l’activité',
          help: 'Facultatif, séparés par des virgules (ex. : pagne, tissage, Ouagadougou).',
          controller: _keywords,
        ),
        const SizedBox(height: 12),
        Align(
          alignment: Alignment.centerLeft,
          child: StButton(
            label: 'Analyser le texte',
            icon: LucideIcons.scanText,
            onPressed: _text.text.trim().isEmpty ? null : _run,
          ),
        ),
        if (_error != null) ...[
          const SizedBox(height: 12),
          StAlert(title: 'Analyse impossible', message: _error, tone: StTone.danger),
        ],
        if (a != null) ...[
          const SizedBox(height: 16),
          Text(
            'Signaux repérés, sans note ni jugement : à apprécier selon votre public et votre objectif.',
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: 12),
          StatList(
            items: [
              ('Caractères', formatValue(a.characters.toDouble()), null),
              ('Mots', formatValue(a.words.toDouble()), null),
              ('Phrases', formatValue(a.sentences.toDouble()), null),
              ('Mots par phrase', formatValue(a.averageWordsPerSentence), null),
              ('Phrases longues', formatValue(a.longSentences.toDouble()), 'Plus de 25 mots.'),
              ('Émojis', formatValue(a.emojis.toDouble()), null),
              ('Lettres en capitales', formatValue(a.uppercaseRatio, unit: 'percent'), null),
              (
                'Mots-clés présents',
                formatValue(a.keywordCoverage, unit: 'percent'),
                a.keywordCoverage == null ? 'Aucun mot-clé fourni.' : 'Mots-clés trouvés parmi ceux fournis.',
              ),
            ],
          ),
          const SizedBox(height: 16),
          TokenList(
            label: 'Appels à l’action',
            items: [for (final c in a.callsToAction) '${c.phrase} (${ctaLabels[c.category]})'],
          ),
          TokenList(label: 'Hashtags', items: [for (final h in a.hashtags) '#$h']),
          TokenList(label: 'Mentions', items: [for (final m in a.mentions) '@$m']),
          TokenList(label: 'Liens', items: a.urls),
          TokenList(label: 'Contacts (e-mails, téléphones)', items: [...a.emails, ...a.phones]),
          TokenList(label: 'Prix et remises', items: [...a.prices, ...a.discounts]),
          TokenList(label: 'Horaires', items: [...a.hours, ..._phrases(a.openingHours)]),
          TokenList(label: 'Paiement et livraison', items: _phrases(a.paymentDelivery)),
          TokenList(label: 'Localisation', items: _phrases(a.location)),
          TokenList(
            label: 'Mots-clés trouvés',
            items: _phrases([
              for (final k in a.keywords)
                if (k.occurrences > 0) k,
            ]),
          ),
        ],
      ],
    );
  }
}
