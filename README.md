# iFlok

A dog, a flock, a pen. **iFlok** was an iPhone game from 2010: you are a
sheepdog, the dog runs towards your finger, the sheep run away from the dog
and move as a flock, and you have to bring them all into the pen before time
runs out.

This repository brings it to the web, entirely client side:

- the **2010 game**, with its 40 levels, graphics, sounds and the original
  flock behaviour, installable on phones as an app (PWA);
- a **level editor** in the browser;
- a **modern iFlok** with larger levels, the artwork that never made it into
  the game and the levels made with the editor, which can be downloaded and
  shared.

Status: early work. The plan (in Italian) is in [docs/PIANO.md](docs/PIANO.md).

## Layout

| Folder | Contents |
|---|---|
| `packages/engine` | simulation (faithful port of the 2010 code), level format, classic levels in `levels/classic.json` |
| `apps/web` | website: Svelte 5, Tailwind CSS 4, canvas renderer |
| `scripts` | `import-classic.ts`: converts the original level database and imports graphics and sounds from the archive |
| `docs` | development plan |

## Running it

Node.js ≥ 22.18 and pnpm. Graphics and sounds are not in this repository yet:
they are imported from the archive of the original project (`ffmpeg` converts
the sounds).

```sh
pnpm install
pnpm import-classic ../iflok-archivio   # levels, graphics and sounds
pnpm dev                                # site at http://localhost:5173
pnpm test
pnpm typecheck
```

## License

Code: GNU GPL version 3 or later (see [LICENSE](LICENSE)). The licence of the
graphics and sounds is still to be settled.

Developed with the help of an LLM.
