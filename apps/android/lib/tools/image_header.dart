import 'dart:typed_data';

import 'package:strateo_visual_engine/strateo_visual_engine.dart' show maxPixels, maxSide;

/// Dimensions lues dans l'en-tête d'une image, sans la décoder (ADR-0052, parité Web `src/lib/image-header.ts`) : une
/// image de quelques Ko peut annoncer 30 000 × 30 000 pixels (« bombe de décompression ») et saturer la mémoire si on
/// la décode d'abord. PNG, JPEG, WebP (VP8, VP8L, VP8X) et GIF.
class ImageHeader {
  const ImageHeader(this.format, this.width, this.height);

  final String format;
  final int width;
  final int height;

  @override
  bool operator ==(Object other) =>
      other is ImageHeader && other.format == format && other.width == width && other.height == height;

  @override
  int get hashCode => Object.hash(format, width, height);

  @override
  String toString() => '$format $width × $height';
}

int _be16(Uint8List b, int o) => (b[o] << 8) | b[o + 1];
int _be32(Uint8List b, int o) => (_be16(b, o) << 16) | _be16(b, o + 2);
int _le16(Uint8List b, int o) => b[o] | (b[o + 1] << 8);
int _le24(Uint8List b, int o) => _le16(b, o) | (b[o + 2] << 16);
bool _ascii(Uint8List b, int o, String s) {
  for (var i = 0; i < s.length; i++) {
    if (b[o + i] != s.codeUnitAt(i)) return false;
  }
  return true;
}

ImageHeader? _sized(String format, int width, int height) =>
    width > 0 && height > 0 ? ImageHeader(format, width, height) : null;

/// En-tête lu ; null si le format n'est pas reconnu ou si l'en-tête est tronqué ou incohérent.
ImageHeader? readImageHeader(Uint8List b) {
  if (b.length >= 24 && _be32(b, 0) == 0x89504e47 && _be32(b, 4) == 0x0d0a1a0a && _ascii(b, 12, 'IHDR')) {
    return _sized('png', _be32(b, 16), _be32(b, 20));
  }
  if (b.length >= 10 && (_ascii(b, 0, 'GIF87a') || _ascii(b, 0, 'GIF89a'))) {
    return _sized('gif', _le16(b, 6), _le16(b, 8));
  }
  if (b.length >= 30 && _ascii(b, 0, 'RIFF') && _ascii(b, 8, 'WEBP')) {
    if (_ascii(b, 12, 'VP8 ') && b[23] == 0x9d && b[24] == 0x01 && b[25] == 0x2a) {
      return _sized('webp', _le16(b, 26) & 0x3fff, _le16(b, 28) & 0x3fff);
    }
    if (_ascii(b, 12, 'VP8L') && b[20] == 0x2f) {
      final bits = _le16(b, 21) | (_le16(b, 23) << 16);
      return _sized('webp', (bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1);
    }
    if (_ascii(b, 12, 'VP8X')) return _sized('webp', _le24(b, 24) + 1, _le24(b, 27) + 1);
    return null;
  }
  if (b.length >= 4 && b[0] == 0xff && b[1] == 0xd8) {
    var p = 2;
    while (p + 4 <= b.length) {
      if (b[p] != 0xff) return null;
      final marker = b[p + 1];
      if (marker == 0xff) {
        p += 1; // octet de remplissage
        continue;
      }
      if (marker == 0xd8 || marker == 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        p += 2;
        continue;
      }
      if (marker == 0xd9 || marker == 0xda) return null; // fin ou données avant toute dimension
      final length = _be16(b, p + 2);
      if (length < 2) return null;
      final sof = marker >= 0xc0 && marker <= 0xcf && marker != 0xc4 && marker != 0xc8 && marker != 0xcc;
      if (sof) return p + 9 <= b.length ? _sized('jpeg', _be16(b, p + 7), _be16(b, p + 5)) : null;
      p += 2 + length;
    }
  }
  return null;
}

/// Vrai si l'image dépasse les limites d'analyse (8 192 px de côté, 40 mégapixels).
bool exceedsImageLimits(int width, int height) => width > maxSide || height > maxSide || width * height > maxPixels;
