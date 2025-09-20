# spin.io (Jam MVP)

Single-process Node app serving a PixiJS client and hosting one WebSocket lobby.

## Stack
- Node (ESM) + Express + ws
- Vite + PixiJS

## Commands
- npm run dev → concurrently runs Vite & nodemon server
- npm run build → Vite build to dist/
- npm start → serve dist/ + WS lobby

## Dev Setup
1. Install deps
2. Run dev (Vite + server)
3. Open http://localhost:5173 (or shown port)

## Deploy
- Build then start server; Express serves dist and WS on `/ws`.
- Ensure host forwards WebSocket Upgrade to `/ws`.

## Structure
- /server/index.js — Express static + WS (path /ws) + sim loop
- /src/main.js — Pixi render & app wiring
- /src/net.js — WebSocket client + input
- /src/game/clientSim.js — interp/recon placeholder
- /src/ui/hud.js — minimal HUD
- /src/shared/protocol.js — shared constants/helpers
- index.html — UI shell
- vite.config.js — Vite config + WS proxy
- package.json — scripts & deps

## 5-Minute Playtest
1. Spin up: npm run dev, open 2–4 tabs.
2. Join with name/shape; move WASD/Arrows, spin Q/E.
3. Force kills; see dots drop; eat to grow; rpm slows.
4. Respawn via button.

Acceptance goals: 30 TPS sim, 15 Hz broadcast, 4–8 clients stable.