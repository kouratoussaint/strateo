import 'dart:math' as math;
import 'dart:typed_data';

import 'package:flutter_svg/flutter_svg.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_score_engine/strateo_score_engine.dart';

import 'social_paths.dart';

/// Éléments visuels de la direction artistique (ADR-0055), parité avec apps/web/src/components/visual :
/// tuiles d'icônes en dégradé, pastilles des réseaux, avatars d'espace, anneaux et barres de score, illustrations.
/// Décoratifs ou doublés d'un texte : la couleur ne porte jamais seule une information.

enum StHue { violet, mint, blue, yellow, red, pink }

/// Dégradé (début, fin) et couleur de l'icône posée dessus, par ton.
class StHueColors {
  const StHueColors(this.start, this.end, this.on);
  final Color start;
  final Color end;
  final Color on;
  LinearGradient get gradient =>
      LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [start, end]);
}

const Map<StHue, StHueColors> stHues = {
  StHue.violet: StHueColors(Color(0xFF7B5CFF), Color(0xFF5135E0), Colors.white),
  StHue.mint: StHueColors(Color(0xFF6BF0CF), Color(0xFF2BB596), Color(0xFF041B3D)),
  StHue.blue: StHueColors(Color(0xFF5AAEFF), Color(0xFF2F6FE0), Colors.white),
  StHue.yellow: StHueColors(Color(0xFFFFD77A), Color(0xFFF5A524), Color(0xFF041B3D)),
  StHue.red: StHueColors(Color(0xFFF27484), Color(0xFFC23347), Colors.white),
  StHue.pink: StHueColors(Color(0xFFF07BD9), Color(0xFFA146F0), Colors.white),
};

/// Dégradé de marque des en-têtes (texte blanc ≥ 4,5:1).
const stHeroGradient = LinearGradient(
  begin: Alignment.topLeft,
  end: Alignment.bottomRight,
  colors: [Color(0xFF6540F5), Color(0xFF4B3AD8), Color(0xFF2A5BD8)],
);

enum StTileSize { sm, md, lg }

/// Tuile d'icône décorative (le libellé voisin porte le sens).
class StIconTile extends StatelessWidget {
  const StIconTile({
    super.key,
    required this.icon,
    this.tone = StHue.violet,
    this.soft = false,
    this.size = StTileSize.md,
  });

  final IconData icon;
  final StHue tone;
  final bool soft;
  final StTileSize size;

  @override
  Widget build(BuildContext context) {
    final c = stHues[tone]!;
    final (box, radius, glyph) = switch (size) {
      StTileSize.sm => (36.0, 10.0, 20.0),
      StTileSize.md => (44.0, 12.0, 24.0),
      StTileSize.lg => (56.0, 16.0, 28.0),
    };
    return ExcludeSemantics(
      child: Container(
        width: box,
        height: box,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(radius),
          gradient: soft ? null : c.gradient,
          color: soft ? c.start.withValues(alpha: 0.18) : null,
          boxShadow: soft
              ? null
              : [
                  BoxShadow(
                    color: c.end.withValues(alpha: 0.45),
                    blurRadius: 16,
                    offset: const Offset(0, 6),
                    spreadRadius: -6,
                  ),
                ],
        ),
        child: Icon(icon, size: glyph, color: soft ? c.start : c.on),
      ),
    );
  }
}

/// Nom canonique d'une plateforme (« instagram » → « Instagram »).
String canonicalPlatform(String p) => const [
  'Facebook',
  'Instagram',
  'TikTok',
  'LinkedIn',
  'YouTube',
].firstWhere((x) => x.toLowerCase() == p.trim().toLowerCase(), orElse: () => p);

const Map<String, Color> _socialColors = {
  'Facebook': Color(0xFF0866FF),
  'TikTok': Color(0xFF000000),
  'LinkedIn': Color(0xFF0A66C2),
  'YouTube': Color(0xFFFF0000),
};

const _instagram = RadialGradient(
  center: Alignment(-0.4, 1.14),
  radius: 1.3,
  colors: [Color(0xFFFDF497), Color(0xFFFD5949), Color(0xFFD6249F), Color(0xFF285AEB)],
  stops: [0, 0.45, 0.6, 0.9],
);

