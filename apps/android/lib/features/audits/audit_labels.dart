import '../../audit/describe.dart';
import '../../design/components.dart';

const priorityLabels = {
  'very_high': 'Priorité très haute',
  'high': 'Priorité haute',
  'medium': 'Priorité moyenne',
  'low': 'Priorité basse',
};

const priorityTones = {
  'very_high': StTone.danger,
  'high': StTone.warning,
  'medium': StTone.info,
  'low': StTone.neutral,
};

const effortLabels = {'low': 'Effort faible', 'medium': 'Effort moyen', 'high': 'Effort important'};

const evidenceSourceLabels = {
  'api': 'API officielle',
  'export': 'Export du réseau',
  'public_verified': 'Donnée publique vérifiée',
  'screenshot': 'Capture d’écran',
  'manual_entry': 'Saisie manuelle',
  'ocr': 'Lecture automatique (OCR)',
  'ai_qualitative': 'Appréciation IA',
};

const basisLabels = {
  'observation': 'Constat',
  'criterion': 'Critère du référentiel',
  'objective': 'Objectif de l’activité',
  'trend': 'Tendance',
  'standard': 'Norme',
  'platform_guideline': 'Recommandation du réseau',
  'convention': 'Convention à calibrer',
  'missing_data': 'Donnée manquante',
};

String formatFcfa(double? v) => v == null
    ? 'Coût non estimé'
    : (v == 0 ? 'Sans coût direct' : 'Environ ${formatDecimal(v, maxFractionDigits: 0)} FCFA');

String formatScore(double? v) => v == null ? 'N/D' : '${formatDecimal(v)} / 100';

const _months = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

/// « 2026-11-30 » → « 30 novembre 2026 ».
String formatIsoDate(String iso) {
  final p = iso.substring(0, 10).split('-').map(int.parse).toList();
  return '${p[2]} ${_months[p[1] - 1]} ${p[0]}';
}

/// États d'une recommandation autres que « ouverte » (parité Web).
const recommendationStatusLabels = {'accepted': 'Retenue dans le plan', 'dismissed': 'Écartée', 'done': 'Réalisée'};

/// Libellés du filtre d'état de l'écran Conseils (parité Web).
const recommendationStatusFilterLabels = {
  'open': 'Pas encore dans un plan',
  'accepted': 'Retenues dans un plan',
  'done': 'Réalisées',
  'dismissed': 'Écartées',
};
