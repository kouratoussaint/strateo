import 'dart:typed_data';

import 'package:image/image.dart' as img;
import 'package:strateo_visual_engine/strateo_visual_engine.dart';

import 'image_header.dart';

/// Image illisible ou trop grande pour l'analyse (message affichable).
class ImageDecodeError implements Exception {
  const ImageDecodeError(this.message);
  final String message;

  @override
  String toString() => message;
}

/// Fichier image accepté pour l'analyse (au-delà : refusé avant toute lecture des pixels, parité Web).
const imageMaxBytes = 30 * 1024 * 1024;

const _unreadable = ImageDecodeError(
  'Ce fichier n’a pas pu être lu comme une image (formats courants : JPEG, PNG, WebP).',
);

/// Décode une image sur l'appareil (parité Web : orientation EXIF appliquée, pixels RGBA 8 bits non prémultipliés).
/// Poids et dimensions de l'en-tête vérifiés avant tout décodage (ADR-0052).
RgbaImage decodeImageBytes(Uint8List bytes) {
  if (bytes.length > imageMaxBytes) throw const ImageDecodeError('Image trop lourde (30 Mo au plus).');
  final header = readImageHeader(bytes);
  if (header == null) throw _unreadable;
  if (exceedsImageLimits(header.width, header.height)) {
    throw ImageDecodeError('Image trop grande (${header.width} × ${header.height} px) : $maxSide px de côté au plus.');
  }
  final decoded = img.decodeImage(bytes);
  if (decoded == null) throw _unreadable;
  final oriented = img.bakeOrientation(decoded);
  final w = oriented.width;
  final h = oriented.height;
  if (exceedsImageLimits(w, h)) {
    throw ImageDecodeError('Image trop grande ($w × $h px) : $maxSide px de côté au plus.');
  }
  final rgba = oriented.convert(format: img.Format.uint8, numChannels: 4, alpha: 255);
  return RgbaImage(
    width: w,
    height: h,
    data: rgba.getBytes(order: img.ChannelOrder.rgba),
  );
}