/// Pastille d'un réseau social. Avec [label], elle est annoncée ; sinon décorative (le nom est écrit à côté).
class StSocialIcon extends StatelessWidget {
  const StSocialIcon({super.key, required this.platform, this.size = 28, this.label = false});

  final String platform;
  final double size;
  final bool label;

  @override
  Widget build(BuildContext context) {
    final name = canonicalPlatform(platform);
    final path = socialPaths[name];
    final ring = Theme.of(context).colorScheme.surface;
    final badge = Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: name == 'Instagram' ? null : (_socialColors[name] ?? Theme.of(context).colorScheme.primary),
        gradient: name == 'Instagram' ? _instagram : null,
        border: Border.all(color: ring, width: 2),
      ),
      child: path != null
          ? SvgPicture.string(
              '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#FFFFFF" d="$path"/></svg>',
              width: size * 0.5,
              height: size * 0.5,
            )
          : Text(
              name == 'LinkedIn' ? 'in' : (name.isEmpty ? '?' : name.substring(0, 1)),
              style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: size * 0.42, height: 1),
            ),
    );
    return label
        ? Semantics(
            label: name,
            image: true,
            child: ExcludeSemantics(child: badge),
          )
        : ExcludeSemantics(child: badge);
  }
}

const _avatarTones = [StHue.violet, StHue.blue, StHue.mint, StHue.pink, StHue.yellow];

/// Initiales d'un nom d'espace : avant le tiret descriptif (« Maison Lysa — pagnes… » → « ML »).
String initials(String name) {
  final head = name.split(RegExp(r'\s[—–-]\s')).first;
  final words = head.split(RegExp(r'\s+')).where((w) => RegExp(r'[\p{L}\p{N}]', unicode: true).hasMatch(w));
  return words.take(2).map((w) => String.fromCharCode(w.runes.first)).join().toUpperCase();
}

StHue _toneOf(String name) {
  var h = 7;
  for (final c in name.runes) {
    h = (h * 31 + c) & 0xFFFFFFFF;
  }
  return _avatarTones[h % _avatarTones.length];
}

/// Avatar d'un espace : logo du kit de marque s'il existe, sinon initiales sur un dégradé stable. Décoratif.
class StWorkspaceAvatar extends StatelessWidget {
  const StWorkspaceAvatar({super.key, required this.name, this.logoPng, this.size = 48});

  final String name;
  final Uint8List? logoPng;
  final double size;

  @override
  Widget build(BuildContext context) {
    final c = stHues[_toneOf(name)]!;
    final logo = logoPng;
    return ExcludeSemantics(
      child: Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        clipBehavior: Clip.antiAlias,
        padding: logo != null ? EdgeInsets.all(size * 0.12) : null,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: logo != null ? Colors.white : null,
          gradient: logo != null ? null : c.gradient,
          border: Border.all(color: Colors.white.withValues(alpha: 0.15), width: 2),
        ),
        child: logo != null
            ? Image.memory(logo, fit: BoxFit.contain)
            : Text(
                initials(name),
                style: TextStyle(color: c.on, fontWeight: FontWeight.w700, fontSize: size * 0.36, height: 1),
              ),
      ),
    );
  }
}

const Map<ScoreLevel, StHue> levelHues = {
  ScoreLevel.excellent: StHue.mint,
  ScoreLevel.veryGood: StHue.mint,
  ScoreLevel.good: StHue.blue,
  ScoreLevel.needsImprovement: StHue.yellow,
  ScoreLevel.insufficient: StHue.red,
};

StHue? hueForScore(double? score) => score == null ? null : levelHues[scoreLevel(score)];

String _scoreText(double v) => v.round().toString();

/// Petit anneau de score (listes, cartes). N/D jamais affiché comme 0 ; [decorative] si la valeur est écrite à côté ;
/// [onDark] sur un fond sombre fixe (en-tête de marque).
class StScoreRing extends StatelessWidget {
  const StScoreRing({
    super.key,
    required this.score,
    this.size = 56,
    this.stroke = 6,
    this.decorative = false,
    this.onDark = false,
  });

