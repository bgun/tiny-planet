import { useEffect } from 'react';
import { unitDef } from '../engine/logic';
import type { BattleReport, BattleSide, GameState, PlayerId } from '../engine/state';
import type { UnitId } from '../rules';

/** "Warrior ×2" rows with how many were lost. */
const tally = (side: BattleSide) => {
  const rows = new Map<UnitId, { count: number; lost: number }>();
  for (const t of side.before) rows.set(t, { count: (rows.get(t)?.count ?? 0) + 1, lost: rows.get(t)?.lost ?? 0 });
  for (const t of side.lost) rows.get(t)!.lost++;
  return [...rows].sort(([a], [b]) => unitDef(b).power - unitDef(a).power);
};

const power = (types: UnitId[]) => types.reduce((t, u) => t + unitDef(u).power, 0);

const Side = ({
  title,
  color,
  side,
  walls,
}: {
  title: string;
  color: string;
  side: BattleSide;
  walls?: { name: string; defense: number } | null;
}) => {
  const survivors = side.before.length - side.lost.length;
  return (
    <div className="flex-1 rounded-2xl bg-slate-800/70 p-3">
      <div className="flex items-center gap-1.5 text-sm font-semibold">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
        {title}
      </div>
      <div className="mt-0.5 text-[11px] text-slate-400">
        ⚔️ {power(side.before)}
        {walls ? ` + 🛡️ ${walls.defense}` : ''}
      </div>
      <div className="mt-2 space-y-1 text-xs">
        {tally(side).map(([type, { count, lost }]) => (
          <div key={type} className="flex justify-between gap-2">
            <span>
              {unitDef(type).name} ×{count}
            </span>
            {lost > 0 && <span className="text-red-400">−{lost}</span>}
          </div>
        ))}
        {walls && (
          <div className="flex justify-between gap-2 text-slate-300">
            <span>{walls.name}</span>
            <span className="text-slate-500">walls</span>
          </div>
        )}
        {side.before.length === 0 && !walls && <div className="text-slate-500">nobody</div>}
      </div>
      <div className="mt-2 text-[11px] text-slate-400">
        {side.before.length ? `${survivors} of ${side.before.length} survived` : ''}
      </div>
    </div>
  );
};

/** Seconds a battle card stays up on its own. */
const SHOW_SECONDS = 6;

/** Results of a battle: who fought, who fell, who won, what was taken. Doesn't stop the game; tap to close. */
export const BattleCard = ({
  state,
  battle,
  me,
  nameOf,
  onClose,
}: {
  state: GameState;
  battle: BattleReport;
  me: PlayerId;
  nameOf: (p: PlayerId) => string;
  onClose: () => void;
}) => {
  const winnerSide = battle.winner === 'attacker' ? battle.attacker : battle.defender;
  const iWon = winnerSide.player === me;
  const involved = battle.attacker.player === me || battle.defender.player === me;
  const headline = !involved ? 'Battle' : iWon ? 'Victory!' : 'Defeat';
  const walls = battle.fortificationName ? { name: battle.fortificationName, defense: battle.fortification } : null;

  useEffect(() => {
    const t = window.setTimeout(onClose, SHOW_SECONDS * 1000);
    return () => window.clearTimeout(t);
  }, [battle.id, onClose]);

  return (
    <div className="pointer-events-none absolute inset-x-0 top-32 z-20 flex justify-center px-4">
      <button
        type="button"
        onClick={onClose}
        className="pointer-events-auto w-full max-w-sm rounded-3xl bg-slate-900/95 p-4 text-left text-slate-100 shadow-2xl ring-1 ring-white/10"
      >
        <div className="text-center text-3xl">{involved ? (iWon ? '⚔️🏆' : '⚔️💀') : '⚔️'}</div>
        <h2 className="mt-1 text-center text-2xl font-bold">{headline}</h2>
        <p className="mt-1 text-center text-sm text-slate-400">
          {nameOf(battle.attacker.player)} attacked {nameOf(battle.defender.player)}
          {walls ? ` (${walls.name})` : ''} · {battle.rounds} duel{battle.rounds === 1 ? '' : 's'}
        </p>

        <div className="mt-4 flex gap-2">
          <Side title="Attacker" color={state.players[battle.attacker.player].color} side={battle.attacker} />
          <Side title="Defender" color={state.players[battle.defender.player].color} side={battle.defender} walls={walls} />
        </div>

        <div className="mt-3 rounded-2xl bg-slate-800/50 px-3 py-2 text-center text-sm">
          <span className="font-semibold">{nameOf(winnerSide.player)} won</span>
          <span className="text-slate-400"> · attacker's odds were {Math.round(battle.winChance * 100)}%</span>
          {battle.captured && <div className="mt-0.5 font-semibold text-amber-300">Captured: {battle.captured}</div>}
        </div>

        <div className="mt-2 text-center text-[11px] text-slate-500">Tap to close</div>
      </button>
    </div>
  );
};
