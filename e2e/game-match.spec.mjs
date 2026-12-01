import { test, expect } from '@playwright/test';
import { arena, field, hand } from '../packages/game-core/tests/helpers.mjs';

const url = process.env.PPLALE_GAME_TEST_URL ?? 'http://localhost:3000/game/';
const storageKey = 'pplale-game-session-v2';
const savedGame = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)).game, storageKey);

async function loadBoard(page, game, mode = 'hotseat') {
  game.players[0].name = 'あなた';
  game.players[1].name = mode === 'cpu' ? 'CPU' : '相手';
  // Store the match from the game menu, then open the board, which loads it.
  // Any page of the site keeps the saved match: a plain file, so no room is made on the way.
  await page.goto(new URL('/robots.txt', url).href);
  await page.evaluate(({ game, mode, key }) => localStorage.setItem(key, JSON.stringify({ game, mode, level: 'easy' })), { game, mode, key: storageKey });
  await page.goto(new URL('play/', url).href);
  await expect(page.locator('[data-table]')).toBeVisible();
  await expect.poll(async () => (await savedGame(page)).phase).toBe('playing');
}

async function useSweet(page, uid) {
  await page.locator(`[data-hand-list] [data-hand="${uid}"]`).click();
  await page.getByRole('button', { name: '使う', exact: true }).click();
}

for (const viewport of [{ width: 1280, height: 860 }, { width: 844, height: 390 }]) {
  test.describe(`${viewport.width}px match controls`, () => {
    test.use({ viewport });

    test('guard restricts attack targets; a sweet removes it, then an attack wins', async ({ page }) => {
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const s = arena({ me: { field: ['y_20'], hand: ['s_6'] }, foe: { field: ['y_8', 'y_9'], points: 4 } });
      const attacker = field(s)[0], [guard, ordinary] = field(s, 1);
      await loadBoard(page, s);
      await page.locator(`[data-unit="${attacker}"]`).click();
      await expect(page.locator(`[data-unit="${guard}"]`)).toBeEnabled();
      await expect(page.locator(`[data-unit="${ordinary}"]`)).toBeDisabled();
      await page.getByRole('button', { name: '戻す ↶' }).click();
      await useSweet(page, hand(s)[0]);
      await expect(page.locator(`[data-unit="${ordinary}"]`)).toHaveClass(/targetable/);
      await page.locator(`[data-unit="${guard}"]`).click();
      await expect.poll(async () => (await savedGame(page)).players[1].field.includes(guard)).toBe(false);
      await page.locator(`[data-unit="${attacker}"]`).click();
      await expect(page.locator(`[data-unit="${ordinary}"]`)).toBeEnabled();
      const source = await page.locator(`[data-unit="${attacker}"]`).boundingBox();
      const target = await page.locator('[data-leader="1"]').getByRole('button', { name: 'お菓子ポイント 4', exact: true }).boundingBox();
      expect(source).not.toBeNull();
      expect(target).not.toBeNull();
      await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
      await page.mouse.down();
      await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 12 });
      await page.mouse.up();
      await expect.poll(async () => (await savedGame(page)).winner).toBe(0);
      // ゲームセット and the verdict play first, then the result screen stays.
      const result = page.getByRole('dialog', { name: '対戦結果' });
      await expect(result.getByText('あなたのかち!!', { exact: true })).toBeVisible({ timeout: 10000 });
      await page.reload();
      await expect(result.getByText('あなたのかち!!', { exact: true })).toBeVisible();
      expect(errors).toEqual([]);
    });

    test('Jonko concentrates the target, takes 0 damage, and the bonus draw remains available', async ({ page }) => {
      const s = arena({ me: { hand: ['s_6'] }, foe: { field: ['y_28', 'y_9'] } });
      s.players[0].played.push('s_7');
      const [jonko, ordinary] = field(s, 1);
      await loadBoard(page, s);
      await useSweet(page, hand(s)[0]);
      await expect(page.locator(`[data-unit="${jonko}"]`)).toHaveClass(/targetable/);
      await expect(page.locator(`[data-unit="${ordinary}"]`)).not.toHaveClass(/targetable/);
      await page.locator(`[data-unit="${jonko}"]`).click();
      // The effect is not announced: じょんこ just shows the damage it took, 0.
      await expect(page.getByRole('status', { name: '0ダメージ' })).toBeVisible();
      await page.locator('[data-deck="0-yojo"]').click();
      await expect.poll(async () => (await savedGame(page)).players[0].hand.length).toBe(1);
      expect((await savedGame(page)).cards[jonko].damage).toBe(0);
    });

    test('ability labels leave both card faces clear and all abilities are readable in the detail view', async ({ page }) => {
      const s = arena({ me: { field: ['y_6'] }, foe: { field: ['y_8'] } });
      const [near] = field(s), [far] = field(s, 1);
      Object.assign(s.cards[near], { keywords: ['charge', 'pierce', 'guard', 'taunt'], shield: true, hpBonus: 2 });
      await loadBoard(page, s);
      const ownCard = page.locator(`[data-unit="${near}"]`);
      const otherCard = page.locator(`[data-unit="${far}"]`);
      await expect(ownCard).toHaveAccessibleDescription('突撃・貫通・防衛・挑発・バリア');
      await expect(ownCard.getByText('+3', { exact: true })).toBeVisible();
      const ownFace = await ownCard.getByRole('img', { name: 'ほーずき' }).boundingBox();
      const otherFace = await otherCard.getByRole('img', { name: 'ちょり' }).boundingBox();
      for (const label of ['防衛', '挑発']) {
        const bounds = await ownCard.getByText(label, { exact: true }).boundingBox();
        expect(bounds.y).toBeGreaterThan(ownFace.y + ownFace.height);
      }
      const otherLabel = await otherCard.getByText('防衛', { exact: true }).filter({ visible: true }).boundingBox();
      expect(otherLabel.y + otherLabel.height).toBeLessThan(otherFace.y);
      const turnCounter = await page.getByRole('region', { name: 'あなたの盤面' }).getByRole('button', { name: /ターン数/ }).first().boundingBox();
      const lastLabel = await ownCard.getByText('挑発', { exact: true }).boundingBox();
      expect(lastLabel.y + lastLabel.height).toBeLessThan(turnCounter.y);

      await ownCard.click({ button: 'right' });
      const detail = page.getByRole('complementary', { name: 'カード情報' });
      await expect(detail.getByText('バリア', { exact: true })).toBeVisible();
      const detailFace = await detail.getByRole('img', { name: 'ほーずき' }).boundingBox();
      for (const label of ['突撃', '貫通', '防衛', '挑発', 'バリア']) {
        const bounds = await detail.getByText(label, { exact: true }).boundingBox();
        expect(bounds.x).toBeGreaterThan(detailFace.x + detailFace.width);
      }
    });
  });
}

