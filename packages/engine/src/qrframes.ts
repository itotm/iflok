// Levels from screen to camera with a sequence of QR codes ("animated QR"):
// for a level too large for one code, or for several levels, without files
// and without a network. The sender shows the frames in a loop, the receiver
// reads them in any order and in any number of loops until it has them all.
//
// The data are the same as a link (the compact form, deflated); every frame
// is plain text in the alphanumeric set of QR codes (digits, capitals and
// " $%*+-./:"), which packs 5.5 bits per character instead of 8:
//
//   IF2/<session>/<crc>/<index>/<count>/<base45 data>
//
// session: 4 characters, the same for every frame of one sending; crc: the
// CRC-32 of the whole data, in hexadecimal; index from 0. Base45 (RFC 9285)
// writes 2 bytes in 3 characters of that set.

import type { Catalog, Level } from "./level.ts";
import { crc32, deflateRaw, inflateRaw } from "./archive.ts";
import { LevelError, fromCompact, toCompact } from "./userlevel.ts";

const B45 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
export const FRAME_PREFIX = "IF2/";
/** bytes of data per frame: about 360 characters, a QR code of version 10 */
export const FRAME_BYTES = 220;
const MAX_FRAMES = 400;

export function base45Encode(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    let n = bytes[i] * 256 + bytes[i + 1];
    const c = n % 45;
    n = (n - c) / 45;
    out += B45[c] + B45[n % 45] + B45[Math.floor(n / 45)];
  }
  if (bytes.length % 2) {
    const n = bytes[bytes.length - 1];
    out += B45[n % 45] + B45[Math.floor(n / 45)];
  }
  return out;
}

export function base45Decode(text: string): Uint8Array {
  const v = (ch: string) => {
    const k = B45.indexOf(ch);
    if (k < 0) throw new LevelError("badLink");
    return k;
  };
  if (text.length % 3 === 1) throw new LevelError("badLink");
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 3) {
    if (i + 2 < text.length) {
      const n = v(text[i]) + v(text[i + 1]) * 45 + v(text[i + 2]) * 2025;
      if (n > 0xffff) throw new LevelError("badLink");
      out.push(n >> 8, n & 0xff);
    } else {
      const n = v(text[i]) + v(text[i + 1]) * 45;
      if (n > 0xff) throw new LevelError("badLink");
      out.push(n);
    }
  }
  return Uint8Array.from(out);
}

/** the frames for one or more levels */
export async function encodeFrames(levels: Level[], bytesPerFrame = FRAME_BYTES): Promise<string[]> {
  const json = levels.length === 1 ? toCompact(levels[0]) : { v: 2, levels: levels.map(toCompact) };
  const data = await deflateRaw(new TextEncoder().encode(JSON.stringify(json)));
  const count = Math.ceil(data.length / bytesPerFrame);
  if (count > MAX_FRAMES) throw new LevelError("tooLarge");
  let session = "";
  for (let i = 0; i < 4; i++) session += B45[Math.floor(Math.random() * 36)];
  const crc = crc32(data).toString(16).toUpperCase().padStart(8, "0");
  const frames: string[] = [];
  for (let i = 0; i < count; i++) {
    frames.push(`${FRAME_PREFIX}${session}/${crc}/${i}/${count}/${base45Encode(data.subarray(i * bytesPerFrame, (i + 1) * bytesPerFrame))}`);
  }
  return frames;
}

export interface FrameProgress {
  /** frames received so far, by index */
  have: boolean[];
  count: number;
}

/** collects frames read by a camera, in any order, until the data are whole */
export class FrameCollector {
  private session = "";
  private crc = "";
  private parts: (Uint8Array | null)[] = [];

  /** true when the text is a frame of a sending (a new sending starts over) */
  add(text: string): boolean {
    if (!text.startsWith(FRAME_PREFIX)) return false;
    const fields = text.slice(FRAME_PREFIX.length).split("/");
    if (fields.length < 5) return false;
    const [session, crc, index, count] = fields;
    const data = fields.slice(4).join("/");
    const i = Number(index);
    const n = Number(count);
    if (!/^[0-9A-Z]{4}$/.test(session) || !/^[0-9A-F]{8}$/.test(crc) || !Number.isInteger(i) || !Number.isInteger(n) || n < 1 || n > MAX_FRAMES || i < 0 || i >= n) return false;
    if (session !== this.session || crc !== this.crc || n !== this.parts.length) {
      this.session = session;
      this.crc = crc;
      this.parts = new Array(n).fill(null);
    }
    if (!this.parts[i]) {
      try {
        this.parts[i] = base45Decode(data);
      } catch {
        return false;
      }
    }
    return true;
  }

  /** the CRC-32 of the sending: the same levels sent again have the same */
  get checksum(): string {
    return this.crc;
  }

  get progress(): FrameProgress {
    return { have: this.parts.map((p) => p !== null), count: this.parts.length };
  }

  get complete(): boolean {
    return this.parts.length > 0 && this.parts.every((p) => p !== null);
  }

  /**
   * the levels, once every frame has arrived; throws when the data are
   * damaged, and starts over, so that the next loop reads the frames again
   * (a frame misread by the camera would otherwise stay)
   */
  async levels(catalog: Catalog): Promise<Level[]> {
    if (!this.complete) throw new LevelError("badLink");
    try {
      return await this.decode(catalog);
    } catch (e) {
      this.parts = this.parts.map(() => null);
      throw e;
    }
  }

  private async decode(catalog: Catalog): Promise<Level[]> {
    const length = this.parts.reduce((s, p) => s + p!.length, 0);
    const data = new Uint8Array(length);
    let at = 0;
    for (const p of this.parts) {
      data.set(p!, at);
      at += p!.length;
    }
    if (crc32(data).toString(16).toUpperCase().padStart(8, "0") !== this.crc) throw new LevelError("badLink");
    let json: unknown;
    try {
      json = JSON.parse(new TextDecoder().decode(await inflateRaw(data, 4 * 1024 * 1024)));
    } catch {
      throw new LevelError("badLink");
    }
    const list = (json as { levels?: unknown }).levels;
    if (Array.isArray(list)) {
      if (list.length > 200) throw new LevelError("tooLarge");
      return list.map((c) => fromCompact(c, catalog));
    }
    return [fromCompact(json, catalog)];
  }
}
