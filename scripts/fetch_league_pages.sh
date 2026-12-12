#!/usr/bin/env bash
# Download each season's page from englishfootballleaguetables.co.uk into a cache folder.
# Usage: scripts/fetch_league_pages.sh CACHE_DIR [FIRST_YEAR] [LAST_YEAR]
# Pages already in the cache are skipped, so the script can be re-run safely.
set -u
cache="$1"; first="${2:-1888}"; last="${3:-2026}"
mkdir -p "$cache"
for y in $(seq "$first" "$last"); do
  s="$y-$(printf '%02d' $(( (y + 1) % 100 )))"
  [ "$y" = 1899 ] && s="1899-00"
  f="$cache/f$s.html"
  [ -s "$f" ] && continue
  for try in 1 2 3; do
    code=$(curl -sSL -A 'Mozilla/5.0 (compatible; rovers-history research)' --max-time 40 -o "$f" -w '%{http_code}' \
      "https://www.englishfootballleaguetables.co.uk/final/f$s.html")
    [ "$code" = 200 ] && break
    rm -f "$f"; sleep $((try * 10))
  done
  echo "$s $code"
  sleep 3
done
echo DONE
