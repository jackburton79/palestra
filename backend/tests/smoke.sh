#!/bin/sh
# Smoke test delle regole di accesso. Richiede curl e jq.
# Uso: PB_URL=http://127.0.0.1:8090 SU_EMAIL=... SU_PASSWORD=... ./tests/smoke.sh
# Crea due utenti di prova (A e B) e li cancella alla fine.
set -eu

PB_URL="${PB_URL:-http://127.0.0.1:8090}"
: "${SU_EMAIL:?serve SU_EMAIL}"
: "${SU_PASSWORD:?serve SU_PASSWORD}"

fails=0
pass() { echo "ok   - $1"; }
fail() { echo "FAIL - $1"; fails=$((fails + 1)); }

# req METHOD PATH TOKEN [JSON] -> stampa "<status> <body>"
req() {
    method=$1 path=$2 token=$3 body=${4:-}
    set -- -s -o /tmp/pb_smoke_body -w '%{http_code}' -X "$method" "$PB_URL$path" \
        -H 'Content-Type: application/json'
    [ -n "$token" ] && set -- "$@" -H "Authorization: $token"
    [ -n "$body" ] && set -- "$@" --data "$body"
    code=$(curl "$@")
    echo "$code $(cat /tmp/pb_smoke_body)"
}
expect() { # expect DESCRIZIONE CODICE_ATTESO RISPOSTA
    got=${3%% *}
    if [ "$got" = "$2" ]; then pass "$1"; else fail "$1 (atteso $2, ottenuto $got: ${3#* })"; fi
}
login() {
    req POST "/api/collections/$1/auth-with-password" "" \
        "{\"identity\":\"$2\",\"password\":\"$3\"}" | cut -d' ' -f2- | jq -r .token
}
rid() { tr -dc 'a-z0-9' </dev/urandom | head -c 15; }

SU=$(login _superusers "$SU_EMAIL" "$SU_PASSWORD")
[ -n "$SU" ] && [ "$SU" != null ] || { echo "login superuser fallito"; exit 1; }

PW=smoke-test-pass-123
mkuser() {
    req POST /api/collections/users/records "$SU" \
        "{\"email\":\"$1\",\"password\":\"$PW\",\"passwordConfirm\":\"$PW\"}" | cut -d' ' -f2- | jq -r .id
}
UA=$(mkuser "smoke-a-$(rid)@example.com")
UB=$(mkuser "smoke-b-$(rid)@example.com")
EA=$(req GET "/api/collections/users/records/$UA" "$SU" | cut -d' ' -f2- | jq -r .email)
EB=$(req GET "/api/collections/users/records/$UB" "$SU" | cut -d' ' -f2- | jq -r .email)
TA=$(login users "$EA" "$PW")
TB=$(login users "$EB" "$PW")

cleanup() {
    req DELETE "/api/collections/users/records/$UA" "$SU" >/dev/null
    req DELETE "/api/collections/users/records/$UB" "$SU" >/dev/null
}
trap cleanup EXIT

expect "registrazione pubblica disabilitata" 403 \
    "$(req POST /api/collections/users/records "" "{\"email\":\"x$(rid)@example.com\",\"password\":\"$PW\",\"passwordConfirm\":\"$PW\"}")"

EX=$(rid)
expect "A crea esercizio con id del client" 200 \
    "$(req POST /api/collections/exercises/records "$TA" "{\"id\":\"$EX\",\"owner\":\"$UA\",\"name\":\"Panca piana\",\"muscle_group\":\"petto\"}")"
expect "A non può creare record a nome di B" 400 \
    "$(req POST /api/collections/exercises/records "$TA" "{\"owner\":\"$UB\",\"name\":\"x\"}")"
expect "anonimo non crea" 400 \
    "$(req POST /api/collections/exercises/records "" "{\"owner\":\"$UA\",\"name\":\"x\"}")"

