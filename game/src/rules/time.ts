// The clock: day length, production beats, wolves and research pacing.

export const TIME = {
  /** Simulation step in seconds. */
  tick: 0.1,
  /** One full day/night cycle, in seconds. */
  dayLength: 180,
  /** Buildings produce and the economy pays out every this many seconds. */
  beat: 60,
  /** Default game length in days (null = no limit: play until someone wins), and the menu choices. */
  defaultDays: null as number | null,
  dayOptions: [null, 10, 15, 20] as (number | null)[],
  /** The AI thinks every this many seconds. */
  aiInterval: 4,
  /** Steps starting or ending off road (a settlement or fortified hex) take this many times as long. */
  offRoadFactor: 2,
  /** Steps on or off open land (no road) take this many times as long. */
  openLandFactor: 1.5,
  /** A tile is dark when the sun is more than this many degrees from overhead. */
  nightAngle: 95,
};

export const WOLVES = {
  /** Tiles per minute, on any ground they can cross (warriors manage 4 on open land, horsemen 8). */
  speed: 7,
  /** Wolves run from any unit within this many tiles. */
  fleeRadius: 2,
  /** Seconds 3+ wolves must stand on an undefended settlement to destroy it. */
  packBurnTime: 20,
  /** A wolf hunts buildings within this many tiles; otherwise it wanders. */
  huntRadius: 6,
  /** Wolves keep this many tiles away from troops (0 = they just won't enter a tile with troops). */
  fearRadius: 0,
  /** Seconds a wolf (or enemy unit) must stay on an undefended building to burn it. */
  burnTime: 10,
  /** New wolves appear at least this many tiles from any settlement... */
  spawnMinDistance: 4,
  /** ...and at most this many from one of the players' settlements (alternating players each night). */
  spawnMaxDistance: 8,
  /** Seconds a burned building keeps smoking (visual only). */
  smoulder: 20,
};

export const RESEARCH = {
  /** Seconds of research per second, before libraries. */
  baseRate: 1,
};
