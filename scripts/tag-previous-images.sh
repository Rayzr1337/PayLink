#!/usr/bin/env bash
set -euo pipefail

# Tag the currently deployed image of each stack image as :previous before a
# deploy builds new :latest images. Rollback restores :previous -> :latest.
images=(paylink-app paylink-mock-billers paylink-migrate)

found=0
for image in "${images[@]}"; do
  if docker image inspect "${image}:latest" >/dev/null 2>&1; then
    docker tag "${image}:latest" "${image}:previous"
    echo "Tagged ${image}:latest as ${image}:previous"
    found=$((found + 1))
  else
    echo "No local ${image}:latest image; nothing to tag as previous"
  fi
done

echo "Previous images tagged: ${found}"
