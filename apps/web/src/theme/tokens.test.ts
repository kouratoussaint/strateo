import { describe, expect, it } from 'vitest';
import tokens from '../../../../design/tokens.json';

const channel = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

/** Même contrôle que apps/android/test/contrast_test.dart (ADR-0004). */
describe('contrastes WCAG AA des tokens', () => {
  for (const mode of ['light', 'dark'] as const) {
    const theme = tokens.colors[mode];
    const acc = tokens.colors.accessible[mode];
    for (const bg of [theme.background, theme.surface]) {
      it(`textes du thème ${mode} sur ${bg}`, () => {
        for (const fg of [theme.text, acc.secondaryText, acc.primaryText, acc.infoText, acc.successText, acc.warningText, acc.errorText]) {
          expect(contrast(fg, bg), `${fg} sur ${bg}`).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrast(acc.inputBorder, bg)).toBeGreaterThanOrEqual(3);
      });
    }
  }

  it('remplissages sémantiques et leur texte', () => {
    const s = tokens.colors.semantic;
    expect(contrast(s.onPrimary, s.primary)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(s.onInfo, s.info)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(s.onSuccessFill, s.successFill)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(s.onWarningFill, s.warningFill)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(s.onErrorFill, s.errorFill)).toBeGreaterThanOrEqual(4.5);
  });
});
