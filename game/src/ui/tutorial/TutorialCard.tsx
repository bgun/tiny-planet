// The tutorial's card, under the top bar so the tile panel at the bottom stays free.
import type { TutorialStep } from './steps';

export const TutorialCard = ({
  step,
  index,
  total,
  onNext,
  onSkip,
  onMenu,
}: {
  step: TutorialStep;
  index: number;
  total: number;
  onNext: () => void;
  /** Skip tutorial, or Keep playing on the last card: the game carries on as an ordinary one. */
  onSkip: () => void;
  onMenu: () => void;
}) => (
  <div className="pointer-events-none absolute inset-x-0 top-[calc(max(env(safe-area-inset-top),0.5rem)+6.5rem)] z-20 flex justify-center px-3">
    <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-amber-300/40 bg-slate-950/90 p-3 text-slate-100 shadow-2xl backdrop-blur">
      <div className="flex items-baseline gap-2">
        <span className="text-2xs font-semibold text-amber-300">
          {index + 1}/{total}
        </span>
        <span className="font-bold">{step.title}</span>
        {step.kind === 'watch' && <span className="ml-auto text-2xs text-slate-400">watching…</span>}
      </div>
      <p className="mt-1 text-sm leading-snug text-slate-200">{step.body}</p>
      <div className="mt-2 flex items-center justify-end gap-2">
        {step.final ? (
          <>
            <button onClick={onMenu} className="rounded-xl bg-slate-800 px-4 py-2 text-sm font-semibold active:bg-slate-700">
              Main menu
            </button>
            <button onClick={onSkip} className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-bold text-slate-950 active:bg-emerald-400">
              Keep playing
            </button>
          </>
        ) : (
          <>
            <button onClick={onSkip} className="mr-auto rounded-xl px-2 py-2 text-xs text-slate-400 active:bg-slate-800">
              Skip tutorial
            </button>
            {step.kind === 'info' && (
              <button onClick={onNext} className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-bold text-slate-950 active:bg-emerald-400">
                Next
              </button>
            )}
          </>
        )}
      </div>
    </div>
  </div>
);
