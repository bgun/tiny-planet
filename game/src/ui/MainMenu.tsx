import { useState, type ReactNode } from 'react';
import { randomSeed } from '../engine/rng';
import { TIME } from '../rules';
import { RulesPanel } from './RulesPanel';
import type { NewGameConfig } from './useGame';

const Label = ({ children }: { children: ReactNode }) => (
  <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">{children}</h2>
);

const Toggle = ({ active, onClick, children, disabled }: { active: boolean; onClick: () => void; children: ReactNode; disabled?: boolean }) => (
  <button
    disabled={disabled}
    onClick={onClick}
    className={`rounded-xl py-3 font-semibold disabled:text-slate-500 ${active ? 'bg-indigo-600' : 'bg-slate-800 active:bg-slate-700'}`}
  >
    {children}
  </button>
);

/** A day lasts TIME.dayLength seconds: show game lengths in minutes too. */
const minutes = (days: number) => Math.round((days * TIME.dayLength) / 60);
const lengthLabel = (days: number | null) => (days === null ? 'No limit' : `${days} days`);

export const MainMenu = ({
  onStart,
  canResume,
  onResume,
}: {
  onStart: (c: NewGameConfig) => void;
  canResume: boolean;
  onResume: () => void;
}) => {
  const [maxDays, setMaxDays] = useState<number | null>(TIME.defaultDays);
  const [seed, setSeed] = useState(randomSeed);
  const [rulesOpen, setRulesOpen] = useState(false);

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 overflow-y-auto bg-gradient-to-b from-slate-950 via-slate-900 to-indigo-950 px-6 py-8 text-slate-100">
      <div className="text-center">
        <div className="text-5xl">🪐</div>
        <h1 className="mt-2 text-[3.375rem] leading-none font-bold tracking-[-0.025em]">tiny planet</h1>
        <p className="mt-2 text-sm text-slate-400">build, expand, conquer</p>
      </div>

      <div className="w-full max-w-sm space-y-5 rounded-3xl bg-slate-900/80 p-5 shadow-xl">
        <section>
          <Label>Opponent</Label>
          <div className="grid grid-cols-2 gap-2">
            <Toggle active onClick={() => {}}>
              vs AI
            </Toggle>
            <Toggle active={false} onClick={() => {}} disabled>
              Online <span className="block text-2xs font-normal">coming back soon</span>
            </Toggle>
          </div>
        </section>
        <section>
          <Label>Game length</Label>
          <div className="grid grid-cols-4 gap-2">
            {TIME.dayOptions.map((n) => (
              <Toggle key={String(n)} active={maxDays === n} onClick={() => setMaxDays(n)}>
                {lengthLabel(n)}
                <span className="block text-2xs font-normal text-slate-300">{n === null ? 'last one standing' : `${minutes(n)} min`}</span>
              </Toggle>
            ))}
          </div>
        </section>
        <section>
          <Label>Map seed</Label>
          <div className="flex gap-2">
            <input
              inputMode="numeric"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value.replace(/\D/g, '')) || 0)}
              className="min-w-0 flex-1 rounded-xl bg-slate-800 px-3 py-3 font-mono text-slate-100 outline-none"
            />
            <button onClick={() => setSeed(randomSeed())} className="rounded-xl bg-slate-800 px-4 text-xl active:bg-slate-700" aria-label="Random seed">
              🎲
            </button>
          </div>
        </section>
        <button
          onClick={() => onStart({ seed, maxDays })}
          className="w-full rounded-2xl bg-emerald-500 py-4 text-lg font-bold text-slate-950 active:bg-emerald-400"
        >
          New game
        </button>
        {canResume && (
          <button onClick={onResume} className="w-full rounded-2xl bg-slate-800 py-3 font-semibold active:bg-slate-700">
            Resume
          </button>
        )}
        <button onClick={() => setRulesOpen(true)} className="w-full rounded-2xl bg-slate-800 py-3 font-semibold active:bg-slate-700">
          📖 Rules
        </button>
      </div>
      {rulesOpen && <RulesPanel onClose={() => setRulesOpen(false)} />}
    </div>
  );
};
