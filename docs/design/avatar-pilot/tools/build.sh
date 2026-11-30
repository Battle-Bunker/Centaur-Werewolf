#!/bin/bash
# Rebuilds every pilot avatar and contact sheet from source/ (no image generation). Run from anywhere.
# Needs python3 with pillow, numpy, scipy.
set -e
cd "$(dirname "$0")/.."
PILOT="werewolf,biter,tracker,eavesdropper,poacher,sage,moonsage,centaur,kindler,phoenix"
TMP=$(mktemp -d)
for r in ${PILOT//,/ }; do
  for s in A B C; do
    src=source/${s}_$r.png; [ -f "$src" ] || src=source/${s}_$r.webp
    python3 tools/compose.py $s $r "$src" "$TMP/${s}_$r" > /dev/null
    cp "$TMP/${s}_$r.webp" $s/$r.webp
  done
  python3 tools/compose.py B $r source/B_$r.png "$TMP/P_$r" --spot > /dev/null
  cp "$TMP/P_$r.webp" Bplus/$r.webp
done
rm -rf "$TMP"
python3 tools/swatches.py > /dev/null
ROWS=("current=../../../public/art/{id}.webp:$PILOT" "A flat=A/{id}.webp:$PILOT" "B linocut=B/{id}.webp:$PILOT" "B+ spot ink=Bplus/{id}.webp:$PILOT" "C colour=C/{id}.webp:$PILOT")
python3 tools/sheet.py sheets/1-colour.webp 150,64,32 "${ROWS[@]}"
python3 tools/sheet.py sheets/2-greyscale.webp 64,32 --grey "${ROWS[@]}"
python3 tools/sheet.py sheets/3-blur.webp 64,32 --blur "${ROWS[@]}"
python3 tools/sheet.py sheets/4-deuteranope.webp 64,32 --deutan "${ROWS[@]}"
python3 tools/sheet.py sheets/5-round-parchment.webp 64,26 --round "${ROWS[@]}"
python3 tools/sheet.py sheets/6-round-night.webp 64,26 --round --night "${ROWS[@]}"
python3 tools/gallery.py
for s in A B Bplus C; do echo "== $s"; python3 tools/check.py "$s/{id}.webp" $PILOT --palette; done > sheets/checks.txt
echo "== current"  >> sheets/checks.txt; python3 tools/check.py "../../../public/art/{id}.webp" $PILOT >> sheets/checks.txt
echo built
