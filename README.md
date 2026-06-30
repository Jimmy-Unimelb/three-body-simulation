# Three-Body Simulation

Interactive 3D three-body simulation built with Vite, Three.js, and Vitest.

The app runs as a standalone local web project. It includes a real-time gravitational simulator, draggable orbit camera, deep zoom, cinematic camera mode, body-follow camera mode, collision and escape endings, black-hole absorption, tidal disruption effects, special stable solutions, multilingual UI, and a compact energy/angular-momentum dashboard.

## Features

- Adjustable mass, simulation speed, trail length, gravity-line visibility, and orbit trails.
- One-click best-view reset after zooming, panning, or rotating away from the system.
- Preset special solutions for stable three-body motion.
- Click-to-place perturbing bodies, including planets, the Sun, and a growing black hole.
- Collision endings with explosion effects and automatic regeneration of three new bodies.
- Black-hole contact consumes bodies instead of exploding them, increasing black-hole mass and visual scale.
- Cinematic camera and first-person body camera modes.
- Language selector for English, Chinese, Spanish, Korean, and Japanese.
- Local open-licensed background music and locally stored generated visual assets.

## Run Locally

Do not open `index.html` directly from the source tree. Vite needs a local development server so the browser can resolve JavaScript modules.

```bash
pnpm install
pnpm run dev
```

Then open:

```text
http://127.0.0.1:5173/
```

On this Codex desktop environment, `open.command` can also start the dev server with the bundled pnpm runtime and open the browser automatically.

## Build

```bash
pnpm run build
pnpm run preview
```

## Test

```bash
pnpm test
```

## Assets

The background image and body textures are stored locally under `public/assets/` so the app does not need runtime network access for visuals. The bundled BGM is `Starfire` by Scott Buckley, released under Creative Commons Attribution 4.0 International. Full attribution is in `public/assets/audio/README.md`.

## License

MIT License. See `LICENSE`.
