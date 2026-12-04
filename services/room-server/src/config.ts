// 環境変数から設定を読む。各項目の意味はHelmチャートのvalues.yamlを参照。
import { randomBytes } from 'node:crypto';

type Env = Record<string, string | undefined>;
const reader = (env: Env) => (name: string, fallback: number, min = 0) => {
    const value = Number(env[name]);
    return env[name] !== undefined && Number.isFinite(value) && value >= min ? value : fallback;
};

export interface Config {
    port: number;
    /** Where the rooms are kept. Without it they live in this process (one instance, gone on restart): development only. */
    redisUrl: string | null;
    /** Names this instance among the others sharing the Redis. */
    pod: string;
    /** Web origins that may call the server from a browser; `*` allows any. */
    origins: string[];
    /** Trust CF-Connecting-IP from Cloudflare. Only enable behind the trusted tunnel. */
    trustProxy: boolean;
    /** Rooms made, joined or looked up per client address and hour (counted by each instance). */
    requestsPerHour: number;
    /** Of those, rooms made. */
    roomsPerHour: number;
    /** Before a match, a host away this long closes the room (a guest away this long loses the seat). */
    lobbyGraceMinutes: number;
    /** During or after a match, both players away this long closes the room. */
    abandonMinutes: number;
    /** Rooms kept at once; making another is refused beyond this. */
    maxRooms: number;
    /** A room nobody touched for this long is removed. */
    idleHours: number;
    /** How often this instance says that it and its players are still here, and looks for players who are not. */
    beatSeconds: number;
    /** The image's version, for /stats. */
    version: string;
}

/** `env` はテストで差し替える。 */
export function loadConfig(env: Env = process.env): Config {
    const number = reader(env);
    return {
        port: number('PORT', 8080, 1),
        redisUrl: env.REDIS_URL || null,
        pod: `${env.HOSTNAME ?? 'room-server'}-${randomBytes(3).toString('hex')}`,
        origins: (env.ALLOWED_ORIGINS ?? '*').split(',').map(origin => origin.trim()).filter(Boolean),
        trustProxy: env.TRUST_PROXY !== 'false',
        requestsPerHour: number('REQUESTS_PER_HOUR', 120, 1),
        roomsPerHour: number('ROOMS_PER_HOUR', 30, 1),
        lobbyGraceMinutes: number('LOBBY_GRACE_MINUTES', 10, 0.0001),
        abandonMinutes: number('ABANDON_MINUTES', 30, 0.0001),
        maxRooms: number('MAX_ROOMS', 500, 1),
        idleHours: number('ROOM_IDLE_HOURS', 12, 0.00001),
        beatSeconds: number('BEAT_SECONDS', 15, 0.01),
        version: env.APP_VERSION ?? 'dev',
    };
}
