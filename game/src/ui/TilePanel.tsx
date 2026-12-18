import type { ReactNode } from 'react';
import {
  buildingDef,
  buildingOutput,
  checkBuilding,
  checkRoad,
  checkSettlement,
  checkWall,
  forestWood,
  isFelled,
  checkWallUpgrade,
  checkRestore,
  checkTrain,
  checkUpgrade,
  fortificationAt,
  disbandValue,
  income,
  refund,
  roadCost,
  settlementCost,
  unitDef,
  type Check,
} from '../engine/logic';
import { checkVillager, foodUpkeep } from '../engine/population';
import { BUILDINGS, ECONOMY, TERRAIN, WALLS, UNITS, WOLVES, type BuildingId, type UnitId } from '../rules';
import { isDark } from '../engine/sun';
import { fmt, PER_MINUTE, perMinute, ResourceList } from './format';
import { ownerOf } from '../engine/state';
import type { GameApi, Session } from './useGame';

const ActionButton = ({
  check,
  onClick,
  title,
  detail,
  cost,
}: {
  check: Check;
  onClick: () => void;
  title: string;
  detail?: ReactNode;
  cost: ReactNode;
}) => (
  <button
    disabled={!!check}
    onClick={onClick}
    className="flex min-h-14 flex-col items-start rounded-xl bg-slate-800/90 px-3 py-2 text-left text-sm active:bg-slate-700 disabled:opacity-45"
  >
    <span className="flex w-full items-baseline justify-between gap-2">
      <span className="font-semibold">{title}</span>
      {detail && <span className="text-xs text-emerald-300">{detail}</span>}
    </span>
    <span className="text-xs text-slate-300">{cost}</span>
    {check && <span className="text-2xs text-amber-300">{check.reason}</span>}
  </button>
);

/** Only offer options that make sense on this tile; "soft" failures show disabled with a reason. */
const visible = (c: Check) => !c || c.soft;

