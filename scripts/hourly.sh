#!/bin/sh
# Archives one recorded issue per hour without touching the published site/issue.json.
cd "$(dirname "$0")/.."
while :; do
  f="archive/$(date -u +%Y-%m-%dT%H-%M).json"
  ISSUE_OUT="$f" node --env-file-if-exists=.env scripts/collect.js >>archive/collect.log 2>&1 || echo "$(date -u +%FT%TZ) failed" >>archive/collect.log
  sleep 3300
done
