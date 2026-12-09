import { expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { test } from './fixtures/auth-app';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('vidyalayaa_splash_shown', '1'));
});

test('public legal and cookie preference routes render cleanly with zero private API calls or a11y violations', async ({
  page,
  authAppURL,
  isMobile,
}) => {
  test.setTimeout(60_000);
  const apiRequests: string[] = [];
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/')) apiRequests.push(request.url());
  });

  await page.goto(authAppURL + '/explore');
  const footer = page.locator('footer.explore-footer');
  await expect(footer.getByRole('link', { name: 'Disclaimer', exact: true })).toBeVisible({
    timeout: 20_000,
  });
  for (const label of ['Terms And Conditions', 'Privacy', 'Cookie Preferences']) {
    await expect(footer.getByRole('link', { name: label, exact: true })).toBeVisible();
  }

  await footer.getByRole('link', { name: 'Disclaimer', exact: true }).click();
  await expect(page).toHaveURL(/\/disclaimer$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Disclaimer' })).toBeVisible({
    timeout: 20_000,
  });
  if (isMobile) {
    await expect(page.getByRole('link', { name: 'Back to Explore', exact: true })).toBeVisible();
  }
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page
    .getByRole('navigation', { name: 'Legal and preference sections' })
    .getByRole('link', { name: 'Terms And Conditions', exact: true })
    .click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Terms And Conditions' }),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page
    .getByRole('navigation', { name: 'Legal and preference sections' })
    .getByRole('link', { name: 'Privacy', exact: true })
    .click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page
    .getByRole('navigation', { name: 'Legal and preference sections' })
    .getByRole('link', { name: 'Cookie Preferences', exact: true })
    .click();
  await expect(page).toHaveURL(/\/cookies$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Cookie Preferences' }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  if (isMobile) {
    await page.screenshot({
      path: 'test-results/legal-cookies-mobile.png',
      fullPage: true,
      animations: 'disabled',
    });
    await page.setViewportSize({ width: 320, height: 640 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    const tabBox = await page.locator('.legal-tab').first().boundingBox();
    expect(tabBox?.height).toBeGreaterThanOrEqual(40);
    const actionBox = await page
      .getByRole('button', { name: 'Save preferences', exact: true })
      .boundingBox();
    expect(actionBox?.height).toBeGreaterThanOrEqual(44);
  }

  await page.goto(authAppURL + '/cookie-preferences');
  await expect(page).toHaveURL(/\/cookies$/);

  await page.goto(authAppURL + '/login');
  const loginLegal = page.getByRole('navigation', { name: 'Legal and preferences' });
  for (const label of ['Disclaimer', 'Terms And Conditions', 'Privacy', 'Cookie Preferences']) {
    await expect(loginLegal.getByRole('link', { name: label, exact: true })).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  expect(apiRequests).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('cookie preferences persist choices and clear optional local theme storage when disabled', async ({
  page,
  authAppURL,
}) => {
  test.setTimeout(60_000);
  await page.goto(authAppURL + '/explore');
  const selector = page.getByRole('combobox', { name: 'Theme' });
  await expect(selector).toBeVisible({ timeout: 20_000 });
  await selector.selectOption('dark');
  expect(await page.evaluate(() => localStorage.getItem('vidyalayaa.theme.guest'))).toBe('dark');

  await page.goto(authAppURL + '/cookies');
  await expect(page.getByRole('button', { name: 'Necessary only', exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole('button', { name: 'Necessary only', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('necessary-only');

  expect(await page.evaluate(() => localStorage.getItem('vidyalayaa.theme.guest'))).toBeNull();
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('vidyalayaa.cookie_preferences') || 'null'),
  );
  expect(stored).toMatchObject({
    essential: true,
    preferences: false,
    diagnostics: false,
  });

  await page.reload();
  const checkboxes = page.locator('input[type="checkbox"]');
  await expect(checkboxes.nth(0)).not.toBeChecked();
  await expect(checkboxes.nth(1)).not.toBeChecked();

  await page.getByRole('button', { name: 'Accept all', exact: true }).click();
  await expect(checkboxes.nth(0)).toBeChecked();
  await expect(checkboxes.nth(1)).toBeChecked();
});
