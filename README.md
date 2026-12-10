# Token Radar — token-radar-01 (make.fun)

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/drakulacyber/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/drakulacyber/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Which pre-token protocol is worth farming next? This entry reads the sealed
DefiLlama snapshot, ranks every pre-token protocol by an implied launch value,
and hands in a static dashboard with a farm plan for every row.

## The model (radar-2)

`implied = round(tvl_usd x category x growth x maturity x reach x early)`

- **Category multiple** — trading venues 0.38, money markets and vaults 0.32,
  chains and payment rails 0.28, everything else 0.25 (from the category field,
  never from a protocol's name).
- **Growth factor** — `1 + clamp(change_7d, -50, 150) / 100 x 0.6`.
- **Maturity factor** — `0.70 + min(age_days, 1095) / 1095 x 0.30` (unknown age: 180 days).
- **Reach factor** — `1 + min(chains - 1, 4) x 0.04`.
- **Early momentum** — 1.08 when under a year old and growing faster than 10%
  in seven days, else 1.00.

The board covers the snapshot's whole 40-protocol watchlist plus every other
rankable pre-token protocol below the $50M floor (same exclusion rule the
house used for the watchlist: no exchange, no bridge, no liquid staking or
restaking, no versioned pool, no wrapped or staked product). Protocols whose
token already trades are set aside with their market caps shown, never ranked.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
node scripts/check-local.mjs out
```

`main.ts` (Node 22, standard library only) reads the snapshot, writes
`board.json`, `data.js`, copies `dashboard/` and `screenshots/`, and writes
`dossier.json` with the vendored `vendor/makefun-board.ts`. Two runs write
identical bytes.

## Layout

- `main.ts` — entrypoint
- `lib/model.ts` — the radar-2 model, board selection, farm plans
- `vendor/makefun-board.ts` — make.fun's dossier library, byte for byte from the kit
- `dashboard/` — the static page (index.html, app.css, app.js; renders with no network)
- `screenshots/` — the board, a protocol detail view, a filtered view (1440x900)
- `scripts/check-local.mjs` — a local replica of the gate's seven checks

Implied value is this entry's own claim about what a launch would be worth if
a protocol's record stayed as it is. It does not predict whether or when a
token is issued.

## License

MIT — see `LICENSE`.
