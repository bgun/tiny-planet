# Tiny Planet — Design & Proof-of-Concept Scope

> **2026-12-18:** turns are gone. Time, day/night, wolves, population, movement, combat and research now work as
> described in [the real-time design](2026-12-18-realtime-day-night-design.md); where this document disagrees, that one
> wins. Online play is paused until it supports real-time play.

_2026-12-15_

## Intent

Turn the old tiny-planet toy into a real two-player, turn-based mini-Civ game on a
hex-tiled planet, playable on iOS first and Android later from one codebase. Rules must be
easy to tweak in TypeScript so the game can be tuned by experimenting.

## Decided (by Ben)

- Web game (Vite + React + React Three Fiber) wrapped in an **Expo shell (WebView)** — option A.
- Hex sphere with **n = 12 → 1,442 tiles** (1,430 hexes + 12 pentagons). Pentagons are forced to ocean.
- Terrain: ocean, plains, desert, forest, mountain, river. Ocean + mountain are impassable.
- Mountains and forests render as 3D meshes sticking up from tiles.
- Modes: **vs AI**, and **online 2-player** joined with a 5-character alphanumeric code (no accounts).
- Game ends after a turn limit chosen at game start. Winner by **victory points** (Catan-style).
- Roads are required to move troops and to found settlements. **Bridges** are needed to cross rivers.
- Buildings (quarry, granary, …) can be placed anywhere reachable; terrain multiplies output
  (e.g. mine on a mountain = 3× stone). Mountains are impassable but buildable from an adjacent road.
- All rules (terrain, buildings, units, tech, victory) live in editable TS files.
- Population is driven by food production.

## Architecture

```
tiny-planet/
  game/                 Vite + React + R3F web app (the actual game)
    src/rules/          ← EDIT THESE: terrain, buildings, units, techs, victory, economy
    src/engine/         pure TS, no React/Three: hexsphere, mapgen, state, actions, AI
    src/render/         R3F scene: planet mesh, terrain props, structures, units, camera
    src/ui/             React overlay: HUD, tile panel, tech picker, new game, game over
  mobile/               Expo app: full-screen WebView pointing at the game
  docs/                 this file
```

- **Engine is pure and deterministic.** `applyAction(world, state, action) → state`. All randomness
  comes from a seeded RNG stored in the state. The world (geometry + terrain) is regenerated from
  `seed` + `n`, so it is never sent over the network.
- **Online play (not in PoC)** = sync an append-only action log through Supabase. Both clients replay
  the same actions on the same seed and get the same state.
- **Rendering:** all tiles in one merged `BufferGeometry` with vertex colors (1 draw call), tap picking via
  `faceIndex → tileId`. Forests and mountains use `InstancedMesh`. `frameloop="demand"`.
- **Mobile dev loop:** `npm run dev` starts Vite on the LAN and Expo. Expo Go on the phone opens the shell, which
  works out the dev machine's IP from Expo's host URI and loads `http://<ip>:5173` in the WebView.

## Approaches considered

| Approach | Trade-off | Verdict |
|---|---|---|
| A. Expo shell + WebView of R3F web game | Full WebGL2 + drei; browser-debuggable; Expo Go for phone testing | **Chosen** |
| B. Native R3F via expo-gl | No WebView layer, but partial drei / postprocessing support and harder debugging | Rejected |
| Capacitor wrapper | Equivalent runtime, but no Expo Go loop | Superseded by A |
| Godot / Unity | Native perf, but editor-centric; slower iteration with Claude | Rejected for now |

## Assumptions (Claude's calls — correct any of these)

**Map**
- Terrain from seeded 3D noise on the sphere: elevation (sea level ≈ 40% ocean; peaks → mountain) and
  moisture (dry → desert, wet → forest, otherwise plains).
- **No rivers** (Ben, 2026-12-16). Water next to land is **shallows** (light blue); the rest is deep ocean.
- **Polar ice caps** (Ben): the top and bottom 5% of tiles by latitude are ice, which is impassable and unbuildable
  (`WORLD.iceCapFraction`). Ocean and biome fractions apply to the remaining tiles. Pentagons at the poles become ice.
