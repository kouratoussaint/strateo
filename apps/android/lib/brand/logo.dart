import '../tools/image_header.dart';

import 'dart:convert';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:image/image.dart' as img;

/// Logos (parité Web, ADR-0033) : l'image choisie est réduite sur l'appareil à 400 px au plus de côté, réencodée en
/// PNG (ce qui supprime ses métadonnées, dont une éventuelle position GPS) et refusée au-delà de 200 Ko.
const logoMaxSide = 400;
const logoMaxBytes = 200 * 1024;
const logoInputMaxBytes = 10 * 1024 * 1024;

class Logo {
  const Logo({required this.png, required this.sha256});

  /// PNG en base64 (sans préfixe « data: »).
  final String png;
  final String sha256;

  Uint8List get bytes => base64Decode(png);

  Map<String, Object?> toJson() => {'png': png, 'sha256': sha256};

  @override
  bool operator ==(Object other) => other is Logo && other.png == png && other.sha256 == sha256;

  @override
  int get hashCode => Object.hash(png, sha256);
}

enum LogoErrorKind { type, inputTooBig, unreadable, tooBig }

class LogoError implements Exception {
  const LogoError(this.kind);
  final LogoErrorKind kind;

  @override
  String toString() => 'LogoError($kind)';
}

const logoErrorMessages = {
  LogoErrorKind.type: 'Format non pris en charge : choisissez une image PNG, JPEG ou WebP.',
  LogoErrorKind.inputTooBig: 'Image trop lourde ou trop grande (10 Mo et 8 192 px de côté au plus).',
  LogoErrorKind.unreadable: 'Image illisible : le fichier est peut-être endommagé.',
  LogoErrorKind.tooBig:
      'Logo trop détaillé, même réduit à 400 px (200 Ko au plus) : essayez une version plus simple du logo.',
};

enum ImageFormat { png, jpeg, webp }

/// Format reconnu par la signature du fichier (jamais par son nom).
ImageFormat? sniffImage(List<int> bytes) {
  int at(int i) => i < bytes.length ? bytes[i] : -1;
  const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if ([for (var i = 0; i < 8; i++) at(i) == pngSig[i]].every((ok) => ok)) return ImageFormat.png;
  if (at(0) == 0xff && at(1) == 0xd8 && at(2) == 0xff) return ImageFormat.jpeg;
  if (bytes.length >= 12 &&
      String.fromCharCodes(bytes.sublist(0, 4)) == 'RIFF' &&
      String.fromCharCodes(bytes.sublist(8, 12)) == 'WEBP') {
    return ImageFormat.webp;
  }
  return null;
}

/// Dimensions réduites (proportions conservées, jamais agrandies).
({int width, int height}) fitWithin(int width, int height, [int max = logoMaxSide]) {
  final scale = width > height ? max / width : max / height;
  final s = scale < 1 ? scale : 1.0;
  int clamp(double v) => v.round() < 1 ? 1 : v.round();
  return (width: clamp(width * s), height: clamp(height * s));
}

/// Décodage, réduction et réencodage PNG (bibliothèque image, en Dart : identique sur tous les appareils).
Uint8List reduceToPng(Uint8List bytes, ImageFormat format, [int max = logoMaxSide]) {
  final decoded = switch (format) {
    ImageFormat.png => img.decodePng(bytes),
    ImageFormat.jpeg => img.decodeJpg(bytes),
    ImageFormat.webp => img.decodeWebP(bytes),
  };
  if (decoded == null) throw const LogoError(LogoErrorKind.unreadable);
  // Orientation EXIF appliquée avant de supprimer les métadonnées (photo prise de travers).
  final oriented = img.bakeOrientation(decoded);
  final size = fitWithin(oriented.width, oriented.height, max);
  final resized = size.width == oriented.width && size.height == oriented.height
      ? oriented
      : img.copyResize(oriented, width: size.width, height: size.height, interpolation: img.Interpolation.average);
  // Nouvelle image sans métadonnées (EXIF, ICC, textes).
  final clean = img.Image.from(resized)
    ..exif = img.ExifData()
    ..iccProfile = null
    ..textData = null;
  return img.encodePng(clean, level: 9);
}

/// Prépare un logo à partir du fichier choisi : contrôles, réduction, empreinte.
Logo prepareLogo(Uint8List bytes, {Uint8List Function(Uint8List, ImageFormat)? reduce}) {
  if (bytes.length > logoInputMaxBytes) throw const LogoError(LogoErrorKind.inputTooBig);
  final format = sniffImage(bytes);
  if (format == null) throw const LogoError(LogoErrorKind.type);
  // Dimensions lues dans l'en-tête avant tout décodage (ADR-0052).
  final header = readImageHeader(bytes);
  if (header == null) throw const LogoError(LogoErrorKind.unreadable);
  if (exceedsImageLimits(header.width, header.height)) throw const LogoError(LogoErrorKind.inputTooBig);
  Uint8List png;
  try {
    png = (reduce ?? reduceToPng)(bytes, format);
  } on Object {
    throw const LogoError(LogoErrorKind.unreadable);
  }
  if (sniffImage(png) != ImageFormat.png) throw const LogoError(LogoErrorKind.unreadable);
  if (png.length > logoMaxBytes) throw const LogoError(LogoErrorKind.tooBig);
  return Logo(png: base64Encode(png), sha256: sha256.convert(png).toString());
}
