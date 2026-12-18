# Real-time day/night with wolves — design

Date: 2026-12-18 · Status: approved · Amended by `2026-12-18-wolves-hunting-endgame-design.md` (hunting, elimination
endgame, no points, settlements produce only villagers); that doc wins where they differ.

## Intent

Replace turns with a running clock so the game feels dynamic. A day lasts 3 minutes and a game about 30 minutes
(10 days; final length confirmed by testing). The sun circles the equator and is visible in space; the night
side is genuinely dark. Wolves roam the dark and burn undefended buildings, so players must place troops (whose
torches light the ground) to protect their economy. Research becomes a race against the clock: one tech at a time, and
not enough time to get them all, so players must choose.

This is a test of the day/night/wolf model. Ben has further ideas for unit interactions and new building types that
come after this lands; keep the code ready for them, but don't build them.

## Goals

- Continuous time, simultaneous play: both sides act whenever they like. No turns, no End turn.
- Sun orbiting the equator, visible in the sky; strong lighting contrast; per-location night.
- Wolves: glowing eyes, slow, active only at night, accumulate (one more each day), avoid troops, hunt undefended buildings.
- Burned buildings: blackened, produce nothing, their villager dies; a villager can restore them.
- Unit torches that light their hex and a little around it.
- Production and population growth on a beat every 60 s.
- Time-based research, one tech at a time.
- Headless simulation tests that pick a wolf speed and suggest a game length.

## Non-goals (for now)

