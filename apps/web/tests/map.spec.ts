import { test, expect } from '@playwright/test';
import path from 'node:path';

const ARTIFACT_DIR = process.env.ARTIFACT_DIR ?? 'test-results/screenshots';

test('Full E2E: Menu -> Railway Map -> Train Selection -> Journey Preview -> 3D Driving Simulator', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    console.error(err);
    pageErrors.push(err.message);
  });

  await page.goto('/');

  // 1. Main Menu
  await expect(page.locator('.hero-title')).toHaveText('RAILQUEST INDIA');
  await expect(page.locator('.menu-card')).toContainText('connected route');
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen-01-menu.png') });

  if (process.env.LOW_GRAPHICS) {
    await page.click('#menu-settings');
    await page.click('[data-qual=LOW]');
    await page.click('#btn-set-back');
  }

  // 2. Explore Railway Map
  await page.click('#menu-map');
  const mapCanvas = page.locator('#map canvas');
  await expect(mapCanvas).toBeVisible();
  const mapBox = await mapCanvas.boundingBox();
  expect(mapBox).not.toBeNull();
  expect(mapBox!.width).toBeGreaterThan(800);
  expect(mapBox!.height).toBeGreaterThan(500);

  await expect(page.locator('#corridor-stats')).toContainText('833 track ways');
  await page.click('#btn-provenance');
  await expect(page.locator('#provenance-drawer')).toContainText('SWR_SYSTEM_MAP_2026');
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen-02-map-corridor.png') });
  await page.click('#btn-close-prov');

  // Station search
  await page.fill('#station-search-input', 'UBL');
  await page.locator('#station-results .result-item').first().click();
  await expect(page.locator('#station-detail')).toBeVisible();
  await expect(page.locator('#station-detail')).toContainText('VERIFIED_OPEN_DATA');
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen-03-map-station.png') });

  // Search an archived service by number
  await page.click('#tab-trains');
  await page.fill('#train-search-input', '12079');
  await expect(page.locator('#train-matches')).toContainText('06:00');

  // 3. Train Services
  await page.click('#btn-map-drive');
  await expect(page.locator('.menu-card')).toContainText('SIM-EXP-01');
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen-04-train-services.png') });

  // 4. Journey Preview & Start Driving
  await page.click('[data-svc-id=TAG_2023_12079]');
  await page.click('#btn-to-preview');
  await expect(page.locator('#btn-start-driving')).toBeEnabled();
  await page.click('#btn-start-driving');

  // 5. 3D Driving Simulator & Driver Cabin
  const simCanvas = page.locator('#sim-canvas-host canvas');
  await expect(simCanvas).toBeVisible();
  const simBox = await simCanvas.boundingBox();
  expect(simBox).not.toBeNull();
  expect(simBox!.width).toBeGreaterThan(800);

  await expect(page.locator('#hud-ai-count')).toHaveText('3', { timeout: 20000 });

  // Apply throttle notch 6 using keyboard and verify train accelerates along track
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('KeyW');
  }
  await expect(page.locator('#hud-throttle')).toHaveText('N6');

  // Wait for realistic 879-tonne train acceleration in headless software WebGL
  await page.waitForTimeout(4500);
  const speedText = await page.locator('#hud-speed').textContent();
  expect(Number(speedText)).toBeGreaterThan(0.3);

  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'overhaul-chase.png') });

  // Switch to TRACKSIDE view and capture screenshot
  await page.keyboard.press('4');
  await expect(page.locator('#ctrl-cam')).toContainText('TRACKSIDE');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'overhaul-trackside.png') });

  for (const [key, mode] of [
    ['3', 'FRONT'],
    ['5', 'SIDE'],
    ['6', 'AERIAL'],
    ['7', 'FREE'],
    ['8', 'PASSENGER'],
  ]) {
    await page.keyboard.press(key);
    await expect(page.locator('#ctrl-cam')).toContainText(mode, { timeout: 15000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, mode + '.png') });
  }

  // Switch to CAB view and capture screenshot
  await page.keyboard.press('1');
  await expect(page.locator('#ctrl-cam')).toContainText('CAB');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'overhaul-cab.png') });

  const fps = await page.evaluate(async () => {
    const start = performance.now();
    let frames = 0;
    do {
      await new Promise(requestAnimationFrame);
      frames++;
    } while (performance.now() - start < 5000);
    return (frames * 1000) / (performance.now() - start);
  });
  console.log('Cab browser animation frames/sec', fps);
  await page.click('#rain');
  await expect(page.locator('#rain')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Shift+v');
  await expect(page.locator('#ctrl-wipers')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('m');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'cab-wet.png') });
  await page.keyboard.press('m');
  await page.click('#show-desk');
  // Test Service Brake
  await page.click('#ctrl-brk-up');
  await page.click('#ctrl-brk-up');

  await expect(page.locator('#ctrl-brk-up')).toContainText('50%');
  await expect(page.locator('#hud-speed')).toHaveText('0.0', { timeout: 90000 });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
