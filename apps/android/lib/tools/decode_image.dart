import 'dart:typed_data';

import 'package:image/image.dart' as img;
import 'package:strateo_visual_engine/strateo_visual_engine.dart';

/// Image illisible ou trop grande pour l'analyse (message affichable).
class ImageDecodeError implements Exception {
  const ImageDecodeError(this.message);
  final String message;

  @override
  String toString() => message;
}

/// Décode une image sur l'appareil (parité Web : orientation EXIF appliquée, pixels RGBA 8 bits non prémultipliés).
RgbaImage decodeImageBytes(Uint8List bytes) {
  final decoded = img.decodeImage(bytes);
  if (decoded == null) {
    throw const ImageDecodeError('Ce fichier n’a pas pu être lu comme une image (formats courants : JPEG, PNG, WebP).');
  }
  final oriented = img.bakeOrientation(decoded);
  final w = oriented.width;
  final h = oriented.height;
  if (w > maxSide || h > maxSide || w * h > maxPixels) {
    throw ImageDecodeError('Image trop grande ($w × $h px) : $maxSide px de côté au plus.');
  }
  final rgba = oriented.convert(format: img.Format.uint8, numChannels: 4, alpha: 255);
  return RgbaImage(
    width: w,
    height: h,
    data: rgba.getBytes(order: img.ChannelOrder.rgba),
  );
}
