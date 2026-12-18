import { useEffect, useState } from 'react';
import { techDef } from './engine/logic';
import { researchLeft } from './engine/research';
import { Scene } from './render/Scene';
import { BattleCard } from './ui/BattleCard';
import { mmss } from './ui/clock';
import { GameOver } from './ui/GameOver';
import { Hud } from './ui/Hud';
import { MainMenu } from './ui/MainMenu';
import { TechPanel } from './ui/TechPanel';
import { TilePanel } from './ui/TilePanel';
import { useGame } from './ui/useGame';
import { TutorialCard } from './ui/tutorial/TutorialCard';
import { useTutorial } from './ui/tutorial/useTutorial';

export default function App() {
  const game = useGame();
  const [menuOpen, setMenuOpen] = useState(true);
  const [techOpen, setTechOpen] = useState(false);
  const { session, setPaused } = game;
  // The tutorial runs until it's finished, skipped, or you open the menu; the game then carries on as an ordinary one.
  const [tutorialOn, setTutorialOn] = useState(false);
  const tutorial = useTutorial(game, tutorialOn && !menuOpen, () => setTutorialOn(false));
  const openMenu = () => {
    setTutorialOn(false);
    setMenuOpen(true);
  };
  // Dev-only handle so scripts (and Claude) can drive the game in a browser.
  if (import.meta.env.DEV) (window as unknown as { __tp: unknown }).__tp = game;

  // The clock runs only while playing (the main menu doubles as the pause screen).
  useEffect(() => setPaused(menuOpen || !session), [menuOpen, session, setPaused]);
  // Larger UI text while playing (see index.css).
  const inGame = !!session && !menuOpen;
  useEffect(() => {
    document.documentElement.classList.toggle('in-game', inGame);
    // The menu's turning-planet video (index.html) only plays while it's showing.
    const video = document.getElementById('planet-bg') as HTMLVideoElement | null;
    if (inGame) video?.pause();
    else video?.play().catch(() => {});
  }, [inGame]);

  if (!session || menuOpen) {
    return (
      <MainMenu
        canResume={!!session && session.state.status === 'playing'}
        onResume={() => setMenuOpen(false)}
        onStart={(cfg) => {
          game.newGame(cfg);
          setTutorialOn(!!cfg.tutorial);
          setMenuOpen(false);
        }}
      />
    );
  }

  const { state } = session;
  const me = state.players[game.me];
  const recent = state.log.slice(-3);

  return (
    <div className="absolute inset-0">
      <Scene
        world={session.world}
        state={state}
        selected={game.selected}
        selectedUnits={game.movingUnits}
        me={game.me}
        marks={game.marks}
        focus={game.focus}
        onTileTap={game.onTileTap}
      />

      <Hud session={session} game={game} onMenu={openMenu} />

      {tutorial.step && state.status === 'playing' && (
        <TutorialCard
          step={tutorial.step}
          index={tutorial.index}
          total={tutorial.total}
          onNext={tutorial.next}
          onSkip={tutorial.skip}
          onMenu={openMenu}
        />
      )}

      {game.toast && (
        <div className="pointer-events-none absolute inset-x-0 top-[calc(env(safe-area-inset-top)+12rem)] flex justify-center">
          <div className="rounded-full bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 shadow-lg">{game.toast}</div>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col">
        <div
          className={`flex items-end justify-between gap-2 px-3 ${
            game.selected === null ? 'pb-[max(env(safe-area-inset-bottom),0.75rem)]' : 'pb-2'
          }`}
        >
          <div className="max-w-[55%] space-y-0.5 text-2xs text-slate-300/90">
            {game.selected === null &&
              recent.map((l, i) => (
                <div key={`${l.time}-${i}-${l.text}`} className="truncate">
                  <span
                    className="mr-1 inline-block h-1.5 w-1.5 rounded-full"
                    style={{ background: l.player === null ? '#94a3b8' : state.players[l.player].color }}
                  />
                  {l.text}
                </div>
              ))}
          </div>
          <div className="pointer-events-auto flex gap-2">
            <button
              onClick={() => game.focusTile(session.world.starts[game.me])}
              className="rounded-2xl bg-slate-900/85 px-3 py-3 text-lg shadow-lg active:bg-slate-800"
              aria-label="Go home"
            >
              🏠
            </button>
            <button
              onClick={() => setTechOpen(true)}
              className={`rounded-2xl px-4 py-3 text-sm shadow-lg ${
                me.researching ? 'bg-slate-900/85 text-slate-100 active:bg-slate-800' : 'animate-pulse bg-indigo-600 text-white'
              }`}
            >
              🔬{' '}
              {me.researching
                ? `${techDef(me.researching).name} · ${mmss(researchLeft(state, game.me, me.researching))}`
                : 'Research'}
            </button>
          </div>
        </div>
        {game.selected !== null && <TilePanel session={session} tile={game.selected} game={game} />}
      </div>

      {game.userPaused && state.status === 'playing' && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/40">
          <button onClick={() => game.setUserPaused(false)} className="rounded-3xl bg-slate-900/95 px-8 py-5 text-center text-slate-100 shadow-2xl">
            <div className="text-2xl font-bold">Paused</div>
            <div className="mt-1 text-sm text-emerald-300">▶️ Resume</div>
          </button>
        </div>
      )}
      {game.battle && <BattleCard state={state} battle={game.battle} me={game.me} nameOf={game.nameOf} onClose={game.dismissBattle} />}
      {techOpen && <TechPanel session={session} game={game} onClose={() => setTechOpen(false)} />}
      {state.status === 'ended' && <GameOver session={session} game={game} onNewGame={openMenu} />}
    </div>
  );
}
