import { checkResearch, techDef } from '../engine/logic';
import { TECHS, type TechId } from '../rules';
import type { GameApi, Session } from './useGame';

export const TechPanel = ({ session, game, onClose }: { session: Session; game: GameApi; onClose: () => void }) => {
  const { state } = session;
  const me = state.players[game.me];
  const techs = Object.keys(TECHS) as TechId[];
  const myTurn = game.myTurn;

  return (
    <div className="pointer-events-auto absolute inset-0 flex items-end bg-black/50" onClick={onClose}>
      <div
        className="max-h-[75vh] w-full overflow-y-auto rounded-t-3xl bg-slate-950/95 px-4 pb-[max(env(safe-area-inset-bottom),1rem)] pt-4 text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Research</h2>
          <button onClick={onClose} className="rounded-full px-3 py-1 text-slate-400 active:bg-slate-800">
            ✕
          </button>
        </div>
        <p className="mb-3 text-xs text-slate-400">
          Science banks up each turn (🔬 {Math.floor(me.resources.science)}). A chosen tech completes as soon as you have enough.
        </p>
        <div className="space-y-2">
          {techs.map((t) => {
            const def = techDef(t);
            const known = me.techs.includes(t);
            const check = known ? null : checkResearch(state, game.me, t);
            const active = me.researching === t;
            return (
              <button
                key={t}
                disabled={known || !!check || !myTurn}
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
                  {def.vp ? <span className="ml-2 text-xs text-amber-300">+{def.vp} VP</span> : null}
                  <span className="block text-xs text-slate-300">{def.description}</span>
                  {check && <span className="block text-[11px] text-amber-300">{check.reason}</span>}
                </span>
                <span className="ml-3 shrink-0 text-xs text-slate-300">
                  {known ? '✓' : active ? `${Math.floor(me.resources.science)}/${def.cost}` : `🔬${def.cost}`}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
