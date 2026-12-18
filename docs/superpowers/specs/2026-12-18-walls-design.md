# Walls — design

Date: 2026-12-18 · Status: approved (Ben) · Replaces settlement fortification levels and fortified hexes.

## Intent

Defense becomes something you build on the map: wooden walls you can upgrade to stone. Walls keep wolves out, hold
off attackers for a while, and help the units standing on them. Settlements stop being upgraded.

## Decided by Ben

- Remove settlement upgrades (Stronghold, Fortress, Citadel) and fortified hexes.
- Walls are built on a hex. **Wood fortification** (new research, 2 min) unlocks wooden walls. **Masonry** lets you
  upgrade a wooden wall to stone.
- Walls keep wolves out, take time for attacking units to break, and give defense to units on them.
- **Walls block:** enemy units can't step onto a wall hex. Ordered there, they stop beside it and break it down, then
  can walk in.
- Adjacent walls link up, with a small gate where a road runs through. A wall with no neighboring walls is drawn as a
  wood or stone tower.
- Walls run across roads (perpendicular): the point is to ring your holdings in if you can afford it.

## Builder's calls (Claude's; correct any)

- **Placement:** any land hex that has, or is next to, a road, bridge, or your settlement, building or wall. A wall
  can share its hex with a road, building or settlement. Not where enemy troops stand or on enemy structures.
- **Numbers:**

  | | Cost | Break time (one unit) | Defense for its owner's units |
  |---|---|---|---|
  | Wooden wall | 3 wood | 15 s | +1 |
  | Stone wall (upgrade) | 2 wood + 4 ore | 40 s | +2 |

  More attackers break it faster (each besieging unit adds its seconds). Settlements still give their owner's
  defenders +1; a wall on a settlement adds to that.
- **Breaking in:** a unit whose next step is an enemy wall waits beside it. If the owner has troops on the wall, the
  attackers fight them first (with the wall's bonus). With nobody on it, the besiegers wear it down; when it breaks it's
  gone (a "Breached!" bubble) and they walk in. Paths never route *through* enemy walls; you can only target one.
- **Your own units and villagers** pass your walls freely. **Wolves** never enter any wall hex.
- **Instant to build** (paid on the spot), like the old fortifications. No disband for now.
- **AI:** researches Wood fortification once it has a few buildings, rings its settlements with walls on the hexes
  around them when enemies or wolves are close, and upgrades them to stone once it knows Masonry.
- **Look:** procedural low-poly pieces in wood (brown palisade) or stone (grey), with a team-colored cap on towers.
  Linked walls run from the hex's center to the shared edge; the center piece is a gate when a road, building or
  settlement is there, otherwise a post. A lone wall on a road is a short wall straight across it with a gate; any
  other lone wall is a tower. On a hex with a building or settlement, the wall
  stops short of the center and its tower stands off to one side.
- Engineering now only allows bridges. Masonry's description changes to the stone upgrade.

## Non-goals

- Walls along hex edges, partial walls, or wall HP repair.
- Siege units.

## Forests run out (Ben, 2026-12-18)

- Each forest hex holds 6–8 minutes of a forest lumber camp's wood (36–48, fixed per hex). Once it's all cut the
  forest becomes **stumps**: still a dark green forest hex, drawn with stumps instead of trees.
- Builder's calls: the camp on stumps makes nothing (farms there work as before); the AI disbands such camps. Lumber
  camps on plains (1 wood a minute) are not limited.
