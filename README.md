# Fathom

Fathom is a browser-first, maze-chase game in a dark, bioluminescent trench.

## Getting started

Install dependencies:

```bash
git clone <repo>
cd fathom
npm install
```

Run the built production output:

```bash
npm run build
npm run serve
```

Start from source (dev convenience):

```bash
npm run dev
```

Open the printed URL in a browser.

## Controls

- Move: `Arrow` keys or `WASD`
- Sonar pulse: `Space`
- Ink: `Left Shift` or `Right Shift`
- Pause / back: `Escape` or `P`
- Confirm/menu: `Enter` or `Space`

## Project scripts

- `npm run build` — build static site to `dist/`
- `npm run dev` — serve source at the configured static server
- `npm run serve` — serve built `dist/` at `/sub/path` for verification

## Runtime notes

- No backend, networking, or external services are used.
- All assets are loaded from `assets/` and rendered by the browser.
- The game runs in a fixed simulation tick for predictable movement.

## Proof assets

Captured proof outputs are expected at:

- `proof/title.png`
- `proof/gameplay.png`
- `proof/game-over.png`
- `proof/sonar.webm`
- `proof/hunt.webm`
