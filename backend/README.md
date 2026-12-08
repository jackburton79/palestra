# Backend Palestra (PocketBase)

Backend self-hosted per la PWA: [PocketBase](https://pocketbase.io) 0.40.6 in Docker, con schema e regole di accesso definiti in `pb_migrations/`.

## Avvio

```sh
cd backend
cp .env.example .env   # imposta email/password del superuser e le origini CORS
docker compose up -d --build
```

- API: `http://127.0.0.1:8090/api/`
- Dashboard: `http://127.0.0.1:8090/_/` (login con il superuser di `.env`)

All'avvio il container applica le migrazioni e crea/aggiorna il superuser. La porta è legata a `127.0.0.1`: per usarlo dal telefono va messo dietro un reverse proxy con HTTPS (Caddy, nginx, Traefik).

## Utente

La registrazione pubblica è disattivata. Crea il tuo utente una volta dalla dashboard: *Collections → users → New record* (email + password). La PWA fa login con `auth-with-password` sulla collection `users`.

## Schema

Tutte le collection hanno `owner` (relation a `users`), `deleted` (soft delete), `created`/`updated` (autodate). Gli id possono essere generati dal client: 15 caratteri `[a-z0-9]`.

| Collection | Campi |
|---|---|
| `exercises` | `name`, `muscle_group` |
| `routines` | `name`, `exercises` (relation multipla, l'ordine degli id è l'ordine nella routine) |
| `workouts` | `started_at`, `ended_at` (vuoto = in corso), `notes`, `routine` (opzionale) |
| `sets` | `workout`, `exercise`, `position`, `weight` (kg), `reps`, `rpe` (1-10, opzionale), `done_at` |

Regole: lettura e scrittura solo sui record con `owner` = utente autenticato; non si può creare un record a nome di altri né cambiarne l'owner; le relation (esercizi di una routine, workout ed esercizio di una serie, routine di un workout) devono puntare a record dello stesso utente.

Sync: pull incrementale con `filter=updated > '<lastSync>'` e le cancellazioni come `deleted = true`.

## Test

```sh
SU_EMAIL=... SU_PASSWORD=... ./tests/smoke.sh
```

Crea due utenti temporanei e verifica le regole di accesso (25 controlli), poi li cancella. Richiede `curl` e `jq`.

## Backup

I dati stanno nel volume `pb_data` (SQLite). Backup dalla dashboard (*Settings → Backups*) o copiando il volume a container fermo.

## Aggiornare PocketBase

Cambia `PB_VERSION` in `docker-compose.yml` e ricostruisci. Nota: dal changelog di 0.40.6 l'autore annuncia che le release future potrebbero non essere più pubblicate su GitHub; in quel caso va aggiornato l'URL di download nel `Dockerfile`.
