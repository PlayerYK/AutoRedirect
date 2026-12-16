#!/usr/bin/env bash
# Regenerate checked-in assets only when the logo changes.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

render_icon() {
  local size=$1 output=$2
  shift 2
  rsvg-convert --width "$size" --height "$size" "$@" -o "$work/$output" src/images/logo.svg
}

echo 'path { fill: #76808c; }' > "$work/paused.css"
for size in 16 19 38 48 96 128; do
  render_icon "$size" "icon_${size}_on.png"
  render_icon "$size" "icon_${size}_off.png" --stylesheet "$work/paused.css"
done

render_icon 1024 logo.png
render_icon 32 favicon-32.png
magick "$work/icon_16_on.png" "$work/favicon-32.png" "$work/icon_48_on.png" "$work/favicon.ico"

cp "$work"/icon_*.png src/images/
cp "$work/logo.png" docs/public/images/
cp "$work/favicon.ico" docs/public/
