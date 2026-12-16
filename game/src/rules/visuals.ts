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
