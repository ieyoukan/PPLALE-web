// しゅれいの印刷順（共通、固有1〜5）。収録時の間を含めて先頭から鳴らす。
const clips = ['common', 'luna-restore', 'icicle-rain', 'absolute-zero', 'frostburn-veil', 'astral-flare'];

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
    const buffer = fetch(`/audio/voice/shurei/${clip}.flac`)
      .then(response => response.arrayBuffer())
      .then(bytes => this.context.decodeAudioData(bytes))
      .catch(() => { this.buffers.delete(clip); return null; });
    this.buffers.set(clip, buffer);
    return buffer;
  }

  preload() {
    for (const clip of clips) void this.load(clip);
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

  async play(index: number, preview = false) {
    const clip = clips[index];
    if (!clip) return;
    const request = ++this.request, start = performance.now();
    const buffer = await this.load(clip);
    const context = this.context;
    if (!buffer || request !== this.request || context.state !== 'running' || document.hidden) return;
    // 初回の読み込み分だけ冒頭の無音で吸収。発声を削ったり、古い技を遅れて読んだりしない。
    const elapsed = preview ? 0 : (performance.now() - start) / 1000;
    if (elapsed > 0.3) return;
    this.stop();
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = buffer;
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
