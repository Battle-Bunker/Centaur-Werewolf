# Avatar pilot

Evidence for [../avatars.md](../avatars.md), the avatar design guide. Nothing here is used by the app.

- `A/`, `B/`, `Bplus/`, `C/`: the ten pilot roles in each candidate style (512 px WebP). B+ is the recommendation.
- `source/`: the generated greyscale (A, B) and colour (C) sources the avatars are composed from. They are the real
  asset: palette changes are applied by recomposing, without new image generation.
- `sheets/`: contact sheets (colour, greyscale, blur, deuteranope, round chips on both themes, gallery mock) and
  `checks.txt`, the measurements behind the guide's tables.
- `palette.png`: all 50 field colours.
- `tools/`: `palette.py` (the palette and its validator), `spread.py` (palette search), `compose.py` (source to avatar),
  `check.py` (acceptance measurements), `sheet.py` (contact sheets), `gallery.py` (gallery mock), `specs.py` (per-role
  specs, prints the guide's table), `build.sh` (rebuilds everything above from `source/`).

Rebuild: `docs/design/avatar-pilot/tools/build.sh` (needs python3 with pillow, numpy and scipy).
