# Wolf Hunting, Survival Endgame and Lean Economy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wolves become huntable (fast, wary, mountain-going, killed when caught), the game ends by elimination instead of points, settlements only house and grow villagers, roads cost ore, and the player can pause.

**Architecture:** Same pure engine (`tick` + `applyAction`) as the real-time build on branch `feat/realtime-day-night`. Movement gains open-land steps; wolves gain flee/catch/pack logic; a `hunt` order re-paths each step; `GameState.result` records the ending. UI adds pause, a hunt button and an elimination game-over screen; all VP display is removed.

**Tech Stack:** TypeScript, React 19, R3F, vitest (unchanged).

**Spec:** `docs/superpowers/specs/2026-12-18-wolves-hunting-endgame-design.md` (on top of `2026-12-18-realtime-day-night-design.md`).

## Global Constraints

- Speeds (tiles/min): warrior 6 on road / 4 open land; horseman 12 / 8; wolf 7 everywhere it can go. Settlement or bare fortified-hex steps ÷2 (as now). Open land = plains, desert, forest without a structure.
- Units never enter mountains, ice, iceMountain, ocean or shallows without a structure. Wolves walk plains, desert, forest, mountain.
- Wolf flees when any unit is within 2 hexes; catching (unit enters a visible wolf's tile, or a wolf reappears at dusk on a unit's tile) kills it, no dice.
- Packs: ≥3 visible wolves within `WOLVES.huntRadius` target an undefended settlement; ≥3 wolves on it for `WOLVES.packBurnTime` = 20 s destroys it (villagers die, a road remains).
- Lose with no settlements; both none → draw ("The wolves won"). Time limit optional: menu No limit (default) / 10 / 15 / 20 days; at the limit most settlements, then most villagers, else draw.
- No VP anywhere: remove `VICTORY`, `victoryPoints`, `largestArmyHolder`, every `vp` field, Monument, Mathematics, Philosophy.
- Settlements produce nothing; each feeds 3 (`ECONOMY.settlementFeeds = 3`); food limit = settlements × 3 + floor(food income ÷ foodPerPop). Capital starts with 4 villagers plus the warrior. Roads cost `{ wood: 1, ore: 1 }`.
- Pause button in the HUD; determinism and "no commits unless asked" rules from the previous plan still hold.

## Review Focus

- A hunt whose wolf is killed by someone else, despawns, or hides mid-chase: the hunters stop cleanly (no stale wolfId, no throw). (Task 4 test.)
- A wolf cornered (all neighbors feared or impassable) while fleeing: it stays put rather than stepping onto troops. (Task 3 test.)
- A settlement destroyed by a pack while units are inside or walking toward it: no orphaned paths through a vanished tile crash the tick. (Task 5 test.)
- Both players eliminated on the same tick: one draw result, `status 'ended'`, no further ticks change state. (Task 6 test.)
- A no-limit game between AIs that never ends: the headless sweep must cap days itself and the UI must keep running (no `maxDays` arithmetic on null). (Tasks 6 and 8 tests.)

---

### Task 1: Lean economy, no points

**Files:** Modify `game/src/rules/{economy,buildings,techs,fortifications,victory,index,types}.ts`, `game/src/engine/{logic,population,state}.ts`; Test `game/src/rules/rules.data.test.ts`, `game/src/engine/population.test.ts`.

