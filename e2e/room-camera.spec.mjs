import { test, expect } from '@playwright/test';
import { arena, run } from '../packages/game-core/tests/helpers.mjs';
import { viewFor } from '../packages/game-core/dist/index.js';

const base = process.env.PPLALE_ROOM_TEST_URL;
test.skip(!base, 'set PPLALE_ROOM_TEST_URL to a web app with a room server URL');

async function room(page, seat = 0, direct = false, position, clock = false) {
  const id = '123456'; let socket, version = 0;
  let game = position ?? arena({ me: { hand: ['y_0'] }, foe: { hand: ['y_1'] } }); game.active = seat;
  let playing = direct;
  const messages = [];
  const view = () => ({ id, version: ++version, status: playing ? 'playing' : 'lobby', match: 1, matchId: 'camera-match', seat, spectators: 0,
    rules: { fruits: ['strawberry'], extendedPlayable: false, spectators: true, ...(clock && {turnSeconds:120}) },
    ...(clock && {serverNow:Date.now(),turnClock:{turn:game.turn,side:game.active,remainingMs:62000,deadline:null}}), last: null, resigned: null,
    players: [0, 1].map(side => ({ member: side === seat ? 'me' : 'friend', name: side === seat ? 'あなた' : 'フレンド', online: true, ready: playing })),
    game: playing ? viewFor(game, seat) : null,
    plaza: { name: '星空のルーム', visibility: 'invite', me: 'me', owner: 'me', creator: { name: 'あなた' },
      members: [{ id: 'me', name: 'あなた', online: true }, { id: 'friend', name: 'フレンド', online: true }], invite: 'test' },
  });
  await page.addInitScript(id => localStorage.setItem('pplale-plaza-v1', JSON.stringify({ current: id, rooms: { [id]: { token: 'test', at: Date.now() } } })), id);
  await page.routeWebSocket(/\/rooms\/123456\/socket/, ws => {
    socket = ws; ws.onMessage(bytes => {
      const message = JSON.parse(String(bytes)); messages.push(message);
      if (message.type === 'hello') ws.send(JSON.stringify({ type: 'view', view: view() }));
      if (message.type === 'action') {
        if (message.action.action === 'command') {
          game = run(game, message.action.command);
          ws.send(JSON.stringify({ type: 'view', view: { ...view(), last: { command: message.action.command } } }));
        }
        ws.send(JSON.stringify({ type: 'result', n: message.n }));
      }
    });
  });
  await page.goto(`${base}/game/room/${id}/`);
  await expect(page.locator('[data-room-scene]')).toBeVisible();
  return { messages, uid: game.players[seat].hand[0], show: active => { playing = active; socket.send(JSON.stringify({ type: 'view', view: view() })); } };
}

