// ゲームのBGM・効果音・ボイス。1つのAudioContextで鳴らし、音量はこの端末に保存する。
// ブラウザは操作のあとでないと音を出せないため、最初のタップ・キー入力で始める。BGMは1つの<audio>で曲を
// 切り替える（iOSは一度操作で鳴らした要素なら、あとから曲を替えても鳴らせる）。通知音は GameNotifications。

import { SkillVoice } from './skillVoice';

export type BgmScene = 'home' | 'match';
/** land / hit / draw: the match. pop: the launchpad's guide, tapped (ピョコ). */
export type SoundEffect = 'land' | 'hit' | 'draw' | 'pop';
export type AudioChannel = 'bgm' | 'se' | 'voice';

/** A piece of music: its file (without the format), and its title and version, shown faintly when it starts. */
export interface BgmTrack { id: string; file: string; title: string; version: string }

/** ホーム・ルーム・メニュー */
export const HOME_TRACK: BgmTrack = { id: 'innocent-room', file: '/audio/bgm/innocent-room', title: 'いのせんとるーむ', version: '' };
/** 対戦中。設定で1曲に決めるか、ランダム（初期値。対戦ごとに前回と違う曲）にする。 */
export const MATCH_TRACKS: BgmTrack[] = [
  { id: 'nazonazo-daikaiketsu', file: '/audio/bgm/nazonazo-daikaiketsu', title: 'なぞ？なぞ！ぷぷりえ☆大解決！', version: 'からおけ☆ばーじょん' },
  { id: 'go-go-pupurie-forever', file: '/audio/bgm/go-go-pupurie-forever', title: 'GO！GO！ぷぷりえフォーエバー', version: 'からおけばーじょん' },
  { id: 'lolipop-cafe', file: '/audio/bgm/lolipop-cafe', title: 'lolipop♪cafe', version: 'からおけ♪ばーじょん' },
];
/** `random`, or the id of one of MATCH_TRACKS. */
export type MatchMusicChoice = 'random' | string;
const CHOICE_KEY = 'pplale-match-bgm-v1';

/**
 * The music files: Opus in WebM (40 kbps), or HE-AAC (48 kbps) on WebKit and browsers without Opus.
 * Made from the original MP3 (128 kbps) with ffmpeg; the commands are in docs/game-design.md.
 */
let format: '.webm' | '.m4a' | null = null;
export function bgmUrl(track: BgmTrack) {
  if (!format) {
    // WebKit can report Opus support while the playing WebM feeds silence into Web Audio.
    const audio = new Audio();
    const apple = navigator.vendor.startsWith('Apple') || /iPhone|iPad|iPod/.test(navigator.userAgent);
    const preferAac = apple && audio.canPlayType('audio/mp4; codecs="mp4a.40.5"');
    format = !preferAac && audio.canPlayType('audio/webm; codecs="opus"') ? '.webm' : '.m4a';
  }
  return track.file + format;
}
/** A track that has just started: shown once (`at` tells two startings of the same track apart). */
export interface NowPlaying { track: BgmTrack; at: number }
const KEYS: Record<AudioChannel, string> = { bgm: 'pplale-bgm-volume-v1', se: 'pplale-se-volume-v1', voice: 'pplale-voice-volume-v1' };
export const DEFAULT_VOLUMES: Record<AudioChannel, number> = { bgm: 0.3, se: 0.7, voice: 0.7 };
/** The loudest the music and the effects get at 100% (the tracks are mastered loud; effects are short). */
const BGM_LEVEL = 0.33, SE_LEVEL = 0.5;
const FADE_OUT = 0.5, FADE_IN = 0.9;

const clamp = (value: number) => Math.max(0, Math.min(1, value));
function stored(channel: AudioChannel) {
  try {
    const value = localStorage.getItem(KEYS[channel]);
    return value !== null && Number.isFinite(Number(value)) ? clamp(Number(value)) : DEFAULT_VOLUMES[channel];
  } catch { return DEFAULT_VOLUMES[channel]; }
}

