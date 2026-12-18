import { income } from '../engine/logic';
import { foodCap, housing, settlementsOf, totalPop } from '../engine/population';
import { isDark } from '../engine/sun';
import { RESOURCES } from '../rules';
import { dayFraction, dayOf, mmss, nextBeatIn } from './clock';
import { fmt, ICON } from './format';
import type { GameApi, Session } from './useGame';

export const Hud = ({ session, game, onMenu }: { session: Session; game: GameApi; onMenu: () => void }) => {
  const { world, state } = session;
  const me = state.players[game.me];
  const inc = income(world, state, game.me);
  const free = settlementsOf(state, game.me).reduce((n, [, s]) => n + s.villagers, 0);
  const home = world.starts[game.me];
  const night = isDark(world.tiles[home], state.time, state.sunPhase);

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 px-2 pt-[max(env(safe-area-inset-top),0.5rem)]">
      <div className="pointer-events-auto rounded-2xl bg-slate-950/75 px-3 pb-1.5 pt-2 text-sm text-slate-100 shadow-lg backdrop-blur">
        <div className="flex items-center gap-2">
          <button onClick={onMenu} className="-ml-1 rounded-lg px-2 py-1 text-slate-400 active:bg-slate-800" aria-label="Menu">
            ☰
          </button>
          <button
            onClick={() => game.setUserPaused(!game.userPaused)}
            className="rounded-lg px-1.5 py-1 text-slate-300 active:bg-slate-800"
            aria-label={game.userPaused ? 'Resume' : 'Pause'}
          >
            {game.userPaused ? '▶️' : '⏸️'}
          </button>
          <span className="whitespace-nowrap font-semibold">
            {night ? '🌙' : '☀️'} Day {state.maxDays === null ? dayOf(state.time) : Math.min(dayOf(state.time), state.maxDays)}
            {state.maxDays !== null && <span className="text-slate-400">/{state.maxDays}</span>}
          </span>
          <span className="ml-auto flex items-center gap-1 whitespace-nowrap">
            {state.players.map((p) => (
              <span key={p.id} className="flex items-center gap-1.5 rounded-full px-2 py-0.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} title={game.nameOf(p.id)} />
                <span className="font-bold" title="Settlements">
                  🏘️{settlementsOf(state, p.id).length}
                </span>
              </span>
            ))}
          </span>
        </div>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-800" title="Day progress">
          <div className="h-full bg-amber-300/80" style={{ width: `${dayFraction(state.time) * 100}%` }} />
        </div>
      </div>
      <div className="pointer-events-auto mt-1.5 flex justify-between gap-1 rounded-2xl bg-slate-950/60 px-2 py-1.5 text-hud text-slate-100 backdrop-blur">
        {RESOURCES.map((r) => (
          <span key={r} className="flex flex-col items-center leading-tight">
            <span>
              {ICON[r]} <span className="font-semibold">{Math.floor(me.resources[r])}</span>
            </span>
            <span className="text-2xs text-emerald-300">+{fmt(Math.round(inc[r] * 10) / 10)}</span>
          </span>
        ))}
        <span className="flex flex-col items-center leading-tight">
          <span>
            👥 <span className="font-semibold">{free}</span>
            <span className="text-slate-400">/{totalPop(state, game.me)}</span>
          </span>
          <span className="text-2xs text-slate-400">
            🌾{foodCap(world, state, game.me)} 🏠{housing(state, game.me)}
          </span>
        </span>
        <span className="flex flex-col items-center leading-tight">
          <span>⏱{mmss(nextBeatIn(state.time))}</span>
          <span className="text-2xs text-slate-400">harvest</span>
        </span>
      </div>
    </div>
  );
};
