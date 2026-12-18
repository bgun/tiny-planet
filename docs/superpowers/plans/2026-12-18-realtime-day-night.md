# Real-time Day/Night with Wolves Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace turns with a deterministic real-time clock (3-minute days, 10-day games) with a moving sun, wolves at night, per-settlement population, real-time movement and duel combat, time-based research, and the matching visuals.

**Architecture:** The engine gains `tick(world, state): GameState`, a fixed 0.1 s step that advances time, units, wolves, research, population, production beats, burn timers and the AI. Player actions still go through `applyAction`, now `applyAction(world, state, player, action)` with no turn ownership. The UI runs ticks from a real-time loop; rendering reads interpolated positions from state. Everything stays pure and seeded, so whole games run headless in tests.

**Tech Stack:** TypeScript, Vite 8, React 19, R3F 9 / drei 10 / three 0.187, Tailwind v4, vitest, Blender 5.1 Python for the wolf model.

**Spec:** `docs/superpowers/specs/2026-12-18-realtime-day-night-design.md`

## Global Constraints

- `TICK = 0.1` s; `DAY_LENGTH = 180` s; production beat every `60` s; default `maxDays = 10`.
- Determinism: all randomness through `state.rng` (`rngStep`); no `Math.random`/`Date.now` in `engine/`.
- All tunables live in `game/src/rules/` (new `rules/time.ts` for clock, wolves, research, speeds-related constants).
- Units: Warrior power 1 speed 6; Horseman power 3 speed 12 (tiles/min on road; a step starting or ending off road takes 2×).
- Removed everywhere: Swordsman, Archer, Barracks, Bronze Working, Archery, the `science` resource, turns, End turn, `movesLeft`, the turn card.
- Research times (s): pottery 60, mining 60, masonry 180, writing 240, horsebackRiding 300, engineering 420, mathematics 600, philosophy 720. Base rate 1.0; each living Library +0.25.
- `BURN_TIME = 10` s; wolf hunt radius 6 tiles; `WOLF_FEAR_RADIUS = 0`; one wolf spawns per day, ≥4 tiles from any settlement, on dark walkable land.
- Night: a tile is dark when `dot(tile.center, sunDir) < cos(95°)`.
- Online play hidden in the menu ("coming back soon"); `game/src/online/api.ts` untouched.
- Render: `VISUALS.fps = 30` cap; `TORCH_SHADOWS = 4` shadow-casting torches, only when zoomed in; up to 48 shader torches.
- No commits unless Ben asks (CLAUDE.md overrides the commit steps below: stage nothing; commit only on request).

## Review Focus

- Two stacks of rival units ordered into the same empty tile arriving on the same tick: exactly one battle, no units left sharing a tile with enemies. (Task 6 test.)
- A wolf whose target building gets a unit on it mid-approach, or whose path crosses a tile a unit has just entered: it re-plans and never ends a tick on a unit's tile. (Task 8 test.)
- Food income dropping below population (e.g. farms burned): population shrinks one per beat without going negative or leaving a building both burned and employed. (Task 3 test.)
- A player whose last settlement is captured: no crash in growth, training, disband refunds or the AI; their units and buildings stay. (Task 7 test.)
- Long sessions: 10 simulated days with 10 wolves and both AIs active complete in under 2 s headless and the state stays under 200 KB of JSON. (Task 10 test.)

---

### Task 1: Rules roster, research times and time constants

**Files:**
- Modify: `game/src/rules/types.ts`, `units.ts`, `buildings.ts`, `techs.ts`, `economy.ts`, `index.ts`, `visuals.ts`
- Create: `game/src/rules/time.ts`
- Test: `game/src/rules/rules.data.test.ts`

