// GÉNÉRÉ par scripts/generate-visual-formats.mjs depuis frameworks/visual-formats.json — ne pas modifier à la main.

export interface RecommendedFormat {
  readonly id: string;
  readonly platform: string;
  readonly usage: string;
  readonly width: number;
  readonly height: number;
}

export const FORMATS_VERSION = "1.0.0";
export const FORMATS_VERIFIED_AT = "2026-12-01";
export const RATIO_TOLERANCE = 0.02;

export const RECOMMENDED_FORMATS: readonly RecommendedFormat[] = [
  { id: "instagram_feed_square", platform: "Instagram", usage: "Publication carr\u00e9e", width: 1080, height: 1080 },
  { id: "instagram_feed_portrait", platform: "Instagram", usage: "Publication verticale 4:5", width: 1080, height: 1350 },
  { id: "instagram_feed_tall", platform: "Instagram", usage: "Publication verticale 3:4", width: 1080, height: 1440 },
  { id: "instagram_feed_landscape", platform: "Instagram", usage: "Publication horizontale 1,91:1", width: 1080, height: 566 },
  { id: "instagram_story", platform: "Instagram", usage: "Story et Reel", width: 1080, height: 1920 },
  { id: "instagram_profile", platform: "Instagram", usage: "Photo de profil", width: 320, height: 320 },
  { id: "facebook_feed_square", platform: "Facebook", usage: "Publication carr\u00e9e", width: 1080, height: 1080 },
  { id: "facebook_feed_portrait", platform: "Facebook", usage: "Publication verticale 4:5", width: 1080, height: 1350 },
  { id: "facebook_link", platform: "Facebook", usage: "Image de lien 1,91:1", width: 1200, height: 630 },
  { id: "facebook_story", platform: "Facebook", usage: "Story et Reel", width: 1080, height: 1920 },
  { id: "facebook_cover", platform: "Facebook", usage: "Couverture de page", width: 851, height: 315 },
  { id: "facebook_profile", platform: "Facebook", usage: "Photo de profil", width: 320, height: 320 },
  { id: "tiktok_vertical", platform: "TikTok", usage: "Vid\u00e9o et photo plein \u00e9cran", width: 1080, height: 1920 },
  { id: "tiktok_profile", platform: "TikTok", usage: "Photo de profil", width: 200, height: 200 },
  { id: "youtube_thumbnail", platform: "YouTube", usage: "Miniature de vid\u00e9o", width: 1280, height: 720 },
  { id: "youtube_banner", platform: "YouTube", usage: "Banni\u00e8re de cha\u00eene", width: 2560, height: 1440 },
  { id: "youtube_profile", platform: "YouTube", usage: "Photo de profil", width: 800, height: 800 },
  { id: "linkedin_landscape", platform: "LinkedIn", usage: "Image horizontale", width: 1200, height: 627 },
  { id: "linkedin_square", platform: "LinkedIn", usage: "Image carr\u00e9e", width: 1200, height: 1200 },
  { id: "linkedin_profile", platform: "LinkedIn", usage: "Photo de profil", width: 400, height: 400 },
];
