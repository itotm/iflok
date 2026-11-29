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
| `scripts` | `import-classic.ts`: converts the original level database and imports graphics, sounds and video from the archive |
| `docs` | development plan |

## Running it

Node.js ≥ 22.18, pnpm and Git LFS (graphics and sounds are stored with LFS).
`pnpm import-classic` regenerates levels, graphics and sounds from the archive
of the original project (ImageMagick converts the images to WebP, `ffmpeg` the
sounds and the video); it is only needed when the import changes.

```sh
pnpm install
pnpm dev                                # site at http://localhost:5173
pnpm dev:lan                            # same, in HTTPS on the local network (phones, tablets)
pnpm build && pnpm preview:lan          # the built site, with the service worker: installable, works offline
pnpm test
pnpm typecheck
```

## Credits

The 2010 game was made by Fabrizio Ferrari and Giuseppe Neri (development)
and Gianluca Guarini and Tiziana Pinciroli (graphics), with sounds by
[dobroide](https://freesound.org/people/dobroide/) from freesound.org.

## License

- **Code**: GNU GPL version 3 or later (see [LICENSE](LICENSE)).
- **Graphics** (the images in `apps/web/public/classic/img` and
  `apps/web/public/classic/site`, including the presentation video):
  © Gianluca Guarini and Tiziana Pinciroli, licensed under
  [Creative Commons Attribution-ShareAlike 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
  (see [LICENSES/CC-BY-SA-4.0.txt](LICENSES/CC-BY-SA-4.0.txt)).
- **Sounds and music** (`apps/web/public/classic/snd`): by [dobroide](https://freesound.org/people/dobroide/)
  from freesound.org, licensed under
  [Creative Commons Sampling Plus 1.0](https://creativecommons.org/licenses/sampling+/1.0/).

Developed with the help of an LLM.
