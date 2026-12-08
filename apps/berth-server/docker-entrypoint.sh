#!/bin/sh
set -e

cd /repo/apps/berth-server

echo "[berth-server] applying database migrations"
./node_modules/.bin/prisma db execute --file prisma/pad-migration-names.sql
./node_modules/.bin/prisma migrate deploy

echo "[berth-server] starting"
exec node dist/main.js
