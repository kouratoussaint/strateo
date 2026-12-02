import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart' as sb;

import '../auth/auth_types.dart';
import '../auth/supabase_auth_gateway.dart';
import '../config/supabase_config.dart';
import '../data/account.dart';
import '../data/audits.dart';
import '../data/plans.dart';
import '../data/profiles.dart';
import '../data/workspace_detail.dart';
import '../data/workspaces.dart';
import '../imports/file_source.dart';
import '../offline/connectivity.dart';
import '../offline/outbox.dart';
import '../offline/read_cache.dart';
import '../report/share.dart';
import 'feedback.dart';
import 'theme_store.dart';

/// Services de l'application, injectés pour être remplacés par des doubles dans les tests.
class AppServices {
  AppServices({
    required this.auth,
    required this.profiles,
    required this.workspaces,
    required this.workspaceDetail,
    required this.audits,
    required this.plans,
    required this.account,
    required this.themeStore,
    this.reportSharer = const PrintingReportSharer(),
    this.fileSource = const SystemFileSource(),
    FeedbackDevice? feedbackDevice,
    OutboxStore? outbox,
    NetworkStatus? network,
    ReadCache? readCache,
  }) : feedbackDevice = feedbackDevice ?? SystemFeedbackDevice(),
       outbox = outbox ?? FileOutboxStore(),
       network = network ?? SystemNetworkStatus(),
       readCache = readCache ?? MemoryReadCache();

  final AuthGateway auth;
  final ProfileRepository profiles;
  final WorkspaceRepository workspaces;
  final WorkspaceDetailRepository workspaceDetail;
  final AuditRepository audits;
  final PlanRepository plans;
  final AccountRepository account;
  final ThemeStore themeStore;
  final ReportSharer reportSharer;
  final FileSource fileSource;
  final FeedbackDevice feedbackDevice;

  /// File d'attente des enregistrements faits hors connexion (ADR-0029).
  final OutboxStore outbox;
  final NetworkStatus network;

  /// Copie des lectures réussies, relue sans réseau et supprimée à la déconnexion (ADR-0031).
  final ReadCache readCache;

  /// Initialise Supabase (flux PKCE, session chiffrée, liens de retour détectés).
  static Future<AppServices> supabase(SupabasePublicConfig config, ThemeStore themeStore) async {
    final instance = await sb.Supabase.initialize(
      url: config.url,
      publishableKey: config.publishableKey,
      authOptions: const sb.FlutterAuthClientOptions(
        authFlowType: sb.AuthFlowType.pkce,
        localStorage: SecureSessionStorage(),
        pkceAsyncStorage: SecurePkceStorage(),
      ),
    );
    final client = instance.client;
    final network = SystemNetworkStatus();
    final readCache = FileReadCache(isOnline: network.isOnline);
    return AppServices(
      auth: SupabaseAuthGateway(client.auth),
      profiles: SupabaseProfileRepository(client, readCache),
      workspaces: SupabaseWorkspaceRepository(client, readCache),
      workspaceDetail: SupabaseWorkspaceDetailRepository(client, readCache),
      audits: SupabaseAuditRepository(client, readCache),
      plans: SupabasePlanRepository(client, readCache),
      account: SupabaseAccountRepository(client),
      themeStore: themeStore,
      network: network,
      readCache: readCache,
    );
  }
}

/// Fourni par `ProviderScope(overrides: …)` au démarrage ou dans les tests.
final servicesProvider = Provider<AppServices>((ref) => throw StateError('Services non fournis'));
