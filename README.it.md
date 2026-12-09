# iFlok

[English](README.md) · **Italiano**

Un cane, un gregge, un recinto. **iFlok** era un gioco per iPhone del 2010:
sei un cane pastore, il cane corre verso il tuo dito, le pecore scappano dal
cane e si muovono in gregge, e devi portarle tutte nel recinto prima che
scada il tempo.

Questo repository lo porta sul web, tutto nel browser:

- il **gioco del 2010**, con i suoi 40 livelli, la grafica, i suoni e il
  comportamento originale del gregge, installabile sul telefono come un'app
  (PWA);
- un **editor dei livelli** nel browser (PC e tablet): disegni un livello, lo
  provi subito e lo condividi con un file `.iflok`, un collegamento o un QR
  code, senza server;
- un **iFlok moderno** con livelli più grandi, la grafica rimasta fuori dal
  gioco e i livelli fatti con l'editor, da scaricare e condividere.

Si gioca su **[iflok.itotm.org](https://iflok.itotm.org)**. Il gioco del 2010
e l'editor sono fatti; il moderno è in lavorazione. Il piano di sviluppo è in
[docs/PIANO.md](docs/PIANO.md).

Niente va online: niente account, classifiche o tracciamento. Progressi e
livelli restano sul dispositivo; i livelli viaggiano con file, collegamenti e
QR code.

## Struttura

| Cartella | Contenuto |
|---|---|
| `packages/engine` | simulazione (porting fedele del codice del 2010), formati dei livelli (livelli classici in `levels/classic.json`; livelli dell'editor, controlli, file `.iflok` e collegamenti in `userlevel.ts` e `archive.ts`) |
| `apps/web` | sito: Svelte 5, Tailwind CSS 4, disegno su canvas, editor dei livelli in `src/lib/editor`, disegno del paesaggio generato del moderno in `src/lib/modern` |
| `scripts` | `import-classic.ts`: converte il database dei livelli originale e importa grafica, suoni e video dall'archivio; `import-decorations.ts`: ritaglia le decorazioni dell'editor dalle immagini dei livelli del 2010 |
| `docs` | piano di sviluppo |

## Come si avvia

Node.js ≥ 22.18, pnpm e Git LFS (grafica e suoni sono salvati con LFS).
Tutto quello che serve al sito è nel repository. `pnpm import-classic`
rigenera livelli, grafica e suoni dall'archivio del progetto Xcode originale,
che non è pubblico (ImageMagick converte le immagini in WebP, `ffmpeg` i suoni
e il video); `pnpm import-decorations` fa lo stesso per le decorazioni
dell'editor. Servono solo quando cambia l'importazione.

```sh
pnpm install
pnpm dev                                # sito su http://localhost:5173
pnpm dev:lan                            # lo stesso, in HTTPS sulla rete locale (telefoni, tablet)
pnpm build && pnpm preview:lan          # il sito compilato, con il service worker: installabile, funziona offline
pnpm test
pnpm typecheck
```

Ogni push su `main` viene controllato e pubblicato su GitHub Pages da
[.github/workflows/pages.yml](.github/workflows/pages.yml).

Le sole dipendenze oltre a Svelte sono
[qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT),
per i QR code dei livelli condivisi, e [jsQR](https://github.com/cozmo/jsQR)
(Apache-2.0), per leggerli con la fotocamera dove il browser non ha
`BarcodeDetector`. I titoli del sito usano il carattere
[Fredoka](https://github.com/hafontia/Fredoka-One) (SIL Open Font License 1.1),
incluso tramite Fontsource.

## Crediti

Il gioco del 2010 è stato fatto da Fabrizio Ferrari e Giuseppe Neri
(sviluppo) e da Gianluca Guarini e Tiziana Pinciroli (grafica), con i suoni di
[dobroide](https://freesound.org/people/dobroide/) da freesound.org.

## Licenze

- **Codice**: GNU GPL versione 3 o successiva (vedi [LICENSE](LICENSE)).
- **Grafica** (le immagini in `apps/web/public/classic/img`,
  `apps/web/public/classic/site`, compreso il video della presentazione, e le
  decorazioni ritagliate da queste in `apps/web/public/decor`):
  © Gianluca Guarini e Tiziana Pinciroli, con licenza
  [Creative Commons Attribuzione-Condividi allo stesso modo 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.it)
  (vedi [LICENSES/CC-BY-SA-4.0.txt](LICENSES/CC-BY-SA-4.0.txt)).
- **Suoni e musiche** (`apps/web/public/classic/snd`): di [dobroide](https://freesound.org/people/dobroide/)
  da freesound.org, con licenza
  [Creative Commons Sampling Plus 1.0](https://creativecommons.org/licenses/sampling+/1.0/).

Sviluppato con l'aiuto di un LLM.
