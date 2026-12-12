/**
 * Tiny synthesised sound effects (WebAudio, no files). Quiet by design and
 * silent until the learner has interacted with the page.
 */

export type Sfx = "reveal" | "xp" | "objective" | "wrong" | "levelup" | "win" | "lose";

let ctx: AudioContext | null = null;

const NOTES: Record<Sfx, { f: number[]; step: number; type: OscillatorType; gain: number }> = {
  reveal: { f: [880], step: 0.06, type: "sine", gain: 0.04 },
  xp: { f: [660, 990], step: 0.06, type: "triangle", gain: 0.05 },
  objective: { f: [523, 659, 784], step: 0.09, type: "triangle", gain: 0.06 },
  wrong: { f: [220, 175], step: 0.12, type: "sawtooth", gain: 0.03 },
  levelup: { f: [523, 659, 784, 1047], step: 0.1, type: "square", gain: 0.035 },
  win: { f: [523, 659, 784, 1047, 1319], step: 0.11, type: "triangle", gain: 0.07 },
  lose: { f: [392, 330, 262, 196], step: 0.16, type: "sawtooth", gain: 0.035 },
};

export function playSfx(name: Sfx): void {
  if (typeof window === "undefined") return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    const { f, step, type, gain } = NOTES[name];
    const t0 = ctx.currentTime;
    f.forEach((freq, i) => {
      const osc = ctx!.createOscillator();
      const g = ctx!.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      const start = t0 + i * step;
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(gain, start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, start + step * 1.8);
      osc.connect(g).connect(ctx!.destination);
      osc.start(start);
      osc.stop(start + step * 2);
    });
  } catch {
    // Sound is decoration; never let it break the game.
  }
}
