import { expect, test } from '@playwright/test';

/**
 * Démarrage du Web mesuré (phase 12, ADR-0052, objectif < 3 s) : build de production servi tel quel (`vite preview`),
 * cache vide à chaque essai, téléphone simulé (412 px, processeur ralenti 4 fois, 4G : 9 Mbit/s, 60 ms). Mesure :
 * depuis le début de la navigation jusqu'à l'écran de connexion utilisable (bouton « Se connecter » affiché).
 */
const PREVIEW = 'http://127.0.0.1:5180/';

test('écran de connexion utilisable en moins de 3 s (médiane de 3 chargements à froid)', async ({ browser }) => {
  test.setTimeout(120_000);
  const runs: number[] = [];
  for (let i = 0; i < 3; i++) {
    const context = await browser.newContext({ viewport: { width: 412, height: 915 }, serviceWorkers: 'block' });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 60,
      downloadThroughput: (9_000_000 / 8) * 0.9,
      uploadThroughput: (1_500_000 / 8) * 0.9,
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.goto(PREVIEW, { waitUntil: 'commit' });
    await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible({ timeout: 30_000 });
    runs.push(await page.evaluate(() => performance.now()));
    await context.close();
  }
  const median = [...runs].sort((a, b) => a - b)[1] as number;
  console.info(`Démarrage Web (processeur ×4, 4G) : ${runs.map((r) => Math.round(r)).join(', ')} ms ; médiane ${Math.round(median)} ms`);
  expect(median).toBeLessThan(3000);
});
