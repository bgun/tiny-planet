# Wolf hunting, survival endgame and a leaner economy — design

Date: 2026-12-18 · Status: approved and built · Builds on `2026-12-18-realtime-day-night-design.md` (that doc still
applies except where this one changes it).

## Intent

Make wolves something you fight, not just fend off, and make the game about survival and conquest instead of points.
Wolves are quick and wary: warriors can scare them but rarely catch them; horsemen can run them down. A wolf you can't
catch can be ambushed where it vanished at dawn, at the cost of a unit standing idle. The game runs until one village
is left (or the wolves take everything). Settlements become purely homes; resources come from buildings, and roads
cost ore so quarries matter.

## Decided by Ben

- Wolves move faster than warriors and slower than horsemen, and avoid troops. Any unit that catches a wolf kills it.
- Wolves can't be found in daylight; they reappear where they were at night, so units can wait there to kill them.
- Wolves can enter mountains; player units can't (unless a structure is there).
- A unit or stack can target a wolf and follow it until it escapes onto a mountain or day comes; then the units stop.
- Roads cost 1 wood + 1 ore.
- Settlements produce no resources, only villagers.
- A pause button.
- No victory points. The game runs until one player is left, or wolves overwhelm everyone.
- Capitals start with 4 villagers (agreed: 3–5).
- Each settlement feeds 3 people by itself (raises the food limit; not a resource). Agreed.
- You lose when you have no settlements left. Packs of 3+ wolves can destroy an undefended settlement after 20 s.
  If both players lose their last settlement, it's a draw ("the wolves win"). No time limit by default. Agreed.

## Population growth (Ben asked)

Recommendation from the AI-vs-AI sweeps: keep 1 villager per minute per settlement for now. The snowball after day 6
came from settlement count plus settlements producing resources, and the latter is removed here. Re-test with the
updated sweep (below) and adjust then.

## Builder's calls (Claude's; correct any)

1. **Units can walk on open land.** Today troops only travel on structures, which would make chasing or ambushing a
   wolf on open ground impossible. Units may now step onto plains, desert and forest (not mountains, ice or water
   unless a structure is there). Roads stay faster:
   - On roads/bridges/buildings: full speed (warrior 6, horseman 12 tiles/min).
   - On open land (either end of the step off-road): speed ÷ 1.5 (warrior 4, horseman 8).
   - Into or out of a settlement or bare fortified hex: speed ÷ 2, as now.
   - **Wolves: 7 tiles/min everywhere they can go** (faster than a warrior anywhere, slower than a horseman on open
     land, much slower than a horseman on roads).
2. **Wolves are wary.** A wolf with a unit within 2 tiles runs: it steps to the neighbor farthest from troops,
   preferring mountains. Otherwise it hunts as before (buildings within 6 tiles, or a settlement when it's part of a
   pack), or wanders.
3. **Catching.** A unit stepping onto a visible wolf's tile kills it (no dice). At dusk, a wolf reappearing on a tile
   where troops are standing is killed. Wolves never step onto a unit's tile. Hidden (daytime) wolves can't be
   targeted or seen.
4. **Hunt order.** New action `hunt { unitIds, wolfId }` (units sharing a tile, as with moves). The stack re-paths to
   the wolf's current tile after every step. It stops (stands where it is) when the wolf is caught, is on a tile the
   units can't enter (mountain), or is hidden by daylight. The tile panel shows "Hunt" on a visible wolf's tile when
   you have units selected, and wolves are tappable through their tile.
5. **Packs and settlements.** When 3+ visible wolves are within the hunt radius of an undefended settlement (no troops
   on it), they all target it. With 3+ wolves on it for 20 s (`WOLVES.packBurnTime`) the settlement is destroyed: its
   villagers die, the tile is cleared (a road remains so the network isn't cut). Burned settlements can't be restored.
6. **End of game.** Checked every tick: a player with no settlements loses; the other wins. Both with none: draw
   ("The wolves won"). Optional time limit stays in the menu (No limit (default), 10, 15, 20 days); when it runs out,
   the player with more settlements wins, then more villagers, else draw.
7. **No points anywhere.** Victory points and the Largest Army bonus are removed. With them go the things that only
   gave points: the **Monument**, **Mathematics** and **Philosophy**, and the Citadel's VP (Citadel stays for defense).
   Writing still unlocks the Library.
8. **Economy numbers.** Settlement yields and the capital bonus are removed. Starting resources unchanged (food 6,
   wood 8, ore 4). Food limit = settlements × 3 + floor(food income ÷ foodPerPop).
9. **Pause.** A ⏸ button in the HUD pauses the clock and shows a small "Paused" banner with Resume; the menu still
   pauses too.
10. **AI.** Drops VP scoring; hunts visible wolves near its buildings with horsemen (or any idle stack at night when a
    wolf is within 2 tiles of a road it can reach); aims its army at the enemy's weakest settlement; builds quarries
    for road ore.
11. **Sweep.** The balance sweep reports, per wolf speed: wolves killed, buildings burned, settlements destroyed by
    packs, how games end (winner, draw, time limit) and when, so we can judge pacing and population growth.

## Non-goals

- Online play (still paused).
- Units fighting wolves in combat rolls (catching always kills).
- New unit or building types.

## As built (notes for the next round)

- The capital feeds 5 (other settlements 3) so a new game starts exactly at its food limit.
- Settlements may be founded next to buildings too (buildings act as roads). Starting wood is 12.
- Settlements grow a villager every 30 s, up to 3× faster with spare food; buildings are built by a villager who walks
  from the nearest settlement and works 10 s.
- Balance sweep (AI vs AI, 15 days): both sides snowball to 30–45 settlements and games end on the time limit; nobody
  conquers. Settlements feeding people + growing villagers + cheap placement form a loop to rein in next.

## Rebalance: housing and rare settlements (Ben, 2026-12-18)

Settlements are forts and places to raise units, not population engines; a game should stay small enough to manage.

- **Housing caps people.** Capital houses 10, every other settlement 6 (villagers, workers and troops all count).
  People are capped by the lower of food and housing; over either, one leaves per harvest.
- **Only the capital feeds anyone** (5); farms feed the rest. Spare food still speeds growth.
- **Settlements cost all three resources and get much pricier:** 2nd 10 food/wood/ore, then ×2.5 each (25, 63, 157…).
- AI: values farms only while food (not housing) limits it, builds a quarry before its 4th building, keeps room and
  villagers to settle when housing is nearly full, and gives up a building when it's stuck with no ore or no room.
- AI-vs-AI (6 seeds, 12 days): 1–6 settlements per side (mostly 3–5), 10–40 people, 2–10 units; some conquests.
  Some AIs still stall on one settlement on cramped starts.
