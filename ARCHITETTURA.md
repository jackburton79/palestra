# Architettura di Palestra

Questo documento spiega come è fatta l'app, per chi conosce Docker ma non le altre tecnologie usate. I dettagli operativi stanno in [`backend/README.md`](backend/README.md) e [`web/README.md`](web/README.md).

## In breve

Due pezzi indipendenti:

| Pezzo | Cartella | Cos'è | Dove gira |
|---|---|---|---|
| Server | `backend/` | PocketBase in un container Docker | Sul tuo server |
| App | `web/` | Una PWA: pagina web installabile che funziona anche offline | Nel browser del telefono |

L'app tiene **tutti i dati sul telefono** e funziona anche senza rete e senza account. Quando c'è rete ed è stato fatto il login, si sincronizza con il server, che serve da copia di sicurezza e da punto di incontro tra più dispositivi.

```
 Telefono                                         Server
┌───────────────────────────────┐               ┌──────────────────────────┐
│ PWA (Svelte)                  │               │ Docker                   │
│   │                           │   HTTPS       │  ┌────────────────────┐  │
│   ▼                           │  REST/JSON    │  │ PocketBase          │  │
│ IndexedDB (Dexie) ◄──► sync ──┼──────────────►│  │  API + login        │  │
│                               │               │  │  SQLite (pb_data)   │  │
│ Service worker (app offline)  │               │  └────────────────────┘  │
└───────────────────────────────┘               └──────────────────────────┘
```

## Le tecnologie, una per una

### Server

**PocketBase** (versione 0.40.6). Un unico programma scritto in Go che contiene:

- un database **SQLite**: un database relazionale che sta tutto in un file, senza un processo server separato come MariaDB o PostgreSQL. Per un utente solo è più che sufficiente;
- le **API REST** già pronte: per ogni tabella (in PocketBase si chiama *collection*) espone automaticamente gli URL per leggere, creare, modificare e cancellare record, per esempio `GET /api/collections/sets/records`;
- **utenti e login**: email e password, con un token che l'app manda a ogni richiesta;
- una **dashboard web** su `/_/` per vedere e modificare i dati a mano, gestire utenti e fare backup.

Il codice scritto da noi lato server è solo questo:

