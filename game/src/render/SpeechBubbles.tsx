// Compact white speech bubbles over units and buildings with something to say: recent events ("Built!", "Got the
// wolf!", "Victory!") for a few seconds, calls for help while a building burns or wolves tear at a settlement, and
// your builders' progress: the villager walking out says what it's going to build, then the site counts down.
import { buildingDef } from '../engine/logic';
import type { World } from '../engine/mapgen';
import type { GameState, PlayerId } from '../engine/state';
import { useTileAnchors } from './tileAnchors';

/** Seconds an event bubble stays up; it fades over the last FADE of them. */
const SHOW = 4;
const FADE = 0.6;

const withArticle = (name: string) => `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name.toLowerCase()}`;

interface Said {
  text: string;
  opacity: number;
  alert: boolean;
}

const BubbleBody = ({ b }: { b: Said }) => (
  <>
    <span
      className={`whitespace-nowrap rounded-lg bg-white px-1.5 py-0.5 text-2xs font-semibold leading-tight shadow-md ${b.alert ? 'text-red-600' : 'text-slate-900'}`}
    >
      {b.text}
    </span>
    {/* The tail, pointing down at the speaker. */}
    <span className="-mt-px h-0 w-0 border-x-[5px] border-t-[6px] border-x-transparent border-t-white" />
  </>
);

export const SpeechBubbles = ({ world, state, me }: { world: World; state: GameState; me: PlayerId }) => {
  const anchor = useTileAnchors(world, 1.9);
  const anchorWalker = useTileAnchors(world, 1.1);
  const byTile = new Map<number, Said>();
  // Your building sites: a countdown once the villager is there, or a wait when nobody is on the way.
  for (const [key, s] of Object.entries(state.structures)) {
    if (s.kind !== 'building' || s.owner !== me || !s.site) continue;
    const name = buildingDef(s.building).name;
    const coming = state.workers.some((w) => w.site === Number(key));
    if (s.site.arrived) byTile.set(Number(key), { text: `${name}: ${Math.ceil(s.site.left)} sec remaining`, opacity: 1, alert: false });
    else if (!coming) byTile.set(Number(key), { text: `${name}: needs a villager`, opacity: 1, alert: false });
  }
  // Your villagers on their way to a site.
  const walkers = state.workers.flatMap((w) => {
    const site = state.structures[w.site];
    if (w.owner !== me || site?.kind !== 'building') return [];
    const name = buildingDef(site.building).name;
    return [{ w, text: site.burned ? `I'm restoring the ${name.toLowerCase()}` : `I'm building ${withArticle(name)}` }];
  });
  for (const [key, s] of Object.entries(state.structures)) {
    if (s.kind === 'building' && s.burning) byTile.set(Number(key), { text: '🔥 Help!', opacity: 1, alert: true });
    if (s.kind === 'settlement' && s.ravaging) byTile.set(Number(key), { text: '🐺 Help!', opacity: 1, alert: true });
  }
  // Newest last, so the latest event on a tile wins (over a call for help too).
  for (const b of state.bubbles) {
    const age = state.time - b.time;
    if (age < 0 || age >= SHOW) continue;
    byTile.set(b.tile, { text: b.text, opacity: Math.min(1, (SHOW - age) / FADE), alert: false });
  }

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {[...byTile].map(([tile, b]) => (
        <div
          key={tile}
          ref={anchor(`bubble-${tile}`, tile)}
          className="absolute left-0 top-0 hidden flex-col items-center"
          style={{ transform: 'translate(-50%, -100%)', opacity: b.opacity }}
        >
          <BubbleBody b={b} />
        </div>
      ))}
      {walkers.map(({ w, text }) => (
        <div
          key={`w${w.id}`}
          ref={anchorWalker(`walker-${w.id}`, w.tile, w.path[0], w.progress)}
          className="absolute left-0 top-0 hidden flex-col items-center"
          style={{ transform: 'translate(-50%, -100%)' }}
        >
          <BubbleBody b={{ text, opacity: 1, alert: false }} />
        </div>
      ))}
    </div>
  );
};
