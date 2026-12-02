import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:strateo_app/data/audits.dart';
import 'package:strateo_app/data/brand.dart';
import 'package:strateo_app/data/notifications.dart';
import 'package:strateo_app/data/plans.dart';
import 'package:strateo_app/data/profiles.dart';
import 'package:strateo_app/data/versions.dart';
import 'package:strateo_app/data/workspace_detail.dart';
import 'package:strateo_app/data/workspaces.dart';
import 'package:supabase_flutter/supabase_flutter.dart' as sb;

/// Contrat des lectures avec la base (ADR-0053, parité Web src/data/rest-contract.test.ts) : chaque lecture des
/// dépôts est appelée avec un client HTTP qui note les requêtes GET sans rien envoyer. La liste est figée dans
/// tests/fixtures/rest/android-selects.json, que la CI rejoue contre l'API de la pile Supabase locale
/// (scripts/check-rest-selects.mjs). Mise à jour : UPDATE_REST_FIXTURES=1 flutter test test/rest_contract_test.dart
void main() {
  test('requêtes d’Android identiques à la liste rejouée par la CI contre la base', () async {
    const id = '00000000-0000-4000-8000-000000000001';
    final seen = <String>{};
    final client = sb.SupabaseClient(
      'http://contrat.local',
      'cle-publique',
      httpClient: MockClient((request) async {
        final url = request.url;
        final select = url.queryParameters['select'];
        if (request.method == 'GET' && url.path.startsWith('/rest/v1/') && select != null) {
          seen.add('${url.path.substring('/rest/v1/'.length)}?select=$select');
        }
        return http.Response('[]', 200, headers: {'content-type': 'application/json'});
      }),
      authOptions: const sb.AuthClientOptions(autoRefreshToken: false),
    );
    final audits = SupabaseAuditRepository(client);
    final plans = SupabasePlanRepository(client);
    final reads = <Future<Object?> Function()>[
      () => audits.listForWorkspace(id),
      () => audits.listAll(),
      () => audits.listRecommendations([id]),
      () => audits.get(id),
      () => plans.openTasks(),
      () => plans.forAudit(id),
      () => SupabaseBrandRepository(client).kit(id),
      () => SupabaseBrandRepository(client).myLogo(id),
      () => SupabaseNotificationRepository(client).list(),
      () => SupabaseNotificationRepository(client).refresh(),
      () => SupabaseProfileRepository(client).get(id),
      () => SupabaseSettingsRepository(client).publishedVersions(),
      () => SupabaseWorkspaceDetailRepository(client).get(id, id),
      () => SupabaseWorkspaceRepository(client).listMine(),
      () => SupabaseWorkspaceRepository(client).sectors(),
    ];
    for (final read in reads) {
      try {
        await read();
      } on Object {
        // Réponse vide : seule la requête envoyée compte ici.
      }
    }
    final selects = seen.toList()..sort();
    expect(selects.length, greaterThan(10));
    final fixture = File('../../tests/fixtures/rest/android-selects.json');
    if (Platform.environment['UPDATE_REST_FIXTURES'] == '1') {
      fixture.writeAsStringSync('${const JsonEncoder.withIndent('  ').convert(selects)}\n');
    }
    expect(selects, (jsonDecode(fixture.readAsStringSync()) as List<Object?>).cast<String>());
  });
}
