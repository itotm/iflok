// Files, links and QR codes of the modern levels, reading the old ones too.
//
// - File .iflok: the same ZIP with pack.json as F4, now a pack of format 3
//   (modern levels). Reading accepts both: a format 3 pack or level is
//   sanitized as modern, anything else is read as before (F4 pack, F4 level,
//   classic.json) and converted 1:1 (convertClassicLevel).
// - Link: #m/<compact modern level, deflated, base64url>; the F4 links #l/…
//   still open, converted.
// - Animated QR: frames "IF3/…", the same layout as the F4 frames "IF2/…"
//   (qrframes.ts) with the modern compact form inside; the F4 frames are
//   still read, converted.

import {
  FrameCollector, LevelError, PACK_FILE, base45Decode, base45Encode, crc32, decodeLevelLink, deflateRaw, inflateRaw, modern,
  readPackFile, unzip, zip, type Level,
} from "@iflok/engine";
import { catalog } from "../catalog.ts";

type ModernLevel = modern.ModernLevel;

const convert = (l: Level): ModernLevel => {
  const out = modern.convertClassicLevel(l, catalog).level;
  out.name = l.name;
  return out;
};

export async function writeModernPackFile(name: string, levels: ModernLevel[]): Promise<Uint8Array> {
  const pack: modern.ModernPack = { format: "iflok-levels", version: 3, name, levels };
  return zip([{ name: PACK_FILE, data: new TextEncoder().encode(JSON.stringify(pack)) }]);
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** a .iflok archive or a JSON file, modern or older: modern levels */
export async function readAnyPackFile(data: Uint8Array): Promise<ModernLevel[]> {
  let text: string;
  if (data[0] === 0x50 && data[1] === 0x4b) {
    const pack = (await unzip(data)).get(PACK_FILE);
    if (!pack) throw new LevelError("notPack");
    text = new TextDecoder().decode(pack);
  } else text = new TextDecoder().decode(data);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new LevelError("notPack");
  }
  const modernish = isObj(json) && (json.version === 3 || Array.isArray(json.elements) || (Array.isArray(json.levels) && isObj(json.levels[0]) && Array.isArray(json.levels[0].elements)));
  if (modernish) return modern.sanitizeModernPack(json).levels;
  const old = await readPackFile(data, catalog);
  return old.levels.map(convert);
}

/** a level from the part of a link after the # ("m/…" modern, "l/…" F4) */
export async function decodeAnyLink(route: string): Promise<ModernLevel> {
  if (route.startsWith("m/")) return modern.decodeModernLink(route.slice(2));
  if (route.startsWith("l/")) return convert(await decodeLevelLink(route.slice(2), catalog));
  throw new LevelError("badLink");
}

export const linkFor = async (level: ModernLevel): Promise<string> =>
  `${location.origin}${location.pathname}#m/${await modern.encodeModernLink(level)}`;

// ---------------------------------------------------------------- animated QR

const B45 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
const PREFIX = "IF3/";
const FRAME_BYTES = 220;
const MAX_FRAMES = 400;

export async function encodeModernFrames(levels: ModernLevel[]): Promise<string[]> {
  const json = levels.length === 1 ? modern.toModernCompact(levels[0]) : { m: 1, levels: levels.map(modern.toModernCompact) };
  const data = await deflateRaw(new TextEncoder().encode(JSON.stringify(json)));
  const count = Math.ceil(data.length / FRAME_BYTES);
  if (count > MAX_FRAMES) throw new LevelError("tooLarge");
  let session = "";
  for (let i = 0; i < 4; i++) session += B45[Math.floor(Math.random() * 36)];
  const crc = crc32(data).toString(16).toUpperCase().padStart(8, "0");
  const frames: string[] = [];
  for (let i = 0; i < count; i++) frames.push(`${PREFIX}${session}/${crc}/${i}/${count}/${base45Encode(data.subarray(i * FRAME_BYTES, (i + 1) * FRAME_BYTES))}`);
  return frames;
}

/** collects the frames of a sending read by the camera, modern (IF3) or F4 (IF2), in any order */
export class AnyFrameCollector {
  private old = new FrameCollector();
  private session = "";
  private crc = "";
  private parts: (Uint8Array | null)[] = [];
  private kind: "old" | "new" | null = null;

  add(text: string): boolean {
    if (text.startsWith("IF2/")) {
      if (!this.old.add(text)) return false;
      this.kind = "old";
      return true;
    }
    if (!text.startsWith(PREFIX)) return false;
    const fields = text.slice(PREFIX.length).split("/");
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
    this.kind = "new";
    return true;
  }

  get checksum(): string {
    return this.kind === "old" ? `2:${this.old.checksum}` : `3:${this.crc}`;
  }

  get have(): boolean[] {
    return this.kind === "old" ? this.old.progress.have : this.parts.map((p) => p !== null);
  }

  get complete(): boolean {
    return this.kind === "old" ? this.old.complete : this.parts.length > 0 && this.parts.every((p) => p !== null);
  }

  /** the levels, once complete; on damaged data it throws and starts over */
  async levels(): Promise<ModernLevel[]> {
    if (this.kind === "old") return (await this.old.levels(catalog)).map(convert);
    try {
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
      const list = isObj(json) ? json.levels : undefined;
      if (Array.isArray(list)) {
        if (list.length > 200) throw new LevelError("tooLarge");
        return list.map((c) => modern.fromModernCompact(c));
      }
      return [modern.fromModernCompact(json)];
    } catch (e) {
      this.parts = this.parts.map(() => null);
      throw e;
    }
  }
}
