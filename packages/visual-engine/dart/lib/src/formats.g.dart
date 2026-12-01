// GÉNÉRÉ par scripts/generate-visual-formats.mjs depuis frameworks/visual-formats.json — ne pas modifier à la main.

class RecommendedFormat {
  const RecommendedFormat(this.id, this.platform, this.usage, this.width, this.height);
  final String id;
  final String platform;
  final String usage;
  final int width;
  final int height;
}

const String formatsVersion = "1.0.0";
const String formatsVerifiedAt = "2026-12-01";
const double ratioTolerance = 0.02;

const List<RecommendedFormat> recommendedFormats = [
  RecommendedFormat("instagram_feed_square", "Instagram", "Publication carr\u00e9e", 1080, 1080),
  RecommendedFormat("instagram_feed_portrait", "Instagram", "Publication verticale 4:5", 1080, 1350),
  RecommendedFormat("instagram_feed_tall", "Instagram", "Publication verticale 3:4", 1080, 1440),
  RecommendedFormat("instagram_feed_landscape", "Instagram", "Publication horizontale 1,91:1", 1080, 566),
  RecommendedFormat("instagram_story", "Instagram", "Story et Reel", 1080, 1920),
  RecommendedFormat("instagram_profile", "Instagram", "Photo de profil", 320, 320),
  RecommendedFormat("facebook_feed_square", "Facebook", "Publication carr\u00e9e", 1080, 1080),
  RecommendedFormat("facebook_feed_portrait", "Facebook", "Publication verticale 4:5", 1080, 1350),
  RecommendedFormat("facebook_link", "Facebook", "Image de lien 1,91:1", 1200, 630),
  RecommendedFormat("facebook_story", "Facebook", "Story et Reel", 1080, 1920),
  RecommendedFormat("facebook_cover", "Facebook", "Couverture de page", 851, 315),
  RecommendedFormat("facebook_profile", "Facebook", "Photo de profil", 320, 320),
  RecommendedFormat("tiktok_vertical", "TikTok", "Vid\u00e9o et photo plein \u00e9cran", 1080, 1920),
  RecommendedFormat("tiktok_profile", "TikTok", "Photo de profil", 200, 200),
  RecommendedFormat("youtube_thumbnail", "YouTube", "Miniature de vid\u00e9o", 1280, 720),
  RecommendedFormat("youtube_banner", "YouTube", "Banni\u00e8re de cha\u00eene", 2560, 1440),
  RecommendedFormat("youtube_profile", "YouTube", "Photo de profil", 800, 800),
  RecommendedFormat("linkedin_landscape", "LinkedIn", "Image horizontale", 1200, 627),
  RecommendedFormat("linkedin_square", "LinkedIn", "Image carr\u00e9e", 1200, 1200),
  RecommendedFormat("linkedin_profile", "LinkedIn", "Photo de profil", 400, 400),
];
