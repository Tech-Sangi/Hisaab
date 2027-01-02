import { expect, test, type Page } from '@playwright/test';

// The public pages: landing at /, features, one page per feature, and the way into the app.
test('signed-out visitors see the landing page and can reach sign-in', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Write the bill. Hisaab keeps the books.');
  // Where sign-up is open every ask leads to the free trial, with the server's own trial length; where it is
  // closed (CI, a private copy) the header asks visitors to contact us. Nothing offers a demo either way.
  const options = await (await page.request.get('/api/v1/auth/options')).json();
  const trial = page.getByRole('link', { name: new RegExp(`Start (your )?${options.trial_days}-day free trial`) });
  if (options.trial_signup) {
    expect(options.trial_days).toBe(14);
    await expect(trial.first()).toBeVisible();
  } else {
    await expect(page.getByRole('banner').getByRole('link', { name: 'Contact us' })).toBeVisible();
    await expect(trial).toHaveCount(0);
  }
  await expect(page.getByText(/book a demo/i)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Enter it once. Everything it touches updates.' })).toBeVisible();
  await page.getByRole('link', { name: 'Sign in', exact: true }).first().click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('picking an entry shows only the parts of the books it touches', async ({ page }) => {
  await page.goto('/');
  const node = (name: string) => page.locator('.eco-node', { has: page.getByText(name, { exact: true }) });
  await page.getByLabel('Goods received on credit').check();
  await expect(node('Stock')).toContainText('bags of rice in');
  await expect(node('Cash and bank')).toContainText('Not affected');
  await page.getByLabel('A cheque from a customer').check();
  await expect(node('Cash and bank')).toContainText('Cheques to deposit up');
  await expect(node('Stock')).toContainText('Not affected');
});

test('every feature has its own page, reachable from the index', async ({ page }) => {
  await page.goto('/features');
  await expect(page.getByRole('heading', { name: 'Features', level: 1 })).toBeVisible();
  const links = page.locator('a.fx-row');
  await expect(links).toHaveCount(8);
  await links.filter({ hasText: 'Job orders' }).click();
  await expect(page).toHaveURL(/\/features\/jobs$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Every order on one board');
  await page.goto('/features/not-a-feature');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('That feature page doesn’t exist');
});

test('after signing in, / is the dashboard and feature pages offer it', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email address').fill('owner@hisaab.demo');
  await page.getByLabel('Password', { exact: true }).fill('Hisaab-demo-2026!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('main#main')).toBeVisible();
  await page.goto('/features/stock');
  await expect(page.getByRole('link', { name: 'Open dashboard' }).first()).toBeVisible();
  await page.goto('/login');
  await expect(page).toHaveURL(/\/$/);
});

test('light mode is the default, even on a device set to dark', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('public pages open straight away, without the workspace splash', async ({ page }) => {
  for (const [path, heading] of [
    ['/pricing', 'Plans and pricing'],
    ['/about', 'From the bahi-khata to books that always balance'],
    ['/contact', 'Talk to us'],
    ['/faq', 'Questions and answers'],
    ['/security', 'How Hisaab protects your books'],
    ['/privacy', 'Privacy policy'],
    ['/terms', 'Terms of use'],
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    await expect(page.getByText('Opening your workspace…')).toHaveCount(0);
    await expect(page).toHaveTitle(/Hisaab/);
  }
});

test('pricing switches between monthly and yearly', async ({ page }) => {
  await page.goto('/pricing');
  const basic = page.locator('.site-plan', { has: page.getByRole('heading', { name: 'Basic' }) });
  await expect(basic.locator('.site-price')).toContainText('NPR 1,500');
  await expect(basic.locator('.site-price')).toContainText('per month');
  await page.getByRole('button', { name: /Yearly/ }).click();
  await expect(basic.locator('.site-price')).toContainText('NPR 15,000');
  await expect(basic.locator('.site-price')).toContainText('per year');
});

test('landing-page questions open in place, and the full list is one click away', async ({ page }) => {
  await page.goto('/');
  const faq = page.locator('.lfaq');
  await faq.locator('summary').first().click();
  await expect(faq.locator('details[open]')).toHaveCount(1);
  await faq.getByRole('link', { name: 'All questions and answers' }).click();
  await expect(page).toHaveURL(/\/faq$/);
});

test('the phone menu closes with Escape and gives focus back to its button', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/pricing');
  const button = page.getByRole('button', { name: 'Menu' });
  await button.click();
  await expect(page.getByRole('navigation', { name: 'Site' }).getByRole('link', { name: 'About' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(button).toBeFocused();
});

test('yearly prices say what you save', async ({ page }) => {
  await page.goto('/pricing');
  await page.getByRole('button', { name: /Yearly/ }).click();
  await expect(page.getByText('You save NPR 3,000 a year')).toBeVisible();
});

test('with reduced motion, pages appear complete with nothing animating', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const running = await page.evaluate(
    () =>
      document
        .getAnimations()
        .filter(a => a.playState === 'running' && !(a.effect as KeyframeEffect)?.target?.closest?.('.site-top')).length,
  );
  expect(running).toBe(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('opacity', '1');
});

test('moving between public pages keeps working, including Back', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Site' }).getByRole('link', { name: 'Pricing' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Plans and pricing');
  await page.getByRole('navigation', { name: 'Site' }).getByRole('link', { name: 'About' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('bahi-khata');
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Plans and pricing');
  expect(errors).toEqual([]);
});

/*
 * The signature scroll scene: scrolling through "From scattered records to financial clarity" on a wide screen
 * steps through all five stages, forward and back, and the overview is on screen at the end.
 */
const scrollScene = async (page: Page, direction: 1 | -1, stopAt: number) => {
  const target = page.locator('.ltx-steps li').nth(stopAt);
  for (let i = 0; i < 120 && !(await target.evaluate(li => li.classList.contains('is-now'))); i++) {
    await page.mouse.wheel(0, 150 * direction);
    await page.waitForTimeout(30);
  }
};

/* Wheels down through the section and lists the stages shown while its sticky scene is still on screen. */
const stagesWhileOnScreen = async (page: Page) => {
  const seen: number[] = [];
  for (let i = 0; i < 120; i++) {
    await page.mouse.wheel(0, 150);
    await page.waitForTimeout(30);
    const { now, inView } = await page.evaluate(() => ({
      now: [...document.querySelectorAll('.ltx-steps li')].findIndex(li => li.classList.contains('is-now')),
      inView: document.querySelector('.ltx')!.getBoundingClientRect().bottom >= innerHeight,
    }));
    if (!inView) break;
    if (seen[seen.length - 1] !== now) seen.push(now);
    if (now === 4) break;
  }
  return seen;
};

test.describe('the ledger scroll scene', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('steps through every stage forward and back', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('/');
    const steps = page.locator('.ltx-steps li');
    await expect(steps).toHaveCount(5);
    await expect(steps.first()).toHaveClass('is-now');
    await page.locator('.ltx').scrollIntoViewIfNeeded();
    expect(await stagesWhileOnScreen(page)).toEqual([0, 1, 2, 3, 4]);
    // Scroll on to the end of the section: the overview has faded in over the scene.
    for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 150);
    await expect(steps.nth(4)).toHaveClass('is-now');
    await expect(page.locator('.ltx-scene .ltx-dash')).toHaveCSS('opacity', '1');
    await scrollScene(page, -1, 0);
    await expect(steps.first()).toHaveClass('is-now');
    await expect(page.locator('.ltx-scene .ltx-dash')).toHaveCSS('opacity', '0');
    expect(errors).toEqual([]);
  });

  test('still steps through when the page above it shrinks after it was measured', async ({ page }) => {
    // Extra height above the section while ScrollTrigger first measures it (outside React's root, so hydration is
    // untouched), taken away afterwards: the same as a hidden page being shown or a block above it shrinking.
    await page.addInitScript(() =>
      document.addEventListener('DOMContentLoaded', () => {
        const spacer = document.createElement('div');
        spacer.id = 'e2e-spacer';
        spacer.style.height = '3000px';
        document.body.prepend(spacer);
      }),
    );
    await page.goto('/');
    await page.waitForFunction(
      () => performance.getEntriesByType('resource').some(e => /ScrollTrigger/.test(e.name)), // built: ScrollTrigger-<hash>.js; dev: gsap_ScrollTrigger.js
    );
    await page.waitForTimeout(500);
    await page.evaluate(() => document.getElementById('e2e-spacer')!.remove());
    await page.locator('.ltx').scrollIntoViewIfNeeded();
    expect(await stagesWhileOnScreen(page)).toEqual([0, 1, 2, 3, 4]);
  });
});
