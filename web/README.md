# Palestra – PWA

PWA mobile-first e offline-first per registrare gli allenamenti. Svelte 5 + TypeScript + Vite,
dati locali in IndexedDB (Dexie), sincronizzazione con il backend PocketBase in `../backend`.

## Comandi

```sh
npm install
npm run dev        # sviluppo su http://localhost:5173
npm run build      # build di produzione in dist/ (con service worker)
npm run check      # type check
npm test           # test della logica di sync
```

`VITE_PB_URL` imposta l'URL di PocketBase di default (altrimenti la stessa origine della pagina).
Si può cambiare dalla schermata Account.

## Come funziona la sync

- Ogni record ha un id generato sul client nel formato PocketBase (15 caratteri `[a-z0-9]`),
  quindi un record creato offline ha già l'id definitivo.
- Ogni scrittura locale imposta `dirty = 1` e incrementa `rev`.
- La sync (all'avvio, al ritorno online, 1,5 s dopo ogni modifica, ogni 60 s con l'app aperta):
  1. push dei record dirty, in ordine exercises → routines → workouts → sets (PATCH, se 404 allora create);
  2. pull incrementale per collection con `updated >= ultimo updated visto`.
- Le cancellazioni sono logiche (`deleted = true`) per propagarle agli altri dispositivi.
- Conflitti: last write wins. Durante il pull un record locale non ancora inviato non viene sovrascritto.
- L'app funziona senza account; al login i dati locali vengono caricati sul server.
