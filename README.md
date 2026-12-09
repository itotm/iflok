# iFlok

**English** · [Italiano](README.it.md)

A dog, a flock, a pen. **iFlok** was an iPhone game from 2010: you are a
sheepdog, the dog runs towards your finger, the sheep run away from the dog
and move as a flock, and you have to bring them all into the pen before time
runs out.

This repository brings it to the web, entirely client side:

- the **2010 game**, with its 40 levels, graphics, sounds and the original
  flock behaviour, installable on phones as an app (PWA);
- a **level editor** in the browser (PC and tablet): draw a level, try it at
  once, share it as a `.iflok` file, a link or a QR code, with no server;
- a **modern iFlok** with larger levels, the artwork that never made it into
  the game and the levels made with the editor, which can be downloaded and
  shared.

Play it at **[iflok.itotm.org](https://iflok.itotm.org)**. The 2010 game and
the editor are done; the modern iFlok is in the works. The plan (in Italian)
is in [docs/PIANO.md](docs/PIANO.md).

Nothing goes online: no accounts, no leaderboards, no tracking. Progress and
levels stay on the device; levels travel as files, links and QR codes.

## Layout

| Folder | Contents |
|---|---|
| `packages/engine` | simulation (faithful port of the 2010 code), level formats (classic levels in `levels/classic.json`; editor levels, checks, `.iflok` files and links in `userlevel.ts` and `archive.ts`) |
| `apps/web` | website: Svelte 5, Tailwind CSS 4, canvas renderer, level editor in `src/lib/editor`, drawing of the generated scenery of the modern iFlok in `src/lib/modern` |
| `scripts` | `import-classic.ts`: converts the original level database and imports graphics, sounds and video from the archive; `import-decorations.ts`: cuts the decorations of the editor out of the 2010 level pictures |
| `docs` | development plan |

## Running it

Node.js ≥ 22.18, pnpm and Git LFS (graphics and sounds are stored with LFS).
Everything the site needs is in the repository.
`pnpm import-classic` regenerates levels, graphics and sounds from the archive
of the original Xcode project, which is not public (ImageMagick converts the
images to WebP, `ffmpeg` the sounds and the video); `pnpm import-decorations`
does the same for the decorations of the editor. They are only needed when
the import changes.

```sh
pnpm install
pnpm dev                                # site at http://localhost:5173
pnpm dev:lan                            # same, in HTTPS on the local network (phones, tablets)
pnpm build && pnpm preview:lan          # the built site, with the service worker: installable, works offline
pnpm test
pnpm typecheck
```

Every push to `main` is checked and published to GitHub Pages by
[.github/workflows/pages.yml](.github/workflows/pages.yml).

The only runtime dependencies besides Svelte are
[qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT), for
the QR codes of shared levels, and [jsQR](https://github.com/cozmo/jsQR)
(Apache-2.0), to read them with the camera where the browser has no
`BarcodeDetector`. The headings of the site use the
[Fredoka](https://github.com/hafontia/Fredoka-One) typeface (SIL Open Font
License 1.1), bundled through Fontsource.

## Credits

The 2010 game was made by Fabrizio Ferrari and Giuseppe Neri (development)
and Gianluca Guarini and Tiziana Pinciroli (graphics), with sounds by
[dobroide](https://freesound.org/people/dobroide/) from freesound.org.

## License

- **Code**: GNU GPL version 3 or later (see [LICENSE](LICENSE)).
- **Graphics** (the images in `apps/web/public/classic/img`,
  `apps/web/public/classic/site`, including the presentation video, and the
  decorations cut from them in `apps/web/public/decor`):
  © Gianluca Guarini and Tiziana Pinciroli, licensed under
  [Creative Commons Attribution-ShareAlike 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
  (see [LICENSES/CC-BY-SA-4.0.txt](LICENSES/CC-BY-SA-4.0.txt)).
- **Sounds and music** (`apps/web/public/classic/snd`): by [dobroide](https://freesound.org/people/dobroide/)
  from freesound.org, licensed under
  [Creative Commons Sampling Plus 1.0](https://creativecommons.org/licenses/sampling+/1.0/).

Developed with the help of an LLM.
