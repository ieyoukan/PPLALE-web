import { test, expect } from '@playwright/test';
import { arena } from '../packages/game-core/tests/helpers.mjs';

// 対戦の曲：設定で選んだ曲が対戦で流れ、曲が始まると右側に曲名が一度出る。初期値はランダム。
const url = process.env.PPLALE_GAME_TEST_URL ?? 'http://localhost:3000/game/';
const choiceKey = 'pplale-match-bgm-v1';

test('the match music chosen in the settings plays in a match, and its title shows once', async ({ page }) => {
  await page.goto(new URL('settings/', url).href);
  // 音量のタブ（ランチパッドの「音量」）。
  await page.getByRole('tab', { name: '音量' }).click();
  const select = page.getByRole('combobox', { name: '対戦の曲' });
  await expect(select).toHaveValue('random');
  await select.selectOption({ label: 'lolipop♪cafe' });
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), choiceKey)).toBe('lolipop-cafe');

  const game = arena({ me: { field: ['y_20'] }, foe: { field: ['y_8'] } });
  game.players[0].name = 'あなた'; game.players[1].name = '相手';
  await page.evaluate(game => localStorage.setItem('pplale-game-session-v2', JSON.stringify({ game, mode: 'hotseat', level: 'easy' })), game);
  await page.goto(new URL('play/', url).href);
  await expect(page.locator('[data-table]')).toBeVisible();
  // Sound starts with the first tap.
  await page.mouse.click(10, 10);
  const title = page.locator('[data-now-playing]');
  await expect(title).toHaveAttribute('data-now-playing', 'lolipop-cafe', { timeout: 15_000 });
  await expect(title).toContainText('lolipop♪cafe');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: test.info().outputPath('match.png') });
});

test.describe('スマホのBGM音量', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 } });

  test('指で選んだ中間音量が、消音解除のフェード終了後も出力に反映される', async ({ page }) => {
    test.setTimeout(90_000);
    // Observe the live music before and after all gain stages, without changing its route.
    await page.addInitScript(() => {
      const connect = AudioNode.prototype.connect;
      const next = new WeakMap();
      AudioNode.prototype.connect = function (target, ...args) {
        const result = connect.call(this, target, ...args);
        next.set(this, target);
        if (this instanceof MediaElementAudioSourceNode) {
          const meter = node => {
            const analyser = node.context.createAnalyser();
            const data = new Float32Array(analyser.fftSize);
            connect.call(node, analyser);
            return () => {
              analyser.getFloatTimeDomainData(data);
              return Math.hypot(...data);
            };
          };
          let last = target;
          while (next.get(last) instanceof GainNode) last = next.get(last);
          const input = meter(this), output = meter(last);
          window.musicLevel = () => this.mediaElement.paused ? 0 : output() / input();
        }
        return result;
      };
    });
    await page.goto(new URL('settings/', url).href);
    await page.getByRole('tab', { name: '音量' }).tap();
    const slider = page.getByRole('slider', { name: 'BGM' });
    const level = () => page.evaluate(() => window.musicLevel?.());
    await expect(slider).toHaveValue('30');
    await expect.poll(level, { timeout: 15_000 }).toBeCloseTo(0.099, 2);
    for (const [width, height] of [[844, 390], [390, 844]]) {
      await page.setViewportSize({ width, height });
      const landscape = width > height;
      await expect.poll(async () => {
        const box = await slider.boundingBox();
        return box.width > box.height;
      }).toBe(landscape);
      const tap = async fraction => {
        const { x, y, width: w, height: h } = await slider.boundingBox();
        await page.touchscreen.tap(x + w * (landscape ? fraction : 0.5), y + h * (landscape ? 0.5 : 1 - fraction));
      };
      await tap(0.99);
      await expect(slider).toHaveValue('100');
      await expect.poll(level).toBeCloseTo(0.33, 2);
      await tap(0.01);
      await expect(slider).toHaveValue('0');
      await expect.poll(level).toBe(0);
      await tap(0.25);
      await tap(0.5);
      const percent = Number(await slider.inputValue());
      expect(Math.abs(percent - 50)).toBeLessThanOrEqual(2);
      // Wait past the entire 900ms fade: a transient match mid-ramp isn't enough.
      await page.waitForTimeout(1100);
      await expect.poll(level).toBeCloseTo(0.33 * percent / 100, 2);
    }
  });
});
