# iFlok per il web: piano di sviluppo

Stato: bozza del 28 novembre 2026. Le domande aperte sono alla fine (sezione 8), numerate: si possono rispondere tutte insieme ("1a, 2 sì, 3b…"). Nel testo i punti che dipendono da una risposta sono segnati con **[D n]**.

## 1. Obiettivo

Un sito che gira tutto nel browser, senza server e senza account, con quattro parti:

1. **Presentazione** del progetto del 2010: storia, schermate, recensione, video.
2. **iFlok 2010**: la versione 2.0 per iPhone, giocabile com'era, installabile sul telefono come app (PWA) e utilizzabile offline.
3. **Editor dei livelli** nel browser, con prova immediata, salvataggio, esportazione e condivisione.
4. **iFlok moderno**: livelli più grandi, la grafica mai usata (lupo, galline, toro, animali sott'acqua…), e i livelli fatti con l'editor.

Principi, presi da paintarena:

- stesse tecnologie: monorepo pnpm, TypeScript 7, motore in TypeScript puro senza dipendenze, sito in Svelte 5 + Tailwind CSS 4 + Vite 8, test con `node --test`, pubblicazione statica (GitHub Pages quando il repo sarà pubblico);
- niente che lasci il dispositivo: progressi e livelli in localStorage/IndexedDB, condivisione con file e link; nessun tracciamento;
- licenza del codice GNU GPL 3 o successiva; grafica e suoni con una licenza da decidere **[D 1, D 3]**;
- interfaccia in italiano e inglese **[D 10]**.

## 2. Cosa c'è nell'archivio (analisi)

Fonte: il repository `iflok-archivio` (copia completa di sorgenti, grafica e versioni storiche).

### 2.1 Il gioco del 2010

- **App iOS** in Objective-C, OpenGL ES 1.1 e SQLite. Schermo logico 320×480 punti (grafica normale e @2x per il Retina), un passo di simulazione a ogni fotogramma, 30 fotogrammi al secondo.
- **Simulazione** (`Level.m`, `Sheep.m`, `Dog.m`, `MathUtils.m`): ogni pecora somma delle "forze" con leggi del tipo `k / d^n`: fuga dal cane, attrazione e distanza dal gregge (vicino e lontano), ostacoli lineari e circolari, bordi, cibo, richiamo verso il centro del recinto, ruscelli che trascinano ("slider"), fango che rallenta, ponti che fanno passare sopra o sotto (`gate` e livello "upper"), più rumore casuale e inerzia. Le collisioni rifiutano la mossa e la pecora gira. Ogni animale ha circa 25 parametri, variati del ±10% a caso per ciascun individuo, con valori diversi per facile, normale e difficile.
- **Livelli**: 40, nel database `iFlok.db`. La grafica di ogni livello è disegnata a mano in due immagini (sfondo e "top", cioè quello che sta sopra gli animali, come le chiome degli alberi); la geometria invisibile (segmenti, cerchi, fango, ruscelli, recinti) sta nel database. Dimensioni da 320×480 a 1024×1024 punti.
- **Regole**: tempo limite = tempo dell'oro × 4/3/2 (minimo 60/45/30 s); medaglie oro/argento/bronzo in base al rapporto con il tempo dell'oro; record e livelli sbloccati per difficoltà; bonus "osso" che dopo 30 s può comparire in uno di 5 punti per 15 s e aggiunge 60 s.
- **Controlli**: tocco (il cane corre verso il dito), d-pad sullo schermo, accelerometro.
- **Animali nel database**: pecora, pecora nera, agnello, montone, tre mucche, toro. Agnello e montone hanno i parametri ma non compaiono in nessun livello; due mucche e il toro non hanno nemmeno i parametri: mai usati. Le mucche usate sono "ostacoli mobili": si muovono come le pecore ma non vanno portate nel recinto.
- **Editor .NET** (C#, Castle ActiveRecord, NHibernate, Tao.OpenGl): carica le immagini del livello, ci si disegnano sopra gli elementi, simulatore integrato. È il modello per l'editor web.

### 2.2 Materiale non usato (per il moderno)

- Animali: **lupo** (con versione sott'acqua e livelli separati corpo/testa/ombra), galline (due tipi), toro, agnello, montone, mucche marrone chiaro/scuro, versioni sott'acqua di tutti; il parametro `WolfMultiplier` era già previsto nel comportamento delle pecore.
- Paesaggio a componenti: alberi, massi, recinti, fiori, covoni, fieno, muretti, ponticello, fienile da 3 distanze × 5 angolazioni, mulino animato, "discesa", texture di sfondo, modelli 3D (3ds Max) degli alberi.
- Menu e schermate alternative, splash screen, presentazione del progetto (PowerPoint e PDF), storyboard.
- Idee dalla roadmap del 2010: oche e galline in un livello "cortile", cane grande, multitouch "multicane", pioggia (fatta solo nell'editor .NET), livelli fino a 100.

### 2.3 Presentazione

- Recensione: "iFlok – La recensione completa di iPhoneItalia", https://www.iphoneitalia.com/?p=121025 (il sito blocca la lettura automatica: serve il testo **[D 4]**).
- Video: Vimeo 17757564 (dal sito del 2010), canale YouTube `iflokapp` con i video `LiFkW43F0GQ` e `b1hXuGhnxJc` **[D 5]**.
- App Store: id 376703601 (iFlok) e 407726892 (probabilmente iFlok Free) **[D 6]**.
- Sito del 2010 (`Sito/SitoDefinitivo_1.0`): schermate, intestazione, icone.
- Traccia della presentazione: motivazioni, scelte tecniche, tempi ("app pubblicata entro 3 mesi; in realtà: 1 anno e mezzo").

## 3. Cosa è già fatto (28/11/2026)

- Monorepo `iflok` con la struttura di paintarena e licenza GPL 3.
- `packages/engine`: porting fedele della simulazione (`world.ts`, `math.ts`), formato dei livelli (`level.ts`), numeri casuali con seme (stessa partita a parità di seme e di input).
- `scripts/import-classic.ts`: converte `iFlok.db` in `packages/engine/levels/classic.json` (40 livelli, valori invariati) e copia immagini e suoni (MP3) in `apps/web/public/classic/`. Le immagini e i suoni non sono nel repo finché la licenza non è decisa **[D 21]**: si rigenerano dall'archivio.
- Test: i 40 livelli si caricano su tutte le difficoltà, determinismo, nessun animale fuori dal campo o con coordinate non valide, scadenza del tempo, fuga delle pecore dal cane, medaglie.
- Prototipo del sito: pagina di presentazione (bozza), scelta del livello con difficoltà, record e medaglie, gioco completo su canvas (tocco, mouse, tastiera), suoni e musica, pausa, schermate di fine, manifest per l'installazione.

## 4. Architettura

### 4.1 Motore (`packages/engine`)

- Simulazione a passi fissi di 1/30 s; il disegno segue il refresh dello schermo. Il tempo di gioco si conta in passi, non in tempo reale: niente sorprese se il telefono rallenta, e le partite sono riproducibili.
- Modalità **classica** bloccata: stessi calcoli dell'originale, anche dove sono strani, per avere lo stesso comportamento delle pecore **[D 9]**.
- Modalità **moderna** come estensione: nuovi attori e regole attivati dal formato di livello v2, senza toccare il comportamento classico.
- Partite registrabili: seme + input per passo → replay, "fantasma" del record, verifica di un record condiviso.

### 4.2 Formato dei livelli

- Un file JSON (`.iflok`), con catalogo dei tipi e lista di livelli ("pacchetto"); v1 = classico (già fatto), v2 = moderno.
- v2: niente immagini disegnate a mano; il livello è composto da terreno (tessere o riempimenti), decorazioni (sprite dal catalogo, con ombra automatica), elementi di gioco (recinti, ostacoli, fango, acqua, ponti, cibo, bonus), animali. Gli ostacoli possono essere legati alle decorazioni (un masso porta con sé il suo cerchio di collisione), così nell'editor si piazza un masso e basta.
- Validazione con messaggi chiari (in it/en) al caricamento e nell'editor.
- I livelli classici si possono aprire nell'editor come base da modificare **[D 12]**.

### 4.3 Sito (`apps/web`)

- Svelte 5, Tailwind 4, rotte con `#` come paintarena: `#home`, `#classic`, `#editor`, `#modern`, `#play/<livello condiviso>`.
- Disegno su Canvas 2D; WebGL solo se i livelli grandi del moderno lo richiedono (da misurare).
- Audio con Web Audio (sbloccato al primo tocco, obbligatorio su iOS).
- Salvataggi: localStorage per impostazioni e progressi, IndexedDB per i livelli dell'utente.

### 4.4 App installabile (PWA)

- Manifest (fatto), service worker con precache del gioco 2010 (codice + grafica + suoni, obiettivo < 10 MB dopo l'ottimizzazione), cache a richiesta per il moderno, avviso quando c'è una versione nuova.
- Android/desktop: pulsante "Installa" (evento `beforeinstallprompt`); iOS: istruzioni "Condividi → Aggiungi alla schermata Home".
- Durante il gioco: schermo intero, niente scroll/zoom del browser, schermo sempre acceso (Wake Lock), pausa automatica quando l'app va in background.
- Verticale per il 2010 (con bande ai lati sugli schermi più larghi), anche orizzontale per il moderno **[D 16]**.

### 4.5 Grafica e suoni

- `import-classic` (fatto) per il 2010; da aggiungere: ritaglio delle immagini dei livelli (oggi sono texture quadrate a potenza di 2, con spazio vuoto), conversione in WebP con PNG di riserva, atlante degli sprite.
- `import-modern` (da fare): prende i componenti da `grafica/` dell'archivio, li ritaglia e scala (1x/2x), genera il catalogo v2.
- Suoni in MP3 (compatibili ovunque); per il moderno eventualmente Opus con MP3 di riserva.

### 4.6 Condivisione senza server

- Esporta/importa file `.iflok` (anche trascinandolo sulla pagina).
- Link con il livello dentro: JSON compresso (deflate) in base64url dopo `#play/`; la parte dopo `#` non arriva mai al server. Un livello v2 normale sta in pochi KB.
- Sul telefono: condivisione nativa (Web Share API) di link o file; QR code per passare un livello da PC a telefono.
- Record condivisibili come link (livello + replay): chi lo apre vede il fantasma e può verificarne il tempo **[D 17]**.
- Galleria opzionale: un repository di livelli (JSON statici) con proposte via pull request **[D 13]**.

## 5. Fasi

Ogni fase finisce con test verdi, sito pubblicabile e questo piano aggiornato.

### F0. Fondamenta (in gran parte fatto)
- [x] monorepo, motore, import, test, prototipo
- [ ] workflow CI (typecheck, test, build) come in paintarena
- [ ] confronto visivo con il gioco originale (video del 2010, schermate) per verificare la fedeltà: velocità di cane e pecore, comportamento del gregge, orientamento degli sprite

### F1. iFlok 2010 completo
- menu originali: titolo, play/choose/how to/credits, scelta livello a gruppi di 5 con i cartelli disegnati, facile/normale/difficile, schermate di pausa, successo e fallimento con i timbri, "all unlocked", aiuto in 3 pagine, crediti **[D 2]**
- controlli: tocco (fatto), d-pad, inclinazione del telefono (su iOS richiede un permesso) **[D 8]**
- sblocco dei livelli **[D 7]**, record, medaglie, ultima partita, impostazioni audio e controllo
- ottimizzazione di immagini e suoni, prova su telefoni vecchi
- testi in italiano e inglese

### F2. App installabile e offline
- service worker, installazione, aggiornamenti, icone "maskable", schermata di avvio
- prova su Android (Chrome) e iPhone (Safari), anche senza rete

### F3. Pagina di presentazione
- storia e cronologia (2009-2010), chi ha fatto cosa **[D 2, D 6]**
- schermate, recensione **[D 4]**, video caricato solo al clic o ospitato nel sito **[D 5]**
- tecnica: come funziona il gregge (con una piccola demo interattiva delle forze, sullo stile dei diagrammi del manuale di paintarena)
- collegamenti a gioco, editor, moderno e sorgenti

### F4. Editor dei livelli
- canvas con zoom e spostamento, griglia e aggancio, annulla/ripeti
- strumenti: recinto, ostacolo (spezzata) e cerchio, fango (anche "sott'acqua"), ruscello con direzione e forza, ponte, cibo, bonus (5 punti), animali (tipo per tipo), cane, decorazioni (v2) o immagine di sfondo (v1)
- dimensioni del livello, tempo dell'oro misurato giocando, prova immediata con lo stesso motore, anche per difficoltà
- controlli di validità (recinto raggiungibile, animali dentro il campo, almeno un cane…)
- salvataggio nel browser, esportazione e importazione, link di condivisione
- versione per telefono **[D 18]**

### F5. iFlok moderno
- livelli composti da componenti (formato v2), ombre automatiche, livelli grandi con zoom (anche con due dita) e mappa
- nuovi attori **[D 14]**: lupo, galline, toro, agnello, montone; più cani **[D 16]**
- pioggia e altri effetti, acqua animata
- nuova campagna di livelli + livelli dell'utente + livelli condivisi
- replay e fantasma del record
- grafica nuova dove manca qualcosa **[D 15]**

### F6. Condivisione
- link, file, Web Share, QR, galleria **[D 13]**

### F7. Pubblicazione
- repo pubblico, README in inglese e italiano, crediti e licenze di grafica e suoni, pubblicazione su GitHub Pages o dominio **[D 11]**

## 6. Rischi

- **Diritti su grafica, musica e suoni.** Il codice è nostro; la grafica è dei due grafici del progetto; per alcuni suoni la fonte è incerta (alcuni da freesound.org con licenza Sampling+, che non è libera nel senso della GPL). Senza chiarimenti, nel repo pubblico vanno sostituiti **[D 1, D 3]**.
- **iOS**: audio solo dopo un tocco, permesso per l'inclinazione, PWA con limiti (spazio, niente prompt di installazione).
- **Prestazioni**: livelli grandi con molti animali su telefoni vecchi (il calcolo è quadratico nel numero di animali: va bene fino a qualche centinaio).
- **Fedeltà**: senza un iPhone dell'epoca il confronto si fa sui video e sulle schermate.

## 7. Prossimi passi proposti

1. Risposte alle domande della sezione 8.
2. F0: CI e confronto con i video del 2010.
3. F1 e F2 insieme: il gioco 2010 completo e installabile è la prima cosa da far provare.
4. F3 in parallelo appena ci sono testi e crediti.
5. F4 e F5 dopo, perché condividono il formato v2.

## 8. Domande

1. **Grafica**: i due grafici del progetto sono d'accordo a pubblicarla? Con quale licenza: a) CC BY-SA 4.0, b) CC BY 4.0, c) GPL 3 come il codice, d) visibile nel sito ma non riutilizzabile?
2. **Crediti**: quali nomi mettere (nome e cognome, soprannome, link) e chi ha fatto cosa (codice, grafica, musica, livelli, test)?
3. **Musica e suoni**: sai da dove vengono le musiche (`back1`-`back5`, `menu`) e i versi degli animali? Se non è certo: a) li sostituisco con suoni CC0, b) li tengo solo finché il repo è privato, c) li chiedi tu agli autori.
4. **Recensione di iPhoneItalia**: il sito blocca la lettura automatica. Mi incolli il testo, o basta riassunto + link? Ci sono altre recensioni o articoli da citare?
5. **Video**: il Vimeo 17757564 è quello giusto? a) incorporato con caricamento al clic (come nella bozza), b) ospitato nel sito, se hai il file originale (nell'archivio c'è `iFLok presentazione.mov`: è lo stesso?), c) solo link. Uso anche i video YouTube?
6. **Storia**: sono giusti "tre amici", "1.0 a giugno 2010 con 20 livelli", "2.0 a novembre 2010 con 40"? Cosa conteneva iFlok Free, e va citata?
7. **Sblocco dei livelli** nel 2010: a) progressivo come allora, b) tutti sbloccati, c) progressivo con l'opzione "sblocca tutti".
8. **Controlli** del 2010: tutti e tre (tocco, d-pad, inclinazione) o solo tocco + tastiera?
9. **Fedeltà**: identico all'originale anche nei difetti (es. i livelli 1-2 si possono vincere aspettando) o sono ammesse piccole correzioni?
10. **Lingue**: italiano e inglese; altre (es. ceco)?
11. **Pubblicazione**: finché il repo è privato a) solo in locale, b) su un sottodominio tuo con accesso protetto, c) niente fino a quando diventa pubblico. Dopo: GitHub Pages (`itotm.github.io/iflok`) o un dominio (il vecchio iflokapp.com, se è libero)?
12. **Editor e livelli classici**: i livelli del 2010 si possono aprire nell'editor come base da modificare?
13. **Galleria di livelli**: basta condividere file e link, o vuoi anche una galleria curata (livelli in un repository, proposte via pull request)?
14. **Nuovi attori del moderno**: il lupo a) mangia le pecore (se ne perdi troppe il livello è perso), b) le spaventa soltanto e il cane lo mette in fuga; e quali altri: galline (veloci e imprevedibili), toro (carica il cane), agnello (segue la madre), montone?
15. **Grafica nuova**: per il moderno si usa solo il materiale esistente, o si può aggiungere grafica nuova dove manca (terreno, acqua animata, nuovi elementi)? Se sì, chi la disegna?
16. **Moderno**: anche in orizzontale e a tutto schermo su PC? Più cani con il multitouch, o due giocatori sullo stesso dispositivo?
17. **Record**: senza server restano sul dispositivo e si condividono come link con il replay. Va bene così, o in futuro vuoi una classifica online (servirebbe un server)?
18. **Editor sul telefono**: completo anche sullo smartphone, o sul telefono basta giocare e condividere (editor su tablet e PC)?
19. **Statistiche di visita**: nessuna, come in paintarena? Il contatore del sito 2010 non lo rimetterei.
20. **Nome**: "iFlok" e repo `iflok` vanno bene? Serve un sottotitolo?
21. **Grafica e suoni nel repo**: a) li committo (con Git LFS), b) continuo a generarli dall'archivio con lo script finché la licenza non è decisa.
