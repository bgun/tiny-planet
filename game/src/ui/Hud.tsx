import { freePop, income, populationCap, victoryPoints } from '../engine/logic';
import { RESOURCES } from '../rules';
import { fmt, ICON } from './format';
import type { GameApi, Session } from './useGame';

export const Hud = ({ session, game, onMenu }: { session: Session; game: GameApi; onMenu: () => void }) => {
  const { world, state } = session;
  const me = state.players[game.me];
  const inc = income(world, state, game.me);
  const cap = populationCap(world, state, game.me);

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 px-2 pt-[max(env(safe-area-inset-top),0.5rem)]">
      <div className="pointer-events-auto flex items-center gap-2 rounded-2xl bg-slate-950/75 px-3 py-2 text-sm text-slate-100 shadow-lg backdrop-blur">
        <button onClick={onMenu} className="-ml-1 rounded-lg px-2 py-1 text-slate-400 active:bg-slate-800" aria-label="Menu">
          ☰
        </button>
        <span className="font-semibold">
          Turn {state.turn}
          <span className="text-slate-400">/{state.maxTurns}</span>
          {game.online && (
            <span className="ml-2 font-mono text-xs text-slate-400" title={game.online.name}>
              {game.online.connected ? '🟢' : '🟠'} {game.online.code}
            </span>
          )}
        </span>
        <span className="ml-auto flex items-center gap-3">
          {state.players.map((p) => (
            <span
              key={p.id}
              className={`flex items-center gap-1.5 rounded-full px-2 py-0.5 ${state.current === p.id ? 'ring-2 ring-white/70' : ''}`}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />
              {game.nameOf(p.id)}
              <span className="font-bold">{victoryPoints(state, p.id).total}</span>
              <span className="text-xs text-slate-400">VP</span>
            </span>
          ))}
        </span>
      </div>
      <div className="pointer-events-auto mt-1.5 flex justify-between gap-1 rounded-2xl bg-slate-950/60 px-2 py-1.5 text-[13px] text-slate-100 backdrop-blur">
        {RESOURCES.map((r) => (
          <span key={r} className="flex flex-col items-center leading-tight">
            <span>
              {ICON[r]} <span className="font-semibold">{Math.floor(me.resources[r])}</span>
            </span>
            <span className="text-[11px] text-emerald-300">+{fmt(Math.round(inc[r] * 10) / 10)}</span>
          </span>
        ))}
        <span className="flex flex-col items-center leading-tight">
          <span>
            👥 <span className="font-semibold">{freePop(state, game.me)}</span>
            <span className="text-slate-400">/{me.population}</span>
          </span>
          <span className="text-[11px] text-slate-400">free · cap {cap}</span>
        </span>
      </div>
    </div>
  );
};
