// Files and links to share levels without a server.
//
// A .iflok file is a ZIP archive with pack.json (format 2, one or more
// levels); later it may also hold previews and records. ZIP because any
// system opens it, and it can grow without changing format. The archive is
// written and read here with the deflate of the platform (CompressionStream,
// in every browser of today and in Node).
//
// A link carries one level in its address, after #l/: the compact form of
// the level, deflated, in base64url. A small level fits in a QR code.

import type { Catalog, Level } from "./level.ts";
import { LevelError, fromCompact, makePack, sanitizePack, toCompact, type UserPack } from "./userlevel.ts";

export const PACK_FILE = "pack.json";
export const FILE_EXTENSION = ".iflok";
export const FILE_TYPE = "application/vnd.iflok+zip";
/** largest file accepted, and largest content of an entry once inflated */
export const MAX_FILE = 16 * 1024 * 1024;

// ---------------------------------------------------------------- deflate

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream, limit = MAX_FILE): Promise<Uint8Array> {
  const reader = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream).getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > limit) {
      await reader.cancel();
      throw new LevelError("tooLarge");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

export const deflateRaw = (data: Uint8Array): Promise<Uint8Array> => pipe(data, new CompressionStream("deflate-raw"));
export const inflateRaw = (data: Uint8Array, limit = MAX_FILE): Promise<Uint8Array> => pipe(data, new DecompressionStream("deflate-raw"), limit);

// ---------------------------------------------------------------- zip

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** date and time in MS-DOS form, as ZIP wants them */
function dosTime(d: Date): { time: number; date: number } {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: (Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

/** a ZIP archive of the given files, deflated */
export async function zip(files: { name: string; data: Uint8Array }[], when = new Date()): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const { time, date } = dosTime(when);
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const packed = await deflateRaw(f.data);
    const crc = crc32(f.data);
    const local = new Uint8Array(30 + name.length);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true);
    l.setUint16(6, 0x0800, true); // names in UTF-8
    l.setUint16(8, 8, true); // deflate
    l.setUint16(10, time, true);
    l.setUint16(12, date, true);
    l.setUint32(14, crc, true);
    l.setUint32(18, packed.length, true);
    l.setUint32(22, f.data.length, true);
    l.setUint16(26, name.length, true);
    local.set(name, 30);
    const entry = new Uint8Array(46 + name.length);
    const c = new DataView(entry.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 8, true);
    c.setUint16(12, time, true);
    c.setUint16(14, date, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, packed.length, true);
    c.setUint32(24, f.data.length, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    entry.set(name, 46);
    parts.push(local, packed);
    central.push(entry);
    offset += local.length + packed.length;
  }
  const centralSize = central.reduce((s, e) => s + e.length, 0);
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, centralSize, true);
  e.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + 22);
  let at = 0;
  for (const p of [...parts, ...central, end]) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** the files of a ZIP archive (stored or deflated entries) */
export async function unzip(data: Uint8Array): Promise<Map<string, Uint8Array>> {
  if (data.length > MAX_FILE) throw new LevelError("tooLarge");
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let end = -1;
  for (let i = data.length - 22; i >= Math.max(0, data.length - 22 - 65535); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new LevelError("notPack");
  const count = v.getUint16(end + 10, true);
  let p = v.getUint32(end + 16, true);
  const dec = new TextDecoder();
  const files = new Map<string, Uint8Array>();
  for (let n = 0; n < count; n++) {
    if (p + 46 > data.length || v.getUint32(p, true) !== 0x02014b50) throw new LevelError("notPack");
    const method = v.getUint16(p + 10, true);
    const crc = v.getUint32(p + 16, true);
    const size = v.getUint32(p + 20, true);
    const usize = v.getUint32(p + 24, true);
    const nameLength = v.getUint16(p + 28, true);
    const extra = v.getUint16(p + 30, true);
    const comment = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(data.subarray(p + 46, p + 46 + nameLength));
    p += 46 + nameLength + extra + comment;
    if (local + 30 > data.length || v.getUint32(local, true) !== 0x04034b50) throw new LevelError("notPack");
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    if (start + size > data.length || usize > MAX_FILE) throw new LevelError("notPack");
    const raw = data.subarray(start, start + size);
    let content: Uint8Array;
    if (method === 0) content = raw;
    else if (method === 8) {
      try {
        content = await inflateRaw(raw, usize);
      } catch {
        throw new LevelError("notPack");
      }
    }
    else continue; // other compressions: not ours
    if (crc32(content) !== crc) throw new LevelError("notPack");
    files.set(name, content);
  }
  return files;
}

// ---------------------------------------------------------------- level files

export async function writePackFile(name: string, levels: Level[]): Promise<Uint8Array> {
  const json = JSON.stringify(makePack(name, levels), null, 1);
  return zip([{ name: PACK_FILE, data: new TextEncoder().encode(json) }]);
}

/** a .iflok archive, or a plain JSON file with a pack or a level */
export async function readPackFile(data: Uint8Array, catalog: Catalog): Promise<UserPack> {
  let text: string;
  if (data[0] === 0x50 && data[1] === 0x4b) {
    const pack = (await unzip(data)).get(PACK_FILE);
    if (!pack) throw new LevelError("notPack");
    text = new TextDecoder().decode(pack);
  } else {
    if (data.length > MAX_FILE) throw new LevelError("tooLarge");
    text = new TextDecoder().decode(data);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new LevelError("notPack");
  }
  return sanitizePack(json, catalog);
}

// ---------------------------------------------------------------- links

export const toBase64Url = (bytes: Uint8Array): string => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export const fromBase64Url = (text: string): Uint8Array => {
  const s = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

/** the part of a link after #l/ */
export async function encodeLevelLink(level: Level): Promise<string> {
  return toBase64Url(await deflateRaw(new TextEncoder().encode(JSON.stringify(toCompact(level)))));
}

export async function decodeLevelLink(text: string, catalog: Catalog): Promise<Level> {
  if (!/^[\w-]{1,20000}$/.test(text)) throw new LevelError("badLink");
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(await inflateRaw(fromBase64Url(text), 1024 * 1024)));
  } catch (e) {
    throw e instanceof LevelError ? e : new LevelError("badLink");
  }
  return fromCompact(json, catalog);
}
