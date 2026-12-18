import { checkResearch, techDef } from '../engine/logic';
import { researchLeft, researchRate } from '../engine/research';
import { mmss } from './clock';
import { RESEARCH, TECHS, type TechId } from '../rules';
import type { GameApi, Session } from './useGame';

export const TechPanel = ({ session, game, onClose }: { session: Session; game: GameApi; onClose: () => void }) => {
  const { state } = session;
  const me = state.players[game.me];
  const techs = Object.keys(TECHS) as TechId[];
  const rate = researchRate(state, game.me);

  return (
    <div className="pointer-events-auto absolute inset-0 flex items-end bg-black/50" onClick={onClose}>
      <div
        className="max-h-[75vh] w-full overflow-y-auto rounded-t-3xl bg-slate-950/95 px-4 pb-[max(env(safe-area-inset-bottom),1rem)] pt-4 text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Tapping anywhere on the header closes the panel, like the ✕. */}
        <div className="mb-1 flex cursor-pointer items-center justify-between" onClick={onClose}>
          <h2 className="text-lg font-semibold">Research</h2>
          <button className="rounded-full px-3 py-1 text-slate-400 active:bg-slate-800" aria-label="Close">
            ✕
          </button>
        </div>
        <p className="mb-3 text-xs text-slate-400">
          One tech at a time; switching keeps what you've done. There isn't time for all of them, so choose.
          {rate > RESEARCH.baseRate ? ` Libraries: ${Math.round((rate / RESEARCH.baseRate - 1) * 100)}% faster.` : ''}
        </p>
        <div className="space-y-2">
          {techs.map((t) => {
            const def = techDef(t);
            const known = me.techs.includes(t);
            const check = known ? null : checkResearch(state, game.me, t);
            const active = me.researching === t;
            const done = me.research[t] ?? 0;
            return (
              <button
                key={t}
                disabled={known || !!check || active}
                onClick={() => {
                  game.dispatch({ type: 'research', tech: t });
                  onClose();
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm disabled:opacity-60 ${
                  active ? 'bg-indigo-700' : known ? 'bg-emerald-900/60' : 'bg-slate-800/90 active:bg-slate-700'
                }`}
              >
                <span>
                  <span className="font-semibold">{def.name}</span>
                  <span className="block text-xs text-slate-300">{def.description}</span>
                  {check && <span className="block text-2xs text-amber-300">{check.reason}</span>}
                </span>
                <span className="ml-3 shrink-0 text-right text-xs text-slate-300">
                  {known ? '✓' : `⏱ ${mmss(researchLeft(state, game.me, t))}`}
                  {!known && done > 0 && (
                    <span className="mt-1 block h-1 w-14 overflow-hidden rounded-full bg-slate-700">
                      <span className="block h-full bg-indigo-400" style={{ width: `${(done / def.time) * 100}%` }} />
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
