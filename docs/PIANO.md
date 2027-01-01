# iFlok per il web: piano di sviluppo

Stato: 1 gennaio 2027. Le decisioni prese sono nella sezione 8 (numerate **D n** come le domande), le domande ancora aperte nella sezione 9. Nel testo i punti che dipendono da una risposta sono segnati con **[D n]**.

## 1. Obiettivo

Un sito che gira tutto nel browser, senza server di gioco e senza account, con quattro parti:

1. **Presentazione** del progetto del 2010: storia, crediti, schermate, recensione, video.
2. **iFlok 2010**: la versione 2.0 per iPhone, giocabile com'era (difetti compresi), installabile su telefoni e tablet come app (PWA) e utilizzabile offline.
3. **Editor dei livelli** nel browser, su PC e tablet, con prova immediata, salvataggio, esportazione e condivisione con file.
4. **iFlok moderno**: livelli più grandi, la grafica mai usata (lupo, galline, toro, animali sott'acqua…), i livelli fatti con l'editor, i difetti del 2010 corretti, e il **multigiocatore in rete locale**: ognuno con il suo dispositivo, collegati con un QR code.

Principi:

- stesse tecnologie di paintarena: monorepo pnpm, TypeScript 7, motore in TypeScript puro senza dipendenze, sito in Svelte 5 + Tailwind CSS 4 + Vite 8, test con `node --test`, sito statico;
- **niente online**: nessun server di gioco, nessuna classifica, nessun account, nessun tracciamento; progressi e livelli restano sul dispositivo; si condivide con file (e QR code quando ci stanno); il multigiocatore passa solo dalla rete locale;
- licenze: codice GNU GPL 3 o successiva; grafica Creative Commons BY-SA 4.0 (con il consenso dei due grafici); suoni Creative Commons Sampling Plus 1.0;
- interfaccia in italiano e inglese.

## 2. Cosa c'è nell'archivio (analisi)

Fonte: il repository `iflok-archivio` (copia completa di sorgenti, grafica e versioni storiche).

### 2.1 Il gioco del 2010

- **App iOS** in Objective-C, OpenGL ES 1.1 e SQLite. Schermo logico 320×480 punti (grafica normale e @2x per il Retina), un passo di simulazione a ogni fotogramma, 30 fotogrammi al secondo.
- **Simulazione** (`Level.m`, `Sheep.m`, `Dog.m`, `MathUtils.m`): ogni pecora somma delle "forze" con leggi del tipo `k / d^n`: fuga dal cane, attrazione e distanza dal gregge (vicino e lontano), ostacoli lineari e circolari, bordi, cibo, richiamo verso il centro del recinto, ruscelli che trascinano ("slider"), fango che rallenta, ponti che fanno passare sopra o sotto (`gate` e livello "upper"), più rumore casuale e inerzia. Le collisioni rifiutano la mossa e la pecora gira. Ogni animale ha circa 25 parametri, variati del ±10% a caso per ciascun individuo, con valori diversi per facile, normale e difficile.
- **Livelli**: 40, nel database `iFlok.db`. La grafica di ogni livello è disegnata a mano in due immagini (sfondo e "top", cioè quello che sta sopra gli animali, come le chiome degli alberi); la geometria invisibile (segmenti, cerchi, fango, ruscelli, recinti) sta nel database. Dimensioni da 320×480 a 1024×1024 punti.
- **Regole**: tempo limite = tempo dell'oro × 4/3/2 (minimo 60/45/30 s); medaglie oro/argento/bronzo in base al rapporto con il tempo dell'oro; record e livelli sbloccati per difficoltà; bonus "osso" che dopo 30 s può comparire in uno di 5 punti per 15 s e aggiunge 60 s.
- **Controlli**: tocco (il cane corre verso il dito), d-pad sullo schermo, accelerometro.
- **Animali nel database**: pecora, pecora nera, agnello, montone, tre mucche, toro. Agnello e montone hanno i parametri ma non compaiono in nessun livello; due mucche e il toro non hanno nemmeno i parametri: mai usati. Le mucche usate sono "ostacoli mobili": si muovono come le pecore ma non vanno portate nel recinto.
- **Crediti** (schermata "credits" dell'app, `MainWindow.xib`): sviluppo Fabrizio Ferrari e Giuseppe Neri; grafica Gianluca Guarini e Tiziana Pinciroli; suoni da freesound.org (utente dobroide), licenza Creative Commons Sampling Plus 1.0. Sotto, i collegamenti a sito, mail, Twitter, Facebook e YouTube del 2010.
- **Editor .NET** (C#, Castle ActiveRecord, NHibernate, Tao.OpenGl): carica le immagini del livello, ci si disegnano sopra gli elementi, simulatore integrato. È il modello per l'editor web.

### 2.2 Materiale non usato (per il moderno)

- Animali: **lupo** (con versione sott'acqua e livelli separati corpo/testa/ombra), galline (due tipi), toro, agnello, montone, mucche marrone chiaro/scuro, versioni sott'acqua di tutti; il parametro `WolfMultiplier` era già previsto nel comportamento delle pecore.
- Paesaggio a componenti: alberi, massi, recinti, fiori, covoni, fieno, muretti, ponticello, fienile da 3 distanze × 5 angolazioni, mulino animato, "discesa", texture di sfondo, modelli 3D (3ds Max) degli alberi.
- Menu e schermate alternative, splash screen, presentazione del progetto (PowerPoint e PDF), storyboard.
- Idee dalla roadmap del 2010: oche e galline in un livello "cortile", cane grande, multitouch "multicane", pioggia (fatta solo nell'editor .NET), livelli fino a 100.

### 2.3 Presentazione

- Recensione: "iFlok – La recensione completa di iPhoneItalia", https://www.iphoneitalia.com/?p=121025: solo titolo, una riga e il collegamento.
- Video: i due video del canale YouTube `iflokapp`: "iFlok" (`LiFkW43F0GQ`) e "iFlok 2.0" (`b1hXuGhnxJc`), nella pagina con caricamento al clic da youtube-nocookie e il collegamento "Apri su YouTube". In più `grafica/Gianlu/presentazione/iFLok presentazione.mov` (51 s, 640×480: partita nel simulatore iPhone, menu, livelli con fiume e muretti), ospitato nel sito: `import-classic` lo converte in MP4 (1,7 MB) con l'immagine di copertina. È anche il riferimento per il confronto di fedeltà (F0).
- App Store: id 376703601 (iFlok, 1.0 il 15 giugno 2010 con 20 livelli, 2.0 a novembre 2010 con 40) e 407726892 (iFlok Free: gratuita, i primi 10 livelli).
- Sito del 2010 (`Sito/SitoDefinitivo_1.0`): schermate, intestazione, icone.
- Traccia della presentazione: motivazioni, scelte tecniche, tempi ("app pubblicata entro 3 mesi; in realtà: 1 anno e mezzo"), suoni scelti con licenza Creative Commons Sampling Plus per evitare problemi di diritti.

## 3. Cosa è già fatto

28/11/2026:

- Monorepo `iflok` con la struttura di paintarena e licenza GPL 3.
- `packages/engine`: porting fedele della simulazione (`world.ts`, `math.ts`), formato dei livelli (`level.ts`), numeri casuali con seme (stessa partita a parità di seme e di input).
- `scripts/import-classic.ts`: converte `iFlok.db` in `packages/engine/levels/classic.json` (40 livelli, valori invariati) e copia immagini e suoni (MP3) in `apps/web/public/classic/`.
- Test: i 40 livelli si caricano su tutte le difficoltà, determinismo, nessun animale fuori dal campo o con coordinate non valide, scadenza del tempo, fuga delle pecore dal cane, medaglie.
- Prototipo del sito: pagina di presentazione (bozza), scelta del livello con difficoltà, record e medaglie, gioco completo su canvas (tocco, mouse, tastiera), suoni e musica, pausa, schermate di fine, manifest per l'installazione.

29/11/2026:

- Grafica e suoni del 2010 nel repository con Git LFS (`.gitattributes`), non più esclusi da `.gitignore`.
- Pagina di presentazione: "quattro amici", data della 1.0, iFlok Free, crediti dall'app, i due video YouTube (completata in F3).
- Studio del multigiocatore in rete locale (sezione 4.7) e analisi dei difetti del 2010 (sezione 10).
- Licenze nel README (grafica CC BY-SA 4.0 con il testo in `LICENSES/`, suoni CC Sampling Plus 1.0) e crediti.
- Video della presentazione del 2010 nel sito (MP4 generato da `import-classic`).
- Workflow CI `.github/workflows/pages.yml`.
- Matematica deterministica nel motore e server di sviluppo in HTTPS per la rete locale.
- F1: il gioco del 2010 completo, con i menu originali, i tre controlli e le immagini ottimizzate (sezione 5).
- F2: app installabile che funziona senza rete, con l'avviso delle versioni nuove.
- F3: pagina di presentazione completa, in italiano e inglese, con la demo del gregge.

30/11/2026:

- F4: editor dei livelli, formato v2, file `.iflok`, collegamenti e QR code (sezione 5).
- Decorazioni a sprite ritagliate dai livelli del 2010 (D32), d-pad e inclinazione nella prova dei livelli (D33), QR animato per passare i livelli dallo schermo del PC alla fotocamera del telefono (4.6).
- Editor: un'unica tavolozza a sinistra, con i gruppi a fisarmonica e la scheda dell'elemento scelto.
- F7 anticipata (D34): README in italiano, workflow con la cache di LFS, piano di pubblicazione.

06/12/2026:

- Testata nuova della pagina di presentazione (4.3): barra che galleggia sul cielo e diventa smerigliata scorrendo, cielo con i raggi del sole come nel sito del 2010, colline a strati e la pecora e il cane del sito del 2010 (vettoriali dall'archivio) che si guardano da sopra il prato; titoli in Fredoka.
- Prestazioni del gioco (4.3): canvas a 2 pixel per punto al massimo e ritmo regolare dei passi sugli schermi a 60/90/120 Hz; disegno di un fotogramma circa 8 volte più veloce su un telefono a 3 pixel per punto.
- Determinismo verificato anche dentro Firefox e Chromium, confronto con paintarena (4.1).
- Prova degli animali disegnati dal codice per il moderno (F5, D35-D36).

07/12/2026:

- La scritta iFlok della testata e della barra è quella a pennello delle grafiche del 2010 (titolo, schermata di caricamento, cartello del sito), cioè il carattere LeviBrush dell'archivio: la parola sola, in tracciati SVG (`classic/site/lettering.svg`), senza il file del carattere. Nella testata è bianca con un'ombra morbida, nella barra è rossa come la scritta LOADING della schermata di caricamento del 2010 (D39, D40).

08/12/2026:

- Studio degli elementi generati per il moderno (F5): misure sul motore (costo dei calcoli, forme che incastrano gli animali, ingombri), ricerca di tecniche e pagina di prova dei gesti del nuovo editor, fuori dal repo. Decisioni D35, D38-D46; aperte D36 e D47-D51.

09/12/2026:

- Due difetti visti su iPad, corretti ma non ancora provati su un dispositivo vero (D54, D55); decisioni D51, D54, D56-D59:
  - **inclinazione**: il cane finiva contro un bordo e non si riusciva a staccarlo. Tre cause nel codice: la posizione di riposo era "tablet in piano" come sull'iPhone del 2010, mentre un tablet si tiene inclinato o appoggiato; in orizzontale la rotazione dello schermo si leggeva da `screen.orientation.angle`, che su iPhone e iPad ha dato il verso opposto degli altri browser, quindi il cane andava in salita; il segno dei sensori si ricavava dall'asse z, che non dice nulla quando il dispositivo è quasi verticale. Ora la posizione di riposo è quella in cui si tiene il dispositivo quando il livello parte o riprende dalla pausa (in piano il risultato è quello del 2010), la rotazione si legge da `window.orientation` e su iPhone e iPad il segno è fisso.
  - **barra di stato nell'app installata**: da iOS 26 il sistema sfoca la cima della pagina sotto la barra di stato, e con `black-translucent` la pagina finiva sotto la barra. Tolto `apple-mobile-web-app-status-bar-style` (WebKit lo dà per superato): la pagina comincia sotto la barra, che prende il colore della pagina. Una fascia fissa di 12 px in cima, invisibile, dà al sistema un colore pieno da cui prendere quello della barra e gli fa togliere la sfocatura (soluzione riportata come provata su iPad da altri progetti). Chi ha già l'icona sulla schermata Home deve toglierla e rimetterla: lo stile della barra è fissato all'installazione.
- Pagina di prova del nuovo editor, quarto giro (fuori dal repo): dodici accessori generati, cioè mulino con le pale che girano, ponte (due corrimano come ingombro e un impalcato su cui la corrente non agisce), fienile, pozzo, abbeveratoio, carro di fieno, tronco caduto, arnie, zucche, spaventapasseri, cartello, panni stesi; tavolozza a gruppi richiudibili. Una fila quasi dritta di arnie va fusa in una capsula sola (D46: poche primitive).
- Animali: esportati montone e lupo dai disegni vettoriali del 2010. Galline (bianca e marrone) e maiale erano già sprite pronti nel 2010, anche in versione "in acqua", ma nessun livello li usa e ne restano solo le immagini piccole: ridisegnati in vettoriale sopra l'originale (D51 = a). Disegnati nello stesso stile, da rivedere (D57): gallo, pulcino, anatra, oca bianca e grigia, capra, asino, coniglio, maiale pezzato.
- Correzione del 10/12/2026: delle galline (e del maiale) l'archivio ha anche i disegni vettoriali, non solo le immagini piccole. Ora galline, gallo e maiali del sito vengono da quelli (D51, D92, D93).
- F5, seconda tappa (prima versione, da rifinire): il disegno del paesaggio generato e l'editor nuovo nel sito, sul motore moderno della prima tappa (`packages/engine/src/modern`):
  - **disegno** (`apps/web/src/lib/modern/`): tutti gli elementi disegnati dai modelli del motore come nella pagina di prova (`draw.ts`), con stagni, fango e siepi che si toccano fusi, le pale dei mulini che girano e i rami degli alberi spogli sopra gli animali; animali dalle immagini del 2010 e da quelle nuove in WebP a 4 pixel per punto (`public/modern/animals/`, 66 file, 210 KB), composti come nel gioco del 2010 (ombra, corpo, testa). Nella prova (`renderer.ts`) il paesaggio è disegnato una volta in due strati (sotto e sopra gli animali) e a ogni fotogramma si copia la parte inquadrata; si ridisegnano solo animali, pale, osso e indicatori del 2010
  - **editor** su `#editor`, al posto di quello di F4: tavolozza a gruppi richiudibili con gli animali in una griglia di figure (dal 31/12/2026 scaffale a categorie, D95), due strumenti per tipo (uno/tanti, dritto/mano libera), gesti, maniglie di grandezza, rotazione ed entrata del recinto, pulsanti delle azioni accanto alla selezione, annulla/ripeti, zoom, mano, due dita, "Mostra ingombro", controlli sulla mappa e in elenco, impostazioni del livello, copia 1:1 di un livello del 2010 (D36). Si usa con il tocco (iPad) e, con la tavolozza e il pannello a cassetto, anche sul telefono
  - **Prova** con `ModernWorld`: tocco, d-pad, inclinazione con il pulsante per ricentrarla, pausa, medaglie e tempo dell'oro, sullo schermo 320×480 del 2010
  - **livelli e condivisione**: database nuovo `iflok-modern`; al primo avvio i livelli di F4 vengono convertiti (`convertClassicLevel`) e il database vecchio resta com'era. Collegamenti `#m/`, QR animato `IF3/`, file `.iflok` con pacchetto versione 3; collegamenti `#l/`, QR `IF2/` e file di F4 si aprono ancora, convertiti
  - tolto il codice dell'editor di F4 rimasto inutile (disegno, modello, tavolozza, scheda dell'elemento); `scenery.ts` e le immagini delle decorazioni sono state tolte il 31/12/2026 (D80, D81)
  - prove nel browser (fuori dal repo): ogni strumento con tocco e trascinamento, con il mouse e con il tocco, rotazione dal trascinamento, linee allungate e chiuse, tutte le azioni, annulla/ripeti, copia del 2010, prova con i tre comandi, collegamento, file e collegamento di F4, ricarica; schermate su PC, iPad e telefono

31/12/2026:

- Editor: strumento per l'osso (D84), nel gruppo degli animali. I punti si vedono come piccoli ossi uniti da un tratteggio; i controlli sull'osso portano al punto interessato. Provato in Firefox con il mouse (tocco, trascinamento, spostamento di un punto, duplica, elimina, annulla, ricarica); da provare con il dito su iPad.
- Moderno: corretti i difetti del 2010 della simulazione, tranne il cane sotto il dito (sezione 10, D94). La versione 2010 resta identica all'originale.
- Prova: schermo intero e orizzontale (D83). Su telefoni e tablet, dove il browser lo permette, il gioco passa a schermo intero e blocca l'orientamento; altrimenti in verticale compare l'invito a girare il telefono. Un d-pad in ogni angolo basso, tempo in alto a sinistra, mappa in alto a destra.
- Animali in acqua con il corpo velato di azzurro e la testa asciutta (D85); chi passa sotto un ponte è coperto dall'impalcato (D89).
- Editor: avvisi uguali raggruppati, con il numero; ogni tocco porta al successivo (D88). Il codice dell'editor si carica solo quando si apre (D91): file principale da 596 a 450 KB.
- Tolti `scenery.ts`, le 40 immagini delle decorazioni (D80, D81) e lo script `import-decorations.ts`, che produceva solo quelle.
- Editor rifatto (D95): occupa tutta la finestra. In alto i miei livelli, Seleziona, annulla e ripeti, Livello (con il numero degli avvisi) e Prova; a sinistra lo scaffale, che si chiude ritoccando la categoria; in basso le opzioni del disegno in mano, con una riga di aiuto e la spiegazione intera sotto «?»; impostazioni e controlli in un pannello che si apre da Livello. Trascinando il prato vuoto si sposta la vista, quindi lo strumento «Sposta vista» non c'è più. Sul telefono in verticale lo scaffale si apre sopra il livello.
- Prove: Firefox su PC, anche con finestre grandi come un telefono. Da provare su iPad e telefono veri: tocco, inclinazione, schermo intero, blocco dell'orientamento, uso senza rete.

01/01/2027:

- Dipendenze aggiornate a blocchi, prima quelle sicure: Svelte 5.64, Vite 8.4.6, Tailwind 4.3.5, TypeScript 7.1 per il motore, pnpm 12.31; poi Fredoka 6, Node 26 (LTS) per i controlli, le azioni `checkout` e `setup-node` 7. Per ultimo TypeScript 7.1 anche per il sito: svelte-check 4.8 lo accetta in modo sperimentale, con il pacchetto `@sveltejs/ts-content-mapper`. Confronto con TypeScript 6 su una configurazione più severa: gli stessi 810 errori, negli stessi punti, in circa metà tempo. Tolti i 12 avvisi di Svelte 5.64: nell'editor `use:`, `class:` e `{@const}` sostituiti con `{@attach}`, `class` con oggetti e `{const … = $derived(…)}`; nel gioco del 2010 un ruolo ARIA sul contenitore.
- Risposte a D70-D74 e D76-D79; muri delle copie del 2010 spessi come il disegno (D70).
- Pagina di presentazione: in alto 2010, Moderno, Editor, con l'editor per ultimo anche tra i pulsanti (Gioca la versione 2010, Gioca la versione moderna, Editor dei livelli), ora senza ombra; pecora e cane più in alto; raggi del sole che girano, un giro in sei minuti, fermi per chi ha chiesto meno movimento.
- Ingombri (D97): nessun varco stretto resta aperto, nemmeno con il bordo del prato, e i pezzi vicini tengono ognuno la sua forma. L'avviso sui varchi stretti non esiste più. Il generatore passa alla versione 2: i livelli salvati con la 1 (solo bozze dell'editor) prendono i nuovi ingombri quando si aprono. Dalla prima campagna pubblicata le versioni restano congelate.
- Muri di pietre larghi e posati insieme, come nel 2010 (D98).
- Animali da portare nel recinto, scelti uno per uno (D99).
- Editor: animali, cane e osso alla stessa scala nello scaffale; «Mostra avvisi» nel pannello Livello (gli errori si vedono sempre).
- Editor: la categoria Muri si chiama Ostacoli. Ridisegnati tronco, spaventapasseri e zucche, nella vista un po' frontale di cartello e fienile: il tronco mostra una sola faccia tagliata, quella più vicina a chi guarda; lo spaventapasseri è in piedi sul palo, con faccia, cappello e mani di paglia; le zucche hanno gli spicchi, il picciolo e le foglie dietro. Gli ingombri non cambiano.
- Prova con un cane simulato, 40 copie del 2010 per 4 partite e 96 prati casuali pieni di sassi, prima e dopo: pecore nel recinto 9,4% e 8,8%, animali fermi con il cane che si muove vicino meno dello 0,4% in entrambi i casi. Nelle 40 copie tutti gli animali, i cani e gli ossi restano raggiungibili.
- **Campagna moderna** (D102-D105): 40 livelli nuovi, da 320×480 a 2048×2048 punti e da 4 a 46 animali, con nomi e suggerimenti in italiano e in inglese. Ogni elemento, ogni animale e ogni opzione dell'editor compare almeno una volta: steccati e pozzanghere, muri, fieno, ruscelli e ponti, pulcini, stagni, conigli, capre, maiali, mucche e tori, lupi, prima timorosi e poi affamati. I disegni stanno in `scripts/modern-design.ts`; `scripts/modern-levels.ts` li controlla, li gioca, calcola i tempi e scrive `packages/engine/levels/modern.json`. Un test blocca gli ingombri: cambiare un generatore richiede una versione nuova.
- Pagina della campagna su `#modern`: anteprima di ogni livello, medaglie, lucchetti, record per difficoltà, livello seguente dopo la vittoria.
- Lupo (D101) e carattere degli animali nuovi (D100).
- **Ponti**: chi usciva da sotto un ponte attraverso la sua entrata finiva sul piano di sopra, in mezzo al prato, e da lì niente lo toccava più: il livello non si poteva vincere. Ora sull'impalcato si sale solo entrando da fuori. Trovato dal cane simulato; prima 182.931 posizioni su 198.058 del piano di sopra erano fuori dal ponte, dopo 0 su 28.688.
- **Angoli**: un animale che spingeva verso l'angolo tra due ostacoli poteva scivolare sul posto per tutta la partita. Ora un passo che non porta da nessuna parte lo fa girare a caso, come nel 2010. Trovato dal cane simulato nel livello 39; su 310 partenze in un angolo, fermi per più di 5 secondi prima 2, dopo 0.
- **Foci dei ruscelli**: dove un ruscello esce dal campo la corrente teneva gli animali contro il bordo per tutta la partita. Ora negli ultimi 20 punti l'acqua gira verso la riva più vicina. Nei livelli nuovi, animali ancora fermi alla foce dopo 15 secondi: prima 19 su 90, dopo 0.
- Mappa in alto a destra: al massimo un terzo dello schermo, perché nei livelli più grandi a un decimo della grandezza ne copriva più di metà.
- Editor: si parte anche da una copia di un livello moderno, dall'elenco dei propri livelli o dal pannello Livello, come già per quelli del 2010; pulsante «Affamato» per i lupi.
- **Giocabilità verificata con un cane simulato** (`scripts/herding.ts`), non a mano: gira dietro al gregge e lo spinge lungo la via più breve verso il recinto, con le stesse regole del gioco. Nell'ultimo giro ha vinto tutte le 333 partite: ogni livello alle tre difficoltà, tre partite per ciascuna fino al 34 (sei nel 7) e una dal 35 al 40. Una partita va dai 3-5 secondi del primo livello ai 4-6 minuti del 40. I tempi dell'oro a normale vanno da 14 a 317 secondi. Le regole nuove danno risultati identici al bit in Firefox e in Node.

## 4. Architettura

### 4.1 Motore (`packages/engine`)

- Simulazione a passi fissi di 1/30 s; il disegno segue il refresh dello schermo. Il tempo di gioco si conta in passi, non in tempo reale: niente sorprese se il telefono rallenta, e le partite sono riproducibili.
- Modalità **classica** bloccata: stessi calcoli dell'originale, anche dove sono strani o sbagliati (sezione 10), per avere lo stesso comportamento delle pecore.
- Modalità **moderna** come estensione: nuovi attori, regole e correzioni dei difetti attivati dal formato di livello v2, senza toccare il comportamento classico.
- Partite registrabili: seme + input per passo → replay e "fantasma" del record.
- **Matematica deterministica** (`detmath.ts`, fatto): `sin`, `cos`, `atan2`, `log`, `exp` e `pow` scritti in TypeScript con sole operazioni aritmetiche. Lo standard JavaScript non obbliga `Math.sin`, `Math.atan2`, `Math.pow`… a dare lo stesso risultato su tutti i browser, e infatti non lo danno: su JavaScriptCore (il motore di Safari) `Math.sin` differisce da V8 (Chrome) in circa il 3% dei casi e `Math.atan2` nel 17%, sempre nell'ultima cifra, e su una partita la differenza cresce fino a cambiare il percorso del gregge. Le funzioni sono il porting di fdlibm, la stessa libreria che usa V8: su Chrome danno gli stessi valori di `Math.*` al bit. `pow` moltiplica per gli esponenti interi e usa `exp(n·log x)` per quelli frazionari (gli esponenti classici variati del ±10% per animale), entro 4·10⁻¹⁵ da `Math.pow`. Verifica: un'impronta di 40 livelli × 3 difficoltà × 600 passi è identica su Node e su Bun (JavaScriptCore), mentre con `Math.*` era diversa; il test `detmath.test.ts` blocca quell'impronta, così la modalità classica non può cambiare senza accorgersene. Costo: la simulazione usa `sincos` (una sola riduzione dell'angolo per seno e coseno) e `powLog` (un solo logaritmo per i due esponenti del gregge) ed è circa il 20% più lenta che con `Math.*`, circa 15 µs per passo di un livello classico contro i 33 ms disponibili. Per la fedeltà non cambia nulla di visibile: l'originale lavorava su un altro processore con un'altra libreria matematica, quindi non era comunque riproducibile al bit.
- **Confronto con paintarena** (06/12/2026). paintarena è deterministico con numeri interi: coordinate intere, seno e coseno da una tabella scritta a mano in gradi interi (×10000), arcotangente per soglie, radice quadrata intera con `Math.sqrt` corretta da un controllo esatto, sfc32 per il caso. Qui la stessa idea è fatta in virgola mobile: le quattro operazioni e la radice quadrata sono esatte per lo standard IEEE 754 su tutti i processori e in tutti i browser (JavaScript non può fondere moltiplicazione e somma), e le funzioni che i browser calcolano a modo loro (`sin`, `cos`, `atan2`, `log`, `exp`, `pow`) sono sostituite da `detmath.ts`; il caso è lo stesso sfc32. Gli interi di paintarena non sono adatti qui: le spinte k / dⁿ con esponenti frazionari e la modalità classica, che deve seguire i calcoli del 2010, vogliono la virgola mobile. Nel motore non resta nessuna funzione `Math.*` dipendente dal browser: `Math.sqrt` è una di quelle esatte (in tutti i motori è l'istruzione del processore, arrotondata correttamente), `Math.hypot` (non esatta) è stata tolta anche dai controlli dei livelli. Verifica: l'impronta di 40 livelli × 3 difficoltà × 600 passi calcolata **dentro Firefox (SpiderMonkey) e Chromium (V8)** è identica a quella del test su Node, come già su Bun (JavaScriptCore); manca solo una prova dentro Safari. La grafica non conta: il disegno può usare `Math.*` liberamente, perché non torna mai nella simulazione.

### 4.2 Formato dei livelli

- JSON con catalogo dei tipi e lista di livelli ("pacchetto"); v1 = classico, con il catalogo dentro (`classic.json`); v2 = livelli dell'editor.
- **v2 (fatto in F4, `userlevel.ts`)**: gli stessi elementi di un livello classico, sullo stesso motore; il catalogo (animali, cane, ostacoli, ruscelli…) è quello del 2010 incluso nel sito, quindi il file contiene solo i livelli. Un livello o tiene le immagini del livello del 2010 da cui è copiato, o non ha immagini e il paesaggio è **disegnato dagli elementi** (`scenery.ts`, tolto il 31/12/2026: D80), nello stile piatto dei livelli del 2010: muri di pietre e staccionate (campo `look` dei segmenti: muro, staccionata, invisibile), massi e alberi (`look` dei cerchi: masso, albero con la chioma sopra gli animali, invisibile), stagni (fango "sott'acqua") e ruscelli con le frecce della corrente, fango, fieno, ponti (varchi e parapetti uniti alle estremità diventano un ponte di legno). Due strati come nel 2010: sotto e sopra gli animali.
- **Decorazioni** (D32; immagini e script tolti il 31/12/2026, D81: resta `decorations.json`, che serve a convertire i livelli di F4): 40 sprite ritagliati dalle immagini dei livelli del 2010 da `scripts/import-decorations.ts` (massi, alberi, boschetti, fieno, abbeveratoi, fiori, fango, stagni, ponti), in `apps/web/public/decor/` con il catalogo `levels/decorations.json`, incluso nel sito come il resto. Nel livello ogni decorazione è tipo, posizione, rotazione, scala e "solida" sì/no; il tipo dice lo strato (sotto o sopra gli animali) e gli effetti, che al momento di giocare (e dei controlli) diventano elementi invisibili del motore (`expandDecorations`): un masso o un abbeveratoio un ostacolo, il fieno un ostacolo più il cibo, il fango e lo stagno il fango (con l'acqua), un ponte due varchi e due parapetti. Alberi e fiori sono solo disegno. Una decorazione "non solida" resta solo disegno. Sulle immagini del 2010 il terreno diventa trasparente e le ombre nero semitrasparente, così una decorazione fa ombra su quello che ha sotto.
- In F5 il moderno ha preso un formato suo (`packages/engine/src/modern/format.ts`), con il paesaggio generato (D35) e le correzioni della sezione 10 nel suo motore.
- Validazione (`validateLevel`) con errori e avvisi in it/en: manca il cane, il recinto o le pecore; animale fuori dal campo, sul bordo o dentro un ostacolo; pecora già nel recinto; recinto piccolo per il gregge; pecora che non può arrivare al recinto o cane chiuso fuori (griglia di 8 punti sul terreno, flood fill dai recinti); osso senza 5 punti, dentro il recinto o irraggiungibile; segmenti di lunghezza zero; elementi sul ponte senza varchi; tempi dell'oro in ordine strano; troppi animali. Con errori il livello non si prova. I 40 livelli del 2010 passano senza errori; i controlli ritrovano da soli i difetti C3 e C4.
- Tutto quello che arriva da un file o da un collegamento passa da `sanitizeLevel`: solo campi noti, numeri finiti entro limiti, tipi presenti nel catalogo, immagini solo tra quelle dei livelli del 2010, dimensioni da 320×480 a 2048×2048, al massimo 1000 elementi per tipo.
- I livelli classici si aprono nell'editor come base: si modifica sempre una copia, la campagna del 2010 non si può alterare.

### 4.3 Sito (`apps/web`)

- Svelte 5, Tailwind 4, rotte con `#` come paintarena: `#home`, `#classic`, `#editor`, `#modern`, `#join/<codice>` (multigiocatore).
- Disegno su Canvas 2D; WebGL solo se i livelli grandi del moderno lo richiedono (da misurare).
- **Prestazioni** (06/12/2026, dopo gli scatti visti su un Android recente con Fennec). Due cause, corrette nel gioco del 2010, nella prova dell'editor e nella demo del gregge:
  1. *Il canvas aveva troppi pixel.* Era grande quanto lo schermo in pixel veri: su un telefono a 3 pixel per pixel CSS, quasi 3,4 pixel per punto, cioè 1087×1625 pixel da riempire a ogni fotogramma, con le immagini del livello ingrandite e ricampionate (ingrandimento non intero, filtro "high"). Ora il canvas ha al massimo **2 pixel per punto**, la risoluzione delle immagini del gioco (il Retina del 2010): sopra, il browser lo ingrandisce quando compone la pagina, con la scheda grafica. In più la telecamera è allineata ai pixel del canvas, così le immagini del livello si copiano pixel per pixel, e il canvas è opaco. Misura (livello 36, un fotogramma, Firefox e Chromium su PC con 390×844 punti a 3×): da 5,4-7,1 ms a 0,7 ms. Su un telefono si moltiplica per 5-10: prima si superavano i 33 ms di un passo.
  2. *Il ritmo dei passi era irregolare.* La simulazione fa un passo ogni 33,3 ms, il disegno segue lo schermo; con un confronto esatto, il tremolio di 1-2 ms dei tempi dei fotogrammi faceva durare metà dei passi un fotogramma in più o in meno (su 120 Hz 3, 4 o 5 fotogrammi invece di 4 sempre; su 90 Hz 2, 3 o 4 invece di 3), e il movimento scattava anche senza nessun rallentamento. Ora un passo può partire fino a 4 ms prima, recuperati al passo dopo: su 60, 90 e 120 Hz ogni passo dura lo stesso numero di fotogrammi (simulazione di 20000 fotogrammi con tremolio di ±1,5 ms), restando a 30 passi al secondo esatti.
  Per il moderno (F5), dove si può cambiare la struttura: il paesaggio disegnato una volta e mosso dalla scheda grafica (strati sotto e sopra come elementi a parte, telecamera con una trasformazione CSS), sul canvas solo gli animali; disegno alla frequenza dello schermo con interpolazione tra due passi (D29); animali generati disegnati una volta per tipo e aspetto in piccole immagini (cache), non ridisegnati a ogni fotogramma; misura su un telefono Android con Firefox prima di passare a WebGL.
- Audio con Web Audio (sbloccato al primo tocco, obbligatorio su iOS).
- Salvataggi: localStorage per impostazioni e progressi, IndexedDB per i livelli dell'utente.
- Testi in italiano e inglese, lingua scelta dal browser e modificabile.

### 4.4 App installabile (PWA)

- Manifest, service worker con precache del sito (9,3 MB) e avviso quando c'è una versione nuova (fatti, F2); per il moderno, se diventa grande, cache a richiesta.
- Android/desktop: pulsante "Installa" (evento `beforeinstallprompt`); iOS e iPadOS: istruzioni "Condividi → Aggiungi alla schermata Home".
- iPhone e iPad: niente `apple-mobile-web-app-status-bar-style`; la pagina sta sotto la barra di stato, che prende il colore della pagina dalla fascia `.status-band` (09/12/2026).
- Durante il gioco: schermo intero, niente scroll/zoom del browser, schermo sempre acceso (Wake Lock), pausa automatica quando l'app va in background.
- Telefoni, tablet e PC. Il 2010 in verticale (con bande ai lati sugli schermi più larghi) e a 30 fps fissi; il moderno anche in orizzontale e a tutto schermo su PC, a 30 fps o al massimo dello schermo.
- Service worker, fotocamera (per il QR) e installazione richiedono HTTPS: per le prove sui telefoni in rete locale il server di sviluppo gira in HTTPS con un certificato locale (il telefono chiede di accettarlo una volta).

### 4.5 Grafica e suoni

- `import-classic` (fatto) per il 2010: immagini dei livelli ritagliate (erano texture quadrate a potenza di 2, con spazio vuoto) e convertite in WebP, solo nella versione Retina (WebP c'è su tutti i browser di oggi, Safari compreso, quindi niente PNG di riserva); 5,6 MB in tutto. Un atlante degli sprite non serve: sono pochi e piccoli.
- `import-decorations` (tolto il 31/12/2026, D81): ritagliava le decorazioni dell'editor di F4 dai livelli del 2010 (4.2).
- Testata del sito (06/12/2026): la pecora e il cane (`classic/site/hero-sheep.svg`, `hero-dog.svg`) vengono dalla prima pagina di `grafica/Gianlu/fienile/SitoiFlok/header.ai` dell'archivio (vettoriale, l'intestazione del sito del 2010): convertita in SVG con `pdftocairo`, separati gli elementi dei due personaggi dal fondo, tenute solo le definizioni usate, sfumature alleggerite (15 e 13 KB). Script nella cartella di lavoro del 06/12/2026, fuori dal repo. Il resto della testata (cielo, raggi, sole, colline, nuvole) è CSS e SVG scritti a mano.
- `import-modern`: non serve più, il paesaggio del moderno è generato dal codice (D35).
- Suoni in MP3 (compatibili ovunque); per il moderno eventualmente Opus con MP3 di riserva.
- Grafica nuova per il moderno: prevista, si deciderà più avanti cosa e chi.

### 4.6 Condivisione senza server

- **File archivio** `.iflok` (fatto, `archive.ts`): uno ZIP con `pack.json` (formato v2, uno o più livelli) e, in futuro, anteprime ed eventuali immagini. ZIP scritto e letto da noi con il deflate della piattaforma (`CompressionStream`), con controllo del CRC e limite di 16 MB. Si scarica da "I miei livelli" o dall'editor e si ricarica con "Apri file…" o trascinandolo sulla pagina; si aprono anche un JSON con un livello o un pacchetto, compreso `classic.json`. Dove il browser lo permette c'è anche "Invia il file…" (Web Share API con file).
- **Collegamento e QR code** (fatti): il livello in forma compatta (ogni elemento è un array di valori, senza i valori predefiniti, numeri al decimo), compresso e in base64url dopo `#l/`. Aprendo il collegamento il livello entra in "I miei livelli" (una volta sola: se arriva di nuovo si riapre quello). Un livello nuovo con 5 pecore sono circa 130 caratteri; dei 40 livelli del 2010 sono sotto i 1400 caratteri 35 (il più grande, il 39, ne fa 2400). Il QR si mostra fino a 1400 caratteri (correzione L, versione fino a circa 27), altrimenti solo il file; il QR del livello 12 (507 caratteri, versione 15) è stato riletto con jsQR. Finché il sito è solo in locale il collegamento funziona sui dispositivi che raggiungono quell'indirizzo.
- **QR animato** (fatto, `qrframes.ts`): per un livello troppo grande per un QR, o per più livelli insieme ("Condividi tutti"), lo schermo mostra in ciclo una sequenza di QR e il telefono la legge con "Ricevi con la fotocamera" in "I miei livelli". Pensato per disegnare sul PC e passare i livelli al telefono senza file né rete. Ogni QR è testo nell'insieme alfanumerico dei QR (5,5 bit per carattere invece di 8): `IF2/<sessione>/<crc>/<indice>/<totale>/<dati in base45>`, 220 byte di dati per QR (versione 10 circa, si legge bene anche da lontano). I dati sono quelli del collegamento (forma compatta, compressa) con il CRC-32 del tutto; i QR si leggono in qualunque ordine e per quanti giri servono, con i quadratini che mostrano quali mancano. Velocità da 2 a 8 QR al secondo (4 di serie), pausa. Lettura con `BarcodeDetector` dove c'è, altrimenti `jsQR` (Apache 2.0). Lo stesso lettore riconosce anche il QR di un collegamento. Provato in Chromium con una fotocamera finta che riprende lo schermo: il livello 39 (9 QR) arriva in circa 3 secondi, un collegamento in 2,5.
- Record e replay: si esportano e si importano come file, insieme al livello; chi li apre vede il fantasma.
- Nessuna galleria online.

### 4.7 Multigiocatore in rete locale (moderno)

**Obiettivo.** Due giocatori (in prospettiva fino a 4), ognuno col suo dispositivo (telefono, tablet, PC), sulla stessa rete. Uno crea la partita, l'altro la raggiunge inquadrando un QR code; poi restano sincronizzati per tutta la partita. Nessun server, nemmeno per il collegamento.

**Il vincolo.** Una pagina web non può fare da server: non può aprire una porta né accettare connessioni (niente socket in ascolto, WebSocket e WebTransport richiedono un server, Web Bluetooth non c'è su iOS). L'unico canale diretto tra due browser è **WebRTC** con un *data channel*. WebRTC però deve prima scambiare tra i due dispositivi una "descrizione" (offerta e risposta) con le credenziali e gli indirizzi: di solito lo fa un server di segnalazione. Qui lo fanno i **QR code**: la descrizione passa dallo schermo di uno alla fotocamera dell'altro.

**Quanti QR.** Due, uno per verso. Ogni dispositivo deve conoscere l'impronta del certificato cifrato dell'altro (DTLS) e le sue credenziali di collegamento (ICE): il certificato non si può né scegliere né copiare da un dispositivo all'altro, quindi un solo QR non basta. Lo schema:

1. **Chi ospita** sceglie "Crea partita", la modalità, il livello e il sistema di controllo, che vale per tutti i giocatori (stesse condizioni: tocco, d-pad o inclinazione). Il dispositivo accende la fotocamera (servirà al passo 3), prepara l'offerta WebRTC, aspetta di aver raccolto gli indirizzi e mostra il **QR 1**: un indirizzo `https://…/#join/<offerta compatta>`, con accanto il riquadro della fotocamera.
2. **Chi si unisce** inquadra il QR 1, con la fotocamera di sistema (si apre il sito alla pagina della partita, anche se non l'aveva mai aperto) o con il lettore dentro l'app. Il dispositivo prepara la risposta e mostra il **QR 2**.
3. Chi ospita inquadra il QR 2 con la fotocamera già accesa. La connessione si apre in uno o due secondi; da lì tutto passa dal data channel e i QR non servono più.

Per la terza persona (fino a 4): chi ospita mostra un nuovo QR 1, perché ogni collegamento ha la sua offerta (topologia a stella, l'ospite al centro).

**Quanto è grande un QR.** La descrizione completa (SDP) di un data channel è di circa 500-700 caratteri: si legge, ma il QR diventa fitto. Non serve mandarla tutta: basta un formato compatto da cui ricostruire la SDP dall'altra parte (gli altri campi sono fissi):

| Campo | Byte |
|---|---|
| versione del protocollo, ruolo, numero della partita | 4 |
| credenziali ICE (ufrag e password) | 28-40 |
| impronta del certificato (SHA-256) | 32 |
| indirizzi: IPv4 + porta (6 byte) o nome mDNS (16 + 2) | 6-18 ciascuno, al massimo 3-4 |
| **totale** | **circa 80-140** |

Codificati in base64url dentro l'indirizzo sono circa 150-220 caratteri: un QR versione 7-10, che qualunque telefono legge da uno schermo in un attimo. (Lo stesso principio è descritto nella proposta QWBP del gennaio 2026, che però non ha un'implementazione di riferimento né prove sui browser: conviene un formato nostro, semplice, collaudato sui nostri dispositivi. VDO.Ninja usa lo stesso trucco con SDP più lunghe.)

**Gli indirizzi locali.** Per privacy, Chrome e Safari non mostrano l'IP locale nelle descrizioni WebRTC: lo sostituiscono con un nome casuale `….local` che l'altro dispositivo deve risolvere via mDNS (multicast). È il punto più fragile: alcune reti bloccano il multicast, e la risoluzione mDNS non è garantita su tutti i sistemi. Ma c'è un'eccezione documentata: **se la pagina ha il permesso della fotocamera, Chrome mostra l'IP vero**, e Safari lo mostra mentre la fotocamera è in uso. Lo schema sopra ne approfitta: chi ospita accende la fotocamera *prima* di preparare l'offerta, quindi il QR 1 contiene l'IP vero; chi si unisce lo raggiunge direttamente, e anche se la sua risposta contiene solo un nome `.local`, il collegamento funziona lo stesso, perché ICE impara l'indirizzo dell'altro dal primo pacchetto ricevuto ("peer reflexive"). Quindi basta che uno dei due abbia l'IP vero.

**La sincronizzazione.** Due modi possibili:

- *Lockstep deterministico*: ognuno simula la stessa partita e ci si scambiano solo i comandi. Poco traffico, ma richiede che i due browser calcolino gli stessi numeri al bit (ora possibile con la matematica deterministica, 4.1), si ferma se un pacchetto ritarda, e un solo errore separa le due partite per sempre.
- *Ospite autorevole* (**scelto**): solo chi ospita simula; chi si unisce manda i suoi comandi (dove punta il dito, d-pad, inclinazione) e riceve lo stato a ogni passo di simulazione, cioè 30 volte al secondo. Lo disegna con una piccola interpolazione (circa 33-66 ms) e prevede in locale il proprio cane, così il cane risponde subito al dito. In rete locale il ritardo è di pochi millisecondi e il traffico è minimo: 200 animali con posizione e direzione quantizzate sono circa 1,2 KB per aggiornamento, 30 KB/s. È robusto (nessuna divergenza possibile) ed è lo stesso schema per 2 o 4 giocatori.

Il ritmo: la simulazione va sempre a 30 passi al secondo, come nel 2010 (le velocità di cane e pecore sono tarate su quel passo), su ogni dispositivo e qualunque sia la frequenza dello schermo. Chi ospita manda un aggiornamento a ogni passo, quindi 30 al secondo: non c'è un limite di messaggi, un data channel in rete locale ne regge migliaia al secondo, e 30 è semplicemente il ritmo della simulazione. Il disegno del moderno ha due modalità, 30 fotogrammi al secondo o la frequenza massima dello schermo (60/120 Hz) con interpolazione; la versione 2010 resta fissa a 30. In ogni caso le partite restano sincronizzate.

Due canali sullo stesso collegamento: uno *senza ritrasmissione e non ordinato* per stato e comandi (un aggiornamento perso è già vecchio), uno *affidabile e ordinato* per gli eventi (avvio, pausa, fine, invio del livello). Il livello lo manda chi ospita, così si possono giocare anche livelli fatti con l'editor che l'altro non ha. Ognuno ha la sua inquadratura: sui livelli grandi la vista segue il proprio cane.

**Interruzioni.** Se un dispositivo va in background o si blocca lo schermo, la partita va in pausa per entrambi (con Wake Lock lo schermo resta acceso). Se il collegamento cade, si prova a riprenderlo per qualche secondo; altrimenti si rifà l'abbinamento con i QR e si riparte dallo stato salvato dall'ospite.

**Sicurezza.** Il collegamento è cifrato (DTLS) e verificato con l'impronta del certificato letta dal QR: il dispositivo con cui si gioca è proprio quello di cui si è inquadrato il codice. Ogni offerta vale per un solo collegamento e scade dopo qualche minuto. Nessun dato esce dalla rete locale.

**Cosa serve.**
- Lettura dei QR: `BarcodeDetector` dove c'è (Chrome su Android, ChromeOS, macOS), altrimenti una libreria caricata solo per il multigiocatore (Safari su iPhone/iPad e Firefox non hanno `BarcodeDetector`; candidate: `zxing-wasm` o `jsQR`, licenze MIT e Apache 2.0, compatibili con la GPL).
- Generazione dei QR: piccola libreria (es. `qrcode-generator`, MIT) o un generatore nostro.
- Fotocamera su entrambi i dispositivi se ci si unisce con il lettore dell'app; con la fotocamera di sistema per il QR 1, quella dell'app serve solo a chi ospita. Un PC senza webcam può solo unirsi, e il QR 2 non ha modo di tornare indietro: in quel caso il codice della risposta si copia e incolla (passandolo come si preferisce, anche mandandolo a sé stessi).

**Limiti noti.**
- Le reti "ospiti" e molte reti pubbliche isolano i dispositivi tra loro: lì non funziona. Soluzione semplice: l'hotspot di uno dei telefoni.
- PC e telefono su sottoreti diverse (es. PC via cavo su un router, telefono sul Wi-Fi di un altro): non si vedono.
- Da verificare sui dispositivi veri: Safari su iPhone/iPad (nel browser e da app installata), Android, Firefox; reti con e senza multicast; l'hotspot.

**Primo passo: una pagina di prova** (`#lan`, prima del multigiocatore vero): abbinamento con i due QR, informazioni sul collegamento (tipo di indirizzi usati, ritardo andata e ritorno), due puntini che si muovono in sincronia. Si prova con la matrice PC Chrome/Firefox, Android Chrome, iPhone e iPad Safari, su Wi-Fi di casa, hotspot e rete ospiti. Se un caso non funziona lo si vede subito, prima di costruirci sopra il gioco.

Fonti: [VDO.Ninja, connessioni senza server](https://docs.vdo.ninja/guides/serverless-connections); [QWBP, QR-WebRTC Bootstrap Protocol](https://magarcia.github.io/qwbp/spec.html); [Chrome, IP locali sostituiti da nomi mDNS, eccezione con permesso getUserMedia](https://groups.google.com/g/discuss-webrtc/c/6stQXi72BEU); [webrtcHacks, "The Minimum Viable SDP"](https://webrtchacks.com/the-minimum-viable-sdp/); [caniuse, BarcodeDetector](https://caniuse.com/mdn-api_barcodedetector).

## 5. Fasi

Ogni fase finisce con test verdi, sito funzionante in locale e questo piano aggiornato.

### F0. Fondamenta (fatto)
- [x] monorepo, motore, import, test, prototipo
- [x] grafica e suoni nel repo con Git LFS
- [x] workflow CI (typecheck, test, build) come in paintarena, con LFS; la pubblicazione su Pages parte solo quando il repo è pubblico (da provare al primo push)
- [x] server di sviluppo anche in HTTPS per le prove su telefono e tablet in rete locale: `pnpm dev:lan` (e `pnpm preview:lan` per la versione compilata), certificato locale da accettare una volta sul dispositivo
- [x] matematica deterministica nel motore (4.1), con test dell'impronta della simulazione classica
- [x] confronto visivo con il gioco originale (`iFLok presentazione.mov` e il video YouTube "iFlok 2.0"; quello "iFlok" è della 1.0, con un'altra grafica). Uguali: sfondi e "top" (scarto 0 punti), posizioni iniziali, scala e orientamento degli sprite, ordine ombra/corpo/testa, recinti, frecce, mappa, comportamento del gregge a vista. Velocità misurate fotogramma per fotogramma nel video: cane 417 punti/s (motore 450, cioè 15 per passo), pecore 90-146 punti/s (motore 100-145 tra facile e difficile). Corretti nel disegno: cronometro (fascia che si svuota in senso antiorario), contatore delle pecore dentro il cronometro, pulsante di pausa originale che sparisce quando il cane si avvicina all'angolo, animazioni a un fotogramma ogni 3 passi (il mulino girava 3 volte troppo veloce). Il prato nei video è più chiaro per la registrazione, non per il gioco.

### F1. iFlok 2010 completo (fatto)
- [x] menu originali ricostruiti da `MainWindow.xib` e `MainView.m`, con le stesse posizioni, gli stessi caratteri e le stesse animazioni (0,5 s): schermata di avvio "LOADING", menu principale (play, choose level, how to, credits, controllo, audio), scelta del livello a gruppi di 5 sui cartelli disegnati con record, medaglie e lucchetti, facile/normale/difficile con la spunta, aiuto in 3 pagine, crediti, pausa, successo e fallimento con i timbri, livello e tempo scritti sul timbro, "new record", medaglia, "all levels unlocked". Tutto sta su un "palco" di 320×480 punti ingrandito alla finestra, con bande ai lati; un pulsante discreto in alto a sinistra del menu riporta al sito (non c'era nel 2010)
- [x] controlli: tocco, d-pad (con i due cerchi che spariscono quando si tocca lo schermo) e inclinazione (`devicemotion` con lo stesso filtro passa-basso del 2010; su iPhone e iPad il permesso si chiede al tocco che sceglie l'inclinazione o avvia il livello; se è negato si passa al d-pad). Il pulsante del controllo gira tocco → inclinazione → d-pad come nel 2010; dove non c'è un sensore di movimento (PC) l'inclinazione si salta. Da tastiera (frecce o WASD) si gioca con qualunque controllo; P o Esc per la pausa
- [x] sblocco, record, medaglie, ultima partita, impostazioni audio e controllo come `SavesDatabase.m`. Valori iniziali presi da `savesv2.db`, il database che l'app installava: difficoltà normale e **livelli 1-21 già giocabili** su ogni difficoltà (il primo da sbloccare è il 22). Difetti conservati: la prima vittoria non è mai "new record" (B5), "all levels unlocked" a ogni vittoria del 40 (B6)
- [x] musica del menu e del livello che riprende da dove era stata messa in pausa; schermo sempre acceso durante la partita (Wake Lock); pausa automatica quando la pagina va in background
- [x] immagini ottimizzate (4.5): da 33 MB a 5,6 MB. Solo le versioni Retina (@2x), in WebP; le immagini dei livelli ritagliate alla dimensione del livello (erano texture quadrate a potenza di 2); senza perdita per sprite, pulsanti e icone, con perdita (qualità 84) per i livelli e i disegni grandi dei menu. Suoni MP3 (2,1 MB), più `allunlocked`
- [x] crediti: i collegamenti a freesound e Creative Commons aggiornati agli indirizzi di oggi; il sito del 2010 porta a questo sito; YouTube al canale `iflokapp`; mail, Twitter e Facebook del 2010 non esistono più e restano solo come immagini
- [x] testi del sito in italiano e inglese (`i18n.svelte.ts`, scelta in alto a destra); le schermate del gioco restano quelle disegnate nel 2010, in inglese
- carattere: le etichette usano American Typewriter come nell'originale, presente su iPhone, iPad e Mac; altrove un carattere da macchina da scrivere di sistema
- da provare sui dispositivi veri: inclinazione su Android e iPad (segni degli assi e permesso), prestazioni sui telefoni meno recenti

### F2. App installabile e offline (fatto)
- [x] service worker scritto da noi (`apps/web/sw.js`), senza dipendenze: la build ci inserisce l'elenco dei file e una versione calcolata dal loro contenuto. Alla prima visita mette in cache tutto il sito (9,3 MB: codice, grafica, suoni, pagina di presentazione); il video della presentazione (1,7 MB) resta fuori e si conserva quando lo si guarda. Poi tutto viene servito dalla cache, anche senza rete
- [x] aggiornamenti: la versione nuova si scarica in background (anche quando l'app torna in primo piano) e aspetta; compare l'avviso "C'è una nuova versione · Aggiorna" sul sito e nel menu principale del gioco, mai durante una partita
- [x] installazione: pulsante "Installa l'app" dove il browser lo permette (Chrome, Edge su Android e PC), istruzioni "Condividi → Aggiungi alla schermata Home" su iPhone e iPad; manifest con icone 192 e 512, icona "maskable" (la pecora dentro il cerchio sicuro), icona per iOS, a schermo intero in verticale, colore di fondo verde scuro come schermata di avvio
- [x] durante il gioco niente scroll, zoom o selezione del testo; schermo sempre acceso e pausa in background (F1)
- [x] provato con Chromium: precache completa, gioco offline (menu e un livello grande), avviso e passaggio alla versione nuova
- da provare sui dispositivi veri: installazione su Android (Chrome), iPhone e iPad (Safari), PC; uso senza rete. Per le prove in rete locale: `pnpm build && pnpm preview:lan`

### F3. Pagina di presentazione (fatto)
- [x] storia e cronologia 2009-2010, dalla traccia della presentazione scritta dagli autori (`grafica/Ito/Traccia presentazione.txt` dell'archivio) e dalle date dell'App Store: le motivazioni, la ventina di idee, l'obiettivo dei tre mesi diventato un anno e mezzo, l'editor e il simulatore in C#, il porting su iPhone (da 50 a 30 fotogrammi al secondo, da cinque a due strati), la 1.0 del 15 giugno 2010, la 2.0 e iFlok Free a novembre, il ritorno nel 2026; gli errori e i punti di forza che gli autori segnavano rileggendo il progetto
- [x] i quattro autori con il loro ruolo, e un paragrafo sulla grafica (stile, personaggi in tre parti, paesaggi vettoriali, timbri, sole e temporale)
- [x] schermate, recensione (titolo e link), video (presentazione del 2010 ospitata nel sito, i due video YouTube al clic)
- [x] "Come funziona il gregge": le spinte k / dⁿ spiegate in parole, una **demo dal vivo** con il motore vero (il cane segue il mouse o il dito; numero di pecore, pecora nera, campi visibili) e due grafici interattivi delle leggi del 2010: la spinta del cane (dentro i 120 punti supera sempre la velocità massima della pecora) e quella tra due pecore (respinge solo quasi a contatto, poi attira fino a 150 punti). La pecora nera differisce per due numeri: teme il cane la metà e il gregge la respinge
- [x] collegamenti a gioco, editor, moderno e sorgenti (GitHub)
- [x] tutta la pagina in italiano e inglese

### F4. Editor dei livelli (fatto)
- [x] "I miei livelli" (`#editor`): elenco con anteprima, nuovo livello, copia di uno dei 40 livelli del 2010, apri file (anche trascinandolo), scarica tutti; per ogni livello gioca, modifica, condividi, duplica, elimina. Salvati in IndexedDB, nel browser (se non c'è, per esempio in certe finestre private, restano in memoria e la pagina lo dice)
- [x] editor (`#editor/<id>`, file in `apps/web/src/lib/editor/`): canvas con zoom (rotella, pulsanti, "Adatta") e spostamento (spazio o tasto centrale + trascina; due dita sul tablet: zoom e spostamento insieme), griglia di 5/10/20/40 punti o nessuna, aggancio alla griglia e alle estremità dei segmenti, annulla/ripeti (200 passi), copia/incolla/duplica, frecce per spostare di 1 o 10 punti, selezione con riquadro e con Maiusc. Le estremità in comune restano unite quando si sposta un pezzo di muro o di ponte. Ogni modifica si salva da sola
- [x] tavolozza a sinistra, come nei programmi di disegno: "Seleziona" in cima, poi i gruppi a fisarmonica (uno aperto alla volta) con le miniature disegnate dallo stesso codice del livello: cane e animali, recinto e bonus, muri e staccionate, massi, alberi, acqua e ponti, fango, fieno e abbeveratoi, fiori e mulino. In ogni gruppo prima gli elementi disegnati dal gioco a qualunque grandezza, poi i disegni dei livelli del 2010. In fondo la scheda dell'elemento scelto: miniatura, nome, tasto, come si mette, cosa fa nel gioco, strato, opzioni (forza della corrente, larghezza del ponte). Scegliere con il tasto apre il gruppo giusto
- [x] strumenti, ognuno con la sua lettera: seleziona, recinto (con "staccionata intorno" con l'apertura verso nord/est/sud/ovest), muro, staccionata, masso, albero, stagno, fango, ruscello (nel verso del disegno; corrente lenta/media/forte, inverti il verso), ponte (trascinando da una riva all'altra: due varchi e due parapetti sul livello superiore), varco, fieno, osso (5 punti), animali (pecora, pecora nera, agnello, montone, mucca: i tipi che hanno i parametri), cane, mulino (decorazione animata, strato sotto/in mezzo/sopra). Per ogni elemento: posizione e raggio, aspetto, "sul ponte", acqua sì/no
- [x] livello: nome, dimensioni (da 320×480 a 2048×2048), sfondo disegnato dagli elementi o immagine di un livello del 2010, musica, tempi dell'oro per difficoltà; il riquadro tratteggiato mostra lo schermo all'inizio della partita (centrato sul cane). Vista con o senza elementi di gioco e strato superiore
- [x] controlli di validità (4.2) aggiornati a ogni modifica, raggruppati per tipo; un clic seleziona gli elementi interessati e li centra
- [x] "Prova": il livello con lo stesso motore e lo stesso disegno del gioco, sullo schermo 320×480 del 2010, a scelta facile/normale/difficile; a fine partita il tempo fatto diventa con un clic il tempo dell'oro di quella difficoltà. Comandi: tocco/mouse e tastiera (frecce, WASD, P/Esc)
- [x] condivisione: file `.iflok`, collegamento e QR code, QR animato per i livelli grandi e per "Condividi tutti", "Ricevi con la fotocamera" (4.6)
- [x] decorazioni (D32): nei gruppi della tavolozza (E sceglie l'ultima usata), rotazione (anche ⟲/⟳ di 15°), scala, "solida"; si selezionano cliccando sul disegno
- [x] prova con tocco/mouse, d-pad o inclinazione (D33), scelta ricordata
- [x] sul telefono (schermo sotto i 768×500 punti) niente editor: l'elenco permette di giocare, aprire i file e i collegamenti ricevuti e condividere
- [x] test del motore: livello nuovo valido e giocabile, i 40 classici senza errori, i controlli, la pulizia dei dati non fidati, forma compatta e collegamenti di andata e ritorno sui 40 livelli, file `.iflok` (anche rovinati); prove nel browser (Chromium) di disegno, annulla/ripeti, incolla, aggancio, prova con tempo dell'oro, QR riletto, QR animato letto da una fotocamera finta, d-pad, collegamento ricevuto due volte, file aperto in un altro browser, file rovinato, tablet con pizzico a due dita
- da provare sui dispositivi veri: iPad (tocco, due dita, file e condivisione), QR e QR animato letti dalla fotocamera di un telefono (su iPhone e iPad con jsQR, senza `BarcodeDetector`), inclinazione

### F5. iFlok moderno
- **paesaggio generato** (D35, D42; studio del 07-08/12/2026): nel moderno tutto il paesaggio è generato dal codice nello stile del 2010, con una parte casuale; gli animali no, tengono i disegni del 2010 (sotto). Le 40 decorazioni ritagliate dai livelli del 2010 non servono più
  - **elemento salvato**: tipo, parametri del gesto, seme della forma e seme dell'aspetto. L'ingombro non si salva mai: si ricalcola al caricamento (come `expandDecorations`), con sfc32, operazioni esatte e `detmath`; il disegno può usare `Math.*`. Il livello porta la versione del generatore e i generatori vecchi restano congelati, altrimenti replay e fantasmi si rompono. Un livello pieno (145 elementi) pesa circa 3 KB compressi: QR animato o file. Il limite degli elementi si controlla dopo l'espansione
  - **prima l'ingombro, poi il disegno**: il generatore fa uno scheletro che rispetta le regole e la sagoma casuale gli sta attorno (entro circa 3 punti). Ricavare l'ingombro da una sagoma casuale lascia fino a 34 punti di disegno fuori
  - **una sola primitiva**: la capsula (segmento con spessore; il cerchio è una capsula lunga zero). Albero: solo il tronco. Sasso: cerchio, capsula o poligono convesso di 6-10 lati. Muro, staccionata, siepe: catena di capsule, circa 1,5 ogni 100 punti. Stagno e fango: aree senza collisione. I pezzi vicini (tronchi, sassi) restano distinti, ognuno con la sua forma; i varchi troppo stretti tra loro sono chiusi da una capsula sottile (D97, che sostituisce la fusione di D46)
  - **regole dell'ingombro**, misurate sul motore: segmento di almeno 20 punti; profilo entro 5 punti dalla linea; varchi chiusi sotto i 12 punti e passabili dai 30 in su (60 se devono passare le mucche), mai in mezzo, dove una pecora entra e non passa; angoli concavi di almeno 45° (sotto i 30° una pecora resta bloccata per sempre con le collisioni del 2010); tasche chiuse se l'apertura è sotto i 30 punti e la profondità oltre metà apertura. La lunghezza dei segmenti cambia anche il gioco: con le spinte sommate del 2010 un muro in pezzi da 5 punti spinge quasi 4 volte più di un segmento unico
  - **calcoli**: griglia degli ostacoli costruita al caricamento (celle di 64 punti). Risultati identici al bit a quelli di oggi e, con 80 animali e 3000 segmenti, 0,25 ms per passo invece di 5,1 (su un PC; un telefono è stimato 5-10 volte più lento, non misurato). Senza griglia il passo supera i 2 ms intorno a 1150 segmenti. Scartato il campo di distanze precalcolato: guadagna poco (0,16 ms), con celle di 2 punti costa 8 MB e 250 ms, e fa spingere solo l'ostacolo più vicino. Con la griglia il limite diventano gli animali tra loro (80 animali 0,12 ms, 300 animali 0,86 ms)
  - [x] **disegno ed editor, prima versione** (09/12/2026, sezione 3): disegno del paesaggio dai modelli del motore, editor nuovo su `#editor` al posto di quello di F4, prova con `ModernWorld`, livelli di F4 convertiti, collegamenti, QR e file nel formato nuovo. Rifiniture D80-D91 fatte il 31/12/2026. Nuovo aspetto dell'editor (D95) fatto il 31/12/2026. Da fare: prove sui dispositivi veri
  - **editor** (D43, D44): una tavolozza. Per ogni tipo di elemento due strumenti affiancati: **uno** (premi e trascina per la grandezza; un tocco ne mette uno di grandezza casuale nell'intervallo scelto) e **tanti** (premi e trascina per dipingerne molti: bosco, sassi sparsi, prato; per stagno e fango più macchie che si fondono). I covoni di fieno hanno solo lo strumento singolo, i fiori solo quello per tanti. Ogni elemento scelto si ruota da una maniglia (disegno e ingombro insieme, senza cambiare la forma; per il recinto gira l'apertura, per un animale è l'orientamento di partenza). Per muri, staccionate, siepi e ruscelli i due strumenti sono pezzo dritto e mano libera. Tre tipi di alberi: latifoglie, abeti (irregolari), alberi spogli (o con poche foglie piccole, come in primavera) con i rami attraverso cui si vede. Per muri, staccionate, siepi e ruscelli un tocco senza trascinare non fa niente: le linee si fanno solo trascinando e si allungano ripartendo da un'estremità (D49). Elementi simili che si toccano (pozze di fango, stagni, siepi) si disegnano come una forma sola, senza contorni interni; nei dati restano separati. L'editor si usa anche da iPad, quindi niente dipende dalla tastiera: accanto al riquadro dell'elemento scelto ci sono i pulsanti delle azioni (nuovo aspetto, nuova forma, duplica, elimina e quelle del tipo, come inverti il verso del ruscello o gira l'apertura del recinto); le scorciatoie restano come aggiunta sul PC. Nuovo aspetto lascia l'ingombro com'è, nuova forma lo cambia (D40). I dettagli strumento per strumento si definiscono sulla pagina di prova
- **animali** (D35): i disegni del 2010, identici, a risoluzione più alta. L'archivio ha i disegni vettoriali in tre parti (corpo, testa, ombra) di pecora, pecora nera, agnello, montone, mucche, toro, cane e lupo: riesportati e allineati al riquadro dello sprite del 2010 coincidono con gli sprite (provato su pecora, pecora nera, agnello, mucche, toro e cane; le mucche hanno piccole differenze di colore da controllare). Il file della testa del montone contiene il disegno intero ed è da separare; il lupo non ha uno sprite del 2010 con cui confrontarlo. Il disegno vettoriale della mucca marrone chiaro ha la testa color crema e i marroni più spenti dello sprite: i colori si prendono dallo sprite del 2010. L'agnello si disegna più piccolo (0,8), perché nei disegni è grande quasi come la pecora. Anche delle galline e del maiale l'archivio ha i disegni vettoriali (`storico/2010-09-sviluppo/images/eps personaggi/`, figura intera): divisi in corpo e testa e allineati, coincidono con gli sprite del 2010. Nell'editor: clic per un animale, trascinare solo per il gregge di pecore
- livelli composti da componenti (formato v2), ombre automatiche, livelli grandi con zoom (anche con due dita) e mappa
- correzione dei difetti del 2010, tranne il cane sotto il dito (sezione 10, D94): simulazione fatta il 31/12/2026; record, sblocchi e livelli con la nuova campagna (01/01/2027)
- [x] nuovi attori (01/01/2027, D100, D101): lupo, galline, toro, agnello, montone e gli animali nuovi, tutti usati nei nuovi livelli
- pioggia e altri effetti, acqua animata
- [x] nuova campagna di 40 livelli (01/01/2027, D102-D105), livelli dell'utente, livelli condivisi; da fare: prove a mano e sui dispositivi veri, e ritocco dei tempi
- replay e fantasma del record
- grafica nuova dove manca qualcosa (da decidere più avanti)

### F6. Multigiocatore in rete locale
- pagina di prova `#lan` e prove sui dispositivi (4.7)
- abbinamento con QR, ospite autorevole, 2 giocatori, poi fino a 4
- stesso sistema di controllo per tutti, scelto da chi crea la partita
- solo sui livelli nuovi, in due modalità: *cooperativa* (un recinto, un gregge, i cani insieme) e *sfida* (un recinto per giocatore: vince chi porta tutte le pecore nel suo, o chi ne ha di più allo scadere del tempo; si possono far uscire le pecore dal recinto dell'avversario e portarle nel proprio; a pari numero è pareggio)
- prove con PC Linux (con webcam), telefoni Android e iPad nuovo; l'iPad mini vecchio per ora no

### F7. Pubblicazione (anticipata, D34)
- [x] README in inglese e in italiano (`README.it.md`), crediti e licenze di grafica e suoni
- [x] controllo che nel repo e nella sua storia non ci siano riferimenti locali (nomi di macchine, percorsi, indirizzi, email: i commit usano l'indirizzo noreply di GitHub)
- [x] workflow: grafica e suoni di LFS nella cache delle Actions, per non consumare la banda di LFS a ogni push
- [x] repo pubblico (30/11/2026)
- [x] GitHub Pages con "GitHub Actions" come sorgente e dominio `iflok.itotm.org` (come paintarena), primo deploy il 30/11/2026
- [x] DNS e HTTPS (30/11/2026, certificato fino al 28/02/2027, rinnovo automatico): su Cloudflare un record CNAME `iflok` → `itotm.github.io` **solo DNS**, senza proxy; quando GitHub ha emesso il certificato, "Enforce HTTPS". HTTPS serve per PWA e fotocamera
- [x] prova del sito pubblicato in Chromium: pagina, gioco, editor, service worker e funzionamento offline
- [ ] prova sui dispositivi veri: installazione, offline, collegamenti e QR tra telefono e PC (ora funzionano tra dispositivi qualunque)
- statistiche: nessuno script nella pagina; il numero di richieste si vede dal pannello DNS di Cloudflare

## 6. Rischi

- **Licenze miste.** Grafica CC BY-SA 4.0 (i grafici sono d'accordo), suoni CC Sampling Plus 1.0 (uso e ridistribuzione senza scopo di lucro con l'attribuzione: non è una licenza "libera" come la GPL). Va bene, purché nel repo sia scritto chiaramente quale licenza vale per cosa (fatto nel README).
- **iOS e iPadOS**: audio solo dopo un tocco, permesso per l'inclinazione, PWA con limiti (spazio, niente prompt di installazione), niente `BarcodeDetector`.
- **Multigiocatore**: reti che isolano i dispositivi o bloccano il multicast; comportamento di Safari da verificare (4.7). Si scopre con la pagina di prova, prima di investirci.
- **Prestazioni**: livelli grandi con molti animali su telefoni vecchi (il calcolo è quadratico nel numero di animali: va bene fino a qualche centinaio).
- **Fedeltà**: senza un iPhone dell'epoca il confronto si fa sui video e sulle schermate.

## 7. Prossimi passi

Si seguono le fasi nell'ordine; il multigiocatore (F6) viene dopo tutto il resto.

1. F1 e F2 (fatti): il gioco 2010 completo e installabile è la prima cosa da far provare.
2. F3 (presentazione, fatta).
3. F4 (editor, fatto).
4. F7, pubblicazione (anticipata, D34).
5. F5: la campagna è pubblicata; restano le prove a mano e sui dispositivi veri, il ritocco dei tempi, replay e fantasma del record, pioggia ed effetti.
6. F6, multigiocatore, partendo dalla pagina di prova `#lan`.

## 8. Decisioni prese (29/11/2026)

| D | Decisione |
|---|---|
| 1 | Grafica con licenza Creative Commons BY-SA 4.0; i grafici sono d'accordo. |
| 2 | Crediti presi dall'app (sezione 2.1). |
| 3 | Suoni e musiche si usano: Creative Commons Sampling Plus 1.0, tutti di dobroide da freesound.org, come scritto nei crediti del 2010 (D 23). |
| 4 | Recensione di iPhoneItalia: titolo e collegamento, nient'altro. |
| 5 | Video incorporati con caricamento al clic, più "Apri su YouTube" in una nuova scheda; il video della presentazione del 2010 ospitato nel sito. |
| 6 | Quattro amici; 1.0 a giugno 2010 con 20 livelli, 2.0 a novembre 2010 con 40; iFlok Free gratuita con i primi 10 livelli, da citare. |
| 7 | Sblocco progressivo come nel 2010. |
| 8 | Tutti e tre i controlli: tocco, d-pad, inclinazione. |
| 9 | Versione 2010 fedele, difetti compresi; il moderno li corregge tutti (sezione 10, D 25). |
| 10 | Italiano e inglese. |
| 11 | Solo in locale finché il repo è privato; poi `iflok.itotm.org`. |
| 12 | I livelli classici si aprono nell'editor come base; la campagna del 2010 non si può modificare né sostituire. |
| 13 | Condivisione con un file archivio da scaricare e ricaricare; anche QR quando ci sta. Nessuna galleria. |
| 14 | Lupo: prima spaventa soltanto, poi, salendo di livello, mangia le pecore. Tutti gli animali compariranno nei nuovi livelli. |
| 15 | Si aggiungeranno elementi grafici nuovi; cosa e chi, più avanti. |
| 16 | Telefoni, tablet e PC, anche in orizzontale. Multigiocatore con un dispositivo a testa in rete locale, abbinamento con QR, uno ospita (sezione 4.7). |
| 17 | Mai niente online: niente classifiche né server. |
| 18 | Editor solo su PC e tablet (superata da D82: si apre anche sul telefono). |
| 19 | Sito su GitHub Pages con dominio su Cloudflare, record "solo DNS" senza proxy (D34); nessuno script di statistiche nella pagina. |
| 20 | Nome "iFlok" e repo `iflok`. |
| 21 | Grafica e suoni nel repo con Git LFS. |
| 22 | Multigiocatore solo sui livelli nuovi, cooperativo e sfida; nella sfida un recinto per giocatore, vince chi porta tutte le pecore nel suo o ne ha di più allo scadere del tempo. |
| 24 | Dispositivi per le prove: PC Linux, telefoni Android, iPad nuovo. |
| 26 | Sfida: le pecore si possono far uscire dal recinto dell'avversario e portare nel proprio. |
| 27 | iPad mini vecchio (modello e iOS sconosciuti): per ora non lo si usa né lo si supporta apposta; eventualmente una prova più avanti. |
| 28 | Il PC Linux ha la webcam. |
| 29 | Moderno con due modalità di disegno, 30 fps e massimo; versione 2010 fissa a 30 fps. |
| 30 | Sfida, parità allo scadere: pareggio. |
| 31 | Multigiocatore: stesso sistema di controllo per tutti (tocco, d-pad o inclinazione), per avere parità di condizioni; lo sceglie chi crea la partita, cioè chi mostra per primo il QR. Il multigiocatore si fa dopo tutte le altre fasi. |
| 25 | Il moderno corregge tutti i difetti della sezione 10. |
| 32 | Decorazioni a sprite subito, per usarle nell'editor: ritagliate dai livelli del 2010 (`import-decorations`, 4.2). Quelle dalla grafica mai usata restano per F5. |
| 33 | D-pad e inclinazione anche nella prova dei livelli dell'editor, subito. |
| 34 | F7 anticipata, prima di F5: repo pubblico e GitHub Pages subito. Niente proxy di Cloudflare: il numero di richieste si vede lo stesso. |
| 35 | Moderno (08/12/2026): paesaggio tutto generato dal codice, con una parte casuale; animali con i disegni del 2010, identici, a risoluzione più alta (dalle sorgenti vettoriali dell'archivio). Gli animali disegnati dal codice provati il 06/12 sono scartati. |
| 40 | Due azioni distinte sull'elemento scelto: nuovo aspetto (l'ingombro resta com'è) e nuova forma (cambia anche l'ingombro), come pulsanti accanto all'elemento. |
| 41 | Un bosco dipinto è un blocco pieno per gli animali (i tronchi vicini si fondono; superato da D47). Tre strumenti per gli alberi: latifoglie, abeti, alberi spogli con i rami attraverso cui si vede. |
| 42 | Approvato il progetto degli elementi generati (F5): elemento = tipo, gesto e due semi; ingombro ricalcolato e mai salvato; prima l'ingombro e poi il disegno; capsula come unica primitiva; griglia al caricamento; versione del generatore nel livello. |
| 38 | Fisica del moderno: collisioni che scivolano lungo la superficie, una spinta per elemento invece che per segmento, correzione dei contatti tra animali. I parametri si ritarano giocando. |
| 39 | Varchi stretti (tra 12 e 30 punti): chiusi in automatico dentro lo stesso gesto (sassi, bosco), segnalati nei controlli tra elementi diversi. Sostituita da D97: chiusi sempre. |
| 43 | Editor: per ogni tipo di elemento due strumenti, uno per l'elemento singolo (trascinando si dà la grandezza) e uno per tanti (trascinando si dipinge: bosco, sassi, fiori); i dettagli strumento per strumento sono da definire. Animali: un tocco per uno, trascinamento solo per il gregge. |
| 44 | L'editor si deve poter usare anche da iPad: niente che dipenda dalla tastiera; pulsanti delle azioni (nuovo aspetto, nuova forma, elimina e altre) accanto al riquadro dell'elemento scelto. |
| 46 | Fusione degli ingombri: una forma sola e semplice per gruppo (le prestazioni vengono prima: poche primitive), che occupa uno spazio simile a quello dei pezzi, né un segmento sottile né un inviluppo molto più grande. Rotazione di ogni elemento da una maniglia. Covoni solo singoli, fiori solo a pennello. La fusione è sostituita da D97. |
| 45 | Animali del moderno: agnello disegnato più piccolo; mucca marrone chiaro con i colori dello sprite del 2010; nelle latifoglie niente variante a punte (ci sono gli abeti). |
| 51 | Galline (10/12/2026): i disegni vettoriali originali del 2010, ritrovati nell'archivio, riesportati come gli altri animali, al posto del ridisegno. Prima (09/12/2026): ridisegnate in vettoriale, non ingrandite, ma fedeli alla gallina del 2010 (cresta grande al centro, contorno arruffato, bargigli), appena arrotondate; un disegno nuovo con ali e cresta a lobi è stato provato e scartato. Oca grigia, capra e coniglio approvati nel secondo giro. Gallo sulla stessa gallina, con la cresta grande 1,3 volte e più rossa, corpo castano e tre penne verdi larghe nella coda. |
| 54 | Inclinazione (09/12/2026): il cane sta fermo nella posizione in cui si tiene il dispositivo quando il livello parte o riprende, più un pulsante sullo schermo per rifarla durante il gioco. |
| 56 | Maiale piccolo (raggio 13), non grande come una mucca come nel disegno del 2010. |
| 92 | Gallo (10/12/2026): rifatto sul disegno vettoriale della gallina del 2010, con colori, cresta grande e tre penne verdi del gallo già approvato. |
| 93 | Maiale (10/12/2026): il disegno vettoriale del 2010 rimpicciolito al raggio 13, con contorni e codino rinforzati perché si leggano sul telefono; il maiale pezzato è lo stesso disegno con le macchie. |
| 57 | Animali nuovi: rifare gallo e oca grigia, ritoccare capra e coniglio, tenere pulcino, anatra, oca bianca, asino, maiale pezzato. |
| 58 | Accessori: tenere mulino, ponte, fienile, abbeveratoio, tronco caduto; rifare più grandi e più semplici pozzo, carro di fieno, arnie, zucche, spaventapasseri, cartello, panni stesi: sullo schermo di un telefono la grafica piccola diventa confusa. Regola per tutto il moderno: ogni elemento si deve riconoscere alla grandezza di gioco su un telefono. |
| 59 | Editor: il trascinamento che dà la grandezza di un elemento singolo dà anche la rotazione (la direzione del dito); per gli animali singoli dà la direzione in cui guardano. |
| 36 | Livelli del 2010 nel moderno (09/12/2026): una sola tavolozza, quella nuova, che comprende anche il gesto dritto del 2010; copiando un livello del 2010 la conversione è automatica 1:1 (stessa geometria, tutto "muro di pietre", poi si cambia tipo con un tocco). |
| 37 | Testata nuova della pagina iniziale: va bene così. |
| 47 | Bosco dipinto: i tronchi restano distinti, ognuno con il suo ingombro, e si fondono solo se sono molto vicini (varco sotto la soglia di saldatura, 12 punti). Per non creare trappole il generatore distanzia i tronchi in modo che ogni varco sia saldato o largo almeno quanto il passaggio. Sostituisce il "blocco pieno" di D41. |
| 48 | Siepi che si toccano: disegnate fuse in una forma sola, come fango e stagni. |
| 49 | Muri, staccionate, siepi e ruscelli: un tocco senza trascinare non fa niente; le linee si fanno solo trascinando (pezzo dritto o mano libera), si allungano ripartendo da un'estremità e si chiudono finendo sul punto di partenza. |
| 50 | Larghezza di passaggio calcolata dall'animale più grande del livello (30 punti con le sole pecore, 60 con le mucche); apertura del recinto regolabile, mai più stretta del passaggio. |
| 62 | File di arnie piegate: va bene che nei varchi l'ingombro superi il disegno fino a circa 4 punti. |
| 63 | Carro di fieno messo trascinando: le stanghe verso il dito. |
| 64 | Lupo fermo in gioco finché non se ne decide il comportamento (sostituita da D101). |
| 65 | Montone: raggio 12 in un riquadro di 32 punti, come nei dati del 2010. |
| 66 | Larghezza di passaggio per animale (09/12/2026): ogni animale ha la sua (2 × raggio + 6, arrotondata a 10: 30 per pecore, agnelli e cane, 60 per le mucche). Le capsule che chiudono varchi e sacche portano la larghezza del varco chiuso, e un animale le sente solo se il varco è più stretto del suo passaggio: in un bosco le pecore passano tra tronchi a 40 punti, le mucche no, e nessuna si incastra. Precisa D50. |
| 67 | Recinto messo trascinando: la lunghezza dà la grandezza, la direzione l'entrata; la larghezza dell'entrata si regola con una maniglia, mai sotto il passaggio. |
| 70 | Muri dei livelli del 2010 convertiti (01/01/2027): ingombro spesso come il disegno (raggio 5,3; le staccionate dei livelli di F4 2), quindi gli animali non passano più sopra le pietre e i varchi del 2010 si stringono di circa 10 punti. Chi partirebbe dentro un muro viene spostato appena fuori: succede a una pecora del livello 7, di circa 3 punti. Le copie salvate prima tengono i muri sottili (campo `thick` della linea). Precisata da D98. |
| 71 | Ponti: i corrimano stanno al livello superiore e gli animali sul ponte passano sopra la riva, come nel 2010, anche per i ponti fatti nell'editor. |
| 72 | Ogni elemento spinge gli animali una volta sola, dalla capsula più vicina, entro 50 punti come i muri del 2010; da ritarare giocando. |
| 73 | Conversione: il cibo vicino a un ostacolo tondo diventa un covone solido con il cibo; il resto un covone non solido. |
| 74 | Conversione delle decorazioni di F4: un albero singolo diventa un albero, con il tronco come ostacolo; i gruppi di alberi si tolgono; gli abbeveratoi restano abbeveratoi; le "scatole" di sassi diventano anelli di muro di pietre. |
| 75 | Mulini fino a raggio 80 (31/12/2026): la copia del livello 40 ha di nuovo il suo mulino, con la base identica a quella del 2010. |
| 76 | Un varco che ha già un altro pezzo in mezzo non prende una capsula di chiusura sua (sul livello di prova da 419 a 238 capsule). |
| 77 | Galline, pulcino e coniglio hanno un passaggio di 20 punti e passano in varchi da 20 a 30 punti che fermano le pecore. |
| 78 | Un livello aperto da un link diventa una copia nuova, come in F4. |
| 79 | Livelli del 2010 convertiti: si accettano gli avvisi che vengono dai dati originali. La pecora "irraggiungibile" del livello 7 era un falso allarme della griglia dei controlli, corretto il 01/01/2027. |
| 80 | `scenery.ts` tolto (31/12/2026). |
| 81 | Immagini delle decorazioni di F4 tolte (31/12/2026), con lo script che le produceva; `decorations.json` resta. |
| 82 | L'editor si apre anche sul telefono. |
| 83 | La prova del moderno è a schermo intero e orizzontale (31/12/2026). |
| 84 | Editor: strumento per l'osso (bonus), fatto il 31/12/2026: un tocco mette i 5 punti, trascinando si sceglie la distanza, poi ogni punto si sposta da solo con Seleziona; Duplica ed Elimina valgono per l'osso intero. Fino a 8 ossi per livello (nel 2010 al massimo 3). |
| 85 | Animali in acqua: un velo azzurro sul corpo fa capire che è sott'acqua (31/12/2026). |
| 86 | Recinti delle copie del 2010 senza staccionata: anello rosso tratteggiato. |
| 87 | Nuovo aspetto e nuova forma: niente fantasma dell'ingombro di prima e niente misura dello scostamento, per tenere l'editor semplice (31/12/2026). |
| 88 | Controlli: gli avvisi uguali si raggruppano (31/12/2026). |
| 89 | Ponte: chi passa sotto si disegna sotto l'impalcato (31/12/2026). |
| 90 | Pulsante "Mantello" per le mucche: resta. |
| 91 | L'editor si carica solo quando si apre (31/12/2026). |
| 96 | Nuovo livello (09/12/2026): si parte da un prato vuoto e si sceglie la grandezza (uno schermo 320×480 come nel 2010, due schermi in altezza o in larghezza, quattro schermi, grande 1280×1440, o su misura da 320×480 a 2048×2048); a scelta si parte con recinto, cinque pecore e cane al centro. La grandezza si cambia anche dopo, dal pannello Livello. |
| 94 | Il moderno corregge tutti i difetti del 2010 tranne A6 (31/12/2026): il cane resta sotto il dito, perché si vede meno ma il controllo è più preciso. |
| 95 | Nuovo aspetto dell'editor (31/12/2026), scelto su un mock provabile tra scaffale, cassetta in basso, barra rapida con catalogo e ruota: **scaffale** a sinistra con sei categorie (Gioco, Animali, Natura, Acqua, Ostacoli, Fattoria) e i disegni su carte con il nome, livello accanto; disegni medi, stile prato, angoli di 8 punti, contorni sottili, nessuna ombra nei comandi; pulsante Uno/Tanti; pulsanti accanto alla selezione. |
| 97 | Varchi stretti (01/01/2027): eliminati. Un varco più stretto del passaggio di un animale (D66) è chiuso per quell'animale, tra qualsiasi pezzo: stesso gesto, elementi diversi, copie del 2010, bordo del prato. Tra due sassi la chiusura è una capsula sottile nel punto più stretto e i sassi tengono la loro forma; accanto a un muro un corridoio è chiuso alle due bocche, così nessuno entra in un vicolo cieco. Con il bordo vale la misura esatta (2 × raggio + 6, senza arrotondamento), perché la via verso un osso del livello 9 è larga 28,7 punti. Resta segnalata solo l'entrata di un recinto troppo stretta. |
| 98 | Muri di pietre (01/01/2027): hanno una larghezza (da 8 a 40 punti, 22 se non si sceglie), angoli squadrati e pietre grigie come nel 2010; i muri che si toccano hanno un contorno solo e le pietre passano da uno all'altro. Nelle copie del 2010 le due facce di un muro largo diventano un muro solo con la sua larghezza. I muri salvati prima restano sottili e si allargano con il pulsante Larghezza. |
| 99 | Da portare nel recinto (01/01/2027): ogni animale tranne il lupo ha la sua scelta; negli animali nuovi è attiva solo per le pecore. Si vince quando sono dentro tutti quelli scelti. Un recinto accoglie qualsiasi animale: recinti per una sola specie sono un passo possibile più avanti. Nei livelli salvati prima vale la regola di allora (tutti tranne mucche, tori e lupi). |
| 100 | Carattere degli animali nuovi (01/01/2027): partono tutti dalla pecora, con fattori per velocità, gregge, paura del cane, irrequietezza e voglia di cibo (`animals.ts`). Anatre e oche attraversano gli stagni a nuoto, i maiali non rallentano nel fango. |
| 101 | Lupo (01/01/2027, attua D14): dorme per i primi 5 secondi, poi gira e punta l'animale più vicino entro 300 punti; il cane entro 150 lo mette in fuga; dai recinti sta lontano. Di solito spaventa soltanto; da **affamato** (scelta per ogni lupo) raggiunge un animale con un balzo e lo mangia, poi riposa 8 secondi. Il livello è perso quando gli animali mangiati superano un quarto di quelli da portare nel recinto. Non tocca mucche, tori e asini. |
| 102 | Campagna moderna (01/01/2027): 40 livelli, in ordine di difficoltà, dimensione e varietà; ogni livello aggiunge una cosa nuova o ne mescola di note. I primi 20 sono aperti, come nel 2010; vincere un livello apre il seguente, anche nelle difficoltà più facili (B6). La prima vittoria è un record (B5). |
| 103 | Oro solo senza perdite: se un lupo ha mangiato anche un solo animale, la medaglia al massimo è d'argento. |
| 104 | Tempi dell'oro (01/01/2027): dal tempo mediano del cane simulato, mai più larghi in una difficoltà più alta: due volte e mezza il suo tempo fino a 40 secondi, poi 0,9 secondi per ogni secondo in più. Nei livelli del 2010 giocati dallo stesso cane il rapporto è circa 2,5 in quelli brevi e circa 1,5 in quelli lunghi, dove il cane perde tempo a tornare indietro. Nessuno ha ancora giocato i livelli a mano. Da ritoccare dopo averlo fatto. |
| 105 | La versione 2 dei generatori è congelata: i livelli pubblicati e i loro record dipendono dai suoi ingombri. |

## 9. Domande aperte

**D55.** Barra di stato nell'app installata su iPhone e iPad (09/12/2026): da provare su un dispositivo vero dopo aver rimesso l'icona, insieme all'inclinazione. Se resta una sfumatura sulla cima del gioco, il campo va abbassato di un margine fisso (altri progetti usano 12-40 px).

## 10. Difetti del gioco del 2010

Analisi del codice originale (`progetto/iFlok/` dell'archivio) e dei 40 livelli, del 29/11/2026, verificata leggendo il codice e simulando con il motore (che riproduce l'originale). La versione 2010 li conserva tutti; il moderno li corregge tutti tranne A6 (D94). Gravità: ●●● alta, ●● media, ● bassa.

### A. Simulazione

| # | Difetto | Dove | Gravità | Correzione nel moderno |
|---|---|---|---|---|
| A1 | **Il recinto è una trappola**: nella fascia interna del cerchio la pecora è spinta verso il centro (−100000 in facile, −1000 normale, −500 difficile), legata al cerchio e non allo steccato. Una pecora entrata per caso non esce più; in simulazione, col cane che gira dentro per 10 s, in facile non esce nessuna. È la causa di C1. | `Sheep.m:190-206`, tabella `ObjectiveType` | ●●● | spinta debole o solo verso l'apertura, uscita possibile se il cane spinge |
| A2 | **Pecore che girano in tondo**: `PseudoGaussian` somma `ceil(sigma)` numeri casuali ma divide per `sigma`; con `sigma` = 3 ±10%, circa metà degli animali fa 4 estrazioni e la media non è più 0. Da soli girano sempre nello stesso verso (5-7 giri in 30 s contro meno di 2). | `MathUtils.m:37-45` | ●● | numero intero di estrazioni o gaussiana vera |
| A3 | **Collisioni "tutto o niente"**: se la mossa tocca qualcosa l'animale resta fermo e gira. Pecore incastrate negli angoli acuti e contro le mucche (fino a 6,5 s di fila; livelli 34, 37, 40), il cane si ferma di colpo contro una pecora. | `Level.m:528-651`, `Sheep.m:351-367` | ●● | scivolamento lungo la superficie |
| A4 | **Pecore e mucche si ignorano**: la mucca ha raggio di repulsione 0, quindi nessuno evita l'altro e si incastrano. | `Sheep.m:118-137`, parametri di Mucca1 | ●● | raggio di repulsione per la mucca |
| A5 | **Il cane fermo scivola via dai muri**: senza tocco si azzera solo l'input, le spinte di muri e sassi restano (fino a 4 px per asse): sotto ~21 px da un muro non si può tenere il cane fermo a chiudere un varco. | `Dog.m:63-101` | ● | spinta solo quando il cane si muove, o collisione vera |
| A6 | **Il dito copre il cane**: il cane va esattamente sotto il dito; lo spostamento di 40 px era commentato. | `Level.m:427-437` | ●● | bersaglio un po' sopra il dito, o joystick virtuale |
| A7 | Forza del cibo infinita al contatto: `SatMin(0, …)` non limita niente (manca `SatMinDelta`). In pratica nessun NaN nelle simulazioni. | `Sheep.m:173-188` | ● | `SatMinDelta` come per gli ostacoli |
| A8 | Minori: `NearFlockEffectDistance`, `WolfMultiplier`, `DangerMultiplier` caricati ma mai usati; con due fanghi sovrapposti conta solo il primo; la spinta lontano dalla foce del ruscello agisce solo nel fango (forse voluto). | `Sheep.m:255, 273-293` | ● | da rivedere con i nuovi attori |

Confermato il 07/12/2026 con livelli costruiti apposta (nelle 360 partite casuali del 29/11 non era mai successo): la collisione guarda solo il punto d'arrivo, quindi nella corrente forte (27 px per passo) il cane attraversa un muro sottile in 9 prove su 20, e puntando un varco più stretto di lui (16-19 px contro 20 di diametro) lo passa in 3-11 prove su 20. Correzione nel moderno: controllo lungo il percorso, o passi divisi, quando il passo è più lungo del raggio.

Nel moderno (`packages/engine/src/modern/world.ts`, 31/12/2026) A1-A5 e A7 sono corretti; A6 resta apposta. Misure prima e dopo: giri netti da soli in 30 s da 2,78 a 0,51; cane fermo vicino a un muro spostato di 10-16 punti, ora 0; con il cane 10 s nel recinto escono circa 70 pecore su 75, prima 23/37/39 (facile/normale/difficile), e lasciate in pace ne restano 70-74; blocco più lungo nei livelli 34/37/40 da 1,5/2,0/1,2 s a 0,6/1,0/0,7 s; il cane non attraversa più i muri (0 su 60).

### B. Regole

| # | Difetto | Dove | Gravità | Correzione |
|---|---|---|---|---|
| B1 | Tempo in secondi reali, simulazione a fotogrammi: su un telefono lento (sotto 30 fps nei livelli grandi) gli animali rallentano e il tempo no. | `MainView.m:492`, `GlView.m:590`, `Bonus.m:586` | ●● (2010) | già corretto nel porting: tempo in passi |
| B2 | Ogni pausa costa 0,5 s: l'orologio riparte prima dell'animazione di ripresa. | `GlView.m:29, 1026-1048` | ● | già corretto nel porting |
| B3 | L'osso scade anche durante la pausa. | `Bonus.m:605-611` | ● | già corretto nel porting |
| B4 | **Osso difficile da prendere**: `distanza² <= r² + 25` mescola un quadrato con una lunghezza: il cane deve arrivare a 11 px dal centro di uno sprite di 32×32, e correndo a 15 px per passo può passargli accanto. | `Dog.m:209-220` | ●● | `(r + raggio dell'osso)²` |
| B5 | La prima vittoria non mostra mai "nuovo record" (`Min(Time)` su tabella vuota = 0). | `SavesDatabase.m:168-180`, `GlView.m:924-927` | ● | senza record precedente, è un record |
| B6 | Sblocco separato per difficoltà: finire un livello in difficile non lo sblocca in facile; "all unlocked" compare a ogni vittoria del 40. Più scelta discutibile che errore. | `GlView.m:932-935, 1114` | ● | lo sblocco vale anche per le difficoltà più facili |
| B7 | Tempo scaduto e vittoria nello stesso fotogramma: vince la sconfitta. | `GlView.m:361-376` | trascurabile | prima il controllo dei recinti |

B1-B3 nel porting sono già diversi dall'originale, per scelta (tempo contato in passi, 4.1): la versione 2010 web è fedele nella simulazione, non nei difetti dovuti all'hardware.

Nel moderno B4 e B7 sono corretti (31/12/2026); B5 e B6 con la campagna moderna (01/01/2027, D102).

### C. Livelli

| # | Difetto | Gravità | Correzione |
|---|---|---|---|
| C1 | **Livelli vinti aspettando** (cane fermo, 30 partite per difficoltà): livello 1 in 1/9/11 partite su 30 (facile/normale/difficile, ~10 s), livello 2 in 26/19/19 (~13-18 s), livello 10 in 2/0/0, livello 25 in 1/0/0. Nei livelli 1-2 succede più spesso in difficile, perché le pecore si muovono di più. | ●●● per 1-2 | A1 corretto e pecore più lontane dal recinto |
| C2 | **Tempi dell'oro incoerenti** con la difficoltà: livello 3 6/5/6 s, 14 57/50/68, 19 49/61/44, 20 74/91/85, 34 122/152/151, 36 140/128/151; in alcuni livelli la medaglia è più facile in difficile che in normale. Nei livelli 1-2 l'oro è 3-4 s e il limite resta ai minimi di 60/45/30 s. | ● | tempi ricalcolati giocando, con i replay |
| C3 | Osso dentro il recinto nei livelli 9, 38, 39 (2 punti) e 40 (2 punti): per prenderlo il cane entra e può far uscire le pecore. | ● | punti fuori dal recinto |
| C4 | Livello 10: una pecora nasce 1 px fuori dal bordo destro (riportata dentro al primo passo). | trascurabile | — |
| C5 | Livello 21: un ostacolo lineare di lunghezza zero in (799, 102). Nel calcolo della spinta diventa una fascia verticale senza fine con una spinta enorme per chi ci passa. | ● | nessun segmento di lunghezza zero (i controlli dell'editor lo segnalano già) |

C1-C5 riguardano i dati dei livelli e si correggono nei livelli della nuova campagna: le copie 1:1 del 2010 (D36) li conservano. Con il motore corretto le partite vinte aspettando, su 30, passano nel livello 1 da 1/11/12 a 0/0/1; il livello 2 si vince ancora aspettando (20/27/30), perché le pecore partono troppo vicine al recinto.

Nella campagna moderna (01/01/2027) C1, C2 e C3 sono corretti: aspettando si vincono, per caso, 1 partita su 130 nei 13 livelli più piccoli, i tempi dell'oro non crescono mai con la difficoltà e nessun osso passa da un recinto.

Controllati senza problemi: nessun animale nasce dentro muri, sassi o recinti; tutte le pecore e tutti i punti dell'osso sono raggiungibili dal cane e collegati al recinto; nessuna pecora viene contata "nel recinto" da dietro lo steccato.

### D. Differenze del porting

Confronto riga per riga di `world.ts` e `math.ts` con `Level.m`, `Sheep.m`, `Dog.m`, `Bonus.m`, `MathUtils.m` e `MedalType.c`: formule, ordine dei calcoli e stranezze sono uguali, nessun errore di porting nel motore. Differenze volute: tempo in passi (B1-B3), numeri casuali con seme (sfc32 al posto di `arc4random`, stesso ordine di estrazione). Da tastiera le frecce danno lo stesso movimento attraverso il controllo scelto (con il tocco, un dito a 60 punti dal cane). Inclinazione: nel 2010 il cane sta fermo con il telefono in piano; qui sta fermo nella posizione in cui si tiene il dispositivo quando il livello parte o riprende dalla pausa, e un pulsante sullo schermo la rifà durante il gioco (D54), perché un tablet non si gioca in piano. Con il dispositivo in piano i valori sono gli stessi.

Script delle verifiche: fuori dal repo, nella cartella di lavoro del 29/11/2026.
