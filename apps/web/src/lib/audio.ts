// Sounds with the Web Audio API. Like AudioUtils.m: an actor plays one sound
// at a time, and the level sounds (timer, bonus) are not restarted while they
// are still playing. The music (menu, level) can be paused and resumed where
// it was, like the AVAudioPlayer of 2010. Browsers allow audio only after a
// user gesture, so unlock() is called from the first tap.

import { load, save } from "./storage.ts";

const BASE = "./classic/snd/";

class Audio {
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private playing = new Map<string, AudioBufferSourceNode | null>();
  private music: { name: string; src: AudioBufferSourceNode | null; startedAt: number; offset: number; paused: boolean } | null = null;
  enabled: boolean = load("audio", true);

  /** creates or resumes the audio context; returns true when sound can play */
  unlock(): boolean {
    try {
      if (!this.ctx) this.ctx = new AudioContext();
      if (this.ctx.state === "suspended") void this.ctx.resume();
    } catch {
      return false;
    }
    return true;
  }

  get unlocked(): boolean {
    return this.ctx !== null;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    save("audio", on);
    if (on) this.resumeMusic();
    else {
      this.pauseMusic();
      this.stopSounds();
    }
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
    this.playing.set(channel, null); // reserved while loading
    void this.buffer(name).then((buf) => {
      if (!buf || !this.enabled || !this.playing.has(channel)) {
        this.playing.delete(channel);
        return;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.onended = () => {
        if (this.playing.get(channel) === src) this.playing.delete(channel);
      };
      this.playing.set(channel, src);
      src.start();
    });
  }

  /** starts a looping music from the beginning (nothing if it is already playing) */
  playMusic(name: string): void {
    if (this.music?.name === name && !this.music.paused) return;
    this.stopMusic();
    this.music = { name, src: null, startedAt: 0, offset: 0, paused: true };
    this.resumeMusic();
  }

  /** stops the music, remembering where it was */
  pauseMusic(): void {
    const m = this.music;
    if (!m || m.paused) return;
    if (m.src && this.ctx) {
      const length = m.src.buffer?.duration ?? 1;
      m.offset = (m.offset + this.ctx.currentTime - m.startedAt) % length;
      try { m.src.stop(); } catch { /* already stopped */ }
    }
    m.src = null;
    m.paused = true;
  }

  resumeMusic(): void {
    const m = this.music;
    if (!m || !m.paused || !this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    m.paused = false;
    void this.buffer(m.name).then((buf) => {
      if (!buf || this.music !== m || m.paused || m.src) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(ctx.destination);
      src.start(0, m.offset % buf.duration);
      m.src = src;
      m.startedAt = ctx.currentTime;
    });
  }

  stopMusic(): void {
    this.pauseMusic();
    this.music = null;
  }

  /** stops the sound effects (AudioUtils.stopAll) */
  stopSounds(): void {
    for (const s of this.playing.values()) {
      try { s?.stop(); } catch { /* already stopped */ }
    }
    this.playing.clear();
  }

  stopAll(): void {
    this.stopMusic();
    this.stopSounds();
  }
}

export const audio = new Audio();
