#!/usr/bin/env bash
# Genera src/app/opengraph-image.png (1200×630) con ImageMagick, a partir de la foto del hero y el
# logo apilado (Fase 8). Volver a correrlo si cambian la foto, el logo o el lema.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

convert public/images/hero-ferro.jpg -resize 504x -gravity center -crop 480x630+0+0 +repage \
  -colorspace Gray "$tmp/photo.png"
convert public/logos/hm-logo.png -resize 560x "$tmp/logo.png"
convert -size 1200x630 xc:'#111111' \
  "$tmp/photo.png" -geometry +720+0 -composite \
  \( -size 630x300 gradient:'#11111100-#111111' -rotate 90 \) -geometry +720+0 -composite \
  "$tmp/logo.png" -geometry +64+150 -composite \
  -fill '#FF6A00' -draw "rectangle 64,330 184,338" \
  -font Inter-Bold -pointsize 52 -fill '#F5F3EE' -annotate +64+420 'RUN. LIFT. HYBRID.' \
  -font Inter-Regular -pointsize 26 -fill '#F5F3EE' -annotate +64+470 'Fuerza, running y rendimiento híbrido.' \
  -depth 8 -strip src/app/opengraph-image.png
echo "src/app/opengraph-image.png actualizado"
