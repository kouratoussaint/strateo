import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/data/audits.dart';
import 'package:strateo_app/design/components.dart';
import 'package:strateo_app/features/workspaces/workspace_screen.dart';

/// Éléments visuels (ADR-0055), parité Web : apps/web/src/components/visual/visual.test.tsx.
AuditSummary audit(String id, double? score, {String status = 'completed'}) => AuditSummary(
  id: id,
  workspaceId: 'w',
  type: 'full',
  platform: 'Instagram',
  periodStart: '2026-11-01',
  periodEnd: '2026-11-30',
  status: status,
  completedAt: '2026-12-01T00:00:00Z',
  scoreStatus: score == null ? 'insufficient_coverage' : 'complete',
  globalScore: score,
  coverage: 80,
);

Widget host(Widget child) => MaterialApp(
  home: Scaffold(body: Center(child: child)),
);

void main() {
  test('initiales : avant le tiret descriptif, deux lettres au plus', () {
    expect(initials('Maison Lysa — pagnes tissés de Ouagadougou'), 'ML');
    expect(initials('Faso Style'), 'FS');
    expect(initials('élan'), 'É');
  });

  test('nom canonique des plateformes', () {
    expect(canonicalPlatform('instagram'), 'Instagram');
    expect(canonicalPlatform('Autre'), 'Autre');
  });

  test('évolution du score : deux scores publiés nécessaires, jamais d’écart inventé', () {
    expect(scoreTrend([]), isNull);
    expect(scoreTrend([audit('a', null)]), isNull);
    expect(scoreTrend([audit('b', 64)])?.delta, isNull);
    expect(scoreTrend([audit('c', 64), audit('x', null), audit('d', 52)])?.delta, 12);
    expect(scoreTrend([audit('e', 70, status: 'in_progress'), audit('f', 60)])?.latest.id, 'f');
  });

  testWidgets('anneau : N/D jamais affiché comme 0, annoncé ; décoratif si la valeur est écrite à côté', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    await tester.pumpWidget(host(const StScoreRing(score: null)));
    expect(find.text('N/D'), findsOneWidget);
    expect(find.bySemanticsLabel('Score non disponible'), findsOneWidget);
    await tester.pumpWidget(host(const StScoreRing(score: 64.4)));
    expect(find.bySemanticsLabel('Score 64 sur 100'), findsOneWidget);
    await tester.pumpWidget(host(const StScoreRing(score: 80, decorative: true)));
    expect(find.bySemanticsLabel(RegExp('Score')), findsNothing);
    expect(hueForScore(null), isNull);
    expect(hueForScore(90), StHue.mint);
    handle.dispose();
  });

  testWidgets('pastilles des réseaux : annoncées seulement sur demande ; LinkedIn par ses initiales', (tester) async {
    final handle = tester.ensureSemantics();
    await tester.pumpWidget(host(const StSocialIcon(platform: 'tiktok', label: true)));
    expect(find.bySemanticsLabel('TikTok'), findsOneWidget);
    await tester.pumpWidget(host(const StSocialIcon(platform: 'LinkedIn')));
    expect(find.text('in'), findsOneWidget);
    expect(find.bySemanticsLabel('LinkedIn'), findsNothing);
    handle.dispose();
  });
}
