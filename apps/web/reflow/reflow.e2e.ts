import { expect, test, type Page } from '@playwright/test';

/**
 * Agrandissement à 200 % et largeur de 320 px (phase 10, WCAG 1.4.10 « Redistribution ») : chaque écran tient dans la
 * largeur, sans barre de défilement horizontale ni contenu coupé. 640 px correspond à un zoom de 200 % sur un écran
 * de 1280 px ; 320 px à 400 %. Seuls les tableaux défilant dans leur propre cadre sont admis (exception de la norme).
 */
const widths = [
  { width: 320, label: '320 px (zoom 400 %)' },
  { width: 640, label: '640 px (zoom 200 % sur 1280 px)' },
];

type Screen = { readonly name: string; readonly situation: string; readonly route: string; readonly steps?: (page: Page) => Promise<void> };

const screens: Screen[] = [
  { name: 'connexion', situation: 'deconnecte', route: '/connexion' },
  { name: 'inscription', situation: 'deconnecte', route: '/inscription' },
  { name: 'mot de passe oublié', situation: 'deconnecte', route: '/mot-de-passe-oublie' },
  { name: 'nouveau mot de passe', situation: 'deconnecte', route: '/reinitialiser' },
  { name: 'confidentialité', situation: 'deconnecte', route: '/confidentialite' },
  { name: 'premier accueil', situation: 'nouveau', route: '/bienvenue' },
  { name: 'accueil', situation: 'entreprise', route: '/' },
  { name: 'audits', situation: 'entreprise', route: '/audits' },
  { name: 'conseils', situation: 'entreprise', route: '/conseils' },
  { name: 'outils', situation: 'entreprise', route: '/outils' },
  { name: 'profil', situation: 'entreprise', route: '/profil' },
  { name: 'aide', situation: 'entreprise', route: '/aide' },
  { name: 'notifications', situation: 'entreprise', route: '/notifications' },
  { name: 'fiche de l’espace', situation: 'entreprise', route: '/espaces/ws-1' },
  { name: 'clients', situation: 'smm', route: '/clients' },
  { name: 'fiche d’un client', situation: 'smm', route: '/espaces/ws-1' },
  { name: 'administration', situation: 'admin', route: '/admin' },
  {
    name: 'audit enregistré et plan d’action',
    situation: 'entreprise',
    route: '/audits/audit-1',
    steps: async (page) => {
      await page.getByRole('button', { name: /Créer le plan/ }).click();
      await expect(page.getByRole('button', { name: /Créer le plan/ })).toHaveCount(0);
    },
  },
  {
    name: 'nouvel audit, quatre étapes',
    situation: 'entreprise',
    route: '/espaces/ws-1/audits/nouveau',
    steps: async (page) => {
      await page.getByRole('button', { name: 'Continuer' }).click();
      await page.getByRole('textbox', { name: /Nom affiché du profil/ }).fill('Maison Lysa');
      await page.getByRole('textbox', { name: /Bio ou description/ }).fill('Pagnes tissés à Ouagadougou. Commandez sur WhatsApp.');
      await expectNoOverflow(page, 'étape 2');
      await page.getByRole('button', { name: 'Vérifier' }).click();
      await expectNoOverflow(page, 'étape 3');
      await page.getByRole('checkbox', { name: /sources que j’ai le droit d’utiliser/ }).check();
      await page.getByRole('button', { name: 'Analyser' }).click();
      await expect(page.getByText('Étape 4 sur 4')).toBeVisible();
    },
  },
];

/** Éléments visibles qui dépassent de la largeur, hors cadres défilants (tableaux) et textes réservés aux lecteurs d'écran. */
async function expectNoOverflow(page: Page, where: string) {
  const report = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const describe = (el: Element) => {
      const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
      return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}.${[...el.classList].slice(0, 4).join('.')} « ${text} »`;
    };
    const inScrollingBox = (el: Element) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        if ((s.overflowX === 'auto' || s.overflowX === 'scroll') && p.clientWidth < p.scrollWidth) return true;
      }
      return false;
    };
    const hidden = (el: Element) => {
      for (let p: Element | null = el; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.visibility === 'hidden' || s.display === 'none' || s.clipPath !== 'none' || s.clip !== 'auto') return true;
      }
      return false;
    };
    const offenders: string[] = [];
    for (const el of document.body.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right <= vw + 1 && r.left >= -1) continue;
      if (inScrollingBox(el) || hidden(el)) continue;
      offenders.push(`${describe(el)} : ${Math.round(r.left)} → ${Math.round(r.right)} px`);
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || !node.textContent?.trim() || inScrollingBox(parent) || hidden(parent)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if ([...range.getClientRects()].some((r) => r.right > vw + 1 || r.left < -1)) {
        offenders.push(`texte « ${node.textContent.trim().slice(0, 60)} »`);
      }
    }
    return { vw, scrollWidth: document.documentElement.scrollWidth, offenders: offenders.slice(0, 8) };
  });
  expect(report.offenders, `${where} : éléments hors de la largeur`).toEqual([]);
  expect(report.scrollWidth, `${where} : défilement horizontal de la page`).toBeLessThanOrEqual(report.vw);
}

for (const { width, label } of widths) {
  test.describe(label, () => {
    test.use({ viewport: { width, height: 800 } });
    for (const s of screens) {
      test(s.name, async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.goto(`/reflow/index.html?situation=${s.situation}&route=${encodeURIComponent(s.route)}`);
        await expect(page.locator('main, [role="main"]').first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        await expectNoOverflow(page, s.name);
        if (s.steps) {
          await s.steps(page);
          await expectNoOverflow(page, `${s.name} (fin)`);
        }
        expect(errors).toEqual([]);
      });
    }
  });
}