**Interfaces:**
- Produces: `RESOURCES = ['food','wood','ore']`; `UnitDef { name; cost; popCost; power; speed; requiresTech?; requiresBuilding? }`; `TechDef { name; description; time; requires; vp? }`; `BuildingDef.researchBonus?: number`; `BuildingDef.maxPerSettlement` kept but meaning "≤ number of settlements you own"; `UNITS = { warrior, horseman }` (horseman requires `horsebackRiding` + `stables`); `BUILDINGS` with `stables` replacing `barracks` (same cost, model `barracks` until a stables model exists) and `library` with `produces: {}`, `researchBonus: 0.25`.
- Produces in `rules/time.ts`: `TIME = { tick: 0.1, dayLength: 180, beat: 60, defaultDays: 10, dayOptions: [6, 8, 10, 12], aiInterval: 4, offRoadFactor: 2, nightAngle: 95 }`, `WOLVES = { speed: 3, huntRadius: 6, fearRadius: 0, burnTime: 10, spawnMinDistance: 4, smoulder: 20 }`, `RESEARCH = { baseRate: 1 }`.
- Produces in `visuals.ts`: `VISUALS = { fps: 30 }`, `TORCHES = { max: 48, shadows: 4, shadowZoom: 2.2, radius: 1.6 }` (radius in tile sizes).

