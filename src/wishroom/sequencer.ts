import * as THREE from 'three';
import type { AssetAnimationRule } from './templates/types.ts';

interface ScheduledTrack {
  clip: THREE.AnimationClip;
  action: THREE.AnimationAction;
  rule: AssetAnimationRule;
  started: boolean;
  finished: boolean;
}

export type SequencerPhase = 'revealing' | 'settled' | 'paused';

/**
 * Coordinates one-shot reveal clips (hold final pose) alongside delayed looping clips
 * (butterflies, shimmer) with clean Replay from t = 0.
 */
export class AnimationSequencer {
  private readonly mixer: THREE.AnimationMixer;
  private readonly entries: ScheduledTrack[] = [];
  private elapsed = 0;
  private playing = true;

  constructor(root: THREE.Object3D, clips: THREE.AnimationClip[], rules: AssetAnimationRule[]) {
    this.mixer = new THREE.AnimationMixer(root);
    for (const clip of clips) {
      const rule =
        rules.find((r) => r.clipName === clip.name) ??
        rules.find((r) => r.clipName === '*') ?? {
          clipName: clip.name,
          startDelaySec: 0,
          mode: 'loop' as const,
        };
      const action = this.mixer.clipAction(clip);
      if (rule.mode === 'once-hold') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      } else {
        action.setLoop(THREE.LoopRepeat, Infinity);
        action.clampWhenFinished = false;
      }
      action.timeScale = rule.timeScale ?? 1;
      this.entries.push({ clip, action, rule, started: false, finished: false });
    }
    this.mixer.addEventListener('finished', (ev) => {
      const match = this.entries.find((e) => e.action === ev.action);
      if (match) match.finished = true;
    });
    this.replay();
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get elapsedSeconds(): number {
    return this.elapsed;
  }

  get clipCount(): number {
    return this.entries.length;
  }

  getPhase(): SequencerPhase {
    if (!this.playing) return 'paused';
    const oneShots = this.entries.filter((e) => e.rule.mode === 'once-hold');
    if (oneShots.length === 0) return 'settled';
    return oneShots.every((e) => e.finished) ? 'settled' : 'revealing';
  }

  /** Resets all clips and delay timers to t = 0 and starts playback from the initial state. */
  replay(): void {
    this.elapsed = 0;
    this.playing = true;
    for (const entry of this.entries) {
      entry.started = false;
      entry.finished = false;
      entry.action.stop();
      entry.action.reset();
      entry.action.time = 0;
      // Evaluate initial pose at t=0 so hidden/closed parts start cleanly before their delay
      entry.action.play();
      entry.action.paused = entry.rule.startDelaySec > 0;
      if (entry.rule.startDelaySec <= 0) {
        entry.started = true;
      }
    }
    this.mixer.update(0);
  }

  pause(): void {
    this.playing = false;
  }

  play(): void {
    this.playing = true;
  }

  toggle(): boolean {
    this.playing = !this.playing;
    return this.playing;
  }

  /** Advances the sequence by `deltaSec`. Safe to call in unit tests or requestAnimationFrame. */
  update(deltaSec: number): void {
    if (!this.playing) return;
    const dt = Math.min(Math.max(deltaSec, 0), 0.1);
    this.elapsed += dt;
    for (const entry of this.entries) {
      if (!entry.started && this.elapsed >= entry.rule.startDelaySec) {
        entry.started = true;
        entry.action.paused = false;
      }
    }
    this.mixer.update(dt);
  }

  dispose(): void {
    this.mixer.stopAllAction();
  }
}
