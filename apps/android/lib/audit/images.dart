import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:strateo_visual_engine/strateo_visual_engine.dart';

import 'draft.dart';

/// Nombre maximal de visuels par audit (analyse sur l'appareil, parité Web).
const maxAuditImages = 20;

/// Analyse d'un visuel publié sur l'appareil (ADR-0035) : pixels lus localement, mesures du moteur visuel avec les
/// couleurs du kit de marque. Ni le fichier ni ses pixels ne sont conservés.
Future<ImageDraft> analyzeAuditImage({
  required String key,
  required String name,
  required Uint8List bytes,
  required Future<RgbaImage> Function(Uint8List bytes) decode,
  required List<String> brandColors,
}) async {
  final image = await decode(bytes);
  final a = analyzeImage(image, ImageAnalysisOptions(brandColors: brandColors.isEmpty ? null : brandColors));
  return ImageDraft(
    key: key,
    name: name,
    sha256: sha256.convert(bytes).toString(),
    width: a.width,
    height: a.height,
    brandCoverage: a.brandCoverage,
    darkClipping: a.darkClipping,
    lightClipping: a.lightClipping,
    formats: [for (final f in a.formats) (platform: f.platform, meetsRecommendedSize: f.meetsRecommendedSize)],
  );
}
