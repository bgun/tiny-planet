# Tutorial — design

Date: 2026-12-18 · Status: approved in conversation (Ben) · Will evolve with the game.

## Intent

A brand-new player loses their first games to the AI while still learning the controls. The tutorial walks them
through the first day of a real game, one action at a time, so they learn the actual taps: building (villagers walk
out to build), production, buying villagers, training and moving units, the enemy player, research, and wolves at
night. After a few practice games a human should out-pace the AI; the tutorial only has to get them started.

## Goals, non-goals, anti-goals

- Goal: learn by doing. Each card asks for one action and waits until it's done.
- Goal: it's the first day of an ordinary game, on the same planet every time; at the end the player can keep playing it.
- Non-goal: covering everything (walls, upgrades, bridges, settlements, libraries). The Rules panel covers those.
- Non-goal: saving tutorial progress. Quitting mid-tutorial leaves an ordinary game.
- Anti-goal: a card that can't be completed (blocked by cost, a missing tile, an unexpected game state). Every step
  must be possible from any state the previous steps can leave behind, and the player can always skip.
- Anti-goal: the enemy or a wolf wrecking the player before they've learned to respond.

## Approaches (decided)

- **A. Learn by doing** (chosen, Ben): action cards wait for the player's action; the clock is stopped while a card
  waits.
- B. Guided tour with Next buttons and a self-playing game: rejected; players watch instead of learning the taps.

## Decided (Ben, in conversation)

- Menu order: New game, Resume game (only mid-game), Tutorial, Rules, Map seed (with the dice).
- The tutorial always uses the same map seed.
- Cards, as in the step list below; the user approved the list "for now" and expects to change it as the game evolves.

## The steps

Card kinds: **info** (a Next button; clock stopped), **action** (waits for the player to do something; clock
stopped), **watch** (the clock runs until something happens, then the card advances by itself).

1. **Welcome** (info) — camera on the capital. Explains the capital and the top bar: food, wood, ore, people/housing.
2. **Build a farm** (action) — a highlighted plains tile next to the capital. Done when a farm site exists there (or
   anywhere: any farm counts).
3. **Watch it built** (watch) — the clock runs while a villager walks over and builds; the bubble says "I'm building a
   farm". Done when the farm is standing. Then the card explains production (the ring over the farm, one item at a time).
4. **Build a lumber camp** (action) — the highlighted forest next to the capital. Done when any lumber camp exists
   (site or built). Mentions that forests run out.
5. **New villager** (action) — tap the capital, buy one for 🌾8. Done when the capital's villager count is higher than
   when the card appeared (the clock is stopped, so nothing else changes it).
6. **Train a warrior** (action) — at the capital. Done when the player has more units than at the step's start.
7. **Move it** (action) — select a warrior (either one: you start with one), tap Move, tap the highlighted tile. Done
   when any own unit has a path or stands off the capital.
8. **The enemy** (info) — camera flies to the enemy capital. Explains taking settlements and defending your own.
9. **Research** (action) — open Research and pick any tech. Done when the player is researching something.
10. **Night falls** (watch) — the clock runs to dusk (torches light up). A wolf appears near the player's buildings.
    Done when the wolf is visible. Explains wolves burn unguarded buildings and troops scare them off.
11. **Hunt it** (action) — select a warrior, tap the wolf. Done when an own unit is hunting, or the wolf is gone.
12. **Through the night** (watch) — the clock runs until dawn at the capital, while the hunt plays out. The card says
    troops near buildings keep wolves away. Done at sunrise.
13. **Dawn** (info) — "You made it through day 1." Buttons: **Keep playing** (tutorial ends, ordinary game continues)
    and **Main menu**.

Every card has **Skip tutorial** (ends the tutorial; the game carries on as an ordinary game).

## Behind the scenes (Builder's calls, approved with the step list)

- **Seed 42.** The capital is on plains with 3 free plains tiles and a forest next to it, mountains within two tiles,
  and the enemy capital 6 hexes away.
- **Extra food:** the tutorial starts the player with enough to do every step without waiting (e.g. 🌾40 on top of the
  normal start; the farm and warrior's wood come from the starting 🪵12, the lumber camp costs 🌾3).
- **Quiet enemy:** the AI still builds and researches but sends no troops at the player until the end of day 1 (game
  time), whether the tutorial finishes, is skipped or quit. A time limit, not an on/off flag, so a player who skips
  early still gets the first day in peace and Keep playing at dawn starts day 2 as an ordinary game.
- **A wolf on cue:** the first night's wolf already goes to player 0 (wolves alternate players night by night), but it
  spawns at a fixed time. In the tutorial it spawns once dusk reaches the player's capital, near their buildings, so
  step 10 has a wolf to show while it's dark there.
- **The clock:** a third pause reason, alongside the menu and the player's pause button: the tutorial holds the clock
  while an info or action card is up.
- **Highlight:** the step's target tile gets the existing tile-outline highlight in a pulsing color, and the camera
  flies to it when the card appears.
- **Card placement:** under the top bar, so the bottom tile panel stays usable.
- **Quitting:** quitting mid-tutorial leaves an ordinary game to resume, without cards. Keep playing at the end does the
  same.

## Left to the builder

- Where the tutorial's state lives (UI state vs a flag in GameState). The quiet enemy and the wolf on cue need the
  engine to know a tutorial is running; card progress can stay in the UI.
- Exact card copy (short, plain, one action per card).
- How each step's "done" is detected (checks against the game state are preferred over hooking UI events, so steps
  stay testable).
- Tests: the engine flags (quiet AI, wolf spawn) and each step's done-check against real game states; one scripted
  run through the whole tutorial in the browser.