for (const { seat, viewport } of [
  { seat: 0, viewport: { width: 1280, height: 800 } },
  { seat: 1, viewport: { width: 1280, height: 800 } },
  { seat: 0, viewport: { width: 390, height: 844 } },
]) test(`camera preserves the room and interactive board from seat ${seat} at ${viewport.width}x${viewport.height}`, async ({ page }, info) => {
  await page.setViewportSize(viewport);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const { show, messages, uid } = await room(page, seat);
  await expect(page.locator('[data-room-camera="lobby"]')).toBeVisible();
  await page.evaluate(() => {
    window.__sceneWatch = { nodes: ['[data-room-scene]', '[data-room-floor]', '[data-room-desk]'].map(selector => document.querySelector(selector)), frames: 0, missing: 0, running: true };
    const sample = () => { const watch = window.__sceneWatch; if (!watch.running) return; watch.frames++; if (watch.nodes.some(node => !node?.isConnected || !node.checkVisibility())) watch.missing++; requestAnimationFrame(sample); };
    requestAnimationFrame(sample);
  });
  // Record, from the moment the camera starts, whether the board was already drawn and how long frames took.
  await page.evaluate(() => {
    const flight = window.__flight = { boardAtStart: null, gaps: [] };
    const scene = document.querySelector('[data-room-scene]');
    new MutationObserver((_, observer) => {
      if (scene.dataset.roomCamera !== 'moving') return;
      observer.disconnect();
      flight.boardAtStart = !!scene.querySelector('[data-table] img') && [...scene.querySelectorAll('[data-table] img')].every(image => image.complete);
      let last = performance.now();
      const frame = now => { flight.gaps.push(now - last); last = now; if (scene.dataset.roomCamera === 'moving') requestAnimationFrame(frame); };
      requestAnimationFrame(frame);
    }).observe(scene, { attributes: true, attributeFilter: ['data-room-camera'] });
  });
  show(true);
  await expect(page.locator('[data-room-camera="moving"]')).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(260);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-room-floor]').parentElement).transform === getComputedStyle(document.querySelector('[data-room-board-projection]')).transform)).toBe(true);
  await page.screenshot({ path: info.outputPath('camera-midway.png') });
  await expect(page.locator('[data-room-camera="match"]')).toBeVisible();
  // The board was drawn before the turn began, and the turn ran without a long stall.
  const flight = await page.evaluate(() => window.__flight);
  expect(flight.boardAtStart).toBe(true);
  expect(Math.max(...flight.gaps.slice(1))).toBeLessThan(120);
  await expect(page.locator('[data-room-scene] [data-table]')).toHaveCount(1);
  await expect(page.locator('[data-in-scene]')).toHaveCSS('display', 'contents');
  const roomBounds = await page.locator('[data-room-view]').boundingBox();
  await page.locator(`[data-hand-list] [data-hand="${uid}"]`).click();
  await page.getByRole('button', { name: '場に出す', exact: true }).click();
  await expect(page.locator(`[data-room-scene] [data-unit="${uid}"]`)).toBeVisible();
  expect(await page.locator('[data-room-view]').boundingBox()).toEqual(roomBounds);
  await expect(page.getByRole('button', { name: 'メニュー', exact: true })).toBeInViewport();
  await page.screenshot({ path: info.outputPath('camera-in-match.png') });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'ゲームメニュー', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  show(false);
  await expect(page.locator('[data-room-camera="lobby"]')).toBeVisible();
  const watch = await page.evaluate(() => { const watch = window.__sceneWatch; watch.running = false; return { frames: watch.frames, missing: watch.missing }; });
  expect(watch.frames).toBeGreaterThan(10); expect(watch.missing).toBe(0);
  expect(messages.filter(message => message.type === 'hello')).toHaveLength(1);
  expect(errors).toEqual([]);
});

for (const reduced of [false, true]) test(`direct match entry and reduced motion avoid an extra camera flight (${reduced})`, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const { show } = await room(page, 0, !reduced);
  if (reduced) show(true);
  await expect(page.locator('[data-room-camera="match"]')).toBeVisible({ timeout: 20000 });
  const animations = await page.locator('[data-room-floor]').evaluate(floor => floor.parentElement.getAnimations().filter(animation => animation.playState === 'running').length);
  expect(animations).toBe(0);
  await expect(page.locator('[data-scene-ready="true"]')).toHaveCount(1);
});

test('dragging a hand card onto the persistent table uses the same input and animation root', async ({ page }) => {
  const { uid, messages } = await room(page, 0, true);
  await expect(page.locator('[data-room-camera="match"]')).toBeVisible({ timeout: 20000 });
  const roomBounds = await page.locator('[data-room-view]').boundingBox();
  const hand = await page.locator(`[data-hand-list] [data-hand="${uid}"]`).boundingBox();
  const slot = await page.locator('[data-side="0"][data-slot="0"]').boundingBox();
  await page.mouse.move(hand.x + hand.width / 2, hand.y + 25);
  await page.mouse.down();
  await page.mouse.move(slot.x + slot.width / 2, slot.y + slot.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator(`[data-room-scene] [data-unit="${uid}"]`)).toBeVisible();
  expect(messages.some(message => message.action?.command?.type === 'play')).toBe(true);
  expect(await page.locator('[data-room-view]').boundingBox()).toEqual(roomBounds);
});

