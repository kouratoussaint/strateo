import 'dart:convert';

import 'package:flutter/services.dart' show rootBundle;
import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

/// Chemin de la copie embarquée du référentiel (identique à frameworks/reference.json, vérifié par test).
const frameworkAsset = 'assets/frameworks/reference.json';

/// Lu une fois par session (le fournisseur Riverpod garde le résultat) : pas de cache du bundle, dont la
/// promesse partagée ne se résout pas d'un test à l'autre.
Future<sc.Framework> loadFramework() async => sc.Framework.fromJson(
  jsonDecode(await rootBundle.loadString(frameworkAsset, cache: false)) as Map<String, Object?>,
);

const dimensionLabels = {
  'profile': 'Profil',
  'visual': 'Visuel',
  'content': 'Contenu',
  'engagement': 'Engagement',
  'regularity': 'Régularité',
  'commerce': 'Commerce',
  'seo': 'Référencement',
  'service': 'Service client',
};

String criterionLabel(sc.Framework f, String id) {
  for (final d in f.dimensions) {
    for (final c in d.criteria) {
      if (c.id == id) return c.label;
    }
  }
  return id;
}

String? criterionDimension(sc.Framework f, String id) {
  for (final d in f.dimensions) {
    if (d.criteria.any((c) => c.id == id)) return d.id;
  }
  return null;
}
