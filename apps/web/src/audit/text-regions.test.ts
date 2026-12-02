import { contrastRatio } from '@strateo/visual-engine';
import { describe, expect, it } from 'vitest';
import { halfImage } from '../test/fakes';
import {
  formatRatio,
  measureTextRegion,
  parseRectFields,
  rectToFields,
  regionsSummary,
  regionVerdict,
  TextRegionError,
  toPixelRegion,
  type TextRegionDraft,
} from './text-regions';

const zone = (ratio: number, separable = true): TextRegionDraft => ({ key: 'z', x: 0, y: 0, width: 10, height: 10, ratio, separable });

describe('zones de texte des visuels (ADR-0043)', () => {
  it('saisie : pourcentages français, zone non vide et dans l’image', () => {
    expect(parseRectFields({ left: '', top: '', width: '', height: '' })).toEqual({
      error: 'Indiquez la position et la taille de la zone (ou tracez-la sur l’aperçu).',
    });
    expect(parseRectFields({ left: 'dix', top: '0', width: '5', height: '5' })).toEqual({
      error: 'Les pourcentages doivent être des nombres (par exemple 12,5).',
    });
    expect(parseRectFields({ left: '0', top: '0', width: '0', height: '5' })).toEqual({
      error: 'La largeur et la hauteur doivent être supérieures à 0.',
    });
    expect(parseRectFields({ left: '60', top: '0', width: '50', height: '5' })).toEqual({
      error: 'La zone doit rester dans l’image (100 % au plus).',
    });
    expect(parseRectFields({ left: '12,5', top: '40', width: '75', height: '20' })).toEqual({ rect: { left: 12.5, top: 40, width: 75, height: 20 } });
    expect(rectToFields({ left: 12.34, top: 0, width: 33.36, height: 100 })).toEqual({ left: '12,3', top: '0', width: '33,4', height: '100' });
  });

  it('pixels de l’image d’origine : au moins 1 pixel, jamais hors de l’image', () => {
    expect(toPixelRegion({ left: 10, top: 40, width: 50, height: 20 }, 1080, 1350)).toEqual({ x: 108, y: 540, width: 540, height: 270 });
    expect(toPixelRegion({ left: 99.99, top: 99.99, width: 0.001, height: 0.001 }, 100, 100)).toEqual({ x: 99, y: 99, width: 1, height: 1 });
    expect(toPixelRegion({ left: 0, top: 0, width: 100, height: 100 }, 640, 480)).toEqual({ x: 0, y: 0, width: 640, height: 480 });
  });

  it('mesure : contraste des deux couleurs de part et d’autre ; zone uniforme non mesurable ; zone trop grande refusée', () => {
    const image = halfImage(200, 200, [4, 27, 61], [255, 255, 255]);
    const across = measureTextRegion(image, { left: 10, top: 25, width: 80, height: 50 }, 'z1');
    expect(across).toMatchObject({ key: 'z1', x: 20, y: 50, width: 160, height: 100, separable: true });
    expect(across.ratio).toBeCloseTo(contrastRatio([4, 27, 61], [255, 255, 255]), 6);
    expect(measureTextRegion(image, { left: 0, top: 0, width: 100, height: 40 }, 'z2')).toMatchObject({ separable: false, ratio: 1 });
    const grey = measureTextRegion(halfImage(100, 100, [120, 120, 120], [150, 150, 150]), { left: 0, top: 0, width: 100, height: 100 }, 'z3');
    expect(grey.ratio).toBeLessThan(4.5);
    expect(() => measureTextRegion(halfImage(2100, 2100, [0, 0, 0], [255, 255, 255]), { left: 0, top: 0, width: 100, height: 100 }, 'z4')).toThrow(
      TextRegionError,
    );
  });

  it('affichage tronqué au dixième (jamais 4,5 sous le seuil), verdict et résumé', () => {
    expect(formatRatio(4.49)).toBe('4,4:1');
    expect(formatRatio(4.5)).toBe('4,5:1');
    expect(formatRatio(15.06)).toBe('15:1');
    expect(regionVerdict(zone(4.49))).toBe('Contraste 4,4:1 — sous 4,5:1');
    expect(regionVerdict(zone(7.2))).toBe('Contraste 7,2:1 — conforme (4,5:1 au moins)');
    expect(regionVerdict(zone(1, false))).toBe('Zone uniforme : aucun texte distinct, non mesurable');
    expect(regionsSummary([{ textRegions: [zone(3), zone(9), zone(1, false)] }, {}, { textRegions: [zone(2)] }])).toEqual({ measured: 3, low: 2 });
  });
});
