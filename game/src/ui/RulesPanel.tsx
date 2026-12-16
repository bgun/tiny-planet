// The rulebook, generated from the tables in src/rules/ so it always matches the game.
import type { ReactNode } from 'react';
import { BUILDINGS, ECONOMY, FORTIFICATIONS, FORTIFIED_HEX, RESOURCES, TECHS, TERRAIN, UNITS, VICTORY, WORLD, type BuildingId, type TerrainId, type TechId, type UnitId } from '../rules';
import { buildingDef, techDef, unitDef, upgradeFor } from '../engine/logic';
import { fmt, ICON, ResourceList } from './format';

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
    def.vp && `+${def.vp} VP`,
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
          {!base && ` 👥${ECONOMY.buildingPop}`}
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
                      <ResourceList value={out} sign /> {m !== 1 && <span className="text-slate-400">(×{fmt(m)})</span>}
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
          Two players take turns on a tiny hex planet. The game lasts the number of turns you pick ({VICTORY.turnOptions.join(', ')}).
          Most victory points at the end wins; a tie goes to whoever holds more resources.
        </p>
      </Section>

      <Section title="Victory points">
        <p>• {VICTORY.perSettlement} per settlement you hold (captured ones count for the captor)</p>
        <p>
          • Buildings:{' '}
          {buildingIds
            .map(buildingDef)
            .filter((b) => b.vp)
            .map((b) => `${b.name} +${b.vp}`)
            .join(', ')}
        </p>
        <p>
          • Techs:{' '}
          {techIds
            .map(techDef)
            .filter((t) => t.vp)
            .map((t) => `${t.name} +${t.vp}`)
            .join(', ')}
        </p>
        <p>
          • Largest Army: +{VICTORY.largestArmy.vp} for the player with the most units (at least {VICTORY.largestArmy.minUnits}; ties
          get nothing)
        </p>
      </Section>

      <Section title="Each turn">
        <p>At the start of your turn: collect income, population grows toward its cap, research completes if you've banked enough science, and your units get their moves back. Then do as many actions as you can afford and end your turn.</p>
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
          {RESOURCES.map((r) => ICON[r]).join(' ')} Food, wood, ore and science are stockpiled. Science pays for research.
        </p>
        <p>
          • Each settlement yields <ResourceList value={ECONOMY.settlementYield} sign />; your capital adds{' '}
          <ResourceList value={ECONOMY.capitalBonus} sign />.
        </p>
        <p>
          • Population cap = food income ÷ {ECONOMY.foodPerPop}. Population grows by {ECONOMY.popGrowthPerSettlement} per turn for each settlement you own, up to the cap (and shrinks by {ECONOMY.popShrinkPerTurn} per turn if food drops below it).
        </p>
        <p>
          • 👥 People are tied up for as long as what they work exists: settlement {ECONOMY.settlementPop} (your capital is free),
          building {ECONOMY.buildingPop}, unit 1 each. You need enough free people to build.
        </p>
        <p>
          • Disband any building, settlement (not your capital) or unit to get {pct(ECONOMY.disbandRefund)} of its cost back
          (rounded up) and free its people.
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
          • <b>Settlement</b> (<ResourceList value={ECONOMY.settlementCost} /> 👥{ECONOMY.settlementPop}, +{pct(ECONOMY.settlementCostGrowth)}{' '}
          for each settlement you already have): on land next to your road or bridge, at least {ECONOMY.minSettlementDistance} tiles
          from any other settlement.
        </p>
      </Section>

      <Section title="Buildings">
        <p className="text-xs text-slate-400">
          Every building goes on an empty tile or a road <b className="text-slate-200">next to one of your settlements</b>, never on{' '}
          {names(unbuildable)}. Buildings work as roads (units cross them at full speed, even on mountains). Output depends on the
          tile's terrain:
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
              <th className="py-1 text-left font-normal">⚔️ power / moves</th>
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
                    {needs.length > 0 && <div className="text-[11px] text-slate-400">needs {needs.join(' + ')}</div>}
                  </td>
                  <td className="py-1.5">
                    {def.power} / {def.moves}
                  </td>
                  <td className="py-1.5">
                    <ResourceList value={def.cost} /> 👥{def.popCost}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p>• Train at your settlements. Units travel on any road, bridge, settlement, building or fortified hex.</p>
        <p>
          • Full speed between roads, bridges and buildings. If a unit's move starts or ends on a settlement or bare fortified hex, it
          moves just 1 tile that turn.
        </p>
        <p>• Units on the same hex can move together (Move all), at the slowest one's pace, and attack together.</p>
        <p>
          • <b>Battles</b> are fought out in one move. Each round the attacker wins with chance ⚔️ ÷ (⚔️ + 🛡️): ⚔️ is the attacking
          stack's combined power, 🛡️ the defenders' combined power plus their fortification (added once). The round's loser
          loses its weakest unit, until one side is wiped out. Both sides usually take losses.
        </p>
        <p>
          • An empty enemy settlement fights with its walls alone: they can't be destroyed, but one winning round takes it. Walking
          into an undefended enemy building or fortified hex captures it.
        </p>
      </Section>

      <Section title="Fortifications">
        <p>Upgrade a settlement one level at a time. Its defense is added once to whoever defends it.</p>
        <table className="w-full text-xs">
          <tbody>
            {FORTIFICATIONS.map((f, i) => (
              <tr key={f.name} className="border-t border-white/5">
                <td className="py-1.5 pr-2 text-sm">{f.name}</td>
                <td className="py-1.5">🛡️ {f.defense}</td>
                <td className="py-1.5">
                  {i === 0 ? 'start' : <ResourceList value={f.cost} />}
                  {f.requiresTech && <span className="text-slate-400"> · {techName(f.requiresTech)}</span>}
                  {f.vp ? <span className="text-emerald-300"> · +{f.vp} VP</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          • <b>Fortified hex</b> (<ResourceList value={FORTIFIED_HEX.cost} />
          ): walls on a hex next to your {FORTIFICATIONS[FORTIFIED_HEX.minSettlementLevel - 1].name} or better. Your defenders
          there get 🛡️ +{FORTIFIED_HEX.defense}. Units can stand on it, and an enemy walking in takes it over.
        </p>
      </Section>

      <Section title="Research">
        {techIds.map((t) => {
          const def = techDef(t);
          return (
            <p key={t}>
              • <b>{def.name}</b> ({ICON.science}
              {def.cost}
              {def.requires.length > 0 && `, after ${def.requires.map((r) => techName(r)).join(' + ')}`}): {def.description}
              {def.vp ? ` +${def.vp} VP.` : ''}
            </p>
          );
        })}
      </Section>
    </div>
  </div>
);