- [ ] **Step 1: Write the failing test** `rules.data.test.ts`: `RESOURCES` equals `['food','wood','ore']`; `Object.keys(UNITS)` equals `['warrior','horseman']`; `UNITS.horseman.power === 3 * UNITS.warrior.power`; `UNITS.horseman.speed === 12`, `UNITS.warrior.speed === 6`; `'barracks' in BUILDINGS === false`, `BUILDINGS.stables` defined; `TECHS` keys exclude `archery` and `bronzeWorking`; `TECHS.pottery.time === 60`, `TECHS.philosophy.time === 720`; sum of tech times `=== 2580`; `TIME.dayLength === 180`.
- [ ] **Step 2: Run** `cd game && npx vitest run src/rules/rules.data.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement the rule tables.** Drop `science` from settlement yields, capital bonus and starting resources; `settlementPop` stays 3 (now: villagers moved to a new settlement).
- [ ] **Step 4: Run the test** — Expected: PASS. Engine/UI won't typecheck yet; that's fixed by Tasks 2–7 and 11. Keep `npx tsc --noEmit -p .` errors confined to `engine/`, `ui/`, `render/`.

### Task 2: Clock state, tick loop and player-agnostic actions

**Files:**
- Modify: `game/src/engine/state.ts`, `game/src/engine/actions.ts`
- Create: `game/src/engine/sim.ts` (tick orchestration), `game/src/engine/sun.ts`
- Test: `game/src/engine/sim.test.ts`

**Interfaces:**
- Produces in `state.ts`: `GameState` drops `turn`, `maxTurns`, `current`, `reports`, `TurnReport`; adds `time: number`, `maxDays: number`, `beats: number` (beats paid so far), `lastBeat: [BeatReport | null, BeatReport | null]` where `BeatReport { player; time; gained: Record<Resource, number> }`; `LogEntry { time; player: PlayerId | null; text }`; `BattleReport.turn` → `time`. `NewGameOptions { maxDays; players }`. `Unit` replaces `movesLeft` with `path: number[]` and `progress: number` (0–1 of the current step) and `stepTime: number` (seconds this step takes).
- Produces in `actions.ts`: `applyAction(world, state, player: PlayerId, action: Action): GameState`; `endTurn` removed; `startGame` removed (no-op start).
- Produces in `sim.ts`: `tick(world: World, state: GameState): GameState` (clones once, advances `time` by `TIME.tick`, then runs in order: `advanceUnits`, `advanceWolves`, `advanceBurns`, `advanceResearch`, `advancePopulation`, `payBeats`, `runAis`, `checkEnd`); `runFor(world, state, seconds): GameState` for tests.
- Produces in `sun.ts`: `sunDirection(time: number, phase: number): [number, number, number]` (rotates around +Y, one turn per `dayLength`), `isDark(tile: Tile, time: number, phase: number): boolean`, `sunPhaseFor(world: World): number` (sun starts 15° past dawn for the capitals' mean longitude). Store `sunPhase` on `GameState` at creation.

- [ ] **Step 1: Write failing tests** in `sim.test.ts`:
  - `tick advances time by 0.1`: after one `tick`, `state.time` ≈ 0.1.
  - `production beat pays every 60 s`: from a fresh game, `runFor(world, s, 59.9)` leaves resources unchanged; `runFor(…, 60.05)` adds `income(world, s, 0)` once; `beats === 1`.
  - `game ends at maxDays`: `maxDays: 1` → after `runFor(180.1)`, `status === 'ended'`.
  - `actions take a player`: `applyAction(world, s, 1, { type: 'buildRoad', tile })` succeeds for player 1 while time runs (no "not your turn").
  - `sun`: `isDark(capitalTile, 0, sunPhaseFor(world))` is false for both capitals; a tile at the opposite longitude is dark at time 0; after `dayLength / 2` the capitals are dark.
- [ ] **Step 2: Run** `npx vitest run src/engine/sim.test.ts` — FAIL.
- [ ] **Step 3: Implement** state/actions/sim/sun per Interfaces. `payBeats` fires when `Math.floor(time / TIME.beat) > beats` and pays `incomeSources` for both players, writing `lastBeat`.
- [ ] **Step 4: Run** — PASS.

### Task 3: Population lives in settlements

**Files:**
- Modify: `game/src/engine/state.ts`, `logic.ts`, `actions.ts`, `sim.ts`
- Create: `game/src/engine/population.ts`
- Test: `game/src/engine/population.test.ts`

**Interfaces:**
- Produces: settlement structure gains `villagers: number`, `growth: number` (seconds toward the next villager). `PlayerState.population` removed. Building structure gains `burned?: boolean`, `burnedAt?: number`.
- Produces in `population.ts`: `totalPop(state, p): number` (villagers + living buildings + units); `popCap(world, state, p): number` (= `floor(food income / ECONOMY.foodPerPop)`); `roadDistances(world, state, from: number): Map<number, number>` (BFS over road-like tiles: road, bridge, building, settlement, any owner; `from` itself counts as distance 0 even if bare); `nearestSettlementWith(world, state, p, tile, need: number): number | null`; `takeVillagers(world, state, p, tile, n): number | null` (removes from the nearest settlement with `n` free; returns its tile); `returnVillager(world, state, p, tile): void` (nearest own settlement by road, else capital, else any own settlement, else lost); `advancePopulation(world, state)` (each settlement's `growth += TICK` while `totalPop < popCap`, at `TIME.beat` → `villagers++`, `growth = 0`); shrink at each beat when `totalPop > popCap`: −1 from the settlement with most villagers, else burn the owner's newest living building.
- Changes: `train` consumes 1 villager from that settlement (soft fail "No free villagers here"); `buildBuilding` and `restore` call `takeVillagers(…,1)` (soft fail "No free villager can reach this"); `foundSettlement` moves 3 villagers (new settlement starts with `villagers: 3`); `disband`/`disbandUnit` call `returnVillager` (burned buildings return none). Capital starts with `villagers: ECONOMY.startingPopulation` minus starting units.

- [ ] **Step 1: Write failing tests**:
  - `settlement grows one villager per 60 s while under cap` and `growth pauses at cap` (set food income so cap = total, run 120 s, villagers unchanged).
  - `train takes a villager from that settlement` (villagers −1, unit appears there).
  - `a building takes its villager from the nearest settlement by road` (two own settlements, building next to a road two tiles from B and five from A: B −1).
  - `founding moves 3 villagers` (source −3, new settlement `villagers === 3`).
  - `disbanding a unit returns its villager to the nearest settlement`.
  - Review Focus: `food shortfall shrinks one per beat and never below zero` (burn all farms; after 5 beats `totalPop` dropped by ≤5, all counts ≥0, no building is both burned and counted in `totalPop`).
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS.

### Task 4: Placement next to any road and per-settlement limits

**Files:**
- Modify: `game/src/engine/logic.ts` (`checkBuilding`)
- Test: `game/src/engine/placement.test.ts`

**Interfaces:**
- Changes: `checkBuilding` requires a neighbor that is road-like (road, bridge, building or settlement, any owner) instead of `nextToOwnSettlement`; building on a road tile still allowed; `maxPerSettlement` becomes `countBuildings(p, b) < settlements(p) * maxPerSettlement` (hard reason "One per settlement you own").
- [ ] **Step 1: Failing tests:** farm on plains 4 road-tiles from any settlement, next to a road → `null`; same tile with no road neighbor → hard "Must be next to a road"; second Library with one settlement → hard reason; with two settlements → allowed.
- [ ] **Step 2–4:** run FAIL → implement → run PASS.

### Task 5: Research over time

**Files:**
- Modify: `game/src/engine/state.ts`, `logic.ts`, `actions.ts`, `sim.ts`
- Test: `game/src/engine/research.test.ts`

**Interfaces:**
- Produces: `PlayerState.research: Partial<Record<TechId, number>>` (seconds banked per tech); `researching` kept. `researchRate(state, p): number` = `RESEARCH.baseRate + 0.25 × living libraries`. `advanceResearch(state)` adds `TICK × rate` to the current tech; at `≥ TECHS[t].time` the tech is learned, `researching = null`, log line.
- `research` action only sets `researching` (switching keeps banked seconds).
- [ ] **Step 1: Failing tests:** pottery done after 60 s (not at 59.9); switching from mining at 30 s to pottery and back keeps 30 s on mining (done 30 s later); one living library → pottery in 48 s; burned library gives no bonus; prerequisites still enforced.
- [ ] **Step 2–4:** FAIL → implement → PASS.

### Task 6: Real-time unit movement

**Files:**
- Modify: `game/src/engine/logic.ts` (movement section), `actions.ts` (`move`), `sim.ts`
- Create: `game/src/engine/movement.ts`
- Test: `game/src/engine/movement.test.ts`

**Interfaces:**
- Produces in `movement.ts`: `findPath(world, state, from, to): number[] | null` (BFS over `isTraversable`, excluding `from`, ending at `to`); `stepSeconds(state, from, to, speed): number` (`60 / speed`, × `TIME.offRoadFactor` when `isOffRoadStep`); `advanceUnits(world, state)`: each moving unit `progress += TICK / stepTime`; at ≥1 the unit arrives at `path[0]` (via `arrive`, Task 7), shifts the path, sets the next `stepTime`. All units given one order move as a stack: `move` sets the same `path` and per-step speed `min(speed)` on each.
- `move { unitIds, to }`: units must share a tile and be yours; path must exist (hard "No road there"); replaces any current order. `reachableTiles` → `reachableTiles(world, state, units): Map<number, { path; kind: 'move'|'attack' }>` without move limits (used for highlights).
- `unitPosition(world, unit): THREE-free [x,y,z] lerp` lives in render (Task 12), not here.
- [ ] **Step 1: Failing tests:** warrior on road travels 3 road tiles in 30 s (6/min) and is mid-step at 29 s; horseman stack with a warrior moves at 6/min; a step into a settlement takes 20 s for a warrior; a new order mid-step replaces the path; Review Focus: `two rival stacks entering one empty tile on the same tick fight once` (exactly one `BattleReport`, no tile ends with both owners' units).
- [ ] **Step 2–4:** FAIL → implement (arrival collision handled by processing arrivals per tile after all progress updates) → PASS.

### Task 7: Duel combat, captures and units burning buildings

**Files:**
- Modify: `game/src/engine/logic.ts` (combat), `actions.ts` (remove `resolveBattle`/`captureEmpty` from actions), `state.ts`
- Create: `game/src/engine/combat.ts`, `game/src/engine/burning.ts`
- Test: `game/src/engine/combat.test.ts`

**Interfaces:**
- Produces in `combat.ts`: `duelWinChance(att: number[], def: number[], fort: number): number` (DP over i,j: each duel strongest vs strongest, defender power + fort, attacker wins with `a/(a+d)`); `arrive(world, state, units: Unit[], tile)` — if rival units on tile → `fight` (duels with `rngStep`, report pushed); if attackers win (or no defenders) and tile is a rival settlement → capture: one attacker consumed (+1 villager), settlement owner changes, `capital = false`, villagers kept; rival building → units stand there and `startBurn(state, tile, attackerOwner)`; rival fortified hex → captured.
- Produces in `burning.ts`: building gains `burning?: { by: PlayerId | 'wolf'; since: number }`; `advanceBurns(world, state)`: burns when `time - since ≥ WOLVES.burnTime` and the attacker is still on the tile and no owner unit is there → `burned = true`, `burnedAt = time`, worker lost (not returned); burning cancelled when the attacker leaves or an owner unit arrives (arrival of an owner unit onto a tile with rival units is a battle first). `restore` action: own burned building, takes 1 villager, clears `burned`.
- Burned building effects: `incomeSources`, `researchRate`, `victoryPoints`, `checkTrain` (stables) all skip `burned`.
- [ ] **Step 1: Failing tests:** `duelWinChance([1],[1],0) === 0.5`; `([1],[1,1],0) === 0.25`; `([3],[1],0) === 0.75`; `([1,1],[3],0) ≈ 0.4375`; a warrior entering an undefended rival settlement is consumed, settlement changes owner with villagers +1 and `capital false`; a unit on a rival farm for 10 s burns it (9.9 s: not yet) and the owner's `totalPop` drops by 1; an owner unit arriving cancels the burn; `restore` brings production back next beat; Review Focus: `losing your last settlement doesn't crash` (capture the only settlement, run 120 s, no throw, the loser's units still exist).
- [ ] **Step 2–4:** FAIL → implement → PASS.

