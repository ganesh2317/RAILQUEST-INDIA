import { test, expect } from '@playwright/test';
import path from 'node:path';

const output = process.env.ARTIFACT_DIR ?? 'test-results/screenshots';

test('ICF, driver interlocks, movement, camera controls and pause', async ({ page }) => {
  test.setTimeout(480000);
  page.setDefaultTimeout(25000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const press = (key: string) => page.keyboard.press(key);
  const read = (selector: string) => page.locator(selector).textContent();
  const check = expect.configure({ timeout: 20000 });
  const snap = (name: string) => page.screenshot({ path: path.join(output, name + '.png') });
  await page.goto('/');
  await page.click('#menu-settings');
  await page.click('[data-qual=LOW]');
  await page.click('.bindings summary');
  await page.getByRole('button', { name: 'Sand · Z' }).click();
  await press('KeyO');
  await expect(page.getByRole('button', { name: 'Sand · O' })).toBeVisible();
  await page.click('#btn-set-back');
  await page.click('#menu-start');
  await page.click('[data-loco="WAP-4"]');
  await page.selectOption('#coach-type', 'ICF');
  await page.click('#btn-start-driving');
  await check(page.locator('#hud-max-spd')).toHaveText('110');
  await check(page.locator('#hud-ai-count')).toHaveText('3');
  for (const [key, id, on] of [
    ['l', 'lights', false],
    ['t', 'tail', false],
    ['g', 'desk', false],
    ['Shift+v', 'wipers', true],
    ['o', 'sand', true],
    ['y', 'pan', false],
    ['x', 'doors', true],
  ] as const) {
    await press(key);
    await check(page.locator('#ctrl-' + id)).toHaveAttribute('aria-pressed', String(on));
  }
  await press('w');
  await check(page.locator('#hud-throttle')).toHaveText('N0');
  await snap('ICF');
  await press('x');
  await press('y');
  await press('l');
  await press('3');
  await check(page.locator('#ctrl-cam')).toContainText('FRONT');
  await snap('WAP4');
  await press('8');
  await check(page.locator('#ctrl-cam')).toContainText('PASSENGER');
  await snap('ICF-interior');
  await press('c');
  await check(page.locator('#ctrl-cam')).toContainText('CAB');
  await page.keyboard.down('h');
  await check(page.locator('#ctrl-horn')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.up('h');
  await check(page.locator('#ctrl-horn')).toHaveAttribute('aria-pressed', 'false');
  await press('n');
  await check(page.locator('#hud-rev')).toHaveText('NEU');
  await press('r');
  await check(page.locator('#hud-rev')).toHaveText('REV');
  await press('r');
  await press('q');
  await check(page.locator('#read2')).toHaveText('25%');
  await press('e');
  await press('ArrowUp');
  await press('w');
  await check(page.locator('#read0')).toContainText('75 kN');
  await press('s');
  await check(page.locator('#read0')).toContainText('38 kN');
  await press('r');
  await check(page.locator('#hud-rev')).toHaveText('FWD');
  await press('w');
  await check.poll(async () => Number(await read('#hud-speed'))).toBeGreaterThan(0.5);
  await press('Escape');
  await check(page.locator('dialog')).toBeVisible();
  const speed = await read('#hud-speed');
  await page.waitForTimeout(1100);
  expect(await read('#hud-speed')).toBe(speed);
  await page.check('#mute');
  await page.locator('#height').press('ArrowRight');
  await page.locator('#distance').press('ArrowRight');
  await page.locator('#fov').press('ArrowRight');
  await page.click('#resume');
  await check.poll(async () => Number(await read('#hud-speed'))).toBeGreaterThan(Number(speed));
  await press('Space');
  await check(page.locator('#hud-speed')).toHaveText('0.0');
  await press('Space');
  await press('d');
  await check(page.locator('#read1')).toHaveText('25%');
  await press('a');
  await check(page.locator('#read1')).toHaveText('0%');
  await press('m');
  await expect(page.locator('.restore')).toBeVisible();
  await page.click('.restore');
  await press('7');
  await page.mouse.move(500, 400);
  await page.mouse.down();
  await page.mouse.move(640, 450, { steps: 3 });
  await page.mouse.up();
  await page.mouse.wheel(0, -120);
  await press('v');
  await check(page.locator('#ctrl-cam')).toContainText('CHASE');
  await press('4');
  await check(page.locator('#views')).toHaveAttribute('data-mode', 'TRACKSIDE');
  await page.click('#views');
  await page.click('#post');
  await press('Escape');
  await page.click('#restart');
  await check(page.locator('#ctrl-cam')).toContainText('CHASE');
  await check(page.locator('#hud-speed')).toHaveText('0.0');
  await page.click('#pause');
  await page.click('#pause-map');
  await check(page.locator('#map canvas')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Diesel cab keeps compact window clear and routes handle drags to physics', async ({ page }) => {
  await page.setViewportSize({ width: 646, height: 596 });
  await page.goto('/');
  await page.click('#menu-start');
  await page.click('[data-loco="WDP-4D"]');
  await page.click('#btn-start-driving');
  await expect(page.locator('#hud-ai-count')).toHaveText('3', { timeout: 30000 });
  await page.click('#views');
  await page.click('#view-CAB');
  await expect(page.locator('#rain')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#camera-list')).toBeHidden();
  const bar = await page.locator('.cab-topbar').boundingBox();
  expect(bar!.height).toBeLessThan(50);
  await page.waitForTimeout(1800);
  await page.screenshot({ path: path.join(output, 'compact-cab.png') });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(1600);
  await page.screenshot({ path: path.join(output, 'diesel-cab.png') });

  const check = expect.configure({ timeout: 20000 });
  const drag = async (x: number, y: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 30, { steps: 3 });
    await page.mouse.up();
  };
  // Coordinates refer to the physical controls at the default 58 degree FOV.
  for (const [x, y, id] of [
    [270, 588, 'lights'],
    [314, 588, 'wipers'],
    [867, 572, 'desk'],
    [585, 681, 'sand'],
    [579, 723, 'doors'],
    [572, 769, 'tail'],
    [560, 826, 'ebrake'],
  ] as const) {
    const control = page.locator('#ctrl-' + id);
    const before = await control.getAttribute('aria-pressed');
    await page.mouse.click(x, y);
    await check(control).toHaveAttribute('aria-pressed', String(before !== 'true'));
    await page.mouse.click(x, y);
    await check(control).toHaveAttribute('aria-pressed', before!);
  }
  await page.mouse.click(909, 572);
  await check(page.locator('#hud-rev')).toHaveText('NEU');
  await page.mouse.click(909, 572);
  await check(page.locator('#hud-rev')).toHaveText('REV');
  await page.mouse.click(909, 572);
  await check(page.locator('#hud-rev')).toHaveText('FWD');
  await drag(300, 690);
  await check(page.locator('#hud-throttle')).toHaveText('N2');
  await check
    .poll(async () => Number(await page.locator('#hud-speed').textContent()))
    .toBeGreaterThan(0.1);
  await drag(879, 678);
  await check(page.locator('#read1')).toHaveText('20%');
  await drag(1080, 670);
  await check(page.locator('#read2')).toHaveText('20%');
  await page.mouse.move(879, 673);
  await page.mouse.wheel(0, -100);
  await check(page.locator('#read1')).toHaveText('30%');
});
