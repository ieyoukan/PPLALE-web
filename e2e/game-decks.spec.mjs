import { test, expect } from '@playwright/test';
import { seedGuestDecks } from './fixtures/guestDecks.mjs';

// ランチパッドのデッキ管理：ゲストのデッキ作成・保存・すぐ使うポップアップ・確認、席からの作成、英語表示。
const base = process.env.PPLALE_ROOM_TEST_URL;
test.skip(!base, 'set PPLALE_ROOM_TEST_URL to a web app connected to a room server');
test.use({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } });
test.setTimeout(90_000);

async function newDeck(page) {
  // The address leads to the room first; the menu opens over it once the room is there.
  await page.waitForURL(/\/game\/room\/\d{6}\/$/, { timeout: 30000 });
  const pad = page.getByRole('dialog', { name: /^(ゲームメニュー|Game menu)$/ });
  await pad.getByRole('button', { name: /あたらしく作る|Make a new deck/ }).click();
  return pad;
}

test('a guest makes a deck by tapping and dragging, saves it in the browser and copies its codes at once', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(`${base}/game/decks/`);
  const pad = await newDeck(page);
  await page.getByRole('button', { name: /^からっぽ/ }).click();
  await expect(page.getByRole('heading', { name: 'デッキ編成', exact: true })).toBeVisible();

  const pool = page.locator('[data-drop=pool]'), deck = page.locator('[data-drop=deck]');
  const firstCard = pool.getByRole('button', { name: /を入れる$/ }).first();
  await firstCard.click();
  await firstCard.click();
  await expect(firstCard).toBeDisabled();
  // Dragged from the list onto the deck.
  const from = await pool.getByRole('button', { name: /を入れる$/ }).nth(3).boundingBox(), to = await deck.boundingBox();
  await page.mouse.move(from.x + 20, from.y + 30); await page.mouse.down();
  await page.mouse.move(from.x + 60, from.y + 30, { steps: 4 }); await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 }); await page.mouse.up();
  await expect(deck.getByRole('button', { name: /をぬく$/ })).toHaveCount(3);
  await expect(deck.getByText('/ 20')).toBeVisible();
  // Dragged back out of the deck removes one.
  const slot = await deck.getByRole('button', { name: /をぬく$/ }).last().boundingBox(), list = await pool.boundingBox();
  await page.mouse.move(slot.x + 20, slot.y + 30); await page.mouse.down();
  await page.mouse.move(slot.x - 40, slot.y + 30, { steps: 4 }); await page.mouse.move(list.x + 100, list.y + 200, { steps: 8 }); await page.mouse.up();
  await expect(deck.getByRole('button', { name: /をぬく$/ })).toHaveCount(2);

  await page.getByRole('tab', { name: 'お菓子', exact: true }).click();
  await pool.getByRole('button', { name: /を入れる$/ }).nth(1).click();
  await expect(deck.getByRole('button', { name: /をぬく$/ })).toHaveCount(1);
  await page.getByRole('textbox', { name: 'デッキの名前' }).fill('テストのデッキ');
  await page.getByRole('button', { name: '保存', exact: true }).click();

  // Back at the list, the deck's popup opens: codes, costs, the playable.
  const quick = page.getByRole('dialog', { name: 'テストのデッキ', exact: true });
  await expect(quick).toBeVisible();
  await quick.getByRole('button', { name: 'コピー', exact: true }).first().click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^\d+,\d+$/);
  await quick.getByRole('button', { name: 'プレイアブルを変える', exact: true }).click();
  await quick.getByRole('group', { name: 'プレイアブルを選ぶ' }).getByRole('button').first().click();
  // Review & share returns to the popup when closed.
  await quick.getByRole('button', { name: '確認・共有' }).click();
  const review = page.getByRole('dialog', { name: 'テストのデッキ', exact: true });
  await expect(review.locator('[data-deck-card]')).toHaveCount(4);
  await review.getByRole('button', { name: '閉じる', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'テストのデッキ', exact: true }).getByRole('button', { name: '編成する' })).toBeVisible();
  await page.getByRole('dialog', { name: 'テストのデッキ', exact: true }).getByRole('button', { name: '閉じる', exact: true }).click();
  await expect(pad.getByRole('button', { name: 'テストのデッキ', exact: true })).toBeVisible();

  // Kept in this browser (the same place the site's guest decks use).
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('localDecks') ?? '[]').length)).toBe(1);
});

test('the deck editor allows two copies of each fruit variant', async ({ page }) => {
  await page.goto(`${base}/game/decks/`);
  await newDeck(page);
  await page.getByRole('button', { name: /^からっぽ/ }).click();
  await page.getByRole('textbox', { name: 'カードを探す' }).fill('うゆち');
  for (const fruit of ['いちご', 'ぶどう']) {
    const card = page.getByRole('region', { name: fruit, exact: true }).getByRole('button', { name: 'うゆちを入れる', exact: true });
    await card.click();
    await card.click();
    await expect(card).toBeDisabled();
  }
  await expect(page.locator('[data-drop=deck]').getByRole('button', { name: 'うゆちをぬく', exact: true })).toHaveCount(4);
});

