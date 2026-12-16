import { useState } from 'react';
import { techDef } from './engine/logic';
import { Scene } from './render/Scene';
import { BattleCard } from './ui/BattleCard';
import { GameOver } from './ui/GameOver';
import { Hud } from './ui/Hud';
import { Lobby } from './ui/Lobby';
import { MainMenu } from './ui/MainMenu';
import { TechPanel } from './ui/TechPanel';
import { TilePanel } from './ui/TilePanel';
import { TurnCard } from './ui/TurnCard';
import { useGame } from './ui/useGame';

export default function App() {
  const game = useGame();
  const [menuOpen, setMenuOpen] = useState(true);
  const [techOpen, setTechOpen] = useState(false);
  const { session } = game;
  // Dev-only handle so scripts (and Claude) can drive the game in a browser.
  if (import.meta.env.DEV) (window as unknown as { __tp: unknown }).__tp = game;

  if (!session || menuOpen) {
    return (
      <MainMenu
        canResume={!!session && session.state.status === 'playing'}
        onResume={() => setMenuOpen(false)}
        onStart={(cfg) => {
          game.newGame(cfg);
          setMenuOpen(false);
        }}
        online={{
          host: async (name, maxTurns, seed) => (await game.hostOnline(name, maxTurns, seed)) && setMenuOpen(false),
          join: async (code) => (await game.joinOnline(code)) && setMenuOpen(false),
        }}
        toast={game.toast}
      />
    );
  }

  const { state } = session;
  const me = state.players[game.me];
  const { myTurn } = game;
  const waitingFor = state.status === 'playing' && state.current !== game.me ? game.nameOf(state.current) : null;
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

      <Hud session={session} game={game} onMenu={() => setMenuOpen(true)} />

      {game.toast && (
        <div className="pointer-events-none absolute inset-x-0 top-28 flex justify-center">
          <div className="rounded-full bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 shadow-lg">{game.toast}</div>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col">
        <div
          className={`flex items-end justify-between gap-2 px-3 ${
            game.selected === null ? 'pb-[max(env(safe-area-inset-bottom),0.75rem)]' : 'pb-2'
          }`}
        >
          <div className="max-w-[55%] space-y-0.5 text-[11px] text-slate-300/90">
            {waitingFor && !game.report && (
              <div className="animate-pulse font-semibold text-sky-300">{game.aiTurn ? 'AI is planning…' : `Waiting for ${waitingFor}…`}</div>
            )}
            {game.selected === null &&
              recent.map((l, i) => (
                <div key={`${l.turn}-${i}-${l.text}`} className="truncate">
                  <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full" style={{ background: state.players[l.player].color }} />
                  {l.text}
                </div>
              ))}
          </div>
          <div className={`pointer-events-auto flex items-end gap-2 ${game.selected === null ? 'flex-col' : ''}`}>
            <div className="flex gap-2">
              <button
                onClick={() => game.focusTile(session.world.starts[game.me])}
                className="rounded-2xl bg-slate-900/85 px-3 py-3 text-lg shadow-lg active:bg-slate-800"
                aria-label="Go home"
              >
                🏠
              </button>
              <button onClick={() => setTechOpen(true)} className="rounded-2xl bg-slate-900/85 px-4 py-3 text-sm text-slate-100 shadow-lg active:bg-slate-800">
                🔬 {me.researching ? techDef(me.researching).name : 'Research'}
              </button>
            </div>
            <button
              disabled={!myTurn}
              onClick={() => {
                game.setMovingUnits(null);
                game.dispatch({ type: 'endTurn' });
              }}
              className="rounded-2xl bg-emerald-500 px-6 py-3.5 text-base font-bold text-slate-950 shadow-lg active:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400"
            >
              {myTurn ? 'End turn' : waitingFor ? `${waitingFor}'s turn…` : 'End turn'}
            </button>
          </div>
        </div>
        {game.selected !== null && <TilePanel session={session} tile={game.selected} game={game} />}
      </div>

      {game.battle && (
        <BattleCard state={state} battle={game.battle} me={game.me} nameOf={game.nameOf} onClose={game.dismissBattle} />
      )}
      {!game.battle && game.report && (
        <TurnCard
          state={state}
          report={game.report}
          mine={game.report.player === game.me}
          name={game.nameOf(game.report.player)}
          onClose={game.dismissReport}
        />
      )}
      {techOpen && <TechPanel session={session} game={game} onClose={() => setTechOpen(false)} />}
      {state.status === 'ended' && <GameOver session={session} game={game} onNewGame={() => setMenuOpen(true)} />}
      {game.online && !game.online.opponentJoined && (
        <Lobby
          online={game.online}
          onLeave={() => {
            game.quit();
            setMenuOpen(true);
          }}
        />
      )}
    </div>
  );
}