### Task 8: Wolves

**Files:**
- Create: `game/src/engine/wolves.ts`
- Modify: `game/src/engine/state.ts`, `sim.ts`
- Test: `game/src/engine/wolves.test.ts`

**Interfaces:**
- Produces: `Wolf { id; tile; path: number[]; progress: number; target: number | null; fleeing: boolean }`; `GameState.wolves: Wolf[]`, `nextWolfId`, `wolvesSpawned: number`. `advanceWolves(world, state)`: spawn when `floor(time / dayLength) + 1 > wolvesSpawned` and a dark walkable tile ≥ `spawnMinDistance` from every settlement exists (random via `rngStep`; retry next tick if none); wolves on lit tiles do nothing; dark wolves: if on a target building → `startBurn(…,'wolf')` and wait; else plan to the nearest living, unguarded building within `huntRadius` by walking distance over walkable land avoiding unit tiles (radius `fearRadius`); else wander to a random walkable neighbor; step speed `WOLVES.speed` tiles/min; before entering a tile re-check it has no unit (re-plan otherwise); a unit arriving on a wolf's tile drives it off (`fleeing`: path to a random dark walkable tile ≥2 away, burn cancelled).
- Wolves ignore settlements, roads and bridges as targets; walkable = plains, desert, forest.
- [ ] **Step 1: Failing tests:** no wolves before day 1's spawn and exactly `d` wolves after `d` days (when tiles allow); a wolf in daylight doesn't move for 30 s; a dark wolf 3 tiles from an unguarded farm reaches it and burns it; a wolf never ends a tick on a unit's tile over a 2-day run with units patrolling (Review Focus); a guarded farm (unit on it) is never targeted; a unit arriving drives the wolf off and the farm survives.
- [ ] **Step 2–4:** FAIL → implement → PASS.

