#!/usr/bin/env zsh
# TypeSafe System One helper — reads TYPESAFE_API_KEY from login env (standard).
# Usage: typesafe-eval.sh <request.json> [outfile]
set -euo pipefail
KEY="${TYPESAFE_API_KEY:-}"
if [[ -z "$KEY" ]]; then
  echo "ERROR: TYPESAFE_API_KEY not set in environment" >&2
  exit 1
fi
REQ="${1:?request json path}"
OUT="${2:-/tmp/typesafe-out.json}"
HTTP_CODE=$(curl -sS -o "$OUT" -w "%{http_code}" \
  -X POST "https://api.typesafe.ai/v1/systemone" \
  -H "Authorization: Bearer $KEY" \
  -H "Content-Type: application/json" \
  --data @"$REQ")
echo "http=$HTTP_CODE"
cat "$OUT"
echo
if [[ "$HTTP_CODE" != "200" ]]; then exit 1; fi
