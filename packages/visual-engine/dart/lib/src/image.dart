import 'dart:math' as math;
import 'dart:typed_data';

import 'color.dart';
import 'formats.g.dart';

/// Image décodée par l'application : RGBA 8 bits, alpha NON prémultiplié (Flutter : ImageByteFormat.rawStraightRgba).
class RgbaImage {
  const RgbaImage({required this.width, required this.height, required this.data});
  final int width;
  final int height;
  final List<int> data;
}

const int maxSide = 8192;
const int maxPixels = 40000000;
const int defaultAnalysisSide = 512;
const int defaultPaletteSize = 6;
const int maxPaletteSize = 12;
const double defaultBrandDeltaE = 10;
const int darkClipMax = 7;
const int lightClipMin = 248;
const int maxRegionPixels = 4000000;

class PaletteColor {
  const PaletteColor(this.hex, this.share);
  final String hex;

  /// Part des pixels opaques (%).
  final double share;
  Map<String, Object?> toJson() => {'hex': hex, 'share': share};
}

class BrandMatch extends PaletteColor {
  const BrandMatch(super.hex, super.share, this.nearestBrand, this.deltaE);
  final String nearestBrand;
  final double deltaE;
  @override
  Map<String, Object?> toJson() => {'hex': hex, 'share': share, 'nearestBrand': nearestBrand, 'deltaE': deltaE};
}

class FormatMatch {
  const FormatMatch(this.id, this.platform, this.usage, this.meetsRecommendedSize);
  final String id;
  final String platform;
  final String usage;
  final bool meetsRecommendedSize;
  Map<String, Object?> toJson() => {
    'id': id,
    'platform': platform,
    'usage': usage,
    'meetsRecommendedSize': meetsRecommendedSize,
  };
}

enum Orientation { square, portrait, landscape }

class ImageAnalysisOptions {
  const ImageAnalysisOptions({
    this.background = '#FFFFFF',
    this.paletteSize = defaultPaletteSize,
    this.brandColors,
    this.brandDeltaE = defaultBrandDeltaE,
    this.analysisSide = defaultAnalysisSide,
  });

  factory ImageAnalysisOptions.fromJson(Map<String, Object?> json) => ImageAnalysisOptions(
    background: json['background'] as String? ?? '#FFFFFF',
    paletteSize: json['paletteSize'] as int? ?? defaultPaletteSize,
    brandColors: (json['brandColors'] as List<Object?>?)?.map((e) => e! as String).toList(),
    brandDeltaE: (json['brandDeltaE'] as num?)?.toDouble() ?? defaultBrandDeltaE,
    analysisSide: json['analysisSide'] as int? ?? defaultAnalysisSide,
  );

  final String background;
  final int paletteSize;
  final List<String>? brandColors;
  final double brandDeltaE;
  final int analysisSide;
}

class ImageAnalysis {
  const ImageAnalysis({
    required this.width,
    required this.height,
    required this.aspectRatio,
    required this.orientation,
    required this.megapixels,
    required this.analyzedWidth,
    required this.analyzedHeight,
    required this.transparentShare,
    required this.meanLuminance,
    required this.rmsContrast,
    required this.darkClipping,
    required this.lightClipping,
    required this.sharpness,
    required this.colorfulness,
    required this.palette,
    required this.brandMatches,
    required this.brandCoverage,
    required this.formats,
  });

  final int width;
  final int height;
  final double aspectRatio;
  final Orientation orientation;
  final double megapixels;
  final int analyzedWidth;
  final int analyzedHeight;
  final double transparentShare;
  final double meanLuminance;
  final double rmsContrast;
  final double darkClipping;
  final double lightClipping;
  final double? sharpness;
  final double colorfulness;
  final List<PaletteColor> palette;
  final List<BrandMatch>? brandMatches;
  final double? brandCoverage;
  final List<FormatMatch> formats;

