// Purely visual settings: no effect on gameplay.

export const CLOUDS = {
  enabled: true,
  /** Roughly what fraction of the planet the clouds cover. */
  coverage: 0.25,
  /** 0 = solid white, 1 = invisible (a cloud's core; its edges fade out softly). */
  transparency: 0.55,
  /** Cloud height, as a multiple of the planet radius (land tops sit at ~1.05). */
  altitude: 1.24,
  /** Size of one cloud, as an angle across the sky in radians. */
  size: 0.4,
  /** Soft sprites per cloud; overlapping ones read as denser cloud. Scale up with `size`. */
  puffs: 16,
  /** Drift speed in radians per second (0.018 ≈ one lap every 6 minutes). */
  speed: 0.018,
  /** Darkness of the shadow each cloud casts on the surface (0 = none). */
  shadowOpacity: 0.2,
  /** Clouds fade out as the camera zooms in to within this distance above them (× planet radius). */
  fadeDistance: 0.35,
  /** Redraws per second while idle, just for cloud drift (camera moves still render at full rate). */
  fps: 20,
};

export const WATER = {
  color: '#3d8fd9',
  /** 0 = see-through, 1 = solid. Lower shows more of the light shallows floor. */
  opacity: 0.5,
  /** How strongly ripples bend the light (0 = glassy). */
  rippleStrength: 0.6,
  /** Ripple wavelength scale (higher = smaller ripples). */
  rippleScale: 9,
  /** Ripple drift speed. */
  rippleSpeed: 0.8,
  /** Brightness of the moving light patterns on the sea floor (0 = none). */
  caustics: 0.12,
};

export const GRASS = {
  /** Fine speckle density on plains (blades per world unit, roughly). */
  detail: 70,
  /** Contrast of the fine speckle (0 = flat color). */
  speckle: 0.22,
  /** Contrast of the larger light/dark patches. */
  patches: 0.14,
  /** Strength of the slow wind sheen rolling across the grass (0 = still). */
  wind: 0.06,
};

export const PUFFS = {
  /** Seconds a puff of smoke lasts. */
  duration: 1.4,
  /** Smoke sprites per puff. */
  sprites: 12,
  color: '#e9e6e0',
  opacity: 0.95,
};

export const VISUALS = {
  /** Frame-rate cap: the world is always moving now, so this bounds battery use. */
  fps: 30,
};

export const TORCHES = {
  /** Unit torches lighting the ground (shader lights). */
  max: 48,
  /** How far torchlight reaches, in tile sizes (from the torch, which is held high above the unit). */
  radius: 2.4,
  /** Buildings and settlements glow too (dimmer, shorter reach); purely visual, only units ward off wolves. */
  lampMax: 32,
  lampRadius: 1.4,
  lampStrength: 0.55,
  /** Player-colored parts of units and buildings glow this much in their own color at night. */
  teamGlow: 0.7,
};
