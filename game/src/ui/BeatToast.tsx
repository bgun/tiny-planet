import { useEffect, useState } from 'react';
import type { BeatReport } from '../engine/state';
import { ResourceList } from './format';

/** "Harvest +6 🌾 +3 🪵" for a few seconds after each production beat. */
export const BeatToast = ({ beat }: { beat: BeatReport | null }) => {
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    if (!beat) return;
    setShown(beat.time);
    const t = window.setTimeout(() => setShown((cur) => (cur === beat.time ? null : cur)), 3500);
    return () => window.clearTimeout(t);
  }, [beat]);
  if (!beat || shown !== beat.time || !Object.values(beat.gained).some((v) => v > 0)) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[calc(env(safe-area-inset-top)+12rem)] flex justify-center">
      <div className="rounded-full bg-emerald-500/95 px-4 py-1.5 text-sm font-semibold text-slate-950 shadow-lg">
        Harvest <ResourceList value={beat.gained} sign />
      </div>
    </div>
  );
};
