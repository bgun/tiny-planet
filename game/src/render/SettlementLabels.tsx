// Free-villager counts floating over each settlement.
// A plain DOM overlay over the canvas, pinned to its tile (see tileAnchors).
import type { World } from '../engine/mapgen';
import type { GameState } from '../engine/state';
import { useTileAnchors } from './tileAnchors';

export const SettlementLabels = ({ world, state }: { world: World; state: GameState }) => {
  const anchor = useTileAnchors(world, 1.4);
  const towns = Object.entries(state.structures).flatMap(([key, s]) => (s.kind === 'settlement' ? [{ tile: Number(key), s }] : []));

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {towns.map(({ tile, s }) => {
        return (
          <div
            key={tile}
            ref={anchor(`town-${tile}`, tile)}
            style={{ transform: 'translate(-50%, -50%)' }}
            className="absolute left-0 top-0 hidden items-center gap-1 whitespace-nowrap rounded-full bg-slate-950/75 px-2 py-0.5 text-xs font-semibold text-white shadow"
          >
            👥{s.villagers}
          </div>
        );
      })}
    </div>
  );
};
