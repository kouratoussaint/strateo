import 'dart:isolate';
import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:strateo_visual_engine/strateo_visual_engine.dart' show RgbaImage;
import 'package:supabase_flutter/supabase_flutter.dart' as sb;
import 'package:url_launcher/url_launcher.dart';

import '../auth/auth_types.dart';
import '../auth/supabase_auth_gateway.dart';
import '../config/supabase_config.dart';
import '../data/account.dart';
import '../brand/logo.dart';
import '../data/audits.dart';
import '../data/brand.dart';
import '../data/notifications.dart';
import '../data/versions.dart';
import '../data/plans.dart';
import '../data/profiles.dart';
import '../data/social.dart';
import '../data/social_search.dart';
import '../data/workspace_detail.dart';
import '../data/workspaces.dart';
import '../imports/file_source.dart';
import '../imports/page_image.dart';
import '../imports/pdf.dart';
import '../offline/connectivity.dart';
import '../offline/outbox.dart';
import '../offline/read_cache.dart';
import '../report/share.dart';
import '../tools/decode_image.dart';
import '../imports/ocr.dart';
import '../imports/ocr_tesseract.dart';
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
    required this.brand,
    required this.notifications,
    required this.settings,
    required this.themeStore,
    this.reportSharer = const PrintingReportSharer(),
    this.fileSource = const SystemFileSource(),
    FeedbackDevice? feedbackDevice,
    OutboxStore? outbox,
    NetworkStatus? network,
    ReadCache? readCache,
    Future<Logo> Function(Uint8List bytes)? prepareLogoBytes,
    Future<RgbaImage> Function(Uint8List bytes)? decodeImage,
    Future<PdfText> Function(Uint8List bytes)? readPdf,
    Future<PdfScanFiles> Function(Uint8List bytes)? scanPdf,
    OcrEngine? ocr,
    SocialSearchRepository? socialSearch,
    Future<bool> Function(Uri url)? openUrl,
  }) : socialSearch = socialSearch ?? const _NoSocialSearch(),
       openUrl = openUrl ?? _openExternal,
       prepareLogoBytes = prepareLogoBytes ?? _prepareInBackground,
       ocr = ocr ?? TesseractOcr(),
       decodeImage = decodeImage ?? _decodeInBackground,
       readPdf = readPdf ?? _readPdfInBackground,
       scanPdf = scanPdf ?? _scanPdfInBackground,
       feedbackDevice = feedbackDevice ?? SystemFeedbackDevice(),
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

  /// Kit de marque et logo du préparateur (ADR-0033).
  final BrandRepository brand;

  /// Notifications : rappels des tâches et audits synchronisés (ADR-0037).
  final NotificationRepository notifications;

  /// Réglages publics : versions publiées des applications (ADR-0038).
  final SettingsRepository settings;

  /// Préparation d'un logo (réduction, réencodage) hors du fil de l'interface ; remplaçable en test.
  final Future<Logo> Function(Uint8List bytes) prepareLogoBytes;

  /// Décodage d'une image pour l'outil visuel (pixels RGBA), hors du fil de l'interface ; remplaçable en test.
  final Future<RgbaImage> Function(Uint8List bytes) decodeImage;

  /// Texte d'un PDF textuel (ADR-0036), lu hors du fil d'interface ; remplaçable en test.
  final Future<PdfText> Function(Uint8List bytes) readPdf;

  /// Pages d'un PDF scanné, extraites et encodées hors du fil d'interface (ADR-0047) ; remplaçable en test.
  final Future<PdfScanFiles> Function(Uint8List bytes) scanPdf;

  /// Lecture du texte des captures sur l'appareil (Tesseract, ADR-0044) ; remplaçable en test.
  final OcrEngine ocr;

  /// Recherche d'un profil et lecture de ses données publiques par l'API officielle du réseau (ADR-0048).
  final SocialSearchRepository socialSearch;

  /// Ouverture d'une adresse dans le navigateur (connexion Facebook, ADR-0056) ; remplaçable en test.
  final Future<bool> Function(Uri url) openUrl;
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
      brand: SupabaseBrandRepository(client, readCache),
      notifications: SupabaseNotificationRepository(client, readCache),
      settings: SupabaseSettingsRepository(client, readCache),
      socialSearch: SupabaseSocialSearchRepository(client),
      themeStore: themeStore,
      network: network,
      readCache: readCache,
    );
  }
}

/// Décodage et réduction d'une grande image : plusieurs centaines de millisecondes, hors du fil de l'interface.
Future<Logo> _prepareInBackground(Uint8List bytes) => Isolate.run(() => prepareLogo(bytes));
Future<RgbaImage> _decodeInBackground(Uint8List bytes) => Isolate.run(() => decodeImageBytes(bytes));
Future<PdfText> _readPdfInBackground(Uint8List bytes) => Isolate.run(() => readPdfText(bytes));
Future<PdfScanFiles> _scanPdfInBackground(Uint8List bytes) => Isolate.run(() => readPdfPageFiles(bytes));

Future<bool> _openExternal(Uri url) => launchUrl(url, mode: LaunchMode.externalApplication);

/// Sans serveur configuré : recherche indisponible, expliquée (la saisie reste possible).
class _NoSocialSearch implements SocialSearchRepository {
  const _NoSocialSearch();

  @override
  Future<List<SocialChannel>> search(Platform platform, String query) =>
      Future.error(const SocialSearchError(SocialSearchErrorKind.unavailable));

  @override
  Future<SocialRead> read(Platform platform, String id, String since, String until) =>
      Future.error(const SocialSearchError(SocialSearchErrorKind.unavailable));

  @override
  FacebookRepository get facebook => const _NoFacebook();
}

class _NoFacebook implements FacebookRepository {
  const _NoFacebook();

  static Future<T> _off<T>() => Future.error(const SocialSearchError(SocialSearchErrorKind.unavailable));

  @override
  Future<FacebookLogin> connect(String? origin) => _off();

  @override
  Future<List<FacebookPage>> pages(String connection) => _off();

  @override
  Future<void> disconnect(String connection) async {}

  @override
  Future<List<FacebookPage>> search(String query) => _off();

  @override
  Future<FacebookRead> read(String id, String since, String until, String? connection) => _off();
}

/// Fourni par `ProviderScope(overrides: …)` au démarrage ou dans les tests.
final servicesProvider = Provider<AppServices>((ref) => throw StateError('Services non fournis'));