  final double? score;
  final double size;
  final double stroke;
  final bool decorative;
  final bool onDark;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final s = score;
    final tone = hueForScore(s);
    final text = s == null ? 'N/D' : _scoreText(s);
    final fg = onDark ? Colors.white : theme.colorScheme.onSurface;
    final ring = SizedBox.square(
      dimension: size,
      child: Stack(
        alignment: Alignment.center,
        children: [
          CustomPaint(
            size: Size.square(size),
            painter: StGradientRingPainter(
              progress: s == null ? 0 : s / 100,
              tone: tone,
              stroke: stroke,
              track: onDark ? Colors.white.withValues(alpha: 0.18) : theme.colorScheme.outlineVariant,
            ),
          ),
          Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                text,
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  color: fg,
                  fontSize: size * (s == null ? 0.24 : 0.3),
                  height: 1,
                ),
              ),
              if (s != null && size >= 52)
                Text(
                  '/100',
                  style: TextStyle(color: fg.withValues(alpha: 0.7), fontSize: size * 0.15, height: 1.1),
                ),
            ],
          ),
        ],
      ),
    );
    if (decorative) return ExcludeSemantics(child: ring);
    return Semantics(
      label: s == null ? 'Score non disponible' : 'Score $text sur 100',
      image: true,
      child: ExcludeSemantics(child: ring),
    );
  }
}

/// Anneau en dégradé (piste + arc arrondi). Sans ton (N/D), seule la piste est dessinée.
class StGradientRingPainter extends CustomPainter {
  StGradientRingPainter({
    required this.progress,
    required this.tone,
    required this.stroke,
    required this.track,
    this.fill,
  });

  final double progress;
  final StHue? tone;
  final double stroke;
  final Color track;
  final Color? fill;

  @override
  void paint(Canvas canvas, Size size) {
    final center = size.center(Offset.zero);
    final radius = (size.shortestSide - stroke) / 2;
    final rect = Rect.fromCircle(center: center, radius: radius);
    if (fill != null) canvas.drawCircle(center, radius - stroke / 2, Paint()..color = fill!);
    canvas.drawCircle(
      center,
      radius,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = stroke
        ..color = track,
    );
    final t = tone;
    if (t == null || progress <= 0) return;
    final c = stHues[t]!;
    canvas.drawArc(
      rect,
      -math.pi / 2,
      2 * math.pi * progress.clamp(0, 1),
      false,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = stroke
        ..strokeCap = StrokeCap.round
        ..shader = LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [c.start, c.end],
        ).createShader(rect),
    );
  }

  @override
  bool shouldRepaint(StGradientRingPainter old) =>
      old.progress != progress || old.tone != tone || old.track != track || old.stroke != stroke || old.fill != fill;
}

/// Barre de progression en dégradé (décorative : la valeur est écrite à côté).
class StGradientBar extends StatelessWidget {
  const StGradientBar({super.key, required this.value, this.tone});

  final double? value;
  final StHue? tone;

  @override
  Widget build(BuildContext context) {
    final t = tone ?? hueForScore(value);
    final v = value;
    return ExcludeSemantics(
      child: ClipRRect(
        borderRadius: BorderRadius.circular(8),
        child: Container(
          height: 8,
          color: Theme.of(context).colorScheme.outlineVariant,
          alignment: Alignment.centerLeft,
          child: v == null || t == null
              ? null
              : FractionallySizedBox(
                  widthFactor: (v.clamp(2, 100)) / 100,
                  child: Container(
                    decoration: BoxDecoration(gradient: LinearGradient(colors: [stHues[t]!.start, stHues[t]!.end])),
                  ),
                ),
        ),
      ),
    );
  }
}

/// Icône et ton de chaque dimension du référentiel (parité Web : dimension-visuals.ts).
const Map<String, (IconData, StHue)> dimensionVisuals = {
  'profile': (LucideIcons.userRound, StHue.violet),
  'visual': (LucideIcons.palette, StHue.pink),
  'content': (LucideIcons.fileText, StHue.blue),
  'engagement': (LucideIcons.heart, StHue.red),
  'regularity': (LucideIcons.calendarClock, StHue.yellow),
  'commerce': (LucideIcons.shoppingBag, StHue.mint),
  'seo': (LucideIcons.search, StHue.blue),
  'service': (LucideIcons.messageCircle, StHue.mint),
};

