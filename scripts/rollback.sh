#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

# Restore the images tagged before the failed deploy and recreate containers
# without rebuilding. Used automatically by the main deploy job when /health
# fails, and can be run manually (see docs/deploy.md).
images=(paylink-app paylink-mock-billers paylink-migrate)

restored=0
for image in "${images[@]}"; do
  if docker image inspect "${image}:previous" >/dev/null 2>&1; then
    docker tag "${image}:previous" "${image}:latest"
    echo "Restored ${image}:latest from ${image}:previous"
    restored=$((restored + 1))
  fi
done

if [ "$restored" -eq 0 ]; then
  echo "No previous images available (first deployment?); cannot roll back" >&2
  exit 0
fi

docker compose up -d --no-build

if bash scripts/wait-for-health.sh; then
  echo "Rollback completed and /health is healthy."
else
  echo "Rollback deployed previous images, but /health is still failing." >&2
  exit 1
fi