r=$(req GET /api/collections/exercises/records "$TB")
[ "$(echo "${r#* }" | jq .totalItems)" = 0 ] && pass "B non vede gli esercizi di A" || fail "B vede gli esercizi di A"
r=$(req GET /api/collections/exercises/records "")
[ "$(echo "${r#* }" | jq .totalItems)" = 0 ] && pass "anonimo non vede nulla" || fail "anonimo vede dati"
expect "B non legge l'esercizio di A per id" 404 "$(req GET "/api/collections/exercises/records/$EX" "$TB")"
expect "B non modifica l'esercizio di A" 404 \
    "$(req PATCH "/api/collections/exercises/records/$EX" "$TB" '{"name":"hack"}')"
expect "B non cancella l'esercizio di A" 404 "$(req DELETE "/api/collections/exercises/records/$EX" "$TB")"
expect "A non può cedere il record a B" 404 \
    "$(req PATCH "/api/collections/exercises/records/$EX" "$TA" "{\"owner\":\"$UB\"}")"
expect "A modifica (soft delete)" 200 \
    "$(req PATCH "/api/collections/exercises/records/$EX" "$TA" '{"deleted":true}')"
expect "A ripristina" 200 \
    "$(req PATCH "/api/collections/exercises/records/$EX" "$TA" '{"deleted":false}')"

EXB=$(rid)
req POST /api/collections/exercises/records "$TB" "{\"id\":\"$EXB\",\"owner\":\"$UB\",\"name\":\"Squat\"}" >/dev/null

RT=$(rid)
expect "A crea routine con i suoi esercizi" 200 \
    "$(req POST /api/collections/routines/records "$TA" "{\"id\":\"$RT\",\"owner\":\"$UA\",\"name\":\"Push\",\"exercises\":[\"$EX\"]}")"
expect "A non può mettere esercizi di B nella routine" 400 \
    "$(req POST /api/collections/routines/records "$TA" "{\"owner\":\"$UA\",\"name\":\"x\",\"exercises\":[\"$EX\",\"$EXB\"]}")"
expect "A crea routine vuota" 200 \
    "$(req POST /api/collections/routines/records "$TA" "{\"owner\":\"$UA\",\"name\":\"Vuota\"}")"

WO=$(rid)
expect "A crea allenamento" 200 \
    "$(req POST /api/collections/workouts/records "$TA" "{\"id\":\"$WO\",\"owner\":\"$UA\",\"started_at\":\"2026-12-08 08:00:00.000Z\",\"routine\":\"$RT\"}")"
expect "A crea allenamento senza routine" 200 \
    "$(req POST /api/collections/workouts/records "$TA" "{\"owner\":\"$UA\",\"started_at\":\"2026-12-08 08:00:00.000Z\"}")"

ST=$(rid)
expect "A crea serie" 200 \
    "$(req POST /api/collections/sets/records "$TA" "{\"id\":\"$ST\",\"owner\":\"$UA\",\"workout\":\"$WO\",\"exercise\":\"$EX\",\"position\":0,\"weight\":80,\"reps\":8,\"rpe\":8.5}")"
expect "A non può usare un esercizio di B nella serie" 400 \
    "$(req POST /api/collections/sets/records "$TA" "{\"owner\":\"$UA\",\"workout\":\"$WO\",\"exercise\":\"$EXB\",\"reps\":5}")"
expect "B non può aggiungere serie all'allenamento di A" 400 \
    "$(req POST /api/collections/sets/records "$TB" "{\"owner\":\"$UB\",\"workout\":\"$WO\",\"exercise\":\"$EXB\",\"reps\":5}")"
expect "A aggiorna solo le reps" 200 \
    "$(req PATCH "/api/collections/sets/records/$ST" "$TA" '{"reps":10}')"
expect "RPE fuori range rifiutato" 400 \
    "$(req PATCH "/api/collections/sets/records/$ST" "$TA" '{"rpe":11}')"
expect "A chiude l'allenamento" 200 \
    "$(req PATCH "/api/collections/workouts/records/$WO" "$TA" '{"ended_at":"2026-12-08 09:10:00.000Z","notes":"ok"}')"

r=$(req GET "/api/collections/sets/records?filter=$(printf '%s' "updated>'2000-01-01 00:00:00'" | jq -sRr @uri)" "$TA")
[ "$(echo "${r#* }" | jq .totalItems)" = 1 ] && pass "pull incrementale per updated" || fail "pull incrementale: ${r#* }"

r=$(req GET /api/collections/users/records "$TB")
[ "$(echo "${r#* }" | jq .totalItems)" = 1 ] && pass "B vede solo se stesso tra gli utenti" || fail "B vede altri utenti"

echo
if [ "$fails" -eq 0 ]; then echo "Tutto ok."; else echo "$fails test falliti."; exit 1; fi
