import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { seedGuestDecks } from './fixtures/guestDecks.mjs';

const base = process.env.PPLALE_ROOM_TEST_URL;
test.skip(!base, 'set PPLALE_ROOM_TEST_URL to a web app connected to a room server');

test('the seat opens deck thumbnails, previews a candidate and confirms it without losing the room', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}/game/`);
  await page.waitForURL(/\/game\/room\/\d{6}\/$/, { timeout: 30000 });
  const roomURL = page.url();
  await page.getByRole('button', { name: 'この席にすわる' }).first().click();
  await page.getByRole('button', { name: /^デッキ:/ }).click();
  const list = page.getByRole('dialog', { name: 'デッキをえらぶ' });
  const search = list.getByRole('searchbox', { name: 'デッキを探す' });
  await search.fill('イチゴ');
  const trial = list.getByRole('button', { name: /いちごのおためしデッキ/ });
  await expect(trial).toHaveAttribute('aria-pressed', 'true');
  await expect(list.getByRole('img', { name: 'いちごのおためしデッキのデッキ画像' })).toBeVisible();
  await trial.click();
  const preview = page.getByRole('dialog', { name: 'いちごのおためしデッキ' });
  const layout = preview.getByRole('group', { name: 'デッキのカード' });
  await expect(layout.locator('[data-kind="yojo"]')).toHaveCount(20);
  await expect(layout.locator('[data-kind="sweet"]')).toHaveCount(10);
  await expect(layout.locator('[data-kind="playable"]')).toHaveCount(1);
  await expect(preview.getByRole('button', { name: 'このデッキにする', exact: true })).toBeInViewport();
  const contents = preview.locator(':scope > div').last();
  const card = layout.locator('[data-kind="sweet"]').first();
  await card.scrollIntoViewIfNeeded();
  const firstYojo = await layout.locator('[data-kind=yojo]').first().boundingBox();
  const firstSweet = await layout.locator('[data-kind=sweet]').first().boundingBox();
  const playable = await layout.locator('[data-kind=playable]').boundingBox();
  expect(firstYojo.x + firstYojo.width).toBeLessThan(firstSweet.x);
  expect(playable.y).toBeGreaterThan(firstSweet.y + firstSweet.height);
  expect(Math.abs(playable.x - firstSweet.x)).toBeLessThan(1);
  const scrollBefore = await contents.evaluate(element => element.scrollTop);
  await card.click();
  const enlarged = page.getByRole('dialog', { name: /の拡大表示$/ });
  await expect(enlarged).toBeVisible();
  expect((await enlarged.getByRole('img').first().boundingBox()).height).toBeGreaterThan(400);
  const enlargedFace = enlarged.getByRole('img').first();
  const initialRotation = await enlargedFace.evaluate(image => getComputedStyle(image.parentElement.parentElement).transform);
  await page.mouse.move(1000, 160);
  await expect.poll(() => enlargedFace.evaluate(image => getComputedStyle(image.parentElement.parentElement).transform)).not.toBe(initialRotation);

  await expect(preview.locator('../..')).toHaveAttribute('inert', '');
  await page.keyboard.press('Escape');
  await expect(enlarged).toHaveCount(0);
  await expect(preview).toBeVisible();
  await expect(card).toBeFocused();
  expect(await contents.evaluate(element => element.scrollTop)).toBe(scrollBefore);
  await card.click();
  await enlarged.getByRole('button', { name: '拡大表示を閉じる', exact: true }).click();
  await expect(enlarged).toHaveCount(0);
  await expect(preview).toBeVisible();
  await preview.getByRole('button', { name: '閉じる', exact: true }).click();
  await expect(list).toBeVisible();
  await expect(search).toHaveValue('イチゴ');
  await expect(list.getByRole('button', { name: /おまかせデッキ/ })).toHaveCount(0);
  await search.clear();
  await list.getByRole('button', { name: /おまかせデッキ/ }).click();
  const random = page.getByRole('dialog', { name: 'おまかせデッキ', exact: true });
  await expect(random).toContainText('対戦の準備ができたときにカードが決まります');
  await random.getByRole('button', { name: 'このデッキにする', exact: true }).click();
  await expect(page.getByRole('button', { name: 'デッキ: おまかせデッキ', exact: true })).toBeVisible();
  await expect(page).toHaveURL(roomURL);
  await page.getByRole('button', { name: /^デッキ:/ }).click();
  await expect(list.getByRole('button', { name: /おまかせデッキ/ })).toHaveAttribute('aria-pressed', 'true');
  await list.getByRole('button', { name: '閉じる', exact: true }).click();
  await page.getByRole('button', { name: 'じゅんびOK!', exact: true }).click();
  await page.getByRole('button', { name: /^デッキ:/ }).click();
  await expect(random).toBeVisible();
  await expect(random.getByRole('button', { name: 'このデッキにする' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a saved deck with three copies can be edited and played when the room removes the limit', async ({ page }) => {
  test.setTimeout(90_000);
  const trial = JSON.parse(readFileSync(new URL('../src/data/strawberryStableDeck.json', import.meta.url)));
  const name = 'とここを三枚入れたデッキ';
  const soda = 'ソーダを二枚入れたデッキ';
  await seedGuestDecks(page, [
    { ...trial, id: 'three', name, yojo: ['y_1', ...trial.yojo.slice(1)] },
    { ...trial, id: 'soda', name: soda, sweet: ['s_0', 's_0', ...trial.sweet.slice(2)] },
  ]);
  await page.goto(`${base}/game/`);
  await page.waitForURL(/\/game\/room\/\d{6}\/$/, { timeout: 30000 });
  await page.getByRole('button', { name: 'この席にすわる' }).first().click();

  const picker = page.getByRole('dialog', { name: 'デッキをえらぶ' });
  const pick = deck => picker.getByRole('button').filter({ hasText: deck });
  const preview = page.getByRole('dialog', { name, exact: true });
  const choose = page.getByRole('button', { name: 'このデッキにする', exact: true });
  const openPicker = () => page.getByRole('button', { name: /^デッキ:/ }).click();
  await openPicker();
  await expect(pick(name)).toHaveAttribute('data-unusable', 'true');
  await pick(name).click();
  await expect(preview).toContainText('とここ（いちご）は2枚までです');
  await expect(choose).toHaveCount(0);
  await preview.getByRole('button', { name: '閉じる', exact: true }).click();
  await picker.getByRole('button', { name: '閉じる', exact: true }).click();

  await page.getByRole('button', { name: 'ルール', exact: true }).click();
  const rules = page.getByRole('dialog', { name: 'ルームを編集' });
  await rules.getByRole('radio', { name: '制限なし', exact: true }).click();
  await rules.getByRole('button', { name: '保存', exact: true }).click();
  await expect(rules).toBeHidden();
  await openPicker();
  await expect(pick(name)).not.toHaveAttribute('data-unusable', 'true');
  await expect(pick(soda)).toHaveAttribute('data-unusable', 'true');
  await pick(name).click();
  await expect(choose).toBeEnabled();
  await preview.getByRole('button', { name: '編集', exact: true }).click();
  await page.getByRole('button', { name: '編成する', exact: true }).click();
  const copies = page.locator('[data-drop=deck]').getByRole('button', { name: 'とここをぬく', exact: true });
  await expect(copies).toHaveCount(3);
  await copies.first().click();
  await page.getByRole('region', { name: 'いちご', exact: true }).getByRole('button', { name: 'とここを入れる', exact: true }).click();
  await expect(copies).toHaveCount(3);
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('button', { name: `デッキ: ${name}`, exact: true })).toBeVisible();

  // The CPU's picker shares the search and takes the same deck under these rules.
  await page.getByRole('button', { name: '対戦相手をえらぶ', exact: true }).click();
  await page.getByRole('button', { name: 'CPUと対戦', exact: true }).click();
  await page.getByRole('button', { name: /^CPUのデッキをえらぶ/ }).click();
  await picker.getByRole('searchbox', { name: 'デッキを探す' }).fill('とここを三枚');
  await expect(pick(soda)).toHaveCount(0);
  await pick(name).click();
  await choose.click();
  await page.getByRole('button', { name: 'このCPUを呼ぶ', exact: true }).click();
  await expect(page.getByRole('button', { name: `CPUのデッキ: ${name}`, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'じゅんびOK!', exact: true }).click();
  await expect(page.getByRole('group', { name: '先攻・後攻のダイス' })).toBeVisible({ timeout: 20000 });
});

test('the gallery shares the rotating card viewer, including tokens', async ({ page }) => {
  await page.goto(`${base}/game/cards/zukan/`);
  await page.getByRole('tab', { name: /トークン/ }).click();
  const token = page.getByRole('tabpanel').getByRole('list').getByRole('button').first();
  await token.click();
  const enlarged = page.getByRole('dialog', { name: /の拡大表示$/ });
  await expect(enlarged).toBeVisible();
  const face = enlarged.getByRole('img').first();
  const initial = await face.evaluate(image => getComputedStyle(image.parentElement.parentElement).transform);
  await page.mouse.move(1000, 150);
  await expect.poll(() => face.evaluate(image => getComputedStyle(image.parentElement.parentElement).transform)).not.toBe(initial);
  await page.keyboard.press('Escape');
  await expect(enlarged).toHaveCount(0);
  await expect(token).toBeFocused();
});
