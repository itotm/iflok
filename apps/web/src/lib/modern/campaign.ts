// The 40 levels of the modern campaign (packages/engine/levels/modern.json,
// written by scripts/modern-levels.ts): played by ModernApp, copied by the
// editor.

import { modern } from "@iflok/engine";
import pack from "@iflok/engine/levels/modern.json";

export interface CampaignLevel {
  id: string;
  /** name and a line about what is new, per language */
  it: [string, string];
  en: [string, string];
  level: modern.ModernLevel;
}

export const campaign: CampaignLevel[] = (pack.levels as unknown as (Omit<CampaignLevel, "level"> & { level: unknown })[])
  .map((e) => ({ ...e, level: { ...modern.fromModernCompact(e.level), id: e.id } }));
