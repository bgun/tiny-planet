// Your buildings at work: a ring over each fills toward the next item it makes, with that item's icon in the middle,
// and a "+1 🌾" rises off it each time one is done. A DOM overlay pinned to the tiles (see tileAnchors).
import type { World } from '../engine/mapgen';
import { buildingRate } from '../engine/production';
import type { GameState, PlayerId } from '../engine/state';
import type { Resource } from '../rules';
import { ICON } from '../ui/format';
import { useTileAnchors } from './tileAnchors';

const R = 8;
const RING = 2 * Math.PI * R;
const COLOR: Record<Resource, string> = { food: '#facc15', wood: '#d97706', ore: '#cbd5e1' };
/** Seconds the "+1" stays up after an item is made (matches the made-pop animation). */
const POP = 1.3;

export const BuildingRings = ({ world, state, me }: { world: World; state: GameState; me: PlayerId }) => {
  const anchor = useTileAnchors(world, 0.9);
  const rings = Object.entries(state.structures).flatMap(([key, s]) => {
    if (s.kind !== 'building' || s.owner !== me || s.site || s.burned) return [];
    const rate = buildingRate(world, state, Number(key));
    return rate ? [{ tile: Number(key), s, resource: rate.resource }] : [];
  });

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {rings.map(({ tile, s, resource }) => (
        <div key={tile} ref={anchor(`ring-${tile}`, tile)} className="absolute left-0 top-0 hidden" style={{ transform: 'translate(-50%, -50%)' }}>
          <div className={`relative flex h-7 w-7 items-center justify-center rounded-full bg-slate-950/70 shadow ${s.burning ? 'opacity-40' : ''}`}>
            <svg viewBox="0 0 20 20" aria-hidden className="absolute inset-0 h-full w-full">
              <circle cx="10" cy="10" r={R} fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="2.5" />
              <circle
                cx="10"
                cy="10"
                r={R}
                fill="none"
                stroke={COLOR[resource]}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray={RING}
                strokeDashoffset={RING * (1 - Math.min(1, s.making ?? 0))}
                transform="rotate(-90 10 10)"
              />
            </svg>
            <span className="relative text-xs leading-none">{ICON[resource]}</span>
            {s.madeAt !== undefined && state.time - s.madeAt < POP && (
              <span key={s.madeAt} className="made-pop absolute bottom-full left-1/2 whitespace-nowrap text-2xs font-bold text-white drop-shadow">
                +1{ICON[resource]}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};