### Task 9: Capitals in the same daylight

**Files:**
- Modify: `game/src/engine/mapgen.ts` (`pickStarts`)
- Test: `game/src/engine/world.test.ts`

**Interfaces:**
- Changes: `pickStarts` chooses, among walkable-land pairs, the pair maximizing walking distance subject to `|longitude difference| ≤ 60°` (longitude = `atan2(z, x)`); falls back to the unconstrained pick if none ≥ 8 tiles apart.
- [ ] **Step 1: Failing test:** for seeds 1–20, both starts' longitudes differ by ≤ 60° and their walk distance ≥ 8.
- [ ] **Step 2–4:** FAIL → implement → PASS.

### Task 10: Real-time AI

**Files:**
- Modify: `game/src/engine/ai.ts`, `sim.ts`
- Test: `game/src/engine/ai.test.ts` (replace AI parts of `rules.test.ts`)

**Interfaces:**
- Produces: `runAi(world, state, p): GameState` (replaces `runAiTurn`): up to 6 actions per call using existing economy scoring (science removed, research by `chooseResearch` when idle); military: move a stack toward a rival target when `duelWinChance ≥ 0.55`; at night, if wolves exist, send an idle unit to the most valuable unguarded building cluster or to a building a wolf targets; restore burned buildings when a villager can reach. `sim.runAis` calls it for AI players whenever `time` crosses a multiple of `TIME.aiInterval`.
- [ ] **Step 1: Failing tests:** AI-vs-AI for seeds 3, 11, 2024 over 10 days: someone has ≥2 settlements, no throw; Review Focus: `10-day game runs headless under 2 s` and `JSON.stringify(state).length < 200_000`.
- [ ] **Step 2–4:** FAIL → implement → PASS. Delete obsolete turn-based tests from `rules.test.ts`, porting still-valid ones (roads, bridges, upgrades, fortifications, disband) to the new signatures.

