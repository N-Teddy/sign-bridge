import { clipDuration, lerpFrame, sampleClip } from '../clip/process';
import { REST_FRAME } from '../clip/rest';
import type { Clip, Frame } from '../clip/types';
import { BLEND_MS, FAST_QUEUE, FAST_RATE, REST_AFTER_MS } from '../config';
import type { Figure } from '../figure/types';

export interface PlayItem { clip: Clip; tokenIndex: number }

type State =
  | { at: 'rest' }
  | { at: 'blend-in'; from: Frame; clip: Clip }
  | { at: 'clip'; clip: Clip }
  | { at: 'hold'; frame: Frame }
  | { at: 'blend-rest'; from: Frame };

/** Plays clips one after another on a figure, blending between them and back to rest. */
export class ClipPlayer {
  onStart: ((tokenIndex: number) => void) | null = null;
  onIdle: (() => void) | null = null;
  private readonly figure: Figure;
  private queue: PlayItem[] = [];
  private state: State = { at: 'rest' };
  private elapsed = 0;

  constructor(figure: Figure) { this.figure = figure; }

  /** Signs not yet finished, including the one being played. */
  get pending(): number { return this.queue.length; }

  enqueue(item: PlayItem): void { this.queue.push(item); }

  clear(): void {
    this.queue = [];
    if (this.state.at !== 'rest') this.go({ at: 'blend-rest', from: this.frame() });
  }

  update(dtMs: number): void {
    if (this.state.at === 'rest' && !this.queue.length) return;
    let left = dtMs * (this.pending > FAST_QUEUE ? FAST_RATE : 1);
    while (left > 0) {
      const waiting = this.state.at === 'rest' || this.state.at === 'hold' || this.state.at === 'blend-rest';
      if (waiting && this.queue.length) {
        const { clip, tokenIndex } = this.queue[0];
        this.go({ at: 'blend-in', from: this.frame(), clip });
        this.onStart?.(tokenIndex);
      }
      if (this.state.at === 'rest') break;
      const step = Math.min(left, this.length() - this.elapsed);
      this.elapsed += step;
      left -= step;
      if (this.elapsed >= this.length()) this.next();
    }
    this.figure.applyFrame(this.frame());
  }

  private go(state: State): void {
    this.state = state;
    this.elapsed = 0;
  }

  private length(): number {
    switch (this.state.at) {
      case 'clip': return clipDuration(this.state.clip);
      case 'hold': return REST_AFTER_MS;
      default: return BLEND_MS;
    }
  }

  private next(): void {
    const s = this.state;
    if (s.at === 'blend-in') this.go({ at: 'clip', clip: s.clip });
    else if (s.at === 'clip') {
      this.queue.shift();
      this.go({ at: 'hold', frame: s.clip.frames[s.clip.frames.length - 1] });
    } else if (s.at === 'hold') this.go({ at: 'blend-rest', from: s.frame });
    else if (s.at === 'blend-rest') {
      this.go({ at: 'rest' });
      this.onIdle?.();
    }
  }

  private frame(): Frame {
    const s = this.state;
    switch (s.at) {
      case 'rest': return REST_FRAME;
      case 'blend-in': return lerpFrame(s.from, s.clip.frames[0], this.elapsed / BLEND_MS);
      case 'clip': return sampleClip(s.clip, this.elapsed);
      case 'hold': return s.frame;
      case 'blend-rest': return lerpFrame(s.from, REST_FRAME, this.elapsed / BLEND_MS);
    }
  }
}