test('saved decks can be searched by name, fruit inclusion, exclusion and exact composition', async ({ page }) => {
  await seedGuestDecks(page, [
    { id: 'mixed', name: 'よくばりデッキ', yojo: ['y_0', 'y_31', 'y_65'], sweet: ['s_39'] },
    { id: 'orange', name: 'ソーダのデッキ', yojo: [], sweet: ['s_39'] },
    { id: 'strawberry', name: 'オレンジ気分', yojo: ['y_0'], sweet: [] },
  ]);
  await page.goto(`${base}/game/decks/`);
  const list = page.getByRole('region', { name: 'マイデッキ' });
  const group = list.getByRole('group', { name: 'フルーツで絞る' });
  const search = list.getByRole('searchbox', { name: 'デッキを探す' });
  const deck = name => list.getByRole('button', { name, exact: true });
  const strawberry = group.getByRole('button', { name: 'いちご', exact: true });
  const grape = group.getByRole('button', { name: 'ぶどう', exact: true });

  await search.fill('オレンジ');
  await expect(deck('よくばりデッキ')).toBeVisible();
  await expect(deck('ソーダのデッキ')).toBeVisible();
  await expect(deck('オレンジ気分')).toHaveCount(0);
  await search.clear();
  await strawberry.click();
  await expect(strawberry).toHaveAccessibleDescription('いちごを含む');
  await expect(deck('オレンジ気分')).toBeVisible();
  await expect(deck('よくばりデッキ')).toBeVisible();
  await expect(deck('ソーダのデッキ')).toHaveCount(0);
  await grape.click();
  await expect(deck('よくばりデッキ')).toBeVisible();
  await expect(deck('オレンジ気分')).toHaveCount(0);
  await grape.click();
  await expect(grape).toHaveAccessibleDescription('ぶどうを含まない');
  await expect(deck('よくばりデッキ')).toHaveCount(0);
  await expect(deck('オレンジ気分')).toBeVisible();
  await grape.click();
  await expect(grape).toHaveAccessibleDescription('ぶどうは指定なし');
  await expect(deck('よくばりデッキ')).toBeVisible();

  await group.getByRole('button', { name: '選んだフルーツだけ' }).click();
  for (const name of ['ぶどう', 'めろん', 'おれんじ']) {
    await expect(group.getByRole('button', { name, exact: true })).toHaveAccessibleDescription(`${name}を含まない`);
  }
  await expect(deck('オレンジ気分')).toBeVisible();
  await expect(deck('よくばりデッキ')).toHaveCount(0);
  await expect(deck('ソーダのデッキ')).toHaveCount(0);
  await search.fill('ソーダ');
  await expect(list.getByRole('status')).toHaveText('条件に合うデッキがありません');
  await expect(list.getByRole('button', { name: 'あたらしく作る' })).toBeVisible();
  await group.getByRole('button', { name: 'フルーツの指定を解除' }).click();
  await expect(deck('ソーダのデッキ')).toBeVisible();
  await expect(deck('オレンジ気分')).toHaveCount(0);
});

test('a deck made from the seat becomes the seat\'s deck', async ({ page }) => {
  await page.goto(`${base}/game/`);
  await page.waitForURL(/\/game\/room\/\d{6}\/$/, { timeout: 30000 });
  await page.getByRole('button', { name: 'この席にすわる', exact: true }).first().click();
  await page.getByRole('button', { name: /^デッキ:/ }).first().click();
  await page.getByRole('button', { name: 'つくる', exact: true }).click();
  await page.getByRole('button', { name: /^おまかせ/ }).click();
  await page.getByRole('textbox', { name: 'デッキの名前' }).fill('席のデッキ');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'ゲームメニュー', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'デッキ: 席のデッキ', exact: true })).toBeVisible();
});

test.describe('in English', () => {
  test.use({ locale: 'en-US' });
  test('the deck screens, card names and texts follow the browser language', async ({ page }) => {
    await page.goto(`${base}/game/decks/`);
    await newDeck(page);
    await page.getByRole('button', { name: /^Empty/ }).click();
    await expect(page.getByRole('heading', { name: 'Deck editor', exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Little girls', exact: true })).toBeVisible();
    await page.locator('[data-drop=pool]').getByRole('button', { name: /: enlarge$/ }).first().click();
    const text = page.getByRole('region', { name: 'Card text' });
    await expect(text).toContainText('Strawberry');
    await expect(text.getByRole('heading')).toHaveText(/[A-Za-z]/);
  });
});