### Task 11: Simulation sweep (wolf speed, game length)

**Files:**
- Create: `game/src/engine/simulate.test.ts` (skipped unless `SIM=1`)

**Interfaces:**
- Consumes: `tick`, `runAi`, `createInitialState`.
- Prints a table per `WOLVES.speed ∈ {2,3,4,6}` over seeds 1–8, 12 days each: per player average buildings burned, day of first burn, share burned at day 10, settlements/VP by day 4/6/8/10/12, techs learned by day 10.
- [ ] **Step 1: Write the sweep** and run `SIM=1 npx vitest run src/engine/simulate.test.ts`. Expected: table printed, run under 60 s.
- [ ] **Step 2: Set `WOLVES.speed`** to the value meeting the spec's target (first burn ≈ day 2–3, 10–25% burned when lightly defended) and record the results and suggested `defaultDays`/`dayOptions` for the report to Ben.

### Task 12: Real-time game loop and UI

**Files:**
- Modify: `game/src/ui/useGame.ts`, `Hud.tsx`, `TechPanel.tsx`, `TilePanel.tsx`, `BattleCard.tsx`, `MainMenu.tsx`, `RulesPanel.tsx`, `GameOver.tsx`, `App.tsx`
- Delete (with Ben's OK at report time, else leave unused): `game/src/ui/TurnCard.tsx`
- Create: `game/src/ui/BeatToast.tsx`, `game/src/ui/clock.ts`

**Interfaces:**
- `useGame`: a `requestAnimationFrame` loop accumulates real time and runs `tick` (max 10 per frame), paused while the main/pause menu is open or the game ended; `dispatch(action)` = `applyAction(world, state, me, action)`; online wiring removed (api.ts kept); `NewGameConfig { seed; maxDays }`.
- `clock.ts`: `dayOf(time)`, `dayFraction(time)`, `nextBeatIn(time)`.
- HUD: "Day 3/10" + sun/moon icon for the capital's light + thin day bar + "next harvest 0:42"; no End turn. Resources: food, wood, ore.
- TechPanel: current tech progress bar + time left; list with times; pick/switch.
- TilePanel: units show ⚔️ power and 🐎 speed; Move sends `move`; burned building shows "Burned" + Restore; settlement shows villagers and growth time.
- BattleCard: non-modal (corner card, auto-hides after 6 s, tap to dismiss).
- MainMenu: length in days from `TIME.dayOptions`; Online toggle disabled with "coming back soon".
- RulesPanel: generated from the new tables (time, wolves, population, combat sections).
- [ ] **Step 1:** Implement; `npx tsc --noEmit -p .` → 0 errors; `npm test` → all pass.
- [ ] **Step 2:** Headless Chrome check (scratchpad `shot/`): start a game, wait 65 s of game time via `__tp` fast-forward hook (`window.__tp.runFor(seconds)`), screenshot HUD and toast.

### Task 13: Sun, darkness, shadows and 30 fps

**Files:**
- Modify: `game/src/render/Scene.tsx`, `Planet.tsx`, `Models.tsx`, `TerrainProps.tsx`, `Structures.tsx`, `Clouds.tsx`
- Create: `game/src/render/Sun.tsx`, `game/src/render/useTicker.ts`

**Interfaces:**
- `useTicker(fps)`: one shared invalidate interval (`VISUALS.fps`), replacing the ones in Planet/Clouds.
- `Sun({ state })`: sun disc + glow sprite at `sunDirection × 60`; `directionalLight` from the sun with `castShadow`, 2048 shadow map, ortho camera covering radius 6; hemisphere light lowered (night side ~10% brightness, faint blue moonlight). `CameraLight` removed. Canvas `shadows`.
- Ground mesh `receiveShadow`; instanced models, props, walls, bridges `castShadow` + `receiveShadow`.
- [ ] **Step 1:** Implement; screenshots at day fraction 0.25 (capitals lit, shadows visible) and 0.75 (capitals dark, much darker than day). Check typecheck/tests.

### Task 14: Moving units, torches, wolves, fire, burned look, villager labels

**Files:**
- Modify: `game/src/render/Units.tsx`, `Planet.tsx` (torch uniforms), `Structures.tsx`, `Models.tsx`, `Scene.tsx`, `models/build_models.py`
- Create: `game/src/render/Torches.tsx`, `Wolves.tsx`, `Fire.tsx`, `SettlementLabels.tsx`; `game/public/models/wolf.glb` (via `npm run models:export`)

**Interfaces:**
- `unitWorldPosition(world, unit): THREE.Vector3` — lerp between `tileTop(unit.tile)` and `tileTop(path[0])` by `progress`, offset by stack spot.
- `Planet` ground shader: `uniform vec3 uTorches[48]; uniform int uTorchCount; uniform float uTorchRadius;` adds warm light `(1 - smoothstep(0, r, dist))²` scaled by darkness (`1 - sun lighting`) to the diffuse color.
- `Torches`: picks the 4 units nearest the screen center when camera distance < `TORCHES.shadowZoom × PLANET_RADIUS`; one `pointLight castShadow` each (shadow map 256), warm `#ffb057`, small flicker.
- `Wolves`: wolf glb instances (`addPlacement`), emissive eyes as separate small spheres or glow sprites; opacity fades over 2 s when the tile goes light/dark; hidden in daylight.
- `Placement.burned?: boolean` → `ModelGroups` draws burned placements with a darkened clone of each material (`color × 0.15`, team parts too).
- `Fire`: flame (additive orange) + smoke sprites on tiles with `burning`, and light smoke for `WOLVES.smoulder` s after `burnedAt`.
- `SettlementLabels`: drei `Html` above each settlement: villager count + SVG ring spinner showing `growth / TIME.beat` (static ring when paused at cap).
- Blender: `make_wolf()` in `build_models.py` (low-poly grey body ~0.6 tall, separate `eyes` material named `eyes` for emissive), exported to `wolf.glb`.
- [ ] **Step 1:** Implement; screenshots at night: torch pools around units, wolves with glowing eyes, a burning and a burned farm, labels with spinners. Typecheck and tests pass.

### Task 15: Docs and report

**Files:**
- Modify: `docs/superpowers/specs/2026-12-15-tiny-planet-poc-design.md` (rules summary), `README.md` (online paused note)
- [ ] **Step 1:** Update docs to the real-time rules; final `npx tsc --noEmit -p .` and `npm test`; report results, sweep table, recommended wolf speed and game length to Ben.