test('CPU responds after turn end and returns control with a manual draw', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const s = arena({ me: { hand: ['y_9'] }, foe: { hand: ['y_0'] } });
  await loadBoard(page, s, 'cpu');
  // The ornament stays circular and its two-line label stays centered even on short screens.
  const endTurn = page.getByRole('button', { name: /ターン\s*終了/ });
  const originalViewport = page.viewportSize();
  for (const size of [{ width: 1280, height: 800 }, { width: 980, height: 600 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(size);
    await expect.poll(() => endTurn.evaluate(button => {
      const frame = button.getBoundingClientRect(), label = button.querySelector('span').getBoundingClientRect();
      return Math.max(Math.abs(frame.width - frame.height),
        Math.abs(frame.x + frame.width / 2 - label.x - label.width / 2),
        Math.abs(frame.y + frame.height / 2 - label.y - label.height / 2));
    })).toBeLessThan(1);
  }
  await page.setViewportSize(originalViewport);
  await page.getByRole('button', { name: /ターン\s*終了/ }).click();
  await expect.poll(async () => (await savedGame(page)).turn, { timeout: 30000 }).toBeGreaterThanOrEqual(5);
  await expect.poll(async () => (await savedGame(page)).active).toBe(0);
  await expect(page.locator('[data-deck="0-yojo"]')).toBeEnabled();
  await page.locator('[data-deck="0-yojo"]').click();
  await expect(page.getByRole('button', { name: /ターン\s*終了/ })).toBeEnabled();
  expect(errors).toEqual([]);
});

test('ending with eleven cards requires two hand exclusions before the turn changes', async ({ page }) => {
  const s = arena({ me: { hand: Array(11).fill('y_5') } });
  s.players[1].yojo = [];
  s.players[1].sweet = [];
  await loadBoard(page, s);
  await page.getByRole('button', { name: /ターン\s*終了/ }).click();
  await expect(page.getByText('あと2枚除外', { exact: true })).toBeVisible();
  const chosen = hand(s).slice(-2).reverse();
  await page.locator(`[data-hand-list] [data-hand="${chosen[0]}"]`).click();
  await expect(page.getByText('あと1枚除外', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('あと1枚除外', { exact: true })).toBeVisible();
  await page.locator(`[data-hand-list] [data-hand="${chosen[1]}"]`).click();
  await expect.poll(async () => (await savedGame(page)).active).toBe(1);
  const next = await savedGame(page);
  expect(next.players[0].hand).toHaveLength(9);
  expect(next.players[0].exile).toEqual(chosen);
  expect(next.players[0].nap).toHaveLength(0);
  // The PP left stays through the opponent's turn.
  expect(next.players[0].pp).toBe(s.players[0].pp);
  expect(next.pending).toBeNull();
});

test('second-player fifth-turn PP is shown as 7 / 5 and a temporary +2 marble', async ({ page }) => {
  const s = arena({ me: { turns: 4, ppBonus: 0 }, foe: { turns: 4, ppBonus: 0 } });
  await loadBoard(page, s);
  await page.getByRole('button', { name: /ターン\s*終了/ }).click();
  await expect(page.getByLabel('このターンの追加PP 2', { exact: true })).toBeVisible();
  await page.locator('[data-deck="1-yojo"]').click();
  await expect(page.getByRole('group', { name: '自分のPP 7 / 5', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('group', { name: '自分のPP 7 / 5', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /ターン\s*終了/ }).click();
  await expect(page.getByLabel('このターンの追加PP 2', { exact: true })).toBeHidden();
  // The 7 PP left stays (and is shown) through the opponent's turn; the +2 was for that turn only.
  expect((await savedGame(page)).players[1].pp).toBe(7);
});

test('second-player fifth-turn recovery stops at 5 after spending the extra PP', async ({ page }) => {
  const s = arena({ rules: { firstPlayer: 1 }, me: { turns: 5, ppBonus: 0, pp: 7, hand: ['y_141'] } });
  s.players[0].turnPpBonus = 2;
  await loadBoard(page, s);
  await expect(page.getByRole('group', { name: '自分のPP 7 / 5', exact: true })).toBeVisible();
  await page.locator(`[data-hand-list] [data-hand="${hand(s)[0]}"]`).click();
  await page.getByRole('button', { name: '場に出す', exact: true }).click();
  await expect(page.getByRole('group', { name: '自分のPP 5 / 5', exact: true })).toBeVisible();
  expect((await savedGame(page)).players[0].pp).toBe(5);
  await page.reload();
  await expect(page.getByRole('group', { name: '自分のPP 5 / 5', exact: true })).toBeVisible();
});

test('a threshold draw is mandatory: the only choice is the sweets deck', async ({ page }) => {
  const s = arena();
  s.players[0].points = 10;
  s.players[0].milestones = [10];
  s.pending = { prompt: 'お菓子ポイント到達：山札を押して1枚引いてください', task: { op: 'draw', actor: 0, deck: 'sweet', text: 'threshold' }, options: [{ id: 'sweet', label: 'お菓子デッキ' }] };
  await loadBoard(page, s);
  await expect(page.getByRole('button', { name: '引かない', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /ターン\s*終了/ })).toBeDisabled();
  await page.locator('[data-deck="0-sweet"]').click();
  await expect(page.getByRole('button', { name: /ターン\s*終了/ })).toBeEnabled();
  const next = await savedGame(page);
  expect(next.players[0].sweet).toHaveLength(9);
  expect(next.players[0].milestones).toEqual([10]);
});
