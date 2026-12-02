import { MAX_REGION_PIXELS, regionContrast, VisualInputError, type Region, type RgbaImage } from '@strateo/visual-engine';
import { parseFrenchNumber } from './numbers';

/** Zones de texte indiquées au plus par visuel (ADR-0043). */
export const MAX_TEXT_REGIONS = 5;

/** Seuil WCAG du texte courant (VISUAL_007, base « norme »). */
export const WCAG_TEXT_CONTRAST = 4.5;

/** Zone de texte indiquée sur un visuel et mesurée sur l'appareil, en pixels de l'image d'origine. */
export type TextRegionDraft = {
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Rapport WCAG mesuré (1 si la zone est uniforme). */
  readonly ratio: number;
  /** false : zone uniforme, aucun texte distinct (ne compte pas). */
  readonly separable: boolean;
};

/** Zone en pourcentage de l'image (tracé ou saisie au clavier). */
export type PercentRect = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };

export type RectFields = { readonly left: string; readonly top: string; readonly width: string; readonly height: string };

export const RECT_FIELDS: readonly (keyof RectFields)[] = ['left', 'top', 'width', 'height'];

export const RECT_LABELS: Readonly<Record<keyof RectFields, string>> = {
  left: 'Gauche (%)',
  top: 'Haut (%)',
  width: 'Largeur (%)',
  height: 'Hauteur (%)',
};

/** Pourcentage affiché dans les champs (une décimale au plus). */
export const percentField = (v: number): string => String(Math.round(v * 10) / 10).replace('.', ',');

export const rectToFields = (r: PercentRect): RectFields => ({
  left: percentField(r.left),
  top: percentField(r.top),
  width: percentField(r.width),
  height: percentField(r.height),
});

/** Lecture des champs : un message par problème, ou la zone. */
export function parseRectFields(f: RectFields): { rect: PercentRect } | { error: string } {
  const values = RECT_FIELDS.map((k) => parseFrenchNumber(f[k]));
  if (values.some((v) => v === undefined)) return { error: 'Indiquez la position et la taille de la zone (ou tracez-la sur l’aperçu).' };
  if (values.some((v) => Number.isNaN(v))) return { error: 'Les pourcentages doivent être des nombres (par exemple 12,5).' };
  const [left = 0, top = 0, width = 0, height = 0] = values as number[];
  if (width <= 0 || height <= 0) return { error: 'La largeur et la hauteur doivent être supérieures à 0.' };
  if (left + width > 100 || top + height > 100) return { error: 'La zone doit rester dans l’image (100 % au plus).' };
  return { rect: { left, top, width, height } };
}

/** Conversion en pixels de l'image d'origine, au moins 1 pixel, toujours dans l'image. */
export function toPixelRegion(r: PercentRect, imageWidth: number, imageHeight: number): Region {
  const x = Math.min(imageWidth - 1, Math.max(0, Math.floor((r.left / 100) * imageWidth)));
  const y = Math.min(imageHeight - 1, Math.max(0, Math.floor((r.top / 100) * imageHeight)));
  const width = Math.max(1, Math.min(imageWidth - x, Math.round((r.width / 100) * imageWidth)));
  const height = Math.max(1, Math.min(imageHeight - y, Math.round((r.height / 100) * imageHeight)));
  return { x, y, width, height };
}

export class TextRegionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TextRegionError';
  }
}

/** Mesure du contraste de la zone sur l'image relue localement (regionContrast, ADR-0043). */
export function measureTextRegion(image: RgbaImage, rect: PercentRect, key: string): TextRegionDraft {
  const region = toPixelRegion(rect, image.width, image.height);
  if (region.width * region.height > MAX_REGION_PIXELS) {
    throw new TextRegionError('Zone trop grande : réduisez-la autour du texte (4 millions de pixels au plus).');
  }
  try {
    const c = regionContrast(image, region);
    return { key, ...region, ratio: c.ratio, separable: c.separable };
  } catch (e) {
    if (e instanceof VisualInputError) throw new TextRegionError('Cette zone ne peut pas être mesurée sur cette image.');
    throw e;
  }
}

/** Rapport tronqué au dixième : une valeur sous 4,5 n'est jamais affichée 4,5. */
export const formatRatio = (ratio: number): string => `${String(Math.floor(ratio * 10) / 10).replace('.', ',')}:1`;

export function regionVerdict(r: TextRegionDraft): string {
  if (!r.separable) return 'Zone uniforme : aucun texte distinct, non mesurable';
  return `Contraste ${formatRatio(r.ratio)} — ${r.ratio >= WCAG_TEXT_CONTRAST ? 'conforme (4,5:1 au moins)' : 'sous 4,5:1'}`;
}

/** Résumé de la vérification : zones mesurables et zones sous le seuil. */
export function regionsSummary(images: readonly { readonly textRegions?: readonly TextRegionDraft[] }[]): { measured: number; low: number } {
  const measurable = images.flatMap((i) => i.textRegions ?? []).filter((r) => r.separable);
  return { measured: measurable.length, low: measurable.filter((r) => r.ratio < WCAG_TEXT_CONTRAST).length };
}