function storedChoice(): MatchMusicChoice {
  try {
    const value = localStorage.getItem(CHOICE_KEY);
    return value && MATCH_TRACKS.some(track => track.id === value) ? value : 'random';
  } catch { return 'random'; }
}

class GameAudio {
  private context: AudioContext | null = null;
  private music: HTMLAudioElement | null = null;
  // Track fades must never overwrite volume changes made while a song is fading in.
  private musicFade: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private voice?: SkillVoice;
  private lastVoiceVolume?: number;
  private voicePlayers: string[] = [];
  private effects: GainNode | null = null;
  private playing: BgmTrack | null = null;
  private scene: BgmScene = 'home';
  /** The match's track, chosen when a match board comes on screen (none between matches). */
  private matchTrack: BgmTrack | null = null;
  /** With `random`: the next match's track, chosen ahead so the launch screen can load it. */
  private upcoming: BgmTrack | null = null;
  private lastMatchTrack: string | null = null;
  private choice: MatchMusicChoice | null = null;
  private positions: Record<string, number> = {};
  private switching = 0;
  private volumes: Record<AudioChannel, number> | null = null;
  private started: NowPlaying | null = null;
  private listeners = new Set<() => void>();

  volume(channel: AudioChannel) {
    this.volumes ??= { bgm: stored('bgm'), se: stored('se'), voice: stored('voice') };
    return this.volumes[channel];
  }

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private changed() { this.listeners.forEach(listener => listener()); }

  setVolume(channel: AudioChannel, value: number) {
    const previous = this.volume(channel);
    if (channel === 'voice' && previous > 0 && value === 0) {
      this.lastVoiceVolume = previous;
      try { localStorage.setItem('pplale-last-voice-volume', String(previous)); } catch { /* This visit only. */ }
    }
    this.volumes![channel] = clamp(value);
    try { localStorage.setItem(KEYS[channel], String(this.volumes![channel])); } catch { /* This visit only. */ }
    const now = this.context?.currentTime ?? 0;
    if (channel === 'bgm') {
      this.musicGain?.gain.setTargetAtTime(this.volumes!.bgm * BGM_LEVEL, now, 0.05);
      // Silent music is not downloaded or played; turned up again, it starts.
      if (this.volumes!.bgm === 0) this.stopMusic(); else void this.apply();
    } else if (channel === 'voice') {
      this.voice?.output.gain.setTargetAtTime(this.volume('voice'), now, 0.02);
      if (!this.volume('voice')) this.stopVoice();
      else if (!previous) this.voice?.preload(this.voicePlayers);
    } else this.effects?.gain.setTargetAtTime(this.volumes!.se * SE_LEVEL, now, 0.02);
    this.changed();
  }

  /** Which match music the player chose (kept on this device): one track, or `random`. */
  matchMusic(): MatchMusicChoice {
    return this.choice ??= storedChoice();
  }

  /** Chosen during a match, a track plays at once (from the top); `random` lets the playing one go on. */
  setMatchMusic(choice: MatchMusicChoice) {
    this.choice = choice === 'random' || MATCH_TRACKS.some(track => track.id === choice) ? choice : 'random';
    try { localStorage.setItem(CHOICE_KEY, this.choice); } catch { /* This visit only. */ }
    if (this.scene === 'match' && this.choice !== 'random') { this.matchTrack = this.trackFor(); void this.apply(); }
    this.changed();
  }

  /** The track the next match will play (what the launch screen loads ahead). */
  nextMatchTrack(): BgmTrack {
    const choice = this.matchMusic();
    const chosen = MATCH_TRACKS.find(track => track.id === choice);
    if (chosen) return chosen;
    if (!this.upcoming) {
      const others = MATCH_TRACKS.filter(track => track.id !== this.lastMatchTrack);
      this.upcoming = others[Math.floor(Math.random() * others.length)];
    }
    return this.upcoming;
  }

