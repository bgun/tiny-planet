# Models

Low-poly models for the game, editable in Blender (5.1+).

| File | Models |
|---|---|
| `units.blend` | warrior, archer, swordsman, horseman |
| `settlements.blend` | settlement_1 (Settlement) … settlement_4 (Citadel), wall (fortified-hex segment) |
| `buildings.blend` | farm, granary, lumberCamp, quarry, mine, library, barracks, monument |

## Workflow

1. Open a `.blend`, edit, save.
2. Export to the game: `npm run models:export`. This writes `game/public/models/<object name>.glb`.

## Conventions

- **One object per model.** Its name is the game id (`warrior`, `settlement_3`, …) and becomes the file name. To add a model, add an object with a new name. Objects whose names start with `_` aren't exported.
- **Origin at the base center, Z up, about 1 unit tall.** The game scales models to the tile. The side-by-side layout in the file doesn't matter, because export moves each model to the origin.
- **Flat-shaded, colored by the shared materials** (`wood`, `stone`, `plaster`, …). Keep it to a few hundred triangles per model; phones render many of these at once.
- **`team` is the player color.** Any face using the material named `team` gets recolored red or blue in the game, so one file serves both players.

## Regenerating

`build_models.py` created the starting files. Re-running it **overwrites all three `.blend` files**, so only do that to start over:

```
/Applications/Blender.app/Contents/MacOS/Blender --background --python models/build_models.py
```

`build_creatures.py` makes `creatures.blend` (the wolf) separately, so re-running it never touches the other files. The
wolf's `eyes` material is drawn unlit and bright in the game.