**Interfaces:**
- Produces: `ECONOMY.settlementFeeds = 3`, `ECONOMY.roadCost = { wood: 1, ore: 1 }`, `ECONOMY.startingPopulation = 5` (4 villagers + 1 warrior); `settlementYield`/`capitalBonus` removed; `popCap(world, state, p) = settlements×3 + floor(food income / foodPerPop)`. `rules/victory.ts` and all `vp` fields deleted (with Ben's OK to delete the file; otherwise emptied and unexported). `BUILDINGS` without `monument`; `TECHS` without `mathematics`, `philosophy`.
- [ ] **Step 1: Failing tests:** `BUILDINGS.monument` undefined; `TECHS.mathematics`/`philosophy` undefined; no def has `vp`; `ECONOMY.roadCost` equals `{ wood: 1, ore: 1 }`; new game: capital villagers 4, `income(world, s, 0)` all zero, `popCap` 3; a plains farm raises `popCap` by 3.
- [ ] **Step 2–4:** run FAIL → implement (remove victoryPoints/winner/largestArmy from logic; adjust tests that referenced VP) → `npx vitest run` PASS.

### Task 2: Units walk open land

**Files:** Modify `game/src/engine/logic.ts` (movement section), `movement.ts`; Test `game/src/engine/movement.test.ts`.

**Interfaces:**
- Changes: `isTraversable(world, state, tile)` = structure or fort, or open land (`isLand`) with no structure. `stepSeconds(state, world, from, to, speed)`: road-like→road-like `60/speed`; settlement or bare fort on either end `×2`; otherwise (open land on either end) `×1.5`. (Signature gains `world`; update callers.)
- [ ] **Step 1: Failing tests:** a warrior orders across 2 open plains tiles and arrives after 30 s (15 s/step), not 29; a horseman needs 7.5 s per open step; a path never includes a bare mountain; road steps unchanged (existing tests still pass).
- [ ] **Step 2–4:** FAIL → implement → PASS.

### Task 3: Fast, wary wolves that die when caught

**Files:** Modify `game/src/rules/time.ts` (`WOLVES.speed = 7`, `fleeRadius = 2`, `packBurnTime = 20`), `game/src/engine/wolves.ts`, `combat.ts` (`arrive`); Test `game/src/engine/wolves.test.ts`.

**Interfaces:**
- Produces: `wolfWalkable(tile)` (plains, desert, forest, mountain); `killWolf(state, wolfId, by: PlayerId)` (removes it, logs "X's warrior caught a wolf"); in `arrive`, a unit entering a tile with a visible (dark-tile) wolf kills it; in `advanceWolves`, a wolf whose tile turns dark while troops stand on it is killed; flee step = neighbor maximizing min hex distance to troops, ties toward mountains, never onto feared tiles (stay if none).
- [ ] **Step 1: Failing tests:** wolf speed: 3 open tiles in ~25.7 s; a wolf with a warrior 2 tiles away moves away (distance grows) within 10 s; a horseman ordered onto a fleeing wolf's tile over open land catches it within 60 s (wolf count drops, log line); a warrior chasing never catches in 60 s on open land; troops waiting on a hidden wolf's tile kill it at dusk; a wolf can stand on a mountain; cornered wolf (all neighbors feared) stays put and never shares a tile with troops (Review Focus).
- [ ] **Step 2–4:** FAIL → implement → PASS.

### Task 4: Hunt orders

**Files:** Modify `game/src/engine/actions.ts`, `movement.ts`, `state.ts`; Test `game/src/engine/hunt.test.ts`.

**Interfaces:**
- Produces: `Action { type: 'hunt'; unitIds: number[]; wolfId: number }` (units share a tile, are yours, the wolf is visible: hard "Can't see that wolf"); `Unit.hunting?: number` (wolf id). After each arrival (and when idle with `hunting` set) the stack re-paths to the wolf's tile; it stops (clears `hunting` and path) when the wolf is gone, hidden by daylight, or on a tile it can't enter; a normal `move` clears `hunting`.
- [ ] **Step 1: Failing tests:** horsemen hunting a wolf on open land catch it; hunters stop when the wolf climbs a mountain (units idle next to it, `hunting` undefined); hunters stop at dawn; hunt order on a hidden wolf throws; Review Focus: wolf killed by another unit mid-hunt → hunters stop without throwing.
- [ ] **Step 2–4:** FAIL → implement → PASS.

### Task 5: Packs destroy settlements

**Files:** Modify `game/src/engine/wolves.ts`, `burning.ts`; Test `game/src/engine/wolves.test.ts`.

**Interfaces:**
- Produces: settlement gains `ravaging?: { since: number }`; pack targeting as in Global Constraints; `advanceBurns` destroys a settlement when ≥3 wolves have stood on it for 20 s with no troops (structure replaced by `{ kind: 'road' }`, villagers gone, fort entry kept, capital flag gone with it, log "Wolves destroyed X's settlement").
- [ ] **Step 1: Failing tests:** 3 wolves near an undefended settlement at night destroy it after 20 s; 2 wolves don't; a unit arriving stops it (and catches a wolf); Review Focus: units walking toward a destroyed settlement keep going over the road left behind without throwing.
- [ ] **Step 2–4:** FAIL → implement → PASS.

### Task 6: Elimination endgame and optional time limit

**Files:** Modify `game/src/engine/state.ts`, `sim.ts`, `logic.ts`; Test `game/src/engine/sim.test.ts`.

**Interfaces:**
- Produces: `GameState.maxDays: number | null`; `GameState.result: null | { winner: PlayerId | null; reason: 'conquest' | 'wolves' | 'time' }`; `checkEnd` sets `status 'ended'` and `result` when a player has no settlements (other wins, reason `'conquest'` if captured by the other player's last action else `'wolves'`), both none → `{ winner: null, reason: 'wolves' }`, time limit → most settlements, then villagers, else draw (`'time'`). `NewGameOptions.maxDays: number | null`; `TIME.dayOptions = [null, 10, 15, 20]`, `TIME.defaultDays = null`.
- [ ] **Step 1: Failing tests:** capturing the last settlement ends the game with the capturer winning; time limit picks the player with more settlements; both eliminated on one tick → one draw result and further `tick` returns the same state (Review Focus); `maxDays: null` runs past day 20 without ending.
- [ ] **Step 2–4:** FAIL → implement → PASS.

### Task 7: AI for the new rules

**Files:** Modify `game/src/engine/ai.ts`; Test `game/src/engine/ai.test.ts`.

**Interfaces:**
- Consumes: `hunt` action, `result`, open-land movement. Changes: no VP scoring; quarries valued for road ore (ore scarcity already handled by `needWorth`); idle horsemen (or any idle stack within 2 tiles of a visible wolf near our buildings) issue `hunt`; army targets the rival settlement with the fewest defenders; `runAi` returns early when `status !== 'playing'`.
- [ ] **Step 1: Failing tests:** AI-vs-AI seeds 3, 11, 2024 with `maxDays: 12`: no throw, someone ≥2 settlements, at least one wolf killed across the three games; 12-day game under 10 s.
- [ ] **Step 2–4:** FAIL → implement → PASS.

### Task 8: Sweep for pacing and population growth

**Files:** Modify `game/src/engine/simulate.test.ts`.

- [ ] **Step 1:** Report per config (wolf speed 6/7/8, pop growth 1 per 60 s and per 45 s via `TIME.beat`-independent `ECONOMY.growthSeconds`): wolves killed, buildings burned, settlements destroyed by packs, ending reason and day (games capped at 20 days), towns by day 5/10/15. Run `SIM=1 npx vitest run src/engine/simulate.test.ts` in the background; record the table for the report.
- [ ] **Step 2:** Introduce `ECONOMY.growthSeconds = 60` (used by `advancePopulation` instead of `TIME.beat`) so growth can be tuned separately from harvests.

### Task 9: UI — pause, hunting, endings, no points

**Files:** Modify `game/src/ui/{Hud,TilePanel,GameOver,MainMenu,RulesPanel,useGame,clock}.tsx|ts`, `game/src/App.tsx`, `game/src/render/Wolves.tsx`.

**Interfaces:**
- HUD: ⏸ button toggles `game.setPaused`; while paused a centered "Paused · Resume" banner. VP chips replaced by each player's settlement count (🏘️ n). Day counter shows `Day n` (or `Day n/limit`).
- TilePanel: visible wolves on the tile listed ("🐺 Wolf"); with your units selected for moving, tapping a tile with a visible wolf issues `hunt` instead of `move`; units hunting show "hunting".
- GameOver: "You win" / "You lose" / "The wolves won" with the reason and day; New game.
- MainMenu: length options from `TIME.dayOptions` ("No limit", "10 days", …).
- RulesPanel: VP section removed; Goal = elimination; Time & wolves section updated (speeds, fleeing, catching, packs, ambush at dusk); economy text (settlements feed 3, roads cost ore).
- [ ] **Step 1:** Implement; `npx tsc --noEmit -p .` 0 errors; `npm test` passes; headless screenshots: pause banner, hunting a wolf at night, game over.

### Task 10: Docs and report

- [ ] **Step 1:** Update the real-time spec's pointer note and README rules summary; final typecheck + tests; report sweep results and the population-growth recommendation to Ben.
