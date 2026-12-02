import { expect, test, type Page } from '@playwright/test';

/**
 * Mouvement mesuré dans Chromium (phase 11, ADR-0051) : durées des tokens (onglet 180 ms, sous-écran 250 ms,
 * progression 500 ms, confirmation 250 ms) et aucune animation quand le système ou le réglage « Animations réduites »
 * réduisent le mouvement.
 */
type Running = { readonly id: string; readonly name: string; readonly duration: number };

async function running(page: Page): Promise<Running[]> {
  return page.evaluate(() =>
    document.getAnimations().map((a) => ({
      id: a.id,
      name: 'animationName' in a ? String((a as CSSAnimation).animationName) : '',
      duration: Number(a.effect?.getTiming().duration ?? 0),
    })),
  );
}

const open = (page: Page, route: string) => page.goto(`/reflow/index.html?situation=entreprise&route=${encodeURIComponent(route)}`);

test.describe('mouvement selon l’appareil', () => {
  test.use({ reducedMotion: 'no-preference', viewport: { width: 1280, height: 900 } });

  test('durées des tokens : onglet, sous-écran, progression du plan, confirmation, fin d’audit', async ({ page }) => {
    await open(page, '/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Navigation principale', exact: true });

    await nav.getByRole('link', { name: 'Conseils' }).click();
    await page.waitForFunction(() => document.getAnimations().some((a) => a.id === 'st-page'));
    expect((await running(page)).filter((a) => a.id === 'st-page').map((a) => a.duration)).toEqual([180]);

    await page.getByRole('link', { name: /^Notifications/ }).click();
    await page.waitForFunction(() => document.getAnimations().some((a) => a.id === 'st-page' && a.effect?.getTiming().duration === 250));

    await open(page, '/audits/audit-1');
    await page.getByRole('button', { name: /Créer le plan/ }).click();
    await expect(page.getByRole('progressbar', { name: 'Avancement du plan' })).toBeVisible();
    const after = await running(page);
    expect(after.find((a) => a.name === 'st-grow')?.duration).toBe(500);

    // Confirmation : apparition en 250 ms.
    await open(page, '/profil');
    await page.getByRole('textbox', { name: /Nom affiché/ }).fill('Awa O.');
    await page.getByRole('textbox', { name: /Nom affiché/ }).press('Enter');
    await expect(page.getByText('Nom enregistré')).toBeVisible();
    expect((await running(page)).filter((a) => a.name === 'st-enter').map((a) => a.duration)).toContain(250);

    // Résultat de l'analyse : apparition en 400 ms.
    await open(page, '/espaces/ws-1/audits/nouveau');
    await page.getByRole('button', { name: 'Continuer' }).click();
    await page.getByRole('textbox', { name: /Nom affiché du profil/ }).fill('Maison Lysa');
    await page.getByRole('button', { name: 'Vérifier' }).click();
    await page.getByRole('checkbox', { name: /sources que j’ai le droit d’utiliser/ }).check();
    await page.getByRole('button', { name: 'Analyser' }).click();
    await expect(page.getByText('Étape 4 sur 4')).toBeVisible();
    expect((await running(page)).filter((a) => a.name === 'st-enter').map((a) => a.duration)).toContain(400);
  });
});

for (const how of ['système', 'réglage de l’application'] as const) {
  test.describe(`mouvement réduit (${how})`, () => {
    test.use({ reducedMotion: how === 'système' ? 'reduce' : 'no-preference', viewport: { width: 1280, height: 900 } });

    test('aucune animation : changement de page, progression, confirmation', async ({ page }) => {
      if (how !== 'système') {
        await page.addInitScript(() =>
          localStorage.setItem('strateo.preferences', JSON.stringify({ sounds: false, volume: 0.6, motion: 'reduce', tapSounds: false })),
        );
      }
      await open(page, '/');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--st-motion-navigation').trim())).toBe('0ms');
      const nav = page.getByRole('navigation', { name: 'Navigation principale', exact: true });
      await nav.getByRole('link', { name: 'Conseils' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Conseils' })).toBeVisible();
      await page.getByRole('link', { name: /^Notifications/ }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
      expect((await running(page)).filter((a) => a.duration > 1)).toEqual([]);

      await open(page, '/audits/audit-1');
      await page.getByRole('button', { name: /Créer le plan/ }).click();
      await expect(page.getByRole('progressbar', { name: 'Avancement du plan' })).toBeVisible();
      expect((await running(page)).filter((a) => a.duration > 1)).toEqual([]);

      await open(page, '/profil');
      await page.getByRole('textbox', { name: /Nom affiché/ }).fill('Awa O.');
      await page.getByRole('textbox', { name: /Nom affiché/ }).press('Enter');
      await expect(page.getByText('Nom enregistré')).toBeVisible();
      expect((await running(page)).filter((a) => a.duration > 1)).toEqual([]);
    });
  });
}
