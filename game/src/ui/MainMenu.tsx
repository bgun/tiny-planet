import { useState, type ReactNode } from 'react';
import { randomSeed } from '../engine/rng';
import { CODE_LENGTH, lastOnlineCode, normalizeCode, onlineEnabled } from '../online/api';
import { VICTORY } from '../rules';
import { RulesPanel } from './RulesPanel';
import type { NewGameConfig } from './useGame';

interface OnlineActions {
  host: (name: string, maxTurns: number, seed: number) => Promise<unknown>;
  join: (code: string) => Promise<unknown>;
}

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
  online,
  toast,
}: {
  onStart: (c: NewGameConfig) => void;
  canResume: boolean;
  onResume: () => void;
  online: OnlineActions;
  toast: string | null;
}) => {
  const [mode, setMode] = useState<'ai' | 'online'>('ai');
  const [maxTurns, setMaxTurns] = useState(VICTORY.defaultTurns);
  const [seed, setSeed] = useState(randomSeed);
  const [gameName, setGameName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const lastCode = lastOnlineCode.get();

  const run = async (task: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await task();
    } finally {
      setBusy(false);
    }
  };

  const lengthPicker = (
    <section>
      <Label>Game length</Label>
      <div className="grid grid-cols-3 gap-2">
        {VICTORY.turnOptions.map((n) => (
          <Toggle key={n} active={maxTurns === n} onClick={() => setMaxTurns(n)}>
            {n} turns
          </Toggle>
        ))}
      </div>
    </section>
  );

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 overflow-y-auto bg-gradient-to-b from-slate-950 via-slate-900 to-indigo-950 px-6 py-8 text-slate-100">
      <div className="text-center">
        <div className="text-5xl">🪐</div>
        <h1 className="mt-2 text-[3.375rem] leading-none font-bold tracking-[-0.045em]">tiny planet</h1>
        <p className="mt-2 text-sm text-slate-400">build, expand, conquer</p>
      </div>

      <div className="w-full max-w-sm space-y-5 rounded-3xl bg-slate-900/80 p-5 shadow-xl">
        <section>
          <Label>Opponent</Label>
          <div className="grid grid-cols-2 gap-2">
            <Toggle active={mode === 'ai'} onClick={() => setMode('ai')}>
              vs AI
            </Toggle>
            <Toggle active={mode === 'online'} onClick={() => setMode('online')} disabled={!onlineEnabled}>
              Online {!onlineEnabled && <span className="text-xs">(not set up)</span>}
            </Toggle>
          </div>
        </section>

        {mode === 'ai' ? (
          <>
            {lengthPicker}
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
              onClick={() => onStart({ seed, maxTurns })}
              className="w-full rounded-2xl bg-emerald-500 py-4 text-lg font-bold text-slate-950 active:bg-emerald-400"
            >
              New game
            </button>
          </>
        ) : (
          <>
            <section>
              <Label>Create a game</Label>
              <input
                value={gameName}
                onChange={(e) => setGameName(e.target.value.slice(0, 40))}
                placeholder="Ben's Game"
                className="w-full rounded-xl bg-slate-800 px-3 py-3 text-slate-100 outline-none placeholder:text-slate-500"
              />
            </section>
            {lengthPicker}
            <button
              disabled={busy}
              onClick={() => run(() => online.host(gameName || "Tiny Planet game", maxTurns, randomSeed()))}
              className="w-full rounded-2xl bg-emerald-500 py-4 text-lg font-bold text-slate-950 active:bg-emerald-400 disabled:opacity-60"
            >
              Create game
            </button>

            <section className="border-t border-white/10 pt-4">
              <Label>Join with a code</Label>
              <div className="flex gap-2">
                <input
                  value={code}
                  onChange={(e) => setCode(normalizeCode(e.target.value))}
                  placeholder="F7WJ9"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  className="min-w-0 flex-1 rounded-xl bg-slate-800 px-3 py-3 text-center font-mono text-xl tracking-[0.3em] text-slate-100 outline-none placeholder:text-slate-600"
                />
                <button
                  disabled={busy || code.length !== CODE_LENGTH}
                  onClick={() => run(() => online.join(code))}
                  className="rounded-xl bg-indigo-600 px-5 font-semibold active:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-500"
                >
                  Join
                </button>
              </div>
              {lastCode && (
                <button
                  disabled={busy}
                  onClick={() => run(() => online.join(lastCode))}
                  className="mt-2 w-full rounded-xl bg-slate-800 py-2.5 text-sm font-semibold active:bg-slate-700"
                >
                  Rejoin <span className="font-mono">{lastCode}</span>
                </button>
              )}
            </section>
            {toast && <div className="text-center text-sm text-amber-300">{toast}</div>}
          </>
        )}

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