  private trackFor() {
    const track = this.nextMatchTrack();
    this.upcoming = null;
    this.lastMatchTrack = track.id;
    return track;
  }

  /** The track that started last, to show its title once. */
  nowPlaying() { return this.started; }

  /** In a tap or key press: create or resume the audio, then play the scene's music. */
  unlock() {
    try {
      if (!this.context || this.context.state === 'closed') {
        const context = new AudioContext();
        this.context = context;
        this.musicGain = context.createGain();
        this.musicGain.gain.value = this.volume('bgm') * BGM_LEVEL;
        this.voice = new SkillVoice(context);
        this.voice.output.gain.value = this.volume('voice');
        this.musicFade = context.createGain();
        this.musicGain.connect(this.musicFade).connect(this.voice.duck);
        if (this.volume('voice')) this.voice.preload(this.voicePlayers);
        this.effects = context.createGain();
        this.effects.gain.value = this.volume('se') * SE_LEVEL;
        this.effects.connect(context.destination);
        const music = new Audio();
        music.loop = true; music.preload = 'none';
        context.createMediaElementSource(music).connect(this.musicGain);
        this.music = music;
      }
      if (this.context.state === 'suspended' && !document.hidden) void this.context.resume().catch(() => {});
      void this.apply();
    } catch { /* Sound is optional: the game always works without it. */ }
  }

  /** Which music the screen wants (a match board, or anything else). Each match chooses its track as it begins. */
  setScene(scene: BgmScene) {
    if (this.scene === scene) return;
    this.scene = scene;
    this.matchTrack = scene === 'match' ? this.trackFor() : null;
    void this.apply();
  }

  /** The tab hidden: everything pauses; shown again, it goes on. */
  setVisible(visible: boolean) {
    if (!this.context) return;
    if (visible) { void this.context.resume().catch(() => {}); void this.apply(); }
    else { this.stopVoice(); void this.context.suspend().catch(() => {}); }
  }

  toggleVoice() {
    let level = this.lastVoiceVolume;
    try { level ??= Number(localStorage.getItem('pplale-last-voice-volume')); } catch { /* This visit only. */ }
    this.setVolume('voice', this.volume('voice') ? 0 : (level && level > 0 ? level : DEFAULT_VOLUMES.voice));
  }

  prepareVoices(playables: string[]) {
    this.voicePlayers = playables;
    if (this.volume('voice')) this.voice?.preload(playables);
  }

  playSkill(playable: string, index: number, preview = false) {
    if (this.volume('voice') && !document.hidden) void this.voice?.play(playable, index, preview);
  }

  stopVoice() { this.voice?.stop(); }

  play(effect: SoundEffect) {
    const context = this.context, output = this.effects;
    if (!context || !output || context.state !== 'running' || this.volume('se') === 0) return;
    try { synth[effect](context, output, context.currentTime + 0.005); } catch { /* A missed sound never stops the game. */ }
  }

  private stopMusic() {
    const music = this.music;
    if (!music || !this.playing) return;
    ++this.switching;
    this.positions[this.playing.id] = music.currentTime;
    music.pause();
    this.playing = null;
  }

