// The catalog of the site: the 2010 one (animals, dog, obstacles, streams…)
// and the decorations of the first editor: they are no longer drawn, but their
// data is needed to convert the levels made with it.

import type { Catalog, DecorType, LevelPack } from "@iflok/engine";
import classicPack from "@iflok/engine/levels/classic.json";
import decorations from "@iflok/engine/levels/decorations.json";

export const classic = classicPack as unknown as LevelPack;
export const catalog: Catalog = { ...classic.catalog, decorations: decorations as Record<string, DecorType> };