  Map<String, Object?> toJson() => {
    'width': width,
    'height': height,
    'aspectRatio': aspectRatio,
    'orientation': orientation.name,
    'megapixels': megapixels,
    'analyzedWidth': analyzedWidth,
    'analyzedHeight': analyzedHeight,
    'transparentShare': transparentShare,
    'meanLuminance': meanLuminance,
    'rmsContrast': rmsContrast,
    'darkClipping': darkClipping,
    'lightClipping': lightClipping,
    'sharpness': sharpness,
    'colorfulness': colorfulness,
    'palette': [for (final p in palette) p.toJson()],
    'brandMatches': brandMatches == null ? null : [for (final m in brandMatches!) m.toJson()],
    'brandCoverage': brandCoverage,
    'formats': [for (final f in formats) f.toJson()],
  };
}

class Region {
  const Region({required this.x, required this.y, required this.width, required this.height});
  factory Region.fromJson(Map<String, Object?> json) =>
      Region(x: json['x']! as int, y: json['y']! as int, width: json['width']! as int, height: json['height']! as int);
  final int x;
  final int y;
  final int width;
  final int height;
}

class RegionContrast {
  const RegionContrast({
    required this.separable,
    required this.ratio,
    required this.dark,
    required this.light,
    required this.darkShare,
    required this.threshold,
  });
  final bool separable;
  final double ratio;
  final String dark;
  final String light;
  final double darkShare;
  final int threshold;
  Map<String, Object?> toJson() => {
    'separable': separable,
    'ratio': ratio,
    'dark': dark,
    'light': light,
    'darkShare': darkShare,
    'threshold': threshold,
  };
}

/// Luminance 8 bits entière (coefficients BT.601 arrondis), identique en TypeScript.
int luma8(int r, int g, int b) => (77 * r + 150 * g + 29 * b + 128) >> 8;

void _checkImage(RgbaImage image) {
  final w = image.width;
  final h = image.height;
  if (w < 1 || h < 1 || w > maxSide || h > maxSide) throw VisualInputError('dimensions invalides : $w×$h');
  if (w * h > maxPixels) throw VisualInputError('image trop grande');
  if (image.data.length != w * h * 4) throw VisualInputError('taille des données RGBA incohérente');
  if (image.data is! Uint8List) {
    for (final v in image.data) {
      if (v < 0 || v > 255) throw VisualInputError('composante hors de 0–255');
    }
  }
}

int _over(int c, int a, int bg) => (c * a + bg * (255 - a) + 127) ~/ 255;
int _roundDiv(int sum, int n) => (2 * sum + n) ~/ (2 * n);

class _Reduced {
  const _Reduced(this.width, this.height, this.rgb, this.alpha);
  final int width;
  final int height;
  final Uint8List rgb;
  final Uint8List alpha;
}

_Reduced _reduce(RgbaImage image, Rgb bg, int side) {
  final width = image.width;
  final height = image.height;
  final data = image.data;
  final f = math.max(1, (math.max(width, height) / side).ceil());
  final ow = (width / f).ceil();
  final oh = (height / f).ceil();
  final rgb = Uint8List(ow * oh * 3);
  final alpha = Uint8List(ow * oh);
  for (var oy = 0; oy < oh; oy++) {
    for (var ox = 0; ox < ow; ox++) {
      var sr = 0, sg = 0, sb = 0, sa = 0, n = 0;
      final yEnd = math.min(height, (oy + 1) * f);
      final xEnd = math.min(width, (ox + 1) * f);
      for (var y = oy * f; y < yEnd; y++) {
        for (var x = ox * f; x < xEnd; x++) {
          final i = (y * width + x) * 4;
          final a = data[i + 3];
          sr += _over(data[i], a, bg.$1);
          sg += _over(data[i + 1], a, bg.$2);
          sb += _over(data[i + 2], a, bg.$3);
          sa += a;
          n++;
        }
      }
      final o = oy * ow + ox;
      rgb[o * 3] = _roundDiv(sr, n);
      rgb[o * 3 + 1] = _roundDiv(sg, n);
      rgb[o * 3 + 2] = _roundDiv(sb, n);
      alpha[o] = _roundDiv(sa, n);
    }
  }
  return _Reduced(ow, oh, rgb, alpha);
}

