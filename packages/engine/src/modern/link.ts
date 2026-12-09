// Links to modern levels: the compact form (format.ts), deflated, in
// base64url, as the links of F4 (archive.ts). The site tells the two apart
// by the prefix it puts before the text (for example #l/ and #m/).

import { LevelError } from "../userlevel.ts";
import { deflateRaw, fromBase64Url, inflateRaw, toBase64Url } from "../archive.ts";
import { fromModernCompact, toModernCompact, type ModernLevel } from "./format.ts";

export async function encodeModernLink(level: ModernLevel): Promise<string> {
  return toBase64Url(await deflateRaw(new TextEncoder().encode(JSON.stringify(toModernCompact(level)))));
}

export async function decodeModernLink(text: string): Promise<ModernLevel> {
  if (!/^[\w-]{1,40000}$/.test(text)) throw new LevelError("badLink");
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(await inflateRaw(fromBase64Url(text), 2 * 1024 * 1024)));
  } catch (e) {
    throw e instanceof LevelError ? e : new LevelError("badLink");
  }
  return fromModernCompact(json);
}
