# Tiny Planet

A two-player, turn-based mini-Civ on a hex-tiled planet (1,442 tiles). Web game built with React Three Fiber, wrapped in an Expo app for iOS/Android.

```
game/     Vite + React + R3F — the actual game
  src/rules/    ← tune the game here: terrain, buildings, units, techs, economy, victory
  src/engine/   pure TS game logic (map gen, actions, AI) — no rendering
  src/render/   3D scene
  src/ui/       HUD and panels
mobile/   Expo shell: a full-screen WebView that loads the game
docs/     design notes and assumptions
```

## Run it on your phone

1. Install **Expo Go** from the App Store.
2. `npm run setup` (first time only)
3. `npm run dev`. This starts the game server (port 5173) and Expo (port 8081).
4. Scan the QR code with the iPhone camera. Your phone must be on the same Wi-Fi as this Mac.

If Expo's QR output gets mangled, run the two servers in separate terminals instead: `npm run dev:game` and `npm run dev:mobile`.

### Phone can't reach the Mac (hotel/office Wi-Fi)

If Expo Go hangs on "Opening project", the network is probably blocking device-to-device traffic. Use `npm run dev:tunnel` instead: Metro goes out through Expo's ngrok tunnel (no account needed), and Metro proxies the game at `/game/`, so the phone only needs internet access. Hot reload of the game is off in this mode, so shake the phone and tap Reload to pick up changes.

To play in a desktop browser, run `npm run dev:game` and open http://localhost:5173.

## Online play (Supabase)

> Paused: the game is real-time now and online play still assumes turns. The menu shows it as "coming back soon"; the
> code and schema below are kept for when it returns.

Two players join the same game with a 5-character code. There are no accounts: each device keeps a random ID. Each action goes into a shared log, and both devices replay it through the same engine. The tables are deliberately public (see `supabase/migrations/`).

1. Create a project at supabase.com.
2. Apply the schema. Either paste `supabase/migrations/*_online_play.sql` into the dashboard's SQL editor, or run `supabase link --project-ref <ref>` and then `supabase db push`.
3. Copy `game/.env.example` to `game/.env.local`, and fill in the project URL and publishable key (Project Settings → API).
4. Restart `npm run dev` (or `dev:tunnel`). Vite only reads env files at startup.

To work against a local copy, run `supabase start` (this project uses ports 563xx). Then put `http://127.0.0.1:56321` and the local publishable key from `supabase status` in `.env.local`. A local database works in a desktop browser only, because phones can't reach your Mac's localhost.

## Other commands

- `npm test`: engine tests, including full AI-vs-AI games
- `npm run typecheck`
