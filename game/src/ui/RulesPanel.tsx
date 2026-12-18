// The rulebook, generated from the tables in src/rules/ so it always matches the game.
import type { ReactNode } from 'react';
import { BUILDINGS, ECONOMY, FOREST_WOOD, SETTLEMENT_DEFENSE, RESEARCH, RESOURCES, TECHS, TERRAIN, TIME, UNITS, WALLS, WOLVES, WORLD, type BuildingId, type TerrainId, type TechId, type UnitId } from '../rules';
import { buildingDef, techDef, unitDef, upgradeFor } from '../engine/logic';
import { mmss } from './clock';
import { fmt, ICON, PER_MINUTE, perMinute, ResourceList } from './format';

/** Wood a forest lumber camp cuts a minute. */
const campPerMinute = (BUILDINGS.lumberCamp.produces.wood ?? 0) * (BUILDINGS.lumberCamp.terrainMultiplier?.forest ?? 1) * PER_MINUTE;

const terrainIds = Object.keys(TERRAIN) as TerrainId[];
const buildable = terrainIds.filter((t) => TERRAIN[t].buildable);
const unbuildable = terrainIds.filter((t) => !TERRAIN[t].buildable);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const names = (ids: TerrainId[]) => ids.map((t) => TERRAIN[t].name).join(', ');
const techName = (t?: string) => (t ? techDef(t as TechId).name : null);
const buildingIds = Object.keys(BUILDINGS) as BuildingId[];
const techIds = Object.keys(TECHS) as TechId[];

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mt-5">
    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">{title}</h3>
    <div className="space-y-1.5 text-sm text-slate-200">{children}</div>
  </section>
);

const Swatch = ({ terrain }: { terrain: TerrainId }) => (
  <span className="mr-1.5 inline-block h-3 w-3 rounded-sm align-[-1px]" style={{ background: TERRAIN[terrain].color }} />
);