- Ice caps have white ice mountains (top 25% of ice by elevation). Scenery only.
- A mountain whose neighbors are all mountains renders as a massif: a peak twice as large with a bigger snowcap (visual only).
- Map is regenerated until the largest landmass is at least 30% of tiles. Both capitals start on it, as far
  apart as possible.

**Economy**
- Resources: food, wood, stone, gold, science. Stockpiled per player.
- Each building produces `base × terrainMultiplier[terrain]`. One structure per tile (road, bridge,
  building, or settlement). Units can share tiles with roads and settlements.
- Population cap = `floor(food income / foodPerPop)`. **Pop grows +1 per turn per settlement owned** (Ben, `popGrowthPerSettlement`),
  up to the cap; shrinks 1/turn if over it. Each pop yields a little gold.
- **Population is tied up permanently** (Ben): non-capital settlement 3, building 1, unit its `popCost`. Building needs
  that many free people. Disbanding, losing or having it captured frees them.
- **Disband** (Ben): any building, non-capital settlement or unit, for half its cost back (rounded up per resource).
  The capital can't be disbanded (Claude's call).

**Placement**
- Your network = everything you own: roads, bridges, settlements and buildings.
- Road: empty land tile next to your network (roads can extend from buildings, per Ben).
- **Bridge** (Ben, revised 2026-12-16): a road on shallows. Built one tile at a time next to your network, in any
  direction, needs _Engineering_. Bridges connect like roads, including branching (Claude's call). Rendered as stone
  piers and raised decks.
- Building: empty buildable tile **next to one of your settlements** (Ben), including mountains.
- Settlement: empty land tile next to your roads/bridges, at least 3 tiles from any other settlement.

**Turns & military (Risk-like)**
- Income, population growth, research progress, and unit move refresh happen at the **start** of each player's turn.
- Units move only onto road, bridge, settlement or land-building tiles (of either player), one tile per move point.
- **Speed** (Ben): full speed only road-to-road (bridges count). A unit whose move starts or ends anywhere else moves
  just 1 tile that turn. Claude's reading: an off-road step needs an unmoved unit and ends its movement, so a unit
  that left a settlement this turn can't also go further, and attacking a settlement needs a unit that hasn't moved.
- Tapping a unit's Move outlines every tile it can reach this turn; tapping one walks the whole path.
- Moving into an enemy-held tile = attack. Attacker wins with p = A / (A + D), where D is the top defender's defense
  plus a settlement bonus. The loser is destroyed. Taking an undefended enemy settlement captures it.
- Capitals can be captured (that's a big VP swing), but the game still runs to the turn limit.

**Victory points** (all in `rules/victory.ts`)
- 2 per settlement; techs and some buildings give VP; **Largest Army** (most units, at least 3) +2.
  Ties go to the player with more total resources.

**Rules added while building the PoC** (Claude's calls, found through AI-vs-AI testing)
- Troops can walk onto **buildings on walkable terrain**, and entering an enemy building captures it.
  Otherwise a line of enemy farms was an impassable wall and the two sides never fought.
- `modifiers` (e.g. Granary +25% food) **don't stack**: the largest bonus applies. Additive stacking made food explode.
- `maxPerSettlement` limits buildings such as granary, library, market, barracks and monument to 1 per settlement you own.
- Settlement cost grows **+60% for each settlement you already own** (`settlementCostGrowth`).
- Settlements yield 1 stone, so a player with no quarry terrain can still afford bridges.
- `foodPerPop` lowered 2 → 1 and `goldPerPop` 0.5 → 0.25 when population became permanent; at 2, a farm added less
  capacity than it employed and games stalled at one settlement.
- **Turn card** (Ben): each turn start (both players) shows income by source, population and VP change. The AI waits
  for its card to be dismissed.
- **Clouds** (Ben): purely visual, tuned in `rules/visuals.ts` (coverage 25%, transparency 10%, soft offset shadows).
- Economy balance is a **first pass** and still snowbally in AI-vs-AI games. Expect to tune `rules/`.

**Shared roads & road-like buildings** (Ben, 2026-12-16)
- Roads and bridges belong to nobody: they look the same and either player can use and extend them.
- Buildings work as roads: part of the network, full-speed for movement, traversable even on mountains
  (Claude's literal reading: a mine on a mountain becomes a pass). Buildings can be built on a road (replacing it).
- Settlements are the only "off-road" stop for the 1-tile speed rule.
- Settlements yield 1 food. The capital gets +2 food (Claude's call) so a new player isn't stuck at 0 free people.
- Known balance issue: a capital ringed by forest/desert (farms ×0.5 = 1 food = the 1 person a farm employs) can stall
  completely, while a plains start snowballs (AI vs AI seed 2024: 1 settlement vs 19).

**Resources & upgrades** (Ben, 2026-12-16)
- Resources are food, wood, **ore** (was stone) and science. **Gold is removed**; so are the Market and Currency
  (Claude's call: they only existed for gold). Mathematics now needs Writing + Masonry. Former gold costs were
  re-priced in wood/ore/food (Claude's calls, first pass).
- Farms: 3 food on plains, 2 on forest/desert (mountain stays 0).
- **Upgrades** (`upgradeOf` in buildings.ts) replace a building in place for a cost once the tech is known; same tile,
  same people. Granary = Farm upgrade (Pottery), double food. Mine = Quarry upgrade (Mining), double ore.
- Quarry: 1 ore, 2 on mountains; Mine 2 / 4.

**Combat, stacks & fortifications** (Ben, 2026-12-16)
- Units have only power and moves; defense comes from places. Units on a hex move together (slowest pace) and
  add their power when attacking or defending.
- Battles resolve in one move as rounds: attacker wins a round with p = A/(A+D) (D = defenders' power + fortification,
  added **once per stack**, Claude's recommendation); the round's loser loses its weakest unit; it ends when a side is
  wiped out. An empty settlement fights with its walls (indestructible; one winning round captures it). Both players
  see a results card.
- Settlement levels (rules/fortifications.ts): Settlement 1 → Stronghold 2 (4 wood 4 ore) → Fortress 3 (6 wood 8 ore,
  Masonry) → Citadel 4 (6 wood 14 ore, Engineering, +1 VP). Fortified hex: 2 wood 3 ore, +1 defense for its owner,
  needs an adjacent Stronghold+; walls drawn along the outer edge of the fortified area.
- 3D models come from Blender (models/*.blend → game/public/models/*.glb), instanced per material, "team" material
  recolored per player.

**AI**
- Greedy heuristic. Each turn it scores candidate actions (expand roads toward valuable terrain,
  build the best-yield building, found settlements, research, train/attack) and takes the best affordable
  ones, up to a cap.

## PoC scope

In: new-game screen (vs AI, turn limit, seed), generated planet, swipe/pinch/tap, raised terrain,
roads/bridges/buildings/settlements, production/pop/research, units + combat, AI opponent,
VP + game over, Expo shell on phone, engine unit tests.

Out (next steps): Supabase online play (code join), local hotseat, sound, polish/animations, save/resume,
production builds (EAS), Android testing.

## Online play (built 2026-12-16)

- **Supabase, action log, no auth** (Ben: "doesn't need network security"). Tables `games` (code, name, seed, max_turns,
  rules_version, host_id, guest_id) and `actions` (game_code, seq, player, action jsonb; PK (game_code, seq)).
  RLS is on with explicit permissive policies; grants are explicit because new tables are no longer auto-exposed to
  the Data API. Migration: `supabase/migrations/*_online_play.sql`.
- Identity = random per-device id in localStorage; host_id/guest_id decide seats, and typing the code again (or tapping
  "Rejoin") restores your seat. Joining claims `guest_id` with `update … where guest_id is null`.
- Client: `game/src/online/api.ts` + `useGame`. Local actions apply optimistically and are appended with the next seq
  (a taken seq fails on the PK → full resync). Realtime `postgres_changes` delivers the opponent's actions; any gap → refetch
  and replay the whole log. Codes: 5 chars from a 31-char alphabet without 0/O/1/I/L, generated client-side, retried on collision.
- `rules_version` is a hash of the rule tables; joining a game made with different rules is refused (replays would diverge).
- Host waits in a lobby showing the code; host is player 0 (red, moves first).
- Not done: hidden information (needs a server-authoritative engine), notifications when it's your turn, game cleanup.
