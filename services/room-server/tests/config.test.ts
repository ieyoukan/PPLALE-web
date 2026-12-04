import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Catalog } from '@pplale/game-core';
import { loadConfig } from '../src/config.ts';
import { vapidKeys } from '../src/push.ts';
import { archiveCatalog } from '../src/history/assets.ts';
import type { HistoryRepository } from '../src/history/repository.ts';

test('config: without settings it runs as a single development instance', () => {
    const config = loadConfig({});
    assert.equal(config.port, 8080);
    assert.equal(config.redisUrl, null);
    assert.deepEqual(config.origins, ['*']);
    assert.equal(config.trustProxy, true);
    assert.equal(config.maxRooms, 500);
    assert.equal(config.version, 'dev');
    assert.match(config.pod, /^room-server-[0-9a-f]{6}$/);
});

test('config: numbers outside their range or not numbers fall back to the defaults', () => {
    const config = loadConfig({
        PORT: '0', MAX_ROOMS: 'many', REQUESTS_PER_HOUR: '-5', ROOMS_PER_HOUR: '12',
        LOBBY_GRACE_MINUTES: '0.5', BEAT_SECONDS: 'Infinity', REDIS_URL: 'redis://r:6379',
        ALLOWED_ORIGINS: ' https://a.example , ,https://b.example', TRUST_PROXY: 'false', HOSTNAME: 'pod-1', APP_VERSION: '1.2.3',
    });
    assert.equal(config.port, 8080);
    assert.equal(config.maxRooms, 500);
    assert.equal(config.requestsPerHour, 120);
    assert.equal(config.roomsPerHour, 12);
    assert.equal(config.lobbyGraceMinutes, 0.5);
    assert.equal(config.beatSeconds, 15);
    assert.equal(config.redisUrl, 'redis://r:6379');
    assert.deepEqual(config.origins, ['https://a.example', 'https://b.example']);
    assert.equal(config.trustProxy, false);
    assert.match(config.pod, /^pod-1-/);
    assert.equal(config.version, '1.2.3');
});

test('push: notices are sent only with both VAPID keys', () => {
    assert.equal(vapidKeys({}), null);
    assert.equal(vapidKeys({ VAPID_PUBLIC_KEY: 'pub' }), null);
    assert.deepEqual(vapidKeys({ VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv' }), { publicKey: 'pub', privateKey: 'priv', subject: 'https://pplale.vercel.app' });
    assert.equal(vapidKeys({ VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv', VAPID_SUBJECT: 'mailto:a@example.com' })!.subject, 'mailto:a@example.com');
});

/** Only the image methods are used by archiving. */
function images(present: string[] = []) {
    const saved = new Map<string, string>();
    const history = {
        assetIds: async () => [...present, ...saved.keys()],
        putAsset: async (id: string, data: string, mime: string) => { saved.set(id, mime); assert.ok(data.length > 0); },
    } as unknown as HistoryRepository;
    return { history, saved };
}
function publicDir(files: Record<string, string>) {
    const dir = mkdtempSync(path.join(tmpdir(), 'pplale-archive-'));
    for (const [name, content] of Object.entries(files)) {
        mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
        writeFileSync(path.join(dir, name), content);
    }
    return dir;
}
const card = (id: string, imageUrl?: string) => ({ id, name: id, ...(imageUrl && { imageUrl }) });
const hash = (text: string) => createHash('sha256').update(text).digest('hex');

test('history images: card art is kept once per content, and replays point at it by hash', async () => {
    const dir = publicDir({ 'images/a.webp': 'A', 'images/b.png': 'A', 'images/c.jpg': 'C' });
    const catalog = { y_1: card('y_1', '/images/a.webp'), y_2: card('y_2', '/images/b.png'), y_3: card('y_3', '/images/c.jpg'), y_4: card('y_4') } as unknown as Catalog;
    const { history, saved } = images([hash('C')]);
    const archived = await archiveCatalog(catalog, history, dir) as unknown as Record<string, { imageHash?: string }>;
    // Same bytes under two names are stored once; an image already stored is not sent again.
    assert.deepEqual([...saved], [[hash('A'), 'image/webp']]);
    assert.equal(archived.y_1.imageHash, hash('A'));
    assert.equal(archived.y_2.imageHash, hash('A'));
    assert.equal(archived.y_3.imageHash, hash('C'));
    assert.equal(archived.y_4.imageHash, undefined);
    assert.equal((catalog as unknown as Record<string, { imageHash?: string }>).y_1.imageHash, undefined, 'the live catalog is not changed');
});

test('history images: paths outside the public directory and unknown formats are refused', async () => {
    const dir = publicDir({ 'images/a.gif': 'G' });
    await assert.rejects(archiveCatalog({ y_1: card('y_1', '/../secret.webp') } as unknown as Catalog, images().history, dir), /outside the public directory/);
    await assert.rejects(archiveCatalog({ y_1: card('y_1', '/images/a.gif') } as unknown as Catalog, images().history, dir), /Unsupported archived card image y_1/);
});