const BuildingCard = ({ id }: { id: BuildingId }) => {
  const def = buildingDef(id);
  const places = def.allowedTerrain ?? buildable;
  const notPlaces = terrainIds.filter((t) => !places.includes(t));
  const hasOutput = RESOURCES.some((r) => def.produces[r]);
  const mult = (t: TerrainId) => def.terrainMultiplier?.[t] ?? 1;
  const base = def.upgradeOf ? buildingDef(def.upgradeOf as BuildingId) : null;
  const next = upgradeFor(id);
  const extras = [
    base && `upgrade of ${base.name}`,
    techName(def.requiresTech) && `needs ${techName(def.requiresTech)}`,
    next && `upgrades to ${buildingDef(next).name}`,
    def.maxPerSettlement && `max ${def.maxPerSettlement} per settlement you own`,
    def.researchBonus && `research +${pct(def.researchBonus)}`,
  ].filter(Boolean);

  return (
    <div className={`rounded-2xl bg-slate-800/60 p-3 ${base ? 'ml-5 border-l-2 border-emerald-500/60' : ''}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">
          {base && '↳ '}
          {def.name}
        </span>
        <span className="text-xs text-slate-300">
          {base ? 'upgrade: ' : ''}
          <ResourceList value={def.cost} />
          {!base && ' 👥1'}
        </span>
      </div>
      <div className="text-xs text-slate-400">
        {def.description}
        {extras.length > 0 && ` · ${extras.join(' · ')}`}
      </div>
      {def.modifiers && (
        <div className="mt-1 text-xs text-emerald-300">
          Bonus:{' '}
          {RESOURCES.filter((r) => def.modifiers?.[r]).map((r) => `+${pct(def.modifiers![r]!)} ${ICON[r]} income`).join(', ')}{' '}
          (bonuses of the same kind don't stack)
        </div>
      )}
      <table className="mt-2 w-full text-xs">
        <tbody>
          {places.map((t) => {
            const m = mult(t);
            const out = Object.fromEntries(RESOURCES.map((r) => [r, (def.produces[r] ?? 0) * m]));
            return (
              <tr key={t} className="border-t border-white/5">
                <td className="py-1">
                  <Swatch terrain={t} />
                  {TERRAIN[t].name}
                </td>
                <td className="py-1 text-right">
                  {!hasOutput ? (
                    <span className="text-slate-400">✓ can build</span>
                  ) : m === 0 ? (
                    <span className="text-amber-300">can build, produces nothing</span>
                  ) : (
                    <span className="text-emerald-300">
                      <ResourceList value={perMinute(out)} sign /> {m !== 1 && <span className="text-slate-400">(×{fmt(m)})</span>}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
          <tr className="border-t border-white/5">
            <td className="py-1 text-slate-400" colSpan={2}>
              {base
                ? `Replaces one of your ${base.name}s in place: same tile, no extra people.`
                : `✕ Can't build on: ${names(notPlaces)}`}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
};

export const RulesPanel = ({ onClose }: { onClose: () => void }) => (
  <div className="absolute inset-0 z-30 flex flex-col bg-slate-950 text-slate-100">
    <div className="flex items-center justify-between border-b border-white/10 px-4 pb-3 pt-[max(env(safe-area-inset-top),0.75rem)]">
      <h2 className="text-xl font-bold">Rules</h2>
      <button onClick={onClose} className="rounded-full px-3 py-1 text-slate-400 active:bg-slate-800" aria-label="Close">
        ✕
      </button>
    </div>
    <div className="flex-1 overflow-y-auto px-4 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
      <Section title="Goal">
        <p>
          Two players build on a tiny hex planet at the same time, in real time. A day lasts {mmss(TIME.dayLength)}. You lose
          when you have no settlements left: conquered by your rival, or torn down by wolves. If both of you lose your last one,
          the wolves win. With a time limit, whoever holds more settlements when it runs out wins (then more people).
        </p>
      </Section>

      <Section title="Time, day and night">
        <p>
          • The sun circles the equator once a day, so half the planet is always in night. Buildings make their goods one at a
          time (a farm making {3 * PER_MINUTE} food a minute finishes one every {fmt(60 / (3 * PER_MINUTE))} s); the ring over each shows the next one coming. Settlements
          make no resources, only villagers.
        </p>
        <p>
          • <b>Wolves</b> 🐺 roam the dark. A new one appears every night, so they add up. They run {WOLVES.speed} tiles a minute
          (faster than a warrior, slower than a horseman), can climb mountains where troops can't follow, and freeze and vanish in
          daylight, reappearing where they were when night returns.
        </p>
        <p>
          • Wolves run from troops within {WOLVES.fleeRadius} tiles and never step onto them. Any unit that catches a wolf kills
          it: step onto it, or wait where one vanished at dawn and catch it as night falls. Select units, then tap a wolf's tile
          to <b>hunt</b> it: they follow until they catch it, it reaches a mountain, or day comes.
        </p>
        <p>
          • Wolves hunt unguarded buildings within {WOLVES.huntRadius} tiles: one that stands on a building for {WOLVES.burnTime} s
          burns it down (no output, its villager dies). A pack of 3 or more can tear down an undefended settlement in{' '}
          {WOLVES.packBurnTime} s.
        </p>
        <p>• A burned building can be restored by sending a free villager back into it.</p>
      </Section>

      <Section title="Terrain">
        <table className="w-full text-xs">
          <tbody>
            {terrainIds.map((t) => {
              const def = TERRAIN[t];
              return (
                <tr key={t} className="border-t border-white/5">
                  <td className="py-1.5 pr-2 text-sm">
                    <Swatch terrain={t} />
                    {def.name}
                  </td>
                  <td className="py-1.5 text-slate-300">
                    {def.transport === 'road' ? 'Roads, settlements' : def.transport === 'bridge' ? 'Bridges only' : 'Impassable'}
                    {' · '}
                    {def.buildable ? 'buildings OK' : 'no buildings'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="text-xs text-slate-400">
          Shallows are water next to land; the rest is deep ocean. The top and bottom {pct(WORLD.iceCapFraction)} of the planet are ice.
        </p>
      </Section>

      <Section title="Resources & population">
        <p>
          {RESOURCES.map((r) => ICON[r]).join(' ')} Food, wood and ore are stockpiled as buildings make them. Rates are per minute.
        </p>
        <p>
          • 🌲 Forests run out: each holds {FOREST_WOOD.min}–{FOREST_WOOD.max} wood ({fmt(FOREST_WOOD.min / campPerMinute)}–{fmt(FOREST_WOOD.max / campPerMinute)} minutes of a lumber camp). Then
          it's cut down to stumps and its camp makes no more wood; farms there work as before.
        </p>
        <p>
          • 🏠 Settlements house your people: {ECONOMY.capitalHousing} in your capital, {ECONOMY.settlementHousing} in each other
          settlement. Villagers, workers and troops all count.
        </p>
        <p>
          • 🌾 Your capital feeds {ECONOMY.capitalFeeds} people by itself. Everyone else eats{' '}
          {fmt(ECONOMY.foodPerPop * PER_MINUTE)} 🌾 a minute from your stores, taken every {TIME.beat} s, so farms keep a big
          population going. If the stores can't feed everyone, you lose a person every {TIME.beat} s until they can.
        </p>
        <p>
          • 👥 Villagers live in settlements. They don't grow by themselves: buy a <b>new villager</b> at a settlement for{' '}
          <ResourceList value={ECONOMY.villagerCost} /> while there's housing for them.
        </p>
        <p>
          • A building takes one free villager from the nearest settlement by road, who walks there ({ECONOMY.villagerSpeed} tiles a
          minute on roads) and builds it in {ECONOMY.buildSeconds} s, so nearby sites are quicker; training a unit takes one from that settlement;
          founding a settlement moves {ECONOMY.settlementPop} villagers there.
        </p>
        <p>
          • Disband any building, settlement (not your capital) or unit to get {pct(ECONOMY.disbandRefund)} of its cost back
          (rounded up). A building's or settlement's people go back to the nearest settlement; a disbanded unit's soldier
          leaves.
        </p>
      </Section>

      <Section title="Roads, bridges & settlements">
        <p>
          • <b>Road</b> (<ResourceList value={ECONOMY.roadCost} />
          ): on land next to any road or bridge, or your own settlement or building. Roads and bridges belong to nobody:
          both players use and extend them.
        </p>
        <p>
          • <b>Bridge</b> (<ResourceList value={ECONOMY.bridgeCost} />, needs {techName(ECONOMY.bridgeRequiresTech)}): like a road, but on
          shallows. Built one tile at a time, in any direction.
        </p>
        <p>
          • <b>Settlement</b> (<ResourceList value={ECONOMY.settlementCost} /> and {ECONOMY.settlementPop} villagers who move in for your second; each one after
          costs {ECONOMY.settlementCostFactor}× the last): on land next to your road or bridge, at least {ECONOMY.minSettlementDistance} tiles
          from any other settlement.
        </p>
      </Section>

      <Section title="Buildings">
        <p className="text-xs text-slate-400">
          Every building goes on an empty tile or a road <b className="text-slate-200">next to any road, building or settlement</b>,
          never on {names(unbuildable)}. Spreading out finds better land but is harder to guard from wolves. Buildings work as roads
          (units cross them at full speed, even on mountains). Output per minute depends on the tile's terrain:
        </p>
        {buildingIds.map((id) => (
          <BuildingCard key={id} id={id} />
        ))}
      </Section>

      <Section title="Units & combat">
        <table className="w-full text-xs">
          <thead className="text-slate-400">
            <tr>
              <th className="py-1 text-left font-normal">Unit</th>
              <th className="py-1 text-left font-normal">⚔️ power / 🏃 tiles a minute</th>
              <th className="py-1 text-left font-normal">Cost</th>
            </tr>
          </thead>
          <tbody>
            {(Object.keys(UNITS) as UnitId[]).map((u) => {
              const def = unitDef(u);
              const needs = [
                techName(def.requiresTech),
                def.requiresBuilding ? buildingDef(def.requiresBuilding as BuildingId).name : null,
              ].filter(Boolean);
              return (
                <tr key={u} className="border-t border-white/5 align-top">
                  <td className="py-1.5 pr-2 text-sm">
                    {def.name}
                    {needs.length > 0 && <div className="text-2xs text-slate-400">needs {needs.join(' + ')}</div>}
                  </td>
                  <td className="py-1.5">
                    {def.power} / {def.speed}
                  </td>
                  <td className="py-1.5">
                    <ResourceList value={def.cost} /> 👥{def.popCost}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p>• Train at your settlements. Units walk along any road, bridge, settlement or building, and over open land.</p>
        <p>
          • Speeds are on roads; a step into or out of a settlement takes {TIME.offRoadFactor}× as long, and a step over open
          land {TIME.openLandFactor}× as long, so troops take the quickest way, roads included, to wherever you send them.
          Units on the same hex can move together (Move all), at the slowest one's pace.
        </p>
        <p>
          • <b>Battles</b> start when units try to move into a hex held by rival troops. They're fought as one-on-one duels, strongest
          first: a unit wins with chance ⚔️ ÷ (⚔️ + rival ⚔️ + 🛡️ walls); the loser dies. It goes on until one side has no units
          left. Equal units are 50/50; one warrior against two has to win twice.
        </p>
        <p>
          • Troops standing on an undefended rival building burn it after {WOLVES.burnTime} s, like a wolf. Walking into an
          undefended rival settlement captures it: one of your units settles there as a villager.
        </p>
      </Section>

      <Section title="Walls">
        <p>
          • Settlements give their defenders 🛡️ +{SETTLEMENT_DEFENSE}. Walls add more: build them on any hex by your roads,
          buildings or settlements, including on top of a road, building or settlement.
        </p>
        <table className="w-full text-xs">
          <tbody>
            {Object.values(WALLS).map((w) => (
              <tr key={w.name} className="border-t border-white/5">
                <td className="py-1.5 pr-2 text-sm">{w.name}</td>
                <td className="py-1.5">🛡️ +{w.defense}</td>
                <td className="py-1.5">{w.breakSeconds} s to break</td>
                <td className="py-1.5">
                  <ResourceList value={w.cost} />
                  <span className="text-slate-400"> · {techName(w.requiresTech)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          • {WALLS.wood.name}s need {techName(WALLS.wood.requiresTech)}; {techName(WALLS.stone.requiresTech)} upgrades one to stone.
          Your own troops and villagers pass through your walls.
        </p>
        <p>
          • Enemy troops can't walk onto your wall. Sent there, they stop beside it and break it down (one unit takes the time
          above; more go faster), fighting anyone standing on it first. Once broken, the wall is gone.
        </p>
        <p>• Wolves never set foot on a wall, so a ring of walls keeps them away from everything inside.</p>
        <p>• Wall the hexes around your holdings to ring them in; roads pass through gates.</p>
      </Section>

      <Section title="Research">
        <p className="text-xs text-slate-400">
          One tech at a time, taking the time shown (each Library makes it {pct(BUILDINGS.library.researchBonus)} faster). Switching keeps your progress. All of them take{' '}
          {mmss(techIds.reduce((t, id) => t + techDef(id).time, 0) / RESEARCH.baseRate)}, more than a game, so choose.
        </p>
        {techIds.map((t) => {
          const def = techDef(t);
          return (
            <p key={t}>
              • <b>{def.name}</b> (⏱ {mmss(def.time / RESEARCH.baseRate)}
              {def.requires.length > 0 && `, after ${def.requires.map((r) => techName(r)).join(' + ')}`}): {def.description}
            </p>
          );
        })}
      </Section>
    </div>
  </div>
);
