# Images de référence (ADR-0052)

Petites images réelles (37 × 23 px) produites par Pillow 13, pour vérifier la lecture des dimensions dans l'en-tête
(Web `src/lib/image-header.ts`, Android `lib/tools/image_header.dart`) sans décoder l'image : JPEG de base et
progressif (avec un segment EXIF de 3 Ko avant les dimensions), WebP avec perte (VP8), sans perte (VP8L) et avec
transparence (VP8X), GIF et PNG.
