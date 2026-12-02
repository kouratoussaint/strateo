import 'package:flutter_test/flutter_test.dart';
import 'package:strateo_app/audit/readable.dart';
import 'package:strateo_audit_engine/strateo_audit_engine.dart';

/// Parité Web : apps/web/src/audit/readable.test.ts (ADR-0054).
void main() {
  group('audits enregistrés rendus lisibles', () {
    String label(String id) => id == 'COMMERCE_008' ? 'Avis clients visibles' : id;

    test('indicateur : plus aucun code de critère', () {
      expect(
        readableKpi('Critère COMMERCE_008 ≥ 75', label),
        '« Avis clients visibles » noté 75/100 ou plus au prochain audit',
      );
      expect(
        readableKpi('Critère COMMERCE_008 évalué au prochain audit', label),
        '« Avis clients visibles » évalué au prochain audit',
      );
      expect(readableKpi('Taux d’engagement d’au moins 2 %', label), 'Taux d’engagement d’au moins 2 %');
      expect(readableKpi(null, label), isNull);
    });

    test('justification : la grille de notation recopiée disparaît, une observation reste', () {
      final grid = coreScoring.specs.firstWhere((s) => s.note != null).note!;
      expect(readableJustification(grid), isNull);
      expect(readableJustification('Biographie présente : oui'), 'Biographie présente : oui');
      expect(readableJustification(null), isNull);
    });

    test('provenance : dates en français et pluriel accordé', () {
      expect(
        readableProvenance('Statistiques du compte Instagram, 2026-11-01 → 2026-11-30 (saisie)'),
        'Statistiques du compte Instagram, du 1 novembre 2026 au 30 novembre 2026 (saisie)',
      );
      expect(
        readableProvenance('14 publication(s) TikTok, liste complète de la période'),
        '14 publications TikTok, liste complète de la période',
      );
      expect(readableProvenance('1 publication(s) TikTok'), '1 publication TikTok');
      expect(readableProvenance('Publication du 2026-11-03'), 'Publication du 3 novembre 2026');
    });

    test('constats en double : le premier (le plus prioritaire) est gardé', () {
      final list = ['Hashtags trop nombreux', 'Confiance à renforcer', 'hashtags trop nombreux '];
      expect(withoutDuplicates(list, (s) => s), ['Hashtags trop nombreux', 'Confiance à renforcer']);
    });
  });
}
