import { test, expect } from '@playwright/test';

for (const { viewport, hasTouch } of [
  { viewport: { width: 375, height: 667 }, hasTouch: true },
  { viewport: { width: 844, height: 390 }, hasTouch: true },
  { viewport: { width: 1280, height: 720 }, hasTouch: false },
]) {
  test.describe(`card gallery at ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport, hasTouch });

    test('enlarges a card to fit the screen and keeps the close action reachable', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('pplale-install-dismissed-v1', String(Date.now())));
      await page.goto('/game/cpu/');
      const pad = page.getByRole('dialog', { name: 'ゲームメニュー' });
      await pad.getByRole('tab', { name: 'カード', exact: true }).click();
      await pad.getByRole('link', { name: /^図鑑/ }).click();
      await expect(pad.getByRole('heading', { name: 'カード図鑑' })).toBeVisible();
      const trigger = pad.getByRole('tabpanel').getByRole('list').getByRole('button').first();
      const openCard = () => hasTouch ? trigger.tap() : trigger.click();
      await openCard();

      const backdrop = page.locator('[data-card-detail]');
      const viewer = backdrop.getByRole('dialog', { name: /の拡大表示$/ });
      const image = viewer.getByRole('img').first();
      const close = viewer.getByRole('button', { name: '拡大表示を閉じる', exact: true });
      await expect(image).toBeInViewport({ ratio: .999 });
      await expect.poll(() => image.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
      const box = await image.boundingBox();
      expect(box.width / box.height).toBeCloseTo(2 / 3, 2);
      if (!hasTouch) {
        expect(box.width).toBeCloseTo(381, 0);
      } else if (viewport.width < viewport.height) {
        // About 360px with the new gutters; the old 32px deduction gives about 344px.
        expect(box.width).toBeGreaterThanOrEqual(350);
      } else {
        // About 375px tall now; the old 150px deduction gives about 241px.
        expect(box.height).toBeGreaterThanOrEqual(365);
      }

      await expect(close).toBeInViewport({ ratio: .999 });
      if (hasTouch) await close.tap();
      else await close.click();
      await expect(viewer).toHaveCount(0);
      await expect(trigger).toBeFocused();
      await openCard();
      await expect(viewer).toBeVisible();
      if (hasTouch) await backdrop.tap({ position: { x: 2, y: 2 } });
      else await page.keyboard.press('Escape');
      await expect(viewer).toHaveCount(0);
    });
  });
}
