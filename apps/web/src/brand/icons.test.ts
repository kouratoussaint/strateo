import { describe, expect, it } from 'vitest';
import indexHtml from '../../index.html?raw';
import manifestRaw from '../../public/manifest.webmanifest?raw';
import favicon from '../../public/favicon.svg?raw';
import favicon32 from '../../public/favicon-32.png?inline';
import apple from '../../public/apple-touch-icon.png?inline';
import icon192 from '../../public/icon-192.png?inline';
import icon512 from '../../public/icon-512.png?inline';
import maskable from '../../public/icon-maskable-512.png?inline';
import symbolePublic from '../../public/brand/symbole.svg?raw';
import symboleValide from '../../../../design/branding/vectoriel/symbole.svg?raw';

/** Dimensions lues dans l'en-tête IHDR d'un PNG fourni en URL de données. */
function pngSize(dataUrl: string): [number, number] {
  const bytes = Uint8Array.from(atob(dataUrl.split(',')[1] ?? ''), (c) => c.charCodeAt(0));
  expect([...bytes.slice(1, 4)].map((b) => String.fromCharCode(b)).join('')).toBe('PNG');
  const view = new DataView(bytes.buffer);
  return [view.getUint32(16), view.getUint32(20)];
}

describe('icônes issues du symbole validé', () => {
  it('le symbole affiché dans l’interface est la copie exacte du SVG validé', () => {
    expect(symbolePublic).toBe(symboleValide);
  });

  it('index.html déclare favicon, icône Apple et manifeste', () => {
    for (const href of ['/favicon.svg', '/favicon-32.png', '/apple-touch-icon.png', '/manifest.webmanifest']) {
      expect(indexHtml).toContain(`href="${href}"`);
    }
  });

  it('tailles des icônes conformes à leur déclaration', () => {
    expect(pngSize(favicon32)).toEqual([32, 32]);
    expect(pngSize(apple)).toEqual([180, 180]);
    expect(pngSize(icon192)).toEqual([192, 192]);
    expect(pngSize(icon512)).toEqual([512, 512]);
    expect(pngSize(maskable)).toEqual([512, 512]);
  });

  it('manifeste PWA : nom, couleurs de marque, icône masquable', () => {
    const manifest = JSON.parse(manifestRaw) as { name: string; lang: string; theme_color: string; icons: { purpose: string }[] };
    expect(manifest.name).toBe('Stratéo');
    expect(manifest.lang).toBe('fr');
    expect(manifest.theme_color).toBe('#041B3D');
    expect(manifest.icons.map((i) => i.purpose)).toContain('maskable');
  });

  it('favicon vectoriel sur fond bleu nuit', () => {
    expect(favicon.startsWith('<svg')).toBe(true);
    expect(favicon).toContain('fill="#041B3D"');
  });
});
