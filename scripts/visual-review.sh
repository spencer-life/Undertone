#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Run through mise run visual:ci: shared deps and build:gpu are prerequisites.

OUT=".visual-review"
PORT="${VISUAL_REVIEW_PORT:-4178}"
BASE="${TARGET_URL:-}"

rm -rf "$OUT"
mkdir -p "$OUT/pages"

preview_pid=""
cleanup() {
  if [[ -n "$preview_pid" ]]; then
    kill "$preview_pid" >/dev/null 2>&1 || true
    wait "$preview_pid" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

if [[ -z "$BASE" ]]; then
  python3 scripts/preview.py --port "$PORT" >"$OUT/preview.log" 2>&1 &
  preview_pid=$!
  BASE="http://127.0.0.1:$PORT"

  node - "$BASE" <<'NODE'
const base=process.argv[2];
const deadline=Date.now()+15000;
(async()=>{
  while(Date.now()<deadline){
    try{
      const r=await fetch(base,{cache:'no-store'});
      if(r.ok) process.exit(0);
    }catch{}
    await new Promise(r=>setTimeout(r,200));
  }
  console.error('Preview server did not become ready:',base);
  process.exit(1);
})();
NODE
fi

# GitHub-hosted Ubuntu provides Chrome. A fresh local checkout can use the
# headless Chromium paired with the project's locked Playwright version.
if [[ -z "${VISUAL_BROWSER_PATH:-}" ]]; then
  VISUAL_BROWSER_PATH="$(command -v google-chrome || true)"
fi
if [[ -z "$VISUAL_BROWSER_PATH" ]]; then
  pnpm exec playwright-core install --only-shell chromium
fi
export VISUAL_BROWSER_PATH
node scripts/capture-scenes.mjs "$BASE" "$OUT"
