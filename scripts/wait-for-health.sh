#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

url="${HEALTH_URL:-http://localhost:3000/health}"
attempts="${HEALTH_ATTEMPTS:-30}"
delay="${HEALTH_DELAY_SECONDS:-2}"
expected='"status":"ok"'

for ((i = 1; i <= attempts; i++)); do
  body="$(curl -fsS --max-time 3 "$url" 2>/dev/null || true)"
  if [[ "$body" == *"$expected"* ]]; then
    echo "Healthy: $url -> $body"
    exit 0
  fi
  if (( i == 1 || i % 5 == 0 )); then
    echo "Waiting for $url ($i/$attempts)..."
  fi
  sleep "$delay"
done

echo "Health check failed after ${attempts} attempts (${delay}s apart): $url" >&2
if command -v docker >/dev/null 2>&1; then
  docker compose ps >&2 || true
  docker compose logs --tail=40 app >&2 || true
fi
exit 1
