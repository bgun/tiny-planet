/** mulberry32 step: returns [float in [0,1), next state]. Pure, so state can live in GameState. */
export const rngStep = (state: number): [number, number] => {
  const next = (state + 0x6d2b79f5) | 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
};

/** Mutable convenience wrapper for generation code. */
export const makeRng = (seed: number) => {
  let state = seed | 0;
  const next = () => {
    const [v, s] = rngStep(state);
    state = s;
    return v;
  };
  return {
    next,
    int: (maxExclusive: number) => Math.floor(next() * maxExclusive),
    pick: <T,>(items: readonly T[]): T => items[Math.floor(next() * items.length)],
  };
};
export type Rng = ReturnType<typeof makeRng>;

export const randomSeed = () => Math.floor(Math.random() * 2 ** 31);
