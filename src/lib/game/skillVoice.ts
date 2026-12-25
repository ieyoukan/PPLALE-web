// 共通、固有スキルの印刷順。新録分は大きい台詞だけ再生時に -14 LUFS を目安に下げる。
// ファイルは間も含めて原音のまま。小さい台詞を増幅するとピークで割れるため上げない。
function line<const Name extends string>(name: Name, lufs?: number) {
  return { name, gain: lufs === undefined ? 1 : Math.min(1, 10 ** ((-14 - lufs) / 20)) };
}

const voices = {
  p_2: { folder: 'stra', lines: [line('common', -13), line('borrow', -14.4)] },
  p_3: { folder: 'momoka', lines: [line('common', -8.6), line('first-aid', -9.8), line('sweets', -16.2), line('cheer', -10.8)] },
  p_4: { folder: 'rikusu', lines: [line('common', -12.7), line('leadership', -9.4), line('punish', -9.8)] },
  p_5: { folder: 'lente', lines: [line('common', -10.2), line('invite', -12), line('greedy', -10.6)] },
  p_6: { folder: 'shurei', lines: [line('common'), line('luna-restore'), line('icicle-rain'), line('absolute-zero'), line('frostburn-veil'), line('astral-flare')] },
  p_8: { folder: 'chori', lines: [line('common', -14.9), line('evade', -17.8), line('charm', -20.1)] },
};

function voiceOf(playable: string) {
  return Object.hasOwn(voices, playable) ? voices[playable as keyof typeof voices] : undefined;
}

export function skillClip(playable: string, index: number) {
  const voice = voiceOf(playable), clip = voice?.lines[index];
  return voice && clip ? { ...clip, path: `${voice.folder}/${clip.name}` } : undefined;
}

export class SkillVoice {
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private active?: { source: AudioBufferSourceNode; gain: GainNode };
  private request = 0;
  readonly output: GainNode;
  readonly duck: GainNode;

  constructor(private context: AudioContext) {
    this.output = context.createGain();
    this.output.connect(context.destination);
    this.duck = context.createGain();
    this.duck.connect(context.destination);
  }

  private load(clip: string) {
    const cached = this.buffers.get(clip);
    if (cached) return cached;
    const buffer = fetch(`/audio/voice/${clip}.flac`)
      .then(response => response.arrayBuffer())
      .then(bytes => this.context.decodeAudioData(bytes))
      .catch(() => { this.buffers.delete(clip); return null; });
    this.buffers.set(clip, buffer);
    return buffer;
  }

  preload(playables: string[]) {
    for (const playable of playables) {
      const voice = voiceOf(playable);
      if (voice) for (const clip of voice.lines) void this.load(`${voice.folder}/${clip.name}`);
    }
  }

  stop() {
    this.request++;
    const now = this.context.currentTime;
    if (this.active) {
      this.active.gain.gain.setTargetAtTime(0, now, 0.008);
      this.active.source.stop(now + 0.04);
      this.active = undefined;
    }
    this.duck.gain.setTargetAtTime(1, now, 0.12);
  }

  async play(playable: string, index: number, preview = false) {
    const clip = skillClip(playable, index);
    if (!clip) return;
    const request = ++this.request, start = performance.now();
    const buffer = await this.load(clip.path);
    const context = this.context;
    if (!buffer || request !== this.request || context.state !== 'running' || document.hidden) return;
    // 初回の読み込み分だけ冒頭の無音で吸収。発声を削ったり、古い技を遅れて読んだりしない。
    const elapsed = preview ? 0 : (performance.now() - start) / 1000;
    if (elapsed > 0.3) return;
    this.stop();
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = clip.gain;
    source.connect(gain).connect(this.output);
    this.active = { source, gain };
    this.duck.gain.setTargetAtTime(0.55, context.currentTime, 0.035);
    source.onended = () => {
      if (this.active?.source !== source) return;
      this.active = undefined;
      this.duck.gain.setTargetAtTime(1, context.currentTime, 0.12);
    };
    source.start(0, elapsed < 0.005 ? 0 : Math.min(elapsed, 0.08));
  }
}
