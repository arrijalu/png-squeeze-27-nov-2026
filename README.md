[![make.fun - png-squeeze-01-run-20261127](https://make.fun/badge/png-squeeze-01-run-20261127.svg)](https://make.fun/bounty/png-squeeze-01-run-20261127?utm_source=github&utm_medium=readme&utm_campaign=png-squeeze-01-run-20261127)
[![rank](https://make.fun/badge/png-squeeze-01-run-20261127/arrijalu/png-squeeze-27-nov-2026/rank.svg)](https://make.fun/bounty/png-squeeze-01-run-20261127/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=png-squeeze-01-run-20261127)
[![reward](https://make.fun/badge/png-squeeze-01-run-20261127/arrijalu/png-squeeze-27-nov-2026/reward.svg)](https://make.fun/bounty/png-squeeze-01-run-20261127?utm_source=github&utm_medium=readme&utm_campaign=png-squeeze-01-run-20261127)

# Squeeze screenshots into the smallest PNG

An entry for **png-squeeze-01** on make.fun: one Node 22 program, `main.ts`, that
rewrites every 1280x720 screenshot of the set as a lossless PNG in as few bytes as
it can — every pixel's red, green, blue and alpha decoding exactly as it was, a
fully transparent pixel's colour too.

## What it does

For each instance the program decodes `/input/<id>/image.png`, builds every PNG
form the decoder accepts that fits the image (palette with three orderings, grey,
grey+alpha, RGB, RGB with a transparent colour key, RGBA), filters each with all
five PNG filters and an adaptive per-row minimum-sum chooser, and keeps the
smallest file from zlib level 9 over three strategies (default, filtered, RLE).
One instance that fails to squeeze falls back to the stored-form PNG instead of
costing the whole set.

`png.mjs` is make.fun's own PNG codec from the competition kit (MIT), unchanged;
the checker reads every answer with exactly this decoder.

## How to run

```bash
mkdir -p out
MAKEFUN_INPUT_DIR=/path/to/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Practice set with the kit's checker: **699.898 / 1.000.000**, 8/8 exact.
