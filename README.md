# Model Soup

**English** · [简体中文](README.zh-CN.md)

A physics merge game played with LLM logos. Drop logos into a beaker. When two identical logos touch, they merge into the next one up the chain. Don't let anything spill out of the beaker, and try to reach Claude.

**[Play Model Soup](https://chiyolyn.github.io/model-soup/)**

Each logo collides using its real outline instead of a circle. Pieces tip, wedge into gaps and lever each other apart, and a merge can set off a chain reaction.

> Inspired by [合成巨颚 (Salmon Learn NW)](https://salmon-learn-nw.gungee.jp/zh-hans/drop/) by ガンジー. Model Soup does not use any of that game's art, audio, text or code.

## Features

- **12-level merge chain**: HY → Ant Ling → MiniMax → Qwen → Meta → Grok → DeepSeek → Z.ai → Kimi → OpenAI → Gemini → Claude
- **Irregular colliders**: every logo is a compound Matter.js body built offline from its outline, with cavities sealed and coverage checked by script
- **Fixed-step physics**: 60 Hz with 2 substeps, so thin spikes don't tunnel through other pieces
- **Spill to lose**: there is no height line; the run ends only when a logo actually rolls out over the rim
- **Shake abilities**: three gentle shakes per run, plus a one-time covered wild shake unlocked at 1,000 points
- **Custom chain order**: drag the evolution chain into any order; it is saved per variant
- **Two skins**: line art and watercolor
- **4 languages**: English, 繁體中文, 简体中文 and 日本語, chosen from your system language
- **Mobile-ready**: portrait and landscape layouts, touch dragging, tested on iPhone SE and iPhone 14–18 Pro viewports
- **Local persistence**: saves progress and best score, and resumes after a reload

## Quick start

Requires Node.js 20.19+ (Vite 7).

```bash
git clone https://github.com/chiyolyn/llm-logo-drop.git
cd llm-logo-drop
npm install
npm run assets   # build logos and colliders from the asset library
npm run dev
```

Open **http://127.0.0.1:5173/clamp.html** to play.

To play on a phone on the same Wi-Fi network:

```bash
npm run dev -- --host 0.0.0.0 --port 5174
# then open http://<your-LAN-IP>:5174/clamp.html
```

## How to play

| Input | Action |
|---|---|
| Mouse move / touch drag | Aim |
| Click / release | Drop |
| `←` `→` | Nudge aim |
| `Space` / `↓` | Drop |
| `R` | Restart (with confirmation) |

**Scoring**: a merge that creates level *n* scores *(n−1)·n/2* points, so 1, 3, 6 … up to 66 for Claude. When two Claudes touch, both vanish for a **78-point** bonus. Only the first five levels are ever dropped.

## Pages

| Page | Purpose |
|---|---|
| `clamp.html` | **Main game** (mechanical claw dropper) |
| `index.html` | Alternative visual (pipette dropper) with a separate save |
| `clamp.html?debug=1` | Skips the intro, lets you pick a level, toggles colliders with `H` |
| `debug.html` | Collider review for all 15 logos (overlay, rotation, pass/fail notes) |
| `sandbox.html` | Free physics playground with any logo at any size |

URL options: `?bg=line` / `?bg=watercolor`, `?surface=panel` / `?surface=beaker`.

## Tech stack

TypeScript · [Vite](https://vitejs.dev/) · [Matter.js](https://brm.io/matter-js/) · Canvas 2D · [poly-decomp](https://github.com/schteppe/poly-decomp.js) · [d3-contour](https://github.com/d3/d3-contour) · [sharp](https://sharp.pixelplumbing.com/) (build time)

## Project structure

```
├── clamp.html, index.html      # game entries (claw / pipette)
├── debug.html, sandbox.html    # collider review & physics playground
├── src/
│   ├── game.ts                 # physics, rules, scoring, save (LogoGame)
│   ├── main.ts                 # HUD, chain editor, dialogs
│   ├── clamp.ts                # claw visuals layered on main.ts
│   └── i18n.ts                 # translations
├── asset-selection.json        # which logos, which level, which source file
├── assets/llm-logos/           # original logo library (+ sources.json)
├── sources/collision-*.svg     # hand-tuned collision-only shapes
├── public/                     # generated logos, colliders.json, fonts
├── tools/                      # asset build + physics verification scripts
└── docs/DESIGN.md              # full design document (Chinese)
```

## Development

```bash
npm run dev       # dev server
npm run assets    # rebuild public/logos and public/colliders.json
npm run build     # type-check + production build to dist/
npm run preview   # serve the production build
```

The build uses relative paths (`base: './'`), so `dist/` can be hosted from any subdirectory, including GitHub Pages.

### Adjusting logos and colliders

- Never edit files in `assets/llm-logos/`. To change a collider, add or edit a collision-only SVG in `sources/` and reference it with `collision_asset` in `asset-selection.json`.
- Run `npm run assets` again after any change to `asset-selection.json` or `sources/`.
- Run the verification scripts before you submit collider or physics changes:

```bash
node tools/check-coverage.mjs   # collider vs. artwork coverage; under-coverage must stay 0%
node tools/check-pockets.mjs    # gaps in sealed cavities; should report none
node tools/sim-game.mjs         # headless 200-drop simulation for physics regressions
```

### Known limitation

In crowded stacks, pieces can occasionally sink into each other for a few seconds before popping back out. This is a Matter.js weakness with compound bodies under conflicting contacts, not a collider-outline problem. Before you try to fix it, see the "已知物理限制" section of [CONTRIBUTING.md](CONTRIBUTING.md) for approaches that have already been tried.

## Contributing

Issues and pull requests are welcome, and contributors are credited in the game. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Code and original content are licensed under [CC BY-NC 4.0](LICENSE): attribution required, no commercial use. Non-commercial learning, modification and remixes are welcome.

All logos and trademarks belong to their respective owners. They are used for identification only and are **not** covered by this license.

Made by **chiyo** · [X @Chiyo_memo_](https://x.com/Chiyo_memo_)