class _Box {
  const _Box(this.bins, this.count);
  final List<int> bins;
  final int count;
}

const List<int> _binShifts = [10, 5, 0];
int _binChannel(int bin, int c) => (bin >> _binShifts[c]) & 31;

List<PaletteColor> _medianCut(_Reduced img, int size) {
  final count = Int64List(32768);
  final sums = Int64List(32768 * 3);
  var total = 0;
  final n = img.width * img.height;
  for (var p = 0; p < n; p++) {
    if (img.alpha[p] < 128) continue;
    final r = img.rgb[p * 3];
    final g = img.rgb[p * 3 + 1];
    final b = img.rgb[p * 3 + 2];
    final bin = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    count[bin] += 1;
    sums[bin * 3] += r;
    sums[bin * 3 + 1] += g;
    sums[bin * 3 + 2] += b;
    total++;
  }
  if (total == 0) return const [];
  final boxes = <_Box>[
    _Box([
      for (var bin = 0; bin < 32768; bin++)
        if (count[bin] > 0) bin,
    ], total),
  ];

  int range(List<int> bins, int c) {
    var lo = 31;
    var hi = 0;
    for (final bin in bins) {
      final v = _binChannel(bin, c);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    return hi - lo;
  }

  while (boxes.length < size) {
    var pick = -1;
    for (var i = 0; i < boxes.length; i++) {
      if (boxes[i].bins.length < 2) continue;
      if (pick == -1 || boxes[i].count > boxes[pick].count) pick = i;
    }
    if (pick == -1) break;
    final box = boxes[pick];
    var channel = 0;
    var best = -1;
    for (var c = 0; c < 3; c++) {
      final r = range(box.bins, c);
      if (r > best) {
        best = r;
        channel = c;
      }
    }
    final sorted = [...box.bins]
      ..sort((a, b) {
        final d = _binChannel(a, channel) - _binChannel(b, channel);
        return d != 0 ? d : a - b;
      });
    var acc = 0;
    var cut = 0;
    while (cut < sorted.length && acc * 2 < box.count) {
      acc += count[sorted[cut]];
      cut++;
    }
    cut = math.min(math.max(cut, 1), sorted.length - 1);
    final left = sorted.sublist(0, cut);
    final right = sorted.sublist(cut);
    var leftCount = 0;
    for (final bin in left) {
      leftCount += count[bin];
    }
    boxes.replaceRange(pick, pick + 1, [_Box(left, leftCount), _Box(right, box.count - leftCount)]);
  }

  final colors = [
    for (final box in boxes)
      () {
        var r = 0, g = 0, b = 0;
        for (final bin in box.bins) {
          r += sums[bin * 3];
          g += sums[bin * 3 + 1];
          b += sums[bin * 3 + 2];
        }
        return (
          hex: toHex((_roundDiv(r, box.count), _roundDiv(g, box.count), _roundDiv(b, box.count))),
          count: box.count,
        );
      }(),
  ]..sort((a, b) => a.count != b.count ? b.count - a.count : a.hex.compareTo(b.hex));
  return [for (final c in colors) PaletteColor(c.hex, (c.count / total) * 100)];
}

/// Formats recommandés dont le rapport largeur/hauteur correspond (tolérance relative du référentiel).
List<FormatMatch> matchFormats(int width, int height) {
  final ratio = width / height;
  return [
    for (final f in recommendedFormats)
      if (((ratio - f.width / f.height).abs() / (f.width / f.height)) <= ratioTolerance + 1e-9)
        FormatMatch(f.id, f.platform, f.usage, width >= f.width && height >= f.height),
  ];
}

/// Mesures déterministes d'une image (miroir de analyzeImage en TypeScript).
ImageAnalysis analyzeImage(RgbaImage image, [ImageAnalysisOptions options = const ImageAnalysisOptions()]) {
  _checkImage(image);
  final size = options.paletteSize;
  if (size < 1 || size > maxPaletteSize) throw VisualInputError('taille de palette invalide');
  final side = options.analysisSide;
  if (side < 16 || side > 2048) throw VisualInputError('côté d’analyse invalide');
  final maxDeltaE = options.brandDeltaE;
  if (!maxDeltaE.isFinite || maxDeltaE <= 0 || maxDeltaE > 100) throw VisualInputError('seuil ΔE invalide');
  final brand = options.brandColors?.map((h) => toHex(parseHex(h))).toList();
  if (brand != null && (brand.isEmpty || brand.length > 24)) throw VisualInputError('1 à 24 couleurs de marque');
  final bg = parseHex(options.background);
  final width = image.width;
  final height = image.height;
  final data = image.data;

  var transparent = 0;
  for (var i = 3; i < data.length; i += 4) {
    if (data[i] < 255) transparent++;
  }

  final img = _reduce(image, bg, side);
  final n = img.width * img.height;
  final lum = Float64List(n);
  final y8 = Uint8List(n);
  var lumSum = 0.0;
  var dark = 0;
  var light = 0;
  var rgSum = 0.0;
  var ybSum = 0.0;
  for (var p = 0; p < n; p++) {
    final r = img.rgb[p * 3];
    final g = img.rgb[p * 3 + 1];
    final b = img.rgb[p * 3 + 2];
    final l = 0.2126 * srgbToLinear[r] + 0.7152 * srgbToLinear[g] + 0.0722 * srgbToLinear[b];
    lum[p] = l;
    lumSum += l;
    final y = luma8(r, g, b);
    y8[p] = y;
    if (y <= darkClipMax) dark++;
    if (y >= lightClipMin) light++;
    rgSum += r - g;
    ybSum += 0.5 * (r + g) - b;
  }
  final lumMean = lumSum / n;
  final rgMean = rgSum / n;
  final ybMean = ybSum / n;
  var lumVar = 0.0;
  var rgVar = 0.0;
  var ybVar = 0.0;
  for (var p = 0; p < n; p++) {
    final r = img.rgb[p * 3];
    final g = img.rgb[p * 3 + 1];
    final b = img.rgb[p * 3 + 2];
    final dl = lum[p] - lumMean;
    final drg = r - g - rgMean;
    final dyb = 0.5 * (r + g) - b - ybMean;
    lumVar += dl * dl;
    rgVar += drg * drg;
    ybVar += dyb * dyb;
  }
  lumVar /= n;
  rgVar /= n;
  ybVar /= n;

  double? sharpness;
  if (img.width >= 3 && img.height >= 3) {
    var s = 0, sq = 0, m = 0;
    for (var y = 1; y < img.height - 1; y++) {
      for (var x = 1; x < img.width - 1; x++) {
        final o = y * img.width + x;
        final v = 4 * y8[o] - y8[o - 1] - y8[o + 1] - y8[o - img.width] - y8[o + img.width];
        s += v;
        sq += v * v;
        m++;
      }
    }
    final mean = s / m;
    sharpness = sq / m - mean * mean;
  }

  final palette = _medianCut(img, size);
  List<BrandMatch>? brandMatches;
  double? brandCoverage;
  if (brand != null) {
    final brandLabs = [for (final h in brand) rgbToLab(parseHex(h))];
    brandMatches = [
      for (final c in palette)
        () {
          final lab = rgbToLab(parseHex(c.hex));
          var best = 0;
          var bestDe = deltaE2000(lab, brandLabs[0]);
          for (var i = 1; i < brandLabs.length; i++) {
            final de = deltaE2000(lab, brandLabs[i]);
            if (de < bestDe) {
              bestDe = de;
              best = i;
            }
          }
          return BrandMatch(c.hex, c.share, brand[best], bestDe);
        }(),
    ];
    var coverage = 0.0;
    for (final m in brandMatches) {
      if (m.deltaE <= maxDeltaE) coverage += m.share;
    }
    brandCoverage = coverage;
  }

  final aspectRatio = width / height;
  return ImageAnalysis(
    width: width,
    height: height,
    aspectRatio: aspectRatio,
    orientation: (aspectRatio - 1).abs() <= ratioTolerance
        ? Orientation.square
        : (aspectRatio < 1 ? Orientation.portrait : Orientation.landscape),
    megapixels: (width * height) / 1000000,
    analyzedWidth: img.width,
    analyzedHeight: img.height,
    transparentShare: (transparent / (width * height)) * 100,
    meanLuminance: lumMean * 100,
    rmsContrast: math.sqrt(lumVar) * 100,
    darkClipping: (dark / n) * 100,
    lightClipping: (light / n) * 100,
    sharpness: sharpness,
    colorfulness: math.sqrt(rgVar + ybVar) + 0.3 * math.sqrt(rgMean * rgMean + ybMean * ybMean),
    palette: palette,
    brandMatches: brandMatches,
    brandCoverage: brandCoverage,
    formats: matchFormats(width, height),
  );
}

/// Contraste d'une zone de texte : seuil d'Otsu, puis rapport WCAG entre les couleurs moyennes des deux classes.
RegionContrast regionContrast(RgbaImage image, Region region, {String background = '#FFFFFF'}) {
  _checkImage(image);
  final bg = parseHex(background);
  final x = region.x;
  final y = region.y;
  final rw = region.width;
  final rh = region.height;
  if (x < 0 || y < 0 || rw < 1 || rh < 1 || x + rw > image.width || y + rh > image.height) {
    throw VisualInputError('zone hors de l’image');
  }
  if (rw * rh > maxRegionPixels) throw VisualInputError('zone trop grande');
  final hist = Float64List(256);
  final n = rw * rh;
  final ys = Uint8List(n);
  final rgb = Uint8List(n * 3);
  var k = 0;
  for (var yy = y; yy < y + rh; yy++) {
    for (var xx = x; xx < x + rw; xx++) {
      final i = (yy * image.width + xx) * 4;
      final a = image.data[i + 3];
      final r = _over(image.data[i], a, bg.$1);
      final g = _over(image.data[i + 1], a, bg.$2);
      final b = _over(image.data[i + 2], a, bg.$3);
      rgb[k * 3] = r;
      rgb[k * 3 + 1] = g;
      rgb[k * 3 + 2] = b;
      final l = luma8(r, g, b);
      ys[k] = l;
      hist[l] += 1;
      k++;
    }
  }
  var sumAll = 0.0;
  for (var t = 0; t < 256; t++) {
    sumAll += t * hist[t];
  }
  var w0 = 0.0;
  var sum0 = 0.0;
  var bestVar = 0.0;
  var threshold = -1;
  for (var t = 0; t < 255; t++) {
    w0 += hist[t];
    sum0 += t * hist[t];
    final w1 = n - w0;
    if (w0 == 0 || w1 == 0) continue;
    final d = sum0 / w0 - (sumAll - sum0) / w1;
    final between = w0 * w1 * d * d;
    if (between > bestVar) {
      bestVar = between;
      threshold = t;
    }
  }
  ({Rgb rgb, int count}) mean(bool Function(int) pred) {
    var r = 0, g = 0, b = 0, c = 0;
    for (var p = 0; p < n; p++) {
      if (!pred(ys[p])) continue;
      r += rgb[p * 3];
      g += rgb[p * 3 + 1];
      b += rgb[p * 3 + 2];
      c++;
    }
    return (rgb: (_roundDiv(r, c), _roundDiv(g, c), _roundDiv(b, c)), count: c);
  }

  if (threshold == -1) {
    final hex = toHex(mean((_) => true).rgb);
    return RegionContrast(separable: false, ratio: 1, dark: hex, light: hex, darkShare: 100, threshold: 255);
  }
  final darkClass = mean((l) => l <= threshold);
  final lightClass = mean((l) => l > threshold);
  return RegionContrast(
    separable: true,
    ratio: contrastRatio(darkClass.rgb, lightClass.rgb),
    dark: toHex(darkClass.rgb),
    light: toHex(lightClass.rgb),
    darkShare: (darkClass.count / n) * 100,
    threshold: threshold,
  );
}
