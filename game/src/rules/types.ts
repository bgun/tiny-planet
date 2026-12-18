// Shared shapes for the rule tables. You normally edit the tables, not this file.

export const RESOURCES = ['food', 'wood', 'ore'] as const;
export type Resource = (typeof RESOURCES)[number];
export type Resources = Partial<Record<Resource, number>>;

export type TerrainId = 'ocean' | 'shallows' | 'ice' | 'iceMountain' | 'plains' | 'desert' | 'forest' | 'mountain';

export interface TerrainDef {
  name: string;
  color: string;
  /** Tile top height above the planet's base radius (fraction of radius). */
  height: number;
  /** What transport structure the tile takes: roads (land), bridges (shallows), or nothing (impassable). */
  transport: 'road' | 'bridge' | null;
  /** Whether buildings can be placed here (mountains: yes, ocean: no). */
  buildable: boolean;
  /** Decoration meshes sticking up from the tile. */
  props?: 'trees' | 'peaks';
  /** Override the decoration color (e.g. all-white ice mountains). */
  propColor?: string;
}

export interface BuildingDef {
  name: string;
  description: string;
  cost: Resources;
  /** Base output per production beat (every minute), before terrain multiplier. */
  produces: Resources;
  /** Multiplies `produces` by tile terrain. Missing terrain = 1. 0 = useless there. */
  terrainMultiplier?: Partial<Record<TerrainId, number>>;
  /** Restrict placement. Omit for "anywhere buildable". */
  allowedTerrain?: TerrainId[];
  requiresTech?: string;
  /** Fractional bonus to the owner's total income, e.g. { food: 0.25 } = +25% food. Doesn't stack: the largest bonus per resource applies. */
  modifiers?: Resources;
  vp?: number;
  /**
   * Set on upgrades: this building isn't placed fresh, it replaces an existing `upgradeOf` building in place
   * (paying this `cost`, once `requiresTech` is known). Same tile, same people.
   */
  upgradeOf?: string;
  /** You may own at most this many per settlement you own (e.g. 1 library per settlement). Omit = unlimited. */
  maxPerSettlement?: number;
  /** Added to the owner's research rate while this building stands (0.25 = +25%). */
  researchBonus?: number;
  /** Model file in game/public/models (without .glb). Defaults to the building's id. */
  model?: string;
}

export interface UnitDef {
  name: string;
  cost: Resources;
  /** Population tied up while the unit lives. */
  popCost: number;
  /** Strength in a duel: a unit beats a rival with chance power / (power + rival power). */
  power: number;
  /** Tiles per minute on roads. Steps that start or end off road take TIME.offRoadFactor times as long. */
  speed: number;
  requiresTech?: string;
  /** Owner must have at least one of these buildings anywhere. */
  requiresBuilding?: string;
}

/** One settlement fortification level (level 1 = a plain settlement). */
export interface FortificationDef {
  name: string;
  /** Added once to the defending stack's combined power. */
  defense: number;
  /** Cost to upgrade TO this level. */
  cost: Resources;
  requiresTech?: string;
  vp?: number;
  /** Model file in game/public/models (without .glb). */
  model: string;
}

export interface TechDef {
  name: string;
  description: string;
  /** Seconds of research at the base rate. */
  time: number;
  requires: string[];
  vp?: number;
}
