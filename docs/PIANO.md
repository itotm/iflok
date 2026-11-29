# iFlok per il web: piano di sviluppo

Stato: 29 novembre 2026. Le decisioni prese sono nella sezione 8 (numerate **D n** come le domande), le domande ancora aperte nella sezione 9. Nel testo i punti che dipendono da una risposta sono segnati con **[D n]**.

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

## 4. Architettura

### 4.1 Motore (`packages/engine`)

- Simulazione a passi fissi di 1/30 s; il disegno segue il refresh dello schermo. Il tempo di gioco si conta in passi, non in tempo reale: niente sorprese se il telefono rallenta, e le partite sono riproducibili.
- Modalità **classica** bloccata: stessi calcoli dell'originale, anche dove sono strani o sbagliati (sezione 10), per avere lo stesso comportamento delle pecore.
- Modalità **moderna** come estensione: nuovi attori, regole e correzioni dei difetti attivati dal formato di livello v2, senza toccare il comportamento classico.
- Partite registrabili: seme + input per passo → replay e "fantasma" del record.
- **Matematica deterministica** (`detmath.ts`, fatto): `sin`, `cos`, `atan2`, `log`, `exp` e `pow` scritti in TypeScript con sole operazioni aritmetiche. Lo standard JavaScript non obbliga `Math.sin`, `Math.atan2`, `Math.pow`… a dare lo stesso risultato su tutti i browser, e infatti non lo danno: su JavaScriptCore (il motore di Safari) `Math.sin` differisce da V8 (Chrome) in circa il 3% dei casi e `Math.atan2` nel 17%, sempre nell'ultima cifra, e su una partita la differenza cresce fino a cambiare il percorso del gregge. Le funzioni sono il porting di fdlibm, la stessa libreria che usa V8: su Chrome danno gli stessi valori di `Math.*` al bit. `pow` moltiplica per gli esponenti interi e usa `exp(n·log x)` per quelli frazionari (gli esponenti classici variati del ±10% per animale), entro 4·10⁻¹⁵ da `Math.pow`. Verifica: un'impronta di 40 livelli × 3 difficoltà × 600 passi è identica su Node e su Bun (JavaScriptCore), mentre con `Math.*` era diversa; il test `detmath.test.ts` blocca quell'impronta, così la modalità classica non può cambiare senza accorgersene. Costo: la simulazione usa `sincos` (una sola riduzione dell'angolo per seno e coseno) e `powLog` (un solo logaritmo per i due esponenti del gregge) ed è circa il 20% più lenta che con `Math.*`, circa 15 µs per passo di un livello classico contro i 33 ms disponibili. Per la fedeltà non cambia nulla di visibile: l'originale lavorava su un altro processore con un'altra libreria matematica, quindi non era comunque riproducibile al bit.

### 4.2 Formato dei livelli

- JSON con catalogo dei tipi e lista di livelli ("pacchetto"); v1 = classico (già fatto), v2 = moderno.
- v2: niente immagini disegnate a mano; il livello è composto da terreno (tessere o riempimenti), decorazioni (sprite dal catalogo, con ombra automatica), elementi di gioco (recinti, ostacoli, fango, acqua, ponti, cibo, bonus), animali. Gli ostacoli possono essere legati alle decorazioni (un masso porta con sé il suo cerchio di collisione), così nell'editor si piazza un masso e basta.
- Validazione con messaggi chiari (in it/en) al caricamento e nell'editor.
- I livelli classici si aprono nell'editor come base: si modifica sempre una copia, la campagna del 2010 non si può alterare.

### 4.3 Sito (`apps/web`)

- Svelte 5, Tailwind 4, rotte con `#` come paintarena: `#home`, `#classic`, `#editor`, `#modern`, `#join/<codice>` (multigiocatore).
- Disegno su Canvas 2D; WebGL solo se i livelli grandi del moderno lo richiedono (da misurare).
- Audio con Web Audio (sbloccato al primo tocco, obbligatorio su iOS).
- Salvataggi: localStorage per impostazioni e progressi, IndexedDB per i livelli dell'utente.
- Testi in italiano e inglese, lingua scelta dal browser e modificabile.

### 4.4 App installabile (PWA)

