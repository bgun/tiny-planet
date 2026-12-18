import { settlementsOf, totalPop } from '../engine/population';
import { dayOf } from './clock';
import type { GameApi, Session } from './useGame';

const REASON: Record<string, string> = {
  conquest: 'by conquest',
  wolves: 'to the wolves',
  time: 'when time ran out',
};

/** End of game: who's left standing, and how. */
export const GameOver = ({ session, game, onNewGame }: { session: Session; game: GameApi; onNewGame: () => void }) => {
  const { state } = session;
  const result = state.result;
  const winner = result?.winner ?? null;
  const reason = result?.reason ?? 'time';
  const headline = winner === null ? (reason === 'wolves' ? 'The wolves won' : 'Draw') : winner === game.me ? 'You win!' : 'You lose';
  const loser = winner === null ? null : winner === 0 ? 1 : 0;
  const detail =
    winner === null
      ? reason === 'wolves'
        ? 'Both villages fell.'
        : 'Neither side came out ahead.'
      : reason === 'time'
        ? `${game.nameOf(winner)} held more when time ran out.`
        : `${game.nameOf(loser!)} lost their last settlement ${REASON[reason]}.`;

  return (
    <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-black/60 px-6">
      <div className="w-full max-w-sm rounded-3xl bg-slate-950/95 p-6 text-slate-100 shadow-2xl">
        <div className="text-center text-4xl">{winner === game.me ? '🏆' : winner === null ? (reason === 'wolves' ? '🐺' : '🤝') : '💀'}</div>
        <h2 className="mt-2 text-center text-2xl font-bold">{headline}</h2>
        <p className="mt-1 text-center text-sm text-slate-400">
          {detail} Day {dayOf(state.time)}.
        </p>
        <table className="mt-4 w-full text-sm">
          <thead>
            <tr className="text-slate-400">
              <th className="text-left font-normal" />
              {state.players.map((p) => (
                <th key={p.id} className="text-right font-semibold" style={{ color: p.color }}>
                  {game.nameOf(p.id)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="py-1 text-slate-300">Settlements</td>
              {state.players.map((p) => (
                <td key={p.id} className="text-right">
                  {settlementsOf(state, p.id).length}
                </td>
              ))}
            </tr>
            <tr>
              <td className="py-1 text-slate-300">People</td>
              {state.players.map((p) => (
                <td key={p.id} className="text-right">
                  {totalPop(state, p.id)}
                </td>
              ))}
            </tr>
            <tr>
              <td className="py-1 text-slate-300">Techs</td>
              {state.players.map((p) => (
                <td key={p.id} className="text-right">
                  {p.techs.length}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
        <button onClick={onNewGame} className="mt-5 w-full rounded-2xl bg-emerald-500 py-3.5 font-bold text-slate-950 active:bg-emerald-400">
          New game
        </button>
      </div>
    </div>
  );
};
