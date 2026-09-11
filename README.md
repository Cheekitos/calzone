# STALZONE Artifact Optimizer

An automated tool to find the best artifact combinations based on your desired stats.
Work in progress.

-> Try the [Live Demo](https://cheekitos.github.io/calzone/)!

---

Based on the data from the Official STALZONE [Build Calculator](https://stalzone.wiki/en/builds-calculator)

---

## Game data

All game data lives in the [`data/`](data) folder as plain JSON, split by how often each part changes:

| File | Contents |
|---|---|
| `data/artifacts.json` | artifact stat ranges (source variants like "Electricity resistance" are merged into one stat name; duplicate and unnamed source entries are omitted) |
| `data/prices.json` | rouble cost per artifact and quality, plus the `$`/`$$`/`$$$` band edges (p25/p50/p75 of per-slot cost across representative optimiser results; 160/175 mirror 145) |
| `data/equipment.json` | containers and armors (an armor's optional `brOverride` replaces its `br`) |

To update the tool after a game patch or a market shift, edit the relevant file only; no JavaScript changes are needed. After editing, check the data with:

```
node scripts/validate-data.js
```

The check reports unknown stat names, missing or malformed prices, inverted stat ranges, duplicate names and bad tiers.

## Running locally

`index.html` fetches the `data/` files at startup, and browsers block that for pages opened straight from disk. Serve the folder over HTTP instead, for example:

```
python3 -m http.server
```

then open http://localhost:8000/. The [live demo](https://cheekitos.github.io/calzone/) is unaffected.
