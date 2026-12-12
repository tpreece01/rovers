#!/usr/bin/env bash
# Download Wikipedia articles, one per line of a titles file, into a cache folder.
# Usage: scripts/fetch_wikipedia_pages.sh TITLES_FILE CACHE_DIR
# Titles use underscores for spaces. Already-cached pages are skipped. Requests are spaced
# out, and 429 (rate limited) responses are retried with a growing pause.
set -u
titles="$1"; cache="$2"; mkdir -p "$cache"
while IFS= read -r t; do
  [ -z "$t" ] && continue
  f="$cache/$(printf '%s' "$t" | tr '/' '_').html"
  [ -s "$f" ] && continue
  for try in 1 2 3 4 5; do
    code=$(curl -sSL -A 'rovers-history-research/1.0 (static history site; polite batch fetch)' --max-time 40 \
      -o "$f" -w '%{http_code}' "https://en.wikipedia.org/wiki/$(printf '%s' "$t" | sed 's/–/%E2%80%93/g')")
    [ "$code" = 200 ] && break
    rm -f "$f"
    [ "$code" = 404 ] && break
    sleep $((try * 30))
  done
  echo "$code $t"
  sleep 8
done < "$titles"
echo DONE