(IconData, StHue) dimensionVisual(String? id) => dimensionVisuals[id ?? ''] ?? (LucideIcons.fileText, StHue.violet);

enum StIllustrationKind { growth, emptyFolder, cover }

/// Illustrations originales (assets/illustrations, mêmes dessins que le Web), décoratives.
class StIllustration extends StatelessWidget {
  const StIllustration(this.kind, {super.key, this.width, this.height, this.fit = BoxFit.contain});

  final StIllustrationKind kind;
  final double? width;
  final double? height;
  final BoxFit fit;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: SvgPicture.asset(
      switch (kind) {
        StIllustrationKind.growth => 'assets/illustrations/growth.svg',
        StIllustrationKind.emptyFolder => 'assets/illustrations/empty_folder.svg',
        StIllustrationKind.cover => 'assets/illustrations/cover.svg',
      },
      width: width,
      height: height,
      fit: fit,
    ),
  );
}

/// Icône mise en scène (états vides) : halo, tuile en dégradé et étincelles.
class StIllustratedIcon extends StatelessWidget {
  const StIllustratedIcon({super.key, required this.icon});

  final IconData icon;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: SizedBox.square(
      dimension: 136,
      child: Stack(
        alignment: Alignment.center,
        children: [
          Container(
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: RadialGradient(
                colors: [StBrandGlow.violet.withValues(alpha: 0.4), StBrandGlow.violet.withValues(alpha: 0)],
              ),
            ),
          ),
          const Positioned(top: 14, right: 18, child: Icon(LucideIcons.sparkle, size: 18, color: Color(0xFF59DFBE))),
          const Positioned(bottom: 26, left: 14, child: Icon(LucideIcons.sparkle, size: 13, color: Color(0xFFFFC857))),
          Container(
            width: 80,
            height: 80,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(22),
              gradient: const LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [Color(0xFF8B6FF7), Color(0xFF5135E0)],
              ),
              boxShadow: const [
                BoxShadow(color: Color(0x995135E0), blurRadius: 30, offset: Offset(0, 14), spreadRadius: -12),
              ],
            ),
            child: Icon(icon, size: 40, color: Colors.white),
          ),
        ],
      ),
    ),
  );
}

abstract final class StBrandGlow {
  static const violet = Color(0xFF6540F5);
}

/// En-tête de marque : dégradé violet → bleu avec un halo menthe, coins arrondis. Le texte posé dessus est blanc.
class StHero extends StatelessWidget {
  const StHero({super.key, required this.child, this.padding = const EdgeInsets.all(24), this.radius = 24});

  final Widget child;
  final EdgeInsetsGeometry padding;
  final double radius;

  @override
  Widget build(BuildContext context) => Container(
    clipBehavior: Clip.antiAlias,
    decoration: BoxDecoration(borderRadius: BorderRadius.circular(radius), gradient: stHeroGradient),
    child: Stack(
      children: [
        Positioned(
          top: -80,
          right: -80,
          child: Container(
            width: 240,
            height: 200,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: RadialGradient(
                colors: [const Color(0xFF59DFBE).withValues(alpha: 0.3), const Color(0xFF59DFBE).withValues(alpha: 0)],
              ),
            ),
          ),
        ),
        Padding(
          padding: padding,
          child: DefaultTextStyle.merge(
            style: const TextStyle(color: Colors.white),
            child: child,
          ),
        ),
      ],
    ),
  );
}

/// Fond de l'application en thème sombre : halos de marque (violet, bleu) en haut de l'écran seulement, pour que les
/// contenus défilants (champs, listes) restent sur un fond uni et lisible.
class StBackdrop extends StatelessWidget {
  const StBackdrop({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    if (Theme.of(context).brightness != Brightness.dark) return child;
    return Stack(
      children: [
        Positioned(
          top: 0,
          left: 0,
          right: 0,
          height: 260,
          child: IgnorePointer(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: RadialGradient(
                  center: const Alignment(-0.9, -1.4),
                  radius: 1.4,
                  colors: [
                    const Color(0xFF6540F5).withValues(alpha: 0.2),
                    const Color(0xFF6540F5).withValues(alpha: 0),
                  ],
                ),
              ),
            ),
          ),
        ),
        child,
      ],
    );
  }
}
