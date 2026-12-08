#!/bin/sh
set -e

# Applica le migrazioni prima di creare il superuser (il comando superuser
# non le esegue da solo su un database vuoto).
/pb/pocketbase migrate up --dir=/pb/pb_data --migrationsDir=/pb/pb_migrations

if [ -n "$PB_SUPERUSER_EMAIL" ] && [ -n "$PB_SUPERUSER_PASSWORD" ]; then
    /pb/pocketbase superuser upsert "$PB_SUPERUSER_EMAIL" "$PB_SUPERUSER_PASSWORD" --dir=/pb/pb_data
fi

exec /pb/pocketbase serve \
    --http=0.0.0.0:8090 \
    --dir=/pb/pb_data \
    --migrationsDir=/pb/pb_migrations \
    --origins="${PB_ORIGINS:-*}"