export const TilePanel = ({ session, tile, game }: { session: Session; tile: number; game: GameApi }) => {
  const { world, state } = session;
  const t = world.tiles[tile];
  const terrain = TERRAIN[t.terrain];
  const structure = state.structures[tile];
  const myTurn = state.status === 'playing';
  const p = game.me;
  const unitsHere = state.units.filter((u) => u.tile === tile);
  // Wolves only show at night (by day they're hidden even from you).
  const visibleWolves = isDark(t, state.time, state.sunPhase) ? state.wolves.filter((w) => w.tile === tile) : [];

  const roadCheck = checkRoad(world, state, p, tile);
  const settleCheck = checkSettlement(world, state, p, tile);
  const buildingChecks = (Object.keys(BUILDINGS) as BuildingId[])
    .map((b) => ({ b, check: checkBuilding(world, state, p, tile, b) }))
    .filter(({ check }) => visible(check));
  const villagerCheck = structure?.kind === 'settlement' && structure.owner === p ? checkVillager(world, state, p, tile) : undefined;
  const trainChecks = (Object.keys(UNITS) as UnitId[])
    .map((u) => ({ u, check: checkTrain(state, p, tile, u) }))
    .filter(({ check }) => visible(check));

  const ownerId = ownerOf(structure);
  const owner = ownerId === null ? null : state.players[ownerId];
  const disbandRefund = myTurn ? disbandValue(state, p, tile) : null;
  const upgrade = myTurn ? checkUpgrade(state, p, tile) : null;
  const wallCheck = myTurn ? checkWall(world, state, p, tile) : { reason: '', soft: false };
  const wallUpgrade = myTurn ? checkWallUpgrade(state, p, tile) : undefined;
  const wall = state.walls[tile];
  const felled = isFelled(world, state, tile);
  const walls = fortificationAt(state, tile, ownerId ?? wall?.owner ?? null);
  const myMovable = myTurn ? unitsHere.filter((u) => u.owner === p) : [];
  const restoreCheck = myTurn ? checkRestore(world, state, p, tile) : { reason: '', soft: false };
  const moving = game.movingUnits;
  const isMoving = (ids: number[]) => !!moving && moving.length === ids.length && ids.every((id) => moving.includes(id));
  const stackIds = myMovable.map((u) => u.id);
  const structureName = !structure
    ? null
    : structure.kind === 'building'
      ? buildingDef(structure.building).name
      : structure.kind === 'settlement'
        ? structure.capital
          ? 'Capital'
          : 'Settlement'
        : structure.kind === 'bridge'
          ? 'Bridge'
          : 'Road';

  return (
    <div className="pointer-events-auto max-h-[42vh] overflow-y-auto rounded-t-3xl bg-slate-950/90 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 text-slate-100 shadow-2xl backdrop-blur">
      {/* Tapping the handle or header closes the panel, like the ✕. */}
      <div className="cursor-pointer" onClick={() => game.setSelected(null)}>
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-600" />
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-lg font-semibold">
              {structureName ? `${structureName} · ` : ''}
              {felled ? 'Stumps' : terrain.name}
            </div>
            <div className="text-xs text-slate-400">
              {owner && (
                <span>
                  <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: owner.color }} />
                  {game.nameOf(ownerId!)}
                  {' · '}
                </span>
              )}
              {terrain.transport === null ? 'Impassable' : terrain.transport === 'bridge' ? 'Bridges only' : 'Walkable'}
              {terrain.buildable ? '' : ' · Unbuildable'}
              {t.terrain === 'forest' && !felled && ` · 🪵 ${forestWood(tile) - (state.woodCut[tile] ?? 0)} wood left`}
              {wall && ` · 🧱 ${WALLS[wall.material].name}${wall.owner !== ownerId ? ` (${game.nameOf(wall.owner)})` : ''}`}
              {wall && wall.damage > 0 && ` · ${Math.round((100 * wall.damage) / WALLS[wall.material].breakSeconds)}% broken`}
              {walls.defense > 0 && ` · 🛡️ +${walls.defense} defense`}
            </div>
          </div>
          <button className="rounded-full px-3 py-1 text-slate-400 active:bg-slate-800" aria-label="Close">
            ✕
          </button>
        </div>
      </div>

      {structure?.kind === 'building' && !structure.burned && !structure.site && (
        <div className="mt-2 text-sm text-slate-300">
          Produces <ResourceList value={perMinute(buildingOutput(world, tile, structure.building, state))} sign /> a minute.{' '}
          {buildingDef(structure.building).description}
        </div>
      )}
      {structure?.kind === 'building' && structure.burning && (
        <div className="mt-2 rounded-xl bg-orange-600/30 px-3 py-2 text-sm font-semibold text-orange-200">
          🔥 On fire! Burns down in {Math.max(0, Math.ceil(WOLVES.burnTime - (state.time - structure.burning.since)))} s unless troops arrive.
        </div>
      )}
      {structure?.kind === 'building' && structure.burned && (
        <div className="mt-2 text-sm text-slate-300">
          Burned down: produces nothing and its villager is gone. A free villager can move in and restore it.
        </div>
      )}
      {structure?.kind === 'settlement' && (
        <div className="mt-2 text-sm text-slate-300">
          👥 {structure.villagers} free villager{structure.villagers === 1 ? '' : 's'}
          {structure.owner === p && (
            <span className="block text-xs text-slate-400">
              🌾 Farms make {fmt(income(world, state, p).food * PER_MINUTE)}/min, your people eat {fmt(foodUpkeep(state, p) * PER_MINUTE)}/min
              {foodUpkeep(state, p) > income(world, state, p).food ? ' · eating into your stores' : ''}
            </span>
          )}
        </div>
      )}

      {visibleWolves.length > 0 && (
        <div className="mt-2 rounded-xl bg-slate-800/70 px-3 py-2 text-sm">
          🐺 {visibleWolves.length === 1 ? 'A wolf' : `${visibleWolves.length} wolves`}
          <span className="text-xs text-slate-400">
            {' '}
            · select units (Move), then tap this tile to hunt it
          </span>
        </div>
      )}
      {unitsHere.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {myMovable.length > 1 && (
            <button
              onClick={() => game.setMovingUnits(isMoving(stackIds) ? null : stackIds)}
              className={`w-full rounded-xl px-3 py-2 text-sm font-semibold ${isMoving(stackIds) ? 'bg-amber-500 text-slate-950' : 'bg-sky-600'}`}
            >
              {isMoving(stackIds)
                ? 'Cancel'
                : `Move all ${myMovable.length} · ⚔️${myMovable.reduce((t, u) => t + unitDef(u.type).power, 0)} · 🏃${Math.min(
                    ...myMovable.map((u) => unitDef(u.type).speed),
                  )}/min`}
            </button>
          )}
          {unitsHere.map((u) => {
            const def = unitDef(u.type);
            const mine = u.owner === p && myTurn;
            return (
              <div key={u.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/70 px-3 py-2 text-sm">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: state.players[u.owner].color }} />
                <span className="font-semibold">{def.name}</span>
                <span className="whitespace-nowrap text-xs text-slate-400">
                  ⚔️{def.power} · 🏃{def.speed}/min{u.hunting !== undefined ? ' · hunting' : u.path.length ? ' · walking' : ''}
                </span>
                {mine && !moving && (
                  <button
                    onClick={() => game.dispatch({ type: 'disbandUnit', unitId: u.id })}
                    className="ml-auto rounded-lg px-2 py-1.5 text-xs text-slate-400 active:bg-slate-700"
                    title="Disband for half its cost (the soldier leaves)"
                  >
                    Disband <ResourceList value={refund(def.cost)} sign />
                  </button>
                )}
                {mine && (
                  <button
                    onClick={() => game.setMovingUnits(isMoving([u.id]) ? null : [u.id])}
                    className={`${moving ? 'ml-auto ' : ''}rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-40 ${
                      isMoving([u.id]) ? 'bg-amber-500 text-slate-950' : 'bg-sky-600'
                    }`}
                  >
                    {isMoving([u.id]) ? 'Cancel' : 'Move'}
                  </button>
                )}
              </div>
            );
          })}
          {moving && (
            <div className="text-xs text-slate-400">
              Tap an outlined tile: green to go there, orange/red to attack (orange = better than even odds). Tap a wolf's
              tile to hunt it. Steps into settlements and walls are half speed.
            </div>
          )}
        </div>
      )}

      {myTurn && !moving && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          {visible(roadCheck) && (
            <ActionButton
              check={roadCheck}
              title={terrain.transport === 'bridge' ? 'Bridge' : 'Road'}
              cost={<ResourceList value={roadCost(world, tile)} />}
              onClick={() => game.dispatch({ type: 'buildRoad', tile })}
            />
          )}
          {visible(settleCheck) && (
            <ActionButton
              check={settleCheck}
              title="Settlement"
              cost={
                <>
                  <ResourceList value={settlementCost(state, p)} /> 👥{ECONOMY.settlementPop} move in
                </>
              }
              onClick={() => game.dispatch({ type: 'foundSettlement', tile })}
            />
          )}
          {buildingChecks.map(({ b, check }) => {
            const def = buildingDef(b);
            const out = buildingOutput(world, tile, b, state);
            const hasOutput = Object.values(out).some((v) => v > 0);
            return (
              <ActionButton
                key={b}
                check={check}
                title={def.name}
                detail={hasOutput ? <ResourceList value={perMinute(out)} sign /> : undefined}
                cost={
                  <>
                    <ResourceList value={def.cost} /> 👥1
                  </>
                }
                onClick={() => game.dispatch({ type: 'buildBuilding', tile, building: b })}
              />
            );
          })}
          {villagerCheck !== undefined && (
            <ActionButton
              check={villagerCheck}
              title="New villager"
              cost={
                <>
                  <ResourceList value={ECONOMY.villagerCost} /> 👥+1
                </>
              }
              onClick={() => game.dispatch({ type: 'newVillager', tile })}
            />
          )}
          {trainChecks.map(({ u, check }) => {
            const def = unitDef(u);
            return (
              <ActionButton
                key={u}
                check={check}
                title={`Train ${def.name}`}
                detail={`⚔️${def.power} · 🏃${def.speed}/min`}
                cost={
                  <>
                    <ResourceList value={def.cost} /> 👥{def.popCost}
                  </>
                }
                onClick={() => game.dispatch({ type: 'train', tile, unit: u })}
              />
            );
          })}
          {visible(wallCheck) && (
            <ActionButton
              check={wallCheck}
              title="Build wooden wall"
              detail={`🛡️ +${WALLS.wood.defense} · keeps wolves out`}
              cost={<ResourceList value={WALLS.wood.cost} />}
              onClick={() => game.dispatch({ type: 'buildWall', tile })}
            />
          )}
          {wallUpgrade !== undefined && visible(wallUpgrade) && (
            <ActionButton
              check={wallUpgrade}
              title="Upgrade to stone wall"
              detail={`🛡️ +${WALLS.wood.defense}→+${WALLS.stone.defense} · ${WALLS.wood.breakSeconds}→${WALLS.stone.breakSeconds} s to break`}
              cost={<ResourceList value={WALLS.stone.cost} />}
              onClick={() => game.dispatch({ type: 'upgradeWall', tile })}
            />
          )}
          {upgrade && visible(upgrade.check) && (
            <ActionButton
              check={upgrade.check}
              title={`Upgrade to ${buildingDef(upgrade.to).name}`}
              detail={<ResourceList value={perMinute(buildingOutput(world, tile, upgrade.to, state))} sign />}
              cost={<ResourceList value={buildingDef(upgrade.to).cost} />}
              onClick={() => game.dispatch({ type: 'upgradeBuilding', tile })}
            />
          )}
          {visible(restoreCheck) && (
            <ActionButton
              check={restoreCheck}
              title="Restore"
              detail="works again"
              cost={<>👥1 moves in</>}
              onClick={() => game.dispatch({ type: 'restore', tile })}
            />
          )}
          {disbandRefund && (
            <ActionButton
              check={null}
              title={`Disband ${structureName}`}
              detail="frees 👥"
              cost={
                <>
                  Refund <ResourceList value={disbandRefund} sign />
                </>
              }
              onClick={() => game.dispatch({ type: 'disband', tile })}
            />
          )}
        </div>
      )}
    </div>
  );
};