- Manifest, service worker con precache del sito (9,3 MB) e avviso quando c'è una versione nuova (fatti, F2); per il moderno, se diventa grande, cache a richiesta.
- Android/desktop: pulsante "Installa" (evento `beforeinstallprompt`); iOS e iPadOS: istruzioni "Condividi → Aggiungi alla schermata Home".
- Durante il gioco: schermo intero, niente scroll/zoom del browser, schermo sempre acceso (Wake Lock), pausa automatica quando l'app va in background.
- Telefoni, tablet e PC. Il 2010 in verticale (con bande ai lati sugli schermi più larghi) e a 30 fps fissi; il moderno anche in orizzontale e a tutto schermo su PC, a 30 fps o al massimo dello schermo.
- Service worker, fotocamera (per il QR) e installazione richiedono HTTPS: per le prove sui telefoni in rete locale il server di sviluppo gira in HTTPS con un certificato locale (il telefono chiede di accettarlo una volta).

### 4.5 Grafica e suoni

- `import-classic` (fatto) per il 2010: immagini dei livelli ritagliate (erano texture quadrate a potenza di 2, con spazio vuoto) e convertite in WebP, solo nella versione Retina (WebP c'è su tutti i browser di oggi, Safari compreso, quindi niente PNG di riserva); 5,6 MB in tutto. Un atlante degli sprite non serve: sono pochi e piccoli.
- `import-modern` (da fare): prende i componenti da `grafica/` dell'archivio, li ritaglia e scala (1x/2x), genera il catalogo v2.
- Suoni in MP3 (compatibili ovunque); per il moderno eventualmente Opus con MP3 di riserva.
- Grafica nuova per il moderno: prevista, si deciderà più avanti cosa e chi.

### 4.6 Condivisione senza server

- **File archivio** `.iflok`: uno ZIP con `pack.json` (uno o più livelli) e, in futuro, anteprime ed eventuali immagini. Si scarica dall'editor o dal gioco e si ricarica con "Apri file" o trascinandolo sulla pagina. Sul telefono anche con la condivisione nativa (Web Share API con file), che lo passa all'app scelta dall'utente.
- **QR code** quando il livello compresso ci sta: un QR letto da uno schermo è affidabile fino a circa 1-1,5 KB di dati binari; un livello piccolo v2 ci sta, uno grande no. Si mostra il QR solo se il livello ci sta, altrimenti solo il file. Più avanti, se serve: QR animato (sequenza di codici, come fanno alcune app di trasferimento offline).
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

### F4. Editor dei livelli (PC e tablet)
- canvas con zoom e spostamento (anche con due dita sul tablet), griglia e aggancio, annulla/ripeti
- strumenti: recinto, ostacolo (spezzata) e cerchio, fango (anche "sott'acqua"), ruscello con direzione e forza, ponte, cibo, bonus (5 punti), animali (tipo per tipo), cane, decorazioni (v2) o immagine di sfondo (v1)
- dimensioni del livello, tempo dell'oro misurato giocando, prova immediata con lo stesso motore, anche per difficoltà
- controlli di validità (recinto raggiungibile, animali dentro il campo, almeno un cane…)
- livelli classici come base (sempre in copia)
- salvataggio nel browser, file `.iflok`, QR se il livello ci sta
- sul telefono niente editor: si gioca e si condivide

### F5. iFlok moderno
- livelli composti da componenti (formato v2), ombre automatiche, livelli grandi con zoom (anche con due dita) e mappa
- correzione di tutti i difetti del 2010 (sezione 10)
- nuovi attori: lupo, galline, toro, agnello, montone, tutti usati nei nuovi livelli. Il lupo nei primi livelli spaventa soltanto le pecore e il cane lo mette in fuga; salendo di livello le mangia (se ne perdi troppe il livello è perso). Il comportamento degli altri si definisce costruendo i livelli.
- pioggia e altri effetti, acqua animata
- nuova campagna di livelli + livelli dell'utente + livelli condivisi
- replay e fantasma del record
- grafica nuova dove manca qualcosa (da decidere più avanti)

### F6. Multigiocatore in rete locale
- pagina di prova `#lan` e prove sui dispositivi (4.7)
- abbinamento con QR, ospite autorevole, 2 giocatori, poi fino a 4
- stesso sistema di controllo per tutti, scelto da chi crea la partita
- solo sui livelli nuovi, in due modalità: *cooperativa* (un recinto, un gregge, i cani insieme) e *sfida* (un recinto per giocatore: vince chi porta tutte le pecore nel suo, o chi ne ha di più allo scadere del tempo; si possono far uscire le pecore dal recinto dell'avversario e portarle nel proprio; a pari numero è pareggio)
- prove con PC Linux (con webcam), telefoni Android e iPad nuovo; l'iPad mini vecchio per ora no

### F7. Pubblicazione
- repo pubblico, README in inglese e italiano, crediti e licenze di grafica e suoni
- fino ad allora solo in locale; poi GitHub Pages come paintarena (workflow già pronto, pubblica solo quando il repo è pubblico), con il dominio `iflok.itotm.org` gestito su Cloudflare; HTTPS, necessario per PWA e fotocamera
- statistiche di visita dal pannello di Cloudflare: record `iflok.itotm.org` prima "solo DNS" finché GitHub emette il certificato HTTPS, poi "proxied" con SSL "Full"; nessuno script nella pagina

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
3. F4 e F5, che condividono il formato v2.
4. F6, multigiocatore, partendo dalla pagina di prova `#lan`.
5. F7, pubblicazione.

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
| 18 | Editor solo su PC e tablet. |
| 19 | Sito su GitHub Pages con dominio su Cloudflare; statistiche dal pannello di Cloudflare con il record "proxied", senza script nella pagina. |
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

## 9. Domande aperte

Nessuna al momento.

## 10. Difetti del gioco del 2010

Analisi del codice originale (`progetto/iFlok/` dell'archivio) e dei 40 livelli, del 29/11/2026, verificata leggendo il codice e simulando con il motore (che riproduce l'originale). La versione 2010 li conserva tutti; il moderno li corregge tutti. Gravità: ●●● alta, ●● media, ● bassa.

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

Sospetto non confermato: nella corrente il cane fa fino a 27 px per passo e la collisione guarda solo il punto d'arrivo, quindi potrebbe attraversare un muro sottile; in 360 partite casuali non è mai successo.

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

### C. Livelli

| # | Difetto | Gravità | Correzione |
|---|---|---|---|
| C1 | **Livelli vinti aspettando** (cane fermo, 30 partite per difficoltà): livello 1 in 1/9/11 partite su 30 (facile/normale/difficile, ~10 s), livello 2 in 26/19/19 (~13-18 s), livello 10 in 2/0/0, livello 25 in 1/0/0. Nei livelli 1-2 succede più spesso in difficile, perché le pecore si muovono di più. | ●●● per 1-2 | A1 corretto e pecore più lontane dal recinto |
| C2 | **Tempi dell'oro incoerenti** con la difficoltà: livello 3 6/5/6 s, 14 57/50/68, 19 49/61/44, 20 74/91/85, 34 122/152/151, 36 140/128/151; in alcuni livelli la medaglia è più facile in difficile che in normale. Nei livelli 1-2 l'oro è 3-4 s e il limite resta ai minimi di 60/45/30 s. | ● | tempi ricalcolati giocando, con i replay |
| C3 | Osso dentro il recinto nei livelli 9, 38, 39 (2 punti) e 40 (2 punti): per prenderlo il cane entra e può far uscire le pecore. | ● | punti fuori dal recinto |
| C4 | Livello 10: una pecora nasce 1 px fuori dal bordo destro (riportata dentro al primo passo). | trascurabile | — |

Controllati senza problemi: nessun animale nasce dentro muri, sassi o recinti; tutte le pecore e tutti i punti dell'osso sono raggiungibili dal cane e collegati al recinto; nessuna pecora viene contata "nel recinto" da dietro lo steccato.

### D. Differenze del porting

Confronto riga per riga di `world.ts` e `math.ts` con `Level.m`, `Sheep.m`, `Dog.m`, `Bonus.m`, `MathUtils.m` e `MedalType.c`: formule, ordine dei calcoli e stranezze sono uguali, nessun errore di porting nel motore. Differenze volute: tempo in passi (B1-B3), numeri casuali con seme (sfc32 al posto di `arc4random`, stesso ordine di estrazione). Da tastiera le frecce danno lo stesso movimento attraverso il controllo scelto (con il tocco, un dito a 60 punti dal cane).

Script delle verifiche: fuori dal repo, nella cartella di lavoro del 29/11/2026.
