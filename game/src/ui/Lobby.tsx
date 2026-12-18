import { useState } from 'react';

/** An online game as the lobby shows it. (Online play is paused while real-time play is tested.) */
export interface OnlineInfo {
  code: string;
  name: string;
  opponentJoined: boolean;
  connected: boolean;
}

/** Shown to the host until someone joins with the code. */
export const Lobby = ({ online, onLeave }: { online: OnlineInfo; onLeave: () => void }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(online.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be unavailable (e.g. insecure context); the code is on screen anyway.
    }
  };

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/85 p-6 text-slate-100 backdrop-blur">
      <div className="w-full max-w-sm rounded-3xl bg-slate-900 p-6 text-center shadow-2xl ring-1 ring-white/10">
        <div className="text-sm text-slate-400">{online.name}</div>
        <div className="mt-1 text-lg font-semibold">Share this code</div>
        <button onClick={copy} className="mt-4 flex w-full justify-center gap-2" aria-label="Copy code">
          {online.code.split('').map((ch, i) => (
            <span key={i} className="flex h-14 w-11 items-center justify-center rounded-xl bg-slate-800 font-mono text-3xl font-bold">
              {ch}
            </span>
          ))}
        </button>
        <div className="mt-2 h-4 text-xs text-emerald-300">{copied ? 'Copied!' : ''}</div>
        <div className="mt-3 animate-pulse text-sm text-sky-300">Waiting for an opponent to join…</div>
        <p className="mt-1 text-xs text-slate-500">They choose Online → Join and type the code. You'll play red and go first.</p>
        <button onClick={onLeave} className="mt-5 w-full rounded-2xl bg-slate-800 py-3 font-semibold active:bg-slate-700">
          Leave
        </button>
      </div>
    </div>
  );
};
