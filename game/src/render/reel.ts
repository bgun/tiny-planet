// Dev-only "reel" mode (open the game with ?reel) for recording the menu's background video: the camera circles
// the planet around its axis once per REEL.seconds while the sun stays put, so the view passes from day into night
// and back, and the scene's clock is frozen so the loop is seamless. scripts/record-reel.mjs sets `t` frame by frame.
export const REEL = {
  on: import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('reel'),
  /** Seconds into the loop. */
  t: 0,
  /** One full turn takes this long. */
  seconds: 30,
  /** Camera height above the equator, in degrees. */
  elevation: 20,
  /** Camera distance, in planet radii: the planet is wider than a portrait phone, so it shows around the menu card. */
  distance: 3.3,
};
if (REEL.on) (window as unknown as { __reel: typeof REEL }).__reel = REEL;
