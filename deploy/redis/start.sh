#!/bin/sh
set -eu

: "${REDIS_PASSWORD:?REDIS_PASSWORD must be set with fly secrets set}"

umask 077
printf 'requirepass %s\n' "$REDIS_PASSWORD" > /tmp/redis-auth.conf

exec redis-server /tmp/redis-auth.conf \
  --bind "0.0.0.0 ::" \
  --port 6379 \
  --dir /data \
  --appendonly yes \
  --appendfsync everysec \
  --maxmemory 384mb \
  --maxmemory-policy noeviction
