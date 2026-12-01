import 'dart:math' as math;

/// Couleurs : sRGB, luminance relative (WCAG), contraste, CIELAB D65, ΔE 2000. Miroir de color.ts.
typedef Rgb = (int, int, int);
typedef Lab = (double, double, double);

class VisualInputError implements Exception {
  VisualInputError(this.message);
  final String message;
  @override
  String toString() => 'VisualInputError: $message';
}

final RegExp _hexRe = RegExp(r'^#([0-9a-fA-F]{6})$');

/// « #RRGGBB » → (r, g, b) ; lève une erreur sinon.
Rgb parseHex(String hex) {
  final m = _hexRe.firstMatch(hex);
  if (m == null) throw VisualInputError('couleur invalide : $hex');
  final v = int.parse(m.group(1)!, radix: 16);
  return ((v >> 16) & 255, (v >> 8) & 255, v & 255);
}

const String _hexDigits = '0123456789ABCDEF';
String toHex(Rgb rgb) {
  final b = StringBuffer('#');
  for (final c in [rgb.$1, rgb.$2, rgb.$3]) {
    b
      ..write(_hexDigits[c >> 4])
      ..write(_hexDigits[c & 15]);
  }
  return b.toString();
}

/// Composante sRGB 8 bits → valeur linéaire (seuil 0,04045).
final List<double> srgbToLinear = List<double>.unmodifiable(
  List<double>.generate(256, (i) {
    final c = i / 255;
    return c <= 0.04045 ? c / 12.92 : math.pow((c + 0.055) / 1.055, 2.4).toDouble();
  }),
);

/// Luminance relative WCAG (0–1).
double relativeLuminance(Rgb rgb) =>
    0.2126 * srgbToLinear[rgb.$1] + 0.7152 * srgbToLinear[rgb.$2] + 0.0722 * srgbToLinear[rgb.$3];

/// Rapport de contraste WCAG (1–21), symétrique.
double contrastRatio(Rgb a, Rgb b) {
  final la = relativeLuminance(a);
  final lb = relativeLuminance(b);
  final hi = la > lb ? la : lb;
  final lo = la > lb ? lb : la;
  return (hi + 0.05) / (lo + 0.05);
}

double contrastRatioHex(String a, String b) => contrastRatio(parseHex(a), parseHex(b));

const double _xn = 0.95047;
const double _yn = 1.0;
const double _zn = 1.08883;
const double _delta = 6 / 29;
const double _delta3 = _delta * _delta * _delta;

double _labF(double t) => t > _delta3 ? math.pow(t, 1 / 3).toDouble() : t / (3 * _delta * _delta) + 4 / 29;

/// sRGB 8 bits → CIELAB (illuminant D65, observateur 2°).
Lab rgbToLab(Rgb rgb) {
  final r = srgbToLinear[rgb.$1];
  final g = srgbToLinear[rgb.$2];
  final b = srgbToLinear[rgb.$3];
  final x = 0.412453 * r + 0.35758 * g + 0.180423 * b;
  final y = 0.212671 * r + 0.71516 * g + 0.072169 * b;
  final z = 0.019334 * r + 0.119193 * g + 0.950227 * b;
  final fx = _labF(x / _xn);
  final fy = _labF(y / _yn);
  final fz = _labF(z / _zn);
  return (116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz));
}

double _pow7(double x) => x * x * x * x * x * x * x;
const double _pow25_7 = 6103515625;
const double _deg = math.pi / 180;

double _hueDeg(double b, double a) {
  if (a == 0 && b == 0) return 0;
  final h = math.atan2(b, a) / _deg;
  return h < 0 ? h + 360 : h;
}

/// Écart de couleur CIEDE2000 (Sharma, Wu, Dalal 2005), kL = kC = kH = 1.
double deltaE2000(Lab lab1, Lab lab2) {
  final (l1, a1, b1) = lab1;
  final (l2, a2, b2) = lab2;
  final c1 = math.sqrt(a1 * a1 + b1 * b1);
  final c2 = math.sqrt(a2 * a2 + b2 * b2);
  final cBar7 = _pow7((c1 + c2) / 2);
  final g = 0.5 * (1 - math.sqrt(cBar7 / (cBar7 + _pow25_7)));
  final a1p = (1 + g) * a1;
  final a2p = (1 + g) * a2;
  final c1p = math.sqrt(a1p * a1p + b1 * b1);
  final c2p = math.sqrt(a2p * a2p + b2 * b2);
  final h1p = _hueDeg(b1, a1p);
  final h2p = _hueDeg(b2, a2p);

  final dLp = l2 - l1;
  final dCp = c2p - c1p;
  var dhp = 0.0;
  if (c1p * c2p != 0) {
    dhp = h2p - h1p;
    if (dhp > 180) {
      dhp -= 360;
    } else if (dhp < -180) {
      dhp += 360;
    }
  }
  final dHp = 2 * math.sqrt(c1p * c2p) * math.sin((dhp / 2) * _deg);

  final lBarP = (l1 + l2) / 2;
  final cBarP = (c1p + c2p) / 2;
  var hBarP = h1p + h2p;
  if (c1p * c2p != 0) {
    if ((h1p - h2p).abs() <= 180) {
      hBarP = (h1p + h2p) / 2;
    } else if (h1p + h2p < 360) {
      hBarP = (h1p + h2p + 360) / 2;
    } else {
      hBarP = (h1p + h2p - 360) / 2;
    }
  }
  final t =
      1 -
      0.17 * math.cos((hBarP - 30) * _deg) +
      0.24 * math.cos(2 * hBarP * _deg) +
      0.32 * math.cos((3 * hBarP + 6) * _deg) -
      0.2 * math.cos((4 * hBarP - 63) * _deg);
  final dTheta = 30 * math.exp(-(((hBarP - 275) / 25) * ((hBarP - 275) / 25)));
  final cBarP7 = _pow7(cBarP);
  final rc = 2 * math.sqrt(cBarP7 / (cBarP7 + _pow25_7));
  final lBar50 = (lBarP - 50) * (lBarP - 50);
  final sl = 1 + (0.015 * lBar50) / math.sqrt(20 + lBar50);
  final sc = 1 + 0.045 * cBarP;
  final sh = 1 + 0.015 * cBarP * t;
  final rt = -math.sin(2 * dTheta * _deg) * rc;
  final tl = dLp / sl;
  final tc = dCp / sc;
  final th = dHp / sh;
  return math.sqrt(tl * tl + tc * tc + th * th + rt * tc * th);
}

double deltaE2000Hex(String a, String b) => deltaE2000(rgbToLab(parseHex(a)), rgbToLab(parseHex(b)));
