// Sounds with the Web Audio API. Like AudioUtils.m: an actor plays one sound
// at a time, and the level sounds (timer, bonus) are not restarted while they
// are still playing. Browsers allow audio only after a user gesture, so
// unlock() is called from the first tap.

import { load, save } from "./storage.ts";

const BASE = "./classic/snd/";

class Audio {
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private playing = new Map<string, AudioBufferSourceNode>();
  private music: AudioBufferSourceNode | null = null;
  enabled: boolean = load("audio", true);

  unlock(): void {
    if (!this.ctx) this.ctx = new AudioContext();
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    save("audio", on);
    if (!on) this.stopAll();
  }

  private buffer(name: string): Promise<AudioBuffer | null> {
    let b = this.buffers.get(name);
    if (!b) {
      const ctx = this.ctx;
      b = ctx
        ? fetch(BASE + name + ".mp3").then((r) => r.arrayBuffer()).then((a) => ctx.decodeAudioData(a)).catch(() => null)
        : Promise.resolve(null);
      if (ctx) this.buffers.set(name, b);
    }
    return b;
  }

  preload(names: string[]): void {
    for (const n of names) if (n) void this.buffer(n);
  }

  /** `channel`: one sound at a time per channel (an actor, or the sound name itself) */
  play(name: string, channel: string = name): void {
    if (!this.enabled || !this.ctx || !name || this.playing.has(channel)) return;
    const ctx = this.ctx;
    this.playing.set(channel, null as unknown as AudioBufferSourceNode); // reserve while loading
    void this.buffer(name).then((buf) => {
      if (!buf || !this.enabled) {
        this.playing.delete(channel);
        return;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.onended = () => this.playing.delete(channel);
      this.playing.set(channel, src);
      src.start();
    });
  }

  playMusic(name: string): void {
    this.stopMusic();
    if (!this.enabled || !this.ctx || !name) return;
    const ctx = this.ctx;
    void this.buffer(name).then((buf) => {
      if (!buf || !this.enabled) return;
      this.stopMusic();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(ctx.destination);
      src.start();
      this.music = src;
    });
  }

  stopMusic(): void {
    try { this.music?.stop(); } catch { /* already stopped */ }
    this.music = null;
  }

  stopAll(): void {
    this.stopMusic();
    for (const s of this.playing.values()) {
      try { s?.stop(); } catch { /* already stopped */ }
    }
    this.playing.clear();
  }
}

export const audio = new Audio();