- Online play. It is hidden (shown as "coming back soon") until the real-time model is proven; the Supabase code stays.
- New building types and new unit interactions (Ben's next ideas).
- Rebalancing beyond what's needed to make a 30-minute game playable; balance is tuned as we go.
- Fighting wolves. Troops repel wolves only by being there.

## Anti-goals

- Wolves so strong that an AI or new player's economy collapses before day 3, or so weak they never matter.
- A stuttering or slow phone: the real-time look must stay smooth on iPhone (no per-unit real lights).
- Losing determinism: the same seed and the same timed actions must give the same game.

## Approaches considered

1. **Fixed-step simulation (chosen).** The engine advances in fixed 0.1 s ticks: `tick(world, state)` moves units and
   wolves, advances the sun, research and production. Player actions are applied between ticks, as today. Deterministic,
   simple, and the whole game can be simulated headless in well under a second for tests.
2. Event-driven (compute arrival times, jump to the next event). More precise but much harder once wolves react to
   units; no benefit at this scale.
3. Keep turns and add a clock on top (moves refill on a timer). Rejected by Ben: units should just move at a speed.

## Time and the sun

- `state.time` in seconds (advanced in `TICK = 0.1 s` steps). `DAY_LENGTH = 180 s`. The UI shows "Day N" and a
  sun/moon marker; the game ends at `maxDays` (default 10, confirmed by testing).
- The sun direction rotates around the planet's Y axis (equatorial orbit) once per day. A tile is **in night** when the
  angle between its center and the sun is past ~95° (a little dusk margin). Night is local: half the planet is dark at
  any time.
- Rendering: a bright sun disc + glow sprite far out in the sky on the sun direction; the main directional light comes
  from the sun (replacing the camera-following light); ambient/hemisphere light is cut so the night side is much darker
  (a faint blue moonlight so shapes stay readable).
- The game starts with both capitals in morning light. *(Builder's call)* Map generation picks capitals within ~60° of
  longitude of each other (far apart north–south instead), so one sun phase lights both; the sun starts just past
  their dawn.

## Production and population (every 60 s)

- A production beat fires each time `time` crosses a multiple of 60 s (3 per day, 30 per 10-day game, matching
  today's 30-turn balance). On each beat each player gains resource income (existing `incomeSources`).
- Burned buildings contribute nothing.
- The turn-start card is replaced by a small, non-blocking toast ("+6 🌾 +3 🪵 …") per beat for the human player.

## Population lives in settlements

- Each settlement holds its own **free villagers**, shown above it as a number with a spinner counting down to the
  next one.
- Each settlement gains 1 villager every 60 s (its own timer). **Food still caps growth:** if the player's food income
  can't feed another villager (total villagers, free and employed, ≥ floor(food income / foodPerPop)), every timer
  pauses. If food income falls below upkeep, the player loses a villager per beat, taken from the settlement with
  the most free villagers (then from a building, which goes idle as if burned).
- **Training a unit** uses a free villager from that settlement (units only appear at settlements).
- **A new building** (and restoring a burned one) takes a villager from the nearest settlement by road that has one
  free; none reachable means it can't be built.
- **Founding a settlement** takes its 3 villagers from the nearest settlement by road that has 3 free.
- Disbanding a building or unit returns its villager to the nearest settlement by road (or the capital).
- A **captured** settlement keeps its free villagers, who now belong to the attacker; the attacking unit becomes one
  more villager there. Buildings elsewhere and their workers stay with their owner.

## Units: movement in real time

- `moves` is replaced by `speed` (tiles per minute on road). Starting values: warrior 6, horseman 12. Movement off road (a step starting or ending on a settlement/fortified hex, as today's "speed 1" rule)
  takes 2× as long per step.
- A move order sets a path (existing pathfinding over traversable tiles). Units step tile to tile; the unit's position
  is interpolated for rendering. A stack moves together at its slowest member's speed. A new order replaces the old.
- Combat is described under "Combat between players" below.
- Training, building, etc. work as today but any time, with no per-turn limits.

## Combat between players

- **Automatic:** a battle starts whenever a unit or stack moves into a hex held by rival units (orders can't target
  "attack"; they just try to occupy the hex). Resolved instantly when the stack arrives.
- **Duels:** the battle is a series of one-on-one duels. Each duel pits each side's strongest surviving unit; a unit
  wins with chance `its power / (its power + rival's power)`, and the loser dies. The battle ends when one side has no
  units left. Equal units are 50/50; one warrior against two must win twice in a row (25%).
- **Power:** Warrior 1, Horseman 3 (a horseman beats a warrior 75% of the time).
- Fortifications *(builder's call, to revisit)*: a defending unit adds its settlement's or fortified hex's defense to
  its power in each duel, as today.
- The battle card shows the result to both players without pausing.

### Units against buildings and settlements

- An enemy unit standing on an undefended rival building burns it after `BURN_TIME` (10 s), just like a wolf. The
  owner can stop it by moving a unit onto the hex, which starts a battle.
- An enemy unit entering an undefended rival settlement captures it: the settlement changes sides and the attacking
  unit is consumed, becoming 1 villager of the captured settlement. A capital stops being a capital.

## Torches

- Every unit carries a torch: warm light on its hex with a soft falloff reaching about one hex beyond. Visible mainly
  at night.
- Rendered in the ground shader from a uniform array of up to 48 light positions (nearest to the camera if there are
  more) rather than real Three.js lights, for phone performance.
- **Torch shadows:** only the `TORCH_SHADOWS` (4) torches nearest the screen center cast real shadows (point lights
  with shadow maps), and only when zoomed in. Tunable.

## Sun shadows

- The sun is a directional light with one shadow map covering the lit hemisphere. Terrain props, units, buildings,
  walls and bridges cast and receive shadows. Soft and slightly blocky edges are acceptable.

## Fire

- A burning building (a wolf or enemy unit attacking it during the 10 s) shows flickering flame and smoke sprites
  and a warm glow; a burned building smoulders with a little smoke for a while after.

## Frame rate

- With constant motion the scene redraws continuously, capped at 30 fps (`VISUALS.fps`), to save battery.

## Wolves

- Neutral. A new wolf spawns each day at local dusk on a random land tile in the dark, at least 4 tiles from any
  settlement. Wolves start the game at 0 and accumulate.
- **Only active in the dark.** When its tile enters daylight a wolf freezes and is hidden; it reappears where it was
  when its tile is dark again.
- Moves slowly over walkable land (plains, desert, forest; not mountains, ice or water), at `WOLF_SPEED` tiles per
  minute — chosen by the tests below (expected range 2–5).
- Never enters a tile with any unit (Ben's wording). Tunable `WOLF_FEAR_RADIUS`, default 0. *(Builder's call: a radius
  of 1 would let one unit guard a whole cluster of buildings.)*
- **Hunting:** if a living building (not a settlement) with no unit on its tile is within 6 tiles, the wolf paths to
  it; otherwise it wanders randomly. Arriving on the building tile it attacks for `WOLF_BURN_TIME` (10 s); if no unit
  arrives in that time, the building burns. A unit arriving drives the wolf off (it retreats to a random dark tile 2+
  tiles away).
- Settlements are not attacked (walls). Roads and bridges are ignored.
- Rendering: a small low-poly wolf model (added to `models/build_models.py`) with emissive yellow eyes and a faint glow
  sprite so they read in the dark; they fade in/out at dusk and dawn.

## Burned buildings

- `building.burned = true`: produces nothing, drawn blackened (a dark material override), no villager (the villager working
  there dies).
- **Restore** action on a burned building: costs 1 free villager from the nearest settlement by road (no
  resources), clears `burned`.
- Upgrading and disbanding a burned building: upgrade is blocked until restored; disband refunds as today.
- A burned building still counts as a road for movement.
- *(Builder's call)* A burned building loses all its effects: no VP, no research speed-up, and burned Stables don't
  unlock horsemen. It still counts toward building limits and employs nobody.

## Research

- The `science` resource is removed (settlement yields, capital bonus and libraries lose it).
- Each tech has `time` in seconds instead of `cost`. A player picks one tech; progress accrues continuously.
  Switching keeps the progress made on the old one. Prerequisites unchanged.
- Every player researches at a base rate of 1.0, capital or not *(builder's call)*. Libraries add +25% each (still max
  1 per settlement).
- Starting times (sum ≈ 43 min, so a player gets well short of the whole tree in a 30-minute game; tuned with the
  simulation tests): pottery 60, mining 60, masonry 180, writing 240, horseback riding 300, engineering 420,
  mathematics 600, philosophy 720.
- Tech VP unchanged.

## AI

- Runs its decision logic every ~4 s of game time instead of once per turn, issuing a few actions per run (the existing
  scoring, minus turn-specific parts). Movement orders become paths.
- New behaviors: keep one unit near each cluster of buildings at night when wolves exist (or on the building a wolf is
  heading to); restore burned buildings when it has a free villager.

## Building placement and the roster

- **Buildings may go next to any road** (roads, bridges, buildings and settlements all count as road), no longer only
  next to a settlement. Easier to find good production spots; a spread-out village is harder to guard from wolves.
  Placement still needs a land tile the building allows, and building on a road tile stays allowed.
- Limits that were "max 1 per settlement" (Library, Stables, Monument) become "at most as many as you have
  settlements" *(builder's call)*.
- **Removed:** Swordsman, Archer, Barracks, Bronze Working, Archery. Mining stays (it unlocks the Mine upgrade).
- **Barracks become Stables:** a building that unlocks Horsemen (with Horseback Riding). Units are now Warrior
  (slow) and Horseman (fast). Same Barracks cost and model for now.
- The AI, rules panel and tests drop the removed items.

## UI changes

- HUD: "Day 3 · 🌙" with a thin day progress bar and time to the next production beat; End turn removed.
- Research panel: one current tech with a progress bar and time left; choose/switch.
- Production toast replaces the turn card. Battle card no longer blocks the game.
- Tile panel: Restore button on burned buildings; units show speed instead of moves; Move sends a path order.
- Main menu: game length in days (options from testing); Online hidden behind "coming back soon".
- The game runs while menus/cards are open except the main/pause menu, which pauses.

## Simulation tests (to pick numbers)

Headless AI-vs-AI runs over several seeds in vitest (or a script), using `tick()`:
- For `WOLF_SPEED` ∈ {2, 3, 4, 6}: buildings burned per player per game, day of first burn, share of buildings burned
  by game end, and how often the AI's economy stalls. Target: first burn around day 2–3, 10–25% of buildings burned
  over a game when lightly defended, near zero when each cluster has a guard.
- Game length: VP and settlement counts by day, to suggest a default `maxDays` (expected about 10) and the menu options.
- Results reported to Ben with recommendations; constants live in `rules/` for tuning.

## Left to the builder

- Exact data shapes, how unit positions are interpolated for rendering, and how the torch uniform array is fed.
- Whether pathfinding for wolves and units shares code.
- Fixing or rewriting existing tests broken by the removal of turns.
- Sun/glow visuals and exact night darkness, within the goals above.