  /**
   * Fade the playing track out, then the wanted one in (the home music goes on where it was; a match's music starts
   * from the top). A track newly put on announces itself once it really plays (not when the browser blocks it).
   */
  private async apply() {
    const context = this.context, music = this.music, gain = this.musicFade;
    if (!context || !music || !gain || context.state === 'closed' || document.hidden || this.volume('bgm') === 0) return;
    const track = this.scene === 'match' && this.matchTrack ? this.matchTrack : HOME_TRACK;
    if (this.playing === track && !music.paused) return;
    const turn = ++this.switching;
    if (this.playing && this.playing !== track && !music.paused) {
      gain.gain.cancelScheduledValues(context.currentTime);
      gain.gain.setValueAtTime(gain.gain.value, context.currentTime);
      gain.gain.linearRampToValueAtTime(0, context.currentTime + FADE_OUT);
      await new Promise(resolve => setTimeout(resolve, FADE_OUT * 1000));
      if (turn !== this.switching) return;
      this.positions[this.playing.id] = music.currentTime;
    }
    const fresh = this.playing !== track || !music.src.endsWith(bgmUrl(track));
    if (fresh) {
      music.src = bgmUrl(track);
      const from = track === HOME_TRACK ? this.positions[track.id] ?? 0 : 0;
      if (from) music.addEventListener('loadedmetadata', () => { music.currentTime = from; }, { once: true });
    }
    this.playing = track;
    gain.gain.cancelScheduledValues(context.currentTime);
    gain.gain.setValueAtTime(0, context.currentTime);
    gain.gain.linearRampToValueAtTime(1, context.currentTime + FADE_IN);
    try {
      await music.play();
      if (fresh && turn === this.switching) { this.started = { track, at: Date.now() }; this.changed(); }
    } catch { if (turn === this.switching) this.playing = null; }
  }
}

/** Short synthesized effects, soft enough to repeat through a match. */
const synth: Record<SoundEffect, (context: AudioContext, output: AudioNode, at: number) => void> = {
  // A card lands: a light bell, two notes up.
  land: (context, output, at) => {
    for (const [frequency, start, length] of [[783.99, 0, 0.22], [1174.66, 0.06, 0.32]] as const) {
      const tone = context.createOscillator(), gain = context.createGain();
      tone.type = 'triangle'; tone.frequency.value = frequency;
      gain.gain.setValueAtTime(0, at + start);
      gain.gain.linearRampToValueAtTime(0.35, at + start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + start + length);
      tone.connect(gain).connect(output);
      tone.start(at + start); tone.stop(at + start + length + 0.02);
    }
  },
  // A hit: a soft thump.
  hit: (context, output, at) => {
    const tone = context.createOscillator(), gain = context.createGain();
    tone.type = 'sine';
    tone.frequency.setValueAtTime(190, at);
    tone.frequency.exponentialRampToValueAtTime(70, at + 0.16);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.9, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
    tone.connect(gain).connect(output);
    tone.start(at); tone.stop(at + 0.24);
  },
  // The guide ducks away (ピョコ): a quick bubble of a note, sliding up, then a smaller one.
  pop: (context, output, at) => {
    for (const [from, to, start, length, level] of [[520, 1240, 0, 0.09, 0.32], [880, 1560, 0.07, 0.07, 0.18]] as const) {
      const tone = context.createOscillator(), gain = context.createGain();
      tone.type = 'sine';
      tone.frequency.setValueAtTime(from, at + start);
      tone.frequency.exponentialRampToValueAtTime(to, at + start + length);
      gain.gain.setValueAtTime(0.0001, at + start);
      gain.gain.exponentialRampToValueAtTime(level, at + start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + start + length + 0.05);
      tone.connect(gain).connect(output);
      tone.start(at + start); tone.stop(at + start + length + 0.06);
    }
  },
  // A card drawn: a short paper swish.
  draw: (context, output, at) => {
    const length = 0.14, buffer = context.createBuffer(1, Math.ceil(context.sampleRate * length), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < data.length; index++) data[index] = (Math.random() * 2 - 1) * (1 - index / data.length);
    const noise = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
    noise.buffer = buffer;
    filter.type = 'bandpass'; filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(1800, at);
    filter.frequency.exponentialRampToValueAtTime(4200, at + length);
    gain.gain.setValueAtTime(0.28, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    noise.connect(filter).connect(gain).connect(output);
    noise.start(at); noise.stop(at + length);
  },
};

/** One for the page, made when the game first needs it (never on the server). */
let instance: GameAudio | null = null;
export const gameAudio = () => instance ??= new GameAudio();