- [`backend/pb_migrations/1796716800_init_schema.js`](backend/pb_migrations/1796716800_init_schema.js): una **migrazione**, cioè uno script JavaScript che PocketBase esegue una volta sola per portare il database alla versione giusta. Crea le quattro collection, i loro campi, gli indici e le regole di accesso. Il numero nel nome è un timestamp e decide l'ordine se in futuro se ne aggiungono altre.
- Le **regole di accesso** (dentro la migrazione): filtri che PocketBase valuta a ogni richiesta. Per esempio `owner = @request.auth.id` vuol dire "solo i record il cui proprietario è l'utente che sta facendo la richiesta".
- [`backend/Dockerfile`](backend/Dockerfile) e [`backend/entrypoint.sh`](backend/entrypoint.sh): l'immagine scarica il binario di PocketBase su Alpine. All'avvio il container applica le migrazioni, crea o aggiorna il superuser (l'amministratore della dashboard) con email e password lette da `.env`, poi avvia il server sulla porta 8090.
- [`backend/docker-compose.yml`](backend/docker-compose.yml): pubblica la porta **solo su `127.0.0.1:8090`**, quindi dall'esterno non si raggiunge senza un reverse proxy. I dati stanno nel volume `pb_data`.

### App

- **TypeScript**: JavaScript con i tipi. Si scrive `weight: number` e il compilatore segnala gli errori prima di eseguire il codice. Il browser riceve comunque JavaScript normale, prodotto dalla build.
- **Svelte 5**: il framework dell'interfaccia. Ogni schermata è un file `.svelte` che contiene HTML, CSS e logica. Le variabili dichiarate con `$state(...)` sono reattive: quando cambiano, la parte di pagina che le usa si aggiorna da sola. Fa lo stesso mestiere di React, con meno codice.
- **Vite**: lo strumento di sviluppo e di build. `npm run dev` avvia un server locale che ricarica la pagina a ogni modifica; `npm run build` produce in `web/dist/` i file statici (HTML, JS, CSS, icone) da pubblicare.
- **vite-plugin-pwa**: durante la build genera due cose:
  - il **service worker**, uno script che il browser installa e tiene attivo in background. Mette in cache i file dell'app, così la si può aprire anche senza rete. Non mette in cache le chiamate a PocketBase (`/api/`, `/_/`): i dati offline stanno in IndexedDB, non nella cache;
  - il **manifest**, un file che descrive nome, icone e colori e permette di installare l'app sulla schermata Home come se fosse nativa.
- **IndexedDB e Dexie**: IndexedDB è un database che ogni browser ha al suo interno, separato per sito. Ha un'interfaccia scomoda, e Dexie è la libreria che la rende usabile. Dexie offre anche `liveQuery`: una query che si riesegue da sola quando i dati cambiano, ed è quello che fa aggiornare le schermate.
- **SDK JavaScript di PocketBase** (pacchetto `pocketbase`): la libreria ufficiale per chiamare le API del server senza scrivere a mano le richieste HTTP.

## Il modello dei dati

Quattro collection, uguali sul server e nel telefono:

| Collection | Campi principali |
|---|---|
| `exercises` | `name`, `muscle_group` |
| `routines` | `name`, `exercises` (lista ordinata di esercizi) |
| `workouts` | `started_at`, `ended_at` (vuoto = allenamento in corso), `notes`, `routine` |
| `sets` | `workout`, `exercise`, `position`, `weight` (kg), `reps`, `done_at`, `rpe` (solo sul server, vedi sotto) |

Sul server ogni record ha in più `owner` (l'utente proprietario), `deleted`, `created` e `updated`. Nel telefono ogni record ha `deleted`, `updated` (copiato dal server) e due campi di servizio per la sync: `dirty` e `rev`.

Le regole di accesso garantiscono che ogni utente legga e scriva solo i propri record, non possa creare record a nome di altri né cambiarne il proprietario, e che le relazioni (per esempio l'esercizio di una serie) puntino solo a record suoi. La registrazione pubblica è disattivata: l'utente si crea a mano dalla dashboard.

## Come si muovono i dati

### Scrittura

Quando registri una serie, l'app scrive solo in IndexedDB ([`web/src/lib/db.ts`](web/src/lib/db.ts)):

- se il record è nuovo, il telefono genera l'**id** nello stesso formato di PocketBase (15 caratteri `[a-z0-9]`). Così il record ha lo stesso id prima e dopo l'invio, e una serie creata offline può già puntare a un allenamento creato offline;
- il record viene marcato `dirty = 1` ("da inviare") e il contatore `rev` cresce di uno;
- la schermata si aggiorna subito, perché osserva IndexedDB con `liveQuery`.

Le cancellazioni sono **logiche**: si imposta `deleted = true` e il record resta. Serve perché la cancellazione arrivi anche agli altri dispositivi; un record sparito non si potrebbe sincronizzare.

### Sincronizzazione

La logica è in [`web/src/lib/sync.ts`](web/src/lib/sync.ts), la parte che decide quando partire in [`web/src/lib/sync.svelte.ts`](web/src/lib/sync.svelte.ts).

**Quando parte**: all'avvio, quando torna la rete, quando l'app torna in primo piano, 1,5 secondi dopo una modifica (così più modifiche ravvicinate partono insieme) e ogni 60 secondi mentre l'app è visibile. Se non c'è login o non c'è rete non fa nulla, e i dati restano marcati da inviare.

**Cosa fa**, in due fasi:

1. **Push**: per ogni collection, nell'ordine exercises → routines → workouts → sets, invia i record `dirty`. Prova un aggiornamento (PATCH) e, se il server risponde 404 perché il record non esiste ancora, lo crea. L'ordine serve perché una serie deve trovare sul server l'esercizio e l'allenamento a cui punta. Dopo l'invio il record torna `dirty = 0`, ma solo se `rev` non è cambiato nel frattempo: se l'hai modificato mentre la sync era in corso, resta da inviare e parte al giro successivo.
2. **Pull**: per ogni collection chiede al server i record con `updated >=` l'ultimo `updated` già ricevuto, e li scrive in IndexedDB. Si usa `>=` e non `>` per non perdere record con lo stesso millisecondo; riapplicarli non fa danni. Il riferimento è l'orologio del server, non quello del telefono, quindi un telefono con l'ora sbagliata non perde dati.

**Conflitti**: se lo stesso record viene modificato su due dispositivi, vince **l'ultimo che sincronizza**, non l'ultimo che ha modificato. Durante il pull un record locale ancora da inviare non viene sovrascritto, e al push successivo la versione locale sostituisce quella del server. Esempio: modifichi una serie sul telefono offline alle 10, la modifichi dal PC alle 11; quando il telefono torna online alle 12, resta la versione del telefono. Per un'app usata da una persona sola è un compromesso accettabile; l'alternativa sarebbe confrontare le versioni campo per campo.

**Login e account**: l'app funziona senza account. Al primo login i dati già presenti sul telefono vengono caricati sul server. Se fai login con un account diverso dal precedente, i dati locali vengono cancellati, per non mescolare i dati di due utenti. Se il server risponde 401 (token scaduto) l'app fa logout e chiede di rientrare.

**URL del server**: di default l'app cerca PocketBase sulla stessa origine da cui è stata caricata (stesso dominio e porta). Si può cambiare in fase di build con la variabile `VITE_PB_URL` oppure dalla schermata Account.

## Avvio in locale

### Sviluppo sul PC

```sh
# 1. Server
cd backend
cp .env.example .env        # imposta email e password del superuser
docker compose up -d --build
# Dashboard: http://127.0.0.1:8090/_/  →  Collections → users → New record (il tuo utente)

# 2. App
cd ../web
npm install
VITE_PB_URL=http://127.0.0.1:8090 npm run dev
# Apri http://localhost:5173
```

`VITE_PB_URL` serve perché in sviluppo l'app sta sulla porta 5173 e PocketBase sulla 8090: senza, l'app cercherebbe il server su `localhost:5173`. In alternativa si inserisce l'URL nella schermata Account al momento del login. `PB_ORIGINS=http://localhost:5173` nel `.env` di esempio è proprio l'origine del server di sviluppo: è la regola **CORS**, cioè l'elenco dei siti da cui il browser può chiamare le API.

In `npm run dev` il service worker non è attivo. Per provare il comportamento offline sul PC: `npm run build && npm run preview` (porta 4173, da aggiungere a `PB_ORIGINS` se si vuole anche la sync).

Altri comandi utili: `npm run check` (controllo dei tipi), `npm test` (test della sync, con IndexedDB simulato), `backend/tests/smoke.sh` (verifica delle regole di accesso sul server vero, vedi il README del backend).

### Prova dal telefono sulla rete di casa

Si può fare, con due limiti.

- **Raggiungibilità**: Vite ascolta solo su localhost, quindi va avviato con `npm run dev -- --host` e il telefono apre `http://<IP-del-PC>:5173`. Anche PocketBase è legato a `127.0.0.1`: per la prova bisogna cambiare temporaneamente la porta in `docker-compose.yml` in `"8090:8090"`, aggiungere `http://<IP-del-PC>:5173` a `PB_ORIGINS` e impostare come server, nella schermata Account, `http://<IP-del-PC>:8090`.
- **HTTPS**: i browser attivano service worker e installazione solo su pagine sicure, cioè HTTPS oppure `localhost`. Da `http://192.168.x.x` l'app si usa e sincronizza, ma **non si installa e non funziona offline**. Per provare installazione e offline sul telefono serve HTTPS, quindi in pratica il deploy descritto sotto (o un tunnel HTTPS verso il PC).

## In produzione

```
Telefono ──HTTPS──► reverse proxy (Caddy / nginx / Traefik) ──HTTP──► 127.0.0.1:8090  container PocketBase
                    gestisce il certificato                           API, login, dati
```

Il reverse proxy riceve le connessioni HTTPS, gestisce il certificato (Caddy lo ottiene da solo da Let's Encrypt) e le inoltra al container. PocketBase resta raggiungibile solo dal server stesso.

L'app sono solo file statici (`web/dist/`), quindi le strade sono due.

**A. Stessa origine (consigliata)**: l'app e le API sotto lo stesso dominio, per esempio `https://palestra.example.it`. Niente CORS da configurare e l'app trova il server da sola, senza `VITE_PB_URL`. Si ottiene in due modi:

- mettendo i file di `dist/` nella cartella `pb_public` di PocketBase, che li serve da sé: tutto in un solo container. Nel container la cartella sarebbe `/pb/pb_public`, che oggi **non esiste**: va aggiunta al `Dockerfile` (vedi punti aperti);
- oppure facendo servire `dist/` al reverse proxy e inoltrando a PocketBase solo `/api/` e `/_/`.

Esempio con Caddy, seconda variante:

```
palestra.example.it {
    handle /api/* {
        reverse_proxy 127.0.0.1:8090
    }
    handle /_/* {
        reverse_proxy 127.0.0.1:8090
    }
    handle {
        root * /srv/palestra/dist
        try_files {path} /index.html
        file_server
    }
}
```

**B. Domini separati**, per esempio app su `https://palestra.example.it` e API su `https://api.palestra.example.it`. Funziona, ma bisogna compilare l'app con `VITE_PB_URL=https://api.palestra.example.it` e mettere `https://palestra.example.it` in `PB_ORIGINS`. Anche le API devono essere in HTTPS: una pagina HTTPS non può chiamare un server HTTP.

**Backup**: i dati sono nel volume Docker `pb_data` (il file SQLite più gli allegati). Si fanno dalla dashboard (*Settings → Backups*) o copiando il volume a container fermo. I dati sul telefono non sono un backup affidabile: il browser può cancellarli se manca spazio, anche se l'app chiede la memoria persistente all'avvio.

## Punti aperti

- **Non ancora provato su un server vero**: build dell'immagine Docker e sync tra telefono e server reali sono da verificare.
- **Servire la PWA da PocketBase**: aggiungere al `Dockerfile` la build di `web/` e la copia di `dist/` in `/pb/pb_public`, così tutto sta in un container. Oggi va fatto a mano o con il reverse proxy.
- **Routine non usate dall'app**: la collection `routines` e il campo `routine` dei workout esistono nello schema e vengono sincronizzati, ma non c'è ancora una schermata per crearle o usarle.
- **RPE non gestito**: il campo `rpe` delle serie esiste sul server, ma l'app non lo mostra né lo sincronizza.
- **Record cancellati mai eliminati**: i record con `deleted = true` restano per sempre, sul server e sul telefono. Con l'uso di una persona sola il volume è trascurabile, ma prima o poi servirà una pulizia periodica.
- **Conflitti**: vince l'ultimo dispositivo che sincronizza (vedi sopra). Da rivedere solo se l'app viene usata spesso da più dispositivi.
- **Aggiornamenti di PocketBase**: l'autore ha annunciato che le release future potrebbero non essere più pubblicate su GitHub; in quel caso va cambiato l'URL di download nel `Dockerfile`.
