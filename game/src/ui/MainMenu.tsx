import { useState, type ReactNode } from 'react';
import { randomSeed } from '../engine/rng';
import { RulesPanel } from './RulesPanel';
import type { NewGameConfig } from './useGame';
import { TUTORIAL_SEED } from './tutorial/steps';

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

export const MainMenu = ({
  onStart,
  canResume,
  onResume,
}: {
  onStart: (c: NewGameConfig) => void;
  canResume: boolean;
  onResume: () => void;
}) => {
  const [seed, setSeed] = useState(randomSeed);
  const [rulesOpen, setRulesOpen] = useState(false);

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 overflow-y-auto bg-gradient-to-b from-slate-950/40 via-transparent to-slate-950/50 px-6 py-8 text-slate-100">
      <div className="text-center [text-shadow:0_2px_16px_rgb(0_0_0/0.6)]">
        <h1 className="text-[3.375rem] leading-none font-bold tracking-[-0.025em]">tiny planet</h1>
        <p className="mt-2 text-sm text-slate-400">build, expand, conquer</p>
      </div>

      <div className="w-full max-w-sm space-y-5 rounded-3xl bg-slate-900/55 p-5 shadow-xl backdrop-blur-md">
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
        <button
          onClick={() => onStart({ seed, maxDays: null })}
          className="w-full rounded-2xl bg-emerald-500 py-4 text-lg font-bold text-slate-950 active:bg-emerald-400"
        >
          New game
        </button>
        {canResume && (
          <button onClick={onResume} className="w-full rounded-2xl bg-slate-800 py-3 font-semibold active:bg-slate-700">
            Resume game
          </button>
        )}
        <button
          onClick={() => onStart({ seed: TUTORIAL_SEED, maxDays: null, tutorial: true })}
          className="w-full rounded-2xl bg-slate-800 py-3 font-semibold active:bg-slate-700"
        >
          🎓 Tutorial
        </button>
        <button onClick={() => setRulesOpen(true)} className="w-full rounded-2xl bg-slate-800 py-3 font-semibold active:bg-slate-700">
          📖 Rules
        </button>
        <section className="pt-1">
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
      </div>
      {rulesOpen && <RulesPanel onClose={() => setRulesOpen(false)} />}
    </div>
  );
};
