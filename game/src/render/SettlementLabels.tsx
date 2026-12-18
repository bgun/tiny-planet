// Villager counts floating over each settlement, with a ring that fills toward the next villager.
// A plain DOM overlay over the canvas, pinned to its tile (see tileAnchors).
import type { World } from '../engine/mapgen';
import type { GameState } from '../engine/state';
import { ECONOMY } from '../rules';
import { useTileAnchors } from './tileAnchors';

const RING = 2 * Math.PI * 9;

export const SettlementLabels = ({ world, state }: { world: World; state: GameState }) => {
  const anchor = useTileAnchors(world, 1.4);
  const towns = Object.entries(state.structures).flatMap(([key, s]) => (s.kind === 'settlement' ? [{ tile: Number(key), s }] : []));

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {towns.map(({ tile, s }) => {
        const full = s.growth >= ECONOMY.growthSeconds - 0.05;
        return (
          <div
            key={tile}
            ref={anchor(`town-${tile}`, tile)}
            style={{ transform: 'translate(-50%, -50%)' }}
            className="absolute left-0 top-0 hidden items-center gap-1 whitespace-nowrap rounded-full bg-slate-950/75 py-0.5 pl-0.5 pr-2 text-xs font-semibold text-white shadow"
          >
            <svg viewBox="0 0 22 22" aria-hidden className="h-[1.375rem] w-[1.375rem]">
              <circle cx="11" cy="11" r="9" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="3" />
              <circle
                cx="11"
                cy="11"
                r="9"
                fill="none"
                stroke={full ? '#fbbf24' : state.players[s.owner].color}
                strokeWidth="3"
                strokeDasharray={RING}
                strokeDashoffset={RING * (1 - Math.min(1, s.growth / ECONOMY.growthSeconds))}
                transform="rotate(-90 11 11)"
              />
            </svg>
            👥{s.villagers}
          </div>
        );
      })}
    </div>
  );
};
