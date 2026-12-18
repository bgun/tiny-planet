// @ts-nocheck -- Unused since turns were removed; kept until Ben OKs deleting it.
import type { GameState, TurnReport } from '../engine/state';
import { techDef } from '../engine/logic';
import { RESOURCES } from '../rules';
import { fmt, ICON, ResourceList } from './format';

const round = (n: number) => Math.round(n * 10) / 10;
const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : fmt(n));

/** Start-of-turn summary: what came in, from where, plus population and VP changes. */
export const TurnCard = ({
  state,
  report,
  mine,
  name,
  onClose,
}: {
  state: GameState;
  report: TurnReport;
  /** Is this the local player's turn? */
  mine: boolean;
  name: string;
  onClose: () => void;
}) => {
  const player = state.players[report.player];
  const pop = report.population;
  const vpDelta = report.vp.after - report.vp.before;
  const gained = Object.fromEntries(RESOURCES.map((r) => [r, round(report.gained[r])]));
  const sources = report.sources.filter((s) => RESOURCES.some((r) => s.output[r] !== 0));

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/40 p-5" onClick={onClose}>
      <div
        className="w-full max-w-sm rounded-3xl bg-slate-900/95 p-5 text-slate-100 shadow-2xl ring-1 ring-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full" style={{ background: player.color }} />
          <span className="text-lg font-bold">{name}</span>
          <span className="ml-auto text-sm text-slate-400">
            Turn {report.turn}/{state.maxTurns}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <Stat label="Victory points" value={String(report.vp.after)} delta={vpDelta ? signed(vpDelta) : '±0'} />
          <Stat
            label="Population"
            value={`${pop.after}`}
            delta={`${signed(pop.after - pop.before)} · cap ${pop.cap}`}
          />
          <Stat label="Free people" value={String(pop.free)} delta={pop.free > 0 ? 'can build' : 'none free'} />
        </div>

        <div className="mt-3 rounded-2xl bg-slate-800/70 px-3 py-2">
          <div className="text-xs text-slate-400">Income this turn</div>
          <ResourceList value={gained} sign className="text-base font-semibold" />
        </div>

        <table className="mt-3 w-full text-sm">
          <tbody>
            {sources.map((s) => (
              <tr key={s.label} className="border-t border-white/5">
                <td className="py-1.5 pr-2">
                  {s.label}
                  {s.count > 1 && <span className="text-slate-400"> ×{s.count}</span>}
                </td>
                <td className="py-1.5 text-right">
                  <ResourceList
                    value={Object.fromEntries(RESOURCES.map((r) => [r, round(s.output[r])]))}
                    sign
                    className="justify-end text-slate-200"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {report.discovered && (
          <div className="mt-2 text-sm text-sky-300">
            {ICON.science} Discovered {techDef(report.discovered).name}
          </div>
        )}

        <button
          onClick={onClose}
          className="mt-4 w-full rounded-2xl bg-emerald-500 py-3 font-bold text-slate-950 active:bg-emerald-400"
        >
          {mine ? 'Start turn' : `Watch ${name}'s turn`}
        </button>
      </div>
    </div>
  );
};

const Stat = ({ label, value, delta }: { label: string; value: string; delta: string }) => (
  <div className="rounded-2xl bg-slate-800/70 px-2 py-2">
    <div className="text-[11px] text-slate-400">{label}</div>
    <div className="text-xl font-bold leading-tight">{value}</div>
    <div className="text-[11px] text-emerald-300">{delta}</div>
  </div>
);
