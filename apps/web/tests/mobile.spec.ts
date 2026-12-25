import { test, expect } from '@playwright/test';
import path from 'node:path';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

test('Drive with touch controls and rotate during a journey', async ({ page }) => {
  const errors: string[] = [];
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url());
  });
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  const shot = (name: string) =>
    page.screenshot({
      path: path.join(process.env.ARTIFACT_DIR ?? 'test-results/screenshots', name + '.png'),
    });
  const tap = (selector: string) => page.locator(selector).tap({ timeout: 20000 });
  const check = expect.configure({ timeout: 18000 });
  const noOverflow = async () => {
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll('.screen-shell,.menu-card,.touch-drive,.cab-topbar,.desk')].every(
          (el) => el.scrollWidth <= el.clientWidth + 1,
        ),
      ),
    ).toBeTruthy();
  };
  await page.goto(process.env.MOBILE_TEST_URL ?? '/');
  await check(page.locator('.route-summary')).toContainText('471.0');
  await noOverflow();
  await shot('phone-menu');
  await tap('#menu-map');
  await check(page.locator('#corridor-stats')).toContainText('833');
  await page.fill('#station-search-input', 'UBL');
  await page.locator('.result-item').first().tap();
  await check(page.locator('#station-detail')).toBeVisible();
  await tap('#btn-close-detail');
  await tap('#map-fold');
  await tap('#btn-map-drive');
  await noOverflow();
  await tap('[data-svc-id=TAG_2023_12079]');
  await tap('#btn-to-preview');
  await tap('[data-loco="WDP-4D"]');
  await page.selectOption('#coach-type', 'ICF');
  await noOverflow();
  await tap('#btn-start-driving');
  await check(page.locator('#touch-speed')).toContainText('km/h');
  await tap('.touch-actions [data-action="Power +"]');
  await tap('.touch-actions [data-action="Power +"]');
  await check(page.locator('#touch-power')).toContainText('N2');
  await check.poll(async () => Number(await page.textContent('#hud-speed'))).toBeGreaterThan(0.1);
  await shot('phone-chase');
  await tap('#views');
  await tap('#view-CAB');
  await check(page.locator('#views')).toHaveAttribute('data-mode', 'CAB');
  await tap('#touch-wipers');
  await check(page.locator('#touch-wipers')).toHaveAttribute('aria-pressed', 'true');
  await tap('#touch-stop');
  await check(page.locator('#touch-stop')).toHaveText('Reset');
  await check(page.locator('#hud-speed')).toHaveText('0.0');
  await tap('#touch-stop');
  await noOverflow();
  await shot('phone-cab');
  await tap('#touch-more');
  await tap('#ctrl-lights');
  await check(page.locator('#ctrl-lights')).toHaveAttribute('aria-pressed', 'false');
  await noOverflow();
  await shot('phone-panel');
  await tap('#touch-more');
  await page.setViewportSize({ width: 844, height: 390 });
  await check(page.locator('#sim-canvas-host canvas')).toHaveCSS('width', '844px');
  await tap('.touch-actions [data-action="Train brake"]');
  await check(page.locator('#touch-brake')).toHaveText('Brake 25%');
  await tap('.touch-actions [data-action="Release all"]');
  await check(page.locator('#touch-brake')).toHaveText('Brake 0%');
  await noOverflow();
  await shot('phone-landscape');
  await tap('#touch-more');
  await tap('#ctrl-hide');
  await tap('.restore');
  await tap('#pause');
  await tap('#resume');
  await tap('#pause');
  await tap('#menu');
  await check(page.locator('#menu-start')).toBeVisible();
  expect(errors).toEqual([]);
});
