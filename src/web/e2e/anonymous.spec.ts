import { expect, test } from '@playwright/test';
import { fr, openFirstItem } from './support';

/** The areas the landing header leads to, and where each one opens. */
const landingAreas = [
  ['Projets', '/build'],
  ['Résoudre', '/solve'],
  ['Découvrir', '/discover'],
  ['Apprendre', '/apprendre'],
  ['Connect', '/connect'],
] as const;

test.describe('Anonymous visitor', () => {
  test('the landing page loads with its title, and each area opens from its header', async ({
    page,
  }) => {
    // The landing has no side navigation: its own header leads to the five areas.
    await page.goto('/');
    await expect(page).toHaveTitle(/Open Stack/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Les projets avancent mieux à plusieurs' }),
    ).toBeVisible();
    const areas = page.getByRole('navigation', { name: 'Rubriques' });
    for (const [name, path] of landingAreas) {
      await areas.getByRole('link', { name, exact: true }).click();
      await expect(page).toHaveURL((url) => url.pathname === path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.goto('/');
    }
    // What follows the hero does not depend on the content of the site.
    const main = page.getByRole('main');
    await expect(main.getByRole('link', { name: 'Voir les projets' })).toBeVisible();
    await expect(
      main.getByRole('region', { name: 'Des réponses qui tiennent la route' }),
    ).toBeVisible();
  });

  test('on a narrow screen the landing reaches the same areas from its menu', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/');
    await expect(page.getByRole('navigation', { name: 'Rubriques' })).toBeHidden();
    const toggle = page.getByRole('banner').getByRole('button', { name: 'Menu' });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    for (const [name] of landingAreas) {
      await expect(page.getByRole('banner').getByRole('link', { name, exact: true })).toBeVisible();
    }
    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeFocused();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('Découvrir lists catalogue entries and an entry opens', async ({ page }) => {
    await openFirstItem(page, '/discover', 'Résultats');
    await expect(page.getByRole('navigation', { name: 'Fil d’Ariane' })).toBeVisible();
  });

  test('Résoudre lists questions and a question opens', async ({ page }) => {
    await openFirstItem(page, '/solve', 'Questions');
    // The answers heading counts them (« 1 réponse », « 2 réponses ») or says the question waits for one.
    await expect(
      page.getByRole('heading', {
        level: 2,
        name: /^(Réponses|\d+ réponses?|En attente d’une réponse)$/,
      }),
    ).toBeVisible();
  });

  test('Construire lists projects and a project opens', async ({ page }) => {
    await openFirstItem(page, '/build', 'Projets');
  });

  test('Apprendre lists articles and an article opens', async ({ page }) => {
    await page.goto('/apprendre');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Développer à l’ère des agents' }),
    ).toBeVisible();
    // Articles, then the series: one list (learn.browse.label).
    const all = page.getByRole('region', { name: 'Articles', exact: true });
    await expect(all.getByRole('listitem').first()).toBeVisible();
    await openFirstItem(page, '/apprendre', 'Articles');
  });

  test('the site search returns results', async ({ page }) => {
    await page.goto('/recherche');
    await page.getByRole('searchbox', { name: 'Votre recherche' }).fill('webhook');
    // The results follow what is typed: there is no button to press.
    // At least one result group, and not the empty state.
    await expect(page.getByRole('main').getByRole('listitem').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: /Aucun résultat/ })).toHaveCount(0);
  });

  for (const path of ['/solve', '/discover', '/apprendre', '/connect']) {
    test(`nothing of ${path} passes over the top bar while it scrolls`, async ({ page }) => {
      await page.goto(path);
      const list = page.getByRole('main').getByRole('listitem').first();
      await expect(list).toBeVisible();
      const over = await page.evaluate(async () => {
        const main = document.querySelector('[role=main]');
        const found = new Set<string>();
        const end = Math.min(document.documentElement.scrollHeight - innerHeight, 900);
        for (let y = 0; y <= end; y += 20) {
          scrollTo({ top: y, behavior: 'instant' });
          await new Promise(requestAnimationFrame);
          for (let x = 8; x < innerWidth; x += 24) {
            const top = document.elementFromPoint(x, 28);
            if (top && y > 0 && main?.querySelector('.shell-page')?.contains(top)) {
              found.add(top.tagName);
            }
          }
        }
        return [...found];
      });
      expect(over).toEqual([]);
    });
  }

  test('the language switches to English and back to French', async ({ page }) => {
    await page.goto('/discover');
    const nav = page.getByRole('navigation', { name: fr.nav.label });
    await expect(nav.getByRole('link', { name: fr.nav.solve, exact: true })).toBeVisible();

    await page.getByRole('button', { name: fr.account.prefs }).click();
    await page.getByRole('menuitemradio', { name: 'English' }).click();
    await expect(
      page
        .getByRole('navigation', { name: 'Main navigation' })
        .getByRole('link', { name: 'Solve', exact: true }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Preferences' }).click();
    await page.getByRole('menuitemradio', { name: 'Français' }).click();
    await expect(nav.getByRole('link', { name: fr.nav.solve, exact: true })).toBeVisible();
  });
});
