import { victoryPoints, winner } from '../engine/logic';
import type { GameApi, Session } from './useGame';

const ROWS = [
  ['settlements', 'Settlements'],
  ['buildings', 'Buildings'],
  ['techs', 'Technology'],
  ['largestArmy', 'Largest army'],
] as const;

export const GameOver = ({ session, game, onNewGame }: { session: Session; game: GameApi; onNewGame: () => void }) => {
  const { state } = session;
  const w = winner(state);
  const vp = [victoryPoints(state, 0), victoryPoints(state, 1)];

  return (
    <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-black/60 px-6">
      <div className="w-full max-w-sm rounded-3xl bg-slate-950/95 p-6 text-slate-100 shadow-2xl">
        <div className="text-center text-4xl">{w === game.me ? '🏆' : w === null ? '🤝' : '💀'}</div>
        <h2 className="mt-2 text-center text-2xl font-bold">{w === null ? 'Draw' : w === game.me ? 'You win!' : `${game.nameOf(w)} wins`}</h2>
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
            {ROWS.map(([key, label]) => (
              <tr key={key}>
                <td className="py-1 text-slate-300">{label}</td>
                <td className="text-right">{vp[0][key]}</td>
                <td className="text-right">{vp[1][key]}</td>
              </tr>
            ))}
            <tr className="border-t border-slate-700 font-bold">
              <td className="py-1.5">Total</td>
              <td className="text-right">{vp[0].total}</td>
              <td className="text-right">{vp[1].total}</td>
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