test('cancelling a camera animation still enables the settled match controls', async ({ page }) => {
  const { show } = await room(page);
  await expect(page.locator('[data-room-camera="lobby"]')).toBeVisible();
  show(true);
  await expect(page.locator('[data-room-camera="moving"]')).toBeVisible({ timeout: 20000 });
  await page.locator('[data-room-floor]').evaluate(floor => floor.parentElement.getAnimations().forEach(animation => animation.cancel()));
  await expect(page.locator('[data-room-camera="match"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'メニュー', exact: true })).toBeInViewport();
  await expect(page.locator('[data-scene-ready="true"]')).toHaveCount(1);
});

for(const {seat,viewport} of [
  {seat:0,viewport:{width:1280,height:860}},
  {seat:0,viewport:{width:844,height:390}},
  {seat:1,viewport:{width:844,height:390}},
  {seat:1,viewport:{width:390,height:844}},
]) test(`revealed cards leave sweets readable in the room from seat ${seat} at ${viewport.width}x${viewport.height}`,async({page})=>{
  await page.setViewportSize(viewport);
  const game=arena({me:{hand:Array(18).fill('y_0'),points:7},foe:{hand:Array(18).fill('y_0'),points:9}});
  for(const player of game.players)for(const uid of player.hand)game.cards[uid].revealed=true;
  await room(page,seat,true,game);
  await expect(page.locator('[data-scene-ready="true"]')).toHaveCount(1,{timeout:20000});
  const value=page.locator(`[data-leader="${seat}"] [class*="counterValue"] > span`).first();
  await expect(value).toHaveText(seat===0?'7':'9');
  const unobscured=()=>value.evaluate(element=>{
    const r=element.getBoundingClientRect(),leader=element.closest('[data-leader]');
    return [.25,.5,.75].every(fraction=>leader.contains(document.elementFromPoint(r.x+r.width*fraction,r.y+r.height/2)));
  });
  await expect.poll(unobscured).toBe(true);
  await page.locator('[data-hand-list] [data-hand]').last().focus();
  await expect.poll(unobscured).toBe(true);
  await page.screenshot({path:`/tmp/pplale-room-revealed-points-${seat}-${viewport.width}.png`});
});


for(const viewport of [{width:1280,height:860},{width:844,height:390},{width:390,height:844}])test(`room seat one keeps all counters and the clock readable at ${viewport.width}x${viewport.height}`,async({page})=>{
  await page.setViewportSize(viewport);
  const game=arena({me:{playable:'p_6'},foe:{playable:'p_6'}});
  game.players.forEach((player,side)=>{player.played=[...Array(side?5:2).fill('y_2'),...Array(side?7:3).fill('s_0')];player.mp=side?12:6;player.mochidaLeft=side?9:4;});
  const connection=await room(page,1,true,game,true);
  await expect(page.locator('[data-scene-ready="true"]')).toHaveCount(1,{timeout:20000});
  const end=page.getByRole('button',{name:/ターン\s*終了/});const before=await end.boundingBox();
  for(const side of [0,1]){
    const counters=page.locator(`[data-pp="${side}"] [data-resource]`);await expect(counters).toHaveCount(4);
    for(const counter of await counters.all()){
      await expect.poll(()=>counter.evaluate(element=>{const r=element.getBoundingClientRect(),top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return element.contains(top)?null:{resource:element.dataset.resource,cover:top?.closest('button')?.getAttribute('aria-label')??top?.outerHTML.slice(0,160)};})).toBeNull();
    }
  }
  await expect(page.locator('[data-pp="1"] [data-resource="uyuchi"]')).toContainText('5');
  const clock=page.getByRole('timer',{name:'ターン残り時間'});await expect(clock).toBeVisible();await expect(clock.locator('time')).toHaveText('1:02');
  // The ring is centred on the button it surrounds.
  const ring=await clock.boundingBox(),button=await end.boundingBox();
  expect(Math.abs(ring.x+ring.width/2-(button.x+button.width/2))).toBeLessThan(1);
  expect(Math.abs(ring.y+ring.height/2-(button.y+button.height/2))).toBeLessThan(1);
  game.players[1].played.push('y_2');game.revision++;connection.show(true);
  await expect(page.locator('[data-pp="1"] [data-resource="uyuchi"]')).toContainText('6');
  expect(Math.abs((await end.boundingBox()).y-before.y)).toBeLessThan(1);
  await page.screenshot({path:`/tmp/pplale-room-player-counters-${viewport.width}.png`});
});
